import { WorkspaceForm } from "./forms";
import { configureOutput, outputPassword, rollbackOutput } from "./actions";
import type { monitorData } from "./monitor-data";

type Monitor = Awaited<ReturnType<ReturnType<typeof monitorData>["list"]>>[number];

export function OutputPanel({monitor,owner,baseURL}:{monitor:Monitor;owner:boolean;baseURL:string}) {
  const url = `/api/feeds/output?id=${monitor.id}`;
  const hidden = <input type="hidden" name="monitor" value={monitor.id}/>;
  const latest = monitor.runs[0]?.result;
  const evidence = latest && "output" in latest ? latest.output : undefined;
  return <section>
    <h4>Automatic feed cleanup · {monitor.edit_limit ? "On" : "Off"}</h4>
    {owner && <details>
      <summary>Cleanup settings</summary>
      <p>Each check creates a separate CSV up to 512 KiB. Standard cleanup formats prices, currencies and stock labels. Your store and source file stay unchanged.</p>
      <p>Any remaining error or excess edits stop delivery. Changing the limit clears the current file until the next check. Turning cleanup off also revokes access.</p>
      <WorkspaceForm action={configureOutput} label="Save cleanup settings">
        {hidden}
        <label><input type="checkbox" name="shopify" value="yes" defaultChecked={!!monitor.shopify_mode}/> Automatically match prices and availability to this client’s Shopify store</label>
        <p>Use only for standard Google feeds in the shop currency. Include shopify_variant_id, price with currency and availability. Each row must match one active variant. Price changes over 5%, overselling and uncertain matches stop delivery.</p>
        <p>Keep Shopify synced at least every 6 hours. A changed snapshot requires a new feed check. Corrections also affect password-protected downloads.</p>
        <label>Maximum cell edits per check<select name="limit" defaultValue={monitor.edit_limit ?? 0}>
          <option value="0">Off</option>
          {[10,100,1000].map(limit=><option key={limit} value={limit}>{limit} edits</option>)}
        </select></label>
      </WorkspaceForm>
    </details>}
    {!!monitor.edit_limit && <>
      {!!monitor.shopify_mode && <p>Shopify price and availability checks are on.</p>}
      {owner && !!monitor.rollback_at && <details>
        <summary>Undo Shopify corrections</summary>
        <WorkspaceForm action={rollbackOutput} label="Restore checked feed">
          {hidden}<input type="hidden" name="checkedAt" value={monitor.rollback_at}/>
          <label><input type="checkbox" name="confirm" value="yes" required/> Restore the formatting-only CSV from this check and turn off Shopify corrections. Channels that fetched an earlier file must fetch it again.</label>
        </WorkspaceForm>
      </details>}
      <p>{monitor.edit_limit} edits allowed · {monitor.output_detail ?? "Waiting for the next check."}</p>
      {monitor.ready && monitor.enabled ? <a href={url}>Download checked CSV</a> : <p>Delivery on hold</p>}
      {!!monitor.output_detail && !!evidence?.edits.length && <details><summary>See up to 10 changes</summary>
        <ul>{evidence.edits.map(edit=><li key={edit.row+edit.field}>Row {edit.row} · {edit.field} · {edit.before} → {edit.after}</li>)}</ul>
      </details>}
      {owner && <details>
        <summary>Scheduled delivery · {monitor.shared ? "Password enabled" : "Private"}</summary>
        {baseURL.startsWith("https://") ? <>
          <p>For a channel that fetches CSV files over HTTPS with Basic authentication, enter this URL and the username catalogops. Anyone with the password can fetch the full file.</p>
          <code style={{overflowWrap:"anywhere"}}>{baseURL+url}</code>
          <WorkspaceForm action={outputPassword} label={monitor.shared ? "Replace password" : "Create feed password"} codeLabel="Feed password">
            {hidden}<input type="hidden" name="intent" value="create"/>
          </WorkspaceForm>
        </> : <p>External delivery requires a public HTTPS installation. Local downloads are available to team members.</p>}
        {!!monitor.shared && <WorkspaceForm action={outputPassword} label="Revoke feed password">
          {hidden}<input type="hidden" name="intent" value="revoke"/>
        </WorkspaceForm>}
      </details>}
    </>}
  </section>;
}
