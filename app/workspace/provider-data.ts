import type { Client } from "@libsql/client";
import { registerMerchantProject, inventoryConsentAllowed, verifyShopifyInventoryAccess, authorizationURL, decryptCredentials, encryptCredentials, exchangeCode, fetchProviderCatalog, newNonce, providerConfig, providerSetup, ProviderRequestError, refreshCredentials, stateHash, validTarget, verifyShopifyCallback, type Provider, type ProviderSummary } from "./provider-api.ts";
import { catalogBytes } from "./catalog-data.ts";

type Pending={inventory_requested:number;state_hash:string;agency_id:string;client_id:string;user_id:string;provider:Provider;target:string;verifier:string};
type Connection={id:string;agency_id:string;client_id:string;provider:Provider;target:string;credentials:string;lease_token:string;last_sync:number|null};
const access=(alias:string,level:"read"|"write"|"owner"="read")=>`exists(select 1 from co_members m where m.agency_id=${alias}.agency_id and m.user_id=?${level==="owner"?" and m.role='owner'":level==="write"?" and m.role in ('owner','editor')":""})`;
const context=(r:{agency_id:string;client_id:string;provider:Provider;target:string})=>JSON.stringify([r.agency_id,r.client_id,r.provider,r.target]);
const failureMessage=(error:unknown)=>error instanceof ProviderRequestError ? error.status===401||error.status===403 ? "Provider denied access. Check account permissions or reconnect." : error.status===429?"Provider rate limit reached. Try again later.":`Provider returned HTTP ${error.status}. Try again later.` : "Could not sync the provider catalog. Check the connection and try again.";

export async function syncDueConnections(db:Client,baseURL:string,fetcher:typeof fetch=fetch) {
  const now = Date.now();
  const due = await db.execute({
    sql:`select c.id,m.user_id from co_sync_schedules s
      join co_provider_connections c on c.id=s.connection_id
      join co_members m on m.agency_id=c.agency_id and m.role='owner'
      join co_entitlements e on e.agency_id=c.agency_id
      where s.next_sync<=? and c.lease_until<=? and coalesce(c.last_attempt,0)<=?
        and e.connections>0 and s.hours>=e.min_hours order by s.next_sync limit 5`,
    args:[now,now,now-60000],
  });
  const results = await Promise.allSettled(due.rows.map(row =>
    integrationData(db,String(row.user_id),baseURL).sync(String(row.id),fetcher,true)));
  return {
    synced:results.filter(r=>r.status==="fulfilled" && r.value?.ok).length,
    failed:results.filter(r=>r.status==="rejected" || r.value?.ok===false).length,
  };
}

