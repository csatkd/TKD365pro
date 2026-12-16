-- Restrict competition registrations and fees to their athlete, club, or staff.
-- Apply after 20261213_enforce_role_scoped_access.sql.
-- Safe to re-run; only backfills already-verified links with a unique club-name match.

BEGIN;

ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_competition_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participation_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_registrations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS club_id uuid,
  ADD COLUMN IF NOT EXISTS club_link_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS club_link_verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_registrations'::regclass
      AND conname = 'event_registrations_club_id_fkey'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT event_registrations_club_id_fkey
      FOREIGN KEY (club_id) REFERENCES public.clubs(id) ON DELETE RESTRICT;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS event_registrations_club_id_idx
  ON public.event_registrations (club_id);

-- Backfill before re-installing the field guard; the migration transaction
-- keeps the table changes atomic and prevents writes during this transition.
DROP TRIGGER IF EXISTS trg_guard_event_registration_club_link ON public.event_registrations;

-- Recover only already-verified rows with one unambiguous current name match.
-- Rows with no match or duplicate matches remain unlinked and fail closed.
UPDATE public.event_registrations registration
SET club_id = matched_club.id
FROM public.clubs matched_club
WHERE registration.club_id IS NULL
  AND registration.club_link_verified_at IS NOT NULL
  AND registration.club_link_verified_by IS NOT NULL
  AND lower(btrim(matched_club.name)) = lower(btrim(registration.club_name))
  AND (
    SELECT count(*)
    FROM public.clubs name_match
    WHERE lower(btrim(name_match.name)) = lower(btrim(registration.club_name))
  ) = 1;

ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS club_link_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS club_link_verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.ap_is_club_event_registration(p_club_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_club_name IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_profiles p
    JOIN public.clubs own_club
      ON own_club.id = NULLIF(p.club_id, '')::uuid
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role = 'club'
      AND own_club.name = p_club_name
      AND (
        SELECT count(*)
        FROM public.clubs name_match
        WHERE lower(btrim(name_match.name)) = lower(btrim(p_club_name))
      ) = 1
  );
$$;

CREATE OR REPLACE FUNCTION public.ap_is_club_event_registration(
  p_club_id uuid,
  p_verified_at timestamptz,
  p_verified_by uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_club_id IS NOT NULL
    AND p_verified_at IS NOT NULL
    AND p_verified_by IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles p
      JOIN public.clubs own_club
        ON own_club.id = NULLIF(p.club_id, '')::uuid
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role = 'club'
        AND own_club.id = p_club_id
    );
$$;

