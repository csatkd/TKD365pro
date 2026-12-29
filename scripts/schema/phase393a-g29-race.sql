-- Disposable fixture committed solely for the independent-session race.
BEGIN;
DO $$
DECLARE f uuid:='393a2900-0000-4000-8000-000000000001'; l uuid:='393a2900-0000-4000-8000-000000000002'; c uuid:='393a2900-0000-4000-8000-000000000003';
 actors uuid[]:=ARRAY['393a2900-0000-4000-8000-000000000011','393a2900-0000-4000-8000-000000000012','393a2900-0000-4000-8000-000000000013','393a2900-0000-4000-8000-000000000014']::uuid[];
 athletes uuid[]:=ARRAY['393a2900-0000-4000-8000-000000000021','393a2900-0000-4000-8000-000000000022']::uuid[];
 cases uuid[]:=ARRAY['393a2900-0000-4000-8000-000000000031','393a2900-0000-4000-8000-000000000032']::uuid[];
 steps text[]:=ARRAY['league','federal_review','federal_final']; i int; j int;
BEGIN
 INSERT INTO public.federations(id,name) VALUES(f,'G29 race F');
 INSERT INTO public.ligues(id,name,code,status,federation_id) VALUES(l,'G29 race L','P393-G29-RL','actif',f);
 INSERT INTO public.clubs(id,name,code,status,ligue_id) VALUES(c,'G29 race C','P393-G29-RC','actif',l);
 INSERT INTO auth.users(id) SELECT unnest(actors);
 FOR i IN 1..4 LOOP
  INSERT INTO public.user_profiles(id,email,role,is_active,is_independent_organizer,club_id,ligue_id)
  VALUES(actors[i],actors[i]::text||'@test.invalid',(CASE WHEN i=1 THEN 'club' WHEN i=2 THEN 'ligue' ELSE 'federation' END)::public.federation_role,true,false,CASE WHEN i=1 THEN c::text END,CASE WHEN i<=2 THEN l::text END);
 END LOOP;
 INSERT INTO public.phase393a_federal_authority(actor_id,federation_id) VALUES(actors[3],f),(actors[4],f);
 FOR i IN 1..2 LOOP
  INSERT INTO public.athletes(id,name,license_no,status,club_id) VALUES(athletes[i],'G29 race athlete '||i,'P393-G29-RACE-OLD-'||i,'actif',c);
  PERFORM set_config('fixture.uid',actors[1]::text,true);
  INSERT INTO public.phase393a_license_correction_cases(id,athlete_id,club_id,ligue_id,federation_id,observed_number,proposed_number,reason,evidence_sha256,requested_by)
  VALUES(cases[i],athletes[i],c,l,f,'P393-G29-RACE-OLD-'||i,'P393-G29-RACE-NEW','synthetic race',repeat('c',64),actors[1]);
  FOR j IN 1..3 LOOP
   PERFORM set_config('fixture.uid',actors[j+1]::text,true);
   INSERT INTO public.phase393a_license_correction_decisions(case_id,step,actor_id,decision,reason) VALUES(cases[i],steps[j],actors[j+1],'approved','synthetic race');
  END LOOP;
 END LOOP;
END $$;
COMMIT;
