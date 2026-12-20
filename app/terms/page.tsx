import Link from "next/link";
import { pageMetadata } from "../site";
import { operatorName } from "../public-info";

export const metadata=pageMetadata("Service terms | CatalogOps AI","Usage terms for CatalogOps AI feed checking and agency workspaces.","/terms");

export default function Terms() {
  return <main className="prose">
    <h1>Service terms</h1>
    <p>These terms describe use of {operatorName()||"CatalogOps AI"}.</p>
    <section><h2>Authorized use</h2><p>Use the service only for catalogs, stores and accounts you are authorized to manage. Protect your sign-in credentials and grant teammates only the access they need.</p></section>
    <section><h2>Catalog data and changes</h2><p>You are responsible for the accuracy of the data you provide and for reviewing proposed changes before approving or publishing them. Check the source catalog and channel requirements when verifying results.</p></section>
    <section><h2>Integrations</h2><p>Connecting a third-party account grants the permissions shown during authorization. Third-party services have their own terms and availability. Disconnect integrations when access is no longer needed.</p></section>
    <section><h2>Acceptable use</h2><p>Do not access another workspace without permission, interfere with the service, or submit data you lack the right to use.</p></section>
    <section><h2>Questions</h2><p>Contact <Link href="/support">support</Link> about service issues or these terms. Review the <Link href="/privacy">privacy page</Link> for information about data handling.</p></section>
  </main>;
}
