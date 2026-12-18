import type { Client } from "@libsql/client";
import { parseFeed, suggestMapping } from "../catalog.ts";
import { applyCellEdits, correctedCsv, suggestCorrections } from "../corrections.ts";
import { inspectOfferFix } from "./offer-fix.ts";
import { normalizeCatalog } from "./catalog-data.ts";
import { runMonitor } from "./monitor-data.ts";

type Job = {
  id: string; agency_id: string; client_id: string; owner: string | null;
  feed_offer_key: string; feed_rule: string; feed_profile: string; title: string;
  revision: number | null; csv: string | null; issue_status: string; pending: number;
};
const canWrite = "and exists(select 1 from co_members m where m.agency_id=i.agency_id and m.user_id=? and m.role in ('owner','editor'))";

export function prepareHarnessFix(csv: string, issue: Job) {
  const match = inspectOfferFix(csv, issue);
  if (!match || typeof match.state !== "string") return null;
  const feed = parseFeed(csv);
  const mapping = suggestMapping(feed.headers);
  const profile = feed.shopify ? "shopify" : "google";
  const fields = new Set(match.fields.map(field => field.column));
  const edits = suggestCorrections(feed,mapping,profile,new Set([match.row])).filter(edit =>
    fields.has(edit.column) && (issue.feed_rule === "price"
      ? edit.kind === "price" || edit.kind === "currency" : edit.kind === "availability"));
  if (!edits.length) return null;
  const draft = normalizeCatalog(correctedCsv(applyCellEdits(feed,edits)));
  return inspectOfferFix(draft.csv,issue)?.state === null ? { ...draft, edits: edits.map(edit => ({
    row: edit.row, field: feed.headers[edit.column], before: edit.before, after: edit.after,
  })) } : null;
}

export function fixHarness(db: Client, uid: string) {
  return {
    async queue(agency: string, client: string, issue: string) {
      const result = await db.execute({
        sql: `insert into co_fix_jobs(id,issue_id,created_at)
          select i.id,i.id,? from co_issues i where i.id=? and i.agency_id=? and i.client_id=?
            and i.status<>'resolved' and i.feed_offer_key is not null and i.feed_rule in ('price','availability')
            ${canWrite}
          on conflict(issue_id) do update set status='queued',detail='' where co_fix_jobs.status='blocked'`,
        args: [Date.now(),issue,agency,client,uid],
      });
      return result.rowsAffected === 1;
    },
    async list(agency: string, client: string) {
      const result = await db.execute({
        sql: `select j.id,j.status,j.detail,j.revision,i.title,i.status issue_status,
            r.status review_status,l.check_status,l.check_results,l.id release_id,i.feed_error finding,
            (select json_group_array(json_object('phase',e.phase,'at',e.happened_at,'detail',e.detail,'edits',json(e.edits)))
              from (select phase,happened_at,detail,edits from co_fix_job_events
                where job_id=j.id order by id desc limit 20) e) timeline,
            (select max(v.revision) from co_catalog_versions v where v.agency_id=i.agency_id and v.client_id=i.client_id) current_revision
          from co_fix_jobs j join co_issues i on i.id=j.issue_id
          left join co_catalog_reviews r on r.agency_id=i.agency_id and r.client_id=i.client_id and r.revision=j.revision
          left join co_catalog_releases l on l.agency_id=i.agency_id and l.client_id=i.client_id
            and l.revision=j.revision and l.monitor_id=i.feed_monitor_id
          where i.agency_id=? and i.client_id=? and exists(select 1 from co_members m where m.agency_id=i.agency_id and m.user_id=?)
          order by j.created_at desc,j.id desc limit 25`,
        args:[agency,client,uid],
      });
      return result.rows as unknown as {
        id:string; title:string; status:string; detail:string; revision:number|null; current_revision:number|null;
        finding:string|null; timeline:string; issue_status:string; review_status:string|null; check_status:string|null; check_results:string|null; release_id:string|null;
      }[];
    },
  };
}

const awaitingRelease = (issue: string, revision: string) => `exists(
  select 1 from co_fix_jobs existing join co_issues e on e.id=existing.issue_id
  left join co_catalog_reviews review on review.agency_id=e.agency_id and review.client_id=e.client_id and review.revision=existing.revision
  where existing.status='prepared' and existing.revision=${revision} and e.status<>'resolved'
    and e.agency_id=${issue}.agency_id and e.client_id=${issue}.client_id
    and coalesce(review.status,'') not in ('changes','superseded')
    and not exists(select 1 from co_catalog_releases release
      where release.agency_id=e.agency_id and release.client_id=e.client_id and release.revision=existing.revision
        and release.monitor_id=e.feed_monitor_id))`;

