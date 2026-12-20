# Public help assistant

The assistant searches curated public topics and the existing troubleshooting
guides. It never reads private workspace records. Answers include links to the
relevant public documentation. Add topics in `app/help/knowledge.ts` when
public features change.

Guide answers work without an AI key. To enable optional AI phrasing in Vercel:

1. Set `OPENAI_API_KEY` as a secret and `CHAT_AI_ENABLED=true`.
2. Ensure the existing Turso and workspace configuration is present. The
   production build creates the quota table.
3. Optionally set `OPENAI_CHAT_MODEL` and `CHAT_DAILY_LIMIT` (1–500, default 100).
4. Redeploy and check answers on a public page. The service falls back to
   guide answers when the quota is reached or the provider is unavailable.

The database enforces a shared daily limit and 20 requests per minute across
instances. Questions and selected public excerpts are sent to the provider
when AI is enabled. Do not add private data to help topics. Consider platform
rate limiting before a public launch to reduce abuse.

The cookie notice records acknowledgment of essential cookies. No analytics
or advertising cookies are introduced. Review and update consent controls
before adding any optional tracking.
