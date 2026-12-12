-- Isolated candidate only. Requires existing delivery tracking and IF AUTO completion.
BEGIN;
CREATE FUNCTION public.guard_if_auto_policy_recipient()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE r public.insurance_requests%ROWTYPE; p public.partners%ROWTYPE; phone text; recipient text; failure text;
BEGIN
 -- Do not alter manual notifications or other templates. The automatic
 -- adoption runs while its exact job is completed but not yet posted.
 IF NEW.template NOT IN ('policy_available','partner_policy_available')
 OR NEW.event_key IS DISTINCT FROM NEW.request_id::text||':policy_available'
 OR NOT EXISTS(SELECT 1 FROM public.if_auto_jobs j JOIN public.if_auto_purchase_intents i ON i.job_id=j.id WHERE j.request_id=NEW.request_id AND j.state='completed' AND i.state='verified' AND i.posted_at IS NULL) THEN RETURN NEW; END IF;
 SELECT * INTO r FROM public.insurance_requests WHERE id=NEW.request_id;
 IF NOT FOUND OR r.status<>'policy_available' THEN failure:='dossier_not_verified';
 ELSIF r.source='direct' AND NEW.template='policy_available' THEN
  IF jsonb_typeof(r.client_snapshot) IS DISTINCT FROM 'object' OR jsonb_typeof(r.client_snapshot->'whatsapp_country_code') IS DISTINCT FROM 'string' OR jsonb_typeof(r.client_snapshot->'whatsapp_number') IS DISTINCT FROM 'string' OR jsonb_typeof(r.client_snapshot->'first_name') IS DISTINCT FROM 'string' THEN failure:='snapshot_missing';
  ELSE phone:=(r.client_snapshot->>'whatsapp_country_code')||(r.client_snapshot->>'whatsapp_number'); recipient:=btrim(r.client_snapshot->>'first_name'); END IF;
 ELSIF r.source='partner' AND NEW.template='partner_policy_available' THEN
  SELECT * INTO p FROM public.partners WHERE id=r.partner_id AND is_active;
  IF NOT FOUND THEN failure:='partner_not_active';
  ELSIF jsonb_typeof(r.client_snapshot->'first_name') IS DISTINCT FROM 'string' THEN failure:='snapshot_missing';
  ELSE phone:=p.whatsapp_country_code||p.whatsapp_number; recipient:=btrim(r.client_snapshot->>'first_name');
   NEW.payload:=NEW.payload||jsonb_build_object('partnerName',coalesce(p.manager_name,p.company_name)); END IF;
 ELSE failure:='recipient_route_mismatch';
 END IF;
 -- Do not transform arbitrary words or embedded instructions into a number.
 IF failure IS NULL THEN
  IF phone IS NULL OR phone !~ '^[+0-9 ().-]+$' OR nullif(recipient,'') IS NULL OR length(recipient)>200 THEN failure:='recipient_invalid';
  ELSE phone:=regexp_replace(phone,'[^0-9]','','g'); IF left(phone,2)='00' THEN phone:=substr(phone,3); END IF;
   IF phone !~ '^[1-9][0-9]{7,14}$' THEN failure:='recipient_invalid'; END IF;
  END IF;
 END IF;
 IF failure IS NULL THEN
  NEW.payload:=NEW.payload||jsonb_build_object('phoneNumber',phone,'firstName',recipient,'clientName',recipient);
 ELSE
  -- Do not stop atomic issuance because a message cannot safely be sent.
  -- Remove all recipient fields; the old payload must not be retried.
  NEW.payload:=NEW.payload-'phoneNumber'-'firstName'-'clientName'-'partnerName';
  NEW.status:='failed';NEW.available_at:='infinity';NEW.last_error:='IF AUTO: '||failure;
  NEW.delivery_status:='failed';NEW.delivery_error:='IF AUTO: '||failure;NEW.delivery_updated_at:=clock_timestamp();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_policy_recipient_guard BEFORE INSERT ON public.notification_outbox FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_policy_recipient();
REVOKE ALL ON FUNCTION public.guard_if_auto_policy_recipient() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_if_auto_policy_recipient() TO service_role;
COMMIT;
