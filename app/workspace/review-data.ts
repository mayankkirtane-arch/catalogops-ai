import type { Client } from "@libsql/client";

export type Review = {
  revision: number;
  version_id: string;
  requested_by: string;
  requester: string;
  requested_at: number;
  request_note: string;
  status: "pending" | "approved" | "changes" | "superseded";
  reviewer: string | null;
  decided_at: number | null;
  feedback: string;
};
type Pending = { client_id: string; name: string; revision: number; requester: string; requested_at: number };
type Baseline = { revision: number; csv: string; kind: "approved" | "previous" };

const latest = `v.revision=(select max(revision) from co_catalog_versions
  where agency_id=v.agency_id and client_id=v.client_id)`;
const member = (alias: string, write = false) => `exists(select 1 from co_members m
  where m.agency_id=${alias}.agency_id and m.user_id=?${write ? " and m.role in ('owner','editor')" : ""})`;
const validNote = (note: string) => typeof note === "string" && note.length <= 1000 && !note.includes("\0");

export function reviewData(db: Client, userId: string) {
  return {
    async submit(agency: string, client: string, version: string, note: string) {
      if (!validNote(note)) return false;
      const result = await db.execute({
        sql: `insert into co_catalog_reviews
          (agency_id,client_id,revision,version_id,requested_by,requested_at,request_note)
          select v.agency_id,v.client_id,v.revision,v.id,v.created_by,?,?
          from co_catalog_versions v where v.agency_id=? and v.client_id=? and v.id=?
          and v.created_by=? and ${member("v", true)} and ${latest}
          on conflict do nothing`,
        args: [Date.now(), note.trim(), agency, client, version, userId, userId],
      });
      return result.rowsAffected === 1;
    },

    async decide(agency: string, client: string, version: string, decision: string, note: string) {
      if (!validNote(note) || !["approved", "changes"].includes(decision) ||
          (decision === "changes" && !note.trim())) return false;
      // Check membership, the exact draft and its pending state in the same write.
      const result = await db.execute({
        sql: `update co_catalog_reviews as r set status=?,feedback=?,decided_by=?,decided_at=?
          where r.agency_id=? and r.client_id=? and r.version_id=? and r.status='pending'
          and r.requested_by<>? and ${member("r", true)}
          and exists(select 1 from co_catalog_versions v where v.id=r.version_id
            and v.agency_id=r.agency_id and v.client_id=r.client_id and v.revision=r.revision
            and v.created_by<>? and ${latest})`,
        args: [decision, note.trim(), userId, Date.now(), agency, client, version, userId, userId, userId],
      });
      return result.rowsAffected === 1;
    },

    async queue(agency: string) {
      const result = await db.execute({
        sql: `select r.client_id,c.name,r.revision,r.requested_at,coalesce(u.email,'Former member') requester
          from co_catalog_reviews r join co_clients c on c.agency_id=r.agency_id and c.id=r.client_id
          left join user u on u.id=r.requested_by
          where r.agency_id=? and r.status='pending' and ${member("r")} order by r.requested_at`,
        args: [agency, userId],
      });
      return result.rows as unknown as Pending[];
    },

    async history(agency: string, client: string) {
      const result = await db.execute({
        sql: `select r.*,coalesce(u.email,'Former member') requester,d.email reviewer
          from co_catalog_reviews r left join user u on u.id=r.requested_by
          left join user d on d.id=r.decided_by
          where r.agency_id=? and r.client_id=? and ${member("r")} order by r.revision desc limit 30`,
        args: [agency, client, userId],
      });
      return result.rows as unknown as Review[];
    },

    async baseline(agency: string, client: string, revision: number) {
      const result = await db.execute({
        sql: `select a.revision,a.csv,'approved' kind from co_approved_catalogs a
          where a.agency_id=? and a.client_id=? and a.revision<=? and ${member("a")}
          union all select v.revision,v.csv,'previous' kind from co_catalog_versions v
          where v.agency_id=? and v.client_id=? and v.revision=? and ${member("v")}
          order by kind limit 1`,
        args: [agency, client, revision, userId, agency, client, revision - 1, userId],
      });
      return (result.rows[0] as unknown as Baseline | undefined) ?? null;
    },
  };
}
