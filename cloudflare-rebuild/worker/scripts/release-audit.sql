-- Read only. No customer fields, bank details, identifiers or secrets are returned.
WITH RECURSIVE ages(n) AS (
  VALUES(0) UNION ALL SELECT n+1 FROM ages WHERE n<120
), durations(y) AS (VALUES(1),(2)),
offers AS (
  SELECT n,y FROM ages CROSS JOIN durations
  WHERE EXISTS (SELECT 1 FROM insurance_price_ranges r WHERE r.is_active=1 AND n BETWEEN r.minimum_age AND r.maximum_age)
     OR EXISTS (SELECT 1 FROM partner_price_ranges r JOIN partners p ON p.id=r.partner_id
       WHERE p.is_active=1 AND r.is_active=1 AND n BETWEEN r.minimum_age AND r.maximum_age)
)
SELECT
  (SELECT enabled FROM site_release WHERE origin='https://ifsigorta.com') AS public_switch,
  (SELECT count(*) FROM schema_migrations) AS migrations,
  (SELECT count(*) FROM auth_identities i JOIN auth_credentials c ON c.user_id=i.id
    WHERE i.is_active=1 AND role='admin') AS mapped_admins,
  (SELECT count(*) FROM partners p WHERE p.is_active=1 AND NOT EXISTS
    (SELECT 1 FROM auth_identities i JOIN auth_credentials c ON c.user_id=i.id
      WHERE i.id=p.auth_user_id AND i.is_active=1 AND i.role='partner')) AS unmatched_partners,
  (SELECT count(*) FROM partners p WHERE p.is_active=1 AND NOT EXISTS
    (SELECT 1 FROM partner_price_ranges r WHERE r.partner_id=p.id AND r.is_active=1)) AS partners_without_rates,
  (SELECT count(*) FROM insurance_price_ranges WHERE is_active=1) AS public_prices,
  (SELECT count(*) FROM offers WHERE NOT EXISTS (
    SELECT 1 FROM insurance_cost_rates r JOIN insurance_companies c ON c.id=r.insurance_company_id
     WHERE r.is_active=1 AND c.is_active=1 AND r.effective_from<=date('now','+3 hours')
       AND n BETWEEN r.min_age AND r.max_age AND r.duration_years=y
  )) AS uncovered_age_durations,
  (SELECT count(*) FROM service_settings WHERE kind IN ('bank','contact')) AS service_settings,
  (SELECT count(*) FROM insurance_requests r WHERE r.status='policy_available' AND
    (r.actual_insurance_cost_minor IS NULL OR r.insurance_company_id IS NULL OR r.insurance_company_selected_at IS NULL)) AS incomplete_costs,
  (SELECT count(*) FROM insurance_requests r WHERE r.status='policy_available' AND NOT EXISTS (
    SELECT 1 FROM payments p WHERE p.request_id=r.id AND p.status='confirmed'
      AND p.expected_amount_minor=r.calculated_price_minor
  )) AS unreconciled_payments,
  (SELECT count(*) FROM insurance_requests r WHERE r.status='policy_available' AND
    (SELECT count(*) FROM insurance_policies f WHERE f.request_id=r.id AND f.policy_year<=r.insurance_duration_years)
     <>r.insurance_duration_years) AS missing_policy_years,
  (SELECT count(*) FROM insurance_policies WHERE storage_path='') AS deferred_pdfs,
  (SELECT count(*) FROM notification_outbox WHERE status IN ('sent','processing')) AS external_deliveries;
