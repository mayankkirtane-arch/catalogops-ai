# Production recovery

## Error visibility
In Vercel project logs, search for `catalogops.request_error` and `catalogops.cron`.
Request error events contain a coarse area, request type and a validated framework
digest when available. They omit request URLs, messages, headers and stacks.
Client-only failures may not reach the server logs.

## Readiness
Call `GET /api/health/ready` with an Authorization bearer token equal to the
production CRON_SECRET. Keep the token in your secret store and out of logs.
A 200 response means the workspace configuration and selected database schema
queries succeeded. A 503 means configuration or database readiness needs review.
A 401 means the authorization was missing or invalid. This check does not
verify OAuth, external providers, mail delivery or write access.

## Recovery
1. Check the latest deployment and cron status in Vercel and the scheduler.
2. Check Turso availability and the deployment migration logs. Verify the
   production environment variables are present without copying secrets into logs.
3. If a release introduced the failure, use Vercel's rollback to a known good
   deployment after checking database compatibility. Database migrations are
   not automatically reversed by a deployment rollback.
4. Recheck readiness and run a non-destructive workspace smoke test. Review
   failed jobs and their leases before retrying operations.
5. Maintain separate database backups and rehearse restores in an isolated
   environment. Verify backup availability in the database provider console.
