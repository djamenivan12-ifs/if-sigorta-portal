# API parity checklist (working migration register)

Use one row per route/method. A route is **not migrated** until its replacement has tests and observed preview results. Do not mark a route complete based on a code stub or successful health check.

| Domain | Route family | Contract to capture | Required negative tests | Side effects / parity checks | Status |
|---|---|---|---|---|---|
| Public | Request creation | Input schema, quote snapshot, request code, language default, response shape | Invalid fields, duplicate active request, rate limit | Request/client rows, audit entry, notification enqueue | Not started |
| Public | Tracking | Lookup token/code behavior, visible status, policy availability | Unknown token, cancelled request, guessed identifiers | No PII leakage; only own dossier visible | Not started |
| Public | Payment receipt | Accepted methods, amount, upload metadata, state transitions | Wrong amount, repeated submit, invalid file, already decided | One payment decision, audit trail, notifications | Not started |
| Public | Policy download | Availability rules, content type, filename | Unauthorized, unavailable policy, expired link | Private object; access logged if current behavior does so | Not started |
| Partner | Identity / profile | Role, partner mapping, active state, response fields | Non-partner, inactive partner, missing mapping | No cross-partner data access | Not started |
| Partner | Request submission | Draft, documents, price grid, request association | Foreign request ID, invalid price, repeated submit | Atomic draft/request/document changes | Not started |
| Admin | Request list / detail | Filters, pagination, sort, counts, response fields | Agent outside assignment scope, malformed filters | Dashboard totals reconcile with source | Not started |
| Admin | Payment decisions | Confirm/reject contract and reasons | Non-admin, repeated decision, concurrent decisions | Exactly one terminal decision and consistent status | Not started |
| Admin | Assignment / claim | Eligibility, claim expiry, agent role | Double claim, unauthorized reassignment | Single owner; audit event | Not started |
| Admin | Partner price grids | Bulk and individual edits, effective ranges | Overlapping ranges, invalid age/price, unauthorized partner | Atomic update; existing quote snapshots unchanged | Not started |
| Accounting | Deposits / withdrawals | Currency precision, filters, pagination | Unauthorized write, invalid amount, duplicate request | Reconcile totals; never count deposits as expenses | Not started |
| Accounting | Refunds | Payment link, reason, method, proof, void rules | Refund exceeds eligible amount, duplicate refund, non-admin | Immutable history and exact financial totals | Not started |
| Accounting | Insurer costs / tariffs | Effective dates, frozen cost snapshot, insurer identity | Missing tariff, stale tariff, forbidden mutation | Actual cost only after policy availability; historic reports stable | Not started |
| Notifications | Email / WhatsApp | Language templates, delivery status, retry contract | Invalid destination, duplicate delivery, provider outage | Idempotent outbox; failed delivery visible | Not started |
| Maintenance | Payment reminders | Waiting-payment age >15 minutes, max concurrent claims, language | Paid/rejected/cancelled request, duplicate claim | At most one active claim per eligible request | Not started |
| Archives | Cancelled requests | Archive format, retention and restore | Active request, archive ID collision | Archive before weekly cleanup; restore rehearsal | Not started |
| IF AUTO | Skyline issuance | Human/robot actor, provider response, policy files | Expired kimlik, missing fields, duplicate issuance, provider timeout | Idempotency, actor trace, downloadable policy parity | [Preview reservations, manual handover and supervised Skyline sign-in](./IF-AUTO.md). Issuance remains disabled. |

## Test evidence required per route

Record:
- source route + source commit;
- exact method/path and request/response shape (redact personal data);
- authentication role and scope;
- expected status codes for success, validation failure, unauthenticated, forbidden, conflict and provider failure where relevant;
- database rows before/after and audit-log deltas;
- notification/outbox events;
- object keys, size and SHA-256 for uploads/downloads;
- test run ID, date and result on the Cloudflare preview.

## Definition of done

A route can be marked complete only after:
1. implementation uses D1/R2 and the new verified-identity adapter, not Supabase;
2. success and negative tests pass on a non-production preview;
3. database changes are transactional/idempotent where required;
4. authorization and private-file tests pass;
5. counts, financial totals and side effects match source behavior;
6. failure handling is tested and rollback path documented.

This register is a test plan, not a claim that any listed route has already migrated.
