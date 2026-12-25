-- Prepare only: review and apply separately to the intended Supabase project.
-- WT rule profiles are versioned; each competition keeps an immutable snapshot.

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.competitions') IS NULL
     OR to_regclass('public.user_profiles') IS NULL
     OR to_regclass('public.competition_workflow_states') IS NULL THEN
    RAISE EXCEPTION 'WT rule profile preflight failed: competitions, user_profiles, and competition_workflow_states are required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'competitions'
      AND column_name IN ('comp_type', 'status')
    GROUP BY table_name
    HAVING count(*) = 2
  ) THEN
    RAISE EXCEPTION 'WT rule profile preflight failed: competitions.comp_type and competitions.status are required';
  END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public.competition_rule_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  discipline text NOT NULL CHECK (discipline IN ('Kyorugi', 'Poomsae')),
  version text NOT NULL CHECK (btrim(version) <> ''),
  effective_on date NOT NULL,
  source_url text NOT NULL CHECK (source_url ~ '^https://'),
  amendment_url text NOT NULL CHECK (amendment_url ~ '^https://'),
  rules jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'object'),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'superseded')),
  last_checked_at timestamptz,
  checked_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (discipline, version)
);

CREATE UNIQUE INDEX IF NOT EXISTS competition_rule_profiles_one_active_per_discipline
  ON public.competition_rule_profiles (discipline)
  WHERE status = 'active';

ALTER TABLE public.competition_rule_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.competition_rule_profiles FROM PUBLIC, anon;
GRANT SELECT ON public.competition_rule_profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.competition_rule_profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.can_manage_competition_rule_profiles()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.is_active = true
      AND (profile.role::text = 'federation' OR profile.is_super_admin = true)
  );
$function$;

REVOKE ALL ON FUNCTION public.can_manage_competition_rule_profiles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_competition_rule_profiles() TO authenticated;

DROP POLICY IF EXISTS competition_rule_profiles_read ON public.competition_rule_profiles;
CREATE POLICY competition_rule_profiles_read
  ON public.competition_rule_profiles
  FOR SELECT TO authenticated
  USING (status = 'active' OR public.can_manage_competition_rule_profiles());

DROP POLICY IF EXISTS competition_rule_profiles_insert ON public.competition_rule_profiles;
CREATE POLICY competition_rule_profiles_insert
  ON public.competition_rule_profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_competition_rule_profiles() AND status = 'draft');

DROP POLICY IF EXISTS competition_rule_profiles_update ON public.competition_rule_profiles;
CREATE POLICY competition_rule_profiles_update
  ON public.competition_rule_profiles
  FOR UPDATE TO authenticated
  USING (public.can_manage_competition_rule_profiles() AND status = 'draft')
  WITH CHECK (public.can_manage_competition_rule_profiles() AND status = 'draft');

DROP POLICY IF EXISTS competition_rule_profiles_delete ON public.competition_rule_profiles;
CREATE POLICY competition_rule_profiles_delete
  ON public.competition_rule_profiles
  FOR DELETE TO authenticated
  USING (public.can_manage_competition_rule_profiles() AND status = 'draft');

