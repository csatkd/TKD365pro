-- ============================================================
-- Live match result entry (winner, points, time)
-- - Federation admins: record any match
-- - Referees (arbitre): record only matches assigned to them
-- - Results propagate to dashboard / bracket / public results in realtime
-- ============================================================

-- 1. Result columns on the canonical pairings table
ALTER TABLE public.kyorugi_match_pairings
  ADD COLUMN IF NOT EXISTS match_duration_seconds INTEGER,
  ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recorded_at TIMESTAMPTZ;

-- 2. Referee -> matchup assignment table
CREATE TABLE IF NOT EXISTS public.match_referee_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pairing_id UUID NOT NULL REFERENCES public.kyorugi_match_pairings(id) ON DELETE CASCADE,
  referee_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_match_referee_assignments_unique
  ON public.match_referee_assignments(pairing_id, referee_user_id);
CREATE INDEX IF NOT EXISTS idx_match_referee_assignments_referee
  ON public.match_referee_assignments(referee_user_id);
CREATE INDEX IF NOT EXISTS idx_match_referee_assignments_pairing
  ON public.match_referee_assignments(pairing_id);

-- 3. Helper functions (before policies)
CREATE OR REPLACE FUNCTION public.is_match_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND (p.is_super_admin = true OR p.role IN ('federation', 'ligue'))
  )
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_referee(p_pairing_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.match_referee_assignments a
    JOIN public.user_profiles p ON p.id = a.referee_user_id
    WHERE a.pairing_id = p_pairing_id
      AND a.referee_user_id = auth.uid()
      AND p.is_active = true
      AND p.role = 'arbitre'
  )
$$;

