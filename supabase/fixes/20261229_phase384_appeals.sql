-- Disposable candidate only; exact DDL extracts, not historical policies or data.
BEGIN;
CREATE TABLE public.bracket_matches (
      id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      competition_id  uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
      category_name   text,
      round_number    integer NOT NULL DEFAULT 1,
      match_position  integer NOT NULL DEFAULT 1,
      athlete1_name   text,
      athlete2_name   text,
      winner_name     text,
      loser_name      text,
      next_match_id   uuid REFERENCES public.bracket_matches(id),
      status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','cancelled')),
      completed_at    timestamptz,
      created_at      timestamptz NOT NULL DEFAULT now(),
      updated_at      timestamptz NOT NULL DEFAULT now()
    );
CREATE TABLE public.competition_protests (
      id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      competition_id  uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
      submitted_by    uuid REFERENCES auth.users(id),
      athlete_name    text,
      club_name       text,
      category_name   text,
      protest_type    text CHECK (protest_type IN ('score','eligibility','conduct','procedure','other')) DEFAULT 'score',
      description     text NOT NULL,
      status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending','under_review','resolved','rejected','withdrawn')),
      resolution_notes text,
      resolved_by     uuid REFERENCES auth.users(id),
      resolved_at     timestamptz,
      created_at      timestamptz NOT NULL DEFAULT now(),
      updated_at      timestamptz NOT NULL DEFAULT now()
    );
ALTER TABLE public.competition_protests ADD COLUMN evidence_notes TEXT;
ALTER TABLE public.competition_protests ADD COLUMN discrepancy_flag TEXT;
ALTER TABLE public.competition_protests ADD COLUMN score_ref_id UUID;
ALTER TABLE public.competition_protests ADD COLUMN escalation_reason TEXT;
ALTER TABLE public.competition_protests ADD COLUMN escalation_target TEXT;
ALTER TABLE public.competition_protests ADD COLUMN escalated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.competition_protests ADD COLUMN escalated_at TIMESTAMPTZ;
ALTER TABLE public.competition_protests ADD COLUMN escalation_notes TEXT;
ALTER TABLE public.competition_protests DROP CONSTRAINT competition_protests_status_check;
ALTER TABLE public.competition_protests
  ADD CONSTRAINT competition_protests_status_check
  CHECK (status IN ('open', 'pending', 'under_review', 'resolved', 'rejected', 'withdrawn', 'escalated'));
ALTER TABLE public.competition_protests
      ADD COLUMN director_decision TEXT CHECK (director_decision IN ('upheld', 'dismissed', 'partial'));
ALTER TABLE public.competition_protests
      ADD COLUMN director_rationale TEXT;
ALTER TABLE public.competition_protests
      ADD COLUMN director_decided_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.competition_protests
      ADD COLUMN director_decided_at TIMESTAMPTZ;
ALTER TABLE public.competition_protests
      ADD COLUMN parties_notified BOOLEAN DEFAULT FALSE;
