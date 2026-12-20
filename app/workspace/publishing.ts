import type { Client } from "@libsql/client";
import { decryptCredentials, providerConfig, stateHash, type Provider } from "./provider-api.ts";
import { destination, titleAPI, titleChange, type TitleChange } from "./publish-api.ts";

type Connection={id:string;provider:Provider;target:string;credentials:string;last_sync:number;csv:string;
  approved:string|null;revision:number|null;lease_until:number};
type Entry={id:string;connection_id:string;provider:Provider;target:string;source:string;item:string;product_id:string;
  revision:number;before_title:string;after_title:string;actor:string;created_at:number;verified_at:number|null;rollback_of:string|null;change_field:"title"|"price";currency:string};
type Intent="publish"|"rollback"|"verify";
const access=`exists(select 1 from co_members m where m.agency_id=c.agency_id and m.user_id=? and m.role='owner')
  and exists(select 1 from co_entitlements e where e.agency_id=c.agency_id and e.connections>0)`;
const enabled=()=>!!(process.env.CATALOGOPS_SHOPIFY_PUBLISH_SHOP || process.env.CATALOGOPS_MERCHANT_PUBLISH_SOURCE);

function proposal(c:Connection, history:Entry[]) {
  const source=destination(c.provider,c.target);
  if (!source || !c.approved || !c.revision || !c.csv ||
    history.some(h=>h.provider===c.provider && (h.revision===c.revision || !h.verified_at))) return null;
  const change=titleChange(c.provider,c.target,source,c.csv,c.approved);
  if (!change) return null;
  return {connection:c.id,revision:c.revision,target:c.target,provider:c.provider,change,
    digest:stateHash(JSON.stringify([c.id,c.last_sync,c.revision,change]))};
}

