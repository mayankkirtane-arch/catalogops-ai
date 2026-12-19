"use server";

import {redirect} from "next/navigation";
import {cloudServer,signedInWorkspace} from "./server";
import {cloudConfig} from "./config";
import {checkout,portal,paidPlans,type PaidPlan} from "./billing";

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function startCheckout(agency:string,plan:PaidPlan){
  const session=await signedInWorkspace(),db=cloudServer()?.db,config=cloudConfig();
  if(!uuid.test(agency)||!paidPlans.includes(plan)||!session||!db||!config)redirect("/workspace?billing=error#billing");
  let url:string;
  try{url=await checkout(db,session.user.id,agency,plan,config.baseURL);}
  catch{redirect("/workspace?agency="+encodeURIComponent(agency)+"&billing=error#billing");}
  redirect(url);
}
export async function openBillingPortal(agency:string){
  const session=await signedInWorkspace(),db=cloudServer()?.db,config=cloudConfig();
  if(!uuid.test(agency)||!session||!db||!config)redirect("/workspace?billing=error#billing");
  let url:string;
  try{url=await portal(db,session.user.id,agency,config.baseURL);}
  catch{redirect("/workspace?agency="+encodeURIComponent(agency)+"&billing=error#billing");}
  redirect(url);
}
