# Modo

A Next.js Pages Router store with TypeScript, Tailwind, Lucide, Radix/CVA button primitives, Node API routes, PostgreSQL and Razorpay. The storefront uses hash navigation under / and the independent staff application runs at /admin. This is a development build with sample products and generated photography. No live merchant account, email sender, hosting or backups are provisioned.

## Local setup

Use Node 24 and npm. From the project root in PowerShell run

    npm.cmd ci
    npm.cmd run seed
    npm.cmd run dev -- --hostname 127.0.0.1 --port 3010

Open http://127.0.0.1:3010 and http://127.0.0.1:3010/admin. Without DATABASE_URL the seed and development server use PostgreSQL through PGlite in .data. Only run one process on this directory at a time. Stop the server before reseeding. The schema is in migration.sql. The seed applies it and inserts the sample catalog, five roles, permissions, homepage and WELCOME10 coupon on an empty installation. Products and categories can then be edited in admin.

### Staff access

There is no default staff password. Before seeding, copy .env.example to .env.local, set SITE_URL to the exact browser origin without a trailing slash, ADMIN_EMAIL to a new address and ADMIN_PASSWORD to a unique random password of at least 12 characters. Rerun npm run seed to bootstrap this user even on an initialized database. Existing users are never promoted or overwritten by the seed. Remove ADMIN_PASSWORD after seeding. Use /admin to sign in. Additional staff need a verified user account. Assign its numeric ID and a role under Staff. Role definitions are seeded in the database. The interface shows permission mappings read-only.

### Customer trial

Register with a password of 10 or more characters. In development without Resend, follow Verify locally and press Continue, then sign in. Reset links appear in the server console. Do not expose this development mode publicly. Add a variant to the bag, apply WELCOME10 on a subtotal of at least ₹999, enter a 10-digit phone and six-digit PIN, and follow checkout. Without a Razorpay key, development offers explicit success and failure simulation. No funds move. Retry or cancel unpaid orders in Account. The latest saved address is the default. Totals use integer INR, ₹79 shipping below ₹999 and illustrative GST included in line prices. Replace sample rates, prices, marketing copy and policies before launch.

### Operations

- Products require a category, brand, unique SKU, positive price, original price, GST, variant names and image URLs. Variants and images use comma-separated values. Variant edits append new values. Adjust existing stock under Inventory with signed quantities. Deactivate records referenced by transactions instead of deleting them.
- Open Orders to progress one stage at a time, attach courier details, approve a requested return with Returned, or cancel before shipment. For a refund, enter a whole-rupee amount and save separately. Cancellation and refund are independent. Check Refunds and the gateway before retrying uncertain requests. Resolve Refund required payments from late captures manually.
- Reports use UTC order creation dates. Net revenue subtracts processed refunds, product and category values are gross before discount and returns. GST exports are original sale summaries. Use CSV or Excel for all filtered records and browser print for the visible report or individual receipt. Receipts are not certified tax invoices.
- The API accepts same-origin JSON POST requests to /api/<action>. Examples include catalog, me, register, verify, login, cart, quote, place, resume, pay, cancel, dashboard, save and delete. Staff requests include staff=true in JSON and require a separate session. The webhook accepts signed raw JSON. See pages/api/[action].ts, commerce.mjs and admin.mjs.

## Hosted configuration

Use a dedicated PostgreSQL database or private Supabase database schema, with TLS and no public Data API grants on the application tables. Authentication uses server-side scrypt and hashed session tokens. Use server-only environment variables and inject production variables directly into the seed, worker and Next.js processes. Never include private keys in client configuration.

1. Set DATABASE_URL, SITE_URL to the canonical HTTPS origin, and bootstrap staff as above. Run npm run seed once with a migration-capable database identity. Review the seeded catalog and remove sample offers. Restrict runtime grants and enable managed backups with point-in-time recovery. Test restoring to a separate database.
2. For uploads, configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY with a public-read products bucket and restricted writes. Images are decoded, resized and re-encoded to WebP on the server. External HTTPS image URLs also work.
3. Set RESEND_KEY and MAIL_FROM to a verified sender. Schedule node mail.mjs every minute to process the transactional outbox. Schedule node expire.mjs every five minutes to release unpaid orders older than an hour. Both require hosted PostgreSQL. Monitor worker failures and outbox backlog.
4. Configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and WEBHOOK_SECRET using test credentials first. Enable automatic capture. Register https://YOUR-DOMAIN/api/webhook for payment.captured, order.paid, payment.failed, refund.processed and refund.failed. Use a separate secret for the webhook. Test success, dismissal, failures, duplicates, late captures and partial/full refunds before switching all credentials and webhook configuration to live. Checkout methods depend on the merchant account. See [Razorpay checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [webhook validation](https://razorpay.com/docs/webhooks/validate-test/).
5. Run npm run build and npm start on a Node host behind HTTPS. Production uses .next and requires external PostgreSQL. Configure DNS, certificates and proxy request limits. The local rate limiter is per process and socket address. Add trusted proxy-aware distributed throttling before public deployment. Verify cookies, customer isolation, staff roles, mail delivery, backup restore and payment reconciliation on staging.

## Checks and limitations

npm test runs an isolated in-memory integration scenario using the API handler, signed synthetic webhooks and simulated payments. It covers registration, login, role enforcement, product creation, cart merge, server pricing, duplicate orders, stock reservations, duplicate captures, failure, partial refund, over-refund rejection and cancellation. npm run build performs type checking and compilation.

External gateway, email, Supabase uploads and hosted PostgreSQL require live staging checks. The sample uses one local shadcn-style button and custom forms. Admin reports load permitted datasets in memory and paginate in the browser. Large catalogs need server pagination. Customer routes use hashes and SEO fields are stored without per-product server metadata. Policy content, business contact and social links require merchant input. Automatic reconciliation after ambiguous network failures, full accounting exports, comprehensive accessibility testing, distributed load testing and an independent security review are outstanding. Do not accept real payments until these launch checks are complete.

# shopping

Vercel serves a read-only sample catalog until DATABASE_URL is configured. Seed the hosted database before enabling it.
