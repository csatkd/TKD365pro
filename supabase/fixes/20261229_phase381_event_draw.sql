-- Candidate only; execute solely in the disposable GitHub rehearsal.
-- Exact historical columns and FK actions. The missing accreditation_badges
-- definition is NOT reconstructed or substituted.
BEGIN;
ALTER TABLE public.bracket_approval_requests ADD COLUMN IF NOT EXISTS bracket_id uuid REFERENCES public.competition_brackets(id) ON DELETE SET NULL;
ALTER TABLE public.bout_events ADD COLUMN IF NOT EXISTS pairing_id uuid REFERENCES public.kyorugi_match_pairings(id) ON DELETE CASCADE;
ALTER TABLE public.bout_events ALTER COLUMN bout_id DROP NOT NULL;
ALTER TABLE public.bout_events ADD CONSTRAINT phase381_journal_one_target CHECK ((bout_id IS NOT NULL) <> (pairing_id IS NOT NULL));
-- Journal stays locked pending scoring-authority and historical identity review.
REVOKE ALL ON public.bout_events FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.phase381_event_manager(p_event uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.tkd_events e JOIN public.user_profiles p ON p.id=auth.uid()
 WHERE e.id=p_event AND p.is_active IS TRUE AND
 (p.is_super_admin IS TRUE OR (p.is_independent_organizer IS NOT TRUE AND
 (p.role::text='federation' OR (p.role::text='ligue' AND e.created_by=p.id)))))
$$;
REVOKE ALL ON FUNCTION public.phase381_event_manager(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase381_event_manager(uuid) TO authenticated;

-- An athlete can only have one open presence for an event/session. Existing
-- incompatible rows must be reviewed manually; no historical deletion.
CREATE UNIQUE INDEX phase381_event_present ON public.event_checkins(event_id,athlete_id,session_label)
 WHERE checkout_at IS NULL AND athlete_id IS NOT NULL AND holder_role='athlete';
ALTER TABLE public.event_checkins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_checkins FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.event_checkins TO authenticated;
CREATE POLICY phase381_event_read ON public.event_checkins FOR SELECT TO authenticated USING(public.phase381_event_manager(event_id));
CREATE POLICY phase381_event_read_cap ON public.event_checkins AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase381_event_manager(event_id));
CREATE POLICY phase381_event_insert_cap ON public.event_checkins AS RESTRICTIVE FOR INSERT TO authenticated,anon WITH CHECK(false);
CREATE POLICY phase381_event_update_cap ON public.event_checkins AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING(false) WITH CHECK(false);
CREATE POLICY phase381_event_delete_cap ON public.event_checkins AS RESTRICTIVE FOR DELETE TO authenticated,anon USING(false);
CREATE POLICY phase381_event_anon_cap ON public.event_checkins AS RESTRICTIVE FOR SELECT TO anon USING(false);

