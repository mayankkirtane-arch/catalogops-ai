import type { Client } from "@libsql/client";
import { parsePriority, type CheckSummary } from "../audit.ts";
import { decryptSecret, encryptSecret } from "./provider-api.ts";

const endpoints = {
  openai:"https://api.openai.com/v1/chat/completions",
  anthropic:"https://api.anthropic.com/v1/chat/completions",
  google:"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  xai:"https://api.x.ai/v1/chat/completions",
};
type Provider = keyof typeof endpoints;
const owner = "exists(select 1 from co_members m where m.agency_id=c.agency_id and m.user_id=? and m.role='owner')";
const context = (agency:string,client:string,provider:string) => JSON.stringify(["priority",agency,client,provider]);

function encryptionKey() {
  const hex = process.env.INTEGRATION_ENCRYPTION_KEY?.trim() ?? "";
  return /^[a-f0-9]{64}$/i.test(hex) ? Buffer.from(hex,"hex") : null;
}

export function priorityModel(db:Client,uid:string) {
  return {
    async settings(agency:string,client:string) {
      const result=await db.execute({
        sql:`select provider,model,daily_limit,case when usage_day=date('now') then calls else 0 end used
          from co_priority_models c where agency_id=? and client_id=? and ${owner}`,
        args:[agency,client,uid],
      });
      return {available:!!encryptionKey(),value:result.rows[0]};
    },
    async remove(agency:string,client:string) {
      const result=await db.execute({
        sql:`delete from co_priority_models as c where agency_id=? and client_id=? and ${owner}`,
        args:[agency,client,uid],
      });
      return result.rowsAffected===1;
    },
    async save(agency:string,client:string,provider:string,model:string,secret:string,limit:number) {
      const key=encryptionKey();
      if (!key || !Object.hasOwn(endpoints,provider) || !/^[\w.:-]{1,100}$/.test(model) ||
          !/^[!-~]{12,512}$/.test(secret) || !Number.isInteger(limit) || limit<1 || limit>100) return false;
      const result=await db.execute({
        sql:`insert into co_priority_models(agency_id,client_id,provider,model,encrypted_key,daily_limit)
          select c.agency_id,c.id,?,?,?,? from co_clients c where c.agency_id=? and c.id=? and ${owner}
          on conflict(agency_id,client_id) do update set provider=excluded.provider,model=excluded.model,
          encrypted_key=excluded.encrypted_key,daily_limit=excluded.daily_limit`,
        args:[provider,model,encryptSecret(secret,key,context(agency,client,provider)),limit,agency,client,uid],
      });
      return result.rowsAffected===1;
    },
  };
}

export async function rankChecks(db:Client,agency:string,client:string,groups:CheckSummary[],fetcher=fetch) {
  const fallback = {codes:groups.slice(0,3).map(group=>group.code),source:"CatalogOps"};
  const key=encryptionKey();
  if (groups.length<2 || !key) return fallback;
  try {
    // Reserve a request before calling the provider so parallel checks share the same daily cap.
    const {rows}=await db.execute({
      sql:`update co_priority_models set calls=case when usage_day=date('now') then calls+1 else 1 end,
        usage_day=date('now') where agency_id=? and client_id=? and (usage_day<>date('now') or calls<daily_limit)
        returning provider,model,encrypted_key`,
      args:[agency,client],
    });
    const row=rows[0];
    if (!row) return fallback;
    const provider=String(row.provider) as Provider;
    const secret=decryptSecret(String(row.encrypted_key),key,context(agency,client,provider));
    const counts=groups.map(({code,errors,warnings})=>({code,errors,warnings}));
    const response=await fetcher(endpoints[provider],{
      method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000),
      headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},
      body:JSON.stringify({
        model:row.model,
        ...(provider==="openai" ? {max_completion_tokens:256,store:false} : {max_tokens:256}),
        messages:[{role:"user",content:`Rank catalog errors ahead of warnings, prioritizing widespread listing issues. Return only a JSON array of the top ${fallback.codes.length} unique code strings from ${JSON.stringify(counts)}`}],
      }),
    });
    if (!response.ok) throw new Error("Provider unavailable");
    const content=(await response.json()).choices?.[0]?.message?.content;
    const codes=parsePriority(JSON.parse(content),groups.map(group=>group.code));
    if (!codes) throw new Error("Invalid ranking");
    return {codes,source:String(row.model)};
  } catch {
    return {...fallback,source:"CatalogOps · AI ranking unavailable"};
  }
}
