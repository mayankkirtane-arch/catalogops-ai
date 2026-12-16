import Link from "next/link";
import type { ReleaseResult, VerificationSummary } from "../release-data";
import type { signedInWorkspace } from "../server";
import { WorkspaceForm } from "../forms";
import { recordRelease, verifyRelease } from "./actions";

const utc = (time: number) => new Date(time).toISOString().slice(0,16).replace("T"," ") + " UTC";

export async function ReleasePanel({ session, agency, client, canWrite }: {
  session: NonNullable<Awaited<ReturnType<typeof signedInWorkspace>>>;
  agency: string;
  client: string;
  canWrite: boolean;
}) {
  const [[approved, previous], releases, monitors] = await Promise.all([
    session.releases.approvals(agency,client), session.releases.history(agency,client),
    session.releases.monitors(agency,client),
  ]);
  const available = monitors.filter(monitor => !releases.some(release =>
    release.monitor_id === monitor.id && release.revision === approved));
  const approvedUrl = (revision: number) => `/api/catalog/approved?${new URLSearchParams({agency,client,revision:String(revision)})}`;
  const workspaceUrl = `/workspace?agency=${agency}&client=${client}`;
  const target = <><input type="hidden" name="agency" value={agency} /><input type="hidden" name="client" value={client} /></>;
  return <section className="workspace-card" id="release">
    <h2>Release and verify</h2>
    {!approved ? <p>Approve a catalog revision in <a href="#review">Catalog review</a> before exporting it for release.</p> : <>
      <div className="actions">
        <a href={approvedUrl(approved)}>Download approved revision {approved} CSV</a>
        {previous && <a href={approvedUrl(previous)}>Download previous approved revision {previous} CSV</a>}
      </div>
      {canWrite && <p>Upload the approved CSV through your usual publishing workflow. Then record the release and check the URL your monitor reads.</p>}
      {canWrite && available.length > 0 && <WorkspaceForm action={recordRelease} label="Record publication">
        {target}<input type="hidden" name="approvedRevision" value={approved} />
        <label>Feed monitor<select name="monitor" required>
          <option value="">Choose the published feed</option>
          {available.map(monitor => <option key={monitor.id} value={monitor.id}>{monitor.name}</option>)}
        </select></label>
        <label><input type="checkbox" name="confirmPublished" value="yes" required /> I published this approved CSV to the selected feed.</label>
      </WorkspaceForm>}
      {canWrite && !monitors.length && <p><Link href={`${workspaceUrl}#monitoring`}>Connect or resume a feed monitor</Link> to verify your release.</p>}
    </>}
    {releases.length > 0 && <>
      <h3>Recent releases</h3>
      <ul className="cloud-issues">{releases.map(release => {
        const summary = release.check_summary ? JSON.parse(release.check_summary) as VerificationSummary : null;
        const results = release.check_results ? JSON.parse(release.check_results) as ReleaseResult[] : [];
        const cleared = results.filter(result => result.outcome === "cleared").length;
        return <li key={release.id}>
          <strong>Revision {release.revision} · {release.monitor_name}</strong>
          <p>Recorded {utc(release.recorded_at)}{release.recorder && ` by ${release.recorder}`} · {release.tracked_count} tracked issues</p>
          {release.checked_at && summary ? <div>
            <p>Checked {utc(release.checked_at)}</p>
            {"error" in summary ? <p role="status">Verification failed. {summary.error}</p>
              : <p>{summary.variants} variants · {summary.errors} errors · {summary.warnings} warnings</p>}
            {release.check_status === "success" && <p>{cleared} tracked issues cleared · {results.length - cleared} still need attention</p>}
            {results.length > 0 && <details><summary>Tracked issue results</summary><ul>
              {results.slice(0,100).map(result => <li key={result.id}>
                <Link href={`${workspaceUrl}&issue=${result.id}#issue-${result.id}`}>{result.title}</Link>
                {" · "}{result.outcome === "cleared" ? "Cleared" : "Still needs attention"}
              </li>)}
            </ul>{results.length > 100 && <p>Showing 100 of {results.length} tracked issues.</p>}</details>}
          </div> : <p>Awaiting verification</p>}
          {canWrite && release.monitor_id && release.enabled === 1 && release.current === 1 &&
            <WorkspaceForm action={verifyRelease} label="Run verification">
              {target}<input type="hidden" name="release" value={release.id} />
              <input type="hidden" name="monitor" value={release.monitor_id} />
            </WorkspaceForm>}
        </li>;
      })}</ul>
      <p>Verification checks the live feed and tracked issues. It doesn’t compare the live file byte for byte with the approved CSV.</p>
    </>}
  </section>;
}
