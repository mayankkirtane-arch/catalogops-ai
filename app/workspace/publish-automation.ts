import type { Client } from "@libsql/client";
import { publishing } from "./publishing.ts";

// Claim each approved revision at most three times, with a five-minute cooldown.
// The publishing path independently checks consented target, permissions, approval,
// live identity and value, and reserves the mutation before sending it.
export async function claimPublishAttempt(db:Client, connection:string, agency:string, client:string,
  actor:string, target:string, revision:number, now:number) {
  const result=await db.execute({sql:`update co_publish_automation as p set
    attempts=case when last_revision is ? then attempts+1 else 1 end,
    last_revision=?,last_attempt=?
    where connection_id=? and agency_id=? and client_id=? and actor=? and target=?
      and (last_revision is not ? or (attempts<3 and coalesce(last_attempt,0)<=?))
      and exists(select 1 from co_members m where m.agency_id=p.agency_id and m.user_id=p.actor and m.role='owner')
      and exists(select 1 from co_entitlements e where e.agency_id=p.agency_id and e.connections>0)
      and exists(select 1 from co_provider_connections c where c.id=p.connection_id
        and c.agency_id=p.agency_id and c.client_id=p.client_id and c.target=p.target and c.provider=p.provider)
      and exists(select 1 from co_catalog_versions v join co_catalog_reviews r on r.version_id=v.id
        where v.agency_id=p.agency_id and v.client_id=p.client_id and v.revision=?
        and r.status='approved' and r.decided_by<>v.created_by
        and v.revision=(select max(revision) from co_catalog_versions where agency_id=p.agency_id and client_id=p.client_id))
      `,args:[revision,revision,now,connection,agency,client,actor,target,revision,now-300000,revision]});
  return result.rowsAffected===1;
}

export async function runApprovedPublications(db:Client,baseURL:string,fetcher:typeof fetch=fetch,now=Date.now()) {
  if (!process.env.CATALOGOPS_SHOPIFY_PUBLISH_SHOP && !process.env.CATALOGOPS_MERCHANT_PUBLISH_SOURCE)
    return {checked:0,verified:0,failed:0};
  const policies=await db.execute(`select p.connection_id,p.agency_id,p.client_id,p.actor,p.target
    from co_publish_automation p join co_members m on m.agency_id=p.agency_id and m.user_id=p.actor and m.role='owner'
    join co_entitlements e on e.agency_id=p.agency_id and e.connections>0
    join co_provider_connections c on c.id=p.connection_id and c.target=p.target and c.provider=p.provider
    order by coalesce(p.last_attempt,0),p.connection_id limit 20`);
  let checked=0,verified=0,failed=0;
  for (const row of policies.rows) {
    const connection=String(row.connection_id), agency=String(row.agency_id), client=String(row.client_id);
    const actor=String(row.actor), target=String(row.target);
    try {
      const service=publishing(db,actor,baseURL);
      const view=await service.view(agency,client);
      const proposal=view?.proposals.find(p=>p.connection===connection && p.target===target);
      if (!proposal || !await claimPublishAttempt(db,connection,agency,client,actor,target,proposal.revision,now)) continue;
      checked++;
      const result=await service.run(agency,client,connection,"publish",proposal.digest,fetcher,true);
      if (result==="verified") verified++; else failed++;
    } catch { failed++; }
  }
  return {checked,verified,failed};
}
