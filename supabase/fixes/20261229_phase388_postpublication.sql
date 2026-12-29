-- Phase 38.8 isolated candidate; no execution against a deployed database.
BEGIN;
CREATE TABLE public.phase388_postpublication_appeals(
 id uuid PRIMARY KEY, competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 result_id uuid NOT NULL REFERENCES public.competition_final_results(id) ON DELETE RESTRICT,
 submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 4000),
 status text NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','proposed','approved','rejected','withdrawn')),
 proposed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT, decision_reason text, digest text,
 approved_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(proposed_by IS NULL OR proposed_by<>submitted_by),
 CHECK(approved_by IS NULL OR (approved_by<>submitted_by AND approved_by<>proposed_by)),
 CHECK(status<>'approved' OR (proposed_by IS NOT NULL AND approved_by IS NOT NULL AND digest IS NOT NULL))
);
CREATE UNIQUE INDEX phase388_one_open_appeal ON public.phase388_postpublication_appeals(result_id) WHERE status IN ('submitted','proposed');
CREATE TABLE public.phase388_counter_entries(
 result_id uuid PRIMARY KEY REFERENCES public.competition_final_results(id) ON DELETE RESTRICT,
 competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 appeal_id uuid NOT NULL REFERENCES public.phase388_postpublication_appeals(id) ON DELETE RESTRICT,
 original_rank integer NOT NULL CHECK(original_rank IN (1,2)), corrected_rank integer NOT NULL CHECK(corrected_rank IN (1,2) AND corrected_rank<>original_rank),
 original_points integer NOT NULL CHECK(original_points>=0), corrected_points integer NOT NULL CHECK(corrected_points>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.phase388_collective_reviews(
 id uuid PRIMARY KEY, competition_id uuid NOT NULL UNIQUE REFERENCES public.competitions(id) ON DELETE RESTRICT,
 digest text NOT NULL CHECK(length(digest)=64), source_hash text NOT NULL CHECK(length(source_hash)=64), roster jsonb NOT NULL, proposed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 approved_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_at timestamptz, CHECK((approved_by IS NULL AND approved_at IS NULL) OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND approved_by<>proposed_by))
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['phase388_postpublication_appeals','phase388_counter_entries','phase388_collective_reviews'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
 END LOOP;
END $$;
-- The history of the original award stays immutable; only the authoritative projection is versioned.
CREATE VIEW public.phase388_effective_history AS
 SELECT h.id,h.competition_id,h.competition_name,h.competition_date,h.discipline,h.source_result_id,h.ranking_key,h.athlete_id,h.athlete_name,h.athlete_club,h.category_name,h.category_difficulty,
 coalesce(x.corrected_rank,h.final_rank) final_rank,CASE x.corrected_rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver' ELSE h.medal END medal,
 CASE x.corrected_rank WHEN 1 THEN 100 WHEN 2 THEN 70 ELSE h.base_points END base_points,h.difficulty_multiplier,coalesce(x.corrected_points,h.computed_points) computed_points,
 h.cumulative_points,h.rank_before,h.rank_after,h.rank_delta,h.snapshot_at,h.created_at
 FROM public.federation_ranking_points_history h LEFT JOIN public.phase388_counter_entries x ON x.result_id=h.source_result_id AND x.competition_id=h.competition_id;
REVOKE ALL ON public.phase388_effective_history FROM PUBLIC,anon,authenticated,service_role;
-- Exact existing projection, using the versioned contribution ledger.
CREATE OR REPLACE FUNCTION public.phase387_expected_rankings() RETURNS TABLE(
 ranking_key text, athlete_id uuid, athlete_name text, athlete_club text,total_points bigint,kyorugi_points bigint,poomsae_points bigint,casse_points bigint,
 gold_medals bigint,silver_medals bigint,bronze_medals bigint,competitions_count bigint,last_competition_id uuid,rank_position bigint
) LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 WITH totals AS (
 SELECT h.ranking_key,h.athlete_id,(array_agg(h.athlete_name ORDER BY h.snapshot_at DESC,h.id DESC))[1] athlete_name,(array_agg(h.athlete_club ORDER BY h.snapshot_at DESC,h.id DESC))[1] athlete_club,
 sum(h.computed_points) total_points,coalesce(sum(h.computed_points) FILTER(WHERE h.discipline='Kyorugi'),0) kyorugi_points,coalesce(sum(h.computed_points) FILTER(WHERE h.discipline='Poomsae'),0) poomsae_points,coalesce(sum(h.computed_points) FILTER(WHERE h.discipline='Casse'),0) casse_points,
 count(*) FILTER(WHERE h.medal='gold') gold_medals,count(*) FILTER(WHERE h.medal='silver') silver_medals,count(*) FILTER(WHERE h.medal='bronze') bronze_medals,count(DISTINCT h.competition_id) competitions_count,(array_agg(h.competition_id ORDER BY h.snapshot_at DESC,h.id DESC))[1] last_competition_id
 FROM public.phase388_effective_history h GROUP BY h.ranking_key,h.athlete_id
 ) SELECT t.*,row_number() OVER(ORDER BY t.total_points DESC,t.gold_medals DESC,t.silver_medals DESC,t.bronze_medals DESC,t.ranking_key) FROM totals t
$$;
CREATE OR REPLACE FUNCTION public.phase387_identity_issue(p_competition uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.poomsae_final_results WHERE competition_id=p_competition AND registrant_type IN ('pair','team')) AND NOT EXISTS(SELECT 1 FROM public.phase388_collective_reviews WHERE competition_id=p_competition AND approved_by IS NOT NULL AND source_hash=public.phase383_standings_hash(p_competition)) THEN RETURN 'collective_unverified'; END IF;
 IF EXISTS(
 WITH mirrors AS (
 SELECT 'Kyorugi' discipline,f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id athlete_id
 FROM public.kyorugi_final_results f LEFT JOIN public.kyorugi_registrations r ON r.id=f.registration_id AND r.competition_id=f.competition_id AND r.registrant_type='individual' AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
 LEFT JOIN public.athletes a ON a.id=r.athlete_id WHERE f.competition_id=p_competition
 UNION ALL
 SELECT 'Poomsae',f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id
 FROM public.poomsae_final_results f LEFT JOIN public.poomsae_registrations r ON r.id=f.registration_id AND r.competition_id=f.competition_id AND r.registrant_type='individual' AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
 LEFT JOIN public.athletes a ON a.license_no=nullif(btrim(r.athlete_license),'') WHERE f.competition_id=p_competition AND f.registrant_type='individual'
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
 f.athlete_id IS NULL OR f.final_rank<1 OR f.event_type NOT IN ('Kyorugi','Poomsae','Casse') OR f.medal IS DISTINCT FROM (CASE f.final_rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver' WHEN 3 THEN 'bronze' ELSE NULL END)
 OR (SELECT count(*) FROM public.competition_athlete_registrations r JOIN public.athletes a ON a.id=r.athlete_id WHERE r.competition_id=p_competition AND a.user_id=f.athlete_id AND r.discipline=lower(f.event_type) AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.athlete_club IS NOT DISTINCT FROM f.athlete_club)<>1
 OR (SELECT count(*) FROM public.competition_categories c WHERE c.competition_id=p_competition AND c.name=f.category_name AND c.comp_type=f.event_type)<>1
 )) OR EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition GROUP BY athlete_id,event_type,category_name HAVING count(*)>1) OR EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition AND final_rank IN(1,2) GROUP BY event_type,category_name,final_rank HAVING count(*)>1) THEN RETURN 'ambiguous_standings'; END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION public.phase386_rank(p_competition uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE comp public.competitions; w public.competition_workflow_states; receipt public.phase386_ranking_receipts; hash text; result jsonb; rows_count integer; ranked integer; at_time timestamptz:=clock_timestamp();
BEGIN
 IF NOT public.phase383_federal() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(365,61);
 SELECT * INTO comp FROM public.competitions WHERE id=p_competition FOR UPDATE;
 at_time:=clock_timestamp();
 SELECT * INTO w FROM public.competition_workflow_states WHERE competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR w.phase NOT IN ('published','archived') OR w.results_published IS NOT TRUE OR NOT public.phase383_publication_ready(p_competition) OR EXISTS(SELECT 1 FROM public.competition_protests WHERE competition_id=p_competition AND (phase384_correction_pending IS TRUE OR status NOT IN ('resolved','rejected','withdrawn'))) THEN RAISE EXCEPTION 'Official standings not ready' USING ERRCODE='40001'; END IF;
 hash:=encode(sha256(convert_to(jsonb_build_object('signed',public.phase383_standings_hash(p_competition),'kyorugi', (SELECT jsonb_agg(to_jsonb(k) ORDER BY k.id) FROM public.kyorugi_final_results k WHERE competition_id=p_competition),'categories',(SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM public.competition_categories c WHERE competition_id=p_competition))::text,'UTF8')),'hex');
 SELECT * INTO receipt FROM public.phase386_ranking_receipts WHERE competition_id=p_competition;
 IF FOUND THEN
  IF receipt.snapshot_hash IS DISTINCT FROM hash OR w.federal_ranking_snapshotted IS NOT TRUE THEN RAISE EXCEPTION 'Snapshot changed' USING ERRCODE='40001'; END IF;
  RETURN receipt.result||jsonb_build_object('skipped',true,'snapshotted_at',receipt.created_at,'top_rankings',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.rank) FROM (SELECT rank_position rank,athlete_name athlete,athlete_club club,total_points points,gold_medals gold,silver_medals silver,bronze_medals bronze FROM public.athlete_federal_rankings ORDER BY rank_position LIMIT 5)t),'[]'::jsonb));
 END IF;
 IF EXISTS(SELECT 1 FROM public.poomsae_final_results WHERE competition_id=p_competition AND registrant_type IN ('pair','team')) AND NOT EXISTS(SELECT 1 FROM public.phase388_collective_reviews WHERE competition_id=p_competition AND approved_by IS NOT NULL AND source_hash=public.phase383_standings_hash(p_competition)) THEN RAISE EXCEPTION 'Collective standings require separate certification' USING ERRCODE='40001'; END IF;
 IF w.phase<>'published' OR w.federal_ranking_snapshotted OR EXISTS(SELECT 1 FROM public.federation_ranking_points_history h WHERE NOT EXISTS(SELECT 1 FROM public.phase386_ranking_receipts r WHERE r.competition_id=h.competition_id) OR h.ranking_key IS NULL OR h.source_result_id IS NULL OR h.athlete_id IS NULL) OR EXISTS(SELECT 1 FROM public.athlete_federal_rankings a WHERE NOT EXISTS(SELECT 1 FROM public.federation_ranking_points_history h WHERE h.ranking_key=a.ranking_key)) THEN RAISE EXCEPTION 'Legacy ranking requires reconciliation' USING ERRCODE='40001'; END IF;
 -- If specialist results coexist, require exact individual mirrors, never name-only joins.
 -- No automatic ranking of teams, pairs, isolated specialist results or unlinked licenses.
 IF EXISTS(
 WITH mirrors AS (
 SELECT 'Kyorugi' discipline,f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id athlete_id
 FROM public.kyorugi_final_results f LEFT JOIN public.kyorugi_registrations r ON r.id=f.registration_id AND r.competition_id=f.competition_id AND r.registrant_type='individual' AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
 LEFT JOIN public.athletes a ON a.id=r.athlete_id WHERE f.competition_id=p_competition
 UNION ALL
 SELECT 'Poomsae',f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id
 FROM public.poomsae_final_results f LEFT JOIN public.poomsae_registrations r ON r.id=f.registration_id AND r.competition_id=f.competition_id AND r.registrant_type='individual' AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
 LEFT JOIN public.athletes a ON a.license_no=nullif(btrim(r.athlete_license),'') WHERE f.competition_id=p_competition AND f.registrant_type='individual'
 UNION ALL
 SELECT 'Casse',f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id
 FROM public.casse_final_results f LEFT JOIN public.casse_registrations r ON r.id=f.registration_id AND r.competition_id=f.competition_id AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
 LEFT JOIN public.athletes a ON a.license_no=nullif(btrim(r.athlete_license),'') WHERE f.competition_id=p_competition
 ), generic AS (
 SELECT f.event_type discipline,f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,f.athlete_id FROM public.competition_final_results f WHERE f.competition_id=p_competition AND f.event_type IN(SELECT discipline FROM mirrors)
 ), mismatch AS ((SELECT * FROM mirrors EXCEPT ALL SELECT * FROM generic) UNION ALL (SELECT * FROM generic EXCEPT ALL SELECT * FROM mirrors))
 SELECT 1 FROM mismatch
 ) THEN RAISE EXCEPTION 'Specialist standings require identity reconciliation' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition) THEN RAISE EXCEPTION 'No eligible standings' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.competition_final_results f WHERE f.competition_id=p_competition AND (
 f.athlete_id IS NULL OR f.final_rank<1 OR f.event_type NOT IN ('Kyorugi','Poomsae','Casse') OR f.medal IS DISTINCT FROM (CASE f.final_rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver' WHEN 3 THEN 'bronze' ELSE NULL END)
 OR (SELECT count(*) FROM public.competition_athlete_registrations r JOIN public.athletes a ON a.id=r.athlete_id WHERE r.competition_id=p_competition AND a.user_id=f.athlete_id AND r.discipline=lower(f.event_type) AND r.registration_status='approved' AND r.athlete_name=f.athlete_name AND r.athlete_club IS NOT DISTINCT FROM f.athlete_club)<>1
 OR (SELECT count(*) FROM public.competition_categories c WHERE c.competition_id=p_competition AND c.name=f.category_name AND c.comp_type=f.event_type)<>1
 )) OR EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition GROUP BY athlete_id,event_type,category_name HAVING count(*)>1) OR EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition AND final_rank IN(1,2) GROUP BY event_type,category_name,final_rank HAVING count(*)>1) THEN RAISE EXCEPTION 'Ambiguous or ineligible standings' USING ERRCODE='22023'; END IF;
 WITH points AS (
 SELECT f.*,c.category_difficulty AS difficulty,
 CASE f.final_rank WHEN 1 THEN 100 WHEN 2 THEN 70 WHEN 3 THEN 50 WHEN 4 THEN 35 ELSE CASE WHEN f.final_rank<=8 THEN 20 WHEN f.final_rank<=16 THEN 10 ELSE 5 END END AS base,
 CASE c.category_difficulty WHEN 'local' THEN 0.5 WHEN 'standard' THEN 1 WHEN 'regional' THEN 1.25 WHEN 'national' THEN 1.5 WHEN 'international' THEN 2 ELSE NULL END AS multiplier
 FROM public.competition_final_results f JOIN public.competition_categories c ON c.competition_id=f.competition_id AND c.name=f.category_name AND c.comp_type=f.event_type WHERE f.competition_id=p_competition
 ), eligible AS (
 SELECT p.*,round(base*multiplier)::integer AS computed FROM points p
 )
 INSERT INTO public.federation_ranking_points_history(competition_id,competition_name,competition_date,discipline,source_result_id,ranking_key,athlete_id,athlete_name,athlete_club,category_name,category_difficulty,final_rank,medal,base_points,difficulty_multiplier,computed_points,cumulative_points,rank_before,snapshot_at)
 SELECT p_competition,comp.name,nullif(btrim(comp.date_start::text),'')::date,e.event_type,e.id,'profile:'||e.athlete_id,e.athlete_id,e.athlete_name,e.athlete_club,e.category_name,e.difficulty,e.final_rank,e.medal,e.base,e.multiplier,e.computed,
 coalesce((SELECT sum(h.computed_points) FROM public.phase388_effective_history h WHERE h.athlete_id=e.athlete_id),0)+sum(e.computed) OVER(PARTITION BY e.athlete_id ORDER BY e.id),a.rank_position,at_time
 FROM eligible e LEFT JOIN public.athlete_federal_rankings a ON a.ranking_key='profile:'||e.athlete_id WHERE e.computed=e.ranking_points_awarded;
 GET DIAGNOSTICS rows_count=ROW_COUNT;
 IF rows_count<>(SELECT count(*) FROM public.competition_final_results WHERE competition_id=p_competition) THEN RAISE EXCEPTION 'Signed points differ from historical rules' USING ERRCODE='22023'; END IF;
 WITH totals AS (
 SELECT ranking_key,athlete_id,(array_agg(athlete_name ORDER BY snapshot_at DESC,id DESC))[1] athlete_name,(array_agg(athlete_club ORDER BY snapshot_at DESC,id DESC))[1] athlete_club,
 sum(computed_points) total,coalesce(sum(computed_points) FILTER(WHERE discipline='Kyorugi'),0) ky,coalesce(sum(computed_points) FILTER(WHERE discipline='Poomsae'),0) po,coalesce(sum(computed_points) FILTER(WHERE discipline='Casse'),0) ca,
 count(*) FILTER(WHERE medal='gold') gold,count(*) FILTER(WHERE medal='silver') silver,count(*) FILTER(WHERE medal='bronze') bronze,count(DISTINCT competition_id) competitions,(array_agg(competition_id ORDER BY snapshot_at DESC,id DESC))[1] last_comp
 FROM public.phase388_effective_history GROUP BY ranking_key,athlete_id
 ), ranks AS (SELECT t.*,row_number() OVER(ORDER BY total DESC,gold DESC,silver DESC,bronze DESC,ranking_key) pos FROM totals t)
 INSERT INTO public.athlete_federal_rankings(ranking_key,athlete_id,athlete_name,athlete_club,total_points,kyorugi_points,poomsae_points,casse_points,gold_medals,silver_medals,bronze_medals,competitions_count,rank_position,rank_delta,last_competition_id,last_updated_at)
 SELECT r.ranking_key,r.athlete_id,r.athlete_name,r.athlete_club,r.total,r.ky,r.po,r.ca,r.gold,r.silver,r.bronze,r.competitions,r.pos,coalesce(a.rank_position-r.pos,0),r.last_comp,at_time FROM ranks r LEFT JOIN public.athlete_federal_rankings a ON a.ranking_key=r.ranking_key
 ON CONFLICT(ranking_key) DO UPDATE SET athlete_name=excluded.athlete_name,athlete_club=excluded.athlete_club,total_points=excluded.total_points,kyorugi_points=excluded.kyorugi_points,poomsae_points=excluded.poomsae_points,casse_points=excluded.casse_points,gold_medals=excluded.gold_medals,silver_medals=excluded.silver_medals,bronze_medals=excluded.bronze_medals,competitions_count=excluded.competitions_count,rank_position=excluded.rank_position,rank_delta=excluded.rank_delta,last_competition_id=excluded.last_competition_id,last_updated_at=excluded.last_updated_at;
 GET DIAGNOSTICS ranked=ROW_COUNT;
 UPDATE public.federation_ranking_points_history h SET rank_after=a.rank_position,rank_delta=coalesce(h.rank_before-a.rank_position,0) FROM public.athlete_federal_rankings a WHERE h.competition_id=p_competition AND a.ranking_key=h.ranking_key;
 result:=jsonb_build_object('status','applied','competition_id',p_competition,'competition_name',comp.name,'rows_snapshotted',rows_count,'athletes_ranked',ranked,'computed_at',at_time,'skipped',false,'top_rankings',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.rank) FROM (SELECT rank_position rank,athlete_name athlete,athlete_club club,total_points points,gold_medals gold,silver_medals silver,bronze_medals bronze FROM public.athlete_federal_rankings ORDER BY rank_position LIMIT 5)t),'[]'::jsonb));
 INSERT INTO public.phase386_ranking_receipts(competition_id,actor_id,snapshot_hash,result,created_at) VALUES(p_competition,auth.uid(),hash,result,at_time);
 INSERT INTO public.competition_workflow_audit_log(competition_id,from_step,to_step,transitioned_by,transitioned_at,notes,metadata) VALUES(p_competition,'scoring','results',auth.uid(),at_time,'Classement fédéral transactionnel',jsonb_build_object('action','compute_federal_rankings','rows_snapshotted',rows_count,'athletes_ranked',ranked,'source_hash',hash));
 UPDATE public.competition_workflow_states SET federal_ranking_snapshotted=true,federal_ranking_snapshotted_at=at_time WHERE competition_id=p_competition;
 RETURN result;
