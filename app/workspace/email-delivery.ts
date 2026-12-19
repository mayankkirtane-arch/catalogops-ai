import type { Client, InStatement } from "@libsql/client";
import nodemailer from "nodemailer";
import { cloudConfig } from "./config.ts";

// Report notifications are inserted in the same transaction as the report.
export function reportEmailStatement(agency:string, report:string, now:number):InStatement {
  return {sql:`insert or ignore into co_email_outbox
    (id,agency_id,user_id,kind,source_id,created_at,next_attempt)
    select lower(hex(randomblob(16))),p.agency_id,p.user_id,'report',?,?,?
    from co_email_preferences p join co_members m on m.agency_id=p.agency_id and m.user_id=p.user_id
    join user u on u.id=p.user_id
    where p.agency_id=? and p.report_delivery=1 and m.role='owner' and u.emailVerified=1
    and exists(select 1 from co_agency_report_runs r where r.id=? and r.agency_id=p.agency_id)`,
    args:[report,now,now,agency,report]};
}

export function emailPreferences(db:Client,userId:string) {
  return {
    async get(agency:string) {
      const r=await db.execute({sql:`select coalesce(p.feed_alerts,0) feed_alerts,coalesce(p.report_delivery,0) report_delivery
        from co_members m left join co_email_preferences p on p.agency_id=m.agency_id and p.user_id=m.user_id
        where m.agency_id=? and m.user_id=? and m.role='owner'`,args:[agency,userId]});
      return r.rows[0] ? {feedAlerts:Boolean(r.rows[0].feed_alerts),reportDelivery:Boolean(r.rows[0].report_delivery)} : null;
    },
    async save(agency:string,feed:boolean,report:boolean,now=Date.now()) {
      const r=await db.execute({sql:`insert into co_email_preferences(agency_id,user_id,feed_alerts,report_delivery,enabled_at)
        select m.agency_id,m.user_id,?,?,? from co_members m join user u on u.id=m.user_id
        where m.agency_id=? and m.user_id=? and m.role='owner' and u.emailVerified=1
        on conflict(agency_id,user_id) do update set feed_alerts=excluded.feed_alerts,report_delivery=excluded.report_delivery,
        enabled_at=case when co_email_preferences.feed_alerts=0 and excluded.feed_alerts=1 then excluded.enabled_at else co_email_preferences.enabled_at end`,
        args:[Number(feed),Number(report),now,agency,userId]});
      return r.rowsAffected>0;
    },
  };
}

// Only the first failure in an uninterrupted failure sequence sends an alert.
export async function queueFeedEmails(db:Client,now:number) {
  await db.execute({sql:`insert or ignore into co_email_outbox
    (id,agency_id,user_id,kind,source_id,created_at,next_attempt)
    select lower(hex(randomblob(16))),p.agency_id,p.user_id,'feed',r.id,?,?
    from co_monitor_runs r join co_monitors f on f.id=r.monitor_id
    join co_email_preferences p on p.agency_id=f.agency_id
    join co_members m on m.agency_id=p.agency_id and m.user_id=p.user_id
    join user u on u.id=p.user_id
    where r.status='failed' and f.enabled=1 and p.feed_alerts=1 and m.role='owner' and u.emailVerified=1
    and r.completed_at>=p.enabled_at and r.completed_at>=? and r.completed_at<=?
    and (select prev.status from co_monitor_runs prev where prev.monitor_id=r.monitor_id
      and (prev.completed_at<r.completed_at or (prev.completed_at=r.completed_at and prev.id<r.id))
      order by prev.completed_at desc,prev.id desc limit 1) is not 'failed'
    and not exists(select 1 from co_monitor_runs newer where newer.monitor_id=r.monitor_id and newer.status='success'
      and (newer.completed_at>r.completed_at or (newer.completed_at=r.completed_at and newer.id>r.id)))`,
    args:[now,now,now-86400000,now]});
}

type Message={to:string;subject:string;text:string};
export async function deliverEmailQueue(db:Client,baseURL:string,send:(message:Message)=>Promise<void>,now=Date.now()) {
  await queueFeedEmails(db,now);
  const due=await db.execute({sql:`select id from co_email_outbox where sent_at is null and failed_at is null
    and next_attempt<=? and lease_until<=? order by next_attempt limit 3`,args:[now,now]});
  let sent=0,failed=0;
  for(const row of due.rows) {
    const id=String(row.id),token=crypto.randomUUID();
    const claim=await db.execute({sql:`update co_email_outbox set lease_token=?,lease_until=?,attempts=attempts+1
      where id=? and sent_at is null and failed_at is null and lease_until<=? and next_attempt<=?
      returning agency_id,user_id,kind,attempts`,args:[token,now+120000,id,now,now]});
    if(!claim.rows.length)continue;
    const job=claim.rows[0];
    try {
      // Recheck membership, verification and consent immediately before sending.
      const target=await db.execute({sql:`select u.email from co_email_preferences p
        join co_members m on m.agency_id=p.agency_id and m.user_id=p.user_id
        join user u on u.id=p.user_id where p.agency_id=? and p.user_id=? and m.role='owner'
        and u.emailVerified=1 and case when ?='feed' then p.feed_alerts else p.report_delivery end=1`,
        args:[job.agency_id,job.user_id,job.kind]});
      if(!target.rows.length) {
        await db.execute({sql:"update co_email_outbox set failed_at=?,lease_token=null,lease_until=0 where id=? and lease_token=?",args:[now,id,token]});
        continue;
      }
      const link=new URL("/workspace",baseURL);
      link.searchParams.set("agency",String(job.agency_id));
      link.hash=job.kind==="feed"?"needs-attention":"agency-reports";
      await send({to:String(target.rows[0].email),subject:job.kind==="feed"?"CatalogOps feed check failed":"CatalogOps agency report ready",
        text:`${job.kind==="feed"?"A monitored feed check failed.":"Your scheduled agency report is ready."} Sign in to review it: ${link.toString()}\n\nManage email preferences in your workspace.`});
      await db.execute({sql:"update co_email_outbox set sent_at=?,lease_token=null,lease_until=0 where id=? and lease_token=?",args:[Date.now(),id,token]});
      sent++;
    } catch {
      failed++;
      const attempts=Number(job.attempts);
      await db.execute({sql:`update co_email_outbox set failed_at=?,next_attempt=?,lease_token=null,lease_until=0
        where id=? and lease_token=?`,args:[attempts>=5?now:null,now+Math.min(3600000,60000*2**(attempts-1)),id,token]});
    }
  }
  return {sent,failed};
}

export async function runEmailDelivery(db:Client) {
  const config=cloudConfig();
  if(!config?.mail)return {sent:0,failed:0};
  const url=config.mail.url;
  const transport=nodemailer.createTransport({host:url.hostname,port:Number(url.port||(url.protocol==="smtps:"?465:587)),
    secure:url.protocol==="smtps:",requireTLS:true,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,
    auth:url.username?{user:decodeURIComponent(url.username),pass:decodeURIComponent(url.password)}:undefined});
  try {
    return await deliverEmailQueue(db,config.baseURL,message=>transport.sendMail({from:config.mail!.sender,...message}).then(()=>undefined));
  } finally {transport.close();}
}
