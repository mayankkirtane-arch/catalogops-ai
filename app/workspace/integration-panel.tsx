import { WorkspaceForm } from "./forms";
import { connectProvider,disconnectProvider,syncProvider,scheduleSync } from "./actions";
import type { integrationData } from "./provider-data";
import type { Provider,providerSetup } from "./provider-api";
import Link from "next/link";

type Connections=Awaited<ReturnType<ReturnType<typeof integrationData>["list"]>>;
const providers=[{id:"merchant",name:"Google Merchant Center",label:"Merchant Center account ID",placeholder:"123456789"},{id:"shopify",name:"Shopify",label:"MyShopify store domain",placeholder:"your-store.myshopify.com"}] as const;

type Setup=ReturnType<typeof providerSetup>;
const errors=new Map([
  ["inventory-scope","Shopify did not grant inventory write access. Check the app scopes and reconnect."],
  ["registration-denied","Google rejected registration. Check admin access, verified production website and whether this Cloud project is already linked."],
  ["registration","Developer registration failed. Check the Merchant account."],
  ["cancelled","Authorization was cancelled. Start again when you’re ready."],
  ["account","The provider denied product access. Check account permissions and Cloud project registration. Select developer registration if the project is not registered."],
  ["limited","The provider is limiting requests. Wait a few minutes and reconnect."],
  ["first-sync","The first catalog read failed. Check provider availability and try connecting again."],
  ["connection","The account could not be saved. Refresh and check existing connections and plan limits."],
  ["authorization","The provider could not authorize the app. Check the redirect address and try again."],
  ["error","This connection request expired or could not be verified. Start again from the client workspace."],
]);

const registrationHelp:Record<string,string>={
  ALREADY_REGISTERED:"This Cloud project is already registered to a different Merchant account. Use its registered account or a separate Cloud project.",
  PERMISSION_DENIED:"Google denied registration. Check Merchant admin access, verified production website and Merchant API enablement.",
  UNAUTHENTICATED:"Google could not authenticate this request. Check the OAuth project and reconnect.",
  INVALID_ARGUMENT:"Google rejected the registration details. Check the account ID and developer email.",
  FAILED_PRECONDITION:"Google reports a missing prerequisite. Check website verification and account eligibility.",
  NOT_FOUND:"Google could not find the Merchant account. Check the account ID and access.",
  ALREADY_EXISTS:"Google reports an existing registration. Check which project and account are linked."
};
function SetupHelp({id,setup,local}:{id:Provider;setup:Setup;local:boolean}){
  return <details className="provider-help">
    <summary>Set up {id==="merchant"?"Google Merchant Center":"Shopify"}</summary>
    {id==="merchant"?<p>In <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Google Cloud</a>, enable Merchant API, complete developer registration, and create a separate web OAuth client for catalog access.</p>:
    <p>In the <a href="https://dev.shopify.com/dashboard" target="_blank" rel="noreferrer">Shopify Dev Dashboard</a>, configure a standalone app with read_products access and enable the authorization code flow.</p>}
    {setup.needsHttps?<p>Configure a public HTTPS address for BETTER_AUTH_URL and open CatalogOps there before authorizing. Register the same address followed by <code>/api/integrations/shopify/callback</code>.</p>:
      <p>Register this redirect URL<br/><code>{setup.redirect}</code></p>}
    {!!setup.missing.length&&<><p>{local?"Complete these entries in .env.local and restart the development server.":"The platform operator must add these variables to the Vercel Production environment, then redeploy."}</p>
      <ul>{setup.missing.map(name=><li key={name}><code>{name}</code></li>)}</ul></>}
    <small>Keep credentials on the server. Each client authorizes access through their provider.</small>
  </details>;
}

