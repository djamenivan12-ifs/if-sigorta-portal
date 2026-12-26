# Production snapshot — read-only verification

Date: 2026-12-24  
Project: `if-sigorta-portal` (`ozsvvvuoxberghwhcect`)  
Application repository commit: `4749d6167250fa1f7e48794e11a9f8bee661ea55`  
Scope: read-only metadata, catalog queries and deployment inspection. No SQL writes or storage writes.

## Hosting and release

- Vercel team plan: Hobby.
- Linked project: `if-sigorta-portal`, framework Next.js.
- Latest production deployment inspected: state `READY`, branch `develop`, commit `4749d6167250fa1f7e48794e11a9f8bee661ea55`, created 2026-12-13.
- Production deployment URL returned by Vercel: https://if-sigorta-portal-6vos606v1-djamenivan12-ifs.vercel.app
- A Vercel READY state only confirms the deployment build/release status; it does not prove the full app works while Supabase APIs/storage are restricted.

## Supabase production project

- Status returned by project metadata: `ACTIVE_HEALTHY`.
- PostgreSQL: 17.6.1.155; region `ap-northeast-1`.
- The current app depends on Supabase Auth, Postgres, Storage, and server-side service-role operations. Thus an active database status does not remove the separate storage-quota restriction reported previously.

## Live public schema inventory

A read-only database catalog query found **45 public base tables**. Core business tables include:
- clients, insurance_requests, payments, insurance_policies, uploaded_documents, document_preparations;
- partners, partner_request_drafts, partner_submission_operations, partner_price_ranges;
- insurance_companies, insurance_prices, insurance_price_ranges, insurance_cost_rates, insurance_nationality_rates;
- insurance_renewals, client_refunds, insurance_company_deposits, insurance_company_withdrawals;
- activity_logs, request_notes, client_notes, insurer_request_events;
- notification_outbox, payment_reminders, workflow_operations, payment_decision_operations;
- cancelled_request_archives, cancelled_archive_files, cancelled_archive_queue, cancelled_archive_tokens;
- if_document_copy_cleanup_log, if_document_copy_cleanup_tokens, accounting_operations and related history/settings tables;
- provinces, districts and neighborhoods.

Selected live row counts returned by the catalog included: clients 175, insurance_requests 156, payments 155, insurance_policies 189, uploaded_documents 712, document_preparations 1,337, and insurance_renewals 131. These are a point-in-time snapshot and must be re-counted during export/import.

The live catalog is important because the repository contains only 25 checked-in SQL migrations and does not include a complete canonical initial schema. A D1 migration must use the live schema as a source of truth, not infer every column from the repository.

## Live routines, triggers and scheduled jobs

The live database exposes a large set of application functions, including:
- payment and request operations: `decide_payment`, `create_direct_request`, `create_partner_request`, `find_same_insurance_request`;
- pricing/accounting: `save_price_grid`, `accounting_write`, `accounting_state_at`;
- notifications/reminders: `claim_notifications`, `finish_notification`, `claim_payment_reminders`, `payment_reminder_recipient`;
- document cleanup/archives: `claim_document_cleanup`, `finish_document_cleanup`, `cancelled_request_snapshot`, `finalize_cancelled_archive`, `consume_cancelled_archive_token`;
- admin listing, rate limiting and insurer event ledger functions.

Triggers enforce invariants for refund history, payment refunds, insurer business codes, insurance-rate history, prepared document adoption, insurer-request event capture, nationality-based request costs, and archived request ID reuse. These are required behavior, not optional implementation details.

The live `cron.job` catalog returned:
- payment reminder HTTP job every minute: **inactive**;
- cancelled archive queue every Monday at 00:00: active;
- cancelled archive dispatcher every 10 minutes: active;
- document-copy cleanup dispatcher every 5 minutes: active.

These active jobs must be accounted for in a cutover plan. Do not disable or modify them during the audit.

## Security-advisor observations (not changes)

The Supabase advisor returned warnings including:
- leaked-password protection disabled;
- an RLS policy performance warning on the agent profile table;
- extensions in the public schema (`btree_gist`, `unaccent`);
- 22 tables with RLS enabled and no policies, and 12 unindexed foreign keys.

“RLS enabled without policies” is not, by itself, proof of public exposure: actual grants and API exposure settings must also be checked. This audit does not modify any policy or grant. These findings should be assessed separately from the urgent site restoration.

## What this means for Cloudflare D1

The live system is more complex than a basic CRUD app. A safe migration must reproduce:
1. all 45 public tables and their columns, keys, defaults, checks, unique constraints and foreign keys;
2. critical transaction and idempotency behavior currently implemented by PostgreSQL functions;
3. triggers and business invariants;
4. the authentication user directory and role/partner associations;
5. all scheduled work and its safe retry/lease semantics;
6. private object references and the archive/cleanup workflows.

## Immediate restoration path — no production changes taken

The current evidence shows the latest Vercel production deployment is READY, while the previously reported restriction is specifically related to Supabase storage quota. The fastest potential recovery paths to evaluate are:
1. verify the current restriction and actual failing endpoints;
2. if service remains restricted, compare a carefully validated storage-only cleanup of confirmed obsolete objects against a temporary paid-plan upgrade. Do not delete anything without fresh live reference checks and explicit authorization;
3. avoid a rushed full D1 cutover as an emergency fix: it requires an auth, schema, storage, and workflow migration and cannot be safely completed by simply changing environment variables.

No cleanup, upgrade, production deploy, cron modification, schema mutation, or source-data export was performed by this snapshot.
