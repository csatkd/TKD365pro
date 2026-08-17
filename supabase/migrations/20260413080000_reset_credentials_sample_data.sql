-- ============================================================
-- Migration: Reset All Credentials + Sample Data for All Roles
-- Timestamp: 20260413080000
-- ============================================================
-- Roles and credentials:
--   Super Admin  : TKD-0001 / superadmin@tkd.tn       / PIN: 1234
--   Fédération   : TKD-0002 / federation@tkd.tn        / PIN: 2345
--   Ligue        : TKD-0010 / ligue@tkd.tn             / PIN: 3456
--   Club         : TKD-0100 / club@tkd.tn              / PIN: 4567
--   Coach        : TKD-0200 / coach@tkd.tn             / PIN: 5678
--   Arbitre      : TKD-0300 / arbitre@tkd.tn           / PIN: 6789
--   Maître       : TKD-0400 / maitre@tkd.tn            / PIN: 7890
--   Athlète      : TKD-0500 / athlete@tkd.tn           / PIN: 8901
-- ============================================================

-- 1. Ensure required columns exist
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS pin_hash TEXT;

-- 2. Remove all existing demo/test accounts cleanly
DO $$
DECLARE
  demo_emails TEXT[] := ARRAY[
    'superadmin@tkd.tn',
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
  demo_ids UUID[];
BEGIN
  SELECT ARRAY_AGG(id) INTO demo_ids
  FROM auth.users
  WHERE email = ANY(demo_emails);

  IF demo_ids IS NOT NULL AND array_length(demo_ids, 1) > 0 THEN
    -- Delete child records first to avoid FK violations
    DELETE FROM public.user_profiles WHERE id = ANY(demo_ids);
    DELETE FROM auth.users WHERE id = ANY(demo_ids);
    RAISE NOTICE 'Removed % existing demo account(s)', array_length(demo_ids, 1);
  ELSE
    RAISE NOTICE 'No existing demo accounts found';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo cleanup warning: %', SQLERRM;
END $$;

-- 3. Insert all demo users into auth.users + user_profiles
DO $$
DECLARE
  sa_uuid    UUID := gen_random_uuid();
  fed_uuid   UUID := gen_random_uuid();
  ligue_uuid UUID := gen_random_uuid();
  club_uuid  UUID := gen_random_uuid();
  coach_uuid UUID := gen_random_uuid();
  arb_uuid   UUID := gen_random_uuid();
  mai_uuid   UUID := gen_random_uuid();
  ath_uuid   UUID := gen_random_uuid();
BEGIN

  -- ── auth.users ──────────────────────────────────────────────────────────────
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
    is_sso_user, is_anonymous,
    confirmation_token, confirmation_sent_at,
    recovery_token, recovery_sent_at,
    email_change_token_new, email_change, email_change_sent_at,
    email_change_token_current, email_change_confirm_status,
    reauthentication_token, reauthentication_sent_at,
    phone, phone_change, phone_change_token, phone_change_sent_at
  ) VALUES
    -- Super Admin
    (sa_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'superadmin@tkd.tn', crypt('1234', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name','Super Administrateur','role','federation','tkd_code','TKD-0001','is_super_admin',true),
     jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    -- Fédération
    (fed_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'federation@tkd.tn', crypt('2345', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name','Admin Fédération','role','federation','tkd_code','TKD-0002'),
     jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    -- Ligue
    (ligue_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'ligue@tkd.tn', crypt('3456', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name','Responsable Ligue','role','ligue','tkd_code','TKD-0010'),
     jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    -- Club
    (club_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'club@tkd.tn', crypt('4567', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name','Gestionnaire Club','role','club','tkd_code','TKD-0100'),
     jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    -- Coach
    (coach_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'coach@tkd.tn', crypt('5678', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name','Coach Principal','role','coach','tkd_code','TKD-0200'),
     jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    -- Arbitre
    (arb_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'arbitre@tkd.tn', crypt('6789', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name','Arbitre National','role','arbitre','tkd_code','TKD-0300'),
     jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    -- Maître
    (mai_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'maitre@tkd.tn', crypt('7890', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name','Maître Instructeur','role','maitre','tkd_code','TKD-0400'),
     jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    -- Athlète
    (ath_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'athlete@tkd.tn', crypt('8901', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name','Athlète Exemple','role','athlete','tkd_code','TKD-0500'),
     jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null)
  ON CONFLICT (id) DO NOTHING;

  -- ── user_profiles ────────────────────────────────────────────────────────────
  INSERT INTO public.user_profiles (
    id, email, full_name, tkd_code, role, is_active, is_super_admin, pin_hash,
    created_at, updated_at
  ) VALUES
    (sa_uuid,    'superadmin@tkd.tn', 'Super Administrateur', 'TKD-0001', 'federation'::public.federation_role, true,  true,  crypt('1234', gen_salt('bf', 10)), now(), now()),
    (fed_uuid,   'federation@tkd.tn', 'Admin Fédération',     'TKD-0002', 'federation'::public.federation_role, true,  false, crypt('2345', gen_salt('bf', 10)), now(), now()),
    (ligue_uuid, 'ligue@tkd.tn',      'Responsable Ligue',    'TKD-0010', 'ligue'::public.federation_role,      true,  false, crypt('3456', gen_salt('bf', 10)), now(), now()),
    (club_uuid,  'club@tkd.tn',       'Gestionnaire Club',    'TKD-0100', 'club'::public.federation_role,       true,  false, crypt('4567', gen_salt('bf', 10)), now(), now()),
    (coach_uuid, 'coach@tkd.tn',      'Coach Principal',      'TKD-0200', 'coach'::public.federation_role,      true,  false, crypt('5678', gen_salt('bf', 10)), now(), now()),
    (arb_uuid,   'arbitre@tkd.tn',    'Arbitre National',     'TKD-0300', 'arbitre'::public.federation_role,    true,  false, crypt('6789', gen_salt('bf', 10)), now(), now()),
    (mai_uuid,   'maitre@tkd.tn',     'Maître Instructeur',   'TKD-0400', 'maitre'::public.federation_role,     true,  false, crypt('7890', gen_salt('bf', 10)), now(), now()),
    (ath_uuid,   'athlete@tkd.tn',    'Athlète Exemple',      'TKD-0500', 'athlete'::public.federation_role,    true,  false, crypt('8901', gen_salt('bf', 10)), now(), now())
  ON CONFLICT (email) DO UPDATE SET
    full_name     = EXCLUDED.full_name,
    tkd_code      = EXCLUDED.tkd_code,
    role          = EXCLUDED.role,
    is_active     = true,
    is_super_admin = EXCLUDED.is_super_admin,
    pin_hash      = EXCLUDED.pin_hash,
    updated_at    = now();

  RAISE NOTICE 'All demo accounts created/reset successfully';
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo account creation error: %', SQLERRM;
END $$;

-- 4. Ensure super admin has full role_permissions
INSERT INTO public.role_permissions (
  role,
  can_manage_users, can_manage_events, can_manage_competitions,
  can_manage_grades, can_manage_athletes, can_manage_clubs,
  can_manage_formations, can_manage_documents, can_view_reports,
  can_export_data, can_send_notifications, can_manage_designations,
  description
) VALUES (
  'federation'::public.federation_role,
  true, true, true, true, true, true, true, true, true, true, true, true,
  'Super Administrateur — accès complet à toutes les fonctionnalités'
)
ON CONFLICT (role) DO UPDATE SET
  can_manage_users        = true,
  can_manage_events       = true,
  can_manage_competitions = true,
  can_manage_grades       = true,
  can_manage_athletes     = true,
  can_manage_clubs        = true,
  can_manage_formations   = true,
  can_manage_documents    = true,
  can_view_reports        = true,
  can_export_data         = true,
  can_send_notifications  = true,
  can_manage_designations = true,
  description             = 'Super Administrateur — accès complet à toutes les fonctionnalités',
  updated_at              = now();

-- 5. Ensure is_super_admin() function exists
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

-- 6. Ensure verify_super_admin_pin() function exists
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
  IF stored_hash IS NULL THEN RETURN false; END IF;
  RETURN stored_hash = crypt(p_pin, stored_hash);
END;
$$;

-- 7. Refresh RLS policies on user_profiles to include super admin access
DROP POLICY IF EXISTS "super_admin_full_access_profiles" ON public.user_profiles;
CREATE POLICY "super_admin_full_access_profiles"
ON public.user_profiles
FOR ALL
TO authenticated
USING (public.is_super_admin() OR id = auth.uid())
WITH CHECK (public.is_super_admin() OR id = auth.uid());

-- 8. Indexes
CREATE INDEX IF NOT EXISTS idx_user_profiles_super_admin
  ON public.user_profiles(is_super_admin) WHERE is_super_admin = true;
CREATE INDEX IF NOT EXISTS idx_user_profiles_tkd_code_active
  ON public.user_profiles(tkd_code, is_active);
