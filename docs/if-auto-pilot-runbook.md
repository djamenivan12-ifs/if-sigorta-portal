# IF AUTO — first supervised real-client pilot
Status: PREVIEW ONLY, NOT AUTHORIZED TO BUY. Production site and database stay unchanged.

## 1. Required before the session
- Owner confirms that the client actually needs the policy, that its payment is received, and that the necessary processing of the client's data is permitted. Do not put client data in GitHub, CI, chat, staging fixtures or shared screenshots.
- Obtain and record Skyline's explicit permission for automated browser interactions and separately for automated issuance. A supervised manual purchase is not evidence that unattended issuance is authorized.
- Confirm one year for the first pilot, unless the client's actual need requires another duration. No change to the client's requested coverage merely for testing.
- Use the local ignored client.local.json and selection.local.json only on the owner's authorized device. Never reuse actual service keys in staging. Verify the owner-approved eligible products, exact IF Sigorta rate and age bracket, confirmed revenue, configured ceiling, available credit and existing commitments independently. Test caps and synthetic credit are not operating limits.

## 2. Preview and checkpoint (no purchase)
- Use the feature/if-auto checkout, not the deployed site. Check latest CI, retain a clean working tree, keep both operational gates OFF. Install locked worker dependencies and Chromium.
- Run npm.cmd run pilot:preview from workers/skyline after the explicit IF_AUTO_AUTHORIZED_PREVIEW=1 opt-in. Log in manually, choose a single New Policy page, confirm lookup state and readbacks. The preview always stops before purchase. Existing browser dialog safety dismisses dialogs.
- Review the local journal, confirm the candidate and the actual credit. The journal records only stages and is not proof that a provider action took place. Do not remove an interrupted journal to repeat a potentially uncertain transaction.
- Stop immediately if identity, original nationality, coverage, payment, credit, product or ledger does not match. Do not purchase an alternative product to work around uncertainty.

## 3. Separate manual action, only after explicit authorization
- No real purchase action is implemented in the current worker. The user must explicitly authorize any real transaction and manually execute it in Skyline outside the preview runner. Never click the purchase control merely to inspect a dialog.
- Record the exact approved product, amount and period and an independently verifiable debit transaction reference. Capture the before/after balance with no other agency spending during the observed window; balance delta alone is not proof. Do not expose personal values or identifiers in shared reports. Record what labels are present, not raw screenshots with identity or credentials.
- If the outcome is unclear, do not buy again: inspect the provider history and debit evidence, then reconcile the same original transaction. If no independent debit reference can be identified, mark the pilot incomplete; seek Skyline guidance.

## 4. Recover and verify issued document
- Use the existing history read-only match and download path for the already issued policy. Require exact insured name, policy number, start date and Onaylandı status. For two years match by number AND annual start date; the number may be shared.
- Verify the actual PDF fields against the intended identity/document, original nationality, insured role and annual periods. Text co-occurrence or PDF header alone is insufficient; inspect real field layout with all customer values redacted before adapting the parser.
- Do not upload real customer PDFs to the synthetic staging environment. Deliver a real client's policy through the existing authorized manual business process until a separate reviewed personal-data environment and scoped transfer path are approved.
- Record only pass/fail, missing fields/controls, duration, non-personal layout details and unresolved failure category.

## 5. Release blockers
No release just because a supervised purchase succeeds. Need provider-approved automation, verified real debit reference and PDF semantics, owner-selected cap and product list, scoped hosted worker API/credential, actual permanent browser host, complete production-schema compatibility review (not a production modification), controlled recipient notification delivery, monitoring and final sign-off. No automated retry of an uncertain purchase. No deployment to current site, no production SQL, no real customer data in synthetic fixtures.

## Local input preflight
Before pilot:preview, run npm.cmd run pilot:check in workers/skyline. It validates both ignored local JSON files without browser, network, purchase, or journal creation, printing only fixed error categories. The preview itself runs the same validation before creating its exclusive journal. Passport required for current portal submissions, including Kimlik holders; no nationality mapping or financial authority inferred. Valid input is not eligibility or provider approval. Synthetic unit tests passed in 48909960638.

## Local PDF identity diagnostics
The single-policy example now includes endDate (required for content preview). For `npm.cmd run policy:review -- <local-generated-filename>.pdf --fields`, optional `documentId` and `originalNationality` in the ignored local policy file enable candidate label diagnostics. Use the exact provider representation only after independently establishing the correct mapping. The report exposes counts and fixed labels, not identity values. Unknown fields, wrong values, conflicting fields or absence of text require manual review; even exact candidate matches never verify real contract semantics or authorize uploading. CI pending. Combined SQL protections passed 48910597551 and hosted regression passed 48910290952.

## Real pilot correction: bind the local policy to the original dossier
The first download matched a stale local policy configuration belonging to a different client; the operator reported that both name and start date differed from the original client file. The CLI now requires a matching client and policy configuration before browser launch for single and pair downloads, and before single-PDF local review. It checks name, full coverage period, duration and optional identity document against the local dossier. Reports expose fixed categories only. Matching local files does not prove the provider reference or PDF identity; independently check the issued reference and visually verify the document. Do not deliver an incorrect PDF or repeat a purchase. Production untouched. CI pending.

## Independent debit evidence discovery
The operator reported a separate 345 TRY policy before the supervised manual 345 TRY issuance. The pilot balance 2081.72 TRY changed to 1736.72 then 1391.72 TRY. Arithmetic is consistent with the report, not proof of a linked debit. Use `npm.cmd run inspect:debit-history` with IF_AUTO_AUTHORIZED_PREVIEW=1 to inspect the structure of a manually opened read-only credit movement page, if one exists. It does not navigate to unobserved routes, click, extract transaction values, or verify references. Only allowlisted headings and column categories plus counts are reported. A candidate transaction table must still be inspected for an independent link to the issued policy and actual debit; no table is assumed to exist. Do not perform a new purchase. This change is isolated to feature/if-auto.