CREATE OR REPLACE FUNCTION public.phase381_event_arrive(p_event uuid,p_athlete uuid,p_session text,p_method text,p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.athletes; e public.tkd_events; existing uuid; result uuid;
BEGIN
 IF NOT public.phase381_event_manager(p_event) THEN RAISE EXCEPTION 'Event authority required' USING ERRCODE='42501'; END IF;
 IF p_session IS NULL OR btrim(p_session) NOT IN ('Pesée','Accréditation','Compétition','Formation','Passage de Grade','Général') OR p_method IS NULL OR p_method NOT IN ('qr','manual') OR length(coalesce(p_notes,''))>1000 THEN RAISE EXCEPTION 'Invalid check-in' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM public.tkd_events WHERE id=p_event FOR UPDATE;
 IF e.event_status::text NOT IN ('publié','en cours') THEN RAISE EXCEPTION 'Event not open' USING ERRCODE='22023'; END IF;
 SELECT * INTO a FROM public.athletes WHERE id=p_athlete FOR UPDATE;
 IF NOT FOUND OR a.status IS DISTINCT FROM 'actif' OR a.user_id IS NULL OR nullif(btrim(a.license_no),'') IS NULL
 OR NOT EXISTS(SELECT 1 FROM public.event_registrations r WHERE r.event_id=p_event AND r.user_id=a.user_id AND r.registrant_type::text='athlete' AND r.registration_status::text='approved'
 AND (r.license_number=a.license_no OR (nullif(btrim(r.license_number),'') IS NULL AND (SELECT count(*) FROM public.athletes linked WHERE linked.user_id=a.user_id AND linked.status::text='actif')=1))) THEN
 RAISE EXCEPTION 'Verified approved athlete required' USING ERRCODE='42501'; END IF;
 SELECT id INTO existing FROM public.event_checkins WHERE event_id=p_event AND athlete_id=p_athlete AND session_label=btrim(p_session) AND holder_role='athlete' AND checkout_at IS NULL;
 IF FOUND THEN RETURN jsonb_build_object('status','already_present','id',existing); END IF;
 INSERT INTO public.event_checkins(event_id,athlete_id,license_no,athlete_name,club,belt,holder_role,checkin_method,session_label,notes,verified_by,checkin_at)
 VALUES(p_event,a.id,a.license_no,a.name,a.club,a.belt::text,'athlete',p_method,btrim(p_session),nullif(btrim(p_notes),''),auth.uid(),clock_timestamp()) RETURNING id INTO result;
 RETURN jsonb_build_object('status','applied','id',result);
END $$;
CREATE OR REPLACE FUNCTION public.phase381_event_leave(p_event uuid,p_checkin uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.event_checkins;
BEGIN
 IF NOT public.phase381_event_manager(p_event) THEN RAISE EXCEPTION 'Event authority required' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM public.event_checkins WHERE id=p_checkin AND event_id=p_event FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Check-in not in event' USING ERRCODE='22023'; END IF;
 IF c.holder_role IS DISTINCT FROM 'athlete' THEN RAISE EXCEPTION 'Badge scope unverified' USING ERRCODE='42501'; END IF;
 IF c.checkout_at IS NOT NULL THEN RETURN jsonb_build_object('status','already_left','id',c.id); END IF;
 UPDATE public.event_checkins SET checkout_at=greatest(clock_timestamp(),c.checkin_at) WHERE id=c.id;
 RETURN jsonb_build_object('status','applied','id',c.id);
END $$;
REVOKE ALL ON FUNCTION public.phase381_event_arrive(uuid,uuid,text,text,text),public.phase381_event_leave(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase381_event_arrive(uuid,uuid,text,text,text),public.phase381_event_leave(uuid,uuid) TO authenticated;

-- Atomic submit; authoritative bracket data rather than client snapshot.
ALTER TABLE public.bracket_approval_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bracket_approval_requests FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.bracket_approval_requests TO authenticated;
CREATE POLICY phase381_draw_read ON public.bracket_approval_requests FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id));
CREATE POLICY phase381_draw_read_cap ON public.bracket_approval_requests AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id));
CREATE POLICY phase381_draw_insert_cap ON public.bracket_approval_requests AS RESTRICTIVE FOR INSERT TO authenticated,anon WITH CHECK(false);
CREATE POLICY phase381_draw_update_cap ON public.bracket_approval_requests AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING(false) WITH CHECK(false);
CREATE POLICY phase381_draw_delete_cap ON public.bracket_approval_requests AS RESTRICTIVE FOR DELETE TO authenticated,anon USING(false);
CREATE POLICY phase381_draw_anon_cap ON public.bracket_approval_requests AS RESTRICTIVE FOR SELECT TO anon USING(false);
CREATE OR REPLACE FUNCTION public.phase381_submit_draw(p_competition uuid,p_bracket uuid,p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.competition_brackets; req public.bracket_approval_requests; matches int; r jsonb; req_id uuid; comp_name text; actor_name text;
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Draw authority required' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.competition_brackets WHERE id=p_bracket AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR b.is_generated IS NOT TRUE OR b.bracket_data IS DISTINCT FROM p_expected OR b.red_score IS NOT NULL OR b.blue_score IS NOT NULL OR b.winner_side IS NOT NULL THEN RAISE EXCEPTION 'Draw changed or invalid' USING ERRCODE='22023'; END IF;
 IF b.publication_status='submitted' AND b.approval_request_id IS NOT NULL THEN
  SELECT * INTO req FROM public.bracket_approval_requests WHERE id=b.approval_request_id AND bracket_id=b.id AND competition_id=p_competition;
  IF FOUND AND req.bracket_data=b.bracket_data AND req.approval_status='pending' THEN RETURN jsonb_build_object('status','applied','id',req.id); END IF;
 END IF;
 IF b.publication_status IS DISTINCT FROM 'draft' OR b.approval_request_id IS NOT NULL OR jsonb_typeof(b.bracket_data->'rounds') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Draw not eligible' USING ERRCODE='22023'; END IF;
 matches:=0;
 FOR r IN SELECT value FROM jsonb_array_elements(b.bracket_data->'rounds') LOOP
  IF jsonb_typeof(r->'matches') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid rounds' USING ERRCODE='22023'; END IF;
  matches:=matches+jsonb_array_length(r->'matches');
 END LOOP;
 IF matches<1 OR matches>10000 THEN RAISE EXCEPTION 'Invalid match count' USING ERRCODE='22023'; END IF;
 SELECT name INTO comp_name FROM public.competitions WHERE id=p_competition AND comp_type::text='Kyorugi';
 IF NOT FOUND THEN RAISE EXCEPTION 'Kyorugi competition required' USING ERRCODE='22023'; END IF;
 SELECT full_name INTO actor_name FROM public.user_profiles WHERE id=auth.uid();
 INSERT INTO public.bracket_approval_requests(competition_id,competition_name,discipline,category,submitted_by,submitted_by_name,approval_status,total_matches,completed_matches,bracket_data,bracket_id)
 VALUES(p_competition,comp_name,'kyorugi',b.category_name,auth.uid(),coalesce(actor_name,''),'pending',matches,0,b.bracket_data,b.id) RETURNING id INTO req_id;
 UPDATE public.competition_brackets SET publication_status='submitted',approval_request_id=req_id WHERE id=b.id;
 RETURN jsonb_build_object('status','applied','id',req_id);
END $$;
REVOKE ALL ON FUNCTION public.phase381_submit_draw(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase381_submit_draw(uuid,uuid,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.phase381_publish_draw(p_competition uuid,p_bracket uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.competition_brackets; r public.bracket_approval_requests; t timestamptz;
BEGIN
 IF NOT public.phase375_federal_actor() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Federal publication authority required' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.competition_brackets WHERE id=p_bracket AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR b.approval_request_id IS DISTINCT FROM p_request OR p_request IS NULL THEN RAISE EXCEPTION 'Draw request mismatch' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM public.bracket_approval_requests WHERE id=p_request AND competition_id=p_competition AND bracket_id=p_bracket FOR UPDATE;
 IF NOT FOUND OR r.bracket_data IS DISTINCT FROM b.bracket_data OR r.submitted_by IS NULL OR r.submitted_by=auth.uid() THEN RAISE EXCEPTION 'Independent review required' USING ERRCODE='42501'; END IF;
 IF b.publication_status='published' AND r.approval_status='approved' AND b.published_at=r.published_at THEN RETURN jsonb_build_object('status','applied','published_at',b.published_at); END IF;
 IF b.publication_status IS NULL OR r.approval_status IS NULL OR b.publication_status NOT IN ('submitted','approved') OR r.approval_status NOT IN ('pending','approved') OR b.is_generated IS NOT TRUE
 OR EXISTS(SELECT 1 FROM public.bracket_disputes d WHERE d.request_id=r.id AND d.dispute_status::text IN ('open','investigating','resolved_upheld'))
 OR EXISTS(SELECT 1 FROM public.bracket_approval_votes v WHERE v.request_id=r.id AND v.decision='reject') THEN RAISE EXCEPTION 'Draw review blocked' USING ERRCODE='22023'; END IF;
 t:=clock_timestamp();
 UPDATE public.bracket_approval_requests SET approval_status='approved',reviewed_by=auth.uid(),reviewed_at=t,published_at=t,updated_at=t WHERE id=r.id;
 UPDATE public.competition_brackets SET publication_status='published',published_at=t,published_by=auth.uid() WHERE id=b.id;
 RETURN jsonb_build_object('status','applied','published_at',t);
END $$;
REVOKE ALL ON FUNCTION public.phase381_publish_draw(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase381_publish_draw(uuid,uuid,uuid) TO authenticated;
-- Prevent direct client edits of transition fields, including legacy broad policies.
CREATE OR REPLACE FUNCTION public.phase381_draw_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF current_user IN ('authenticated','anon','service_role') THEN
  IF TG_OP='DELETE' THEN
   IF OLD.publication_status IS DISTINCT FROM 'draft' OR OLD.approval_request_id IS NOT NULL THEN RAISE EXCEPTION 'Submitted draw cannot be deleted directly' USING ERRCODE='42501'; END IF;
   RETURN OLD;
  ELSIF TG_OP='INSERT' THEN
   IF NEW.publication_status IS DISTINCT FROM 'draft' OR NEW.approval_request_id IS NOT NULL OR NEW.published_at IS NOT NULL OR NEW.published_by IS NOT NULL THEN RAISE EXCEPTION 'Draw transition requires RPC' USING ERRCODE='42501'; END IF;
  ELSIF NEW.publication_status IS DISTINCT FROM OLD.publication_status OR NEW.approval_request_id IS DISTINCT FROM OLD.approval_request_id OR NEW.published_at IS DISTINCT FROM OLD.published_at OR NEW.published_by IS DISTINCT FROM OLD.published_by
   OR (OLD.publication_status IS DISTINCT FROM 'draft' AND (NEW.bracket_data IS DISTINCT FROM OLD.bracket_data OR NEW.competition_id IS DISTINCT FROM OLD.competition_id OR NEW.category_name IS DISTINCT FROM OLD.category_name OR NEW.is_generated IS DISTINCT FROM OLD.is_generated)) THEN RAISE EXCEPTION 'Draw transition requires RPC' USING ERRCODE='42501';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase381_draw_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase381_draw_guard BEFORE INSERT OR UPDATE OR DELETE ON public.competition_brackets FOR EACH ROW EXECUTE FUNCTION public.phase381_draw_guard();
-- Existing vote/dispute mutation paths remain locked in this fixture.
COMMIT;
