# Preview status — 2026-12-27

## Remote resources

- Worker: `if-sigorta-api-preview` at https://if-sigorta-api-preview.djamenivan12.workers.dev/
- D1: `if-sigorta-preview`, ID `6f1cbda0-ccb3-48b0-907d-12f7a7caf63b`
- Private R2: `if-sigorta-preview-documents`, public access disabled
- Last deployed Worker version: `98e1963a-99fc-4cfd-a2be-716489558112`
- Remote migrations: 0001–0016. Local migrations: 0001–0027.

The remote Worker has been exercised with synthetic request submission, private uploads, tracking, login, role restrictions, assignment, payment receipt review and private downloads. The latest local changes have not been deployed or tested remotely.

## Quota blocker

The reference catalog import exhausted the D1 free daily row-write allowance. Cloudflare rejected migration 0017 with error 7500 and instructed waiting until midnight UTC or upgrading. No paid upgrade was made. Resume after 2026-12-28 00:00 UTC and check the actual migration state first. Do not reimport the catalog.

The preview contains 81 provinces, 973 districts, 32,254 neighborhoods and 8 public price bands. The source catalog differs from the older 32,068-row fixture expectation. All imported IDs and parent references were checked. The import used public reference rows only.

## Local implementation

The local Worker adds partner drafts and submissions, policy preparation, insurer cost snapshots, cash entries and refunds, price and insurer administration, service settings, staff provisioning and account recovery, notes, monthly PDF reports, XLSX exports, renewals and a notification outbox. It also creates verified, read-only snapshots of cancelled requests and supports opt-in, allowlisted payment reminders. External delivery is disabled. Snapshots retain live records and do not purge them. Older documents without an original recorded checksum can only be verified against their snapshot checksum. These features still need remote verification.

The new admin checks identify missing bank and contact settings, inactive or unpriced partners and gaps in insurer cost coverage by duration. The pricing and cash forms use company names. The partner workspace shows private prices, accepts corrected payment receipts and only releases published PDFs within the covered years. Reassigning a partner account during a receipt upload blocks adoption of the receipt.

The 28 December local update adds filtered and scoped request queues, administrator assignment, partner grid replacement with optimistic concurrency checks, an accounting summary and lookup of refundable amounts by request reference. Insurer balances are current. Historical balance reconstruction and a comparison with authorized source totals are still pending.

Locally, 211 tests passed. The isolated Worker rehearsal passed 51 HTTP checks with 27 migrations, a partial refund and void, a two-partner grid update, five matched R2 objects, zero foreign key violations and zero outbound requests. The admin and partner interfaces were also exercised in a simulated DOM in French, English and Turkish. GitHub baseline 5b308c0 passed both checks with 194 tests. The dependency audit reported zero vulnerabilities for the Worker lockfile. The separate legacy application lockfile reported 20 vulnerabilities, including 2 critical and 9 high. Review and remediate these before any continued use or cutover of that application. No production dependency was changed.

## Remaining work

- Apply migrations 0017–0027 to the isolated preview, deploy and run the synthetic smoke tests and browser regression checks.
- Complete and verify archive retention and any authorized purge procedure. The current implementation preserves live records. Verify notification delivery and reminders with approved test recipients and provider credentials. Both remain disabled by default.
- Verify any remaining source-specific workflows and compare the deployed interface with the existing site.
- Design and rehearse secure account enrollment or password migration, and verify role and permission mapping.
- Prepare a consistent production export only with explicit authorization. Reconcile all tables, relationships, financial totals and R2 object hashes, and rehearse restore and rollback.
- Review performance, abuse protection, accessibility and security in the deployed environment. Obtain explicit approval before any production writes, traffic switch or DNS change.

No production site, DNS or real customer records were modified.