END $$;

-- Exact deterministic gold/silver reversal only, against an already certified result.
CREATE FUNCTION public.phase388_swap_candidate(p_competition uuid,p_result uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE f public.competition_final_results; other public.competition_final_results; h public.federation_ranking_points_history; k public.federation_ranking_points_history;
BEGIN
 SELECT * INTO f FROM public.competition_final_results WHERE id=p_result AND competition_id=p_competition;
 IF NOT FOUND OR f.final_rank NOT IN (1,2) THEN RAISE EXCEPTION 'Only an individual first/second rank can be rectified' USING ERRCODE='22023'; END IF;
 SELECT * INTO other FROM public.competition_final_results WHERE competition_id=p_competition AND event_type=f.event_type AND category_name=f.category_name AND final_rank=3-f.final_rank;
 IF NOT FOUND OR f.athlete_id IS NULL OR other.athlete_id IS NULL OR f.athlete_id=other.athlete_id THEN RAISE EXCEPTION 'Counterpart not established' USING ERRCODE='40001'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase388_counter_entries WHERE result_id IN(f.id,other.id)) THEN RAISE EXCEPTION 'Result already rectified' USING ERRCODE='40001'; END IF;
 SELECT * INTO h FROM public.federation_ranking_points_history WHERE competition_id=p_competition AND source_result_id=f.id AND discipline=f.event_type;
 SELECT * INTO k FROM public.federation_ranking_points_history WHERE competition_id=p_competition AND source_result_id=other.id AND discipline=other.event_type;
 IF h.id IS NULL OR k.id IS NULL OR h.difficulty_multiplier IS DISTINCT FROM k.difficulty_multiplier THEN RAISE EXCEPTION 'Certified contributions unavailable' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('a',f.id,'b',other.id,'a_rank',f.final_rank,'b_rank',other.final_rank,'a_points',h.computed_points,'b_points',k.computed_points,'a_user',f.athlete_id,'b_user',other.athlete_id,'source',public.phase387_source_hash(p_competition));
