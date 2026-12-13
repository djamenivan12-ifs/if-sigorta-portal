# Hosted Skyline login-only candidate (2026-12-13)
Status: source candidate, not deployed or connected to any trigger. The local normal login is verified on fb2324b. Existing if-auto-test deployment, staging database, and production remain unchanged.

## Adapter
cloudflare-login-preview.mjs reuses authorizedLogin, loginNetworkAllowed and inspectAvailableCredit. It requires the explicit login-only mode, owner/provider approval flag, private credentials, Browser Run binding, injected launch and atomic one-use permit. It creates one browser context and one page, restricts document navigation to the observed login and dashboard URLs, allows the observed API origin and only one API POST during the login click phase, checks the dashboard/credit marker, returns a fixed sanitized receipt and closes the browser. No quote, purchase, credit request, dossier, upload, notifications, or session transfer. Other domains remain blocked. This is not endpoint-level permission enforcement; API GET and the single POST are limited by phase/origin/method, not verified endpoint paths. No live issuance integration.

## Remaining deployment prerequisites
1. Confirm provider permits hosted automated login and approved account/credential processing by Cloudflare; do not bypass any challenge or bot protection. Browser Run identifies itself as a bot.
2. Use a separate, private login-only Worker, not if-auto-test or production, with @cloudflare/playwright launch(BROWSER). No public credential-taking or invocation endpoint, no Cron or queue. Bind an isolated atomic one-use permit (durable transaction, consumed before browser start, no release or retry after uncertainty). The adapter deliberately has no default launcher or permit implementation.
3. Review actual Cloudflare compatibility of route interception, context creation, browser cleanup and free quota; do not provision paid resources. Test with synthetic data first. No real credentials in CI, Git, dashboard code, request bodies or logs; provision private Worker secrets only after approval and compatibility checks. Delete or rotate temporary secrets after the controlled test.
4. Verify a single explicit hosted login-only run and sanitized receipt, then close browser, revoke the permit and confirm both operational gates still closed. A positive hosted result is not permission for issuance.
5. No production deployment or automatic retries. IF Sigorta alone sends notifications.

Unit tests: npm.cmd run test:session (mock browser only, no provider contact). Cloudflare docs: https://developers.cloudflare.com/browser-run/playwright/ and https://developers.cloudflare.com/workers/configuration/secrets/. Hosted execution, package bundling and atomic permit implementation remain unverified.
