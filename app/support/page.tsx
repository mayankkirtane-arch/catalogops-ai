import Link from "next/link";
import { pageMetadata } from "../site";
import { supportEmail } from "../public-info";

export const metadata=pageMetadata("Support | CatalogOps AI","Get help with CatalogOps AI accounts, feeds and workspace data requests.","/support");

export default function Support() {
  const email=supportEmail();
  return <main className="prose">
    <h1>CatalogOps support</h1>
    <section><h2>Contact support</h2>
      {email?<p>Email <a href={`mailto:${email}`}>{email}</a> for help or privacy requests.</p>
        :<p>Support contact is not configured on this installation. Ask your workspace administrator for assistance.</p>}
      <p>Include the page and a description of the issue. Never send passwords, access tokens or private catalog files in an initial request.</p>
    </section>
    <section><h2>Common help</h2><ul>
      <li><Link href="/guides">Troubleshoot product feed errors</Link></li>
      <li><Link href="/workspace">Open your agency workspace</Link></li>
      <li><Link href="/privacy">Read about privacy and data requests</Link></li>
    </ul></section>
  </main>;
}
