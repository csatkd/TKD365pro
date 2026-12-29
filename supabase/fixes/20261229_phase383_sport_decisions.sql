-- Candidate for disposable reconstruction only. No production migration.
BEGIN;
-- Exact literal extracts from the pinned historical DO block; never execute that block.
ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS bout_id uuid;
ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS category_name text;
ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS round_name text;
ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS tatami_number integer;
CREATE TABLE public.phase383_sport_actions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 subject_type text NOT NULL CHECK(subject_type IN ('protest','match_validation','director')),
 subject_id uuid NOT NULL,
 action text NOT NULL,
 before_state jsonb,
 after_state jsonb NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase383_sport_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase383_sport_actions FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX phase383_actions_scope ON public.phase383_sport_actions(competition_id,subject_type,subject_id,occurred_at);
CREATE FUNCTION public.phase383_federal() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=auth.uid() AND is_active IS TRUE AND (is_super_admin IS TRUE OR (role::text='federation' AND is_independent_organizer IS NOT TRUE)))
$$;
CREATE FUNCTION public.phase383_record(p_comp uuid,p_kind text,p_subject uuid,p_action text,p_before jsonb,p_after jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 INSERT INTO public.phase383_sport_actions(competition_id,actor_id,subject_type,subject_id,action,before_state,after_state)
 VALUES(p_comp,auth.uid(),p_kind,p_subject,p_action,p_before,p_after)
$$;
REVOKE ALL ON FUNCTION public.phase383_federal(),public.phase383_record(uuid,text,uuid,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Closed direct mutation paths; even permissive historical policies cannot bypass these caps.
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['match_protests','match_result_validations','director_results_approvals'] LOOP
  EXECUTE format('GRANT SELECT ON public.%I TO authenticated',t);
  EXECUTE format('CREATE POLICY phase383_scope ON public.%I FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id))',t);
  EXECUTE format('CREATE POLICY phase383_scope_cap ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id))',t);
  EXECUTE format('CREATE POLICY phase383_anon_cap ON public.%I AS RESTRICTIVE FOR SELECT TO anon USING(false)',t);
  EXECUTE format('CREATE POLICY phase383_insert_cap ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated,anon WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY phase383_update_cap ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING(false) WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY phase383_delete_cap ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated,anon USING(false)',t);
 END LOOP;
END $$;
GRANT SELECT ON public.match_result_audit_trail TO authenticated;
CREATE POLICY phase383_audit_scope ON public.match_result_audit_trail FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.match_result_validations v WHERE v.id=validation_id AND public.phase374_official_manager(v.competition_id)));
CREATE POLICY phase383_audit_scope_cap ON public.match_result_audit_trail AS RESTRICTIVE FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.match_result_validations v WHERE v.id=validation_id AND public.phase374_official_manager(v.competition_id)));
CREATE POLICY phase383_audit_anon_cap ON public.match_result_audit_trail AS RESTRICTIVE FOR SELECT TO anon USING(false);
CREATE POLICY phase383_audit_insert_cap ON public.match_result_audit_trail AS RESTRICTIVE FOR INSERT TO authenticated,anon WITH CHECK(false);
CREATE POLICY phase383_audit_update_cap ON public.match_result_audit_trail AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING(false) WITH CHECK(false);
CREATE POLICY phase383_audit_delete_cap ON public.match_result_audit_trail AS RESTRICTIVE FOR DELETE TO authenticated,anon USING(false);

