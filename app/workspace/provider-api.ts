import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { summarizeFindings } from "../audit.ts";
import { importCatalog, suggestMapping, type Feed } from "../catalog.ts";
import { correctedCsv } from "../corrections.ts";
import { validateCatalog } from "../validation.ts";

export type Provider = "merchant"|"shopify";
export type Credentials={access:string; refresh:string; expires:number};
export type ProviderConfig={id:string;secret:string;key:Buffer;baseURL:string};
export type ProviderIssue={offer:string;severity:string;code:string;message:string};
export type ProviderSummary={products:number;variants:number;issues:number;errors:number;warnings:number;unknown:number;missingStatus:number;partial:boolean;items:ProviderIssue[];csvAvailable:boolean};
const scope="https://www.googleapis.com/auth/content";
const maxVariants=2000;
const maxBytes=2*1024*1024;
export const stateHash=(state:string)=>createHash("sha256").update(state).digest("hex");
export const newNonce=()=>randomBytes(32).toString("base64url");
export function validTarget(provider:Provider,value:string){
  const target=value.trim().toLowerCase();
  if(provider==="merchant" ? !/^\d{1,20}$/.test(target) : !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/.test(target)) throw new Error("Invalid provider account.");
  return target;
}
export function providerConfig(provider:Provider,baseURL:string):ProviderConfig|null {
  if(provider==="shopify" && process.env.CATALOGOPS_LEGACY_SHOPIFY_DIRECT_ENABLED!=="true")return null;
  const key=process.env.INTEGRATION_ENCRYPTION_KEY?.trim();
  const id=process.env[provider==="merchant"?"MERCHANT_GOOGLE_CLIENT_ID":"SHOPIFY_CLIENT_ID"]?.trim();
  const secret=process.env[provider==="merchant"?"MERCHANT_GOOGLE_CLIENT_SECRET":"SHOPIFY_CLIENT_SECRET"]?.trim();
  return key && /^[a-f0-9]{64}$/i.test(key) && id && secret ? {id,secret,key:Buffer.from(key,"hex"),baseURL}:null;
}
export function providerSetup(provider:Provider,baseURL:string) {
  const prefix=provider==="merchant"?"MERCHANT_GOOGLE":"SHOPIFY";
  const missing=["CLIENT_ID","CLIENT_SECRET"].map(name=>prefix+"_"+name).filter(name=>!process.env[name]?.trim());
  if(!/^[a-f0-9]{64}$/i.test(process.env.INTEGRATION_ENCRYPTION_KEY?.trim()??""))missing.push("INTEGRATION_ENCRYPTION_KEY");
  const needsHttps=provider==="shopify" && new URL(baseURL).protocol!=="https:";
  return {ready:!needsHttps && !missing.length,missing,needsHttps,redirect:callback(provider,{baseURL})};
}
export function encryptCredentials(value:Credentials,key:Buffer,context:string){
  return encryptSecret(JSON.stringify(value),key,context);
}
export function encryptSecret(value:string,key:Buffer,context:string){
  const iv=randomBytes(12), cipher=createCipheriv("aes-256-gcm",key,iv);cipher.setAAD(Buffer.from(context));
  const data=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);
  return [iv,cipher.getAuthTag(),data].map(v=>v.toString("base64url")).join(".");
}
export function decryptCredentials(value:string,key:Buffer,context:string):Credentials{
  return JSON.parse(decryptSecret(value,key,context));
}
export function decryptSecret(value:string,key:Buffer,context:string){
  const parts=value.split(".");if(parts.length!==3)throw new Error("Invalid token storage.");
  const [iv,tag,data]=parts.map(v=>Buffer.from(v,"base64url"));
  const cipher=createDecipheriv("aes-256-gcm",key,iv);cipher.setAAD(Buffer.from(context));cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(data),cipher.final()]).toString("utf8");
}
const callback=(p:Provider,c:Pick<ProviderConfig,"baseURL">)=>`${c.baseURL}/api/integrations/${p}/callback`;
export const clientInventoryEnabled=()=>process.env.CATALOGOPS_SHOPIFY_CLIENT_INVENTORY_ENABLED==="true";
export const inventoryConsentAllowed=(target:string)=>Boolean(target &&
  (process.env.CATALOGOPS_SHOPIFY_INVENTORY_SHOP===target || clientInventoryEnabled()));

