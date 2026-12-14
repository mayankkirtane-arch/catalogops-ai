import type { Client } from "@libsql/client";
import { importCatalog,parseFeed,suggestMapping,type Feed } from "../catalog.ts";
import { appendFeedColumn,correctedCsv } from "../corrections.ts";
import { prepareBulkFix, type BulkFixInput } from "./bulk-fix.ts";
import { validateCatalog } from "../validation.ts";
import { readRules,runRules,type RuleSet } from "./catalog-rules.ts";

export const catalogBytes=524288;
type Version={id:string;revision:number;source:string;operation:string;row_count:number;created_at:number;csv:string};
type Operation="import"|"edit"|"add"|"remove"|"restore"|"provider";
const access=(alias:string,write=false)=>`exists(select 1 from co_members m where m.agency_id=${alias}.agency_id and m.user_id=?${write?" and m.role in ('owner','editor')":""})`;

export function normalizeCatalog(csv:string){
  if(new TextEncoder().encode(csv).length>catalogBytes)throw new Error("Catalog exceeds 512 KiB.");
  const feed=parseFeed(csv),mapping=suggestMapping(feed.headers);
  if(mapping[feed.shopify?"productGroup":"offerId"]<0)throw new Error("Catalog must include a recognized offer ID or Shopify handle header.");
  if(feed.records.length>2000)throw new Error("Catalog exceeds 2,000 rows.");
  const canonical=correctedCsv(feed);
  if(new TextEncoder().encode(canonical).length>catalogBytes)throw new Error("Normalized catalog exceeds 512 KiB.");
  return {feed,csv:canonical};
}

