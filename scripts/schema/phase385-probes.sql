BEGIN;
INSERT INTO auth.users(id) SELECT ('f1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,5)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase385.invalid','Synthetic '||n,(CASE WHEN n IN(1,5) THEN 'ligue' ELSE 'federation' END)::public.federation_role,n<>4,false,false
 FROM generate_series(1,5)n JOIN auth.users ON id=('f1000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.athletes(id,name,license_no) VALUES ('f3000000-0000-0000-0000-000000000001','Red','P385-R'),('f3000000-0000-0000-0000-000000000002','Blue','P385-B');
INSERT INTO public.competitions(id,name,created_by) VALUES ('f2000000-0000-0000-0000-000000000001','Correction','f1000000-0000-0000-0000-000000000001'),('f2000000-0000-0000-0000-000000000002','Ranking','f1000000-0000-0000-0000-000000000005');
INSERT INTO public.competition_workflow_states(competition_id,phase) VALUES ('f2000000-0000-0000-0000-000000000001','results'),('f2000000-0000-0000-0000-000000000002','results');
INSERT INTO public.referee_bouts(id,competition_id,bout_status,category_name,red_athlete_name,blue_athlete_name,red_athlete_id,blue_athlete_id,red_score,blue_score,winner) VALUES ('f4000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000001','completed','Fixture','Red','Blue','f3000000-0000-0000-0000-000000000001','f3000000-0000-0000-0000-000000000002',9,8,'red');
INSERT INTO public.match_scores(id,competition_id,bout_id,athlete_red_name,athlete_blue_name,athlete_red_id,athlete_blue_id,score_red,score_blue,winner_side,winner_athlete_id) VALUES ('f4000000-0000-0000-0000-000000000002','f2000000-0000-0000-0000-000000000001','f4000000-0000-0000-0000-000000000001','Red','Blue','f3000000-0000-0000-0000-000000000001','f3000000-0000-0000-0000-000000000002',9,8,'red','f3000000-0000-0000-0000-000000000001');
INSERT INTO public.match_score_summary(id,competition_id,bout_id,category_name,red_athlete,blue_athlete,red_total_score,blue_total_score,red_score,blue_score,match_status,winner,decision_type) VALUES ('f4000000-0000-0000-0000-000000000003','f2000000-0000-0000-0000-000000000001','f4000000-0000-0000-0000-000000000001','Fixture','Red','Blue',9,8,9,8,'completed','red','points');
INSERT INTO public.bracket_matches(id,competition_id,category_name,round_number,match_position,athlete1_name) VALUES ('f4000000-0000-0000-0000-000000000005','f2000000-0000-0000-0000-000000000001','Fixture',2,1,'Red');
INSERT INTO public.bracket_matches(id,competition_id,category_name,round_number,match_position,athlete1_name,athlete2_name,bout_id,next_match_id,status,winner_name,loser_name) VALUES ('f4000000-0000-0000-0000-000000000004','f2000000-0000-0000-0000-000000000001','Fixture',1,1,'Red','Blue','f4000000-0000-0000-0000-000000000001','f4000000-0000-0000-0000-000000000005','completed','Red','Blue');
-- Keep this legacy club-ranking fixture explicitly non-Kyorugi: G45.16's exact Kyorugi mirror is tested independently in phase386-probes.sql.
INSERT INTO public.competition_final_results(competition_id,category_name,event_type,athlete_id,athlete_name,athlete_club,final_rank,medal,ranking_points_awarded,publish_status) VALUES ('f2000000-0000-0000-0000-000000000002','Fixture','Poomsae','f1000000-0000-0000-0000-000000000001','Red','Alpha',1,'gold',100,'draft'),('f2000000-0000-0000-0000-000000000002','Fixture','Poomsae','f1000000-0000-0000-0000-000000000005','Blue','Beta',2,'silver',70,'draft');
GRANT SELECT,INSERT,UPDATE,DELETE ON public.notifications TO authenticated,anon;
CREATE POLICY phase385_probe_notification ON public.notifications FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
SET ROLE authenticated;
DO $$
DECLARE owner uuid:='f1000000-0000-0000-0000-000000000001'; fed uuid:='f1000000-0000-0000-0000-000000000002'; fed2 uuid:='f1000000-0000-0000-0000-000000000003'; foreign_league uuid:='f1000000-0000-0000-0000-000000000005'; c uuid:='f2000000-0000-0000-0000-000000000001'; rc uuid:='f2000000-0000-0000-0000-000000000002'; claim uuid:='f5000000-0000-0000-0000-000000000001'; x jsonb; ct timestamptz; h text;
BEGIN
 PERFORM set_config('fixture.uid',owner::text,true);
 x:=public.phase384_appeal(c,claim,NULL,'create','{"protest_type":"score","description":"Synthetic","score_ref_id":"f4000000-0000-0000-0000-000000000003"}');ct:=(x->'row'->>'updated_at')::timestamptz;
 PERFORM set_config('fixture.uid',fed::text,true);
 x:=public.phase384_appeal(c,claim,ct,'review','{}');ct:=(x->'row'->>'updated_at')::timestamptz;
 x:=public.phase384_appeal(c,claim,ct,'decide','{"decision":"upheld","reason":"Synthetic","correction":{"red":"9","blue":"12","winner":"blue"}}');ct:=(x->'row'->>'updated_at')::timestamptz;
 BEGIN PERFORM public.phase385_reconcile(c,claim,ct,'preview',NULL);RAISE EXCEPTION 'Self correction';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.phase385_notify_claim(c,claim);RAISE EXCEPTION 'Pending correction sent';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',fed2::text,true);
 x:=public.phase385_reconcile(c,claim,ct,'preview',NULL);h:=x->>'hash';
 IF x->>'new_winner'<>'blue' OR length(h)<>64 THEN RAISE EXCEPTION 'Invalid preview';END IF;
 BEGIN PERFORM public.phase385_reconcile(c,claim,ct,'apply','bad');RAISE EXCEPTION 'Stale preview applied';EXCEPTION WHEN serialization_failure THEN NULL;END;
 x:=public.phase385_reconcile(c,claim,ct,'apply',h);
 IF x->'row'->>'phase384_correction_pending'<>'false' THEN RAISE EXCEPTION 'Pending not cleared';END IF;
 x:=public.phase385_reconcile(c,claim,ct,'apply',h);
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Replay not idempotent';END IF;
 x:=public.phase385_notify_claim(c,claim);
 x:=public.phase385_notify_claim(c,claim);
 IF x->>'replayed'<>'true' THEN RAISE EXCEPTION 'Duplicate notice';END IF;
 IF EXISTS(SELECT 1 FROM public.notifications WHERE type::text='appeal_decision') THEN RAISE EXCEPTION 'Notice visible to nonrecipient';END IF;
 PERFORM set_config('fixture.uid',owner::text,true);
 IF (SELECT count(*) FROM public.notifications WHERE type::text='appeal_decision')<>1 THEN RAISE EXCEPTION 'Recipient missing';END IF;
 BEGIN PERFORM public.refresh_club_medal_leaderboard(rc);RAISE EXCEPTION 'Foreign ranking';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('fixture.uid',foreign_league::text,true);
 PERFORM public.refresh_club_medal_leaderboard(rc);
 IF (SELECT total_points FROM public.club_medal_leaderboard WHERE competition_id=rc AND club_name='Alpha')<>100 THEN RAISE EXCEPTION 'Wrong points';END IF;
 PERFORM public.refresh_club_medal_leaderboard(rc);
 IF (SELECT count(*) FROM public.club_medal_leaderboard WHERE competition_id=rc)<>2 THEN RAISE EXCEPTION 'Duplicate clubs';END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT winner_side FROM public.match_scores WHERE id='f4000000-0000-0000-0000-000000000002')<>'blue' OR (SELECT blue_total_score FROM public.match_score_summary WHERE id='f4000000-0000-0000-0000-000000000003')<>12 OR (SELECT winner::text FROM public.referee_bouts WHERE id='f4000000-0000-0000-0000-000000000001')<>'blue' OR (SELECT athlete1_name FROM public.bracket_matches WHERE id='f4000000-0000-0000-0000-000000000005')<>'Blue' THEN RAISE EXCEPTION 'Partial propagation';END IF;
 IF (SELECT count(*) FROM public.phase385_reconciliation_receipts)<>1 OR (SELECT count(*) FROM public.phase385_notification_receipts)<>1 OR (SELECT count(*) FROM public.bracket_rollback_log)<>1 THEN RAISE EXCEPTION 'Audit mismatch';END IF;
 BEGIN UPDATE public.match_score_summary SET blue_total_score=999;RAISE EXCEPTION 'Source seal bypass';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SET ROLE anon;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.club_medal_leaderboard) OR EXISTS(SELECT 1 FROM public.notifications WHERE type::text='appeal_decision') THEN RAISE EXCEPTION 'Premature public disclosure';END IF;END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE385_PROBES_PASSED';
