import type { Client } from "@libsql/client";
import { randomBytes, createHash } from "node:crypto";
import { parseFeed, suggestMapping } from "../catalog.ts";
import { applyCellEdits, correctedCsv, suggestCorrections } from "../corrections.ts";
import { auditMonitoredFeed } from "./monitor-audit.ts";
import { catalogBytes } from "./catalog-data.ts";
import { shopifyEdits, ShopifyHold } from "./shopify-output.ts";

export type OutputResult = {
  message: string;
  count: number;
  edits: { row: number; field: string; before: string; after: string }[];
  csv: string | null;
  original?: string | null;
  sync?: number;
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

export async function monitoredOutput(db:Client,id:string,generation:string,source:string,limit:number,
  audit:ReturnType<typeof auditMonitoredFeed>,now:number):Promise<OutputResult> {
  const policy=await db.execute({sql:`select s.monitor_id,p.csv,p.last_sync,p.target
    from co_shopify_outputs s join co_monitors f on f.id=s.monitor_id
    left join co_provider_connections p on p.id=s.connection_id and p.agency_id=f.agency_id
      and p.client_id=f.client_id and p.provider='shopify' and p.last_error is null
      and p.lease_until<=? and json_extract(p.summary,'$.partial')=0
      and exists(select 1 from co_members m where m.agency_id=f.agency_id and m.user_id=s.authorized_by and m.role='owner')
      and exists(select 1 from co_entitlements e where e.agency_id=f.agency_id and e.connections>0)
    where s.monitor_id=? and exists(select 1 from co_feed_outputs where monitor_id=? and generation=?)`,
    args:[now,id,id,generation]});
  const shop=policy.rows[0];
  const baseline=checkOutput(source,limit,audit);
  if (!shop) return baseline;
  const hold=(message:string):OutputResult=>({message,count:0,edits:[],csv:null});
  if (!baseline.csv) return baseline;
  const sync=Number(shop.last_sync);
  if (typeof shop.csv!=="string" || !sync || sync>now || now-sync>=22500000)
    return hold("Shopify data is unavailable or older than 6h 15m. Check permissions and run a full sync.");
  try {
    const feed=parseFeed(baseline.csv);
    const edits=shopifyEdits(feed,shop.csv);
    const changed=applyCellEdits(feed,edits);
    const csv=correctedCsv(changed);
    if (baseline.count+edits.length>limit) return hold("Formatting and Shopify edits exceed your approved limit.");
    const checked=auditMonitoredFeed(csv,audit.snapshot);
    if (Buffer.byteLength(csv)>catalogBytes || checked.summary.errors || checked.summary.introduced ||
      checked.summary.added || checked.summary.removed || checked.summary.unmatched ||
      checked.summary.variants!==audit.summary.variants || shopifyEdits(parseFeed(csv),shop.csv).length)
      return hold("The corrected CSV failed verification. Review the source.");
    return {csv,sync,original:edits.length?baseline.csv:null,count:baseline.count+edits.length,
      message:edits.length+" Shopify corrections verified against "+shop.target+" ("+new Date(sync).toISOString()+") · "+baseline.message,
      edits:[...edits.map(e=>({row:e.row,field:feed.headers[e.column],before:e.before,after:e.after})),...baseline.edits].slice(0,10)};
  } catch (error) {
    return hold(error instanceof ShopifyHold?error.message:"Shopify comparison failed. Review the feed.");
  }
}

export function outputSettings(db:Client, uid:string) {
  return {
    async configure(id:string, limit:number, shopify=false) {
      if (![0,10,100,1000].includes(limit)) return false;
      if (limit===0) return (await db.execute({
        sql:`delete from co_feed_outputs where monitor_id in (select f.id from co_monitors f where f.id=? and ${owner})`,
        args:[id,uid],
      })).rowsAffected===1;
      const generation=crypto.randomUUID();
      const [result]=await db.batch([{
        sql:`insert into co_feed_outputs(monitor_id,edit_limit,generation)
          select f.id,?,? from co_monitors f join co_entitlements e on e.agency_id=f.agency_id
          where f.id=? and e.monitors>0 and f.interval_hours>=e.min_hours and ${owner}
          and (?=0 or (e.connections>0 and exists(select 1 from co_provider_connections p
            where p.agency_id=f.agency_id and p.client_id=f.client_id and p.provider='shopify')))
          on conflict(monitor_id) do update set edit_limit=excluded.edit_limit,generation=excluded.generation,
            csv=null,detail=null,checked_at=null`,
        args:[limit,generation,id,uid,Number(shopify)],
      },{sql:`delete from co_shopify_outputs where monitor_id=? and exists
        (select 1 from co_feed_outputs where monitor_id=? and generation=?)`,args:[id,id,generation]},
      {sql:`insert into co_shopify_outputs(monitor_id,connection_id,authorized_by)
        select f.id,p.id,? from co_monitors f join co_feed_outputs o on o.monitor_id=f.id
        join co_provider_connections p on p.agency_id=f.agency_id and p.client_id=f.client_id and p.provider='shopify'
        where f.id=? and o.generation=? and ?=1`,args:[uid,id,generation,Number(shopify)]}],"write");
      return result.rowsAffected===1;
    },
    async rollback(id:string,checkedAt:number) {
      const generation=crypto.randomUUID();
      const [result]=await db.batch([{sql:`update co_feed_outputs set
          csv=(select original_csv from co_shopify_outputs where monitor_id=?),
          detail='Owner restored the checked feed. Shopify corrections are off.',generation=?
        where monitor_id=? and checked_at=? and csv is not null and exists(
          select 1 from co_monitors f join co_shopify_outputs s on s.monitor_id=f.id
          where f.id=? and s.original_csv is not null and ${owner})`,args:[id,generation,id,checkedAt,id,uid]},
        {sql:`delete from co_shopify_outputs where monitor_id=? and exists
          (select 1 from co_feed_outputs where monitor_id=? and generation=?)`,args:[id,id,generation]}],"write");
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
        and not exists(select 1 from co_shopify_outputs s where s.monitor_id=f.id and
          (e.connections<=0 or s.sync_at is null or s.sync_at+22500000<=? or not exists(
            select 1 from co_members m where m.agency_id=f.agency_id and m.user_id=s.authorized_by and m.role='owner')))
        and o.checked_at+f.interval_hours*3600000+900000>?
        and ${member ? "exists(select 1 from co_members m where m.agency_id=f.agency_id and m.user_id=?)" : "o.password_hash=?"}`,
    args:[id,now,now,member ? auth.uid : hash(auth.password)],
  });
  return result.rows[0]?.csv as string | null | undefined;
}
