import type { Client } from "@libsql/client";
import { encodeCsv } from "../audit.ts";
import { reportEmailStatement } from "./email-delivery.ts";

type ClientRow = {id:string;name:string;total_clients:number;reports:number;open_issues:number;in_progress:number;resolved:number;active_feeds:number;paused_feeds:number;failed_feeds:number;unchecked_feeds:number;connections:number;synced_connections:number;failed_connections:number;latest_report:string|null;latest_check:number|null};
type Summary = {clients:number;included:number;reports:number;openIssues:number;inProgress:number;resolved:number;activeFeeds:number;pausedFeeds:number;failedFeeds:number;uncheckedFeeds:number;connections:number;syncedConnections:number;failedConnections:number};
type Schedule = {interval_hours:number;enabled:number;next_run:number;busy:number};
const member=(alias:string,write=false)=>`exists(select 1 from co_members m where m.agency_id=${alias}.agency_id and m.user_id=?${write?" and m.role in ('owner','editor')":""})`;

async function snapshot(db:Client,agency:string,userId?:string){
  const result=await db.execute({sql:`select c.id,c.name,count(*) over() total_clients,
    (select count(*) from co_reports r where r.agency_id=c.agency_id and r.client_id=c.id) reports,
    (select max(created_at) from co_reports r where r.agency_id=c.agency_id and r.client_id=c.id) latest_report,
    (select count(*) from co_issues i where i.agency_id=c.agency_id and i.client_id=c.id and status='open') open_issues,
    (select count(*) from co_issues i where i.agency_id=c.agency_id and i.client_id=c.id and status='in_progress') in_progress,
    (select count(*) from co_issues i where i.agency_id=c.agency_id and i.client_id=c.id and status='resolved') resolved,
    (select count(*) from co_monitors m where m.agency_id=c.agency_id and m.client_id=c.id and enabled=1) active_feeds,
    (select count(*) from co_monitors m where m.agency_id=c.agency_id and m.client_id=c.id and enabled=0) paused_feeds,
    (select count(*) from co_monitors m where m.agency_id=c.agency_id and m.client_id=c.id and m.enabled=1 and (select status from co_monitor_runs r where r.monitor_id=m.id order by completed_at desc,id desc limit 1)='failed') failed_feeds,
    (select count(*) from co_monitors m where m.agency_id=c.agency_id and m.client_id=c.id and m.enabled=1 and not exists(select 1 from co_monitor_runs r where r.monitor_id=m.id)) unchecked_feeds,
    (select max(r.completed_at) from co_monitor_runs r join co_monitors m on m.id=r.monitor_id where m.agency_id=c.agency_id and m.client_id=c.id) latest_check,
    (select count(*) from co_provider_connections p where p.agency_id=c.agency_id and p.client_id=c.id) connections,
    (select count(*) from co_provider_connections p where p.agency_id=c.agency_id and p.client_id=c.id and last_sync is not null) synced_connections,
    (select count(*) from co_provider_connections p where p.agency_id=c.agency_id and p.client_id=c.id and last_error is not null) failed_connections
    from co_clients c where c.agency_id=? ${userId?`and ${member("c")}`:""} order by c.name,c.id limit 100`,args:[agency,...(userId?[userId]:[])]});
  const rows=result.rows as unknown as ClientRow[];
  const sum=(key:keyof ClientRow)=>rows.reduce((n,r)=>n+Number(r[key]??0),0);
  const summary:Summary={clients:Number(rows[0]?.total_clients??0),included:rows.length,reports:sum("reports"),openIssues:sum("open_issues"),inProgress:sum("in_progress"),resolved:sum("resolved"),activeFeeds:sum("active_feeds"),pausedFeeds:sum("paused_feeds"),failedFeeds:sum("failed_feeds"),uncheckedFeeds:sum("unchecked_feeds"),connections:sum("connections"),syncedConnections:sum("synced_connections"),failedConnections:sum("failed_connections")};
  return {summary,rows};
}

export function agencyReportCsv(data:Awaited<ReturnType<typeof snapshot>>,now:number){
  return encodeCsv([["Generated UTC",new Date(now).toISOString()],["Clients included",data.summary.included,"Total clients",data.summary.clients],["Client","Reports","Open issues","In progress","Resolved","Active feeds","Paused feeds","Failed latest check","Unchecked active feeds","Connections","Ever synced","Connection errors","Latest report UTC","Latest check UTC"],...data.rows.map(r=>[r.name,r.reports,r.open_issues,r.in_progress,r.resolved,r.active_feeds,r.paused_feeds,r.failed_feeds,r.unchecked_feeds,r.connections,r.synced_connections,r.failed_connections,r.latest_report??"",r.latest_check===null?"":new Date(r.latest_check).toISOString()])]);
}

