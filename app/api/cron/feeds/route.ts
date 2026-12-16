import { timingSafeEqual } from "node:crypto";
import { cloudConfig } from "../../../workspace/config.ts";
import { connectTurso } from "../../../workspace/auth.ts";
import { runDueMonitors } from "../../../workspace/monitor-data.ts";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || secret.length < 32 || provided.length !== expected.length ||
      !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) {
    return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const config = cloudConfig();
  if (!config) return new Response("Workspace is not configured", { status: 503 });
  const db = connectTurso(config.url, config.token);
  try {
    const result = await runDueMonitors(db);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Scheduled feed check failed", error);
    return new Response("Feed check failed", { status: 500, headers: { "Cache-Control": "no-store" } });
  } finally {
    db.close();
  }
}
