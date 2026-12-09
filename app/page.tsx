import Link from "next/link";
import { importCatalog, parseFeed, suggestMapping } from "./catalog";
import { validateCatalog } from "./validation";
import { summarizeFindings } from "./audit";
import { validationSampleCsv } from "./validation-sample";
import { pageMetadata } from "./site";

export const metadata = pageMetadata("Free Shopify & Google Shopping Feed Checker | CatalogOps AI",
  "Check a Shopify or Google Shopping product CSV for feed errors. See affected rows, export the findings, or request a human-reviewed audit.", "/");

export default function Home() {
  const feed = parseFeed(validationSampleCsv);
  const catalog = importCatalog(feed, suggestMapping(feed.headers));
  const findings = validateCatalog(catalog.variants, "google");
  const summary = summarizeFindings(findings);
  return (
    <main className="marketing">
      <div className="hero">
        <div>
          <p className="eyebrow">Shopify & Google Shopping</p>
          <h1>Find product feed errors before you send the next update.</h1>
          <p>Check your CSV for duplicate IDs, invalid prices, and missing product information. See the exact rows to fix and download the results.</p>
          <div className="actions"><Link className="button-link" href="/feed-checker">Run a free feed check</Link><Link href="/sample-report">View sample report</Link></div>
          <p className="muted">No signup. Your CSV is processed in your browser.</p>
        </div>
        <div className="hero-report">
          <h2>Synthetic sample audit</h2>
          <dl><div><dt>Variants checked</dt><dd>{catalog.variants.length}</dd></div><div><dt>Errors</dt><dd>{summary.errors}</dd></div><div><dt>Warnings</dt><dd>{summary.warnings}</dd></div></dl>
          <ul>{findings.filter(({ code }) => ["invalid-price", "duplicate-id", "missing-image"].includes(code)).map((finding) =>
            <li key={finding.code}><strong>{finding.field}</strong><span>CSV row {finding.row}</span></li>)}</ul>
          <Link href="/feed-checker#feed-file">Try the checker</Link>
        </div>
      </div>
      <div className="service-grid">
        <section><h2>Need help finding the source?</h2><p>Request a human review of one store. Get a prioritized report that traces representative feed issues to their likely source and explains how to verify the fix.</p><Link href="/paid-audit">See the paid audit</Link></section>
        <section><h2>Manage feeds for clients?</h2><p>Get a second set of eyes on a problem feed and a report you can share under your agency’s brand.</p><Link href="/agencies">See the agency pilot</Link></section>
      </div>
      <section><h2>Work through common feed errors</h2><ul className="guide-links">
        <li><Link href="/guides/invalid-gtin">Invalid GTIN</Link></li>
        <li><Link href="/guides/merchant-center-price-mismatch">Merchant Center price mismatch</Link></li>
        <li><Link href="/guides/missing-feed-attributes">Missing feed attributes</Link></li>
      </ul></section>
    </main>
  );
}
