BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.notification_outbox
 ADD COLUMN provider_message_id text,
 ADD COLUMN delivery_status text CHECK (delivery_status IN ('accepted','sent','delivered','read','failed','delivery_delayed','bounced','complained','suppressed')),
 ADD COLUMN delivery_updated_at timestamptz,
 ADD COLUMN delivery_error text;
CREATE UNIQUE INDEX notification_provider_message ON public.notification_outbox(provider_message_id) WHERE provider_message_id IS NOT NULL;

CREATE FUNCTION public.finish_notification_result(p_id uuid,p_token uuid,p_error text,p_provider_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE event public.notification_outbox%ROWTYPE;
BEGIN
 SELECT * INTO event FROM public.notification_outbox WHERE id=p_id AND lease_token=p_token AND status='processing' FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 IF p_error IS NULL AND nullif(btrim(p_provider_id),'') IS NULL THEN RAISE EXCEPTION 'Identifiant fournisseur obligatoire.' USING ERRCODE='22023';END IF;
 IF p_error IS NULL AND event.provider_message_id IS NOT NULL AND event.provider_message_id<>p_provider_id THEN RAISE EXCEPTION 'Identifiant fournisseur incohérent.' USING ERRCODE='22023';END IF;
 IF NOT public.finish_notification(p_id,p_token,p_error,false) THEN RETURN false;END IF;
 UPDATE public.notification_outbox SET provider_message_id=coalesce(provider_message_id,nullif(p_provider_id,'')),
 delivery_status=coalesce(delivery_status,CASE WHEN p_error IS NULL THEN 'accepted' ELSE 'failed' END),
 delivery_updated_at=coalesce(delivery_updated_at,clock_timestamp()),delivery_error=coalesce(delivery_error,left(p_error,500)) WHERE id=p_id;
 RETURN true;
END $$;

CREATE FUNCTION public.record_notification_delivery(p_provider_id text,p_status text,p_at timestamptz,p_error text DEFAULT NULL,p_lease_token uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE event public.notification_outbox%ROWTYPE;
BEGIN
 IF nullif(btrim(p_provider_id),'') IS NULL OR length(p_provider_id)>512 OR p_status NOT IN ('sent','delivered','read','failed','delivery_delayed','bounced','complained','suppressed') OR p_at IS NULL THEN RETURN false;END IF;
 SELECT * INTO event FROM public.notification_outbox
 WHERE provider_message_id=p_provider_id OR (lease_token=p_lease_token AND template IN ('policy_available','partner_policy_available') AND provider_message_id IS NULL AND status='processing') FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 -- Delivery/read evidence wins over delayed or conflicting failure callbacks.
 IF event.delivery_status='read' OR (event.delivery_status='delivered' AND p_status<>'read') OR
 (event.delivery_status IN ('failed','bounced','suppressed','complained') AND p_status NOT IN ('delivered','read')) OR
 (event.delivery_updated_at>p_at AND p_status NOT IN ('delivered','read')) THEN RETURN true;END IF;
 UPDATE public.notification_outbox SET provider_message_id=coalesce(provider_message_id,p_provider_id),delivery_status=p_status,
 delivery_updated_at=p_at,delivery_error=CASE WHEN p_status IN ('failed','bounced','suppressed','complained','delivery_delayed') THEN left(p_error,500) ELSE NULL END WHERE id=event.id;
 IF event.template IN ('policy_available','partner_policy_available') AND p_status IN ('delivered','read','failed') AND event.delivery_status IS DISTINCT FROM p_status THEN
 INSERT INTO public.activity_logs(request_id,action,description) VALUES(event.request_id,'policy_whatsapp_'||p_status,
 CASE p_status WHEN 'delivered' THEN 'WhatsApp confirme la livraison du message.' WHEN 'read' THEN 'WhatsApp confirme la lecture du message.' ELSE 'WhatsApp signale un échec de livraison. Utilisez le bouton d’envoi manuel.' END);
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_notification_result(uuid,uuid,text,text),public.record_notification_delivery(text,text,timestamptz,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_notification_result(uuid,uuid,text,text),public.record_notification_delivery(text,text,timestamptz,text,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.retry_notification(p_id uuid,p_actor uuid,p_reason text) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND raw_app_meta_data->>'role'='admin') THEN RAISE EXCEPTION 'Accès refusé.' USING ERRCODE='42501';END IF;
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Vérification du fournisseur obligatoire.' USING ERRCODE='22023';END IF;
 UPDATE public.notification_outbox SET provider_message_id=NULL,delivery_status=NULL,delivery_updated_at=NULL,delivery_error=NULL,status='pending',available_at=now(),attempts=0,lease_token=NULL,leased_at=NULL,last_error='Relance vérifiée par '||p_actor::text||': '||p_reason
 WHERE id=p_id AND (status='failed' OR (status='processing' AND leased_at<now()-interval '10 minutes'));RETURN FOUND;
END $$;

NOTIFY pgrst,'reload schema';
COMMIT;
