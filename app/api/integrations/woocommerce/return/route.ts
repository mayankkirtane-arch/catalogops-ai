import { cloudServer,signedInWorkspace } from "../../../../workspace/server";
import { cloudConfig } from "../../../../workspace/config";
import { takeWooAuthorization } from "../../../../workspace/woo-authorization";

export const runtime="nodejs";
export const maxDuration=120;
export async function GET(request:Request){
  const config=cloudConfig();
  if(!config)return new Response(null,{status:503});
  const target=new URL("/workspace",config.baseURL);target.hash="integrations";
  const params=new URL(request.url).searchParams;
  const session=await signedInWorkspace(),db=cloudServer()?.db;
  if(!session||!db){target.searchParams.set("woo","signin");return Response.redirect(target,303);}
  try{
    const auth=await takeWooAuthorization(db,session.user.id,params.get("user_id")??"");
    if(!auth){target.searchParams.set("woo","expired");return Response.redirect(target,303);}
    target.searchParams.set("agency",auth.agency);target.searchParams.set("client",auth.client);
    const ok=params.get("success")==="1"&&await session.woo.connect(auth.agency,auth.client,auth.origin,auth.currency,auth.keys);
    target.searchParams.set("woo",ok?"connected":"failed");
  }catch{target.searchParams.set("woo","failed");}
  return Response.redirect(target,303);
}
