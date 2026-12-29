-- RECIPE ONLY: never a production migration. Dedicated non-login, non-bypass
-- execution principal; application callers retain scoped reads but no direct
-- score mutation/journal append. Existing function body and signature unchanged.
CREATE ROLE tkd37_pss_executor NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public,auth,tkd36_private TO tkd37_pss_executor;
GRANT EXECUTE ON FUNCTION auth.uid(),tkd36_private.score_scope(uuid,uuid) TO tkd37_pss_executor;
GRANT SELECT(id,role,is_active,is_super_admin,is_independent_organizer) ON public.user_profiles TO tkd37_pss_executor;
GRANT SELECT ON public.tatami_sessions,public.pss_data_feeds TO tkd37_pss_executor;
GRANT UPDATE(red_score,blue_score,red_gam_jeom,blue_gam_jeom,time_remaining_secs,tatami_status,updated_at) ON public.tatami_sessions TO tkd37_pss_executor;
GRANT INSERT ON public.pss_data_feeds TO tkd37_pss_executor;
ALTER POLICY phase36_profile_self ON public.user_profiles TO authenticated,tkd37_pss_executor;
ALTER POLICY phase36_tatami_read ON public.tatami_sessions TO authenticated,tkd37_pss_executor;
ALTER POLICY phase36_tatami_write ON public.tatami_sessions TO tkd37_pss_executor;
ALTER POLICY phase36_feeds_read ON public.pss_data_feeds TO authenticated,tkd37_pss_executor;
-- The journal INSERT policy reads the scoreboard under the executor's scoped SELECT.
ALTER POLICY phase36_feeds_append ON public.pss_data_feeds TO tkd37_pss_executor;
REVOKE UPDATE(red_score,blue_score,red_gam_jeom,blue_gam_jeom,time_remaining_secs,tatami_status,updated_at) ON public.tatami_sessions FROM authenticated;
REVOKE INSERT ON public.pss_data_feeds FROM authenticated;
ALTER FUNCTION public.tkd365_submit_pss_v2(uuid,uuid,integer,uuid,integer,timestamptz,text,integer,integer,integer,integer,integer) OWNER TO tkd37_pss_executor;
ALTER FUNCTION public.tkd365_submit_pss_v2(uuid,uuid,integer,uuid,integer,timestamptz,text,integer,integer,integer,integer,integer) SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.tkd365_submit_pss_v2(uuid,uuid,integer,uuid,integer,timestamptz,text,integer,integer,integer,integer,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.tkd365_submit_pss_v2(uuid,uuid,integer,uuid,integer,timestamptz,text,integer,integer,integer,integer,integer) TO authenticated;
