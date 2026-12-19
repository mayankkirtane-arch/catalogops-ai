# CatalogOps AI

CatalogOps AI will be a public product feed auditor for Shopify merchants and Google Shopping agencies. The launch goal is to acquire the first paying customer through organic search.

## Vercel feed pilot

Deploy this repository as a Next.js project with the repository root as the Vercel root directory. Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and either the Google login credentials or SMTP credentials in the Vercel production environment. `BETTER_AUTH_URL` and `SITE_URL` must use the deployed HTTPS origin. Set `CRON_SECRET` to a fresh random value of at least 32 characters; keep all secrets server-side. Run the database migrations before enabling the production workspace.

`vercel.json` invokes `/api/cron/feeds` at 16:00 UTC daily. The endpoint checks due feeds using the same lease and URL protections as the local worker. Vercel Cron runs on production deployments only. On Vercel Hobby, cron can run only daily with coarse timing, so 6-hour and 12-hour monitor settings require a more frequent scheduler or a Pro plan. The other worker tasks (reports, store sync, and fix jobs) are not covered by this feed-only cron. A successful local fixture check does not prove Vercel can fetch an external CSV; confirm the first production run and output before offering delivery.

The additional `/api/cron/operations` route runs due reports, prepares queued draft fixes, verifies releases, and syncs due provider snapshots at 16:05 UTC daily. It requires the same `CRON_SECRET` as the feed route. Check Vercel function logs and the HTTP result after deployment. This route does not publish changes to connected stores. Daily scheduling cannot fulfill hourly or six-hour plan promises. Use the continuously running worker or an appropriately provisioned scheduler before offering those intervals. For larger workloads, move jobs to a durable queue with bounded execution and retries.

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
### Automated feed monitoring (Phase 6)

Run `npm run db:migrate` to add the monitoring schema. In the shared workspace, select a client, connect a public HTTPS CSV URL and choose an hourly, 6-hour, 12-hour or daily interval. Run a check now, or start `npm run monitor:worker` in a separate terminal (it polls Turso every minute). `npm run monitor:once` checks a batch of due monitors and exits. At launch run the worker continuously on the hosting platform; the web server alone is not a scheduler.

Each successful check stores a hashed snapshot of matchable offers, an issue summary, and up to ten row-level findings. History retains the last 30 runs per monitor; failures preserve the last successful snapshot. Clean-variant percentage is the fraction of variants with no findings, not a Merchant Center approval prediction. Ambiguous or missing IDs are excluded from matching. Alerts are visible in the workspace; email delivery is deferred until launch. The fetcher accepts only public IPv4 HTTPS destinations, rejects redirects and compressed data, and limits CSV downloads to 5 MB. Feed URLs are server-side only. Owners and editors can connect, pause, resume and manually check feeds; viewers can read results.
### Smart feed corrections (Phase 7)

On `/agencies` or `/feed-checker`, import a CSV or choose **Try correction sample**. After the original audit, use **Smart feed corrections** to apply individual or grouped formatting suggestions. These preserve known amounts, currency, stock status and checksum-valid GTINs; uncertain business facts are never guessed. Review remaining findings, edit the actual cell, or explicitly confirm applying the same verified value to all matching finding rows. Missing columns can be added by their exact header name. Changes are held in the browser and the working feed is re-audited after every edit. Undo individual edits, reset the draft, or download a corrected machine-import CSV and a spreadsheet-safe change log. This does not modify the source store; upload the corrected feed only after review. The original audit above remains unchanged. The export preserves original cell values, including spreadsheet formula prefixes; do not open untrusted product feeds in a spreadsheet.
### Store integrations (Phases 8 and 13)

Select a client in **Shared workspace → Store integrations**. In development, owners can expand the setup instructions for missing credentials. Restart Next.js after updating the server environment. Shopify authorization requires a public HTTPS BETTER_AUTH_URL. Sign in on the same origin and register both the login and provider redirect URLs on it.

After the owner authorizes a provider, the callback reads the first product snapshot before storing the connection. Allow time for pagination. If the read fails, check provider permissions and authorize again. Later syncs are manual for owners and editors, with a one-minute cooldown. Viewers can read and download existing snapshots. A failed refresh preserves the last successful snapshot.

Catalog snapshots cover up to 2,000 listings and 8 MiB of working data. Downloads up to 2 MiB are for auditing. To use a complete, nonempty snapshot up to 512 KiB, choose **Review and import snapshot** and confirm any draft replacement. A newer sync, pending refresh, failed refresh or disconnect invalidates the selection. Enabled Phase 12 rules run on import. This flow only reads store products and makes no live store edits.

Before enabling either provider, generate a dedicated 32-byte random encryption key (`INTEGRATION_ENCRYPTION_KEY`, hex encoded) and preserve it across deployments. Credentials are encrypted with AES-256-GCM and bound to the agency, client, provider and account. Never commit `.env.local`; loss of the key requires reconnecting existing integrations.

