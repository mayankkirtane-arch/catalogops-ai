import { cloudServer, signedInWorkspace } from "../../../workspace/server";
import { cloudConfig } from "../../../workspace/config";
import { readOutput } from "../../../workspace/feed-output";

export async function GET(request:Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const server = cloudServer();
  const headers = {"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
  const unavailable = () => new Response("Feed unavailable.",{status:404,headers});
  if (!server || !/^[a-f0-9-]{36}$/i.test(id)) return unavailable();
  const authorization = request.headers.get("authorization");
  let csv;
  if (authorization) {
    if (!cloudConfig()?.baseURL.startsWith("https://") || !/^Basic [a-z0-9+/=]{1,128}$/i.test(authorization)) return unavailable();
    const match = /^catalogops:([\w-]{43})$/.exec(Buffer.from(authorization.slice(6),"base64").toString("utf8"));
    if (!match) return unavailable();
    csv = await readOutput(server.db,id,{password:match[1]});
  } else {
    const session = await signedInWorkspace();
    if (!session) return new Response("Sign in to access the feed.",{status:401,headers:{...headers,"WWW-Authenticate":'Basic realm="CatalogOps"'}});
    csv = await readOutput(server.db,id,{uid:session.user.id});
  }
  if (!csv) return unavailable();
  return new Response(csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8",
    "Content-Disposition":'attachment; filename="catalogops-feed.csv"'}});
}
