# IF Sigorta release handoff, 28 December 2026

The catalog and both databases are on migration 0028. The public preview retains its normalized catalog. The isolated release uses verified district directories and materializes referenced neighborhoods in the same transaction as the client. Do not reload either catalog.

## Deployment boundaries

- The preview is the only workers.dev destination. Use synthetic data there. External notifications are off.
- The release uses dedicated D1 and private R2 bindings in the EU. Its public endpoint, preview URLs and domain routes are disabled. The release entry point also requires a matching HTTPS hostname, dedicated secret and an explicit database switch. All asset requests pass through the same gate.
- The first operational snapshot was imported through bound statements in the isolated target. No credentials, sessions or files were taken from the source. Account activation requires a verified owner or a one-time recovery code. Never grant access solely on the basis of an imported role.
- The source is authoritative until cutover. Reconcile any intervening activity and financial totals before allowing writes. Preserve all source rows and objects. Historical PDFs are deliberately unavailable pending storage recovery. Never expose source object keys. New uploads remain private.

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