-- Staff intake of claims: free-text names/reference are declared information, not identity or score authority.
CREATE FUNCTION public.phase383_protest(p_competition uuid,p_id uuid,p_expected timestamptz,p_operation text,p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old public.match_protests; r public.match_protests; actor text; now_at timestamptz:=clock_timestamp(); st text; note text;
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Claim authority required' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_operation IS NULL OR p_operation NOT IN ('create','edit','review','accept','reject','withdraw') OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' OR length(p_fields::text)>16000 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_fields) k WHERE k NOT IN ('match_reference','protesting_club','protesting_athlete','protest_reason','protest_details','tatami_number','category_name','resolution_notes')) THEN RAISE EXCEPTION 'Invalid claim fields' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase IN ('published','archived')) THEN RAISE EXCEPTION 'Official competition locked' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM public.match_protests WHERE id=p_id FOR UPDATE;
 IF p_operation='create' THEN
  IF FOUND THEN RAISE EXCEPTION 'Claim identifier exists' USING ERRCODE='23505'; END IF;
 ELSE
  IF NOT FOUND OR old.competition_id IS DISTINCT FROM p_competition OR old.updated_at IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Claim missing or changed' USING ERRCODE='40001'; END IF;
 END IF;
 IF p_operation IN ('create','edit') THEN
  IF p_operation='edit' AND (old.protest_status<>'submitted' OR old.submitted_by IS DISTINCT FROM auth.uid()) THEN RAISE EXCEPTION 'Claim is not editable' USING ERRCODE='42501'; END IF;
  IF nullif(btrim(p_fields->>'match_reference'),'') IS NULL OR nullif(btrim(p_fields->>'protesting_club'),'') IS NULL OR nullif(btrim(p_fields->>'protest_reason'),'') IS NULL OR length(p_fields->>'protest_details')>8000 OR length(p_fields->>'match_reference')>200 OR length(p_fields->>'protesting_club')>200 OR length(p_fields->>'protesting_athlete')>200 OR length(p_fields->>'category_name')>200 OR length(p_fields->>'protest_reason')>300 OR (p_fields->>'tatami_number')::integer NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Incomplete or invalid claim' USING ERRCODE='22023'; END IF;
  IF p_operation='create' THEN
   INSERT INTO public.match_protests(id,competition_id,match_reference,protesting_club,protesting_athlete,protest_reason,protest_details,tatami_number,category_name,submitted_by,submitted_at,created_at,updated_at)
   VALUES(p_id,p_competition,p_fields->>'match_reference',p_fields->>'protesting_club',p_fields->>'protesting_athlete',p_fields->>'protest_reason',p_fields->>'protest_details',(p_fields->>'tatami_number')::integer,p_fields->>'category_name',auth.uid(),now_at,now_at,now_at) RETURNING * INTO r;
  ELSE
   UPDATE public.match_protests SET match_reference=p_fields->>'match_reference',protesting_club=p_fields->>'protesting_club',protesting_athlete=p_fields->>'protesting_athlete',protest_reason=p_fields->>'protest_reason',protest_details=p_fields->>'protest_details',tatami_number=(p_fields->>'tatami_number')::integer,category_name=p_fields->>'category_name',updated_at=now_at WHERE id=p_id RETURNING * INTO r;
  END IF;
 ELSE
  note:=nullif(btrim(p_fields->>'resolution_notes'),'');
  IF p_operation='review' AND old.protest_status='submitted' AND old.submitted_by IS DISTINCT FROM auth.uid() THEN st:='under_review';
  ELSIF p_operation IN ('accept','reject') AND old.protest_status='under_review' AND public.phase383_federal() AND old.submitted_by IS DISTINCT FROM auth.uid() AND note IS NOT NULL AND length(note)<=4000 THEN st:=CASE p_operation WHEN 'accept' THEN 'accepted' ELSE 'rejected' END;
  ELSIF p_operation='withdraw' AND old.protest_status IN ('submitted','under_review') AND old.submitted_by=auth.uid() AND note IS NOT NULL AND length(note)<=4000 THEN st:='withdrawn';
  ELSE RAISE EXCEPTION 'Claim transition denied' USING ERRCODE='42501'; END IF;
  SELECT full_name INTO actor FROM public.user_profiles WHERE id=auth.uid();
  UPDATE public.match_protests SET protest_status=st,reviewed_by=auth.uid(),reviewed_by_name=actor,reviewed_at=now_at,resolution_notes=note,updated_at=now_at WHERE id=p_id RETURNING * INTO r;
 END IF;
 PERFORM public.phase383_record(p_competition,'protest',r.id,p_operation,CASE WHEN p_operation='create' THEN NULL ELSE to_jsonb(old) END,to_jsonb(r));
 RETURN jsonb_build_object('status','applied','id',r.id,'row',to_jsonb(r));
