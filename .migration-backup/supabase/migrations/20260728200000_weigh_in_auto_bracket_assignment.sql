-- ── Auto Bracket Assignment After Weigh-In ───────────────────────────────────
-- When a weigh-in is recorded with measured_weight and status 'passed',
-- automatically find the matching kyorugi_age_weight_templates category
-- and update the athlete's kyorugi_registrations accordingly.

-- ── Step 1: Add columns to athlete_weigh_ins for tracking auto-assignment ────
ALTER TABLE public.athlete_weigh_ins
  ADD COLUMN IF NOT EXISTS auto_assigned_category_id   UUID REFERENCES public.kyorugi_age_weight_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS auto_assigned_category_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS auto_assignment_status       TEXT DEFAULT 'none'
    CHECK (auto_assignment_status = ANY (ARRAY['none','assigned','no_match','skipped'])),
  ADD COLUMN IF NOT EXISTS auto_assigned_at             TIMESTAMPTZ;

-- ── Step 2: Create the trigger function ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_auto_assign_bracket_after_weigh_in()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_template_id   UUID;
  v_template_name TEXT;
  v_gender        TEXT;
  v_age_group     TEXT;
  v_weight        NUMERIC;
  v_rows_updated  INTEGER;
BEGIN
  -- Only proceed when weigh_in_status is 'passed' and measured_weight is set
  IF NEW.weigh_in_status <> 'passed' OR NEW.measured_weight IS NULL THEN
    -- If status changed away from 'passed', reset auto-assignment
    IF OLD.weigh_in_status = 'passed' AND NEW.weigh_in_status <> 'passed' THEN
      NEW.auto_assignment_status := 'none';
      NEW.auto_assigned_category_id := NULL;
      NEW.auto_assigned_category_name := '';
      NEW.auto_assigned_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  -- Skip if already assigned and weight/gender/age_group haven't changed
  IF NEW.auto_assignment_status = 'assigned'
     AND OLD.measured_weight IS NOT DISTINCT FROM NEW.measured_weight
     AND OLD.gender IS NOT DISTINCT FROM NEW.gender
     AND OLD.age_group IS NOT DISTINCT FROM NEW.age_group
  THEN
    RETURN NEW;
  END IF;

  v_weight   := NEW.measured_weight;
  v_gender   := COALESCE(NEW.gender, 'H');
  v_age_group := NULLIF(TRIM(COALESCE(NEW.age_group, '')), '');

  -- Find the best matching template:
  -- weight_min <= measured_weight < weight_max (or weight_max = 999 for open category)
  -- gender matches
  -- age_group matches if provided, otherwise ignore age_group filter
  SELECT id, name
    INTO v_template_id, v_template_name
    FROM public.kyorugi_age_weight_templates
   WHERE is_active = true
     AND gender = v_gender
     AND weight_min <= v_weight
     AND (weight_max >= v_weight OR weight_max >= 999)
     AND (v_age_group IS NULL OR age_group = v_age_group)
   ORDER BY
     -- Prefer exact age_group match
     CASE WHEN v_age_group IS NOT NULL AND age_group = v_age_group THEN 0 ELSE 1 END,
     -- Prefer tighter weight bracket (smaller range)
     (weight_max - weight_min) ASC,
     sort_order ASC
   LIMIT 1;

  IF v_template_id IS NULL THEN
    -- No matching template found
    NEW.auto_assignment_status := 'no_match';
    NEW.auto_assigned_category_id := NULL;
    NEW.auto_assigned_category_name := '';
    NEW.auto_assigned_at := NOW();
    RETURN NEW;
  END IF;

  -- Store auto-assignment result on the weigh-in record
  NEW.auto_assigned_category_id   := v_template_id;
  NEW.auto_assigned_category_name := v_template_name;
  NEW.auto_assignment_status      := 'assigned';
  NEW.auto_assigned_at            := NOW();

  -- Also update category_name on the weigh-in to reflect the confirmed category
  NEW.category_name       := v_template_name;
  NEW.category_confirmed  := true;

  -- Update kyorugi_registrations: match by competition_id + (athlete_id OR license_no)
  -- Update weight_category, age_category, and set registration_status to 'approved'
  UPDATE public.kyorugi_registrations
     SET weight_category      = v_template_name,
         age_category         = COALESCE(
                                  (SELECT age_group FROM public.kyorugi_age_weight_templates WHERE id = v_template_id LIMIT 1),
                                  age_category
                                ),
         registration_status  = 'approved',
         updated_at           = NOW()
   WHERE competition_id = NEW.competition_id
     AND (
       (NEW.athlete_id IS NOT NULL AND athlete_id = NEW.athlete_id)
       OR
       (NEW.license_no IS NOT NULL AND athlete_license = NEW.license_no)
     );

  GET DIAGNOSTICS v_rows_updated = ROW_COUNT;

  -- If no kyorugi_registration found, still mark as assigned (weigh-in is recorded)
  -- The category assignment is stored on the weigh-in record itself

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Never fail the weigh-in save due to auto-assignment errors
    RAISE NOTICE 'Auto bracket assignment failed for weigh-in %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$func$;

-- ── Step 3: Create the trigger ────────────────────────────────────────────────
DROP TRIGGER IF EXISTS trg_auto_assign_bracket_after_weigh_in ON public.athlete_weigh_ins;
CREATE TRIGGER trg_auto_assign_bracket_after_weigh_in
  BEFORE INSERT OR UPDATE OF weigh_in_status, measured_weight, gender, age_group
  ON public.athlete_weigh_ins
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_auto_assign_bracket_after_weigh_in();

-- ── Step 4: Index for performance ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_kyorugi_awt_weight_gender
  ON public.kyorugi_age_weight_templates (gender, weight_min, weight_max)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_comp_athlete
  ON public.kyorugi_registrations (competition_id, athlete_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_comp_license
  ON public.kyorugi_registrations (competition_id, athlete_license);

CREATE INDEX IF NOT EXISTS idx_weigh_in_auto_status
  ON public.athlete_weigh_ins (auto_assignment_status);
