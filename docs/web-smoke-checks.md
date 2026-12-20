# Read-only web smoke checks

Run against an intended deployment:

```sh
node scripts/smoke-web.mjs https://catalogops-ai.vercel.app
```

The script checks public page headings and confirms that cron endpoints reject
unauthenticated requests. It exits nonzero on failures. It sends no credentials,
follows no redirects and makes no writes.

For local development, use `http://localhost:3000`. Deployment protection can
cause preview requests to fail. Check the deployment access settings before
interpreting a redirect or authorization response.

The existing isolated integration tests cover catalog review, simulated feed
checks, fix preparation and release verification. These HTTP checks do not
exercise browser interactions, OAuth or live store writes.
