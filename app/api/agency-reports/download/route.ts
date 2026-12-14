import { signedInWorkspace } from "../../../workspace/server";

export async function GET(request:Request){
  const id=new URL(request.url).searchParams.get("id")??"";
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return new Response("Not found.",{status:404});
  const session=await signedInWorkspace();const csv=await session?.reporting.download(id);
  if(!csv)return new Response("Not found.",{status:404});
  return new Response("\uFEFF"+csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=\"catalogops-agency-report.csv\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