INSERT INTO public.competition_rule_profiles (
  id, discipline, version, effective_on, source_url, amendment_url, rules,
  status, last_checked_at
)
VALUES
(
  '204f0001-0000-4000-8000-000000000001',
  'Kyorugi',
  'WT Kyorugi — 1 novembre 2026',
  '2026-11-01',
  'https://www.worldtaekwondo.org/upload/files/2026/10/6ecc9dfe-6442-4460-91d4-8314b349a156.pdf',
  'https://www.worldtaekwondo.org/upload/files/2026/10/45f16f3f-93f6-4c4a-b368-12bafe7abab2.pdf',
  '{
    "points": {
      "punch": 1,
      "bodyKick": 2,
      "headKick": 3,
      "turningBodyKick": 4,
      "turningHeadKick": 6
    },
    "timing": {
      "rounds": 3,
      "roundSeconds": 120,
      "breakSeconds": 60,
      "goldenRoundSeconds": 60,
      "bestOfThreeGoldenRound": false,
      "technicalDelegateMayAdjust": [60, 90, 120, 300]
    },
    "penalties": {
      "standardGamJeomPoints": 1,
      "lastTenSecondsSpecialGamJeomPoints": 2,
      "disqualificationAtGamJeom": 10,
      "pointGap": 15,
      "pointGapExcludedFrom": ["senior semi-final", "senior final"]
    },
    "eligibility": {
      "ageBasis": "event_year",
      "weightClassSource": "event_profile"
    },
    "bestOfThreeTieBreakOrder": [
      "round victories",
      "turning-kick points",
      "first PSS score excluding Gam-jeom",
      "number of PSS hits when no points were scored",
      "first PSS hit",
      "judges, referee, or video review according to the event jury"
    ]
  }'::jsonb,
  'active',
  '2026-12-25 00:00:00+00'
),
(
  '204f0002-0000-4000-8000-000000000002',
  'Poomsae',
  'WT Poomsae — 30 septembre 2024',
  '2024-09-30',
  'https://www.worldtaekwondo.org/att_file/documents/Poomsae%20Competition%20Rules%20and%20Interpretation%20%28In%20force%20as%20of%20September%2030%202024%29.pdf',
  'https://www.worldtaekwondo.org/att_file/documents/Amendment%20Proposal%20to%20the%20Poomsae%20Competition%20Rules%20and%20Interpretation%20%2830%20September%2C%202024%29_v2.pdf',
  '{
    "scoring": {
      "recognized": {
        "components": {"technique": 0, "accuracy": 4, "presentation": 6},
        "deductions": "subtract"
      },
      "freestyle": {
        "components": {"technique": 6, "accuracy": 0, "presentation": 4},
        "deductions": "subtract"
      }
    },
    "judges": {
      "allowedPanelSizes": [5, 7],
      "dropHighest": 1,
      "dropLowest": 1,
      "trimEachComponentSeparately": true
    },
    "age": {
      "basis": "event_year",
      "cadet": {"min": 12, "max": 14},
      "junior": {"min": 15, "max": 17},
      "seniorFrom": 18
    },
    "competitionFormats": ["single_elimination", "round_robin", "cut_off"]
  }'::jsonb,
  'active',
  '2026-12-25 00:00:00+00'
)
ON CONFLICT (discipline, version) DO NOTHING;

ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS rule_source text NOT NULL DEFAULT 'local'
    CHECK (rule_source IN ('wt', 'local')),
  ADD COLUMN IF NOT EXISTS kyorugi_match_format text NOT NULL DEFAULT 'standard'
    CHECK (kyorugi_match_format IN ('standard', 'best_of_three')),
  ADD COLUMN IF NOT EXISTS rule_profile_id uuid
    REFERENCES public.competition_rule_profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS rule_profile_version text,
  ADD COLUMN IF NOT EXISTS rule_profile_effective_on date,
  ADD COLUMN IF NOT EXISTS rule_source_url text,
  ADD COLUMN IF NOT EXISTS local_rules_note text,
  ADD COLUMN IF NOT EXISTS rule_profile_snapshot jsonb;

