import test from "node:test";
import assert from "node:assert/strict";
import { publicPages } from "../app/site-public-pages.ts";
import { pageMetadata } from "../app/site.ts";
import { helpTopics, findHelpTopics } from "../app/help/knowledge.ts";

test("registered public descriptions stay in sync with metadata and help",()=>{
  const paths=new Set();
  for(const page of publicPages) {
    assert.ok(page.path.startsWith("/")&&!page.path.startsWith("//"));
    assert.ok(!paths.has(page.path));
    paths.add(page.path);
    assert.equal(pageMetadata("Title","Fallback",page.path).description,page.description);
    assert.ok(helpTopics.some(topic=>topic.href===page.path&&topic.answer===page.description));
  }
});

test("help finds current public pages without returning duplicate links",()=>{
  const results=findHelpTopics("compare baseline revised CSV");
  assert.ok(results.some(topic=>topic.href==="/compare"));
  assert.equal(new Set(results.map(topic=>topic.href)).size,results.length);
  assert.deepEqual(findHelpTopics("xyzzy unrelated"),[]);
});
