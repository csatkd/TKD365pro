-- Extension of rollback-only G29 fixture. All identities and documents are synthetic.
DECLARE
 third uuid:=gen_random_uuid(); learner1 uuid:=gen_random_uuid(); learner2 uuid:=gen_random_uuid();
 distinct_case uuid:=gen_random_uuid(); merge_case uuid:=gen_random_uuid(); stale_case uuid:=gen_random_uuid();
 source_lic uuid; next_lic uuid; s3 uuid:=gen_random_uuid(); proof text; source_snapshot jsonb; source_receipt_snapshot jsonb; result jsonb;
 e31 public.phase393a_identity_reconciliation_effects; cand public.phase393a_identity_reconciliation_cases;
BEGIN
 INSERT INTO auth.users(id) VALUES(third),(learner1),(learner2);
 INSERT INTO public.user_profiles(id,email,role,is_active,is_independent_organizer) VALUES(third,third::text||'@test.invalid','federation',true,false),(learner1,learner1::text||'@test.invalid','athlete',true,false),(learner2,learner2::text||'@test.invalid','athlete',true,false);
 INSERT INTO public.phase393a_federal_authority(actor_id,federation_id) VALUES(third,f);
 UPDATE public.athletes SET user_id=learner1 WHERE id=a;
 UPDATE public.athletes SET user_id=learner2 WHERE id=other_a;
 source_lic:=pg_temp.g29_issue(other_a,c,l,f,s1,actors,NULL);
 SELECT to_jsonb(x) INTO source_snapshot FROM public.phase393a_season_licenses x WHERE id=source_lic;
 SELECT to_jsonb(z),z.payload_sha256 INTO source_receipt_snapshot,proof FROM public.phase393a_license_issuance_receipts z WHERE license_id=source_lic;
 -- Emulate pre-existing historical ambiguity without modifying original documents.
 INSERT INTO public.phase393a_license_history(athlete_id,previous_license,observed_license)
 VALUES(other_a,'P393-G29-OLD','P393-G29-TAKEN'),(missing_a,'P393-G29-TAKEN','P393-G29-RECOVERED');
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 IF public.phase393a_resolve_license_identity(f,'P393-G29-OLD')->>'status'<>'unavailable' THEN RAISE EXCEPTION 'Ambiguous alias prematurely resolved'; END IF;
 INSERT INTO public.phase393a_identity_reconciliation_cases(id,federation_id,source_id,canonical_id,action,alias_key,reason,evidence_sha256)
 VALUES(distinct_case,f,other_a,missing_a,'distinct_persons','p393-g29-taken','Independent document evidence for two persons',repeat('a',64));
 BEGIN INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(distinct_case,'review','approved','self-review'); RAISE EXCEPTION 'Submitter reviewed own case'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 BEGIN INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(distinct_case,'final','approved','out of order'); RAISE EXCEPTION 'Final approved before review'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(distinct_case,'review','approved','Reviewed evidence');
 BEGIN INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(distinct_case,'final','approved','same reviewer'); RAISE EXCEPTION 'Reviewer performed final approval'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',third::text,true);
 INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(distinct_case,'final','approved','Distinct persons confirmed');
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_verified_identity_reconciliations WHERE case_id=distinct_case AND action='distinct_persons') OR public.phase393a_g31_root(other_a) IS DISTINCT FROM other_a THEN RAISE EXCEPTION 'Distinct persons incorrectly consolidated'; END IF;

 -- Same-person case: only final independent approval atomically publishes logical link.
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_identity_reconciliation_cases(id,federation_id,source_id,canonical_id,action,alias_key,reason,evidence_sha256)
 VALUES(merge_case,f,other_a,a,'same_person','p393-g29-old','Synthetic supporting evidence',repeat('b',64));
 BEGIN INSERT INTO public.phase393a_identity_reconciliation_effects(case_id) VALUES(merge_case); RAISE EXCEPTION 'Manual effect bypassed decisions'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(merge_case,'review','approved','Evidence reviewed');
 PERFORM set_config('fixture.uid',actors[5]::text,true);
 BEGIN INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(merge_case,'final','approved','foreign actor'); RAISE EXCEPTION 'Foreign federation approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',third::text,true);
 BEGIN
  INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(merge_case,'final','approved','test rollback');
  RAISE EXCEPTION USING ERRCODE='P3101',MESSAGE='synthetic rollback';
 EXCEPTION WHEN SQLSTATE 'P3101' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects WHERE case_id=merge_case) OR EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_decisions WHERE case_id=merge_case AND step='final') THEN RAISE EXCEPTION 'Final and link were not atomic'; END IF;
 INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(merge_case,'final','approved','Same natural person confirmed');
 SELECT * INTO STRICT e31 FROM public.phase393a_verified_identity_reconciliations WHERE case_id=merge_case;
 SELECT * INTO STRICT cand FROM public.phase393a_identity_reconciliation_cases WHERE id=merge_case;
 IF public.phase393a_g31_root(other_a) IS DISTINCT FROM a OR public.phase393a_g31_root(a) IS DISTINCT FROM a OR e31.payload_sha256 IS DISTINCT FROM public.phase393a_g31_effect_digest(e31) OR cand.payload_sha256 IS DISTINCT FROM public.phase393a_g31_case_digest(cand)
 OR NOT EXISTS(SELECT 1 FROM public.athletes WHERE id=other_a AND license_no='P393-G29-TAKEN') OR (SELECT to_jsonb(x) FROM public.phase393a_season_licenses x WHERE id=source_lic) IS DISTINCT FROM source_snapshot OR (SELECT to_jsonb(z) FROM public.phase393a_license_issuance_receipts z WHERE license_id=source_lic) IS DISTINCT FROM source_receipt_snapshot THEN RAISE EXCEPTION 'Reconciliation rewrote historical provenance'; END IF;
 BEGIN DELETE FROM public.phase393a_identity_reconciliation_effects WHERE case_id=merge_case; RAISE EXCEPTION 'Effect deleted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.phase393a_identity_reconciliation_decisions SET reason='rewritten' WHERE case_id=merge_case; RAISE EXCEPTION 'Decision rewritten'; EXCEPTION WHEN check_violation THEN NULL; END;
 result:=public.phase393a_resolve_license_identity(f,' p393-g29-old ');
 IF result->>'status'<>'resolved' OR result->>'athlete_id' IS DISTINCT FROM a::text OR result->>'lookup_kind'<>'reconciled_alias' THEN RAISE EXCEPTION 'Alias lineage did not resolve to canonical UUID'; END IF;
 IF public.phase393a_resolve_license_identity(f,'P393-G29-TAKEN') IS DISTINCT FROM jsonb_build_object('status','unavailable') THEN RAISE EXCEPTION 'Distinct person alias silently reassigned'; END IF;
 result:=public.phase393a_g31_resolve_by_document(f,source_lic,'P393-G29-TAKEN',proof);
 IF result->>'athlete_id' IS DISTINCT FROM a::text OR result->>'lookup_kind'<>'verified_document' THEN RAISE EXCEPTION 'Document-specific resolution failed'; END IF;
 result:=public.phase393a_g31_federal_patrimony(f,other_a);
 IF result->>'canonical_id' IS DISTINCT FROM a::text OR jsonb_array_length(result->'members')<>2 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(result->'members') m WHERE m->>'athlete_id'=other_a::text AND (m->'season_licenses') ? source_lic::text) THEN RAISE EXCEPTION 'Consolidated source sporting evidence not projected'; END IF;
 BEGIN UPDATE public.athletes SET license_no='P393-G31-ILLEGAL' WHERE id=other_a; RAISE EXCEPTION 'Consolidated source number rewritten'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.phase393a_identity_reconciliation_cases(federation_id,source_id,canonical_id,action,alias_key,reason,evidence_sha256) VALUES(f,missing_a,a,'same_person',NULL,'Conflicting distinct evidence',repeat('b',64)); RAISE EXCEPTION 'Distinct evidence ignored across cluster'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.phase393a_identity_reconciliation_cases(federation_id,source_id,canonical_id,action,reason,evidence_sha256) VALUES(f,a,other_a,'same_person','Cycle',repeat('b',64)); RAISE EXCEPTION 'Cycle accepted'; EXCEPTION WHEN check_violation THEN NULL; END;

 -- Freeze operations on original duplicate, preserve renewal through its older document.
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_license_seasons(id,federation_id,code,starts_on,ends_on,created_by) VALUES(s3,f,'G31-3',CURRENT_DATE+366,CURRENT_DATE+730,actors[3]);
 BEGIN PERFORM pg_temp.g29_issue(other_a,c,l,f,s3,actors,source_lic); RAISE EXCEPTION 'Secondary license issued'; EXCEPTION WHEN check_violation THEN NULL; END;
 next_lic:=pg_temp.g29_issue(a,c,l,f,s3,actors,source_lic);
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_season_licenses WHERE id=next_lic AND athlete_id=a AND license_no='p393-g29-new') THEN RAISE EXCEPTION 'Canonical renewal with source history failed'; END IF;

 -- Subject access is not inherited across distinct accounts.
 PERFORM set_config('fixture.uid',learner1::text,true);
 result:=public.phase392_history(a);
 IF jsonb_array_length(result#>'{identity_consolidation,members}')<>1 OR result#>>'{identity_consolidation,members,0,athlete_id}' IS DISTINCT FROM a::text THEN RAISE EXCEPTION 'Canonical passport leaked source account'; END IF;
 BEGIN PERFORM public.phase392_history(other_a); RAISE EXCEPTION 'Source passport leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',learner2::text,true);
 result:=public.phase392_history(other_a);
 IF jsonb_array_length(result#>'{identity_consolidation,members}')<>1 OR result#>>'{identity_consolidation,members,0,athlete_id}' IS DISTINCT FROM other_a::text THEN RAISE EXCEPTION 'Source passport lost or expanded access'; END IF;

 -- Stale evidence blocks final approval without creating an effect; independent rejection remains possible.
 INSERT INTO public.phase393a_license_history(athlete_id,previous_license,observed_license) VALUES(legacy_a,'P393-G31-SHARED','P393-G29-LEGACY'),(missing_a,'P393-G31-SHARED','P393-G29-RECOVERED');
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_identity_reconciliation_cases(id,federation_id,source_id,canonical_id,action,alias_key,reason,evidence_sha256)
 VALUES(stale_case,f,legacy_a,missing_a,'distinct_persons','p393-g31-shared','Stale review',repeat('c',64));
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(stale_case,'review','approved','Reviewed before change');
 UPDATE public.athletes SET club_id=c2 WHERE id=legacy_a;
 PERFORM set_config('fixture.uid',third::text,true);
 BEGIN INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(stale_case,'final','approved','stale proof'); RAISE EXCEPTION 'Stale snapshot approved'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.phase393a_identity_reconciliation_decisions(case_id,step,decision,reason) VALUES(stale_case,'final','rejected','New context requires new review');
 IF EXISTS(SELECT 1 FROM public.phase393a_identity_reconciliation_effects WHERE case_id=stale_case) THEN RAISE EXCEPTION 'Rejected reconciliation applied'; END IF;

 -- Anonymous role, no session and no login: exact historical document, minimal result.
 IF NOT has_function_privilege('anon','public.phase393a_public_license_check(uuid,text,text)','EXECUTE') OR has_table_privilege('anon','public.phase393a_identity_reconciliation_effects','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege('anon','public.phase393a_resolve_license_identity(uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.phase393a_g31_federal_patrimony(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Public boundary not minimal'; END IF;
 PERFORM set_config('fixture.uid','',true);
 EXECUTE 'SET LOCAL ROLE anon';
 result:=public.phase393a_public_license_check(source_lic,'P393-G29-TAKEN',proof);
 IF result IS DISTINCT FROM jsonb_build_object('status','verified','period','within_dates','current_entitlement_verified',false) THEN RAISE EXCEPTION 'Anonymous verification failed or leaked data'; END IF;
 IF public.phase393a_public_license_check(source_lic,'WRONG',proof) IS DISTINCT FROM jsonb_build_object('status','unavailable')
 OR public.phase393a_public_license_check(source_lic,'P393-G29-TAKEN',repeat('0',64)) IS DISTINCT FROM jsonb_build_object('status','unavailable')
 OR public.phase393a_public_license_check(gen_random_uuid(),'P393-G29-TAKEN',proof) IS DISTINCT FROM jsonb_build_object('status','unavailable') THEN RAISE EXCEPTION 'Incorrect public proof accepted'; END IF;
 BEGIN PERFORM public.phase393a_resolve_license_identity(f,'P393-G29-OLD'); RAISE EXCEPTION 'Anonymous identity enumeration enabled'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM public.phase393a_identity_reconciliation_cases; RAISE EXCEPTION 'Anonymous dossier read enabled'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
END;
