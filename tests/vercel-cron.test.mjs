import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../app/api/cron/feeds/route.ts";

test("scheduled feed route rejects missing or incorrect cron credentials", async () => {
  const previous = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    assert.equal((await GET(new Request("http://localhost/api/cron/feeds"))).status, 401);
    process.env.CRON_SECRET = "a".repeat(40);
    for (const value of ["", "Bearer incorrect", `Basic ${"a".repeat(40)}`]) {
      assert.equal((await GET(new Request("http://localhost/api/cron/feeds", {headers:{authorization:value}}))).status, 401);
    }
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
