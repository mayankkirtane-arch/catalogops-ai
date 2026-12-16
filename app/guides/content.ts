export const guides = [
  {
    slug: "invalid-gtin", title: "How to fix an invalid GTIN in Google Merchant Center",
    description: "Trace a failed GTIN check from the Shopping feed back to the specific Shopify variant.",
    example: "A bottle variant exports 4006381333932. The check digit fails. Compare the full number with the manufacturer record before making a correction.",
    steps: [
      "Open the affected Merchant Center item and record its offer ID and submitted GTIN.",
      "Find the matching Shopify variant and compare its barcode with the packaging or manufacturer’s data. Keep leading zeroes when preparing CSV files.",
      "Check whether your feed app passes through the variant barcode or overrides it. Correct the authoritative value and regenerate the feed.",
      "Run the CSV checker again. After the feed refreshes, review the affected item in Merchant Center to verify its status.",
    ],
    limit: "The checker validates the format and check digit. Confirm that the number actually belongs to the variant using the supplier record. If an identifier was never assigned, follow Google’s identifier guidance.",
    source: "https://support.google.com/merchants/answer/12468409",
  },
  {
    slug: "merchant-center-price-mismatch", title: "How to investigate a Merchant Center price mismatch",
    description: "Compare a Shopify variant, the Google Shopping feed, and the exact landing page to identify where the prices diverged.",
    example: "The CSV says 19.00 USD, but the link opens the default variant at 24.00 USD for the same market. Check what the feed link selects before editing the price.",
    steps: [
      "Record the affected offer ID, price, currency, and target market from Merchant Center.",
      "Open the exact submitted URL for that offer. Check that it selects the intended Shopify variant and shows the price in the target market.",
      "Compare the storefront price with your Shopify variant price, feed export, and any feed rules. Check the timing of sales, market conversion, and feed updates.",
      "Correct the source of the mismatch, regenerate the feed, and verify the affected item again after Google processes the update.",
    ],
    limit: "A CSV check can catch malformed amounts and conflicting currency fields. Comparing the feed with the live landing page requires a separate review.",
    source: "https://support.google.com/merchants/answer/12159029",
  },
  {
    slug: "missing-feed-attributes", title: "How to fix missing Google Shopping feed attributes",
    description: "Find empty product fields and determine whether the issue starts in Shopify or in your feed mapping.",
    example: "The exported image_link field is blank while the Shopify product has photos. Check whether the feed rule expects a variant image and what it does when none is assigned.",
    steps: [
      "Note the exact attribute Merchant Center flagged and the offer ID. Open the relevant feed row and check whether the value is blank or mapped to the wrong column.",
      "Check the Shopify source product and the specific variant. Fill missing source data only with verified product information.",
      "Review the mapping in the feed app and confirm which attribute is required for your category and target market.",
      "Export the feed again, run the checker, and review the item in Merchant Center after processing.",
    ],
    limit: "The checker covers common attributes. Category, market, and program-specific requirements still need to be reviewed against Google’s specification.",
    source: "https://support.google.com/merchants/answer/7052112",
  },
];
