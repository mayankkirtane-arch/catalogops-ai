import { Icon } from "../ui/brand";
import Link from "next/link";
import { importCatalog, parseFeed, suggestMapping } from "../catalog";
import { AuditMetrics, FindingTable } from "../audit-summary";
import { summarizeFindings } from "../audit";
import { validateCatalog } from "../validation";
import { validationSampleCsv, validationSampleName } from "../validation-sample";
import PrintButton from "./print-button";
import { pageMetadata } from "../site";

export const metadata = pageMetadata("Sample Feed Audit | CatalogOps AI",
  "A sample Google Shopping feed audit using synthetic product data.", "/sample-report");

export default function SampleReport() {
  const feed = parseFeed(validationSampleCsv);
  const catalog = importCatalog(feed, suggestMapping(feed.headers));
  const findings = validateCatalog(catalog.variants, "google");
  const summary = summarizeFindings(findings);

  return (
    <main className="sample-report report-page">
      <div className="actions report-controls">
        <PrintButton />
        <Link href="/feed-checker">Back to feed checker</Link>
      </div>
      <header className="report-heading">
        <p className="report-brand"><Icon name="report" size={20}/> CatalogOps AI</p>
        <h1>Sample product feed audit</h1>
        <p>Synthetic Google Shopping catalog · {validationSampleName}</p><span className="report-label">Sample data</span>
      </header>
      <section>
        <h2>Executive summary</h2>
        <AuditMetrics products={catalog.products} variants={catalog.variants.length} {...summary} />
        <p>CSV review of product identifiers, titles, descriptions, pricing, availability, URLs, and variant attributes. Counts reflect the checks run on this sample. Merchant Center eligibility and storefront pages were outside the audit scope.</p>
      </section>
      <section>
        <h2>Recommended actions</h2>
        <ol>
          <li>Compare the duplicate offer ID with the earlier row and confirm the correct IDs in the source catalog.</li>
          <li>Correct the malformed amount and confirm the intended currencies for the four affected pricing rows.</li>
          <li>Fill missing catalog fields and resolve the missing and repeated color values in the grouped variants.</li>
          <li>Export the corrected feed and rerun the audit to verify the changes.</li>
        </ol>
      </section>
      <section>
        <h2>Finding evidence</h2>
        <FindingTable findings={findings} caption="CSV row numbers include the header." />
      </section>
    </main>
  );
}
