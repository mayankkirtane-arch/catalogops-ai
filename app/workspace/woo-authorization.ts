import { createHash,randomBytes } from "node:crypto";
import type { Client } from "@libsql/client";
import { encryptSecret,decryptSecret } from "./provider-api.ts";
import { validWooKeys,wooOrigin,type WooKeys } from "./woo-api.ts";

const hash=(state:string)=>createHash("sha256").update(state).digest("hex");
const validState=(state:string)=>/^[A-Za-z0-9_-]{43}$/.test(state);
const context=(digest:string)=>"woo-authorization:"+digest;
function key(){
  const value=process.env.INTEGRATION_ENCRYPTION_KEY?.trim()??"";
  if(!/^[a-f0-9]{64}$/i.test(value))throw Error("Integration encryption is not configured.");
  return Buffer.from(value,"hex");
}

export async function beginWooAuthorization(db:Client,user:string,agency:string,client:string,input:string,currency:string,base:string) {
  const origin=wooOrigin(input);key();
  if(!/^[A-Z]{3}$/.test(currency)||new URL(base).protocol!=="https:")throw Error("Invalid settings.");
  const state=randomBytes(32).toString("base64url"),digest=hash(state),now=Date.now();
  await db.execute({sql:"delete from co_woo_authorizations where expires_at<=?",args:[now]});
  const result=await db.execute({sql:`insert into co_woo_authorizations(state_hash,user_id,agency_id,client_id,origin,currency,expires_at)
    select ?,?,c.agency_id,c.id,?,?,? from co_clients c join co_entitlements e on e.agency_id=c.agency_id
    where c.agency_id=? and c.id=? and exists(select 1 from co_members m where m.agency_id=c.agency_id and m.user_id=? and m.role='owner')
    and e.connections>(select count(*) from co_provider_connections where agency_id=c.agency_id)+(select count(*) from co_woo_connections where agency_id=c.agency_id)
    and not exists(select 1 from co_woo_connections where agency_id=c.agency_id and client_id=c.id)
    on conflict(agency_id,client_id) do update set state_hash=excluded.state_hash,user_id=excluded.user_id,
      origin=excluded.origin,currency=excluded.currency,credentials=null,expires_at=excluded.expires_at`,
    args:[digest,user,origin,currency,now+600000,agency,client,user]});
  if(result.rowsAffected!==1)return null;
  const url=new URL("/wc-auth/v1/authorize",origin);
  url.search=new URLSearchParams({app_name:"CatalogOps AI",scope:"read",user_id:state,
    return_url:base+"/api/integrations/woocommerce/return",callback_url:base+"/api/integrations/woocommerce/callback"}).toString();
  return url.href;
}

export async function receiveWooAuthorization(db:Client,state:string,keys:WooKeys,permissions:string) {
  if(!validState(state)||permissions!=="read"||!validWooKeys(keys))return false;
  const digest=hash(state),encrypted=encryptSecret(JSON.stringify(keys),key(),context(digest));
  const result=await db.execute({sql:`update co_woo_authorizations set credentials=? where state_hash=? and expires_at>? and credentials is null`,
    args:[encrypted,digest,Date.now()]});
  return result.rowsAffected===1;
}

export async function takeWooAuthorization(db:Client,user:string,state:string) {
  if(!validState(state))return null;
  const digest=hash(state);
  const result=await db.execute({sql:`delete from co_woo_authorizations where state_hash=? and user_id=? and expires_at>?
    and credentials is not null and exists(select 1 from co_members m where m.agency_id=co_woo_authorizations.agency_id
      and m.user_id=? and m.role='owner') returning agency_id,client_id,origin,currency,credentials`,
    args:[digest,user,Date.now(),user]});
  const row=result.rows[0];if(!row)return null;
  return {agency:String(row.agency_id),client:String(row.client_id),origin:String(row.origin),currency:String(row.currency),
    keys:JSON.parse(decryptSecret(String(row.credentials),key(),context(digest))) as WooKeys};
}
