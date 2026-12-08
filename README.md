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

Phase 1 adds CSV import and preview. The homepage accepts a UTF-8 CSV of up to 5 MiB, 20,000 data rows, and 200 columns. Files stay in the browser. Map **Product group or Shopify handle** to group variants under the same product. Without a group, each imported row counts as one product. Use **Try sample catalog** to preview a synthetic Google Shopping feed with two products and three variants.

Next milestone: deterministic validation rules and a larger synthetic test catalog.
