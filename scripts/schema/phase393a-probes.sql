-- Local synthetic proof only.
BEGIN;
DO $$
DECLARE g uuid;
BEGIN
 INSERT INTO public.grade_passages DEFAULT VALUES RETURNING id INTO g;
 IF NOT EXISTS(SELECT 1 FROM public.grade_passages WHERE id=g AND approval_status='soumis') THEN
  RAISE EXCEPTION 'Grade default mismatch';
 END IF;
 BEGIN
  EXECUTE 'UPDATE public.grade_passages SET approval_status = ''approved'' WHERE id = $1' USING g;
  RAISE EXCEPTION 'Competition status accepted for grade';
 EXCEPTION WHEN invalid_text_representation THEN NULL;
 END;
 IF has_table_privilege('authenticated','public.grade_passages','UPDATE') OR has_table_privilege('authenticated','public.grade_passages','INSERT') OR has_table_privilege('authenticated','public.grade_passages','DELETE') OR has_table_privilege('service_role','public.grade_passages','SELECT') THEN
  RAISE EXCEPTION 'Unexpected direct privilege';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_index WHERE indexrelid='public.phase393a_candidate_grade_passage_unique'::regclass AND indisunique AND indisvalid) THEN
  RAISE EXCEPTION 'Missing unique relation index';
 END IF;
END $$;

