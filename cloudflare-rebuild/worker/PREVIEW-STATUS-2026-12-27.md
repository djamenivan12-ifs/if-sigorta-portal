# Preview status — 2026-12-27

## Remote resources

- Worker: `if-sigorta-api-preview` at https://if-sigorta-api-preview.djamenivan12.workers.dev/
- D1: `if-sigorta-preview`, ID `6f1cbda0-ccb3-48b0-907d-12f7a7caf63b`
- Private R2: `if-sigorta-preview-documents`, public access disabled
- Last deployed Worker version: `98e1963a-99fc-4cfd-a2be-716489558112`
- Remote migrations: 0001–0016. Local migrations: 0001–0023.

The remote Worker has been exercised with synthetic request submission, private uploads, tracking, login, role restrictions, assignment, payment receipt review and private downloads. The latest local changes have not been deployed or tested remotely.

## Quota blocker

The reference catalog import exhausted the D1 free daily row-write allowance. Cloudflare rejected migration 0017 with error 7500 and instructed waiting until midnight UTC or upgrading. No paid upgrade was made. Resume after 2026-12-28 00:00 UTC and check the actual migration state first. Do not reimport the catalog.

The preview contains 81 provinces, 973 districts, 32,254 neighborhoods and 8 public price bands. The source catalog differs from the older 32,068-row fixture expectation. All imported IDs and parent references were checked. The import used public reference rows only.

## Local implementation

The local Worker adds partner drafts and submissions, policy preparation, insurer cost snapshots, cash entries and refunds, price and insurer administration, service settings, staff provisioning, notes, monthly PDF reports, XLSX exports, renewals and a notification outbox. External delivery is disabled. Local tests and Wrangler's local migration and dry-run checks passed. These features still need remote verification.

## Remaining work

- Apply migrations 0017–0023 to the isolated preview, deploy and run the synthetic smoke tests and browser regression checks.
- Complete and verify parity for production archives, retention and reminder routines, notification delivery and any remaining source-specific workflows. Notification provider credentials and approved test recipients are not configured.
- Design and rehearse secure account enrollment or password migration, and verify role and permission mapping.
- Prepare a consistent production export only with explicit authorization. Reconcile all tables, relationships, financial totals and R2 object hashes, and rehearse restore and rollback.
- Review performance, abuse protection, accessibility and security in the deployed environment. Obtain explicit approval before any production writes, traffic switch or DNS change.

No production site, DNS or real customer records were modified.
