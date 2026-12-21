-- Allow active clubs and coaches to submit and track grade requests only for
-- athletes linked to their own active club. Staff retains all review controls.
-- Review and authorize this file before manually running it in Supabase.

BEGIN;

DO $$
DECLARE
  unexpected_policies TEXT;
BEGIN
  SELECT string_agg(policyname, ', ' ORDER BY policyname)
  INTO unexpected_policies
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'grade_passages'
    AND policyname NOT IN (
      'grade_passages_read_authenticated',
      'grade_passages_insert_staff',
      'grade_passages_update_staff',
      'grade_passages_delete_staff',
      'grade_passages_select_staff_scope',
      'grade_passages_select_club_scope',
      'grade_passages_insert_staff_scope',
      'grade_passages_update_staff_scope',
      'grade_passages_delete_staff_scope'
    );

  IF unexpected_policies IS NOT NULL THEN
    RAISE EXCEPTION
      'Unexpected grade_passages policies require review before this fix: %',
      unexpected_policies;
  END IF;
END;
$$;

ALTER TABLE public.grade_passages
  ADD COLUMN IF NOT EXISTS athlete_id UUID
    REFERENCES public.athletes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS club_id UUID
    REFERENCES public.clubs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_grade_passages_athlete_id
  ON public.grade_passages(athlete_id);

CREATE INDEX IF NOT EXISTS idx_grade_passages_club_id
  ON public.grade_passages(club_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_grade_passages_one_active_request_per_belt
  ON public.grade_passages(athlete_id, target_belt)
  WHERE athlete_id IS NOT NULL
    AND exam_result = 'en attente'::public.exam_result
    AND rejected_at IS NULL;

CREATE OR REPLACE FUNCTION public.ap_grade_passage_current_club_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT CASE
    WHEN up.club_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN up.club_id::UUID
    ELSE NULL
  END
  FROM public.user_profiles up
  WHERE up.id = auth.uid()
    AND up.is_active IS TRUE
    AND up.role::TEXT IN ('club', 'coach')
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.ap_can_review_grade_passages()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_active IS TRUE
      AND (
        up.is_super_admin IS TRUE
        OR up.role::TEXT IN ('federation', 'ligue', 'maitre')
      )
  )
$$;

