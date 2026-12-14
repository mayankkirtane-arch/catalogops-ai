"use server";
import { revalidatePath } from "next/cache";
import { signedInWorkspace } from "../server";
import { catalogBytes } from "../catalog-data";
import { sampleCsv } from "../../catalog";
import { inspectOfferFix } from "../offer-fix";
import { RuleError } from "../catalog-rules";

type Result={message:string;error?:boolean};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const text=(form:FormData,name:string)=>typeof form.get(name)==="string"?String(form.get(name)):"";
async function mutate(form:FormData,operation:(data:NonNullable<Awaited<ReturnType<typeof signedInWorkspace>>>,agency:string,client:string,revision:number)=>Promise<boolean>):Promise<Result>{
  const agency=text(form,"agency"),client=text(form,"client"),raw=text(form,"revision"),revision=Number(raw);
  if(!uuid.test(agency)||!uuid.test(client)||!/^\d+$/.test(raw)||!Number.isSafeInteger(revision))return {message:"Invalid catalog target.",error:true};
  const session=await signedInWorkspace();if(!session)return {message:"Sign in to edit your catalog.",error:true};
  try{if(!await operation(session,agency,client,revision))return {message:"No change saved. Check permissions and refresh to load the current revision.",error:true};revalidatePath("/workspace/catalog");revalidatePath("/workspace");return {message:"Saved a new catalog revision."};}
  catch(error){if(error instanceof RuleError)return {message:error.message,error:true};const msg=error instanceof Error?error.message:"";return {message:msg.includes("PLAN_CATALOG_LIMIT")?"Catalog row limit reached for your plan.":"Could not save the catalog. Check row selection, CSV structure, column values and the 512 KiB limit.",error:true};}
}
export async function reviewCatalog(_state: Result, form: FormData): Promise<Result> {
  const agency = text(form,"agency"), client = text(form,"client"), version = text(form,"version");
  const intent = text(form,"intent"), note = text(form,"note");
  if (![agency,client,version].every(id => uuid.test(id)) || !["submit","changes","approved"].includes(intent))
    return {message:"Invalid review request.",error:true};
  if (intent === "changes" && !note.trim()) return {message:"Describe what needs to change.",error:true};
  const session = await signedInWorkspace();
  if (!session) return {message:"Sign in to review this catalog.",error:true};
  try {
    const saved = intent === "submit"
      ? await session.reviews.submit(agency,client,version,note)
      : await session.reviews.decide(agency,client,version,intent,note);
    if (!saved) return {message:"Review unchanged. Refresh to check the latest revision, review status and your access.",error:true};
    revalidatePath("/workspace/catalog");
    revalidatePath("/workspace");
    return {message:intent === "submit" ? "Submitted for review." : intent === "changes" ? "Changes requested." : "Revision approved."};
  } catch {
    return {message:"Could not confirm the review. Refresh to check its status before trying again.",error:true};
  }
}

export async function updateRules(form:FormData){
  const version=Number(text(form,"version"));
  const save=text(form,"mode")==="save";
  const result=await mutate(form,(s,a,c,r)=>{
    if(!Number.isSafeInteger(version)||version<0)return Promise.resolve(false);
    if(save){
      const raw=text(form,"config");
      if(raw.length>65536)return Promise.resolve(false);
      return s.catalog.saveRules(a,c,r,version,JSON.parse(raw));
    }
    return text(form,"mode")==="apply"?s.catalog.applyRules(a,c,r,version):Promise.resolve(false);
  });
  return save&&!result.error ? {message:"Rules saved for this client.",error:false} : result;
}
export async function importCatalogFile(_state:Result,form:FormData){return mutate(form,async(session,agency,client,revision)=>{
  const file=form.get("file");if(!(file instanceof File)||!file.size||file.size>catalogBytes||!/\.csv$/i.test(file.name)||(revision>0&&form.get("confirm")!=="yes"))return false;
  const csv=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());return session.catalog.import(agency,client,revision,csv,file.name.slice(0,512));
});}
export async function importSampleCatalog(_state:Result,form:FormData){return mutate(form,(s,a,c,r)=>r===0?s.catalog.import(a,c,r,sampleCsv,"Synthetic sample catalog.csv"):Promise.resolve(false));}
export async function importCatalogProvider(_state:Result,form:FormData){
  const [id,sync]=text(form,"provider").split(":");
  return mutate(form,(s,a,c,r)=>uuid.test(id)&&(r===0||form.get("confirm")==="yes")?s.catalog.importProvider(a,c,r,id,Number(sync)):Promise.resolve(false));
}
export async function changeCatalogRows(_state:Result,form:FormData){return mutate(form,(s,a,c,r)=>{
  const rows=form.getAll("row").map(v=>typeof v==="string"&&/^\d+$/.test(v)?Number(v):NaN);
  if(form.get("operation")==="remove")return form.get("confirmRemove")==="yes"?s.catalog.removeRows(a,c,r,rows):Promise.resolve(false);
  const column=text(form,"column");return /^\d+$/.test(column)?s.catalog.changeCells(a,c,r,rows,Number(column),text(form,"value")):Promise.resolve(false);
});}
export async function fixOfferField(_state: Result, form: FormData) {
  const issueId = text(form, "offerIssue");
  const column = text(form, "column");
  const value = text(form, "value");
  return mutate(form, async (session, agency, client, revision) => {
    if (!uuid.test(issueId) || !/^\d+$/.test(column) || value.length > 10000) return false;
    const [issue, draft] = await Promise.all([
      session.data.offerIssue(agency, client, issueId),
      session.catalog.latest(agency, client),
    ]);
    if (!issue || issue.status === "resolved" || !draft || draft.revision !== revision) return false;
    const fix = inspectOfferFix(draft.csv, issue);
    const field = fix?.fields.find(field => field.column === Number(column));
    return field ? session.catalog.changeCells(agency, client, revision, [field.index], field.column, value) : false;
  });
}