-- Synthetic jurisdiction matrix; all rows rolled back.
DO $$
DECLARE f uuid:=gen_random_uuid(); f2 uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); l2 uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); g uuid;
BEGIN
 INSERT INTO public.federations(id,name) VALUES(f,'Synthetic F1'),(f2,'Synthetic F2');
 INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES(l,'Synthetic L1','P393-L1','actif',f),(l2,'Synthetic L2','P393-L2','actif',f2);
 INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES(c,'Synthetic C1','P393-C1','actif',l),(c2,'Synthetic C2','P393-C2','actif',l2);
 INSERT INTO public.athletes(id,name,license_no,status,club_id) VALUES(a,'Synthetic A','P393-A','actif',c);
 INSERT INTO public.grade_passages(athlete_id,club_id,ligue_id,federation_id) VALUES(a,c,l,f) RETURNING id INTO g;
 BEGIN INSERT INTO public.grade_passages(athlete_id,club_id,ligue_id,federation_id) VALUES(a,c2,l2,f2); RAISE EXCEPTION 'Wrong club accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.grade_passages(athlete_id,club_id,ligue_id,federation_id) VALUES(a,c,l2,f2); RAISE EXCEPTION 'Wrong league accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.grade_passages(athlete_id,club_id,ligue_id,federation_id) VALUES(a,c,l,f2); RAISE EXCEPTION 'Wrong federation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.grade_passages(athlete_id,club_id) VALUES(a,c); RAISE EXCEPTION 'Incomplete chain accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.federations SET is_active=false WHERE id=f;
 BEGIN INSERT INTO public.grade_passages(athlete_id,club_id,ligue_id,federation_id) VALUES(a,c,l,f); RAISE EXCEPTION 'Inactive federation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.federations SET is_active=true WHERE id=f;
 UPDATE public.athletes SET club_id=c2 WHERE id=a;
 BEGIN UPDATE public.grade_passages SET club_id=c2,ligue_id=l2,federation_id=f2 WHERE id=g; RAISE EXCEPTION 'History rewritten'; EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.grade_passages SET notes='Historical record retained' WHERE id=g;
 IF NOT EXISTS(SELECT 1 FROM public.grade_passages WHERE id=g AND club_id=c AND ligue_id=l AND federation_id=f) THEN RAISE EXCEPTION 'Historical chain lost'; END IF;
 BEGIN DELETE FROM public.federations WHERE id=f; RAISE EXCEPTION 'Referenced federation deleted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;

 IF (SELECT count(*) FROM public.phase393a_affiliation_history WHERE grade_passage_id=g AND athlete_id=a AND club_id=c AND ligue_id=l AND federation_id=f)<>1 THEN RAISE EXCEPTION 'Missing historical observation'; END IF;
 BEGIN UPDATE public.phase393a_affiliation_history SET club_id=c2 WHERE grade_passage_id=g; RAISE EXCEPTION 'Observation overwritten'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN DELETE FROM public.phase393a_affiliation_history WHERE grade_passage_id=g; RAISE EXCEPTION 'Observation deleted'; EXCEPTION WHEN check_violation THEN NULL; END;
 IF has_table_privilege('authenticated','public.phase393a_affiliation_history','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('anon','public.phase393a_affiliation_history','SELECT') THEN RAISE EXCEPTION 'History exposed'; END IF;
 INSERT INTO public.grade_passages(athlete_id,club_id,ligue_id,federation_id) VALUES(a,c2,l2,f2);
 IF (SELECT count(*) FROM public.phase393a_affiliation_history WHERE athlete_id=a)<>2 THEN RAISE EXCEPTION 'Transfer observations missing'; END IF;
END $$;

-- A05.02.02-D: synthetic end-to-end transfer, rollback only.
DO $$
DECLARE f uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); actors uuid[]:=ARRAY[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()]; steps text[]:=ARRAY['origin_club','destination_club','origin_ligue','destination_ligue','federal']; i int;
BEGIN
 INSERT INTO public.federations(id,name) VALUES(f,'Transfer F');
 INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES(l,'Transfer L','P393-TL','actif',f),(m,'Transfer M','P393-TM','actif',f);
 INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES(c,'Transfer C','P393-TC','actif',l),(d,'Transfer D','P393-TD','actif',m);
 INSERT INTO public.athletes(id,name,license_no,status,club_id) VALUES(a,'Transfer A','P393-TA','actif',c);
 INSERT INTO auth.users(id) SELECT unnest(actors);
 FOR i IN 1..6 LOOP
 INSERT INTO public.user_profiles(id,email,role,is_active,is_independent_organizer,club_id,ligue_id) VALUES(actors[i],actors[i]::text||'@test.invalid',(CASE WHEN i<=2 THEN 'club' WHEN i<=4 THEN 'ligue' WHEN i=5 THEN 'federation' ELSE 'athlete' END)::public.federation_role,true,false,CASE i WHEN 1 THEN c::text WHEN 2 THEN d::text END,CASE WHEN i IN(1,3) THEN l::text WHEN i IN(2,4) THEN m::text END);
 END LOOP;
 INSERT INTO public.phase393a_transfer_requests(id,athlete_id,from_club_id,to_club_id,from_ligue_id,to_ligue_id,federation_id,requested_by) VALUES(req,a,c,d,l,m,f,actors[6]);
 BEGIN INSERT INTO public.phase393a_transfer_requests(id,athlete_id,from_club_id,to_club_id,from_ligue_id,to_ligue_id,federation_id,requested_by) VALUES(gen_random_uuid(),a,c,d,l,m,f,actors[6]); RAISE EXCEPTION 'Duplicate pending request accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM set_config('fixture.uid',actors[2]::text,true);
 BEGIN INSERT INTO public.phase393a_transfer_decisions(id,request_id,step,decision,actor_id,reason) VALUES(gen_random_uuid(),req,'destination_club','approve',actors[2],'test'); RAISE EXCEPTION 'Skipped step accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.phase393a_transfer_decisions(id,request_id,step,decision,actor_id,reason) VALUES(gen_random_uuid(),req,'origin_club','approve',actors[2],'test'); RAISE EXCEPTION 'Wrong club accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 FOR i IN 1..4 LOOP
 PERFORM set_config('fixture.uid',actors[i]::text,true);
 INSERT INTO public.phase393a_transfer_decisions(id,request_id,step,decision,actor_id,reason) VALUES(gen_random_uuid(),req,steps[i],'approve',actors[i],'test');
 END LOOP;
 PERFORM set_config('fixture.uid',actors[5]::text,true);
 BEGIN INSERT INTO public.phase393a_transfer_decisions(id,request_id,step,decision,actor_id,reason) VALUES(gen_random_uuid(),req,'federal','approve',actors[5],'test'); RAISE EXCEPTION 'Unbound federal actor accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.phase393a_federal_authority(actor_id,federation_id) VALUES(actors[5],f);
 PERFORM set_config('fixture.uid',actors[5]::text,true);
 BEGIN PERFORM public.phase393a_apply_transfer(req); RAISE EXCEPTION 'Incomplete approval applied'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.phase393a_transfer_decisions(id,request_id,step,decision,actor_id,reason) VALUES(gen_random_uuid(),req,'federal','approve',actors[5],'test');
 PERFORM public.phase393a_apply_transfer(req);
 PERFORM public.phase393a_apply_transfer(req);
 IF NOT EXISTS(SELECT 1 FROM public.athletes WHERE id=a AND club_id=d AND license_no='P393-TA') OR (SELECT count(*) FROM public.phase393a_transfer_effects WHERE request_id=req)<>1 THEN RAISE EXCEPTION 'Transfer effect mismatch'; END IF;
 INSERT INTO public.phase393a_transfer_requests(id,athlete_id,from_club_id,to_club_id,from_ligue_id,to_ligue_id,federation_id,requested_by) VALUES(gen_random_uuid(),a,d,c,m,l,f,actors[6]);
 IF has_function_privilege('authenticated','public.phase393a_apply_transfer(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Direct execution exposed'; END IF;
END $$;
ROLLBACK;
