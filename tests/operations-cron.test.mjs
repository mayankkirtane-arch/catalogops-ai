import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../app/api/cron/operations/route.ts";

test("operations cron rejects missing, short and invalid credentials", async () => {
  const previous = process.env.CRON_SECRET;
  const request = authorization => new Request("http://localhost/api/cron/operations", {
    headers: authorization ? { authorization } : {},
  });
  try {
    delete process.env.CRON_SECRET;
    assert.equal((await GET(request())).status, 401);
    process.env.CRON_SECRET = "short";
    assert.equal((await GET(request("Bearer short"))).status, 401);
    process.env.CRON_SECRET = "a".repeat(40);
    for (const value of ["", "Bearer incorrect", `Basic ${"a".repeat(40)}`, `Bearer ${"b".repeat(40)}`]) {
      const response = await GET(request(value));
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
