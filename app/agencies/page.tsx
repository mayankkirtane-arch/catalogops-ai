import Link from "next/link";
import InquiryForm from "../inquiry-form";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("White-Label Product Feed Audits for Agencies | CatalogOps AI",
  "Pilot a white-label Shopify and Google Shopping feed audit for one client store.", "/agencies");

export default function Agencies() {
  return <main className="prose marketing">
    <h1>White-label product feed audits for agencies</h1>
    <p>Start with one client store. Share a recurring Shopify or Google Shopping issue and get a prioritized report you can deliver under your agency’s brand.</p>
    <section><h2>How the pilot works</h2><ol>
      <li>Describe the client’s feed issue and the systems involved.</li>
      <li>Agree on the audit scope, report branding, and quote.</li>
      <li>Receive an evidence-backed fix plan and a verification checklist you can share with the client.</li>
    </ol><Link href="/sample-report">Preview the report format</Link></section>
    <section><h2>Request an agency pilot</h2><InquiryForm service="agency" /></section>
  </main>;
}
