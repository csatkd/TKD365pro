-- Phase 38: secure INSERT ownership and server-controlled workflow fields.
-- Depends on Phase 37: private.is_competition_entry_staff().
-- Prepared for review only; do not run on TKD365 without explicit approval.

BEGIN;

CREATE OR REPLACE FUNCTION private.guard_athlete_competition_entry_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := (SELECT auth.uid());
  v_profile_role text;
  v_profile_active boolean;
  v_profile_found boolean;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Une session authentifiée est requise pour déposer une inscription'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.role::text, p.is_active
    INTO v_profile_role, v_profile_active
  FROM public.user_profiles p
  WHERE p.id = v_actor_id;

  v_profile_found := FOUND;

  IF NOT v_profile_found THEN
    RAISE EXCEPTION 'Un profil actif autorisé est requis pour déposer une inscription'
      USING ERRCODE = '42501';
  END IF;

  IF v_profile_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Un profil suspendu ne peut pas déposer une inscription'
      USING ERRCODE = '42501';
  END IF;

  IF NOT private.is_competition_entry_staff() THEN
    IF v_profile_role IS NOT NULL
       AND v_profile_role NOT IN ('club', 'coach', 'athlete') THEN
      RAISE EXCEPTION 'Ce profil ne peut pas déposer une inscription'
        USING ERRCODE = '42501';
    END IF;

    -- A client may submit athlete documents and ordinary descriptive fields,
    -- but never workflow, approval, finance, verification, result or weigh-in state.
    NEW.entry_status := 'pending';
    NEW.admin_approval_status := 'pending';
    NEW.payment_status := 'unpaid';
    NEW.fee_amount := 0;
    NEW.entry_fee := 0;
    NEW.fee_confirmed := false;
    NEW.payment_proof_status := 'pending';
    NEW.medical_cert_valid := false;
    NEW.medical_cert_status :=
      CASE WHEN NEW.medical_cert_url IS NULL THEN 'not_required' ELSE 'submitted' END;
    NEW.licence_valid := false;
    NEW.license_valid := false;
    NEW.licence_status := 'pending';
    NEW.belt_verified := false;
    NEW.admin_notes := NULL;
    NEW.rejection_reason := NULL;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    NEW.resubmission_deadline := NULL;
    NEW.result := '';
    NEW.rank_position := NULL;
    NEW.weigh_in_status := 'not_required';
    NEW.weigh_in_id := NULL;
    NEW.weigh_in_measured_weight := NULL;
    NEW.weigh_in_declared_weight := NULL;
    NEW.weigh_in_category_confirmed := NULL;
    NEW.weigh_in_at := NULL;
  END IF;

  -- The database, not the browser, owns submitter identity and timestamps.
  NEW.submitted_by_user_id := v_actor_id;
  NEW.submitted_by_role := COALESCE(v_profile_role, 'athlete');
  NEW.submitted_at := clock_timestamp();
  NEW.created_at := clock_timestamp();

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_athlete_competition_entry_insert()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_athlete_competition_entry_insert
  ON public.athlete_competition_entries;
CREATE TRIGGER trg_guard_athlete_competition_entry_insert
BEFORE INSERT ON public.athlete_competition_entries
FOR EACH ROW
EXECUTE FUNCTION private.guard_athlete_competition_entry_insert();

-- Keep the existing athlete ownership rules, but do not let the legacy
-- is_staff_user() shortcut (which includes is_admin=true) authorize INSERT.
-- Anonymous sessions have no valid submitter identity and cannot create entries.
REVOKE INSERT ON public.athlete_competition_entries FROM anon;

DROP POLICY IF EXISTS athlete_entries_insert_scoped
  ON public.athlete_competition_entries;
CREATE POLICY athlete_entries_insert_scoped
ON public.athlete_competition_entries
FOR INSERT
TO authenticated
WITH CHECK (
  private.is_competition_entry_staff()
  OR (
    NOT public.is_staff_user()
    AND public.ap_can_read_athlete(athlete_id)
    AND submitted_by_user_id = (SELECT auth.uid())
    AND entry_status = 'pending'
    AND COALESCE(admin_approval_status, 'pending') = 'pending'
  )
);

COMMIT;
