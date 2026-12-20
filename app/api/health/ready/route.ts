import { timingSafeEqual } from "node:crypto";
import { createClient } from "@libsql/client";
import { cloudConfig } from "../../../workspace/config";
import { checkWorkspaceReadiness } from "../../../workspace/readiness";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=15;

export async function GET(request:Request) {
  const headers={"Cache-Control":"no-store"};
  const secret=process.env.CRON_SECRET;
  const actual=Buffer.from(request.headers.get("authorization")??"");
  const expected=Buffer.from("Bearer "+(secret??""));
  if(!secret||secret.length<32||actual.length!==expected.length||!timingSafeEqual(actual,expected))
    return new Response("Unauthorized",{status:401,headers});
  const config=cloudConfig();
  if(!config)return new Response("Unavailable",{status:503,headers});
  const db=createClient({url:config.url,authToken:config.token});
  try {
    const ready=await checkWorkspaceReadiness(db);
    if(!ready)console.error(JSON.stringify({event:"catalogops.readiness",outcome:"failed"}));
    return new Response(ready?"Ready":"Unavailable",{status:ready?200:503,headers});
  } finally {db.close();}
}
