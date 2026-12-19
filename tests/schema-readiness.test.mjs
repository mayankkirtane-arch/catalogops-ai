import assert from "node:assert/strict";
import test from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { getMigrations } from "better-auth/db/migration";
import { connectTurso, createWorkspaceAuth } from "../app/workspace/auth.ts";
import { checkWorkspaceSchema } from "../app/workspace/schema-readiness.ts";

test("schema check detects missing migrations and passes on a fresh migrated workspace", async t => {
  const db = connectTurso("file::memory:");
  t.after(() => db.close());
  const before = await checkWorkspaceSchema(db);
  assert.equal(before.ready, false);
  assert.ok(before.missing.includes("co_members"));
  const auth = createWorkspaceAuth(db, {
    baseURL: "http://localhost:3000", secret: "test-secret-".repeat(4),
    google: { clientId: "test", clientSecret: "test" },
  });
  await (await getMigrations(auth.options)).runMigrations();
  const directory = new URL("../turso/", import.meta.url);
  for (const name of (await readdir(directory)).filter(x => x.endsWith(".sql")).sort()) {
    await db.executeMultiple(await readFile(new URL(name, directory), "utf8"));
  }
  assert.deepEqual(await checkWorkspaceSchema(db), { ready: true, missing: [] });
  await db.execute("drop trigger co_shopify_output_changed");
  const incomplete = await checkWorkspaceSchema(db);
  assert.equal(incomplete.ready, false);
  assert.ok(incomplete.missing.includes("co_shopify_output_changed"));
});
