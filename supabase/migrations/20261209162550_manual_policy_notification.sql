BEGIN;
SET LOCAL lock_timeout='5s';

CREATE INDEX IF NOT EXISTS outbox_policy_request_created ON public.notification_outbox(request_id,created_at DESC)
 WHERE template IN ('policy_available','partner_policy_available');

CREATE FUNCTION public.claim_policy_notification(p_request_id uuid,p_actor_id uuid,p_operation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE
 r public.insurance_requests%ROWTYPE;
 c public.clients%ROWTYPE;
 partner public.partners%ROWTYPE;
 event public.notification_outbox%ROWTYPE;
 previous public.workflow_operations%ROWTYPE;
 actor_role text;
 phone text;
 body jsonb;
 op_key text:='whatsapp:'||p_operation_id::text;
 stamp timestamptz:=clock_timestamp();
BEGIN
 SELECT raw_app_meta_data->>'role' INTO actor_role FROM auth.users WHERE id=p_actor_id;
 SELECT * INTO r FROM public.insurance_requests WHERE id=p_request_id FOR NO KEY UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Dossier introuvable.' USING ERRCODE='P0002'; END IF;
 IF actor_role IS NULL OR actor_role NOT IN ('admin','agent') OR
   (actor_role='agent' AND r.assigned_agent_id IS DISTINCT FROM p_actor_id)
 THEN RAISE EXCEPTION 'Vous ne pouvez pas envoyer de notification pour ce dossier.' USING ERRCODE='42501'; END IF;
 IF p_operation_id IS NULL THEN RAISE EXCEPTION 'Identifiant d’envoi absent.' USING ERRCODE='22023'; END IF;
 IF r.status<>'policy_available' OR NOT EXISTS(SELECT 1 FROM public.insurance_policies WHERE request_id=r.id AND policy_year=1 AND nullif(storage_path,'') IS NOT NULL)
   OR (r.insurance_duration_years=2 AND NOT EXISTS(SELECT 1 FROM public.insurance_policies WHERE request_id=r.id AND policy_year=2 AND nullif(storage_path,'') IS NOT NULL))
 THEN RAISE EXCEPTION 'Toutes les polices doivent être disponibles avant de notifier le destinataire.' USING ERRCODE='40001'; END IF;

 -- A lost HTTP response or repeated click with the same operation never sends twice.
 SELECT * INTO previous FROM public.workflow_operations w WHERE w.request_id=r.id AND w.operation_key=op_key;
 IF FOUND THEN
  IF previous.actor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'Opération non autorisée.' USING ERRCODE='42501'; END IF;
  SELECT * INTO event FROM public.notification_outbox WHERE id=(previous.result->>'eventId')::uuid;
  RETURN jsonb_build_object('claimed',false,'event',to_jsonb(event));
 END IF;

 SELECT * INTO event FROM public.notification_outbox WHERE request_id=r.id
 AND template IN ('policy_available','partner_policy_available') ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;
 IF event.status='processing' AND event.leased_at>stamp-interval '2 minutes' THEN
  RAISE EXCEPTION 'Une notification est déjà en cours d’envoi. Patientez avant de réessayer.' USING ERRCODE='P0001';
 END IF;
 IF event.status IN ('sent','failed') AND greatest(event.sent_at,event.delivery_updated_at,event.created_at)>stamp-interval '1 minute' THEN
  RAISE EXCEPTION 'Un envoi vient d’être tenté. Attendez une minute avant de renvoyer la notification.' USING ERRCODE='P0001';
 END IF;

 SELECT * INTO c FROM public.clients WHERE id=r.client_id;
 SELECT * INTO partner FROM public.partners WHERE id=r.partner_id;
 phone:=CASE WHEN r.source='partner' THEN partner.whatsapp_country_code||partner.whatsapp_number
 ELSE coalesce(r.client_snapshot->>'whatsapp_country_code',c.whatsapp_country_code)||coalesce(r.client_snapshot->>'whatsapp_number',c.whatsapp_number) END;
 phone:=regexp_replace(coalesce(phone,''),'[^0-9]','','g');
 IF left(phone,2)='00' THEN phone:=substr(phone,3); END IF;
 IF phone !~ '^[1-9][0-9]{7,14}$' THEN RAISE EXCEPTION 'Le numéro WhatsApp du destinataire est absent ou invalide.' USING ERRCODE='22023'; END IF;
 body:=jsonb_build_object('actorId',p_actor_id,'phoneNumber',phone,'matricule',r.request_code,
 'firstName',coalesce(r.client_snapshot->>'first_name',c.first_name),'preferredLanguage',r.preferred_language,
 'partnerName',coalesce(partner.manager_name,partner.company_name),'clientName',coalesce(r.client_snapshot->>'first_name',c.first_name));

 -- Adopt an automatic notification still waiting, instead of adding a second send.
 IF event.status='pending' THEN
  UPDATE public.notification_outbox SET status='processing',payload=body,lease_token=gen_random_uuid(),leased_at=stamp,
   attempts=attempts+1,available_at='infinity',last_error=NULL,provider_message_id=NULL,delivery_status=NULL,delivery_updated_at=NULL,delivery_error=NULL
  WHERE id=event.id RETURNING * INTO event;
 ELSE
  INSERT INTO public.notification_outbox(event_key,request_id,template,payload,status,attempts,lease_token,leased_at,available_at)
  VALUES(r.id::text||':policy_available:manual:'||p_operation_id::text,r.id,
   CASE WHEN r.source='partner' THEN 'partner_policy_available' ELSE 'policy_available' END,
   body,'processing',1,gen_random_uuid(),stamp,'infinity') RETURNING * INTO event;
 END IF;
 INSERT INTO public.workflow_operations(request_id,operation_key,actor_id,payload,result)
 VALUES(r.id,op_key,p_actor_id,'{}',jsonb_build_object('eventId',event.id));
 INSERT INTO public.activity_logs(request_id,user_id,action,description)
 VALUES(r.id,p_actor_id,'policy_whatsapp_requested','Envoi de la notification WhatsApp demandé depuis le dossier.');
 RETURN jsonb_build_object('claimed',true,'event',to_jsonb(event));
END $$;
REVOKE ALL ON FUNCTION public.claim_policy_notification(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_policy_notification(uuid,uuid,uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
