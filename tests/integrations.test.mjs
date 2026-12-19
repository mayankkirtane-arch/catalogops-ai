process.env.CATALOGOPS_LEGACY_SHOPIFY_DIRECT_ENABLED="true";
import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {createClient} from "@libsql/client";
import {createHmac} from "node:crypto";
import {parseFeed} from "../app/catalog.ts";
import {authorizationURL,validTarget,encryptCredentials,decryptCredentials,exchangeCode,refreshCredentials,verifyShopifyCallback,fetchProviderCatalog} from "../app/workspace/provider-api.ts";
import {priorityModel,rankChecks} from "../app/workspace/priority-model.ts";
import {integrationData,syncDueConnections} from "../app/workspace/provider-data.ts";
import {catalogData} from "../app/workspace/catalog-data.ts";
import {migrateClientInventory} from "../scripts/migrate-client-inventory.mjs";

const config={id:"fixture-id",secret:"fixture-secret",key:Buffer.alloc(32,17),baseURL:"http://localhost:3000"};
const reply=data=>new Response(JSON.stringify(data),{headers:{"Content-Type":"application/json"}});
const googleScope="https://www.googleapis.com/auth/content";
const googleToken={access_token:"fixture-access",refresh_token:"fixture-refresh",expires_in:3600,scope:googleScope};
const product=(offer,id=offer)=>({name:`accounts/123/products/en~US~${id}`,offerId:offer,contentLanguage:"en",feedLabel:"US",productAttributes:{title:"Demo product",description:"Test",price:{amountMicros:"19990000",currencyCode:"USD"},availability:"IN_STOCK",gtins:["4006381333931"]},productStatus:{itemLevelIssues:[{code:"missing-image",severity:"DISAPPROVED",description:"Image missing"}]}});
const variant=(id,price="19.99")=>({id:`gid://shopify/ProductVariant/${id}`,sku:`SKU-${id}`,barcode:"4006381333931",price,selectedOptions:[{name:"Color",value:String(id)}],product:{id:"gid://shopify/Product/1",handle:"demo-product",title:"Demo product",description:"Description",vendor:"Demo",featuredImage:{url:"https://example.com/image.jpg"}}});

test("authorization URLs use distinct callbacks, minimal Shopify scope and Google PKCE",()=>{
  const merchant=new URL(authorizationURL("merchant","123",config,"state-value","verifier"));
  assert.equal(merchant.hostname,"accounts.google.com");assert.equal(merchant.searchParams.get("code_challenge_method"),"S256");assert.equal(merchant.searchParams.get("scope"),googleScope);assert.equal(merchant.searchParams.get("redirect_uri"),"http://localhost:3000/api/integrations/merchant/callback");
  const shop=new URL(authorizationURL("shopify","Demo.myshopify.com",config,"state-value","verifier"));
  assert.equal(shop.hostname,"demo.myshopify.com");assert.equal(shop.searchParams.get("scope"),"read_products");
  for(const bad of ["https://demo.myshopify.com","demo.myshopify.com.evil.test","demo.myshopify.com@evil.test","localhost","x/y.myshopify.com"])assert.throws(()=>validTarget("shopify",bad));
  assert.throws(()=>validTarget("merchant","123/abc"));
});

test("credentials are authenticated-encrypted and tied to the specific connection",()=>{
  const tokens={access:"secret-access",refresh:"secret-refresh",expires:123};const encrypted=encryptCredentials(tokens,config.key,"agency/client");
  assert.ok(!encrypted.includes("secret"));assert.deepEqual(decryptCredentials(encrypted,config.key,"agency/client"),tokens);
  assert.throws(()=>decryptCredentials(encrypted,config.key,"other/client"));assert.throws(()=>decryptCredentials(encrypted,Buffer.alloc(32,9),"agency/client"));
});

test("Shopify callback validates signature, exact shop, timestamp and duplicate parameters",()=>{
  const now=Date.now();const q=new URLSearchParams({code:"abc",shop:"demo.myshopify.com",state:"xyz",timestamp:String(Math.floor(now/1000))});
  const msg=[...q].sort(([a],[b])=>a<b?-1:1).map(([k,v])=>`${k}=${v}`).join("&");q.set("hmac",createHmac("sha256",config.secret).update(msg).digest("hex"));
  assert.equal(verifyShopifyCallback(q,config.secret,"demo.myshopify.com",now),true);
  assert.equal(verifyShopifyCallback(q,config.secret,"other.myshopify.com",now),false);assert.equal(verifyShopifyCallback(q,config.secret,"demo.myshopify.com",now+700000),false);
  q.append("code","duplicate");assert.equal(verifyShopifyCallback(q,config.secret,"demo.myshopify.com",now),false);
});

