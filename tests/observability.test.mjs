import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { requestErrorEvent, safeDigest } from "../app/observability.ts";
import { checkWorkspaceReadiness } from "../app/workspace/readiness.ts";

test("request events exclude paths and arbitrary error details",()=>{
  const event=requestErrorEvent("/workspace/client/private-id","render","secret-token");
  assert.deepEqual(event,{event:"catalogops.request_error",area:"workspace",type:"render",digest:undefined});
  assert.equal(safeDigest("123abc"),"123abc");
  assert.equal(safeDigest("x".repeat(200)),undefined);
  assert.equal(requestErrorEvent("/api/cron/operations","route").area,"cron");
});
test("readiness detects missing schema without returning database details",async()=>{
  const db=createClient({url:"file::memory:"});
  try {
    assert.equal(await checkWorkspaceReadiness(db),false);
    await db.executeMultiple(`create table co_agencies(id text);
      create table co_members(agency_id text,user_id text,role text);
      create table co_monitors(id text);create table co_catalog_versions(id text);
      create table co_publications(id text);`);
    assert.equal(await checkWorkspaceReadiness(db),true);
  } finally {db.close();}
});
