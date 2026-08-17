-- Migration: Federation Admin Staff Screen
-- Timestamp: 20260510012100
-- Adds a view for enriched audit log and ensures RLS policies are correct

-- 1. Ensure staff_account_audit has proper RLS (already exists, just ensure policies)
ALTER TABLE public.staff_account_audit ENABLE ROW LEVEL SECURITY;

-- 2. Ensure is_staff_or_admin function exists (idempotent)
CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (
      au.raw_user_meta_data->>'role' IN ('federation', 'ligue', 'maitre')
      OR au.raw_user_meta_data->>'is_super_admin' = 'true'
    )
  )
$$;

-- 3. RLS policy for staff_account_audit (idempotent)
DROP POLICY IF EXISTS "staff_admin_manage_audit" ON public.staff_account_audit;
CREATE POLICY "staff_admin_manage_audit"
ON public.staff_account_audit
FOR ALL
TO authenticated
USING (public.is_staff_or_admin())
WITH CHECK (public.is_staff_or_admin());

-- 4. Enriched audit view joining performer and target names
DROP VIEW IF EXISTS public.v_staff_account_audit_enriched;
CREATE OR REPLACE VIEW public.v_staff_account_audit_enriched AS
SELECT
  saa.id,
  saa.action,
  saa.performed_by,
  saa.target_user_id,
  saa.target_email,
  saa.old_role,
  saa.new_role,
  saa.notes,
  saa.metadata,
  saa.created_at,
  up_performer.full_name AS performer_name,
  fs_target.full_name AS target_name,
  fs_target.email AS target_staff_email
FROM public.staff_account_audit saa
LEFT JOIN public.user_profiles up_performer ON up_performer.id = saa.performed_by
LEFT JOIN public.federation_staff fs_target ON fs_target.id = saa.target_user_id
ORDER BY saa.created_at DESC;

-- 5. Grant SELECT on view to authenticated users
GRANT SELECT ON public.v_staff_account_audit_enriched TO authenticated;

-- 6. Ensure federation_staff RLS allows federation/admin roles to manage all staff
DROP POLICY IF EXISTS "federation_admin_manage_all_staff" ON public.federation_staff;
CREATE POLICY "federation_admin_manage_all_staff"
ON public.federation_staff
FOR ALL
TO authenticated
USING (public.is_staff_or_admin())
WITH CHECK (public.is_staff_or_admin());
