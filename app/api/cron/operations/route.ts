import { runApprovedPublications } from "../../../workspace/publish-automation.ts";
import { timingSafeEqual } from "node:crypto";
import { cloudConfig } from "../../../workspace/config.ts";
import { connectTurso } from "../../../workspace/auth.ts";
import { advanceFixJobs, verifyHarnessReleases } from "../../../workspace/fix-harness.ts";
import { syncDueConnections } from "../../../workspace/provider-data.ts";
import { runDueAgencyReports } from "../../../workspace/reporting.ts";
import { cronEvent } from "../../../workspace/cron-observability.ts";
import { checkPublications } from "../../../workspace/publishing.ts";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const actualBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  const headers = { "Cache-Control": "no-store" };
  if (!secret || secret.length < 32 || actualBytes.length !== expectedBytes.length ||
      !timingSafeEqual(actualBytes, expectedBytes)) {
    return new Response("Unauthorized", { status: 401, headers });
  }
  const config = cloudConfig();
  if (!config) return new Response("Workspace is not configured", { status: 503, headers });
  const db = connectTurso(config.url, config.token);
  const started = Date.now();
  const results: Record<string, unknown> = {};
  let failed = false;
  try {
    // Run independent jobs even if another job fails. Existing job functions enforce
    // entitlements, leases and workspace permissions at the database boundary.
    const tasks = [
      ["reports", () => runDueAgencyReports(db)],
      ["fixes", async () => ({ processed: await advanceFixJobs(db) })],
      ["verification", () => verifyHarnessReleases(db)],
      ["connections", () => syncDueConnections(db, config.baseURL)],
      ["publications", () => checkPublications(db, config.baseURL)],
      ["approved-publishing", () => runApprovedPublications(db, config.baseURL)],
    ] as const;
    for (const [name, run] of tasks) {
      const jobStarted = Date.now();
      try {
        const result = await run();
        results[name] = result ?? { completed: true };
        const errors = "failed" in result && result.failed > 0;
        if (errors) failed = true;
        cronEvent(name, jobStarted, errors ? "failed" : "success", result);
      } catch {
        failed = true;
        results[name] = { error: "Job failed" };
        cronEvent(name, jobStarted, "failed");
      }
    }
    cronEvent("operations", started, failed ? "failed" : "success");
    return Response.json(results, { status: failed ? 500 : 200, headers });
  } finally {
    db.close();
  }
}
