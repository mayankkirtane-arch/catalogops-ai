import Link from "next/link";
import type { signedInWorkspace } from "../server";
import { inspectCatalog } from "../catalog-data";
import { reviewDiff } from "../review-diff";
import { WorkspaceForm } from "../forms";
import { reviewCatalog } from "./actions";

type Session = NonNullable<Awaited<ReturnType<typeof signedInWorkspace>>>;
type View = ReturnType<typeof inspectCatalog>;
type Props = {
  session: Session;
  agency: string;
  client: string;
  version: NonNullable<Awaited<ReturnType<Session["catalog"]["latest"]>>>;
  view: View;
  canWrite: boolean;
  changePage: number;
  pageUrl: string;
};

const labels = {draft:"Draft", pending:"In review", approved:"Approved", changes:"Changes requested", superseded:"Replaced by a newer revision"};
const time = (value: number) => new Date(value).toISOString().slice(0,16).replace("T"," ") + " UTC";

function Comparison({before,view,changePage,pageUrl}: Pick<Props,"view"|"changePage"|"pageUrl"> & {before:View}) {
  const {changes, added, removed} = reviewDiff(before,view);
  const count = (kind: typeof changes[number]["kind"]) => changes.filter(c => c.kind === kind).length;
  const unmatched = count("Unmatched before") + count("Unmatched after");
  const pages = Math.max(1,Math.ceil(changes.length/8));
  const page = Number.isInteger(changePage) ? Math.min(pages,Math.max(1,changePage)) : 1;
  const link = (p:number) => pageUrl + "&changes=" + p + "#comparison";
  return <div id="comparison">
    <div className="review-metrics">
      <span><strong>{count("Edited")}</strong> edited rows</span>
      <span><strong>{count("Added")}</strong> added</span>
      <span><strong>{count("Removed")}</strong> removed</span>
      <span><strong>{before.findings.length} → {view.findings.length}</strong> audit findings</span>
    </div>
    {!!added.length && <p>Columns added · {added.join(", ")}</p>}
    {!!removed.length && <p>Columns removed · {removed.join(", ")}</p>}
    {!!unmatched && <p className="review-notice">{unmatched} rows across both versions lack a unique match. Check these rows separately below.</p>}
    {changes.length > 0 && <details open={changePage > 0}>
      <summary>Compare values · {changes.length} rows</summary>
      <div className="table-scroll"><table>
        <thead><tr><th>Change</th><th>Field</th><th>Before</th><th>After</th></tr></thead>
        <tbody>{changes.slice((page-1)*8,page*8).map(({kind,label,cells},i) =>
          cells.map(({field,before,after},j) => <tr key={i+"-"+j}>
            {j===0 && <td rowSpan={cells.length}><strong>{kind}</strong><br/>{label}</td>}
            <td>{field}</td><td>{before === undefined ? "—" : before || <em>Empty</em>}</td>
            <td>{after === undefined ? "—" : after || <em>Empty</em>}</td>
          </tr>))}</tbody>
      </table></div>
      {pages>1 && <nav className="actions" aria-label="Catalog comparison">
        {page>1 && <Link href={link(page-1)}>Previous changes</Link>}
        <span>Page {page} of {pages}</span>
        {page<pages && <Link href={link(page+1)}>Next changes</Link>}
      </nav>}
    </details>}
  </div>;
}

export async function ReviewPanel({session,agency,client,version,view,canWrite,changePage,pageUrl}: Props) {
  const [history,baseline] = await Promise.all([
    session.reviews.history(agency,client),
    session.reviews.baseline(agency,client,version.revision),
  ]);
  const current = history.find(item => item.version_id === version.id);
  const status = current?.status ?? "draft";
  const author = session.user.id === version.created_by;
  const team = <Link href={`/workspace?agency=${agency}&client=${client}#team`}>View team and invitations</Link>;
  const fields = (intent:string) => <>
    <input type="hidden" name="agency" value={agency}/>
    <input type="hidden" name="client" value={client}/>
    <input type="hidden" name="version" value={version.id}/>
    <input type="hidden" name="intent" value={intent}/>
  </>;
  return <section id="review" className="workspace-card review-panel">
    <div className="review-heading"><h2>Catalog review · Revision {version.revision}</h2>
      <strong className="review-status" data-status={status} role="status">{labels[status]}</strong></div>
    {baseline && baseline.revision < version.revision ? <>
      <p>Compared with {baseline.kind === "approved" ? "last approved" : "previous"} revision {baseline.revision}</p>
      <Comparison before={inspectCatalog(baseline.csv,"","all")} view={view} changePage={changePage} pageUrl={pageUrl}/>
    </> : <p>{version.row_count} rows · {view.findings.length} audit findings</p>}
    {current && <div className="review-message">
      <p>Submitted by {current.requester} · {time(current.requested_at)}</p>
      {current.request_note && <p>{current.request_note}</p>}
      {current.decided_at && <p>{labels[current.status]} by {current.reviewer ?? "Former member"} · {time(current.decided_at)}</p>}
      {current.feedback && <p><strong>Feedback</strong> · {current.feedback}</p>}
    </div>}
    {status==="changes" && <p>Save a revised catalog, then submit the new revision for review.</p>}
    {status==="approved" && <p>Approval is recorded for this revision only. Your live store is unchanged.</p>}
    {status==="pending" && <p>Saving another revision will close this request.</p>}
    {!canWrite ? <p>View-only access.</p> : status==="draft" ? author ? <>
      <p>A different owner or editor must review your work. {team}</p>
      <WorkspaceForm key={version.id} action={reviewCatalog} label="Submit for review">
        {fields("submit")}
        <label>Note for reviewer (optional)<textarea name="note" maxLength={1000} rows={2} placeholder="What should your teammate check?"/></label>
      </WorkspaceForm>
    </> : <p>Only the author of this revision can submit it for review.</p> :
    status==="pending" && (author ? <p>Waiting for another owner or editor. {team}</p> :
      <div className="review-decisions">
        <WorkspaceForm action={reviewCatalog} label="Approve revision">
          {fields("approved")}
          <label>Approval note (optional)<textarea name="note" maxLength={1000} rows={2}/></label>
        </WorkspaceForm>
        <WorkspaceForm action={reviewCatalog} label="Request changes">
          {fields("changes")}
          <label>Required changes<textarea name="note" maxLength={1000} rows={2} required/></label>
        </WorkspaceForm>
      </div>)}
    {!!history.length && <details><summary>Review history · Latest {history.length}</summary>
      <ul className="cloud-issues">{history.map(item => <li key={item.version_id}>
        <strong>Revision {item.revision} · {labels[item.status]}</strong>
        <p>{item.requester} · {time(item.requested_at)}</p>
        {item.request_note && <p>{item.request_note}</p>}
        {item.decided_at && <p>{item.reviewer ?? "Former member"} · {time(item.decided_at)}</p>}
        {item.feedback && <p>{item.feedback}</p>}
      </li>)}</ul>
    </details>}
  </section>;
}
