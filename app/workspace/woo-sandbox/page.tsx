import { notFound, redirect } from "next/navigation";
import { signedInWorkspace } from "../server";
import { WooDemo } from "./demo";

export const dynamic = "force-dynamic";
export default async function WooDemoPage({searchParams}:{searchParams:Promise<{agency?:string;client?:string}>}){
  if(process.env.VERCEL_ENV!=="preview" && process.env.NODE_ENV!=="development")notFound();
  if(!await signedInWorkspace())redirect("/workspace");
  const {agency,client}=await searchParams;
  const query=new URLSearchParams();
  if(agency)query.set("agency",agency);
  if(client)query.set("client",client);
  return <main className="workspace-shell"><WooDemo backHref={`/workspace?${query}#integrations`}/></main>;
}