test("token exchange requests expiring Shopify offline credentials and refresh rotation",async()=>{
  const fixture={access_token:"shop-access",refresh_token:"refresh-one",scope:"read_products",expires_in:3600};
  const first=await exchangeCode("shopify","demo.myshopify.com",config,"auth-code","unused",async(url,init)=>{assert.equal(url,"https://demo.myshopify.com/admin/oauth/access_token");assert.equal(init.body.get("expiring"),"1");assert.equal(init.redirect,"error");return reply(fixture);});
  const next=await refreshCredentials("shopify","demo.myshopify.com",config,first,async(url,init)=>{assert.equal(init.body.get("grant_type"),"refresh_token");assert.equal(init.body.get("refresh_token"),"refresh-one");return reply({...fixture,refresh_token:"refresh-two"});});assert.equal(next.refresh,"refresh-two");
  await assert.rejects(()=>exchangeCode("shopify","demo.myshopify.com",config,"code","unused",async()=>reply({...fixture,refresh_token:undefined})));
});

test("Merchant API paginates processed products and preserves native disapproval evidence",async()=>{
  let calls=0;
  const result=await fetchProviderCatalog("merchant","123","token",async(url,init)=>{calls++;const u=new URL(url);assert.equal(u.origin,"https://merchantapi.googleapis.com");assert.equal(u.pathname,"/products/v1/accounts/123/products");assert.equal(init.headers.Authorization,"Bearer token");return reply(calls===1?{products:[product("offer-1")],nextPageToken:"page-two"}:{products:[product("offer-2")]});});
  assert.equal(calls,2);assert.equal(result.summary.variants,2);assert.equal(result.summary.errors,2);assert.equal(result.summary.partial,false);const feed=parseFeed(result.csv);assert.equal(feed.records[0].values[4],"19.990000 USD");assert.equal(feed.records[0].values[5],"in_stock");
});

test("Shopify uses read-only GraphQL pagination and audits imported variants",async()=>{
  let calls=0;const result=await fetchProviderCatalog("shopify","demo.myshopify.com","token",async(url,init)=>{calls++;assert.equal(url,"https://demo.myshopify.com/admin/api/2026-07/graphql.json");assert.equal(init.headers["X-Shopify-Access-Token"],"token");const body=JSON.parse(init.body);assert.match(body.query,/^query /);assert.equal(body.variables.after,calls===1?null:"next");return reply({data:{productVariants:{nodes:[variant(calls,calls===2?"not-price":"19.99")],pageInfo:{hasNextPage:calls===1,endCursor:calls===1?"next":null}}}});});
  assert.equal(result.summary.products,1);assert.equal(result.summary.variants,2);assert.equal(result.summary.errors,1);assert.equal(parseFeed(result.csv).shopify,true);
  await assert.rejects(()=>fetchProviderCatalog("shopify","demo.myshopify.com","token",async()=>reply({errors:[{message:"query failed"}]})));
});

