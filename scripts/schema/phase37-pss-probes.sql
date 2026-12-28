 -- Even assigned referee and super admin cannot bypass the atomic RPC.
 FOR n IN 1..2 LOOP
  PERFORM set_config('fixture.uid',CASE WHEN n=1 THEN '10000000-0000-0000-0000-000000000002' ELSE '10000000-0000-0000-0000-000000000009' END,true);
  BEGIN UPDATE public.tatami_sessions SET red_score=999 WHERE competition_id=c;
   RAISE EXCEPTION 'Direct score write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.pss_data_feeds(id,competition_id,tatami_number,match_id,round_number,pss_source)
   VALUES(e,c,1,m,1,'manual');
   RAISE EXCEPTION 'Direct journal append allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 PERFORM set_config('fixture.uid','10000000-0000-0000-0000-000000000002',true);
