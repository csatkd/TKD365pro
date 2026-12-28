-- Candidate only. Original attendance structure from 20261215; no old broad policies replayed.
BEGIN;
CREATE TABLE IF NOT EXISTS public.competition_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  entry_id uuid REFERENCES public.athlete_competition_entries(id) ON DELETE CASCADE,
  kyorugi_registration_id uuid REFERENCES public.kyorugi_registrations(id) ON DELETE CASCADE,
  discipline text NOT NULL CHECK (discipline IN ('kyorugi', 'poomsae', 'casse')),
  attendance_status text NOT NULL DEFAULT 'pending'
    CHECK (attendance_status IN ('checked_in', 'absent', 'pending', 'withdrawn')),
  marked_at timestamptz NOT NULL DEFAULT now(),
  marked_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competition_attendance_one_registration
    CHECK ((entry_id IS NOT NULL) <> (kyorugi_registration_id IS NOT NULL)),
  CONSTRAINT competition_attendance_entry_unique
    UNIQUE (competition_id, entry_id, discipline),
  CONSTRAINT competition_attendance_kyorugi_registration_unique
    UNIQUE (competition_id, kyorugi_registration_id, discipline)
);

ALTER TABLE public.competition_attendance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.competition_attendance FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.competition_attendance TO authenticated;
CREATE POLICY phase38_attendance_read ON public.competition_attendance FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id));
CREATE POLICY phase38_attendance_read_cap ON public.competition_attendance AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id));
CREATE POLICY phase38_attendance_insert_cap ON public.competition_attendance AS RESTRICTIVE FOR INSERT TO authenticated,anon WITH CHECK(false);
CREATE POLICY phase38_attendance_update_cap ON public.competition_attendance AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING(false) WITH CHECK(false);
CREATE POLICY phase38_attendance_delete_cap ON public.competition_attendance AS RESTRICTIVE FOR DELETE TO authenticated,anon USING(false);
CREATE POLICY phase38_attendance_anon_cap ON public.competition_attendance AS RESTRICTIVE FOR SELECT TO anon USING(false);

