import type { Client, InStatement } from "@libsql/client";
import { auditMonitoredFeed, type MonitorSnapshot, type MonitorSummary } from "./monitor-audit.ts";
import { rankChecks } from "./priority-model.ts";
import { monitoredOutput, type OutputResult } from "./feed-output.ts";
import { downloadFeed, feedURL } from "./feed-source.ts";

type Run = { id: string; completed_at: number; status: "success" | "failed"; summary: string };
type Monitor = { id: string; name: string; interval_hours: number; enabled: number; next_run: number; lease_until: number; edit_limit:number|null; shared:number; ready:number; output_detail:string|null; shopify_mode:number; rollback_at:number|null };
type Claim = Monitor & { agency_id:string; client_id:string; url: string; snapshot: string | null; lease_token: string; variant_limit:number; generation:string|null };
const access = (alias: string, write = false) => `exists(select 1 from co_members m where m.agency_id=${alias}.agency_id and m.user_id=?${write ? " and m.role in ('owner','editor')" : ""})`;

export function monitorData(db: Client, userId: string) {
  return {
    async needsAttention(agency: string) {
      const result = await db.execute({
        sql: `select m.id, m.client_id, m.name, c.name as client_name,
            r.completed_at, coalesce(json_extract(r.summary, '$.error'), 'Delivery on hold. '||o.detail) as error
          from co_monitors m
          left join co_feed_outputs o on o.monitor_id=m.id
          join co_clients c on c.agency_id=m.agency_id and c.id=m.client_id
          join co_monitor_runs r on r.id=(
            select latest.id from co_monitor_runs latest where latest.monitor_id=m.id
            order by latest.completed_at desc, latest.id desc limit 1
          )
          where m.agency_id=? and m.enabled=1 and ${access("m")} and (r.status='failed' or (o.csv is null and o.checked_at=r.completed_at))
          order by r.completed_at desc, m.id`,
        args: [agency, userId],
      });
      return result.rows as unknown as {
        id: string; client_id: string; name: string; client_name: string;
        completed_at: number; error: string | null;
      }[];
    },
    async list(agency: string, client: string) {
      const [result,history] = await db.batch([
        { sql: `select id,name,interval_hours,enabled,next_run,lease_until,o.edit_limit,o.password_hash is not null as shared,
          s.monitor_id is not null as shopify_mode,case when s.original_csv is not null then o.checked_at end rollback_at,
          o.csv is not null and o.checked_at+c.interval_hours*3600000+900000>?
            and (s.monitor_id is null or s.sync_at+22500000>?) as ready,o.detail as output_detail
          from co_monitors c left join co_feed_outputs o on o.monitor_id=c.id
          left join co_shopify_outputs s on s.monitor_id=c.id where agency_id=? and client_id=? and ${access("c")} order by name`,
          args:[Date.now(),Date.now(),agency,client,userId] },
        { sql: `select r.id,r.monitor_id,r.completed_at,r.status,r.summary from co_monitor_runs r join co_monitors c on c.id=r.monitor_id where c.agency_id=? and c.client_id=? and ${access("c")} order by r.completed_at desc`, args:[agency,client,userId] },
      ],"read");
      const monitors = result.rows as unknown as Monitor[];
      const rows = history.rows as unknown as (Run & {monitor_id:string})[];
      return monitors.map(m => ({ ...m, runs:rows.filter(r => r.monitor_id === m.id).map(r=>({ ...r, result: JSON.parse(r.summary) as MonitorSummary | { error:string } })) }));
    },
    async create(agency:string, client:string, name:string, url:string, hours:number, now=Date.now()) {
      const parsed = feedURL(url);
      if (!name.trim() || name.length > 100 || ![1,6,12,24].includes(hours)) return false;
      const result = await db.execute({sql:`insert into co_monitors(id,agency_id,client_id,name,url,interval_hours,next_run,activity_actor_id)
        select ?,c.agency_id,c.id,?,?,?,?,? from co_clients c where c.agency_id=? and c.id=? and ${access("c",true)}
        and (select count(*) from co_monitors where agency_id=c.agency_id and client_id=c.id)<10
        and (select count(*) from co_monitors where agency_id=c.agency_id)<100
        on conflict do nothing`,args:[crypto.randomUUID(),name.trim(),parsed.href,hours,now,userId,agency,client,userId]});
      return result.rowsAffected > 0;
    },
    async setEnabled(id:string, enabled:boolean) {
      const result = await db.execute({sql:`update co_monitors as c set enabled=?,activity_actor_id=?,next_run=case when ?=1 then ? else next_run end where id=? and ${access("c",true)}`,args:[Number(enabled),userId,Number(enabled),Date.now(),id,userId]});
      return result.rowsAffected>0;
    },
    runNow: (id:string) => runMonitor(db,id,userId),
    verifyRelease: (id: string, release: ReleaseTarget) => runMonitor(db,id,userId,downloadFeed,Date.now(),release),
  };
}

