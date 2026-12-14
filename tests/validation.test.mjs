import assert from "node:assert/strict";
import test from "node:test";
import { importCatalog, parseFeed, sampleCsv, suggestMapping } from "../app/catalog.ts";
import { validateCatalog } from "../app/validation.ts";
import { validationSampleCsv } from "../app/validation-sample.ts";

function audit(csv) {
  const feed = parseFeed(csv);
  const catalog = importCatalog(feed, suggestMapping(feed.headers));
  return { ...catalog, findings: validateCatalog(catalog.variants, feed.shopify ? "shopify" : "google") };
}

test("the clean sample has two products, three variants and no findings", () => {
  const { products, variants, findings } = audit(sampleCsv);
  assert.equal(products, 2);
  assert.equal(variants.length, 3);
  assert.deepEqual(findings, []);
});

test("the 123-row audit fixture matches every documented finding", () => {
  const { products, variants, findings } = audit(validationSampleCsv);
  assert.equal(products, 121);
  assert.equal(variants.length, 123);
  assert.deepEqual(findings.map(({ row, code, severity, relatedRow }) => [row, code, severity, relatedRow ?? null]), [
    [2, "missing-title", "error", null],
    [3, "invalid-price", "error", null],
    [4, "invalid-gtin", "error", null],
    [5, "duplicate-id", "error", 4],
    [6, "missing-currency", "error", null],
    [7, "invalid-availability", "error", null],
    [8, "invalid-link", "error", null],
    [9, "missing-image", "error", null],
    [10, "missing-description", "error", null],
    [11, "missing-id", "error", null],
    [12, "invalid-currency", "error", null],
    [13, "conflicting-currency", "error", null],
    [123, "missing-variant-dimension", "warning", null],
    [124, "duplicate-variant-dimensions", "warning", 122],
  ]);
});

test("Google rows accept separate currency, structured text and optional or formatted GTINs", () => {
  const csv = [
    "id,structured_title,structured_description,price,currency,availability,link,image_link,gtin",
    "0001,Title,Description,19.00,USD,in_stock,https://example.com/p,https://example.com/i,",
    '0002,Title,Description,17.00,EUR,out_of_stock,https://example.com/q,https://example.com/j,"4006-3813-33931,036000291452"',
  ].join("\n");
  assert.deepEqual(audit(csv).findings, []);
});

test("Shopify shares product-level metadata and uses its own price and identifier rules", () => {
  const csv = [
    "Handle,Title,Option1 Value,Variant SKU,Variant Price,Variant Barcode",
    "trail,Trail Bottle,Green,REUSED,19.00,INTERNAL-001",
    "trail,,Black,REUSED,19.00,",
    "trail,,Green,OTHER,USD 19,4006381333932",
  ].join("\n");
  assert.deepEqual(audit(csv).findings.map(({ row, code, severity }) => [row, code, severity]), [
    [4, "invalid-price", "error"],
    [4, "invalid-gtin", "warning"],
    [4, "duplicate-variant-dimensions", "warning"],
  ]);
});

test("Google variants are checked independently even when they share a group", () => {
  const csv = [
    "id,item_group_id,title,description,price,availability,link,image_link,color",
    "1,group,Title,Description,19 USD,in_stock,https://example.com/p,https://example.com/i,Blue",
    "2,group,,Description,19 USD,in_stock,https://example.com/p2,,Red",
  ].join("\n");
  assert.deepEqual(audit(csv).findings.map(({ row, code }) => [row, code]), [
    [3, "missing-title"],
    [3, "missing-image"],
  ]);
});
