# Authentication role and object-verification parity audit

**Scope:** static review on `develop` of `lib/auth/roles.ts`, `lib/auth/requireApiPartner.ts`, `lib/security/verifyStoredDocument.ts`, and `lib/security/fileSignature.ts`. This is not a penetration test. No secrets were read and no live request or object operation was performed.

## 1. Role source and partner lookup

- The allowed application roles are exactly `agent`, `admin`, and `partner`.
- `getUserRole` reads `app_metadata.role`, accepts only those strings, and returns null for any other value.
- `requireApiPartner` validates the session with `supabase.auth.getUser()`, reads the role from user app metadata, and rejects non-partner roles.
- It then uses the service client to find the partner row by `auth_user_id = user.id`. A database lookup error returns 500; no matching row or an inactive partner returns 403.
- The successful result exposes partner fields to the calling server handler, including company/manager names, email, WhatsApp fields and activation state.

### D1/R2 requirements
1. Keep role claims in a trusted server-controlled identity source. Do not use user-editable profile metadata or request-body roles as authorization.
2. Keep the identity-to-partner mapping in D1 and verify it for every protected partner operation; an authenticated role alone does not establish which partner row the user owns.
3. Recheck partner active status at the mutation boundary for operations that can be invoked after a prior lookup.
4. Keep service bindings private and avoid logging full database error objects if they can contain sensitive query context.
5. Add tests for missing/unknown role, valid role with no partner row, inactive partner, duplicated identity mapping, and role or activation changes between initial authorization and mutation.

## 2. Stored-document verification

`verifyStoredDocument` splits a bucket-relative object path into directory and filename, lists that directory with the filename as a search term, finds an exact filename match, and checks metadata size is finite, greater than zero and no more than 10 MiB. It downloads the object, compares downloaded size with metadata, and checks the first eight bytes against recognized signatures. An optional `pdfOnly` flag restricts accepted content to PDF.

The signature helper recognizes:
- PDF by the `%PDF-` prefix;
- PNG by its eight-byte signature;
- JPEG by the `FF D8 FF` prefix.

### D1/R2 requirements
- Implement object verification against the exact R2 key; do not rely on a directory listing as the authoritative existence check.
- Compare actual downloaded/streamed byte count with the stored object size and enforce the 10 MiB ceiling before buffering a whole object.
- Treat MIME metadata and filename extension as claims, not proof of content type.
- Preserve the optional PDF-only rule wherever the caller requires it.
- Consider content that begins with a valid signature but is malformed or polyglot: signature checks establish only a basic type gate, not full safe parsing.
- Verify ownership and allowed key prefixes before any read, copy, adoption, or delete; valid file bytes do not establish authorization.

## 3. Important boundaries

- The inspected partner guard uses a privileged client only after session and role checks, but the service client itself bypasses ordinary user-level controls. Its callers must still enforce ownership and active status.
- The document verifier downloads the object after metadata validation. The route must still constrain the path to the current user/request and prevent path substitution.
- This review does not establish whether every route uses these helpers, nor whether every helper call is followed by the correct ownership checks. That requires a complete call-site inventory and route-by-route review.
- The role helper's use of `app_metadata` is visible in the source; the trustworthiness of how those claims are provisioned and updated in production was not verified.

## 4. Cutover test cases

1. Forged role in request JSON does not grant access.
2. A partner user cannot access another partner's object by changing the key.
3. Inactive partner is denied even if an old session remains valid.
4. Metadata size and actual byte count mismatch is rejected.
5. Empty, oversized, unknown-signature and wrong-type objects are rejected.
6. A valid prefix with malformed document content is handled by the downstream parser safely.
7. R2 read, copy and delete operations fail closed on missing ownership context.
8. Service binding is unavailable to browser/client code and never returned in responses.

## Verification boundary

Static source review only. No live identity configuration, R2 bucket, production credentials, or protected route behavior was tested.
