-- TKD365 — Restreindre les badges d’accréditation et leurs journaux d’accès.
-- À exécuter dans Supabase > SQL Editor après vérification des rôles autorisés.
-- Idempotent. Ne modifie ni ne supprime de lignes métier.
--
-- Rôles conservés selon les politiques de gestion existantes :
--   lecture, émission, modification et scan : fédération, ligue, club,
--   super-administrateur actif ;
--   suppression : fédération, ligue, super-administrateur actif.
-- La fédération peut confirmer un rattachement via club_id + verified, ou
-- classer explicitement un badge sans club avec club_link_status='unassigned'.
-- Les lignes non vérifiées gardent club_id NULL et restent en needs_review.

BEGIN;

-- Chaque badge garde son rattachement club et l'état de vérification.
-- Les anciens badges ne sont liés automatiquement que par une licence unique
-- correspondant à un athlète déjà rattaché à un club officiel. Les autres
-- restent en needs_review et ne sont pas accessibles aux comptes club.
ALTER TABLE public.accreditation_badges
  ADD COLUMN IF NOT EXISTS club_id uuid,
  ADD COLUMN IF NOT EXISTS club_link_status text NOT NULL DEFAULT 'needs_review';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.accreditation_badges'::regclass
      AND conname = 'accreditation_badges_club_id_fkey'
  ) THEN
    ALTER TABLE public.accreditation_badges
      ADD CONSTRAINT accreditation_badges_club_id_fkey
      FOREIGN KEY (club_id) REFERENCES public.clubs(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.accreditation_badges'::regclass
      AND conname = 'accreditation_badges_club_link_status_check'
  ) THEN
    ALTER TABLE public.accreditation_badges
      ADD CONSTRAINT accreditation_badges_club_link_status_check
      CHECK (
        (club_link_status = 'verified' AND club_id IS NOT NULL)
        OR (club_link_status IN ('unassigned', 'needs_review') AND club_id IS NULL)
      );
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_accreditation_badges_club_id
  ON public.accreditation_badges (club_id);

WITH uniquely_linked_athletes AS (
  SELECT
    BTRIM(a.license_no) AS normalized_license,
    (ARRAY_AGG(a.club_id))[1] AS club_id
  FROM public.athletes a
  JOIN public.clubs c ON c.id = a.club_id
  WHERE NULLIF(BTRIM(a.license_no), '') IS NOT NULL
    AND a.club_id IS NOT NULL
  GROUP BY BTRIM(a.license_no)
  HAVING COUNT(*) = 1
)
UPDATE public.accreditation_badges b
SET club_id = athlete.club_id,
    club_link_status = 'verified'
FROM uniquely_linked_athletes athlete
WHERE b.club_link_status = 'needs_review'
  AND b.club_id IS NULL
  AND NULLIF(BTRIM(b.athlete_license), '') = athlete.normalized_license;

CREATE OR REPLACE FUNCTION public.ap_can_access_accreditations()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND (
        coalesce(p.is_super_admin, false)
        OR p.role::text = ANY (ARRAY['federation', 'ligue', 'club']::text[])
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.ap_can_access_accreditation_badge(
  p_club_id uuid,
  p_club_link_status text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.ap_can_access_accreditations()
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND (
          coalesce(p.is_super_admin, false)
          OR p.role::text = ANY (ARRAY['federation', 'ligue']::text[])
          OR (
            p.role::text = 'club'
            AND p_club_id IS NOT NULL
            AND p_club_link_status = 'verified'
            AND public.ap_current_club_id() = p_club_id
          )
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.ap_can_delete_accreditations()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND (
        coalesce(p.is_super_admin, false)
        OR p.role::text = ANY (ARRAY['federation', 'ligue']::text[])
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.ap_can_access_accreditation_scan_log(
  p_badge_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.ap_can_delete_accreditations() THEN true
    WHEN p_badge_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.accreditation_badges b
      WHERE b.id = p_badge_id
        AND public.ap_can_access_accreditation_badge(b.club_id, b.club_link_status)
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.ap_can_access_accreditations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ap_can_access_accreditation_badge(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ap_can_delete_accreditations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ap_can_access_accreditation_scan_log(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ap_can_access_accreditations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_can_access_accreditation_badge(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_can_delete_accreditations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_can_access_accreditation_scan_log(uuid) TO authenticated;

ALTER TABLE public.accreditation_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accreditation_scan_logs ENABLE ROW LEVEL SECURITY;

-- Remove the two policies that currently grant every authenticated account
-- table-wide access. Recreate operation-specific policies with active-role checks.
DROP POLICY IF EXISTS accreditation_badges_select_authenticated ON public.accreditation_badges;
DROP POLICY IF EXISTS staff_manage_accreditation_badges ON public.accreditation_badges;
DROP POLICY IF EXISTS accreditation_badges_select_staff_scoped ON public.accreditation_badges;
DROP POLICY IF EXISTS accreditation_badges_insert_admins ON public.accreditation_badges;
DROP POLICY IF EXISTS accreditation_badges_update_admins ON public.accreditation_badges;
DROP POLICY IF EXISTS accreditation_badges_delete_admins ON public.accreditation_badges;
DROP POLICY IF EXISTS accreditation_badges_insert_staff_scoped ON public.accreditation_badges;
DROP POLICY IF EXISTS accreditation_badges_update_staff_scoped ON public.accreditation_badges;
DROP POLICY IF EXISTS accreditation_badges_delete_federal_scoped ON public.accreditation_badges;

CREATE POLICY accreditation_badges_select_staff_scoped
  ON public.accreditation_badges FOR SELECT TO authenticated
  USING (public.ap_can_access_accreditation_badge(club_id, club_link_status));

CREATE POLICY accreditation_badges_insert_staff_scoped
  ON public.accreditation_badges FOR INSERT TO authenticated
  WITH CHECK (public.ap_can_access_accreditation_badge(club_id, club_link_status));

CREATE POLICY accreditation_badges_update_staff_scoped
  ON public.accreditation_badges FOR UPDATE TO authenticated
  USING (public.ap_can_access_accreditation_badge(club_id, club_link_status))
  WITH CHECK (public.ap_can_access_accreditation_badge(club_id, club_link_status));

CREATE POLICY accreditation_badges_delete_federal_scoped
  ON public.accreditation_badges FOR DELETE TO authenticated
  USING (public.ap_can_delete_accreditations());

-- A scan log can only be read by the same active roles and recorded for the
-- authenticated scanner, preventing callers from attributing scans to others.
DROP POLICY IF EXISTS accreditation_scan_logs_select_authenticated ON public.accreditation_scan_logs;
DROP POLICY IF EXISTS accreditation_scan_logs_insert_authenticated ON public.accreditation_scan_logs;
DROP POLICY IF EXISTS accreditation_scan_logs_select_staff_scoped ON public.accreditation_scan_logs;
DROP POLICY IF EXISTS accreditation_scan_logs_insert_staff_scoped ON public.accreditation_scan_logs;

CREATE POLICY accreditation_scan_logs_select_staff_scoped
  ON public.accreditation_scan_logs FOR SELECT TO authenticated
  USING (public.ap_can_access_accreditation_scan_log(badge_id));

CREATE POLICY accreditation_scan_logs_insert_staff_scoped
  ON public.accreditation_scan_logs FOR INSERT TO authenticated
  WITH CHECK (
    public.ap_can_access_accreditation_scan_log(badge_id)
    AND scanned_by = auth.uid()
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