test("tenant-scoped OAuth state, owner access, encrypted storage, replay rejection and sync authorization",async t=>{
  const old={};for(const [key,value] of Object.entries({INTEGRATION_ENCRYPTION_KEY:config.key.toString("hex"),MERCHANT_GOOGLE_CLIENT_ID:config.id,MERCHANT_GOOGLE_CLIENT_SECRET:config.secret,SHOPIFY_CLIENT_ID:config.id,SHOPIFY_CLIENT_SECRET:config.secret})){old[key]=process.env[key];process.env[key]=value;}
  t.after(()=>{for(const [key,value] of Object.entries(old)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple("create table user(id text primary key); insert into user values('owner'),('editor'),('viewer'),('outsider');");
  for(const file of ["001_workspace.sql","003_integrations.sql"])await db.executeMultiple(await readFile(new URL(`../turso/${file}`,import.meta.url),"utf8"));
  await migrateClientInventory(db);
  await db.executeMultiple("insert into co_agencies(id,name) values('agency','A'); insert into co_members values('agency','owner','owner'),('agency','editor','editor'),('agency','viewer','viewer'); insert into co_clients(id,agency_id,name) values('client','agency','C');");
  for(const file of ["002_monitoring.sql","004_reporting.sql","005_plans.sql","006_catalog.sql","007_catalog_rules.sql","008_catalog_reviews.sql","009_activity_inbox.sql"])await db.executeMultiple(await readFile(new URL(`../turso/${file}`,import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/016_automation.sql",import.meta.url),"utf8"));
  const ai=priorityModel(db,"owner");
  const key="fixture-only-password";
  const groups=["missing-id","missing-price"].map(code=>({code,errors:1,warnings:0}));
  assert.equal(await priorityModel(db,"editor").save("agency","client","google","test",key,2),false);
  for (const provider of ["google","anthropic","openai","xai"]) {
    assert.equal(await ai.save("agency","client",provider,"fixture-model",key,2),true);
    assert.ok(!JSON.stringify((await db.execute("select * from co_priority_models")).rows).includes(key));
    const result=await rankChecks(db,"agency","client",groups,async (url,options)=>{
      assert.match(url,/^https:.*chat\/completions$/);
      assert.equal(options.headers.Authorization,"Bearer "+key);
      return reply({choices:[{message:{content:'["missing-price","missing-id"]'}}]});
    });
    assert.equal(result.codes[0],"missing-price");
    const invalid=await rankChecks(db,"agency","client",groups,async()=>reply({choices:[{message:{content:'["unknown"]'}}]}));
    assert.match(invalid.source,/unavailable/);
    const capped=await rankChecks(db,"agency","client",groups,async()=>{throw Error("over quota");});
    assert.equal(capped.source,"CatalogOps");
    assert.equal(await ai.remove("agency","client"),true);
  }
  const withUser=u=>integrationData(db,u,config.baseURL),owner=withUser("owner"),editor=withUser("editor"),viewer=withUser("viewer"),outsider=withUser("outsider");
  assert.equal(await editor.begin("agency","client","merchant","123"),null);
  const denied=new URL(await owner.begin("agency","client","merchant","123"));
  const declined=await owner.finish("merchant",new URLSearchParams({state:denied.searchParams.get("state"),code:"code"}),async url=>
    url.includes("oauth2.googleapis.com")?reply(googleToken):new Response(null,{status:403}));
  assert.equal(declined.reason,"account");
  assert.equal((await owner.list("agency","client")).length,0);
  const url=new URL(await owner.begin("agency","client","merchant","123"));assert.equal(await owner.begin("agency","client","merchant","123"),null);
  const query=new URLSearchParams({state:url.searchParams.get("state"),code:"fixture-code"});
  assert.equal(await outsider.finish("merchant",query,async()=>{throw new Error("must not call provider")}),null);
  const callback=await owner.finish("merchant",query,async(url,init)=>{
    if(url==="https://oauth2.googleapis.com/token"){assert.ok(init.body.get("code_verifier"));return reply(googleToken);}
    assert.equal(new URL(url).pathname,"/products/v1/accounts/123/products");
    return reply({products:[product("first")]});
  });assert.equal(callback.ok,true);
  assert.equal(await owner.finish("merchant",query),null);assert.equal(await outsider.list("agency","client").then(r=>r.length),0);
  const [connection]=await viewer.list("agency","client");assert.ok(!("credentials" in connection));
  assert.equal(connection.canImport,true);
  const catalog=catalogData(db,"editor");
  assert.equal(await catalog.latest("agency","client"),null);
  assert.equal(await catalog.importProvider("agency","client",0,connection.id,connection.lastSync-1),false);
  assert.equal(await catalog.importProvider("agency","client",0,connection.id,connection.lastSync),true);
  assert.match((await catalog.latest("agency","client")).csv,/first/);
  await db.execute("update co_provider_connections set last_attempt=0");
  const stored=(await db.execute("select credentials from co_provider_connections")).rows[0].credentials;assert.ok(!stored.includes("fixture-access"));
  assert.equal(await viewer.sync(connection.id),null);assert.equal(await outsider.download(connection.id),null);assert.equal(await editor.disconnect(connection.id),false);
  assert.deepEqual(await editor.sync(connection.id,async()=>reply({products:[product("offer")]})),{ok:true});assert.equal((await viewer.list("agency","client"))[0].summary.errors,1);assert.ok((await viewer.download(connection.id)).csv.includes("offer"));
  assert.equal(await owner.sync(connection.id),null);
  await db.execute("update co_provider_connections set last_attempt=0");
  const failure=await owner.sync(connection.id,async()=>new Response("denied",{status:403}));assert.equal(failure.ok,false);assert.match(failure.error,/denied access/);
  const [failed]=await owner.list("agency","client");
  assert.equal(failed.canImport,false);
  assert.equal(await catalog.importProvider("agency","client",1,failed.id,failed.lastSync),false);
  assert.equal((await viewer.list("agency","client"))[0].summary.errors,1);assert.ok((await viewer.download(connection.id)).csv.includes("offer"));
  assert.equal(await owner.disconnect(connection.id),true);assert.equal((await viewer.list("agency","client")).length,0);
  const store="demo.myshopify.com";
  assert.equal(await owner.begin("agency","client","shopify",store),null);
  const httpsOwner=integrationData(db,"owner","https://app.example.com");
  const start=new URL(await httpsOwner.begin("agency","client","shopify",store));
  const params=new URLSearchParams({shop:store,code:"test",state:start.searchParams.get("state"),timestamp:String(Math.floor(Date.now()/1000))});
  params.sort();
  params.set("hmac",createHmac("sha256",config.secret).update(params.toString()).digest("hex"));
  const shop=await httpsOwner.finish("shopify",params,async url=>url.endsWith("access_token")?
    reply({...googleToken,scope:"read_products"}):reply({data:{productVariants:{nodes:[variant(1)],pageInfo:{hasNextPage:false}}}}));
  assert.equal(shop.ok,true);
  const [connected]=await viewer.list("agency","client");
  assert.equal(connected.summary.variants,1);
  assert.equal(connected.canImport,true);
  assert.equal(await editor.schedule(connected.id,6),false);
  assert.equal(await httpsOwner.schedule(connected.id,6),true);
  const makeDue = () => db.executeMultiple("update co_provider_connections set last_attempt=0; update co_sync_schedules set next_sync=0;");
  await makeDue();
  let calls=0;
  const limited=async()=>{calls++;return new Response(null,{status:429});};
  await Promise.all([syncDueConnections(db,config.baseURL,limited),syncDueConnections(db,config.baseURL,limited)]);
  assert.equal(calls,1);
  const [retry] = await viewer.list("agency","client");
  assert.equal(retry.failures,1);
  assert.ok(retry.nextSync>Date.now()+250000);
  await makeDue();
  const next=await syncDueConnections(db,config.baseURL,async()=>reply({data:{productVariants:{nodes:[variant(2)],pageInfo:{hasNextPage:false}}}}));
  assert.equal(next.synced,1);
  assert.equal((await viewer.list("agency","client"))[0].failures,0);
  assert.equal(await httpsOwner.schedule(connected.id,0),true);
  await db.execute("update co_provider_connections set summary=json_set(summary,'$.partial',1)");
  assert.equal(await catalog.importProvider("agency","client",1,connected.id,connected.lastSync),false);
});

test("client inventory OAuth requires opt-in and a verified Shopify scope",async ()=>{
  const keys=["CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED","CATALOGOPS_SHOPIFY_INVENTORY_SHOP"];
  const old=keys.map(k=>process.env[k]);
  try {
    delete process.env.CATALOGOPS_SHOPIFY_INVENTORY_SHOP;
    delete process.env.CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED;
    const url=(opt)=>new URL(authorizationURL("shopify","client.myshopify.com",config,"state","verifier",false,opt));
    assert.equal(url(true).searchParams.get("scope"),"read_products");
    process.env.CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED="true";
    assert.equal(url(false).searchParams.get("scope"),"read_products");
    assert.equal(url(true).searchParams.get("scope"),"read_products,write_inventory,read_locations");
    const {verifyShopifyInventoryAccess}=await import("../app/workspace/provider-api.ts");
    assert.equal(await verifyShopifyInventoryAccess("client.myshopify.com","token",async()=>reply({data:{currentAppInstallation:{accessScopes:[{handle:"read_inventory"}]}}})),false);
    assert.equal(await verifyShopifyInventoryAccess("client.myshopify.com","token",async()=>reply({data:{currentAppInstallation:{accessScopes:[{handle:"write_inventory"}]}}})),true);
  } finally {
    keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i];});
  }
});
