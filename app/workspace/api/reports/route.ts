import { cloudClient } from "../../server";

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
  const client = await cloudClient(true);
  if (!client) return error("Shared workspaces are unavailable.", 503);
  if (!(await client.auth.getClaims()).data?.claims.sub) return error("Sign in to your agency workspace.", 401);
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    const [memberRows, agencyRows] = await Promise.all([
      client.from("co_members").select("agency_id").in("role", ["owner", "editor"]),
      client.from("co_agencies").select("id,name").order("name"),
    ]);
    if (memberRows.error || agencyRows.error) return error("Could not load projects.", 503);
    const allowed = memberRows.data.map(({ agency_id }) => agency_id);
    if (!allowed.length) return Response.json({ clients: [] }, { headers: noStore });
    const projects = await client.from("co_clients").select("id,agency_id,name").in("agency_id", allowed).order("name").limit(200);
    if (projects.error) return error("Could not load projects.", 503);
    const names = new Map(agencyRows.data.map(({ id, name }) => [id, name]));
    return Response.json({ clients: projects.data.map((row) => ({ ...row, agency: names.get(row.agency_id) ?? "Agency" })) }, { headers: noStore });
  }
  if (!uuid.test(id)) return error("Report not found.", 404);
  const { data, error: failure } = await client.from("co_reports").select("csv,kind").eq("id", id).maybeSingle();
  if (failure || !data) return error("Report not found.", 404);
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
  const client = await cloudClient(true);
  if (!client) return error("Shared workspaces are unavailable.", 503);
  const userId = (await client.auth.getClaims()).data?.claims.sub;
  if (typeof userId !== "string") return error("Sign in to your agency workspace.", 401);

  const body = await readBody(request);
  if (!body || typeof body !== "object") return error("The report could not be read or is too large.", 400);
  const { id, clientId, kind, source, metrics, csv } = body as Record<string, unknown>;
  if (typeof id !== "string" || !uuid.test(id) || typeof clientId !== "string" || !uuid.test(clientId)
    || !["audit", "revision"].includes(String(kind)) || typeof source !== "string" || !source.trim() || source.length > 512
    || !Array.isArray(metrics) || metrics.length > 5 || !metrics.every(validMetric)
    || typeof csv !== "string" || !csv || new TextEncoder().encode(csv).length > maxCsvBytes) {
    return error("Invalid report. Shared CSVs must be under 2 MiB.", 400);
  }
  const project = await client.from("co_clients").select("agency_id").eq("id", clientId).maybeSingle();
  if (!project.data || project.error) return error("Client project is unavailable.", 404);
  const { agency_id } = project.data;
  const result = await client.from("co_reports").insert({
    agency_id, client_id: clientId, id, kind, source,
    metrics: metrics.map(({ label, value }) => ({ label, value })), csv,
  }).select("id").single();
  if (result.error?.code === "23505") {
    const previous = await client.from("co_reports").select("id").eq("id", id).eq("client_id", clientId).eq("created_by", userId).maybeSingle();
    if (previous.data) return Response.json({ id, agencyId: agency_id }, { headers: noStore });
  }
  if (result.error) return error("Could not save this report. Ask the agency owner to check your access.", 403);
  return Response.json({ id, agencyId: agency_id }, { status: 201, headers: noStore });
}
