# Hourly scheduling

The Vercel configuration currently triggers feed checks and operations daily.
The optional GitHub Actions workflow calls the same protected endpoints hourly.
GitHub schedules are best effort and can be delayed. This does not guarantee an
exact hourly SLA. Check Actions usage and billing before enabling it.

## Enable after deployment

1. Deploy the operations endpoint and apply the required database migrations.
2. In the repository's Actions secrets, add `CATALOGOPS_CRON_SECRET` with the
   same value as the production Vercel `CRON_SECRET`. Keep it secret.
3. In Actions variables, set `CATALOGOPS_SCHEDULER_ENABLED` to `true`.
4. Run the workflow manually and inspect both endpoint steps. Confirm a due
   monitor and a due operation appear in workspace history.

Set the variable to `false` to stop hourly calls. Vercel's daily schedule
remains active. Endpoint leases prevent overlapping claims. The workflow uses
the current production hostname, so update both URLs if the domain changes.
For stricter timing or larger workloads, use a dedicated scheduler and workers.
