# Rebuild status

## Implemented in the isolated branch
- Cloudflare Worker entrypoint with `/health` and `/ready`.
- Explicit origin allowlist for CORS (no wildcard credentials).
- Preview-only D1 and R2 binding placeholders.
- Minimal control-plane migration ledger.
- Cutover safety gates and local validation checklist.

## Not implemented yet
- Business-table schema parity.
- Auth migration and account/password/session compatibility.
- R2 object copy and private signed-download routes.
- Public request, tracking, partner, admin, accounting, payments, refunds, notification, and Skyline APIs.
- Production data export/import, verification, or DNS/deployment cutover.

## Safety
No production environment, database, storage, credentials, DNS, or deployment was changed.
