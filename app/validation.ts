import type { importCatalog } from "./catalog";

type Variant = ReturnType<typeof importCatalog>["variants"][number];
export type Profile = "google" | "shopify";
export type Finding = {
  code: string;
  severity: "error" | "warning";
  row: number;
  field: string;
  value: string;
  message: string;
  relatedRow?: number;
};

const currencies = new Set(Intl.supportedValuesOf("currency"));
const availabilityValues = new Set(["in_stock", "out_of_stock", "preorder", "backorder"]);
const gtinLength = /^(?:\d{8}|\d{12,14})$/;

function validGtin(digits: string) {
  if (!gtinLength.test(digits) || /^0+$/.test(digits)) return false;
  const checksum = Array.from(digits).reverse().reduce(
    (sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 1 : 3), 0,
  );
  return checksum % 10 === 0;
}

function validWebUrl(value: string) {
  if (!/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}

export function validateCatalog(variants: Variant[], profile: Profile): Finding[] {
  const findings: Finding[] = [];
  const offerRows = new Map<string, number>();
  const groups = new Map<string, Variant[]>();

  for (const item of variants) {
    const add = (code: string, field: string, value: string, message: string, severity: Finding["severity"] = "error", relatedRow?: number) =>
      findings.push({ code, field, value, message, severity, relatedRow, row: item.row });

    const title = item.title || (profile === "google" && item.structuredTitle);
    if (!title) add("missing-title", "Title", "", "Add the product title.");
    if (profile === "google") {
      if (!item.offerId) {
        add("missing-id", "Offer ID", "", "Provide a unique ID for this offer.");
      } else {
        const previous = offerRows.get(item.offerId);
        if (previous === undefined) offerRows.set(item.offerId, item.row);
        else add("duplicate-id", "Offer ID", item.offerId, "This offer ID appears more than once in the file.", "error", previous);
        if (Array.from(item.offerId).length > 50) add("long-id", "Offer ID", item.offerId, "Use at most 50 characters for the offer ID.");
      }
      if (!item.description && !item.structuredDescription) add("missing-description", "Description", "", "Add a product description.");
      if (!item.availability) {
        add("missing-availability", "Availability", "", "Specify whether the offer is in stock, out of stock, a preorder, or a backorder.");
      } else if (!availabilityValues.has(item.availability.toLowerCase().replace(/\s+/g, "_"))) {
        add("invalid-availability", "Availability", item.availability, "Use in_stock, out_of_stock, preorder, or backorder.");
      }
    } else if (item.productGroup && !/^[a-z0-9-]+$/i.test(item.productGroup)) {
      add("invalid-handle", "Shopify handle", item.productGroup, "Use letters, numbers, and hyphens in the URL handle.", "warning");
    }

    for (const [key, label] of [["link", "Product URL"], ["image", "Image URL"]] as const) {
      const value = item[key];
      if (!value && profile === "google") add(`missing-${key}`, label, "", `Provide the ${label.toLowerCase()}.`);
      else if (value && !validWebUrl(value)) add(`invalid-${key}`, label, value, "Enter a full HTTP or HTTPS URL.");
    }

    if (!item.price) {
      add("missing-price", "Price", "", "Add the selling price.", profile === "google" ? "error" : "warning");
    } else {
      const price = /^(\d+(?:\.\d+)?)(?:\s+([a-z]{3}))?$/i.exec(item.price);
      if (!price || !Number.isFinite(Number(price[1])) || (profile === "shopify" && price[2])) {
        add("invalid-price", "Price", item.price, profile === "google"
          ? "Use a numeric amount with a decimal point and a currency code, for example 19.00 USD."
          : "Use a numeric amount with a decimal point and no currency symbol or code, for example 19.00.");
      } else {
        const inline = price[2]?.toUpperCase();
        const separate = item.currency.toUpperCase();
        const currency = inline || separate;
        if (inline && separate && inline !== separate) {
          add("conflicting-currency", "Currency", `${inline} / ${separate}`, "Use the same currency in the price and currency columns.");
        } else if (currency && !currencies.has(currency)) {
          add("invalid-currency", "Currency", currency, "Use a supported three-letter currency code.");
        } else if (!currency && profile === "google") {
          add("missing-currency", "Currency", "", "Add a currency code to the price or map a currency column.");
        }
      }
    }

    if (item.gtin) {
      const codes = item.gtin.split(",").map((value) => value.replace(/[\s-]/g, ""));
      // Shopify barcodes can use identifiers other than GTIN.
      const candidates = profile === "google" ? codes : codes.filter((code) => gtinLength.test(code));
      if (candidates.some((code) => !validGtin(code))) {
        add("invalid-gtin", "GTIN", item.gtin, "Check the identifier and its check digit against the barcode on the product.",
          profile === "google" ? "error" : "warning");
      }
    }
    if (item.productGroup) {
      const group = groups.get(item.productGroup);
      if (group) group.push(item);
      else groups.set(item.productGroup, [item]);
    }
  }

  for (const [group, items] of groups) {
    if (items.length < 2) continue;
    const expected = new Set(items.flatMap((item) => item.dimensions.filter(({ value }) => value).map(({ key }) => key)));
    const seen = new Map<string, number>();
    for (const item of items) {
      const missing = item.dimensions.filter(({ key, value }) => expected.has(key) && !value).map(({ key }) => key);
      if (missing.length || expected.size === 0) {
        if (profile === "google" || missing.length) findings.push({
          code: "missing-variant-dimension", severity: "warning", row: item.row, field: "Variant attributes",
          value: group, message: missing.length
            ? `Fill in the variant values used elsewhere in this group (${missing.join(", ")}).`
            : "Add a distinguishing attribute, such as size or color, to offers in this group.",
        });
        continue;
      }
      const signature = JSON.stringify(item.dimensions.filter(({ key }) => expected.has(key)).map(({ value }) => value.toLowerCase()));
      const previous = seen.get(signature);
      if (previous === undefined) seen.set(signature, item.row);
      else findings.push({
        code: "duplicate-variant-dimensions", severity: "warning", row: item.row, field: "Variant attributes",
        value: item.dimensions.map(({ value }) => value).filter(Boolean).join(" / "), relatedRow: previous,
        message: "Another offer in this product group has the same variant values.",
      });
    }
  }
  return findings.sort((first, second) => first.row - second.row);
}
