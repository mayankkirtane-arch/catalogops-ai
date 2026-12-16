import type { importCatalog } from "./catalog";
import type { Finding, Profile } from "./validation";

type Variant = ReturnType<typeof importCatalog>["variants"][number];
export type Snapshot = { profile: Profile; variants: Variant[]; findings: Finding[] };
export type Outcome = "introduced" | "cleared" | "remaining" | "added" | "removed" | "unmatched";

export type Evidence = {
  outcome: Outcome;
  offer: string;
  beforeRow?: number;
  afterRow?: number;
  before?: Finding;
  after?: Finding;
  beforeValue?: string;
  afterValue?: string;
  note?: string;
};

export function identify(variant: Variant, profile: Profile) {
  if (profile === "google") return variant.offerId || undefined;
  const options = variant.dimensions.filter(({ value }) => value)
    .map(({ key, value }) => [key.replace(/^option_/, "option"), value.toLowerCase()]).sort();
  if (!variant.productGroup) return undefined;
  if (options.length) return JSON.stringify(["options", variant.productGroup, options]);
  if (variant.sku) return JSON.stringify(["sku", variant.productGroup, variant.sku]);
  return undefined;
}

function index(snapshot: Snapshot) {
  const offers = new Map<string, Variant[]>();
  const unkeyed: Variant[] = [];
  const issues = new Map<number, Map<string, Finding>>();
  for (const variant of snapshot.variants) {
    const key = identify(variant, snapshot.profile);
    if (!key) {
      unkeyed.push(variant);
      continue;
    }
    const rows = offers.get(key);
    if (rows) rows.push(variant);
    else offers.set(key, [variant]);
  }
  for (const issue of snapshot.findings) {
    let row = issues.get(issue.row);
    if (!row) {
      row = new Map();
      issues.set(issue.row, row);
    }
    row.set(issue.code, issue);
  }
  return { offers, unkeyed, issues };
}

function offerLabel(variant: Variant) {
  return variant.offerId || [variant.productGroup, variant.options.join(" / "), variant.sku].filter(Boolean).join(" · ")
    || variant.title || "Unidentified offer";
}

function observedValue(variant: Variant, finding: Finding) {
  switch (finding.field) {
    case "Offer ID": return variant.offerId;
    case "Title": return variant.title || variant.structuredTitle;
    case "Description": return variant.description || variant.structuredDescription;
    case "Price": return variant.price;
    case "Currency": return variant.currency || variant.price.match(/\s([A-Z]{3})$/i)?.[1] || "";
    case "Availability": return variant.availability;
    case "Shopify handle": return variant.productGroup;
    case "Product URL": return variant.link;
    case "Image URL": return variant.image;
    case "GTIN": return variant.gtin;
    case "Variant attributes": return variant.dimensions.map(({ key, value }) => `${key}=${value}`).join(" / ");
    default: return undefined;
  }
}

export function compareSnapshots(baseline: Snapshot, revision: Snapshot) {
  if (baseline.profile !== revision.profile) throw new Error("Choose two exports of the same type: Shopify or Google Shopping.");
  const before = index(baseline);
  const after = index(revision);
  const evidence: Evidence[] = [];
  const counts: Record<Outcome, number> = { introduced: 0, cleared: 0, remaining: 0, added: 0, removed: 0, unmatched: 0 };
  let matched = 0;
  let revisionErrors = 0;
  let newOfferErrors = 0;

  function add(item: Evidence) {
    counts[item.outcome]++;
    evidence.push(item);
  }

  for (const item of before.unkeyed) add({
    outcome: "unmatched", offer: offerLabel(item), beforeRow: item.row, note: "Baseline row has no stable offer identity.",
  });
  for (const item of after.unkeyed) add({
    outcome: "unmatched", offer: offerLabel(item), afterRow: item.row, note: "Revised row has no stable offer identity.",
  });

  for (const key of new Set([...before.offers.keys(), ...after.offers.keys()])) {
    const oldRows = before.offers.get(key) ?? [];
    const newRows = after.offers.get(key) ?? [];
    const original = oldRows[0];
    const updated = newRows[0];
    const offer = offerLabel(updated ?? original);
    if (oldRows.length > 1 || newRows.length > 1) {
      for (const row of oldRows) add({ outcome: "unmatched", offer, beforeRow: row.row, note: "Identity occurs more than once in one of the feeds." });
      for (const row of newRows) add({ outcome: "unmatched", offer, afterRow: row.row, note: "Identity occurs more than once in one of the feeds." });
      continue;
    }
    if (!original || !updated) {
      if (updated) newOfferErrors += [...(after.issues.get(updated.row)?.values() ?? [])].filter(({ severity }) => severity === "error").length;
      add({ outcome: updated ? "added" : "removed", offer, beforeRow: original?.row, afterRow: updated?.row,
        note: updated ? "Offer appears only in the revised feed." : "Offer is absent from the revised feed. Its old findings are not counted as fixed." });
      continue;
    }
    matched++;
    const oldIssues = before.issues.get(original.row);
    const newIssues = after.issues.get(updated.row);
    for (const code of new Set([...(oldIssues?.keys() ?? []), ...(newIssues?.keys() ?? [])])) {
      const previous = oldIssues?.get(code);
      const next = newIssues?.get(code);
      const check = previous ?? next;
      if (!check) continue;
      const outcome = previous ? next ? "remaining" : "cleared" : "introduced";
      if (next?.severity === "error" && (outcome === "introduced" || previous?.severity === "warning")) revisionErrors++;
      add({
        outcome, offer, beforeRow: original.row, afterRow: updated.row, before: previous, after: next,
        beforeValue: previous?.value ?? observedValue(original, check),
        afterValue: next?.value ?? observedValue(updated, check),
      });
    }
  }
  return { counts, evidence, matched, revisionErrors, newOfferErrors,
    revisedErrors: revision.findings.filter(({ severity }) => severity === "error").length };
}
