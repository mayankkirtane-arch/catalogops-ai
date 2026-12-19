import test from "node:test";
import assert from "node:assert/strict";
import { readFile,readdir } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { sampleCsv,parseFeed } from "../app/catalog.ts";
import { fetchProviderCatalog } from "../app/workspace/provider-api.ts";
import { shopifyEdits } from "../app/workspace/shopify-output.ts";
import { outputSettings,readOutput } from "../app/workspace/feed-output.ts";
import { monitorData,runMonitor } from "../app/workspace/monitor-data.ts";

const [header,trail]=sampleCsv.trim().split("\n");
const source=header+",shopify_variant_id\n"+trail+",91";
async function snapshot(overrides={}) {
  const result=await fetchProviderCatalog("shopify","pilot.myshopify.com","fixture",async(_,init)=>{
    const {query}=JSON.parse(init.body);
    for(const field of ["currencyCode","status","inventoryPolicy","availableForSale"]) assert.ok(query.includes(field));
    return Response.json({data:{shop:{currencyCode:"USD"},productVariants:{pageInfo:{hasNextPage:false},
      nodes:[{id:"gid://shopify/ProductVariant/91",price:"19.95",availableForSale:false,inventoryPolicy:"DENY",
        product:{id:"gid://shopify/Product/8",status:"ACTIVE",title:"Bottle",handle:"bottle"},...overrides}]}}});
  });
  return result.csv;
}

test("Shopify checks exact IDs, currency, 5% boundary, product status and inventory policy",async()=>{
  const feed=parseFeed(source), csv=await snapshot();
  assert.deepEqual(shopifyEdits(feed,csv).map(e=>e.after),["19.95 USD","out_of_stock"]);
  assert.equal(shopifyEdits(parseFeed(source.replace("19.00","19.95").replace("in_stock","out_of_stock")),csv).length,0);
  for (const data of [csv.replace("ACTIVE","DRAFT"),csv.replace("ACTIVE","ARCHIVED"),csv.replace("USD","INR"),
    csv+"\n"+csv.trim().split("\n")[1],await snapshot({price:"19.950001"}),await snapshot({price:"0"}),
    await snapshot({inventoryPolicy:"CONTINUE"}),await snapshot({availableForSale:null})])
    assert.throws(()=>shopifyEdits(feed,data));
  for(const bad of [source.replace(",91",",99"),source.replace("in_stock","preorder"),source.replace("in_stock","backorder"),
    source+"\n"+trail+",91",source.replace("shopify_variant_id","sku"),source.replace("shopify_variant_id","sale_price,shopify_variant_id").replace(",91",",,91")])
    assert.throws(()=>shopifyEdits(parseFeed(bad),csv));
});

async function setup(t) {
  const db=createClient({url:"file::memory:"});
  t.after(()=>db.close());
  await db.executeMultiple("pragma foreign_keys=on; create table user(id text primary key,email text); insert into user(id) values('owner'),('editor');");
  const dir=new URL("../turso/",import.meta.url);
  for(const file of (await readdir(dir)).filter(f=>f.endsWith(".sql")).sort()) {
    await db.executeMultiple(await readFile(new URL(file,dir),"utf8"));
    if(file.startsWith("001_")) await db.executeMultiple(`insert into co_agencies(id,name) values('a','Agency');
      insert into co_members values('a','owner','owner'),('a','editor','editor');
      insert into co_clients(id,agency_id,name) values('c','a','Pilot'),('other','a','Other');`);
  }
  await db.execute("update co_agency_plans set plan='ultra' where agency_id='a'");
  const monitors=monitorData(db,"owner"),now=Date.now();
  for (const client of ["c","other"]) assert.ok(await monitors.create("a",client,"Feed","https://example.com/feed.csv",6,now));
  const [{id}]=await monitors.list("a","c");
  const [{id:other}]=await monitors.list("a","other");
  await db.execute({sql:`insert into co_provider_connections(id,agency_id,client_id,provider,target,credentials,created_at,last_sync,summary,csv)
    values('shop','a','c','shopify','pilot.myshopify.com','fixture',?,?,?,?)`,args:[now,now,'{"partial":false}',await snapshot()]});
  const owner=outputSettings(db,"owner"),editor=outputSettings(db,"editor");
  assert.equal(await editor.configure(id,10,true),false);
  assert.equal(await owner.configure(other,10,true),false);
  assert.ok(await owner.configure(id,10,true));
  const run=(time=now,csv=source)=>runMonitor(db,id,"owner",async()=>csv,time);
  const read=(time=Date.now())=>readOutput(db,id,{uid:"owner"},time);
  return {db,monitors,now,id,owner,editor,run,read};
}

test("scheduled output verifies Shopify changes, preserves source history and allows owner rollback",async t=>{
  const {db,monitors,now,id,owner,editor,read}=await setup(t);
  assert.equal(await runMonitor(db,id,undefined,async()=>source,now),"success");
  const csv=await read();
  assert.match(csv,/19\.95 USD,out_of_stock/);
  const [m]=await monitors.list("a","c");
  assert.equal(m.ready,1);
  assert.equal(m.runs[0].result.output.edits.length,2);
  assert.ok(m.rollback_at);
  assert.equal(await editor.rollback(id,m.rollback_at),false);
  assert.equal(await owner.rollback(id,m.rollback_at-1),false);
  assert.equal(await owner.rollback(id,m.rollback_at),true);
  assert.match(await read(),/19\.00 USD,in_stock/);
  assert.equal(await owner.rollback(id,m.rollback_at),false);
  assert.equal((await monitors.list("a","c"))[0].shopify_mode,0);
});

test("failed, changed, partial, stale or disconnected Shopify snapshots stop delivery",async t=>{
  const {db,now,run,read}=await setup(t);
  await run();
  assert.ok(await read());
  assert.ok(!await read(now+22500000));
  await db.execute("update co_provider_connections set last_error='provider unavailable'");
  assert.ok(!await read());
  await run(now+70000);
  assert.ok(!await read());
  await db.execute("update co_provider_connections set last_error=null,summary='{\"partial\":true}'");
  await run(now+140000);
  assert.ok(!await read());
  await db.execute("update co_provider_connections set summary='{\"partial\":false}'");
  await run(now+210000);
  assert.ok(await read());
  await db.execute({sql:"update co_provider_connections set csv=?",args:[await snapshot({price:"21.00"})]});
  assert.ok(!await read());
  await run(now+280000);
  assert.ok(!await read());
  await db.execute("delete from co_provider_connections");
  assert.equal((await db.execute("select * from co_feed_outputs")).rows.length,0);
});
