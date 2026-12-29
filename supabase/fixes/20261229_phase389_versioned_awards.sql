-- Candidate only; qualified on disposable synthetic PostgreSQL.
BEGIN;
CREATE TABLE public.phase389_reviews(
 id uuid PRIMARY KEY, competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 4000),
 candidate jsonb NOT NULL, digest text NOT NULL CHECK(length(digest)=64),
 proposed_by uuid NOT NULL REFERENCES auth.users(id), approved_by uuid REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), approved_at timestamptz,
 CHECK((approved_by IS NULL AND approved_at IS NULL) OR (approved_by IS NOT NULL AND approved_by<>proposed_by AND approved_at IS NOT NULL))
);
CREATE TABLE public.phase389_entries(
 revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 review_id uuid NOT NULL REFERENCES public.phase389_reviews(id) ON DELETE RESTRICT,
 result_id uuid NOT NULL REFERENCES public.competition_final_results(id) ON DELETE RESTRICT,
 competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 before_rank integer NOT NULL CHECK(before_rank>0), after_rank integer NOT NULL CHECK(after_rank>0 AND before_rank<>after_rank),
 before_points integer NOT NULL CHECK(before_points>=0), after_points integer NOT NULL CHECK(after_points>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(review_id,result_id)
);
CREATE INDEX phase389_entry_latest ON public.phase389_entries(result_id,revision DESC);
CREATE TABLE public.phase389_documents(
 id uuid PRIMARY KEY, competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 version integer NOT NULL CHECK(version>0), digest text NOT NULL CHECK(length(digest)=64), payload jsonb NOT NULL,
 issued_by uuid NOT NULL REFERENCES auth.users(id), issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(competition_id,version)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['phase389_reviews','phase389_entries','phase389_documents'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
 END LOOP;
END $$;
CREATE FUNCTION public.phase389_medal(p_rank integer) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE p_rank WHEN 1 THEN 'gold' WHEN 2 THEN 'silver' WHEN 3 THEN 'bronze' ELSE NULL END
$$;
CREATE FUNCTION public.phase389_base(p_rank integer) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE p_rank WHEN 1 THEN 100 WHEN 2 THEN 70 WHEN 3 THEN 50 WHEN 4 THEN 35 ELSE CASE WHEN p_rank<=8 THEN 20 WHEN p_rank<=16 THEN 10 ELSE 5 END END
$$;
-- Existing projection readers, repair and future ranking calculations follow the same latest effective view.
CREATE OR REPLACE VIEW public.phase388_effective_history AS
 SELECT h.id,h.competition_id,h.competition_name,h.competition_date,h.discipline,h.source_result_id,h.ranking_key,h.athlete_id,h.athlete_name,h.athlete_club,h.category_name,h.category_difficulty,
 coalesce(v.after_rank,x.corrected_rank,h.final_rank) final_rank,
 CASE WHEN v.revision IS NOT NULL THEN public.phase389_medal(v.after_rank) WHEN x.result_id IS NOT NULL THEN public.phase389_medal(x.corrected_rank) ELSE h.medal END medal,
 CASE WHEN v.revision IS NOT NULL THEN public.phase389_base(v.after_rank) WHEN x.result_id IS NOT NULL THEN public.phase389_base(x.corrected_rank) ELSE h.base_points END base_points,
 h.difficulty_multiplier,coalesce(v.after_points,x.corrected_points,h.computed_points) computed_points,
 h.cumulative_points,h.rank_before,h.rank_after,h.rank_delta,h.snapshot_at,h.created_at
 FROM public.federation_ranking_points_history h LEFT JOIN public.phase388_counter_entries x ON x.result_id=h.source_result_id AND x.competition_id=h.competition_id
 LEFT JOIN LATERAL (SELECT e.* FROM public.phase389_entries e WHERE e.result_id=h.source_result_id AND e.competition_id=h.competition_id ORDER BY e.revision DESC LIMIT 1)v ON true;
CREATE OR REPLACE FUNCTION public.phase388_refresh_projection(p_competition uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.athlete_federal_rankings(ranking_key,athlete_id,athlete_name,athlete_club,total_points,kyorugi_points,poomsae_points,casse_points,gold_medals,silver_medals,bronze_medals,competitions_count,rank_position,rank_delta,last_competition_id,last_updated_at)
 SELECT e.ranking_key,e.athlete_id,e.athlete_name,e.athlete_club,e.total_points,e.kyorugi_points,e.poomsae_points,e.casse_points,e.gold_medals,e.silver_medals,e.bronze_medals,e.competitions_count,e.rank_position,coalesce(a.rank_position-e.rank_position,0),e.last_competition_id,clock_timestamp() FROM public.phase387_expected_rankings() e LEFT JOIN public.athlete_federal_rankings a ON a.ranking_key=e.ranking_key
 ON CONFLICT(ranking_key) DO UPDATE SET athlete_name=excluded.athlete_name,athlete_club=excluded.athlete_club,total_points=excluded.total_points,kyorugi_points=excluded.kyorugi_points,poomsae_points=excluded.poomsae_points,casse_points=excluded.casse_points,gold_medals=excluded.gold_medals,silver_medals=excluded.silver_medals,bronze_medals=excluded.bronze_medals,competitions_count=excluded.competitions_count,rank_position=excluded.rank_position,rank_delta=excluded.rank_delta,last_competition_id=excluded.last_competition_id,last_updated_at=excluded.last_updated_at;
 IF EXISTS(SELECT 1 FROM public.phase388_effective_history WHERE competition_id=p_competition AND medal IS NOT NULL AND nullif(btrim(athlete_club),'') IS NULL) OR EXISTS(SELECT 1 FROM public.club_medal_leaderboard c WHERE c.competition_id=p_competition AND NOT EXISTS(SELECT 1 FROM public.phase388_effective_history h WHERE h.competition_id=p_competition AND h.athlete_club=c.club_name)) THEN RAISE EXCEPTION 'Club projection identity ambiguous' USING ERRCODE='40001'; END IF;
 DELETE FROM public.club_medal_leaderboard c WHERE c.competition_id=p_competition AND NOT EXISTS(SELECT 1 FROM public.phase388_effective_history h WHERE h.competition_id=p_competition AND h.medal IS NOT NULL AND h.athlete_club=c.club_name);
 -- Club projection retains the pre-existing medal-only points rules, no team-to-person duplication.
 INSERT INTO public.club_medal_leaderboard(competition_id,club_name,gold_medals,silver_medals,bronze_medals,total_medals,total_points,athletes_count,rank_position)
 SELECT p_competition,athlete_club,count(*) FILTER(WHERE medal='gold'),count(*) FILTER(WHERE medal='silver'),count(*) FILTER(WHERE medal='bronze'),count(*),sum(computed_points),count(DISTINCT athlete_id),
 row_number() OVER(ORDER BY count(*) FILTER(WHERE medal='gold') DESC,count(*) FILTER(WHERE medal='silver') DESC,count(*) FILTER(WHERE medal='bronze') DESC,athlete_club COLLATE "C")
 FROM public.phase388_effective_history WHERE competition_id=p_competition AND medal IS NOT NULL GROUP BY athlete_club
 ON CONFLICT(competition_id,club_name) DO UPDATE SET gold_medals=excluded.gold_medals,silver_medals=excluded.silver_medals,bronze_medals=excluded.bronze_medals,total_medals=excluded.total_medals,total_points=excluded.total_points,athletes_count=excluded.athletes_count,rank_position=excluded.rank_position,last_updated_at=clock_timestamp();
END $$;
-- The original simple path may not overwrite a category already versioned by the complex path.
CREATE FUNCTION public.phase389_simple_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.phase389_entries e JOIN public.competition_final_results a ON a.id=e.result_id JOIN public.competition_final_results b ON b.id=NEW.result_id WHERE a.competition_id=b.competition_id AND a.event_type=b.event_type AND a.category_name=b.category_name) THEN RAISE EXCEPTION 'Use the versioned review path' USING ERRCODE='40001'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase389_simple_guard BEFORE INSERT ON public.phase388_counter_entries FOR EACH ROW EXECUTE FUNCTION public.phase389_simple_guard();
-- Accept only a permutation of existing ranks of a single signed category; no client points, new medals or match score edits.
CREATE FUNCTION public.phase389_candidate(p_competition uuid,p_changes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer; result jsonb;
BEGIN
 IF jsonb_typeof(p_changes) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid rank list' USING ERRCODE='22023'; END IF;
 n:=jsonb_array_length(p_changes);
 IF n<2 OR n>100 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_changes) v WHERE jsonb_typeof(v) IS DISTINCT FROM 'object' OR jsonb_typeof(v->'result_id') IS DISTINCT FROM 'string' OR jsonb_typeof(v->'rank') IS DISTINCT FROM 'number' OR (v->>'result_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR (v->>'rank') !~ '^[1-9][0-9]{0,5}$' OR (v-ARRAY['result_id','rank'])<>'{}'::jsonb) THEN RAISE EXCEPTION 'Invalid rank changes' USING ERRCODE='22023'; END IF;
 IF (SELECT count(DISTINCT v->>'result_id') FROM jsonb_array_elements(p_changes)v)<>n THEN RAISE EXCEPTION 'Duplicate result' USING ERRCODE='22023'; END IF;
 WITH requested AS (SELECT (v->>'result_id')::uuid id,(v->>'rank')::int new_rank FROM jsonb_array_elements(p_changes)v),
 candidates AS (
 SELECT h.source_result_id id,h.category_name category,h.discipline,h.athlete_id,h.final_rank before_rank,r.new_rank after_rank,h.computed_points before_points,
 round(public.phase389_base(r.new_rank)*h.difficulty_multiplier)::integer after_points,
 coalesce((SELECT max(e.revision) FROM public.phase389_entries e WHERE e.result_id=h.source_result_id),0) prior_revision,
 EXISTS(SELECT 1 FROM public.phase388_counter_entries x WHERE x.result_id=h.source_result_id) legacy
 FROM requested r JOIN public.phase388_effective_history h ON h.source_result_id=r.id WHERE h.competition_id=p_competition
 )
 SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) INTO result FROM candidates c
 HAVING count(*)=n AND count(DISTINCT (c.category,c.discipline))=1 AND count(DISTINCT c.athlete_id)=n
 AND array_agg(c.before_rank ORDER BY c.before_rank)=array_agg(c.after_rank ORDER BY c.after_rank)
 AND bool_and(c.before_rank<>c.after_rank AND c.after_points IS NOT NULL);
 IF result IS NULL THEN RAISE EXCEPTION 'Ranks not a verified permutation' USING ERRCODE='22023'; END IF;
 RETURN result;
END $$;
CREATE FUNCTION public.phase389_review(p_competition uuid,p_operation text,p_request uuid DEFAULT NULL,p_changes jsonb DEFAULT NULL,p_reason text DEFAULT NULL,p_digest text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.phase389_reviews; c jsonb; d text; stamp timestamptz:=clock_timestamp(); me uuid:=auth.uid();
BEGIN
 IF NOT public.phase383_federal() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('list','propose','approve') OR (p_operation<>'list' AND p_request IS NULL) THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 IF p_operation='list' THEN RETURN jsonb_build_object('status','listed','rows',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC) FROM (SELECT id,reason,candidate,digest,proposed_by,approved_by,created_at,approved_at FROM public.phase389_reviews WHERE competition_id=p_competition ORDER BY created_at DESC LIMIT 50)q),'[]'::jsonb)); END IF;
 PERFORM pg_advisory_xact_lock(365,61);
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 LOCK TABLE public.federation_ranking_points_history,public.athlete_federal_rankings IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE public.athletes IN SHARE MODE;
 IF NOT EXISTS(SELECT 1 FROM public.phase386_ranking_receipts WHERE competition_id=p_competition) OR NOT public.phase388_global_verified() THEN RAISE EXCEPTION 'Certified history required' USING ERRCODE='40001'; END IF;
 SELECT * INTO r FROM public.phase389_reviews WHERE id=p_request AND competition_id=p_competition FOR UPDATE;
 IF p_operation='propose' THEN
  IF nullif(btrim(p_reason),'') IS NULL OR length(p_reason)>4000 THEN RAISE EXCEPTION 'Reason required' USING ERRCODE='22023'; END IF;
  IF r.id IS NOT NULL THEN
   IF r.proposed_by=me AND r.reason=p_reason AND (SELECT jsonb_agg(jsonb_build_object('result_id',v->>'id','rank',v->'after_rank') ORDER BY v->>'id') FROM jsonb_array_elements(r.candidate)v)=(SELECT jsonb_agg(v ORDER BY v->>'result_id') FROM jsonb_array_elements(p_changes)v) THEN RETURN jsonb_build_object('status',CASE WHEN r.approved_by IS NULL THEN 'proposed' ELSE 'approved' END,'request_id',r.id,'digest',r.digest,'replayed',true); END IF;
   RAISE EXCEPTION 'Review identity mismatch' USING ERRCODE='40001';
  END IF;
  c:=public.phase389_candidate(p_competition,p_changes);
  d:=encode(sha256(convert_to(jsonb_build_object('competition',p_competition,'request',p_request,'source',public.phase387_source_hash(p_competition),'candidate',c,'reason',p_reason)::text,'UTF8')),'hex');
  INSERT INTO public.phase389_reviews(id,competition_id,reason,candidate,digest,proposed_by) VALUES(p_request,p_competition,p_reason,c,d,me);
  RETURN jsonb_build_object('status','proposed','request_id',p_request,'digest',d,'replayed',false);
 END IF;
 IF r.id IS NULL OR r.proposed_by=me OR r.digest IS DISTINCT FROM p_digest OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=r.proposed_by AND u.is_active IS TRUE AND (u.is_super_admin IS TRUE OR (u.role::text='federation' AND u.is_independent_organizer IS NOT TRUE))) THEN RAISE EXCEPTION 'Independent approval required' USING ERRCODE='42501'; END IF;
 IF r.approved_by IS NOT NULL THEN
  IF r.approved_by=me THEN RETURN jsonb_build_object('status','approved','request_id',r.id,'digest',r.digest,'replayed',true); END IF;
  RAISE EXCEPTION 'Already approved' USING ERRCODE='40001';
 END IF;
 c:=public.phase389_candidate(p_competition,(SELECT jsonb_agg(jsonb_build_object('result_id',v->>'id','rank',v->'after_rank')) FROM jsonb_array_elements(r.candidate)v));
 IF c IS DISTINCT FROM r.candidate OR r.digest IS DISTINCT FROM encode(sha256(convert_to(jsonb_build_object('competition',p_competition,'request',p_request,'source',public.phase387_source_hash(p_competition),'candidate',c,'reason',r.reason)::text,'UTF8')),'hex') THEN RAISE EXCEPTION 'Stale review' USING ERRCODE='40001'; END IF;
 INSERT INTO public.phase389_entries(review_id,result_id,competition_id,before_rank,after_rank,before_points,after_points)
 SELECT r.id,(v->>'id')::uuid,p_competition,(v->>'before_rank')::int,(v->>'after_rank')::int,(v->>'before_points')::int,(v->>'after_points')::int FROM jsonb_array_elements(c)v;
 PERFORM public.phase388_refresh_projection(p_competition);
 UPDATE public.phase389_reviews SET approved_by=me,approved_at=stamp WHERE id=r.id;
 INSERT INTO public.competition_workflow_audit_log(competition_id,from_step,to_step,transitioned_by,transitioned_at,notes,metadata) VALUES(p_competition,'results','results',me,stamp,'Rectification sportive versionnée',jsonb_build_object('action','phase389_review','request_id',r.id,'digest',r.digest,'proposed_by',r.proposed_by));
 INSERT INTO public.notifications(user_id,type,title,message) SELECT DISTINCT (v->>'athlete_id')::uuid,'appeal_decision'::public.notification_type,'Palmarès rectifié','Une nouvelle version officielle est disponible.' FROM jsonb_array_elements(c)v;
 RETURN jsonb_build_object('status','approved','request_id',r.id,'digest',r.digest,'replayed',false);
