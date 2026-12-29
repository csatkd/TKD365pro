-- Candidate only. Requires the official assignment scope candidate of Phase 37.4.
-- The enum values commit before the RPCs use them; no old data is modified.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'license_expiry';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'insurance_expiry';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'competition_registration_reminder';
BEGIN;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT NULL;
-- Durable deduplication remains valid even when the user dismisses/deletes a message.
CREATE TABLE IF NOT EXISTS public.phase375_notification_receipts (
 recipient uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('license_expiry','insurance_expiry','competition_registration_reminder')),
 subject_id uuid NOT NULL,
 deadline date NOT NULL,
 window_days integer NOT NULL CHECK (window_days IN (3,7,15,30)),
 notification_id uuid NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(recipient,kind,subject_id,deadline,window_days)
);
ALTER TABLE public.phase375_notification_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase375_notification_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.phase375_federal_actor()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE
 AND (p.is_super_admin IS TRUE OR (p.role='federation' AND p.is_independent_organizer IS NOT TRUE)))
$$;
REVOKE ALL ON FUNCTION public.phase375_federal_actor() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase375_federal_actor() TO authenticated;
-- Old grants may permit generic notification insertion; they must not permit
-- forgery of these authoritative kinds or their deduplication metadata.
CREATE POLICY phase375_notification_insert_cap ON public.notifications AS RESTRICTIVE FOR INSERT TO authenticated,anon
 WITH CHECK(type::text NOT IN ('license_expiry','insurance_expiry','competition_registration_reminder'));
-- Preserve existing policies for unrelated kinds, but enforce recipient isolation
-- for the managed kinds even when a legacy permissive policy grants access.
CREATE POLICY phase375_notification_recipient_cap ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated,anon
 USING(type::text NOT IN ('license_expiry','insurance_expiry','competition_registration_reminder') OR user_id=auth.uid())
 WITH CHECK(type::text NOT IN ('license_expiry','insurance_expiry','competition_registration_reminder') OR user_id=auth.uid());
CREATE OR REPLACE FUNCTION public.phase375_guard_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND
 (OLD.type::text IN ('license_expiry','insurance_expiry','competition_registration_reminder')
  OR NEW.type::text IN ('license_expiry','insurance_expiry','competition_registration_reminder'))
 AND (OLD.user_id IS DISTINCT FROM auth.uid() OR
      (to_jsonb(OLD)-ARRAY['is_read','is_dismissed','is_archived','updated_at'])
          IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['is_read','is_dismissed','is_archived','updated_at'])) THEN
   RAISE EXCEPTION 'Managed notification contents are immutable' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.phase375_guard_notification() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase375_guard_notification BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.phase375_guard_notification();