export function integrationData(db:Client,userId:string,baseURL:string){
  return {
    async list(agency:string,client:string){
      const result=await db.execute({sql:`select id,provider,target,last_sync,last_attempt,last_error,summary,lease_until,s.hours,s.next_sync,s.failures,length(cast(csv as blob)) as bytes from co_provider_connections c left join co_sync_schedules s on s.connection_id=c.id where agency_id=? and client_id=? and ${access("c")} order by provider`,args:[agency,client,userId]});
      return result.rows.map(row=>{
        const summary=row.summary?JSON.parse(String(row.summary)) as ProviderSummary:null;
        const lastSync=row.last_sync===null?null:Number(row.last_sync);
        const lastError=row.last_error?String(row.last_error):null;
        const busy=Number(row.lease_until)>Date.now();
        const canImport=Boolean(lastSync && !busy && !lastError && summary?.csvAvailable && !summary.partial &&
          summary.variants>0 && row.bytes && Number(row.bytes)<=catalogBytes);
        return {hours:Number(row.hours),nextSync:Number(row.next_sync),failures:Number(row.failures),id:String(row.id),provider:String(row.provider) as Provider,target:String(row.target),lastSync,lastError,summary,busy,canImport};
      });
    },
    async begin(agency:string,client:string,provider:Provider,input:string,write=false,inventory=false,registrationEmail=""){
      const config=providerConfig(provider,baseURL);if(!config||!providerSetup(provider,baseURL).ready)return null;
      const target=validTarget(provider,input);
      if (inventory && (provider!=="shopify" || !inventoryConsentAllowed(target))) return null;
      if(registrationEmail && (provider!=="merchant" || registrationEmail.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registrationEmail)))return null;
      const state=newNonce(),verifier=newNonce(),now=Date.now();
      const storedVerifier=registrationEmail?JSON.stringify({verifier,registrationEmail}):verifier;
      const [,inserted]=await db.batch([
        {sql:"delete from co_provider_oauth where expires_at<=?",args:[now]},
        {sql:`insert into co_provider_oauth(state_hash,agency_id,client_id,user_id,provider,target,verifier,expires_at,inventory_requested)
          select ?,c.agency_id,c.id,?,?,?,?,?,? from co_clients c where c.agency_id=? and c.id=? and ${access("c","owner")}
          and not exists(select 1 from co_provider_connections x where (x.provider=? and x.target=?) or (x.agency_id=c.agency_id and x.client_id=c.id and x.provider=?)) on conflict do nothing`,args:[stateHash(state),userId,provider,target,storedVerifier,now+600000,Number(inventory),agency,client,userId,provider,target,provider]},
      ],"write");
      return inserted.rowsAffected?authorizationURL(provider,target,config,state,verifier,write,inventory):null;
    },
    async finish(provider:Provider,query:URLSearchParams,fetcher:typeof fetch=fetch):Promise<{agency:string;client:string;ok:boolean;reason?:string}|null>{
      const state=query.get("state")??"";if(!/^[A-Za-z0-9_-]{43}$/.test(state)||query.getAll("state").length!==1)return null;
      const claimed=await db.execute({sql:`update co_provider_oauth as c set claimed=1,expires_at=? where state_hash=? and user_id=? and provider=? and expires_at>? and claimed=0 and ${access("c","owner")} returning *`,args:[Date.now()+180000,stateHash(state),userId,provider,Date.now(),userId]});
      const pending=claimed.rows[0] as unknown as Pending|undefined;if(!pending)return null;
      const destination={agency:pending.agency_id,client:pending.client_id};
      let stage="authorization";
      try{
        const config=providerConfig(provider,baseURL),code=query.get("code");
        if(query.get("error")==="access_denied")return {...destination,ok:false,reason:"cancelled"};
        if(!config||!code||code.length>4096||query.getAll("code").length!==1||query.has("error")||(provider==="shopify"&&!verifyShopifyCallback(query,config.secret,pending.target)))return {...destination,ok:false,reason:"authorization"};
        const options: {verifier:string;registrationEmail?:string}=pending.verifier.startsWith("{")?JSON.parse(pending.verifier):{verifier:pending.verifier};
          const credentials=await exchangeCode(provider,pending.target,config,code,options.verifier,fetcher);
          if(provider==="merchant" && options.registrationEmail){
            stage="registration";
            await registerMerchantProject(pending.target,credentials.access,options.registrationEmail,fetcher);
          }
        if (pending.inventory_requested && (provider!=="shopify" || !inventoryConsentAllowed(pending.target) ||
          !await verifyShopifyInventoryAccess(pending.target,credentials.access,fetcher))) {
          return {...destination,ok:false,reason:"inventory-scope"};
        }
        // Prove access to the selected account before reserving its unique connection.
        stage="first-sync";
        const snapshot=await fetchProviderCatalog(provider,pending.target,credentials.access,fetcher);
        const now=Date.now();
        stage="connection";
        const result=await db.execute({sql:`insert into co_provider_connections(id,agency_id,client_id,provider,target,credentials,created_at,last_attempt,last_sync,summary,csv,inventory_enabled)
          select ?,c.agency_id,c.id,?,?,?,?,?,?,?,?,? from co_clients c where c.agency_id=? and c.id=? and ${access("c","owner")}
          and exists(select 1 from co_provider_oauth where state_hash=? and claimed=1 and expires_at>?)
          on conflict do nothing`,args:[crypto.randomUUID(),provider,pending.target,encryptCredentials(credentials,config.key,context(pending)),now,now,now,JSON.stringify(snapshot.summary),snapshot.csv,Number(Boolean(pending.inventory_requested)),pending.agency_id,pending.client_id,userId,pending.state_hash,now]});
        return result.rowsAffected ? {...destination,ok:true} : {...destination,ok:false,reason:stage};
      }catch(error){
        if(error instanceof ProviderRequestError){
          if(error.status===429)stage="limited";
          else if(stage==="registration"){
            const reason=["ALREADY_REGISTERED","PERMISSION_DENIED","UNAUTHENTICATED","INVALID_ARGUMENT","FAILED_PRECONDITION","NOT_FOUND","ALREADY_EXISTS"].includes(error.reason)?error.reason:"";
            stage=reason?"registration-"+reason:"registration-http-"+error.status;
          }
          else if(stage==="first-sync"&&[401,403,404].includes(error.status))stage="account";
        }
        return {...destination,ok:false,reason:stage};
      }finally{await db.execute({sql:"delete from co_provider_oauth where state_hash=?",args:[pending.state_hash]});}
    },
    async schedule(id:string,hours:number) {
      if (![0,1,6,12,24].includes(hours)) return false;
      const result = hours===0 ? await db.execute({
        sql:`delete from co_sync_schedules where connection_id in
          (select c.id from co_provider_connections c where c.id=? and ${access("c","owner")})`,
        args:[id,userId],
      }) : await db.execute({
        sql:`insert into co_sync_schedules(connection_id,hours,next_sync)
          select c.id,?,max(?,coalesce(c.last_attempt,0)+60000) from co_provider_connections c
          join co_entitlements e on e.agency_id=c.agency_id
          where c.id=? and ${access("c","owner")} and e.connections>0 and e.min_hours<=?
          on conflict(connection_id) do update set hours=excluded.hours,next_sync=excluded.next_sync,failures=0`,
        args:[hours,Date.now(),id,userId,hours],
      });
      return result.rowsAffected===1;
    },
    async sync(id:string,fetcher:typeof fetch=fetch,scheduled=false){
      const now=Date.now(),lease=newNonce();
      const claimed=await db.execute({sql:`update co_provider_connections as c set lease_token=?,lease_until=?,last_attempt=? where id=? and lease_until<=? and (last_attempt is null or last_attempt<=?) and exists(select 1 from co_entitlements e where e.agency_id=c.agency_id and e.connections>0) and ${access("c",scheduled?"owner":"write")}
        ${scheduled ? `and exists(select 1 from co_sync_schedules s join co_entitlements e on e.agency_id=c.agency_id
          where s.connection_id=c.id and s.next_sync<=? and s.hours>=e.min_hours)` : ""}
        returning *`,args:[lease,now+180000,now,id,now,now-60000,userId,...(scheduled?[now]:[])]});
      const row=claimed.rows[0] as unknown as Connection|undefined;if(!row)return null;
      let error:string|null=null;
      try{
        const config=providerConfig(row.provider,baseURL);if(!config)throw new Error("Missing provider configuration.");
        let credentials=decryptCredentials(row.credentials,config.key,context(row));
        if(credentials.expires<=Date.now()+60000){
          credentials=await refreshCredentials(row.provider,row.target,config,credentials,fetcher);
          // Persist the rotated refresh token before querying products.
          const updated=await db.execute({sql:"update co_provider_connections set credentials=? where id=? and lease_token=?",args:[encryptCredentials(credentials,config.key,context(row)),id,lease]});
          if(!updated.rowsAffected)throw new Error("Sync lease expired.");
        }
        const data=await fetchProviderCatalog(row.provider,row.target,credentials.access,fetcher);
        const result=await db.execute({sql:"update co_provider_connections set summary=?,csv=?,last_sync=?,last_error=null,lease_token=null,lease_until=0 where id=? and lease_token=?",args:[JSON.stringify(data.summary),data.csv,Date.now(),id,lease]});
        return result.rowsAffected?{ok:true}:null;
      }catch(e){error=failureMessage(e);await db.execute({sql:"update co_provider_connections set last_error=?,lease_token=null,lease_until=0 where id=? and lease_token=?",args:[error,id,lease]});return {ok:false,error};}
    },
    async disconnect(id:string){
      const result=await db.execute({sql:`delete from co_provider_connections as c where id=? and lease_until<=? and ${access("c","owner")}`,args:[id,Date.now(),userId]});return result.rowsAffected>0;
    },
    async download(id:string){
      const result=await db.execute({sql:`select provider,csv from co_provider_connections c where id=? and ${access("c")}`,args:[id,userId]});const row=result.rows[0];return row&&typeof row.csv==="string"?{provider:String(row.provider),csv:row.csv}:null;
    },
  };
}
