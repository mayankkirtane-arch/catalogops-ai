export const tools = [
  {
    slug:"shopify-feed-checker",
    title:"Shopify product CSV checker",
    description:"Check a Shopify product export for common catalog and feed issues, then review the affected rows before updating your store.",
    steps:[
      "Export your products from Shopify as a CSV. Keep a copy of the original export.",
      "Open the free checker, upload the CSV and confirm the column mapping for your product and variant fields.",
      "Review the findings by row. Verify prices, identifiers and images against your source catalog before making changes.",
      "Export your corrections and review the file before importing it into Shopify. Check a small sample after import.",
    ],
    example:"If two variants share an identifier in your export, check whether the rows represent the same offer or distinct variants before changing any IDs.",
    limit:"The free checker works on uploaded CSV data in your browser. It does not connect to or update your Shopify store.",
    guide:"invalid-gtin",
  },
  {
    slug:"google-shopping-feed-checker",
    title:"Google Shopping feed CSV checker",
    description:"Review a Google Shopping product CSV for common attribute, price and identifier issues before submitting an updated feed.",
    steps:[
      "Download or export the product feed you intend to submit as a CSV.",
      "Upload it to the free checker and confirm the mapping of offer IDs, prices and other attributes.",
      "Review errors and warnings by row. Compare the flagged values with your source catalog and landing pages.",
      "Correct the source data, check the revised export and review the processed items in Merchant Center after submission.",
    ],
    example:"If a feed price differs from the landing page, check the exact offer URL, target market and currency before changing the source price.",
    limit:"A CSV audit cannot confirm live landing-page prices or Google approval. Review Merchant Center diagnostics after processing.",
    guide:"merchant-center-price-mismatch",
  },
] as const;
