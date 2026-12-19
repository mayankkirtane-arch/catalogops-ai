# Subscription billing

Checkout is disabled by default. Use a Stripe test account and a local or preview deployment for verification. Production Vercel deployments require live keys.

Configure these server-side environment variables.

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_LITE`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_ULTRA`
- `STRIPE_BILLING_ENABLED=true` to open checkout

Create three active USD monthly recurring prices matching the pricing page. Configure the Stripe customer portal to allow cancellation, payment method updates and switching among the three prices. Set the webhook endpoint to `https://YOUR_HOST/api/stripe/webhook` and subscribe to `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.paid` and `invoice.payment_failed`.

The deployment migration creates billing tables. Checkout is restricted to agency owners. Paid access requires a known monthly price, an active automatically collected subscription and a paid latest invoice. Past-due or canceled subscriptions fall back to Free. Preview plans remain unchanged until a billing event applies to that agency.

Before launch, verify checkout, cancellation, payment failure, plan changes and webhook retries in Stripe test mode. Configure taxes and customer-facing billing policies in Stripe for the markets served. No payment or Stripe account is created by the app.
