import type { Client } from "@libsql/client";
import type { MonitorSummary } from "./monitor-audit.ts";

export type Release = {
  id: string; revision: number; monitor_id: string | null; monitor_name: string;
  enabled: number; current: number; recorded_at: number; recorder: string | null;
  tracked_count: number; checked_at: number | null; check_status: "success" | "failed" | null;
  check_summary: string | null; check_results: string | null;
};
export type ReleaseResult = { id: string; title: string; outcome: "cleared" | "still-open" };
export type VerificationSummary = Pick<MonitorSummary, "variants" | "errors" | "warnings"> | { error: string };

const member = (alias: string, write = false) => `exists(select 1 from co_members m
  where m.agency_id=${alias}.agency_id and m.user_id=?${write ? " and m.role in ('owner','editor')" : ""})`;

export function releaseData(db: Client, uid: string) {
  return {
    async approvals(agency: string, client: string) {
      const result = await db.execute({
        sql: `select a.revision from co_approval_exports a where a.agency_id=? and a.client_id=?
          and ${member("a")} order by a.revision desc limit 2`,
        args: [agency,client,uid],
      });
      return result.rows.map(row => Number(row.revision));
    },
    async download(agency: string, client: string, revision: number) {
      const result = await db.execute({
        sql: `select a.csv from co_approval_exports a where a.agency_id=? and a.client_id=?
          and a.revision=? and ${member("a")}`, args: [agency,client,revision,uid],
      });
      return typeof result.rows[0]?.csv === "string" ? result.rows[0].csv : null;
    },
    async monitors(agency: string, client: string) {
      const result = await db.execute({
        sql: `select id,name from co_monitors f where f.agency_id=? and f.client_id=? and f.enabled=1
          and ${member("f")} order by name`, args: [agency,client,uid],
      });
      return result.rows as unknown as { id: string; name: string }[];
    },
    async record(agency: string, client: string, revision: number, monitor: string, now = Date.now()) {
      const result = await db.execute({
        sql: `insert into co_catalog_releases(id,agency_id,client_id,revision,monitor_id,monitor_name,recorded_by,recorded_at,tracked)
          select ?,a.agency_id,a.client_id,a.revision,f.id,f.name,?,?,
            (select json_group_array(json_object('id',i.id,'title',i.title,
              'offer',i.feed_offer_key,'rule',i.feed_rule,'profile',i.feed_profile))
             from co_issues i where i.agency_id=a.agency_id and i.client_id=a.client_id
               and i.feed_monitor_id=f.id and i.status<>'resolved')
          from co_approved_catalogs a join co_monitors f on f.agency_id=a.agency_id and f.client_id=a.client_id
          where a.agency_id=? and a.client_id=? and a.revision=? and f.id=? and f.enabled=1
            and ${member("a",true)}
          on conflict do nothing`,
        args: [crypto.randomUUID(),uid,now,agency,client,revision,monitor,uid],
      });
      return result.rowsAffected === 1;
    },
    async history(agency: string, client: string) {
      const result = await db.execute({
        sql: `select r.id,r.revision,r.monitor_id,r.monitor_name,r.recorded_at,r.checked_at,r.check_status,
            r.check_summary,r.check_results,u.email recorder,coalesce(f.enabled,0) enabled,
            json_array_length(r.tracked) tracked_count,
            not exists(select 1 from co_catalog_releases newer where newer.monitor_id=r.monitor_id
              and newer.revision>r.revision) current
          from co_catalog_releases r left join co_monitors f on f.id=r.monitor_id left join user u on u.id=r.recorded_by
          where r.agency_id=? and r.client_id=? and ${member("r")} order by r.recorded_at desc,r.id desc limit 20`,
        args: [agency,client,uid],
      });
      return result.rows as unknown as Release[];
    },
  };
}
