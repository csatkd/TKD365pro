-- Bracket athlete-to-slot linking and pre-publication validation

-- ─── Columns ────────────────────────────────────────────────────────────────

ALTER TABLE public.bracket_athlete_seeds
  ADD COLUMN IF NOT EXISTS athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL;

ALTER TABLE public.bracket_generation_sessions
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS published_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- ─── Indexes ────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_bas_athlete_id ON public.bracket_athlete_seeds(athlete_id);

-- ─── Validation function ────────────────────────────────────────────────────
-- Returns one row per issue. severity = 'error' blocks publication.

CREATE OR REPLACE FUNCTION public.validate_bracket_session(p_session_id UUID)
RETURNS TABLE(severity TEXT, code TEXT, message TEXT, seed_id UUID)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_total INTEGER;
  v_real INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_total FROM public.bracket_athlete_seeds s WHERE s.session_id = p_session_id;
  SELECT COUNT(*) INTO v_real FROM public.bracket_athlete_seeds s WHERE s.session_id = p_session_id AND COALESCE(s.is_bye, false) = false;

  IF v_real < 2 THEN
    RETURN QUERY SELECT 'error'::TEXT, 'MIN_ATHLETES'::TEXT, 'Au moins 2 athletes sont requis'::TEXT, NULL::UUID;
  END IF;

  -- Real slots must be linked to an athlete record
  RETURN QUERY
    SELECT 'error'::TEXT, 'UNLINKED'::TEXT,
           ('Slot #' || COALESCE(s.matchup_slot, 0) || ' : "' || COALESCE(NULLIF(s.athlete_name, ''), 'vide') || '" non lie a un athlete')::TEXT,
           s.id
    FROM public.bracket_athlete_seeds s
    WHERE s.session_id = p_session_id AND COALESCE(s.is_bye, false) = false AND s.athlete_id IS NULL;

  -- Same athlete placed twice in one bracket
  RETURN QUERY
    SELECT 'error'::TEXT, 'DUPLICATE_ATHLETE'::TEXT,
           ('Athlete "' || MAX(s.athlete_name) || '" present ' || COUNT(*) || ' fois dans ce bracket')::TEXT,
           NULL::UUID
    FROM public.bracket_athlete_seeds s
    WHERE s.session_id = p_session_id AND s.athlete_id IS NOT NULL
    GROUP BY s.athlete_id HAVING COUNT(*) > 1;

  -- Duplicate seed numbers
  RETURN QUERY
    SELECT 'error'::TEXT, 'DUPLICATE_SEED'::TEXT,
           ('Numero de seed ' || s.seed_number || ' utilise ' || COUNT(*) || ' fois')::TEXT,
           NULL::UUID
    FROM public.bracket_athlete_seeds s
    WHERE s.session_id = p_session_id
    GROUP BY s.seed_number HAVING COUNT(*) > 1;

  -- Slots with more than 2 entries
  RETURN QUERY
    SELECT 'error'::TEXT, 'SLOT_OVERFLOW'::TEXT,
           ('Slot #' || s.matchup_slot || ' contient ' || COUNT(*) || ' entrees (max 2)')::TEXT,
           NULL::UUID
    FROM public.bracket_athlete_seeds s
    WHERE s.session_id = p_session_id AND s.matchup_slot IS NOT NULL
    GROUP BY s.matchup_slot HAVING COUNT(*) > 2;

  -- Linked athlete must exist and be active
  RETURN QUERY
    SELECT 'error'::TEXT, 'INACTIVE_ATHLETE'::TEXT,
           ('Athlete "' || s.athlete_name || '" n''est pas actif (statut : ' || a.status::TEXT || ')')::TEXT,
           s.id
    FROM public.bracket_athlete_seeds s
    JOIN public.athletes a ON a.id = s.athlete_id
    WHERE s.session_id = p_session_id AND a.status::TEXT <> 'actif';

  -- Athlete already placed in another live bracket of the same competition and discipline
  RETURN QUERY
    SELECT 'error'::TEXT, 'ALREADY_IN_OTHER_BRACKET'::TEXT,
           ('Athlete "' || s.athlete_name || '" deja dans le bracket publie "' || g2.category_name || '"')::TEXT,
           s.id
    FROM public.bracket_athlete_seeds s
    JOIN public.bracket_generation_sessions g1 ON g1.id = s.session_id
    JOIN public.bracket_athlete_seeds s2 ON s2.athlete_id = s.athlete_id AND s2.session_id <> s.session_id
    JOIN public.bracket_generation_sessions g2 ON g2.id = s2.session_id
    WHERE s.session_id = p_session_id AND s.athlete_id IS NOT NULL
      AND g2.competition_id = g1.competition_id
      AND g2.discipline = g1.discipline
      AND g2.status = 'published';

  -- Warning: odd number of entries without BYE
  IF v_total > 1 AND (v_total % 2) = 1 THEN
    RETURN QUERY SELECT 'warning'::TEXT, 'ODD_COUNT'::TEXT,
      'Nombre impair d''entrees : ajoutez un BYE pour completer le tableau'::TEXT, NULL::UUID;
  END IF;

  -- Warning: expired license or medical certificate
  RETURN QUERY
    SELECT 'warning'::TEXT, 'LICENSE_INVALID'::TEXT,
           ('Licence non valide pour "' || s.athlete_name || '"')::TEXT, s.id
    FROM public.bracket_athlete_seeds s
    JOIN public.athletes a ON a.id = s.athlete_id
    WHERE s.session_id = p_session_id AND COALESCE(a.license_valid, false) = false;

  RETURN QUERY
    SELECT 'warning'::TEXT, 'MEDICAL_INVALID'::TEXT,
           ('Certificat medical non valide pour "' || s.athlete_name || '"')::TEXT, s.id
    FROM public.bracket_athlete_seeds s
    JOIN public.athletes a ON a.id = s.athlete_id
    WHERE s.session_id = p_session_id AND COALESCE(a.medical_cert_valid, false) = false;
END;
$func$;

-- ─── Publish guard trigger ──────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.enforce_bracket_publish_validation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_errors INTEGER;
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    SELECT COUNT(*) INTO v_errors FROM public.validate_bracket_session(NEW.id) v WHERE v.severity = 'error';
    IF v_errors > 0 THEN
      RAISE EXCEPTION 'Publication refusee : % erreur(s) de validation du bracket', v_errors;
    END IF;
    NEW.published_at := now();
    NEW.published_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_enforce_bracket_publish_validation ON public.bracket_generation_sessions;
CREATE TRIGGER trg_enforce_bracket_publish_validation
  BEFORE UPDATE ON public.bracket_generation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_bracket_publish_validation();
