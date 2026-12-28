-- LOCAL REHEARSAL ONLY. Applied to the empty reconstructed tables, not a migration.
-- Deliberately narrow scope: federal/super staff; league owner; assigned referee;
-- club and athlete own submissions; public official result projection.
ALTER TABLE public.competition_workflow_states DROP CONSTRAINT competition_workflow_states_phase_check;
ALTER TABLE public.competition_workflow_states ADD CONSTRAINT competition_workflow_states_phase_check
 CHECK (phase IN ('draft','open','closed','draws','tatami','scoring','results','published','archived'));
-- Reconcile reference defaults with src/lib/countryProfile.ts and club registration form.
ALTER TABLE public.ligues ALTER COLUMN pays SET DEFAULT 'Côte d’Ivoire', ALTER COLUMN federation SET DEFAULT 'Fédération Ivoirienne de Taekwondo';
ALTER TABLE public.clubs ALTER COLUMN pays SET DEFAULT 'Côte d’Ivoire', ALTER COLUMN federation SET DEFAULT 'Fédération Ivoirienne de Taekwondo';
ALTER TABLE public.club_competition_registrants ALTER COLUMN nationality SET DEFAULT 'CIV';
-- Preflight required by existing phase12 PSS proposal: new empty model only.
CREATE UNIQUE INDEX phase36_fixture_tatami_unique ON public.tatami_sessions(competition_id,tatami_number);
CREATE SCHEMA tkd36_private;
REVOKE ALL ON SCHEMA tkd36_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA tkd36_private TO anon, authenticated;

CREATE FUNCTION tkd36_private.staff_scope(p_competition uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM public.user_profiles p JOIN public.competitions c ON c.id=p_competition
 WHERE p.id=auth.uid() AND p.is_active IS TRUE AND
 (p.is_super_admin IS TRUE OR (p.is_independent_organizer IS NOT TRUE AND
 (p.role='federation' OR (p.role='ligue' AND c.created_by=p.id)))))
$$;
CREATE FUNCTION tkd36_private.registration_scope(p_competition uuid,p_club uuid,p_athlete uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT tkd36_private.staff_scope(p_competition) OR EXISTS (
 SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE
 AND p.is_independent_organizer IS NOT TRUE AND (
 (p.role='club' AND p.club_id=p_club::text) OR
 (p.role='athlete' AND EXISTS (SELECT 1 FROM public.athletes a WHERE a.id=p_athlete AND a.user_id=p.id))))
$$;
CREATE FUNCTION tkd36_private.score_scope(p_competition uuid,p_match uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM public.user_profiles p
 JOIN public.kyorugi_match_pairings m ON m.id=p_match AND m.competition_id=p_competition
 JOIN public.competition_workflow_states w ON w.competition_id=m.competition_id AND w.phase='scoring'
 WHERE p.id=auth.uid() AND p.is_active IS TRUE AND m.is_bye IS NOT TRUE
 AND m.status IN ('pending','in_progress') AND
 (p.is_super_admin IS TRUE OR (p.role='arbitre' AND p.is_independent_organizer IS NOT TRUE AND
 EXISTS (SELECT 1 FROM public.match_referee_assignments a WHERE a.pairing_id=m.id AND a.referee_user_id=p.id))))
$$;
CREATE FUNCTION tkd36_private.officially_published(p_competition uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM public.competition_workflow_states w
 WHERE w.competition_id=p_competition AND w.phase IN ('published','archived') AND w.results_published IS TRUE)
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tkd36_private FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION tkd36_private.staff_scope(uuid), tkd36_private.registration_scope(uuid,uuid,uuid), tkd36_private.score_scope(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION tkd36_private.officially_published(uuid) TO anon,authenticated;

-- No PIN hash, emails, or privilege changes exposed to the application role.
GRANT SELECT(id,role,is_active,is_super_admin,is_independent_organizer) ON public.user_profiles TO authenticated;
CREATE POLICY phase36_profile_self ON public.user_profiles FOR SELECT TO authenticated USING (id=(SELECT auth.uid()));
GRANT SELECT ON public.competition_athlete_registrations TO authenticated;
CREATE POLICY phase36_registration_scope ON public.competition_athlete_registrations FOR SELECT TO authenticated
 USING(tkd36_private.registration_scope(competition_id,club_id,athlete_id));
GRANT SELECT ON public.athlete_weigh_ins TO authenticated;
CREATE POLICY phase36_weigh_scope ON public.athlete_weigh_ins FOR SELECT TO authenticated
 USING(tkd36_private.registration_scope(competition_id,NULL,athlete_id));
GRANT SELECT ON public.competition_workflow_states,public.competition_brackets,public.tatami_match_slots TO authenticated;
CREATE POLICY phase36_workflow_staff ON public.competition_workflow_states FOR SELECT TO authenticated USING(tkd36_private.staff_scope(competition_id));
CREATE POLICY phase36_brackets_staff ON public.competition_brackets FOR SELECT TO authenticated USING(tkd36_private.staff_scope(competition_id));
CREATE POLICY phase36_slots_staff ON public.tatami_match_slots FOR SELECT TO authenticated USING(tkd36_private.staff_scope(competition_id));
-- The existing invoker RPC needs SELECT/UPDATE plus append-only events.
-- Direct score-column writes remain possible in this model. Production is blocked pending
-- reconciliation of actual legacy API paths, all closure guards and journal integrity.
GRANT SELECT ON public.tatami_sessions,public.pss_data_feeds TO authenticated;
GRANT UPDATE(red_score,blue_score,red_gam_jeom,blue_gam_jeom,time_remaining_secs,tatami_status,updated_at) ON public.tatami_sessions TO authenticated;
GRANT INSERT ON public.pss_data_feeds TO authenticated;
CREATE POLICY phase36_tatami_read ON public.tatami_sessions FOR SELECT TO authenticated
 USING(tkd36_private.score_scope(competition_id,current_match_id));
CREATE POLICY phase36_tatami_write ON public.tatami_sessions FOR UPDATE TO authenticated
 USING(tkd36_private.score_scope(competition_id,current_match_id))
 WITH CHECK(tkd36_private.score_scope(competition_id,current_match_id));
CREATE POLICY phase36_feeds_read ON public.pss_data_feeds FOR SELECT TO authenticated
 USING(tkd36_private.score_scope(competition_id,match_id));
CREATE POLICY phase36_feeds_append ON public.pss_data_feeds FOR INSERT TO authenticated
 WITH CHECK(tkd36_private.score_scope(competition_id,match_id) AND EXISTS (
 SELECT 1 FROM public.tatami_sessions s WHERE s.competition_id=pss_data_feeds.competition_id
 AND s.tatami_number=pss_data_feeds.tatami_number AND s.current_match_id=pss_data_feeds.match_id
 AND s.round_number=pss_data_feeds.round_number));
-- No public notes, recorder identifiers, or draft rows.
GRANT SELECT(id,competition_id,category_name,event_type,athlete_name,athlete_club,final_rank,medal,total_score,ranking_points_awarded,publish_status)
 ON public.competition_final_results TO anon,authenticated;
CREATE POLICY phase36_result_public ON public.competition_final_results FOR SELECT TO anon,authenticated
 USING(publish_status='published' AND tkd36_private.officially_published(competition_id));
CREATE POLICY phase36_result_staff ON public.competition_final_results FOR SELECT TO authenticated
 USING(tkd36_private.staff_scope(competition_id));
