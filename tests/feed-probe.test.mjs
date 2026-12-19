import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

function probe(url) {
  const env = { ...process.env };
  delete env.FEED_PROBE_URL;
  if (url !== undefined) env.FEED_PROBE_URL = url;
  return spawnSync(process.execPath, ["scripts/probe-feed.mjs"], { env, encoding: "utf8" });
}

test("feed probe requires a URL and rejects unsafe URLs without exposing them", () => {
  const missing = probe();
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Set FEED_PROBE_URL/);
  const unsafe = probe("https://user:private-token@127.0.0.1/feed.csv");
  assert.equal(unsafe.status, 1);
  assert.match(unsafe.stderr, /failed/);
  assert.doesNotMatch(unsafe.stdout + unsafe.stderr, /private-token/);
});
