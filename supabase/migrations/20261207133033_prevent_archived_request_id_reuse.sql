BEGIN;
CREATE FUNCTION public.prevent_archived_request_id_reuse() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cancelled_request_archives WHERE id=NEW.id) THEN
  RAISE EXCEPTION 'Archived submission. Start a new request.' USING ERRCODE='PDU02';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.prevent_archived_request_id_reuse() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER prevent_archived_request_id_reuse BEFORE INSERT OR UPDATE OF id ON public.insurance_requests
FOR EACH ROW EXECUTE FUNCTION public.prevent_archived_request_id_reuse();
COMMIT;