END $$;
-- All original receipts are verified before recalculating a global projection.
CREATE FUNCTION public.phase388_global_verified() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;
BEGIN
 IF EXISTS(SELECT 1 FROM public.federation_ranking_points_history h WHERE NOT EXISTS(SELECT 1 FROM public.phase386_ranking_receipts x WHERE x.competition_id=h.competition_id)) OR EXISTS(SELECT 1 FROM public.athlete_federal_rankings a WHERE NOT EXISTS(SELECT 1 FROM public.federation_ranking_points_history h WHERE h.ranking_key=a.ranking_key)) THEN RETURN false; END IF;
 FOR cid IN SELECT competition_id FROM public.phase386_ranking_receipts ORDER BY competition_id LOOP
  PERFORM 1 FROM public.competitions WHERE id=cid FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM public.phase386_ranking_receipts x JOIN public.competition_workflow_states y ON y.competition_id=x.competition_id WHERE x.competition_id=cid AND x.snapshot_hash=public.phase387_source_hash(cid) AND y.results_published IS TRUE AND y.federal_ranking_snapshotted IS TRUE AND y.federal_ranking_snapshotted_at=x.created_at AND y.phase IN ('published','archived')) OR NOT public.phase383_publication_ready(cid) OR public.phase387_history_issue(cid) IS NOT NULL THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $$;
