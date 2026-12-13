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

## Operator handover and last gate
Before staging: choose a separate Supabase project and non-production hosting environment; create dedicated restricted worker identity; apply migrations and run the integration suite on actual PostgREST/Storage; never reuse production keys. Test controlled recipient delivery and reconciliation with provider-approved sandbox or supervised evidence. Keep `IF_AUTO_WORKER_READY=false`, SQL `worker_ready=false`, and do not set operational `enabled` until owner approval and all prerequisites are met. Local bridge flags must remain unset in deployments. If a provider action is uncertain: stop new purchases, retain reservation, reconcile independently from the provider transaction/history, recover existing documents only; never repeat purchase. If either annual PDF fails verification: retain the dossier, send one alert, do not mark available. On an uncertain finalization response: retrieve stored result and replay exactly the same completion payload only, never purchase again. Actual notification delivery, worker secret rotation, authorization and financial concurrency tests remain mandatory. This is a handover checklist, not a deployment authorization.

## Compiled release lock test
The isolated two-year SQL workflow and Next build passed on 083fe44. CI now starts the compiled application on loopback, intentionally sets all local test switches, uses an ephemeral key and a local database canary, and verifies all four development-only routes return 503 without touching the database. This tests production-mode code locally, not a real deployment. Do not confuse a successful lock test with production readiness: live worker routes, actual provider purchase authorization, verified policy semantics, private Storage, technical identity, financial concurrency and dependency audit still require evidence. CI pending for this addition.

## Finance hardening candidate
The financial policy/manual-guard SQL is currently a tested-intent candidate in tests/fixtures, not an installed migration. Promote only after review of actual staging schema, concurrent transactions and all manual accounting mutations. The cap and product allowlist must be explicitly configured by the owner; no default approval. The independent npm dependency audit reports production findings without modifying lockfiles; review before activation.


## Verified hosted staging results — 2026-12-11

- Dependency audit: 0 reported npm vulnerabilities in app runtime, all app dependencies, and worker at 9624229 (run 48847765112). Audit is time-dependent, not a guarantee against every vulnerability.
- PostgreSQL separate-connection financial conflict test: run 48846034191 passed.
- Dedicated Supabase project: if-sigorta-staging; synthetic baseline only, not a production schema clone. Actual hosted schema checks passed (30/30 before the staging-only replay table was added), private Storage bucket configured, RLS enabled on all public tables, security advisors returned no lints.
- Storage-only OIDC smoke: 48849166042 passed.
- Hosted integrated smoke: 48849941378 passed, using the actual Storage API, temporary Auth users with server-managed app_metadata, two distinct synthetic annual PDFs, SQL payment confirmation/reservation/intent/debit reconciliation/completion/outbox, partial-finalization rejection, replay protection and rollback. Actual provider purchase and real notification delivery were NOT executed.
- Post-run database inspection: 0 retained users/files/clients/requests/outbox/intents; both IF AUTO flags false; 0 public tables without RLS. Synthetic insurer, rate, deposit, cap and replay-run markers remain in staging only.

## Release decision: BLOCKED for real issuance

The hosted synthetic chain is verified. The actual automated provider purchase, real provider transaction proof, and actual contract field validation are not implemented/validated. The local runner is a preview-only worker. No permanent operational browser host or scoped live worker credential exists; no live provider access or production change is authorized.

Required external evidence before further provider-specific implementation:
1. Skyline's explicit authorization for automated issuance and an approved sandbox/demo access with no real charge (or an alternative documented provider-approved validation procedure).
2. Verified mapping and sample contract templates for each approved product, actual one- and two-year confirmation formats, and a reliable independent debit reference and lookup mechanism. No PII/secrets in GitHub, logs, or chat. Keep unknown lookup outcomes supervised; never repeat an uncertain purchase.
3. Owner-selected approved products and actual cap; complete staging API/runner, stable technical identity and private secret provisioning on a separate host. Synthetic cap/rates do not authorize real purchase.
4. Verified full schema compatibility and accounting mutation coverage (the current isolated baseline is deliberately incomplete), controlled notification delivery and real PDF semantic tests, independent hosting and monitoring, final release approval.

Do not deploy or merge into production. Keep the compile-time and DB operational gates OFF until all conditions pass. No site or production database touched during the hosted tests.

## 2026-12-12 — consolidated boundary before supervised pilot
- Cloudflare is the selected host; Oracle is abandoned. Manual hosted synthetic cycle passed with two 601-byte fixtures, closed gates before/after and zero provider traffic. Cron v2 is deployed per operator, but database remains pending as of 00:58 UTC. It is not evidence of scheduled execution. Do not run manual cycle against the pending one-shot job during cron verification.
- Independent PostgreSQL concurrency and actual repository accounting RPC tests passed (48906914610); refund stale queue and payment-lock tests passed (48907423728). Eight IF AUTO explicit business conflicts now return PT409 in staging, both gates closed. Refund guard remains isolated candidate, not installed.
- Recipient routing and simulated callback tests passed (48909164729); direct snapshot, partner activity checks, invalid recipient suppression. No actual provider delivery, and recipient guard remains isolated candidate.
- Archive candidate preserves all durable purchase intents, normal cancelled-dossier queue, service-only review. First test verified the database refused deletion but asserted an overly specific SQLSTATE; corrected assertion now requires exact intent foreign key and integrity error. Retest pending. Retention and complete archive design remain unresolved.
- Production compatibility inventory is read-only, with 27 of 29 targeted checks different/missing in deliberately simplified staging. Existing function-body comparisons are not a complete clone or release proof.

### First supervised real-client preview: operator prerequisites
No actual client data in staging or GitHub. Do not put personal data, PDF contents, passwords or keys in chat. Use the existing local ignored pilot input and the operator's authorized session. Before any real purchase, record approved provider method, product/price/credit, independent debit evidence route, document review and explicit operator authorization. Use the existing manual business workflow for any separately authorized issuance, not the synthetic worker. The preview stops before purchase. Real purchase, actual PDF semantic proof and scoped live queue bridge are still missing. Never use a successful synthetic test to justify enabling either operational flag.

## Post-correction hosted regression
At 2026-12-12, the local pilot preflight browser suite 48909960638, dependency audit 48909960632, integrated browser+SQL fixture 48909960569, bridge 48909960667 and hosting rehearsal 48909960711 passed. Scheduled synthetic job reached passed at 01:00:08 UTC, both flags false; source confirmation via Cloudflare logs remains outstanding. Re-run hosted staging storage/transaction smoke with method guard and response disposal after the installed PT409 correction. Baseline catalog inspection showed zero clients/requests/outbox/intents/auth users and one unrelated 68-byte object in private insurance-documents bucket outside pending fixture prefix; leave untouched. This run creates temporary synthetic users and files via existing test endpoint, not actual policies, and checks cleanup. No production modifications. Regression run pending.

## 2026-12-13 — supervised real hosted login evidence
Private Cloudflare Worker login-only invocation passed; owner receipt dashboard_verified_same_tab, authenticated=true, browserClosed=true, 13 successful API responses and zero API failures. All irreversible actions false. Redeployed with all three flags off and no targets. Private preview credentials cleanup pending, no repeat using consumed permit. This supersedes the earlier statement of no hosted real provider access for login only; recurrent worker, scoped live API, independent debit and real purchase remain unverified. IF Sigorta alone handles notifications; validate its existing integration without adding an IF AUTO notification sender. NO GO real issuance remains in effect.
