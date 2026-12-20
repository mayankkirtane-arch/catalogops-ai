import { AuthBenefits } from "../ui/auth-benefits";
import { selectWorkspaceItem } from "./selection";
import type { Metadata } from "next";
import { WorkspaceSidebar, type WorkspaceNavGroup } from "./workspace-sidebar";
import { Icon } from "../ui/brand";
import Link from "next/link";
import { signedInWorkspace } from "./server";
import { cloudConfig } from "./config";
import { SignInForm, SignOutButton, WorkspaceForm } from "./forms";
import { acceptInvite, addIssue, changeMember, createAgency, createCloudClient, inviteTeammate, updateIssue } from "./actions";
import { PrioritySettings } from "./priority-settings";
import { MonitorPanel } from "./monitor-panel";
import { IntegrationPanel } from "./integration-panel";
import { WooPanel } from "./woo-panel";
import { providerSetup } from "./provider-api";
import { AgencyDashboard } from "./agency-dashboard";
import { ActivityInbox } from "./activity-inbox";
import type { ActivityFilter } from "./activity-data";

export const metadata: Metadata = { title: "Shared agency workspace | CatalogOps AI", robots: { index: false, follow: false } };

type TeamMember = { user_id: string; email: string; role: string };

function Assignee({ team, selected }: { team: TeamMember[]; selected?: string | null }) {
  return <label>Assignee<select name="assignee" defaultValue={selected ?? ""}>
    <option value="">Unassigned</option>
    {team.filter(({ role }) => role !== "viewer").map(({ user_id, email }) => <option value={user_id} key={user_id}>{email}</option>)}
  </select></label>;
}

