import assert from "node:assert/strict";
import test from "node:test";
import { importCatalog, parseFeed, sampleCsv, suggestMapping } from "../app/catalog.ts";

test("imports the sample into two products and three separate variants", () => {
  const feed = parseFeed(sampleCsv);
  const catalog = importCatalog(feed, suggestMapping(feed.headers));
  assert.equal(catalog.products, 2);
  assert.equal(catalog.variants.length, 3);
  assert.equal(catalog.variants[0].title, "Trail bottle, green");
});

test("supports UTF-8 BOM, CRLF, escaped quotes and multiline cells", () => {
  const feed = parseFeed('\uFEFFid,title\r\n001,"A ""quoted""\r\nname"\r\n002,Next');
  assert.deepEqual(feed.records, [
    { row: 2, values: ["001", 'A "quoted"\nname'] },
    { row: 4, values: ["002", "Next"] },
  ]);
});

test("reports malformed CSV rather than shifting columns", () => {
  assert.throws(() => parseFeed("id,title\n1"), /Row 2 has 1 columns/);
  assert.throws(() => parseFeed('id,title\n1,"open'), /missing its closing quote/);
  assert.throws(() => parseFeed("id,ID\n1,2"), /duplicate column headers/);
  assert.throws(() => parseFeed("id,title\n"), /at least one product row/);
});

test("groups Shopify variants by handle and skips rows that only add images", () => {
  const feed = parseFeed([
    "Handle,Title,Vendor,Option1 Value,Variant SKU,Variant Price,Variant Barcode,Image Src,Image Position",
    "trail,Trail Bottle,Demo,Green,TRAIL-GRN,19.00,00012345678905,https://example.com/bottle.jpg,1",
    "trail,,,Black,,19.00,,,",
    "trail,,,,,,,https://example.com/side.jpg,2",
  ].join("\n"));
  const catalog = importCatalog(feed, suggestMapping(feed.headers));
  assert.equal(catalog.products, 1);
  assert.equal(catalog.imageRows, 1);
  assert.equal(catalog.variants.length, 2);
  assert.equal(catalog.variants[0].gtin, "00012345678905");
  assert.equal(catalog.variants[0].offerId, "");
  assert.equal(catalog.variants[1].title, "Trail Bottle");
  assert.deepEqual(catalog.variants[1].options, ["Black"]);
});

test("recalculates product groups when a custom column is mapped", () => {
  const feed = parseFeed("parent,offer\nA,1\nA,2");
  const mapping = suggestMapping(feed.headers);
  assert.equal(importCatalog(feed, mapping).products, 2);
  const catalog = importCatalog(feed, { ...mapping, productGroup: 0, offerId: 1 });
  assert.equal(catalog.products, 1);
  assert.deepEqual(catalog.variants.map(({ offerId }) => offerId), ["1", "2"]);
});
