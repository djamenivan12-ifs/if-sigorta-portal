# IF AUTO — préproduction et décision de mise en service

## État vérifié
- Tests de la plateforme et verrouillage des API locales réussis sur f89798b.
- Candidat de contrôle financier SQL testé sur base jetable; pas de migration installée.
- Audit initial: application runtime 13 findings (6 moderate, 6 high, 1 critical); all dependencies 23 (13 moderate, 8 high, 2 critical); worker 0. Framework upgrade candidate job 48844619138 resolves versions in an isolated runner. Do not merge an unreviewed lockfile or bypass the audit.

## Préparer un projet de test distinct
1. The owner must identify a separate staging Supabase project and its non-production hosting target. Never point the local bridge or a development environment at production. No production data copy: schema-only baseline, reviewed configuration, then synthetic records.
2. This repository starts with incremental migrations, not a complete initial schema. Recover the approved schema-only baseline from the owner-managed source. Verify migration history rather than blindly applying all files.
3. Execute supabase/preflight/if-auto-schema.sql in the staging SQL editor once the baseline and intended migrations are present; missing checks must block progression. It only inspects catalogs.
4. Execute supabase/preflight/if-auto-gates.sql after the inventory passes. All five boolean checks are required for the initial staging configuration. Never use this as permission to enable the worker.
5. Promote the candidate financial SQL only with staging migration tooling and a real concurrent connection test; select the owner's actual cap and product allowlist, not the test values.
6. Build restricted staging worker endpoints and technical identity. Existing local endpoints explicitly deny production-mode use; do not remove that guard as a shortcut. Dedicated short-lived scoped credential, no service-role on worker; audit, rate limit and rotation.
7. Validate provider permission, actual confirmation and independent debit reference for 1/2-year policies, original identity/country, true field semantics on all contract templates, and recovery without purchasing again.
8. Connect private staging Storage, verify bytes and field semantics after upload/copy; test completion/notification outbox on synthetic data and controlled recipients only. Test manual Skyline operations and automatic commitments under genuine concurrent connections.
9. Resolve high/critical runtime dependency findings; run fresh CI, rollback and recovery drills, and confirm host health/monitoring.
10. Owner signs off the final release and separately authorizes actual activation. Until then keep both gates OFF. No production deployments, purchase, email or WhatsApp send is authorized by this document.

## Stop criteria
Unknown provider outcome: freeze and reconcile, never retry purchase. Missing or mismatched PDF: retain reservation, alert, do not finalize. Missing evidence or unverified staging: no live mode.

The preflight is a read-only aid, not an implementation of the production worker or an executed staging check. No project provisioned or credentials requested.

## Framework upgrade result
The candidate run 48844619138 passed all application checks, Next build and compiled bridge lock with Next 16.5.1 and matching eslint-config-next. Audit reduced application runtime from 13 to 8 findings: 6 moderate, 2 high, 0 critical; all dependency findings from 23 to 8; worker remained 0. Remaining findings are in the ExcelJS dependency tree (including unzipper), not resolved by the safe non-forced update. The verified candidate dependency changes are now adopted on feature/if-auto; rerun CI before considering staging. No deployment. Do not force a downgrade to ExcelJS 1.7.0 merely to satisfy audit. Replace or safely update the workbook dependency after testing existing import/export contracts.

## Excel dependency removal
CI 48846230338 passed independent ExcelJS readback of the generated XLSX, application checks, build, release lock and dependency audit after removing ExcelJS. The tested lockfile delta is adopted, preserving the existing export route and permissions. PostgreSQL independent-connection financial test 48846034191 also passed. No deployment. Recheck final branch CI.

## Hosted staging integrated fixture
Hosted project `if-sigorta-staging` was created independently; synthetic schema from test fixtures installed and 30 schema checks passed. All 26 base public tables had RLS, private 10 MiB storage configured. No production access. Initial hosted storage CI 48849166042 passed OIDC, real upload/copy/download integrity, anonymous denial, cleanup, replay denial. The separate staging-only SQL integrated probe adds explicitly synthetic company, 828 TRY two-year rate, deposit and 1000 TRY cap; **these are not real operating settings**. The OIDC-restricted Edge Function now creates temporary Auth test actors, two distinct synthetic PDFs, checks real Storage bytes and metadata, calls the actual payment/claim/debit/completion RPCs in a rolled-back transaction, verifies unique outbox and incomplete-file rejection, and cleans files and actors. Actual provider purchase, contracts, hosted permanent worker and notification delivery are not tested by this fixture. Both operational gates stay off; no service key in GitHub. The integrated hosted test is pending.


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

## Preview host and notification tests
Pilot and monitor CI passed. Docker base-image inspection was corrected and the pinned preview image ran successfully in the isolated rehearsal (48853244074); no permanent host provisioned. Persistent incident and recovery records are local-only, with explicit unhealthy state on storage error. Added tests exercising the actual IF AUTO completion/alert notification dispatcher with a mocked Resend adapter: correct administrator destination, HTML escaping, stable idempotency key, refusal/missing acknowledgement/transport failure handling and no automatic resend on uncertain finish. No real mail or WhatsApp is sent. The monitoring and notification extensions need fresh CI before release. Production remains untouched.

