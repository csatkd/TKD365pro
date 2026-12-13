-- Assignment Validation: double-booking, availability windows, judge-discipline qualifications
-- Adds DB-level helpers and a validation function for match official assignments

-- ── 1. Add discipline_qualifications column to judge_profiles ────────────────
ALTER TABLE public.judge_profiles
  ADD COLUMN IF NOT EXISTS discipline_qualifications TEXT[] DEFAULT ARRAY['kyorugi']::TEXT[];

-- ── 2. Function: check_official_double_booking ───────────────────────────────
-- Returns TRUE if the official is already assigned to a DIFFERENT match
-- on the same ring+round+competition (excluding the given assignment id)
CREATE OR REPLACE FUNCTION public.check_official_double_booking(
  p_official_id   UUID,
  p_official_name TEXT,
  p_competition_id UUID,
  p_ring_number   TEXT,
  p_round_label   TEXT,
  p_exclude_id    UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM public.match_official_assignments
  WHERE competition_id = p_competition_id
    AND ring_number    = p_ring_number
    AND round_label    = p_round_label
    AND assignment_status NOT IN ('declined', 'cancelled')
    AND (
      (p_official_id IS NOT NULL AND official_id = p_official_id)
      OR (p_official_id IS NULL AND official_name = p_official_name)
    )
    AND (p_exclude_id IS NULL OR id <> p_exclude_id);

  RETURN v_count > 0;
END;
$$;

-- ── 3. Function: check_official_availability ────────────────────────────────
-- Returns TRUE if the official has an 'unavailable' window covering the match date
-- (i.e. they are NOT available on that date for the given competition)
CREATE OR REPLACE FUNCTION public.check_official_unavailable(
  p_judge_profile_id UUID,
  p_referee_user_id  UUID,
  p_competition_id   UUID,
  p_match_date       DATE DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_count INTEGER;
  v_check_date DATE;
BEGIN
  -- Use match date or fall back to competition start date
  IF p_match_date IS NOT NULL THEN
    v_check_date := p_match_date;
  ELSE
    SELECT date_start::DATE INTO v_check_date
    FROM public.competitions
    WHERE id = p_competition_id
    LIMIT 1;
  END IF;

  IF v_check_date IS NULL THEN
    RETURN FALSE; -- cannot determine, allow
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.official_availability_windows
  WHERE availability_status = 'unavailable'
    AND v_check_date BETWEEN date_from AND date_to
    AND (
      (p_judge_profile_id IS NOT NULL AND judge_profile_id = p_judge_profile_id)
      OR (p_referee_user_id IS NOT NULL AND referee_user_id = p_referee_user_id)
    );

  RETURN v_count > 0;
END;
$$;

-- ── 4. Function: check_judge_discipline_qualified ────────────────────────────
-- Returns TRUE if the judge profile is qualified for the given discipline
CREATE OR REPLACE FUNCTION public.check_judge_discipline_qualified(
  p_judge_profile_id UUID,
  p_discipline       TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_qualifications TEXT[];
  v_specialization TEXT;
BEGIN
  IF p_judge_profile_id IS NULL THEN
    RETURN TRUE; -- no profile linked, skip check
  END IF;

  SELECT
    COALESCE(discipline_qualifications, ARRAY[]::TEXT[]),
    COALESCE(specialization, 'kyorugi')
  INTO v_qualifications, v_specialization
  FROM public.judge_profiles
  WHERE id = p_judge_profile_id
  LIMIT 1;

  -- Check explicit qualifications array first
  IF array_length(v_qualifications, 1) > 0 THEN
    RETURN p_discipline = ANY(v_qualifications);
  END IF;

  -- Fall back to specialization field
  RETURN (
    v_specialization = p_discipline
    OR v_specialization = 'both'
  );
END;
$$;

-- ── 5. Composite validation function ────────────────────────────────────────
-- Returns a JSON object with validation results for all three checks
CREATE OR REPLACE FUNCTION public.validate_match_assignment(
  p_official_id     UUID,
  p_official_name   TEXT,
  p_competition_id  UUID,
  p_ring_number     TEXT,
  p_round_label     TEXT,
  p_discipline      TEXT,
  p_official_role   TEXT,
  p_judge_profile_id UUID DEFAULT NULL,
  p_match_date      DATE DEFAULT NULL,
  p_exclude_id      UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_double_booked   BOOLEAN := FALSE;
  v_unavailable     BOOLEAN := FALSE;
  v_unqualified     BOOLEAN := FALSE;
  v_warnings        TEXT[]  := ARRAY[]::TEXT[];
BEGIN
  -- 1. Double-booking check
  IF p_competition_id IS NOT NULL AND p_ring_number IS NOT NULL AND p_round_label IS NOT NULL THEN
    v_double_booked := public.check_official_double_booking(
      p_official_id, p_official_name, p_competition_id,
      p_ring_number, p_round_label, p_exclude_id
    );
    IF v_double_booked THEN
      v_warnings := array_append(v_warnings,
        'Double assignation : cet officiel est déjà assigné à ce ring/round.');
    END IF;
  END IF;

  -- 2. Availability window check
  IF p_official_id IS NOT NULL OR p_judge_profile_id IS NOT NULL THEN
    v_unavailable := public.check_official_unavailable(
      p_judge_profile_id,
      p_official_id,
      p_competition_id,
      p_match_date
    );
    IF v_unavailable THEN
      v_warnings := array_append(v_warnings,
        'Indisponibilité : cet officiel a déclaré une indisponibilité pour cette période.');
    END IF;
  END IF;

  -- 3. Judge discipline qualification check (only for judges)
  IF p_official_role = 'judge' AND p_judge_profile_id IS NOT NULL THEN
    v_unqualified := NOT public.check_judge_discipline_qualified(p_judge_profile_id, p_discipline);
    IF v_unqualified THEN
      v_warnings := array_append(v_warnings,
        'Qualification : ce juge n''est pas qualifié pour la discipline ' || p_discipline || '.');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'double_booked',  v_double_booked,
    'unavailable',    v_unavailable,
    'unqualified',    v_unqualified,
    'has_warnings',   (v_double_booked OR v_unavailable OR v_unqualified),
    'warnings',       to_jsonb(v_warnings)
  );
END;
$$;

-- ── 6. Add validation_flags column to match_official_assignments ─────────────
ALTER TABLE public.match_official_assignments
  ADD COLUMN IF NOT EXISTS validation_flags JSONB DEFAULT '{}'::JSONB;

-- ── 7. Update existing rows to have empty validation flags ───────────────────
UPDATE public.match_official_assignments
SET validation_flags = '{}'::JSONB
WHERE validation_flags IS NULL;

-- ── 8. Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_moa_official_competition
  ON public.match_official_assignments(official_id, competition_id);
CREATE INDEX IF NOT EXISTS idx_moa_ring_round
  ON public.match_official_assignments(ring_number, round_label, competition_id);
CREATE INDEX IF NOT EXISTS idx_judge_profiles_discipline_qualifications
  ON public.judge_profiles USING GIN(discipline_qualifications);
