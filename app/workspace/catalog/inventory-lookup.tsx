"use client";
import { useActionState } from "react";
import { WorkspaceForm } from "../forms";
import { inspectInventory, proposeInventory } from "../inventory-actions";

export function InventoryLookup({agency,client}:{agency:string;client:string}) {
  const [result,lookup,pending]=useActionState(inspectInventory,{message:"",variant:"",locations:[],pilotEligible:false});
  const hidden=<><input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/></>;
  return <>
    <form action={lookup} className="cloud-form">{hidden}
      <label>Shopify variant ID<input name="variant" placeholder="gid://shopify/ProductVariant/123" required/></label>
      <button disabled={pending}>{pending?"Checking…":"Find inventory locations"}</button>
    </form>
    {result.message && <p role="status">{result.message}</p>}
    {result.locations.map(l=><article className="monitor-card" key={l.id}>
      <h3>{l.name}</h3><p>{result.variant} · {l.quantity} available</p>
      <WorkspaceForm action={proposeInventory} label="Submit inventory proposal">{hidden}
        <input type="hidden" name="variant" value={result.variant}/>
        <input type="hidden" name="location" value={l.id}/>
        <input type="hidden" name="before" value={l.quantity}/>
        <label>New available quantity<input name="after" type="number" min="0" max="1000000" step="1" required/></label>
        <label><input name="confirm" type="checkbox" value="yes" required/> I have authoritative inventory data for this location.</label>
      </WorkspaceForm>
      {result.pilotEligible && <WorkspaceForm action={proposeInventory} label="Submit 0 → 1 → 0 pilot test">
        {hidden}
        <input type="hidden" name="mode" value="pilot"/>
        <input type="hidden" name="variant" value={result.variant}/>
        <input type="hidden" name="location" value={l.id}/>
        <input type="hidden" name="before" value="0"/>
        <input type="hidden" name="after" value="1"/>
        <p>Pilot test only. A teammate must approve before publishing. Restore to 0 after verification.</p>
        <label><input name="confirm" type="checkbox" value="yes" required/> I authorize a temporary test of 1 available unit for this draft at this location.</label>
      </WorkspaceForm>}
    </article>)}
  </>;
}
