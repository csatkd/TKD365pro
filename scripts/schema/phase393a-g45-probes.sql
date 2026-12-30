BEGIN;
DO $$
DECLARE f uuid:=gen_random_uuid(); foreign_f uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); l2 uuid:=gen_random_uuid(); l3 uuid:=gen_random_uuid();
 c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid(); c4 uuid:=gen_random_uuid();
 m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid(); n integer; tx_before integer; audit_before integer;
 a uuid[]:=ARRAY(SELECT gen_random_uuid() FROM generate_series(1,9));
 b1 uuid:=gen_random_uuid(); t1 uuid:=gen_random_uuid(); pending_id uuid:=gen_random_uuid(); bid uuid; uid uuid;
 rev uuid; rollback_id uuid:=gen_random_uuid(); token uuid:=gen_random_uuid(); other_token uuid:=gen_random_uuid(); template_id uuid; ans jsonb; snap jsonb;
BEGIN
 INSERT INTO public.federations(id,name) VALUES(f,'G45 synthetic F'),(foreign_f,'G45 synthetic other F');
 INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES
  (l,'G45 L','G45-L1','actif',f),(l2,'G45 L2','G45-L2','actif',f),(l3,'G45 L3','G45-L3','actif',foreign_f);
 INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES
  (c1,'G45 C1','G45-C1','actif',l),(c2,'G45 C2','G45-C2','actif',l),(c3,'G45 C3','G45-C3','actif',l2),(c4,'G45 C4','G45-C4','actif',l3);
 INSERT INTO public.club_members(id,club_id,full_name,date_of_birth) VALUES
  (m1,c1,'Synthetic minor A',CURRENT_DATE-interval '12 years'),(m2,c2,'Synthetic minor B',CURRENT_DATE-interval '12 years');
 INSERT INTO auth.users(id) SELECT unnest(a);
 FOR i IN 1..9 LOOP
  INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer,club_id,ligue_id)
   VALUES(a[i],a[i]::text||'@g45.invalid',
    (CASE WHEN i IN(1,2,6,9) THEN 'club' WHEN i IN(3,8) THEN 'ligue' WHEN i IN(4,7) THEN 'federation' ELSE 'athlete' END)::public.federation_role,
    i<>6,false,i=9,CASE WHEN i IN(1,6,9) THEN c1::text WHEN i=2 THEN c2::text END,
    CASE WHEN i IN(1,2,3,6,9) THEN l::text WHEN i=8 THEN l3::text END);
 END LOOP;
 INSERT INTO public.phase393a_federal_authority(actor_id,federation_id) VALUES(a[4],f),(a[7],foreign_f);
 PERFORM set_config('fixture.uid',a[1]::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF (SELECT count(*) FROM public.g45_finance_clubs())<>1 OR NOT (SELECT can_write FROM public.g45_finance_clubs()) THEN RAISE EXCEPTION 'G45 own scope'; END IF;
 IF public.g45_finance_book(t1,c1,'2025-01-04','cotisation','cotisations','Synthetic membership',200,'confirme',NULL,NULL,m1)<>t1 THEN RAISE EXCEPTION 'G45 book'; END IF;
 IF public.g45_finance_book(t1,c1,'2025-01-04','cotisation','cotisations','Synthetic membership',200,'confirme',NULL,NULL,m1)<>t1 OR (SELECT count(*) FROM public.club_transactions)<>1 THEN RAISE EXCEPTION 'G45 idempotency'; END IF;
 BEGIN PERFORM public.g45_finance_book(t1,c1,'2025-01-04','cotisation','cotisations','Synthetic membership',201,'confirme',NULL,NULL,m1); RAISE EXCEPTION 'G45 changed replay'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- A successful write and its audit row must roll back together if the caller's transaction aborts.
 -- The journal is intentionally not readable by authenticated; measure it as fixture owner.
 EXECUTE 'RESET ROLE';
 SELECT count(*) INTO tx_before FROM public.club_transactions;
 SELECT count(*) INTO audit_before FROM public.phase393a_g45_finance_journal;
 EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN
  PERFORM public.g45_finance_book(rollback_id,c1,'2025-01-08','revenu','autre','Rollback sentinel',37,'confirme',NULL,NULL,NULL);
  RAISE EXCEPTION 'G45 rollback sentinel';
 EXCEPTION WHEN raise_exception THEN NULL;
 END;
 EXECUTE 'RESET ROLE';
 IF EXISTS(SELECT 1 FROM public.club_transactions WHERE id=rollback_id) OR
    (SELECT count(*) FROM public.club_transactions)<>tx_before OR
    (SELECT count(*) FROM public.phase393a_g45_finance_journal)<>audit_before THEN
  RAISE EXCEPTION 'G45 transaction and audit were not rolled back atomically';
 END IF;
 EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM public.g45_finance_book(gen_random_uuid(),c2,'2025-01-04','cotisation','cotisations','Foreign',200,'confirme',NULL,NULL,NULL); RAISE EXCEPTION 'G45 club spoof'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.g45_finance_book(gen_random_uuid(),c1,'2025-01-04','cotisation','cotisations','Foreign minor',200,'confirme',NULL,NULL,m2); RAISE EXCEPTION 'G45 minor spoof'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.club_transactions(club_id,year,month,transaction_date,type,label,amount,created_by) VALUES(c1,2025,1,'2025-01-05','revenu','Bypass',2,a[1]); RAISE EXCEPTION 'G45 direct create'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.club_transactions SET amount=1 WHERE id=t1; RAISE EXCEPTION 'G45 direct edit'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.club_transactions WHERE id=t1; RAISE EXCEPTION 'G45 physical delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.club_budgets(id,club_id,year,month,label,allocated_amount,created_by) VALUES(b1,c1,2025,2,'Synthetic budget',10,a[1]);
 UPDATE public.club_budgets SET allocated_amount=20 WHERE id=b1;
 -- Budget ownership and creator are immutable even for the owning club actor.
 BEGIN UPDATE public.club_budgets SET club_id=c2 WHERE id=b1; RAISE EXCEPTION 'G45 budget club reassignment'; EXCEPTION WHEN insufficient_privilege OR object_not_in_prerequisite_state THEN NULL; END;
 BEGIN UPDATE public.club_budgets SET created_by=a[2] WHERE id=b1; RAISE EXCEPTION 'G45 budget creator reassignment'; EXCEPTION WHEN insufficient_privilege OR object_not_in_prerequisite_state THEN NULL; END;
 IF NOT EXISTS(SELECT 1 FROM public.club_budgets WHERE id=b1 AND club_id=c1 AND created_by=a[1] AND allocated_amount=20) THEN RAISE EXCEPTION 'G45 budget identity mutated'; END IF;
 IF public.g45_finance_archive_budget(c1,b1,'Synthetic archive')<>b1 THEN RAISE EXCEPTION 'G45 budget archive receipt'; END IF;
 IF (SELECT archived_at FROM public.club_budgets WHERE id=b1) IS NULL THEN RAISE EXCEPTION 'G45 budget archive persisted'; END IF;
 IF public.g45_finance_archive_budget(c1,b1,'Synthetic archive')<>b1 THEN RAISE EXCEPTION 'G45 budget archive replay'; END IF;
 BEGIN DELETE FROM public.club_budgets WHERE id=b1; RAISE EXCEPTION 'G45 budget delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.g45_finance_book(pending_id,c1,'2025-01-06','depense','autre','Pending',50,'en_attente',NULL,NULL,NULL);
 BEGIN PERFORM public.g45_finance_close(c1,2025,1); RAISE EXCEPTION 'G45 closed pending'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 IF public.g45_finance_reverse(c1,pending_id,'Pending cancellation')<>pending_id THEN RAISE EXCEPTION 'G45 pending cancellation receipt'; END IF;
 IF (SELECT status FROM public.club_transactions WHERE id=pending_id)<>'annule' THEN RAISE EXCEPTION 'G45 pending cancellation persisted'; END IF;
 IF NOT public.g45_finance_close(c1,2025,1) THEN RAISE EXCEPTION 'G45 period close receipt'; END IF;
 IF NOT public.g45_finance_close(c1,2025,1) THEN RAISE EXCEPTION 'G45 period close replay'; END IF;
 IF (SELECT count(*) FROM public.g45_finance_periods(c1,2025))<>1 THEN RAISE EXCEPTION 'G45 period close persisted'; END IF;
 BEGIN PERFORM public.g45_finance_book(gen_random_uuid(),c1,'2025-01-07','revenu','autre','Closed',10,'confirme',NULL,NULL,NULL); RAISE EXCEPTION 'G45 late posting'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 BEGIN INSERT INTO public.club_budgets(club_id,year,month,label,allocated_amount,created_by) VALUES(c1,2025,1,'Closed',10,a[1]); RAISE EXCEPTION 'G45 closed budget'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 SELECT to_jsonb(t) INTO snap FROM public.club_transactions t WHERE id=t1;
 rev:=public.g45_finance_reverse(c1,t1,'Correct posted record');
 IF rev=t1 OR public.g45_finance_reverse(c1,t1,'Correct posted record')<>rev OR (SELECT sum(amount) FROM public.club_transactions WHERE status='confirme')<>0 OR
  (SELECT to_jsonb(t) FROM public.club_transactions t WHERE id=t1) IS DISTINCT FROM snap OR
  NOT EXISTS(SELECT 1 FROM public.club_transactions WHERE id=rev AND reversal_of=t1 AND amount=-200 AND member_id IS NULL) THEN RAISE EXCEPTION 'G45 counter entry'; END IF;
 BEGIN PERFORM public.g45_finance_reverse(c1,rev,'Reverse reversal'); RAISE EXCEPTION 'G45 reversal of reversal'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM public.phase393a_g45_finance_journal; RAISE EXCEPTION 'G45 raw audit exposure'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Member badge access: no other-club lookup, no minor PII on denied scan.
 INSERT INTO public.club_member_access_badges(club_id,member_id,qr_token,created_by) VALUES(c1,m1,token,a[1]);
 BEGIN INSERT INTO public.club_member_access_badges(club_id,member_id,qr_token,created_by) VALUES(c1,m2,gen_random_uuid(),a[1]); RAISE EXCEPTION 'G45 foreign minor badge'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 ans:=public.ap_check_club_member_access_badge(token::text,'Synthetic gate');
 IF ans->>'decision'<>'granted' OR ans->>'holder_name'<>'Synthetic minor A' THEN RAISE EXCEPTION 'G45 own badge'; END IF;
 PERFORM set_config('fixture.uid',a[2]::text,true);
 IF EXISTS(SELECT 1 FROM public.club_transactions WHERE id=t1) OR EXISTS(SELECT 1 FROM public.club_member_access_badges WHERE qr_token=token) THEN RAISE EXCEPTION 'G45 cross-club disclosure'; END IF;
 ans:=public.ap_check_club_member_access_badge(token::text,'Synthetic gate');
 IF ans->>'decision'<>'denied' OR ans->>'holder_name' IS NOT NULL OR ans->>'member_status' IS NOT NULL THEN RAISE EXCEPTION 'G45 foreign scan disclosure'; END IF;
 INSERT INTO public.club_member_access_badges(club_id,member_id,qr_token,created_by) VALUES(c2,m2,other_token,a[2]);
 BEGIN PERFORM public.g45_finance_reverse(c1,t1,'Foreign correction'); RAISE EXCEPTION 'G45 cross-club correction'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',a[1]::text,true);
 UPDATE public.club_member_access_badges SET is_active=false WHERE qr_token=token;
 ans:=public.ap_check_club_member_access_badge(token::text,'Synthetic gate');
 IF ans->>'decision'<>'denied' OR ans->>'holder_name' IS NOT NULL THEN RAISE EXCEPTION 'G45 revoked badge leak'; END IF;
 BEGIN UPDATE public.club_member_access_badges SET is_active=true WHERE qr_token=token; RAISE EXCEPTION 'G45 replay revoked badge'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',a[2]::text,true);
 IF EXISTS(SELECT 1 FROM public.club_budgets WHERE id=b1) OR
    EXISTS(SELECT 1 FROM public.g45_finance_periods(c1,2025)) OR
    (SELECT count(*) FROM public.g45_finance_clubs())<>1 OR
    NOT EXISTS(SELECT 1 FROM public.g45_finance_clubs() WHERE club_id=c2 AND can_write) THEN
  RAISE EXCEPTION 'G45.04 club B finance isolation';
 END IF;
 BEGIN PERFORM public.g45_finance_close(c1,2025,2); RAISE EXCEPTION 'G45.04 foreign close'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.club_budgets(club_id,year,month,label,allocated_amount,created_by) VALUES(c1,2025,2,'Foreign budget',5,a[2]); RAISE EXCEPTION 'G45.04 foreign budget insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',a[3]::text,true);
 IF (SELECT count(*) FROM public.g45_finance_clubs())<>2 OR EXISTS(SELECT 1 FROM public.g45_finance_clubs() WHERE can_write) OR
    EXISTS(SELECT 1 FROM public.g45_finance_clubs() WHERE club_id NOT IN(c1,c2)) OR
    NOT EXISTS(SELECT 1 FROM public.club_transactions WHERE id=t1) THEN RAISE EXCEPTION 'G45 league scope'; END IF;
 BEGIN PERFORM public.g45_finance_book(gen_random_uuid(),c1,'2025-01-04','revenu','autre','League',2,'confirme',NULL,NULL,NULL); RAISE EXCEPTION 'G45 league write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.g45_finance_close(c1,2025,2); RAISE EXCEPTION 'G45 league close'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.ap_check_club_member_access_badge(token::text,'League'); RAISE EXCEPTION 'G45 league scan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',a[4]::text,true);
 IF (SELECT count(*) FROM public.g45_finance_clubs())<>3 OR EXISTS(SELECT 1 FROM public.g45_finance_clubs() WHERE can_write) OR
    EXISTS(SELECT 1 FROM public.g45_finance_clubs() WHERE club_id NOT IN(c1,c2,c3)) THEN RAISE EXCEPTION 'G45 federation scope'; END IF;
 BEGIN PERFORM public.g45_finance_book(gen_random_uuid(),c1,'2025-01-04','revenu','autre','Federation',2,'confirme',NULL,NULL,NULL); RAISE EXCEPTION 'G45 federation write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',a[7]::text,true);
 IF (SELECT count(*) FROM public.g45_finance_clubs())<>1 OR
    NOT EXISTS(SELECT 1 FROM public.g45_finance_clubs() WHERE club_id=c4 AND NOT can_write) OR
    EXISTS(SELECT 1 FROM public.g45_finance_clubs() WHERE club_id<>c4 OR can_write) THEN
  RAISE EXCEPTION 'G45 foreign federation own scope';
 END IF;
 PERFORM set_config('fixture.uid',a[4]::text,true);
 INSERT INTO public.event_templates(name,discipline) VALUES('Synthetic federal template','kyorugi') RETURNING id INTO template_id;
 UPDATE public.event_templates SET name='Edited synthetic template' WHERE id=template_id;
 IF NOT EXISTS(SELECT 1 FROM public.event_templates WHERE id=template_id AND federation_id=f AND created_by=a[4]) THEN RAISE EXCEPTION 'G45 federal template'; END IF;
 PERFORM set_config('fixture.uid',a[7]::text,true);
 IF EXISTS(SELECT 1 FROM public.event_templates WHERE id=template_id) THEN RAISE EXCEPTION 'G45 foreign template'; END IF;
 UPDATE public.event_templates SET name='Foreign edit' WHERE id=template_id;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'G45 foreign template edit'; END IF;
 FOR i IN 5..9 LOOP
  IF i=8 OR i=7 THEN CONTINUE; END IF;
  PERFORM set_config('fixture.uid',a[i]::text,true);
  IF EXISTS(SELECT 1 FROM public.g45_finance_clubs()) THEN RAISE EXCEPTION 'G45 unauthorized account'; END IF;
 END LOOP;
 EXECUTE 'RESET ROLE';
 UPDATE public.club_members SET club_id=c2 WHERE id=m1;
 PERFORM set_config('fixture.uid',a[1]::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF NOT EXISTS(SELECT 1 FROM public.club_transactions WHERE id=t1 AND amount=200) THEN RAISE EXCEPTION 'G45 financial history lost after member transfer'; END IF;
 EXECUTE 'RESET ROLE';
 IF (SELECT count(*) FROM public.phase393a_g45_finance_journal WHERE club_id=c1)<>8 OR
  NOT EXISTS(SELECT 1 FROM public.phase393a_g45_finance_periods WHERE club_id=c1 AND income=200 AND expense=0 AND confirmed_count=1) THEN RAISE EXCEPTION 'G45 audit or closure mismatch'; END IF;
 BEGIN UPDATE public.phase393a_g45_finance_journal SET after_sha256=repeat('0',64); RAISE EXCEPTION 'G45 audit tamper'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.club_member_access_badge_scans WHERE club_id=c2 AND (holder_name<>'Badge non reconnu' OR member_id IS NOT NULL)) THEN RAISE EXCEPTION 'G45 foreign scan stored personal data'; END IF;
 EXECUTE 'SET LOCAL ROLE anon';
 BEGIN PERFORM public.ap_check_club_member_access_badge(token::text,'Anonymous'); RAISE EXCEPTION 'G45 anon scan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.g45_finance_clubs(); RAISE EXCEPTION 'G45 anon finance'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
END $$;
ROLLBACK;
SELECT 'PHASE393A_G45_PROBES_PASSED';
