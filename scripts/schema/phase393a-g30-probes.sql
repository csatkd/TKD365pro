-- G30 extension of the rollback-only G29 scenario, after all its assertions.
DECLARE
 cancel_id uuid:=gen_random_uuid(); cancel2 uuid:=gen_random_uuid(); cancel3 uuid:=gen_random_uuid(); cancel4 uuid:=gen_random_uuid(); q4 uuid; fresh uuid;
 subject_user uuid:=gen_random_uuid(); payload jsonb; old_hash text; d public.phase393a_license_cancellation_decisions; r public.phase393a_license_cancellation_requests;
BEGIN
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 IF (SELECT count(*) FROM public.phase393a_verified_license_aliases WHERE case_id=q)<>2
 OR (SELECT count(*) FROM public.phase393a_verified_license_aliases WHERE case_id=q2)<>2
 OR EXISTS(SELECT 1 FROM public.phase393a_license_aliases WHERE case_id=qmissing)
 OR EXISTS(SELECT 1 FROM public.phase393a_license_aliases v WHERE v.payload_sha256 IS DISTINCT FROM public.phase393a_alias_digest(v))
 THEN RAISE EXCEPTION 'G30 alias lineage or seal mismatch'; END IF;
 BEGIN UPDATE public.phase393a_license_aliases SET alias_number='forged' WHERE case_id=q; RAISE EXCEPTION 'Alias overwritten'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN DELETE FROM public.phase393a_license_aliases WHERE case_id=q; RAISE EXCEPTION 'Alias deleted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.phase393a_license_aliases(case_id,source_kind) VALUES(qmissing,'athlete'); RAISE EXCEPTION 'Blank alias accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 payload:=public.phase393a_resolve_license_identity(f,' p393-g29-old ');
 IF payload->>'status'<>'resolved' OR payload->>'athlete_id' IS DISTINCT FROM a::text OR payload->>'current_number'<>'p393-g29-new' OR payload->>'lookup_kind'<>'historical_alias' OR payload->>'registered'<>'true' THEN RAISE EXCEPTION 'Historical alias resolution mismatch'; END IF;
 payload:=public.phase393a_resolve_license_identity(f,'P393-G29-NEW');
 IF payload->>'status'<>'resolved' OR payload->>'lookup_kind'<>'current' THEN RAISE EXCEPTION 'Current canonical resolution mismatch'; END IF;
 payload:=public.phase393a_resolve_license_identity(f,'P393-G29-RECOVERED');
 IF payload->>'status'<>'resolved' OR payload->>'registered'<>'false' THEN RAISE EXCEPTION 'Legacy correction falsely registered or inaccessible'; END IF;
 IF public.phase393a_resolve_license_identity(f,'P393-G29-LEGACY') IS DISTINCT FROM jsonb_build_object('status','unavailable') THEN RAISE EXCEPTION 'Unverified historical observation resolved'; END IF;
 SELECT payload_sha256 INTO STRICT old_hash FROM public.phase393a_license_issuance_receipts WHERE license_id=old_lic;
 payload:=public.phase393a_verify_historical_license(f,old_lic,'P393-G29-OLD',old_hash);
 IF payload->>'status'<>'verified' OR payload->>'current_entitlement_verified'<>'false' OR payload->>'license_id' IS DISTINCT FROM old_lic::text THEN RAISE EXCEPTION 'Historical issuance verification failed'; END IF;
 IF public.phase393a_verify_historical_license(f,old_lic,'p393-g29-new',old_hash)->>'status'<>'unavailable' OR public.phase393a_verify_historical_license(f,old_lic,'P393-G29-OLD',repeat('0',64))->>'status'<>'unavailable' THEN RAISE EXCEPTION 'Wrong number or receipt verified'; END IF;
 PERFORM set_config('fixture.uid',actors[5]::text,true);
 BEGIN PERFORM public.phase393a_resolve_license_identity(f,'P393-G29-OLD'); RAISE EXCEPTION 'Foreign federation resolved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.phase393a_resolve_license_identity(f2,'P393-G29-OLD') IS DISTINCT FROM jsonb_build_object('status','unavailable') OR public.phase393a_verify_historical_license(f2,old_lic,'P393-G29-OLD',old_hash)->>'status'<>'unavailable' THEN RAISE EXCEPTION 'Foreign federation identity or document leaked'; END IF;
 PERFORM set_config('fixture.uid',actors[1]::text,true);
 BEGIN PERFORM public.phase393a_verify_historical_license(f,old_lic,'P393-G29-OLD',old_hash); RAISE EXCEPTION 'Club acquired federal lookup'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

 -- Synthetic pre-existing ambiguous observation: preserve both candidates, never auto-select.
 INSERT INTO public.phase393a_license_history(athlete_id,previous_license,observed_license) VALUES(other_a,'P393-G29-OLD','P393-G29-TAKEN');
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 IF public.phase393a_resolve_license_identity(f,'P393-G29-OLD') IS DISTINCT FROM jsonb_build_object('status','unavailable') THEN RAISE EXCEPTION 'Ambiguous alias resolved'; END IF;
 IF public.phase393a_verify_historical_license(f,old_lic,'P393-G29-OLD',old_hash)->>'status'<>'verified' THEN RAISE EXCEPTION 'Historical document improperly invalidated by ambiguity'; END IF;

 -- Existing authenticated passport: same subject UUID and all prior fields.
 INSERT INTO auth.users(id) VALUES(subject_user);
 INSERT INTO public.user_profiles(id,email,role,is_active,is_independent_organizer) VALUES(subject_user,subject_user::text||'@test.invalid','athlete',true,false);
 UPDATE public.athletes SET user_id=subject_user WHERE id=a;
 PERFORM set_config('fixture.uid',subject_user::text,true);
 payload:=public.phase392_history(a);
 IF payload#>>'{license_lineage,athlete_id}' IS DISTINCT FROM a::text OR payload#>>'{athlete,license}'<>'p393-g29-new'
 OR jsonb_array_length(payload#>'{license_lineage,aliases}')<>4 OR jsonb_array_length(payload#>'{license_lineage,season_licenses}')<>2 OR NOT (payload ? 'grades' AND payload ? 'competitions' AND payload ? 'milestones') THEN RAISE EXCEPTION 'Passport continuity mismatch'; END IF;
 BEGIN PERFORM public.phase392_history(other_a); RAISE EXCEPTION 'Foreign subject passport exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',actors[5]::text,true);
 BEGIN PERFORM public.phase393a_passport_license_lineage(a); RAISE EXCEPTION 'Passport alias scope bypassed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

 -- The previously authorized retired-number case is really blocked.
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_license_cancellation_requests(id,case_id,reason,evidence_sha256) VALUES(cancel_id,q3,'Retired number conflict',repeat('d',64));
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_status WHERE case_id=q3 AND status='cancellation_pending') THEN RAISE EXCEPTION 'Cancellation pending not reflected'; END IF;
 BEGIN INSERT INTO public.phase393a_license_cancellation_decisions(cancellation_id,decision,reason) VALUES(cancel_id,'approved','same actor'); RAISE EXCEPTION 'Self-approved cancellation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 INSERT INTO public.phase393a_license_cancellation_decisions(cancellation_id,decision,reason) VALUES(cancel_id,'approved','Independent confirmation');
 SELECT * INTO STRICT r FROM public.phase393a_license_cancellation_requests WHERE id=cancel_id;
 SELECT * INTO STRICT d FROM public.phase393a_license_cancellation_decisions WHERE cancellation_id=cancel_id;
 IF r.blocker<>'number_unavailable' OR d.blocker_at_decision<>r.blocker OR d.decided_by=r.requested_by OR r.payload_sha256 IS DISTINCT FROM public.phase393a_g30_cancellation_request_digest(r)
 OR d.payload_sha256 IS DISTINCT FROM public.phase393a_g30_cancellation_decision_digest(d)
 OR NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_status WHERE case_id=q3 AND status='cancelled') OR (SELECT count(*) FROM public.phase393a_license_correction_decisions WHERE case_id=q3 AND decision='approved')<>3 THEN RAISE EXCEPTION 'Cancellation proof or original decisions mismatch'; END IF;
 BEGIN UPDATE public.phase393a_license_cancellation_decisions SET reason='tamper' WHERE cancellation_id=cancel_id; RAISE EXCEPTION 'Cancellation decision rewritten'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM public.phase393a_apply_license_correction(q3); RAISE EXCEPTION 'Cancelled correction applied'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.phase393a_license_cancellation_requests(case_id,reason,evidence_sha256) VALUES(q,'already applied',repeat('d',64)); RAISE EXCEPTION 'Applied case cancellation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 fresh:=pg_temp.g29_case(a,c,l,f,actors,'p393-g29-new','P393-G30-FRESH');
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 BEGIN PERFORM public.phase393a_apply_license_correction(fresh); RAISE EXCEPTION 'Replacement inherited approvals'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM pg_temp.g29_approve(fresh,actors);
 PERFORM public.phase393a_apply_license_correction(fresh);
 IF public.phase393a_resolve_license_identity(f,'P393-G29-NEW')->>'current_number'<>'P393-G30-FRESH' THEN RAISE EXCEPTION 'Multi-hop alias resolution failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_effects WHERE case_id=q3) OR (SELECT to_jsonb(x) FROM public.phase393a_season_licenses x WHERE id=old_lic) IS DISTINCT FROM old_lic_snapshot OR (SELECT to_jsonb(x) FROM public.phase393a_license_issuance_receipts x WHERE license_id=old_lic) IS DISTINCT FROM old_receipt_snapshot THEN RAISE EXCEPTION 'Cancellation rewrote sporting heritage'; END IF;

 -- Rejected cancellation is immutable and permits a new review, not a new correction.
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_license_cancellation_requests(id,case_id,reason,evidence_sha256) VALUES(cancel2,qbad,'First review',repeat('d',64));
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 INSERT INTO public.phase393a_license_cancellation_decisions(cancellation_id,decision,reason) VALUES(cancel2,'rejected','Review declined');
 IF public.phase393a_g30_cancellation_state(qbad) IS NOT NULL THEN RAISE EXCEPTION 'Rejected review not closed'; END IF;
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_license_cancellation_requests(id,case_id,reason,evidence_sha256) VALUES(cancel3,qbad,'Second review',repeat('e',64));
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 INSERT INTO public.phase393a_license_cancellation_decisions(cancellation_id,decision,reason) VALUES(cancel3,'approved','Obstacle confirmed');

 -- If a territorial obstacle disappears during review, approval must fail; reject review then execute.
 q4:=pg_temp.g29_case(other_a,c,l,f,actors,'P393-G29-TAKEN','P393-G30-OTHER');
 PERFORM pg_temp.g29_approve(q4,actors);
 BEGIN INSERT INTO public.phase393a_license_cancellation_requests(case_id,reason,evidence_sha256) VALUES(q4,'Not blocked',repeat('d',64)); RAISE EXCEPTION 'Executable case cancellation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.athletes SET club_id=c2 WHERE id=other_a;
 PERFORM set_config('fixture.uid',actors[3]::text,true);
 INSERT INTO public.phase393a_license_cancellation_requests(id,case_id,reason,evidence_sha256) VALUES(cancel4,q4,'Territory changed',repeat('d',64));
 UPDATE public.athletes SET club_id=c WHERE id=other_a;
 PERFORM set_config('fixture.uid',actors[4]::text,true);
 BEGIN INSERT INTO public.phase393a_license_cancellation_decisions(cancellation_id,decision,reason) VALUES(cancel4,'approved','Obstacle cleared'); RAISE EXCEPTION 'Removed blocker accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM public.phase393a_apply_license_correction(q4); RAISE EXCEPTION 'Pending cancellation bypassed'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.phase393a_license_cancellation_decisions(cancellation_id,decision,reason) VALUES(cancel4,'rejected','Original territory restored');
 PERFORM public.phase393a_apply_license_correction(q4);
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_status WHERE case_id=q4 AND status='applied') THEN RAISE EXCEPTION 'Restored correction not applied'; END IF;
 IF (SELECT count(*) FROM public.phase393a_license_lookup_audit WHERE outcome='resolved')<4 OR EXISTS(SELECT 1 FROM public.phase393a_license_lookup_audit v WHERE (outcome='unavailable' AND athlete_id IS NOT NULL) OR v.payload_sha256 IS DISTINCT FROM public.phase393a_lookup_digest(v)) THEN RAISE EXCEPTION 'Lookup audit mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) u WHERE
 has_table_privilege(u,'public.phase393a_license_aliases','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 OR has_table_privilege(u,'public.phase393a_license_lookup_audit','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 OR has_table_privilege(u,'public.phase393a_license_cancellation_requests','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 OR has_table_privilege(u,'public.phase393a_license_cancellation_decisions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
 OR has_function_privilege(u,'public.phase393a_resolve_license_identity(uuid,text)','EXECUTE')
 OR has_function_privilege(u,'public.phase393a_verify_historical_license(uuid,uuid,text,text)','EXECUTE')
 OR has_function_privilege(u,'public.phase393a_passport_license_lineage(uuid)','EXECUTE')) THEN RAISE EXCEPTION 'G30 internal boundary exposed'; END IF;
END;
