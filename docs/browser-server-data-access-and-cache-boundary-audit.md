# Browser/server data-access and cache boundary audit

**Scope:** static review of the production `develop` branch files fetched on 2026-12-24. This is a migration design note, not a runtime or penetration test.

## Files inspected

- `app/layout.tsx`
- `lib/supabase/client.ts`
- `lib/supabase/server.ts`
- `lib/supabase/service.ts`
- `next.config.ts`
- `vercel.json`
- `package.json`
- `app/api/cron/payment-reminders/route.ts`

## Observed boundaries

1. The browser client uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. These are public configuration values; the browser client must never be given the service-role secret.
2. The server session client is marked `server-only`, uses the publishable key, and obtains auth cookies through Next's `cookies()`. Cookie writes are best-effort because some Server Components cannot mutate cookies directly.
3. The service client is marked `server-only`, requires `SUPABASE_SERVICE_ROLE_KEY`, and disables persisted sessions, token refresh, and URL session detection. Every future D1/R2 service binding must remain server-side and must not be imported into client bundles.
4. The payment-reminder route runs on Node.js with a 60-second maximum. It compares the bearer value with a timing-safe equality check after checking equal byte lengths, returns `Cache-Control: no-store`, claims jobs through an RPC, rechecks recipient eligibility immediately before sending, and conditionally finalizes only the matching request/token still in `processing`.
5. `next.config.ts` applies security headers globally. CSP connect sources are derived from the configured Supabase origin; scripts permit `unsafe-inline`, and production excludes `unsafe-eval`. Images allow same-origin, data and blob; external object-store hosts are not currently included in `img-src`.
6. `vercel.json` selects region `hnd1`. This is an application deployment-region setting; it does not establish the Supabase database's storage region or authorize cross-border personal-data transfer.

## Migration implications

- Keep all D1 administrative credentials and R2 write/delete credentials in server-only modules. Do not expose them through `NEXT_PUBLIC_*` or serialize them into client props.
- Preserve the distinction between cookie-authenticated user access and privileged service operations. Privileged handlers must authenticate the actor, check role and record-level scope, and only then use server credentials.
- For private R2 documents, avoid relying on the global image CSP as authorization. Prefer authenticated server-mediated downloads or short-lived signed URLs with narrowly scoped object keys; apply the required privacy/legal review before enabling cross-region storage.
- Keep sensitive API responses and authenticated document endpoints explicitly non-cacheable. Review any future CDN or Next cache changes for user-specific responses.
- If D1 replaces Supabase RPCs, retain the reminder route's claim token, immediate recipient recheck, conditional finalization, and explicit handling of ambiguous external-send outcomes.
- Add deployment checks that fail if service credentials are absent or accidentally included in client-side bundles. Also test CSP against the actual final R2 delivery approach before enabling it.

## Verification limits and unresolved items

- No build, lint, typecheck, regression suite, live endpoint request, or browser security test was run as part of this static inspection.
- The expected root `middleware.ts` path returned 404 on `develop`; this only establishes that no file exists at that exact path, not that the application has no other request interception or auth guards.
- `app/api/documents/route.ts` and `app/api/upload/route.ts` also returned 404 at those exact paths. Do not infer absence of document routes elsewhere; route inventory must be resolved from the repository tree/search before migration.
- The current CSP's `img-src` excludes external R2 origins. This is not a defect while the current storage flow does not require browser-direct R2 images; it becomes a compatibility checkpoint if direct object URLs are introduced.
- No production environment variables or deployed response headers were inspected.

## Readiness conclusion

The existing code establishes a useful server/browser credential separation, but this audit alone does not certify every route. Before switching storage or database providers, complete a route-by-route authorization/cache inventory and verify the actual deployed headers and private-document delivery design. No application code or production data was changed by this audit.
