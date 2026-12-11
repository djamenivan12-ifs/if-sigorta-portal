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
