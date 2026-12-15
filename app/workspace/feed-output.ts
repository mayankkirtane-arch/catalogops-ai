import type { Client } from "@libsql/client";
import { randomBytes, createHash } from "node:crypto";
import { parseFeed, suggestMapping } from "../catalog.ts";
import { applyCellEdits, correctedCsv, suggestCorrections } from "../corrections.ts";
import { auditMonitoredFeed } from "./monitor-audit.ts";
import { catalogBytes } from "./catalog-data.ts";

export type OutputResult = {
  message: string;
  count: number;
  edits: { row: number; field: string; before: string; after: string }[];
  csv: string | null;
};

export function checkOutput(source: string, limit: number, audit: ReturnType<typeof auditMonitoredFeed>): OutputResult {
  const hold = (message: string): OutputResult => ({message,count:0,edits:[],csv:null});
  if (Buffer.byteLength(source)>catalogBytes) return hold("Feed exceeds the 512 KiB output limit.");
  if (audit.summary.unmatched) return hold("Review missing or duplicate product identifiers.");
  const feed = parseFeed(source);
  const mapping = suggestMapping(feed.headers);
  const edits = suggestCorrections(feed,mapping,audit.snapshot.profile).filter(edit => edit.kind !== "gtin");
  if (edits.length > limit) return hold(`${edits.length} edits exceed the approved limit of ${limit}.`);
  const csv = correctedCsv(applyCellEdits(feed, edits));
  if (Buffer.byteLength(csv)>catalogBytes) return hold("Formatted feed exceeds the 512 KiB output limit.");
  const checked = auditMonitoredFeed(csv,audit.snapshot);
  if (checked.summary.errors) return hold(`${checked.summary.errors} errors remain. Review the source feed.`);
  if (checked.summary.baseline || checked.summary.added || checked.summary.removed ||
      checked.summary.unmatched || checked.summary.introduced || checked.summary.variants !== audit.summary.variants)
    return hold("The second audit found changed identifiers or new issues.");
  return {
    csv, count: edits.length,
    message: `${edits.length} formatting edits · ${checked.summary.variants} variants checked · ${checked.summary.warnings} warnings`,
    edits: edits.slice(0,10).map(edit => ({
      row:edit.row, field:feed.headers[edit.column].slice(0,80),
      before:edit.before.slice(0,100),after:edit.after.slice(0,100),
    })),
  };
}

const owner = "exists(select 1 from co_members m where m.agency_id=f.agency_id and m.user_id=? and m.role='owner')";
const hash = (password:string) => createHash("sha256").update(password).digest("hex");

export function outputSettings(db:Client, uid:string) {
  return {
    async configure(id:string, limit:number) {
      if (![0,10,100,1000].includes(limit)) return false;
      const result = limit === 0 ? await db.execute({
        sql:`delete from co_feed_outputs where monitor_id in (select f.id from co_monitors f where f.id=? and ${owner})`,
        args:[id,uid],
      }) : await db.execute({
        sql:`insert into co_feed_outputs(monitor_id,edit_limit,generation)
          select f.id,?,? from co_monitors f join co_entitlements e on e.agency_id=f.agency_id
          where f.id=? and e.monitors>0 and f.interval_hours>=e.min_hours and ${owner}
          on conflict(monitor_id) do update set edit_limit=excluded.edit_limit,generation=excluded.generation,
            csv=null,detail=null,checked_at=null`,
        args:[limit,crypto.randomUUID(),id,uid],
      });
      return result.rowsAffected===1;
    },
    async password(id:string, enable:boolean) {
      const secret = randomBytes(32).toString("base64url");
      const result = await db.execute({
        sql:`update co_feed_outputs set password_hash=? where monitor_id in
          (select f.id from co_monitors f where f.id=? and ${owner})`,
        args:[enable ? hash(secret) : null,id,uid],
      });
      return result.rowsAffected===1 ? (enable ? secret : "") : null;
    },
  };
}

export async function readOutput(db:Client,id:string,auth:{uid:string}|{password:string},now=Date.now()) {
  const member = "uid" in auth;
  const result = await db.execute({
    sql:`select o.csv from co_feed_outputs o join co_monitors f on f.id=o.monitor_id
      join co_entitlements e on e.agency_id=f.agency_id
      where f.id=? and f.enabled=1 and e.monitors>0 and f.interval_hours>=e.min_hours
        and o.checked_at+f.interval_hours*3600000+900000>?
        and ${member ? "exists(select 1 from co_members m where m.agency_id=f.agency_id and m.user_id=?)" : "o.password_hash=?"}`,
    args:[id,now,member ? auth.uid : hash(auth.password)],
  });
  return result.rows[0]?.csv as string | null | undefined;
}
