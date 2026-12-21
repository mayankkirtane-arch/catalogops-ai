import Link from "next/link";
import { WorkspaceForm } from "./forms";
import { authorizeWoo,syncWoo,disconnectWoo,importWoo } from "./woo-actions";
import type { wooData } from "./woo-data";
type Connection=Awaited<ReturnType<ReturnType<typeof wooData>["list"]>>;

export function WooPanel({agency,client,connection,owner,canWrite,canConnect,revision,configured}:{
  agency:string;client:string;connection:Connection;owner:boolean;canWrite:boolean;canConnect:boolean;revision:number;configured:boolean;
}){
  return <article className="monitor-card">
    <div className="provider-heading"><h3>WooCommerce</h3><span className="outcome">{connection?"Connected":configured?"Ready to connect":"Setup required"}</span></div>
    <p>Connect your store and approve read-only access in WooCommerce. CatalogOps imports products and variations for review.</p>
    {(process.env.VERCEL_ENV==="preview" || process.env.NODE_ENV==="development")&&<p><Link href={`/workspace/woo-sandbox?agency=${encodeURIComponent(agency)}&client=${encodeURIComponent(client)}`}>Open WooCommerce demo</Link> · Synthetic preview only</p>}
    {!connection&&owner&&configured&&canConnect&&<WorkspaceForm action={authorizeWoo} label="Connect WooCommerce">
      <input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/>
      <label>Store HTTPS address<input name="origin" type="url" required placeholder="https://store.example.com" maxLength={253}/></label>
      <label>Store currency (ISO code)<input name="currency" required minLength={3} maxLength={3} placeholder="INR"/></label>
      <small>You’ll be redirected to your WooCommerce admin to approve read-only access.</small>
    </WorkspaceForm>}
    {!configured&&!connection&&<p>Platform operator: configure INTEGRATION_ENCRYPTION_KEY before connecting.</p>}
    {!connection&&owner&&!canConnect&&<p>Connection limit reached.</p>}
    {connection&&<>
      <p><strong>{connection.origin}</strong> · {connection.rows_count} rows · {connection.currency}</p>
      {connection.last_sync&&<p>Last sync {new Date(connection.last_sync).toISOString().slice(0,16).replace("T"," ")} UTC</p>}
      {connection.last_error&&<p role="alert">{connection.last_error}</p>}
      {owner&&<WorkspaceForm action={syncWoo} label="Sync WooCommerce now"><input type="hidden" name="connection" value={connection.id}/></WorkspaceForm>}
      {canWrite&&connection.last_sync&&!connection.last_error&&connection.rows_count>0&&<WorkspaceForm action={importWoo} label="Import into catalog draft">
        <input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/>
        <input type="hidden" name="connection" value={connection.id}/><input type="hidden" name="sync" value={connection.last_sync}/>
        <input type="hidden" name="revision" value={revision}/>
        <label><input type="checkbox" name="confirm" value="yes" required/> Import this snapshot{revision>0?" and replace the current draft":""}.</label>
      </WorkspaceForm>}
      {owner&&<details><summary>Disconnect WooCommerce</summary><p>Remove the stored connection and snapshot. Revoke its API key separately in WooCommerce.</p>
        <WorkspaceForm action={disconnectWoo} label="Disconnect and remove snapshot"><input type="hidden" name="connection" value={connection.id}/></WorkspaceForm>
      </details>}
    </>}
  </article>;
}
