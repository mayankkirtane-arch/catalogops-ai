import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { wooOrigin,publicIPv4,validWooKeys,wooSnapshot } from "../app/workspace/woo-api.ts";
import { wooData } from "../app/workspace/woo-data.ts";

const keys={key:"ck_"+"a".repeat(40),secret:"cs_"+"b".repeat(40)};
test("Woo store origins and network addresses reject unsafe targets",()=>{
  assert.equal(wooOrigin("https://shop.example.com/"),"https://shop.example.com");
  for(const url of ["http://shop.example.com","https://127.0.0.1","https://localhost","https://a.local",
    "https://user:pass@shop.example.com","https://shop.example.com/path","https://shop.example.com:8443"])
    assert.throws(()=>wooOrigin(url));
  for(const ip of ["127.0.0.1","10.2.3.4","169.254.169.254","172.16.0.1","192.168.1.1","100.64.0.1","::1"])
    assert.equal(publicIPv4(ip),false);
  assert.equal(publicIPv4("8.8.8.8"),true);assert.equal(validWooKeys(keys),true);
});
test("Woo snapshots include variation rows and reject oversized or invalid responses",async ()=>{
  const get=async (_origin,path)=>path.includes("/variations")?
    [{id:12,price:"9.00",stock_status:"instock"}]:
    [{id:1,type:"variable",name:"Hat",permalink:"https://shop.example.com/hat",images:[{src:"https://shop.example.com/hat.jpg"}]}];
  const result=await wooSnapshot("https://shop.example.com",keys,"INR",get);
  assert.equal(result.count,1);assert.match(result.csv,/"12","Hat"/);assert.match(result.csv,/"9.00 INR","in_stock"/);
  await assert.rejects(wooSnapshot("https://shop.example.com",keys,"INR",async()=>({})));
});
test("Woo connections are owner scoped, encrypted and counted against limits",async t=>{
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple(`create table co_clients(agency_id text,id text,unique(agency_id,id));
    create table co_members(agency_id text,user_id text,role text);
    create table co_entitlements(agency_id text,connections integer);
    create table co_provider_connections(id text,agency_id text);
    insert into co_clients values('a','c'),('a','c2');
    insert into co_members values('a','owner','owner'),('a','viewer','viewer');
    insert into co_entitlements values('a',1);`);
  await db.executeMultiple(await readFile(new URL("../turso/021_woocommerce.sql",import.meta.url),"utf8"));
  const old=process.env.INTEGRATION_ENCRYPTION_KEY;process.env.INTEGRATION_ENCRYPTION_KEY="a".repeat(64);
  t.after(()=>{if(old===undefined)delete process.env.INTEGRATION_ENCRYPTION_KEY;else process.env.INTEGRATION_ENCRYPTION_KEY=old;});
  const owner=wooData(db,"owner"),viewer=wooData(db,"viewer");
  const read=async()=>({csv:'"id","title"\n"1","Hat"\n',count:1});
  assert.equal(await viewer.connect("a","c","https://shop.example.com","INR",keys,read),false);
  assert.equal(await owner.connect("a","c","https://shop.example.com","INR",keys,read),true);
  const row=(await db.execute("select * from co_woo_connections")).rows[0];
  assert.ok(!String(row.credentials).includes(keys.secret));
  assert.equal(await owner.connect("a","c2","https://other.example.com","INR",keys,read),false);
  assert.equal(await viewer.disconnect(String(row.id)),false);
  assert.ok(await viewer.list("a","c"));
  assert.equal(await owner.disconnect(String(row.id)),true);
});
