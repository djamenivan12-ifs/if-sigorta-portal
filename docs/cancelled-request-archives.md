# Weekly cancelled request archives

All dossiers cancelled at Monday 00:00 UTC (03:00 Istanbul) enter a durable queue. Five dossiers are processed per worker call; the ten-minute retry cron only drains this queue. Newly cancelled dossiers wait until the next Monday. No immediate cleanup is performed when deploying.

The worker validates each attachment, writes a private JSON manifest outside the application tables, downloads it again and checks SHA-256. It then calls a transaction that compares the complete snapshot under write locks. Only an unchanged cancelled dossier with a verified archive is removed. Failure, missing attachments, changed status or timeout preserves the dossier for retry. Client accounts and shared client records are not deleted.

The JSON manifest contains the dossier, client snapshot, payments, refunds, documents, policies, renewals, notes, activity and operation records. Original private attachment objects remain protected from storage cleanup by archive references. The database retains only the archive index/file references plus the existing insurer accounting event ledger. Active dossier, payment, refund and related workflow rows are deleted. Finance readers merge immutable archived transactions without double counting, and archive records are read-only.

Admin access: `/admin/archives`, with verified manifest and attachment downloads. Other roles cannot read archives. The worker authenticates short-lived, single-use random tokens minted by the database scheduler; no permanent secret is embedded in cron SQL. Failed queue rows are visible in the archive page.

Deployment order: run full checks/build; apply the schema migration; deploy Edge Function using its Deno import map and `lib/archives/worker.ts`; deploy the frontend/accounting readers; verify a `previewId` call (uploads and verifies only, never deletes); apply the separate activation migration last. The worker uses custom single-use authentication, so `verify_jwt=false` is required.

Pause: `select cron.unschedule('if-sigorta-weekly-cancelled-archives'); select cron.unschedule('if-sigorta-cancelled-archive-worker');`. Keep archive readers and protected files in place after stopping jobs. Do not roll back the accounting readers after deletion without a reviewed restoration from manifests. Archives do not expire automatically.
