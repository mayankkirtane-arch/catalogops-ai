"use client";

import { useMemo, useRef, useState } from "react";
import { Icon } from "./ui/brand";
import {
  importCatalog, parseFeed, readCsvFile, sampleCsv, sampleName, suggestMapping,
  type Feed, type Field, type Mapping,
} from "./catalog";
import { validateCatalog } from "./validation";
import { validationSampleCsv, validationSampleName } from "./validation-sample";
import AuditDashboard from "./audit-dashboard";
import CorrectionPanel from "./correction-panel";
import { recordEvent } from "./events";

const labels: Record<Field, string> = {
  offerId: "Offer ID",
  productGroup: "Product group or Shopify handle",
  title: "Product title",
  structuredTitle: "Structured title",
  description: "Description",
  structuredDescription: "Structured description",
  sku: "SKU",
  price: "Price",
  currency: "Currency",
  availability: "Availability",
  quantity: "Inventory quantity",
  brand: "Brand",
  gtin: "GTIN",
  link: "Product URL",
  image: "Product image URL",
  variantImage: "Variant image URL",
};

export default function FeedImport({ aiEnabled, agency = false, cloudEnabled = false }: {
  aiEnabled: boolean; agency?: boolean; cloudEnabled?: boolean;
}) {
  const [source, setSource] = useState<{ name: string; feed: Feed }>();
  const [mapping, setMapping] = useState<Mapping>(suggestMapping([]));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [client, setClient] = useState("");
  const request = useRef(0);
  const catalog = useMemo(() => source && importCatalog(source.feed, mapping), [source, mapping]);
  const profile = source?.feed.shopify ? "shopify" : "google";
  const findings = useMemo(() => catalog ? validateCatalog(catalog.variants, profile) : [], [catalog, profile]);

  async function load(name: string, read: () => Promise<string>, kind: "upload" | "sample" = "sample") {
    const id = ++request.current;
    setLoading(true);
    setError("");
    setSource(undefined);
    try {
      const text = await read();
      if (request.current !== id) return;
      const feed = parseFeed(text);
      setMapping(suggestMapping(feed.headers));
      setSource({ name, feed });
      recordEvent("feed_scan_completed", { kind, profile: feed.shopify ? "shopify" : "google" });
    } catch (failure) {
      if (request.current === id) setError(failure instanceof Error ? failure.message : "Unable to read the CSV.");
    } finally {
      if (request.current === id) setLoading(false);
    }
  }

  return (
    <>
      <div className="tool-process" aria-label="Audit workflow">
        <span><Icon name="upload"/>Import feed</span><Icon name="arrow" size={15}/><span><Icon name="report"/>Review findings</span><Icon name="arrow" size={15}/><span><Icon name="compare"/>Correct &amp; verify</span>
      </div>
      <section className="feed-upload" aria-labelledby="upload-heading">
        <div className="upload-main">
        <h2 id="upload-heading">Import a product feed</h2>
        <p className="muted">Shopify product export or Google Shopping CSV.</p>
        {agency && <label>Client or store name (optional)
          <input value={client} maxLength={100} onChange={(event) => setClient(event.target.value)} />
        </label>}
        <div className="file-picker"><span className="upload-symbol"><Icon name="upload" size={28}/></span>
        <label htmlFor="feed-file">Choose a UTF-8 CSV</label>
        <p>Up to 5 MB and 20,000 data rows</p>
        <input id="feed-file" type="file" accept=".csv,text/csv" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          void load(file.name, () => readCsvFile(file), "upload");
        }} />
        </div><p className="upload-privacy"><Icon name="lock" size={15}/> Your file stays in this browser.</p>
        {loading && <p className="tool-feedback" role="status">Reading CSV…</p>}
        {source && <p className="tool-feedback" role="status">Loaded <strong>{source.name}</strong></p>}
        {error && <p className="tool-feedback" role="alert">{error}</p>}
        </div>
        <div className="sample-picker"><h3>Explore with sample data</h3><p>Choose an example to see how the checker works.</p>
        <div className="sample-actions">
          <button type="button" onClick={() => void load(sampleName, async () => sampleCsv)}><Icon name="report"/> <span>Try sample catalog<small>Explore a basic feed</small></span><Icon name="arrow" size={15}/></button>
          <button type="button" onClick={() => void load(validationSampleName, async () => validationSampleCsv)}><Icon name="alert"/> <span>Try sample with issues<small>Review row-level findings</small></span><Icon name="arrow" size={15}/></button>
          <button type="button" onClick={() => void load("sample-corrections.csv", async () => sampleCsv.replace("19.00 USD", "19.00usd").replaceAll("in_stock", "in-stock"))}><Icon name="compare"/> <span>Try correction sample<small>See the correction workflow</small></span><Icon name="arrow" size={15}/></button>
        </div><div className="sample-links"><a href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleCsv)}`} download={sampleName}>Download sample CSV</a>
          <a href="/sample-report" target="_blank" rel="noopener">View printable sample report</a>
        </div></div>
      </section>
      {source && catalog && (
        <>
          <AuditDashboard key={JSON.stringify(mapping)} aiEnabled={aiEnabled} allowSave={agency} cloudEnabled={cloudEnabled} audit={{
            source: source.name, profile, products: catalog.products, variants: catalog.variants.length, findings,
            client: agency ? client.trim() : undefined,
          }} />
          <CorrectionPanel key={`correction-${JSON.stringify(mapping)}`} feed={source.feed} mapping={mapping} profile={profile} source={source.name}/>
          <details className="workspace-details">
            <summary>Review column mapping</summary>
            <p className="filename">{source.name}</p>
            <div className="mapping">
              {(Object.keys(labels) as Field[]).map((field) => (
                <label key={field}>
                  {labels[field]}
                  <select value={mapping[field]} onChange={(event) => {
                    const column = Number(event.currentTarget.value);
                    setMapping((current) => ({ ...current, [field]: column }));
                  }}>
                    <option value={-1}>Unmapped</option>
                    {source.feed.headers.map((header, index) => (
                      <option value={index} key={index}>{header || `Column ${index + 1}`}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </details>
          <details className="workspace-details">
            <summary>Preview imported catalog</summary>
            <p role="status">
              {catalog.products.toLocaleString()} products · {catalog.variants.length.toLocaleString()} variants
              {catalog.imageRows > 0 && ` · ${catalog.imageRows.toLocaleString()} image-only rows skipped`}
            </p>
            {mapping.productGroup < 0 && <p>Map a product group column to count related variants as one product.</p>}
            {catalog.variants.length > 0 ? (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Imported variant preview">
                <table>
                  <caption>Showing up to 25 variants</caption>
                  <thead><tr><th>CSV row</th><th>Product</th><th>Group</th><th>Offer ID</th><th>SKU</th><th>Options</th><th>Price</th></tr></thead>
                  <tbody>
                    {catalog.variants.slice(0, 25).map((item) => (
                      <tr key={item.row}>
                        <td>{item.row}</td><td>{item.title || "—"}</td><td>{item.productGroup || "—"}</td>
                        <td>{item.offerId || "—"}</td><td>{item.sku || "—"}</td><td>{item.options.join(" / ") || "—"}</td>
                        <td>{[item.price, item.currency].filter(Boolean).join(" ") || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p>No product or variant rows found. Check the feed and mapping.</p>}
          </details>
        </>
      )}
    </>
  );
}
