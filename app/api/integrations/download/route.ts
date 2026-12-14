import { signedInWorkspace } from "../../../workspace/server";

export async function GET(request:Request){
  const id=new URL(request.url).searchParams.get("id")??"";
  if(!/^[0-9a-f-]{36}$/i.test(id))return new Response("Not found.",{status:404});
  const session=await signedInWorkspace();const result=await session?.integrations.download(id);
  if(!result)return new Response("Not found.",{status:404});
  return new Response("\uFEFF"+result.csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="catalogops-${result.provider}-snapshot.csv"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
