import assert from "node:assert/strict";
import test from "node:test";
import { importCatalog, parseFeed, suggestMapping } from "../app/catalog.ts";
import { compareSnapshots } from "../app/comparison.ts";
import { baselineSample, revisionSample } from "../app/comparison-sample.ts";
import { validateCatalog } from "../app/validation.ts";

function snapshot(csv) {
  const feed = parseFeed(csv);
  const { variants } = importCatalog(feed, suggestMapping(feed.headers));
  const profile = feed.shopify ? "shopify" : "google";
  return { variants, findings: validateCatalog(variants, profile), profile };
}

test("sample comparison shows a fix, regression, unresolved issue and offer changes", () => {
  const result = compareSnapshots(snapshot(baselineSample), snapshot(revisionSample));
  assert.deepEqual(result.counts, { introduced: 1, cleared: 1, remaining: 1, added: 1, removed: 1, unmatched: 0 });
  assert.equal(result.revisedErrors, 2);
  assert.equal(result.revisionErrors, 1);
  assert.equal(result.matched, 3);
  const cleared = result.evidence.find(({ outcome }) => outcome === "cleared");
  assert.deepEqual([cleared.beforeValue, cleared.afterValue], ["4006381333932", "4006381333931"]);
});

test("duplicate IDs and missing IDs cannot produce a false cleared finding", () => {
  const [header, invalid, good] = baselineSample.split("\n");
  const before = snapshot([header, invalid, invalid, good.replace(/^GREEN/, "")].join("\n"));
  const after = snapshot([header, invalid.replace(/4006381333932$/, "4006381333931")].join("\n"));
  const result = compareSnapshots(before, after);
  assert.equal(result.counts.unmatched, 4);
  assert.equal(result.counts.cleared, 0);
  assert.equal(result.matched, 0);
});

test("Shopify matching follows option values across row reordering", () => {
  const header = "Handle,Title,Option1 Value,Variant SKU,Variant Price";
  const baseline = snapshot([header, "bottle,Bottle,Blue,BLUE,wrong", "bottle,,Red,RED,12"].join("\n"));
  const revision = snapshot([header, "bottle,Bottle,Red,RED,12", "bottle,,Blue,BLUE,12"].join("\n"));
  const result = compareSnapshots(baseline, revision);
  assert.equal(result.matched, 2);
  assert.equal(result.counts.cleared, 1);
  assert.deepEqual([result.evidence[0].beforeRow, result.evidence[0].afterRow], [2, 3]);
  assert.throws(() => compareSnapshots(baseline, snapshot(revisionSample)), /same type/);
});