CREATE FUNCTION public.phase388_refresh_projection(p_competition uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.athlete_federal_rankings(ranking_key,athlete_id,athlete_name,athlete_club,total_points,kyorugi_points,poomsae_points,casse_points,gold_medals,silver_medals,bronze_medals,competitions_count,rank_position,rank_delta,last_competition_id,last_updated_at)
 SELECT e.ranking_key,e.athlete_id,e.athlete_name,e.athlete_club,e.total_points,e.kyorugi_points,e.poomsae_points,e.casse_points,e.gold_medals,e.silver_medals,e.bronze_medals,e.competitions_count,e.rank_position,coalesce(a.rank_position-e.rank_position,0),e.last_competition_id,clock_timestamp() FROM public.phase387_expected_rankings() e LEFT JOIN public.athlete_federal_rankings a ON a.ranking_key=e.ranking_key
 ON CONFLICT(ranking_key) DO UPDATE SET athlete_name=excluded.athlete_name,athlete_club=excluded.athlete_club,total_points=excluded.total_points,kyorugi_points=excluded.kyorugi_points,poomsae_points=excluded.poomsae_points,casse_points=excluded.casse_points,gold_medals=excluded.gold_medals,silver_medals=excluded.silver_medals,bronze_medals=excluded.bronze_medals,competitions_count=excluded.competitions_count,rank_position=excluded.rank_position,rank_delta=excluded.rank_delta,last_competition_id=excluded.last_competition_id,last_updated_at=excluded.last_updated_at;
 IF EXISTS(SELECT 1 FROM public.phase388_effective_history WHERE competition_id=p_competition AND medal IS NOT NULL AND nullif(btrim(athlete_club),'') IS NULL) OR EXISTS(SELECT 1 FROM public.club_medal_leaderboard c WHERE c.competition_id=p_competition AND NOT EXISTS(SELECT 1 FROM public.phase388_effective_history h WHERE h.competition_id=p_competition AND h.medal IS NOT NULL AND h.athlete_club=c.club_name)) THEN RAISE EXCEPTION 'Club projection identity ambiguous' USING ERRCODE='40001'; END IF;
 -- Club projection retains the pre-existing medal-only points rules, no team-to-person duplication.
 INSERT INTO public.club_medal_leaderboard(competition_id,club_name,gold_medals,silver_medals,bronze_medals,total_medals,total_points,athletes_count,rank_position)
 SELECT p_competition,athlete_club,count(*) FILTER(WHERE medal='gold'),count(*) FILTER(WHERE medal='silver'),count(*) FILTER(WHERE medal='bronze'),count(*),sum(computed_points),count(DISTINCT athlete_id),
 row_number() OVER(ORDER BY count(*) FILTER(WHERE medal='gold') DESC,count(*) FILTER(WHERE medal='silver') DESC,count(*) FILTER(WHERE medal='bronze') DESC,athlete_club COLLATE "C")
 FROM public.phase388_effective_history WHERE competition_id=p_competition AND medal IS NOT NULL GROUP BY athlete_club
 ON CONFLICT(competition_id,club_name) DO UPDATE SET gold_medals=excluded.gold_medals,silver_medals=excluded.silver_medals,bronze_medals=excluded.bronze_medals,total_medals=excluded.total_medals,total_points=excluded.total_points,athletes_count=excluded.athletes_count,rank_position=excluded.rank_position,last_updated_at=clock_timestamp();
END $$;
CREATE FUNCTION public.phase388_appeal(p_competition uuid,p_request uuid,p_operation text,p_result uuid DEFAULT NULL,p_reason text DEFAULT NULL,p_digest text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.phase388_postpublication_appeals; c jsonb; d text; federal boolean; me uuid:=auth.uid(); stamp timestamptz:=clock_timestamp();
BEGIN
 federal:=public.phase383_federal() AND public.phase374_official_manager(p_competition);
 IF me IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=me AND is_active IS TRUE) THEN RAISE EXCEPTION 'Active user required' USING ERRCODE='42501'; END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('list','submit','propose','approve','reject','withdraw') OR (p_operation<>'list' AND p_request IS NULL) THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 IF p_operation='list' THEN
  RETURN jsonb_build_object('status','listed','rows',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC) FROM (SELECT id,result_id,status,reason,decision_reason,digest,submitted_by,proposed_by,approved_by,created_at,updated_at FROM public.phase388_postpublication_appeals WHERE competition_id=p_competition AND (federal OR submitted_by=me) ORDER BY created_at DESC LIMIT 100)a),'[]'::jsonb));
 END IF;
 PERFORM pg_advisory_xact_lock(365,61);
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.competition_workflow_states w JOIN public.phase386_ranking_receipts x ON x.competition_id=w.competition_id WHERE w.competition_id=p_competition AND w.phase IN ('published','archived') AND w.results_published IS TRUE AND w.federal_ranking_snapshotted IS TRUE AND w.federal_ranking_snapshotted_at=x.created_at) THEN RAISE EXCEPTION 'Certified published competition required' USING ERRCODE='40001'; END IF;
 SELECT * INTO r FROM public.phase388_postpublication_appeals WHERE id=p_request AND competition_id=p_competition FOR UPDATE;
 IF p_operation='submit' THEN
  IF p_result IS NULL OR nullif(btrim(p_reason),'') IS NULL OR length(p_reason)>4000 OR NOT EXISTS(SELECT 1 FROM public.competition_final_results f WHERE f.id=p_result AND f.competition_id=p_competition AND f.final_rank IN (1,2) AND (f.athlete_id=me OR federal OR EXISTS(SELECT 1 FROM public.competition_athlete_registrations g JOIN public.athletes h ON h.id=g.athlete_id JOIN public.user_profiles u ON u.id=me WHERE g.competition_id=p_competition AND h.user_id=f.athlete_id AND g.registration_status='approved' AND g.discipline=lower(f.event_type) AND g.club_id IS NOT NULL AND g.club_id::text=u.club_id::text AND u.role::text IN ('coach','maitre','club')))) THEN RAISE EXCEPTION 'Result scope or reason invalid' USING ERRCODE='42501'; END IF;
  IF r.id IS NOT NULL THEN
   IF r.submitted_by=me AND r.result_id=p_result AND r.reason=p_reason THEN RETURN jsonb_build_object('status',r.status,'request_id',r.id,'replayed',true); END IF;
   RAISE EXCEPTION 'Request identity mismatch' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.phase388_postpublication_appeals(id,competition_id,result_id,submitted_by,reason) VALUES(p_request,p_competition,p_result,me,p_reason);
  RETURN jsonb_build_object('status','submitted','request_id',p_request,'replayed',false);
 END IF;
 IF r.id IS NULL OR NOT(federal OR r.submitted_by=me) THEN RAISE EXCEPTION 'Appeal scope denied' USING ERRCODE='42501'; END IF;
 IF p_operation='withdraw' AND r.submitted_by=me AND r.status='submitted' THEN UPDATE public.phase388_postpublication_appeals SET status='withdrawn',updated_at=stamp WHERE id=r.id; RETURN jsonb_build_object('status','withdrawn','request_id',r.id,'replayed',false); END IF;
 IF NOT federal OR r.submitted_by=me THEN RAISE EXCEPTION 'Independent federal authority required' USING ERRCODE='42501'; END IF;
 IF p_operation='approve' AND r.status='approved' AND r.approved_by=me AND r.digest=p_digest THEN RETURN jsonb_build_object('status','approved','request_id',r.id,'replayed',true); END IF;
 IF p_operation='reject' AND r.status IN ('submitted','proposed') AND nullif(btrim(p_reason),'') IS NOT NULL AND length(p_reason)<=4000 THEN
  UPDATE public.phase388_postpublication_appeals SET status='rejected',decision_reason=p_reason,updated_at=stamp WHERE id=r.id;
  INSERT INTO public.competition_workflow_audit_log(competition_id,from_step,to_step,transitioned_by,transitioned_at,notes,metadata) VALUES(p_competition,'results','results',me,stamp,'Recours post-publication rejeté',jsonb_build_object('action','phase388_rejection','appeal_id',r.id));
  INSERT INTO public.notifications(user_id,type,title,message) VALUES(r.submitted_by,'appeal_decision','Recours post-publication rejeté','La décision est disponible dans votre dossier.');
  RETURN jsonb_build_object('status','rejected','request_id',r.id,'replayed',false);
 END IF;
 IF p_operation NOT IN ('propose','approve') THEN RAISE EXCEPTION 'Transition denied' USING ERRCODE='42501'; END IF;
 LOCK TABLE public.federation_ranking_points_history,public.athlete_federal_rankings IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE public.athletes IN SHARE MODE;
 IF NOT public.phase388_global_verified() THEN RAISE EXCEPTION 'Global history not certified' USING ERRCODE='40001'; END IF;
 c:=public.phase388_swap_candidate(p_competition,r.result_id);
 d:=encode(sha256(convert_to(jsonb_build_object('request',r.id,'candidate',c,'decision',CASE WHEN p_operation='propose' THEN p_reason ELSE r.decision_reason END)::text,'UTF8')),'hex');
 IF p_operation='propose' AND r.status='submitted' AND nullif(btrim(p_reason),'') IS NOT NULL AND length(p_reason)<=4000 THEN
  UPDATE public.phase388_postpublication_appeals SET status='proposed',proposed_by=me,decision_reason=p_reason,digest=d,updated_at=stamp WHERE id=r.id;
  RETURN jsonb_build_object('status','proposed','request_id',r.id,'digest',d,'replayed',false);
 END IF;
 IF p_operation<>'approve' OR r.status<>'proposed' OR r.proposed_by=me OR p_digest IS DISTINCT FROM d OR r.digest IS DISTINCT FROM d OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=r.proposed_by AND u.is_active IS TRUE AND (u.is_super_admin IS TRUE OR (u.role::text='federation' AND u.is_independent_organizer IS NOT TRUE))) THEN RAISE EXCEPTION 'Independent approval or current digest required' USING ERRCODE='42501'; END IF;
 INSERT INTO public.phase388_counter_entries(result_id,competition_id,appeal_id,original_rank,corrected_rank,original_points,corrected_points) VALUES
 ((c->>'a')::uuid,p_competition,r.id,(c->>'a_rank')::int,(c->>'b_rank')::int,(c->>'a_points')::int,(c->>'b_points')::int),
 ((c->>'b')::uuid,p_competition,r.id,(c->>'b_rank')::int,(c->>'a_rank')::int,(c->>'b_points')::int,(c->>'a_points')::int);
 PERFORM public.phase388_refresh_projection(p_competition);
 UPDATE public.phase388_postpublication_appeals SET status='approved',approved_by=me,updated_at=stamp WHERE id=r.id;
 INSERT INTO public.competition_workflow_audit_log(competition_id,from_step,to_step,transitioned_by,transitioned_at,notes,metadata) VALUES(p_competition,'results','results',me,stamp,'Rectification du podium par contre-écriture',jsonb_build_object('action','phase388_rectification','appeal_id',r.id,'digest',d,'proposed_by',r.proposed_by));
 INSERT INTO public.notifications(user_id,type,title,message)
 SELECT DISTINCT uid,'appeal_decision'::public.notification_type,'Rectification sportive publiée','Un résultat vous concernant a été rectifié. Consultez le résultat officiel versionné.' FROM (
  SELECT unnest(ARRAY[r.submitted_by,(c->>'a_user')::uuid,(c->>'b_user')::uuid,r.proposed_by]) uid
  UNION
  SELECT u.id FROM public.competition_athlete_registrations g JOIN public.athletes h ON h.id=g.athlete_id JOIN public.user_profiles u ON u.club_id::text=g.club_id::text
  WHERE g.competition_id=p_competition AND g.registration_status='approved' AND g.club_id IS NOT NULL AND h.user_id IN ((c->>'a_user')::uuid,(c->>'b_user')::uuid) AND u.is_active IS TRUE AND u.role::text IN ('club','coach','maitre')
 ) recipients;
 RETURN jsonb_build_object('status','approved','request_id',r.id,'replayed',false);