export function catalogData(db:Client,userId:string){
  const latest=async(agency:string,client:string,write=false)=>{const r=await db.execute({sql:`select v.* from co_catalog_versions v where agency_id=? and client_id=? and ${access("v",write)} order by revision desc limit 1`,args:[agency,client,userId]});return (r.rows[0] as unknown as (Version & {created_by:string})|undefined)??null;};
  async function getRules(agency:string,client:string){
    const result=await db.execute({sql:`select version,config from co_catalog_rules r where agency_id=? and client_id=? and ${access("r")}`,args:[agency,client,userId]});
    const row=result.rows[0];
    return row ? {version:Number(row.version),config:readRules(JSON.parse(String(row.config)))} :
      {version:0,config:{automatic:false,rules:[]} as RuleSet};
  }
  async function saveRules(agency:string,client:string,revision:number,version:number,input:unknown){
    const config=readRules(input);
    const current=await latest(agency,client,true);
    if(!current || current.revision!==revision)return false;
    if(config.automatic)runRules(current.csv,config);
    const result=await db.execute({sql:`insert into co_catalog_rules(agency_id,client_id,version,config,updated_at,updated_by)
      select v.agency_id,v.client_id,?,?,?,? from co_catalog_versions v where v.id=? and ${access("v",true)}
      and v.revision=(select max(revision) from co_catalog_versions where agency_id=v.agency_id and client_id=v.client_id)
      and coalesce((select version from co_catalog_rules where agency_id=v.agency_id and client_id=v.client_id),0)=?
      on conflict(agency_id,client_id) do update set version=excluded.version,config=excluded.config,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
      args:[version+1,JSON.stringify(config),Date.now(),userId,current.id,userId,version]});
    return result.rowsAffected===1;
  }
  async function save(agency:string,client:string,expected:number,csv:string,source:string,operation:Operation,ruleVersion?:number,snapshot?:{id:string;sync:number}){
    const data=normalizeCatalog(csv);if(!source.trim()||source.length>512||!Number.isSafeInteger(expected)||expected<0)throw new Error("Invalid catalog revision.");
    const incoming=operation==="import"||operation==="provider";
    const settings=incoming?await getRules(agency,client):null;
    const guard=settings?.version??ruleVersion??-1;
    const run=settings?.config.automatic?runRules(data.csv,settings.config):null;
    const automated=run?.changes.length?normalizeCatalog(run.csv):null;
    const id=crypto.randomUUID();
    const [result]=await db.batch([
      {sql:`insert into co_catalog_versions(id,agency_id,client_id,revision,source,operation,row_count,csv,created_at,created_by)
        select ?,c.agency_id,c.id,?,?,?,?,?,?,? from co_clients c where c.agency_id=? and c.id=? and ${access("c",true)}
        and (?=-1 or coalesce((select version from co_catalog_rules where agency_id=c.agency_id and client_id=c.id),0)=?)
        and (? is null or exists(select 1 from co_provider_connections p where p.id=? and p.agency_id=c.agency_id and p.client_id=c.id
          and p.last_sync=? and p.last_error is null and p.lease_until<=?))
        and coalesce((select max(revision) from co_catalog_versions v where v.agency_id=c.agency_id and v.client_id=c.id),0)=? on conflict do nothing`,args:[id,expected+1,source.trim(),operation,data.feed.records.length,data.csv,Date.now(),userId,agency,client,userId,guard,guard,snapshot?.id??null,snapshot?.id??null,snapshot?.sync??null,Date.now(),expected]},
      ...(automated && run ? [{sql:`insert into co_catalog_versions(id,agency_id,client_id,revision,source,operation,row_count,csv,created_at,created_by)
        select ?,agency_id,client_id,revision+1,?,'edit',row_count,?,?,created_by from co_catalog_versions where id=?`,
        args:[crypto.randomUUID(),`Automatic rules v${guard} · ${run.changes.length} cells · import #${expected+1}`,automated.csv,Date.now(),id]}] : []),
      {sql:`delete from co_catalog_versions where agency_id=? and client_id=? and exists(select 1 from co_catalog_versions where id=?) and revision not in(select revision from co_catalog_versions where agency_id=? and client_id=? order by revision desc limit 20)`,args:[agency,client,id,agency,client]},
    ],"write");
    return result.rowsAffected>0;
  }
  async function edit(agency:string,client:string,expected:number,operation:"edit"|"add"|"remove",change:(feed:Feed)=>Feed){
    const v=await latest(agency,client,true);if(!v||v.revision!==expected)return false;
    const next=change(parseFeed(v.csv));return save(agency,client,expected,correctedCsv(next),v.source,operation);
  }
  const rowIndices=(rows:number[],feed:Feed)=>{const unique=[...new Set(rows)];if(!unique.length||unique.length>100||unique.some(n=>!Number.isInteger(n)||n<0||n>=feed.records.length))throw new Error("Select up to 100 valid rows.");return new Set(unique);};
  return {
    latest,
    getRules,saveRules,
    async applyRules(agency:string,client:string,revision:number,version:number){
      const [current,settings]=await Promise.all([latest(agency,client,true),getRules(agency,client)]);
      if(!current || current.revision!==revision || settings.version!==version)return false;
      const result=runRules(current.csv,settings.config);
      if(!result.changes.length)return false;
      return save(agency,client,revision,result.csv,`Rules v${version} · ${result.changes.length} cells · revision #${revision}`,"edit",version);
    },
    async history(agency:string,client:string){const r=await db.execute({sql:`select id,revision,source,operation,row_count,created_at from co_catalog_versions v where agency_id=? and client_id=? and ${access("v")} order by revision desc limit 20`,args:[agency,client,userId]});return r.rows as unknown as Omit<Version,"csv">[];},
    import:(agency:string,client:string,revision:number,csv:string,source:string)=>save(agency,client,revision,csv,source,"import"),
    async importProvider(agency:string,client:string,revision:number,id:string,sync:number){
      if(!Number.isSafeInteger(sync)||sync<=0)return false;
      const r=await db.execute({sql:`select provider,csv from co_provider_connections p where id=? and agency_id=? and client_id=? and ${access("p",true)}
        and last_sync=? and last_error is null and lease_until<=? and json_extract(summary,'$.partial')=0
        and json_extract(summary,'$.variants')>0 and length(cast(csv as blob))<=?`,args:[id,agency,client,userId,sync,Date.now(),catalogBytes]});
      if(typeof r.rows[0]?.csv!=="string")return false;
      return save(agency,client,revision,r.rows[0].csv,`${r.rows[0].provider} snapshot · ${new Date(sync).toISOString()}`,"provider",undefined,{id,sync});
    },
    async applyBulkFix(agency: string, client: string, revision: number, input: BulkFixInput) {
      const current = await latest(agency, client, true);
      if (!current || current.revision !== revision) return null;
      const preview = prepareBulkFix(parseFeed(current.csv), input);
      if (!preview.edits.length) return null;
      const saved = await save(agency, client, revision, correctedCsv(preview.draft), current.source, "edit");
      return saved ? { edits: preview.edits.length, errors: preview.afterErrors, warnings: preview.afterWarnings } : null;
    },
    changeCells:(agency:string,client:string,revision:number,rows:number[],column:number,value:string)=>edit(agency,client,revision,"edit",feed=>{
      if(!Number.isInteger(column)||column<0||column>=feed.headers.length||value.length>10000||value.includes("\0"))throw new Error("Invalid cell edit.");
      const selected=rowIndices(rows,feed);let changed=false;const records=feed.records.map((r,i)=>{if(!selected.has(i))return r;if(r.values[column]!==value)changed=true;const values=r.values.slice();values[column]=value;if(!values.some(v=>v.trim()))throw new Error("Use remove for blank rows.");return {...r,values};});if(!changed)throw new Error("No cell changed.");return {...feed,records};}),
    addRow:(agency:string,client:string,revision:number,values:string[])=>edit(agency,client,revision,"add",feed=>{if(values.length!==feed.headers.length||values.some(v=>v.length>10000||v.includes("\0"))||!values.some(v=>v.trim()))throw new Error("Provide a non-empty row with matching columns.");return {...feed,records:[...feed.records,{row:feed.records.length+2,values}]};}),
    addColumn:(agency:string,client:string,revision:number,header:string)=>edit(agency,client,revision,"add",feed=>appendFeedColumn(feed,header)),
    removeRows:(agency:string,client:string,revision:number,rows:number[])=>edit(agency,client,revision,"remove",feed=>{const selected=rowIndices(rows,feed);if(selected.size===feed.records.length)throw new Error("At least one row must remain.");return {...feed,records:feed.records.filter((_,i)=>!selected.has(i))};}),
    async restore(agency:string,client:string,expected:number,versionId:string){const r=await db.execute({sql:`select source,csv from co_catalog_versions v where id=? and agency_id=? and client_id=? and ${access("v",true)}`,args:[versionId,agency,client,userId]});if(typeof r.rows[0]?.csv!=="string")return false;return save(agency,client,expected,r.rows[0].csv,String(r.rows[0].source),"restore");},
    async download(id:string){const r=await db.execute({sql:`select csv from co_catalog_versions v where id=? and ${access("v")}`,args:[id,userId]});return typeof r.rows[0]?.csv==="string"?r.rows[0].csv:null;},
  };
}

export function inspectCatalog(csv:string,query:string,filter:string){
  const feed=parseFeed(csv),mapping=suggestMapping(feed.headers),catalog=importCatalog(feed,mapping),findings=validateCatalog(catalog.variants,feed.shopify?"shopify":"google");
  const rowsWithIssues=new Set(findings.map(f=>f.row)),variants=new Set(catalog.variants.map(v=>v.row)),needle=query.trim().toLowerCase();
  const rows=feed.records.map((r,index)=>({...r,index,status:rowsWithIssues.has(r.row)?"issues":variants.has(r.row)?"clean":"not audited"})).filter(r=>(!needle||r.values.some(v=>v.toLowerCase().includes(needle)))&&(filter==="all"||r.status===filter));
  return {feed,catalog,findings,rows};
}
