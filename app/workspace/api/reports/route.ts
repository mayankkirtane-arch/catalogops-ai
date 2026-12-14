import { cloudServer, signedInWorkspace } from "../../server";

const maxCsvBytes = 2 * 1024 * 1024;
const maxRequestBytes = 3 * maxCsvBytes + 8192;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const noStore = { "Cache-Control": "private, no-store" };
const error = (message: string, status: number) => Response.json({ error: message }, { status, headers: noStore });

async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let value = "";
  let size = 0;
  try {
    while (true) {
      const { done, value: bytes } = await reader.read();
      if (done) return JSON.parse(value + decoder.decode());
      size += bytes.byteLength;
      if (size > maxRequestBytes) return null;
      value += decoder.decode(bytes, { stream: true });
    }
  } catch {
    return null;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function validMetric(metric: unknown) {
  if (!metric || typeof metric !== "object") return false;
  const item = metric as { label?: unknown; value?: unknown };
  return typeof item.label === "string" && item.label.length > 0 && item.label.length <= 32
    && typeof item.value === "number" && Number.isSafeInteger(item.value) && item.value >= 0;
}

export async function GET(request: Request) {
  if (!cloudServer()) return error("Shared workspaces are unavailable.", 503);
  const workspace = await signedInWorkspace();
  if (!workspace) return error("Sign in to your agency workspace.", 401);
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    const clients = await workspace.data.saveTargets().catch(() => null);
    return clients ? Response.json({ clients }, { headers: noStore }) : error("Could not load projects.", 503);
  }
  if (!uuid.test(id)) return error("Report not found.", 404);
  const data = await workspace.data.download(id).catch(() => null);
  if (!data) return error("Report not found.", 404);
  return new Response("\uFEFF" + data.csv, { headers: {
    ...noStore, "Content-Type": "text/csv; charset=utf-8", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `attachment; filename="catalogops-${data.kind === "revision" ? "revision" : "audit"}.csv"`,
  } });
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin" && site !== "none") || request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return error("Send a same-origin JSON request.", 400);
  }
  if (!cloudServer()) return error("Shared workspaces are unavailable.", 503);
  const workspace = await signedInWorkspace();
  if (!workspace) return error("Sign in to your agency workspace.", 401);

  const body = await readBody(request);
  if (!body || typeof body !== "object") return error("The report could not be read or is too large.", 400);
  const { id, clientId, kind, source, metrics, csv } = body as Record<string, unknown>;
  if (typeof id !== "string" || !uuid.test(id) || typeof clientId !== "string" || !uuid.test(clientId)
    || (kind !== "audit" && kind !== "revision") || typeof source !== "string" || !source.trim() || source.length > 512
    || !Array.isArray(metrics) || metrics.length > 5 || !metrics.every(validMetric)
    || typeof csv !== "string" || !csv || new TextEncoder().encode(csv).length > maxCsvBytes) {
    return error("Invalid report. Shared CSVs must be under 2 MiB.", 400);
  }
  const agencyId = await workspace.data.saveReport({
    clientId, id, kind, source,
    metrics: metrics.map(({ label, value }) => ({ label, value })), csv,
  }).catch(() => null);
  if (!agencyId) return error("Could not save this report. Ask the agency owner to check your access.", 403);
  return Response.json({ id, agencyId }, { status: 201, headers: noStore });
}
