import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cloudServer, signedInWorkspace } from "../server";
import { cloudConfig } from "../config";
import { emailPreferences } from "../email-delivery";
import { saveEmailPreferences } from "../email-actions";
import { WorkspaceForm } from "../forms";

export const dynamic="force-dynamic";
export default async function Notifications({searchParams}:{searchParams:Promise<{agency?:string}>}) {
  const session=await signedInWorkspace(),server=cloudServer();
  if(!session||!server)redirect("/workspace");
  const {agency}=await searchParams;
  if(!agency)notFound();
  const prefs=await emailPreferences(server.db,session.user.id).get(agency);
  if(!prefs)notFound();
  const configured=Boolean(cloudConfig()?.mail);
  return <main className="workspace prose">
    <Link href={`/workspace?agency=${encodeURIComponent(agency)}#agency-reports`}>Back to workspace</Link>
    <section className="workspace-card"><h1>Email notifications</h1>
      <p>Send notifications to your verified account email, {session.user.email}.</p>
      {!configured&&<p role="alert">Email delivery is not configured on this installation.</p>}
      <WorkspaceForm action={saveEmailPreferences} label="Save preferences">
        <input type="hidden" name="agency" value={agency}/>
        <label><input type="checkbox" name="feed" defaultChecked={prefs.feedAlerts}/> Feed failure alerts</label>
        <label><input type="checkbox" name="report" defaultChecked={prefs.reportDelivery}/> Scheduled agency report notifications</label>
      </WorkspaceForm>
      <p>Report emails link to the workspace. Scheduled reports require an eligible plan and an active schedule.</p>
    </section>
  </main>;
}
