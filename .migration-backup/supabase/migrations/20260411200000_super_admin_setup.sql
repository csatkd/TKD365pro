-- ============================================================
-- Migration: Super Admin Setup + Remove Demo Accounts
-- Timestamp: 20260411200000
-- ============================================================

-- 1. Add is_super_admin column to user_profiles
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false;

-- 2. Add pin_hash column for PIN-based authentication
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS pin_hash TEXT;

-- 3. Remove all existing demo/test accounts
DO $$
DECLARE
  demo_emails TEXT[] := ARRAY[
    'federation@tkd.tn',
    'ligue@tkd.tn',
    'club@tkd.tn',
    'coach@tkd.tn',
    'arbitre@tkd.tn',
    'maitre@tkd.tn',
    'athlete@tkd.tn',
    'demo@tkd.tn',
    'test@tkd.tn',
    'admin@tkd.tn'
  ];
  demo_user_ids UUID[];
BEGIN
  -- Collect IDs of demo users
  SELECT ARRAY_AGG(id) INTO demo_user_ids
  FROM auth.users
  WHERE email = ANY(demo_emails);

  IF demo_user_ids IS NOT NULL AND array_length(demo_user_ids, 1) > 0 THEN
    -- Delete dependent records first
    DELETE FROM public.user_access_overrides WHERE user_id = ANY(demo_user_ids);
    DELETE FROM public.user_profiles WHERE id = ANY(demo_user_ids);
    DELETE FROM auth.users WHERE id = ANY(demo_user_ids);
    RAISE NOTICE 'Deleted % demo account(s)', array_length(demo_user_ids, 1);
  ELSE
    RAISE NOTICE 'No demo accounts found to delete';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo cleanup error: %', SQLERRM;
END $$;

-- 4. Create super admin account (TKD-0001, PIN: 1234)
DO $$
DECLARE
  super_admin_uuid UUID := gen_random_uuid();
  super_admin_email TEXT := 'superadmin@tkd.tn';
  existing_id UUID;
BEGIN
  -- Check if super admin already exists by tkd_code
  SELECT id INTO existing_id
  FROM public.user_profiles
  WHERE tkd_code = 'TKD-0001'
  LIMIT 1;

  IF existing_id IS NOT NULL THEN
    -- Update existing to super admin
    UPDATE public.user_profiles
    SET
      is_super_admin = true,
      role = 'federation'::public.federation_role,
      pin_hash = crypt('1234', gen_salt('bf', 10)),
      is_active = true,
      full_name = 'Super Administrateur',
      updated_at = now()
    WHERE id = existing_id;

    -- Also update auth.users metadata
    UPDATE auth.users
    SET
      raw_user_meta_data = jsonb_build_object(
        'full_name', 'Super Administrateur',
        'role', 'federation',
        'tkd_code', 'TKD-0001',
        'is_super_admin', true
      ),
      updated_at = now()
    WHERE id = existing_id;

    RAISE NOTICE 'Updated existing TKD-0001 to super admin';
  ELSE
    -- Create new super admin in auth.users
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      super_admin_uuid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      super_admin_email,
      crypt('1234', gen_salt('bf', 10)),
      now(),
      now(),
      now(),
      jsonb_build_object(
        'full_name', 'Super Administrateur',
        'role', 'federation',
        'tkd_code', 'TKD-0001',
        'is_super_admin', true
      ),
      jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    )
    ON CONFLICT (id) DO NOTHING;

    -- Upsert user_profiles for super admin
    INSERT INTO public.user_profiles (
      id, email, full_name, tkd_code, role, is_active, is_super_admin, pin_hash,
      created_at, updated_at
    ) VALUES (
      super_admin_uuid,
      super_admin_email,
      'Super Administrateur',
      'TKD-0001',
      'federation'::public.federation_role,
      true,
      true,
      crypt('1234', gen_salt('bf', 10)),
      now(),
      now()
    )
    ON CONFLICT (email) DO UPDATE SET
      is_super_admin = true,
      role = 'federation'::public.federation_role,
      tkd_code = 'TKD-0001',
      pin_hash = crypt('1234', gen_salt('bf', 10)),
      is_active = true,
      full_name = 'Super Administrateur',
      updated_at = now();

    RAISE NOTICE 'Super admin TKD-0001 created successfully';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Super admin creation error: %', SQLERRM;
END $$;

-- 5. Update role_permissions to ensure federation role has ALL permissions
INSERT INTO public.role_permissions (
  role,
  can_manage_users,
  can_manage_events,
  can_manage_competitions,
  can_manage_grades,
  can_manage_athletes,
  can_manage_clubs,
  can_manage_formations,
  can_manage_documents,
  can_view_reports,
  can_export_data,
  can_send_notifications,
  can_manage_designations,
  description
) VALUES (
  'federation',
  true, true, true, true, true, true, true, true, true, true, true, true,
  'Super Administrateur — accès complet à toutes les fonctionnalités'
)
ON CONFLICT (role) DO UPDATE SET
  can_manage_users = true,
  can_manage_events = true,
  can_manage_competitions = true,
  can_manage_grades = true,
  can_manage_athletes = true,
  can_manage_clubs = true,
  can_manage_formations = true,
  can_manage_documents = true,
  can_view_reports = true,
  can_export_data = true,
  can_send_notifications = true,
  can_manage_designations = true,
  description = 'Super Administrateur — accès complet à toutes les fonctionnalités',
  updated_at = now();

-- 6. Create function to verify super admin PIN
CREATE OR REPLACE FUNCTION public.verify_super_admin_pin(p_tkd_code TEXT, p_pin TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  stored_hash TEXT;
BEGIN
  SELECT pin_hash INTO stored_hash
  FROM public.user_profiles
  WHERE tkd_code = p_tkd_code AND is_super_admin = true AND is_active = true
  LIMIT 1;

  IF stored_hash IS NULL THEN
    RETURN false;
  END IF;

  RETURN stored_hash = crypt(p_pin, stored_hash);
END;
$$;

-- 7. Create function to check if current user is super admin
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT EXISTS (
  SELECT 1 FROM public.user_profiles
  WHERE id = auth.uid() AND is_super_admin = true AND is_active = true
)
$$;

-- 8. Update RLS policy on user_profiles to allow super admin full access
DROP POLICY IF EXISTS "super_admin_full_access_profiles" ON public.user_profiles;
CREATE POLICY "super_admin_full_access_profiles"
ON public.user_profiles
FOR ALL
TO authenticated
USING (public.is_super_admin() OR id = auth.uid())
WITH CHECK (public.is_super_admin() OR id = auth.uid());

-- 9. Index for super admin lookup
CREATE INDEX IF NOT EXISTS idx_user_profiles_super_admin ON public.user_profiles(is_super_admin) WHERE is_super_admin = true;
CREATE INDEX IF NOT EXISTS idx_user_profiles_tkd_code_active ON public.user_profiles(tkd_code, is_active);
