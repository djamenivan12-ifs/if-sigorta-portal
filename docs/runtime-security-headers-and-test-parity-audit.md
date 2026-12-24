# Runtime, security-header and regression-test migration audit

**Scope:** static review of `package.json`, `next.config.ts`, `vercel.json`, and `tsconfig.json` on `develop`. No build, lint, test suite, or deployment was run during this review.

## 1. Existing validation contract

The repository exposes:
- `lint` via ESLint;
- `typecheck` via Next.js type generation followed by TypeScript;
- a broad `check` script combining lint, typecheck, regression tests, and database-focused tests for accounting, price grids, payment decisions, document workflow, refunds, direct-request deduplication, RPC conflicts, reminders, WhatsApp template setup, partner bulk pricing, request-period deduplication, and cancelled archives.

This is a valuable baseline, but it validates the current Next.js/Supabase implementation. It does not prove a Cloudflare Worker/D1/R2 implementation behaves equivalently.

### D1/R2 migration requirement
Create a separate Cloudflare test suite rather than deleting or weakening the existing checks. Reuse business-rule fixtures where possible, but add D1-specific transaction/concurrency tests and R2-specific key/byte-integrity tests. Record exact commands and actual outcomes in CI; do not mark tests as passing merely because scripts exist.

## 2. Runtime assumptions

- `vercel.json` sets the region to `hnd1`; this is a deployment-region choice, not evidence of the Supabase project's data region or a legal transfer assessment.
- The payment-reminder route explicitly selects Node.js runtime and allows up to 60 seconds. A Worker port must fit Cloudflare's execution, CPU, streaming and scheduled-trigger constraints; avoid assuming Node-specific APIs work unchanged.
- `next.config.ts` builds a Content Security Policy using the configured Supabase origin and its WebSocket origin. Removing Supabase requires an intentional CSP update for the new API/object origins, not a blanket wildcard.
- `poweredByHeader` is disabled.
- TypeScript strict mode is enabled; `supabase/functions` is excluded from the main TypeScript project.

## 3. Security-header implications

The current CSP includes `default-src 'self'`, inline scripts/styles, a development-only `unsafe-eval`, Supabase origins in `connect-src`, and restrictive frame/form/base/object directives. Other headers include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive Permissions Policy, and same-origin opener/resource policies.

For a Cloudflare cutover:
- replace the Supabase connection origins with the exact deployed API and any required object-access origin;
- keep production free of `unsafe-eval`;
- do not introduce broad `https:` or `*` sources merely to make a page work;
- test login, document upload/download, PDF preview, WhatsApp/admin actions and error reporting under the final CSP;
- ensure private R2 objects are not made public just to satisfy browser CORS or CSP.

## 4. Runtime parity checklist

1. Run the full existing `npm run check` in a controlled CI environment and preserve its actual result as the Supabase baseline.
2. Build the Cloudflare target separately and validate bindings, migrations, and route compatibility.
3. Test production headers, cookie/session lifecycle, cache behavior, and no-store responses after routing changes.
4. Test large document uploads and downloads near the 10 MiB limit, including interrupted streams.
5. Test scheduled work, lease recovery, duplicate delivery and operation timeouts under the actual Cloudflare runtime.
6. Verify the target deployment region and data-transfer implications with the actual account configuration; do not infer these from `hnd1`.

## Verification boundary

This document records source-level configuration and the test scripts declared by the repository. No tests were executed, no deployed headers were fetched, and no Cloudflare resource or production configuration was changed.
