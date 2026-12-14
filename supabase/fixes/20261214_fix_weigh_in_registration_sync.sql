-- Fix weigh-in trigger functions so recording a weigh-in updates the athlete's
-- registration instead of failing on the nonexistent
-- athlete_competition_entries.athlete_license column.
--
-- Also hardens fn_auto_assign_bracket_after_weigh_in() against:
--   1. Accessing OLD on INSERT (which raised "record old is not assigned yet")
--   2. Matching empty license_no strings against default '' athlete_license rows
--   3. Missing athlete_license on kyorugi_registrations by also checking athletes.license_no
--
-- Safe to re-run; replaces trigger functions only and does not modify existing rows.

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_sync_weigh_in_to_registration()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_entry_id         UUID;
  v_rejection_text   TEXT;
  v_new_entry_status TEXT;
  v_license_no       TEXT;
BEGIN
  v_license_no := NULLIF(BTRIM(COALESCE(NEW.license_no, '')), '');

  -- Find the matching athlete_competition_entries row.
  -- athlete_competition_entries has no athlete_license column, so license
  -- matching joins through public.athletes.license_no.
  SELECT e.id
    INTO v_entry_id
    FROM public.athlete_competition_entries AS e
    LEFT JOIN public.athletes AS a
      ON a.id = e.athlete_id
   WHERE e.competition_id = NEW.competition_id
     AND (
       (NEW.athlete_id IS NOT NULL AND e.athlete_id = NEW.athlete_id)
       OR (
         v_license_no IS NOT NULL
         AND NULLIF(BTRIM(COALESCE(a.license_no, '')), '') IS NOT NULL
         AND BTRIM(a.license_no) = v_license_no
       )
     )
   ORDER BY
     CASE WHEN NEW.athlete_id IS NOT NULL AND e.athlete_id = NEW.athlete_id THEN 0 ELSE 1 END,
     e.submitted_at DESC NULLS LAST,
     e.created_at DESC NULLS LAST
   LIMIT 1;

  IF v_entry_id IS NULL THEN
    -- No matching registration found — nothing to sync
    RETURN NEW;
  END IF;

  -- Determine new entry_status based on weigh_in_status
  CASE NEW.weigh_in_status::TEXT
    WHEN 'passed' THEN
      -- Weigh-in passed: mark weigh_in_status on entry, keep admin_approval_status as-is
      -- Staff still needs to do final approval
      v_new_entry_status := NULL;
      v_rejection_text   := NULL;

    WHEN 'failed' THEN
      -- Weigh-in failed: automatically reject the registration
      v_new_entry_status := 'rejected';
      v_rejection_text   := 'Pesée hors catégorie — poids mesuré : ' ||
                            COALESCE(NEW.measured_weight::TEXT, '?') || ' kg' ||
                            CASE WHEN NEW.declared_weight IS NOT NULL
                                 THEN ' (déclaré : ' || NEW.declared_weight::TEXT || ' kg)'
                                 ELSE '' END ||
                            CASE WHEN NEW.notes IS NOT NULL AND NEW.notes <> ''
                                 THEN '. Note : ' || NEW.notes
                                 ELSE '' END;

    WHEN 'absent' THEN
      -- Athlete absent: mark as rejected with absence reason
      v_new_entry_status := 'rejected';
      v_rejection_text   := 'Athlète absent à la pesée.';

    ELSE
      -- pending or any other value
      v_new_entry_status := NULL;
      v_rejection_text   := NULL;
  END CASE;

  -- Update the registration entry
  UPDATE public.athlete_competition_entries
     SET weigh_in_status             = NEW.weigh_in_status::TEXT,
         weigh_in_id                 = NEW.id,
         weigh_in_measured_weight    = NEW.measured_weight,
         weigh_in_declared_weight    = NEW.declared_weight,
         weigh_in_category_confirmed = CASE WHEN NEW.category_confirmed THEN NEW.category_name ELSE NULL END,
         weigh_in_at                 = COALESCE(NEW.weigh_in_time, NOW()),
         -- Only update entry_status and admin_approval_status when weigh-in causes rejection
         entry_status                = CASE WHEN v_new_entry_status IS NOT NULL THEN v_new_entry_status ELSE entry_status END,
         admin_approval_status       = CASE WHEN v_new_entry_status = 'rejected' THEN 'rejected' ELSE admin_approval_status END,
         rejection_reason            = CASE WHEN v_rejection_text IS NOT NULL THEN v_rejection_text ELSE rejection_reason END,
         reviewed_at                 = CASE WHEN v_new_entry_status IS NOT NULL THEN NOW() ELSE reviewed_at END
   WHERE id = v_entry_id;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'fn_sync_weigh_in_to_registration failed for weigh-in %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_auto_assign_bracket_after_weigh_in()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_template_id   UUID;
  v_template_name TEXT;
  v_gender        TEXT;
  v_age_group     TEXT;
  v_weight        NUMERIC;
  v_license_no    TEXT;
  v_rows_updated  INTEGER;