export async function verifyShopifyInventoryAccess(target:string,access:string,fetcher:typeof fetch=fetch) {
  target=validTarget("shopify",target);
  const response=await json("https://"+target+"/admin/api/2026-07/graphql.json",{
    method:"POST",headers:{"X-Shopify-Access-Token":access,"Content-Type":"application/json"},
    body:JSON.stringify({query:"query InventoryConsent { currentAppInstallation { accessScopes { handle } } }"}),
  },fetcher);
  if (response.errors) return false;
  const data=asObject(response.data), installation=asObject(data.currentAppInstallation);
  return array(installation.accessScopes).some(s=>str(asObject(s).handle)==="write_inventory");
}

export function authorizationURL(p:Provider,target:string,c:ProviderConfig,state:string,verifier:string,write=false,inventory=false){
  target=validTarget(p,target);
  const url=new URL(p==="merchant"?"https://accounts.google.com/o/oauth2/v2/auth":`https://${target}/admin/oauth/authorize`);
  const scopes=[write && process.env.CATALOGOPS_SHOPIFY_PUBLISH_SHOP===target?"write_products":"read_products"];
  if(p==="shopify" && inventory && inventoryConsentAllowed(target)) scopes.push("write_inventory","read_locations");
  const params=p==="merchant"?{client_id:c.id,redirect_uri:callback(p,c),response_type:"code",scope,access_type:"offline",prompt:"consent",state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"}:{client_id:c.id,scope:scopes.join(","),redirect_uri:callback(p,c),state};
  for(const [k,v] of Object.entries(params))if(v!==undefined)url.searchParams.set(k,v);
  return url.href;
}
export function verifyShopifyCallback(query:URLSearchParams,secret:string,expectedShop:string,now=Date.now()){
  if(new Set(query.keys()).size!==[...query.keys()].length)return false;
  const signature=query.get("hmac")??"",timestamp=Number(query.get("timestamp"));
  if(!/^[a-f0-9]{64}$/i.test(signature)||!Number.isSafeInteger(timestamp)||Math.abs(now/1000-timestamp)>600||query.get("shop")!==expectedShop)return false;
  const message=[...query.entries()].filter(([k])=>k!=="hmac").sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join("&");
  return timingSafeEqual(Buffer.from(signature,"hex"),createHmac("sha256",secret).update(message).digest());
}

export class ProviderRequestError extends Error {readonly status:number;readonly reason:string;constructor(status:number,reason=""){super(`Provider request failed (${status}).`);this.status=status;this.reason=reason;}}
type Fetcher=typeof fetch;
export async function json(url:string,init:RequestInit={},fetcher:Fetcher=fetch){
  const response=await fetcher(url,{...init,redirect:"error",signal:AbortSignal.timeout(15000),cache:"no-store"});
  if(!response.ok){
    let reason="";
    if(url.startsWith("https://merchantapi.googleapis.com/")){
      try{
        const reader=response.body?.getReader();let size=0;const chunks:Uint8Array[]=[];
        if(reader){try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();break;}chunks.push(value);}}finally{reader.releaseLock();}}
        if(size<=16384){const payload=JSON.parse(Buffer.concat(chunks).toString("utf8"));const e=asObject(payload.error);
          const candidates=[...array(e.details).map(d=>str(asObject(d).reason)),str(e.status)];
          reason=candidates.find(v=>["ALREADY_REGISTERED","PERMISSION_DENIED","UNAUTHENTICATED","INVALID_ARGUMENT","FAILED_PRECONDITION","NOT_FOUND","RESOURCE_EXHAUSTED","ALREADY_EXISTS"].includes(v))??"";
        }
      }catch{/* Do not expose raw provider responses. */}
    }
    throw new ProviderRequestError(response.status,reason);
  }
  const reader=response.body?.getReader();if(!reader)throw new Error("Empty provider response.");
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8*1024*1024){await reader.cancel();throw new Error("Provider response too large.");}chunks.push(value);}}finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string,unknown>;
}
const asObject=(value:unknown)=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
const str=(value:unknown)=>typeof value==="string"?value:"";
const array=(value:unknown)=>Array.isArray(value)?value:[];
function token(payload:Record<string,unknown>,p:Provider,previous?:Credentials):Credentials{
  const access=str(payload.access_token), refresh=str(payload.refresh_token)||(p==="merchant"?previous?.refresh??"":"");
  const expiry=Number(payload.expires_in), scopes=str(payload.scope).split(/[ ,]+/);
  const permitted=p==="merchant"?scopes.includes(scope):scopes.includes("read_products")||scopes.includes("write_products");
  if(!access||!refresh||!Number.isFinite(expiry)||expiry<=0||expiry>86400||((!previous||payload.scope)&&!permitted))throw new Error("Incomplete or unauthorized provider credentials.");
  return {access,refresh,expires:Date.now()+expiry*1000};
}
export async function exchangeCode(p:Provider,target:string,c:ProviderConfig,code:string,verifier:string,fetcher:Fetcher=fetch){
  target=validTarget(p,target);
  const body=new URLSearchParams({client_id:c.id,client_secret:c.secret,code});
  if(p==="merchant"){body.set("grant_type","authorization_code");body.set("redirect_uri",callback(p,c));body.set("code_verifier",verifier);}else body.set("expiring","1");
  return token(await json(p==="merchant"?"https://oauth2.googleapis.com/token":`https://${target}/admin/oauth/access_token`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body},fetcher),p);
}
export async function registerMerchantProject(account:string,access:string,email:string,fetcher:Fetcher=fetch){
  account=validTarget("merchant",account);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Error("Invalid developer email.");
  return json(`https://merchantapi.googleapis.com/accounts/v1/accounts/${account}/developerRegistration:registerGcp`,{
    method:"POST",headers:{Authorization:`Bearer ${access}`,"Content-Type":"application/json"},
    body:JSON.stringify({developerEmail:email})
  },fetcher);
}
export async function refreshCredentials(p:Provider,target:string,c:ProviderConfig,prior:Credentials,fetcher:Fetcher=fetch){
  const body=new URLSearchParams({client_id:c.id,client_secret:c.secret,grant_type:"refresh_token",refresh_token:prior.refresh});
  return token(await json(p==="merchant"?"https://oauth2.googleapis.com/token":`https://${validTarget(p,target)}/admin/oauth/access_token`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body},fetcher),p,prior);
}

