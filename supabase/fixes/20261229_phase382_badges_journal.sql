-- New explicitly proposed contracts, not a reconstruction of legacy accreditation tables.
-- Local disposable rehearsal only. Existing tokens cannot be silently migrated.
BEGIN;
CREATE TABLE public.phase382_badges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 token_hash bytea NOT NULL UNIQUE,
 zones text[] NOT NULL,
 valid_from timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 issued_by uuid NOT NULL REFERENCES public.user_profiles(id),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_at timestamptz,
 revoked_by uuid REFERENCES public.user_profiles(id),
 CHECK(valid_until>valid_from), CHECK(cardinality(zones) BETWEEN 1 AND 20)
);
CREATE TABLE public.phase382_badge_scans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 badge_id uuid REFERENCES public.phase382_badges(id) ON DELETE RESTRICT,
 scanner_id uuid NOT NULL REFERENCES public.user_profiles(id),
 gate_name text NOT NULL, zone_name text NOT NULL,
 scan_result text NOT NULL CHECK(scan_result IN ('granted','denied','unknown')),
 reason text, scanned_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX phase382_one_active_badge ON public.phase382_badges(competition_id,athlete_id) WHERE revoked_at IS NULL;
CREATE INDEX phase382_scan_history ON public.phase382_badge_scans(competition_id,scanned_at DESC);
ALTER TABLE public.phase382_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase382_badge_scans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase382_badges,public.phase382_badge_scans FROM PUBLIC,anon,authenticated,service_role;

-- Only canonical, active, approved individual athletes. No names or guessed club matching.
CREATE OR REPLACE FUNCTION public.phase382_badge_eligible(p_competition uuid,p_athlete uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.athletes a WHERE a.id=p_athlete AND a.status::text='actif' AND nullif(btrim(a.license_no),'') IS NOT NULL
 AND (EXISTS(SELECT 1 FROM public.kyorugi_registrations r WHERE r.competition_id=p_competition AND r.athlete_id=a.id AND r.registration_status='approved' AND r.registrant_type='individual')
 OR EXISTS(SELECT 1 FROM public.athlete_competition_entries e WHERE e.competition_id=p_competition AND e.athlete_id=a.id AND e.entry_status='approved' AND e.admin_approval_status='approved')))
