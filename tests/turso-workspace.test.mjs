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
  assert.equal(destination.searchParams.get("prompt"), "select_account");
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
  for (const file of ["002_monitoring","003_integrations","004_reporting","005_plans","006_catalog","007_catalog_rules","008_catalog_reviews","009_activity_inbox","010_activity_actors","011_feed_failure_issues","012_offer_error_issues"]) await db.executeMultiple(await readFile(new URL("../turso/" + file + ".sql", import.meta.url), "utf8"));
  const post = (path, body, ip) => auth.handler(new Request(baseURL + "/api/auth/" + path, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: baseURL, "x-forwarded-for": ip },
    body: JSON.stringify(body),
  }));
  let account = 0;
  async function login(name) {
    const email = `${name}@example.test`;
    const ip = `198.51.100.${++account}`;
    assert.equal((await post("email-otp/send-verification-otp", { email, type: "sign-in" }, ip)).status, 200);
    const response = await post("sign-in/email-otp", { email, otp: codes.get(email), name: ` ${name} ` }, ip);
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
    const session = await auth.api.getSession({ headers: new Headers({ Cookie: cookie }) });
    assert.equal(session.user.emailVerified, true);
    assert.equal(session.user.name, name);
    return { user: session.user, data: workspaceData(db, session.user) };
  }

  const owner = await login("owner");
  const returningEmail = owner.user.email;
  const returningIP = "198.51.100.90";
  assert.equal((await post("email-otp/send-verification-otp", { email: returningEmail, type: "sign-in" }, returningIP)).status, 200);
  const returning = await post("sign-in/email-otp", { email: returningEmail, otp: codes.get(returningEmail) }, returningIP);
  assert.equal(returning.status, 200);
  assert.equal((await returning.json()).user.name, "owner");
  const newEmail = "not-registered@example.test";
  const newIP = "198.51.100.91";
  assert.equal((await post("email-otp/send-verification-otp", { email: newEmail, type: "sign-in" }, newIP)).status, 200);
  const unnamed = await post("sign-in/email-otp", { email: newEmail, otp: codes.get(newEmail) }, newIP);
  assert.equal(unnamed.status, 400);
  assert.equal((await unnamed.json()).code, "SIGNUP_NAME_REQUIRED");
  const viewer = await login("viewer");
  const editor = await login("editor");
  const outsider = await login("outsider");
  const agency = await owner.data.createAgency("Test Agency");
  await db.execute({sql:"update co_agency_plans set plan='pro',source='preview' where agency_id=?",args:[agency]});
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
  const [pending] = await viewer.data.unresolvedIssues(agency);
  assert.equal(pending.id, issue.id);
  assert.equal(pending.assignee, editor.user.email);
  assert.deepEqual(await outsider.data.unresolvedIssues(agency), []);
  assert.equal(await editor.data.updateIssue(issue.id, agency, client, "in_progress", null, null), true);
  assert.equal((await owner.data.unresolvedIssues(agency))[0].status, "in_progress");
  assert.equal(await editor.data.updateIssue(issue.id, agency, client, "resolved", editor.user.id, crypto.randomUUID()), false);
  assert.equal(await editor.data.updateIssue(issue.id, agency, client, "resolved", editor.user.id, id), true);
  assert.deepEqual(await owner.data.unresolvedIssues(agency), []);
  assert.equal(await owner.data.changeMember(agency, editor.user.id, "remove"), true);
  assert.equal(await editor.data.download(id), null);
  assert.equal((await owner.data.issues(agency, client))[0].assignee_id, null);
});
