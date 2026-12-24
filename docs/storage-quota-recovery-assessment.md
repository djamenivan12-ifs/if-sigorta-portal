# Storage-quota recovery assessment — read-only

Date: 2026-12-24  
Production project: `ozsvvvuoxberghwhcect`  
No objects, rows, policies, buckets, or project settings were changed.

## Fresh usage snapshot

A read-only query against `storage.objects` returned:
- `insurance-documents`: 968 objects, 1,017.77 MiB.
- `cancelled-request-archives`: 31 objects, 0.14 MiB.
- `refund-proofs` exists and is private; the bucket had no listed objects in the query result.

The `insurance-documents` bucket is private and has no bucket-level file-size or MIME allowlist configured. App-level validation exists in code for key upload flows; the migration must preserve it.

## Freshly checked potential cleanup subset

I ran a conservative, read-only candidate count using current live references:
- request status is `policy_available`;
- request was updated more than two days ago;
- document type looks like passport, kimlik, payment receipt, or receipt;
- the object is not referenced as an insurance policy path, cancelled archive attachment, or active/retained document-preparation source/destination.

This returned **85 candidate rows totalling approximately 130.87 MiB**.

This is only an estimate, **not a deletion manifest and not authorization to delete**. Before any cleanup, every exact object must be rechecked through the Storage API (not SQL deletion), including all reference tables, archive manifests, temporary copy records, and the app's retention/cleanup invariants. The query may miss references stored in other tables or encoded in application logic. A safe operation would require an exportable manifest, hash/size verification, and a recovery path.

## Interpretation

- The bucket is only slightly over a nominal 1 GiB quota, but storage restriction behavior may depend on provider billing-period accounting and may not be lifted immediately by deleting files.
- A cleanup of roughly 131 MiB would likely bring the current raw object sum below 1 GiB, but **cannot be relied on as an immediate service-restoration guarantee**.
- A paid-plan upgrade could be a faster provider-side recovery route, but it would exceed the user's stated approximate $5/month additional budget. No upgrade has been made or requested.
- A rushed migration to D1/R2 is not the fastest safe emergency remedy because auth, 45 live tables, SQL functions/triggers, private files, and scheduled jobs must all be migrated and verified.

## Stop point requiring owner authorization

The next production action is a choice between:
1. approving a precisely verified, reversible storage cleanup after a final object-level audit; or
2. authorizing a temporary paid-plan upgrade if immediate restoration is more important than the budget ceiling.

Until the owner explicitly authorizes one of these actions, continue only with read-only checks and isolated migration preparation.
