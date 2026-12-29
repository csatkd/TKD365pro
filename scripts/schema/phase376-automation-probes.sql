BEGIN;
INSERT INTO auth.users(id) SELECT ('96000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,5)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase376.invalid','Synthetic '||n,
 (CASE WHEN n=1 THEN 'federation' WHEN n IN (2,3) THEN 'ligue' ELSE 'athlete' END)::public.federation_role,true,false,false
 FROM generate_series(1,5)n JOIN auth.users ON id=('96000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.competitions(id,name,created_by,published,registration_deadline) VALUES
 ('97000000-0000-0000-0000-000000000001','Scoped fixture','96000000-0000-0000-0000-000000000002',true,(CURRENT_DATE+7)::text),
 ('97000000-0000-0000-0000-000000000002','Other fixture','96000000-0000-0000-0000-000000000003',true,(CURRENT_DATE+7)::text);
INSERT INTO public.athletes(id,user_id,name,license_no,license_expiry_date) VALUES
 ('98000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000004','Synthetic A','P376-A',CURRENT_DATE+7),
 ('98000000-0000-0000-0000-000000000002','96000000-0000-0000-0000-000000000005','Synthetic B','P376-B',CURRENT_DATE+7);
INSERT INTO public.athlete_competition_entries(athlete_id,competition_id,entry_status) VALUES
 ('98000000-0000-0000-0000-000000000001','97000000-0000-0000-0000-000000000001','pending'),
 ('98000000-0000-0000-0000-000000000002','97000000-0000-0000-0000-000000000002','pending');
INSERT INTO public.tkd_events(id,title,event_status,date_start,registration_deadline) VALUES
 ('99000000-0000-0000-0000-000000000001','Fixture event','publié',CURRENT_DATE+14,CURRENT_DATE+7);
GRANT SELECT,UPDATE ON public.tkd_events TO authenticated;
CREATE POLICY phase376_probe_legacy ON public.tkd_events FOR ALL TO authenticated USING(true) WITH CHECK(true);
SET ROLE authenticated;
DO $$
DECLARE c uuid:='97000000-0000-0000-0000-000000000001'; a uuid:='98000000-0000-0000-0000-000000000001'; b uuid:='98000000-0000-0000-0000-000000000002'; e uuid:='99000000-0000-0000-0000-000000000001'; x jsonb;
BEGIN
 PERFORM set_config('fixture.uid','96000000-0000-0000-0000-000000000004',true);
 IF (SELECT registration_open FROM public.tkd_events WHERE id=e) THEN RAISE EXCEPTION 'Event open by default'; END IF;
 BEGIN UPDATE public.tkd_events SET registration_open=true WHERE id=e; RAISE EXCEPTION 'Unauthorized open'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase376_workflow_recipients(c); RAISE EXCEPTION 'Athlete accessed recipients'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase376_claim_email('license',a,a,CURRENT_DATE+7,7); RAISE EXCEPTION 'Unauthorized claim'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','96000000-0000-0000-0000-000000000002',true);
 IF (SELECT count(*) FROM public.phase376_workflow_recipients(c))<>1 THEN RAISE EXCEPTION 'Wrong recipient scope'; END IF;
 BEGIN PERFORM public.phase376_claim_email('registration',b,c,CURRENT_DATE+7,7); RAISE EXCEPTION 'Other athlete claim'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 x:=public.phase376_claim_email('registration',a,c,CURRENT_DATE+7,7);
 IF x->>'state' IS DISTINCT FROM 'acquired' THEN RAISE EXCEPTION 'Claim missing'; END IF;
 IF public.phase376_claim_email('registration',a,c,CURRENT_DATE+7,7)->>'state' IS DISTINCT FROM 'claimed' THEN RAISE EXCEPTION 'Duplicate acquired'; END IF;
 PERFORM set_config('fixture.uid','96000000-0000-0000-0000-000000000003',true);
 IF public.phase376_finish_email((x->>'id')::uuid,true) THEN RAISE EXCEPTION 'Foreign finish'; END IF;
 BEGIN PERFORM public.phase376_workflow_recipients(c); RAISE EXCEPTION 'Other league recipients'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','96000000-0000-0000-0000-000000000002',true);
 IF NOT public.phase376_finish_email((x->>'id')::uuid,false) THEN RAISE EXCEPTION 'Unknown delivery not recorded'; END IF;
 IF public.phase376_claim_email('registration',a,c,CURRENT_DATE+7,7)->>'state' IS DISTINCT FROM 'uncertain' THEN RAISE EXCEPTION 'Uncertain dispatch reclaimed'; END IF;
 PERFORM set_config('fixture.uid','96000000-0000-0000-0000-000000000001',true);
 UPDATE public.tkd_events SET registration_open=true WHERE id=e;
 BEGIN UPDATE public.tkd_events SET registration_close_at=statement_timestamp()-interval '1 hour' WHERE id=e; RAISE EXCEPTION 'Expired window accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 UPDATE public.tkd_events SET registration_open=false WHERE id=e;
 x:=public.phase376_claim_email('license',a,a,CURRENT_DATE+7,7);
 IF NOT public.phase376_finish_email((x->>'id')::uuid,true) THEN RAISE EXCEPTION 'Confirmed delivery not recorded'; END IF;
 IF public.phase376_claim_email('license',a,a,CURRENT_DATE+7,7)->>'state' IS DISTINCT FROM 'confirmed' THEN RAISE EXCEPTION 'Confirmed delivery reclaimed'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PHASE376_AUTOMATION_PROBES_PASSED';
