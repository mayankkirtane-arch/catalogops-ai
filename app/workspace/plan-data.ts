import type { Client } from "@libsql/client";
import { isPlan, plans } from "../plans.ts";

export async function agencyPlan(db:Client,agency:string,userId:string){
  const result=await db.execute({sql:`select e.plan,e.source,
    (select count(*) from co_clients where agency_id=e.agency_id) clients_used,
    (select count(*) from co_members where agency_id=e.agency_id) seats_used,
    (select count(*) from co_monitors where agency_id=e.agency_id) monitors_used,
    ((select count(*) from co_provider_connections where agency_id=e.agency_id) +
     (select count(*) from co_woo_connections where agency_id=e.agency_id)) connections_used,
    (select count(*) from co_reports where agency_id=e.agency_id and created_at>=strftime('%Y-%m-01','now')) reports_used
    from co_entitlements e where e.agency_id=? and exists(select 1 from co_members m where m.agency_id=e.agency_id and m.user_id=?)`,args:[agency,userId]});
  const row=result.rows[0];if(!row||!isPlan(row.plan))return null;
  return {plan:row.plan,source:String(row.source),limits:plans[row.plan],used:{clients:Number(row.clients_used),seats:Number(row.seats_used),monitors:Number(row.monitors_used),connections:Number(row.connections_used),reports:Number(row.reports_used)}};
}
