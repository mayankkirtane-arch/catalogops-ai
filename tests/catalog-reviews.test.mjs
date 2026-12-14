import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { catalogData, inspectCatalog } from "../app/workspace/catalog-data.ts";
import { reviewDiff } from "../app/workspace/review-diff.ts";

const inspect = csv => inspectCatalog(csv,"","all");
test("review compares reordered feeds by offer ID, including custom columns", () => {
  const before = inspect("id,title,custom,old\nX,Xray,red,\nY,York,blue,\nZ,Zebra,gold,");
  const after = inspect("title,id,custom,new\nYork,Y,green,\nXray,X,red,\nAxe,A,black,");
  const diff = reviewDiff(before, after);
  assert.deepEqual(diff.added,["new"]);
  assert.deepEqual(diff.removed,["old"]);
  assert.deepEqual(diff.changes.map(c => c.kind),["Edited","Added","Removed"]);
  assert.deepEqual(diff.changes[0].cells,[{field:"custom",before:"blue",after:"green"}]);
  assert.equal(reviewDiff(before, before).changes.length,0);
});

test("Shopify variants keep their identity when option rows move", () => {
  const header = "Handle,Title,Option1 Value,Variant SKU,Variant Price\n";
  const before = inspect(header+"bottle,Bottle,Green,G,19\nbottle,Bottle,Black,B,21");
  const after = inspect(header+"bottle,Bottle,Black,B,18\nbottle,Bottle,Green,G,19");
  const {changes} = reviewDiff(before,after);
  assert.equal(changes.length,1);
  assert.equal(changes[0].kind,"Edited");
  assert.deepEqual(changes[0].cells,[{field:"Variant Price",before:"21",after:"18"}]);
});

test("duplicate identifiers never produce guessed edits", () => {
  const before = inspect("id,title\nX,Same\nX,Again");
  const after = inspect("id,title\nX,Updated");
  assert.deepEqual(reviewDiff(before,after).changes.map(c => c.kind),
    ["Unmatched after","Unmatched before","Unmatched before"]);
});
import { reviewData } from "../app/workspace/review-data.ts";

async function setup(t) {
  const db = createClient({url:"file::memory:"});
  t.after(() => db.close());
  await db.executeMultiple(`create table user(id text primary key,email text);
    insert into user values('owner','owner@example.test'),('editor','edit@example.test'),
      ('viewer','view@example.test'),('outsider','other@example.test');`);
  const dir = new URL("../turso/", import.meta.url);
  for (const file of (await readdir(dir)).filter(f => /^\d+_.*\.sql$/.test(f)).sort()) {
    await db.executeMultiple(await readFile(new URL(file,dir),"utf8"));
  }
  await db.executeMultiple(`insert into co_agencies(id,name) values('a','A'),('b','B');
    update co_agency_plans set plan='pro',source='preview' where agency_id='a';
    insert into co_members values('a','owner','owner'),('a','editor','editor'),('a','viewer','viewer'),('b','outsider','owner');
    insert into co_clients(id,agency_id,name) values('c','a','C'),('d','b','D'),('e','a','E');`);
  const catalog = catalogData(db,"editor");
  await catalog.import("a","c",0,"id,title\nA,Alpha","test.csv");
  const first = await catalog.latest("a","c");
  return {db, catalog, first, editor: reviewData(db,"editor"), owner: reviewData(db,"owner"),
    viewer: reviewData(db,"viewer"), outsider: reviewData(db,"outsider")};
}

test("review requests require the author and decisions require a different active editor or owner", async t => {
  const {db, first, owner, editor, viewer, outsider} = await setup(t);
  const target = ["a","c",first.id];
  assert.equal(await owner.submit(...target,""),false);
  assert.equal(await editor.submit(...target,"x".repeat(1001)),false);
  assert.equal(await editor.submit(...target," Check prices "),true);
  assert.equal(await editor.submit(...target,"duplicate"),false);
  assert.equal((await owner.queue("a"))[0].requester,"edit@example.test");
  assert.deepEqual(await outsider.queue("a"),[]);
  assert.deepEqual(await outsider.history("a","c"),[]);
  assert.equal(await owner.decide("a","e",first.id,"approved",""),false);
  for(const actor of [viewer, outsider, editor]) {
    assert.equal(await actor.decide(...target,"approved",""),false);
  }
  assert.equal(await owner.decide(...target,"changes"," \n"),false);
  assert.equal(await owner.decide(...target,"unknown","test"),false);
  assert.equal(await owner.decide(...target,"changes","Fix price"),true);
  assert.equal(await editor.submit(...target,""),false);
  const [entry] = await viewer.history("a","c");
  assert.equal(entry.request_note,"Check prices");
  assert.equal(entry.feedback,"Fix price");
  assert.equal(entry.reviewer,"owner@example.test");
  assert.deepEqual(await owner.queue("a"),[]);
  assert.equal(await owner.baseline("a","c",1),null);
  const other = catalogData(db,"owner");
  await other.import("a","e",0,"id,title\nB,Beta","sample.csv");
  const next = (await other.latest("a","e")).id;
  assert.equal(await owner.submit("a","e",next,""),true);
  await db.execute("update co_members set role='viewer' where user_id='editor'");
  assert.equal(await editor.decide("a","e",next,"approved",""),false);
});

test("an edit closes a pending review and stale forms cannot act on the new draft", async t => {
  const {catalog,first,editor,owner} = await setup(t);
  await editor.submit("a","c",first.id,"");
  await catalog.changeCells("a","c",1,[0],1,"Beta");
  assert.equal(await owner.decide("a","c",first.id,"approved",""),false);
  assert.equal(await editor.submit("a","c",first.id,""),false);
  assert.equal((await owner.history("a","c"))[0].status,"superseded");
  assert.deepEqual(await owner.queue("a"),[]);
  assert.equal((await owner.baseline("a","c",2)).kind,"previous");
  const second = await catalog.latest("a","c");
  assert.equal(await editor.submit("a","c",second.id,""),true);
  const votes = await Promise.all(["approved","changes"].map(d => owner.decide("a","c",second.id,d,"Decision")));
  assert.equal(votes.filter(Boolean).length,1);
});

test("approval snapshot survives version cleanup and is replaced only by a later approval", async t => {
  const {catalog,first,editor,owner,outsider} = await setup(t);
  await editor.submit("a","c",first.id,"");
  assert.equal(await owner.decide("a","c",first.id,"approved",""),true);
  for(let i=1; i<=21; i++) await catalog.changeCells("a","c",i,[0],1,"Item "+i);
  assert.equal(await catalog.download(first.id),null);
  const saved = await owner.baseline("a","c",22);
  assert.equal(saved.kind,"approved");
  assert.equal(saved.csv,first.csv);
  assert.equal(await outsider.baseline("a","c",22),null);
  const latest = await catalog.latest("a","c");
  await editor.submit("a","c",latest.id,"");
  assert.equal(await owner.decide("a","c",latest.id,"approved",""),true);
  assert.equal((await editor.baseline("a","c",22)).csv,latest.csv);
  assert.equal((await editor.history("a","c")).length,2);
});