export async function advanceFixJobs(db: Client) {
  const result = await db.execute(`select j.id,i.agency_id,i.client_id,i.feed_offer_key,i.feed_rule,i.feed_profile,
    i.title,i.status issue_status,v.revision,v.csv,
    (select m.user_id from co_members m where m.agency_id=i.agency_id and m.role='owner' order by m.user_id limit 1) owner,
    exists(select 1 from co_catalog_reviews r where r.agency_id=i.agency_id and r.client_id=i.client_id and r.status='pending') pending
    from co_fix_jobs j join co_issues i on i.id=j.issue_id
    left join co_catalog_versions v on v.agency_id=i.agency_id and v.client_id=i.client_id and v.revision=(
      select max(revision) from co_catalog_versions where agency_id=i.agency_id and client_id=i.client_id)
    where j.status='queued' and exists(select 1 from co_monitors f join co_entitlements e on e.agency_id=f.agency_id
      where f.id=i.feed_monitor_id and f.enabled=1 and e.monitors>0 and f.interval_hours>=e.min_hours)
      and not ${awaitingRelease('i','v.revision')} order by j.created_at,j.id limit 10`);
  for (const job of result.rows as unknown as Job[]) {
    const block = (detail: string) => db.execute({sql:"update co_fix_jobs set status='blocked',detail=? where id=? and status='queued'",args:[detail,job.id]});
    if (job.issue_status === "resolved") { await block("The live issue already cleared."); continue; }
    if (job.pending) { await block("A teammate is reviewing this draft. Retry after that review."); continue; }
    if (!job.csv || !job.revision || !job.owner) { await block("A catalog draft and agency owner are required."); continue; }
    let draft;
    try { draft = prepareHarnessFix(job.csv,job); } catch { draft = null; }
    if (!draft) { await block("No safe formatting fix was found. Check the matching draft offer and supply a trusted value if needed."); continue; }
    await db.batch([
      {sql:`insert into co_catalog_versions(id,agency_id,client_id,revision,source,operation,row_count,csv,created_at,created_by)
        select j.id,i.agency_id,i.client_id,?,?,'edit',?,?,?,? from co_fix_jobs j join co_issues i on i.id=j.issue_id
        where j.id=? and j.status='queued' and i.status<>'resolved'
          and exists(select 1 from co_members m where m.agency_id=i.agency_id and m.user_id=? and m.role='owner')
          and not ${awaitingRelease('i','?')}
          and ?=(select max(revision) from co_catalog_versions where agency_id=i.agency_id and client_id=i.client_id)
          and not exists(select 1 from co_catalog_reviews r where r.agency_id=i.agency_id and r.client_id=i.client_id and r.status='pending')
        on conflict do nothing`,
        args:[job.revision+1,"Catalog harness · safe formatting",draft.feed.records.length,draft.csv,Date.now(),job.owner,job.id,job.owner,job.revision,job.revision]},
      {sql:`update co_fix_jobs set status='prepared',revision=? where id=? and status='queued'
        and exists(select 1 from co_catalog_versions where id=co_fix_jobs.id)`,args:[job.revision+1,job.id]},
      {sql:`update co_fix_job_events set edits=? where id=(
          select e.id from co_fix_job_events e join co_fix_jobs j on j.id=e.job_id
          where e.job_id=? and e.phase='prepared' and e.edits is null and j.revision=?
          order by e.id desc limit 1)`,args:[JSON.stringify(draft.edits),job.id,job.revision+1]},
      {sql:`delete from co_catalog_versions where agency_id=? and client_id=?
        and exists(select 1 from co_catalog_versions where id=?)
        and revision not in(select revision from co_catalog_versions where agency_id=? and client_id=? order by revision desc limit 20)`,
        args:[job.agency_id,job.client_id,job.id,job.agency_id,job.client_id]},
    ],"write");
  }
  return result.rows.length;
}

export async function verifyHarnessReleases(db: Client, loader?: Parameters<typeof runMonitor>[3], now = Date.now()) {
  const result = await db.execute({sql:`select distinct r.id,r.agency_id,r.client_id,r.monitor_id,r.recorded_by
    from co_catalog_releases r join co_issues i on i.agency_id=r.agency_id and i.client_id=r.client_id and i.feed_monitor_id=r.monitor_id
    join co_fix_jobs j on j.issue_id=i.id and j.revision=r.revision
    join co_monitors f on f.id=r.monitor_id and f.enabled=1
    join co_members m on m.agency_id=r.agency_id and m.user_id=r.recorded_by and m.role in ('owner','editor')
    where (r.checked_at is null or (
      (r.check_status='failed' or exists(select 1 from json_each(r.check_results) t
        where json_extract(t.value,'$.id')=j.issue_id and json_extract(t.value,'$.outcome')='still-open'))
      and r.checked_at<=?-300000 and (select count(*) from co_fix_job_events h
        where h.job_id=j.id and h.phase in ('check-failed','unconfirmed','verified'))<3))
      and f.lease_until<=? and not exists(select 1 from co_monitor_runs a where a.monitor_id=f.id and a.completed_at>?-60000)
      and exists(select 1 from co_entitlements e where e.agency_id=r.agency_id and e.monitors>0 and f.interval_hours>=e.min_hours)
      and not exists(select 1 from co_catalog_releases newer where newer.monitor_id=r.monitor_id and newer.revision>r.revision)
    order by r.recorded_at limit 10`,args:[now,now,now]});
  const checks = await Promise.allSettled(result.rows.map(row =>
    runMonitor(db,String(row.monitor_id),String(row.recorded_by),loader,now,{
      id:String(row.id),agency:String(row.agency_id),client:String(row.client_id),automated:true,
    })));
  return {
    checked: checks.filter(x => x.status === "fulfilled" && x.value).length,
    failed: checks.filter(x => x.status === "rejected" || x.value === "failed").length,
  };
}
