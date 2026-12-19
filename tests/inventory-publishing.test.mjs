process.env.CATALOGOPS_LEGACY_SHOPIFY_DIRECT_ENABLED="true";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { inventoryData } from "../app/workspace/inventory-data.ts";
import { validQuantity, inventoryAPI } from "../app/workspace/inventory-api.ts";
import { authorizationURL, encryptCredentials } from "../app/workspace/provider-api.ts";
import { migratePublishing } from "../scripts/migrate-publishing-deploy.mjs";

const agency="11111111-1111-4111-8111-111111111111",client="22222222-2222-4222-8222-222222222222";
const shop="pilot.myshopify.com",variant="gid://shopify/ProductVariant/91",item="gid://shopify/InventoryItem/31";
const location="gid://shopify/Location/42",key=Buffer.alloc(32,8),base="https://example.com";
test("production publishing migrations are repeatable and reject partial schema",async t=>{
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple("create table co_publications(id text); create table co_clients(agency_id text,id text,unique(agency_id,id)); create table co_provider_oauth(state_hash text); create table co_provider_connections(id text,agency_id text); create table co_entitlements(agency_id text,connections integer);");
  await migratePublishing(db);await migratePublishing(db);
  const columns=await db.execute("pragma table_info(co_publications)");
  assert.ok(columns.rows.some(r=>r.name==="change_field"));assert.ok(columns.rows.some(r=>r.name==="currency"));
  await db.execute("alter table co_publications drop column currency");
  await assert.rejects(migratePublishing(db));
});
async function fixture(t) {
  const env={CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED:"false",CATALOGOPS_SHOPIFY_INVENTORY_SHOP:shop,INTEGRATION_ENCRYPTION_KEY:key.toString("hex"),
    SHOPIFY_CLIENT_ID:"id",SHOPIFY_CLIENT_SECRET:"secret"};
  for (const [k,v] of Object.entries(env)) {
    const old=process.env[k];process.env[k]=v;t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
  }
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple(`create table co_clients(agency_id text,id text,unique(agency_id,id));
    create table co_members(agency_id text,user_id text,role text);
    create table co_entitlements(agency_id text,connections integer);
    create table co_provider_connections(id text,agency_id text,client_id text,provider text,target text,
      credentials text,csv text,last_error text,lease_until integer,summary text,inventory_enabled integer default 0);
    insert into co_clients values('${agency}','${client}');
    insert into co_members values('${agency}','owner','owner'),('${agency}','editor','editor'),('${agency}','viewer','viewer');
    insert into co_entitlements values('${agency}',1);`);
  await db.executeMultiple(await readFile(new URL("../turso/020_inventory_publications.sql",import.meta.url),"utf8"));
  const credentials=encryptCredentials({access:"access",refresh:"refresh",expires:Date.now()+3600000},key,
    JSON.stringify([agency,client,"shopify",shop]));
  await db.execute({sql:"insert into co_provider_connections values('conn',?,?,'shopify',?,?,?,null,0,?,0)",
    args:[agency,client,shop,credentials,`Handle,Title,Variant Price,Provider variant ID,Product status\nhat,Hat,12.00,${variant},DRAFT\n`,
      JSON.stringify({partial:false})]});
  const live={quantity:10,status:"DRAFT",scope:"write_inventory",writes:[],lost:false};
  const fetcher=async (_url,init)=>{
    const body=JSON.parse(init.body);
    if (body.query.startsWith("mutation")) {
      const q=body.variables.input.quantities[0];live.writes.push(body);
      assert.equal(q.inventoryItemId,item);assert.equal(q.locationId,location);
      assert.ok(body.query.includes("@idempotent"));
      if(q.changeFromQuantity!==live.quantity) return Response.json({data:{inventorySetQuantities:{userErrors:[{code:"CHANGE_FROM_QUANTITY_STALE"}]}}});
      live.quantity=q.quantity;
      if(live.lost) throw Error("lost response");
      return Response.json({data:{inventorySetQuantities:{userErrors:[],inventoryAdjustmentGroup:{changes:[{name:"available",quantityAfterChange:live.nullQuantity?null:live.quantity}]}}}});
    }
    return Response.json({data:{productVariant:{id:variant,product:{status:live.status},inventoryItem:{id:item,tracked:true,
      inventoryLevels:{nodes:[{location:{id:location,name:"Warehouse",isActive:true},quantities:[{name:"available",quantity:live.quantity}]}],
        pageInfo:{hasNextPage:false}}}},currentAppInstallation:{accessScopes:[{handle:live.scope}]}}});
  };
  return {db,live,fetcher,owner:inventoryData(db,"owner",base),editor:inventoryData(db,"editor",base),viewer:inventoryData(db,"viewer",base)};
}
test("inventory OAuth is explicit and restricted to the configured shop",async t=>{
  await fixture(t);
  const cfg={id:"id",baseURL:base};
  assert.equal(new URL(authorizationURL("shopify",shop,cfg,"s","v")).searchParams.get("scope"),"read_products");
  assert.equal(new URL(authorizationURL("shopify",shop,cfg,"s","v",false,true)).searchParams.get("scope"),"read_products,write_inventory,read_locations");
  assert.equal(new URL(authorizationURL("shopify","other.myshopify.com",cfg,"s","v",false,true)).searchParams.get("scope"),"read_products");
  assert.equal(validQuantity(10,111),false);assert.equal(validQuantity(10,10),false);assert.equal(validQuantity(10,0),true);
});
test("inventory requires independent approval and verifies guarded publish and restore",async t=>{
  const {owner,editor,viewer,live,fetcher}=await fixture(t);
  assert.equal(await editor.lookup(agency,client,variant,fetcher),null);
  assert.equal(await owner.propose(agency,client,variant,location,9,15,fetcher),false);
  assert.equal(await owner.propose(agency,client,variant,location,10,15,fetcher),true);
  const [p]=await owner.list(agency,client);
  assert.equal(await owner.run(agency,client,p.id,"approve",fetcher),false);
  assert.equal(await viewer.run(agency,client,p.id,"approve",fetcher),false);
  assert.equal(await editor.run(agency,client,p.id,"approve",fetcher),true);
  assert.equal(await editor.run(agency,client,p.id,"publish",fetcher),false);
  live.quantity=11;assert.equal(await owner.run(agency,client,p.id,"publish",fetcher),false);
  assert.equal(live.writes.length,0);
  live.quantity=10;assert.equal(await owner.run(agency,client,p.id,"publish",fetcher),false);
  assert.equal(await owner.propose(agency,client,variant,location,10,15,fetcher),true);
  const [next]=await owner.list(agency,client);
  assert.equal(await editor.run(agency,client,next.id,"approve",fetcher),true);
  assert.equal(await owner.run(agency,client,next.id,"publish",fetcher),true);assert.equal(live.quantity,15);
  live.quantity=14;assert.equal(await owner.run(agency,client,next.id,"restore",fetcher),false);
  live.quantity=15;assert.equal(await owner.run(agency,client,next.id,"restore",fetcher),true);
  assert.equal(live.quantity,10);assert.equal(live.writes.length,2);
});
test("lost mutation responses are never retried and can be reconciled",async t=>{
  const {owner,editor,db,live,fetcher}=await fixture(t);
  await owner.propose(agency,client,variant,location,10,15,fetcher);
  const [p]=await owner.list(agency,client);
  await editor.run(agency,client,p.id,"approve",fetcher);
  live.lost=true;assert.equal(await owner.run(agency,client,p.id,"publish",fetcher),false);
  assert.equal((await owner.list(agency,client))[0].status,"uncertain");
  assert.equal(await owner.run(agency,client,p.id,"publish",fetcher),false);
  await db.execute({sql:"update co_inventory_publications set updated_at=0 where id=?",args:[p.id]});
  assert.equal(await owner.run(agency,client,p.id,"verify",fetcher),true);
  assert.equal(live.writes.length,1);
});
test("inventory rejects active products, missing permissions and invalid IDs",async t=>{
  const {owner,live,fetcher}=await fixture(t);
  live.status="ACTIVE";await assert.rejects(owner.lookup(agency,client,variant,fetcher));
  live.status="DRAFT";live.scope="read_inventory";await assert.rejects(owner.lookup(agency,client,variant,fetcher));
  assert.equal(await owner.lookup(agency,client,"bad",fetcher),null);
  await assert.rejects(inventoryAPI(shop,"access",fetcher).set(item,location,10,500,crypto.randomUUID()));
});

