# IF AUTO — validation before deployment

## Automated checks in CI
- Existing application lint, typecheck, build and regression suite.
- Payment confirmation, ON/OFF authorization, queue reservation and purchase-intent reconciliation.
- One- and two-year finalization on disposable PostgreSQL fixtures; simulated failure on second PDF; rollback; completion while OFF; duplicate notification prevention.
- Skyline adapter integration with an in-memory mocked Page, no real browser or provider calls. PDF header checks in synthetic files only.

## Release gate (not yet fulfilled)
1. Document Skyline permission for automated purchasing, coverage and Congo mapping; confirm each contract's true identity and country.
2. Install a pinned Playwright runtime with lockfile on an independent worker; inspect the live DOM under authorized access and configure verified selectors. Test in provider sandbox or with authorized non-purchasing sessions.
3. Build authenticated restricted worker endpoints, stable technical actor, and actual queue runner. Keep service credentials on the server. Verify PDF contents, identity, annual dates and provider policy numbers; header signature alone is insufficient.
4. Reconcile total two-year debit and approved products; set owner-controlled cap; unify financial reservations with manual insurer selections and withdrawals. Verify provider credit immediately before any irreversible action. Implement durable click authorization and reconciliation (no automatic second purchase).
5. Implement real preparation status at start, safe pre-purchase handoff and explicit uncertain-purchase resolution. Verify attribution on all admin lists and block human mutation while reserved.
6. Apply migrations only to isolated test database first; verify actual schema, RLS, existing triggers, manual workflow and accounting history. Test email/WhatsApp in controlled test recipients.
7. Verify dependency audit and hosting security, monitoring, failure recovery and rollback plan before enabling either gate.

Both readiness flags remain false. No live purchasing, production migrations, credentials, external emails or WhatsApp messages are part of this phase. Do not mark release ready based solely on CI.

## Current implementation boundary
Local authenticated HTTP status, queue, claim and dossier bridges are implemented and CI-tested against a disposable PostgreSQL fixture with a simulated REST interface. The bridge routes explicitly reject non-development operation. The full synthetic two-year transaction regression now links actual payment-decision SQL to final outbox events, including generated PDF bytes and private memory storage; it does not validate provider proof, real Storage or actual notifications. Neither the technical agent nor operational worker is provisioned. Do not enable any gates until the above release conditions are evidenced. No automated provider purchase action exists.
