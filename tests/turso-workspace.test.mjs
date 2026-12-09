import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getMigrations } from "better-auth/db/migration";
import { connectTurso, createWorkspaceAuth } from "../app/workspace/auth.ts";
import { workspaceData } from "../app/workspace/data.ts";

test("Google signup generates an OAuth redirect with state and PKCE", async (t) => {
  const db = connectTurso("file::memory:");
  t.after(() => db.close());
  const baseURL = "http://localhost:3000";
  const clientId = "test-google-client.apps.googleusercontent.com";
  const auth = createWorkspaceAuth(db, {
    baseURL,
    secret: "fixture-secret-123456789abcdef0123456789abcdef",
    google: { clientId, clientSecret: "synthetic-google-secret" },
  });
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  const response = await auth.handler(new Request(baseURL + "/api/auth/sign-in/social", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseURL, "x-forwarded-for": "198.51.100.10" },
    body: JSON.stringify({ provider: "google", callbackURL: "/workspace", disableRedirect: true }),
  }));
  assert.equal(response.status, 200);
  const destination = new URL((await response.json()).url);
  assert.equal(destination.origin, "https://accounts.google.com");
  assert.equal(destination.searchParams.get("client_id"), clientId);
  assert.equal(destination.searchParams.get("redirect_uri"), baseURL + "/api/auth/callback/google");
  assert.equal(destination.searchParams.get("code_challenge_method"), "S256");
  assert.ok(destination.searchParams.get("code_challenge"));
  assert.ok(destination.searchParams.get("state"));
});

test("Turso workspace signs users in and isolates agency data and write roles", async (t) => {
  const db = connectTurso("file::memory:");
  t.after(() => db.close());
  const codes = new Map();
  const baseURL = "http://localhost:3000";
  const auth = createWorkspaceAuth(db, {
    baseURL, secret: "fixture-secret-123456789abcdef0123456789abcdef",
    sendCode: async (email, otp) => { codes.set(email, otp); },
  });
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  await db.executeMultiple(await readFile(new URL("../turso/001_workspace.sql", import.meta.url), "utf8"));
  const post = (path, body, ip) => auth.handler(new Request(baseURL + "/api/auth/" + path, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: baseURL, "x-forwarded-for": ip },
    body: JSON.stringify(body),
  }));
  let account = 0;
  async function login(name) {
    const email = `${name}@example.test`;
    const ip = `198.51.100.${++account}`;
    assert.equal((await post("email-otp/send-verification-otp", { email, type: "sign-in" }, ip)).status, 200);
    const response = await post("sign-in/email-otp", { email, otp: codes.get(email) }, ip);
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
    const session = await auth.api.getSession({ headers: new Headers({ Cookie: cookie }) });
    assert.equal(session.user.emailVerified, true);
    return { user: session.user, data: workspaceData(db, session.user) };
  }

  const owner = await login("owner");
  const viewer = await login("viewer");
  const editor = await login("editor");
  const outsider = await login("outsider");
  const agency = await owner.data.createAgency("Test Agency");
  const client = await owner.data.createClient(agency, "Client Store");
  const otherAgency = await outsider.data.createAgency("Other Agency");
  const otherClient = await outsider.data.createClient(otherAgency, "Other Store");

  const viewerCode = await owner.data.invite(agency, viewer.user.email, "viewer");
  assert.equal(await outsider.data.acceptInvite(viewerCode), null);
  assert.equal(await viewer.data.acceptInvite(viewerCode), agency);
  assert.equal(await viewer.data.acceptInvite(viewerCode), null);
  assert.equal(await viewer.data.invite(agency, outsider.user.email, "editor"), null);
  assert.equal(await viewer.data.createClient(agency, "Forbidden client"), null);
  assert.deepEqual(await outsider.data.clients(agency), []);
  assert.equal(await viewer.data.addIssue(agency, client, "Forbidden issue", null), false);
  assert.equal(await outsider.data.addIssue(otherAgency, client, "Cross-agency issue", null), false);

  const editorCode = await owner.data.invite(agency, editor.user.email, "editor");
  assert.equal(await editor.data.acceptInvite(editorCode), agency);
  const id = crypto.randomUUID();
  const report = { id, clientId: client, kind: "revision", source: "sample.csv", metrics: [], csv: "Evidence\n" };
  assert.equal(await editor.data.saveReport(report), agency);
  assert.equal(await editor.data.saveReport(report), agency);
  assert.equal(await outsider.data.download(id), null);
  assert.equal((await viewer.data.download(id)).csv, "Evidence\n");
  assert.equal(await viewer.data.saveReport({ ...report, id: crypto.randomUUID() }), null);
  assert.equal(await editor.data.saveReport({ ...report, id: crypto.randomUUID(), clientId: otherClient }), null);
  assert.equal(await editor.data.addIssue(agency, client, "Wrong assignee", outsider.user.id), false);
  assert.equal(await editor.data.addIssue(agency, client, "Fix price", editor.user.id), true);
  const [issue] = await editor.data.issues(agency, client);
  assert.equal(await editor.data.updateIssue(issue.id, agency, client, "resolved", editor.user.id, crypto.randomUUID()), false);
  assert.equal(await editor.data.updateIssue(issue.id, agency, client, "resolved", editor.user.id, id), true);
  assert.equal(await owner.data.changeMember(agency, editor.user.id, "remove"), true);
  assert.equal(await editor.data.download(id), null);
  assert.equal((await owner.data.issues(agency, client))[0].assignee_id, null);
});
