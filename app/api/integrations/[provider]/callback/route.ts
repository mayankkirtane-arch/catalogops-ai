import { signedInWorkspace } from "../../../../workspace/server";
import { cloudConfig } from "../../../../workspace/config";

export async function GET(request:Request,{params}:{params:Promise<{provider:string}>}){
  const {provider}=await params,config=cloudConfig();
  if(!config||(provider!=="merchant"&&provider!=="shopify"))return new Response("Invalid integration callback.",{status:404});
  const session=await signedInWorkspace();
  const result=await session?.integrations.finish(provider,new URL(request.url).searchParams).catch(()=>null);
  const destination=new URL("/workspace",config.baseURL);
  destination.searchParams.set("integration",result?.ok?"connected":result?.reason??"error");
  destination.hash="integrations";
  if(result){destination.searchParams.set("agency",result.agency);destination.searchParams.set("client",result.client);}
  return new Response(null,{status:303,headers:{Location:destination.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
}
