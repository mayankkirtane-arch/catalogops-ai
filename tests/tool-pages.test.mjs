import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tools } from "../app/tools/content.ts";
import { guides } from "../app/guides/content.ts";

test("public checker pages have unique slugs and valid guide links",()=>{
  assert.equal(new Set(tools.map(t=>t.slug)).size,tools.length);
  for(const tool of tools){
    assert.match(tool.slug,/^[a-z0-9-]+$/);
    assert.ok(guides.some(g=>g.slug===tool.guide));
    assert.ok(tool.steps.length>=3);
    assert.ok(tool.limit.length>0);
  }
});
test("checker pages are included in the public sitemap and link to the checker",async()=>{
  const sitemap=await readFile(new URL("../app/sitemap.ts",import.meta.url),"utf8");
  const page=await readFile(new URL("../app/tools/[tool]/page.tsx",import.meta.url),"utf8");
  assert.match(sitemap,/tools\.map/);
  assert.match(page,/href="\/feed-checker"/);
});
