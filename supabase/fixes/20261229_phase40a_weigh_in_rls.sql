-- Phase 40A: constrain every authenticated operation on weigh-ins to active staff.
-- Prepared for review only. Do not apply to TKD365 without explicit approval.
BEGIN;

-- Keep helper functions in a non-exposed schema; authenticated needs USAGE
-- to evaluate the RLS policy, but must not be able to create objects there.
CREATE SCHEMA IF NOT EXISTS private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_weigh_in_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS p
    WHERE p.id = auth.uid()
      AND p.is_active IS TRUE
      AND (
        p.role::text IN ('federation', 'ligue', 'maitre')
        OR p.is_super_admin IS TRUE
      )
  );
$function$;

REVOKE ALL ON FUNCTION private.is_weigh_in_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_weigh_in_staff() FROM anon;
GRANT EXECUTE ON FUNCTION private.is_weigh_in_staff() TO authenticated;

DROP POLICY IF EXISTS phase40a_weigh_ins_staff_only ON public.athlete_weigh_ins;
CREATE POLICY phase40a_weigh_ins_staff_only
ON public.athlete_weigh_ins
AS RESTRICTIVE
FOR ALL
TO authenticated
USING ((SELECT private.is_weigh_in_staff()))
WITH CHECK ((SELECT private.is_weigh_in_staff()));

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'athlete_weigh_ins'
      AND policyname = 'phase40a_weigh_ins_staff_only'
      AND permissive = 'RESTRICTIVE'
      AND roles = ARRAY['authenticated']::name[]
      AND cmd = 'ALL'
  ) THEN
    RAISE EXCEPTION 'Phase 40A restrictive staff policy missing';
  END IF;
END
$verify$;

COMMIT;


-- Phase 40A integration with Phase 37: permit an active Maître to receive
-- only the weigh-in-derived entry update issued by the nested weigh-in trigger.
-- Direct PostgREST UPDATEs run at trigger depth 1 and remain denied.
CREATE OR REPLACE FUNCTION private.guard_athlete_competition_entry_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $guard$
BEGIN
  IF private.is_competition_entry_staff() THEN
    RETURN NEW;
  END IF;

  IF pg_trigger_depth() = 2
     AND EXISTS (
       SELECT 1
       FROM public.user_profiles AS p
       WHERE p.id = auth.uid()
         AND p.role::text = 'maitre'
         AND p.is_active IS TRUE
     )
     AND (to_jsonb(NEW) - ARRAY[
       'weigh_in_status',
       'weigh_in_id',
       'weigh_in_measured_weight',
       'weigh_in_declared_weight',
       'weigh_in_category_confirmed',
       'weigh_in_at',
       'entry_status',
       'admin_approval_status',
       'rejection_reason',
       'reviewed_at',
       'weight_category'
     ]::text[])
       IS NOT DISTINCT FROM
     (to_jsonb(OLD) - ARRAY[
       'weigh_in_status',
       'weigh_in_id',
       'weigh_in_measured_weight',
       'weigh_in_declared_weight',
       'weigh_in_category_confirmed',
       'weigh_in_at',
       'entry_status',
       'admin_approval_status',
       'rejection_reason',
       'reviewed_at',
       'weight_category'
     ]::text[])
  THEN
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
$guard$;

-- Keep registration synchronization inside the database transaction. The
-- client must not issue a second, broader UPDATE on athlete_competition_entries.
CREATE OR REPLACE FUNCTION public.fn_sync_weigh_in_to_registration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $sync$
DECLARE
  v_entry_id UUID;
  v_rejection_text TEXT;
  v_new_entry_status TEXT;
  v_license_no TEXT;
BEGIN
  v_license_no := NULLIF(BTRIM(COALESCE(NEW.license_no, '')), '');

  SELECT e.id
    INTO v_entry_id
    FROM public.athlete_competition_entries AS e
    LEFT JOIN public.athletes AS a ON a.id = e.athlete_id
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
    RETURN NEW;
  END IF;

  CASE NEW.weigh_in_status::TEXT
    WHEN 'passed' THEN
      v_new_entry_status := NULL;
      v_rejection_text := NULL;
    WHEN 'failed' THEN
      v_new_entry_status := 'rejected';
      v_rejection_text := 'Pesée hors catégorie — poids mesuré : ' ||
        COALESCE(NEW.measured_weight::TEXT, '?') || ' kg' ||
        CASE WHEN NEW.declared_weight IS NOT NULL
          THEN ' (déclaré : ' || NEW.declared_weight::TEXT || ' kg)' ELSE '' END ||
        CASE WHEN NEW.notes IS NOT NULL AND NEW.notes <> ''
          THEN '. Note : ' || NEW.notes ELSE '' END;
    WHEN 'absent' THEN
      v_new_entry_status := 'rejected';
      v_rejection_text := 'Athlète absent à la pesée.';
    ELSE
      v_new_entry_status := NULL;
      v_rejection_text := NULL;
  END CASE;

  UPDATE public.athlete_competition_entries
     SET weigh_in_status = NEW.weigh_in_status::TEXT,
         weigh_in_id = NEW.id,
         weigh_in_measured_weight = NEW.measured_weight,
         weigh_in_declared_weight = NEW.declared_weight,
         weigh_in_category_confirmed =
           CASE WHEN NEW.category_confirmed THEN NEW.category_name ELSE NULL END,
         weigh_in_at = COALESCE(NEW.weigh_in_time, NOW()),
         weight_category =
           CASE WHEN NEW.weigh_in_status::TEXT = 'passed'
                  AND NEW.auto_assignment_status::TEXT = 'assigned'
                  AND NULLIF(BTRIM(COALESCE(NEW.auto_assigned_category_name, '')), '') IS NOT NULL
                THEN NEW.auto_assigned_category_name
                ELSE weight_category END,
         entry_status =
           CASE WHEN v_new_entry_status IS NOT NULL THEN v_new_entry_status ELSE entry_status END,
         admin_approval_status =
           CASE WHEN v_new_entry_status = 'rejected' THEN 'rejected' ELSE admin_approval_status END,
         rejection_reason =
           CASE WHEN v_rejection_text IS NOT NULL THEN v_rejection_text ELSE rejection_reason END,
         reviewed_at =
           CASE WHEN v_new_entry_status IS NOT NULL THEN NOW() ELSE reviewed_at END
   WHERE id = v_entry_id;

  -- Do not swallow errors: the weigh-in and its registration synchronization
  -- must commit or roll back together rather than silently diverge.
  RETURN NEW;
END;
$sync$;

REVOKE ALL ON FUNCTION public.fn_sync_weigh_in_to_registration() FROM PUBLIC, anon, authenticated;
