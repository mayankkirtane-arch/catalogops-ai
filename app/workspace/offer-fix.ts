import { identify } from "../comparison.ts";
import { suggestMapping, type Mapping } from "../catalog.ts";
import { auditMonitoredFeed, monitorOfferKey, offerRuleLabels } from "./monitor-audit.ts";
import { inspectCatalog } from "./catalog-data.ts";

const ruleFields = {
  price: ["price", "currency"],
  availability: ["availability"],
  link: ["link"],
  image: ["variantImage", "image"],
  title: ["title", "structuredTitle"],
  description: ["description", "structuredDescription"],
  gtin: ["gtin"],
} satisfies Record<keyof typeof offerRuleLabels, (keyof Mapping)[]>;

export function inspectOfferFix(csv: string, issue: {
  feed_offer_key: string;
  feed_rule: string;
  feed_profile: string;
}) {
  const view = inspectCatalog(csv, "", "all");
  const profile = view.feed.shopify ? "shopify" : "google";
  if (profile !== issue.feed_profile || !Object.hasOwn(ruleFields, issue.feed_rule)) return null;
  const rule = issue.feed_rule as keyof typeof ruleFields;
  const matches = view.catalog.variants.filter(variant => {
    const key = identify(variant, profile);
    return key && monitorOfferKey(key) === issue.feed_offer_key;
  });
  if (matches.length !== 1) return null;
  const [offer] = matches;
  const row = view.rows.find(record => record.row === offer.row);
  if (!row) return null;
  const mapping = suggestMapping(view.feed.headers);
  const state = auditMonitoredFeed(csv).offerStates[issue.feed_offer_key]?.[rule];
  const sharedImageRow = profile === "shopify" && rule === "image"
    && !row.values[mapping.variantImage]?.trim() && !row.values[mapping.image]?.trim()
    && offer.image
    ? view.catalog.variants.find(variant => variant.productGroup === offer.productGroup &&
        view.rows.find(record => record.row === variant.row)?.values[mapping.image]?.trim())
    : undefined;
  const fields = ruleFields[rule]
    .filter(field => profile === "google" || (field !== "structuredTitle" && field !== "structuredDescription"))
    .flatMap(field => {
      const column = mapping[field];
      if (column < 0) return [];
      const source = field === "image" && sharedImageRow
        ? view.rows.find(record => record.row === sharedImageRow.row) ?? row
        : row;
      return [{ column, row: source.row, index: source.index, header: view.feed.headers[column], value: source.values[column] ?? "" }];
    });
  return { row: offer.row, label: offerRuleLabels[rule], state, fields };
}
