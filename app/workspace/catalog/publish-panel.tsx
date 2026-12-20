import { revalidatePath } from "next/cache";
import { WorkspaceForm } from "../forms";
import { signedInWorkspace } from "../server";

const feedback={
  verified:"Verified the change on the provider. Sync the catalog to refresh your snapshot.",
  blocked:"Publication blocked. Refresh the page and check approval, access and pending changes.",
  refresh:"Sync the provider to refresh access before continuing.",
  permission:"Shopify product write permission is missing. Authorize the pilot shop for publishing.",
  draftRequired:"No change sent. This pilot can only edit or restore titles and prices on Shopify products with Draft status.",
  conflict:"The live value changed. Sync and review a fresh draft before publishing.",
  unavailable:"Could not check the live product. Confirm its identity, permissions and data source.",
  unconfirmed:"The result is uncertain. Check the live value again before taking further action.",
};

async function publish(_state:{message:string}, form:FormData) {
  "use server";
  const [agency,client,connection,intent,proof]=["agency","client","connection","intent","proof"].map(k=>String(form.get(k)??""));
  const session=await signedInWorkspace();
  if (!session || ![agency,client,connection].every(v=>/^[0-9a-f-]{36}$/i.test(v)) ||
    (intent!=="publish" && intent!=="verify" && intent!=="rollback") || proof.length>64 ||
    (intent!=="verify" && form.get("confirm")!=="yes")) return {error:true,message:feedback.blocked};
  try {
    const result=await session.publishing.run(agency,client,connection,intent,proof);
    revalidatePath("/workspace/catalog");
    return {message:feedback[result],error:result!=="verified"};
  } catch {
    return {message:"Refresh publication history and check the provider before retrying.",error:true};
  }
}

async function setAutomation(_state:{message:string}, form:FormData) {
  "use server";
  const [agency,client,connection]=["agency","client","connection"].map(k=>String(form.get(k)??""));
  const on=form.get("enabled")==="yes";
  if (![agency,client,connection].every(v=>/^[0-9a-f-]{36}$/i.test(v)) ||
    (on && form.get("confirm")!=="yes")) return {error:true,message:"Confirm the automation permissions first."};
  const session=await signedInWorkspace();
  if (!session || !await session.publishing.setAutomation(agency,client,connection,on).catch(()=>false))
    return {error:true,message:"Could not update automation. Check owner access and the approved change."};
  revalidatePath("/workspace/catalog");
  return {message:on?"Automatic publishing enabled for this connection.":"Automatic publishing disabled."};
}

export async function PublishPanel({session,agency,client}:{
  session:NonNullable<Awaited<ReturnType<typeof signedInWorkspace>>>; agency:string; client:string;
}) {
  const data=await session.publishing.view(agency,client);
  if (!data) return null;
  function fields(connection:string,intent:string,proof:string) {
    return Object.entries({agency,client,connection,intent,proof}).map(([k,v])=>
      <input key={k} type="hidden" name={k} value={v}/>);
  }
  return <section className="workspace-card" id="publish">
    <h2>Publish an approved product change</h2>
    <p>Owner access only. Start with a complete provider snapshot, edit one title or Shopify variant price (up to 5%) and have a teammate approve the latest revision. Shopify products must be in Draft status with a single variant, including when restoring a change. Inventory changes require a separate workflow.</p>
    <h3>Automatic publishing</h3>
    <p>Owners can opt in per connection. Only the same eligible, independently approved changes shown below
      can be published automatically. Live values and permissions are checked again before writing.</p>
    {data.policies.map(policy=><WorkspaceForm key={policy.connection} action={setAutomation} label="Disable automatic publishing">
      <input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/>
      <input type="hidden" name="connection" value={policy.connection}/>
      <p>Enabled for {policy.target}</p>
    </WorkspaceForm>)}
    {data.proposals.filter(p=>!data.policies.some(policy=>policy.connection===p.connection)).map(p=>
      <WorkspaceForm key={p.connection} action={setAutomation} label="Enable automatic publishing">
        <input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/>
        <input type="hidden" name="connection" value={p.connection}/><input type="hidden" name="enabled" value="yes"/>
        <label><input type="checkbox" name="confirm" value="yes" required/> Authorize future eligible,
          independently approved changes for {p.target}.</label>
      </WorkspaceForm>)}
    {data.proposals.length===0 && <p>No eligible change. Sync the provider after each release.</p>}
    {data.proposals.map(p=><article className="monitor-card" key={p.connection}>
      <h3>{p.target} · Revision {p.revision}</h3>
      <p>{p.change.item}</p>
      <p>Current snapshot · {p.change.before} {p.change.currency}</p>
      <p>Approved {p.change.field??"title"} · <strong>{p.change.after} {p.change.currency}</strong></p>
      {p.provider==="merchant" && <p>API source {p.change.source}. Google reports the processed title. Confirm the original input matches it and no feed rule overrides it. Restoration uses this displayed value.</p>}
      <WorkspaceForm action={publish} label="Publish change">
        {fields(p.connection,"publish",p.digest)}
        <label><input type="checkbox" name="confirm" value="yes" required/> I checked the source and authorize this live change.</label>
      </WorkspaceForm>
    </article>)}
    {data.entries.length>0 && <><h3>Publication history</h3>
      <ul className="cloud-issues">{data.entries.map(e=><li key={e.id}>
        <strong>{e.rollback_of?"Restore":"Publish"} · {e.target} · Revision {e.revision}</strong>
        <p>{e.item} · {e.change_field} · {e.before_title} → {e.after_title} {e.currency}</p>
        <p>Requested {new Date(e.created_at).toISOString()} · {e.verified_at?
          "Verified "+new Date(e.verified_at).toISOString():"Unconfirmed. Check the provider before any further change."}</p>
        {e.active && !e.verified_at && <WorkspaceForm action={publish} label="Check live title again">
          {fields(e.connection_id,"verify",e.id)}
        </WorkspaceForm>}
        {e.active && !!e.verified_at && !e.rollback_of && <WorkspaceForm action={publish} label="Restore previous value">
          {fields(e.connection_id,"rollback",e.id)}
          <label><input type="checkbox" name="confirm" value="yes" required/> Restore “{e.before_title}” if the published value is still live.</label>
        </WorkspaceForm>}
      </li>)}</ul></>}
  </section>;
}
