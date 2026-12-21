import Link from "next/link";
import { WorkspaceForm } from "./forms";
import { configureAgencyReport,runAgencyReportNow,toggleAgencyReport } from "./actions";
import type { reportingData } from "./reporting";

type Reporting=ReturnType<typeof reportingData>;
const date=(value:number|string|null)=>value===null?"Not yet":new Date(value).toISOString().replace("T"," ").slice(0,16)+" UTC";

export function AgencyDashboard({agency,overview,schedule,history,canWrite,allowed}:{agency:string;overview:Awaited<ReturnType<Reporting["dashboard"]>>;schedule:Awaited<ReturnType<Reporting["schedule"]>>;history:Awaited<ReturnType<Reporting["history"]>>;canWrite:boolean;allowed:boolean}){
  const s=overview.summary;
  const busy=Boolean(schedule?.busy);
  return <section className="workspace-card agency-dashboard">
    <h2>Catalog operations</h2><p className="muted">Live activity across your shared client workspace.</p>
    {s.clients>s.included&&<p role="alert">Showing first {s.included} of {s.clients} clients. All counts except total clients cover included clients only.</p>}
    <div className="correction-metrics">
      <div><span>Clients</span><strong>{s.clients}</strong></div><div><span>Open / in progress</span><strong>{s.openIssues+s.inProgress}</strong></div><div><span>Active feeds</span><strong>{s.activeFeeds}</strong></div><div><span>Saved audits / reviews</span><strong>{s.reports}</strong></div>
    </div>
    <div className="dashboard-charts">
      <div className="dashboard-chart"><h3>Feed monitoring</h3>
        <div className="chart-total"><strong>{s.activeFeeds}</strong><span>active feeds</span></div>
        {[{label:"Latest check failed",value:s.failedFeeds,color:"danger"},{label:"Awaiting first check",value:s.uncheckedFeeds,color:"warning"}].map(metric=><div className="chart-metric" key={metric.label}><div><span>{metric.label}</span><strong>{metric.value}</strong></div><progress aria-label={metric.label} className={metric.color} value={Math.min(metric.value,s.activeFeeds)} max={Math.max(1,s.activeFeeds)}/></div>)}
        <p className="muted">{s.pausedFeeds} paused feeds</p>
      </div>
      <div className="dashboard-chart"><h3>Connected accounts</h3>
        <div className="chart-total"><strong>{s.connections}</strong><span>connections</span></div>
        {[{label:"Synced at least once",value:s.syncedConnections,color:"success"},{label:"Last sync failed",value:s.failedConnections,color:"danger"}].map(metric=><div className="chart-metric" key={metric.label}><div><span>{metric.label}</span><strong>{metric.value}</strong></div><progress aria-label={metric.label} className={metric.color} value={Math.min(metric.value,s.connections)} max={Math.max(1,s.connections)}/></div>)}
      </div>
    </div>
    <h3 className="dashboard-table-title">Client performance</h3>
    {overview.rows.length?<div className="table-scroll"><table><thead><tr><th>Client</th><th>Outstanding issues</th><th>Feeds</th><th>Connections</th><th>Reports</th><th>Latest feed check</th></tr></thead><tbody>{overview.rows.map(r=><tr key={r.id}><td><Link href={`/workspace?agency=${agency}&client=${r.id}`}>{r.name}</Link></td><td>{r.open_issues+r.in_progress}</td><td>{r.active_feeds} active{r.failed_feeds>0&&` · ${r.failed_feeds} failed`}{r.unchecked_feeds>0&&` · ${r.unchecked_feeds} unchecked`}</td><td>{r.connections}{r.failed_connections>0&&` · ${r.failed_connections} failed`}</td><td>{r.reports}</td><td>{date(r.latest_check)}</td></tr>)}</tbody></table></div>:<p>Add a client to start tracking activity.</p>}
    <div className="correction-block"><h3>Scheduled agency reports</h3><p>Generate a daily or weekly operational snapshot. Reports are stored here for team download; email delivery is not configured.</p>
      {schedule?<p>{schedule.enabled?"Active":"Paused"} · Every {schedule.interval_hours===24?"day":"week"}{Boolean(schedule.enabled)&&` · Next due: ${date(schedule.next_run)}`}{busy&&" · Generating"}</p>:<p>No schedule configured.</p>}
      {!allowed&&<p>Scheduled reports are available on paid plans. <Link href="/pricing">Compare plans</Link>.</p>}
      {canWrite&&allowed&&!busy&&<><WorkspaceForm action={configureAgencyReport} label="Save report schedule"><input type="hidden" name="agency" value={agency}/><label>Frequency<select name="interval" defaultValue={schedule?.interval_hours??168}><option value={24}>Daily</option><option value={168}>Weekly</option></select></label></WorkspaceForm>{schedule&&<div className="actions"><WorkspaceForm action={toggleAgencyReport} label={schedule.enabled?"Pause reports":"Resume reports"}><input type="hidden" name="agency" value={agency}/><input type="hidden" name="enabled" value={schedule.enabled?"0":"1"}/></WorkspaceForm>{Boolean(schedule.enabled)&&<WorkspaceForm action={runAgencyReportNow} label="Generate report now"><input type="hidden" name="agency" value={agency}/></WorkspaceForm>}</div>}</>}
      <h4>Report history</h4>{history.length?<ul className="cloud-issues">{history.map(r=><li key={r.id}><strong>{date(r.completedAt)}</strong><p>{r.summary.included} clients · {r.summary.openIssues+r.summary.inProgress} outstanding issues · {r.summary.activeFeeds} active feeds</p><a href={`/api/agency-reports/download?id=${r.id}`}>Download report CSV</a></li>)}</ul>:<p>No scheduled reports generated yet.</p>}
    </div>
  </section>;
}
