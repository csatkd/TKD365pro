-- Candidate only. Based on the federation scheduler's explicit frontend contract,
-- not on an alleged historical column or production introspection.
BEGIN;
ALTER TABLE public.tkd_events
 ADD COLUMN IF NOT EXISTS registration_open boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS registration_open_at timestamptz,
 ADD COLUMN IF NOT EXISTS registration_close_at timestamptz;
CREATE OR REPLACE FUNCTION public.phase376_event_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF current_user IN ('authenticated','anon') THEN
  IF TG_OP='INSERT' THEN
   IF NEW.registration_open IS TRUE OR NEW.registration_open_at IS NOT NULL OR NEW.registration_close_at IS NOT NULL THEN
    IF NOT public.phase375_federal_actor() THEN RAISE EXCEPTION 'Federal schedule authority required' USING ERRCODE='42501'; END IF;
   END IF;
  ELSIF NEW.registration_open IS DISTINCT FROM OLD.registration_open OR NEW.registration_open_at IS DISTINCT FROM OLD.registration_open_at
     OR NEW.registration_close_at IS DISTINCT FROM OLD.registration_close_at OR
     (OLD.registration_open IS TRUE AND (NEW.registration_deadline IS DISTINCT FROM OLD.registration_deadline OR NEW.event_status IS DISTINCT FROM OLD.event_status)) THEN
   IF NOT public.phase375_federal_actor() THEN RAISE EXCEPTION 'Federal schedule authority required' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
 IF NEW.registration_open_at IS NOT NULL AND NEW.registration_close_at IS NOT NULL AND NEW.registration_open_at>=NEW.registration_close_at THEN
  RAISE EXCEPTION 'Invalid registration window' USING ERRCODE='22023';
 END IF;
 IF NEW.registration_open IS TRUE AND (NEW.event_status::text<>'publié'
   OR (NEW.registration_deadline IS NOT NULL AND NEW.registration_deadline<CURRENT_DATE)
   OR (NEW.registration_open_at IS NOT NULL AND NEW.registration_open_at>statement_timestamp())
   OR (NEW.registration_close_at IS NOT NULL AND NEW.registration_close_at<=statement_timestamp())) THEN
   RAISE EXCEPTION 'Event not open for registrations' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase376_event_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase376_event_guard BEFORE INSERT OR UPDATE ON public.tkd_events FOR EACH ROW EXECUTE FUNCTION public.phase376_event_guard();

