import type { Metadata } from "next";
import Link from "next/link";
import { signedInWorkspace } from "./server";
import { cloudConfig } from "./config";
import { SignInForm, SignOutButton, WorkspaceForm } from "./forms";
import { acceptInvite, addIssue, changeMember, createAgency, createCloudClient, inviteTeammate, updateIssue } from "./actions";

export const metadata: Metadata = { title: "Shared agency workspace | CatalogOps AI", robots: { index: false, follow: false } };

type TeamMember = { user_id: string; email: string; role: string };

function Assignee({ team, selected }: { team: TeamMember[]; selected?: string | null }) {
  return <label>Assignee<select name="assignee" defaultValue={selected ?? ""}>
    <option value="">Unassigned</option>
    {team.filter(({ role }) => role !== "viewer").map(({ user_id, email }) => <option value={user_id} key={user_id}>{email}</option>)}
  </select></label>;
}

export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ agency?: string; client?: string; google?: string }> }) {
  const query = await searchParams;
  const config = cloudConfig();
  if (!config) return <main className="workspace">
    <header className="workspace-banner"><h1>Shared agency workspace</h1><p>Cloud workspaces are unavailable on this installation.</p></header>
    <section><Link href="/clients">Open browser-only client projects</Link></section>
  </main>;

  const session = await signedInWorkspace();
  if (!session) return <main className="prose workspace">
    <header className="workspace-banner"><h1>Sign in to your agency</h1><p>Use the work email associated with your agency or invitation.</p></header>
    <section>
      {query.google === "error" && <p role="alert">Google sign-in wasn’t completed. Try again.</p>}
      <SignInForm canEmail={Boolean(config.mail)} canGoogle={Boolean(config.google)} />
      <p>New to CatalogOps? <Link href="/signup">Create an account</Link></p>
    </section><Link href="/clients">Use browser-only projects</Link>
  </main>;

  const { user, data } = session;
  const agencies = await data.agencies();
  const agency = agencies.find(({ id }) => id === query.agency) ?? agencies[0];
  const role = agency?.role;
  const canWrite = role === "owner" || role === "editor";
  const [clients, team] = agency ? await Promise.all([data.clients(agency.id), data.team(agency.id)]) : [[], []];
  const selected = clients.find(({ id }) => id === query.client) ?? clients[0];
  const [reports, issues] = agency && selected ? await Promise.all([
    data.reports(agency.id, selected.id), data.issues(agency.id, selected.id),
  ]) : [[], []];

  return <main className="workspace">
    <header className="workspace-banner">
      <h1>Shared agency workspace</h1>
      <div className="actions"><p>{user.email}</p><SignOutButton /><Link href="/clients">Browser-only projects</Link></div>
    </header>
    <div className="client-workspace">
      <section className="workspace-card">
        <h2>Agencies</h2>
        <ul className="client-list">{agencies.map(({ id, name }) => <li key={id}>
          <Link href={`/workspace?agency=${id}`} aria-current={id === agency?.id ? "page" : undefined}>{name}</Link>
        </li>)}</ul>
        <WorkspaceForm action={createAgency} label="Create agency">
          <label>Agency name<input name="name" required maxLength={100} /></label>
        </WorkspaceForm>
        <WorkspaceForm action={acceptInvite} label="Join agency">
          <label>Invitation code<input name="token" required maxLength={36} /></label>
        </WorkspaceForm>
        {agency && <>
          <h2>Clients</h2>
          <ul className="client-list">{clients.map(({ id, name }) => <li key={id}>
            <Link href={`/workspace?agency=${agency.id}&client=${id}`} aria-current={id === selected?.id ? "page" : undefined}>{name}</Link>
          </li>)}</ul>
          {canWrite && <WorkspaceForm action={createCloudClient} label="Add client">
            <input type="hidden" name="agency" value={agency.id} />
            <label>Client name<input name="name" required maxLength={100} /></label>
          </WorkspaceForm>}
        </>}
      </section>
      <div>
        {agency && <section className="workspace-card">
          <h2>{agency.name} team</h2>
          <ul className="cloud-issues">{team.map(({ user_id, email, role: memberRole }) => <li key={user_id}>
            {email} · {memberRole}
            {role === "owner" && memberRole !== "owner" && <WorkspaceForm action={changeMember} label="Update access">
              <input type="hidden" name="agency" value={agency.id} /><input type="hidden" name="user" value={user_id} />
              <label>Access for {email}<select name="role" defaultValue={memberRole}>
                <option value="editor">Editor</option><option value="viewer">Viewer</option><option value="remove">Remove access</option>
              </select></label>
            </WorkspaceForm>}
          </li>)}</ul>
          {role === "owner" && <WorkspaceForm action={inviteTeammate} label="Create invitation">
            <input type="hidden" name="agency" value={agency.id} />
            <label>Teammate email<input type="email" name="email" required maxLength={254} /></label>
            <label>Role<select name="role"><option value="editor">Editor · audits and issues</option><option value="viewer">Viewer · read only</option></select></label>
          </WorkspaceForm>}
        </section>}
        {agency && selected && <>
          <section className="workspace-card">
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
          <section className="workspace-card">
            <h2>Issues to follow up</h2>
            {canWrite && <WorkspaceForm action={addIssue} label="Add issue">
              <input type="hidden" name="agency" value={agency.id} /><input type="hidden" name="client" value={selected.id} />
              <label>Issue title<input name="title" required maxLength={160} /></label><Assignee team={team} />
            </WorkspaceForm>}
            {issues.length ? <ul className="cloud-issues">{issues.map((issue) => <li key={issue.id}>
              <strong>{issue.title}</strong><p>{issue.status.replaceAll("_", " ")} · {team.find(({ user_id }) => user_id === issue.assignee_id)?.email ?? "Unassigned"}</p>
              {issue.resolution_report_id && <a href={`/workspace/api/reports?id=${issue.resolution_report_id}`}>Download resolution evidence</a>}
              {canWrite && <WorkspaceForm action={updateIssue} label="Update issue">
                <input type="hidden" name="issue" value={issue.id} /><input type="hidden" name="agency" value={agency.id} /><input type="hidden" name="client" value={selected.id} />
                <Assignee team={team} selected={issue.assignee_id} />
                <label>Status<select name="status" defaultValue={issue.status}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label>
                <label>Resolution evidence<select name="report" defaultValue={issue.resolution_report_id ?? ""}>
                  <option value="">Choose a revision review to resolve</option>
                  {reports.filter(({ kind }) => kind === "revision").map(({ id, source, created_at }) =>
                    <option key={id} value={id}>{source} · {new Date(created_at).toISOString().slice(0, 10)}</option>)}
                </select></label>
              </WorkspaceForm>}
            </li>)}</ul> : <p>No issues added yet.</p>}
          </section>
        </>}
      </div>
    </div>
  </main>;
}
