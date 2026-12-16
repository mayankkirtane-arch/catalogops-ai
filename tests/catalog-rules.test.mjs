import assert from "node:assert/strict";
import test from "node:test";
import {sampleCsv,parseFeed} from "../app/catalog.ts";
import {runRules} from "../app/workspace/catalog-rules.ts";

const rule={enabled:true,condition:"contains",field:"title",match:"BOTTLE",operation:"prefix",target:"title",value:"TrailCo"};
const apply=(csv,...rules)=>runRules(csv,{automatic:false,rules});

test("rules run in order and preview only final cell changes",()=>{
  const second={...rule,match:"trailco",operation:"suffix",value:"500 ml"};
  const result=apply(sampleCsv,rule,second,{...rule,enabled:false});
  assert.deepEqual(result.counts,[2,2,0]);
  assert.equal(result.rows,2);
  assert.equal(result.changes.length,2);
  assert.equal(result.changes[0].after,"TrailCo Trail bottle, green 500 ml");
  assert.equal(apply(result.csv,rule,second).changes.length,0);
  assert.deepEqual(parseFeed(result.csv).records[2],parseFeed(sampleCsv).records[2]);
});

test("rules protect identifiers, reject malformed actions and skip Shopify image rows",()=>{
  for(const patch of [{target:"id"},{target:"price"},{operation:"constructor"},{condition:"unknown"},{value:""}])
    assert.throws(()=>apply(sampleCsv,{...rule,...patch}));
  const shopify="Handle,Title,Variant SKU,Image Src\nbag,Bag,S1,\nbag,,,https://example.com/image.jpg";
  const result=apply(shopify,{...rule,condition:"all",operation:"set",value:"Travel bag"});
  assert.equal(result.rows,1);
  assert.equal(parseFeed(result.csv).records[1].values[1],"");
});

test("empty values can be filled without overwriting existing data",()=>{
  const result=apply(sampleCsv,{...rule,condition:"all",target:"color",operation:"fill",value:"Natural"});
  assert.equal(result.changes.length,1);
  assert.equal(result.changes[0].after,"Natural");
});
