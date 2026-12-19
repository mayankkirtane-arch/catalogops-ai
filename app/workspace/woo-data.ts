import type { Client } from "@libsql/client";
import { randomUUID } from "node:crypto";
import { decryptSecret,encryptSecret } from "./provider-api.ts";
import { validWooKeys,wooOrigin,wooSnapshot,type WooKeys } from "./woo-api.ts";

const membership=(alias:string,owner=false)=>`exists(select 1 from co_members m where m.agency_id=${alias}.agency_id and m.user_id=? ${owner?"and m.role='owner'":""})`;
function encryptionKey(){
  const key=process.env.INTEGRATION_ENCRYPTION_KEY?.trim()??"";
  if(!/^[a-f0-9]{64}$/i.test(key))throw new Error("Integration encryption is not configured.");
  return Buffer.from(key,"hex");
}
const context=(agency:string,client:string,origin:string)=>JSON.stringify(["woocommerce",agency,client,origin]);

export function wooData(db:Client,user:string) {
  return {
    async list(agency:string,client:string){
      const r=await db.execute({sql:`select id,origin,currency,rows_count,last_sync,last_error,lease_until from co_woo_connections c
        where agency_id=? and client_id=? and ${membership("c")}`,args:[agency,client,user]});
      return r.rows[0] as unknown as {id:string;origin:string;currency:string;rows_count:number;last_sync:number|null;last_error:string|null;lease_until:number}|undefined;
    },
    async connect(agency:string,client:string,input:string,currency:string,keys:WooKeys,read:typeof wooSnapshot=wooSnapshot){
      const origin=wooOrigin(input),key=encryptionKey();
      if(!validWooKeys(keys)||!/^[A-Z]{3}$/.test(currency))return false;
      const allowed=await db.execute({sql:`select c.id from co_clients c join co_entitlements e on e.agency_id=c.agency_id
        where c.agency_id=? and c.id=? and ${membership("c",true)} and e.connections>
        (select count(*) from co_provider_connections where agency_id=c.agency_id)+(select count(*) from co_woo_connections where agency_id=c.agency_id)
        and not exists(select 1 from co_woo_connections w where w.agency_id=c.agency_id and w.client_id=c.id)`,args:[agency,client,user]});
      if(!allowed.rows.length)return false;
      const snapshot=await read(origin,keys,currency);
      const encrypted=encryptSecret(JSON.stringify(keys),key,context(agency,client,origin)),now=Date.now();
      const r=await db.execute({sql:`insert into co_woo_connections(id,agency_id,client_id,origin,currency,credentials,csv,rows_count,last_sync,created_at)
        select ?,c.agency_id,c.id,?,?,?,?,?,?,? from co_clients c where c.agency_id=? and c.id=? and ${membership("c",true)}
        on conflict do nothing`,args:[randomUUID(),origin,currency,encrypted,snapshot.csv,snapshot.count,now,now,agency,client,user]});
      return r.rowsAffected===1;
    },
    async sync(id:string,read:typeof wooSnapshot=wooSnapshot){
      const lease=randomUUID(),now=Date.now();
      const r=await db.execute({sql:`update co_woo_connections as c set lease_token=?,lease_until=?,last_attempt=?
        where id=? and lease_until<=? and coalesce(last_attempt,0)<=? and ${membership("c",true)} returning *`,
        args:[lease,now+180000,now,id,now,now-60000,user]});
      const row=r.rows[0];if(!row)return false;
      try{
        const keys=JSON.parse(decryptSecret(String(row.credentials),encryptionKey(),context(String(row.agency_id),String(row.client_id),String(row.origin)))) as WooKeys;
        const snapshot=await read(String(row.origin),keys,String(row.currency));
        const result=await db.execute({sql:"update co_woo_connections set csv=?,rows_count=?,last_sync=?,last_error=null,lease_token=null,lease_until=0 where id=? and lease_token=?",
          args:[snapshot.csv,snapshot.count,Date.now(),id,lease]});
        return result.rowsAffected===1;
      }catch{
        await db.execute({sql:"update co_woo_connections set last_error=?,lease_token=null,lease_until=0 where id=? and lease_token=?",
          args:["Sync failed. Check store access and catalog size.",id,lease]});return false;
      }
    },
    async snapshot(agency:string,client:string,id:string,sync:number){
      const r=await db.execute({sql:`select csv from co_woo_connections c where agency_id=? and client_id=? and id=? and last_sync=?
        and last_error is null and lease_until<=? and rows_count>0 and ${membership("c",true)}`,args:[agency,client,id,sync,Date.now(),user]});
      return typeof r.rows[0]?.csv==="string"?r.rows[0].csv:null;
    },
    async disconnect(id:string){
      const r=await db.execute({sql:`delete from co_woo_connections as c where id=? and lease_until<=? and ${membership("c",true)}`,args:[id,Date.now(),user]});
      return r.rowsAffected===1;
    },
  };
}
