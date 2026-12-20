import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { findHelpTopics, helpTopics, publicSources } from "../app/help/knowledge.ts";
import { reserveHelpRequest } from "../app/help/quota.ts";

test("help retrieves public guides and safely handles unknown questions",()=>{
  assert.equal(findHelpTopics("invalid GTIN")[0].id,"guide-invalid-gtin");
  assert.equal(findHelpTopics("how do I compare revisions")[0].id,"compare");
  assert.deepEqual(findHelpTopics("xyzzy unrelated"),[]);
  assert.equal(findHelpTopics("tell me more","checker")[0].id,"checker");
  assert.ok(helpTopics.every(t=>t.href.startsWith("/")&&!t.href.startsWith("//")));
  assert.deepEqual(Object.keys(publicSources([helpTopics[0]])[0]).sort(),["href","id","title"]);
});

test("shared quota is atomic and resets at the next day",async()=>{
  const db=createClient({url:"file::memory:"});
  try {
    await db.executeMultiple(await readFile(new URL("../turso/025_help_quota.sql",import.meta.url),"utf8"));
    const now=Date.UTC(2026,0,1,0,0,0);
    assert.equal(await reserveHelpRequest(db,now,2),true);
    assert.equal(await reserveHelpRequest(db,now,2),true);
    assert.equal(await reserveHelpRequest(db,now,2),false);
    assert.equal(await reserveHelpRequest(db,now+86400000,2),true);
    const rows=await db.execute("select used from co_help_quota where bucket='public'");
    assert.equal(Number(rows.rows[0].used),1);
  } finally {db.close();}
});
