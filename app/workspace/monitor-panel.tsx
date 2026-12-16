import { guidance } from "../audit";
import { OutputPanel } from "./output-panel";
import { WorkspaceForm } from "./forms";
import { createMonitor, runMonitorNow, toggleMonitor } from "./actions";
import type { monitorData } from "./monitor-data";

type Monitors = Awaited<ReturnType<ReturnType<typeof monitorData>["list"]>>;

export function MonitorPanel({agency,client,monitors,canWrite,canAdd,minHours,owner,baseURL}:{owner:boolean;baseURL:string;agency:string;client:string;monitors:Monitors;canWrite:boolean;canAdd:boolean;minHours:number}) {
  return <section className="workspace-card" id="monitoring">
    <h2>Automated feed monitoring</h2>
    <p>Track public CSV feeds, detect new issues and compare matched offers across checks.</p>
    {canWrite&&!canAdd&&<p>Feed monitoring limit reached or unavailable on your plan.</p>}
    {canWrite && canAdd && <WorkspaceForm action={createMonitor} label="Connect feed">
      <input type="hidden" name="agency" value={agency}/><input type="hidden" name="client" value={client}/>
      <label>Feed name<input name="name" placeholder="Google Shopping feed" required maxLength={100}/></label>
      <label>HTTPS feed URL<input name="url" type="url" required maxLength={2048} placeholder="https://store.example/feed.csv" autoComplete="off"/></label>
      <label>Check frequency<select name="interval" defaultValue="24">{minHours<=1&&<option value="1">Hourly</option>}{minHours<=6&&<option value="6">Every 6 hours</option>}{minHours<=12&&<option value="12">Every 12 hours</option>}<option value="24">Daily</option></select></label>
    </WorkspaceForm>}
    {!monitors.length && <p>No feeds connected yet.</p>}
    {monitors.map(m=>{
      const latest=m.runs[0]; const latestSuccess=m.runs.find(r=>r.status==="success" && "health" in r.result);
      const s=latestSuccess?.result;
      return <article key={m.id} id={`monitor-${m.id}`} className="monitor-card">
        <h3>{m.name} · {m.enabled ? "Active" : "Paused"}</h3>
        <p className="muted">Every {m.interval_hours}h {Boolean(m.enabled) && `· Next due ${new Date(m.next_run).toISOString().replace("T"," ").slice(0,16)} UTC`}</p>
        {latest?.status==="failed" && <p role="alert">Last check failed. {"error" in latest.result && latest.result.error}</p>}
        {s && "health" in s && <>
          <div className="monitor-metrics"><strong>{s.health}% clean variants</strong><span>{s.variants} variants</span><span>{s.errors} errors</span><span>{s.warnings} warnings</span></div>
          {s.introduced>0 && <p role="alert">{s.introduced} newly detected issues in matched or added offers.</p>}
          <p>{s.baseline ? "First successful snapshot" : `${s.added} added · ${s.removed} removed · ${s.changed} changed · ${s.cleared} issues cleared`}{s.unmatched>0 && ` · ${s.unmatched} unmatched variants`}</p>
          {latest?.status==="success" && s.priorities && <details>
            <summary>Recommended fixes · {s.priorities.source}</summary>
            <ol>{s.priorities.codes.map(code=><li key={code}><strong>{guidance[code][0]}</strong> · {guidance[code][1]}</li>)}</ol>
          </details>}
          {!!s.findings.length && <details><summary>Latest issue evidence</summary><ul>{s.findings.map((f,i)=><li key={i}>Row {f.row} · {f.severity} · {f.message} {f.value && `(${f.value})`}</li>)}</ul></details>}
        </>}
        {!latest && <p>Waiting for the first check.</p>}
        <OutputPanel monitor={m} owner={owner} baseURL={baseURL}/>
        {canWrite && <div className="actions">
          {!!m.enabled && <WorkspaceForm action={runMonitorNow} label="Run check now"><input type="hidden" name="monitor" value={m.id}/></WorkspaceForm>}
          <WorkspaceForm action={toggleMonitor} label={m.enabled ? "Pause" : "Resume"}><input type="hidden" name="monitor" value={m.id}/><input type="hidden" name="enabled" value={m.enabled?"0":"1"}/></WorkspaceForm>
        </div>}
        {!!m.runs.length && <details><summary>Check history ({m.runs.length})</summary><ul>{m.runs.map(r=><li key={r.id}>{new Date(r.completed_at).toISOString().replace("T"," ").slice(0,16)} UTC · {r.status}{"health" in r.result && ` · ${r.result.health}% clean · ${r.result.errors} errors · ${r.result.warnings} warnings · ${r.result.introduced} new issues${r.result.output ? " · Output: "+r.result.output.message : ""}`}</li>)}</ul></details>}
      </article>;
    })}
  </section>;
}
