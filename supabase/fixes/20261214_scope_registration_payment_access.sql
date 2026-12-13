-- Restrict competition registrations and fees to their athlete, club, or staff.
-- Apply after 20261213_enforce_role_scoped_access.sql.
-- Safe to re-run; does not update or delete business records.

BEGIN;

ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_competition_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participation_fees ENABLE ROW LEVEL SECURITY;

-- event_registrations stores a club name rather than a club_id. Grant a club
-- access only when its active profile has a linked club and the name resolves
-- to exactly one club. Missing or ambiguous links fail closed.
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
REVOKE ALL ON FUNCTION public.ap_is_self_event_registration(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ap_is_club_fee_accessible(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_is_club_event_registration(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_is_self_event_registration(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_is_club_fee_accessible(uuid, uuid) TO authenticated;

-- Event registrations: staff have cross-club access, athletes see their own,
-- and club accounts see only uniquely matched club-name records.
DROP POLICY IF EXISTS admins_view_all_registrations ON public.event_registrations;
DROP POLICY IF EXISTS public_can_submit_registrations ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_select_scoped ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_insert_scoped ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_update_scoped ON public.event_registrations;
DROP POLICY IF EXISTS event_registrations_delete_scoped ON public.event_registrations;

CREATE POLICY event_registrations_select_scoped
  ON public.event_registrations FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR user_id = auth.uid()
    OR public.ap_is_club_event_registration(club_name)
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
    OR public.ap_is_club_event_registration(club_name)
  )
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_is_self_event_registration(user_id, club_name)
    OR public.ap_is_club_event_registration(club_name)
  );

CREATE POLICY event_registrations_delete_scoped
  ON public.event_registrations FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    OR user_id = auth.uid()
    OR public.ap_is_club_event_registration(club_name)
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
  AND a.status = 'actif';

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
