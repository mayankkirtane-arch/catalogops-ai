import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { emailPreferences, deliverEmailQueue, reportEmailStatement } from "../app/workspace/email-delivery.ts";

async function fixture() {
  const db=createClient({url:"file::memory:"});
  await db.executeMultiple(`
    create table user(id text primary key,email text,emailVerified integer);
    create table co_members(agency_id text,user_id text,role text,primary key(agency_id,user_id));
    create table co_monitors(id text primary key,agency_id text,enabled integer);
    create table co_monitor_runs(id text primary key,monitor_id text,completed_at integer,status text);
    create table co_agency_report_runs(id text primary key,agency_id text);
    insert into user values ('u','owner@example.com',1),('v','viewer@example.com',1);
    insert into co_members values ('a','u','owner'),('a','v','viewer');
    insert into co_monitors values ('m','a',1);
  `);
  await db.executeMultiple(await readFile(new URL("../turso/024_email_delivery.sql",import.meta.url),"utf8"));
  return db;
}

test("only verified owners opt in and repeated failures produce one alert",async()=>{
  const db=await fixture();
  try {
    assert.equal(await emailPreferences(db,"v").save("a",true,true,100),false);
    assert.equal(await emailPreferences(db,"u").save("a",true,true,100),true);
    await db.executeMultiple("insert into co_monitor_runs values ('r1','m',101,'failed'),('r2','m',102,'failed');");
    const messages=[];
    const send=async m=>{messages.push(m);};
    assert.deepEqual(await deliverEmailQueue(db,"https://example.com",send,103),{sent:1,failed:0});
    assert.deepEqual(await deliverEmailQueue(db,"https://example.com",send,104),{sent:0,failed:0});
    assert.equal(messages[0].to,"owner@example.com");
    await db.executeMultiple("insert into co_monitor_runs values ('r3','m',105,'success'),('r4','m',106,'failed');");
    assert.equal((await deliverEmailQueue(db,"https://example.com",send,107)).sent,1);
  } finally {db.close();}
});

test("report delivery rechecks consent and retries transport failures",async()=>{
  const db=await fixture();
  try {
    await emailPreferences(db,"u").save("a",false,true,100);
    await db.execute("insert into co_agency_report_runs values ('report','a')");
    await db.execute(reportEmailStatement("a","report",101));
    await db.execute(reportEmailStatement("a","report",101));
    assert.equal((await deliverEmailQueue(db,"https://example.com",async()=>{throw Error("offline");},102)).failed,1);
    await emailPreferences(db,"u").save("a",false,false,103);
    let called=false;
    await deliverEmailQueue(db,"https://example.com",async()=>{called=true;},60103);
    assert.equal(called,false);
    assert.equal(Number((await db.execute("select count(*) n from co_email_outbox")).rows[0].n),1);
  } finally {db.close();}
});
