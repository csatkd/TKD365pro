-- Phase 38.7 isolated candidate. No production execution or historical DML.
BEGIN;
CREATE TABLE public.phase387_ranking_reviews(
 id uuid PRIMARY KEY, competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('adopt','repair')), digest text NOT NULL CHECK(length(digest)=64),
 proposed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved')),
 approved_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT, approved_at timestamptz,
 CHECK ((status='pending' AND approved_by IS NULL AND approved_at IS NULL) OR
 (status='approved' AND approved_by IS NOT NULL AND approved_at IS NOT NULL AND approved_by<>proposed_by)),
 UNIQUE(competition_id,kind,digest)
);
ALTER TABLE public.phase387_ranking_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase387_ranking_reviews FROM PUBLIC,anon,authenticated,service_role;
-- Reuse exactly the Phase 38.6 individual registration and multiset conditions.
CREATE FUNCTION public.phase387_identity_issue(p_competition uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(
 WITH mirrors AS (
 SELECT 'Kyorugi' discipline,f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id athlete_id
 FROM public.kyorugi_final_results f LEFT JOIN public.kyorugi_registrations r ON r.id=f.registration_id AND r.competition_id=f.competition_id AND r.registrant_type='individual' AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
 LEFT JOIN public.athletes a ON a.id=r.athlete_id WHERE f.competition_id=p_competition
 UNION ALL
 SELECT 'Poomsae',f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id
 FROM public.poomsae_final_results f LEFT JOIN public.poomsae_registrations r ON r.id=f.registration_id AND r.competition_id=f.competition_id AND r.registrant_type='individual' AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
 LEFT JOIN public.athletes a ON a.license_no=nullif(btrim(r.athlete_license),'') WHERE f.competition_id=p_competition
 UNION ALL
 SELECT 'Casse',f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id
 FROM public.casse_final_results f LEFT JOIN public.casse_registrations r ON r.id=f.registration_id AND r.competition_id=f.competition_id AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
 LEFT JOIN public.athletes a ON a.license_no=nullif(btrim(r.athlete_license),'') WHERE f.competition_id=p_competition
 ), generic AS (
 SELECT f.event_type discipline,f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,f.athlete_id FROM public.competition_final_results f WHERE f.competition_id=p_competition AND f.event_type IN(SELECT discipline FROM mirrors)
 ), mismatch AS ((SELECT * FROM mirrors EXCEPT ALL SELECT * FROM generic) UNION ALL (SELECT * FROM generic EXCEPT ALL SELECT * FROM mirrors))
 SELECT 1 FROM mismatch
 ) THEN RETURN 'specialist_identity_mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition) THEN RETURN 'no_signed_results'; END IF;
 IF EXISTS(SELECT 1 FROM public.competition_final_results f WHERE f.competition_id=p_competition AND (
 f.athlete_id IS NULL OR f.final_rank<1 OR f.event_type NOT IN ('Kyorugi','Poomsae','Casse') OR f.medal IS DISTINCT FROM CASE f.final_rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver' WHEN 3 THEN 'bronze' ELSE NULL END
 OR (SELECT count(*) FROM public.competition_athlete_registrations r JOIN public.athletes a ON a.id=r.athlete_id WHERE r.competition_id=p_competition AND a.user_id=f.athlete_id AND r.discipline=lower(f.event_type) AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.athlete_club IS NOT DISTINCT FROM f.athlete_club)<>1
 OR (SELECT count(*) FROM public.competition_categories c WHERE c.competition_id=p_competition AND c.name=f.category_name AND c.comp_type=f.event_type)<>1
 )) OR EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition GROUP BY athlete_id,event_type,category_name HAVING count(*)>1) OR EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition AND final_rank IN(1,2) GROUP BY event_type,category_name,final_rank HAVING count(*)>1) THEN RETURN 'ambiguous_standings'; END IF;
 RETURN NULL;
