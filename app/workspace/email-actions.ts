"use server";
import { revalidatePath } from "next/cache";
import { signedInWorkspace, cloudServer } from "./server";
import { cloudConfig } from "./config";
import { emailPreferences } from "./email-delivery";

export async function saveEmailPreferences(_state:{message:string;error?:boolean},form:FormData) {
  const agency=String(form.get("agency")??"");
  const fail=(message:string)=>({message,error:true});
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(agency))return fail("Invalid agency.");
  const session=await signedInWorkspace(),server=cloudServer();
  if(!session||!server)return fail("Sign in to continue.");
  const feed=form.get("feed")==="on",report=form.get("report")==="on";
  if((feed||report)&&!cloudConfig()?.mail)return fail("Email delivery has not been configured.");
  const saved=await emailPreferences(server.db,session.user.id).save(agency,feed,report).catch(()=>false);
  if(!saved)return fail("Only verified agency owners can change these settings.");
  revalidatePath("/workspace/notifications");
  return {message:"Email preferences saved."};
}
