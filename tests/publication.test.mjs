process.env.CATALOGOPS_LEGACY_SHOPIFY_DIRECT_ENABLED="true";
import assert from "node:assert/strict";
import test from "node:test";
import {readFile,readdir} from "node:fs/promises";
import {createClient} from "@libsql/client";
import {authorizationURL,encryptCredentials,fetchProviderCatalog} from "../app/workspace/provider-api.ts";
import {catalogData} from "../app/workspace/catalog-data.ts";
import {reviewData} from "../app/workspace/review-data.ts";
import {publishing,checkPublications} from "../app/workspace/publishing.ts";
import {titleChange} from "../app/workspace/publish-api.ts";
import {monitorData,runDueMonitors} from "../app/workspace/monitor-data.ts";
import {sampleCsv} from "../app/catalog.ts";

const shop="pilot.myshopify.com", source="accounts/123/dataSources/7";
const base="https://example.com", variant="gid://shopify/ProductVariant/91", product="gid://shopify/Product/35";
const name="accounts/123/products/en~US~sku/123", key=Buffer.alloc(32,7);
const reply=data=>Response.json(data);
async function database(t) {
  const db=createClient({url:"file::memory:"});
  t.after(()=>db.close());
  await db.executeMultiple(`create table user(id text primary key,email text);
    insert into user(id) values('owner'),('editor'),('viewer'),('outsider');`);
  const dir=new URL("../turso/",import.meta.url);
  for(const path of (await readdir(dir)).filter(x=>x.endsWith(".sql")).sort()){
    await db.executeMultiple(await readFile(new URL(path,dir),"utf8"));
    if(path.startsWith("001_")) await db.executeMultiple(`insert into co_agencies(id,name) values('a','Agency');
      insert into co_members values('a','owner','owner'),('a','editor','editor'),('a','viewer','viewer');
      insert into co_clients(id,agency_id,name) values('c','a','Pilot');`);
  }
  return db;
}

async function fixture(t,provider="shopify",kind="title") {
  const db=await database(t);
  const env={INTEGRATION_ENCRYPTION_KEY:key.toString("hex"),SHOPIFY_CLIENT_ID:"id",SHOPIFY_CLIENT_SECRET:"fixture",
    MERCHANT_GOOGLE_CLIENT_ID:"id",MERCHANT_GOOGLE_CLIENT_SECRET:"fixture",
    CATALOGOPS_SHOPIFY_PUBLISH_SHOP:shop,CATALOGOPS_MERCHANT_PUBLISH_SOURCE:source};
  for(const [k,v] of Object.entries(env)){
    const old=process.env[k];process.env[k]=v;
    t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
  }
  const google=provider==="merchant", target=google?"123":shop;
  const item={name,offerId:"sku/123",contentLanguage:"en",feedLabel:"US",dataSource:source,productAttributes:{title:"Original"}};
  const snapshot=await fetchProviderCatalog(provider,target,"fixture",async()=>reply(google?{products:[item]}:
    {data:{shop:{currencyCode:"USD"},productVariants:{nodes:[{id:variant,price:"12.99",product:{id:product,title:"Original",handle:"hat",status:"DRAFT"}}],pageInfo:{hasNextPage:false}}}}));
  const credentials=encryptCredentials({access:"secret",refresh:"secret",expires:Date.now()+3600000},key,
    JSON.stringify(["a","c",provider,target]));
  const now=Date.now();
  await db.execute({sql:`insert into co_provider_connections
    (id,agency_id,client_id,provider,target,credentials,created_at,last_sync,summary,csv)
    values('conn','a','c',?,?,?,?,?,?,?)`,args:[provider,target,credentials,now,now,JSON.stringify(snapshot.summary),snapshot.csv]});
  const draft=catalogData(db,"editor"), owner=publishing(db,"owner",base);
  assert.ok(await draft.importProvider("a","c",0,"conn",now));
  assert.ok(await draft.changeCells("a","c",1,[0],google?2:kind==="price"?5:1,kind==="price"?"13.50":"Revised"));
  const version=await draft.latest("a","c");
  assert.ok(await reviewData(db,"editor").submit("a","c",version.id,""));
  assert.equal((await owner.view("a","c")).proposals.length,0);
  assert.ok(await reviewData(db,"owner").decide("a","c",version.id,"approved",""));
  const [proposal]=(await owner.view("a","c")).proposals;
  assert.ok(proposal);
  const live={price:"12.99",currency:"USD",title:"Original",status:"DRAFT",writes:[],scope:"write_products",lost:false,source};
  async function fetcher(url,init) {
    const body=init.body?JSON.parse(init.body):{};
    if (init.method==="PATCH" || body.query?.startsWith("mutation")) {
      live.writes.push({url,body});
      if (body.query?.includes("productVariantsBulkUpdate")) {
        live.price=body.variables.variants[0].price;
        return reply({data:{productVariantsBulkUpdate:{productVariants:[{id:variant,price:live.price}],userErrors:[]}}});
      }
      live.title=google?body.productAttributes.title:body.variables.product.title;
      if (live.lost) throw Error("Lost response");
      return reply(google?{}:{data:{productUpdate:{product:{id:product,title:live.title},userErrors:[]}}});
    }
    return reply(google?{...item,dataSource:live.source,productAttributes:{title:live.title}}:
      {data:{shop:{currencyCode:live.currency},currentAppInstallation:{accessScopes:[{handle:live.scope}]},
        productVariant:{id:variant,price:live.price,product:{id:product,title:live.title,status:body.query.includes("status")?live.status:undefined,variants:{nodes:[{id:variant}]}}}}});
  }
  const run=(intent="publish",proof=proposal.digest)=>owner.run("a","c","conn",intent,proof,fetcher);
  return {db,owner,draft,proposal,live,run,fetcher,csv:snapshot.csv};
}

