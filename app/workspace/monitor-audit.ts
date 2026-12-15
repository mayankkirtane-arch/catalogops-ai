import { createHash } from "node:crypto";
import { importCatalog, parseFeed, suggestMapping } from "../catalog.ts";
import { validateCatalog } from "../validation.ts";
import { summarizeFindings, type CheckCode } from "../audit.ts";
import { identify } from "../comparison.ts";

type Offer = { hash: string; issues: string[] };
export type MonitorSnapshot = { profile: "google" | "shopify"; offers: Record<string, Offer>; ambiguous?: string[] };
export type MonitorSummary = {
  products: number; variants: number; errors: number; warnings: number; affectedRows: number; health: number;
  priorities?: {codes:CheckCode[]; source:string};
  output?: {message:string; ready:boolean; edits:{row:number;field:string;before:string;after:string}[]};
  baseline: boolean; added: number; removed: number; changed: number; introduced: number; cleared: number; unmatched: number;
  findings: { row: number; severity: string; message: string; value: string }[];
};
const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0,32);

export const monitorOfferKey = hash;

const offerRules = {
  price: ["missing-price", "invalid-price", "conflicting-currency", "invalid-currency", "missing-currency"],
  availability: ["missing-availability", "invalid-availability"],
  link: ["missing-link", "invalid-link"],
  image: ["missing-image", "invalid-image"],
  title: ["missing-title"],
  description: ["missing-description"],
  gtin: ["invalid-gtin"],
} as const;

export const offerRuleLabels = {
  price: "Price or currency", availability: "Availability", link: "Product URL",
  image: "Image URL", title: "Title", description: "Description", gtin: "GTIN",
};

export function auditMonitoredFeed(csv: string, previous?: MonitorSnapshot) {
  const feed = parseFeed(csv);
  const mapping = suggestMapping(feed.headers);
  const profile = feed.shopify ? "shopify" : "google";
  if (mapping[feed.shopify ? "productGroup" : "offerId"] < 0 || !feed.records.length) {
    throw new Error("Feed needs data rows and a recognized offer ID or Shopify handle column.");
  }
  const catalog = importCatalog(feed, mapping);
  if (!catalog.variants.length) throw new Error("The feed contains no product variants.");
  const findings = validateCatalog(catalog.variants, profile);
  const counts = summarizeFindings(findings);
  const rows = new Map<number, Set<string>>();
  const rowErrors = new Map<number, Map<string, string>>();
  for (const finding of findings) {
    const codes = rows.get(finding.row) ?? new Set<string>();
    codes.add(`${finding.severity}:${finding.code}`); rows.set(finding.row,codes);
    if (finding.severity === "error") {
      const errors = rowErrors.get(finding.row) ?? new Map<string, string>();
      errors.set(finding.code, finding.message);
      rowErrors.set(finding.row, errors);
    }
  }
  const identities = catalog.variants.map(variant => identify(variant,profile));
  const occurrences = new Map<string,number>();
  for (const key of identities) if (key) occurrences.set(key,(occurrences.get(key) ?? 0)+1);
  const offers: Record<string, Offer> = Object.create(null);
  const offerStates: Record<string, Record<string, string | null>> = Object.create(null);
  const introducedIssues: { offer: string; rule: string; title: string; detail: string }[] = [];
  let unmatched = 0;
  catalog.variants.forEach((variant,index) => {
    const key = identities[index];
    if (!key || occurrences.get(key) !== 1) { unmatched++; return; }
    const { row, ...values } = variant;
    const offer = hash(key);
    offers[offer] = { hash: hash(JSON.stringify(values)), issues: [...(rows.get(row) ?? [])].sort() };
    const states: Record<string, string | null> = {};
    offerStates[offer] = states;
    const prior = previous?.profile === profile ? previous.offers[offer] : undefined;
    const errors = rowErrors.get(row);
    const present = {
      price: variant.price, availability: variant.availability, link: variant.link,
      image: variant.image, title: variant.title || (profile === "google" && variant.structuredTitle),
      description: variant.description || (profile === "google" && variant.structuredDescription),
      gtin: variant.gtin,
    };
    for (const rule of Object.keys(offerRules) as (keyof typeof offerRules)[]) {
      const codes: readonly string[] = offerRules[rule];
      const code = codes.find(candidate => errors?.has(candidate));
      if (!code) {
        // Missing optional values and warnings do not confirm a previously flagged value was fixed.
        if (present[rule] && !codes.some(candidate => rows.get(row)?.has(`warning:${candidate}`))) states[rule] = null;
        continue;
      }
      const detail = `Row ${row}: ${errors!.get(code)}`;
      states[rule] = detail;
      if (prior && !codes.some(candidate => prior.issues.includes(`error:${candidate}`))) {
        const label = (profile === "google" ? variant.offerId : variant.sku || variant.productGroup).slice(0, 85);
        introducedIssues.push({ offer, rule, title: `${offerRuleLabels[rule]} error · ${label}`, detail });
      }
    }
  });
  const ambiguous = [...occurrences].filter(([,count])=>count>1).map(([key])=>hash(key));
  const snapshot: MonitorSnapshot = { profile, offers, ambiguous };
  const baseline = !previous || previous.profile !== profile;
  const summary: MonitorSummary = {
    products: catalog.products, variants: catalog.variants.length,
    errors: counts.errors, warnings: counts.warnings, affectedRows: counts.affectedRows,
    health: Math.round(100 * (1 - counts.affectedRows / catalog.variants.length)),
    baseline, added:0, removed:0, changed:0, introduced:0, cleared:0, unmatched,
    findings: findings.slice().sort((a,b) => Number(b.severity === "error") - Number(a.severity === "error")).slice(0,10)
      .map(({row,severity,message,value}) => ({row,severity,message:message.slice(0,500),value:value.slice(0,160)})),
  };
  if (!baseline && previous) {
    const oldAmbiguous=new Set(previous.ambiguous ?? []);
    const newAmbiguous=new Set(ambiguous);
    for (const [key,offer] of Object.entries(offers)) {
      if (oldAmbiguous.has(key)) continue;
      const before = previous.offers[key];
      if (!before) { summary.added++; summary.introduced += offer.issues.length; continue; }
      if (before.hash !== offer.hash) summary.changed++;
      summary.introduced += offer.issues.filter(code => !before.issues.includes(code)).length;
      summary.cleared += before.issues.filter(code => !offer.issues.includes(code)).length;
    }
    summary.removed = Object.keys(previous.offers).filter(key => !offers[key] && !newAmbiguous.has(key)).length;
  }
  return { snapshot, summary, offerStates, introducedIssues, groups:counts.groups };
}
