import Link from "next/link";
import { pageMetadata } from "../site";
import { operatorName } from "../public-info";

export const metadata=pageMetadata("Privacy | CatalogOps AI","How CatalogOps handles account, workspace and product feed information.","/privacy");

export default function Privacy() {
  return <main className="prose">
    <h1>Privacy</h1>
    <p>{operatorName()||"CatalogOps AI"} provides product feed checking and shared agency workspace tools.</p>
    <section><h2>Information used</h2><ul>
      <li>Account information, including your name and email, is used to sign you in and manage workspace access.</li>
      <li>Shared workspace data can include client names, product CSVs, drafts, reviews, feed URLs, reports and activity records. This information is stored to operate the workspace.</li>
      <li>Store connections use authorization credentials and catalog data to sync the accounts you connect. Optional AI ranking sends relevant issue information to the model provider you configure.</li>
    </ul></section>
    <section><h2>Browser tools and cookies</h2>
      <p>Free CSV checks run in your browser. If you request optional AI prioritization, check codes and counts are sent to the configured AI service. Browser-only client projects may save data on your device. Shared workspace actions send data to the service. Sign-in uses session cookies.</p>
    </section>
    <section><h2>Service providers</h2>
      <p>Hosting, database and authentication providers support the service. When you connect a store or enable an AI provider, information needed for that feature is exchanged with that provider.</p>
    </section>
    <section><h2>Questions and requests</h2>
      <p>For questions about access, correction or deletion of personal information, use the <Link href="/support">support page</Link>. Include enough information to identify the account without sending passwords or API keys. Requests may require identity verification.</p>
    </section>
  </main>;
}
