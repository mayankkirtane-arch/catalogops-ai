import Link from "next/link";
import Image from "next/image";
import { Icon } from "./ui/brand";
import { pageMetadata } from "./site";

export const metadata = pageMetadata("Free Shopify & Google Shopping Feed Checker | CatalogOps AI",
  "Check a Shopify or Google Shopping product CSV for feed errors. Review affected rows and export audit reports for your store or clients.", "/");

export default function Home() {
  return (
    <main className="marketing home">
      <div className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Shopify &amp; Google Shopping</p>
          <h1>Find product feed errors<span>.</span></h1>
          <p className="hero-description">See exactly where your CSV needs work. Fix the flagged rows, then compare both files to verify your changes.</p>
          <div className="actions">
            <Link className="button-link" href="/feed-checker">Check a CSV for free <Icon name="arrow" size={19}/></Link>
            <Link className="text-action" href="/sample-report">View sample report <Icon name="arrow" size={16}/></Link>
          </div>
          <p className="muted privacy-note"><Icon name="lock" size={14}/>No signup required. Your file stays in your browser.</p>
        </div>
        <figure className="product-example">
          <div className="product-stage">
            <Image src="/runner.webp" width={1200} height={800} alt="Orange running shoe in an example product listing" unoptimized priority/>
            <div className="price-pin">
              <div className="price-label">
                <span>Price</span>
                <strong>129.00<span className="currency"> USD</span></strong>
                <span className="original-note"><Icon name="alert" size={15}/>Missing currency</span>
                <span className="corrected-note"><svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10" cy="10" r="8.5"/><path d="m6 10 3 3 5-6"/></svg>Currency added</span>
              </div>
            </div>
          </div>
          <figcaption>
            <span>Google Shopping example</span>
            <fieldset className="feed-switch">
              <legend>Compare prices for this example product</legend>
              <label><input type="radio" name="listing" defaultChecked value="original" aria-label="Original price, 129.00, missing currency"/>Original</label>
              <label><input type="radio" name="listing" value="corrected" aria-label="Corrected price, 129.00 USD"/>Corrected</label>
            </fieldset>
          </figcaption>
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
