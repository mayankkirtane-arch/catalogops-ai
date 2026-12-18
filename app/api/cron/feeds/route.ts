import { timingSafeEqual } from "node:crypto";
import { cloudConfig } from "../../../workspace/config.ts";
import { connectTurso } from "../../../workspace/auth.ts";
import { runDueMonitors } from "../../../workspace/monitor-data.ts";
import { cronEvent } from "../../../workspace/cron-observability.ts";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const actualBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  if (!secret || secret.length < 32 || actualBytes.length !== expectedBytes.length ||
      !timingSafeEqual(actualBytes, expectedBytes)) {
    return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const config = cloudConfig();
  if (!config) return new Response("Workspace is not configured", { status: 503 });
  const db = connectTurso(config.url, config.token);
  const started = Date.now();
  try {
    const result = await runDueMonitors(db);
    cronEvent("feeds", started, result.failed ? "failed" : "success", result);
    return Response.json(result, { status: result.failed ? 500 : 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    cronEvent("feeds", started, "failed");
    return new Response("Feed check failed", { status: 500, headers: { "Cache-Control": "no-store" } });
  } finally {
    db.close();
  }
}
