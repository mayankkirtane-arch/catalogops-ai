# CatalogOps AI

CatalogOps AI will be a public product feed auditor for Shopify merchants and Google Shopping agencies. The launch goal is to acquire the first paying customer through organic search.

## Development

Use Node.js 20.9 or later.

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

Phase 0 started on `phase-0/setup`. Dependency installation, framework checks, and local startup require npm registry access.  The next feature is Phase 1 CSV import.