CREATE TABLE IF NOT EXISTS public.phase38_attendance_receipts(
 actor_id uuid NOT NULL, action_id uuid NOT NULL,
 competition_id uuid NOT NULL, participant_id uuid NOT NULL,
 source text NOT NULL, discipline text NOT NULL,
 request jsonb NOT NULL, attendance_id uuid NOT NULL,
 marked_at timestamptz NOT NULL,
 PRIMARY KEY(actor_id,action_id)
);
ALTER TABLE public.phase38_attendance_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase38_attendance_receipts FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.phase38_sync_attendance(p_actor uuid,p_action uuid,p_competition uuid,p_participant uuid,p_source text,p_discipline text,p_status text,p_base_exists boolean,p_base_status text,p_base_marked_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_current public.competition_attendance; v_receipt public.phase38_attendance_receipts;
 v_req jsonb; v_found boolean; v_discipline text; v_entry_status text; v_approval text;
BEGIN
 IF p_actor IS NULL OR p_actor IS DISTINCT FROM auth.uid() OR NOT public.phase374_official_manager(p_competition) THEN
  RAISE EXCEPTION 'Attendance authority required' USING ERRCODE='42501';
 END IF;
 IF p_action IS NULL OR p_participant IS NULL OR p_source IS NULL OR p_source NOT IN ('athlete_competition_entries','kyorugi_registrations') OR p_discipline IS NULL OR p_discipline NOT IN ('kyorugi','poomsae','casse') OR p_status IS NULL OR p_status NOT IN ('checked_in','absent','pending','withdrawn') OR p_base_exists IS NULL
 OR (p_base_exists AND (p_base_status IS NULL OR p_base_marked_at IS NULL)) OR (NOT p_base_exists AND (p_base_status IS NOT NULL OR p_base_marked_at IS NOT NULL)) THEN
  RAISE EXCEPTION 'Invalid attendance action' USING ERRCODE='22023';
 END IF;
 -- Registration row serializes competing devices; never trust a foreign key
 -- alone to establish competition or discipline membership.
 IF p_source='athlete_competition_entries' THEN
  SELECT lower(coalesce(nullif(e.discipline,''),nullif(cat.comp_type::text,''),nullif(e.competition_type,''),c.comp_type::text)),e.entry_status,e.admin_approval_status
  INTO v_discipline,v_entry_status,v_approval FROM public.athlete_competition_entries e
  JOIN public.competitions c ON c.id=e.competition_id LEFT JOIN public.competition_categories cat ON cat.id=e.category_id AND cat.competition_id=c.id
  WHERE e.id=p_participant AND e.competition_id=p_competition FOR UPDATE OF e;
 ELSE
  SELECT 'kyorugi',r.registration_status,NULL INTO v_discipline,v_entry_status,v_approval FROM public.kyorugi_registrations r
  WHERE r.id=p_participant AND r.competition_id=p_competition FOR UPDATE OF r;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Registration not in competition' USING ERRCODE='22023'; END IF;
 v_discipline:=CASE WHEN v_discipline LIKE '%poom%' THEN 'poomsae' WHEN v_discipline LIKE '%cass%' OR v_discipline LIKE '%break%' THEN 'casse' WHEN v_discipline LIKE '%kyorugi%' OR v_discipline LIKE '%combat%' OR v_discipline LIKE '%spar%' THEN 'kyorugi' ELSE NULL END;
 IF v_discipline IS DISTINCT FROM p_discipline OR (p_status<>'withdrawn' AND (coalesce(v_entry_status,'') IN ('withdrawn','rejected','cancelled','canceled') OR coalesce(v_approval,'') IN ('withdrawn','rejected','cancelled','canceled'))) THEN RAISE EXCEPTION 'Registration status or discipline incompatible' USING ERRCODE='22023'; END IF;
 v_req:=jsonb_build_object('competition',p_competition,'participant',p_participant,'source',p_source,'discipline',p_discipline,'status',p_status,'base_exists',p_base_exists,'base_status',p_base_status,'base_marked_at',p_base_marked_at);
 SELECT * INTO v_current FROM public.competition_attendance
 WHERE competition_id=p_competition AND discipline=p_discipline AND
 ((p_source='athlete_competition_entries' AND entry_id=p_participant AND kyorugi_registration_id IS NULL) OR (p_source='kyorugi_registrations' AND kyorugi_registration_id=p_participant AND entry_id IS NULL)) FOR UPDATE;
 v_found:=FOUND;
 SELECT * INTO v_receipt FROM public.phase38_attendance_receipts WHERE actor_id=p_actor AND action_id=p_action;
 IF FOUND THEN
  IF v_receipt.request IS DISTINCT FROM v_req THEN RAISE EXCEPTION 'Action replay changed' USING ERRCODE='23505'; END IF;
  IF NOT v_found OR v_current.id IS DISTINCT FROM v_receipt.attendance_id OR v_current.marked_at IS DISTINCT FROM v_receipt.marked_at OR v_current.attendance_status IS DISTINCT FROM p_status THEN RETURN jsonb_build_object('status','conflict'); END IF;
  RETURN jsonb_build_object('status','applied','marked_at',v_receipt.marked_at,'attendance_status',p_status);
 END IF;
 IF v_found IS DISTINCT FROM p_base_exists OR (v_found AND (v_current.attendance_status IS DISTINCT FROM p_base_status OR v_current.marked_at IS DISTINCT FROM p_base_marked_at)) THEN RETURN jsonb_build_object('status','conflict'); END IF;
 IF v_found THEN
  UPDATE public.competition_attendance SET attendance_status=p_status,marked_at=greatest(clock_timestamp(),v_current.marked_at+interval '1 microsecond'),marked_by=auth.uid()
  WHERE id=v_current.id RETURNING * INTO v_current;
 ELSE
  INSERT INTO public.competition_attendance(competition_id,entry_id,kyorugi_registration_id,discipline,attendance_status,marked_at,marked_by)
  VALUES(p_competition,CASE WHEN p_source='athlete_competition_entries' THEN p_participant END,CASE WHEN p_source='kyorugi_registrations' THEN p_participant END,p_discipline,p_status,clock_timestamp(),auth.uid()) RETURNING * INTO v_current;
 END IF;
 INSERT INTO public.phase38_attendance_receipts(actor_id,action_id,competition_id,participant_id,source,discipline,request,attendance_id,marked_at)
 VALUES(p_actor,p_action,p_competition,p_participant,p_source,p_discipline,v_req,v_current.id,v_current.marked_at);
 RETURN jsonb_build_object('status','applied','marked_at',v_current.marked_at,'attendance_status',p_status);
END $$;
REVOKE ALL ON FUNCTION public.phase38_sync_attendance(uuid,uuid,uuid,uuid,text,text,text,boolean,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase38_sync_attendance(uuid,uuid,uuid,uuid,text,text,text,boolean,text,timestamptz) TO authenticated;
COMMIT;
