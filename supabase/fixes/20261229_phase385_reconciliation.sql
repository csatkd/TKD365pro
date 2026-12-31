-- Isolated candidate only. No production application.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'appeal_decision';
BEGIN;
CREATE TABLE IF NOT EXISTS public.federation_ranking_points_history (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  athlete_name          TEXT NOT NULL,
  athlete_club          TEXT,
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  competition_name      TEXT NOT NULL,
  competition_date      DATE,
  category_name         TEXT NOT NULL,
  category_difficulty   TEXT NOT NULL DEFAULT 'standard',
  final_rank            INTEGER NOT NULL,
  medal                 TEXT CHECK (medal = ANY (ARRAY['gold','silver','bronze'])),
  base_points           INTEGER NOT NULL DEFAULT 0,
  difficulty_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  computed_points       INTEGER NOT NULL DEFAULT 0,
  cumulative_points     INTEGER NOT NULL DEFAULT 0,
  rank_before           INTEGER,
  rank_after            INTEGER,
  rank_delta            INTEGER NOT NULL DEFAULT 0,
  snapshot_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.club_medal_leaderboard (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_name         text NOT NULL,
  club_id           uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  gold_medals       integer NOT NULL DEFAULT 0,
  silver_medals     integer NOT NULL DEFAULT 0,
  bronze_medals     integer NOT NULL DEFAULT 0,
  total_medals      integer NOT NULL DEFAULT 0,
  total_points      integer NOT NULL DEFAULT 0,
  athletes_count    integer NOT NULL DEFAULT 0,
  rank_position     integer NOT NULL DEFAULT 1,
  last_updated_at   timestamptz NOT NULL DEFAULT now(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competition_id, club_name)
);
-- Ranking history is structural until an authoritative snapshot engine is qualified.
ALTER TABLE public.federation_ranking_points_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_medal_leaderboard ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.federation_ranking_points_history,public.club_medal_leaderboard FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.federation_ranking_points_history,public.club_medal_leaderboard TO authenticated;
GRANT SELECT ON public.club_medal_leaderboard TO anon;
CREATE POLICY phase385_history_read ON public.federation_ranking_points_history FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id) OR (athlete_id=auth.uid() AND public.phase384_public_competition(competition_id)));
CREATE POLICY phase385_history_cap ON public.federation_ranking_points_history AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id) OR (athlete_id=auth.uid() AND public.phase384_public_competition(competition_id)));
CREATE POLICY phase385_club_read ON public.club_medal_leaderboard FOR SELECT TO authenticated USING(public.phase384_public_competition(competition_id) OR public.phase374_official_manager(competition_id));
CREATE POLICY phase385_club_cap ON public.club_medal_leaderboard AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase384_public_competition(competition_id) OR public.phase374_official_manager(competition_id));
CREATE POLICY phase385_club_public ON public.club_medal_leaderboard FOR SELECT TO anon USING(public.phase384_public_competition(competition_id));
CREATE POLICY phase385_club_public_cap ON public.club_medal_leaderboard AS RESTRICTIVE FOR SELECT TO anon USING(public.phase384_public_competition(competition_id));
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['federation_ranking_points_history','club_medal_leaderboard'] LOOP
  EXECUTE format('CREATE POLICY phase385_no_insert ON public.%I AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY phase385_no_update ON public.%I AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING(false) WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY phase385_no_delete ON public.%I AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(false)',t);
 END LOOP;
