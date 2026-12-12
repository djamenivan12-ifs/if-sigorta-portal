# IF AUTO — independent OCI host acceptance
Status: synthetic only, no provider, customer data, queue claims, uploads or purchases. No actual OCI instance created by this branch.
## Cost and shape
Oracle's current Always Free documentation (checked 2026-12-12) specifies 1,500 A1 OCPU-hours and 9,000 GB-hours per month (2 OCPUs/12 GB equivalent), 200 GB combined block/boot capacity in the tenancy home region. Choose VM.Standard.A1.Flex, 1 OCPU, 6 GB RAM, default 50 GB boot, Ubuntu ARM64 image marked Always Free eligible. This is 744 OCPU-hours and 4464 GB-hours in a 31-day month, excluding other tenancy use. Do not upgrade to paid. Verify actual availability, eligibility, and total existing usage before launch. Idle instances can be reclaimed; no artificial workload to evade that policy. Reference: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm .
## Network
Only SSH from owner-controlled IP, key authentication, no exposed app ports. Outbound HTTPS for test Worker. Never upload SSH private keys, customer data or provider credentials. Verify host fingerprint using the OCI console. Keep security updates enabled. No browser install necessary for hosted synthetic runner; Cloudflare executes synthetic browser. Do not assume an OCI-hosted browser is required until provider workflow is validated.
## Acceptance, after instance is created
Install Node.js 22+ from a verified official distribution and git using the chosen OS's documented method. Confirm node --version and uname -m. Clone the public repository to a dedicated non-root user's directory, checkout the reviewed immutable commit of feature/if-auto, run node --test workers/skyline/hosted-synthetic-runner.test.mjs. Supply the existing IF AUTO test token without shell echo or command history:
```bash
read -rsp 'IF AUTO test token: ' IF_AUTO_TEST_TOKEN; echo
export IF_AUTO_TEST_TOKEN
IF_AUTO_HOSTED_SYNTHETIC=1 node workers/skyline/run-hosted-synthetic.mjs
unset IF_AUTO_TEST_TOKEN
```
Expected status passed, closedGateBefore/After true, two PDF fixtures, providerContacted/purchasePerformed/claimPerformed/uploadPerformed false. No timer or always-on live agent. The script has no purchase API or provider credentials. Do not turn on live operation. An instance acceptance run is not proof of unattended issuance. If unavailable, preserve ability to run supervised preview locally and migrate to another host; do not assume free uptime SLA. No secret in public repo or logs.