-- 4. Record result RPC (single, permission-checked write path)
CREATE OR REPLACE FUNCTION public.record_match_result(
  p_pairing_id UUID,
  p_winner_side TEXT,
  p_score_athlete1 INTEGER,
  p_score_athlete2 INTEGER,
  p_duration_seconds INTEGER,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.kyorugi_match_pairings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.kyorugi_match_pairings;
  v_winner_name TEXT;
  v_winner_license TEXT;
  v_winner_club TEXT;
  v_next public.kyorugi_match_pairings;
  v_target_slot INTEGER;
  v_max_round INTEGER;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT * INTO v_row FROM public.kyorugi_match_pairings WHERE id = p_pairing_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Combat introuvable';
  END IF;

  IF NOT (public.is_match_admin() OR public.is_assigned_referee(p_pairing_id)) THEN
    RAISE EXCEPTION 'Vous n''etes pas autorise a saisir le resultat de ce combat (arbitre non assigne)';
  END IF;

  IF v_row.is_bye THEN
    RAISE EXCEPTION 'Un combat exempte (bye) n''a pas de resultat a saisir';
  END IF;

  IF v_row.athlete2_name IS NULL OR btrim(v_row.athlete2_name) = '' THEN
    RAISE EXCEPTION 'Le combat n''a pas encore ses deux athletes';
  END IF;

  IF p_winner_side NOT IN ('athlete1', 'athlete2') THEN
    RAISE EXCEPTION 'Vainqueur invalide';
  END IF;

  IF p_score_athlete1 IS NULL OR p_score_athlete2 IS NULL
     OR p_score_athlete1 < 0 OR p_score_athlete2 < 0 THEN
    RAISE EXCEPTION 'Points invalides';
  END IF;

  IF p_duration_seconds IS NULL OR p_duration_seconds < 0 OR p_duration_seconds > 7200 THEN
    RAISE EXCEPTION 'Duree invalide';
  END IF;

  -- Referees cannot overwrite an already validated result; admins can correct it
  IF v_row.status = 'completed' AND NOT public.is_match_admin() THEN
    RAISE EXCEPTION 'Resultat deja valide : seul un administrateur peut le corriger';
  END IF;

  IF p_winner_side = 'athlete1' THEN
    v_winner_name := v_row.athlete1_name;
    v_winner_license := v_row.athlete1_license;
    v_winner_club := v_row.athlete1_club;
  ELSE
    v_winner_name := v_row.athlete2_name;
    v_winner_license := v_row.athlete2_license;
    v_winner_club := v_row.athlete2_club;
  END IF;

  UPDATE public.kyorugi_match_pairings
  SET status = 'completed',
      winner_name = v_winner_name,
      winner_license = v_winner_license,
      score_athlete1 = p_score_athlete1::TEXT,
      score_athlete2 = p_score_athlete2::TEXT,
      match_duration_seconds = p_duration_seconds,
      notes = COALESCE(NULLIF(btrim(p_notes), ''), notes),
      recorded_by = v_uid,
      recorded_at = v_now,
      started_at = COALESCE(started_at, v_now - make_interval(secs => p_duration_seconds)),
      ended_at = v_now
  WHERE id = p_pairing_id
  RETURNING * INTO v_row;

  -- Advance the winner to the next round (single elimination layout)
  SELECT MAX(round_number) INTO v_max_round
  FROM public.kyorugi_match_pairings
  WHERE competition_id IS NOT DISTINCT FROM v_row.competition_id
    AND weight_category = v_row.weight_category
    AND age_category = v_row.age_category
    AND gender = v_row.gender
    AND COALESCE(bracket_side, 'winners') = COALESCE(v_row.bracket_side, 'winners');

  IF v_row.round_number < COALESCE(v_max_round, v_row.round_number) THEN
    SELECT * INTO v_next
    FROM public.kyorugi_match_pairings
    WHERE competition_id IS NOT DISTINCT FROM v_row.competition_id
      AND weight_category = v_row.weight_category
      AND age_category = v_row.age_category
      AND gender = v_row.gender
      AND COALESCE(bracket_side, 'winners') = COALESCE(v_row.bracket_side, 'winners')
      AND round_number = v_row.round_number + 1
      AND match_number = ((v_row.match_number + 1) / 2)
    LIMIT 1
    FOR UPDATE;

    IF FOUND AND v_next.status <> 'completed' THEN
      v_target_slot := CASE WHEN (v_row.match_number % 2) = 1 THEN 1 ELSE 2 END;
      IF v_target_slot = 1 THEN
        UPDATE public.kyorugi_match_pairings
        SET athlete1_name = v_winner_name,
            athlete1_license = v_winner_license,
            athlete1_club = v_winner_club
        WHERE id = v_next.id;
      ELSE
        UPDATE public.kyorugi_match_pairings
        SET athlete2_name = v_winner_name,
            athlete2_license = v_winner_license,
            athlete2_club = v_winner_club
        WHERE id = v_next.id;
      END IF;
    END IF;
  END IF;

  -- Mirror into the live tables read by the dashboard and the live bracket view
  UPDATE public.kyorugi_matches km
  SET red_score = p_score_athlete1,
      blue_score = p_score_athlete2,
      winner_side = CASE WHEN p_winner_side = 'athlete1' THEN 'red' ELSE 'blue' END,
      win_method = CASE WHEN km.win_method = '' THEN 'points' ELSE km.win_method END,
      match_status = 'completed',
      duration_secs = p_duration_seconds,
      recorded_by = v_uid,
      updated_at = v_now
  WHERE km.competition_id IS NOT DISTINCT FROM v_row.competition_id
    AND lower(btrim(COALESCE(km.red_name, ''))) = lower(btrim(v_row.athlete1_name))
    AND lower(btrim(COALESCE(km.blue_name, ''))) = lower(btrim(COALESCE(v_row.athlete2_name, '')))
    AND km.match_status <> 'completed';

  UPDATE public.bracket_matches bm
  SET winner_name = v_winner_name,
      loser_name = CASE WHEN p_winner_side = 'athlete1' THEN v_row.athlete2_name ELSE v_row.athlete1_name END,
      status = 'completed',
      completed_at = v_now,
      updated_at = v_now
  WHERE bm.competition_id IS NOT DISTINCT FROM v_row.competition_id
    AND lower(btrim(COALESCE(bm.athlete1_name, ''))) = lower(btrim(v_row.athlete1_name))
    AND lower(btrim(COALESCE(bm.athlete2_name, ''))) = lower(btrim(COALESCE(v_row.athlete2_name, '')))
    AND bm.status <> 'completed';

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.record_match_result(UUID, TEXT, INTEGER, INTEGER, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_match_result(UUID, TEXT, INTEGER, INTEGER, INTEGER, TEXT) TO authenticated;

-- Mark a match as started (live) - same permission rule
CREATE OR REPLACE FUNCTION public.start_match(p_pairing_id UUID)
RETURNS public.kyorugi_match_pairings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.kyorugi_match_pairings;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF NOT (public.is_match_admin() OR public.is_assigned_referee(p_pairing_id)) THEN
    RAISE EXCEPTION 'Vous n''etes pas autorise a demarrer ce combat (arbitre non assigne)';
  END IF;

  UPDATE public.kyorugi_match_pairings
  SET status = 'in_progress',
      started_at = COALESCE(started_at, now())
  WHERE id = p_pairing_id
    AND status = 'pending'
    AND is_bye = false
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    SELECT * INTO v_row FROM public.kyorugi_match_pairings WHERE id = p_pairing_id;
  END IF;
  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.start_match(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_match(UUID) TO authenticated;

-- 5. RLS
ALTER TABLE public.match_referee_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mra_select_own_or_admin" ON public.match_referee_assignments;
CREATE POLICY "mra_select_own_or_admin"
  ON public.match_referee_assignments
  FOR SELECT
  TO authenticated
  USING (referee_user_id = auth.uid() OR public.is_match_admin());

DROP POLICY IF EXISTS "mra_admin_insert" ON public.match_referee_assignments;
CREATE POLICY "mra_admin_insert"
  ON public.match_referee_assignments
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_match_admin());

DROP POLICY IF EXISTS "mra_admin_update" ON public.match_referee_assignments;
CREATE POLICY "mra_admin_update"
  ON public.match_referee_assignments
  FOR UPDATE
  TO authenticated
  USING (public.is_match_admin())
  WITH CHECK (public.is_match_admin());

DROP POLICY IF EXISTS "mra_admin_delete" ON public.match_referee_assignments;
CREATE POLICY "mra_admin_delete"
  ON public.match_referee_assignments
  FOR DELETE
  TO authenticated
  USING (public.is_match_admin());

-- Pairings: direct writes restricted to federation admins; referees write through the RPC only
DROP POLICY IF EXISTS "staff_manage_kyorugi_pairings" ON public.kyorugi_match_pairings;
DROP POLICY IF EXISTS "match_admin_manage_kyorugi_pairings" ON public.kyorugi_match_pairings;
CREATE POLICY "match_admin_manage_kyorugi_pairings"
  ON public.kyorugi_match_pairings
  FOR ALL
  TO authenticated
  USING (public.is_match_admin())
  WITH CHECK (public.is_match_admin());

-- 6. Realtime (guarded)
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['kyorugi_match_pairings', 'kyorugi_matches', 'bracket_matches', 'match_referee_assignments']
  LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t)
       AND NOT EXISTS (
         SELECT 1 FROM pg_publication_tables
         WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
       ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;
