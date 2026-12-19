import { clientInventoryEnabled } from "../provider-api";
import { WorkspaceForm } from "../forms";
import { actOnInventory } from "../inventory-actions";
import { InventoryLookup } from "./inventory-lookup";
import type { signedInWorkspace } from "../server";

export async function InventoryPanel({session,agency,client,owner}:{
  session:NonNullable<Awaited<ReturnType<typeof signedInWorkspace>>>;agency:string;client:string;owner:boolean;
}) {
  const rows=await session.inventory.list(agency,client);
  function fields(id:string,intent:string) {
    return <><input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/>
      <input type="hidden" name="id" value={id}/><input type="hidden" name="intent" value={intent}/></>;
  }
  return <section className="workspace-card" id="inventory-publish">
    <h2>Shopify inventory publishing</h2>
    <p>Authorized stores only. Draft products, tracked inventory and active locations are required. Each proposal changes one location by at most 100 units and expires after one hour.</p>
    {owner && ((clientInventoryEnabled() || process.env.CATALOGOPS_SHOPIFY_INVENTORY_SHOP)
      ? <InventoryLookup agency={agency} client={client}/>
      : <p>Inventory publishing is disabled until the platform operator configures the pilot shop and reconnects with inventory permission.</p>)}
    {rows.map(p=><article className="monitor-card" key={p.id}>
      <h3>{p.location_name} · {p.status}</h3>
      <p>{p.pilot_test?"Pilot test · ":""}{p.variant_id} · {p.before_qty} → {p.after_qty} available</p>
      <p>Requested {new Date(p.created_at).toISOString()} · {p.operation}</p>
      {p.status==="pending" && <WorkspaceForm action={actOnInventory} label="Approve inventory change">{fields(p.id,"approve")}</WorkspaceForm>}
      {owner && ["pending","approved","conflict"].includes(p.status) &&
        <WorkspaceForm action={actOnInventory} label="Cancel proposal">{fields(p.id,"cancel")}</WorkspaceForm>}
      {owner && (p.status==="approved" || p.status==="verified") &&
        <WorkspaceForm action={actOnInventory} label={p.status==="approved"?"Publish inventory":"Restore previous quantity"}>
          {fields(p.id,p.status==="approved"?"publish":"restore")}
          <label><input name="confirm" type="checkbox" value="yes" required/> Confirm this exact location and quantity change.</label>
        </WorkspaceForm>}
      {owner && ["uncertain","publishing","restoring"].includes(p.status) &&
        <WorkspaceForm action={actOnInventory} label="Check live quantity">{fields(p.id,"verify")}</WorkspaceForm>}
    </article>)}
    <p>A different owner or editor must approve. Restoring is blocked if the live quantity has changed.</p>
  </section>;
}
