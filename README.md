# CatalogOps AI

CatalogOps AI will be a public product feed auditor for Shopify merchants and Google Shopping agencies. The launch goal is to acquire the first paying customer through organic search.

## Development

Use Node.js 24 LTS. The tests use Node's built-in TypeScript support.

```sh
npm install
npm test
npm run lint
npm run typecheck
npm run build
npm run dev
```

The development server defaults to http://localhost:3000. Phase 0 requires no credentials.

## First release

A visitor can upload a CSV or run a synthetic sample, see findings backed by affected rows and field values, download an audit, and request paid help. Report feed-level findings from the data supplied. Live Merchant Center eligibility requires a later integration.

| Phase | Deliverable |
| --- | --- |
| 0 | App Router baseline and development checks |
| 1 | CSV import, sample catalog, attribute mapping and import errors |
| 2 | Deterministic feed checks, tested against at least 100 synthetic products with documented expected findings |
| 3 | Audit results, CSV export, sample report and evidence-based explanations |
| 4 | Public website, search pages and audit inquiry |
| 5 | End-to-end verification and approved launch |

Client workspaces, read-only integrations, monitoring, and managed fixes follow the first release.

## Status

Phase 1 adds CSV import and preview. The free checker at `/feed-checker` accepts a UTF-8 CSV of up to 5 MiB, 20,000 data rows, and 200 columns. Files stay in the browser. Map **Product group or Shopify handle** to group variants under the same product. Without a group, each imported row counts as one product. Use **Try sample catalog** to preview a synthetic Google Shopping feed with two products and three variants.

Phase 2 checks the imported rows against a Google Shopping or Shopify profile, inferred from the CSV headers. The rules cover common missing attributes, URLs, availability, price and currency, GTIN check digits, duplicate offer IDs, and inconsistencies within variant groups. Blank GTINs are allowed because the file cannot establish whether an identifier exists. Checks use the CSV only and do not fetch URLs or verify Merchant Center status.

### Validation sample

**Try sample with issues** imports 121 products and 123 variants. Expect 12 errors and 2 warnings across 14 CSV rows. Row numbers include the header.

| CSV rows | Expected findings |
| --- | --- |
| 2–5 | Missing title, malformed price, invalid GTIN check digit, duplicate offer ID |
| 6–9 | Missing currency, invalid availability, malformed product URL, missing image |
| 10–13 | Missing description, missing offer ID, unknown currency, conflicting currencies |
| 123–124 | Missing color within the group, duplicate color within the group |

Rule references: [Google product data specification](https://support.google.com/merchants/answer/7052112), [Google GTIN formatting](https://support.google.com/merchants/answer/6324461), and [Shopify product CSV documentation](https://help.shopify.com/en/manual/products/import-export/using-csv).

### Audit and report

Phase 3 adds an audit dashboard with severity and check filters, pagination, evidence-based guidance, and a CSV that exports all findings independently of the filters. On the homepage, open **View printable sample report** and choose **Print or save PDF** for a synthetic client report.

The default review order sorts checks by errors and warnings. For optional AI prioritization in development, copy .env.example to .env.local and set the server-side OpenAI key. **Ask AI to prioritize** then sends only known check codes and counts to the OpenAI Responses API. The app validates the returned codes and displays its own guidance and evidence. Without a key, or if the provider fails, the built-in review order remains available. The endpoint limits calls per server process; keep the key unset on a public deployment until shared rate limits and a usage budget are configured.

### Public site and inquiries

Phase 4 adds the homepage, free checker, paid audit, white-label agency pilot, and three Merchant Center troubleshooting guides. Set `SITE_URL` to the canonical HTTPS origin before building an approved public release. This enables canonical URLs and the sitemap. Builds without that setting send noindex tags and disallow crawling.

Configure `AUDIT_INQUIRY_WEBHOOK_URL` with a private HTTPS receiver that records requests or delivers them to the operator before returning 2xx. Optionally authenticate with `AUDIT_INQUIRY_WEBHOOK_TOKEN`. The server sends JSON with `service` (store or agency), `name`, `email`, and `details`. With no receiver, the form reports that delivery is unavailable. No payment is collected. The introductory audit pricing and one-store scope are offer hypotheses.

Browser conversion events are available on `window.dataLayer`: `feed_scan_completed` (kind and profile) and `audit_inquiry_received` (service). Connect your analytics provider before launch to collect them. The events carry no feed or contact details.

Next milestone: end-to-end verification with the configured receiver, Search Console setup, and approved deployment.
