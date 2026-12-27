# Request, client, partner and identity parity map — 2026-12-27

Status: read-only production catalog/function audit for the Cloudflare rebuild. This is a design contract, not an executable migration. No production writes, D1 provisioning, or customer-row reads were performed.

## 1. Canonical ownership graph

```
trusted identity (Supabase auth.users today)
  ├── agent_profiles (PK user_id; role admin|agent; active flag)
  └── partners.auth_user_id (unique, nullable; FK ON DELETE SET NULL)

clients
  ├── province_id → provinces
  ├── district_id → districts
  └── neighborhood_id → neighborhoods

insurance_requests
  ├── client_id → clients (ON DELETE CASCADE in current PostgreSQL)
  ├── partner_id → partners (ON DELETE RESTRICT)
  ├── insurance_company_id → insurance_companies (ON DELETE SET NULL)
  ├── insurance_cost_rate_id → insurance_cost_rates (ON DELETE SET NULL)
  ├── nationality_rate_id → insurance_nationality_rates
  ├── payments (one per request)
  ├── activity_logs / workflow_operations / payment_decision_operations
  └── uploaded_documents and policy/document lifecycle tables
```

The Cloudflare version must deliberately decide how auth identities are represented. It must not accept `actor_id`, `role`, `partner_id`, or `assigned_agent_id` from an untrusted browser as proof of authorization. Resolve identity from a verified session/token and look up the authoritative active profile/partner association server-side.

## 2. Request constraints confirmed in live PostgreSQL

- `request_code` is unique; primary key is UUID `id`.
- `client_id` is required.
- `insurance_duration_years` must be 1 or 2.
- `source` is `direct` or `partner`; direct requests require `partner_id IS NULL`, partner requests require a non-null partner.
- Preferred language is restricted to `fr`, `en`, or `tr`.
- Current status enum: `draft`, `waiting_payment`, `payment_review`, `payment_confirmed`, `policy_preparation`, `policy_available`, `payment_rejected`, `cancelled`.
- Calculated age and calculated price are non-negative when present; actual insurance cost is non-negative when present.
- Policy end date cannot precede policy start date when both are set.
- Partner deletion is restricted while requests refer to that partner.
- Insurer and cost-rate references may be set null when the referenced record is deleted; this does not authorize rewriting frozen historical quote/cost data through ordinary application actions.
- Production has additional triggers and partial indexes not represented by these table CHECK constraints: request duplicate fingerprint handling, archived request ID reuse prevention, insurer-request accounting capture, and nationality-based cost enforcement. These must be reconciled separately before generating final D1 DDL.

## 3. Client and address catalogue

- `clients` stores personal/contact and address fields, including name components, birth date, gender, nationality, WhatsApp country code/number, and address text.
- Gender CHECK permits `male` or `female` in the current schema.
- Province, district, and neighborhood are nullable references to address catalogue tables.
- District references province; neighborhood relationship also needs to be retained. D1 migration must validate parent-child consistency, not just foreign key existence.
- Catalogue reads are a narrow public read surface. Do not expose client records or contact details through the same Worker handlers.

## 4. Identity and access contract

### Admin
- Trusted role must resolve to `admin` server-side.
- May perform administrative payment decisions and refund creation/voiding under the existing business functions.
- A caller-provided role string is never sufficient.

### Agent
- Trusted role must resolve to `agent`.
- Agent must be active.
- For payment decisions, agent must still be the dossier's assigned agent when the request is locked and checked; stale/reassigned work fails closed.
- Agent must not gain access to other agents' dossiers merely by supplying their IDs.

### Partner
- Trusted identity must resolve to a single active partner association (`auth_user_id` is unique in current schema).
- Partner must be active; dossier source must be `partner`; request's partner ID must match the actor's associated partner.
- Partner submission must be validated against the request and its owned pending document path. Partner IDs supplied in body are comparison inputs only, never authority.

### Direct client receipt submission
- Current source function checks the dossier's request code and WhatsApp country code/normalized phone against the stored client record.
- Request must be a direct-source dossier in an allowed payment status; receipt metadata, MIME type, size, path prefix, and operation replay payload are checked server-side.
- These checks do not substitute for a separate rate limit and secure temporary-upload token/path policy.

## 5. D1 migration sequencing requirements

1. Define and test the identity/session adapter and role resolution first. Preserve account disablement and role revocation semantics.
2. Build the address catalogue schema and seed/ID reconciliation without changing client-address meaning.
3. Build `clients`, then `partners` and the trusted identity mapping, then `insurance_requests` with all needed references and constraints.
4. Add request lifecycle/duplicate/archival protections and accounting/cost invariants before payment tables.
5. Add `payments`, payment decision operation records, workflow operation records, audit records, and `client_refunds` only after their parent tables and actor identity contract are stable.
6. Run deterministic SQLite tests for each constraint, trigger, transaction rollback, authorization branch, and duplicate replay before preview D1 application.
7. Compare source and target counts/checksums in a controlled migration rehearsal; never use the metadata row estimates as the data-transfer manifest.

## 6. Scope and evidence

Read-only live catalog results reviewed:
- Column metadata for `clients` and `insurance_requests`.
- Constraints and foreign keys for `clients`, `partners`, `agent_profiles`, and `insurance_requests`.
- Function bodies for `decide_payment` and `submit_payment_receipt` as well as the refund functions in the previous audit.

No client values, names, passport/Kimlik numbers, phone numbers, user identities, uploaded document bodies, payment proofs, secrets, or customer rows were queried. Production jobs, settings, DNS and data were not changed.
