# Authentication migration findings

Reviewed source files on develop:
- lib/auth/getVerifiedUser.ts
- lib/auth/requireRole.ts
- lib/auth/requireApiRole.ts
- lib/auth/requirePartner.ts
- lib/supabase/service.ts

## Current behavior that must be preserved
1. Server-rendered pages verify the user with Supabase Auth getUser(), not only by decoding a browser token.
2. Application role is read from user.app_metadata through getUserRole().
3. API authorization distinguishes unauthenticated (401) from authenticated-but-forbidden (403).
4. Partner authorization additionally loads the partners row using auth_user_id and rejects missing or inactive partner accounts.
5. Service-role database access is server-only and disables persistent client sessions and automatic token refresh.

## Migration implication
Replacing Postgres with D1 does not by itself replace Supabase Auth. A new session system must be independently designed and tested, including secure cookie attributes, CSRF protections for mutations, session revocation, role changes, password reset, rate limiting, and account recovery. Never trust a role supplied by the browser.

## Recommended safe path
- Export the user identity inventory (IDs, emails, role metadata, confirmation/reset status) without exporting password hashes unless their format and portability are explicitly verified.
- Decide whether existing passwords can be safely migrated. If not, preserve account IDs and require a controlled password reset/re-enrolment rather than attempting to infer or convert hashes.
- Create an adapter interface for verified identity and role checks so route migrations can proceed without mixing authentication changes into every endpoint.
- Keep the existing login service running until the replacement passes sign-in, sign-out, session-expiry, revoked-session, inactive-partner, and role-change tests on preview.
- Do not switch public or admin traffic to the Worker before this parity is demonstrated.

Status: analysis only. No accounts, passwords, sessions, or production configuration were changed.
