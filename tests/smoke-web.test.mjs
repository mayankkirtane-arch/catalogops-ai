import test from "node:test";
import assert from "node:assert/strict";
import { runSmoke,smokeOrigin } from "../scripts/smoke-web.mjs";

test("smoke checks accept origins and reject credentials, paths and insecure remote URLs",()=>{
  assert.equal(smokeOrigin("https://example.com"),"https://example.com");
  assert.equal(smokeOrigin("http://localhost:3000"),"http://localhost:3000");
  for(const value of ["http://example.com","https://user:pass@example.com","https://example.com/path","https://example.com/?secret=x"])
    assert.throws(()=>smokeOrigin(value));
});

test("smoke checks report broken pages and exposed cron endpoints",async()=>{
  const requests=[];
  const headings=["Find product feed errors. Verify your fixes.","Free product feed checker","Verify feed revisions",
    "Product feed troubleshooting guides","Sample product feed audit","Start free. Grow when you need to.","Create your agency account"];
  const results=await runSmoke("https://example.com",async(url,options)=>{
    requests.push([url,options]);
    if(url.includes("/api/cron/"))return new Response("",{status:200});
    return new Response(headings.shift()??"",{status:200});
  });
  assert.equal(results.filter(r=>!r.ok).length,2);
  assert.ok(requests.every(([,options])=>options.redirect==="manual"&&!options.headers));
});
