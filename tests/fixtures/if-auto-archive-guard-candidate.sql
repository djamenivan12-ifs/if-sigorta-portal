-- Disposable candidate only: retain IF AUTO purchase evidence in live rows
-- until an independently reviewed archive protocol can preserve it.
BEGIN;
CREATE FUNCTION public.guard_if_auto_archive_queue()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 -- Never silently delete purchase intents to satisfy archival foreign keys.
 -- Cancelled dossiers with any durable intent require manual archive review.
 IF EXISTS(SELECT 1 FROM public.if_auto_purchase_intents WHERE request_id=NEW.request_id)
 OR EXISTS(SELECT 1 FROM public.if_auto_jobs WHERE request_id=NEW.request_id AND state='reserved') THEN
  RETURN NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER if_auto_archive_queue_guard BEFORE INSERT ON public.cancelled_archive_queue
 FOR EACH ROW EXECUTE FUNCTION public.guard_if_auto_archive_queue();
CREATE VIEW public.if_auto_archive_review WITH (security_invoker=true) AS
 SELECT r.id AS request_id,j.state AS job_state,i.state AS intent_state,i.posted_at IS NOT NULL AS posted
 FROM public.insurance_requests r JOIN public.if_auto_jobs j ON j.request_id=r.id
 LEFT JOIN public.if_auto_purchase_intents i ON i.job_id=j.id
 WHERE r.status='cancelled' AND (j.state='reserved' OR i.job_id IS NOT NULL);
REVOKE ALL ON public.if_auto_archive_review FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.if_auto_archive_review TO service_role;
REVOKE ALL ON FUNCTION public.guard_if_auto_archive_queue() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_if_auto_archive_queue() TO service_role;
COMMIT;
