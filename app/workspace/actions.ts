"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signedInWorkspace } from "./server";
import { cloudConfig } from "./config";
import { validTarget } from "./provider-api";

type Result = { message: string; error?: boolean; code?: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const read = (form: FormData, field: string) => String(form.get(field) ?? "").trim();
const failure = (message: string): Result => ({ message, error: true });

export async function createAgency(_state: Result, form: FormData): Promise<Result> {
  const name = read(form, "name");
  if (!name || name.length > 100) return failure("Enter an agency name of up to 100 characters.");
  const workspace = await signedInWorkspace();
  const agency = await workspace?.data.createAgency(name).catch(() => null);
  if (!agency) return failure("Could not create this agency. Each account can own one agency workspace.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${agency}`);
}

export async function inviteTeammate(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const email = read(form, "email");
  const role = read(form, "role");
  if (!uuid.test(agency) || !emailPattern.test(email) || email.length > 254 || (role !== "editor" && role !== "viewer")) {
    return failure("Enter a valid email and role.");
  }
  const workspace = await signedInWorkspace();
  const code = await workspace?.data.invite(agency, email, role).catch(() => null);
  return code ? { code, message: "Share this code with the invited teammate. It expires in seven days." }
    : failure("Could not create the invitation. Check team seat limits and your access.");
}

export async function acceptInvite(_state: Result, form: FormData): Promise<Result> {
  const token = read(form, "token");
  if (!uuid.test(token)) return failure("Enter the invitation code you received.");
  const workspace = await signedInWorkspace();
  const agency = await workspace?.data.acceptInvite(token).catch(() => null);
  if (!agency) return failure("This invitation is expired, invalid, or for a different email address.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${agency}`);
}

export async function changeMember(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const user = read(form, "user");
  const role = read(form, "role");
  if (!uuid.test(agency) || !user || user.length > 128 || (role !== "viewer" && role !== "editor" && role !== "remove")) {
    return failure("Choose a valid role.");
  }
  const workspace = await signedInWorkspace();
  if (!(await workspace?.data.changeMember(agency, user, role).catch(() => false))) return failure("Could not change this teammate’s access.");
  revalidatePath("/workspace");
  return { message: "Team access updated." };
}

export async function createCloudClient(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const name = read(form, "name");
  if (!uuid.test(agency) || !name || name.length > 100) return failure("Enter a client name of up to 100 characters.");
  const workspace = await signedInWorkspace();
  const client = await workspace?.data.createClient(agency, name).catch(() => null);
  if (!client) return failure("Could not create the client. Check the name, agency access and client limit.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${agency}&client=${client}`);
}

export async function addIssue(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const target = read(form, "client");
  const title = read(form, "title");
  const assignee = read(form, "assignee");
  if (!uuid.test(agency) || !uuid.test(target) || !title || title.length > 160 || assignee.length > 128) {
    return failure("Enter an issue title and a valid assignee.");
  }
  const workspace = await signedInWorkspace();
  if (!(await workspace?.data.addIssue(agency, target, title, assignee || null).catch(() => false))) return failure("Could not add the issue.");
  revalidatePath("/workspace");
  return { message: "Issue added." };
}

export async function updateIssue(_state: Result, form: FormData): Promise<Result> {
  const id = read(form, "issue");
  const agency = read(form, "agency");
  const target = read(form, "client");
  const status = read(form, "status");
  const assignee = read(form, "assignee");
  const report = read(form, "report");
  if (![id, agency, target].every((value) => uuid.test(value))
    || (status !== "open" && status !== "in_progress" && status !== "resolved")
    || assignee.length > 128 || (status === "resolved" && !uuid.test(report))) {
    return failure("Choose a status and attach a revision review before resolving the issue.");
  }
  const workspace = await signedInWorkspace();
  if (!(await workspace?.data.updateIssue(id, agency, target, status, assignee || null, status === "resolved" ? report : null).catch(() => false))) {
    return failure("Could not update the issue or attach that revision review.");
  }
  revalidatePath("/workspace");
  return { message: "Issue updated." };
}

export async function markActivityRead(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form,"agency"), event = read(form,"event");
  if (!uuid.test(agency) || event.length > 200 || !event) return failure("Invalid activity item.");
  const workspace = await signedInWorkspace();
  if (!(await workspace?.activity.markRead(agency,event).catch(() => false))) return failure("Could not update this activity item.");
  revalidatePath("/workspace");
  return {message:"Marked as read."};
}

export async function markAllActivityRead(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form,"agency");
  if (!uuid.test(agency)) return failure("Choose an agency first.");
  const workspace = await signedInWorkspace();
  if (!workspace) return failure("Sign in to update activity.");
  try {
    const count = await workspace.activity.markAllRead(agency);
    revalidatePath("/workspace");
    return {message:count ? `Marked ${count} activities as read.` : "All caught up."};
  } catch {
    return failure("Could not update activity. Refresh and try again.");
  }
}

export async function changePriorityModel(_state:Result,form:FormData):Promise<Result> {
  const agency=read(form,"agency"),client=read(form,"client"),intent=read(form,"intent");
  if (!uuid.test(agency) || !uuid.test(client) || !["save","remove"].includes(intent)) return failure("Invalid client.");
  const session=await signedInWorkspace();
  if (!session) return failure("Sign in first.");
  const result=intent==="remove" ? session.priority.remove(agency,client)
    : session.priority.save(agency,client,read(form,"provider"),read(form,"model"),read(form,"secret"),Number(read(form,"limit")));
  if (!await result.catch(()=>false)) return failure("Check owner access, model ID, key and daily limit.");
  revalidatePath("/workspace");
  return {message:intent==="remove" ? "Key removed." : "Saved. The next eligible check will try this model."};
}

export async function configureOutput(_state:Result, form:FormData):Promise<Result> {
  const id = read(form,"monitor"), limit = read(form,"limit");
  if (!uuid.test(id) || !["0","10","100","1000"].includes(limit)) return failure("Choose a cleanup limit.");
  const session = await signedInWorkspace();
  if (!await session?.outputs.configure(id,Number(limit),read(form,"shopify")==="yes").catch(()=>false))
    return failure("Check owner access, plan limits and the selected Shopify connection.");
  revalidatePath("/workspace");
  return {message:limit==="0" ? "Cleanup disabled." : "Saved. Run a check now or wait for the scheduled check."};
}

export async function rollbackOutput(_state:Result,form:FormData):Promise<Result> {
  const id=read(form,"monitor"), at=Number(read(form,"checkedAt"));
  if (!uuid.test(id) || !Number.isSafeInteger(at) || read(form,"confirm")!=="yes") return failure("Confirm the restore.");
  const session=await signedInWorkspace();
  if (!await session?.outputs.rollback(id,at).catch(()=>false)) return failure("Check owner access and refresh the latest feed check.");
  revalidatePath("/workspace");
  return {message:"Restored the checked feed and turned off Shopify corrections."};
}

export async function outputPassword(_state:Result, form:FormData):Promise<Result> {
  const id = read(form,"monitor"), intent = read(form,"intent");
  if (!uuid.test(id) || !["create","revoke"].includes(intent)) return failure("Invalid feed request.");
  if (intent==="create" && !cloudConfig()?.baseURL.startsWith("https://")) return failure("HTTPS required.");
  const session = await signedInWorkspace();
  const code = await session?.outputs.password(id,intent==="create").catch(()=>null);
  if (code == null) return failure("Check owner access and cleanup settings.");
  revalidatePath("/workspace");
  return code ? {code,message:"Copy this password now. It is shown once."} : {message:"External access revoked."};
}

export async function scheduleSync(_state:Result,form:FormData):Promise<Result> {
  const id=read(form,"connection"), interval=read(form,"interval");
  if (!uuid.test(id) || !["0","1","6","12","24"].includes(interval)) return failure("Choose a sync interval.");
  const session=await signedInWorkspace();
  if (!await session?.integrations.schedule(id,Number(interval)).catch(()=>false)) return failure("Check owner access and plan limits.");
  revalidatePath("/workspace");
  return {message:interval==="0" ? "Automatic sync disabled." : "Sync schedule saved."};
}

export async function createMonitor(_state: Result, form: FormData): Promise<Result> {
  const agency=read(form,"agency"), client=read(form,"client"), name=read(form,"name"), url=read(form,"url"), interval=Number(read(form,"interval"));
  if (![agency,client].every(v=>uuid.test(v))) return failure("Choose a client first.");
  const workspace=await signedInWorkspace();
  if (!(await workspace?.monitors.create(agency,client,name,url,interval).catch(()=>false))) return failure("Could not connect this feed. Check your plan limits, access, unique feed name and public HTTPS URL.");
  revalidatePath("/workspace");
  return {message:"Feed connected. Run the first check now or let the monitoring worker check it."};
}

export async function runMonitorNow(_state: Result, form: FormData): Promise<Result> {
  const id=read(form,"monitor");
  if (!uuid.test(id)) return failure("Choose a monitor.");
  const workspace=await signedInWorkspace();
  const status=await workspace?.monitors.runNow(id).catch(()=>null);
  revalidatePath("/workspace");
  if (!status) return failure("Check unavailable. Wait a minute, or check your access and monitor status.");
  return status==="success" ? {message:"Feed check completed."} : failure("Feed check failed. See monitoring history.");
}

export async function toggleMonitor(_state: Result, form: FormData): Promise<Result> {
  const id=read(form,"monitor"), enabled=read(form,"enabled");
  if (!uuid.test(id) || !["0","1"].includes(enabled)) return failure("Choose a valid monitor.");
  const workspace=await signedInWorkspace();
  if (!(await workspace?.monitors.setEnabled(id,enabled==="1").catch(()=>false))) return failure("Could not update this monitor.");
  revalidatePath("/workspace"); return {message:enabled==="1" ? "Monitoring resumed." : "Monitoring paused."};
}

export async function connectProvider(_state:Result,form:FormData):Promise<Result>{
  const agency=read(form,"agency"),client=read(form,"client"),provider=read(form,"provider"),target=read(form,"target");
  if(![agency,client].every(v=>uuid.test(v))||!(provider==="merchant"||provider==="shopify"))return failure("Choose a valid client and provider account.");
  try{ validTarget(provider,target); }catch{
    return failure(provider==="merchant"?"Enter the numeric Merchant Center account ID.":"Enter the store domain, for example demo.myshopify.com, without https:// or a path.");
  }
  const session=await signedInWorkspace();
  if(provider==="merchant" && form.get("registerProject")==="yes" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(read(form,"developerEmail")))return failure("Enter a valid developer contact email.");
  const url=await session?.integrations.begin(agency,client,provider,target,form.get("requestWrite")==="yes",form.get("requestInventory")==="yes",provider==="merchant" && form.get("registerProject")==="yes"?read(form,"developerEmail"):"").catch(()=>null);
  if(!url)return failure("Check the provider setup, owner access and existing connections. An unfinished authorization expires after 10 minutes.");
  redirect(url);
}

export async function syncProvider(_state:Result,form:FormData):Promise<Result>{
  const id=read(form,"connection");if(!uuid.test(id))return failure("Choose a connection.");
  const session=await signedInWorkspace();
  const result=await session?.integrations.sync(id).catch(()=>null);
  revalidatePath("/workspace");
  revalidatePath("/workspace/catalog");
  return result?.ok?{message:"Provider catalog synced."}:failure(result?.error??"Sync unavailable. Check access and wait one minute between attempts.");
}

export async function disconnectProvider(_state:Result,form:FormData):Promise<Result>{
  const id=read(form,"connection");if(!uuid.test(id))return failure("Choose a connection.");
  const session=await signedInWorkspace();
  if(!(await session?.integrations.disconnect(id).catch(()=>false)))return failure("Could not disconnect. Check owner access and wait for any running sync.");
  revalidatePath("/workspace/catalog");
  revalidatePath("/workspace");return {message:"Connection and cached snapshot removed from CatalogOps. Manage provider authorization in the provider account."};
}

export async function configureAgencyReport(_state:Result,form:FormData):Promise<Result>{
  const agency=read(form,"agency"),hours=Number(read(form,"interval"));
  if(!uuid.test(agency)||![24,168].includes(hours))return failure("Choose a valid report schedule.");
  const session=await signedInWorkspace();
  if(!await session?.reporting.configure(agency,hours).catch(()=>false))return failure("Could not save schedule. Check access or wait for the current report.");
  revalidatePath("/workspace");return {message:"Schedule saved. First report is due now."};
}

export async function toggleAgencyReport(_state:Result,form:FormData):Promise<Result>{
  const agency=read(form,"agency"),enabled=read(form,"enabled");
  if(!uuid.test(agency)||!["0","1"].includes(enabled))return failure("Choose a valid schedule.");
  const session=await signedInWorkspace();
  if(!await session?.reporting.toggle(agency,enabled==="1").catch(()=>false))return failure("Could not update schedule.");
  revalidatePath("/workspace");return {message:enabled==="1"?"Reporting resumed.":"Reporting paused."};
}

export async function runAgencyReportNow(_state:Result,form:FormData):Promise<Result>{
  const agency=read(form,"agency");if(!uuid.test(agency))return failure("Choose an agency.");
  const session=await signedInWorkspace();
  if(!await session?.reporting.runNow(agency).catch(()=>false))return failure("Report unavailable. Enable a schedule and wait one minute between reports.");
  revalidatePath("/workspace");return {message:"Agency report generated."};
}
