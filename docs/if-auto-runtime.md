# IF AUTO — independent browser environment

The browser runtime is separate from Vercel and Supabase. Playwright Core is pinned to 1.65.2; the isolated GitHub workflow resolves its lockfile if not present and runs Chromium against intercepted synthetic HTML, with no provider traffic. The generated lockfile must be reviewed and committed before live deployment. No cloud server or paid service is created.

## Local authorized inspection (Windows PowerShell, Node.js 22 or newer)
From the repository on feature/if-auto:
```powershell
cd workers/skyline
npm install --package-lock-only --ignore-scripts
npm ci --ignore-scripts
npx playwright-core install chromium
npm run test:browser
$env:IF_AUTO_AUTHORIZED_PREVIEW="1"
npm run inspect:skyline
Remove-Item Env:IF_AUTO_AUTHORIZED_PREVIEW
```
Only run the last preview step if Skyline permits this access. Sign in manually in the opened browser; never share credentials or cookies. The script navigates only to the form and prints restricted static control attributes, not field values. It does not quote, purchase or download client data. Review its output before sharing. CAPTCHA/MFA is handled manually, not bypassed. The preview is not a production worker.

## Deployment gate
Both database and application readiness flags remain false. Need a verified live selector config, approved automated purchasing, secure worker API, purchase state machine and recovery, PDF content verification, actual two-year debit semantics, accounting/manual synchronization, isolated database validation and controlled notification tests. No live activation, merge or billing until those prerequisites are fulfilled. A local workstation is acceptable for initial supervised tests; an independently hosted long-running worker can be chosen later after resource measurements and budget approval.
