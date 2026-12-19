import type { Client } from "@libsql/client";
import { clientInventoryEnabled, decryptCredentials, providerConfig } from "./provider-api.ts";
import { inventoryAPI, validQuantity, validVariant } from "./inventory-api.ts";
import { parseFeed } from "../catalog.ts";

type Connection={id:string;target:string;credentials:string;csv:string;inventory_enabled:number};
type Proposal={id:string;connection_id:string;shop:string;variant_id:string;item_id:string;location_id:string;
  location_name:string;before_qty:number;after_qty:number;creator:string;reviewer:string|null;status:string;
  pilot_test:number;operation:"publish"|"restore";operation_key:string|null;created_at:number;updated_at:number};
const owner=(alias:string)=>`exists(select 1 from co_members m where m.agency_id=${alias}.agency_id and m.user_id=? and m.role='owner')`;
const writer=(alias:string)=>`exists(select 1 from co_members m where m.agency_id=${alias}.agency_id and m.user_id=? and m.role in ('owner','editor'))`;
const enabled=(shop:string)=>!!shop && process.env.CATALOGOPS_SHOPIFY_INVENTORY_SHOP===shop;
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export function inventoryData(db:Client,uid:string,baseURL:string) {
  async function connection(agency:string,client:string,fetcher:typeof fetch) {
    if (!uuid(agency)||!uuid(client)) return null;
    const result=await db.execute({sql:`select c.id,c.target,c.credentials,c.csv,c.inventory_enabled from co_provider_connections c
      where c.agency_id=? and c.client_id=? and c.provider='shopify' and ${owner("c")}
      and c.last_error is null and c.lease_until<=? and json_extract(c.summary,'$.partial')=0
      and exists(select 1 from co_entitlements e where e.agency_id=c.agency_id and e.connections>0)`,
      args:[agency,client,uid,Date.now()]});
    const c=result.rows[0] as unknown as Connection|undefined;
    if (!c || !(enabled(c.target) || (clientInventoryEnabled() && c.inventory_enabled===1)) || !c.csv) return null;
    const config=providerConfig("shopify",baseURL);
    if (!config) return null;
    const credentials=decryptCredentials(c.credentials,config.key,JSON.stringify([agency,client,"shopify",c.target]));
    if (credentials.expires<Date.now()+90000) return null;
    return {c,api:inventoryAPI(c.target,credentials.access,fetcher)};
  }
  async function lookup(agency:string,client:string,variant:string,fetcher:typeof fetch=fetch) {
    if (!validVariant(variant)) return null;
    const remote=await connection(agency,client,fetcher);
    if (!remote) return null;
    const feed=parseFeed(remote.c.csv), id=feed.headers.indexOf("Provider variant ID"), status=feed.headers.indexOf("Product status");
    if (id<0 || status<0 || !feed.records.some(r=>r.values[id]===variant && r.values[status]==="DRAFT")) return null;
    return {...await remote.api.levels(variant),singleDraft:feed.records.length===1,connection:remote.c.id,shop:remote.c.target};
  }
  async function propose(agency:string,client:string,variant:string,location:string,before:number,after:number,fetcher:typeof fetch=fetch,pilotTest=false) {
    const found=await lookup(agency,client,variant,fetcher);
    const level=found?.locations.find(l=>l.id===location);
    if (!found || !level || level.quantity!==before || !validQuantity(level.quantity,after)) return false;
    if (pilotTest && (!enabled(found.shop) || !found.singleDraft || found.locations.length!==1 || before!==0 || after!==1)) return false;
    const now=Date.now();
    const saved=await db.execute({sql:`insert into co_inventory_publications
      (id,agency_id,client_id,connection_id,shop,variant_id,item_id,location_id,location_name,
       before_qty,after_qty,creator,status,created_at,updated_at,pilot_test)
      select ?,c.agency_id,c.client_id,c.id,c.target,?,?,?,?,?,?,?,'pending',?,?,?
      from co_provider_connections c where c.id=? and c.agency_id=? and c.client_id=? and ${owner("c")}
      on conflict do nothing`,
      args:[crypto.randomUUID(),variant,found.item,location,level.name,level.quantity,after,uid,now,now,Number(pilotTest),found.connection,agency,client,uid]});
    return saved.rowsAffected===1;
  }
  async function list(agency:string,client:string) {
    if (!uuid(agency)||!uuid(client)) return [];
    const result=await db.execute({sql:`select p.* from co_inventory_publications p where p.agency_id=? and p.client_id=?
      and ${writer("p")} order by p.created_at desc limit 20`,args:[agency,client,uid]});
    return result.rows as unknown as Proposal[];
  }
  async function run(agency:string,client:string,id:string,intent:"approve"|"cancel"|"publish"|"restore"|"verify",fetcher:typeof fetch=fetch) {
    if (![agency,client,id].every(uuid)) return false;
    const now=Date.now();
    if (intent==="approve" || intent==="cancel") {
      const sql=intent==="approve"
        ? `update co_inventory_publications as p set status='approved',reviewer=?,updated_at=?
           where id=? and agency_id=? and client_id=? and status='pending' and creator<>? and created_at>? and ${writer("p")}`
        : `update co_inventory_publications as p set status='cancelled',updated_at=?
           where id=? and agency_id=? and client_id=? and status in ('pending','approved','conflict') and ${owner("p")}`;
      const args=intent==="approve"?[uid,now,id,agency,client,uid,now-3600000,uid]:[now,id,agency,client,uid];
      return (await db.execute({sql,args})).rowsAffected===1;
    }
    const result=await db.execute({sql:`select p.* from co_inventory_publications p where id=? and agency_id=? and client_id=?
      and ${owner("p")}`,args:[id,agency,client,uid]});
    const p=result.rows[0] as unknown as Proposal|undefined;
    if (!p) return false;
    // Verification never resends a mutation, including after a lost response.
    if (intent==="verify") {
      if (!["uncertain","publishing","restoring"].includes(p.status) || now-p.updated_at<60000) return false;
      const remote=await connection(agency,client,fetcher);
      if (!remote || remote.c.id!==p.connection_id || remote.c.target!==p.shop) return false;
      const live=await remote.api.levels(p.variant_id);
      const qty=live.locations.find(l=>l.id===p.location_id)?.quantity;
      if (live.item!==p.item_id || qty!==(p.operation==="publish"?p.after_qty:p.before_qty)) return false;
      return (await db.execute({sql:`update co_inventory_publications set status=?,updated_at=?
        where id=? and status=? and updated_at=?`,args:[p.operation==="publish"?"verified":"restored",now,id,p.status,p.updated_at]})).rowsAffected===1;
    }
    const restore=intent==="restore";
    if (intent!=="publish" && !restore) return false;
    if (restore?p.status!=="verified":p.status!=="approved" || now-p.created_at>=3600000) return false;
    const remote=await connection(agency,client,fetcher);
    if (!remote || remote.c.id!==p.connection_id || remote.c.target!==p.shop) return false;
    const key=crypto.randomUUID(), operation=restore?"restore":"publish";
    const claimed=await db.execute({sql:`update co_inventory_publications as p
      set status=?,operation=?,operation_key=?,updated_at=? where id=? and status=? and ${owner("p")}
      and (?=1 or (created_at>? and exists(select 1 from co_members m where m.agency_id=p.agency_id
        and m.user_id=p.reviewer and m.role in ('owner','editor') and m.user_id<>p.creator)))`,
      args:[restore?"restoring":"publishing",operation,key,now,id,restore?"verified":"approved",uid,Number(restore),now-3600000]});
    if (!claimed.rowsAffected) return false;
    const finish=async(status:string)=>db.execute({sql:`update co_inventory_publications set status=?,updated_at=?
      where id=? and operation_key=? and status in ('publishing','restoring')`,args:[status,Date.now(),id,key]});
    let sent=false;
    try {
      const live=await remote.api.levels(p.variant_id);
      const before=restore?p.after_qty:p.before_qty, after=restore?p.before_qty:p.after_qty;
      if ((p.pilot_test && (live.locations.length!==1 || p.before_qty!==0 || p.after_qty!==1)) ||
          live.item!==p.item_id || live.locations.find(l=>l.id===p.location_id)?.quantity!==before) {
        await finish(restore?"verified":"conflict"); return false;
      }
      sent=true;
      if (!await remote.api.set(p.item_id,p.location_id,before,after,key)) {
        await finish(restore?"verified":"conflict"); return false;
      }
      const observed=await remote.api.levels(p.variant_id);
      if (observed.item!==p.item_id || observed.locations.find(l=>l.id===p.location_id)?.quantity!==after) {
        await finish("uncertain"); return false;
      }
      await finish(restore?"restored":"verified"); return true;
    } catch {
      await finish(sent?"uncertain":restore?"verified":"conflict"); return false;
    }
  }
  return {lookup,propose,list,run};
}