CREATE INDEX IF NOT EXISTS competitions_rule_profile_id_idx
  ON public.competitions (rule_profile_id)
  WHERE rule_profile_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.capture_competition_rule_profile_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_profile public.competition_rule_profiles%ROWTYPE;
  v_phase text;
  v_rule_fields_changed boolean;
  v_expected_discipline text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_rule_fields_changed := true;
  ELSE
    v_rule_fields_changed := OLD.rule_source IS DISTINCT FROM NEW.rule_source
      OR OLD.rule_profile_id IS DISTINCT FROM NEW.rule_profile_id
      OR OLD.rule_source_url IS DISTINCT FROM NEW.rule_source_url
      OR OLD.local_rules_note IS DISTINCT FROM NEW.local_rules_note
      OR OLD.kyorugi_match_format IS DISTINCT FROM NEW.kyorugi_match_format
      OR OLD.rule_profile_version IS DISTINCT FROM NEW.rule_profile_version
      OR OLD.rule_profile_effective_on IS DISTINCT FROM NEW.rule_profile_effective_on
      OR OLD.rule_profile_snapshot IS DISTINCT FROM NEW.rule_profile_snapshot
      OR OLD.comp_type IS DISTINCT FROM NEW.comp_type;
  END IF;

  IF NOT v_rule_fields_changed THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT phase INTO v_phase
    FROM public.competition_workflow_states
    WHERE competition_id = OLD.id;

    IF (v_phase IS NOT NULL AND v_phase <> 'draft')
       OR COALESCE(OLD.status::text, '') NOT IN ('draft', 'brouillon') THEN
      RAISE EXCEPTION 'Le règlement est verrouillé après la configuration du brouillon'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  IF NEW.rule_source = 'wt' THEN
    IF NEW.comp_type::text NOT IN ('Kyorugi', 'Poomsae')
       OR NEW.rule_profile_id IS NULL THEN
      RAISE EXCEPTION 'Un profil WT Kyorugi ou Poomsae est requis pour cette compétition'
        USING ERRCODE = '23514';
    END IF;

    v_expected_discipline := NEW.comp_type::text;
    SELECT * INTO v_profile
    FROM public.competition_rule_profiles
    WHERE id = NEW.rule_profile_id
      AND discipline = v_expected_discipline
      AND status = 'active'
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Le profil WT choisi est absent, inactif ou ne correspond pas à la discipline'
        USING ERRCODE = '23514';
    END IF;

    NEW.rule_profile_version := v_profile.version;
    NEW.rule_profile_effective_on := v_profile.effective_on;
    NEW.rule_source_url := v_profile.source_url;
    NEW.local_rules_note := NULL;
    NEW.rule_profile_snapshot := jsonb_build_object(
      'provider', 'World Taekwondo',
      'discipline', v_profile.discipline,
      'matchFormat', CASE WHEN v_profile.discipline = 'Kyorugi' THEN NEW.kyorugi_match_format ELSE NULL END,
      'version', v_profile.version,
      'effectiveOn', v_profile.effective_on,
      'sourceUrl', v_profile.source_url,
      'amendmentUrl', v_profile.amendment_url,
      'rules', v_profile.rules
    );
  ELSIF NEW.rule_source = 'local' THEN
    IF NEW.rule_profile_id IS NOT NULL OR NULLIF(btrim(NEW.local_rules_note), '') IS NULL THEN
      RAISE EXCEPTION 'Le règlement local doit être décrit et ne peut pas pointer vers un profil WT'
        USING ERRCODE = '23514';
    END IF;
    NEW.rule_profile_version := NULL;
    NEW.rule_profile_effective_on := NULL;
    NEW.rule_profile_snapshot := jsonb_build_object(
      'provider', 'Local',
      'discipline', NEW.comp_type::text,
      'matchFormat', CASE WHEN NEW.comp_type::text = 'Kyorugi' THEN NEW.kyorugi_match_format ELSE NULL END,
      'version', 'local',
      'sourceUrl', NEW.rule_source_url,
      'note', btrim(NEW.local_rules_note)
    );
  ELSE
    RAISE EXCEPTION 'Source de règlement inconnue'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_capture_competition_rule_profile_snapshot
  ON public.competitions;
CREATE TRIGGER trg_capture_competition_rule_profile_snapshot
  BEFORE INSERT OR UPDATE OF rule_source, rule_profile_id, rule_source_url, local_rules_note,
    kyorugi_match_format, rule_profile_version, rule_profile_effective_on, rule_profile_snapshot, comp_type
  ON public.competitions
  FOR EACH ROW
  EXECUTE FUNCTION public.capture_competition_rule_profile_snapshot();

CREATE OR REPLACE FUNCTION public.mark_competition_rule_profile_checked(p_profile_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_checked_at timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_competition_rule_profiles() THEN
    RAISE EXCEPTION 'Seuls la Fédération et les super-administrateurs peuvent valider une source WT'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.competition_rule_profiles
  SET last_checked_at = now(),
      checked_by = auth.uid(),
      updated_at = now()
  WHERE id = p_profile_id
    AND status IN ('draft', 'active')
  RETURNING last_checked_at INTO v_checked_at;

  IF v_checked_at IS NULL THEN
    RAISE EXCEPTION 'Profil WT introuvable ou déjà remplacé';
  END IF;
  RETURN v_checked_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_competition_rule_profile_checked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_competition_rule_profile_checked(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.activate_competition_rule_profile(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_profile public.competition_rule_profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_manage_competition_rule_profiles() THEN
    RAISE EXCEPTION 'Seuls la Fédération et les super-administrateurs peuvent activer un profil WT'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.competition_rule_profiles
  WHERE id = p_profile_id
  FOR UPDATE;
  IF NOT FOUND OR v_profile.status = 'superseded' THEN
    RAISE EXCEPTION 'Profil WT introuvable ou déjà remplacé';
  END IF;
  IF v_profile.last_checked_at IS NULL THEN
    RAISE EXCEPTION 'Vérifiez les sources officielles avant d’activer ce profil';
  END IF;

  UPDATE public.competition_rule_profiles
  SET status = 'superseded', updated_at = now()
  WHERE discipline = v_profile.discipline
    AND status = 'active'
    AND id <> p_profile_id;

  UPDATE public.competition_rule_profiles
  SET status = 'active', updated_at = now()
  WHERE id = p_profile_id;

  RETURN jsonb_build_object(
    'id', v_profile.id,
    'discipline', v_profile.discipline,
    'version', v_profile.version,
    'status', 'active'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.activate_competition_rule_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_competition_rule_profile(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