END $$;
CREATE TABLE public.phase385_reconciliation_receipts (
 appeal_id uuid PRIMARY KEY REFERENCES public.competition_protests(id) ON DELETE RESTRICT,
 competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 source_hash text NOT NULL, before_state jsonb NOT NULL, after_state jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase385_reconciliation_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase385_reconciliation_receipts FROM PUBLIC,anon,authenticated,service_role;
-- Exact historical bout only. Never override a frozen score or guessed relation.
-- A preview is hashed and the same rows are re-read under locks at application.
CREATE FUNCTION public.phase385_reconcile(p_competition uuid,p_appeal uuid,p_expected timestamptz,p_operation text,p_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.competition_protests; s public.match_score_summary; b public.referee_bouts; m public.match_scores; br public.bracket_matches; nxt public.bracket_matches; prior jsonb; final_state jsonb; hash text; req jsonb; nr int; nb int; nw text; old_name text; new_name text; losing_name text; target text; at_time timestamptz:=clock_timestamp();
BEGIN
 IF NOT public.phase383_federal() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Independent federal authority required' USING ERRCODE='42501'; END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('preview','apply') THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 SELECT * INTO a FROM public.competition_protests WHERE id=p_appeal AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR a.submitted_by IS NOT DISTINCT FROM auth.uid() OR a.director_decided_by IS NOT DISTINCT FROM auth.uid() OR a.escalated_by IS NOT DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Appeal scope or separation required' USING ERRCODE='42501'; END IF;
 IF p_operation='apply' AND EXISTS(SELECT 1 FROM public.phase385_reconciliation_receipts WHERE appeal_id=p_appeal AND source_hash=p_hash) THEN RETURN jsonb_build_object('status','applied','id',a.id,'row',to_jsonb(a),'replayed',true); END IF;
 IF a.updated_at IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Appeal changed' USING ERRCODE='40001'; END IF;
 IF a.status<>'resolved' OR a.director_decision NOT IN ('upheld','partial') OR a.phase384_correction_pending IS NOT TRUE OR a.protest_type<>'score' OR a.director_decided_by IS NULL OR NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase IN ('scoring','results') AND results_published IS NOT TRUE) THEN RAISE EXCEPTION 'Correction not eligible' USING ERRCODE='42501'; END IF;
 -- All derived standings must still be empty: no guessing totals or reassigning historical points.
 IF EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.kyorugi_final_results WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.poomsae_final_results WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.casse_final_results WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.federation_ranking_points_history WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.club_medal_leaderboard WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.leaderboard_publish_log WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.competition_brackets WHERE competition_id=p_competition AND is_generated IS TRUE)
 OR EXISTS(SELECT 1 FROM public.kyorugi_match_pairings WHERE competition_id=p_competition)
 THEN RAISE EXCEPTION 'Derived or generated results require separate reconciliation' USING ERRCODE='42501'; END IF;
 req:=a.phase384_correction_request;
 IF jsonb_typeof(req) IS DISTINCT FROM 'object' OR coalesce(req->>'red','') !~ '^[0-9]{1,3}$' OR coalesce(req->>'blue','') !~ '^[0-9]{1,3}$' OR coalesce(req->>'winner','') NOT IN ('red','blue') THEN RAISE EXCEPTION 'Complete validated correction required' USING ERRCODE='22023'; END IF;
 nr:=(req->>'red')::int; nb:=(req->>'blue')::int; nw:=req->>'winner';
 IF nr=nb OR (nw='red' AND nr<nb) OR (nw='blue' AND nb<nr) OR coalesce(nullif(req->>'decision_type',''),'points')<>'points' THEN RAISE EXCEPTION 'Only unambiguous points decisions supported' USING ERRCODE='22023'; END IF;
 SELECT * INTO s FROM public.match_score_summary WHERE id=a.score_ref_id AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR s.bout_id IS NULL OR s.match_slot_id IS NOT NULL OR s.match_status<>'completed' OR s.winner NOT IN ('red','blue') OR s.decision_type IS DISTINCT FROM 'points' OR (s.red_score,s.blue_score) IS DISTINCT FROM (s.red_total_score,s.blue_total_score) THEN RAISE EXCEPTION 'Legacy summary relation not verified' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.referee_bouts WHERE id=s.bout_id AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR b.bout_status::text<>'completed' OR b.bout_type::text<>'kyorugi' OR b.winner::text IS DISTINCT FROM s.winner OR (b.red_score,b.blue_score) IS DISTINCT FROM (s.red_total_score,s.blue_total_score) OR (b.red_athlete_name,b.blue_athlete_name,b.category_name) IS DISTINCT FROM (s.red_athlete,s.blue_athlete,s.category_name)
 OR (b.red_gam_jeom,b.blue_gam_jeom) IS DISTINCT FROM (s.red_total_penalties,s.blue_total_penalties) OR b.red_athlete_id IS NULL OR b.blue_athlete_id IS NULL OR b.red_athlete_id=b.blue_athlete_id OR b.red_athlete_name IS NULL OR b.blue_athlete_name IS NULL OR b.red_athlete_name=b.blue_athlete_name THEN RAISE EXCEPTION 'Canonical bout differs' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM public.match_score_summary WHERE bout_id=b.id)<>1 OR (SELECT count(*) FROM public.match_scores WHERE bout_id=b.id)<>1 OR (SELECT count(*) FROM public.bracket_matches WHERE bout_id=b.id)<>1 THEN RAISE EXCEPTION 'Ambiguous result relation' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM public.match_scores WHERE bout_id=b.id AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR (m.athlete_red_id,m.athlete_blue_id,m.score_red,m.score_blue,m.winner_side) IS DISTINCT FROM (b.red_athlete_id,b.blue_athlete_id,b.red_score,b.blue_score,b.winner::text) OR (m.penalties_red,m.penalties_blue) IS DISTINCT FROM (b.red_gam_jeom,b.blue_gam_jeom) OR EXISTS(SELECT 1 FROM public.match_result_validations WHERE match_score_id=m.id) THEN RAISE EXCEPTION 'Canonical score changed or frozen' USING ERRCODE='42501'; END IF;
 SELECT * INTO br FROM public.bracket_matches WHERE bout_id=b.id AND competition_id=p_competition FOR UPDATE;
 old_name:=CASE s.winner WHEN 'red' THEN b.red_athlete_name ELSE b.blue_athlete_name END;
 new_name:=CASE nw WHEN 'red' THEN b.red_athlete_name ELSE b.blue_athlete_name END;
 losing_name:=CASE nw WHEN 'red' THEN b.blue_athlete_name ELSE b.red_athlete_name END;
 IF NOT FOUND OR br.status<>'completed' OR br.winner_name IS DISTINCT FROM old_name OR br.category_name IS DISTINCT FROM b.category_name OR br.match_position<1 OR br.round_number<1 OR ((br.athlete1_name=b.red_athlete_name AND br.athlete2_name=b.blue_athlete_name) OR (br.athlete1_name=b.blue_athlete_name AND br.athlete2_name=b.red_athlete_name)) IS NOT TRUE THEN RAISE EXCEPTION 'Bracket relation differs' USING ERRCODE='42501'; END IF;
 IF br.next_match_id IS NOT NULL THEN
  SELECT * INTO nxt FROM public.bracket_matches WHERE id=br.next_match_id AND competition_id=p_competition FOR UPDATE;
  target:=CASE WHEN br.match_position%2=1 THEN nxt.athlete1_name ELSE nxt.athlete2_name END;
  IF NOT FOUND OR nxt.status<>'pending' OR nxt.bout_id IS NOT NULL OR nxt.category_name IS DISTINCT FROM br.category_name OR nxt.round_number<>br.round_number+1 OR nxt.match_position<>(br.match_position+1)/2 OR target IS DISTINCT FROM old_name THEN RAISE EXCEPTION 'Downstream match already engaged or inconsistent' USING ERRCODE='42501'; END IF;
 END IF;
 prior:=jsonb_build_object('appeal',to_jsonb(a),'summary',to_jsonb(s),'bout',to_jsonb(b),'match',to_jsonb(m),'bracket',to_jsonb(br),'next',to_jsonb(nxt));
 hash:=encode(sha256(convert_to(prior::text,'UTF8')),'hex');
 IF p_operation='preview' THEN RETURN jsonb_build_object('status','preview','id',a.id,'hash',hash,'old_winner',s.winner,'new_winner',nw,'old_red',s.red_total_score,'old_blue',s.blue_total_score,'new_red',nr,'new_blue',nb); END IF;
 IF p_hash IS DISTINCT FROM hash THEN RAISE EXCEPTION 'Correction preview stale' USING ERRCODE='40001'; END IF;
 UPDATE public.referee_bouts SET red_score=nr,blue_score=nb,winner=nw::public.bout_winner,updated_at=at_time WHERE id=b.id;
 UPDATE public.match_scores SET score_red=nr,score_blue=nb,winner_side=nw,winner_athlete_id=CASE nw WHEN 'red' THEN b.red_athlete_id ELSE b.blue_athlete_id END,updated_at=at_time WHERE id=m.id;
 UPDATE public.match_score_summary SET red_total_score=nr,blue_total_score=nb,red_score=nr,blue_score=nb,winner=nw,last_updated=at_time WHERE id=s.id;
 UPDATE public.bracket_matches SET winner_name=new_name,loser_name=losing_name,updated_at=at_time WHERE id=br.id;
 IF br.next_match_id IS NOT NULL THEN
  UPDATE public.bracket_matches SET athlete1_name=CASE WHEN br.match_position%2=1 THEN new_name ELSE athlete1_name END,athlete2_name=CASE WHEN br.match_position%2=0 THEN new_name ELSE athlete2_name END,updated_at=at_time WHERE id=nxt.id;
 END IF;
 INSERT INTO public.bracket_rollback_log(competition_id,dispute_id,bracket_match_id,original_winner,new_winner,original_red_score,original_blue_score,new_red_score,new_blue_score,category_name,round_name,rollback_reason,rolled_back_by,rolled_back_at,affected_matches)
 VALUES(p_competition,a.id,br.id,old_name,new_name,s.red_total_score,s.blue_total_score,nr,nb,br.category_name,b.round_name,a.director_rationale,auth.uid(),at_time,jsonb_build_array(br.id,br.next_match_id));
 INSERT INTO public.bracket_advancement_log(competition_id,bracket_match_id,bout_id,winner_name,loser_name,next_match_id,advanced_by,category_name,round_name)
 VALUES(p_competition,br.id,b.id,new_name,losing_name,br.next_match_id,auth.uid(),br.category_name,b.round_name);
 UPDATE public.competition_protests SET phase384_correction_pending=false,appeal_outcome_binding=true,bracket_rollback_triggered=true,bracket_rollback_at=at_time,bracket_rollback_by=auth.uid(),updated_at=at_time WHERE id=a.id RETURNING * INTO a;
 final_state:=jsonb_build_object('red',nr,'blue',nb,'winner',nw,'bracket',br.id,'next',br.next_match_id);
 INSERT INTO public.phase385_reconciliation_receipts(appeal_id,competition_id,actor_id,source_hash,before_state,after_state) VALUES(a.id,p_competition,auth.uid(),hash,prior,final_state);
 INSERT INTO public.formal_appeal_timeline_events(dispute_id,competition_id,event_type,event_label,actor_id,metadata) VALUES(a.id,p_competition,'bracket_updated','Correction sportive appliquée',auth.uid(),final_state);
 RETURN jsonb_build_object('status','applied','id',a.id,'row',to_jsonb(a),'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.phase385_reconcile(uuid,uuid,timestamptz,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase385_reconcile(uuid,uuid,timestamptz,text,text) TO authenticated;
-- Sealed correction sources cannot be changed by direct write or replayed PSS.
CREATE FUNCTION public.phase385_source_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k text; fields text[];
BEGIN
 k:=CASE TG_TABLE_NAME WHEN 'referee_bouts' THEN 'bout' WHEN 'match_score_summary' THEN 'summary' ELSE 'match' END;
 fields:=CASE k WHEN 'bout' THEN ARRAY['competition_id','red_athlete_id','blue_athlete_id','red_score','blue_score','winner','red_gam_jeom','blue_gam_jeom','bout_status']
 WHEN 'summary' THEN ARRAY['competition_id','bout_id','match_slot_id','red_score','blue_score','red_total_score','blue_total_score','winner','red_total_penalties','blue_total_penalties','match_status','decision_type']
 ELSE ARRAY['competition_id','bout_id','round_id','athlete_red_id','athlete_blue_id','score_red','score_blue','penalties_red','penalties_blue','winner_side','winner_athlete_id'] END;
 IF EXISTS(SELECT 1 FROM public.phase385_reconciliation_receipts r WHERE r.before_state->k->>'id'=OLD.id::text) AND
 (TG_OP='DELETE' OR EXISTS(SELECT 1 FROM unnest(fields) f WHERE to_jsonb(OLD)->f IS DISTINCT FROM to_jsonb(NEW)->f)) THEN RAISE EXCEPTION 'Corrected source is sealed' USING ERRCODE='42501'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase385_source_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase385_source_guard BEFORE UPDATE OR DELETE ON public.referee_bouts FOR EACH ROW EXECUTE FUNCTION public.phase385_source_guard();
CREATE TRIGGER phase385_source_guard BEFORE UPDATE OR DELETE ON public.match_score_summary FOR EACH ROW EXECUTE FUNCTION public.phase385_source_guard();
CREATE TRIGGER phase385_source_guard BEFORE UPDATE OR DELETE ON public.match_scores FOR EACH ROW EXECUTE FUNCTION public.phase385_source_guard();
-- Serialize the creation of derived standings with a correction; deny
-- generation while a claim is unresolved. All scope IDs are server rows.
CREATE FUNCTION public.phase385_projection_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;
BEGIN
 IF TG_OP='UPDATE' AND NEW.competition_id IS DISTINCT FROM OLD.competition_id THEN RAISE EXCEPTION 'Projection scope immutable' USING ERRCODE='42501'; END IF;
 cid:=CASE WHEN TG_OP='DELETE' THEN OLD.competition_id ELSE NEW.competition_id END;
 IF cid IS NOT NULL THEN
  PERFORM 1 FROM public.competitions WHERE id=cid FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.competition_protests WHERE competition_id=cid AND (status IN ('open','pending','under_review','escalated') OR phase384_correction_pending)) THEN RAISE EXCEPTION 'Pending appeal prevents projection' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase385_projection_guard() FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['competition_final_results','kyorugi_final_results','poomsae_final_results','casse_final_results','federation_ranking_points_history','club_medal_leaderboard','competition_brackets','kyorugi_match_pairings'] LOOP
  EXECUTE format('CREATE TRIGGER phase385_projection_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.phase385_projection_guard()',t);
 END LOOP;
