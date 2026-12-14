import { signedInWorkspace } from "../../../workspace/server";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const agency = params.get("agency") ?? "";
  const client = params.get("client") ?? "";
  const revision = Number(params.get("revision"));
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (![agency, client].every(id => uuid.test(id)) || !Number.isSafeInteger(revision) || revision < 1) {
    return new Response("Not found.", { status: 404 });
  }
  const session = await signedInWorkspace();
  const csv = await session?.releases.download(agency, client, revision);
  if (!csv) return new Response("Not found.", { status: 404 });
  return new Response(csv, { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="catalogops-approved-revision-${revision}.csv"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
