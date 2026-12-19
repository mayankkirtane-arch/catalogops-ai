# Shopify inventory pilot

Set `CATALOGOPS_SHOPIFY_INVENTORY_SHOP` in Vercel Production to the explicitly approved pilot shop's `myshopify.com` domain. Redeploy before reconnecting the Shopify integration with inventory access selected. The owner must authorize the requested permissions in Shopify.

Use a tracked draft product at an active location. Look up the variant in the client catalog, confirm the authoritative location quantity, and submit a proposal. A different owner or editor approves it. The owner publishes and verifies the live quantity. Restore the original quantity only if the current value still matches the published value.

The pilot limits each change to 100 units. Shopify uses a compare-and-swap quantity and an idempotency key. For an uncertain response, check the live quantity before further changes. Do not retry the mutation blindly. Disable the pilot by removing the environment variable and redeploying; revoke Shopify access separately if needed.
