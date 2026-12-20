# Public help assistant

The assistant searches curated public topics and the existing troubleshooting
guides. It never reads private workspace records. Answers include links to the
relevant public documentation. Public page descriptions are shared with SEO through `app/site-public-pages.ts`.
Add new public pages there and update their descriptions as features change.
The index includes these entries and the guides in `app/guides/content.ts`
automatically at build time. Detailed workflow topics live in
`app/help/knowledge.ts`. Private pages and customer records are never indexed.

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

## Guided help

The current chat session can request “step by step”, “next”, or an example.
The server resolves follow-ups against public topics and validated step numbers.
A new question searches the public index again. Context lives in the open page
session and is not saved to customer records. Guided responses use reviewed
steps and do not require an AI provider.