ALTER TABLE public.competition_protests
      ADD COLUMN parties_notified_at TIMESTAMPTZ;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS evidence_files JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS director_investigation_notes TEXT;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS bracket_rollback_triggered BOOLEAN DEFAULT FALSE;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS bracket_rollback_at TIMESTAMPTZ;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS bracket_rollback_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS public.bracket_rollback_log (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  dispute_id          UUID REFERENCES public.competition_protests(id) ON DELETE SET NULL,
  bracket_match_id    UUID REFERENCES public.bracket_matches(id) ON DELETE SET NULL,
  original_winner     TEXT,
  new_winner          TEXT,
  original_red_score  INTEGER,
  original_blue_score INTEGER,
  new_red_score       INTEGER,
  new_blue_score      INTEGER,
  category_name       TEXT,
  round_name          TEXT,
  rollback_reason     TEXT NOT NULL,
  rolled_back_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  rolled_back_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  affected_matches    JSONB DEFAULT '[]'::jsonb
);
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS appeal_evidence_files JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS formal_appeal_submitted_at TIMESTAMPTZ;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS appeal_hearing_date TIMESTAMPTZ;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS appeal_outcome_binding BOOLEAN DEFAULT FALSE;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS appeal_bracket_match_id UUID REFERENCES public.bracket_matches(id) ON DELETE SET NULL;
ALTER TABLE public.competition_protests
  ADD COLUMN IF NOT EXISTS bracket_state_snapshot JSONB DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS public.formal_appeal_timeline_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id      UUID NOT NULL REFERENCES public.competition_protests(id) ON DELETE CASCADE,
  competition_id  UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  event_type      TEXT NOT NULL CHECK (event_type IN (
    'appeal_submitted',
    'evidence_uploaded',
    'evidence_removed',
    'hearing_scheduled',
    'under_review',
    'decision_rendered',
    'bracket_updated',
    'parties_notified',
    'escalated',
    'withdrawn',
    'note_added'
  )),
  event_label     TEXT NOT NULL,
  event_detail    TEXT,
  actor_id        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name      TEXT,
  metadata        JSONB DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.leaderboard_publish_log (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_key      text NOT NULL,
  publish_status    text NOT NULL DEFAULT 'draft' CHECK (publish_status IN ('draft', 'published', 'archived')),
  published_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competition_id, category_key)
);
ALTER TABLE public.bracket_matches
  ADD COLUMN IF NOT EXISTS bout_id uuid REFERENCES public.referee_bouts(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS public.bracket_advancement_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  bracket_match_id uuid REFERENCES public.bracket_matches(id) ON DELETE CASCADE,
  bout_id         uuid REFERENCES public.referee_bouts(id) ON DELETE SET NULL,
  winner_name     text NOT NULL,
  loser_name      text,
  next_match_id   uuid REFERENCES public.bracket_matches(id) ON DELETE SET NULL,
  advanced_at     timestamptz NOT NULL DEFAULT now(),
  advanced_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  category_name   text,
  round_name      text
);
-- Pending implementation is deliberately distinct from a legally binding correction.
ALTER TABLE public.competition_protests ADD COLUMN phase384_correction_pending boolean NOT NULL DEFAULT false;
ALTER TABLE public.competition_protests ADD COLUMN phase384_correction_request jsonb;
CREATE FUNCTION public.phase384_participant(p_competition uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_profiles p JOIN public.competition_athlete_registrations r ON r.club_id::text=p.club_id::text
 WHERE p.id=auth.uid() AND p.is_active IS TRUE AND p.role::text IN ('coach','maitre','club') AND r.competition_id=p_competition AND r.registration_status='approved')
