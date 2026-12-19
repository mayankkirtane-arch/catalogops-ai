import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {createClient} from "@libsql/client";
import { outputSettings,readOutput,checkOutput } from "../app/workspace/feed-output.ts";
import { inspectOfferFix } from "../app/workspace/offer-fix.ts";
import { catalogData } from "../app/workspace/catalog-data.ts";
import { advanceFixJobs, fixHarness, verifyHarnessReleases } from "../app/workspace/fix-harness.ts";
import { releaseData } from "../app/workspace/release-data.ts";
import { reviewData } from "../app/workspace/review-data.ts";
import { workspaceData } from "../app/workspace/data.ts";
import {sampleCsv} from "../app/catalog.ts";
import {feedURL,publicIPv4,resolveFeedIPv4} from "../app/workspace/feed-source.ts";
import {auditMonitoredFeed} from "../app/workspace/monitor-audit.ts";
import {monitorData,runMonitor,runDueMonitors} from "../app/workspace/monitor-data.ts";

test("feed source rejects local/metadata targets and invalid HTTPS URLs",()=>{
  for(const ip of ["127.0.0.1","10.1.2.3","169.254.169.254","100.100.100.200","172.16.1.1","192.168.1.1","0.0.0.0","255.255.255.255","::1","::ffff:127.0.0.1"]) assert.equal(publicIPv4(ip),false,ip);
  assert.equal(publicIPv4("8.8.8.8"),true);
  for(const url of ["http://example.com/feed.csv","https://127.0.0.1/a","https://[::1]/a","https://user:pass@example.com/a","https://example.com:8443/a","https://localhost/a","https://example.com/a#fragment"]) assert.throws(()=>feedURL(url));
  assert.equal(feedURL("https://store.example/feed.csv?token=abc").hostname,"store.example");
});

test("OS DNS resolution stays bounded and rejects private or mixed DNS answers",async()=>{
  const answer=address=>({address,family:4});
  assert.deepEqual(await resolveFeedIPv4("example.com",async()=>[answer("8.8.8.8"),answer("1.1.1.1")]),["8.8.8.8","1.1.1.1"]);
  for(const addresses of [[],["127.0.0.1"],["8.8.8.8","192.168.0.1"],["::1"]]) {
    await assert.rejects(resolveFeedIPv4("example.com",async()=>addresses.map(answer)),/public IPv4/);
  }
  await assert.rejects(resolveFeedIPv4("example.com",()=>new Promise(()=>{}),10),/DNS lookup timed out/);
});

test("monitor detects issue introduction and clearing without treating shifts in rows as changes",()=>{
  const first=auditMonitoredFeed(sampleCsv);
  assert.equal(first.summary.health,100); assert.equal(first.summary.baseline,true);
  const changed=sampleCsv.replace("19.00 USD","bad-price");
  const second=auditMonitoredFeed(changed,first.snapshot);
  assert.equal(second.summary.changed,1); assert.ok(second.summary.introduced>0); assert.ok(second.summary.health<100);
  const third=auditMonitoredFeed(sampleCsv,second.snapshot);
  assert.equal(third.summary.cleared,second.summary.introduced); assert.equal(third.summary.health,100);
  const [header,...rows]=sampleCsv.trim().split("\n");
  const reordered=auditMonitoredFeed([header,...rows.reverse()].join("\n"),first.snapshot);
  assert.equal(reordered.summary.changed,0);
  const duplicate=auditMonitoredFeed([header,...rows,rows[0]].join("\n"),first.snapshot);
  assert.equal(duplicate.summary.removed,0); assert.equal(duplicate.summary.unmatched,2);
  assert.throws(()=>auditMonitoredFeed("<html>Login required</html>"));
});