CREATE OR REPLACE FUNCTION public.ap_is_self_event_registration(
  p_user_id uuid,
  p_club_name text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role = 'athlete'
    )
    AND (
    p_club_name IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.athletes a
      JOIN public.clubs own_club ON own_club.id = a.club_id
      WHERE a.user_id = auth.uid()
        AND own_club.name = p_club_name
        AND (
          SELECT count(*)
          FROM public.clubs name_match
          WHERE lower(btrim(name_match.name)) = lower(btrim(p_club_name))
        ) = 1
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.ap_is_club_fee_accessible(
  p_club_id uuid,
  p_athlete_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles p
    LEFT JOIN public.athletes a ON a.id = p_athlete_id
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role = 'club'
      AND NULLIF(p.club_id, '') IS NOT NULL
      AND (p_club_id IS NULL OR p_club_id = NULLIF(p.club_id, '')::uuid)
      AND (p_athlete_id IS NULL OR a.club_id = NULLIF(p.club_id, '')::uuid)
      AND (
        p_club_id = NULLIF(p.club_id, '')::uuid
        OR (p_athlete_id IS NOT NULL AND a.club_id = NULLIF(p.club_id, '')::uuid)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.ap_is_club_event_registration(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ap_is_club_event_registration(uuid, timestamptz, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ap_is_self_event_registration(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ap_is_club_fee_accessible(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_is_club_event_registration(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_is_club_event_registration(uuid, timestamptz, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_is_self_event_registration(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_is_club_fee_accessible(uuid, uuid) TO authenticated;

-- Public registration requests may contain contact and application details.
-- Keep unlinked requests visible only to their owner and federal staff; clubs
-- see a request only after its official club_id has been confirmed.
CREATE OR REPLACE FUNCTION public.ap_is_club_public_registration(
  p_club_id uuid,
  p_verified_at timestamptz,
  p_verified_by uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_club_id IS NOT NULL
    AND p_verified_at IS NOT NULL
    AND p_verified_by IS NOT NULL
    AND EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role = 'club'
      AND NULLIF(p.club_id, '') IS NOT NULL
      AND p_club_id = NULLIF(p.club_id, '')::uuid
  );
$$;

REVOKE ALL ON FUNCTION public.ap_is_club_public_registration(uuid, timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_is_club_public_registration(uuid, timestamptz, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.ap_guard_registration_link_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_staff_user() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.club_link_verified_at IS NOT NULL OR NEW.club_link_verified_by IS NOT NULL THEN
      RAISE EXCEPTION 'La validation du club est réservée au personnel fédéral'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW.club_link_verified_at IS DISTINCT FROM OLD.club_link_verified_at
       OR NEW.club_link_verified_by IS DISTINCT FROM OLD.club_link_verified_by THEN
      RAISE EXCEPTION 'La validation du club est réservée au personnel fédéral'
        USING ERRCODE = '42501';
    END IF;
    IF TG_TABLE_NAME IN ('public_registrations', 'event_registrations') THEN
      IF NEW.club_id IS DISTINCT FROM OLD.club_id THEN
        RAISE EXCEPTION 'Le rattachement officiel du club est réservé au personnel fédéral'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_guard_registration_link_fields() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_guard_event_registration_club_link
  BEFORE INSERT OR UPDATE ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.ap_guard_registration_link_fields();
DROP TRIGGER IF EXISTS trg_guard_public_registration_club_link ON public.public_registrations;
CREATE TRIGGER trg_guard_public_registration_club_link
  BEFORE INSERT OR UPDATE ON public.public_registrations
  FOR EACH ROW EXECUTE FUNCTION public.ap_guard_registration_link_fields();

DROP POLICY IF EXISTS public_registrations_select_own ON public.public_registrations;
DROP POLICY IF EXISTS public_registrations_select_staff ON public.public_registrations;
DROP POLICY IF EXISTS staff_can_read_all_public_registrations ON public.public_registrations;
DROP POLICY IF EXISTS public_registrations_select_scoped ON public.public_registrations;
DROP POLICY IF EXISTS public_registrations_update_staff ON public.public_registrations;
DROP POLICY IF EXISTS staff_can_update_public_registrations ON public.public_registrations;
DROP POLICY IF EXISTS public_registrations_update_scoped ON public.public_registrations;

CREATE POLICY public_registrations_select_scoped
  ON public.public_registrations FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR user_id = auth.uid()
    OR public.ap_is_club_public_registration(club_id, club_link_verified_at, club_link_verified_by)
  );

CREATE POLICY public_registrations_update_scoped
  ON public.public_registrations FOR UPDATE TO authenticated
  USING (public.is_staff_user() OR user_id = auth.uid())
  WITH CHECK (public.is_staff_user() OR user_id = auth.uid());

-- Event registrations: clubs see only explicitly verified links. Owners can
-- still submit and read their own rows before staff confirms the club.
DROP POLICY IF EXISTS admins_view_all_registrations ON public.event_registrations;
DROP POLICY IF EXISTS public_can_submit_registrations ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_select_scoped ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_insert_scoped ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_update_scoped ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_delete_scoped ON public.event_registrations;

DROP FUNCTION IF EXISTS public.ap_is_club_event_registration(text, timestamptz, uuid);

CREATE POLICY event_registrations_select_scoped
  ON public.event_registrations FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR user_id = auth.uid()
    OR public.ap_is_club_event_registration(club_id, club_link_verified_at, club_link_verified_by)
  );

CREATE POLICY event_registrations_insert_scoped
  ON public.event_registrations FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_is_self_event_registration(user_id, club_name)
    OR public.ap_is_club_event_registration(club_name)
  );

CREATE POLICY event_registrations_update_scoped
  ON public.event_registrations FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    OR user_id = auth.uid()
    OR public.ap_is_club_event_registration(club_id, club_link_verified_at, club_link_verified_by)
  )
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_is_self_event_registration(user_id, club_name)
    OR public.ap_is_club_event_registration(club_id, club_link_verified_at, club_link_verified_by)
  );

CREATE POLICY event_registrations_delete_scoped
  ON public.event_registrations FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    OR user_id = auth.uid()
    OR public.ap_is_club_event_registration(club_id, club_link_verified_at, club_link_verified_by)
  );

-- Preserve public form submissions without letting anonymous visitors read
-- registrations or letting authenticated club users inherit the public rule.
CREATE POLICY public_can_submit_registrations
  ON public.event_registrations FOR INSERT TO anon
  WITH CHECK (true);

-- Competition entries contain medical certificates and payment proofs. Remove
-- the broad authenticated policies and the public whole-row policy.
DROP POLICY IF EXISTS comp_entries_read ON public.athlete_competition_entries;
DROP POLICY IF EXISTS comp_entries_write ON public.athlete_competition_entries;
DROP POLICY IF EXISTS staff_read_all_competition_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS staff_read_all_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS staff_update_competition_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS staff_update_competition_entries_approval ON public.athlete_competition_entries;
DROP POLICY IF EXISTS staff_update_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS athletes_manage_own_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS athlete_read_own_competition_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS users_insert_own_competition_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS users_read_own_competition_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS users_update_own_competition_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS public_can_read_athlete_competition_entries ON public.athlete_competition_entries;
DROP POLICY IF EXISTS athlete_entries_select_scoped ON public.athlete_competition_entries;
DROP POLICY IF EXISTS athlete_entries_insert_scoped ON public.athlete_competition_entries;
DROP POLICY IF EXISTS athlete_entries_update_scoped ON public.athlete_competition_entries;
DROP POLICY IF EXISTS athlete_entries_delete_scoped ON public.athlete_competition_entries;

CREATE POLICY athlete_entries_select_scoped
  ON public.athlete_competition_entries FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_can_read_athlete(athlete_id)
  );

CREATE POLICY athlete_entries_insert_scoped
  ON public.athlete_competition_entries FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_can_read_athlete(athlete_id)
  );

CREATE POLICY athlete_entries_update_scoped
  ON public.athlete_competition_entries FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_can_read_athlete(athlete_id)
  )
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_can_read_athlete(athlete_id)
  );

CREATE POLICY athlete_entries_delete_scoped
  ON public.athlete_competition_entries FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_can_read_athlete(athlete_id)
  );

-- Keep public competition history available through a view that omits medical,
-- payment, review and account-submission fields.
CREATE OR REPLACE VIEW public.public_athlete_competition_results
WITH (security_barrier = true)
AS
SELECT
  e.id,
  e.athlete_id,
  e.competition_id,
  e.competition_name,
  e.competition_type,
  e.competition_date,
  e.location,
  e.category,
  e.result,
  e.rank_position,
  e.weight_category,
  e.category_name,
  e.discipline,
  e.belt_category
FROM public.athlete_competition_entries e
JOIN public.athletes a ON a.id = e.athlete_id
WHERE a.is_public = true
  AND a.status = 'actif'
  AND EXISTS (
    SELECT 1
    FROM public.competition_workflow_states workflow
    WHERE workflow.competition_id = e.competition_id
      AND workflow.phase IN ('published', 'archived')
  );

GRANT SELECT ON public.public_athlete_competition_results TO anon, authenticated;

-- Fees: athlete-owned rows, club-linked rows, or federation staff only.
DROP POLICY IF EXISTS admins_manage_participation_fees ON public.participation_fees;
DROP POLICY IF EXISTS athletes_insert_own_participation_fees ON public.participation_fees;
DROP POLICY IF EXISTS participation_fees_select_scoped ON public.participation_fees;
DROP POLICY IF EXISTS participation_fees_insert_scoped ON public.participation_fees;
DROP POLICY IF EXISTS participation_fees_update_scoped ON public.participation_fees;
DROP POLICY IF EXISTS participation_fees_delete_scoped ON public.participation_fees;

CREATE POLICY participation_fees_select_scoped
  ON public.participation_fees FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.athletes a
      WHERE a.id = participation_fees.athlete_id
        AND a.user_id = auth.uid()
    )
    OR public.ap_is_club_fee_accessible(club_id, athlete_id)
  );

CREATE POLICY participation_fees_insert_scoped
  ON public.participation_fees FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_is_club_fee_accessible(club_id, athlete_id)
    OR (
      user_id = auth.uid()
      AND (
        athlete_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.athletes a
          WHERE a.id = participation_fees.athlete_id
            AND a.user_id = auth.uid()
            AND (
              public.participation_fees.club_id IS NULL
              OR a.club_id = participation_fees.club_id
            )
        )
      )
      AND (
        club_id IS NULL
        OR athlete_id IS NOT NULL
      )
    )
  );

CREATE POLICY participation_fees_update_scoped
  ON public.participation_fees FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_is_club_fee_accessible(club_id, athlete_id)
  )
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_is_club_fee_accessible(club_id, athlete_id)
  );

CREATE POLICY participation_fees_delete_scoped
  ON public.participation_fees FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_is_club_fee_accessible(club_id, athlete_id)
  );

COMMIT;
NOTIFY pgrst, 'reload schema';