test("Shopify publication requires independent approval, owner access, scope, live match and one claim",async t=>{
  const {db,owner,proposal,live,run,fetcher}=await fixture(t);
  const config={id:"id",baseURL:base};
  assert.equal(new URL(authorizationURL("shopify",shop,config,"state","verifier")).searchParams.get("scope"),"read_products");
  assert.equal(new URL(authorizationURL("shopify",shop,config,"state","verifier",true)).searchParams.get("scope"),"write_products");
  for(const uid of ["editor","viewer","outsider"])
    assert.equal(await publishing(db,uid,base).run("a","c","conn","publish",proposal.digest,fetcher),"blocked");
  assert.equal(await owner.run("a","other","conn","publish",proposal.digest,fetcher),"blocked");
  assert.equal(await run("publish","forged"),"blocked");
  live.scope="read_products";assert.equal(await run(),"permission");
  live.scope="write_products";live.title="External";assert.equal(await run(),"conflict");
  assert.equal(live.writes.length,0);
  live.title="Original";
  assert.deepEqual((await Promise.all([run(),run()])).sort(),["blocked","verified"]);
  assert.equal(live.writes.length,1);
  assert.deepEqual(live.writes[0].body.variables.product,{id:product,title:"Revised"});
  const [entry]=(await owner.view("a","c")).entries;
  assert.ok(entry.verified_at);
  live.title="External";assert.equal(await run("rollback",entry.id),"conflict");
  live.title="Revised";assert.equal(await run("rollback",entry.id),"verified");
  assert.equal(live.title,"Original");
  assert.equal(await run("rollback",entry.id),"blocked");
  assert.equal(await run(),"blocked");
  assert.equal(live.writes.length,2);
});

test("Shopify pilot checks current draft status before both publish and rollback",async t=>{
  const {owner,live,run}=await fixture(t);
  for (const status of ["ACTIVE","ARCHIVED","UNLISTED",null,undefined]) {
    live.status=status;
    assert.equal(await run(),"draftRequired");
  }
  assert.equal(live.writes.length,0);
  assert.equal((await owner.view("a","c")).entries.length,0);
  live.status="DRAFT";
  assert.equal(await run(),"verified");
  const [entry]=(await owner.view("a","c")).entries;
  live.status="ACTIVE";
  assert.equal(await run("rollback",entry.id),"draftRequired");
  assert.equal(live.writes.length,1);
  assert.equal(live.title,"Revised");
  live.status="DRAFT";
  assert.equal(await run("rollback",entry.id),"verified");
  assert.equal(live.title,"Original");
});

