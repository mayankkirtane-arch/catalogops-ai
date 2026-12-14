import type { signedInWorkspace } from "../server";

export async function HarnessPanel({session,agency,client}:{
  session: NonNullable<Awaited<ReturnType<typeof signedInWorkspace>>>;
  agency: string; client: string;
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
        ? job.check_status === "failed" ? "Verification failed. Retry in Release and verify."
          : outcome === "cleared" ? "Live fix verified."
          : job.check_status === "success" ? "The live issue still needs attention." : "Publication recorded. Waiting for the worker to verify."
        : job.review_status === "approved" ? "Approved. Publish and record the release."
        : job.issue_status === "resolved" ? "The live issue has cleared."
        : job.status === "blocked" ? job.detail
        : job.status === "queued" ? "Waiting for the worker."
        : job.review_status === "pending" ? "Waiting for teammate approval."
        : job.revision !== job.current_revision || job.review_status === "changes"
          ? "This draft needs manual follow-up."
          : "Draft prepared. The agency owner can submit it for review.";
      return <li key={job.id}>
        <strong>{job.title}</strong>
        <p>{message}{job.revision && ` · Revision ${job.revision}`}</p>
        {job.release_id || job.review_status === "approved" ? <a href="#release">Open Release and verify</a>
          : job.revision ? <a href="#review">Open catalog review</a>
          : <a href={`/workspace/catalog?agency=${agency}&client=${client}&offerIssue=${job.id}#fix-offer`}>Open issue fix</a>}
      </li>;
    })}</ul>}
  </section>;
}
