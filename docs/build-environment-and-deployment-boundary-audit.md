# Build, environment and deployment-boundary audit

**Source reviewed:** `develop` at the audit's recorded production baseline  
**Audit branch:** `migration/cloudflare-d1-audit`  
**Method:** static review of `package.json`, `vercel.json`, `next.config.ts`, `.gitignore`, `lib/supabase/server.ts`, and `lib/supabase/service.ts`. No build, tests, deployment, or environment-secret inspection was performed.

## Findings

### 1. Current runtime is still a Next.js/Vercel application
- `package.json` defines Next.js 16.3.0, React 19.2.8, server scripts, lint, typecheck and a multi-stage `check` suite.
- `vercel.json` sets region `hnd1`. This is a Vercel function-region setting, not evidence of the Supabase database region or a complete data-residency guarantee.
- The reviewed files do not constitute a Cloudflare deployment configuration. A D1/R2 target must be implemented and validated separately; changing a region field does not migrate data or application runtime.

### 2. Environment contract currently depends on Supabase
The server-side session client requires:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The privileged service client additionally requires:
- `SUPABASE_SERVICE_ROLE_KEY`

Both client factories are marked `server-only`. The service client disables persisted sessions, token refresh, and session URL detection. These are useful boundaries to preserve during refactoring, but they do not prove every caller is correctly authorized.

**Migration consequence:** create an explicit environment-variable matrix per runtime (local/test, preview, production), listing purpose, secret/public classification, owning component, and rotation process. Do not copy the Supabase service-role key into a Worker/browser bundle or repository documentation. Replace it with least-privilege server-side bindings and explicit route/actor authorization; never assume D1/R2 bindings automatically reproduce Supabase RLS.

### 3. Security headers and Content Security Policy
The reviewed Next.js config sets:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- a restrictive Permissions Policy
- COOP/CORP headers
- CSP directives including `default-src 'self'`, `frame-src 'none'`, `frame-ancestors 'none'`, `object-src 'none'`, and `base-uri 'self'`.

The CSP's `connect-src` is constructed from the configured Supabase origin plus `'self'`; development permits `'unsafe-eval'`, while production does not. Script sources still include `'unsafe-inline'`. These are source-level observations, not evidence of the headers delivered by the live production edge or every route.

**Migration consequence:** when Cloudflare endpoints are introduced, enumerate required API, storage, auth callback and provider origins before changing CSP. Do not broadly add wildcards. Verify actual response headers for HTML, API errors, downloads, redirects and custom domains in a deployed non-production environment.

### 4. Repository secret-file hygiene
The reviewed `.gitignore` excludes `.env*` and explicitly allows `.env.example`; it also ignores Vercel state and generated artifacts. This reduces accidental inclusion but is not proof that no secret was committed in repository history, logs, artifacts, or deployment settings.

**Migration consequence:** perform a dedicated secret scan of tracked files and history before cutover, then rotate any exposed credentials. Keep examples limited to variable names and safe placeholders; never include real values.

### 5. Existing test/build gate is defined but not executed here
The package scripts define:
- `npm run lint`
- `npm run typecheck`
- `npm test`
- database/workflow tests for accounting, price grids, payment decisions, documents, refunds, duplicate requests, RPC conflicts, reminders, WhatsApp template setup, partner bulk prices and cancelled archives.
- `npm run check` as the combined gate.

This audit did **not** run these commands. Their presence in `package.json` does not establish that the current branch passes them. The tests are also not, by themselves, D1/R2 integration or concurrency proof.

## Cutover blockers and next verification

- [ ] Build a source-to-target environment matrix without values for secrets.
- [ ] Confirm production Vercel environment-variable *names and presence* through an authorized, read-only settings review; do not expose values in output.
- [ ] Inspect all tracked env/config files and repository history for accidental secrets.
- [ ] Decide which server routes remain on Next.js and which operations move to Workers; document auth/session continuity.
- [ ] Implement target configuration only on the audit branch after the architecture is approved.
- [ ] Run lint, typecheck, and the full existing test suite on a pinned commit in a safe environment.
- [ ] Add target-specific tests for D1 transactions, role scoping, R2 object ownership, retries and deployment headers.
- [ ] Verify deployed headers and route behavior in preview before any production switch.
- [ ] Prepare rollback instructions and a secret rotation plan.

## Safety and limits

No production environment values were read or changed. No secret was printed. No tests/builds/deployments were run, and no Cloudflare resource was provisioned. This is a static source audit only.
