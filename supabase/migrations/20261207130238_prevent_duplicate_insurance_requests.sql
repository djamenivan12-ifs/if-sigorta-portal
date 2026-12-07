BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Non-unique indexes preserve existing dossiers, including historical duplicates.
CREATE INDEX insurance_requests_normalized_passport ON public.insurance_requests
 ((upper(regexp_replace(passport_number,'[[:space:]]','','g')))) WHERE status <> 'cancelled';
CREATE INDEX insurance_requests_normalized_kimlik ON public.insurance_requests
 ((regexp_replace(kimlik_number,'[^0-9]','','g'))) WHERE status <> 'cancelled';

CREATE FUNCTION public.find_same_insurance_request(p_request jsonb)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE passport text:=nullif(upper(regexp_replace(p_request->>'passport_number','[[:space:]]','','g')),'');
 kimlik text:=CASE WHEN (p_request->>'has_kimlik')::boolean THEN nullif(regexp_replace(p_request->>'kimlik_number','[^0-9]','','g'),'') END;
 period_start date:=CASE WHEN (p_request->>'has_kimlik')::boolean THEN (p_request->>'kimlik_expiration_date')::date ELSE (p_request->>'insurance_start_date')::date END;
 lock_key bigint; found_id uuid;
BEGIN
 -- Both identities are locked in a stable order across direct and partner submissions.
 -- The following SELECT obtains a fresh READ COMMITTED snapshot after any lock wait.
 FOR lock_key IN SELECT DISTINCT hashtextextended(identity,0) FROM unnest(ARRAY[
   CASE WHEN passport IS NOT NULL THEN 'insurance-passport:'||passport END,
   CASE WHEN kimlik IS NOT NULL THEN 'insurance-kimlik:'||kimlik END
 ]) identities(identity) WHERE identity IS NOT NULL ORDER BY 1 LOOP
  PERFORM pg_advisory_xact_lock(lock_key);
 END LOOP;
 SELECT r.id INTO found_id FROM public.insurance_requests r
 WHERE r.status <> 'cancelled'
 AND r.insurance_duration_years=(p_request->>'insurance_duration_years')::integer
 AND (CASE WHEN r.has_kimlik THEN r.kimlik_expiration_date ELSE r.insurance_start_date END) = period_start
 AND ((passport IS NOT NULL AND upper(regexp_replace(r.passport_number,'[[:space:]]','','g'))=passport)
   OR (kimlik IS NOT NULL AND r.has_kimlik AND regexp_replace(r.kimlik_number,'[^0-9]','','g')=kimlik))
 ORDER BY r.created_at,r.id LIMIT 1;
 RETURN found_id;
END $$;
REVOKE ALL ON FUNCTION public.find_same_insurance_request(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.find_same_insurance_request(jsonb) TO service_role;

ALTER FUNCTION public.create_direct_request(uuid,jsonb,uuid,jsonb,jsonb) RENAME TO create_direct_request_before_period_dedup;
CREATE FUNCTION public.create_direct_request(p_request_id uuid,p_client jsonb,p_existing_client_id uuid,p_request jsonb,p_documents jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE existing_id uuid; r public.insurance_requests%ROWTYPE; c public.clients%ROWTYPE;
BEGIN
 existing_id:=public.find_same_insurance_request(p_request);
 IF existing_id IS NULL THEN
  RETURN public.create_direct_request_before_period_dedup(p_request_id,p_client,p_existing_client_id,p_request,p_documents);
 END IF;
 SELECT * INTO r FROM public.insurance_requests WHERE id=existing_id;
 SELECT * INTO c FROM public.clients WHERE id=r.client_id;
 -- Tracking uses the stored client WhatsApp. Never disclose a code or dossier data
 -- to someone who only knows an identity number (including cross-partner attempts).
 IF nullif(regexp_replace(c.whatsapp_country_code,'[^0-9]','','g'),'') IS DISTINCT FROM nullif(regexp_replace(p_client->>'whatsapp_country_code','[^0-9]','','g'),'')
 OR nullif(regexp_replace(c.whatsapp_number,'[^0-9]','','g'),'') IS DISTINCT FROM nullif(regexp_replace(p_client->>'whatsapp_number','[^0-9]','','g'),'') THEN
  RETURN jsonb_build_object('success',true,'reused',true,'trackingRequired',true);
 END IF;
 RETURN jsonb_build_object('success',true,'reused',true,'requestId',r.id,'requestCode',r.request_code,
  'status',r.status,'calculatedAge',r.calculated_age,'calculatedPrice',r.calculated_price,'hasKimlik',r.has_kimlik,'insuranceStartDate',r.insurance_start_date);
END $$;
REVOKE ALL ON FUNCTION public.create_direct_request(uuid,jsonb,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_direct_request(uuid,jsonb,uuid,jsonb,jsonb) TO service_role;

ALTER FUNCTION public.create_partner_request(uuid,uuid,uuid,jsonb,jsonb,uuid,jsonb,jsonb) RENAME TO create_partner_request_before_period_dedup;
CREATE FUNCTION public.create_partner_request(p_partner_id uuid,p_actor_id uuid,p_submission_id uuid,p_payload jsonb,
 p_client jsonb,p_existing_client_id uuid,p_request jsonb,p_documents jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE existing_id uuid; r public.insurance_requests%ROWTYPE;
BEGIN
 IF p_submission_id IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u JOIN public.partners p ON p.auth_user_id=u.id
 WHERE u.id=p_actor_id AND u.raw_app_meta_data->>'role'='partner' AND p.id=p_partner_id AND p.is_active)
 THEN RAISE EXCEPTION 'Accès partenaire refusé.' USING ERRCODE='42501';END IF;
 -- Preserve submission-id replay and changed-payload validation of the original RPC.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_partner_id::text||p_submission_id::text,0));
 IF EXISTS(SELECT 1 FROM public.partner_submission_operations WHERE partner_id=p_partner_id AND submission_id=p_submission_id) THEN
  RETURN public.create_partner_request_before_period_dedup(p_partner_id,p_actor_id,p_submission_id,p_payload,p_client,p_existing_client_id,p_request,p_documents);
 END IF;
 existing_id:=public.find_same_insurance_request(p_request);
 IF existing_id IS NULL THEN
  RETURN public.create_partner_request_before_period_dedup(p_partner_id,p_actor_id,p_submission_id,p_payload,p_client,p_existing_client_id,p_request,p_documents);
 END IF;
 SELECT * INTO r FROM public.insurance_requests WHERE id=existing_id;
 IF r.source IS DISTINCT FROM 'partner' OR r.partner_id IS DISTINCT FROM p_partner_id THEN
  RAISE EXCEPTION 'Une demande existe déjà pour ce client et cette période. Contactez l’administration pour la retrouver.' USING ERRCODE='PDU01';
 END IF;
 DELETE FROM public.partner_request_drafts WHERE partner_id=p_partner_id AND payload->>'submissionId'=p_submission_id::text;
 RETURN jsonb_build_object('success',true,'reused',true,'requestId',r.id,'requestCode',r.request_code,
  'status',r.status,'source',r.source,'calculatedAge',r.calculated_age,'calculatedPrice',r.calculated_price,
  'duration',r.insurance_duration_years,'hasKimlik',r.has_kimlik,'insuranceStartDate',r.insurance_start_date);
END $$;
REVOKE ALL ON FUNCTION public.create_partner_request(uuid,uuid,uuid,jsonb,jsonb,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_partner_request(uuid,uuid,uuid,jsonb,jsonb,uuid,jsonb,jsonb) TO service_role;
COMMIT;
