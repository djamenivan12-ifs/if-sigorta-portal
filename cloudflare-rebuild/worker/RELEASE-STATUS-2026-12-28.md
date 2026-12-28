# IF Sigorta release handoff, 28 December 2026

## Live status verified on 29 December in Istanbul

The apex went live on 28 December at 03:53 Istanbul time. Public requests use the Cloudflare route on ifsigorta.com/* and a proxied A record. The registrar remains Porkbun. The release switch is open. The former origin is retained for rollback. The www hostname still uses the existing wildcard forwarding rule outside this route.

The deployed revision is bd44661. The dashboard route is managed independently of the build configuration. Check the route before and after future deployments. The release has separate production bindings for D1, R2, static assets and one rate limiting secret. Both the live script and all twelve served assets were checked for dependencies on the former backend. The public checks used fictitious quotes and read-only requests. Submissions and payment actions were tested on isolated data.

The production import is complete for the mapped rows. Do not reapply the initial import or reset staff credentials. The owner has activated the administrator credential. Historical file content remains deferred. Seven partners require individual activation after verification. External delivery is off. Later changes on this branch are candidates for preview unless their publication is recorded separately.

The catalog and both databases are on migration 0028. The public preview retains its normalized catalog. The isolated release uses verified district directories and materializes referenced neighborhoods in the same transaction as the client. Do not reload either catalog.

## Deployment boundaries

- The preview is the only workers.dev destination. Use synthetic data there. External notifications are off.
- The release uses dedicated D1 and private R2 bindings in the EU. The workers.dev URL and preview URLs stay off. Only the apex route is live. The release entry point requires a matching HTTPS hostname, dedicated secret and an explicit database switch. All asset requests pass through the same gate.
- The first operational snapshot was imported through bound statements in the isolated target. No credentials, sessions or files were taken from the source. Account activation requires a verified owner or a one-time recovery code. Never grant access solely on the basis of an imported role.
- D1 is authoritative after cutover. Reconcile any late arrivals on the former system separately. Preserve all source rows and objects. Historical PDFs are deliberately unavailable pending storage recovery. Never expose source object keys. New uploads remain private.

## Pre-launch checks

Run the preview checks and the offline release rehearsal with Node 24. The release rehearsal exercises opening and closing on a fresh temporary database, blocks outbound traffic and verifies that closing preserves requests.

```sh
npm run typecheck
npm run preflight
npm test
npm run test:journey
npm run build:release
npm run test:release
npx wrangler d1 execute if-sigorta-production --remote --config=wrangler.migration.jsonc --command="$(cat scripts/release-audit.sql)"
```

In PowerShell, use `--command="$(Get-Content scripts/release-audit.sql -Raw)"` for the final argument. Mapped accounts still require activation. Check the administrator login separately. Reconcile uncovered ages, unlinked partners, missing payment decisions and policy years. Verify owner access, receipt review, publication and private downloads. Do not enable provider deliveries until authorized.

## Traffic and rollback

Record the full existing DNS zone from the registrar before changing delegation. Reconcile mail routing, TXT verification, DNSSEC, TLS, redirects and every other record. Keep the original deployment and access to its configuration. Publish only after a working destination, an authorized change window and a verified way back are available.

If validation fails after opening, set the site release switch to zero for the canonical host. Check that application requests stop, preserve fresh D1 and R2 writes, and reconcile operations since cutover. Restore the recorded previous Worker or DNS routing only after confirming the destination is usable. If the old service is still suspended, keep intake closed until recovery. Never direct customer traffic to preview.
