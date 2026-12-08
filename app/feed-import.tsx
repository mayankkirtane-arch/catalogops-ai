"use client";

import { useMemo, useRef, useState } from "react";
import {
  importCatalog, maxFileBytes, parseFeed, sampleCsv, sampleName, suggestMapping,
  type Feed, type Field, type Mapping,
} from "./catalog";
import { validateCatalog } from "./validation";
import { validationSampleCsv, validationSampleName } from "./validation-sample";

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

export default function FeedImport() {
  const [source, setSource] = useState<{ name: string; feed: Feed }>();
  const [mapping, setMapping] = useState<Mapping>(suggestMapping([]));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const catalog = useMemo(() => source && importCatalog(source.feed, mapping), [source, mapping]);
  const profile = source?.feed.shopify ? "shopify" : "google";
  const findings = useMemo(() => catalog ? validateCatalog(catalog.variants, profile) : [], [catalog, profile]);
  const errors = findings.filter(({ severity }) => severity === "error").length;
  const affectedRows = new Set(findings.map(({ row }) => row)).size;

  async function load(name: string, read: () => Promise<string>) {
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
    } catch (failure) {
      if (request.current === id) setError(failure instanceof Error ? failure.message : "Unable to read the CSV.");
    } finally {
      if (request.current === id) setLoading(false);
    }
  }

  return (
    <>
      <p>Import a Shopify product export or Google Shopping CSV. Your file stays in this browser.</p>
      <section aria-labelledby="upload-heading">
        <h2 id="upload-heading">Import a product feed</h2>
        <label htmlFor="feed-file">Choose a UTF-8 CSV (up to 5 MB and 20,000 data rows)</label>
        <input id="feed-file" type="file" accept=".csv,text/csv" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          void load(file.name, async () => {
            if (!/\.csv$/i.test(file.name)) throw new Error("Choose a file with the .csv extension.");
            if (file.size > maxFileBytes) throw new Error("Choose a CSV no larger than 5 MB.");
            const bytes = await file.arrayBuffer();
            try {
              return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
            } catch {
              throw new Error("Save the file as UTF-8 CSV and try again.");
            }
          });
        }} />
        <div className="actions">
          <button type="button" onClick={() => void load(sampleName, async () => sampleCsv)}>Try sample catalog</button>
          <button type="button" onClick={() => void load(validationSampleName, async () => validationSampleCsv)}>Try sample with issues</button>
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleCsv)}`} download={sampleName}>Download sample CSV</a>
        </div>
        {loading && <p role="status">Reading CSV…</p>}
        {error && <p role="alert">{error}</p>}
      </section>
      {source && catalog && (
        <>
          <section aria-labelledby="mapping-heading">
            <h2 id="mapping-heading">Column mapping</h2>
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
          </section>
          <section aria-labelledby="preview-heading">
            <h2 id="preview-heading">Catalog preview</h2>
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
          </section>
          <section aria-labelledby="validation-heading">
            <h2 id="validation-heading">Feed checks</h2>
            <p>{profile === "shopify" ? "Shopify export checks" : "Google Shopping feed checks"}. Results are based on the CSV and its column mapping.</p>
            <p role="status">{findings.length
              ? `${errors} errors · ${findings.length - errors} warnings · ${affectedRows} affected CSV rows`
              : catalog.variants.length ? "No issues found by these checks." : "There are no product or variant rows to check."}</p>
            {findings.length > 0 && (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Feed findings">
                <table>
                  <caption>{findings.length > 50 ? `Showing the first 50 of ${findings.length} findings` : "Findings by CSV row"}</caption>
                  <thead><tr><th>CSV row</th><th>Severity</th><th>Field</th><th>Value in feed</th><th>Finding</th></tr></thead>
                  <tbody>
                    {findings.slice(0, 50).map((finding) => (
                      <tr key={`${finding.row}-${finding.code}`}>
                        <td>{finding.row}</td><td>{finding.severity === "error" ? "Error" : "Warning"}</td>
                        <td>{finding.field}</td><td>{finding.value || "Blank"}</td>
                        <td>{finding.message}{finding.relatedRow !== undefined && ` See CSV row ${finding.relatedRow}.`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