export async function applyBulkFix(_state: Result, form: FormData) {
  const mode = text(form, "mode");
  const column = text(form, "column");
  const rows = form.getAll("row");
  if ((mode !== "format" && mode !== "replace") || !/^\d+$/.test(column) ||
      rows.length > 100 || rows.some(row => typeof row !== "string" || !/^\d+$/.test(row))) {
    return { message: "Check your offer selection and edit mode.", error: true };
  }
  let summary = "";
  const result = await mutate(form, async (session, agency, client, revision) => {
    const saved = await session.catalog.applyBulkFix(agency, client, revision, {
      mode, column: Number(column), rows: rows.map(Number), value: text(form, "value"),
    });
    if (!saved) return false;
    summary = `Draft revision ${revision + 1} saved with ${saved.edits} cell edits. Validation on selected offers: ${saved.errors} errors, ${saved.warnings} warnings.`;
    return true;
  });
  return result.error ? result : { message: summary, error: false };
}

export async function recordRelease(_state: Result, form: FormData): Promise<Result> {
  const agency = text(form,"agency"), client = text(form,"client"), monitor = text(form,"monitor");
  const revision = Number(text(form,"approvedRevision"));
  if (![agency,client,monitor].every(id => uuid.test(id)) || !Number.isSafeInteger(revision) ||
      revision < 1 || text(form,"confirmPublished") !== "yes") {
    return { message: "Select an active monitor and confirm you published the approved CSV.", error: true };
  }
  const session = await signedInWorkspace();
  if (!await session?.releases.record(agency,client,revision,monitor).catch(() => false)) {
    return { message: "Release not recorded. Check for a newer approval, an existing release, or a paused monitor.", error: true };
  }
  revalidatePath("/workspace/catalog");
  return { message: "Publication recorded. Run verification when the updated feed is available." };
}

export async function verifyRelease(_state: Result, form: FormData): Promise<Result> {
  const agency = text(form,"agency"), client = text(form,"client"), monitor = text(form,"monitor"), id = text(form,"release");
  if (![agency,client,monitor,id].every(value => uuid.test(value))) return { message: "Invalid release.", error: true };
  const session = await signedInWorkspace();
  const status = await session?.monitors.verifyRelease(monitor,{ id, agency, client }).catch(() => null);
  if (!status) return { message: "Verification unavailable. Check access, confirm the feed is active, or wait a minute between checks.", error: true };
  revalidatePath("/workspace/catalog");
  revalidatePath("/workspace");
  return status === "success" ? { message: "Feed check completed. See tracked issue results below." }
    : { message: "The feed could not be checked. No tracked issue was confirmed fixed.", error: true };
}

export async function queueHarnessFix(_state: Result, form: FormData): Promise<Result> {
  const agency = text(form,"agency"), client = text(form,"client"), issue = text(form,"offerIssue");
  if (![agency,client,issue].every(id => uuid.test(id))) return { message: "Invalid issue.", error: true };
  const session = await signedInWorkspace();
  if (!await session?.harness.queue(agency,client,issue).catch(() => false)) {
    return { message: "Unable to queue this issue. Check its current status and your access.", error: true };
  }
  revalidatePath("/workspace/catalog");
  return { message: "Queued for the monitoring worker." };
}

export async function addCatalogRow(_state:Result,form:FormData){return mutate(form,(s,a,c,r)=>s.catalog.addRow(a,c,r,form.getAll("cell").map(v=>typeof v==="string"?v:"")));}
export async function addCatalogColumn(_state:Result,form:FormData){return mutate(form,(s,a,c,r)=>s.catalog.addColumn(a,c,r,text(form,"header")));}
export async function restoreCatalog(_state:Result,form:FormData){return mutate(form,(s,a,c,r)=>uuid.test(text(form,"version"))&&form.get("confirm")==="yes"?s.catalog.restore(a,c,r,text(form,"version")):Promise.resolve(false));}
