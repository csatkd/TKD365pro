BEGIN;
DO $$
DECLARE f uuid:=gen_random_uuid(); foreign_f uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); l2 uuid:=gen_random_uuid(); l3 uuid:=gen_random_uuid();
 c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid(); c4 uuid:=gen_random_uuid();
 m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid(); n integer;
 a uuid[]:=ARRAY(SELECT gen_random_uuid() FROM generate_series(1,9));
 b1 uuid:=gen_random_uuid(); t1 uuid:=gen_random_uuid(); bid uuid; uid uuid;
BEGIN
 INSERT INTO public.federations(id,name) VALUES(f,'G44 synthetic F'),(foreign_f,'G44 synthetic other F');
 INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES
  (l,'G44 L','G44-L1','actif',f),(l2,'G44 L2','G44-L2','actif',f),(l3,'G44 L3','G44-L3','actif',foreign_f);
 INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES
  (c1,'G44 C1','G44-C1','actif',l),(c2,'G44 C2','G44-C2','actif',l),(c3,'G44 C3','G44-C3','actif',l2),(c4,'G44 C4','G44-C4','actif',l3);
 INSERT INTO public.club_members(id,club_id,full_name,date_of_birth) VALUES
  (m1,c1,'Synthetic minor A',CURRENT_DATE-interval '12 years'),(m2,c2,'Synthetic minor B',CURRENT_DATE-interval '12 years');
 INSERT INTO auth.users(id) SELECT unnest(a);
 FOR i IN 1..9 LOOP
  INSERT INTO public.user_profiles(id,email,role,is_active,is_super_admin,is_independent_organizer,club_id,ligue_id)
   VALUES(a[i],a[i]::text||'@g44.invalid',
    (CASE WHEN i IN(1,2,6,9) THEN 'club' WHEN i IN(3,8) THEN 'ligue' WHEN i IN(4,7) THEN 'federation' ELSE 'athlete' END)::public.federation_role,
    i<>6,false,i=9,CASE WHEN i IN(1,6,9) THEN c1::text WHEN i=2 THEN c2::text END,
    CASE WHEN i IN(1,2,3,6,9) THEN l::text WHEN i=8 THEN l3::text END);
 END LOOP;
 INSERT INTO public.phase393a_federal_authority(actor_id,federation_id) VALUES(a[4],f),(a[7],foreign_f);
 -- Owner setup only; all following reads and mutations use actual API roles.
 INSERT INTO public.club_budgets(id,club_id,year,month,label,allocated_amount,created_by) VALUES
  (gen_random_uuid(),c2,2026,1,'Other club',2,a[2]),(gen_random_uuid(),c3,2026,1,'Other league',3,a[4]),(gen_random_uuid(),c4,2026,1,'Other federation',4,a[7]);
 INSERT INTO public.club_transactions(id,club_id,year,month,transaction_date,type,label,amount,created_by,member_id) VALUES
  (gen_random_uuid(),c2,2026,1,'2026-01-01','cotisation','Other club',2,a[2],m2);
 PERFORM set_config('fixture.uid',a[1]::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 INSERT INTO public.club_budgets(id,club_id,year,month,label,allocated_amount,created_by) VALUES(b1,c1,2026,1,'Synthetic budget',10,a[1]);
 INSERT INTO public.club_transactions(id,club_id,year,month,transaction_date,type,label,amount,created_by,member_id)
 VALUES(t1,c1,2026,1,'2026-01-02','cotisation','Synthetic contribution',10,a[1],m1);
 IF (SELECT count(*) FROM public.club_budgets)<>1 OR (SELECT count(*) FROM public.club_transactions)<>1 THEN RAISE EXCEPTION 'G44 cross-club read'; END IF;
 UPDATE public.club_budgets SET allocated_amount=15 WHERE id=b1;
 IF (SELECT allocated_amount FROM public.club_budgets WHERE id=b1) IS DISTINCT FROM 15::numeric THEN RAISE EXCEPTION 'G44 own budget edit'; END IF;
 UPDATE public.club_budgets SET allocated_amount=99 WHERE club_id=c2;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'G44 foreign budget edit'; END IF;
 DELETE FROM public.club_transactions WHERE club_id=c2;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'G44 foreign transaction delete'; END IF;
 BEGIN
  INSERT INTO public.club_budgets(club_id,year,month,label,created_by) VALUES(c2,2026,1,'Wrong scope',a[1]);
  RAISE EXCEPTION 'G44 foreign insert admitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.club_budgets(year,month,label,created_by) VALUES(2026,1,'Unbound',a[1]);
  RAISE EXCEPTION 'G44 unbound insert admitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.club_budgets(club_id,year,month,label,created_by) VALUES(c1,2026,1,'Spoofed',a[2]);
  RAISE EXCEPTION 'G44 spoofed creator admitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE public.club_transactions SET member_id=m2 WHERE id=t1;
  RAISE EXCEPTION 'G44 foreign minor linked';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE public.club_budgets SET club_id=c2 WHERE id=b1;
  RAISE EXCEPTION 'G44 budget moved';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.uid',a[2]::text,true);
 IF EXISTS(SELECT 1 FROM public.club_budgets WHERE id=b1) OR EXISTS(SELECT 1 FROM public.club_transactions WHERE id=t1) THEN RAISE EXCEPTION 'G44 second club leak'; END IF;
 PERFORM set_config('fixture.uid',a[3]::text,true);
 IF (SELECT count(*) FROM public.club_budgets)<>2 THEN RAISE EXCEPTION 'G44 league territory mismatch'; END IF;
 PERFORM set_config('fixture.uid',a[4]::text,true);
 IF (SELECT count(*) FROM public.club_budgets)<>3 THEN RAISE EXCEPTION 'G44 federation territory mismatch'; END IF;
 FOR i IN 5..9 LOOP
  PERFORM set_config('fixture.uid',a[i]::text,true);
  IF EXISTS(SELECT 1 FROM public.club_budgets WHERE id=b1) OR EXISTS(SELECT 1 FROM public.club_transactions WHERE id=t1) THEN RAISE EXCEPTION 'G44 unauthorized actor'; END IF;
 END LOOP;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('fixture.uid','',true);
 EXECUTE 'SET LOCAL ROLE anon';
 BEGIN PERFORM 1 FROM public.club_budgets; RAISE EXCEPTION 'G44 anonymous finance read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 EXECUTE 'SET LOCAL ROLE service_role';
 BEGIN PERFORM 1 FROM public.club_transactions; RAISE EXCEPTION 'G44 service finance read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 IF NOT EXISTS(SELECT 1 FROM public.club_transactions WHERE club_id=c2 AND amount=2) THEN RAISE EXCEPTION 'G44 cross-club mutation changed data'; END IF;
END $$;
ROLLBACK;
SELECT 'PHASE393A_G44_FINANCE_PASSED';