-- Internal atomic writer, callable only by the two scoped entrypoints.
CREATE OR REPLACE FUNCTION public.phase375_write_notification(p_recipient uuid,p_kind text,p_subject uuid,p_deadline date,p_window integer,p_title text,p_message text,p_metadata jsonb,p_url text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE v_id uuid:=gen_random_uuid();
BEGIN
 INSERT INTO public.phase375_notification_receipts(recipient,kind,subject_id,deadline,window_days,notification_id)
 VALUES(p_recipient,p_kind,p_subject,p_deadline,p_window,v_id)
 ON CONFLICT(recipient,kind,subject_id,deadline,window_days) DO NOTHING;
 IF NOT FOUND THEN
  SELECT notification_id INTO STRICT v_id FROM public.phase375_notification_receipts
   WHERE recipient=p_recipient AND kind=p_kind AND subject_id=p_subject AND deadline=p_deadline AND window_days=p_window;
  RETURN v_id;
 END IF;
 INSERT INTO public.notifications(id,user_id,type,title,message,metadata,action_url)
 VALUES(v_id,p_recipient,p_kind::public.notification_type,p_title,p_message,p_metadata,p_url);
 RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.phase375_write_notification(uuid,text,uuid,date,integer,text,text,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.create_license_expiry_inapp_notification(p_athlete_user_id uuid,p_athlete_name text,p_expiry_type text,p_days_left int,p_expiry_date date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_athlete uuid; v_kind text; v_days integer; v_window integer; v_label text;
BEGIN
 IF NOT public.phase375_federal_actor() THEN RAISE EXCEPTION 'Federal notification authority required' USING ERRCODE='42501'; END IF;
 IF p_expiry_type IS NULL OR p_expiry_type NOT IN ('license','insurance') OR p_expiry_date IS NULL THEN
   RAISE EXCEPTION 'Invalid expiration' USING ERRCODE='22023';
 END IF;
 v_days:=p_expiry_date-CURRENT_DATE;
 SELECT w INTO v_window FROM unnest(ARRAY[7,15,30]) w WHERE abs(v_days-w)<=2;
 IF v_window IS NULL OR p_days_left IS DISTINCT FROM v_days THEN RAISE EXCEPTION 'Invalid expiry window' USING ERRCODE='22023'; END IF;
 SELECT a.id INTO v_athlete FROM public.athletes a JOIN public.user_profiles u ON u.id=a.user_id
 WHERE a.user_id=p_athlete_user_id AND a.status::text='actif' AND u.is_active IS TRUE
 AND CASE WHEN p_expiry_type='license' THEN a.license_expiry_date ELSE a.insurance_expiry_date END=p_expiry_date
 ORDER BY a.id LIMIT 1 FOR SHARE OF a;
 IF NOT FOUND THEN RAISE EXCEPTION 'No matching recipient expiry' USING ERRCODE='22023'; END IF;
 v_kind:=CASE WHEN p_expiry_type='license' THEN 'license_expiry' ELSE 'insurance_expiry' END;
 v_label:=CASE WHEN p_expiry_type='license' THEN 'Licence' ELSE 'Assurance' END;
 RETURN public.phase375_write_notification(p_athlete_user_id,v_kind,v_athlete,p_expiry_date,v_window,
 v_label||' expire dans '||v_days||' jour(s)', 'Échéance le '||to_char(p_expiry_date,'DD/MM/YYYY')||'. Veuillez renouveler avant cette date.',
 jsonb_build_object('expiry_date',p_expiry_date,'days_left',v_days,'expiry_type',p_expiry_type,'action_url','/athlete-license-renewal'),'/athlete-license-renewal');
END;
$$;
CREATE OR REPLACE FUNCTION public.create_competition_registration_inapp_notification(p_athlete_user_id uuid,p_athlete_name text,p_competition_name text,p_competition_id uuid,p_days_left int,p_deadline date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_name text; v_days integer; v_window integer;
BEGIN
 IF NOT public.phase374_official_manager(p_competition_id) THEN RAISE EXCEPTION 'Competition notification authority required' USING ERRCODE='42501'; END IF;
 v_days:=p_deadline-CURRENT_DATE;
 SELECT w INTO v_window FROM unnest(ARRAY[3,7]) w WHERE abs(v_days-w)<=1;
 IF v_window IS NULL OR p_days_left IS DISTINCT FROM v_days THEN RAISE EXCEPTION 'Invalid registration window' USING ERRCODE='22023'; END IF;
 SELECT c.name INTO v_name FROM public.competitions c WHERE c.id=p_competition_id AND c.published IS TRUE
 AND left(c.registration_deadline::text,10)=p_deadline::text FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No matching published competition deadline' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.athletes a JOIN public.user_profiles u ON u.id=a.user_id
 WHERE a.user_id=p_athlete_user_id AND a.status::text='actif' AND u.is_active IS TRUE AND (
 EXISTS(SELECT 1 FROM public.athlete_competition_entries e WHERE e.athlete_id=a.id AND e.competition_id=p_competition_id AND e.entry_status NOT IN ('rejected','cancelled'))
 OR EXISTS(SELECT 1 FROM public.club_competition_registrants r WHERE r.athlete_id=a.id AND r.competition_id=p_competition_id AND r.reg_status::text='soumis' AND r.club_id=a.club_id)
 )) THEN RAISE EXCEPTION 'No matching registration recipient' USING ERRCODE='22023'; END IF;
 RETURN public.phase375_write_notification(p_athlete_user_id,'competition_registration_reminder',p_competition_id,p_deadline,v_window,
 'Clôture inscription dans '||v_days||' jour(s) — '||v_name,
 'La date limite d’inscription à « '||v_name||' » est le '||to_char(p_deadline,'DD/MM/YYYY')||'.',
 jsonb_build_object('competition_id',p_competition_id,'competition_name',v_name,'deadline',p_deadline,'days_left',v_days,'action_url','/athlete-competition-browser'),'/athlete-competition-browser');
END;
$$;
REVOKE ALL ON FUNCTION public.create_license_expiry_inapp_notification(uuid,text,text,integer,date),public.create_competition_registration_inapp_notification(uuid,text,text,uuid,integer,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_license_expiry_inapp_notification(uuid,text,text,integer,date),public.create_competition_registration_inapp_notification(uuid,text,text,uuid,integer,date) TO authenticated;
COMMIT;
