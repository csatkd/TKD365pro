-- Candidate isolated only. No historical data rewrite or production execution.
BEGIN;
ALTER TABLE public.competition_categories
  ADD COLUMN IF NOT EXISTS category_difficulty TEXT NOT NULL DEFAULT 'standard'
    CHECK (category_difficulty = ANY (ARRAY['local','standard','regional','national','international']));
ALTER TABLE public.competition_workflow_states
  ADD COLUMN IF NOT EXISTS federal_ranking_snapshotted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS federal_ranking_snapshotted_at TIMESTAMPTZ;
ALTER TABLE public.federation_ranking_points_history
  ADD COLUMN IF NOT EXISTS discipline text,
  ADD COLUMN IF NOT EXISTS source_result_id uuid;
ALTER TABLE public.federation_ranking_points_history ADD COLUMN IF NOT EXISTS ranking_key text;
ALTER TABLE public.athlete_federal_rankings DROP CONSTRAINT IF EXISTS uq_athlete_federal_rankings_name;
CREATE UNIQUE INDEX IF NOT EXISTS uq_federal_ranking_key ON public.athlete_federal_rankings(ranking_key);
CREATE UNIQUE INDEX IF NOT EXISTS phase386_history_source ON public.federation_ranking_points_history(competition_id,discipline,source_result_id) WHERE source_result_id IS NOT NULL;
CREATE TABLE public.phase386_ranking_receipts(
 competition_id uuid PRIMARY KEY REFERENCES public.competitions(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 snapshot_hash text NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase386_ranking_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase386_ranking_receipts FROM PUBLIC,anon,authenticated,service_role;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.athlete_federal_rankings FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY phase386_no_insert ON public.athlete_federal_rankings AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(false);
CREATE POLICY phase386_no_update ON public.athlete_federal_rankings AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING(false) WITH CHECK(false);
CREATE POLICY phase386_no_delete ON public.athlete_federal_rankings AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(false);
-- Lock the same competition as the review RPC, including category/registration edits.
CREATE FUNCTION public.phase386_source_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_c uuid; new_c uuid; c uuid;
BEGIN
 IF TG_OP<>'INSERT' THEN old_c:=OLD.competition_id; END IF;
 IF TG_OP<>'DELETE' THEN new_c:=NEW.competition_id; END IF;
 FOR c IN SELECT DISTINCT x FROM unnest(ARRAY[old_c,new_c]) x WHERE x IS NOT NULL ORDER BY x LOOP
  PERFORM 1 FROM public.competitions WHERE id=c FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.phase386_ranking_receipts WHERE competition_id=c) THEN
   IF TG_TABLE_NAME='competition_final_results' AND TG_OP='UPDATE' AND (to_jsonb(OLD)-ARRAY['publish_status','created_at','updated_at','notification_sent','published_at','published_by'])=(to_jsonb(NEW)-ARRAY['publish_status','created_at','updated_at','notification_sent','published_at','published_by']) THEN CONTINUE; END IF;
   RAISE EXCEPTION 'Ranked competition source sealed' USING ERRCODE='42501';
  END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['competition_final_results','kyorugi_final_results','poomsae_final_results','casse_final_results','competition_categories','competition_athlete_registrations','kyorugi_registrations','poomsae_registrations','casse_registrations'] LOOP
 EXECUTE format('CREATE TRIGGER phase386_source_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase386_source_guard()',t);
 END LOOP;
END $$;
CREATE FUNCTION public.phase386_flag_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.phase386_ranking_receipts;
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.federal_ranking_snapshotted OR EXISTS(SELECT 1 FROM public.phase386_ranking_receipts WHERE competition_id=OLD.competition_id) THEN RAISE EXCEPTION 'Ranking state sealed' USING ERRCODE='42501'; END IF;
  RETURN OLD;
 END IF;
 SELECT * INTO r FROM public.phase386_ranking_receipts WHERE competition_id=NEW.competition_id;
 IF r.competition_id IS NOT NULL THEN
  IF NEW.federal_ranking_snapshotted IS NOT TRUE OR NEW.federal_ranking_snapshotted_at IS DISTINCT FROM r.created_at OR NEW.results_published IS NOT TRUE OR NEW.phase NOT IN ('published','archived') THEN RAISE EXCEPTION 'Ranking state must match receipt' USING ERRCODE='42501'; END IF;
 ELSIF NEW.federal_ranking_snapshotted IS TRUE OR NEW.federal_ranking_snapshotted_at IS NOT NULL THEN RAISE EXCEPTION 'Ranking receipt missing' USING ERRCODE='42501';
 END IF;
 IF TG_OP='UPDATE' AND OLD.competition_id IS DISTINCT FROM NEW.competition_id THEN RAISE EXCEPTION 'Workflow identity immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase386_flag_guard BEFORE INSERT OR UPDATE OR DELETE ON public.competition_workflow_states FOR EACH ROW EXECUTE FUNCTION public.phase386_flag_guard();
REVOKE ALL ON FUNCTION public.phase386_source_guard(),public.phase386_flag_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase386_rank(p_competition uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
  RETURN receipt.result||jsonb_build_object('skipped',true,'snapshotted_at',receipt.created_at);
 END IF;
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
 LEFT JOIN public.athletes a ON a.license_no=nullif(btrim(r.athlete_license),'') WHERE f.competition_id=p_competition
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
 f.athlete_id IS NULL OR f.final_rank<1 OR f.event_type NOT IN ('Kyorugi','Poomsae','Casse') OR f.medal IS DISTINCT FROM CASE f.final_rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver' WHEN 3 THEN 'bronze' ELSE NULL END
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
 coalesce((SELECT sum(h.computed_points) FROM public.federation_ranking_points_history h WHERE h.athlete_id=e.athlete_id),0)+sum(e.computed) OVER(PARTITION BY e.athlete_id ORDER BY e.id),a.rank_position,at_time
 FROM eligible e LEFT JOIN public.athlete_federal_rankings a ON a.ranking_key='profile:'||e.athlete_id WHERE e.computed=e.ranking_points_awarded;
 GET DIAGNOSTICS rows_count=ROW_COUNT;
 IF rows_count<>(SELECT count(*) FROM public.competition_final_results WHERE competition_id=p_competition) THEN RAISE EXCEPTION 'Signed points differ from historical rules' USING ERRCODE='22023'; END IF;
 WITH totals AS (
 SELECT ranking_key,athlete_id,(array_agg(athlete_name ORDER BY snapshot_at DESC,id DESC))[1] athlete_name,(array_agg(athlete_club ORDER BY snapshot_at DESC,id DESC))[1] athlete_club,
 sum(computed_points) total,coalesce(sum(computed_points) FILTER(WHERE discipline='Kyorugi'),0) ky,coalesce(sum(computed_points) FILTER(WHERE discipline='Poomsae'),0) po,coalesce(sum(computed_points) FILTER(WHERE discipline='Casse'),0) ca,
 count(*) FILTER(WHERE medal='gold') gold,count(*) FILTER(WHERE medal='silver') silver,count(*) FILTER(WHERE medal='bronze') bronze,count(DISTINCT competition_id) competitions,(array_agg(competition_id ORDER BY snapshot_at DESC,id DESC))[1] last_comp
 FROM public.federation_ranking_points_history GROUP BY ranking_key,athlete_id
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
REVOKE ALL ON FUNCTION public.phase386_rank(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase386_rank(uuid) TO authenticated;
DO $$ DECLARE f text; BEGIN
 FOREACH f IN ARRAY ARRAY['snapshot_federation_ranking_points(uuid)','snapshot_federation_ranking_points_unchecked(uuid)','refresh_athlete_federal_rankings()','refresh_athlete_federal_rankings_unchecked()'] LOOP
 IF to_regprocedure('public.'||f) IS NOT NULL THEN EXECUTE 'REVOKE ALL ON FUNCTION public.'||f||' FROM PUBLIC,anon,authenticated,service_role'; END IF;
 END LOOP;
END $$;
COMMIT;
