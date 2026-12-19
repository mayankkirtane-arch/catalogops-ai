"use server";
import { revalidatePath } from "next/cache";
import { signedInWorkspace } from "./server";
import { cloudServer } from "./server";
import { cloudConfig } from "./config";
import { beginWooAuthorization } from "./woo-authorization";
import { redirect } from "next/navigation";

type Result={message:string;error?:boolean};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const value=(f:FormData,k:string)=>typeof f.get(k)==="string"?String(f.get(k)).trim():"";
const fail=(message:string):Result=>({message,error:true});
const refresh=()=>{revalidatePath("/workspace");revalidatePath("/workspace/catalog");};

export async function authorizeWoo(_:Result,f:FormData):Promise<Result>{
  const agency=value(f,"agency"),client=value(f,"client"),session=await signedInWorkspace(),db=cloudServer()?.db,config=cloudConfig();
  if(!uuid.test(agency)||!uuid.test(client)||!session||!db||!config)return fail("Sign in first.");
  let url:string|null;
  try{
    url=await beginWooAuthorization(db,session.user.id,agency,client,value(f,"origin"),value(f,"currency").toUpperCase(),config.baseURL);
  }catch{return fail("Check the public HTTPS store address, currency and integration setup.");}
  if(!url)return fail("Check owner access and connection limits.");
  redirect(url);
}

export async function connectWoo(_:Result,f:FormData):Promise<Result>{
  const agency=value(f,"agency"),client=value(f,"client");
  if(!uuid.test(agency)||!uuid.test(client))return fail("Invalid client.");
  const session=await signedInWorkspace();if(!session)return fail("Sign in first.");
  try{
    const ok=await session.woo.connect(agency,client,value(f,"origin"),value(f,"currency").toUpperCase(),
      {key:value(f,"key"),secret:value(f,"secret")});
    if(!ok)return fail("Check owner access, existing connections and plan limits.");
  }catch{return fail("Connection failed. Check the HTTPS store address, API keys, currency and platform encryption setup. Stores must fit the 2,000-row and 512 KiB limits.");}
  refresh();return {message:"WooCommerce connected and catalog synced."};
}
export async function syncWoo(_:Result,f:FormData):Promise<Result>{
  const id=value(f,"connection"),session=await signedInWorkspace();
  if(!uuid.test(id)||!session)return fail("Invalid connection.");
  if(!await session.woo.sync(id).catch(()=>false))return fail("Sync failed or unavailable. Check owner access and wait one minute before retrying.");
  refresh();return {message:"Catalog synced."};
}
export async function disconnectWoo(_:Result,f:FormData):Promise<Result>{
  const id=value(f,"connection"),session=await signedInWorkspace();
  if(!uuid.test(id)||!session||!await session.woo.disconnect(id).catch(()=>false))return fail("Could not disconnect. Check owner access and active syncs.");
  refresh();return {message:"Connection removed. Revoke the API key in WooCommerce if no longer needed."};
}
export async function importWoo(_:Result,f:FormData):Promise<Result>{
  const agency=value(f,"agency"),client=value(f,"client"),id=value(f,"connection"),sync=Number(value(f,"sync")),revision=Number(value(f,"revision"));
  if(![agency,client,id].every(x=>uuid.test(x))||!Number.isSafeInteger(sync)||sync<=0||
    !Number.isSafeInteger(revision)||revision<0||value(f,"confirm")!=="yes")return fail("Confirm the current draft revision.");
  const session=await signedInWorkspace();if(!session)return fail("Sign in first.");
  try{
    const csv=await session.woo.snapshot(agency,client,id,sync);
    if(!csv||!await session.catalog.import(agency,client,revision,csv,"WooCommerce snapshot"))return fail("Snapshot or draft changed. Refresh and retry.");
  }catch{return fail("Could not import this snapshot.");}
  refresh();return {message:"WooCommerce snapshot imported into the draft. The live store is unchanged."};
}
