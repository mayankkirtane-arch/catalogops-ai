import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createClient} from "@libsql/client";
import {beginWooAuthorization,receiveWooAuthorization,takeWooAuthorization} from "../app/workspace/woo-authorization.ts";
import {wooData} from "../app/workspace/woo-data.ts";
import {wooSnapshot} from "../app/workspace/woo-api.ts";
import {catalogData} from "../app/workspace/catalog-data.ts";

test("local Woo approval, sync and catalog import cycle",async t=>{
  const previous=process.env.INTEGRATION_ENCRYPTION_KEY;
  process.env.INTEGRATION_ENCRYPTION_KEY="ab".repeat(32);
  t.after(()=>{if(previous===undefined)delete process.env.INTEGRATION_ENCRYPTION_KEY;else process.env.INTEGRATION_ENCRYPTION_KEY=previous;});
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple(`create table user(id text primary key); insert into user values('owner');
    create table co_clients(agency_id text,id text,unique(agency_id,id)); insert into co_clients values('a','c');
    create table co_members(agency_id text,user_id text,role text); insert into co_members values('a','owner','owner');
    create table co_entitlements(agency_id text,connections integer,plan text,variants integer); insert into co_entitlements values('a',2,'pro',2000);
    create table co_provider_connections(id text,agency_id text,client_id text,last_sync integer,last_error text,lease_until integer);`);
  for(const file of ["006_catalog.sql","007_catalog_rules.sql","021_woocommerce.sql","022_woo_authorization.sql"])
    await db.executeMultiple(await readFile(new URL("../turso/"+file,import.meta.url),"utf8"));
  const url=new URL(await beginWooAuthorization(db,"owner","a","c","https://shop.example.com","INR","https://app.example.com"));
  const state=url.searchParams.get("user_id"),keys={key:"ck_"+"1".repeat(40),secret:"cs_"+"2".repeat(40)};
  assert.equal(await receiveWooAuthorization(db,state,keys,"read"),true);
  const grant=await takeWooAuthorization(db,"owner",state);
  let price="99.00";
  const fetchProducts=async (_origin,path)=>path.includes("/variations")
    ?[{id:12,price,stock_status:"instock"}]
    :[{id:1,type:"variable",name:"Test hat",permalink:"https://shop.example.com/hat"}];
  const read=(origin,credentials,currency)=>wooSnapshot(origin,credentials,currency,fetchProducts);
  const woo=wooData(db,"owner");
  assert.equal(await woo.connect(grant.agency,grant.client,grant.origin,grant.currency,grant.keys,read),true);
  let connection=await woo.list("a","c");
  assert.equal(connection.rows_count,1);
  price="109.00";
  assert.equal(await woo.sync(connection.id,read),true);
  connection=await woo.list("a","c");
  const csv=await woo.snapshot("a","c",connection.id,connection.last_sync);
  assert.match(csv,/109.00 INR/);
  const catalog=catalogData(db,"owner");
  assert.equal(await catalog.import("a","c",0,csv,"WooCommerce snapshot"),true);
  const draft=await catalog.latest("a","c");
  assert.equal(draft.revision,1);assert.match(draft.csv,/Test hat/);
  assert.equal(await catalog.import("a","c",0,csv,"Stale import"),false);
  assert.equal(await woo.disconnect(connection.id),true);
});