## Integrated browser and accounting protection update
The Chromium-to-SQL fixture passed 48856619600 after correcting synthetic PDF download routing: one synthetic click, mismatched confirmation refused, lost response recovered without a second debit, two annual files checked, actual disposable SQL completion. PostgreSQL independent-connection freeze candidate 48856873756 passed expanded rate/deposit/withdrawal/company/old commitment/cap conflict checks. The tested candidate is installed only on synthetic hosted staging; a follow-up hosted rollback probe now checks rate/deposit/company rejection while an unposted intent exists and verifies that normal automatic completion still succeeds. No production changes. Hosted result pending.

## Scoped reserved-dossier access candidate — 2026-12-14
Added a separate Node server-side single-use read grant contract and isolated bridge CI regression. HMAC key remains server-only; token contains exact job/request/lease/revision binding, random nonce, audience and read-only scope, expires after 30 seconds by default (maximum 60 seconds). Signature, scope, exact binding, expiry and replay are checked; consumer must atomically consume nonce and revalidate current reservation on server. Never log grants or lease tokens. No purchase or upload permission. This contract does not implement durable nonce storage, authenticated grant issuance, transactional dossier retrieval, production routes or credential provisioning. Tests model concurrent redemption using an in-memory nonce set; this is not evidence of hosted replay persistence. Require reviewed atomic server-side reservation/data retrieval and expiry check at delivery, authenticated technical identity, durable replay/rate limit, key rotation and staging-only integration before deployment. Existing loopback protections and production interface OFF unchanged. CI pending.

## 14 décembre 2026 — autorisation de lecture limitée du dossier
- Migrations 20261214110327, 20261214110727, 20261214110855 et 20261214111633 appliquées au projet isolé `if-sigorta-staging` uniquement. La dernière migration corrige l'ordre de verrouillage et un nom de variable ambigu détecté par le test SQL.
- Vérification après migration : `enabled=0`, `worker_ready=0`, 0 dossier, 0 job, 0 intention d'achat, 0 autorisation. Les trois RPC (contrôle réservation, émission du grant, consommation du grant) renvoient false quand le réglage est fermé.
- Test SQL réel dans une transaction entièrement annulée : dossier/client/paiement/job synthétiques; autorisation créée, seconde autorisation simultanée refusée, consommation réussie une seule fois, rejeu et nouvelle autorisation après consommation refusés. Vérification après ROLLBACK : tables vides et réglages fermés.
- Trois routes staging-only sur `feature/if-auto` : `/api/if-auto/worker/claim`, `/api/if-auto/worker/dossier-grant` et `/api/if-auto/worker/dossier`. Le client Worker enchaîne claim → grant unique → lecture du dossier, sans retry. Elles exigent explicitement le mode staging, une URL Supabase de staging exacte, un secret Worker et une clé HMAC côté serveur. Aucune clé n'est exposée au Worker; le grant expire en 30 s et est consommé par RPC atomique. Les réponses déclarent toujours `canPurchase=false` et `canUpload=false`.
- Client Worker sans retry ajouté et testé par mocks. Il refuse le domaine de production `ifsigorta.com`, n'accepte que les déploiements Vercel HTTPS, et ne retourne un dossier que si le contrat de réponse exact est respecté. Il n'est pas encore raccordé au runtime Cloudflare; aucune variable d'environnement n'a été configurée et les routes restent OFF.
- Aucune donnée réelle, aucun PDF client, aucun message et aucun achat utilisés dans la préproduction. Aucune migration ni route IF AUTO n'a été déployée en production.


## 14 décembre 2026 — normalisation initiale des nationalités
- Ajout de `workers/skyline/nationality-mapping.mjs`: les libellés français, anglais, turcs et certains anciens codes ISO sont normalisés vers un code ISO alpha-3 interne.
- Le payload de préproduction conserve `originalNationality` et ajoute `nationalityCode`. Une valeur non reconnue donne un code vide; elle n'est jamais devinée.
- Tests de non-confusion Niger/Nigeria, Congo-Brazzaville/RDC, variantes d'accents/apostrophes, et mapping fournisseur explicite ajoutés au workflow de bridge.
- **Limite importante :** la liste d'alias est initiale et ne couvre pas encore tous les pays. Le code ISO est interne, pas une option Skyline. Aucun mapping de menu Skyline n'a été vérifié; `providerMappingVerified` reste false et l'émission automatique reste bloquée.
- Prochaine étape : compléter la table pour toutes les valeurs possibles dans les formulaires direct/partenaire, puis comparer les valeurs avec les options réellement proposées par Skyline dans une session supervisée sans cliquer sur acheter. Ne jamais déduire une option fournisseur uniquement à partir d'une traduction.


## Nationality dropdown verification (read-only)

The internal ISO-3 mapping now covers every nationality label currently offered by the direct and partner request forms. This does **not** verify Skyline's own dropdown values. To inspect those values during a supervised session without filling or submitting the form, run `npm run inspect:nationality-options` from `workers/skyline` with `IF_AUTO_AUTHORIZED_PREVIEW=1`, log in manually, and open `Yabancı Sağlık > Yeni Poliçe`. The diagnostic only reads the nationality select options and reports `providerMappingVerified: false`; it does not quote, purchase, upload, or submit. Review the returned labels and values before adding any explicit provider mapping.
