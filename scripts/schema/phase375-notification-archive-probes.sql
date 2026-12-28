-- Synthetic only. Deliberately permit legacy generic INSERT/UPDATE/SELECT,
-- then verify Phase375 restrictive policies and content guard still hold.
BEGIN;
INSERT INTO auth.users(id) SELECT ('91000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,7)n;
INSERT INTO public.user_profiles(id,email,full_name,role,is_active,is_super_admin,is_independent_organizer)
 SELECT id,n::text||'@phase375.invalid','Synthetic '||n,
 (CASE WHEN n=1 THEN 'federation' WHEN n IN (2,3) THEN 'ligue' WHEN n IN (4,5) THEN 'athlete' ELSE 'arbitre' END)::public.federation_role,
 true,false,false
 FROM generate_series(1,7)n JOIN auth.users ON id=('91000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid;
INSERT INTO public.competitions(id,name,created_by,published,registration_deadline) VALUES
 ('92000000-0000-0000-0000-000000000001','Official fixture','91000000-0000-0000-0000-000000000002',true,(CURRENT_DATE+7)::text),
 ('92000000-0000-0000-0000-000000000002','Other fixture','91000000-0000-0000-0000-000000000003',true,(CURRENT_DATE+7)::text);
INSERT INTO public.athletes(id,user_id,name,license_no,license_expiry_date,insurance_expiry_date) VALUES
 ('93000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000004','Synthetic A','P375-A',CURRENT_DATE+7,CURRENT_DATE+15),
 ('93000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000005','Synthetic B','P375-B',CURRENT_DATE+7,CURRENT_DATE+15);
INSERT INTO public.athlete_competition_entries(athlete_id,competition_id,entry_status) VALUES
 ('93000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000001','pending');
INSERT INTO public.referee_assignments(competition_id,referee_id,assignment_status,discipline,availability_status) VALUES
 ('92000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000006','confirmed','kyorugi','available'),
 ('92000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000007','confirmed','kyorugi','available');
INSERT INTO public.kyorugi_match_pairings(id,competition_id,weight_category,age_category,gender,format,athlete1_name,athlete2_name,status) VALUES
 ('94000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000001','Fixture','Senior','H','knockout','A','B','completed');
-- Simulate historical permissive notifications policies only within this transaction.
GRANT SELECT,INSERT,UPDATE,DELETE ON public.notifications TO authenticated;
CREATE POLICY phase375_probe_legacy_notification ON public.notifications FOR ALL TO authenticated USING(true) WITH CHECK(true);
SET ROLE authenticated;
DO $p$
DECLARE
 c uuid:='92000000-0000-0000-0000-000000000001'; other uuid:='92000000-0000-0000-0000-000000000002';
 a uuid:='91000000-0000-0000-0000-000000000004'; b uuid:='91000000-0000-0000-0000-000000000005';
 m uuid:='94000000-0000-0000-0000-000000000001'; action uuid:='95000000-0000-0000-0000-000000000001';
 n uuid; n2 uuid; r jsonb; r2 jsonb; snapshot jsonb:=jsonb_build_object('id',m,'competition_id',c); affected integer;
BEGIN
 PERFORM set_config('fixture.uid',a::text,true);
 BEGIN PERFORM public.create_license_expiry_inapp_notification(a,'Fake','license',7,CURRENT_DATE+7); RAISE EXCEPTION 'Unauthorized expiry accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.notifications(user_id,type,title,message) VALUES(b,'license_expiry','Fake','Fake'); RAISE EXCEPTION 'Direct forgery accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','91000000-0000-0000-0000-000000000001',true);
 n:=public.create_license_expiry_inapp_notification(a,'Untrusted name','license',7,CURRENT_DATE+7);
 n2:=public.create_license_expiry_inapp_notification(a,'Other untrusted name','license',7,CURRENT_DATE+7);
 IF n IS NULL OR n IS DISTINCT FROM n2 THEN RAISE EXCEPTION 'Expiry replay mismatch'; END IF;
 BEGIN PERFORM public.create_license_expiry_inapp_notification(a,'Fake','license',8,CURRENT_DATE+8); RAISE EXCEPTION 'Wrong expiry accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF public.create_license_expiry_inapp_notification(a,'Fake','insurance',15,CURRENT_DATE+15) IS NULL THEN RAISE EXCEPTION 'Insurance missing'; END IF;
 PERFORM set_config('fixture.uid','91000000-0000-0000-0000-000000000003',true);
 BEGIN PERFORM public.create_competition_registration_inapp_notification(a,'Fake','Fake',c,7,CURRENT_DATE+7); RAISE EXCEPTION 'Other league accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','91000000-0000-0000-0000-000000000002',true);
 BEGIN PERFORM public.create_competition_registration_inapp_notification(b,'Fake','Fake',c,7,CURRENT_DATE+7); RAISE EXCEPTION 'Unregistered recipient accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 n2:=public.create_competition_registration_inapp_notification(a,'Fake','Fake competition',c,7,CURRENT_DATE+7);
 IF n2 IS NULL OR n2 IS DISTINCT FROM public.create_competition_registration_inapp_notification(a,'Fake again','Fake again',c,7,CURRENT_DATE+7) THEN RAISE EXCEPTION 'Registration replay mismatch'; END IF;
 PERFORM set_config('fixture.uid',b::text,true);
 IF EXISTS(SELECT 1 FROM public.notifications WHERE id IN(n,n2)) THEN RAISE EXCEPTION 'Cross-recipient managed notification exposed'; END IF;
 DELETE FROM public.notifications WHERE id=n; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>0 THEN RAISE EXCEPTION 'Cross-recipient deletion allowed'; END IF;
 PERFORM set_config('fixture.uid',a::text,true);
 UPDATE public.notifications SET is_read=true WHERE id=n; GET DIAGNOSTICS affected=ROW_COUNT; IF affected<>1 THEN RAISE EXCEPTION 'Read flag blocked'; END IF;
 BEGIN UPDATE public.notifications SET title='Fake' WHERE id=n; RAISE EXCEPTION 'Managed message mutated'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','91000000-0000-0000-0000-000000000007',true);
 BEGIN PERFORM public.record_live_score_conflict_archive(action,c,m,'kyorugi',true,'{"score":5}',snapshot); RAISE EXCEPTION 'Unassigned archive allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid','91000000-0000-0000-0000-000000000006',true);
 BEGIN PERFORM public.record_live_score_conflict_archive(action,c,m,'kyorugi',false,'{"score":5}',snapshot); RAISE EXCEPTION 'Unverified archive allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.record_live_score_conflict_archive(action,c,m,'kyorugi',true,'{"score":5}',snapshot);
 r2:=public.record_live_score_conflict_archive(action,c,m,'kyorugi',true,'{"score":5}',snapshot);
 IF r->>'audit_id' IS NULL OR r IS DISTINCT FROM r2 THEN RAISE EXCEPTION 'Archive replay mismatch'; END IF;
 BEGIN PERFORM public.record_live_score_conflict_archive(action,c,m,'kyorugi',true,'{"score":9}',snapshot); RAISE EXCEPTION 'Changed replay allowed'; EXCEPTION WHEN unique_violation THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.live_score_conflict_archive_audit) THEN RAISE EXCEPTION 'Archive exposed to referee'; END IF;
 PERFORM set_config('fixture.uid','91000000-0000-0000-0000-000000000001',true);
 IF (SELECT count(*) FROM public.live_score_conflict_archive_audit)<>1 THEN RAISE EXCEPTION 'Federal audit inaccessible'; END IF;
END
$p$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.notifications)<>3 OR (SELECT count(*) FROM public.phase375_notification_receipts)<>3 THEN RAISE EXCEPTION 'Notification deduplication failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.notifications WHERE title LIKE '%Fake%' OR message LIKE '%Fake%') THEN RAISE EXCEPTION 'Client text persisted'; END IF;
 IF (SELECT status FROM public.kyorugi_match_pairings WHERE id='94000000-0000-0000-0000-000000000001') IS DISTINCT FROM 'completed' THEN RAISE EXCEPTION 'Official match altered'; END IF;
 BEGIN UPDATE public.live_score_conflict_archive_audit SET verification_note='Tampered'; RAISE EXCEPTION 'Audit mutation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
SELECT 'PHASE375_NOTIFICATION_ARCHIVE_PROBES_PASSED';