const shopQuery=`query CatalogOpsVariants($after:String){shop{currencyCode} productVariants(first:100,after:$after){nodes{id sku barcode price availableForSale inventoryPolicy selectedOptions{name value} product{id status handle title description vendor featuredImage{url}}} pageInfo{hasNextPage endCursor}}}`;
const shopHeaders=["Handle","Title","Body (HTML)","Vendor","Variant SKU","Variant Price","Variant Barcode","Image Src","Option1 Value","Option2 Value","Option3 Value","Provider variant ID","Shop currency","Product status","Available for sale","Inventory policy"];
const merchantHeaders=["id","item_group_id","title","description","price","availability","brand","gtin","link","image_link","color","size","contentLanguage","feedLabel","resourceName"];
function priceMicros(value:unknown){const p=asObject(value);const micros=str(p.amountMicros);const currency=str(p.currencyCode);if(!/^\d{1,30}$/.test(micros)||!currency)return "";const n=BigInt(micros),unit=BigInt(1000000);return `${n/unit}.${(n%unit).toString().padStart(6,"0")} ${currency}`;}
const short=(v:unknown,n=500)=>str(v).slice(0,n);
export async function fetchProviderCatalog(p:Provider,target:string,access:string,fetcher:Fetcher=fetch){
  target=validTarget(p,target);
  let cursor:string|undefined;let partial=false;const seen=new Set<string>();const rows:string[][]=[];const productIds=new Set<string>();const issues:ProviderIssue[]=[];let errors=0,warnings=0,unknown=0,missingStatus=0,storedBytes=0;
  const deadline=Date.now()+90000;
  const addIssue=(issue:ProviderIssue)=>{if(issue.severity==="DISAPPROVED"||issue.severity==="error")errors++;else if(["DEMOTED","NOT_IMPACTED","warning"].includes(issue.severity))warnings++;else unknown++;if(issues.length<100 && JSON.stringify([...issues,issue]).length<140000)issues.push(issue);};
  const addRow=(values:string[])=>{storedBytes+=Buffer.byteLength(JSON.stringify(values));if(storedBytes>8*1024*1024){partial=true;return false;}rows.push(values);return true;};
  for(let page=0;page<25;page++){
    if(Date.now()>deadline)throw new Error("Provider sync timed out.");
    let nodes:unknown[],next:string|undefined,shopCurrency="";
    if(p==="merchant"){
      const url=new URL(`https://merchantapi.googleapis.com/products/v1/accounts/${target}/products`);url.searchParams.set("pageSize","250");if(cursor)url.searchParams.set("pageToken",cursor);
      const data=await json(url.href,{headers:{Authorization:`Bearer ${access}`}},fetcher);
      if(data.products!==undefined&&!Array.isArray(data.products))throw new Error("Invalid Merchant API response.");
      nodes=array(data.products);next=str(data.nextPageToken)||undefined;
    }else{
      const raw=await json(`https://${target}/admin/api/2026-07/graphql.json`,{method:"POST",headers:{"X-Shopify-Access-Token":access,"Content-Type":"application/json"},body:JSON.stringify({query:shopQuery,variables:{after:cursor??null}})},fetcher);
      if(array(raw.errors).length){
        const codes=array(raw.errors).map(e=>str(asObject(asObject(e).extensions).code));
        if(codes.includes("THROTTLED"))throw new ProviderRequestError(429);
        if(codes.includes("ACCESS_DENIED"))throw new ProviderRequestError(403);
        throw new Error("Shopify GraphQL query failed.");
      }
      shopCurrency=str(asObject(asObject(raw.data).shop).currencyCode);
      const data=asObject(asObject(raw.data).productVariants),info=asObject(data.pageInfo);if(!Array.isArray(data.nodes)||typeof info.hasNextPage!=="boolean")throw new Error("Invalid Shopify GraphQL response.");
      nodes=data.nodes;next=info.hasNextPage?str(info.endCursor):undefined;if(info.hasNextPage&&!next)throw new Error("Missing pagination cursor.");
    }
    for(const node of nodes){
      if(rows.length>=maxVariants){partial=true;break;}
      const v=asObject(node);
      if(p==="merchant"){
        const a=asObject(v.productAttributes),id=str(v.offerId),name=str(v.name);if(!id||!name.startsWith(`accounts/${target}/products/`))throw new Error("Missing Merchant product identity.");
        if(!addRow([id,str(a.itemGroupId),str(a.title),str(a.description),priceMicros(a.price),str(a.availability).toLowerCase(),str(a.brand),array(a.gtins).map(str).join(","),str(a.link),str(a.imageLink),str(a.color),str(a.size),str(v.contentLanguage),str(v.feedLabel),name]))break;
        productIds.add(JSON.stringify([str(v.contentLanguage),str(v.feedLabel),str(a.itemGroupId)||id]));
        if(!v.productStatus)missingStatus++;
        for(const item of array(asObject(v.productStatus).itemLevelIssues)){const e=asObject(item);addIssue({offer:short(name),severity:short(e.severity,64)||"UNKNOWN",code:short(e.code,120),message:short(e.description||e.detail)});}
      }else{
        const a=asObject(v.product),id=str(v.id),pid=str(a.id);if(!id||!pid)throw new Error("Missing Shopify product identity.");
        const options=array(v.selectedOptions).map(o=>str(asObject(o).value));
        if(!addRow([str(a.handle),str(a.title),str(a.description),str(a.vendor),str(v.sku),str(v.price),str(v.barcode),str(asObject(a.featuredImage).url),options[0]??"",options[1]??"",options[2]??"",id,shopCurrency,str(a.status),typeof v.availableForSale==="boolean"?String(v.availableForSale):"",str(v.inventoryPolicy)]))break;
        productIds.add(pid);
      }
    }
    if(partial||(!next))break;
    if(rows.length>=maxVariants||page===24){partial=true;break;}
    if(seen.has(next))throw new Error("Repeated provider pagination cursor.");seen.add(next);cursor=next;
  }
  const feed:Feed={headers:p==="merchant"?merchantHeaders:shopHeaders,records:rows.map((values,index)=>({values,row:index+2})),shopify:p==="shopify"};
  if(p==="shopify"){
    const findings=validateCatalog(importCatalog(feed,suggestMapping(feed.headers)).variants,"shopify");
    const counts=summarizeFindings(findings);errors=counts.errors;warnings=counts.warnings;
    for(const f of findings.slice(0,100)){const issue={offer:short(rows[f.row-2]?.[11]),severity:f.severity,code:f.code,message:short(f.message)};if(JSON.stringify([...issues,issue]).length<140000)issues.push(issue);}
  }
  const csv=correctedCsv(feed);const csvAvailable=new TextEncoder().encode(csv).length<=maxBytes;
  const summary:ProviderSummary={products:productIds.size,variants:rows.length,issues:errors+warnings+unknown,errors,warnings,unknown,missingStatus,partial,items:issues,csvAvailable};
  return {summary,csv:csvAvailable?csv:null};
}