$$;
CREATE FUNCTION public.phase384_claim_visible(p_competition uuid,p_submitter uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.phase374_official_manager(p_competition) OR coalesce(p_submitter=auth.uid() AND public.phase384_participant(p_competition),false)
$$;
REVOKE ALL ON FUNCTION public.phase384_participant(uuid),public.phase384_claim_visible(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase384_claim_visible(uuid,uuid) TO authenticated;
DO $$
DECLARE t text; predicate text;
BEGIN
 FOREACH t IN ARRAY ARRAY['competition_protests','formal_appeal_timeline_events','bracket_matches','bracket_rollback_log','leaderboard_publish_log','bracket_advancement_log'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  EXECUTE format('GRANT SELECT ON public.%I TO authenticated',t);
  predicate:=CASE t WHEN 'competition_protests' THEN 'public.phase384_claim_visible(competition_id,submitted_by)'
   WHEN 'formal_appeal_timeline_events' THEN 'EXISTS(SELECT 1 FROM public.competition_protests p WHERE p.id=dispute_id AND p.competition_id=formal_appeal_timeline_events.competition_id)'
   ELSE 'public.phase374_official_manager(competition_id)' END;
  EXECUTE format('CREATE POLICY phase384_read ON public.%I FOR SELECT TO authenticated USING(%s)',t,predicate);
  EXECUTE format('CREATE POLICY phase384_read_cap ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING(%s)',t,predicate);
  EXECUTE format('CREATE POLICY phase384_anon_cap ON public.%I AS RESTRICTIVE FOR ALL TO anon USING(false) WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY phase384_insert_cap ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY phase384_update_cap ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING(false) WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY phase384_delete_cap ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING(false)',t);
 END LOOP;
END $$;
CREATE INDEX phase384_claim_scope ON public.competition_protests(competition_id,status);
CREATE INDEX phase384_timeline_scope ON public.formal_appeal_timeline_events(dispute_id,created_at);
CREATE FUNCTION public.phase384_appeal(p_competition uuid,p_id uuid,p_expected timestamptz,p_operation text,p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old public.competition_protests; r public.competition_protests; admin boolean; at_time timestamptz:=clock_timestamp(); ev text; note text; decision text; ref uuid;
BEGIN
 admin:=public.phase374_official_manager(p_competition);
 IF NOT (admin OR public.phase384_participant(p_competition)) THEN RAISE EXCEPTION 'Appeal scope required' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_operation IS NULL OR p_operation NOT IN ('create','withdraw','review','escalate','decide','hearing','note') OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' OR length(p_fields::text)>16000 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_fields) k WHERE k NOT IN ('athlete_name','club_name','category_name','protest_type','description','evidence_notes','discrepancy_flag','score_ref_id','reason','target','notes','decision','hearing_date','correction')) THEN RAISE EXCEPTION 'Invalid appeal input' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase IN ('published','archived')) THEN RAISE EXCEPTION 'Competition locked' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM public.competition_protests WHERE id=p_id FOR UPDATE;
 note:=nullif(btrim(p_fields->>'reason'),'');
 IF p_operation='create' THEN
  IF FOUND THEN RAISE EXCEPTION 'Appeal id exists' USING ERRCODE='23505'; END IF;
  IF p_expected IS NOT NULL OR nullif(btrim(p_fields->>'description'),'') IS NULL OR length(p_fields->>'description')>8000 OR coalesce(p_fields->>'protest_type','') NOT IN ('score','eligibility','conduct','procedure','other') THEN RAISE EXCEPTION 'Invalid appeal' USING ERRCODE='22023'; END IF;
  ref:=nullif(p_fields->>'score_ref_id','')::uuid;
  IF ref IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.match_score_summary WHERE id=ref AND competition_id=p_competition) THEN RAISE EXCEPTION 'Reference outside competition' USING ERRCODE='42501'; END IF;
  INSERT INTO public.competition_protests(id,competition_id,submitted_by,athlete_name,club_name,category_name,protest_type,description,evidence_notes,discrepancy_flag,score_ref_id,formal_appeal_submitted_at,created_at,updated_at)
  VALUES(p_id,p_competition,auth.uid(),p_fields->>'athlete_name',p_fields->>'club_name',p_fields->>'category_name',p_fields->>'protest_type',p_fields->>'description',p_fields->>'evidence_notes',p_fields->>'discrepancy_flag',ref,at_time,at_time,at_time) RETURNING * INTO r;
  ev:='appeal_submitted';
 ELSE
  IF NOT FOUND OR old.competition_id IS DISTINCT FROM p_competition OR NOT public.phase384_claim_visible(p_competition,old.submitted_by) THEN RAISE EXCEPTION 'Appeal scope required' USING ERRCODE='42501'; END IF;
  IF old.updated_at IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Appeal changed' USING ERRCODE='40001'; END IF;
  IF p_operation='withdraw' AND old.submitted_by=auth.uid() AND old.status IN ('open','pending','under_review') THEN
   UPDATE public.competition_protests SET status='withdrawn',updated_at=at_time WHERE id=p_id RETURNING * INTO r; ev:='withdrawn';
  ELSIF admin AND old.submitted_by IS DISTINCT FROM auth.uid() THEN
   IF p_operation='review' AND old.status IN ('open','pending') THEN
    UPDATE public.competition_protests SET status='under_review',updated_at=at_time WHERE id=p_id RETURNING * INTO r;ev:='under_review';
   ELSIF p_operation='escalate' AND old.status='under_review' AND note IS NOT NULL AND length(note)<=4000 AND coalesce(p_fields->>'target','') IN ('federation_director','national_authority','technical_committee','ethics_committee') THEN
    UPDATE public.competition_protests SET status='escalated',escalation_reason=note,escalation_target=p_fields->>'target',escalation_notes=p_fields->>'notes',escalated_by=auth.uid(),escalated_at=at_time,updated_at=at_time WHERE id=p_id RETURNING * INTO r;ev:='escalated';
   ELSIF p_operation='decide' AND public.phase383_federal() AND old.status IN ('under_review','escalated') AND old.escalated_by IS DISTINCT FROM auth.uid() AND note IS NOT NULL AND length(note)<=4000 THEN
    decision:=p_fields->>'decision';
    IF decision IS NULL OR decision NOT IN ('upheld','dismissed','partial') THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE='22023'; END IF;
    IF p_fields ? 'correction' AND (jsonb_typeof(p_fields->'correction') IS DISTINCT FROM 'object' OR length((p_fields->'correction')::text)>2000 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_fields->'correction') k WHERE k NOT IN ('red','blue','winner','decision_type','rollback','binding'))) THEN RAISE EXCEPTION 'Invalid correction proposal' USING ERRCODE='22023'; END IF;
    UPDATE public.competition_protests SET status=CASE WHEN decision='dismissed' THEN 'rejected' ELSE 'resolved' END,director_decision=decision,director_rationale=note,director_decided_by=auth.uid(),director_decided_at=at_time,resolution_notes=note,resolved_by=auth.uid(),resolved_at=at_time,phase384_correction_pending=decision<>'dismissed',phase384_correction_request=CASE WHEN decision<>'dismissed' THEN p_fields->'correction' END,appeal_outcome_binding=false,updated_at=at_time WHERE id=p_id RETURNING * INTO r;ev:='decision_rendered';
   ELSIF p_operation='hearing' AND old.status IN ('under_review','escalated') AND (p_fields->>'hearing_date')::timestamptz>at_time THEN
    UPDATE public.competition_protests SET appeal_hearing_date=(p_fields->>'hearing_date')::timestamptz,updated_at=at_time WHERE id=p_id RETURNING * INTO r;ev:='hearing_scheduled';
   ELSIF p_operation='note' AND old.status IN ('under_review','escalated') AND note IS NOT NULL AND length(note)<=4000 THEN
    UPDATE public.competition_protests SET director_investigation_notes=note,updated_at=at_time WHERE id=p_id RETURNING * INTO r;ev:='note_added';
   END IF;
  END IF;
  IF ev IS NULL THEN RAISE EXCEPTION 'Appeal transition denied' USING ERRCODE='42501'; END IF;
 END IF;
 INSERT INTO public.formal_appeal_timeline_events(dispute_id,competition_id,event_type,event_label,event_detail,actor_id,actor_name,metadata,created_at)
 VALUES(r.id,p_competition,ev,ev,note,auth.uid(),(SELECT full_name FROM public.user_profiles WHERE id=auth.uid()),jsonb_build_object('status',r.status,'correction_pending',r.phase384_correction_pending),at_time);
 RETURN jsonb_build_object('status','applied','id',r.id,'row',to_jsonb(r));
END $$;
REVOKE ALL ON FUNCTION public.phase384_appeal(uuid,uuid,timestamptz,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase384_appeal(uuid,uuid,timestamptz,text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.phase383_standings_clear(p_competition uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.match_protests WHERE competition_id=p_competition AND protest_status IN ('submitted','under_review'))
 AND NOT EXISTS(SELECT 1 FROM public.competition_protests WHERE competition_id=p_competition AND (status IN ('open','pending','under_review','escalated') OR phase384_correction_pending))
 AND NOT EXISTS(SELECT 1 FROM public.match_result_validations WHERE competition_id=p_competition AND (validation_status NOT IN ('validated','published') OR signed_at IS NULL OR phase383_source_hash IS NULL OR phase383_source_hash IS DISTINCT FROM encode(sha256(convert_to(public.phase383_match_snapshot(match_score_id,competition_id)::text,'UTF8')),'hex')))
 AND (EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.poomsae_final_results WHERE competition_id=p_competition)
 OR EXISTS(SELECT 1 FROM public.casse_final_results WHERE competition_id=p_competition))
$$;
CREATE TABLE public.phase384_leaderboard_actions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 category_key text NOT NULL,actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 before_state text NOT NULL,after_state text NOT NULL,occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase384_leaderboard_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase384_leaderboard_actions FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase384_leaderboards(p_competition uuid,p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item jsonb; k text; expected text; next_state text; old_state text; count_applied int:=0;
BEGIN
 IF NOT public.phase383_federal() OR NOT public.phase374_official_manager(p_competition) THEN RAISE EXCEPTION 'Federal authority required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid batch' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase='published' AND results_published IS TRUE) THEN RAISE EXCEPTION 'Official publication required' USING ERRCODE='42501'; END IF;
 IF (SELECT count(DISTINCT x->>'key') FROM jsonb_array_elements(p_items)x)<>jsonb_array_length(p_items) THEN RAISE EXCEPTION 'Duplicate or missing key' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  k:=item->>'key';expected:=item->>'expected';next_state:=item->>'next';
  IF expected IS NULL OR expected NOT IN ('draft','published','archived') OR next_state IS NULL OR next_state NOT IN ('draft','published') OR length(k)>1000 THEN RAISE EXCEPTION 'Invalid category state' USING ERRCODE='22023'; END IF;
  SELECT publish_status INTO old_state FROM public.leaderboard_publish_log WHERE competition_id=p_competition AND category_key=k FOR UPDATE;
  IF coalesce(old_state,'draft') IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Category state changed' USING ERRCODE='40001'; END IF;
  IF next_state='published' AND (NOT public.phase383_publication_ready(p_competition) OR NOT EXISTS(SELECT 1 FROM public.competition_final_results WHERE competition_id=p_competition AND event_type||'__'||category_name=k GROUP BY event_type,category_name HAVING count(*) FILTER(WHERE medal='gold')=1 AND count(*) FILTER(WHERE total_score IS NULL)=0)) THEN RAISE EXCEPTION 'Category incomplete or unresolved claim' USING ERRCODE='42501'; END IF;
  INSERT INTO public.leaderboard_publish_log(competition_id,category_key,publish_status,published_by,published_at,updated_at)
  VALUES(p_competition,k,next_state,auth.uid(),CASE WHEN next_state='published' THEN clock_timestamp() END,clock_timestamp())
  ON CONFLICT(competition_id,category_key) DO UPDATE SET publish_status=excluded.publish_status,published_by=excluded.published_by,published_at=excluded.published_at,updated_at=excluded.updated_at;
  INSERT INTO public.phase384_leaderboard_actions(competition_id,category_key,actor_id,before_state,after_state) VALUES(p_competition,k,auth.uid(),coalesce(old_state,'draft'),next_state);
  count_applied:=count_applied+1;
 END LOOP;
 RETURN jsonb_build_object('status','applied','count',count_applied);
END $$;
REVOKE ALL ON FUNCTION public.phase384_leaderboards(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase384_leaderboards(uuid,jsonb) TO authenticated;
-- Evidence reservations never trust an arbitrary storage path. Private bucket must be
-- provisioned separately during an authorized staging exercise; legacy paths stay closed.
CREATE TABLE public.phase384_attachments(
 id uuid PRIMARY KEY,competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
 dispute_id uuid NOT NULL REFERENCES public.competition_protests(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 object_path text NOT NULL UNIQUE,filename text NOT NULL,byte_size integer NOT NULL CHECK(byte_size BETWEEN 1 AND 20971520),
 media_type text NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),sealed_at timestamptz,removed_at timestamptz
);
ALTER TABLE public.phase384_attachments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase384_attachments FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase384_attachment_access(p_path text,p_write boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.phase384_attachments a JOIN public.competition_protests p ON p.id=a.dispute_id AND p.competition_id=a.competition_id
 WHERE a.object_path=p_path AND a.removed_at IS NULL AND public.phase384_claim_visible(a.competition_id,p.submitted_by)
 AND CASE WHEN p_write THEN a.actor_id=auth.uid() AND a.sealed_at IS NULL AND a.created_at>clock_timestamp()-interval '30 minutes' AND p.status IN ('open','pending','under_review','escalated') ELSE a.sealed_at IS NOT NULL END)
$$;
REVOKE ALL ON FUNCTION public.phase384_attachment_access(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase384_attachment_access(text,boolean) TO authenticated;
CREATE POLICY phase384_object_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='phase384-appeal-evidence' AND public.phase384_attachment_access(name,false));
CREATE POLICY phase384_object_read_cap ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(CASE WHEN bucket_id='phase384-appeal-evidence' THEN public.phase384_attachment_access(name,false) WHEN bucket_id='federation-documents' AND (name LIKE 'appeals/%' OR name LIKE 'dispute-evidence/%') THEN false ELSE true END);
CREATE POLICY phase384_object_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='phase384-appeal-evidence' AND public.phase384_attachment_access(name,true));
CREATE POLICY phase384_object_insert_cap ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(CASE WHEN bucket_id='phase384-appeal-evidence' THEN public.phase384_attachment_access(name,true) WHEN bucket_id='federation-documents' AND (name LIKE 'appeals/%' OR name LIKE 'dispute-evidence/%') THEN false ELSE true END);
CREATE POLICY phase384_object_update_cap ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING(bucket_id<>'phase384-appeal-evidence' AND NOT(bucket_id='federation-documents' AND (name LIKE 'appeals/%' OR name LIKE 'dispute-evidence/%'))) WITH CHECK(bucket_id<>'phase384-appeal-evidence' AND NOT(bucket_id='federation-documents' AND (name LIKE 'appeals/%' OR name LIKE 'dispute-evidence/%')));
CREATE POLICY phase384_object_delete_cap ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated,anon USING(bucket_id<>'phase384-appeal-evidence' AND NOT(bucket_id='federation-documents' AND (name LIKE 'appeals/%' OR name LIKE 'dispute-evidence/%')));
CREATE POLICY phase384_object_anon_cap ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING(bucket_id<>'phase384-appeal-evidence' AND NOT(bucket_id='federation-documents' AND (name LIKE 'appeals/%' OR name LIKE 'dispute-evidence/%'))) WITH CHECK(bucket_id<>'phase384-appeal-evidence' AND NOT(bucket_id='federation-documents' AND (name LIKE 'appeals/%' OR name LIKE 'dispute-evidence/%')));
CREATE FUNCTION public.phase384_attachment(p_competition uuid,p_dispute uuid,p_id uuid,p_action text,p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.competition_protests; a public.phase384_attachments; file_data jsonb; updated jsonb; ev text;
BEGIN
 IF p_id IS NULL OR p_action IS NULL OR p_action NOT IN ('reserve','seal','remove') OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' OR length(p_fields::text)>3000 THEN RAISE EXCEPTION 'Invalid attachment request' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 SELECT * INTO p FROM public.competition_protests WHERE id=p_dispute AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR NOT public.phase384_claim_visible(p_competition,p.submitted_by) OR p.status NOT IN ('open','pending','under_review','escalated') OR EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase IN ('published','archived')) THEN RAISE EXCEPTION 'Attachment scope denied' USING ERRCODE='42501'; END IF;
 IF p_action='reserve' THEN
  IF nullif(btrim(p_fields->>'filename'),'') IS NULL OR length(p_fields->>'filename')>180 OR coalesce(p_fields->>'type','') NOT IN ('application/pdf','image/jpeg','image/png','image/webp') OR (p_fields->>'size')::int IS NULL OR (p_fields->>'size')::int NOT BETWEEN 1 AND 20971520 THEN RAISE EXCEPTION 'Invalid attachment metadata' USING ERRCODE='22023'; END IF;
  IF (SELECT count(*) FROM public.phase384_attachments WHERE dispute_id=p_dispute)>=30 THEN RAISE EXCEPTION 'Attachment limit' USING ERRCODE='22023'; END IF;
  INSERT INTO public.phase384_attachments(id,competition_id,dispute_id,actor_id,object_path,filename,byte_size,media_type)
  VALUES(p_id,p_competition,p_dispute,auth.uid(),p_competition::text||'/'||p_dispute::text||'/'||p_id::text,p_fields->>'filename',(p_fields->>'size')::int,p_fields->>'type') RETURNING * INTO a;
  RETURN jsonb_build_object('status','reserved','path',a.object_path,'id',a.id);
 END IF;
 SELECT * INTO a FROM public.phase384_attachments WHERE id=p_id AND competition_id=p_competition AND dispute_id=p_dispute FOR UPDATE;
 IF NOT FOUND OR a.removed_at IS NOT NULL OR a.actor_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Attachment scope denied' USING ERRCODE='42501'; END IF;
 IF p_action='seal' THEN
  IF a.sealed_at IS NOT NULL OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='phase384-appeal-evidence' AND name=a.object_path) THEN RAISE EXCEPTION 'Object not available for sealing' USING ERRCODE='42501'; END IF;
  UPDATE public.phase384_attachments SET sealed_at=clock_timestamp() WHERE id=p_id RETURNING * INTO a;
  file_data:=jsonb_build_object('id',a.id,'path',a.object_path,'name',a.filename,'size',a.byte_size,'type',a.media_type,'uploaded_at',a.sealed_at);
  updated:=coalesce(p.appeal_evidence_files,'[]'::jsonb)||jsonb_build_array(file_data);ev:='evidence_uploaded';
 ELSE
  UPDATE public.phase384_attachments SET removed_at=clock_timestamp() WHERE id=p_id;
  SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO updated FROM jsonb_array_elements(coalesce(p.appeal_evidence_files,'[]'::jsonb)) x WHERE x->>'path' IS DISTINCT FROM a.object_path;
  ev:='evidence_removed';
 END IF;
 UPDATE public.competition_protests SET appeal_evidence_files=updated,evidence_files=updated,updated_at=clock_timestamp() WHERE id=p_dispute RETURNING * INTO p;
 INSERT INTO public.formal_appeal_timeline_events(dispute_id,competition_id,event_type,event_label,actor_id,metadata) VALUES(p_dispute,p_competition,ev,ev,auth.uid(),jsonb_build_object('attachment_id',a.id));
 RETURN jsonb_build_object('status','applied','id',a.id,'row',to_jsonb(p));
END $$;
REVOKE ALL ON FUNCTION public.phase384_attachment(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase384_attachment(uuid,uuid,uuid,text,jsonb) TO authenticated;
-- Legacy bracket route: exact persisted bout relation, no partial-name match,
-- atomic advancement and log, no overwrite of an occupied downstream slot.
CREATE FUNCTION public.phase384_advance(p_competition uuid,p_bout uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.referee_bouts; m public.bracket_matches; n public.bracket_matches; win text; lose text; target text;
BEGIN
 PERFORM 1 FROM public.competitions WHERE id=p_competition FOR UPDATE;
 SELECT * INTO b FROM public.referee_bouts WHERE id=p_bout AND competition_id=p_competition FOR UPDATE;
 IF NOT FOUND OR (public.phase374_official_manager(p_competition) OR (public.phase374_official_self(auth.uid()) AND b.referee_id=auth.uid())) IS NOT TRUE THEN RAISE EXCEPTION 'Bout scope required' USING ERRCODE='42501'; END IF;
 IF b.bout_status::text<>'completed' OR b.winner::text NOT IN ('red','blue') OR b.bout_type::text<>'kyorugi' OR NOT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase='scoring') THEN RAISE EXCEPTION 'Official completed bout required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.competition_protests WHERE competition_id=p_competition AND (status IN ('open','pending','under_review','escalated') OR phase384_correction_pending)) THEN RAISE EXCEPTION 'Unresolved appeal' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM public.bracket_matches WHERE competition_id=p_competition AND bout_id=p_bout)>1 THEN RAISE EXCEPTION 'Ambiguous bracket link' USING ERRCODE='22023'; END IF;
 SELECT * INTO m FROM public.bracket_matches WHERE competition_id=p_competition AND bout_id=p_bout FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','applied','advanced',false,'message','Aucun lien de bracket vérifié'); END IF;
 win:=CASE WHEN b.winner::text='red' THEN b.red_athlete_name ELSE b.blue_athlete_name END;
 lose:=CASE WHEN b.winner::text='red' THEN b.blue_athlete_name ELSE b.red_athlete_name END;
 IF win IS NULL OR lose IS NULL OR win=lose OR ((m.athlete1_name=win AND m.athlete2_name=lose) OR (m.athlete1_name=lose AND m.athlete2_name=win)) IS NOT TRUE OR m.category_name IS DISTINCT FROM b.category_name THEN RAISE EXCEPTION 'Bracket participants not verified' USING ERRCODE='42501'; END IF;
 IF m.status='completed' THEN
  IF m.winner_name IS DISTINCT FROM win OR NOT EXISTS(SELECT 1 FROM public.bracket_advancement_log WHERE bracket_match_id=m.id AND bout_id=b.id AND winner_name=win) THEN RAISE EXCEPTION 'Legacy advancement not verified' USING ERRCODE='40001'; END IF;
  RETURN jsonb_build_object('status','applied','advanced',true,'replayed',true,'bracket_match_id',m.id,'winner_name',win,'next_match_id',m.next_match_id,'next_match_updated',m.next_match_id IS NOT NULL);
 END IF;
 IF m.status NOT IN ('pending','in_progress') OR m.match_position<1 OR m.round_number<1 THEN RAISE EXCEPTION 'Bracket state invalid' USING ERRCODE='42501'; END IF;
 IF m.next_match_id IS NOT NULL THEN
  SELECT * INTO n FROM public.bracket_matches WHERE id=m.next_match_id AND competition_id=p_competition FOR UPDATE;
  IF NOT FOUND OR n.status<>'pending' OR n.category_name IS DISTINCT FROM m.category_name OR n.round_number<>m.round_number+1 OR n.match_position<>(m.match_position+1)/2 THEN RAISE EXCEPTION 'Downstream bracket not verified' USING ERRCODE='42501'; END IF;
  target:=CASE WHEN m.match_position%2=1 THEN n.athlete1_name ELSE n.athlete2_name END;
  IF target IS NOT NULL AND target NOT IN ('','À déterminer') THEN RAISE EXCEPTION 'Downstream slot occupied' USING ERRCODE='40001'; END IF;
  UPDATE public.bracket_matches SET athlete1_name=CASE WHEN m.match_position%2=1 THEN win ELSE athlete1_name END,athlete2_name=CASE WHEN m.match_position%2=0 THEN win ELSE athlete2_name END,updated_at=clock_timestamp() WHERE id=n.id;
 END IF;
 UPDATE public.bracket_matches SET status='completed',winner_name=win,loser_name=lose,completed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=m.id;
 INSERT INTO public.bracket_advancement_log(competition_id,bracket_match_id,bout_id,winner_name,loser_name,next_match_id,advanced_by,category_name,round_name) VALUES(p_competition,m.id,b.id,win,lose,m.next_match_id,auth.uid(),m.category_name,b.round_name);
 RETURN jsonb_build_object('status','applied','advanced',true,'bracket_match_id',m.id,'winner_name',win,'next_match_id',m.next_match_id,'next_match_updated',m.next_match_id IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.phase384_advance(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase384_advance(uuid,uuid) TO authenticated;
-- Retain only non-identifying public metadata after official publication.
CREATE FUNCTION public.phase384_public_competition(p_competition uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.competition_workflow_states WHERE competition_id=p_competition AND phase IN ('published','archived') AND results_published IS TRUE)
$$;
REVOKE ALL ON FUNCTION public.phase384_public_competition(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase384_public_competition(uuid) TO anon,authenticated;
DROP POLICY phase384_anon_cap ON public.bracket_matches;
CREATE POLICY phase384_anon_insert_cap ON public.bracket_matches AS RESTRICTIVE FOR INSERT TO anon WITH CHECK(false);
CREATE POLICY phase384_anon_update_cap ON public.bracket_matches AS RESTRICTIVE FOR UPDATE TO anon USING(false) WITH CHECK(false);
CREATE POLICY phase384_anon_delete_cap ON public.bracket_matches AS RESTRICTIVE FOR DELETE TO anon USING(false);
CREATE POLICY phase384_public_bracket ON public.bracket_matches FOR SELECT TO anon USING(public.phase384_public_competition(competition_id));
CREATE POLICY phase384_public_bracket_cap ON public.bracket_matches AS RESTRICTIVE FOR SELECT TO anon USING(public.phase384_public_competition(competition_id));
GRANT SELECT(id,competition_id,category_name,created_at,status) ON public.bracket_matches TO anon;
DROP POLICY phase384_anon_cap ON public.leaderboard_publish_log;
CREATE POLICY phase384_anon_insert_cap ON public.leaderboard_publish_log AS RESTRICTIVE FOR INSERT TO anon WITH CHECK(false);
CREATE POLICY phase384_anon_update_cap ON public.leaderboard_publish_log AS RESTRICTIVE FOR UPDATE TO anon USING(false) WITH CHECK(false);
CREATE POLICY phase384_anon_delete_cap ON public.leaderboard_publish_log AS RESTRICTIVE FOR DELETE TO anon USING(false);
CREATE POLICY phase384_public_leaderboard ON public.leaderboard_publish_log FOR SELECT TO anon USING(publish_status='published' AND public.phase384_public_competition(competition_id));
CREATE POLICY phase384_public_leaderboard_cap ON public.leaderboard_publish_log AS RESTRICTIVE FOR SELECT TO anon USING(publish_status='published' AND public.phase384_public_competition(competition_id));
GRANT SELECT(id,competition_id,category_key,publish_status,published_at) ON public.leaderboard_publish_log TO anon;
COMMIT;