BEGIN
  -- Only proceed when weigh_in_status is 'passed' and measured_weight is set
  IF NEW.weigh_in_status <> 'passed' OR NEW.measured_weight IS NULL THEN
    -- If status changed away from 'passed' on UPDATE, reset auto-assignment
    IF TG_OP = 'UPDATE' AND OLD.weigh_in_status = 'passed' AND NEW.weigh_in_status <> 'passed' THEN
      NEW.auto_assignment_status := 'none';
      NEW.auto_assigned_category_id := NULL;
      NEW.auto_assigned_category_name := '';
      NEW.auto_assigned_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  -- Skip if already assigned and weight/gender/age_group haven't changed
  IF TG_OP = 'UPDATE'
     AND NEW.auto_assignment_status = 'assigned'
     AND OLD.measured_weight IS NOT DISTINCT FROM NEW.measured_weight
     AND OLD.gender IS NOT DISTINCT FROM NEW.gender
     AND OLD.age_group IS NOT DISTINCT FROM NEW.age_group
  THEN
    RETURN NEW;
  END IF;

  v_weight     := NEW.measured_weight;
  v_gender     := COALESCE(NEW.gender, 'H');
  v_age_group  := NULLIF(TRIM(COALESCE(NEW.age_group, '')), '');
  v_license_no := NULLIF(BTRIM(COALESCE(NEW.license_no, '')), '');

  -- Find the best matching template:
  -- weight_min <= measured_weight <= weight_max (or weight_max >= 999 for open category)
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
  NEW.category_name      := v_template_name;
  NEW.category_confirmed := true;

  -- Update kyorugi_registrations: match by competition_id + (athlete_id OR non-empty license_no)
  -- Update weight_category, age_category, and set registration_status to 'approved'
  UPDATE public.kyorugi_registrations
     SET weight_category     = v_template_name,
         age_category        = COALESCE(
                                 (SELECT age_group FROM public.kyorugi_age_weight_templates WHERE id = v_template_id LIMIT 1),
                                 age_category
                               ),
         registration_status = 'approved',
         updated_at          = NOW()
   WHERE competition_id = NEW.competition_id
     AND (
       (NEW.athlete_id IS NOT NULL AND athlete_id = NEW.athlete_id)
       OR (
         v_license_no IS NOT NULL
         AND (
           (
             NULLIF(BTRIM(COALESCE(athlete_license, '')), '') IS NOT NULL
             AND BTRIM(athlete_license) = v_license_no
           )
           OR EXISTS (
             SELECT 1
               FROM public.athletes AS a
              WHERE a.id = kyorugi_registrations.athlete_id
                AND NULLIF(BTRIM(COALESCE(a.license_no, '')), '') IS NOT NULL
                AND BTRIM(a.license_no) = v_license_no
           )
         )
       )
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
$function$;

COMMIT;