test("pilot test is restricted to a single draft location and 0 to 1",async t=>{
  const {owner,editor,live,fetcher,db}=await fixture(t);
  assert.equal(await owner.propose(agency,client,variant,location,10,15,fetcher,true),false);
  live.quantity=0;
  assert.equal(await owner.propose(agency,client,variant,location,0,2,fetcher,true),false);
  assert.equal(await owner.propose(agency,client,variant,location,0,1,fetcher,true),true);
  const [p]=await owner.list(agency,client);
  assert.equal(p.pilot_test,1);
  assert.equal(await editor.run(agency,client,p.id,"approve",fetcher),true);
  assert.equal(await owner.run(agency,client,p.id,"publish",fetcher),true);
  assert.equal(live.quantity,1);
  assert.equal(await owner.run(agency,client,p.id,"restore",fetcher),true);
  assert.equal(live.quantity,0);
  await db.execute({sql:"update co_provider_connections set csv=?",args:["Handle,Title,Provider variant ID,Product status\nhat,Hat,"+variant+",DRAFT\nother,Other,gid://shopify/ProductVariant/92,DRAFT\n"]});
  assert.equal(await owner.propose(agency,client,variant,location,0,1,fetcher,true),false);
});

test("nullable Shopify quantity is reconciled with a live read on publish and restore",async t=>{
  const {owner,editor,live,fetcher}=await fixture(t);
  live.nullQuantity=true;
  assert.equal(await owner.propose(agency,client,variant,location,10,15,fetcher),true);
  const [p]=await owner.list(agency,client);
  assert.equal(await editor.run(agency,client,p.id,"approve",fetcher),true);
  assert.equal(await owner.run(agency,client,p.id,"publish",fetcher),true);
  assert.equal(live.quantity,15);
  assert.equal(await owner.run(agency,client,p.id,"restore",fetcher),true);
  assert.equal(live.quantity,10);
  assert.equal((await owner.list(agency,client))[0].status,"restored");
});
test("unexpected non-null mutation quantities remain unconfirmed",async ()=>{
  const fetcher=async ()=>Response.json({data:{inventorySetQuantities:{userErrors:[],
    inventoryAdjustmentGroup:{changes:[{name:"available",quantityAfterChange:99}]}}}});
  await assert.rejects(inventoryAPI(shop,"access",fetcher).set(item,location,10,15,crypto.randomUUID()));
});

test("client inventory requires both platform enablement and recorded client consent",async t=>{
  const {owner,db,fetcher}=await fixture(t);
  const oldFlag=process.env.CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED;
  process.env.CATALOGOPS_SHOPIFY_INVENTORY_SHOP="different.myshopify.com";
  try {
    process.env.CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED="true";
    assert.equal(await owner.lookup(agency,client,variant,fetcher),null);
    await db.execute("update co_provider_connections set inventory_enabled=1");
    assert.ok(await owner.lookup(agency,client,variant,fetcher));
    assert.equal(await owner.lookup(agency,"33333333-3333-4333-8333-333333333333",variant,fetcher),null);
    process.env.CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED="false";
    assert.equal(await owner.lookup(agency,client,variant,fetcher),null);
  } finally {
    process.env.CATALOGOPS_SHOPIFY_INVENTORY_SHOP=shop;
    if(oldFlag===undefined) delete process.env.CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED;
    else process.env.CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED=oldFlag;
  }
});