test("Merchant PATCH targets the pinned API source and one field, uncertain writes only re-read",async t=>{
  const {db,owner,live,run,fetcher}=await fixture(t,"merchant");
  live.source="accounts/123/dataSources/8";
  assert.equal(await run(),"unavailable");
  live.source=source;live.lost=true;
  assert.equal(await run(),"unconfirmed");
  const [entry]=(await owner.view("a","c")).entries;
  assert.equal(entry.verified_at,null);
  assert.equal(await run(),"blocked");
  assert.deepEqual(await checkPublications(db,base,fetcher,entry.created_at+299999),{checked:0,failed:0});
  assert.deepEqual(await checkPublications(db,base,fetcher,entry.created_at+300000),{checked:1,failed:0});
  assert.deepEqual(await checkPublications(db,base,fetcher,entry.created_at+600000),{checked:0,failed:0});
  assert.equal(live.writes.length,1);
  const url=new URL(live.writes[0].url);
  assert.equal(url.pathname,"/products/v1/accounts/123/productInputs/ZW5-VVN-c2t1LzEyMw");
  assert.equal(url.searchParams.get("dataSource"),source);
  assert.equal(url.searchParams.get("updateMask"),"productAttributes.title");
  assert.deepEqual(live.writes[0].body.productAttributes,{title:"Revised"});
  live.lost=false;
  assert.equal(await run("rollback",entry.id),"verified");
  assert.equal(live.title,"Original");
});

test("reject changed identities, multiple field edits, disabled destinations and stale approvals",async t=>{
  const {csv,draft,run,live}=await fixture(t);
  for(const bad of [csv.replace("Original","New").replace("12.99","50.00"),csv.replace("91","92"),csv.replace("Original","=formula")])
    assert.equal(titleChange("shopify",shop,shop,csv,bad),null);
  delete process.env.CATALOGOPS_SHOPIFY_PUBLISH_SHOP;
  assert.equal(await run(),"blocked");
  process.env.CATALOGOPS_SHOPIFY_PUBLISH_SHOP=shop;
  assert.ok(await draft.changeCells("a","c",2,[0],1,"Newer"));
  assert.equal(await run(),"blocked");
  assert.equal(live.writes.length,0);
});

test("scheduled feeds stay on cadence, bound transient retries and recover",async t=>{
  const db=await database(t), monitor=monitorData(db,"owner"), start=Date.now()+60000;
  assert.ok(await monitor.create("a","c","Daily","https://example.com/data.csv",24,start));
  const due=async()=>Number((await db.execute("select next_run from co_monitors")).rows[0].next_run);
  const ok=async()=>sampleCsv, fail=async()=>{throw Object.assign(Error("transient"),{code:"ETIMEDOUT"});};
  assert.deepEqual(await runDueMonitors(db,ok,start+10000),{checked:1,failed:0});
  assert.equal(await due(),start+86400000);
  for(const delay of [300000,900000,86400000]){
    const now=await due();
    assert.deepEqual(await runDueMonitors(db,fail,now),{checked:1,failed:1});
    assert.equal(await due(),now+delay);
    assert.equal((await runDueMonitors(db,ok,now+100)).checked,0);
  }
  assert.deepEqual(await runDueMonitors(db,ok,await due()),{checked:1,failed:0});
  assert.deepEqual(await monitor.needsAttention("a"),[]);
});

test("Shopify price pilot validates currency, permissions, draft status, rollback and audit",async t=>{
  const {owner,proposal,live,run}=await fixture(t,"shopify","price");
  assert.equal(proposal.change.field,"price");
  live.currency="EUR";assert.equal(await run(),"unavailable");
  live.currency="USD";live.scope="read_products";assert.equal(await run(),"permission");
  live.scope="write_products";live.status="ACTIVE";assert.equal(await run(),"draftRequired");
  live.status="DRAFT";live.price="12.98";assert.equal(await run(),"conflict");
  live.price="12.99";assert.equal(await run(),"verified");
  assert.equal(live.price,"13.50");
  const [entry]=(await owner.view("a","c")).entries;
  assert.equal(entry.change_field,"price");assert.equal(entry.currency,"USD");
  assert.equal(await run("rollback",entry.id),"verified");assert.equal(live.price,"12.99");
  assert.equal(live.writes.length,2);
});
