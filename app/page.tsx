import Link from "next/link";
import { importCatalog, parseFeed, suggestMapping } from "./catalog";
import { validateCatalog } from "./validation";
import { Icon } from "./ui/brand";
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
  const total = catalog.variants.length;
  const clean = total - summary.affectedRows;
  const share = total ? clean / total * 100 : 0;
  const examples = [
    ["invalid-price", "Invalid price"], ["duplicate-id", "Duplicate offer ID"], ["missing-image", "Missing image URL"],
  ].flatMap(([code, label]) => {
    const finding = findings.find(item => item.code === code);
    return finding ? [{ ...finding, label }] : [];
  });
  return (
    <main className="marketing home">
      <div className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Shopify &amp; Google Shopping</p>
          <h1>Find product feed errors.<br/><span>Verify your fixes.</span></h1>
          <p className="hero-description">Check your product CSV for errors, see which rows need attention, and compare the corrected feed with the original.</p>
          <div className="actions">
            <Link className="button-link" href="/feed-checker"><Icon name="upload"/>Check a CSV for free</Link>
            <Link className="text-action" href="/sample-report">View sample report <Icon name="arrow" size={17}/></Link>
          </div>
          <p className="muted privacy-note"><Icon name="lock" size={15}/>No signup required. Your CSV stays in your browser.</p>
        </div>
        <article className="hero-report" aria-labelledby="sample-title">
          <header><h2 id="sample-title"><Icon name="report" size={21}/>Feed audit</h2><span className="sample-tag">Sample data</span></header>
          <div className="health">
            <div className="health-ring">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="54" />
                <circle cx="60" cy="60" r="54" pathLength="100" strokeDasharray={share+" 100"} transform="rotate(-90 60 60)" />
              </svg>
              <strong>{Math.round(share)}%</strong><span>Clean rows</span>
            </div>
            <dl>
              <div><dt>Variants checked</dt><dd>{total}</dd></div>
              <div><dt><i className="dot error"/>Errors</dt><dd>{summary.errors}</dd></div>
              <div><dt><i className="dot warning"/>Warnings</dt><dd>{summary.warnings}</dd></div>
            </dl>
          </div>
          <h3>Findings to review</h3>
          {examples.map(item => <details key={item.code}>
            <summary><Icon name="alert" size={16}/>{item.label}<span>Row {item.row}</span></summary>
            <p>{item.message}</p>
          </details>)}
        </article>
      </div>
      <div className="service-grid">
        <section>
          <span className="feature-icon"><Icon name="folder" size={23}/></span>
          <h2>Organize audits by client</h2>
          <p>Keep each client’s reports and past revisions together in your browser.</p>
          <Link className="text-action" href="/clients">Open client projects <Icon name="arrow" size={16}/></Link>
        </section>
        <section>
          <span className="feature-icon"><Icon name="compare" size={23}/></span>
          <h2>Compare two feeds</h2>
          <p>See which issues cleared, which appeared, and which offers dropped out.</p>
          <Link className="text-action" href="/compare">Verify revisions <Icon name="arrow" size={16}/></Link>
        </section>
      </div>
      <section><h2>Work through common feed errors</h2><ul className="guide-links">
        <li><Link href="/guides/invalid-gtin">Invalid GTIN</Link></li>
        <li><Link href="/guides/merchant-center-price-mismatch">Merchant Center price mismatch</Link></li>
        <li><Link href="/guides/missing-feed-attributes">Missing feed attributes</Link></li>
      </ul></section>
    </main>
  );
}
