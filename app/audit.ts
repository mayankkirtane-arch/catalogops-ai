import type { Finding, Profile } from "./validation";

export const guidance = {
  "missing-title": ["Missing title", "A title identifies the offer. Copy the actual product or variant title from the source catalog."],
  "missing-id": ["Missing offer ID", "The feed needs a stable identifier for each offer. Find the ID in the source feed before filling it in."],
  "duplicate-id": ["Duplicate offer ID", "The same ID can make two offers ambiguous. Compare the linked rows and correct the identifier in the source feed."],
  "long-id": ["Offer ID too long", "The ID exceeds the checked length limit. Choose a stable, unique ID within the allowed length."],
  "missing-description": ["Missing description", "A description gives shoppers the details of the product. Use the source description and verify the field mapping."],
  "missing-availability": ["Missing availability", "The feed does not state whether this variant can be purchased. Check its current selling status in the store."],
  "invalid-availability": ["Unsupported availability value", "The feed value could not be matched to a supported availability token. Map the store status to the correct value."],
  "invalid-handle": ["Shopify handle format", "The product handle becomes part of its shop URL. Review unexpected characters and check existing links before making a change."],
  "missing-link": ["Missing product URL", "The offer needs a landing page. Use the URL for the product or specific variant."],
  "invalid-link": ["Product URL format", "The link is not a plain HTTP or HTTPS URL. Compare it with the storefront link for the affected offer."],
  "missing-image": ["Missing image URL", "The feed has no image URL for this offer. Map a product or variant image from the source catalog."],
  "invalid-image": ["Image URL format", "The feed image value is not a plain HTTP or HTTPS URL. Replace it with the image URL from the source catalog."],
  "missing-price": ["Missing price", "The selling price is absent. Check the variant price and the feed mapping before filling it in."],
  "invalid-price": ["Price format", "The price could not be read in the expected format. Confirm the actual selling price and use the amount format shown in the finding."],
  "conflicting-currency": ["Conflicting currencies", "Two currency values disagree. Confirm the intended market and price in the source before correcting the mapping."],
  "invalid-currency": ["Unsupported currency code", "The currency code was not recognized. Confirm the market currency and use its three-letter code."],
  "missing-currency": ["Missing currency", "The amount alone does not identify the currency. Add the correct market currency to the price or mapped currency field."],
  "invalid-gtin": ["GTIN check digit", "The identifier failed a format or check-digit test. Compare it against the product packaging or supplier record before editing it."],
  "missing-variant-dimension": ["Missing variant attributes", "The group lacks values that distinguish its offers. Check the source variants for attributes such as size or color."],
  "duplicate-variant-dimensions": ["Overlapping variant attributes", "Two rows share the same variant values within a group. Compare the linked rows and confirm whether they represent separate variants."],
} as const;

export type CheckCode = keyof typeof guidance;
export type CheckSummary = { code: CheckCode; errors: number; warnings: number };
export type Audit = {
  source: string;
  client?: string;
  profile: Profile;
  products: number;
  variants: number;
  findings: Finding[];
};

export function summarizeFindings(findings: Finding[]) {
  const groups = new Map<CheckCode, CheckSummary>();
  const rows = new Set<number>();
  let errors = 0;
  for (const finding of findings) {
    rows.add(finding.row);
    if (finding.severity === "error") errors++;
    if (!isCheckCode(finding.code)) continue;
    const group = groups.get(finding.code) ?? { code: finding.code, errors: 0, warnings: 0 };
    if (finding.severity === "error") group.errors++;
    else group.warnings++;
    groups.set(finding.code, group);
  }
  return {
    errors, warnings: findings.length - errors, affectedRows: rows.size,
    groups: [...groups.values()].sort((a, b) => b.errors - a.errors || b.warnings - a.warnings || a.code.localeCompare(b.code)),
  };
}

export function isCheckCode(value: unknown): value is CheckCode {
  return typeof value === "string" && Object.hasOwn(guidance, value);
}

export function parsePriority(value: unknown, available: CheckCode[]): CheckCode[] | null {
  if (!Array.isArray(value) || value.length !== Math.min(3, available.length)) return null;
  const allowed = new Set(available);
  if (new Set(value).size !== value.length || !value.every((code) => isCheckCode(code) && allowed.has(code))) return null;
  return value;
}

function csvCell(value: string | number) {
  const text = String(value);
  // Spreadsheet apps can treat CSV cells as formulas even when quoted.
  const escaped = /^(?:\s*[=+\-@＝＋－＠]|[\t\r\n])/.test(text) ? `'${text}` : text;
  return `"${escaped.replaceAll('"', '""')}"`;
}

export function encodeCsv(rows: (string | number)[][]) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function auditCsv(audit: Audit) {
  const { errors, warnings, affectedRows } = summarizeFindings(audit.findings);
  const header = [
    "Source", "Profile", "Products", "Variants", "Errors", "Warnings", "Affected rows",
    "CSV row", "Severity", "Check", "Field", "Observed value", "Recommendation", "Related CSV row",
  ];
  const prefix = [audit.source, audit.profile, audit.products, audit.variants, errors, warnings, affectedRows];
  const rows = audit.findings.map((finding) => [
    ...prefix, finding.row, finding.severity, finding.code, finding.field, finding.value,
    finding.message, finding.relatedRow ?? "",
  ]);
  if (!rows.length) rows.push([...prefix, "", "", "", "", "",
    audit.variants ? "No findings from the checks run." : "No product or variant rows checked.", ""]);
  if (audit.client) {
    header.push("Client or store");
    for (const row of rows) row.push(audit.client);
  }
  return encodeCsv([header, ...rows]);
}
