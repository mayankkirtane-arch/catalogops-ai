import Link from "next/link";
import { WorkspaceSidebar, type WorkspaceNavGroup } from "../workspace-sidebar";
import { Icon } from "../../ui/brand";
import { BulkFixPanel } from "./bulk-fix-panel";
import { RulesPanel } from "./rules-panel";
import { HarnessPanel } from "./harness-panel";
import { PublishPanel } from "./publish-panel";
import { InventoryPanel } from "./inventory-panel";
import { ReleasePanel } from "./release-panel";
import { ReviewPanel } from "./review-panel";
import { signedInWorkspace } from "../server";
import { inspectOfferFix } from "../offer-fix";
import { inspectCatalog } from "../catalog-data";
import { WorkspaceForm } from "../forms";
import { addCatalogColumn,addCatalogRow,changeCatalogRows,fixOfferField,queueHarnessFix,importCatalogFile,importCatalogProvider,importSampleCatalog,restoreCatalog } from "./actions";

export const metadata={title:"Client catalog | CatalogOps AI",robots:{index:false,follow:false}};
export default async function CatalogPage({searchParams}:{searchParams:Promise<{agency?:string;client?:string;q?:string;filter?:string;page?:string;changes?:string;offerIssue?:string}>}){
  const q=await searchParams,session=await signedInWorkspace();
  if(!session)return <main><h1>Client catalog</h1><Link href="/workspace">Sign in to your agency</Link></main>;
  const agency=(await session.data.agencies()).find(a=>a.id===q.agency);if(!agency)return <main><h1>Client catalog</h1><Link href="/workspace">Select an agency and client</Link></main>;
  const client=(await session.data.clients(agency.id)).find(c=>c.id===q.client);if(!client)return <main><h1>Client not found</h1><Link href="/workspace">Return to workspace</Link></main>;
  const canWrite=agency.role!=="viewer",[version,history,connections,plan,settings]=await Promise.all([session.catalog.latest(agency.id,client.id),session.catalog.history(agency.id,client.id),session.integrations.list(agency.id,client.id),session.plan(agency.id),session.catalog.getRules(agency.id,client.id)]);
  const issueId = typeof q.offerIssue === "string" ? q.offerIssue : "";
  const issue = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(issueId)
    ? await session.data.offerIssue(agency.id, client.id, issueId) : null;
  const offerFix = issue && version ? inspectOfferFix(version.csv, issue) : null;
  const revision=version?.revision??0,limit=plan?.plan==="free"?500:2000;
  const query=typeof q.q==="string"?q.q.slice(0,200):"",filter=["all","issues","clean","not audited"].includes(q.filter??"")?q.filter!:"all";
  const view=version?inspectCatalog(version.csv,query,filter):null;
  const page=Math.min(Math.max(1,Number.parseInt(q.page??"1",10)||1),Math.max(1,Math.ceil((view?.rows.length??0)/20)));
  const url=(p:number)=>`/workspace/catalog?${new URLSearchParams({agency:agency.id,client:client.id,q:query,filter,page:String(p)})}`;
  const hidden=<><input type="hidden" name="agency" value={agency.id}/><input type="hidden" name="client" value={client.id}/><input type="hidden" name="revision" value={revision}/></>;
  const home=`/workspace?agency=${agency.id}&client=${client.id}`;
  const groups: WorkspaceNavGroup[]=[
    {label:"Workspace",links:[{label:"Agency overview",href:home,icon:"report"},{label:"Monitoring",href:home+"#monitoring",icon:"report"},{label:"Integrations",href:home+"#integrations",icon:"compare"}]},
    {label:"Catalog editor",links:[
      {label:"Import catalog",href:"#import",icon:"upload"},
      ...(version ? [{label:"Current draft",href:"#draft-catalog",icon:"folder" as const},{label:"Version history",href:"#versions",icon:"report" as const}] : []),
      ...(issueId ? [{label:"Fix and verify",href:"#fix-offer",icon:"alert" as const}] : []),
      ...(version && canWrite ? [{label:"Bulk fixes",href:"#bulk-fix",icon:"compare" as const}] : []),
      ...(version ? [{label:"Automation rules",href:"#rules",icon:"compare" as const},{label:"Review",href:"#review",icon:"report" as const}] : []),
      {label:"Automatic fix jobs",href:"#harness",icon:"compare"},
    ]},
    {label:"Release",links:[
      ...(agency.role==="owner" ? [{label:"Publish changes",href:"#publish",icon:"upload" as const}] : []),
      ...(canWrite ? [{label:"Inventory publishing",href:"#inventory-publish",icon:"upload" as const}] : []),
      {label:"Release & verify",href:"#release",icon:"report"},
    ]},
  ];
  return <main className="workspace catalog-page app-workspace">
    <WorkspaceSidebar agency={agency.name} client={client.name} home={home} groups={groups}/>
    <div className="workspace-main">
    <header className="workspace-banner app-banner">
      <p className="app-breadcrumb"><Link href={home}>{agency.name}</Link> <span>/</span> {client.name}</p>
      <div className="app-identity"><div><h1>Product catalog</h1><p>{client.name} · {version ? "Revision "+revision : "No draft imported"} · {canWrite ? "Editing access" : "View-only access"}</p></div></div>
      <div className="actions app-quick-actions"><a className="button-link" href="#import"><Icon name="upload"/>Import catalog</a>{version&&<a className="button-link outline-button" href={`/api/catalog/download?id=${version.id}`}><Icon name="report"/>Download CSV</a>}{version&&<a href="#review">Review revision <Icon name="arrow" size={16}/></a>}</div>
    </header>
    {version&&view&&<div className="catalog-overview" aria-label="Current draft summary">
      <div><span>Products</span><strong>{view.catalog.products.toLocaleString()}</strong></div>
      <div><span>Variants</span><strong>{view.catalog.variants.length.toLocaleString()}</strong></div>
      <div><span>Audit findings</span><strong className={view.findings.length ? "metric-alert" : ""}>{view.findings.length.toLocaleString()}</strong></div>
      <div><span>Current revision</span><strong>{revision}</strong></div>
    </div>}
    {issueId && <section id="fix-offer" className="workspace-card">
      <h2>Fix and verify</h2>
      {!issue ? <p>This offer issue is unavailable for this client.</p> : <>
        <h3>{issue.title}</h3>
        {canWrite && issue.status !== "resolved" && ["price","availability"].includes(issue.feed_rule) &&
          <WorkspaceForm action={queueHarnessFix} label="Queue or retry safe fix">
            {hidden}<input type="hidden" name="offerIssue" value={issue.id}/>
          </WorkspaceForm>}
        <p>Monitor finding: {issue.feed_error}</p>
        {!version ? <p><a href="#import">Import the matching feed CSV</a> to fix this offer in a draft.</p>
          : !offerFix ? <p>No unique matching offer in this draft. Check the offer ID or Shopify variant and <a href="#import">import the matching CSV</a> if needed.</p>
          : <>
            <p>Draft revision {revision} · Row {offerFix.row} · {offerFix.label}</p>
            {offerFix.state === null ? <p className="review-notice">This offer passes the check in the current draft.</p>
              : <p className="review-notice review-attention">{offerFix.state ?? "The draft does not contain a value that confirms the fix."}</p>}
            {canWrite && issue.status !== "resolved" && (offerFix.fields.length
              ? offerFix.fields.map(field => <WorkspaceForm key={`${revision}:${field.column}`} action={fixOfferField} label={`Save ${field.header} and verify`}>
                  {hidden}
                  <input type="hidden" name="offerIssue" value={issue.id}/>
                  <input type="hidden" name="column" value={field.column}/>
                  <label>{field.header} · Draft row {field.row}<textarea name="value" defaultValue={field.value} rows={2} maxLength={10000}/></label>
                </WorkspaceForm>)
              : <p>The draft is missing the relevant column. <a href="#draft-catalog">Open the draft editor</a> to add it.</p>)}
            <div className="actions">
              <a href={`/api/catalog/download?id=${version.id}`}>Download draft CSV</a>
              <a href="#review">Open revision review</a>
              {canWrite && <a href="#bulk-fix">Bulk fix offers</a>}
            </div>
            <p>{issue.status === "resolved" ? "The monitor has closed this issue." : "Publish your corrected feed through your usual workflow. The monitor closes the issue after it verifies the live offer."}</p>
          </>}
      </>}
    </section>}
    <section id="import" className="workspace-card"><h2>Import catalog</h2>{settings.config.automatic&&<p className="review-notice">Automatic rules are on. <a href="#rules">Review rules</a> before importing.</p>}<p>UTF-8 CSV with an offer ID or Shopify handle. Up to {limit.toLocaleString()} rows and 512 KiB per version.</p>{canWrite?<><WorkspaceForm action={importCatalogFile} label={version?"Replace catalog draft":"Import CSV"}>{hidden}<label>CSV file<input type="file" name="file" accept=".csv,text/csv" required/></label>{version&&<label><input name="confirm" type="checkbox" value="yes" required/> Replace the current draft; previous retained versions remain available.</label>}</WorkspaceForm>{connections.filter(c=>c.canImport).length>0&&<WorkspaceForm action={importCatalogProvider} label="Import synced provider snapshot">{hidden}<label>Connection<select name="provider" required>{connections.filter(c=>c.canImport).map(c=><option key={c.id} value={`${c.id}:${c.lastSync}`}>{c.provider} · {c.target} · {c.summary?.variants} rows · {new Date(c.lastSync!).toISOString().slice(0,16).replace("T"," ")} UTC</option>)}</select></label>{version&&<label><input name="confirm" type="checkbox" value="yes" required/> Replace draft with this snapshot.</label>}</WorkspaceForm>}{connections.some(c=>!c.canImport)&&<p>Some snapshots are unavailable for import. <Link href={`/workspace?agency=${agency.id}&client=${client.id}#integrations`}>Check sync status</Link></p>}</>:<p>View-only access.</p>}</section>
    {!version&&canWrite&&<section className="workspace-card"><h2>Try a sample catalog</h2><p>Load clearly labeled synthetic product rows into this empty draft. You can replace the sample with your own CSV later.</p><WorkspaceForm action={importSampleCatalog} label="Load sample catalog">{hidden}</WorkspaceForm></section>}
    {version&&view&&<><section id="draft-catalog" className="workspace-card"><h2>Catalog revision {revision}</h2><p>{version.source} · {version.row_count} raw rows · {view.catalog.products} products · {view.catalog.variants.length} variants · {view.findings.length} findings</p><a href={`/api/catalog/download?id=${version.id}`}>Download current catalog CSV</a><p className="filename">Machine import preserves cell values. Do not open untrusted CSVs in spreadsheets.</p>
      <form method="get" className="actions"><input type="hidden" name="agency" value={agency.id}/><input type="hidden" name="client" value={client.id}/><label>Search cells<input name="q" defaultValue={query} maxLength={200}/></label><label>Audit status<select name="filter" defaultValue={filter}><option value="all">All rows</option><option value="issues">With findings</option><option value="clean">No findings</option><option value="not audited">Not audited</option></select></label><button>Search</button></form><p>{view.rows.length} matching rows · Page {page} of {Math.max(1,Math.ceil(view.rows.length/20))}</p>
      <WorkspaceForm action={changeCatalogRows} label="Apply selected operation" readOnly={!canWrite}>{hidden}<div className="table-scroll"><table><thead><tr>{canWrite&&<th>Select</th>}<th>Row</th><th>Audit status</th>{view.feed.headers.map((h,i)=><th key={i}>{h||`Column ${i+1}`}</th>)}</tr></thead><tbody>{view.rows.slice((page-1)*20,page*20).map(row=><tr key={row.index}>{canWrite&&<td><input aria-label={`Select row ${row.row}`} type="checkbox" name="row" value={row.index}/></td>}<td>{row.row}</td><td><span className="catalog-row-status" data-status={row.status}>{row.status}</span></td>{row.values.map((v,i)=><td key={i}>{v.length>150?v.slice(0,150)+"…":v}</td>)}</tr>)}</tbody></table></div>{canWrite?<><label>Operation<select name="operation"><option value="edit">Set selected cells to value</option><option value="remove">Remove selected draft rows</option></select></label><label>Column<select name="column">{view.feed.headers.map((h,i)=><option key={i} value={i}>{h||`Column ${i+1}`}</option>)}</select></label><label>Replacement value<textarea name="value" maxLength={10000} rows={3}/></label><label><input type="checkbox" name="confirmRemove" value="yes"/> Confirm removal if selected (previous revisions retained).</label></>:<p>Read-only catalog.</p>}</WorkspaceForm>
      <div className="actions">{page>1&&<Link href={url(page-1)}>Previous</Link>}{page*20<view.rows.length&&<Link href={url(page+1)}>Next</Link>}</div>
      {canWrite&&<details><summary>Add a product or variant row</summary><WorkspaceForm action={addCatalogRow} label="Add draft row">{hidden}<div className="mapping">{view.feed.headers.map((h,i)=><label key={i}>{h||`Column ${i+1}`}<input name="cell" maxLength={10000}/></label>)}</div></WorkspaceForm></details>}
      {canWrite&&<details><summary>Add a missing column</summary><WorkspaceForm action={addCatalogColumn} label="Add column">{hidden}<label>Column name<input name="header" required maxLength={100} placeholder="availability"/></label></WorkspaceForm></details>}
    </section><section id="versions" className="workspace-card"><h2>Version history</h2><p>Last 20 versions retained. Restore creates a new revision; it does not modify the original version.</p><ul className="cloud-issues">{history.map(v=><li key={v.id}><strong>Revision {v.revision} · {v.operation}</strong><p>{v.source} · {v.row_count} rows · {new Date(v.created_at).toISOString().slice(0,16).replace("T"," ")} UTC</p><a href={`/api/catalog/download?id=${v.id}`}>Download version CSV</a>{canWrite&&v.revision!==revision&&<WorkspaceForm action={restoreCatalog} label="Restore as new revision">{hidden}<input type="hidden" name="version" value={v.id}/><label><input type="checkbox" name="confirm" value="yes" required/> Confirm restore</label></WorkspaceForm>}</li>)}</ul></section></>}
    {version && canWrite && <BulkFixPanel key={client.id} versionId={version.id} agency={agency.id} client={client.id} revision={revision} csv={version.csv}/>}
    {version&&<RulesPanel agency={agency.id} client={client.id} revision={revision} csv={version.csv} settings={settings} canWrite={canWrite}/>}
    {version&&view&&<ReviewPanel session={session} agency={agency.id} client={client.id} version={version} view={view}
      canWrite={canWrite} changePage={Number(q.changes)} pageUrl={url(page)}/>}
    <HarnessPanel session={session} agency={agency.id} client={client.id} canWrite={canWrite}/>
    {agency.role==="owner" && <PublishPanel session={session} agency={agency.id} client={client.id}/>}
    {canWrite && <InventoryPanel session={session} agency={agency.id} client={client.id} owner={agency.role==="owner"}/>}
    <ReleasePanel session={session} agency={agency.id} client={client.id} canWrite={canWrite}/>
    </div>
  </main>;
}
