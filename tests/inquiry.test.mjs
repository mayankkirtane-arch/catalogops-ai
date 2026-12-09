import assert from "node:assert/strict";
import test from "node:test";
import { submitInquiry } from "../app/inquiry.ts";

test("inquiry validates input and confirms only a successful delivery", async (t) => {
  const previousUrl = process.env.AUDIT_INQUIRY_WEBHOOK_URL;
  const previousToken = process.env.AUDIT_INQUIRY_WEBHOOK_TOKEN;
  t.after(() => {
    if (previousUrl === undefined) delete process.env.AUDIT_INQUIRY_WEBHOOK_URL;
    else process.env.AUDIT_INQUIRY_WEBHOOK_URL = previousUrl;
    if (previousToken === undefined) delete process.env.AUDIT_INQUIRY_WEBHOOK_TOKEN;
    else process.env.AUDIT_INQUIRY_WEBHOOK_TOKEN = previousToken;
  });

  delete process.env.AUDIT_INQUIRY_WEBHOOK_URL;
  const idle = { status: "idle", message: "" };
  const form = new FormData();
  form.set("name", "Sample Store");
  form.set("email", "reply@example.com");
  form.set("details", "Several variants have a price mismatch.");
  assert.match((await submitInquiry("store", idle, form)).message, /not sent/);

  process.env.AUDIT_INQUIRY_WEBHOOK_URL = "https://receiver.example/inquiry";
  process.env.AUDIT_INQUIRY_WEBHOOK_TOKEN = "test-token";
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  form.set("email", "invalid email");
  assert.equal((await submitInquiry("agency", idle, form)).status, "error");
  assert.equal(fetch.mock.callCount(), 0);
  form.set("email", "reply@example.com");
  assert.equal((await submitInquiry("agency", idle, form)).status, "received");
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url.href, "https://receiver.example/inquiry");
  assert.equal(options.headers.Authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(options.body), {
    service: "agency", name: "Sample Store", email: "reply@example.com",
    details: "Several variants have a price mismatch.",
  });
  fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  assert.equal((await submitInquiry("agency", idle, form)).status, "error");
});
