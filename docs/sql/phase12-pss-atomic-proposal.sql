-- PROPOSITION UNIQUEMENT. No automatic migration or production execution.
-- Requires schema/trigger/grant/RLS preflight on the target instance.
-- Same invoking identity and existing table RLS; no grant on any table.
BEGIN;
CREATE FUNCTION public.tkd365_submit_pss_v2(
  p_event_id uuid, p_competition_id uuid, p_tatami_number integer,
  p_match_id uuid, p_round_number integer, p_expected_version timestamptz,
  p_source text, p_red_score integer, p_blue_score integer,
  p_red_gam_jeom integer, p_blue_gam_jeom integer, p_time_remaining_secs integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_session public.tatami_sessions%ROWTYPE;
  v_id uuid;
  v_existing jsonb;
  v_payload jsonb;
  v_rows integer;
  v_source public.pss_data_feeds.pss_source%TYPE;
BEGIN
  -- Direct RPC invocation must obey the same current profile gate as the API.
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_profiles p WHERE p.id = v_actor
      AND p.is_active IS TRUE
      AND (p.is_super_admin IS TRUE OR
        (p.role = 'arbitre' AND p.is_independent_organizer IS NOT TRUE))
  ) THEN RETURN jsonb_build_object('outcome','denied'); END IF;
  IF p_event_id IS NULL OR p_competition_id IS NULL OR p_match_id IS NULL
     OR p_tatami_number IS NULL OR p_tatami_number < 1
     OR p_round_number IS NULL OR p_round_number < 1 OR p_expected_version IS NULL
     OR NOT isfinite(p_expected_version)
     OR p_source IS NULL OR p_source NOT IN ('daedo','kpnp','manual')
     OR p_red_score IS NULL OR p_red_score < 0 OR p_blue_score IS NULL OR p_blue_score < 0
     OR p_red_gam_jeom IS NULL OR p_red_gam_jeom < 0 OR p_blue_gam_jeom IS NULL OR p_blue_gam_jeom < 0
     OR p_time_remaining_secs < 0
  THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
  -- Supports both historical enum and text columns without altering the RPC signature.
  v_source := p_source;
  -- The deployment preflight must establish a unique competition/tatami key.
  -- Lock the existing scoped row to serialize score events for this scoreboard.
  SELECT s.* INTO v_session FROM public.tatami_sessions s
   WHERE s.competition_id = p_competition_id AND s.tatami_number = p_tatami_number
   ORDER BY s.id LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR (SELECT count(*) FROM public.tatami_sessions s
      WHERE s.competition_id = p_competition_id AND s.tatami_number = p_tatami_number) <> 1
  THEN RETURN jsonb_build_object('outcome','conflict'); END IF;
  -- Explicit canonical fields; do not accept or persist arbitrary JSON/credentials.
  v_payload := jsonb_build_object(
    'event_id',p_event_id,'actor_id',v_actor,'competition_id',p_competition_id,
    'tatami_number',p_tatami_number,'match_id',p_match_id,'round_number',p_round_number,
    'expected_session_version',p_expected_version,'pss_source',p_source,'is_active',true,
    'red_score',p_red_score,'blue_score',p_blue_score,'red_gam_jeom',p_red_gam_jeom,
    'blue_gam_jeom',p_blue_gam_jeom,'time_remaining_secs',p_time_remaining_secs);
  SELECT f.raw_payload INTO v_existing FROM public.pss_data_feeds f
   WHERE f.id = p_event_id AND f.competition_id = p_competition_id
     AND f.tatami_number = p_tatami_number;
  IF FOUND THEN
    IF v_existing = v_payload THEN
      RETURN jsonb_build_object('outcome','replayed','feed_id',p_event_id);
    END IF;
    RETURN jsonb_build_object('outcome','conflict');
  END IF;
  IF v_session.current_match_id IS DISTINCT FROM p_match_id OR
     v_session.round_number IS DISTINCT FROM p_round_number OR
     v_session.updated_at IS DISTINCT FROM p_expected_version
  THEN RETURN jsonb_build_object('outcome','conflict'); END IF;
  -- Subtransaction: if a restrictive UPDATE policy denies the scoreboard,
  -- roll back the event too. Other errors propagate and roll back the RPC.
  BEGIN
    INSERT INTO public.pss_data_feeds
      (id,competition_id,tatami_number,match_id,round_number,pss_source,
       red_score,blue_score,red_gam_jeom,blue_gam_jeom,time_remaining_secs,is_active,raw_payload)
    VALUES (p_event_id,p_competition_id,p_tatami_number,p_match_id,p_round_number,v_source,
      p_red_score,p_blue_score,p_red_gam_jeom,p_blue_gam_jeom,p_time_remaining_secs,true,v_payload)
    ON CONFLICT (id) DO NOTHING RETURNING id INTO v_id;
    IF v_id IS NULL THEN RETURN jsonb_build_object('outcome','conflict'); END IF;
    UPDATE public.tatami_sessions s SET red_score=p_red_score, blue_score=p_blue_score,
      red_gam_jeom=p_red_gam_jeom, blue_gam_jeom=p_blue_gam_jeom,
      time_remaining_secs=COALESCE(p_time_remaining_secs,s.time_remaining_secs),
      tatami_status='active',
      updated_at=GREATEST(clock_timestamp(), p_expected_version + interval '1 microsecond')
    WHERE s.id=v_session.id AND s.competition_id=p_competition_id AND s.tatami_number=p_tatami_number
      AND s.current_match_id=p_match_id AND s.round_number=p_round_number
      AND s.updated_at=p_expected_version;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 1 THEN RAISE EXCEPTION USING ERRCODE='P1201', MESSAGE='Score update not confirmed'; END IF;
  EXCEPTION WHEN SQLSTATE 'P1201' THEN
    RETURN jsonb_build_object('outcome','conflict');
  END;
  RETURN jsonb_build_object('outcome','applied','feed_id',v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.tkd365_submit_pss_v2(uuid,uuid,integer,uuid,integer,timestamptz,text,integer,integer,integer,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tkd365_submit_pss_v2(uuid,uuid,integer,uuid,integer,timestamptz,text,integer,integer,integer,integer,integer) TO authenticated;
COMMIT;