$$;
REVOKE ALL ON FUNCTION public.phase382_badge_eligible(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.phase382_issue_badges(p_competition uuid,p_athletes uuid[],p_from timestamptz,p_until timestamptz,p_zones text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid; token text; b uuid; result jsonb:='[]'; clean_zones text[];
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Badge authority required' USING ERRCODE='42501'; END IF;
 IF p_athletes IS NULL OR cardinality(p_athletes) NOT BETWEEN 1 AND 200 OR array_position(p_athletes,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(p_athletes)x)<>cardinality(p_athletes)
 OR p_from IS NULL OR p_until IS NULL OR p_until<=p_from OR p_until<=clock_timestamp() OR p_until-p_from>interval '30 days'
 OR p_zones IS NULL OR cardinality(p_zones) NOT BETWEEN 1 AND 20 OR EXISTS(SELECT 1 FROM unnest(p_zones)z WHERE z IS NULL OR btrim(z)='' OR length(z)>100) THEN RAISE EXCEPTION 'Invalid badge batch' USING ERRCODE='22023'; END IF;
 SELECT array_agg(DISTINCT lower(btrim(z))) INTO clean_zones FROM unnest(p_zones)z;
 -- Serializes issuance/revocation for a competition. Reissue revokes previous credentials.
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 FOREACH a IN ARRAY p_athletes LOOP
  IF NOT public.phase382_badge_eligible(p_competition,a) THEN RAISE EXCEPTION 'Athlete eligibility not verified' USING ERRCODE='42501'; END IF;
  UPDATE public.phase382_badges SET revoked_at=clock_timestamp(),revoked_by=auth.uid() WHERE competition_id=p_competition AND athlete_id=a AND revoked_at IS NULL;
  token:='tkd382:'||gen_random_uuid()::text||gen_random_uuid()::text;
  INSERT INTO public.phase382_badges(competition_id,athlete_id,token_hash,zones,valid_from,valid_until,issued_by)
  VALUES(p_competition,a,sha256(convert_to(token,'UTF8')),clean_zones,p_from,p_until,auth.uid()) RETURNING id INTO b;
  result:=result||jsonb_build_array(jsonb_build_object('athlete_id',a,'id',b,'qr_token',token));
 END LOOP;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.phase382_revoke_badge(p_competition uuid,p_badge uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Badge authority required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 UPDATE public.phase382_badges SET revoked_at=coalesce(revoked_at,clock_timestamp()),revoked_by=coalesce(revoked_by,auth.uid()) WHERE id=p_badge AND competition_id=p_competition;
 RETURN FOUND;
END $$;
CREATE OR REPLACE FUNCTION public.phase382_scan_badge(p_competition uuid,p_token text,p_gate text,p_zone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.phase382_badges; a public.athletes; outcome text:='unknown'; reason text:='Badge inconnu pour cette compétition'; s public.phase382_badge_scans; payload jsonb;
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Scan authority required' USING ERRCODE='42501'; END IF;
 IF p_token IS NULL OR length(p_token)>200 OR p_gate IS NULL OR btrim(p_gate)='' OR length(p_gate)>100 OR p_zone IS NULL OR btrim(p_zone)='' OR length(p_zone)>100 THEN RAISE EXCEPTION 'Invalid scan' USING ERRCODE='22023'; END IF;
 SELECT * INTO b FROM public.phase382_badges WHERE competition_id=p_competition AND token_hash=sha256(convert_to(p_token,'UTF8')) FOR UPDATE;
 IF FOUND THEN
  outcome:='denied';
  IF b.revoked_at IS NOT NULL THEN reason:='Accréditation révoquée';
  ELSIF clock_timestamp()<b.valid_from OR clock_timestamp()>=b.valid_until THEN reason:='Accréditation hors période';
  ELSIF NOT lower(btrim(p_zone))=ANY(b.zones) THEN reason:='Zone non autorisée';
  ELSIF NOT public.phase382_badge_eligible(p_competition,b.athlete_id) THEN reason:='Inscription ou identité non valide';
  ELSE outcome:='granted'; reason:=NULL;
   SELECT * INTO a FROM public.athletes WHERE id=b.athlete_id;
   payload:=jsonb_build_object('id',b.id,'athlete_id',a.id,'holder_name',a.name,'access_level','athlete','competition_id',p_competition,'competition_name',(SELECT name FROM public.competitions WHERE id=p_competition),'club_name',a.club,'athlete_license',a.license_no,'club_link_status',CASE WHEN a.club_id IS NULL THEN 'unassigned' ELSE 'verified' END);
  END IF;
 END IF;
 INSERT INTO public.phase382_badge_scans(competition_id,badge_id,scanner_id,gate_name,zone_name,scan_result,reason)
 VALUES(p_competition,b.id,auth.uid(),btrim(p_gate),btrim(p_zone),outcome,reason) RETURNING * INTO s;
 RETURN jsonb_build_object('status',outcome,'id',s.id,'scanned_at',s.scanned_at,'reason',reason,'badge',payload);
END $$;
CREATE OR REPLACE FUNCTION public.phase382_badge_history(p_competition uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Scan authority required' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.scanned_at DESC) FROM (
 SELECT s.id,coalesce(a.name,'Badge non identifié') AS holder_name,'athlete' AS access_level,s.gate_name,s.scan_result,s.reason,s.scanned_at
 FROM public.phase382_badge_scans s LEFT JOIN public.phase382_badges b ON b.id=s.badge_id LEFT JOIN public.athletes a ON a.id=b.athlete_id
 WHERE s.competition_id=p_competition ORDER BY s.scanned_at DESC LIMIT 12)q),'[]');
END $$;
REVOKE ALL ON FUNCTION public.phase382_issue_badges(uuid,uuid[],timestamptz,timestamptz,text[]), public.phase382_revoke_badge(uuid,uuid),public.phase382_scan_badge(uuid,text,text,text),public.phase382_badge_history(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase382_issue_badges(uuid,uuid[],timestamptz,timestamptz,text[]),public.phase382_revoke_badge(uuid,uuid),public.phase382_scan_badge(uuid,text,text,text),public.phase382_badge_history(uuid) TO authenticated;

-- Journal of observations, not an authority for official scores.
ALTER TABLE public.bout_events DROP CONSTRAINT bout_events_type_check;
ALTER TABLE public.bout_events ADD CONSTRAINT bout_events_type_check CHECK(event_type IN ('point','point_removed','gam_jeom','gam_jeom_late_special','gam_jeom_removed','bout_started','bout_saved','result_confirmed','bout_reopened'));
CREATE OR REPLACE FUNCTION public.phase382_bout_scope(p_competition uuid,p_bout uuid,p_pairing uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN (p_bout IS NULL)=(p_pairing IS NULL) THEN false
 WHEN p_bout IS NOT NULL THEN EXISTS(SELECT 1 FROM public.referee_bouts b WHERE b.id=p_bout AND b.competition_id=p_competition AND
 (public.phase374_official_manager(p_competition) OR (public.phase374_official_self(b.referee_id) AND EXISTS(
 SELECT 1 FROM public.referee_assignments a WHERE a.competition_id=p_competition AND a.referee_id=auth.uid() AND a.assignment_status::text='confirmed' AND a.discipline::text=b.bout_type::text AND (a.round_id IS NULL OR a.round_id=b.round_id)))))
 ELSE public.phase374_official_manager(p_competition) AND EXISTS(SELECT 1 FROM public.kyorugi_match_pairings p WHERE p.id=p_pairing AND p.competition_id=p_competition) END
$$;
REVOKE ALL ON FUNCTION public.phase382_bout_scope(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase382_bout_scope(uuid,uuid,uuid) TO authenticated;
GRANT SELECT ON public.bout_events TO authenticated;
CREATE POLICY phase382_journal_read ON public.bout_events FOR SELECT TO authenticated USING(public.phase382_bout_scope(competition_id,bout_id,pairing_id));
CREATE POLICY phase382_journal_read_cap ON public.bout_events AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase382_bout_scope(competition_id,bout_id,pairing_id));
CREATE POLICY phase382_journal_insert_cap ON public.bout_events AS RESTRICTIVE FOR INSERT TO authenticated,anon WITH CHECK(false);
CREATE POLICY phase382_journal_update_cap ON public.bout_events AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING(false) WITH CHECK(false);
CREATE POLICY phase382_journal_delete_cap ON public.bout_events AS RESTRICTIVE FOR DELETE TO authenticated,anon USING(false);
CREATE POLICY phase382_journal_anon_cap ON public.bout_events AS RESTRICTIVE FOR SELECT TO anon USING(false);
CREATE OR REPLACE FUNCTION public.phase382_append_bout(p_action uuid,p_competition uuid,p_bout uuid,p_pairing uuid,p_type text,p_side text,p_delta integer,p_red integer,p_blue integer,p_red_gj integer,p_blue_gj integer,p_clock integer,p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old public.bout_events; r public.referee_bouts; p public.kyorugi_match_pairings; athlete uuid; athlete_name text; actor_name text; license text; saved public.bout_events;
BEGIN
 IF NOT public.phase382_bout_scope(p_competition,p_bout,p_pairing) THEN RAISE EXCEPTION 'Journal authority required' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_type IS NULL OR p_type NOT IN ('point','point_removed','gam_jeom','gam_jeom_late_special','gam_jeom_removed','bout_started','bout_saved','result_confirmed','bout_reopened')
 OR (p_side IS NOT NULL AND p_side NOT IN ('red','blue')) OR p_delta IS NULL OR abs(p_delta::bigint)>100
 OR p_red IS NULL OR p_blue IS NULL OR p_red_gj IS NULL OR p_blue_gj IS NULL OR least(p_red,p_blue,p_red_gj,p_blue_gj)<0 OR greatest(p_red,p_blue,p_red_gj,p_blue_gj)>1000 OR (p_clock IS NOT NULL AND p_clock NOT BETWEEN 0 AND 3600) OR length(coalesce(p_note,''))>1000 THEN RAISE EXCEPTION 'Invalid journal observation' USING ERRCODE='22023'; END IF;
 IF p_bout IS NOT NULL THEN
  SELECT * INTO r FROM public.referee_bouts WHERE id=p_bout AND competition_id=p_competition FOR UPDATE;
  athlete:=CASE p_side WHEN 'red' THEN r.red_athlete_id WHEN 'blue' THEN r.blue_athlete_id END;
  athlete_name:=CASE p_side WHEN 'red' THEN r.red_athlete_name WHEN 'blue' THEN r.blue_athlete_name END;
 ELSE
  SELECT * INTO p FROM public.kyorugi_match_pairings WHERE id=p_pairing AND competition_id=p_competition FOR UPDATE;
  athlete_name:=CASE p_side WHEN 'red' THEN p.athlete1_name WHEN 'blue' THEN p.athlete2_name END;
  license:=CASE p_side WHEN 'red' THEN p.athlete1_license WHEN 'blue' THEN p.athlete2_license END;
  SELECT id INTO athlete FROM public.athletes WHERE license_no=nullif(license,'');
 END IF;
 IF NOT public.phase382_bout_scope(p_competition,p_bout,p_pairing) THEN RAISE EXCEPTION 'Journal scope changed' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM public.bout_events WHERE id=p_action;
 IF FOUND THEN
  IF ROW(old.recorded_by,old.competition_id,old.bout_id,old.pairing_id,old.event_type,old.side,old.delta,old.red_score,old.blue_score,old.red_gam_jeom,old.blue_gam_jeom,old.round_clock_secs,old.note)
   IS DISTINCT FROM ROW(auth.uid(),p_competition,p_bout,p_pairing,p_type,p_side,p_delta,p_red,p_blue,p_red_gj,p_blue_gj,p_clock,p_note) THEN RAISE EXCEPTION 'Action replay changed' USING ERRCODE='23505'; END IF;
  RETURN jsonb_build_object('status','applied','id',old.id,'occurred_at',old.occurred_at);
 END IF;
 SELECT full_name INTO actor_name FROM public.user_profiles WHERE id=auth.uid();
 INSERT INTO public.bout_events(id,bout_id,pairing_id,competition_id,event_type,side,athlete_id,athlete_name,delta,red_score,blue_score,red_gam_jeom,blue_gam_jeom,round_clock_secs,note,recorded_by,recorded_by_name,occurred_at)
 VALUES(p_action,p_bout,p_pairing,p_competition,p_type,p_side,athlete,athlete_name,p_delta,p_red,p_blue,p_red_gj,p_blue_gj,p_clock,p_note,auth.uid(),actor_name,clock_timestamp()) RETURNING * INTO saved;
 RETURN jsonb_build_object('status','applied','id',saved.id,'occurred_at',saved.occurred_at);
END $$;
REVOKE ALL ON FUNCTION public.phase382_append_bout(uuid,uuid,uuid,uuid,text,text,integer,integer,integer,integer,integer,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase382_append_bout(uuid,uuid,uuid,uuid,text,text,integer,integer,integer,integer,integer,integer,text) TO authenticated;
COMMIT;
