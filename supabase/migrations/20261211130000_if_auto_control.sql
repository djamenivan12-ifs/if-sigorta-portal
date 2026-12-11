BEGIN;
CREATE TABLE public.if_auto_settings (
  agent_code text PRIMARY KEY CHECK (agent_code = 'if_auto'),
  display_name text NOT NULL DEFAULT 'IF AUTO' CHECK (display_name = 'IF AUTO'),
  enabled boolean NOT NULL DEFAULT false,
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.if_auto_settings(agent_code) VALUES ('if_auto');
CREATE TABLE public.if_auto_setting_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  enabled boolean NOT NULL,
  revision bigint NOT NULL UNIQUE,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.if_auto_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.if_auto_setting_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.if_auto_settings, public.if_auto_setting_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.if_auto_settings TO service_role;
GRANT SELECT, INSERT ON public.if_auto_setting_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.if_auto_setting_events_id_seq TO service_role;
CREATE POLICY if_auto_settings_service ON public.if_auto_settings TO service_role USING (true) WITH CHECK (true);
CREATE POLICY if_auto_events_service ON public.if_auto_setting_events TO service_role USING (true) WITH CHECK (true);

CREATE FUNCTION public.set_if_auto_enabled(p_actor uuid, p_enabled boolean, p_expected_revision bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE current_row public.if_auto_settings%ROWTYPE;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND raw_app_meta_data->>'role'='admin') THEN
    RAISE EXCEPTION 'Accès refusé.' USING ERRCODE='42501';
  END IF;
  IF p_enabled IS NULL OR p_expected_revision IS NULL OR p_expected_revision<0 THEN
    RAISE EXCEPTION 'Paramètres invalides.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO STRICT current_row FROM public.if_auto_settings WHERE agent_code='if_auto' FOR UPDATE;
  IF current_row.revision<>p_expected_revision THEN
    RAISE EXCEPTION 'Le réglage a changé. Actualisez la page.' USING ERRCODE='40001';
  END IF;
  IF current_row.enabled IS DISTINCT FROM p_enabled THEN
    UPDATE public.if_auto_settings SET enabled=p_enabled,revision=revision+1,updated_at=clock_timestamp(),updated_by=p_actor
      WHERE agent_code='if_auto' RETURNING * INTO current_row;
    INSERT INTO public.if_auto_setting_events(enabled,revision,actor_id,created_at)
      VALUES(current_row.enabled,current_row.revision,p_actor,current_row.updated_at);
  END IF;
  RETURN jsonb_build_object('enabled',current_row.enabled,'revision',current_row.revision,'updatedAt',current_row.updated_at);
END $$;
REVOKE ALL ON FUNCTION public.set_if_auto_enabled(uuid,boolean,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_if_auto_enabled(uuid,boolean,bigint) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