type ReleaseTarget = { id: string; agency: string; client: string; automated?: boolean };

export async function runMonitor(db:Client, id:string, userId?:string, loader=downloadFeed, now=Date.now(), release?: ReleaseTarget) {
  if (release && !userId) return null;
  const token=crypto.randomUUID();
  const result=await db.execute({sql:`update co_monitors as c set lease_token=?,lease_until=? where id=? and enabled=1 and lease_until<=?
    and exists(select 1 from co_entitlements e where e.agency_id=c.agency_id and e.monitors>0 and c.interval_hours>=e.min_hours)
    ${userId ? `and ${access("c",true)} and not exists(select 1 from co_monitor_runs r where r.monitor_id=c.id and r.completed_at>?)` : "and next_run<=?"}
    ${release ? `and exists(select 1 from co_catalog_releases r
      where r.id=? and r.agency_id=? and r.client_id=? and r.monitor_id=c.id
        and r.agency_id=c.agency_id and r.client_id=c.client_id and r.recorded_at<=?
        and not exists(select 1 from co_catalog_releases newer
          where newer.monitor_id=c.id and newer.revision>r.revision))` : ""}
    returning *, (select generation from co_feed_outputs where monitor_id=co_monitors.id) generation,
      (select edit_limit from co_feed_outputs where monitor_id=co_monitors.id) edit_limit, (select variants from co_entitlements where agency_id=co_monitors.agency_id) variant_limit`,args:[token,now+120000,id,now,...(userId ? [userId,now-60000] : [now]),...(release ? [release.id,release.agency,release.client,now] : [])]});
  const claim=result.rows[0] as unknown as Claim|undefined;
  if (!claim) return null;
  let status:"success"|"failed"="success";
  let summary:MonitorSummary|{error:string; retry?:number};
  let snapshot=claim.snapshot;
  let output: OutputResult | undefined;
  let offerAudit: ReturnType<typeof auditMonitoredFeed> | undefined;
  try {
    const source = await loader(claim.url);
    const audited=auditMonitoredFeed(source,snapshot ? JSON.parse(snapshot) as MonitorSnapshot : undefined);
    if(audited.summary.variants>claim.variant_limit)throw new RangeError("PLAN_VARIANT_LIMIT");
    const serialized=JSON.stringify(audited.snapshot);
    if (serialized.length>4000000) throw new Error("Snapshot too large");
    snapshot=serialized; summary=audited.summary; offerAudit=audited;
    if (claim.edit_limit && claim.generation) {
      try { output = await monitoredOutput(db,id,claim.generation,source,claim.edit_limit,audited,Math.max(now,Date.now())); }
      catch { output = {csv:null,edits:[],count:0,message:"Output validation failed. Review the source."}; }
    }
  } catch(error) {
    const code=error instanceof Error&&"code" in error?String(error.code):"";
    const message=error instanceof Error?error.message:"";
    status="failed"; summary={error:error instanceof RangeError&&message==="PLAN_VARIANT_LIMIT"
      ?`Feed exceeds the current ${claim.variant_limit}-variant cloud limit.`
      :["EAI_AGAIN","ENOTFOUND","EAI_FAIL"].includes(code)||message==="Feed DNS lookup timed out."
        ?"Feed domain could not be resolved. Check the URL and server DNS configuration, then retry."
        :["EACCES","EPERM","ECONNREFUSED","ECONNRESET","ETIMEDOUT","ENETUNREACH","EHOSTUNREACH"].includes(code)||message==="Feed request timed out."
          ?"Feed server could not be reached. Check outbound HTTPS connectivity, then retry. The previous successful snapshot is preserved."
          :"Feed could not be checked. Confirm the public HTTPS URL returns a UTF-8 CSV under 5 MB with recognized columns and no redirects."};
    if (!userId && (["EAI_AGAIN","ECONNRESET","ETIMEDOUT","ENETUNREACH","EHOSTUNREACH"].includes(code)
      || ["Feed request timed out.","Feed DNS lookup timed out.","Feed download interrupted."].includes(message))) {
      const last = await db.execute({sql:`select json_extract(summary,'$.retry') as retry from co_monitor_runs
        where monitor_id=? order by completed_at desc,id desc limit 1`,args:[id]});
      const prior = Number(last.rows[0]?.retry ?? 0);
      if (prior < 2) summary.retry = prior + 1;
    }
  }
  if (offerAudit?.groups.length && claim.enabled) {
    offerAudit.summary.priorities = await rankChecks(db,claim.agency_id,claim.client_id,offerAudit.groups);
  }
  const completed=Math.max(now,Date.now());
  const interval = claim.interval_hours * 3600000;
  // Anchor scheduled runs to their due slot. Skip missed slots after downtime.
  const next = "retry" in summary && summary.retry
    ? completed + (summary.retry === 1 ? 5 : 15) * 60000
    : userId ? completed + interval
    : claim.next_run + (Math.floor((completed - claim.next_run) / interval) + 1) * interval;
  const offerWrites: InStatement[] = [];
  if (offerAudit) {
    const { offerStates, introducedIssues, snapshot: { profile } } = offerAudit;
    offerWrites.push({
      sql: `update co_issues as i
        set status=case when json_type(states.value,'$.'||i.feed_rule)='null' then 'resolved' else i.status end,
            feed_recovered_at=case when json_type(states.value,'$.'||i.feed_rule)='null' then ? else null end,
            feed_failed_at=case when json_type(states.value,'$.'||i.feed_rule)='text' then ? else i.feed_failed_at end,
            feed_error=coalesce(json_extract(states.value,'$.'||i.feed_rule),i.feed_error),
            activity_actor_id=null
        from json_each(?) states
        where i.feed_monitor_id=? and i.feed_profile=? and i.feed_offer_key=states.key
          and i.status <> 'resolved' and json_type(states.value,'$.'||i.feed_rule) in ('null','text')
          and exists(select 1 from co_monitors where id=? and lease_token=?)`,
      args: [completed,completed,JSON.stringify(offerStates),id,profile,id,token],
    });
    if (introducedIssues.length) offerWrites.push({
      sql: `insert into co_issues(id,agency_id,client_id,title,feed_monitor_id,feed_error,feed_failed_at,
            created_at,feed_offer_key,feed_rule,feed_profile)
        select json_extract(f.value,'$.id'),m.agency_id,m.client_id,json_extract(f.value,'$.title'),
          m.id,json_extract(f.value,'$.detail'),?, ?,json_extract(f.value,'$.offer'),json_extract(f.value,'$.rule'),?
        from co_monitors m cross join json_each(?) f
        where m.id=? and m.lease_token=? and m.enabled=1
        on conflict do nothing`,
      args: [completed,new Date(completed).toISOString(),profile,
        JSON.stringify(introducedIssues.map(finding => ({...finding,id:crypto.randomUUID()}))),id,token],
    });
  }
  if (claim.generation) {
    offerWrites.push({
      sql:`update co_shopify_outputs set original_csv=?,sync_at=? where monitor_id=?
        and exists(select 1 from co_feed_outputs o join co_monitors f on f.id=o.monitor_id
          where f.id=? and o.generation=? and f.lease_token=? and f.enabled=1)`,
      args:[output?.original??null,output?.sync??null,id,id,claim.generation,token],
    });
    offerWrites.push({
      sql:`update co_feed_outputs set csv=?,checked_at=?,detail=? where monitor_id=? and generation=?
        and exists(select 1 from co_monitors where id=? and lease_token=? and enabled=1)`,
      args:[output?.csv ?? null,completed,output?.message ?? "Source check failed.",id,claim.generation,id,token],
    });
  }
  const runSummary = output ? {...summary, output: {message:output.message,edits:output.edits,ready:!!output.csv}} : summary;
  const verification: InStatement[] = release ? [{
    sql: `update co_catalog_releases as r
      set checked_at=?, check_status=?, check_summary=?, check_results=(
        select json_group_array(json_object('id',json_extract(t.value,'$.id'),
          'title',json_extract(t.value,'$.title'),'outcome',
          case when json_extract(t.value,'$.offer') is null
              or (json_extract(t.value,'$.profile')=? and json_type(states.json,
                '$.'||json_extract(t.value,'$.offer')||'.'||json_extract(t.value,'$.rule'))='null')
            then 'cleared' else 'still-open' end))
        from json_each(r.tracked) t cross join (select ? as json) states
        where ?='success'
      )
      where r.id=? and r.monitor_id=? and r.agency_id=? and r.client_id=?
        and exists(select 1 from co_monitors where id=? and lease_token=?)
        and not exists(select 1 from co_catalog_releases newer
          where newer.monitor_id=r.monitor_id and newer.revision>r.revision)`,
    args: [completed,status,JSON.stringify(summary),offerAudit?.snapshot.profile ?? null,
      JSON.stringify(offerAudit?.offerStates ?? {}),status,release.id,id,release.agency,release.client,id,token],
  }] : [];
  const writes = await db.batch([
    {sql:`insert into co_monitor_runs(id,monitor_id,completed_at,status,summary,activity_actor_id) select ?,id,?,?,?,? from co_monitors where id=? and lease_token=?`,args:[crypto.randomUUID(),completed,status,JSON.stringify(runSummary),release?.automated ? null : userId ?? null,id,token]},
    ...offerWrites,
    ...verification,
    {sql:`update co_monitors set snapshot=?,next_run=?,lease_token=null,lease_until=0 where id=? and lease_token=?`,args:[snapshot,next,id,token]},
    {sql:`delete from co_monitor_runs where monitor_id=? and id not in (select id from co_monitor_runs where monitor_id=? order by completed_at desc,id desc limit 30)`,args:[id,id]},
  ],"write");
  const saved = writes[0].rowsAffected === 1;
  const recorded = !release || writes[1 + offerWrites.length].rowsAffected === 1;
  return saved && recorded ? status : null;
}

export async function runDueMonitors(db:Client, loader=downloadFeed, now=Date.now()) {
  const result=await db.execute({sql:"select m.id from co_monitors m join co_entitlements e on e.agency_id=m.agency_id where m.enabled=1 and m.next_run<=? and m.lease_until<=? and e.monitors>0 and m.interval_hours>=e.min_hours order by m.next_run limit 10",args:[now,now]});
  const outcomes=await Promise.allSettled(result.rows.map(row=>runMonitor(db,String(row.id),undefined,loader,now)));
  return {
    checked:outcomes.filter(s=>s.status==="fulfilled" && s.value).length,
    failed:outcomes.filter(s=>s.status==="rejected" || s.value==="failed").length,
  };
}