CREATE OR REPLACE FUNCTION public.submit_grade_passage_request(
  p_athlete_id UUID,
  p_target_belt public.belt_id,
  p_exam_date TEXT,
  p_notes TEXT DEFAULT ''
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_profile public.user_profiles%ROWTYPE;
  v_athlete public.athletes%ROWTYPE;
  v_club public.clubs%ROWTYPE;
  v_club_id UUID;
  v_exam_date DATE;
  v_category public.belt_category;
  v_request_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Connexion requise.';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.user_profiles
  WHERE id = auth.uid()
    AND is_active IS TRUE
  FOR SHARE;

  IF NOT FOUND OR v_profile.role::TEXT NOT IN ('club', 'coach') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Seuls les comptes actifs de club ou coach peuvent soumettre une demande.';
  END IF;

  v_club_id := public.ap_grade_passage_current_club_id();
  IF v_club_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Le compte doit être rattaché à un club valide.';
  END IF;

  IF p_exam_date IS NULL OR p_exam_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La date doit être au format AAAA-MM-JJ.';
  END IF;
  BEGIN
    v_exam_date := p_exam_date::DATE;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'La date demandée est invalide.';
  END;

  SELECT *
  INTO v_club
  FROM public.clubs
  WHERE id = v_club_id
    AND status::TEXT = 'actif'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Le club associé au compte n’est pas actif.';
  END IF;

  SELECT *
  INTO v_athlete
  FROM public.athletes
  WHERE id = p_athlete_id
    AND club_id = v_club_id
    AND status::TEXT = 'actif'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Cet athlète actif n’appartient pas au club associé au compte.';
  END IF;

  IF v_athlete.belt IS NULL OR NULLIF(BTRIM(v_athlete.license_no), '') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Le dossier athlète doit contenir une ceinture et une licence.';
  END IF;

  v_category := CASE
    WHEN p_target_belt::TEXT ~ '^[1-6]dan$' THEN 'noire'::public.belt_category
    ELSE 'couleur'::public.belt_category
  END;

  IF EXISTS (
    SELECT 1
    FROM public.grade_passages gp
    WHERE gp.athlete_id = v_athlete.id
      AND gp.target_belt = p_target_belt
      AND gp.exam_result::TEXT = 'en attente'
      AND gp.rejected_at IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Une demande active existe déjà pour cet athlète et ce grade.';
  END IF;

  INSERT INTO public.grade_passages (
    athlete_id,
    club_id,
    candidate_name,
    license_no,
    club,
    ligue,
    current_belt,
    target_belt,
    belt_category,
    exam_date,
    exam_result,
    approval_status,
    coach,
    age,
    notes,
    created_by
  )
  VALUES (
    v_athlete.id,
    v_club.id,
    v_athlete.name,
    v_athlete.license_no,
    v_club.name,
    COALESCE(NULLIF(v_club.ligue_name, ''), v_athlete.ligue, ''),
    v_athlete.belt,
    p_target_belt,
    v_category,
    v_exam_date::TEXT,
    'en attente'::public.exam_result,
    'soumis'::public.approval_status,
    COALESCE(NULLIF(v_athlete.coach, ''), v_profile.full_name, ''),
    COALESCE(
      CASE
        WHEN v_athlete.date_of_birth IS NOT NULL
          THEN EXTRACT(YEAR FROM age(v_exam_date, v_athlete.date_of_birth))::INTEGER
      END,
      v_athlete.age,
      0
    ),
    COALESCE(p_notes, ''),
    auth.uid()
  )
  RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_grade_passage_current_club_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ap_can_review_grade_passages() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_grade_passage_request(UUID, public.belt_id, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.ap_grade_passage_current_club_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_can_review_grade_passages() TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_grade_passage_request(UUID, public.belt_id, TEXT, TEXT) TO authenticated;

ALTER TABLE public.grade_passages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "grade_passages_read_authenticated" ON public.grade_passages;
DROP POLICY IF EXISTS "grade_passages_insert_staff" ON public.grade_passages;
DROP POLICY IF EXISTS "grade_passages_update_staff" ON public.grade_passages;
DROP POLICY IF EXISTS "grade_passages_delete_staff" ON public.grade_passages;
DROP POLICY IF EXISTS "grade_passages_select_staff_scope" ON public.grade_passages;
DROP POLICY IF EXISTS "grade_passages_select_club_scope" ON public.grade_passages;
DROP POLICY IF EXISTS "grade_passages_insert_staff_scope" ON public.grade_passages;
DROP POLICY IF EXISTS "grade_passages_update_staff_scope" ON public.grade_passages;
DROP POLICY IF EXISTS "grade_passages_delete_staff_scope" ON public.grade_passages;

CREATE POLICY "grade_passages_select_staff_scope"
  ON public.grade_passages
  FOR SELECT TO authenticated
  USING (public.ap_can_review_grade_passages());

CREATE POLICY "grade_passages_select_club_scope"
  ON public.grade_passages
  FOR SELECT TO authenticated
  USING (
    public.ap_grade_passage_current_club_id() IS NOT NULL
    AND club_id = public.ap_grade_passage_current_club_id()
  );

CREATE POLICY "grade_passages_insert_staff_scope"
  ON public.grade_passages
  FOR INSERT TO authenticated
  WITH CHECK (public.ap_can_review_grade_passages());

CREATE POLICY "grade_passages_update_staff_scope"
  ON public.grade_passages
  FOR UPDATE TO authenticated
  USING (public.ap_can_review_grade_passages())
  WITH CHECK (public.ap_can_review_grade_passages());

CREATE POLICY "grade_passages_delete_staff_scope"
  ON public.grade_passages
  FOR DELETE TO authenticated
  USING (public.ap_can_review_grade_passages());

COMMIT;
