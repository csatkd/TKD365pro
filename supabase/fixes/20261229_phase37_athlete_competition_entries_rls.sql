-- Phase 37: ownership-scoped edits/deletes for athlete competition entries.
-- Prepared for review only. Do not apply to TKD365 without explicit approval.

BEGIN;

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_competition_entry_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS p
    WHERE p.id = auth.uid()
      AND p.is_active IS TRUE
      AND (
        p.role::text IN ('federation', 'ligue')
        OR COALESCE(p.is_super_admin, false) IS TRUE
      )
  );
$$;

REVOKE ALL ON FUNCTION private.is_competition_entry_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_competition_entry_staff() TO authenticated;

-- Staff may update workflow, financial, verification and weigh-in fields.
-- Owners may edit only their own still-pending submission; the trigger below
-- prevents them from changing privileged fields even through direct API calls.
CREATE OR REPLACE FUNCTION private.guard_athlete_competition_entry_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF private.is_competition_entry_staff() THEN
    RETURN NEW;
  END IF;

  IF NEW.athlete_id IS DISTINCT FROM OLD.athlete_id
     OR NEW.submitted_by_user_id IS DISTINCT FROM OLD.submitted_by_user_id
     OR NEW.submitted_by_role IS DISTINCT FROM OLD.submitted_by_role
     OR NEW.entry_status IS DISTINCT FROM OLD.entry_status
     OR NEW.admin_approval_status IS DISTINCT FROM OLD.admin_approval_status
     OR NEW.admin_notes IS DISTINCT FROM OLD.admin_notes
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
     OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
     OR NEW.resubmission_deadline IS DISTINCT FROM OLD.resubmission_deadline
     OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
     OR NEW.payment_proof_status IS DISTINCT FROM OLD.payment_proof_status
     OR NEW.entry_fee IS DISTINCT FROM OLD.entry_fee
     OR NEW.fee_amount IS DISTINCT FROM OLD.fee_amount
     OR NEW.fee_confirmed IS DISTINCT FROM OLD.fee_confirmed
     OR NEW.licence_valid IS DISTINCT FROM OLD.licence_valid
     OR NEW.license_valid IS DISTINCT FROM OLD.license_valid
     OR NEW.licence_status IS DISTINCT FROM OLD.licence_status
     OR NEW.belt_verified IS DISTINCT FROM OLD.belt_verified
     OR NEW.medical_cert_valid IS DISTINCT FROM OLD.medical_cert_valid
     OR NEW.medical_cert_status IS DISTINCT FROM OLD.medical_cert_status
     OR NEW.weigh_in_status IS DISTINCT FROM OLD.weigh_in_status
     OR NEW.weigh_in_id IS DISTINCT FROM OLD.weigh_in_id
     OR NEW.weigh_in_measured_weight IS DISTINCT FROM OLD.weigh_in_measured_weight
     OR NEW.weigh_in_declared_weight IS DISTINCT FROM OLD.weigh_in_declared_weight
     OR NEW.weigh_in_category_confirmed IS DISTINCT FROM OLD.weigh_in_category_confirmed
     OR NEW.weigh_in_at IS DISTINCT FROM OLD.weigh_in_at
     OR NEW.result IS DISTINCT FROM OLD.result
     OR NEW.rank_position IS DISTINCT FROM OLD.rank_position
  THEN
    RAISE EXCEPTION 'Only active Federation/Ligue/Super-admin staff may change review, payment, verification, result or weigh-in fields'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_athlete_competition_entry_update
  ON public.athlete_competition_entries;
CREATE TRIGGER trg_guard_athlete_competition_entry_update
BEFORE UPDATE ON public.athlete_competition_entries
FOR EACH ROW
EXECUTE FUNCTION private.guard_athlete_competition_entry_update();
REVOKE ALL ON FUNCTION private.guard_athlete_competition_entry_update() FROM PUBLIC, anon, authenticated;

-- Ensure a submitter can see their own row even if athlete-read
-- relationships later change; UPDATE visibility depends on SELECT visibility.
DROP POLICY IF EXISTS athlete_entries_select_scoped
  ON public.athlete_competition_entries;
CREATE POLICY athlete_entries_select_scoped
ON public.athlete_competition_entries
FOR SELECT
TO authenticated
USING (
  is_staff_user()
  OR ap_can_read_athlete(athlete_id)
  OR submitted_by_user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS athlete_entries_update_scoped
  ON public.athlete_competition_entries;
CREATE POLICY athlete_entries_update_scoped
ON public.athlete_competition_entries
FOR UPDATE
TO authenticated
USING (
  private.is_competition_entry_staff()
  OR (
    submitted_by_user_id = (SELECT auth.uid())
    AND entry_status = 'pending'
    AND COALESCE(admin_approval_status, 'pending') = 'pending'
  )
)
WITH CHECK (
  private.is_competition_entry_staff()
  OR (
    submitted_by_user_id = (SELECT auth.uid())
    AND entry_status = 'pending'
    AND COALESCE(admin_approval_status, 'pending') = 'pending'
  )
);

DROP POLICY IF EXISTS athlete_entries_delete_scoped
  ON public.athlete_competition_entries;
CREATE POLICY athlete_entries_delete_scoped
ON public.athlete_competition_entries
FOR DELETE
TO authenticated
USING (
  private.is_competition_entry_staff()
  OR (
    submitted_by_user_id = (SELECT auth.uid())
    AND entry_status = 'pending'
    AND COALESCE(admin_approval_status, 'pending') = 'pending'
  )
);

COMMIT;
