import { identify } from "../comparison.ts";
import type { inspectCatalog } from "./catalog-data.ts";

type View = ReturnType<typeof inspectCatalog>;
type Cell = { field: string; before?: string; after?: string };
type Change = {
  kind: "Added" | "Removed" | "Edited" | "Unmatched before" | "Unmatched after";
  label: string;
  cells: Cell[];
};

function index(view: View) {
  const { feed, catalog } = view;
  const profile = feed.shopify ? "shopify" : "google";
  const variants = new Map(catalog.variants.map(v => [v.row, v]));
  const headers = feed.headers.map((h, i) => h || `(unnamed column ${i + 1})`);
  const columns = new Map(feed.headers.map((h,i) => [h ? "name:" + h : "blank:" + i,i]));
  const byKey = new Map<string, number | null>();
  const rows = feed.records.map(({ row, values }, i) => {
    const variant = variants.get(row);
    const id = variant && identify(variant, profile);
    const key = id && profile + ":" + id;
    if (key) byKey.set(key, byKey.has(key) ? null : i);
    const label = variant?.offerId || variant?.sku || variant?.productGroup || "No ID";
    return { key, label: `${label} · row ${row}`, values };
  });
  return { headers, columns, byKey, rows };
}

// Compare every source field, including custom columns. Never pair ambiguous IDs by row order.
export function reviewDiff(before: View, after: View) {
  const a = index(before), b = index(after);
  const changes: Change[] = [];
  const added = [...b.columns].filter(([key]) => !a.columns.has(key)).map(([,i]) => b.headers[i]);
  const removed = [...a.columns].filter(([key]) => !b.columns.has(key)).map(([,i]) => a.headers[i]);
  const columns = [...new Set([...a.columns.keys(), ...b.columns.keys()])].map(key => {
    const old = a.columns.get(key), next = b.columns.get(key);
    return { old, next, field: next === undefined ? a.headers[old!] : b.headers[next] };
  });
  const ambiguous = (key: string | undefined) => !key || a.byKey.get(key) === null || b.byKey.get(key) === null;
  for (const { key, label, values } of b.rows) {
    const match = key && a.byKey.get(key);
    if (typeof match !== "number" || ambiguous(key)) {
      changes.push({kind: ambiguous(key) ? "Unmatched after" : "Added", label,
        cells: values.flatMap((after,i) => after ? [{ field: b.headers[i], after }] : [])});
      continue;
    }
    const cells: Cell[] = [];
    for (const {old,next,field} of columns) {
      const before = old === undefined ? undefined : a.rows[match].values[old];
      const after = next === undefined ? undefined : values[next];
      if ((before ?? "") !== (after ?? "")) cells.push({field, before, after});
    }
    if (cells.length) changes.push({kind:"Edited",label,cells});
  }
  for (const {key,label,values} of a.rows) {
    if (key && b.byKey.has(key) && !ambiguous(key)) continue;
    changes.push({kind: ambiguous(key) ? "Unmatched before" : "Removed", label,
      cells: values.flatMap((before,i) => before ? [{field:a.headers[i],before}] : [])});
  }
  return {changes,added,removed};
}
