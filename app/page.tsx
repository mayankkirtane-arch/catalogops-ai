import Link from "next/link";
import { importCatalog, parseFeed, suggestMapping } from "./catalog";
import { validateCatalog } from "./validation";
import { summarizeFindings } from "./audit";
import { validationSampleCsv } from "./validation-sample";
import { pageMetadata } from "./site";

export const metadata = pageMetadata("Free Shopify & Google Shopping Feed Checker | CatalogOps AI",
  "Check a Shopify or Google Shopping product CSV for feed errors. Review affected rows and export audit reports for your store or clients.", "/");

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
          <h1>Find product feed errors. Verify your fixes.</h1>
          <p>Audit a Shopify or Google Shopping CSV, then compare the revised feed to see what cleared and what needs another look.</p>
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
        <section><h2>Organize audits by client</h2><p>Save feed audits and revision reviews under a store’s project in your browser, then grab a copy to share.</p><Link href="/clients">Open the agency workspace</Link></section>
        <section><h2>Verify a revised feed</h2><p>Compare two exports. See cleared issues, new findings, and offers that dropped out of the feed.</p><Link href="/compare">Open revision review</Link></section>
      </div>
      <section><h2>Work through common feed errors</h2><ul className="guide-links">
        <li><Link href="/tools/shopify-feed-checker">Shopify product CSV checker</Link></li>
        <li><Link href="/tools/google-shopping-feed-checker">Google Shopping feed CSV checker</Link></li>
        <li><Link href="/guides/invalid-gtin">Invalid GTIN</Link></li>
        <li><Link href="/guides/merchant-center-price-mismatch">Merchant Center price mismatch</Link></li>
        <li><Link href="/guides/missing-feed-attributes">Missing feed attributes</Link></li>
      </ul></section>
    </main>
  );
}
