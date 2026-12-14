import { importCatalog, suggestMapping, type Feed, type Field } from "../catalog.ts";
import { applyCellEdits, suggestCorrections } from "../corrections.ts";
import { identify } from "../comparison.ts";
import { validateCatalog, type Profile } from "../validation.ts";

export const bulkFields = ["price", "currency", "availability", "title", "description", "link", "image", "variantImage", "gtin"] as const satisfies readonly Field[];
export const bulkLimit = 100;

export function bulkOfferOptions(feed: Feed) {
  const mapping = suggestMapping(feed.headers);
  const profile: Profile = feed.shopify ? "shopify" : "google";
  const { variants } = importCatalog(feed, mapping);
  const keys = variants.map(variant => identify(variant, profile));
  const counts = new Map<string, number>();
  for (const key of keys) if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  const findings = validateCatalog(variants, profile);
  const byRow = new Map<number, string[]>();
  for (const finding of findings) {
    const fields = byRow.get(finding.row) ?? [];
    fields.push(finding.field);
    byRow.set(finding.row, fields);
  }
  const offers = variants.flatMap((variant, index) => {
    const key = keys[index];
    return key && counts.get(key) === 1 ? [{
      row: variant.row,
      label: (feed.shopify ? variant.sku || [variant.productGroup, ...variant.options].join(" / ") : variant.offerId).slice(0, 120),
      findings: [...new Set(byRow.get(variant.row) ?? [])].join(", "),
    }] : [];
  });
  const columns = bulkFields.map(field => mapping[field]).filter(column =>
    column >= 0 && Object.values(mapping).filter(value => value === column).length === 1);
  return { offers, columns, mapping, profile, findings };
}

export type BulkFixInput = { rows: number[]; mode: "format" | "replace"; column: number; value: string };

export function prepareBulkFix(feed: Feed, input: BulkFixInput) {
  const { offers, columns, mapping, profile, findings } = bulkOfferOptions(feed);
  const selected = new Set(input.rows);
  const eligible = new Set(offers.map(offer => offer.row));
  if (!selected.size || selected.size > bulkLimit || input.rows.some(row => !eligible.has(row))) {
    throw new Error("Select up to 100 uniquely identified offers.");
  }
  if (input.mode !== "format" && input.mode !== "replace") throw new Error("Choose an edit mode.");
  if (input.mode === "replace" && (!columns.includes(input.column) || input.value.length > 10000 || input.value.includes("\0"))) {
    throw new Error("Choose a supported column and a valid replacement value.");
  }
  if (input.mode === "replace" && !input.value.trim()) throw new Error("Enter a value to apply to the selected offers.");
  const edits = input.mode === "format"
    ? suggestCorrections(feed, mapping, profile, selected)
    : feed.records.filter(row => selected.has(row.row) && row.values[input.column] !== input.value)
      .map(row => ({ row: row.row, column: input.column, before: row.values[input.column], after: input.value }));
  const draft = applyCellEdits(feed, edits);
  const after = validateCatalog(importCatalog(draft, mapping).variants, profile);
  const count = (list: typeof findings, severity: "error" | "warning") =>
    list.filter(finding => selected.has(finding.row) && finding.severity === severity).length;
  return { draft, edits, beforeErrors: count(findings, "error"), afterErrors: count(after, "error"),
    beforeWarnings: count(findings, "warning"), afterWarnings: count(after, "warning") };
}
