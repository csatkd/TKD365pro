-- Disposable rollback-only PostgreSQL proof. No historical or production records.
BEGIN;
CREATE FUNCTION pg_temp.g29_issue(a uuid,c uuid,l uuid,f uuid,s uuid,actors uuid[],prior uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE req uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); k uuid:=gen_random_uuid();
BEGIN
 PERFORM set_config('fixture.uid',actors[1]::text,true);
 INSERT INTO public.phase393a_license_requests(id,athlete_id,season_id,club_id,ligue_id,federation_id,request_kind,prior_license_id,evidence_sha256,requested_by)
 VALUES(req,a,s,c,l,f,CASE WHEN prior IS NULL THEN 'initial' ELSE 'renewal' END,prior,repeat('a',64),actors[1]);
 PERFORM public.phase393a_submit_license_batch(b,s,c,l,f,ARRAY[req]);
 PERFORM set_config('fixture.uid',actors[2]::text,true);
 INSERT INTO public.phase393a_license_batch_receipts(batch_id,received_by) VALUES(b,actors[2]);
 INSERT INTO public.phase393a_license_league_decisions(batch_id,request_id,decided_by,decision,reason) VALUES(b,req,actors[2],'approved','synthetic');
 INSERT INTO public.phase393a_license_league_forwardings(batch_id,forwarded_by) VALUES(b,actors[2]);
 PERFORM public.phase393a_consolidate_license_batches(k,s,l,f,ARRAY[b]);
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_license_federal_receipts(consolidation_id,received_by) VALUES(k,actors[3]);
 INSERT INTO public.phase393a_license_federal_decisions(consolidation_id,request_id,decided_by,decision,reason) VALUES(k,req,actors[3],'approved','synthetic');
 INSERT INTO public.phase393a_license_federal_closures(consolidation_id,closed_by) VALUES(k,actors[3]);
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 RETURN public.phase393a_issue_season_license(req);
END $$;
CREATE FUNCTION pg_temp.g29_case(a uuid,c uuid,l uuid,f uuid,actors uuid[],old_no text,new_no text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE q uuid:=gen_random_uuid();
BEGIN
 PERFORM set_config('fixture.uid',actors[1]::text,true);
 INSERT INTO public.phase393a_license_correction_cases(id,athlete_id,club_id,ligue_id,federation_id,observed_number,proposed_number,reason,evidence_sha256,requested_by)
 VALUES(q,a,c,l,f,old_no,new_no,'synthetic rectification',repeat('b',64),actors[1]);
 RETURN q;
END $$;
CREATE FUNCTION pg_temp.g29_approve(q uuid,actors uuid[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE i int; steps text[]:=ARRAY['league','federal_review','federal_final'];
BEGIN
 FOR i IN 1..3 LOOP
  PERFORM set_config('fixture.uid',actors[i+1]::text,true);
  INSERT INTO public.phase393a_license_correction_decisions(case_id,step,actor_id,decision,reason) VALUES(q,steps[i],actors[i+1],'approved','synthetic');
 END LOOP;
END $$;
DO $$
DECLARE f uuid:=gen_random_uuid(); f2 uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid();
 a uuid:=gen_random_uuid(); other_a uuid:=gen_random_uuid(); legacy_a uuid:=gen_random_uuid(); missing_a uuid:=gen_random_uuid();
 actors uuid[]:=ARRAY[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
 s1 uuid:=gen_random_uuid(); s2 uuid:=gen_random_uuid(); old_lic uuid; renewed uuid; g uuid; q uuid; q2 uuid; q3 uuid; qbad uuid; qreject uuid; qmissing uuid; i int;
 old_lic_snapshot jsonb; old_receipt_snapshot jsonb; grade_snapshot jsonb; original_registry_snapshot jsonb;
 e public.phase393a_license_correction_effects;
BEGIN
 INSERT INTO public.federations(id,name) VALUES(f,'G29 F'),(f2,'G29 alien F');
 INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES(l,'G29 L','P393-G29-L','actif',f);
 INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES(c,'G29 C','P393-G29-C','actif',l),(c2,'G29 other C','P393-G29-C2','actif',l);
 INSERT INTO public.athletes(id,name,license_no,status,club_id) VALUES(a,'G29 registered','P393-G29-OLD','actif',c),(other_a,'G29 other','P393-G29-TAKEN','actif',c),(legacy_a,'G29 legacy','P393-G29-LEGACY','actif',c),(missing_a,'G29 missing',NULL,'actif',c);
 INSERT INTO auth.users(id) SELECT unnest(actors);
 FOR i IN 1..5 LOOP
  INSERT INTO public.user_profiles(id,email,role,is_active,is_independent_organizer,club_id,ligue_id)
  VALUES(actors[i],actors[i]::text||'@test.invalid',(CASE WHEN i=1 THEN 'club' WHEN i=2 THEN 'ligue' ELSE 'federation' END)::public.federation_role,true,false,CASE WHEN i=1 THEN c::text END,CASE WHEN i<=2 THEN l::text END);
 END LOOP;
 INSERT INTO public.phase393a_federal_authority(actor_id,federation_id) VALUES(actors[3],f),(actors[4],f),(actors[5],f2);
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_license_seasons(id,federation_id,code,starts_on,ends_on,created_by) VALUES(s1,f,'G29-1',CURRENT_DATE-1,CURRENT_DATE+1,actors[3]),(s2,f,'G29-2',CURRENT_DATE+2,CURRENT_DATE+365,actors[3]);
 old_lic:=pg_temp.g29_issue(a,c,l,f,s1,actors,NULL);
 SELECT to_jsonb(x) INTO old_lic_snapshot FROM public.phase393a_season_licenses x WHERE id=old_lic;
 SELECT to_jsonb(x) INTO old_receipt_snapshot FROM public.phase393a_license_issuance_receipts x WHERE license_id=old_lic;
 SELECT to_jsonb(x)-'license_no' INTO original_registry_snapshot FROM public.phase393a_national_license_numbers x WHERE athlete_id=a;
 INSERT INTO public.grade_passages(athlete_id,club_id,ligue_id,federation_id) VALUES(a,c,l,f) RETURNING id INTO g;
 SELECT to_jsonb(x) INTO grade_snapshot FROM public.grade_passages x WHERE id=g;
 q:=pg_temp.g29_case(a,c,l,f,actors,'P393-G29-OLD','P393-G29-NEW');
 BEGIN PERFORM public.phase393a_apply_license_correction(q); RAISE EXCEPTION 'Club execution accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 BEGIN PERFORM public.phase393a_apply_license_correction(q); RAISE EXCEPTION 'Incomplete case accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM pg_temp.g29_approve(q,actors);
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 BEGIN PERFORM public.phase393a_apply_license_correction(q); RAISE EXCEPTION 'Reviewer executed own review'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',actors[5]::text,true);
 BEGIN PERFORM public.phase393a_apply_license_correction(q); RAISE EXCEPTION 'Foreign federation executed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 UPDATE public.user_profiles SET is_active=false WHERE id=actors[4];
 BEGIN PERFORM public.phase393a_apply_license_correction(q); RAISE EXCEPTION 'Inactive executor accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.user_profiles SET is_active=true WHERE id=actors[4];
 BEGIN UPDATE public.phase393a_national_license_numbers SET license_no='P393-G29-TAMPER' WHERE athlete_id=a; RAISE EXCEPTION 'Direct registry rewrite'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.athletes SET license_no='P393-G29-TAMPER' WHERE id=a; RAISE EXCEPTION 'Direct athlete rewrite'; EXCEPTION WHEN check_violation THEN NULL; END;
 -- Force rollback of a successful application, then retry on an unchanged case.
 BEGIN
  PERFORM public.phase393a_apply_license_correction(q);
  RAISE EXCEPTION USING ERRCODE='P2901',MESSAGE='synthetic rollback';
 EXCEPTION WHEN SQLSTATE 'P2901' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects WHERE case_id=q)
 OR NOT EXISTS(SELECT 1 FROM public.athletes WHERE id=a AND license_no='P393-G29-OLD')
 OR NOT EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers WHERE athlete_id=a AND license_no='P393-G29-OLD') THEN RAISE EXCEPTION 'Failed correction survived rollback'; END IF;
 IF public.phase393a_apply_license_correction(q) IS DISTINCT FROM q OR public.phase393a_apply_license_correction(q) IS DISTINCT FROM q THEN RAISE EXCEPTION 'Replay failed'; END IF;
 SELECT * INTO STRICT e FROM public.phase393a_license_correction_effects WHERE case_id=q;
 IF e.previous_number<>'P393-G29-OLD' OR e.previous_registry_number<>'P393-G29-OLD' OR e.new_number<>'P393-G29-NEW' OR e.applied_by<>actors[4] OR e.payload_sha256 IS DISTINCT FROM public.phase393a_correction_digest(e) THEN RAISE EXCEPTION 'Receipt mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_status WHERE case_id=q AND status='applied')
 OR NOT EXISTS(SELECT 1 FROM public.athletes WHERE id=a AND club_id=c AND license_no='P393-G29-NEW')
 OR NOT EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers x WHERE athlete_id=a AND license_no='P393-G29-NEW' AND to_jsonb(x)-'license_no'=original_registry_snapshot)
 OR (SELECT count(*) FROM public.phase393a_license_history WHERE athlete_id=a AND previous_license='P393-G29-OLD' AND observed_license='P393-G29-NEW')<>1 THEN RAISE EXCEPTION 'Correction state or identity mismatch'; END IF;
 BEGIN UPDATE public.phase393a_license_correction_effects SET payload_sha256=repeat('f',64) WHERE case_id=q; RAISE EXCEPTION 'Seal rewritten'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN DELETE FROM public.phase393a_license_correction_effects WHERE case_id=q; RAISE EXCEPTION 'Effect deleted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.athletes SET license_no=' p393-g29-old ' WHERE id=other_a; RAISE EXCEPTION 'Retired alias reused'; EXCEPTION WHEN check_violation THEN NULL; END;
 -- Closed G27 registration and a real renewal after correction.
 renewed:=pg_temp.g29_issue(a,c,l,f,s2,actors,old_lic);
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_season_licenses WHERE id=renewed AND athlete_id=a AND license_no='P393-G29-NEW')
 OR (SELECT to_jsonb(x) FROM public.phase393a_season_licenses x WHERE id=old_lic) IS DISTINCT FROM old_lic_snapshot
 OR (SELECT to_jsonb(x) FROM public.phase393a_license_issuance_receipts x WHERE license_id=old_lic) IS DISTINCT FROM old_receipt_snapshot
 OR (SELECT to_jsonb(x) FROM public.grade_passages x WHERE id=g) IS DISTINCT FROM grade_snapshot THEN RAISE EXCEPTION 'Historical sporting asset or renewal changed'; END IF;
 -- A second corrected case can be opened; spelling-only correction stays canonical.
 q2:=pg_temp.g29_case(a,c,l,f,actors,'P393-G29-NEW','p393-g29-new');
 PERFORM pg_temp.g29_approve(q2,actors);
 PERFORM public.phase393a_apply_license_correction(q2);
 IF public.phase393a_number_retired('P393-G29-NEW') OR NOT public.phase393a_number_retired('P393-G29-OLD') THEN RAISE EXCEPTION 'Alias reservation mismatch'; END IF;
 q3:=pg_temp.g29_case(a,c,l,f,actors,'p393-g29-new','P393-G29-OLD');
 PERFORM pg_temp.g29_approve(q3,actors);
 BEGIN PERFORM public.phase393a_apply_license_correction(q3); RAISE EXCEPTION 'Retired alias reinstated'; EXCEPTION WHEN unique_violation THEN NULL; END;
 -- Rejection permits a fresh case. A legacy correction does not invent a federal license authorization.
 qreject:=pg_temp.g29_case(legacy_a,c,l,f,actors,'P393-G29-LEGACY','P393-G29-REJECTED');
 PERFORM set_config('fixture.uid',actors[2]::text,true);
 INSERT INTO public.phase393a_license_correction_decisions(case_id,step,actor_id,decision,reason) VALUES(qreject,'league',actors[2],'rejected','synthetic');
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 BEGIN PERFORM public.phase393a_apply_license_correction(qreject); RAISE EXCEPTION 'Rejected case applied'; EXCEPTION WHEN check_violation THEN NULL; END;
 qbad:=pg_temp.g29_case(legacy_a,c,l,f,actors,'P393-G29-LEGACY','P393-G29-TAKEN');
 PERFORM pg_temp.g29_approve(qbad,actors);
 BEGIN PERFORM public.phase393a_apply_license_correction(qbad); RAISE EXCEPTION 'Collision applied'; EXCEPTION WHEN unique_violation THEN NULL; END;
 qmissing:=pg_temp.g29_case(missing_a,c,l,f,actors,NULL,'P393-G29-RECOVERED');
 PERFORM pg_temp.g29_approve(qmissing,actors);
 UPDATE public.athletes SET club_id=c2 WHERE id=missing_a;
 BEGIN PERFORM public.phase393a_apply_license_correction(qmissing); RAISE EXCEPTION 'Stale territory applied'; EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.athletes SET club_id=c WHERE id=missing_a;
 PERFORM public.phase393a_apply_license_correction(qmissing);
 IF EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers WHERE athlete_id=missing_a)
 OR NOT EXISTS(SELECT 1 FROM public.athletes WHERE id=missing_a AND license_no='P393-G29-RECOVERED') THEN RAISE EXCEPTION 'Legacy correction invented an authorization'; END IF;
 BEGIN UPDATE public.athletes SET license_no='P393-G29-BYPASS' WHERE id=missing_a; RAISE EXCEPTION 'Corrected legacy identity rewritten'; EXCEPTION WHEN check_violation THEN NULL; END;
 IF (SELECT count(*) FROM public.phase393a_license_correction_effects)<>3 OR EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects WHERE case_id IN(q3,qbad,qreject)) THEN RAISE EXCEPTION 'Unapproved effects persisted'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r WHERE
 has_table_privilege(r,'public.phase393a_license_correction_effects','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 OR has_table_privilege(r,'public.phase393a_license_correction_status','SELECT')
 OR has_function_privilege(r,'public.phase393a_apply_license_correction(uuid)','EXECUTE')) THEN RAISE EXCEPTION 'Correction privileges exposed'; END IF;
END $$;
ROLLBACK;
SELECT 'PHASE393A_G29_PROBES_PASSED';
