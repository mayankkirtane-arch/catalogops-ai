"use server";

import { revalidatePath } from "next/cache";
import { signedInWorkspace } from "./server";
import { InventoryLookupError } from "./inventory-api";

const value=(form:FormData,key:string)=>String(form.get(key)??"");
const failed={error:true,message:"Inventory request blocked. Check access, current quantities and approval status."};
export async function inspectInventory(_state:{message:string;variant:string;locations:{id:string;name:string;quantity:number}[];pilotEligible?:boolean},form:FormData) {
  try {
    const session=await signedInWorkspace();
    const result=await session?.inventory.lookup(value(form,"agency"),value(form,"client"),value(form,"variant"));
    if (!result) return {message:"No eligible synced draft variant or inventory access.",variant:"",locations:[],pilotEligible:false};
    return {message:result.locations.length?"Choose a location.":"No active stocked locations.",variant:value(form,"variant"),locations:result.locations,pilotEligible:result.singleDraft && result.locations.length===1 && result.locations[0].quantity===0};
  } catch (error) {
    const messages={
      permission:"Shopify has not granted inventory write access. Check the app’s approved scopes and reconnect.",
      draft:"The Shopify variant must belong to a draft product.",
      tracking:"Enable inventory tracking for this draft variant before testing.",
      locations:"Inventory locations could not be safely enumerated. Check the Shopify locations.",
      provider:"Shopify could not return a valid inventory response. Check the app configuration."
    };
    return {message:error instanceof InventoryLookupError?messages[error.reason]:"Check Shopify inventory permissions and sync status.",variant:"",locations:[]};
  }
}
export async function proposeInventory(_state:{message:string},form:FormData) {
  if (value(form,"confirm")!=="yes" || !/^\d{1,7}$/.test(value(form,"before")) || !/^\d{1,7}$/.test(value(form,"after"))) return failed;
  try {
    const session=await signedInWorkspace();
    const pilot=value(form,"mode")==="pilot";
    if (pilot && (value(form,"before")!=="0" || value(form,"after")!=="1")) return failed;
    const ok=await session?.inventory.propose(value(form,"agency"),value(form,"client"),value(form,"variant"),
      value(form,"location"),Number(value(form,"before")),Number(value(form,"after")),undefined,pilot);
    if (!ok) return failed;
    revalidatePath("/workspace/catalog");
    return {message:"Proposal submitted for independent review.",error:false};
  } catch { return failed; }
}
export async function actOnInventory(_state:{message:string},form:FormData) {
  const intent=value(form,"intent");
  if (intent!=="approve" && intent!=="cancel" && intent!=="publish" && intent!=="restore" && intent!=="verify") return failed;
  if ((intent==="publish" || intent==="restore") && value(form,"confirm")!=="yes") return failed;
  try {
    const session=await signedInWorkspace();
    const ok=await session?.inventory.run(value(form,"agency"),value(form,"client"),value(form,"id"),intent);
    revalidatePath("/workspace/catalog");
    return ok?{message:"Inventory action recorded.",error:false}:failed;
  } catch { return failed; }
}