export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ agency?: string; client?: string; google?: string; integration?: string; woo?: string; activity?: string; activityStatus?: string; issue?: string; attentionClient?: string; attentionAssignee?: string }> }) {
  const query = await searchParams;
  const config = cloudConfig();
  if (!config) return <main className="workspace">
    <header className="workspace-banner"><h1>Shared agency workspace</h1><p>Cloud workspaces are unavailable on this installation.</p></header>
    <section><Link href="/clients">Open browser-only client projects</Link></section>
  </main>;

  const session = await signedInWorkspace();
  if (!session) return <main className="signup-page">
    <AuthBenefits mode="signin"/>
    <section className="signup-card" aria-labelledby="signin-heading"><h2 id="signin-heading">Welcome back</h2><p className="auth-subtitle">Sign in to your shared workspace.</p>
      {query.google === "error" && <p role="alert">Google sign-in wasn’t completed. Try again.</p>}
      <SignInForm canEmail={Boolean(config.mail)} canGoogle={Boolean(config.google)} />
      <p>New to CatalogOps? <Link href="/signup">Create an account</Link></p>
      <Link href="/clients" className="auth-secondary-link">Use browser-only projects</Link>
    </section>
  </main>;

  const { user, data } = session;
  const agencies = await data.agencies();
  const agency = selectWorkspaceItem(agencies, query.agency);
  if (query.agency !== undefined && !agency) return <main className="workspace">
    <h1>Agency unavailable</h1><p>This agency could not be selected. Open your workspace to choose an available agency.</p>
    <Link href="/workspace">Choose an agency</Link>
  </main>;
  const role = agency?.role;
  const canWrite = role === "owner" || role === "editor";
  const activityFilter:ActivityFilter=["feed","store","catalog","review","issue","report"].includes(query.activity??"")?query.activity as ActivityFilter:"all";
  const unreadOnly=query.activityStatus==="unread";
  const [clients,team,plan,overview,activity,unreadActivity,feedFailures,unresolvedIssues] = agency ? await Promise.all([
    data.clients(agency.id),data.team(agency.id),session.plan(agency.id),
    Promise.all([session.reporting.dashboard(agency.id),session.reporting.schedule(agency.id),
      session.reporting.history(agency.id),session.reviews.queue(agency.id)]),
    session.activity.list(agency.id,activityFilter,unreadOnly),session.activity.unreadCount(agency.id),
    session.monitors.needsAttention(agency.id),
    data.unresolvedIssues(agency.id),
  ]) : [[], [], null, null, [], 0, [], []] satisfies [unknown[],unknown[],null,null,unknown[],number,unknown[],unknown[]];
  const pendingReviews = overview?.[3] ?? [];
  const attentionCount = feedFailures.length + pendingReviews.length + unresolvedIssues.length;
  const attentionClient = clients.find(client => client.id === query.attentionClient)?.id ?? "";
  const attentionAssignee = query.attentionAssignee === "me" || query.attentionAssignee === "unassigned"
    ? query.attentionAssignee : "";
  const matchesClient = (item: { client_id: string }) => !attentionClient || item.client_id === attentionClient;
  const visibleFailures = feedFailures.filter(matchesClient);
  const visibleReviews = pendingReviews.filter(matchesClient);
  const visibleIssues = unresolvedIssues.filter(issue => matchesClient(issue) && (
    !attentionAssignee || (attentionAssignee === "me" ? issue.assignee_id === user.id : issue.assignee_id === null)
  ));
  const selected = selectWorkspaceItem(clients, query.client);
  if (query.client !== undefined && !selected) return <main className="workspace">
    <h1>Client unavailable</h1><p>This client could not be selected for the current agency.</p>
    <Link href={`/workspace?agency=${agency?.id ?? ""}`}>Choose a client</Link>
  </main>;
  const [reports, issues, monitors, connections, prioritySettings, wooConnection, currentDraft] = agency && selected ? await Promise.all([
    data.reports(agency.id, selected.id), data.issues(agency.id, selected.id, typeof query.issue === "string" ? query.issue : undefined), session.monitors.list(agency.id,selected.id), session.integrations.list(agency.id,selected.id),
    role==="owner" ? session.priority.settings(agency.id,selected.id) : null,
    session.woo.list(agency.id,selected.id), session.catalog.latest(agency.id,selected.id),
  ]) : [[], [], [], [], null, undefined, null];

  const base = agency ? `/workspace?agency=${agency.id}${selected ? `&client=${selected.id}` : ""}` : "/workspace";
  const catalogUrl = agency && selected ? `/workspace/catalog?agency=${agency.id}&client=${selected.id}` : "";
  const navigation: WorkspaceNavGroup[] = [
    {label:"Workspace",links:[
      {label:"Overview",href:"#overview",icon:"report"},
      ...(agency ? [{label:"Needs attention",href:"#needs-attention",icon:"alert" as const,count:attentionCount},{label:"Activity inbox",href:"#activity",icon:"chat" as const,count:unreadActivity}] : []),
      {label:"Agencies & clients",href:"#organization",icon:"folder"},
    ]},
    ...(agency && selected ? [{label:"Client operations",links:[
      {label:"Product catalog",href:catalogUrl,icon:"folder" as const},
      {label:"Feed monitoring",href:"#monitoring",icon:"report" as const},
      {label:"Issues",href:"#issues",icon:"alert" as const},
      {label:"Fix jobs",href:catalogUrl+"#harness",icon:"compare" as const},
      {label:"Reports",href:"#reports",icon:"report" as const},
      {label:"Integrations",href:"#integrations",icon:"compare" as const},
      ...(role==="owner" ? [{label:"AI settings",href:"#ai",icon:"chat" as const}] : []),
    ]}] : []),
    {label:"Settings",links:[
      ...(agency ? [{label:"Team & access",href:"#team",icon:"lock" as const},{label:"Plan & usage",href:"#plan",icon:"report" as const}] : []),
      {label:"Join agency",href:"#join",icon:"folder"},
      {label:"Browser projects",href:"/clients",icon:"folder"},
    ]},
  ];
  return <main className="workspace app-workspace">
    <WorkspaceSidebar agency={agency?.name} client={selected?.name} home={base} groups={navigation} clients={agency ? clients.map(c=>({label:c.name,href:`/workspace?agency=${agency.id}&client=${c.id}`,selected:c.id===selected?.id})) : []}/>
    <div className="workspace-main">
    <header id="overview" className="workspace-banner app-banner">
      <div className="app-identity"><div><p className="app-breadcrumb">{agency?.name ?? "Your workspace"} <span>/</span> Overview</p><h1>Shared agency workspace</h1><p>{selected ? `Manage ${selected.name} and track agency operations.` : "Manage clients, catalog operations and your team."}</p></div><div className="workspace-account"><span className="account-avatar" aria-hidden="true">{(user.email||"U").charAt(0).toUpperCase()}</span><div><strong>{user.email}</strong><small>{role ?? "Member"}</small></div><SignOutButton/></div></div>
      {agency && selected && <div className="actions app-quick-actions"><Link className="button-link" href={catalogUrl}><Icon name="folder"/>Open catalog</Link>{canWrite && <Link className="outline-button button-link" href={`/agencies?cloudClient=${selected.id}`}><Icon name="upload"/>Run feed audit</Link>}<a href="#integrations">Manage connections <Icon name="arrow" size={16}/></a></div>}
    </header>
    {agency&&overview&&<AgencyDashboard agency={agency.id} overview={overview[0]} schedule={overview[1]} history={overview[2]} canWrite={canWrite} allowed={Boolean(plan?.limits.scheduled)}/>}
    {agency && <section id="needs-attention" className="workspace-card">
      <h2>Needs attention</h2>
      <form method="get" action="/workspace#needs-attention" className="activity-filters">
        <input type="hidden" name="agency" value={agency.id} />
        {selected && <input type="hidden" name="client" value={selected.id} />}
        {activityFilter !== "all" && <input type="hidden" name="activity" value={activityFilter} />}
        {unreadOnly && <input type="hidden" name="activityStatus" value="unread" />}
        <label>Client
          <select name="attentionClient" defaultValue={attentionClient}>
            <option value="">All clients</option>
            {clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select>
        </label>
        <label>Issue assignee
          <select name="attentionAssignee" defaultValue={attentionAssignee}>
            <option value="">All issues</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
          </select>
        </label>
        <button type="submit">Apply filters</button>
      </form>
      <h3>Feed failures · {visibleFailures.length}</h3>
      {visibleFailures.length ? <ul className="cloud-issues">
        {visibleFailures.map(feed => <li key={feed.id}>
          <Link href={`/workspace?agency=${agency.id}&client=${feed.client_id}#monitor-${feed.id}`}>
            <strong>{feed.name}</strong> · {feed.client_name}
          </Link>
          <p>{feed.error ?? "The latest feed check failed."}</p>
          <time dateTime={new Date(feed.completed_at).toISOString()}>
            Checked {new Date(feed.completed_at).toISOString().slice(0, 16).replace("T", " ")} UTC
          </time>
        </li>)}
      </ul> : <p>No feed failures for this view.</p>}
      <h3>Catalog reviews · {visibleReviews.length} pending</h3>
      {visibleReviews.length ? <ul className="cloud-issues">{visibleReviews.map(item=>
        <li key={item.client_id}>
          <Link href={`/workspace/catalog?agency=${agency.id}&client=${item.client_id}#review`}>
            {item.name} · Revision {item.revision}
          </Link>
          <p>Requested by {item.requester} · {new Date(item.requested_at).toISOString().slice(0,16).replace("T"," ")} UTC</p>
        </li>)}</ul> : <p>No pending reviews for this view.</p>}
      <h3>Unresolved issues · {visibleIssues.length}</h3>
      {visibleIssues.length ? <ul className="cloud-issues">
        {visibleIssues.map(issue => <li key={issue.id}>
          <Link href={`/workspace?agency=${agency.id}&client=${issue.client_id}&issue=${issue.id}#issue-${issue.id}`}>
            <strong>{issue.title}</strong> · {issue.client_name}
          </Link>
          <p>{issue.status === "in_progress" ? "In progress" : "Open"} · {issue.assignee ?? "Unassigned"}</p>
          {issue.feed_error && <p>{issue.feed_error}</p>}
          {issue.feed_offer_key && <Link href={`/workspace/catalog?agency=${agency.id}&client=${issue.client_id}&offerIssue=${issue.id}#fix-offer`}>Fix and verify</Link>}
        </li>)}
      </ul> : <p>No unresolved issues match these filters.</p>}
    </section>}
    {agency&&<ActivityInbox agency={agency.id} client={selected?.id} events={activity} unread={unreadActivity} filter={activityFilter} unreadOnly={unreadOnly}/>}
        {agency && selected && <>
          <section className="workspace-card"><h2>Product catalog</h2><p>Manage a persistent draft, edit products and track revisions.</p><Link className="button-link" href={`/workspace/catalog?agency=${agency.id}&client=${selected.id}`}>Open product catalog</Link></section>
          <MonitorPanel owner={role==="owner"} baseURL={config.baseURL} agency={agency.id} client={selected.id} monitors={monitors} canWrite={canWrite} canAdd={Boolean(plan&&plan.used.monitors<plan.limits.monitors)} minHours={plan?.limits.minHours??24}/>
          {prioritySettings && <PrioritySettings settings={prioritySettings} agency={agency.id} client={selected.id}/>}
          <IntegrationPanel minHours={plan?.limits.minHours??24} agency={agency.id} client={selected.id} connections={connections} owner={role==="owner"} canWrite={canWrite} canConnect={Boolean(plan&&plan.used.connections<plan.limits.connections)} status={query.integration} setup={{merchant:providerSetup("merchant",config.baseURL),shopify:providerSetup("shopify",config.baseURL)}}/>
          {query.woo&&<p role={query.woo==="connected"?"status":"alert"}>{query.woo==="connected"?"WooCommerce connected and synced.":"WooCommerce connection was not completed. Sign in and try again."}</p>}
          <WooPanel agency={agency.id} client={selected.id} connection={wooConnection} owner={role==="owner"} canWrite={canWrite}
            canConnect={Boolean(plan&&plan.used.connections<plan.limits.connections)} revision={currentDraft?.revision??0}
            configured={/^[a-f0-9]{64}$/i.test(process.env.INTEGRATION_ENCRYPTION_KEY?.trim()??"")}/>
          <section className="workspace-card" id="reports">
            <h2>{selected.name} reports</h2>
            {canWrite && <div className="actions">
              <Link className="button-link" href={`/agencies?cloudClient=${selected.id}`}>Run feed audit</Link>
              <Link href={`/compare?cloudClient=${selected.id}`}>Verify revisions</Link>
            </div>}
            {reports.length ? <ul className="cloud-reports">{reports.map((report) => <li key={report.id}>
              <div><strong>{report.kind === "revision" ? "Revision review" : "Feed audit"}</strong><p className="filename">{report.source}</p>
              <time dateTime={report.created_at}>{new Date(report.created_at).toISOString().slice(0, 10)}</time></div>
              <a href={`/workspace/api/reports?id=${report.id}`}>Download CSV</a>
            </li>)}</ul> : <p>No shared reports saved for this client.</p>}
          </section>
          <section className="workspace-card" id="issues">
            <h2>Issues to follow up</h2>
            {canWrite && <WorkspaceForm action={addIssue} label="Add issue">
              <input type="hidden" name="agency" value={agency.id} /><input type="hidden" name="client" value={selected.id} />
              <label>Issue title<input name="title" required maxLength={160} /></label><Assignee team={team} />
            </WorkspaceForm>}
            {issues.length ? <ul className="cloud-issues">{issues.map((issue) => <li key={issue.id} id={`issue-${issue.id}`}>
              <strong>{issue.title}</strong><p>{issue.status.replaceAll("_", " ")} · {team.find(({ user_id }) => user_id === issue.assignee_id)?.email ?? "Unassigned"}</p>
              {issue.resolution_report_id && <a href={`/workspace/api/reports?id=${issue.resolution_report_id}`}>Download resolution evidence</a>}
              {issue.feed_monitor_id && <>
                <p>{issue.feed_recovered_at === null ? issue.feed_error : issue.feed_offer_key ? "Automatically resolved after the offer passed this check." : "Automatically resolved after a successful feed check."}</p>
                <Link href={`#monitor-${issue.feed_monitor_id}`}>Open feed monitor</Link>
                {issue.feed_offer_key && issue.status !== "resolved" && <p><Link href={`/workspace/catalog?agency=${agency.id}&client=${selected.id}&offerIssue=${issue.id}#fix-offer`}>Fix and verify</Link></p>}
              </>}
              {canWrite && (!issue.feed_monitor_id || issue.status !== "resolved") && <WorkspaceForm action={updateIssue} label="Update issue">
                <input type="hidden" name="issue" value={issue.id} /><input type="hidden" name="agency" value={agency.id} /><input type="hidden" name="client" value={selected.id} />
                <Assignee team={team} selected={issue.assignee_id} />
                <label>Status<select name="status" defaultValue={issue.status}><option value="open">Open</option><option value="in_progress">In progress</option>{!issue.feed_monitor_id && <option value="resolved">Resolved</option>}</select></label>
                {!issue.feed_monitor_id && <label>Resolution evidence<select name="report" defaultValue={issue.resolution_report_id ?? ""}>
                  <option value="">Choose a revision review to resolve</option>
                  {reports.filter(({ kind }) => kind === "revision").map(({ id, source, created_at }) =>
                    <option key={id} value={id}>{source} · {new Date(created_at).toISOString().slice(0, 10)}</option>)}
                </select></label>}
              </WorkspaceForm>}
            </li>)}</ul> : <p>No issues added yet.</p>}
          </section>
        </>}
    <section id="organization" className="workspace-card organization-card">
      <h2>Manage agencies &amp; clients</h2>
      <div className="organization-grid"><div>
        <h3>Agencies</h3>
        <ul className="client-list">{agencies.map(({ id, name }) => <li key={id}>
          <Link href={`/workspace?agency=${id}`} aria-current={id === agency?.id ? "page" : undefined}>{name}</Link>
        </li>)}</ul>
        <WorkspaceForm action={createAgency} label="Create agency">
          <label>Agency name<input name="name" required maxLength={100} /></label>
        </WorkspaceForm>
        <h3 id="join">Join an agency</h3>
        <WorkspaceForm action={acceptInvite} label="Join agency">
          <label>Invitation code<input name="token" required maxLength={36} /></label>
        </WorkspaceForm>
        </div>{agency && <div>
          <h3>Clients</h3>
          <ul className="client-list">{clients.map(({ id, name }) => <li key={id}>
            <Link href={`/workspace?agency=${agency.id}&client=${id}`} aria-current={id === selected?.id ? "page" : undefined}>{name}</Link>
          </li>)}</ul>
          {canWrite && plan && plan.used.clients<plan.limits.clients && <WorkspaceForm action={createCloudClient} label="Add client">
            <input type="hidden" name="agency" value={agency.id} />
            <label>Client name<input name="name" required maxLength={100} /></label>
          </WorkspaceForm>}
        </div>}</div>
      </section>
        {plan&&<section className="workspace-card" id="plan"><h2>{plan.limits.name} plan</h2><p>{plan.source==="preview"?"Complimentary development preview — no subscription or charge.":plan.source==="free"?"Free workspace — no payment required.":"Subscription entitlement."}</p><div className="plan-usage">{(["clients","seats","monitors","connections","reports"] as const).map(key=><div key={key}><span>{key==="reports"?"Reports this month":key[0].toUpperCase()+key.slice(1)}</span><strong>{plan.used[key]} <small>/ {plan.limits[key]}</small></strong><progress aria-label={key+" usage"} max={Math.max(1,plan.limits[key])} value={Math.max(0,Math.min(plan.used[key],plan.limits[key]))}/></div>)}</div><Link href="/pricing">Compare plans</Link></section>}
        {agency && <section className="workspace-card">
          <h2 id="team">{agency.name} team</h2>
          <ul className="cloud-issues">{team.map(({ user_id, email, role: memberRole }) => <li key={user_id}>
            {email}{user_id===user.id && " (you)"} · {memberRole}
            {role === "owner" && memberRole !== "owner" && <WorkspaceForm action={changeMember} label="Update access">
              <input type="hidden" name="agency" value={agency.id} /><input type="hidden" name="user" value={user_id} />
              <label>Access for {email}<select name="role" defaultValue={memberRole}>
                <option value="editor">Editor</option><option value="viewer">Viewer</option><option value="remove">Remove access</option>
              </select></label>
            </WorkspaceForm>}
          </li>)}</ul>
          {role === "owner" && plan && plan.used.seats<plan.limits.seats && <WorkspaceForm action={inviteTeammate} label="Create invitation">
            <input type="hidden" name="agency" value={agency.id} />
            <label>Teammate email<input type="email" name="email" required maxLength={254} /></label>
            <label>Role<select name="role"><option value="editor">Editor · audits and issues</option><option value="viewer">Viewer · read only</option></select></label>
          </WorkspaceForm>}
        </section>}
    </div>
  </main>;
}
