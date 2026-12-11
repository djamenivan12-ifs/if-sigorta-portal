# IF AUTO — independent browser environment

The browser runtime is separate from Vercel and Supabase. Playwright Core is pinned to 1.65.2; the isolated GitHub workflow uses the committed lockfile and runs Chromium against intercepted synthetic HTML, with no provider traffic. The lockfile was obtained from the successful dependency installation in GitHub Actions. No cloud server or paid service is created.

## Local authorized inspection (Windows PowerShell, Node.js 22 or newer)
From the repository on feature/if-auto:
```powershell
cd workers/skyline
npm.cmd ci --ignore-scripts
npx.cmd playwright-core install chromium
npm.cmd run test:browser
$env:IF_AUTO_AUTHORIZED_PREVIEW="1"
npm.cmd run inspect:skyline
Remove-Item Env:IF_AUTO_AUTHORIZED_PREVIEW
```
Only run the last preview step if Skyline permits this access. Sign in manually in the opened browser; never share credentials or cookies. Open Yabancı Sağlık > Yeni Poliçe manually in the browser. Return to PowerShell and press Enter when the form is visible. The script checks the exact origin and form path, including tabs opened by the user, and prints restricted static control attributes, not field values. It does not assume a post-login redirect or impose a three-minute login deadline. It does not quote, purchase or download client data. Review its output before sharing. CAPTCHA/MFA is handled manually, not bypassed. The preview is not a production worker.

## Deployment gate
Both database and application readiness flags remain false. Need a verified live selector config, approved automated purchasing, secure worker API, purchase state machine and recovery, PDF content verification, actual two-year debit semantics, accounting/manual synchronization, isolated database validation and controlled notification tests. No live activation, merge or billing until those prerequisites are fulfilled. A local workstation is acceptable for initial supervised tests; an independently hosted long-running worker can be chosen later after resource measurements and budget approval.

## Worker communication contract — local first
The authenticated read-only HTTP status contract and client are now implemented in the independent worker. A 32-byte random hex secret is required, constant-time comparison, no redirects, no public identifiers, no capabilities for mutations. `npm.cmd run test:bridge` executes unit tests and a real loopback HTTP exchange with a synthetic server and generated ephemeral secret; no access to IF Sigorta, Skyline or Supabase. The endpoint path is reserved by the contract but not mounted in Next.js: the exact installed Next.js guide required by AGENTS.md was not accessible in this remote-only checkout. Next stage: implement and test server-side binding in a staging checkout, read only status fields, configure separate server and worker secrets, and then design restricted atomic claim/authorized payload. No production secrets, database access or readiness change. No worker receives service_role credentials.

## Actual Next.js local route smoke
The installed Next 16.3 route-handler guide supplied by the operator confirms native Request/Response and uncached GET handlers. Added app/api/if-auto/status/route.js, binding the tested contract to a real Next development server, gated by NODE_ENV=development, IF_AUTO_LOCAL_BRIDGE=1 and loopback host. The status reader returns fixed synthetic flags; no database access. `npm.cmd run test:next-bridge` from workers/skyline launches the root installed Next dev server on a free loopback port with an ephemeral secret and blank external service environment values, probes correct/incorrect credentials and POST rejection, and stops the child process. Close other Next dev instances first. The test does not require .env.local or provider login. Outside local development the route returns 503. Real staging settings binding, claim and upload remain unimplemented. Root npm audit reported 23 vulnerabilities including two critical; review before production. No production deployment. Local execution pending.

## Local database-backed status bridge
The local Next route smoke succeeded. Optional IF_AUTO_LOCAL_BRIDGE_DB=1 now binds to the Supabase JS read-only select of three settings fields, limited to a separate explicit HTTP 127.0.0.1 port and dedicated test key; no normal application credentials or remote URL fallback. test:db-bridge starts a disposable PGlite PostgreSQL database applying the actual IF AUTO control migration plus the readiness column, a minimal loopback REST fixture, and the existing local Next server. It verifies read of OFF/revision 0, an isolated admin test toggle to ON/revision 1, worker capability flags still false, unauthorized requests never reach the DB and DB failures return 503. The REST fixture is not actual PostgREST or hosted Supabase; the SQL executes locally. No production mutation, no new schema migration, no client data. Tests pending local execution. Full Supabase staging connection and job payload contract remain outstanding.

## Local read-only queue preview
The operator verified the database-backed status bridge. Added `/api/if-auto/queue` in local development only, requiring the existing ephemeral worker secret and separate loopback test DB. It queries a single oldest queued candidate with matching settings revision, unassigned confirmed dossier, direct/partner source and confirmed payment, with a second settings read. Preview is not a reservation; the existing atomic reservation must recheck eligibility later. No customer fields or reservation tokens returned, only synthetic job/request UUIDs. The smoke applies the real queue migration on minimal disposable tables and verifies exclusion of unpaid, human-assigned, stale and cancelled records, direct/partner order, human reassignment, empty queue and closed gate. Read-only REST fixture is a simulation of PostgREST, not a live integration; no hosted Supabase, no production changes. The fixture alone temporarily enables readiness for testing. Run test:queue-bridge. Tests not yet executed.

## Autonomous integration checks
The queue bridge is now also executed on feature/if-auto in a dedicated GitHub Actions job with no production credentials or external provider access. It uses the same test:queue-bridge command (npm rather than npm.cmd on Linux). This allows progress without relying on the operator's Windows terminal; CI execution does not verify Windows-specific behavior or hosted Supabase. No deployment step.