test("due worker isolates tenants, leases concurrent runs, preserves baseline on failures and pauses",async t=>{
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple("create table user(id text primary key,email text); insert into user(id) values('owner'),('viewer'),('outsider'),('reviewer');");
  await db.executeMultiple(await readFile(new URL("../turso/001_workspace.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/002_monitoring.sql",import.meta.url),"utf8"));
  await db.executeMultiple("insert into co_agencies(id,name) values('agency','A'); insert into co_members values('agency','owner','owner'),('agency','viewer','viewer'); insert into co_clients(id,agency_id,name) values('client','agency','C');");
  for(const file of ["003_integrations.sql","004_reporting.sql","005_plans.sql","006_catalog.sql","007_catalog_rules.sql","008_catalog_reviews.sql","009_activity_inbox.sql","010_activity_actors.sql","011_feed_failure_issues.sql","012_offer_error_issues.sql","013_catalog_releases.sql","014_fix_harness.sql","015_harness_history.sql"])await db.executeMultiple(await readFile(new URL(`../turso/${file}`,import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/016_automation.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/018_shopify_outputs.sql",import.meta.url),"utf8"));
  await db.execute("update co_agency_plans set plan='ultra' where agency_id='agency'");
  const owner=monitorData(db,"owner"),viewer=monitorData(db,"viewer"),outsider=monitorData(db,"outsider");
  const now=Date.now();
  assert.equal(await viewer.create("agency","client","feed","https://example.com/feed.csv",1,now),false);
  assert.equal(await owner.create("agency","client","feed","https://example.com/feed.csv",1,now),true);
  assert.equal(await owner.create("agency","client","feed","https://example.com/feed.csv",1,now),false);
  const [monitor]=await owner.list("agency","client");
  assert.equal((await outsider.list("agency","client")).length,0);
  assert.equal(await viewer.setEnabled(monitor.id,false),false);
  assert.equal(await viewer.runNow(monitor.id),null);
  let calls=0;
  const loader=async()=>{calls++;return sampleCsv;};
  const results=await Promise.all([runMonitor(db,monitor.id,undefined,loader,now),runMonitor(db,monitor.id,undefined,loader,now)]);
  assert.equal(calls,1); assert.equal(results.filter(Boolean).length,1);
  assert.equal((await viewer.list("agency","client"))[0].runs[0].result.health,100);
  assert.equal((await runDueMonitors(db,loader,now)).checked,0);
  assert.equal(await runMonitor(db,monitor.id,undefined,async()=>{throw Object.assign(new Error("offline"),{code:"EACCES"});},now+7200000),"failed");
  assert.deepEqual((await viewer.needsAttention("agency")).map(feed => feed.id), [monitor.id]);
  assert.deepEqual(await outsider.needsAttention("agency"), []);
  assert.match((await owner.list("agency","client"))[0].runs[0].result.error,/outbound HTTPS connectivity/);
  assert.equal(await runMonitor(db,monitor.id,undefined,async()=>sampleCsv.replace("19.00 USD","bad-price"),now+14400000),"success");
  assert.deepEqual(await owner.needsAttention("agency"), []);
  const after=(await owner.list("agency","client"))[0];
  assert.equal(after.runs.length,3); assert.ok(after.runs[0].result.introduced>0);
  const checkIssue = async () => (await db.execute({
    sql: "select * from co_issues where feed_monitor_id=? and feed_offer_key is null and status<>'resolved'",
    args: [monitor.id],
  })).rows;
  const fail = async () => { throw new Error("Unavailable feed"); };
  assert.equal(await runMonitor(db, monitor.id, undefined, fail, now+21600000), "failed");
  assert.deepEqual(await checkIssue(), []);
  assert.equal(await runMonitor(db, monitor.id, undefined, fail, now+28800000), "failed");
  const [opened] = await checkIssue();
  assert.equal(opened.status, "open");
  assert.equal(opened.client_id, "client");
  await db.execute({sql:"update co_issues set assignee_id='owner', status='in_progress' where id=?", args:[opened.id]});
  assert.equal(await runMonitor(db, monitor.id, undefined, fail, now+36000000), "failed");
  const [continued] = await checkIssue();
  assert.equal((await checkIssue()).length, 1);
  assert.equal(continued.id, opened.id);
  assert.equal(continued.status, "in_progress");
  assert.equal(continued.assignee_id, "owner");
  assert.ok(continued.feed_failed_at > opened.feed_failed_at);
  assert.equal(await runMonitor(db, monitor.id, undefined, loader, now+43200000), "success");
  assert.deepEqual(await checkIssue(), []);
  const { rows: [closed] } = await db.execute({sql:"select * from co_issues where id=?", args:[opened.id]});
  assert.equal(closed.status, "resolved");
  assert.ok(closed.feed_recovered_at > continued.feed_failed_at);
  assert.equal(closed.resolution_report_id, null);
  assert.equal(await runMonitor(db, monitor.id, undefined, fail, now+50400000), "failed");
  assert.deepEqual(await checkIssue(), []);
  assert.equal(await runMonitor(db, monitor.id, undefined, fail, now+57600000), "failed");
  assert.notEqual((await checkIssue())[0].id, opened.id);
  const openOfferIssues = async () => (await db.execute({
    sql: "select * from co_issues where feed_monitor_id=? and feed_offer_key is not null and status<>'resolved' order by feed_rule",
    args: [monitor.id],
  })).rows;
  const invalid = sampleCsv.replace("19.00 USD","bad-price").replace("in_stock","unknown-stock");
  assert.equal(await runMonitor(db,monitor.id,undefined,async()=>invalid,now+64800000),"success");
  const firstOfferIssues = await openOfferIssues();
  assert.deepEqual(firstOfferIssues.map(issue=>issue.feed_rule),["availability","price"]);
  const priceIssue = firstOfferIssues.find(issue=>issue.feed_rule==="price");
  const ownerWorkspace = workspaceData(db, {id:"owner",email:"owner@example.test",emailVerified:true});
  const otherWorkspace = workspaceData(db, {id:"outsider",email:"outsider@example.test",emailVerified:true});
  const trackedIssue = await ownerWorkspace.offerIssue("agency","client",priceIssue.id);
  assert.equal((await otherWorkspace.offerIssue("agency","client",priceIssue.id)),null);
  const draft = catalogData(db,"owner");
  const [draftHeader,...draftRows] = invalid.trim().split("\n");
  const reorderedDraft = [draftHeader,...draftRows.reverse()].join("\n");
  assert.equal(await draft.import("agency","client",0,reorderedDraft,"sample.csv"),true);
  const match = inspectOfferFix(reorderedDraft,trackedIssue);
  const price = match.fields.find(field=>field.header==="price");
  assert.equal(price.value,"bad-price");
  assert.match(match.state,/numeric amount/);
  assert.equal(inspectOfferFix([reorderedDraft,draftRows.find(row=>row.includes("bad-price"))].join("\n"),trackedIssue),null);
  assert.equal(await draft.changeCells("agency","client",1,[price.index],price.column,"19.00 USD"),true);
  assert.equal(inspectOfferFix((await draft.latest("agency","client")).csv,trackedIssue).state,null);
  assert.equal((await ownerWorkspace.offerIssue("agency","client",priceIssue.id)).status,"open");
  await db.execute({sql:"update co_issues set assignee_id='owner' where id=?",args:[priceIssue.id]});
  const [header,...rows] = invalid.trim().split("\n");
  const withoutOffer = [header,...rows.filter(row=>!row.includes("bad-price"))].join("\n");
  assert.equal(await runMonitor(db,monitor.id,undefined,async()=>withoutOffer,now+72000000),"success");
  const duplicateOffer = [header,...rows,rows.find(row=>row.includes("bad-price"))].join("\n");
  assert.equal(await runMonitor(db,monitor.id,undefined,async()=>duplicateOffer,now+79200000),"success");
  assert.deepEqual((await openOfferIssues()).map(issue=>issue.id),firstOfferIssues.map(issue=>issue.id));
  const releases = releaseData(db,"owner");
  const viewerReleases = releaseData(db,"viewer");
  const outsiderReleases = releaseData(db,"outsider");
  assert.deepEqual(await releases.approvals("agency","client"),[]);
  assert.equal(await releases.record("agency","client",2,monitor.id),false);
  await db.execute("insert into co_members values('agency','reviewer','editor')");
  const corrected = await draft.latest("agency","client");
  const author = reviewData(db,"owner"), reviewer = reviewData(db,"reviewer");
  assert.equal(await author.submit("agency","client",corrected.id,"Release fixture"),true);
  assert.equal(await reviewer.decide("agency","client",corrected.id,"approved",""),true);
  assert.deepEqual(await viewerReleases.approvals("agency","client"),[2]);
  assert.equal(await outsiderReleases.download("agency","client",2),null);
  assert.equal(await viewerReleases.download("agency","client",2),corrected.csv);
  assert.equal(await viewerReleases.record("agency","client",2,monitor.id),false);
  assert.equal(await releases.record("agency","client",2,monitor.id,now+80000000),true);
  assert.equal(await releases.record("agency","client",2,monitor.id),false);
  const [release] = await viewerReleases.history("agency","client");
  assert.equal(release.tracked_count,2);
  assert.deepEqual(await outsiderReleases.history("agency","client"),[]);
  const target = {id:release.id,agency:"agency",client:"client"};
  assert.equal(await runMonitor(db,monitor.id,"viewer",loader,now+86400000,target),null);
  assert.equal(await runMonitor(db,monitor.id,"owner",loader,now+86400000,{...target,client:"wrong"}),null);
  assert.equal(await runMonitor(db,monitor.id,"owner",async()=>invalid.replace("bad-price","19.00"),now+86400000,target),"success");
  const [stillBroken] = await releases.history("agency","client");
  assert.equal(JSON.parse(stillBroken.check_summary).errors,2);
  assert.deepEqual(JSON.parse(stillBroken.check_results).map(r=>r.outcome),["still-open","still-open"]);
  const stillOpen = await openOfferIssues();
  assert.deepEqual(stillOpen.map(issue=>issue.id),firstOfferIssues.map(issue=>issue.id));
  assert.equal(stillOpen.find(issue=>issue.id===priceIssue.id).assignee_id,"owner");
  assert.equal(await runMonitor(db,monitor.id,"owner",fail,now+90000000,target),"failed");
  const [failedVerification] = await releases.history("agency","client");
  assert.equal(failedVerification.check_status,"failed");
  assert.deepEqual(JSON.parse(failedVerification.check_results),[]);
  assert.equal(await runMonitor(db,monitor.id,"owner",loader,now+93600000,target),"success");
  const [verified] = await releases.history("agency","client");
  assert.equal(verified.check_status,"success");
  assert.deepEqual(JSON.parse(verified.check_results).map(r=>r.outcome),["cleared","cleared"]);
  assert.equal(await draft.restore("agency","client",2,corrected.id),true);
  const nextDraft = await draft.latest("agency","client");
  assert.equal(await author.submit("agency","client",nextDraft.id,"Next release"),true);
  assert.equal(await reviewer.decide("agency","client",nextDraft.id,"approved",""),true);
  assert.deepEqual(await viewerReleases.approvals("agency","client"),[3,2]);
  assert.equal(await viewerReleases.download("agency","client",2),corrected.csv);
  assert.equal(await releases.record("agency","client",3,monitor.id,now+94000000),true);
  assert.equal(await runMonitor(db,monitor.id,"owner",loader,now+95000000,target),null);
  assert.deepEqual(await openOfferIssues(),[]);
  const malformed = sampleCsv.replace("19.00 USD","19.00usd");
  assert.equal(await draft.import("agency","client",3,malformed,"Harness fixture"),true);
  assert.equal(await runMonitor(db,monitor.id,undefined,async()=>malformed,now+100800000),"success");
  const [autoIssue] = await openOfferIssues();
  const harness = fixHarness(db,"owner");
  assert.equal((await harness.list("agency","client")).find(job=>job.id===autoIssue.id).status,"queued");
  assert.equal(await fixHarness(db,"viewer").queue("agency","client",autoIssue.id),false);
  await Promise.all([advanceFixJobs(db),advanceFixJobs(db)]);
  const prepared = await draft.latest("agency","client");
  assert.equal(prepared.revision,5);
  assert.equal(prepared.csv.replaceAll("\r\n","\n"),sampleCsv.replaceAll("\r\n","\n"));
  assert.equal((await harness.list("agency","client")).find(job=>job.id===autoIssue.id).status,"prepared");
  await advanceFixJobs(db);
  assert.equal((await draft.latest("agency","client")).id,prepared.id);
  assert.equal(await author.submit("agency","client",prepared.id,"Harness fixture"),true);
  assert.equal(await reviewer.decide("agency","client",prepared.id,"approved",""),true);
  assert.equal(await releases.record("agency","client",5,monitor.id,now+101000000),true);
  assert.deepEqual(await verifyHarnessReleases(db,fail,now+102000000),{checked:1,failed:1});
  await verifyHarnessReleases(db,loader,now+102120000);
  assert.equal((await releases.history("agency","client"))[0].check_status,"failed");
  assert.deepEqual(await verifyHarnessReleases(db,loader,now+102300000),{checked:1,failed:0});
  const [verifiedHarness] = await releases.history("agency","client");
  const finalJob = (await harness.list("agency","client")).find(job=>job.id===autoIssue.id);
  const timeline = JSON.parse(finalJob.timeline);
  assert.deepEqual(timeline.map(event=>event.phase),["verified","check-failed","published","approved","review-requested","prepared","queued"]);
  assert.deepEqual(timeline.find(event=>event.phase==="prepared").edits,
    [{row:2,field:"price",before:"19.00usd",after:"19.00 USD"}]);
  assert.equal(await harness.queue("agency","client",autoIssue.id),false);
  assert.equal(verifiedHarness.revision,5);
  assert.equal(verifiedHarness.check_status,"success");
  assert.deepEqual(JSON.parse(verifiedHarness.check_results).map(item=>item.outcome),["cleared"]);
  const settings = outputSettings(db,"owner");
  assert.equal(await outputSettings(db,"viewer").configure(monitor.id,10),false);
  assert.equal(await settings.configure(monitor.id,10),true);
  assert.equal(await runMonitor(db,monitor.id,"owner",async()=>malformed,now+103000000),"success");
  const output = await readOutput(db,monitor.id,{uid:"viewer"},now+103000001);
  assert.equal(output.replaceAll("\r\n","\n"),sampleCsv);
  assert.equal(await readOutput(db,monitor.id,{uid:"outsider"}),undefined);
  assert.equal(await readOutput(db,monitor.id,{uid:"owner"},now+109000000),undefined);
  const password = await settings.password(monitor.id,true);
  assert.equal(await readOutput(db,monitor.id,{password}),output);
  assert.equal(await settings.password(monitor.id,false),"");
  assert.equal(await readOutput(db,monitor.id,{password}),undefined);
  await runMonitor(db,monitor.id,"owner",fail,now+104000000);
  assert.equal(await readOutput(db,monitor.id,{uid:"owner"}),null);
  assert.equal(await settings.configure(monitor.id,0),true);
  assert.equal(await owner.setEnabled(monitor.id,false),true);
  assert.equal((await runDueMonitors(db,loader,now+86400000)).checked,0);
  const activity = await db.execute("select event_type,actor_id from co_activity_events order by event_type");
  assert.equal(activity.rows.find(row => row.event_type === "feed.connected").actor_id, "owner");
  assert.equal(activity.rows.find(row => row.event_type === "feed.paused").actor_id, "owner");
  assert.equal(activity.rows.find(row => row.event_type === "feed.checked").actor_id, null);
});

test("harness history records blocked attempts and only accepts authorized retries", async t => {
  const db = createClient({url:"file::memory:"});
  t.after(() => db.close());
  await db.executeMultiple("create table user(id text primary key,email text); insert into user(id) values('owner'),('viewer'),('other');");
  const {readdir} = await import("node:fs/promises");
  const folder = new URL("../turso/",import.meta.url);
  for (const name of (await readdir(folder)).filter(name => name.endsWith(".sql")).sort()) {
    await db.executeMultiple(await readFile(new URL(name,folder),"utf8"));
  }
  await db.executeMultiple(`
    insert into co_agencies(id,name) values('agency','Test agency');
    update co_agency_plans set plan='pro',source='preview' where agency_id='agency';
    insert into co_members values('agency','owner','owner'),('agency','viewer','viewer');
    insert into co_clients(id,agency_id,name) values('client','agency','Test client');
    insert into co_monitors(id,agency_id,client_id,name,url,interval_hours,next_run)
      values('feed','agency','client','Synthetic','https://example.com/test.csv',24,1000);
    insert into co_issues(id,agency_id,client_id,title,feed_monitor_id,feed_error,feed_failed_at,feed_offer_key,feed_rule,feed_profile)
      values('issue','agency','client','Price error','feed','Bad price formatting',1000,'offer','price','google');
  `);
  const owner = fixHarness(db,"owner"), viewer = fixHarness(db,"viewer");
  assert.equal(await advanceFixJobs(db),1);
  assert.equal(await viewer.queue("agency","client","issue"),false);
  assert.deepEqual(await fixHarness(db,"other").list("agency","client"),[]);
  assert.equal(await owner.queue("agency","client","issue"),true);
  assert.equal(await owner.queue("agency","client","issue"),false);
  assert.equal(await advanceFixJobs(db),1);
  const [job] = await viewer.list("agency","client");
  const events = JSON.parse(job.timeline);
  assert.deepEqual(events.map(event => event.phase),["blocked","retry","blocked","queued"]);
  assert.match(events[0].detail,/draft/);
  assert.equal(events.at(-1).detail,"Bad price formatting");
  assert.equal(await draftRevisionCount(db),0);
});

test("automatic delivery holds ambiguous products, unresolved errors and excessive edits",()=>{
  const dirty=sampleCsv.replaceAll("19.00 USD","19.00usd");
  const output=checkOutput(dirty,10,auditMonitoredFeed(dirty));
  assert.equal(output.count,2);
  assert.equal(output.csv.replaceAll("\r\n","\n"),sampleCsv);
  assert.equal(checkOutput(dirty,1,auditMonitoredFeed(dirty)).csv,null);
  for (const invalid of [dirty.replace("TRAIL-GRN","TRAIL-BLK"),dirty.replace("14.00 USD","unknown")]) {
    assert.equal(checkOutput(invalid,10,auditMonitoredFeed(invalid)).csv,null);
  }
});

async function draftRevisionCount(db) {
  const {rows} = await db.execute("select count(*) total from co_catalog_versions");
  return rows[0].total;
}
