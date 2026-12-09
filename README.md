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

A visitor can upload a CSV or run a synthetic sample, see findings backed by affected rows and field values, and download an audit. Live Merchant Center eligibility requires a later integration.

| Phase | Deliverable |
| --- | --- |
| 0 | App Router baseline and development checks |
| 1 | CSV import, sample catalog, attribute mapping and import errors |
| 2 | Deterministic feed checks, tested against at least 100 synthetic products with documented expected findings |
| 3 | Audit results, CSV export, sample report and evidence-based explanations |
| 4 | Public website, search pages, and self-serve agency checker |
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

### Public site and agency checker

Phase 4 adds the homepage, free checker, self-serve agency checker, and three Merchant Center troubleshooting guides. Set `SITE_URL` to the canonical HTTPS origin before building an approved public release. This enables canonical URLs and the sitemap. Builds without that setting send noindex tags and disallow crawling.

On `/agencies`, enter an optional client or store name, check one CSV at a time, and download the labeled report. The uploaded file and label stay in the browser during the check. Download the report before starting another audit or refreshing the page.

The browser emits `feed_scan_completed` on `window.dataLayer` with the scan kind and profile. Connect your analytics provider before launch to collect this event. It contains no feed or client details.

Next milestone: end-to-end verification, Search Console setup, and approved deployment.

### Verify revisions

Open `/compare` and choose two exports of the same type. The revision review uses a browser worker to validate both files and match Google offers by ID or Shopify variants by handle and option values (falling back to SKU within the handle). Ambiguous, unidentified, and removed rows are reported separately from cleared findings. Use the sample comparison to see one cleared GTIN finding, one new price error, one remaining issue, one added offer, and one removed offer.

Both CSV workflows process uploaded data locally. Concurrent visitors do not submit feed-validation jobs to a shared server. Hosting capacity should be verified against the deployed site before publishing a production capacity claim.

### Client projects

Open `/clients`, create one project per store, and start an audit or revision review from that project. Use **Save report** to add the result to report history. The workspace saves summary counts and the downloadable CSV in IndexedDB; it does not keep the original uploaded files. Reports stay in that browser and site origin across refreshes. Export copies before clearing site data or switching devices.

### Shared agency workspace

Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `.env.local` for a dedicated Turso database. For development, a `file:./catalogops-dev.db` URL works without a token. Set `BETTER_AUTH_URL` to the app’s origin and generate a server-only secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Put the result in `BETTER_AUTH_SECRET`.

- For Google, create an OAuth client of type **Web application** in Google Auth Platform. Add `http://localhost:3000/api/auth/callback/google` to **Authorized redirect URIs**, then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. For deployment, add the same callback path on your public HTTPS domain and set `BETTER_AUTH_URL` to that origin.
- For email codes, configure an SMTP sender with `SMTP_URL` and `SMTP_FROM`. For example, use `smtps://username:password@smtp.example.com:465` with URL-encoded credentials and a sender address authorized by your provider.

Run `npm run db:migrate` to initialize both schemas. Restart the development server or rebuild the deployment. The account pages show each method once its settings are present.

Open `/signup` to create an account with Google or a work email and one-time code. Returning users can sign in at `/workspace`. After verification, create an agency and add a client, or enter the invitation code from your team’s owner. Owners can issue a seven-day, single-use invitation code bound to a verified teammate email, change teammate roles, and revoke access. Editors can create clients, save reports, and update issues. Viewers can read and download agency reports. The server derives identity from the authenticated session and checks agency membership in every shared-data query. Database tokens, Google client secrets, and SMTP credentials stay on the server.

Run a new audit or comparison and choose **Save to shared workspace** to upload the generated findings CSV (up to 2 MiB) and its summary. The original feed file stays on your device. Browser-only history remains separate. Set an issue to **Resolved** after reviewing the result and selecting a shared revision review from the same client.
