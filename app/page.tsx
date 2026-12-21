import Link from "next/link";
import { Icon } from "./ui/brand";
import { pageMetadata } from "./site";

export const metadata = pageMetadata("Free Shopify & Google Shopping Feed Checker | CatalogOps AI",
  "Check a Shopify or Google Shopping product CSV for feed errors. Review affected rows and export audit reports for your store or clients.", "/");

export default function Home() {
  return (
    <main className="marketing home">
      <div className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Catalog operations for e-commerce</p>
          <h1>Find product feed errors.<br/><span>Keep catalogs healthy.</span></h1>
          <p className="hero-description">Audit product feeds, prepare corrections, and verify every revision. One workspace for your stores and client catalogs.</p>
          <div className="actions">
            <Link className="button-link" href="/feed-checker">Check a CSV for free <Icon name="arrow" size={19}/></Link>
            <Link className="text-action" href="/workspace">Explore the workspace <Icon name="arrow" size={16}/></Link>
          </div>
          <p className="muted privacy-note"><Icon name="lock" size={14}/>No signup required. Your file stays in your browser.</p>
        </div>
        <figure className="catalog-flow" aria-labelledby="flow-caption">
          <div className="flow-top">
            <div className="flow-title"><Icon name="report" size={18}/> Catalog workflow</div>
            <span className="flow-example">Illustrative example</span>
          </div>
          <div className="flow-path">
            <div className="flow-input">
              <div className="flow-heading"><span className="flow-step-icon"><Icon name="upload" size={20}/></span><div><strong>Import</strong><small>Product catalog</small></div></div>
              <div className="flow-file"><Icon name="report" size={23}/><div><strong>products.csv</strong><small>Google Shopping feed</small></div><span className="flow-file-ext">CSV</span></div>
              <div className="flow-record"><span>Offer ID</span><code>SKU-1042</code></div>
              <div className="flow-record"><span>Price</span><code className="flow-invalid">24.00</code></div>
              <div className="flow-record"><span>Currency</span><code className="flow-invalid">Missing</code></div>
            </div>
            <div className="flow-connector" aria-hidden="true"><span/><i/></div>
            <div className="flow-engine">
              <div className="flow-core" aria-hidden="true"><div className="flow-orbit orbit-outer"/><div className="flow-orbit orbit-inner"/><div className="flow-chip"><i/><i/><i/><b>AI</b><i/><i/><i/></div></div>
              <div className="flow-engine-title"><strong>Validate &amp; correct</strong><small>Catalog rules + review</small></div>
              <div className="flow-issue"><Icon name="alert" size={15}/><span>Missing currency detected</span></div>
              <div className="flow-resolution"><span>Proposed correction</span><code>USD</code></div>
            </div>
            <div className="flow-connector flow-out" aria-hidden="true"><span/><i/></div>
            <div className="flow-output">
              <div className="flow-heading"><span className="flow-step-icon flow-check" aria-hidden="true">✓</span><div><strong>Verify</strong><small>Compare revisions</small></div></div>
              <div className="flow-file flow-ready"><Icon name="report" size={23}/><div><strong>corrected.csv</strong><small>Reviewed example</small></div><span className="flow-file-ext">CSV</span></div>
              <div className="flow-record"><span>Offer ID</span><code>SKU-1042</code></div>
              <div className="flow-record"><span>Price</span><code>24.00</code></div>
              <div className="flow-record"><span>Currency</span><code className="flow-valid">USD&nbsp;✓</code></div>
            </div>
          </div>
          <figcaption id="flow-caption"><span><i className="flow-status"/>Trace a change from original feed to verified revision.</span><Link href="/sample-report" className="flow-link">View sample report <Icon name="arrow" size={15}/></Link></figcaption>
        </figure>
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
      <section><h2>Common feed errors</h2><ul className="guide-links">
        <li><Link href="/guides/invalid-gtin">Invalid GTIN</Link></li>
        <li><Link href="/guides/merchant-center-price-mismatch">Merchant Center price mismatch</Link></li>
        <li><Link href="/guides/missing-feed-attributes">Missing feed attributes</Link></li>
      </ul></section>
    </main>
  );
}