export function publishing(db:Client, uid:string, baseURL:string) {
  async function load(agency:string,client:string) {
    if (!enabled()) return null;
    const [connections,events]=await db.batch([
      {sql:`select c.id,c.target,c.provider,c.credentials,c.last_sync,c.lease_until,
        case when c.last_error is null and json_extract(c.summary,'$.partial')=0
          and length(cast(c.csv as blob))<=524288 then c.csv end csv,
        v.revision,v.csv approved
        from co_provider_connections c
        left join co_catalog_versions v on v.agency_id=c.agency_id and v.client_id=c.client_id
          and v.revision=(select max(revision) from co_catalog_versions where agency_id=c.agency_id and client_id=c.client_id)
          and exists(select 1 from co_catalog_reviews r where r.version_id=v.id and r.status='approved'
            and r.agency_id=c.agency_id and r.client_id=c.client_id and r.decided_by<>v.created_by)
        where c.agency_id=? and c.client_id=? and ${access}`,args:[agency,client,uid]},
      {sql:`select c.* from co_publications c where c.agency_id=? and c.client_id=? and ${access}
        order by c.created_at desc,c.rowid desc limit 50`,args:[agency,client,uid]},
    ],"read");
    const rows=(connections.rows as unknown as Connection[]).filter(c=>destination(c.provider,c.target));
    const history=events.rows as unknown as Entry[];
    return {rows,history};
  }

  async function view(agency:string,client:string) {
    const data=await load(agency,client);
    if (!data?.rows.length) return null;
    const {rows,history}=data;
    const proposals=rows.map(c=>proposal(c,history)).filter(p=>p!==null);
    const entries=history.slice(0,10).map(h=>({...h,
      active:rows.some(c=>c.id===h.connection_id && destination(c.provider,c.target)===h.source) &&
        history.find(e=>e.provider===h.provider)?.id===h.id}));
    const policyRows=await db.execute({sql:`select p.connection_id,p.target from co_publish_automation p
      join co_provider_connections c on c.id=p.connection_id and c.agency_id=p.agency_id and c.client_id=p.client_id
      where p.agency_id=? and p.client_id=? and p.target=c.target and p.provider=c.provider and ${access}`,
      args:[agency,client,uid]});
    return {proposals,entries,policies:policyRows.rows.map(r=>({connection:String(r.connection_id),target:String(r.target)}))};
  }

  async function run(agency:string,client:string,connection:string,intent:Intent,proof:string,fetcher:typeof fetch=fetch,automated=false) {
    const data=await load(agency,client);
    const c=data?.rows.find(row=>row.id===connection);
    if (!c || !data) return "blocked";
    let change:TitleChange, revision:number, previous:Entry|undefined;
    if (intent==="publish") {
      const p=proposal(c,data.history);
      if (!p || proof!==p.digest) return "blocked";
      change=p.change;
      revision=p.revision;
    } else {
      previous=data.history.find(h=>h.provider===c.provider);
      if (!previous || previous.id!==proof || previous.connection_id!==c.id ||
        previous.source!==destination(c.provider,c.target)) return "blocked";
      const undo=intent==="rollback";
      if (undo ? (!previous.verified_at || previous.rollback_of) : previous.verified_at) return "blocked";
      revision=previous.revision;
      change={item:previous.item,source:previous.source,
        before:undo?previous.after_title:previous.before_title,after:undo?previous.before_title:previous.after_title,
        ...(previous.change_field==="price"?{field:"price" as const,currency:previous.currency}:{})};
    }
    const config=providerConfig(c.provider,baseURL);
    if (!config) return "blocked";
    const creds=decryptCredentials(c.credentials,config.key,JSON.stringify([agency,client,c.provider,c.target]));
    if (creds.expires<Date.now()+90000) return "refresh";
    const api=titleAPI({provider:c.provider,target:c.target,access:creds.access},change,fetcher);
    const consent=automated ? `exists(select 1 from co_publish_automation p where p.connection_id=c.id
      and p.agency_id=c.agency_id and p.client_id=c.client_id and p.provider=c.provider and p.target=c.target and p.actor=?)` : "1=1";
    const until=Date.now()+90000;
    // Reserve the provider without firing the sync-completion trigger or rotating credentials.
    const lock=await db.execute({sql:`update co_provider_connections as c set lease_until=?
      where id=? and agency_id=? and client_id=? and lease_until<=? and lease_token is null
      and last_sync=? and credentials=? and ${access} and ${consent}`,
      args:[until,c.id,agency,client,Date.now(),c.last_sync,c.credentials,uid,...(automated?[uid]:[])]});
    if (!lock.rowsAffected) return "blocked";
    let recorded=intent==="verify";
    try {
      const live=await api.read();
      if (previous && previous.product_id!==live.productId) return "blocked";
      let id=proof;
      if (intent!=="verify") {
        if (c.provider==="shopify" && live.draft!==true) return "draftRequired";
        if (live.title!==change.before) return "conflict";
        if (live.writable===false) return "permission";
        id=crypto.randomUUID();
        const now=Date.now();
        // Reserve the exact change before sending it. A lost response must never cause a second write.
        const saved=await db.execute({sql:`insert into co_publications
          (id,agency_id,client_id,connection_id,provider,target,source,item,product_id,revision,actor,
           before_title,after_title,created_at,rollback_of,change_field,currency)
          select ?,c.agency_id,c.client_id,c.id,c.provider,c.target,?,?,?,?,?,?,?,?,?,?,?
          from co_provider_connections c where c.id=? and c.agency_id=? and c.client_id=?
          and c.lease_until=? and c.lease_until>? and ${access} and ${consent}
          and (case when ?='publish' then
            c.last_error is null and exists(select 1 from co_catalog_versions v join co_catalog_reviews r on r.version_id=v.id
              where v.agency_id=c.agency_id and v.client_id=c.client_id and v.revision=? and r.status='approved'
              and v.revision=(select max(revision) from co_catalog_versions where agency_id=c.agency_id and client_id=c.client_id))
          else ?=(select id from co_publications where agency_id=c.agency_id and client_id=c.client_id
            and provider=c.provider order by created_at desc,rowid desc limit 1) end)
          on conflict do nothing`,
          args:[id,change.source,change.item,live.productId,revision,uid,change.before,change.after,now,previous?.id??null,change.field??"title",change.currency??"",
            c.id,agency,client,until,now+30000,uid,...(automated?[uid]:[]),intent,revision,previous?.id??null]});
        if (!saved.rowsAffected) return "blocked";
        recorded=true;
        await api.write(live.productId,change.after);
      }
      const observed=intent==="verify"?live:await api.read();
      if (observed.productId!==live.productId || observed.title!==change.after) return "unconfirmed";
      const verified=await db.execute({sql:`update co_publications set verified_at=?
        where id=? and connection_id=? and verified_at is null`,args:[Date.now(),id,c.id]});
      return verified.rowsAffected?"verified":"unconfirmed";
    } catch {
      return recorded?"unconfirmed":"unavailable";
    } finally {
      await db.execute({sql:"update co_provider_connections set lease_until=0 where id=? and lease_until=? and lease_token is null",args:[c.id,until]});
    }
  }
  async function setAutomation(agency:string,client:string,connection:string,on:boolean) {
    if (!enabled()) return false;
    if (!on) {
      const result=await db.execute({sql:`delete from co_publish_automation where agency_id=? and client_id=?
        and connection_id=? and exists(select 1 from co_members m where m.agency_id=co_publish_automation.agency_id
        and m.user_id=? and m.role='owner')`,args:[agency,client,connection,uid]});
      return result.rowsAffected>0;
    }
    const data=await load(agency,client);
    const c=data?.rows.find(row=>row.id===connection);
    if (!c || !proposal(c,data!.history)) return false;
    const result=await db.execute({sql:`insert into co_publish_automation
      (connection_id,agency_id,client_id,provider,target,actor,enabled_at)
      select c.id,c.agency_id,c.client_id,c.provider,c.target,?,? from co_provider_connections c
      where c.id=? and c.agency_id=? and c.client_id=? and c.target=? and ${access}
      on conflict(connection_id) do update set actor=excluded.actor,enabled_at=excluded.enabled_at,
      provider=excluded.provider,target=excluded.target,last_revision=null,attempts=0,last_attempt=null`,
      args:[uid,Date.now(),connection,agency,client,c.target,uid]});
    return result.rowsAffected>0;
  }
  return {view,run,setAutomation};
}

