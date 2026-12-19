import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {createClient} from "@libsql/client";
import {plans} from "../app/plans.ts";
import {agencyPlan} from "../app/workspace/plan-data.ts";
import {workspaceData} from "../app/workspace/data.ts";
import {monitorData,runMonitor} from "../app/workspace/monitor-data.ts";
import {reportingData} from "../app/workspace/reporting.ts";

test("plan limits are enforced inside database writes and new agencies cannot grant themselves paid access",async t=>{
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple("create table user(id text primary key,email text); insert into user values('owner','owner@example.test'),('other','other@example.test');");
  for(const file of ["001_workspace.sql","002_monitoring.sql","003_integrations.sql","004_reporting.sql","005_plans.sql"])await db.executeMultiple(await readFile(new URL(`../turso/${file}`,import.meta.url),"utf8"));
  for (const file of ["006_catalog","007_catalog_rules","008_catalog_reviews","009_activity_inbox","010_activity_actors","011_feed_failure_issues","012_offer_error_issues"]) await db.executeMultiple(await readFile(new URL("../turso/" + file + ".sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/016_automation.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/018_shopify_outputs.sql",import.meta.url),"utf8"));
  for(const row of (await db.execute("select * from co_plan_limits")).rows){const p=plans[row.plan];assert.deepEqual([row.clients,row.seats,row.monitors,row.min_hours,row.connections,row.reports,row.scheduled,row.variants],[p.clients,p.seats,p.monitors,p.minHours,p.connections,p.reports,Number(p.scheduled),p.currentVariants]);}
  const owner=workspaceData(db,{id:"owner",email:"owner@example.test",emailVerified:true});const agency=await owner.createAgency("A");
  assert.equal((await agencyPlan(db,agency,"owner")).plan,"free");assert.equal(await agencyPlan(db,agency,"other"),null);
  await assert.rejects(()=>owner.createAgency("Duplicate"),/PLAN_AGENCY_LIMIT/);
  const client=await owner.createClient(agency,"First");await assert.rejects(()=>owner.createClient(agency,"Second"),/PLAN_CLIENT_LIMIT/);
  await assert.rejects(()=>owner.invite(agency,"other@example.test","editor"),/PLAN_SEAT_LIMIT/);
  await assert.rejects(()=>monitorData(db,"owner").create(agency,client,"Feed","https://example.com/feed.csv",24),/PLAN_MONITOR_LIMIT/);
  await assert.rejects(()=>reportingData(db,"owner").configure(agency,24),/PLAN_SCHEDULE_LIMIT/);
  await assert.rejects(()=>db.execute({sql:"insert into co_provider_connections(id,agency_id,client_id,provider,target,credentials,created_at) values('p',?,?,'merchant','123','encrypted',0)",args:[agency,client]}),/PLAN_CONNECTION_LIMIT/);
  const report={clientId:client,kind:"audit",source:"sample",metrics:[],csv:"id\n1\n"};
  for(let i=0;i<5;i++)assert.equal(await owner.saveReport({...report,id:`r${i}`}),agency);
  assert.equal(await owner.saveReport({...report,id:"r0"}),agency);await assert.rejects(()=>owner.saveReport({...report,id:"r5"}),/PLAN_REPORT_LIMIT/);
  assert.equal((await agencyPlan(db,agency,"owner")).used.reports,5);
  await db.execute({sql:"update co_agency_plans set plan='lite',source='preview' where agency_id=?",args:[agency]});
  await assert.rejects(()=>monitorData(db,"owner").create(agency,client,"Too Fast","https://example.com/feed.csv",6),/PLAN_MONITOR_LIMIT/);
  assert.equal(await monitorData(db,"owner").create(agency,client,"Daily","https://example.com/feed.csv",24),true);
  assert.equal(await reportingData(db,"owner").configure(agency,24),true);
  const monitor=(await monitorData(db,"owner").list(agency,client))[0];
  await db.execute({sql:"update co_agency_plans set plan='free',source='free' where agency_id=?",args:[agency]});
  assert.equal(await runMonitor(db,monitor.id,"owner",async()=>{throw new Error("must not fetch");}),null);
  assert.equal(await reportingData(db,"owner").runNow(agency),false);
});
