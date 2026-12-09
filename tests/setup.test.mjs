import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("the App Router baseline identifies CatalogOps AI", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<h1>Find product feed errors/);
  assert.match(page, /href="\/feed-checker"/);
});
