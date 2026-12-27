# IF Sigorta Cloudflare preview

This Worker serves the preview application and API using D1 and private R2. It has no runtime Supabase dependency. The existing Next.js application remains in the repository and is still the production application.

## Deployment state

See [PREVIEW-STATUS-2026-12-27.md](PREVIEW-STATUS-2026-12-27.md) for the deployed version, pending work and safe continuation. The local code is ahead of the deployed Worker.

## Local development

Use Node.js 24 or later in this directory.

```sh
npm ci
npm run preflight
npm run typecheck
npm test
npm run test:journey
npx wrangler d1 migrations apply if-sigorta-preview --local --config=wrangler.toml
npx wrangler deploy --dry-run --config=wrangler.toml
```

The local D1 database is separate from the remote preview. Use `npx wrangler dev` for local development. Authentication requires a locally configured `AUTH_RATE_LIMIT_KEY` secret and a matching local origin. Never commit secrets or real customer records.

`npm run test:journey` runs the bundled Worker locally with a fresh, temporary D1 database and private R2 storage. It applies every migration, creates synthetic documents, checks the price, payment rejection and resubmission, publication of two policy years, downloads, logout and storage consistency. Worker requests to external services are blocked. The test needs no Cloudflare credentials.

After signing in as an administrator, open the configuration checks to review the age bands with missing insurer costs, account and price coverage, and the presence of bank and contact settings. The checks never send a notification or make a transfer. The controls lead to the relevant forms. Refresh the checks after saving changes.

## Preview workflows

The professional request list supports searches, dates in Istanbul, status, source, duration, nationality and assignment. Agents see their own and unassigned requests. Administrators can assign or release a request. Partner searches use a restricted set of fields on their own requests.

The partner grid editor can copy a public or partner price grid into a draft. Selecting all partners includes inactive partners. Review the number of affected partners and bands before confirming a replacement. The API checks the complete selected snapshot again in the D1 transaction. A conflicting edit requires a fresh comparison. An oversized combined grid may require updates by individual partner.

The administrator accounting panel filters payments and refunds over an inclusive Istanbul period. It uses the current policy status to identify issued policies and the payment confirmation date for the period cost. Insurer deposits, active withdrawals and costs consumed are cumulative through today. This is a current balance, not a reconstruction of an earlier closing balance. Check flagged items before relying on totals. Find eligible refunds by request reference, or leave the reference empty to list cancelled requests with an outstanding payment. The ledger records a refund, without transferring money.

## Preview deployment

The configuration targets only `if-sigorta-api-preview`, D1 `if-sigorta-preview` and the private R2 bucket `if-sigorta-preview-documents`. No custom domain or production route is configured. Check the account and configuration before each remote operation.

After the D1 daily write quota resets, run from this directory with Wrangler authenticated.

The guarded `npm run resume:preview` command performs the migration, deployment and synthetic checks below, stopping before deployment if migration fails.

```sh
npm run preflight
npx wrangler d1 migrations list if-sigorta-preview --remote --config=wrangler.toml
npx wrangler d1 migrations apply if-sigorta-preview --remote --config=wrangler.toml
npm run deploy:preview
```

Only deploy after all required migrations succeed. Verify `/health` and `/ready`, then run the synthetic smoke tests against the isolated preview.

```sh
node --experimental-strip-types scripts/smoke-preview-requests.mjs --remote-preview
node --experimental-strip-types scripts/smoke-preview-auth.mjs --remote-preview
node --experimental-strip-types scripts/smoke-preview-partner.mjs --remote-preview
```

These tests create and remove synthetic records and private objects in the preview. If a test is interrupted, inspect its exact generated identifiers and cleanup result before retrying. Do not use real customer information. The scripts require the migrations in this checkout.

## Security and delivery

Sessions use opaque tokens stored as hashes, secure cookies, role checks and bounded login attempts. Private documents are authorized through the Worker. Administrative mutations require the exact preview origin. Prices and money use integer minor units. Rate changes and financial operations retain an audit trail.

An administrator can issue a single-use account recovery code, valid for 30 minutes. Deliver it through an approved private channel after verifying the account holder. Redeeming it changes the password and revokes existing sessions. The code is shown once and is never sent by the application.

The automated preview preflight requires both external notifications and reminders to be explicitly disabled. Future provider tests require a separate reviewed configuration, provider secrets and an allowlist of approved test recipients. The webhook requires a valid provider signature. Never enable delivery to real customer recipients in this preview. Provider configuration and delivery have not been validated against live providers.

## Data migration

The imported address catalog and public price grid are non-customer reference data. No customer, policy, payment, credential or document records were copied from production. The existing reconciliation and R2 copy utilities are under this repository's `cloudflare-rebuild` tree. Use them only with an approved, consistent export and a protected local workspace.

Production cutover remains blocked until feature parity, account enrollment, data and object reconciliation, backup/restore, security review and a complete rehearsal have been verified. No production deployment, DNS change or production write is part of the preview commands.