export function IntegrationPanel({agency,client,connections,setup,owner,canWrite,canConnect,status,minHours}:{minHours:number;agency:string;client:string;connections:Connections;setup:Record<Provider,Setup>;owner:boolean;canWrite:boolean;canConnect:boolean;status?:string}){
  const local=process.env.NODE_ENV==="development";
  return <section className="workspace-card" id="integrations"><h2>Store integrations</h2>
    <p>Authorize a store to fetch its products and check for issues. Review the snapshot before importing it into your draft. Imports leave the live store unchanged.</p>
    {(process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV === "development") && <p><Link href={`/workspace/merchant-sandbox?agency=${encodeURIComponent(agency)}&client=${encodeURIComponent(client)}`}>Open Merchant simulator</Link> · Synthetic preview only</p>}
    {status==="connected"&&connections.some(c=>c.lastSync)&&<p role="status">Account connected and first sync completed.</p>}
    {status?.startsWith("registration-http-")&&<p role="alert">Google registration failed (HTTP {status.slice("registration-http-".length)}). Check Google Cloud API and Merchant Center permissions.</p>}
    {status?.startsWith("registration-")&&registrationHelp[status.slice("registration-".length)]&&<p role="alert">{registrationHelp[status.slice("registration-".length)]}</p>}
    {status&&errors.has(status)&&<p role="alert">{errors.get(status)}</p>}
    <article className="monitor-card"><h3>Shopify CSV</h3><p>Import Shopify exports in the catalog. Direct Shopify connections are disabled.</p>
      <Link href={`/workspace/catalog?agency=${agency}&client=${client}#import`}>Open CSV import</Link>
      {connections.filter(c=>c.provider==="shopify").map(c=><div key={c.id}><p>Previous connection · {c.target}. Direct sync and publishing are disabled.</p>
        {owner&&<WorkspaceForm action={disconnectProvider} label="Remove old connection"><input type="hidden" name="connection" value={c.id}/></WorkspaceForm>}
      </div>)}
    </article>
    {providers.filter(p=>p.id!=="shopify").map(p=>{const c=connections.find(v=>v.provider===p.id);const s=c?.summary;return <article className="monitor-card" key={p.id}>
      <div className="provider-heading"><h3>{p.name}</h3><span className="outcome">{c?(c.busy?"Syncing":c.lastError?"Needs attention":"Connected"):setup[p.id].ready?"Ready to connect":"Setup required"}</span></div>
      <p>{p.id==="merchant"?"Read processed listings and see which issues Google reports for individual offers.":"Read products, prices and variants and run CatalogOps checks on the imported fields."}</p>
      {!setup[p.id].ready&&(owner?<SetupHelp id={p.id} setup={setup[p.id]} local={local}/>:<p>This integration is awaiting configuration by the platform operator.</p>)}
      {!c&&owner&&!canConnect&&<p>Connection limit reached or unavailable on your plan.</p>}
      {!c&&owner&&canConnect&&setup[p.id].ready&&<WorkspaceForm action={connectProvider} label={`Authorize ${p.name}`}><input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/><input type="hidden" name="provider" value={p.id}/><label>{p.label}<input name="target" required maxLength={100} placeholder={p.placeholder}/></label>
          {p.id==="merchant"&&<><label><input type="checkbox" name="registerProject" value="yes"/> Register this Cloud project with this Merchant account</label>
          <label>Developer contact email<input type="email" name="developerEmail" placeholder="developer@example.com"/></label>
          <small>Registration links this Cloud project to one production Merchant account. Use an admin account with a verified website.</small></>}
      </WorkspaceForm>}
      {!c&&!owner&&<p>An agency owner can authorize this provider.</p>}
      {c&&<><p><strong>{c.target}</strong> · {c.lastSync?"Sync completed":"Authorized, first sync pending"}</p>{c.lastError&&<p role="alert">{c.lastError}</p>}
        {s&&<><div className="monitor-metrics"><strong>{s.products} products</strong><span>{s.variants} {p.id==="merchant"?"processed listings":"variants"}</span><span>{s.errors} {p.id==="merchant"?"disapproval issues":"errors"}</span><span>{s.warnings} warnings</span>{s.unknown>0&&<span>{s.unknown} unknown severity</span>}</div>
          {s.partial&&<p role="alert">Partial snapshot: first 2,000 listings or fewer, not the entire catalog.</p>}{s.missingStatus>0&&<p>{s.missingStatus} listings had no provider status in the response.</p>}<p className="muted">Last successful sync: {new Date(c.lastSync!).toISOString().replace("T"," ").slice(0,16)} UTC · {p.id==="merchant"?"Provider-reported item-level issues; not a guarantee of approval.":"CatalogOps checks on imported fields; not Google eligibility."}</p>
          {!!s.items.length&&<details><summary>Issue evidence (up to 100 from {s.issues})</summary><ul>{s.items.map((i,n)=><li key={n}>{i.offer} · {i.severity} · {i.code}: {i.message}</li>)}</ul></details>}
          {s.csvAvailable?<><a href={`/api/integrations/download?id=${c.id}`}>Download catalog snapshot CSV</a><p className="filename">For auditing, not a provider-native upload template. Machine-import CSV preserves source values; do not open untrusted data as a spreadsheet.</p></>:<p>CSV exceeds the snapshot download limit.</p>}
          {c.canImport&&canWrite&&<p><Link href={`/workspace/catalog?agency=${agency}&client=${client}#import`}>Review and import snapshot →</Link></p>}
          {!c.canImport&&!c.busy&&<p>{c.lastError?"The figures above are from the last successful sync. Sync again before importing.":s.partial?"Only complete snapshots can replace a draft.":!s.variants?"No products were returned. Sync again after adding products.":"The snapshot exceeds the 512 KiB draft limit."}</p>}
        </>}
        {canWrite&&setup[p.id].ready&&!c.busy&&<WorkspaceForm action={syncProvider} label="Sync catalog now"><input type="hidden" name="connection" value={c.id}/></WorkspaceForm>}{c.busy&&<p>Sync in progress. Refresh after a minute.</p>}
        <p>{c.hours ? `Every ${c.hours}h · Next sync ${new Date(c.nextSync).toISOString().slice(0,16).replace("T"," ")} UTC` : "Manual sync"}</p>
        {owner && <WorkspaceForm action={scheduleSync} label="Save sync schedule">
          <input type="hidden" name="connection" value={c.id}/>
          <label>Refresh product data<select name="interval" defaultValue={c.hours}>
            <option value="0">Manually</option>
            {[1,6,12,24].filter(hours=>hours>=minHours).map(hours=><option key={hours} value={hours}>Every {hours}h</option>)}
          </select></label>
        </WorkspaceForm>}
        {owner&&!c.busy&&<details><summary>Disconnect provider</summary><p>Removes the stored token and latest snapshot from CatalogOps only. Revoke app access in the provider separately.</p><WorkspaceForm action={disconnectProvider} label="Disconnect and remove cached data"><input type="hidden" name="connection" value={c.id}/></WorkspaceForm></details>}
      </>}
    </article>;})}</section>;
}
