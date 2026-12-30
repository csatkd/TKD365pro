-- Nested after the G29 workflow and G33 gateway proof in one rollback-only
-- synthetic transaction, using the same issued license and grade record.
BEGIN
 PERFORM set_config('fixture.uid',actors[1]::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN PERFORM 1 FROM public.phase393a_season_licenses WHERE id=old_lic; RAISE EXCEPTION 'G44 direct license read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase393a_issue_season_license(gen_random_uuid()); RAISE EXCEPTION 'G44 direct issuance'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase393a_g31_passport_consolidation(a); RAISE EXCEPTION 'G44 direct private passport'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.phase393a_g33_verify(repeat('e',64),'license',old_lic,old_receipt_snapshot->>'payload_sha256','P393-G29-OLD'); RAISE EXCEPTION 'G44 bypassed public gateway'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 IF (SELECT to_jsonb(x) FROM public.grade_passages x WHERE id=g) IS DISTINCT FROM grade_snapshot OR
  (SELECT to_jsonb(x) FROM public.phase393a_season_licenses x WHERE id=old_lic) IS DISTINCT FROM old_lic_snapshot THEN
  RAISE EXCEPTION 'G44 historic assets changed';
 END IF;
END;