**Merchant Center:** Create a separate OAuth web client with the Merchant API enabled and the scope `https://www.googleapis.com/auth/content`. Register the Cloud project as a Merchant API developer using the [official registration guide](https://developers.google.com/merchant/api/guides/quickstart/registration). Add the redirect URI `http://localhost:3000/api/integrations/merchant/callback` for development and the equivalent HTTPS URI for production. Set `MERCHANT_GOOGLE_CLIENT_ID` and `MERCHANT_GOOGLE_CLIENT_SECRET`. The requesting user must have access to the entered Merchant Center account ID; the app retrieves the processed products with the Merchant API v1 and shows native item-level issues, not inferred listing approvals. The standard connection only reads processed products. The optional title pilot below also uses this Google permission. Google login remains separate.

**Shopify:** Create an appropriate standalone app in Shopify's developer dashboard with `read_products` access, configure its distribution, HTTPS application URL and `/api/integrations/shopify/callback` redirect URI according to [Shopify's standalone authorization guide](https://shopify.dev/docs/apps/build/authentication-authorization/authenticate-standalone-apps). Set `SHOPIFY_CLIENT_ID` and `SHOPIFY_CLIENT_SECRET`. The owner enters the exact `*.myshopify.com` domain, completes the Shopify authorization, and syncs products. The connector uses expiring offline access tokens and the `2026-07` GraphQL Admin API. Public app distribution, provider verification, HTTPS callbacks and live end-to-end testing are launch prerequisites. Review Shopify's required lifecycle/privacy webhooks before public distribution. Local disconnect removes the token and snapshot from CatalogOps; revoke access separately in the provider dashboard. One provider account can be connected to one client at a time to avoid competing refresh-token rotation.
### Agency dashboard and scheduled reporting (Phase 9)

In `/workspace`, the agency overview summarizes clients, outstanding issues, saved reports, active/paused feeds, latest monitoring failures and provider connection status. Counts come from the shared database, not mock data. The first 100 clients are included in the operational breakdown; larger portfolios are explicitly labeled partial. Owners and editors can configure daily or weekly snapshot reports, pause/resume their schedule, and generate a report immediately. Viewers can download saved reports but cannot change the schedule. Snapshots are retained for the most recent 30 runs and are downloadable as spreadsheet-safe CSV files. They do not contain provider tokens or feed URLs.

Run `npm run db:migrate` and restart the monitoring worker with `npm run monitor:worker` after updating. The existing worker checks due report schedules every minute after its monitoring cycle. The schedule generates its first report when due, then repeats based on completion time. Report generation is independent of provider connectivity and uses stored workspace activity; it does not force new provider syncs. Email delivery remains deferred until an approved transactional email provider is configured. Automated reporting requires the worker to remain running in production.
### Plans and usage limits (Phase 10)

`/pricing` displays proposed USD monthly prices ($0/$19/$59/$149) and actual current entitlements; checkout is not enabled. New agencies start Free, with one client, one seat, five saved audits/reviews per UTC calendar month, and free browser tools. Existing development agencies receive a complimentary Pro preview to preserve their current work. No payment or subscription is created. Only trusted database administration can alter entitlements until verified payment integration is built. Each user may own one agency workspace. Database triggers enforce client, seat, feed, connection, report and schedule limits atomically; monitor and report workers and provider syncs also check entitlement before processing. Paused monitors count toward the feed allocation. Cloud checks and provider syncs are currently limited to 2,000 variants, while browser tools retain their existing limits. Higher catalog capacities, AI credits, white-label reporting, public API and billing are future work, not advertised as available. Run `npm run db:migrate` and restart the worker after applying this change.
### Catalog review and approval

Run `npm run db:migrate` to install `008_catalog_reviews.sql` before opening the shared workspace. Open a client’s product catalog. The owner or editor who saved the current revision can submit it for review. A second owner or editor opens the pending item in the shared workspace and approves it or supplies required feedback. Viewers can read review history. A one-seat agency needs a second seat to complete an independent review.

Each decision applies to one revision. After a request for changes, save a new revision to resubmit. A newer saved revision automatically closes an outstanding request. The catalog shows the latest 30 requests and compares the entire draft against the last approved copy, falling back to the previous revision until the first approval. The approved copy survives the 20-version cleanup. Rows with duplicate or missing identities are shown separately. Approval records a team decision only. Store publishing and notification emails are outside this workflow.

### Agency activity inbox

The shared workspace inbox records feed checks, provider connections and syncs, catalog revisions, review decisions, issue changes, and saved reports. Use the category and unread filters to find recent events. Each teammate has their own read state. Select an event to open the related client section or catalog review. The inbox keeps up to 5,000 recent events per agency and displays the newest 50. Run `npm run db:migrate` to install `009_activity_inbox.sql`; retained monitor runs, catalog versions, reviews, issues, and reports are seeded into the inbox when the migration first runs. Email and push notifications are not configured.

### Persistent product catalog (Phase 11)

Open a client from `/workspace`, then **Open product catalog**. Owners and editors can import UTF-8 CSV files or a synced provider snapshot for that client, search and filter raw rows by audit findings, edit up to 100 selected rows at a time, add or remove rows, add columns, and download the current or previous drafts. Each write produces an immutable revision and rejects stale concurrent edits. The original headers and unrelated cell values are preserved. Replacement and restore require confirmation. Viewers can read and download but not write. The latest 20 snapshots are retained. Free workspaces support 500 catalog rows; paid previews support 2,000, subject to a 512 KiB UTF-8 snapshot limit. Editing a draft never publishes it. See the optional title pilot below. Run `npm run db:migrate` before using the catalog.

### Scheduling and recovery

The repository workflow in `.github/workflows/catalogops-hourly.yml` calls both production endpoints at minute 17 of each hour when `CATALOGOPS_SCHEDULER_ENABLED` is `true`. The GitHub secret `CATALOGOPS_CRON_SECRET` must match Vercel's `CRON_SECRET`. A successful manual dispatch verifies endpoint access. Check the Actions event type for a scheduled run and compare the workspace timestamps with the due jobs before claiming recurring delivery.

Feed checks use their previous due slot to avoid drift. Selected temporary network failures become eligible for retries after five and fifteen minutes, then return to the normal interval. Actual execution waits for the next scheduler tick. Operations emit per-task durations and aggregate counts in Vercel logs. A failed feed, failed verification request or unconfirmed publication can make a run red even if authorization succeeded. Review the workspace history before retrying.

### Optional product title pilot

Publishing is off by default. Run `npm run db:migrate` including `017_publications.sql` before setting either server variable. Use a controlled catalog and avoid other writers while piloting. No scheduler sends product changes.

- `CATALOGOPS_SHOPIFY_PUBLISH_SHOP` accepts one exact lowercase `*.myshopify.com` store domain. Enable `write_products` in the Shopify app and explicitly request product write access during connection. Existing read-only grants stay read-only. The pilot checks for Draft status and exactly one variant before both publication and rollback. Keep the product in Draft until the test and rollback are verified. Shopify reads and writes are separate calls, so avoid concurrent edits during the pilot.
- `CATALOGOPS_MERCHANT_PUBLISH_SOURCE` accepts one exact primary API source in the form `accounts/123/dataSources/456`. Use a source where the processed title matches the original input, with no overriding feed rules or supplemental titles. Google's processed product is the basis for the restore value. The pilot cannot recover hidden input values.

Import a complete snapshot, change one title, submit the latest revision and obtain a different teammate's approval. In the client catalog, the owner checks the item, destination and title pair and confirms publication. The app checks the live title before sending a single field update, then reads it again. This check cannot prevent an external change between the read and write. Sync after verification to refresh the snapshot. Only the latest verified publication for a provider can be restored and only while the published title still matches.

An uncertain result blocks further writes to the target. The worker attempts up to three read-only checks at least five minutes apart. The owner can also check manually. If credentials are expiring, sync first. If the title remains different, inspect the provider history and investigate the pending database entry before any further action. Do not replay an uncertain write or disconnect while verification is pending. Remove the pilot variables to disable these paths. Revoke any unnecessary write grants at the provider separately.

## Shopify checks for Google feed output

Apply `turso/018_shopify_outputs.sql` before deploying this version. Sync Shopify again to capture shop currency, product status, inventory policy and availability. A Shopify sync now includes four more columns, so start future title reviews from a new snapshot.

An owner can enable Shopify corrections under Automated feed monitoring → Cleanup settings for a connected client. Start with a private output. Use a standard, non-promotional Google CSV in the shop’s default currency. Supply `shopify_variant_id` (unique numeric Shopify variant ID or full variant GID), `price` (e.g. 19.00 USD), and `availability` (in_stock or out_of_stock). Use only when Shopify’s available-for-sale flag represents the intended channel’s stock status. Regional pricing and channel publication are not checked.

Each check compares the audited CSV with that client’s complete Shopify snapshot and can adjust a price by up to 5% of the feed price. Only active variants with overselling disabled qualify. The edit limit includes formatting. The worker rechecks the generated CSV before making it available at the existing output URL. Store prices, inventory, drafts and source files stay untouched. The comparison verifies the CSV against the snapshot. It cannot confirm downstream channel ingestion.

Set both schedules to six hours or faster. Delivery pauses when the snapshot reaches 6 hours 15 minutes, changes, fails to sync or cannot be matched safely. Run a fresh sync and then a new feed check to resume. Disconnecting the shop revokes the linked output. On a successful correction the owner can restore that check’s formatting-only file and turn off Shopify corrections. A subsequent check replaces the restore point. Any channel that already fetched a file must fetch it again.
