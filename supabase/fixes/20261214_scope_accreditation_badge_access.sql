-- TKD365 — Restreindre les badges d’accréditation et leurs journaux d’accès.
-- À exécuter dans Supabase > SQL Editor après vérification des rôles autorisés.
-- Idempotent. Ne modifie ni ne supprime de lignes métier.
--
-- Rôles conservés selon les politiques de gestion existantes :
--   lecture, émission, modification et scan : fédération, ligue, club,
--   super-administrateur actif ;
--   suppression : fédération, ligue, super-administrateur actif.
--
-- Limite connue : accreditation_badges ne possède pas de club_id. Ce correctif
-- limite l’accès aux rôles, mais ne peut pas isoler les badges entre clubs.

BEGIN;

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

REVOKE ALL ON FUNCTION public.ap_can_access_accreditations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ap_can_delete_accreditations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ap_can_access_accreditations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_can_delete_accreditations() TO authenticated;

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
  USING (public.ap_can_access_accreditations());

CREATE POLICY accreditation_badges_insert_staff_scoped
  ON public.accreditation_badges FOR INSERT TO authenticated
  WITH CHECK (public.ap_can_access_accreditations());

CREATE POLICY accreditation_badges_update_staff_scoped
  ON public.accreditation_badges FOR UPDATE TO authenticated
  USING (public.ap_can_access_accreditations())
  WITH CHECK (public.ap_can_access_accreditations());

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
  USING (public.ap_can_access_accreditations());

CREATE POLICY accreditation_scan_logs_insert_staff_scoped
  ON public.accreditation_scan_logs FOR INSERT TO authenticated
  WITH CHECK (
    public.ap_can_access_accreditations()
    AND scanned_by = auth.uid()
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
