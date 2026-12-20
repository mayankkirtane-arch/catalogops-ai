import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { claimPublishAttempt } from "../app/workspace/publish-automation.ts";

test("automatic publishing claims require current owner consent and independent approval", async () => {
  const db=createClient({url:"file::memory:"});
  try {
    await db.executeMultiple(`
      create table co_clients(agency_id text,id text,primary key(agency_id,id));
      create table co_provider_connections(id text primary key,agency_id text,client_id text,provider text,target text);
      create table co_members(agency_id text,user_id text,role text);
      create table co_entitlements(agency_id text,connections integer);
      create table co_catalog_versions(id text,agency_id text,client_id text,revision integer,created_by text);
      create table co_catalog_reviews(version_id text,status text,decided_by text);
      insert into co_clients values('a','c');
      insert into co_provider_connections values('p','a','c','shopify','shop');
      insert into co_members values('a','owner','owner');
      insert into co_entitlements values('a',1);
      insert into co_catalog_versions values('v','a','c',1,'author');
      insert into co_catalog_reviews values('v','approved','reviewer');
    `);
    await db.executeMultiple(await readFile(new URL("../turso/026_publish_automation.sql",import.meta.url),"utf8"));
    await db.execute("insert into co_publish_automation(connection_id,agency_id,client_id,provider,target,actor,enabled_at) values('p','a','c','shopify','shop','owner',1)");
    const claim=(target="shop",revision=1,now=1000000)=>claimPublishAttempt(db,"p","a","c","owner",target,revision,now);
    assert.equal(await claim("other"),false);
    assert.equal(await claim("shop",2),false);
    assert.equal(await claim(),true);
    assert.equal(await claim(),false);
    assert.equal(await claim("shop",1,1300000),true);
    assert.equal(await claim("shop",1,1600000),true);
    assert.equal(await claim("shop",1,1900000),false);
    await db.execute("update co_catalog_versions set revision=2");
    await db.execute("update co_catalog_reviews set decided_by='author'");
    assert.equal(await claim("shop",2,2000000),false);
    await db.execute("update co_catalog_reviews set decided_by='reviewer'");
    await db.execute("update co_members set role='editor'");
    assert.equal(await claim("shop",2,2000000),false);
    await db.execute("update co_members set role='owner'");
    assert.equal(await claim("shop",2,2000000),true);
  } finally { db.close(); }
});