END $$;

-- Restore manager visibility in the empty fixture; public-result policies remain separate.
GRANT SELECT ON public.match_rounds,public.match_scores TO authenticated;
CREATE POLICY phase383_round_manager ON public.match_rounds FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id));
CREATE POLICY phase383_score_manager ON public.match_scores FOR SELECT TO authenticated USING(public.phase374_official_manager(competition_id) OR EXISTS(SELECT 1 FROM public.match_rounds r WHERE r.id=round_id AND public.phase374_official_manager(r.competition_id)));
-- Review records bind to the persisted score, never a client-provided score snapshot.
CREATE FUNCTION public.phase383_match_snapshot(p_score uuid,p_competition uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('red',s.athlete_red_name,'blue',s.athlete_blue_name,'red_club',s.athlete_red_club,'blue_club',s.athlete_blue_club,'sr',s.score_red,'sb',s.score_blue,'pr',s.penalties_red,'pb',s.penalties_blue,'winner',s.winner_side,'category',coalesce(r.category,s.category_name),'stage',r.stage::text,'event',coalesce(r.event_type::text,CASE WHEN s.bout_id IS NOT NULL THEN 'Kyorugi' END))
 FROM public.match_scores s LEFT JOIN public.match_rounds r ON r.id=s.round_id
 WHERE s.id=p_score AND coalesce(s.competition_id,r.competition_id)=p_competition AND (s.competition_id IS NULL OR r.competition_id IS NULL OR s.competition_id=r.competition_id)
$$;
ALTER TABLE public.match_result_validations ADD COLUMN phase383_source_hash text;
CREATE FUNCTION public.phase383_match_review(p_competition uuid,p_id uuid,p_score uuid,p_expected timestamptz,p_operation text,p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old public.match_result_validations; v public.match_result_validations; snap jsonb; source_hash text; actor public.user_profiles; at_time timestamptz:=clock_timestamp(); action public.result_audit_action; new_status public.result_validation_status; sr integer; sb integer; pr integer; pb integer; winner text; reason text; notes text; protest boolean; pn text; changed boolean;
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Review authority required' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_score IS NULL OR p_operation IS NULL OR p_operation NOT IN ('submit','review','validate','reject','sign','publish') OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' OR length(p_fields::text)>16000 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_fields) k WHERE k NOT IN ('score_red','score_blue','penalties_red','penalties_blue','winner','correction_reason','review_notes','protest_flag','protest_notes','publication_notes')) THEN RAISE EXCEPTION 'Invalid review fields' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 IF p_operation<>'publish' AND EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase IN ('published','archived')) THEN RAISE EXCEPTION 'Official competition locked' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.match_scores WHERE id=p_score FOR UPDATE;
 snap:=public.phase383_match_snapshot(p_score,p_competition);
 IF snap IS NULL THEN RAISE EXCEPTION 'Score scope not verified' USING ERRCODE='42501'; END IF;
 source_hash:=encode(sha256(convert_to(snap::text,'UTF8')),'hex');
 SELECT * INTO actor FROM public.user_profiles WHERE id=auth.uid();
 SELECT * INTO old FROM public.match_result_validations WHERE id=p_id FOR UPDATE;
 IF p_operation='submit' THEN
  IF FOUND OR EXISTS(SELECT 1 FROM public.match_result_validations WHERE match_score_id=p_score) THEN RAISE EXCEPTION 'Score already submitted' USING ERRCODE='23505'; END IF;
  IF snap->>'winner' IS NULL OR snap->>'event' IS NULL OR snap->>'category' IS NULL THEN RAISE EXCEPTION 'Incomplete result' USING ERRCODE='22023'; END IF;
  INSERT INTO public.match_result_validations(id,competition_id,match_score_id,snapshot_red_name,snapshot_blue_name,snapshot_red_club,snapshot_blue_club,snapshot_score_red,snapshot_score_blue,snapshot_penalties_red,snapshot_penalties_blue,snapshot_winner_side,snapshot_category,snapshot_stage,snapshot_event_type,phase383_source_hash,created_by,created_at,updated_at)
  VALUES(p_id,p_competition,p_score,snap->>'red',snap->>'blue',snap->>'red_club',snap->>'blue_club',(snap->>'sr')::int,(snap->>'sb')::int,(snap->>'pr')::int,(snap->>'pb')::int,snap->>'winner',snap->>'category',snap->>'stage',snap->>'event',source_hash,auth.uid(),at_time,at_time) RETURNING * INTO v;
  action:='submitted_for_review';
 ELSE
  IF NOT FOUND OR old.competition_id IS DISTINCT FROM p_competition OR old.match_score_id IS DISTINCT FROM p_score OR old.updated_at IS DISTINCT FROM p_expected OR old.phase383_source_hash IS DISTINCT FROM source_hash THEN RAISE EXCEPTION 'Review missing, changed or source stale' USING ERRCODE='40001'; END IF;
  IF p_operation IN ('review','validate','reject') THEN
   IF old.validation_status NOT IN ('pending_review','under_review') OR old.created_by IS NOT DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Separate reviewer required' USING ERRCODE='42501'; END IF;
   notes:=nullif(btrim(p_fields->>'review_notes'),'');
   IF p_operation='reject' THEN
    IF notes IS NULL OR length(notes)>4000 OR NOT public.phase383_federal() THEN RAISE EXCEPTION 'Federal rejection with reason required' USING ERRCODE='42501'; END IF;
    UPDATE public.match_result_validations SET validation_status='rejected',review_notes=notes,reviewed_by=auth.uid(),reviewed_at=at_time,updated_at=at_time WHERE id=p_id RETURNING * INTO v;
    action:='rejected';
   ELSE
    sr:=(p_fields->>'score_red')::int; sb:=(p_fields->>'score_blue')::int; pr:=(p_fields->>'penalties_red')::int; pb:=(p_fields->>'penalties_blue')::int; winner:=nullif(p_fields->>'winner',''); reason:=nullif(btrim(p_fields->>'correction_reason'),''); protest:=(p_fields->>'protest_flag')::boolean; pn:=nullif(btrim(p_fields->>'protest_notes'),'');
    changed:=ROW(sr,sb,pr,pb,winner) IS DISTINCT FROM ROW(old.snapshot_score_red,old.snapshot_score_blue,old.snapshot_penalties_red,old.snapshot_penalties_blue,old.snapshot_winner_side);
    IF sr IS NULL OR sb IS NULL OR pr IS NULL OR pb IS NULL OR winner IS NULL OR winner NOT IN ('red','blue','draw') OR least(sr,sb,pr,pb)<0 OR greatest(sr,sb,pr,pb)>1000 OR protest IS NULL OR (changed AND reason IS NULL) OR (protest AND pn IS NULL) OR greatest(length(reason),length(notes),length(pn))>4000 THEN RAISE EXCEPTION 'Invalid review or missing reason' USING ERRCODE='22023'; END IF;
    IF p_operation='validate' AND (NOT public.phase383_federal() OR protest) THEN RAISE EXCEPTION 'Unresolved protest or federal validation required' USING ERRCODE='42501'; END IF;
    new_status:=CASE p_operation WHEN 'validate' THEN 'validated' ELSE 'under_review' END;
    UPDATE public.match_result_validations SET corrected_score_red=CASE WHEN changed THEN sr END,corrected_score_blue=CASE WHEN changed THEN sb END,corrected_penalties_red=CASE WHEN changed THEN pr END,corrected_penalties_blue=CASE WHEN changed THEN pb END,corrected_winner_side=CASE WHEN changed THEN winner END,correction_reason=CASE WHEN changed THEN reason END,review_notes=notes,protest_flag=protest,protest_notes=CASE WHEN protest THEN pn END,validation_status=new_status,reviewed_by=auth.uid(),reviewed_at=at_time,updated_at=at_time WHERE id=p_id RETURNING * INTO v;
    action:=CASE WHEN p_operation='validate' THEN 'validated' WHEN changed THEN 'score_corrected' WHEN protest THEN 'protest_noted' ELSE 'review_started' END;
   END IF;
  ELSIF p_operation='sign' THEN
   IF NOT public.phase383_federal() OR old.validation_status<>'validated' OR old.signed_at IS NOT NULL OR old.reviewed_by IS NULL OR old.reviewed_by=auth.uid() OR old.created_by=auth.uid() OR old.protest_flag THEN RAISE EXCEPTION 'Independent federal attestation required' USING ERRCODE='42501'; END IF;
   UPDATE public.match_result_validations SET signed_by=auth.uid(),signed_at=at_time,signature_hash=encode(sha256(convert_to(jsonb_build_object('review',to_jsonb(old),'actor',auth.uid(),'at',extract(epoch FROM at_time))::text,'UTF8')),'hex'),signer_name=actor.full_name,signer_role=actor.role::text,updated_at=at_time WHERE id=p_id RETURNING * INTO v;
   action:='signature_applied';
  ELSE
   IF NOT public.phase383_federal() OR old.validation_status<>'validated' OR old.signed_at IS NULL OR old.signature_hash IS NULL OR old.protest_flag OR length(coalesce(p_fields->>'publication_notes',''))>4000 OR NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase IN ('published','archived') AND results_published IS TRUE) THEN RAISE EXCEPTION 'Official competition publication required' USING ERRCODE='42501'; END IF;
   -- Only publication of the review record; standings and notifications belong to official workflow.
   UPDATE public.match_result_validations SET validation_status='published',published_by=auth.uid(),published_at=at_time,publication_notes=nullif(btrim(p_fields->>'publication_notes'),''),updated_at=at_time WHERE id=p_id RETURNING * INTO v;
   action:='published';
  END IF;
 END IF;
 INSERT INTO public.match_result_audit_trail(validation_id,match_score_id,action,performed_by,performer_name,performer_role,old_status,new_status,notes,created_at)
 VALUES(v.id,v.match_score_id,action,auth.uid(),actor.full_name,actor.role::text,old.validation_status,v.validation_status,coalesce(v.correction_reason,v.review_notes,v.publication_notes),at_time);
 PERFORM public.phase383_record(p_competition,'match_validation',v.id,p_operation,CASE WHEN p_operation='submit' THEN NULL ELSE to_jsonb(old) END,to_jsonb(v));
 RETURN jsonb_build_object('status','applied','id',v.id,'row',to_jsonb(v));