END $$;
CREATE FUNCTION public.phase387_source_hash(p_competition uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE hash text;
BEGIN
 hash:=encode(sha256(convert_to(jsonb_build_object('signed',public.phase383_standings_hash(p_competition),'kyorugi', (SELECT jsonb_agg(to_jsonb(k) ORDER BY k.id) FROM public.kyorugi_final_results k WHERE competition_id=p_competition),'categories',(SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM public.competition_categories c WHERE competition_id=p_competition))::text,'UTF8')),'hex');
 RETURN hash;
END $$;
-- Exact row-by-row reconciliation; no guessing a missing profile/license or source ID.
CREATE FUNCTION public.phase387_history_issue(p_competition uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE problem text;
BEGIN
 problem:=public.phase387_identity_issue(p_competition);
 IF problem IS NOT NULL THEN RETURN problem; END IF;
 IF EXISTS(
 WITH expected AS (
 SELECT f.id, f.event_type discipline, f.athlete_id, 'profile:'||f.athlete_id ranking_key,f.athlete_name,f.athlete_club,
 f.category_name,c.category_difficulty,f.final_rank,f.medal,
 CASE f.final_rank WHEN 1 THEN 100 WHEN 2 THEN 70 WHEN 3 THEN 50 WHEN 4 THEN 35 ELSE CASE WHEN f.final_rank<=8 THEN 20 WHEN f.final_rank<=16 THEN 10 ELSE 5 END END base_points,
 CASE c.category_difficulty WHEN 'local' THEN 0.5 WHEN 'standard' THEN 1 WHEN 'regional' THEN 1.25 WHEN 'national' THEN 1.5 WHEN 'international' THEN 2 ELSE NULL END difficulty_multiplier,
 f.ranking_points_awarded computed_points
 FROM public.competition_final_results f JOIN public.competition_categories c ON c.competition_id=f.competition_id AND c.name=f.category_name AND c.comp_type=f.event_type
 WHERE f.competition_id=p_competition
 ), actual AS (
 SELECT h.source_result_id,h.discipline,h.athlete_id,h.ranking_key,h.athlete_name,h.athlete_club,h.category_name,h.category_difficulty,h.final_rank,h.medal,h.base_points,h.difficulty_multiplier,h.computed_points
 FROM public.federation_ranking_points_history h WHERE h.competition_id=p_competition
 ), mismatch AS ((SELECT * FROM expected EXCEPT ALL SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected))
 SELECT 1 FROM mismatch UNION ALL SELECT 1 FROM expected WHERE difficulty_multiplier IS NULL OR computed_points<>round(base_points*difficulty_multiplier)
 ) THEN RETURN 'history_source_mismatch'; END IF;
 RETURN NULL;
END $$;
-- Pure projection from verified ledger, no reference to a mutable athlete name as identity.
CREATE FUNCTION public.phase387_expected_rankings() RETURNS TABLE(
 ranking_key text, athlete_id uuid, athlete_name text, athlete_club text,total_points bigint,kyorugi_points bigint,poomsae_points bigint,casse_points bigint,
 gold_medals bigint,silver_medals bigint,bronze_medals bigint,competitions_count bigint,last_competition_id uuid,rank_position bigint
) LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 WITH totals AS (
 SELECT h.ranking_key,h.athlete_id,(array_agg(h.athlete_name ORDER BY h.snapshot_at DESC,h.id DESC))[1] athlete_name,(array_agg(h.athlete_club ORDER BY h.snapshot_at DESC,h.id DESC))[1] athlete_club,
 sum(h.computed_points) total_points,coalesce(sum(h.computed_points) FILTER(WHERE h.discipline='Kyorugi'),0) kyorugi_points,coalesce(sum(h.computed_points) FILTER(WHERE h.discipline='Poomsae'),0) poomsae_points,coalesce(sum(h.computed_points) FILTER(WHERE h.discipline='Casse'),0) casse_points,
 count(*) FILTER(WHERE h.medal='gold') gold_medals,count(*) FILTER(WHERE h.medal='silver') silver_medals,count(*) FILTER(WHERE h.medal='bronze') bronze_medals,count(DISTINCT h.competition_id) competitions_count,(array_agg(h.competition_id ORDER BY h.snapshot_at DESC,h.id DESC))[1] last_competition_id
 FROM public.federation_ranking_points_history h GROUP BY h.ranking_key,h.athlete_id
 ) SELECT t.*,row_number() OVER(ORDER BY t.total_points DESC,t.gold_medals DESC,t.silver_medals DESC,t.bronze_medals DESC,t.ranking_key) FROM totals t
$$;
-- Seal ledger awards after receipt (phase386 writes rank_after before its receipt).
CREATE FUNCTION public.phase387_history_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN
  IF EXISTS(SELECT 1 FROM public.phase386_ranking_receipts WHERE competition_id=OLD.competition_id) THEN RAISE EXCEPTION 'Rank history sealed' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP<>'DELETE' THEN
  IF EXISTS(SELECT 1 FROM public.phase386_ranking_receipts WHERE competition_id=NEW.competition_id) THEN RAISE EXCEPTION 'Rank history sealed' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER phase387_history_guard BEFORE INSERT OR UPDATE OR DELETE ON public.federation_ranking_points_history FOR EACH ROW EXECUTE FUNCTION public.phase387_history_guard();
CREATE FUNCTION public.phase387_reconcile(p_competition uuid,p_kind text,p_operation text,p_request uuid DEFAULT NULL,p_digest text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.competitions; w public.competition_workflow_states; r public.phase387_ranking_reviews; signed_hash text; digest text; issue text; cid uuid; differences integer; n integer; ranked integer; stamp timestamptz; receipt_result jsonb; global_hash text;
BEGIN
 IF NOT public.phase383_federal() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('adopt','repair') OR p_operation IS NULL OR p_operation NOT IN ('preview','propose','approve') OR (p_operation='preview' AND (p_request IS NOT NULL OR p_digest IS NOT NULL)) OR (p_operation<>'preview' AND (p_request IS NULL OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$')) THEN RAISE EXCEPTION 'Invalid review request' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(365,61);
 SELECT * INTO c FROM public.competitions WHERE id=p_competition FOR UPDATE;
 SELECT * INTO w FROM public.competition_workflow_states WHERE competition_id=p_competition FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Competition workflow unavailable' USING ERRCODE='40001'; END IF;
 -- Freeze global projection and identity mappings during inspection/approval.
 LOCK TABLE public.federation_ranking_points_history,public.athlete_federal_rankings IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE public.athletes IN SHARE MODE;
 IF p_operation<>'preview' THEN
  SELECT * INTO r FROM public.phase387_ranking_reviews WHERE id=p_request FOR UPDATE;
  IF FOUND THEN
   IF r.competition_id<>p_competition OR r.kind<>p_kind OR r.digest<>p_digest THEN RAISE EXCEPTION 'Request scope mismatch' USING ERRCODE='40001'; END IF;
   IF p_operation='propose' AND r.proposed_by=auth.uid() THEN RETURN jsonb_build_object('status',r.status,'request_id',r.id,'digest',r.digest,'replayed',true); END IF;
   IF p_operation='approve' AND r.status='approved' AND r.approved_by=auth.uid() THEN RETURN jsonb_build_object('status','approved','request_id',r.id,'digest',r.digest,'replayed',true); END IF;
   IF p_operation='propose' OR r.status<>'pending' OR r.proposed_by=auth.uid() THEN RAISE EXCEPTION 'Independent reviewer required' USING ERRCODE='42501'; END IF;
  ELSIF p_operation='approve' THEN RAISE EXCEPTION 'Proposal not found' USING ERRCODE='40001'; END IF;
 END IF;
 IF w.phase NOT IN ('published','archived') OR w.results_published IS NOT TRUE OR NOT public.phase383_publication_ready(p_competition) OR EXISTS(SELECT 1 FROM public.competition_protests WHERE competition_id=p_competition AND (phase384_correction_pending IS TRUE OR status NOT IN ('resolved','rejected','withdrawn'))) THEN issue:='unsigned_or_disputed'; END IF;
 signed_hash:=public.phase387_source_hash(p_competition);
 IF issue IS NULL THEN issue:=public.phase387_history_issue(p_competition); END IF;
 IF issue IS NULL AND (EXISTS(SELECT 1 FROM public.federation_ranking_points_history WHERE athlete_id IS NULL OR ranking_key IS DISTINCT FROM 'profile:'||athlete_id OR source_result_id IS NULL OR competition_id IS NULL OR discipline IS NULL OR discipline NOT IN ('Kyorugi','Poomsae','Casse') OR computed_points<0) OR EXISTS(SELECT 1 FROM public.athlete_federal_rankings WHERE athlete_id IS NULL OR ranking_key IS DISTINCT FROM 'profile:'||athlete_id)) THEN issue:='unverified_global_identity'; END IF;
 SELECT count(*) INTO n FROM public.federation_ranking_points_history WHERE competition_id=p_competition;
 WITH expected AS (SELECT * FROM public.phase387_expected_rankings()), actual AS (
 SELECT ranking_key,athlete_id,athlete_name,athlete_club,total_points,kyorugi_points,poomsae_points,casse_points,gold_medals,silver_medals,bronze_medals,competitions_count,last_competition_id,rank_position FROM public.athlete_federal_rankings
 ), mismatch AS ((SELECT * FROM expected EXCEPT ALL SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected))
 SELECT count(*) INTO differences FROM mismatch;
 IF p_kind='adopt' THEN
  IF issue IS NULL AND EXISTS(SELECT 1 FROM public.phase386_ranking_receipts WHERE competition_id=p_competition) THEN issue:='already_certified'; END IF;
  IF issue IS NULL AND differences<>0 THEN issue:='aggregate_drift'; END IF;
 ELSE
  IF issue IS NULL AND NOT EXISTS(SELECT 1 FROM public.phase386_ranking_receipts WHERE competition_id=p_competition AND snapshot_hash=signed_hash) THEN issue:='receipt_missing_or_changed'; END IF;
  IF issue IS NULL AND EXISTS(SELECT 1 FROM public.federation_ranking_points_history h WHERE NOT EXISTS(SELECT 1 FROM public.phase386_ranking_receipts x WHERE x.competition_id=h.competition_id)) THEN issue:='unverified_global_history'; END IF;
  IF issue IS NULL AND EXISTS(SELECT 1 FROM public.athlete_federal_rankings a WHERE NOT EXISTS(SELECT 1 FROM public.federation_ranking_points_history h WHERE h.ranking_key=a.ranking_key)) THEN issue:='orphan_aggregate'; END IF;
  IF issue IS NULL THEN
   FOR cid IN SELECT competition_id FROM public.phase386_ranking_receipts ORDER BY competition_id LOOP
    PERFORM 1 FROM public.competitions WHERE id=cid FOR UPDATE;
    IF NOT EXISTS(SELECT 1 FROM public.phase386_ranking_receipts x JOIN public.competition_workflow_states y ON y.competition_id=x.competition_id WHERE x.competition_id=cid AND x.snapshot_hash=public.phase387_source_hash(cid) AND y.results_published IS TRUE AND y.federal_ranking_snapshotted IS TRUE AND y.federal_ranking_snapshotted_at=x.created_at AND y.phase IN ('published','archived')) OR NOT public.phase383_publication_ready(cid) OR public.phase387_history_issue(cid) IS NOT NULL THEN issue:='verified_source_changed'; EXIT; END IF;
   END LOOP;
  END IF;
  IF issue IS NULL AND differences=0 THEN issue:='no_aggregate_drift'; END IF;
 END IF;
 global_hash:=encode(sha256(convert_to(jsonb_build_object('history',(SELECT jsonb_agg(to_jsonb(h) ORDER BY h.id) FROM public.federation_ranking_points_history h),'aggregate',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM public.athlete_federal_rankings a),'receipts',(SELECT jsonb_agg(to_jsonb(x) ORDER BY x.competition_id) FROM public.phase386_ranking_receipts x))::text,'UTF8')),'hex');
 digest:=encode(sha256(convert_to(jsonb_build_object('competition',p_competition,'kind',p_kind,'source',signed_hash,'global',global_hash,'workflow',to_jsonb(w))::text,'UTF8')),'hex');
 IF p_operation='preview' THEN RETURN jsonb_build_object('status',CASE WHEN issue IS NULL THEN 'eligible' ELSE 'blocked' END,'issue',issue,'digest',digest,'history_rows',n,'aggregate_differences',differences); END IF;
 IF issue IS NOT NULL OR p_digest IS DISTINCT FROM digest THEN RAISE EXCEPTION 'Reconciliation stale or blocked' USING ERRCODE='40001'; END IF;
 IF p_operation='propose' THEN
  INSERT INTO public.phase387_ranking_reviews(id,competition_id,kind,digest,proposed_by) VALUES(p_request,p_competition,p_kind,digest,auth.uid());
  RETURN jsonb_build_object('status','pending','request_id',p_request,'digest',digest,'replayed',false);
 END IF;
 -- Proposer remains active and federal; approval cannot be granted to oneself.
 IF NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=r.proposed_by AND u.is_active IS TRUE AND (u.is_super_admin IS TRUE OR (u.role::text='federation' AND u.is_independent_organizer IS NOT TRUE))) THEN RAISE EXCEPTION 'Proposer no longer authorized' USING ERRCODE='42501'; END IF;
 stamp:=clock_timestamp();
 IF p_kind='adopt' THEN
  SELECT count(*) INTO ranked FROM public.athlete_federal_rankings;
  receipt_result:=jsonb_build_object('status','applied','competition_id',p_competition,'competition_name',c.name,'rows_snapshotted',n,'athletes_ranked',ranked,'computed_at',stamp,'skipped',false,'adopted',true,'top_rankings',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.rank) FROM (SELECT rank_position rank,athlete_name athlete,athlete_club club,total_points points,gold_medals gold,silver_medals silver,bronze_medals bronze FROM public.athlete_federal_rankings ORDER BY rank_position LIMIT 5)t),'[]'::jsonb));
  INSERT INTO public.phase386_ranking_receipts(competition_id,actor_id,snapshot_hash,result,created_at) VALUES(p_competition,auth.uid(),signed_hash,receipt_result,stamp);
  UPDATE public.competition_workflow_states SET federal_ranking_snapshotted=true,federal_ranking_snapshotted_at=stamp WHERE competition_id=p_competition;
 ELSE
  INSERT INTO public.athlete_federal_rankings(ranking_key,athlete_id,athlete_name,athlete_club,total_points,kyorugi_points,poomsae_points,casse_points,gold_medals,silver_medals,bronze_medals,competitions_count,rank_position,rank_delta,last_competition_id,last_updated_at)
  SELECT e.ranking_key,e.athlete_id,e.athlete_name,e.athlete_club,e.total_points,e.kyorugi_points,e.poomsae_points,e.casse_points,e.gold_medals,e.silver_medals,e.bronze_medals,e.competitions_count,e.rank_position,coalesce(a.rank_position-e.rank_position,0),e.last_competition_id,stamp FROM public.phase387_expected_rankings() e LEFT JOIN public.athlete_federal_rankings a ON a.ranking_key=e.ranking_key
  ON CONFLICT(ranking_key) DO UPDATE SET athlete_name=excluded.athlete_name,athlete_club=excluded.athlete_club,total_points=excluded.total_points,kyorugi_points=excluded.kyorugi_points,poomsae_points=excluded.poomsae_points,casse_points=excluded.casse_points,gold_medals=excluded.gold_medals,silver_medals=excluded.silver_medals,bronze_medals=excluded.bronze_medals,competitions_count=excluded.competitions_count,rank_position=excluded.rank_position,rank_delta=excluded.rank_delta,last_competition_id=excluded.last_competition_id,last_updated_at=excluded.last_updated_at;
 END IF;
 UPDATE public.phase387_ranking_reviews SET status='approved',approved_by=auth.uid(),approved_at=stamp WHERE id=p_request;
 INSERT INTO public.competition_workflow_audit_log(competition_id,from_step,to_step,transitioned_by,transitioned_at,notes,metadata) VALUES(p_competition,'results','results',auth.uid(),stamp,'Réconciliation fédérale à double validation',jsonb_build_object('action','phase387_reconciliation','kind',p_kind,'request_id',p_request,'digest',digest,'proposed_by',r.proposed_by,'aggregate_differences',differences));
 RETURN jsonb_build_object('status','approved','request_id',p_request,'digest',digest,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.phase387_identity_issue(uuid),public.phase387_source_hash(uuid),public.phase387_history_issue(uuid),public.phase387_expected_rankings(),public.phase387_history_guard(),public.phase387_reconcile(uuid,text,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase387_reconcile(uuid,text,text,uuid,text) TO authenticated;
COMMIT;