END $$;
-- Reconstruct the existing club-ranking RPC, from canonical generic standings
-- only. Never merge club identities by approximate labels or trust client totals.
CREATE OR REPLACE FUNCTION public.refresh_club_medal_leaderboard(p_competition_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.phase374_official_manager(p_competition_id) THEN RAISE EXCEPTION 'Ranking scope required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition_id AND phase='results' AND results_published IS NOT TRUE) OR NOT public.phase383_standings_clear(p_competition_id) THEN RAISE EXCEPTION 'Results not ready' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition_id AND medal IS NOT NULL) OR EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition_id AND medal IS NOT NULL AND (athlete_id IS NULL OR nullif(btrim(athlete_club),'') IS NULL OR ranking_points_awarded<0)) OR EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition_id AND medal IS NOT NULL GROUP BY event_type,category_name,athlete_id HAVING count(*)>1) THEN RAISE EXCEPTION 'Incomplete or ambiguous standings' USING ERRCODE='22023'; END IF;
 IF EXISTS(
 WITH mirrors AS (
  SELECT f.category_name,f.athlete_name,f.athlete_club,f.final_rank,f.medal,a.user_id athlete_id
  FROM public.kyorugi_final_results f
  LEFT JOIN public.kyorugi_registrations r
   ON r.id=f.registration_id AND r.competition_id=f.competition_id
   AND r.registrant_type='individual' AND r.registration_status='approved'
   AND r.athlete_name=f.athlete_name AND r.club_name IS NOT DISTINCT FROM f.athlete_club
  LEFT JOIN public.athletes a ON a.id=r.athlete_id
  WHERE f.competition_id=p_competition_id
 ), generic AS (
  SELECT category_name,athlete_name,athlete_club,final_rank,medal,athlete_id
  FROM public.competition_final_results
  WHERE competition_id=p_competition_id AND event_type='Kyorugi'
 ), mismatch AS (
  (SELECT * FROM mirrors EXCEPT ALL SELECT * FROM generic)
  UNION ALL
  (SELECT * FROM generic EXCEPT ALL SELECT * FROM mirrors)
 )
 SELECT 1 FROM mismatch
 ) THEN RAISE EXCEPTION 'Kyorugi standings must be mirrored exactly before club ranking' USING ERRCODE='22023'; END IF;
 DELETE FROM public.club_medal_leaderboard WHERE competition_id=p_competition_id;
 INSERT INTO public.club_medal_leaderboard(competition_id,club_name,gold_medals,silver_medals,bronze_medals,total_medals,total_points,athletes_count,rank_position)
 SELECT p_competition_id,athlete_club,count(*) FILTER(WHERE medal='gold'),count(*) FILTER(WHERE medal='silver'),count(*) FILTER(WHERE medal='bronze'),count(*),sum(ranking_points_awarded),count(DISTINCT athlete_id),
 row_number() OVER(ORDER BY count(*) FILTER(WHERE medal='gold') DESC,count(*) FILTER(WHERE medal='silver') DESC,count(*) FILTER(WHERE medal='bronze') DESC,athlete_club COLLATE "C")
 FROM public.competition_final_results WHERE competition_id=p_competition_id AND medal IS NOT NULL GROUP BY athlete_club;
END $$;
REVOKE ALL ON FUNCTION public.refresh_club_medal_leaderboard(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.refresh_club_medal_leaderboard(uuid) TO authenticated;
-- Only the known submitter is notified, not guessed names/club rosters.
ALTER TABLE public.competition_protests ADD COLUMN phase385_submitter_notified_at timestamptz;
CREATE TABLE public.phase385_notification_receipts (
 appeal_id uuid PRIMARY KEY REFERENCES public.competition_protests(id) ON DELETE RESTRICT,
 recipient uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 notification_id uuid NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase385_notification_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase385_notification_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY phase385_notification_insert_cap ON public.notifications AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(type::text<>'appeal_decision');
CREATE POLICY phase385_notification_recipient_cap ON public.notifications AS RESTRICTIVE FOR ALL TO anon,authenticated USING(type::text<>'appeal_decision' OR user_id=auth.uid()) WITH CHECK(type::text<>'appeal_decision' OR user_id=auth.uid());
CREATE FUNCTION public.phase385_notification_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND (OLD.type::text='appeal_decision' OR NEW.type::text='appeal_decision') AND (OLD.user_id IS DISTINCT FROM auth.uid() OR (to_jsonb(OLD)-ARRAY['is_read','is_dismissed','is_archived','updated_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['is_read','is_dismissed','is_archived','updated_at'])) THEN RAISE EXCEPTION 'Managed notification immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase385_notification_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase385_notification_guard BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.phase385_notification_guard();
CREATE FUNCTION public.phase385_notify_claim(p_competition uuid,p_appeal uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.competition_protests; nid uuid:=gen_random_uuid(); at_time timestamptz:=clock_timestamp();
BEGIN
 IF NOT public.phase383_federal() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Notification scope required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 SELECT * INTO a FROM public.competition_protests WHERE id=p_appeal AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR a.status NOT IN ('resolved','rejected') OR a.director_decision IS NULL OR a.phase384_correction_pending OR NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=a.submitted_by AND is_active IS TRUE) THEN RAISE EXCEPTION 'Final recipient or decision not verified' USING ERRCODE='42501'; END IF;
 INSERT INTO public.phase385_notification_receipts(appeal_id,recipient,notification_id) VALUES(a.id,a.submitted_by,nid) ON CONFLICT(appeal_id) DO NOTHING;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','applied','id',a.id,'row',to_jsonb(a),'replayed',true); END IF;
 INSERT INTO public.notifications(id,user_id,type,title,message,metadata,action_url) VALUES(nid,a.submitted_by,'appeal_decision','Décision sur votre recours','La décision de votre recours est disponible dans votre espace.',jsonb_build_object('appeal_id',a.id),'/coach-score-dispute-review');
 UPDATE public.competition_protests SET phase385_submitter_notified_at=at_time,updated_at=at_time WHERE id=a.id RETURNING * INTO a;
 INSERT INTO public.formal_appeal_timeline_events(dispute_id,competition_id,event_type,event_label,actor_id,metadata) VALUES(a.id,p_competition,'note_added','Déposant notifié individuellement',auth.uid(),jsonb_build_object('individual_notice',true));
 RETURN jsonb_build_object('status','applied','id',a.id,'row',to_jsonb(a),'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.phase385_notify_claim(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase385_notify_claim(uuid,uuid) TO authenticated;
COMMIT;
