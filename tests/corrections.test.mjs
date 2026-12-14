import assert from "node:assert/strict";
import test from "node:test";
import {parseFeed,suggestMapping,importCatalog,sampleCsv} from "../app/catalog.ts";
import {validateCatalog} from "../app/validation.ts";
import {appendFeedColumn,applyCellEdits,changesBetween,correctedCsv,suggestCorrections} from "../app/corrections.ts";

const audit=(feed,mapping=suggestMapping(feed.headers))=>validateCatalog(importCatalog(feed,mapping).variants,feed.shopify?"shopify":"google");

test("safe bulk suggestions normalize explicit stock, price and GTIN without inventing facts",()=>{
  const original=parseFeed(sampleCsv.replace("19.00 USD","19.00usd").replaceAll("in_stock","in-stock").replace("Demo Outfitters,,","Demo Outfitters,4006-381333-931,"));
  const mapping=suggestMapping(original.headers);
  const edits=suggestCorrections(original,mapping,"google");
  assert.equal(edits.length,5);
  const fixed=applyCellEdits(original,edits);
  assert.equal(audit(fixed).length,0);assert.ok(audit(original).length>0);
  assert.equal(changesBetween(original,fixed).length,5);
  assert.equal(suggestCorrections(fixed,mapping,"google").length,0);
  assert.equal(original.records[0].values[mapping.price],"19.00usd");
  assert.equal(fixed.records[0].values[mapping.gtin],"4006381333931");
});

test("ambiguous and invalid values and conflicting mappings are not auto-corrected",()=>{
  const feed=parseFeed("id,title,description,price,currency,availability,gtin,link,image_link\na,,,$19.00,EUR,sold soon,4006381333932,example.com,\nb,B,D,19.00USD,EUR,,123,https://example.com,https://example.com/image.jpg");
  const mapping=suggestMapping(feed.headers);
  assert.deepEqual(suggestCorrections(feed,mapping,"google"),[]);
  const shared=parseFeed(sampleCsv.replace("19.00 USD","19.00usd"));
  assert.equal(suggestCorrections(shared,{...suggestMapping(shared.headers),sku:suggestMapping(shared.headers).price},"google").length,0);
});

test("manual changes preserve unrelated data, original rows, quoting and exact machine-import values",()=>{
  const original=parseFeed('id,title,description,price,extra\na,"A, one","line 1\nline 2",19 USD,=1+1\nb,B,"A ""quote""",20 USD,000001');
  const expanded=appendFeedColumn(original,"availability");
  assert.throws(()=>appendFeedColumn(expanded,"Availability"));
  const changes=expanded.records.map(r=>({row:r.row,column:5,before:"",after:"in_stock"}));
  const fixed=applyCellEdits(expanded,changes);
  assert.equal(changesBetween(original,fixed).length,2);
  const roundtrip=parseFeed(correctedCsv(fixed));
  assert.deepEqual(roundtrip.headers,fixed.headers);
  assert.deepEqual(roundtrip.records,fixed.records);
  assert.equal(roundtrip.records[0].values[4],"=1+1");
  assert.equal(roundtrip.records[1].values[4],"000001");
  assert.equal(original.headers.length,5);
  assert.throws(()=>applyCellEdits(fixed,changes));
  assert.throws(()=>applyCellEdits(expanded,[changes[0],{...changes[0],after:"out_of_stock"}]));
});