END $$;
-- Collective Poomsae: prove approved registration, exact licenses, identities and one
-- roster per result; do not generate personal federal contribution rows.
CREATE FUNCTION public.phase388_collective_candidate(p_competition uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE f public.poomsae_final_results; r public.poomsae_registrations; member jsonb; members jsonb; verified jsonb; a public.athletes; roster jsonb:='[]'::jsonb; label text; expected_n integer;
BEGIN
 FOR f IN SELECT * FROM public.poomsae_final_results WHERE competition_id=p_competition AND registrant_type IN ('pair','team') ORDER BY id LOOP
  SELECT * INTO r FROM public.poomsae_registrations WHERE id=f.registration_id AND competition_id=p_competition AND registration_status='approved' AND registrant_type=f.registrant_type;
  IF NOT FOUND OR f.athlete_club IS DISTINCT FROM r.club_name OR nullif(btrim(r.club_name),'') IS NULL OR f.final_rank IS NULL OR f.final_rank<1 OR f.medal IS DISTINCT FROM (CASE f.final_rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver' WHEN 3 THEN 'bronze' ELSE NULL END) OR nullif(btrim(f.category_name),'') IS NULL THEN RAISE EXCEPTION 'Collective result not established' USING ERRCODE='40001'; END IF;
  IF f.registrant_type='pair' THEN
   members:=jsonb_build_array(jsonb_build_object('name',r.athlete_name,'license',r.athlete_license),jsonb_build_object('name',r.pair_partner_name,'license',r.pair_partner_license));
   label:=concat_ws(' / ',r.athlete_name,r.pair_partner_name); expected_n:=2;
  ELSE
   members:=r.team_members;label:=r.team_name;expected_n:=3;
  END IF;
  IF jsonb_typeof(members) IS DISTINCT FROM 'array' OR jsonb_array_length(members)<>expected_n OR nullif(btrim(label),'') IS NULL OR f.athlete_name IS DISTINCT FROM label THEN RAISE EXCEPTION 'Collective roster ambiguous' USING ERRCODE='40001'; END IF;
  verified:='[]'::jsonb;
  FOR member IN SELECT value FROM jsonb_array_elements(members) LOOP
   IF jsonb_typeof(member) IS DISTINCT FROM 'object' OR nullif(btrim(member->>'license'),'') IS NULL OR nullif(btrim(member->>'name'),'') IS NULL THEN RAISE EXCEPTION 'Member identity incomplete' USING ERRCODE='40001'; END IF;
   SELECT * INTO a FROM public.athletes WHERE license_no=member->>'license' AND name=member->>'name' AND club=r.club_name AND user_id IS NOT NULL;
   IF NOT FOUND OR EXISTS(SELECT 1 FROM jsonb_array_elements(verified) v WHERE v->>'athlete_id'=a.id::text OR v->>'profile_id'=a.user_id::text) THEN RAISE EXCEPTION 'Member identity duplicate or unverified' USING ERRCODE='40001'; END IF;
   verified:=verified||jsonb_build_array(jsonb_build_object('athlete_id',a.id,'profile_id',a.user_id));
  END LOOP;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(roster) v WHERE v->>'registration_id'=r.id::text OR (v->>'category'=f.category_name AND v->>'kind'=f.registrant_type AND f.final_rank IN(1,2) AND (v->>'rank')::int=f.final_rank)) THEN RAISE EXCEPTION 'Duplicate collective result' USING ERRCODE='40001'; END IF;
  roster:=roster||jsonb_build_array(jsonb_build_object('result_id',f.id,'registration_id',r.id,'category',f.category_name,'kind',f.registrant_type,'name',label,'club',r.club_name,'rank',f.final_rank,'medal',f.medal,'members',verified));
 END LOOP;
 IF jsonb_array_length(roster)=0 THEN RAISE EXCEPTION 'No collective standings' USING ERRCODE='22023'; END IF;
 RETURN roster;
END $$;
CREATE FUNCTION public.phase388_collective(p_competition uuid,p_operation text,p_request uuid DEFAULT NULL,p_digest text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.phase388_collective_reviews; roster jsonb; d text; stamp timestamptz:=clock_timestamp();
BEGIN
 IF NOT public.phase383_federal() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('preview','propose','approve') OR (p_operation='preview' AND (p_request IS NOT NULL OR p_digest IS NOT NULL)) OR (p_operation<>'preview' AND (p_request IS NULL OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$')) THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(365,61);
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 LOCK TABLE public.athletes IN SHARE MODE;
 IF NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase IN ('published','archived') AND results_published IS TRUE) OR NOT public.phase383_publication_ready(p_competition) THEN RAISE EXCEPTION 'Signed publication required' USING ERRCODE='40001'; END IF;
 SELECT * INTO r FROM public.phase388_collective_reviews WHERE competition_id=p_competition FOR UPDATE;
 IF r.approved_by IS NOT NULL THEN
  IF p_operation='preview' THEN RETURN jsonb_build_object('status','approved','request_id',r.id,'digest',r.digest,'count',jsonb_array_length(r.roster)); END IF;
  IF p_operation='approve' AND r.approved_by=auth.uid() AND r.id=p_request AND r.digest=p_digest THEN RETURN jsonb_build_object('status','approved','request_id',r.id,'digest',r.digest,'replayed',true); END IF;
  RAISE EXCEPTION 'Collective receipt already sealed' USING ERRCODE='40001';
 END IF;
 roster:=public.phase388_collective_candidate(p_competition);
 d:=encode(sha256(convert_to(jsonb_build_object('competition',p_competition,'signed',public.phase383_standings_hash(p_competition),'roster',roster)::text,'UTF8')),'hex');
 IF p_operation='preview' THEN RETURN jsonb_build_object('status','eligible','digest',d,'count',jsonb_array_length(roster)); END IF;
 IF p_digest IS DISTINCT FROM d THEN RAISE EXCEPTION 'Collective review stale' USING ERRCODE='40001'; END IF;
 IF p_operation='propose' THEN
  IF r.id IS NOT NULL THEN
   IF r.id=p_request AND r.digest=d AND r.proposed_by=auth.uid() THEN RETURN jsonb_build_object('status','pending','request_id',r.id,'digest',d,'replayed',true); END IF;
   RAISE EXCEPTION 'Existing proposal requires independent approval' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.phase388_collective_reviews(id,competition_id,digest,source_hash,roster,proposed_by) VALUES(p_request,p_competition,d,public.phase383_standings_hash(p_competition),roster,auth.uid());
  RETURN jsonb_build_object('status','pending','request_id',p_request,'digest',d,'replayed',false);
 END IF;
 IF r.id IS DISTINCT FROM p_request OR r.digest IS DISTINCT FROM d OR r.proposed_by=auth.uid() OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=r.proposed_by AND u.is_active IS TRUE AND (u.is_super_admin IS TRUE OR (u.role::text='federation' AND u.is_independent_organizer IS NOT TRUE))) THEN RAISE EXCEPTION 'Independent collective approval required' USING ERRCODE='42501'; END IF;
 UPDATE public.phase388_collective_reviews SET approved_by=auth.uid(),approved_at=stamp WHERE id=r.id;
 INSERT INTO public.competition_workflow_audit_log(competition_id,from_step,to_step,transitioned_by,transitioned_at,notes,metadata) VALUES(p_competition,'results','results',auth.uid(),stamp,'Certification collective Poomsae',jsonb_build_object('action','phase388_collective','request_id',r.id,'digest',d,'count',jsonb_array_length(roster)));
 RETURN jsonb_build_object('status','approved','request_id',r.id,'digest',d,'replayed',false);
END $$;
CREATE FUNCTION public.phase388_collective_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;
BEGIN
 FOR cid IN SELECT DISTINCT x FROM unnest(ARRAY[CASE WHEN TG_OP<>'INSERT' THEN OLD.competition_id ELSE NULL END,CASE WHEN TG_OP<>'DELETE' THEN NEW.competition_id ELSE NULL END]) x WHERE x IS NOT NULL ORDER BY x LOOP
  PERFORM 1 FROM public.competitions WHERE id=cid FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.phase388_collective_reviews WHERE competition_id=cid AND approved_by IS NOT NULL) THEN
   IF TG_TABLE_NAME IN ('poomsae_final_results','competition_final_results','casse_final_results') AND TG_OP='UPDATE' AND (to_jsonb(OLD)-ARRAY['publish_status','created_at','updated_at','notification_sent','published_at','published_by'])=(to_jsonb(NEW)-ARRAY['publish_status','created_at','updated_at','notification_sent','published_at','published_by']) THEN CONTINUE; END IF;
   RAISE EXCEPTION 'Certified collective source sealed' USING ERRCODE='42501';
  END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER phase388_collective_guard BEFORE INSERT OR UPDATE OR DELETE ON public.poomsae_registrations FOR EACH ROW EXECUTE FUNCTION public.phase388_collective_guard();
CREATE TRIGGER phase388_collective_guard BEFORE INSERT OR UPDATE OR DELETE ON public.poomsae_final_results FOR EACH ROW EXECUTE FUNCTION public.phase388_collective_guard();
CREATE TRIGGER phase388_collective_guard BEFORE INSERT OR UPDATE OR DELETE ON public.competition_final_results FOR EACH ROW EXECUTE FUNCTION public.phase388_collective_guard();
CREATE TRIGGER phase388_collective_guard BEFORE INSERT OR UPDATE OR DELETE ON public.casse_final_results FOR EACH ROW EXECUTE FUNCTION public.phase388_collective_guard();
-- Public projection contains only result IDs, corrected medals/ranks/points and collective display labels;
-- excludes member profiles, licenses, appeal reasons and reviewers.
CREATE FUNCTION public.phase388_public_versions(p_competition uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.phase384_public_competition(p_competition) THEN RAISE EXCEPTION 'Publication unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('changes',coalesce((SELECT jsonb_agg(jsonb_build_object('result_id',result_id,'rank',corrected_rank,'medal',CASE corrected_rank WHEN 1 THEN 'gold' ELSE 'silver' END,'points',corrected_points,'rectified_at',created_at) ORDER BY result_id) FROM public.phase388_counter_entries WHERE competition_id=p_competition),'[]'::jsonb),
 'collective',coalesce((SELECT jsonb_agg(v-ARRAY['members','registration_id'] ORDER BY v->>'result_id') FROM public.phase388_collective_reviews r CROSS JOIN LATERAL jsonb_array_elements(r.roster) v WHERE r.competition_id=p_competition AND r.approved_by IS NOT NULL AND r.source_hash=public.phase383_standings_hash(p_competition)),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.phase388_swap_candidate(uuid,uuid),public.phase388_global_verified(),public.phase388_refresh_projection(uuid),public.phase388_appeal(uuid,uuid,text,uuid,text,text),public.phase388_collective_candidate(uuid),public.phase388_collective(uuid,text,uuid,text),public.phase388_collective_guard(),public.phase388_public_versions(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase388_appeal(uuid,uuid,text,uuid,text,text),public.phase388_collective(uuid,text,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.phase388_public_versions(uuid) TO anon,authenticated;
COMMIT;