export function reportingData(db:Client,userId:string){return {
  dashboard:(agency:string)=>snapshot(db,agency,userId),
  async schedule(agency:string){const r=await db.execute({sql:`select interval_hours,enabled,next_run,lease_until>? as busy from co_report_schedules c where agency_id=? and ${member("c")}`,args:[Date.now(),agency,userId]});return (r.rows[0] as unknown as Schedule|undefined)??null;},
  async history(agency:string){const r=await db.execute({sql:`select id,completed_at,summary from co_agency_report_runs c where agency_id=? and ${member("c")} order by completed_at desc,id desc limit 30`,args:[agency,userId]});return r.rows.map(v=>({id:String(v.id),completedAt:Number(v.completed_at),summary:JSON.parse(String(v.summary)) as Summary}));},
  async configure(agency:string,hours:number,now=Date.now()){
    if(![24,168].includes(hours))return false;
    const r=await db.execute({sql:`insert into co_report_schedules(agency_id,interval_hours,enabled,next_run) select m.agency_id,?,1,? from co_members m where m.agency_id=? and m.user_id=? and m.role in ('owner','editor') on conflict(agency_id) do update set interval_hours=excluded.interval_hours,enabled=1,next_run=excluded.next_run where co_report_schedules.lease_until<=?`,args:[hours,now,agency,userId,now]});return r.rowsAffected>0;
  },
  async toggle(agency:string,enabled:boolean,now=Date.now()){
    const r=await db.execute({sql:`update co_report_schedules as c set enabled=?,next_run=case when ?=1 then ? else next_run end where agency_id=? and lease_until<=? and ${member("c",true)}`,args:[Number(enabled),Number(enabled),now,agency,now,userId]});return r.rowsAffected>0;
  },
  runNow:(agency:string,now=Date.now())=>runAgencyReport(db,agency,userId,now),
  async download(id:string){const r=await db.execute({sql:`select csv from co_agency_report_runs c where id=? and ${member("c")}`,args:[id,userId]});return typeof r.rows[0]?.csv==="string"?r.rows[0].csv:null;},
};}

export async function runAgencyReport(db:Client,agency:string,userId?:string,now=Date.now(),email=false){
  const token=crypto.randomUUID();
  const claim=await db.execute({sql:`update co_report_schedules as c set lease_token=?,lease_until=? where agency_id=? and enabled=1 and lease_until<=? and exists(select 1 from co_entitlements e where e.agency_id=c.agency_id and e.scheduled=1) ${userId?`and ${member("c",true)} and not exists(select 1 from co_agency_report_runs r where r.agency_id=c.agency_id and r.completed_at>?)`:"and next_run<=?"} returning interval_hours`,args:[token,now+120000,agency,now,...(userId?[userId,now-60000]:[now])]});
  if(!claim.rows.length)return false;
  try{
    const data=await snapshot(db,agency);const done=Math.max(now,Date.now());const report=crypto.randomUUID();
    const [saved]=await db.batch([
      {sql:"insert into co_agency_report_runs(id,agency_id,completed_at,summary,csv) select ?,agency_id,?,?,? from co_report_schedules where agency_id=? and lease_token=?",args:[report,done,JSON.stringify(data.summary),agencyReportCsv(data,done),agency,token]},
      ...(email&&!userId?[reportEmailStatement(agency,report,done)]:[]),
      {sql:"update co_report_schedules set next_run=?,lease_token=null,lease_until=0 where agency_id=? and lease_token=?",args:[done+Number(claim.rows[0].interval_hours)*3600000,agency,token]},
      {sql:"delete from co_agency_report_runs where agency_id=? and id not in(select id from co_agency_report_runs where agency_id=? order by completed_at desc,id desc limit 30)",args:[agency,agency]},
    ],"write");return saved.rowsAffected>0;
  }catch(error){await db.execute({sql:"update co_report_schedules set lease_token=null,lease_until=0,next_run=? where agency_id=? and lease_token=?",args:[Math.max(now,Date.now())+60000,agency,token]});throw error;}
}

export async function runDueAgencyReports(db:Client,now=Date.now(),email=false){
  const due=await db.execute({sql:"select s.agency_id from co_report_schedules s join co_entitlements e on e.agency_id=s.agency_id where s.enabled=1 and s.next_run<=? and s.lease_until<=? and e.scheduled=1 order by s.next_run limit 10",args:[now,now]});
  const outcomes=await Promise.allSettled(due.rows.map(r=>runAgencyReport(db,String(r.agency_id),undefined,now,email)));
  return {generated:outcomes.filter(r=>r.status==="fulfilled"&&r.value).length,failed:outcomes.filter(r=>r.status==="rejected").length};
}
