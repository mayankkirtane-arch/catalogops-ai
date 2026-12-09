import Link from "next/link";
import InquiryForm from "../inquiry-form";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Shopify & Google Shopping Feed Audit Service | CatalogOps AI",
  "Request a paid, human-reviewed audit for a Shopify or Google Shopping product feed. Get evidence, prioritized fixes, and a verification checklist.", "/paid-audit");

export default function PaidAudit() {
  return <main className="prose marketing">
    <h1>Get a human review of your product feed</h1>
    <p>Send us the issue you’re seeing. We’ll confirm the scope and quote before you commit. Introductory audits start at <strong>US$99</strong> for one store.</p>
    <section><h2>What you get</h2><ul>
      <li>A review of your CSV and up to three representative issues.</li>
      <li>Likely causes with the affected rows or offers as evidence.</li>
      <li>A prioritized fix plan and a checklist to verify the changes.</li>
    </ul><p>We’ll agree on the data needed before starting. Store changes and ongoing monitoring can be scoped separately.</p>
    <Link href="/sample-report">See a sample report</Link></section>
    <section><h2>Tell us about your feed</h2><InquiryForm service="store" /></section>
  </main>;
}
