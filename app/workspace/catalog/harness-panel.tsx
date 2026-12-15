import { WorkspaceForm } from "../forms";
import { queueHarnessFix } from "./actions";
import type { signedInWorkspace } from "../server";

const phases: Record<string,string> = {
  queued:"Queued", retry:"Retry requested", blocked:"Blocked", prepared:"Draft prepared",
  "review-requested":"Sent for approval", approved:"Approved", changes:"Changes requested",
  superseded:"Review closed by a newer draft", published:"Publication recorded",
  "check-failed":"Feed check failed", verified:"Live fix verified", unconfirmed:"Live fix not confirmed",
};
type HistoryEvent = {phase:string;at:number;detail:string;edits:null | {row:number;field:string;before:string;after:string}[]};

export async function HarnessPanel({session,agency,client,canWrite}:{
  session: NonNullable<Awaited<ReturnType<typeof signedInWorkspace>>>;
  agency: string; client: string; canWrite: boolean;
}) {
  const jobs = await session.harness.list(agency,client);
  return <section id="harness" className="workspace-card">
    <h2>Automatic fix jobs</h2>
    <p>The worker prepares safe price and availability fixes. The agency owner submits the draft for a teammate’s approval. After you publish and record the release, the worker checks the live feed.</p>
    {!jobs.length && <p>No jobs yet. New monitored price or availability issues queue automatically.</p>}
    {jobs.length > 0 && <ul className="cloud-issues">{jobs.map(job => {
      const outcomes = JSON.parse(job.check_results ?? "[]") as {id:string;outcome:string}[];
      const outcome = outcomes.find(item => item.id === job.id)?.outcome;
      const message = job.release_id
        ? job.check_status === "failed" ? "Check failed. The worker retries up to twice, five minutes apart. You can also retry in Release and verify."
          : outcome === "cleared" ? "Live fix verified."
          : job.check_status === "success" ? "The live issue still needs attention. The worker retries up to twice." : "Publication recorded. Waiting for the worker to verify."
        : job.review_status === "approved" ? "Approved. Publish and record the release."
        : job.issue_status === "resolved" ? "The live issue has cleared."
        : job.status === "blocked" ? job.detail
        : job.status === "queued" ? "Waiting for the worker."
        : job.review_status === "pending" ? "Waiting for teammate approval."
        : job.revision !== job.current_revision || job.review_status === "changes"
          ? "This draft needs manual follow-up."
          : "Draft prepared. The agency owner can submit it for review.";
      const timeline = JSON.parse(job.timeline) as HistoryEvent[];
      return <li key={job.id}>
        <strong>{job.title}</strong>
        <p>{message}{job.revision && ` · Revision ${job.revision}`}</p>
        {job.finding && <p>Feed finding: {job.finding}</p>}
        {canWrite && job.status === "blocked" && job.issue_status !== "resolved" &&
          <WorkspaceForm action={queueHarnessFix} label="Retry automatic fix">
            <input type="hidden" name="agency" value={agency}/>
            <input type="hidden" name="client" value={client}/>
            <input type="hidden" name="offerIssue" value={job.id}/>
          </WorkspaceForm>}
        {timeline.length > 0 && <details className="harness-history">
          <summary>Run history · latest {timeline.length} events</summary>
          <ol>{timeline.map((event,index) => <li key={index}>
            <strong>{phases[event.phase] ?? event.phase}</strong>
            {" · "}<time dateTime={new Date(event.at).toISOString()}>{new Date(event.at).toISOString().slice(0,16).replace("T"," ")} UTC</time>
            {event.detail && <p>{event.detail}</p>}
            {event.edits && <div className="table-scroll"><table>
              <thead><tr><th>Row</th><th>Field</th><th>Before</th><th>After</th></tr></thead>
              <tbody>{event.edits.map(edit => <tr key={edit.field}>
                <td>{edit.row}</td><td>{edit.field}</td><td>{edit.before}</td><td>{edit.after}</td>
              </tr>)}</tbody>
            </table></div>}
          </li>)}</ol>
        </details>}
        {job.release_id || job.review_status === "approved" ? <a href="#release">Open Release and verify</a>
          : job.revision ? <a href="#review">Open catalog review</a>
          : <a href={`/workspace/catalog?agency=${agency}&client=${client}&offerIssue=${job.id}#fix-offer`}>Open issue fix</a>}
      </li>;
    })}</ul>}
  </section>;
}
