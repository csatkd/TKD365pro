-- ── Weigh-In Integration into Registration Validation ────────────────────────
-- Links athlete_weigh_ins to athlete_competition_entries:
-- - Adds weigh_in_status + weigh_in_id columns to athlete_competition_entries
-- - Trigger: when a weigh-in is saved, update the linked registration entry
--   * passed  → weigh_in_status = 'passed'  (does NOT auto-approve; staff still validates)
--   * failed  → weigh_in_status = 'failed', entry_status = 'rejected', rejection_reason set
--   * absent  → weigh_in_status = 'absent'
--   * pending → weigh_in_status = 'pending'

-- ── Step 1: Extend athlete_competition_entries ────────────────────────────────
ALTER TABLE public.athlete_competition_entries
  ADD COLUMN IF NOT EXISTS weigh_in_status TEXT DEFAULT 'not_required'
    CHECK (weigh_in_status = ANY (ARRAY['not_required','pending','passed','failed','absent'])),
  ADD COLUMN IF NOT EXISTS weigh_in_id UUID REFERENCES public.athlete_weigh_ins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS weigh_in_measured_weight NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS weigh_in_declared_weight NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS weigh_in_category_confirmed TEXT,
  ADD COLUMN IF NOT EXISTS weigh_in_at TIMESTAMPTZ;

-- ── Step 2: Index for fast lookup ────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_ace_weigh_in_status
  ON public.athlete_competition_entries(weigh_in_status);

CREATE INDEX IF NOT EXISTS idx_ace_weigh_in_id
  ON public.athlete_competition_entries(weigh_in_id);

CREATE INDEX IF NOT EXISTS idx_awi_competition_license
  ON public.athlete_weigh_ins(competition_id, license_no);

CREATE INDEX IF NOT EXISTS idx_awi_competition_athlete
  ON public.athlete_weigh_ins(competition_id, athlete_id);

-- ── Step 3: Trigger function — sync weigh-in result to registration entry ─────
CREATE OR REPLACE FUNCTION public.fn_sync_weigh_in_to_registration()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE
  v_entry_id        UUID;
  v_rejection_text  TEXT;
  v_new_entry_status TEXT;
BEGIN
  -- Find the matching athlete_competition_entries row
  -- Match by competition_id AND (athlete_id OR license_no)
  SELECT id INTO v_entry_id
    FROM public.athlete_competition_entries
   WHERE competition_id = NEW.competition_id
     AND (
       (NEW.athlete_id IS NOT NULL AND athlete_id = NEW.athlete_id)
       OR
       (NEW.license_no IS NOT NULL AND athlete_license = NEW.license_no)
     )
   ORDER BY submitted_at DESC
   LIMIT 1;

  IF v_entry_id IS NULL THEN
    -- No matching registration found — nothing to sync
    RETURN NEW;
  END IF;

  -- Determine new entry_status based on weigh_in_status
  CASE NEW.weigh_in_status
    WHEN 'passed' THEN
      -- Weigh-in passed: mark weigh_in_status on entry, keep admin_approval_status as-is
      -- Staff still needs to do final approval
      v_new_entry_status := NULL; -- don't change entry_status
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
     SET weigh_in_status            = NEW.weigh_in_status,
         weigh_in_id                = NEW.id,
         weigh_in_measured_weight   = NEW.measured_weight,
         weigh_in_declared_weight   = NEW.declared_weight,
         weigh_in_category_confirmed = CASE WHEN NEW.category_confirmed THEN NEW.category_name ELSE NULL END,
         weigh_in_at                = COALESCE(NEW.weigh_in_time, NOW()),
         -- Only update entry_status and admin_approval_status when weigh-in causes rejection
         entry_status               = CASE WHEN v_new_entry_status IS NOT NULL THEN v_new_entry_status ELSE entry_status END,
         admin_approval_status      = CASE WHEN v_new_entry_status = 'rejected' THEN 'rejected' ELSE admin_approval_status END,
         rejection_reason           = CASE WHEN v_rejection_text IS NOT NULL THEN v_rejection_text ELSE rejection_reason END,
         reviewed_at                = CASE WHEN v_new_entry_status IS NOT NULL THEN NOW() ELSE reviewed_at END
   WHERE id = v_entry_id;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'fn_sync_weigh_in_to_registration failed for weigh-in %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$func$;

-- ── Step 4: Attach trigger ────────────────────────────────────────────────────
DROP TRIGGER IF EXISTS trg_sync_weigh_in_to_registration ON public.athlete_weigh_ins;
CREATE TRIGGER trg_sync_weigh_in_to_registration
  AFTER INSERT OR UPDATE OF weigh_in_status, measured_weight, declared_weight, notes, category_confirmed, category_name
  ON public.athlete_weigh_ins
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_sync_weigh_in_to_registration();

-- ── Step 5: Backfill existing weigh-ins (idempotent) ─────────────────────────
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT id, competition_id, athlete_id, license_no,
           weigh_in_status, measured_weight, declared_weight,
           notes, category_confirmed, category_name, weigh_in_time
      FROM public.athlete_weigh_ins
     WHERE weigh_in_status IN ('passed', 'failed', 'absent')
  LOOP
    UPDATE public.athlete_competition_entries
       SET weigh_in_status            = r.weigh_in_status,
           weigh_in_id                = r.id,
           weigh_in_measured_weight   = r.measured_weight,
           weigh_in_declared_weight   = r.declared_weight,
           weigh_in_category_confirmed = CASE WHEN r.category_confirmed THEN r.category_name ELSE NULL END,
           weigh_in_at                = COALESCE(r.weigh_in_time, NOW())
     WHERE competition_id = r.competition_id
       AND (
         (r.athlete_id IS NOT NULL AND athlete_id = r.athlete_id)
         OR
         (r.license_no IS NOT NULL AND athlete_license = r.license_no)
       );
  END LOOP;
END;
$$;
