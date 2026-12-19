import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createClient} from "@libsql/client";
import {beginWooAuthorization,receiveWooAuthorization,takeWooAuthorization} from "../app/workspace/woo-authorization.ts";

test("Woo authorization binds a one-use read-only grant to the agency owner",async t=>{
  const old=process.env.INTEGRATION_ENCRYPTION_KEY;
  process.env.INTEGRATION_ENCRYPTION_KEY="ab".repeat(32);
  t.after(()=>{if(old===undefined)delete process.env.INTEGRATION_ENCRYPTION_KEY;else process.env.INTEGRATION_ENCRYPTION_KEY=old;});
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple(`create table user(id text primary key); insert into user values('owner'),('other');
    create table co_clients(agency_id text,id text,unique(agency_id,id)); insert into co_clients values('a','c');
    create table co_members(agency_id text,user_id text,role text); insert into co_members values('a','owner','owner');
    create table co_entitlements(agency_id text,connections integer); insert into co_entitlements values('a',2);
    create table co_provider_connections(agency_id text);`);
  for(const file of ["021_woocommerce.sql","022_woo_authorization.sql"])
    await db.executeMultiple(await readFile(new URL("../turso/"+file,import.meta.url),"utf8"));
  assert.equal(await beginWooAuthorization(db,"other","a","c","https://store.example.com","INR","https://app.example.com"),null);
  const url=new URL(await beginWooAuthorization(db,"owner","a","c","https://store.example.com","INR","https://app.example.com"));
  assert.equal(url.pathname,"/wc-auth/v1/authorize");assert.equal(url.searchParams.get("scope"),"read");
  const state=url.searchParams.get("user_id"),keys={key:"ck_"+"1".repeat(40),secret:"cs_"+"2".repeat(40)};
  assert.equal(await receiveWooAuthorization(db,state,keys,"read_write"),false);
  assert.equal(await receiveWooAuthorization(db,state,keys,"read"),true);
  assert.equal(await receiveWooAuthorization(db,state,keys,"read"),false);
  assert.equal(await takeWooAuthorization(db,"other",state),null);
  assert.deepEqual(await takeWooAuthorization(db,"owner",state),{agency:"a",client:"c",origin:"https://store.example.com",currency:"INR",keys});
  assert.equal(await takeWooAuthorization(db,"owner",state),null);
});