END $$;
-- Public overlay, one row per corrected result, not a disclosure of the private review.
CREATE OR REPLACE FUNCTION public.phase388_public_versions(p_competition uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.phase384_public_competition(p_competition) THEN RAISE EXCEPTION 'Publication unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('changes',coalesce((SELECT jsonb_agg(jsonb_build_object('result_id',h.source_result_id,'rank',h.final_rank,'medal',h.medal,'points',h.computed_points,'rectified_at',coalesce(v.created_at,x.created_at)) ORDER BY h.source_result_id) FROM public.phase388_effective_history h LEFT JOIN public.phase388_counter_entries x ON x.result_id=h.source_result_id LEFT JOIN LATERAL (SELECT e.created_at FROM public.phase389_entries e WHERE e.result_id=h.source_result_id ORDER BY revision DESC LIMIT 1)v ON true WHERE h.competition_id=p_competition AND (v.created_at IS NOT NULL OR x.result_id IS NOT NULL)),'[]'::jsonb),
 'collective',coalesce((SELECT jsonb_agg(v-ARRAY['members','registration_id'] ORDER BY v->>'result_id') FROM public.phase388_collective_reviews r CROSS JOIN LATERAL jsonb_array_elements(r.roster) v WHERE r.competition_id=p_competition AND r.approved_by IS NOT NULL AND r.source_hash=public.phase383_standings_hash(p_competition)),'[]'::jsonb));
