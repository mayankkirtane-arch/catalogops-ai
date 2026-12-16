import { WorkspaceForm } from "./forms";
import { changePriorityModel } from "./actions";
import type { priorityModel } from "./priority-model";

export function PrioritySettings({settings,agency,client}:{
  settings:Awaited<ReturnType<ReturnType<typeof priorityModel>["settings"]>>; agency:string; client:string;
}) {
  const {available,value} = settings;
  const target = <><input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/></>;
  return <section id="ai" className="workspace-card">
    <h2>Feed priorities</h2>
    <p>{value ? `${value.model} · ${value.used} of ${value.daily_limit} requests today (UTC)` : "CatalogOps ranks issues by error count and warning count."}</p>
    {available ? <details>
      <summary>{value ? "Replace model or key" : "Use your own AI model"}</summary>
      <p>For this client, checks with multiple issue types send issue codes and counts to your provider. API charges may apply. The model ranks fixes. CatalogOps controls edits and uses its own ranking if the model is unavailable.</p>
      <WorkspaceForm action={changePriorityModel} label="Enable AI ranking">
        {target}<input type="hidden" name="intent" value="save"/>
        <label>Provider<select name="provider" defaultValue={String(value?.provider ?? "openai")}>
          <option value="openai">OpenAI · GPT</option><option value="google">Google · Gemini</option>
          <option value="anthropic">Anthropic · Claude</option><option value="xai">xAI · Grok</option>
        </select></label>
        <label>Model ID<input required name="model" maxLength={100} defaultValue={String(value?.model ?? "")}/></label>
        <label>Provider API key<input required name="secret" type="password" minLength={12} maxLength={512} autoComplete="new-password"/></label>
        <label>Daily request limit<input required name="limit" type="number" min={1} max={100} defaultValue={Number(value?.daily_limit ?? 5)}/></label>
      </WorkspaceForm>
    </details> : <p>Model connections require server encryption setup.</p>}
    {value && <WorkspaceForm action={changePriorityModel} label="Disable AI and remove key">
      {target}<input type="hidden" name="intent" value="remove"/>
    </WorkspaceForm>}
  </section>;
}
