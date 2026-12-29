-- CANDIDATE ONLY. Review actual role grants and deployments before applying.
-- Restrictive policies intersect even with pre-existing permissive ALL policies.
BEGIN;
CREATE OR REPLACE FUNCTION public.phase374_official_manager(p_competition uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT EXISTS (
   SELECT 1 FROM public.user_profiles p JOIN public.competitions c ON c.id=p_competition
   WHERE p.id=auth.uid() AND p.is_active IS TRUE
   AND (p.is_super_admin IS TRUE OR (p.is_independent_organizer IS NOT TRUE
        AND (p.role::text='federation' OR (p.role::text='ligue' AND c.created_by=p.id))))
 )
$$;
CREATE OR REPLACE FUNCTION public.phase374_official_self(p_official uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT EXISTS (SELECT 1 FROM public.user_profiles p
  WHERE p.id=auth.uid() AND p.id=p_official AND p.is_active IS TRUE
    AND p.is_independent_organizer IS NOT TRUE AND p.role::text='arbitre')
$$;
REVOKE ALL ON FUNCTION public.phase374_official_manager(uuid),public.phase374_official_self(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phase374_official_manager(uuid),public.phase374_official_self(uuid) TO authenticated;

-- Invoker trigger: a referee may respond to an existing invitation, not modify
-- its competition, identity, role, discipline, availability, or any other field.
CREATE OR REPLACE FUNCTION public.phase374_guard_official_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
 IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
   IF NOT public.phase374_official_manager(NEW.competition_id) THEN
     RAISE EXCEPTION 'Assignment creation denied' USING ERRCODE='42501';
   END IF;
   NEW.assigned_by:=auth.uid();
   RETURN NEW;
 END IF;
 IF public.phase374_official_manager(OLD.competition_id)
    AND public.phase374_official_manager(NEW.competition_id) THEN
   IF NEW.assigned_by IS DISTINCT FROM OLD.assigned_by THEN NEW.assigned_by:=auth.uid(); END IF;
   IF TG_TABLE_NAME='referee_assignments' THEN
     IF NEW.referee_id IS DISTINCT FROM OLD.referee_id OR NEW.competition_id IS DISTINCT FROM OLD.competition_id
        OR NEW.discipline IS DISTINCT FROM OLD.discipline THEN
       NEW.assignment_status:='pending'; NEW.confirmed_at:=NULL;
     END IF;
   END IF;
   RETURN NEW;
 END IF;
 IF TG_TABLE_NAME='referee_assignments' THEN
   IF NOT public.phase374_official_self(OLD.referee_id)
      OR (to_jsonb(NEW)-ARRAY['assignment_status','confirmed_at','updated_at'])
          IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['assignment_status','confirmed_at','updated_at'])
      OR OLD.assignment_status::text IS DISTINCT FROM 'pending'
      OR NEW.assignment_status::text NOT IN ('confirmed','declined') THEN
     RAISE EXCEPTION 'Only a response to an existing pending invitation is allowed' USING ERRCODE='42501';
   END IF;
   NEW.confirmed_at:=CASE WHEN NEW.assignment_status::text='confirmed' THEN statement_timestamp() ELSE NULL END;
   NEW.updated_at:=statement_timestamp();
   RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Assignment modification denied' USING ERRCODE='42501';
END;
$$;
REVOKE ALL ON FUNCTION public.phase374_guard_official_assignment() FROM PUBLIC,anon,authenticated;

ALTER TABLE public.referee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referee_assignments,public.judge_assignments FROM PUBLIC,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.referee_assignments,public.judge_assignments TO authenticated;

-- The matching permissive rules keep the intended workflows operational even
-- when there are no legacy permissive policies. The restrictive rules cap all
-- other permissive policies, including historical USING/WITH CHECK true.
CREATE POLICY phase374_referee_read ON public.referee_assignments FOR SELECT TO authenticated USING (public.phase374_official_manager(competition_id) OR public.phase374_official_self(referee_id));
CREATE POLICY phase374_referee_read_cap ON public.referee_assignments AS RESTRICTIVE FOR SELECT TO authenticated USING (public.phase374_official_manager(competition_id) OR public.phase374_official_self(referee_id));
CREATE POLICY phase374_referee_insert ON public.referee_assignments FOR INSERT TO authenticated WITH CHECK (public.phase374_official_manager(competition_id));
CREATE POLICY phase374_referee_insert_cap ON public.referee_assignments AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.phase374_official_manager(competition_id));
CREATE POLICY phase374_referee_update ON public.referee_assignments FOR UPDATE TO authenticated USING (public.phase374_official_manager(competition_id) OR public.phase374_official_self(referee_id)) WITH CHECK (public.phase374_official_manager(competition_id) OR public.phase374_official_self(referee_id));
CREATE POLICY phase374_referee_update_cap ON public.referee_assignments AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.phase374_official_manager(competition_id) OR public.phase374_official_self(referee_id)) WITH CHECK (public.phase374_official_manager(competition_id) OR public.phase374_official_self(referee_id));
CREATE POLICY phase374_referee_delete ON public.referee_assignments FOR DELETE TO authenticated USING (public.phase374_official_manager(competition_id));
CREATE POLICY phase374_referee_delete_cap ON public.referee_assignments AS RESTRICTIVE FOR DELETE TO authenticated USING (public.phase374_official_manager(competition_id));

CREATE POLICY phase374_judge_read ON public.judge_assignments FOR SELECT TO authenticated USING (public.phase374_official_manager(competition_id) OR public.phase374_official_self(judge_id));
CREATE POLICY phase374_judge_read_cap ON public.judge_assignments AS RESTRICTIVE FOR SELECT TO authenticated USING (public.phase374_official_manager(competition_id) OR public.phase374_official_self(judge_id));
CREATE POLICY phase374_judge_insert ON public.judge_assignments FOR INSERT TO authenticated WITH CHECK (public.phase374_official_manager(competition_id));
CREATE POLICY phase374_judge_insert_cap ON public.judge_assignments AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.phase374_official_manager(competition_id));
CREATE POLICY phase374_judge_update ON public.judge_assignments FOR UPDATE TO authenticated USING (public.phase374_official_manager(competition_id)) WITH CHECK (public.phase374_official_manager(competition_id));
CREATE POLICY phase374_judge_update_cap ON public.judge_assignments AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.phase374_official_manager(competition_id)) WITH CHECK (public.phase374_official_manager(competition_id));
CREATE POLICY phase374_judge_delete ON public.judge_assignments FOR DELETE TO authenticated USING (public.phase374_official_manager(competition_id));
CREATE POLICY phase374_judge_delete_cap ON public.judge_assignments AS RESTRICTIVE FOR DELETE TO authenticated USING (public.phase374_official_manager(competition_id));

CREATE TRIGGER phase374_guard_referee BEFORE INSERT OR UPDATE ON public.referee_assignments FOR EACH ROW EXECUTE FUNCTION public.phase374_guard_official_assignment();
CREATE TRIGGER phase374_guard_judge BEFORE INSERT OR UPDATE ON public.judge_assignments FOR EACH ROW EXECUTE FUNCTION public.phase374_guard_official_assignment();
COMMIT;