-- Canonical competition enrolment relations; event_registrations belongs to tkd_events.
CREATE OR REPLACE FUNCTION public.phase376_workflow_recipients(p_competition uuid)
RETURNS TABLE(user_id uuid,full_name text,athlete_email text,club_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Competition authority required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT DISTINCT u.id,u.full_name,u.email,a.club_id FROM public.athletes a JOIN public.user_profiles u ON u.id=a.user_id
 WHERE a.status::text='actif' AND u.is_active IS TRUE AND (
  EXISTS(SELECT 1 FROM public.athlete_competition_entries e WHERE e.athlete_id=a.id AND e.competition_id=p_competition AND e.entry_status NOT IN ('rejected','cancelled'))
  OR EXISTS(SELECT 1 FROM public.club_competition_registrants r WHERE r.athlete_id=a.id AND r.competition_id=p_competition AND r.reg_status::text='soumis' AND r.club_id=a.club_id)
 );
END $$;
REVOKE ALL ON FUNCTION public.phase376_workflow_recipients(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase376_workflow_recipients(uuid) TO authenticated;

-- Reconciled table definition from 20260630140000 (structure only).
CREATE TABLE IF NOT EXISTS public.expiry_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id UUID REFERENCES public.athletes(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL,
  expiry_date DATE NOT NULL,
  sent_at TIMESTAMPTZ DEFAULT now(),
  sent_to_email TEXT,
  sent_to_club_email TEXT,
  athlete_name TEXT,
  club_name TEXT,
  status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'skipped')),
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_expiry_notif_unique ON public.expiry_notification_logs(athlete_id,notification_type,expiry_date);
ALTER TABLE public.expiry_notification_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.expiry_notification_logs FROM PUBLIC,anon;
GRANT SELECT,INSERT,UPDATE ON public.expiry_notification_logs TO authenticated;
CREATE POLICY phase376_expiry_log_scope ON public.expiry_notification_logs FOR ALL TO authenticated USING(public.phase375_federal_actor()) WITH CHECK(public.phase375_federal_actor());
CREATE POLICY phase376_expiry_log_cap ON public.expiry_notification_logs AS RESTRICTIVE FOR ALL TO authenticated USING(public.phase375_federal_actor()) WITH CHECK(public.phase375_federal_actor());
CREATE UNIQUE INDEX IF NOT EXISTS idx_comp_reg_reminder_unique ON public.competition_registration_reminder_logs(competition_id,notification_type,athlete_id);
REVOKE ALL ON public.competition_registration_reminder_logs FROM PUBLIC,anon;
GRANT SELECT,INSERT,UPDATE ON public.competition_registration_reminder_logs TO authenticated;
CREATE POLICY phase376_registration_log_scope ON public.competition_registration_reminder_logs FOR ALL TO authenticated
 USING(public.phase374_official_manager(competition_id)) WITH CHECK(public.phase374_official_manager(competition_id));
CREATE POLICY phase376_registration_log_cap ON public.competition_registration_reminder_logs AS RESTRICTIVE FOR ALL TO authenticated
 USING(public.phase374_official_manager(competition_id)) WITH CHECK(public.phase374_official_manager(competition_id));
-- Durable claim before external dispatch. No email, identity name or payload
-- stored here. Unknown delivery is never automatically reclaimed.
CREATE TABLE public.phase376_email_claims(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('license','insurance','registration')),
 athlete_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 deadline date NOT NULL,
 window_days integer NOT NULL,
 actor_id uuid NOT NULL,
 state text NOT NULL DEFAULT 'claimed' CHECK(state IN ('claimed','confirmed','uncertain')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,
 UNIQUE(kind,athlete_id,subject_id,deadline,window_days)
);
ALTER TABLE public.phase376_email_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase376_email_claims FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.phase376_claim_email(p_kind text,p_athlete uuid,p_subject uuid,p_deadline date,p_window integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid; v_state text;
BEGIN
 IF p_kind IN ('license','insurance') THEN
  IF NOT public.phase375_federal_actor() THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
  IF p_subject IS DISTINCT FROM p_athlete OR p_window NOT IN (7,15,30) OR abs(p_deadline-CURRENT_DATE-p_window)>2 OR NOT EXISTS(
   SELECT 1 FROM public.athletes a WHERE a.id=p_athlete AND a.status::text='actif'
   AND CASE WHEN p_kind='license' THEN a.license_expiry_date ELSE a.insurance_expiry_date END=p_deadline
  ) THEN RAISE EXCEPTION 'Invalid expiry claim' USING ERRCODE='22023'; END IF;
 ELSIF p_kind='registration' THEN
  IF NOT public.phase374_official_manager(p_subject) THEN RAISE EXCEPTION 'Competition authority required' USING ERRCODE='42501'; END IF;
  IF p_window NOT IN (3,7) OR abs(p_deadline-CURRENT_DATE-p_window)>1 OR NOT EXISTS(
   SELECT 1 FROM public.competitions c WHERE c.id=p_subject AND c.published IS TRUE AND left(c.registration_deadline::text,10)=p_deadline::text
  ) OR NOT EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=p_athlete AND a.status::text='actif' AND (
   EXISTS(SELECT 1 FROM public.athlete_competition_entries e WHERE e.athlete_id=a.id AND e.competition_id=p_subject AND e.entry_status NOT IN ('rejected','cancelled'))
   OR EXISTS(SELECT 1 FROM public.club_competition_registrants r WHERE r.athlete_id=a.id AND r.competition_id=p_subject AND r.reg_status::text='soumis' AND r.club_id=a.club_id)
  )) THEN RAISE EXCEPTION 'Invalid registration claim' USING ERRCODE='22023'; END IF;
 ELSE RAISE EXCEPTION 'Invalid claim kind' USING ERRCODE='22023'; END IF;
 INSERT INTO public.phase376_email_claims(kind,athlete_id,subject_id,deadline,window_days,actor_id)
 VALUES(p_kind,p_athlete,p_subject,p_deadline,p_window,auth.uid())
 ON CONFLICT(kind,athlete_id,subject_id,deadline,window_days) DO NOTHING RETURNING id INTO v_id;
 IF FOUND THEN RETURN jsonb_build_object('state','acquired','id',v_id); END IF;
 SELECT state INTO STRICT v_state FROM public.phase376_email_claims WHERE kind=p_kind AND athlete_id=p_athlete AND subject_id=p_subject AND deadline=p_deadline AND window_days=p_window;
 RETURN jsonb_build_object('state',v_state);
END $$;
CREATE OR REPLACE FUNCTION public.phase376_finish_email(p_claim uuid,p_confirmed boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.phase376_email_claims SET state=CASE WHEN p_confirmed IS TRUE THEN 'confirmed' ELSE 'uncertain' END,finished_at=clock_timestamp()
 WHERE id=p_claim AND actor_id=auth.uid() AND state='claimed'
 AND ((kind IN ('license','insurance') AND public.phase375_federal_actor()) OR (kind='registration' AND public.phase374_official_manager(subject_id)));
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.phase376_claim_email(text,uuid,uuid,date,integer),public.phase376_finish_email(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase376_claim_email(text,uuid,uuid,date,integer),public.phase376_finish_email(uuid,boolean) TO authenticated;
COMMIT;