// Only re-read an uncertain result. A worker must never resend the mutation.
export async function checkPublications(db:Client,baseURL:string,fetcher:typeof fetch=fetch,now=Date.now()) {
  if (!enabled()) return {checked:0,failed:0};
  const due=await db.execute({sql:`update co_publications set attempts=attempts+1,last_check=?
    where id in (select p.id from co_publications p join co_provider_connections c on c.id=p.connection_id
      join co_members m on m.agency_id=p.agency_id and m.user_id=p.actor and m.role='owner'
      join co_entitlements e on e.agency_id=p.agency_id and e.connections>0
      where p.verified_at is null and p.attempts<3 and coalesce(p.last_check,p.created_at)<=?
      and c.lease_until<=? and ((p.provider='shopify' and p.target=?) or (p.provider='merchant' and p.source=?))
      order by coalesce(p.last_check,p.created_at) limit 2)
    returning id,agency_id,client_id,connection_id,actor`,
    args:[now,now-300000,now,process.env.CATALOGOPS_SHOPIFY_PUBLISH_SHOP??"",process.env.CATALOGOPS_MERCHANT_PUBLISH_SOURCE??""]});
  const results=await Promise.allSettled(due.rows.map(row=>publishing(db,String(row.actor),baseURL)
    .run(String(row.agency_id),String(row.client_id),String(row.connection_id),"verify",String(row.id),fetcher)));
  return {checked:results.length,failed:results.filter(r=>r.status==="rejected" || r.value!=="verified").length};
}
