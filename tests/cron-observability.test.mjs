import assert from "node:assert/strict";
import test from "node:test";
import { cronEvent } from "../app/workspace/cron-observability.ts";

test("cron logs contain only allowlisted numeric counts", t => {
  const messages=[];
  t.mock.method(console,"log",message=>messages.push(message));
  cronEvent("feeds",Date.now(),"success",{checked:2,failed:0,token:"secret",synced:-1});
  const event=JSON.parse(messages[0]);
  assert.equal(event.event,"catalogops.cron");
  assert.equal(event.job,"feeds");
  assert.deepEqual(event.counts,{checked:2,failed:0});
  assert.equal(event.outcome,"success");
  assert.doesNotMatch(messages[0],/secret/);
});