END $$;
REVOKE ALL ON FUNCTION public.phase383_match_snapshot(uuid,uuid),public.phase383_protest(uuid,uuid,timestamptz,text,jsonb),public.phase383_match_review(uuid,uuid,uuid,timestamptz,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase383_protest(uuid,uuid,timestamptz,text,jsonb),public.phase383_match_review(uuid,uuid,uuid,timestamptz,text,jsonb) TO authenticated;
-- Director's attestation binds current canonical standings (not a cryptographic signature by a private key).
ALTER TABLE public.director_results_approvals ADD COLUMN phase383_reviewer uuid REFERENCES public.user_profiles(id) ON DELETE RESTRICT;
ALTER TABLE public.director_results_approvals ADD COLUMN phase383_snapshot_hash text;
CREATE FUNCTION public.phase383_standings_hash(p_competition uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT encode(sha256(convert_to(jsonb_build_object(
 'generic',coalesce((SELECT jsonb_agg(to_jsonb(r)-ARRAY['publish_status','created_at','updated_at','notification_sent','published_at','published_by'] ORDER BY r.id) FROM public.competition_final_results r WHERE r.competition_id=p_competition),'[]'),
 'poomsae',coalesce((SELECT jsonb_agg(to_jsonb(r)-ARRAY['publish_status','created_at','updated_at','notification_sent','published_at','published_by'] ORDER BY r.id) FROM public.poomsae_final_results r WHERE r.competition_id=p_competition),'[]'),
 'casse',coalesce((SELECT jsonb_agg(to_jsonb(r)-ARRAY['publish_status','created_at','updated_at','notification_sent','published_at','published_by'] ORDER BY r.id) FROM public.casse_final_results r WHERE r.competition_id=p_competition),'[]')
 )::text,'UTF8')),'hex')
$$;
CREATE FUNCTION public.phase383_standings_clear(p_competition uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.match_protests WHERE competition_id=p_competition AND protest_status IN ('submitted','under_review'))
 AND NOT EXISTS(SELECT 1 FROM public.match_result_validations WHERE competition_id=p_competition AND (validation_status NOT IN ('validated','published') OR signed_at IS NULL OR phase383_source_hash IS NULL OR phase383_source_hash IS DISTINCT FROM encode(sha256(convert_to(public.phase383_match_snapshot(match_score_id,competition_id)::text,'UTF8')),'hex')))
 AND (EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.poomsae_final_results WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.casse_final_results WHERE competition_id=p_competition))
$$;
CREATE FUNCTION public.phase383_director_review(p_competition uuid,p_id uuid,p_expected timestamptz,p_operation text,p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old public.director_results_approvals; r public.director_results_approvals; h text; at_time timestamptz:=clock_timestamp();
BEGIN
 IF NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Director authority required' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_operation IS NULL OR p_operation NOT IN ('review','sign','reject') OR length(coalesce(p_notes,''))>4000 THEN RAISE EXCEPTION 'Invalid director request' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase='results') THEN RAISE EXCEPTION 'Results phase required' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM public.director_results_approvals WHERE competition_id=p_competition ORDER BY created_at DESC NULLS LAST,id DESC LIMIT 1 FOR UPDATE;
 IF (FOUND AND (old.id IS DISTINCT FROM p_id OR old.updated_at IS DISTINCT FROM p_expected)) OR (NOT FOUND AND p_expected IS NOT NULL) THEN RAISE EXCEPTION 'Director review changed' USING ERRCODE='40001'; END IF;
 h:=public.phase383_standings_hash(p_competition);
 IF p_operation='review' THEN
  IF old.id IS NOT NULL AND old.approval_status NOT IN ('pending_review','rejected','under_review','signed') THEN RAISE EXCEPTION 'Review locked' USING ERRCODE='42501'; END IF;
  IF old.id IS NULL THEN
   INSERT INTO public.director_results_approvals(id,competition_id,approval_status,director_notes,review_started_at,phase383_reviewer,phase383_snapshot_hash,created_at,updated_at) VALUES(p_id,p_competition,'under_review',p_notes,at_time,auth.uid(),h,at_time,at_time) RETURNING * INTO r;
  ELSE
   UPDATE public.director_results_approvals SET approval_status='under_review',director_notes=p_notes,review_started_at=at_time,phase383_reviewer=auth.uid(),phase383_snapshot_hash=h,signed_at=NULL,signed_by=NULL,signature_hash=NULL,rejected_at=NULL,updated_at=at_time WHERE id=p_id RETURNING * INTO r;
  END IF;
 ELSE
  IF NOT public.phase383_federal() OR old.id IS NULL OR old.approval_status<>'under_review' OR old.phase383_reviewer IS NULL OR old.phase383_reviewer=auth.uid() THEN RAISE EXCEPTION 'Independent federal decision required' USING ERRCODE='42501'; END IF;
  IF p_operation='sign' THEN
   IF old.phase383_snapshot_hash IS DISTINCT FROM h OR NOT public.phase383_standings_clear(p_competition) THEN RAISE EXCEPTION 'Standings changed or unresolved claims' USING ERRCODE='40001'; END IF;
   UPDATE public.director_results_approvals SET approval_status='signed',director_notes=p_notes,signed_at=at_time,signed_by=auth.uid(),signature_hash=encode(sha256(convert_to(jsonb_build_object('competition',p_competition,'review',p_id,'hash',h,'actor',auth.uid(),'at',extract(epoch FROM at_time))::text,'UTF8')),'hex'),updated_at=at_time WHERE id=p_id RETURNING * INTO r;
  ELSE
   IF nullif(btrim(p_notes),'') IS NULL THEN RAISE EXCEPTION 'Rejection reason required' USING ERRCODE='22023'; END IF;
   UPDATE public.director_results_approvals SET approval_status='rejected',director_notes=p_notes,rejected_at=at_time,updated_at=at_time WHERE id=p_id RETURNING * INTO r;
  END IF;
 END IF;
 PERFORM public.phase383_record(p_competition,'director',r.id,p_operation,CASE WHEN old.id IS NULL THEN NULL ELSE to_jsonb(old) END,to_jsonb(r));
 RETURN jsonb_build_object('status','applied','id',r.id,'row',to_jsonb(r));
END $$;
CREATE FUNCTION public.phase383_publication_ready(p_competition uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase374_official_manager(p_competition) AND public.phase383_standings_clear(p_competition) AND EXISTS(
 SELECT 1 FROM (SELECT * FROM public.director_results_approvals WHERE competition_id=p_competition ORDER BY created_at DESC NULLS LAST,id DESC LIMIT 1)a
 JOIN public.user_profiles p ON p.id=a.signed_by
 WHERE a.approval_status='signed' AND a.phase383_reviewer IS NOT NULL AND a.phase383_reviewer<>a.signed_by AND p.is_active IS TRUE AND (p.is_super_admin IS TRUE OR (p.role::text='federation' AND p.is_independent_organizer IS NOT TRUE))
 AND a.phase383_snapshot_hash=public.phase383_standings_hash(p_competition)
 AND a.signature_hash=encode(sha256(convert_to(jsonb_build_object('competition',p_competition,'review',a.id,'hash',a.phase383_snapshot_hash,'actor',a.signed_by,'at',extract(epoch FROM a.signed_at))::text,'UTF8')),'hex'))
$$;
REVOKE ALL ON FUNCTION public.phase383_standings_hash(uuid),public.phase383_standings_clear(uuid),public.phase383_director_review(uuid,uuid,timestamptz,text,text),public.phase383_publication_ready(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase383_director_review(uuid,uuid,timestamptz,text,text),public.phase383_publication_ready(uuid) TO authenticated;
-- Race-safe score freeze: the submit RPC locks this same score row.
CREATE FUNCTION public.phase383_score_freeze() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.match_result_validations WHERE match_score_id=OLD.id) THEN RAISE EXCEPTION 'Score already submitted to review' USING ERRCODE='42501'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase383_score_freeze BEFORE UPDATE OR DELETE ON public.match_scores FOR EACH ROW EXECUTE FUNCTION public.phase383_score_freeze();
REVOKE ALL ON FUNCTION public.phase383_score_freeze() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase383_slot_score_locked(p_competition uuid,p_slot uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.tatami_match_slots WHERE id=p_slot AND competition_id=p_competition)
 OR NOT (public.phase374_official_manager(p_competition) OR (public.phase374_official_self(auth.uid()) AND EXISTS(SELECT 1 FROM public.referee_assignments WHERE competition_id=p_competition AND referee_id=auth.uid() AND assignment_status::text='confirmed' AND discipline::text='kyorugi'))) THEN RAISE EXCEPTION 'Score scope required' USING ERRCODE='42501'; END IF;
 RETURN EXISTS(SELECT 1 FROM public.match_result_validations WHERE competition_id=p_competition AND match_score_id=p_slot);
END $$;
REVOKE ALL ON FUNCTION public.phase383_slot_score_locked(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase383_slot_score_locked(uuid,uuid) TO authenticated;
CREATE FUNCTION public.phase383_workflow_attestation_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.phase='published' AND (TG_OP='INSERT' OR OLD.phase IS DISTINCT FROM NEW.phase) THEN
  PERFORM 1 FROM public.competitions WHERE id=NEW.competition_id FOR UPDATE;
  IF NOT public.phase383_publication_ready(NEW.competition_id) THEN RAISE EXCEPTION 'Official attestation missing or changed' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phase383_workflow_attestation_guard BEFORE INSERT OR UPDATE OF phase ON public.competition_workflow_states FOR EACH ROW EXECUTE FUNCTION public.phase383_workflow_attestation_guard();
REVOKE ALL ON FUNCTION public.phase383_workflow_attestation_guard() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