END $$;
-- Collective podium by medals only, ties share the same rank; no team points assigned to athletes.
CREATE FUNCTION public.phase389_collective_standings(p_competition uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH totals AS (
 SELECT v->>'club' club,count(*) FILTER(WHERE v->>'medal'='gold') gold,count(*) FILTER(WHERE v->>'medal'='silver') silver,count(*) FILTER(WHERE v->>'medal'='bronze') bronze
 FROM public.phase388_collective_reviews r CROSS JOIN LATERAL jsonb_array_elements(r.roster)v
 WHERE r.competition_id=p_competition AND r.approved_by IS NOT NULL AND r.source_hash=public.phase383_standings_hash(p_competition) AND v->>'medal' IS NOT NULL GROUP BY v->>'club'
 ), ranked AS (SELECT *,dense_rank() OVER(ORDER BY gold DESC,silver DESC,bronze DESC) rank FROM totals)
 SELECT coalesce(jsonb_agg(to_jsonb(ranked) ORDER BY rank,club COLLATE "C"),'[]'::jsonb) FROM ranked
$$;
-- Official document contains only public sporting fields, no licenses, personal IDs or review reasons.
CREATE FUNCTION public.phase389_document_payload(p_competition uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('competition_id',c.id,'competition',c.name,'date',c.date_start,
 'source',public.phase383_standings_hash(c.id),'revision',coalesce((SELECT max(revision) FROM public.phase389_entries WHERE competition_id=c.id),0),
 'individual',coalesce((SELECT jsonb_agg(jsonb_build_object('result_id',h.source_result_id,'name',h.athlete_name,'club',h.athlete_club,'category',h.category_name,'discipline',h.discipline,'rank',h.final_rank,'medal',h.medal,'points',h.computed_points) ORDER BY h.discipline,h.category_name,h.final_rank,h.source_result_id) FROM public.phase388_effective_history h WHERE h.competition_id=c.id),'[]'::jsonb),
 'collective',public.phase388_public_versions(c.id)->'collective','collective_clubs',public.phase389_collective_standings(c.id),
 'counter_entries',public.phase388_public_versions(c.id)->'changes')
 FROM public.competitions c WHERE c.id=p_competition
$$;
CREATE FUNCTION public.phase389_award_internal(p_competition uuid,p_operation text,p_request uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.phase389_documents; payload jsonb; d text; next_version integer;
BEGIN
 IF NOT public.phase384_public_competition(p_competition) THEN RAISE EXCEPTION 'Publication unavailable' USING ERRCODE='42501'; END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('read','issue') OR (p_operation='issue' AND p_request IS NULL) THEN RAISE EXCEPTION 'Invalid document request' USING ERRCODE='22023'; END IF;
 IF p_operation='issue' THEN
  IF NOT public.phase383_federal() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(365,61);PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
  IF NOT public.phase384_public_competition(p_competition) OR NOT public.phase383_publication_ready(p_competition) OR (NOT EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition) AND (EXISTS(SELECT 1 FROM public.kyorugi_final_results WHERE competition_id=p_competition) OR EXISTS(SELECT 1 FROM public.casse_final_results WHERE competition_id=p_competition) OR EXISTS(SELECT 1 FROM public.poomsae_final_results WHERE competition_id=p_competition AND registrant_type='individual'))) OR (EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition) AND (NOT EXISTS(SELECT 1 FROM public.phase386_ranking_receipts WHERE competition_id=p_competition) OR NOT public.phase388_global_verified())) OR (EXISTS(SELECT 1 FROM public.poomsae_final_results WHERE competition_id=p_competition AND registrant_type IN ('pair','team')) AND NOT EXISTS(SELECT 1 FROM public.phase388_collective_reviews WHERE competition_id=p_competition AND approved_by IS NOT NULL AND source_hash=public.phase383_standings_hash(p_competition))) THEN RAISE EXCEPTION 'Certified publication required' USING ERRCODE='40001'; END IF;
 END IF;
 payload:=public.phase389_document_payload(p_competition);d:=encode(sha256(convert_to(payload::text,'UTF8')),'hex');
 IF p_operation='issue' AND jsonb_array_length(payload->'individual')+jsonb_array_length(payload->'collective')=0 THEN RAISE EXCEPTION 'No certified standings' USING ERRCODE='22023'; END IF;
 IF p_operation='issue' THEN
  SELECT * INTO r FROM public.phase389_documents WHERE id=p_request AND competition_id=p_competition;
  IF r.id IS NULL THEN
   SELECT * INTO r FROM public.phase389_documents WHERE competition_id=p_competition ORDER BY version DESC LIMIT 1;
   IF r.id IS NULL OR r.digest IS DISTINCT FROM d THEN
    next_version:=coalesce(r.version,0)+1;
    INSERT INTO public.phase389_documents(id,competition_id,version,digest,payload,issued_by) VALUES(p_request,p_competition,next_version,d,payload,auth.uid()) RETURNING * INTO r;
    INSERT INTO public.competition_workflow_audit_log(competition_id,from_step,to_step,transitioned_by,transitioned_at,notes,metadata) VALUES(p_competition,'results','results',auth.uid(),clock_timestamp(),'Palmarès officiel versionné',jsonb_build_object('action','phase389_award','document_id',r.id,'version',r.version,'digest',r.digest));
   END IF;
  END IF;
 ELSE
  SELECT * INTO r FROM public.phase389_documents WHERE competition_id=p_competition AND (p_request IS NULL OR id=p_request) ORDER BY version DESC LIMIT 1;
 END IF;
 IF r.id IS NULL THEN RETURN jsonb_build_object('status','unissued','collective_clubs',public.phase389_collective_standings(p_competition)); END IF;
 RETURN jsonb_build_object('status',CASE WHEN r.digest=d AND NOT EXISTS(SELECT 1 FROM public.phase389_documents n WHERE n.competition_id=p_competition AND n.version>r.version) THEN 'current' ELSE 'superseded' END,'document_id',r.id,'version',r.version,'digest',r.digest,'issued_at',r.issued_at,'payload',r.payload,'collective_clubs',public.phase389_collective_standings(p_competition));
END $$;
-- Distinct SQL grants: the anonymous read entry cannot dispatch an issuance.
CREATE FUNCTION public.phase389_award(p_competition uuid,p_operation text,p_request uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_operation IS DISTINCT FROM 'read' THEN RAISE EXCEPTION 'Read only' USING ERRCODE='42501'; END IF;
 RETURN public.phase389_award_internal(p_competition,'read',p_request);
END $$;
CREATE FUNCTION public.phase389_issue(p_competition uuid,p_request uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase389_award_internal(p_competition,'issue',p_request)
$$;
REVOKE ALL ON FUNCTION public.phase389_award_internal(uuid,text,uuid),public.phase389_issue(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase389_issue(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.phase389_medal(integer),public.phase389_base(integer),public.phase389_simple_guard(),public.phase389_candidate(uuid,jsonb),public.phase389_review(uuid,text,uuid,jsonb,text,text),public.phase389_collective_standings(uuid),public.phase389_document_payload(uuid),public.phase389_award(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase389_review(uuid,text,uuid,jsonb,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.phase389_award(uuid,text,uuid) TO anon,authenticated;
COMMIT;
