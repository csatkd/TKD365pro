-- ============================================================
-- Migration: Production Auth & Roles Activation
-- Timestamp: 20260510230000
-- Ensures all demo accounts exist, emails confirmed, roles active
-- ============================================================

-- 1. Ensure is_super_admin column exists
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS pin_hash TEXT;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT false;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS permission_overrides JSONB DEFAULT '[]'::jsonb;

-- 2. Ensure federation_role enum has all values
DO $$
BEGIN
  -- Add any missing enum values safely
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'federation'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'federation_role')
  ) THEN
    ALTER TYPE public.federation_role ADD VALUE 'federation';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Enum check: %', SQLERRM;
END $$;

-- 3. Fix handle_new_user trigger — properly handles is_super_admin and all roles
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_role public.federation_role;
  v_is_super_admin BOOLEAN;
  v_full_name TEXT;
  v_tkd_code TEXT;
BEGIN
  -- Safely cast role from metadata, default to athlete
  BEGIN
    v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'athlete')::public.federation_role;
  EXCEPTION WHEN invalid_text_representation THEN
    v_role := 'athlete'::public.federation_role;
  END;

  v_is_super_admin := COALESCE((NEW.raw_user_meta_data->>'is_super_admin')::boolean, false);
  v_full_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    split_part(NEW.email, '@', 1)
  );
  v_tkd_code := NEW.raw_user_meta_data->>'tkd_code';

  INSERT INTO public.user_profiles (
    id, email, full_name, avatar_url, role, tkd_code,
    is_active, is_super_admin, created_at, updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    v_full_name,
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', ''),
    v_role,
    v_tkd_code,
    true,
    v_is_super_admin,
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name      = COALESCE(EXCLUDED.full_name, public.user_profiles.full_name),
    role           = COALESCE(EXCLUDED.role, public.user_profiles.role),
    is_super_admin = COALESCE(EXCLUDED.is_super_admin, public.user_profiles.is_super_admin),
    tkd_code       = COALESCE(EXCLUDED.tkd_code, public.user_profiles.tkd_code),
    updated_at     = now();

  RETURN NEW;
END;
$$;

-- Re-attach trigger
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. is_super_admin helper (used in RLS)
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

-- 5. get_current_user_role helper
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT role::TEXT FROM public.user_profiles WHERE id = auth.uid() LIMIT 1
$$;

-- 6. verify_super_admin_pin helper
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

-- 7. handle_updated_at trigger function
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- 8. RLS Policies on user_profiles
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Own profile: any authenticated user can read/update their own profile
DROP POLICY IF EXISTS "own_profile_access" ON public.user_profiles;
CREATE POLICY "own_profile_access"
ON public.user_profiles
FOR ALL
TO authenticated
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

-- Super admin and federation/ligue: can read all profiles
DROP POLICY IF EXISTS "admin_federation_read_all_profiles" ON public.user_profiles;
CREATE POLICY "admin_federation_read_all_profiles"
ON public.user_profiles
FOR SELECT
TO authenticated
USING (
  public.is_super_admin()
  OR EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (
      au.raw_user_meta_data->>'role' IN ('federation', 'ligue')
      OR (au.raw_user_meta_data->>'is_super_admin')::boolean = true
    )
  )
);

-- Super admin: full write access to all profiles
DROP POLICY IF EXISTS "super_admin_write_all_profiles" ON public.user_profiles;
CREATE POLICY "super_admin_write_all_profiles"
ON public.user_profiles
FOR ALL
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- 9. Ensure role_permissions table has all 7 roles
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
) VALUES
  ('federation', true,  true,  true,  true,  true,  true,  true,  true,  true,  true,  true,  true,  'Fédération — accès complet'),
  ('ligue',      false, true,  true,  true,  true,  true,  true,  false, true,  true,  true,  true,  'Ligue — gestion régionale'),
  ('club',       false, false, false, false, true,  true,  false, false, false, false, true,  false, 'Club — gestion des membres'),
  ('coach',      false, false, false, false, true,  false, false, false, false, false, true,  false, 'Coach — suivi des athlètes'),
  ('arbitre',    false, false, false, false, false, false, false, false, false, false, false, false, 'Arbitre — arbitrage des matchs'),
  ('maitre',     false, false, false, true,  true,  false, true,  false, false, false, true,  false, 'Maître — passages de grades'),
  ('athlete',    false, false, false, false, false, false, false, false, false, false, false, false, 'Athlète — espace personnel')
ON CONFLICT (role) DO UPDATE SET
  description = EXCLUDED.description,
  updated_at  = now();

-- 10. Indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_profiles_role_active
  ON public.user_profiles(role, is_active);
CREATE INDEX IF NOT EXISTS idx_user_profiles_is_super_admin
  ON public.user_profiles(is_super_admin) WHERE is_super_admin = true;
CREATE INDEX IF NOT EXISTS idx_user_profiles_tkd_code_active
  ON public.user_profiles(tkd_code, is_active);

-- 11. Updated_at trigger on user_profiles
DROP TRIGGER IF EXISTS on_user_profiles_updated ON public.user_profiles;
CREATE TRIGGER on_user_profiles_updated
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 12. Create/update all production demo accounts with confirmed emails
DO $$
DECLARE
  v_super_admin_id  UUID;
  v_federation_id   UUID;
  v_ligue_id        UUID;
  v_club_id         UUID;
  v_coach_id        UUID;
  v_arbitre_id      UUID;
  v_maitre_id       UUID;
  v_athlete_id      UUID;

BEGIN
  -- ── Super Admin (TKD-0001) ──────────────────────────────────────────────────
  SELECT id INTO v_super_admin_id FROM auth.users WHERE email = 'superadmin@tkd.tn' LIMIT 1;
  IF v_super_admin_id IS NULL THEN
    v_super_admin_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      v_super_admin_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'superadmin@tkd.tn', crypt('1234', gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name','Super Administrateur','role','federation','tkd_code','TKD-0001','is_super_admin',true),
      jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    ) ON CONFLICT (id) DO NOTHING;
  ELSE
    -- Ensure email is confirmed and metadata is correct
    UPDATE auth.users SET
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name','Super Administrateur','role','federation','tkd_code','TKD-0001','is_super_admin',true),
      updated_at = now()
    WHERE id = v_super_admin_id;
  END IF;
  -- Upsert user_profiles for super admin
  INSERT INTO public.user_profiles (id, email, full_name, tkd_code, role, is_active, is_super_admin, pin_hash, created_at, updated_at)
  VALUES (v_super_admin_id, 'superadmin@tkd.tn', 'Super Administrateur', 'TKD-0001', 'federation'::public.federation_role, true, true, crypt('1234', gen_salt('bf', 10)), now(), now())
  ON CONFLICT (id) DO UPDATE SET
    is_super_admin = true, role = 'federation'::public.federation_role,
    tkd_code = 'TKD-0001', is_active = true,
    pin_hash = crypt('1234', gen_salt('bf', 10)), updated_at = now();

  -- ── Fédération (TKD-0002) ──────────────────────────────────────────────────
  SELECT id INTO v_federation_id FROM auth.users WHERE email = 'federation@tkd.tn' LIMIT 1;
  IF v_federation_id IS NULL THEN
    v_federation_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      v_federation_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'federation@tkd.tn', crypt('2345', gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name','Admin Fédération','role','federation','tkd_code','TKD-0002','is_super_admin',false),
      jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    ) ON CONFLICT (id) DO NOTHING;
  ELSE
    UPDATE auth.users SET
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name','Admin Fédération','role','federation','tkd_code','TKD-0002','is_super_admin',false),
      updated_at = now()
    WHERE id = v_federation_id;
  END IF;
  INSERT INTO public.user_profiles (id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, updated_at)
  VALUES (v_federation_id, 'federation@tkd.tn', 'Admin Fédération', 'TKD-0002', 'federation'::public.federation_role, true, false, now(), now())
  ON CONFLICT (id) DO UPDATE SET role = 'federation'::public.federation_role, tkd_code = 'TKD-0002', is_active = true, updated_at = now();

  -- ── Ligue (TKD-0010) ───────────────────────────────────────────────────────
  SELECT id INTO v_ligue_id FROM auth.users WHERE email = 'ligue@tkd.tn' LIMIT 1;
  IF v_ligue_id IS NULL THEN
    v_ligue_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      v_ligue_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'ligue@tkd.tn', crypt('3456', gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name','Admin Ligue','role','ligue','tkd_code','TKD-0010','is_super_admin',false),
      jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    ) ON CONFLICT (id) DO NOTHING;
  ELSE
    UPDATE auth.users SET
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name','Admin Ligue','role','ligue','tkd_code','TKD-0010','is_super_admin',false),
      updated_at = now()
    WHERE id = v_ligue_id;
  END IF;
  INSERT INTO public.user_profiles (id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, updated_at)
  VALUES (v_ligue_id, 'ligue@tkd.tn', 'Admin Ligue', 'TKD-0010', 'ligue'::public.federation_role, true, false, now(), now())
  ON CONFLICT (id) DO UPDATE SET role = 'ligue'::public.federation_role, tkd_code = 'TKD-0010', is_active = true, updated_at = now();

  -- ── Club (TKD-0100) ────────────────────────────────────────────────────────
  SELECT id INTO v_club_id FROM auth.users WHERE email = 'club@tkd.tn' LIMIT 1;
  IF v_club_id IS NULL THEN
    v_club_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      v_club_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'club@tkd.tn', crypt('4567', gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name','Responsable Club','role','club','tkd_code','TKD-0100','is_super_admin',false),
      jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    ) ON CONFLICT (id) DO NOTHING;
  ELSE
    UPDATE auth.users SET
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name','Responsable Club','role','club','tkd_code','TKD-0100','is_super_admin',false),
      updated_at = now()
    WHERE id = v_club_id;
  END IF;
  INSERT INTO public.user_profiles (id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, updated_at)
  VALUES (v_club_id, 'club@tkd.tn', 'Responsable Club', 'TKD-0100', 'club'::public.federation_role, true, false, now(), now())
  ON CONFLICT (id) DO UPDATE SET role = 'club'::public.federation_role, tkd_code = 'TKD-0100', is_active = true, updated_at = now();

  -- ── Coach (TKD-0200) ───────────────────────────────────────────────────────
  SELECT id INTO v_coach_id FROM auth.users WHERE email = 'coach@tkd.tn' LIMIT 1;
  IF v_coach_id IS NULL THEN
    v_coach_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      v_coach_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'coach@tkd.tn', crypt('5678', gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name','Coach Principal','role','coach','tkd_code','TKD-0200','is_super_admin',false),
      jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    ) ON CONFLICT (id) DO NOTHING;
  ELSE
    UPDATE auth.users SET
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name','Coach Principal','role','coach','tkd_code','TKD-0200','is_super_admin',false),
      updated_at = now()
    WHERE id = v_coach_id;
  END IF;
  INSERT INTO public.user_profiles (id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, updated_at)
  VALUES (v_coach_id, 'coach@tkd.tn', 'Coach Principal', 'TKD-0200', 'coach'::public.federation_role, true, false, now(), now())
  ON CONFLICT (id) DO UPDATE SET role = 'coach'::public.federation_role, tkd_code = 'TKD-0200', is_active = true, updated_at = now();

  -- ── Arbitre (TKD-0300) ─────────────────────────────────────────────────────
  SELECT id INTO v_arbitre_id FROM auth.users WHERE email = 'arbitre@tkd.tn' LIMIT 1;
  IF v_arbitre_id IS NULL THEN
    v_arbitre_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      v_arbitre_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'arbitre@tkd.tn', crypt('6789', gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name','Arbitre National','role','arbitre','tkd_code','TKD-0300','is_super_admin',false),
      jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    ) ON CONFLICT (id) DO NOTHING;
  ELSE
    UPDATE auth.users SET
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name','Arbitre National','role','arbitre','tkd_code','TKD-0300','is_super_admin',false),
      updated_at = now()
    WHERE id = v_arbitre_id;
  END IF;
  INSERT INTO public.user_profiles (id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, updated_at)
  VALUES (v_arbitre_id, 'arbitre@tkd.tn', 'Arbitre National', 'TKD-0300', 'arbitre'::public.federation_role, true, false, now(), now())
  ON CONFLICT (id) DO UPDATE SET role = 'arbitre'::public.federation_role, tkd_code = 'TKD-0300', is_active = true, updated_at = now();

  -- ── Maître (TKD-0400) ──────────────────────────────────────────────────────
  SELECT id INTO v_maitre_id FROM auth.users WHERE email = 'maitre@tkd.tn' LIMIT 1;
  IF v_maitre_id IS NULL THEN
    v_maitre_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      v_maitre_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'maitre@tkd.tn', crypt('7890', gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name','Maître Instructeur','role','maitre','tkd_code','TKD-0400','is_super_admin',false),
      jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    ) ON CONFLICT (id) DO NOTHING;
  ELSE
    UPDATE auth.users SET
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name','Maître Instructeur','role','maitre','tkd_code','TKD-0400','is_super_admin',false),
      updated_at = now()
    WHERE id = v_maitre_id;
  END IF;
  INSERT INTO public.user_profiles (id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, updated_at)
  VALUES (v_maitre_id, 'maitre@tkd.tn', 'Maître Instructeur', 'TKD-0400', 'maitre'::public.federation_role, true, false, now(), now())
  ON CONFLICT (id) DO UPDATE SET role = 'maitre'::public.federation_role, tkd_code = 'TKD-0400', is_active = true, updated_at = now();

  -- ── Athlète (TKD-0500) ─────────────────────────────────────────────────────
  SELECT id INTO v_athlete_id FROM auth.users WHERE email = 'athlete@tkd.tn' LIMIT 1;
  IF v_athlete_id IS NULL THEN
    v_athlete_id := gen_random_uuid();
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
      is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
      recovery_token, recovery_sent_at, email_change_token_new, email_change,
      email_change_sent_at, email_change_token_current, email_change_confirm_status,
      reauthentication_token, reauthentication_sent_at, phone, phone_change,
      phone_change_token, phone_change_sent_at
    ) VALUES (
      v_athlete_id, '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'athlete@tkd.tn', crypt('8901', gen_salt('bf', 10)), now(), now(), now(),
      jsonb_build_object('full_name','Athlète Demo','role','athlete','tkd_code','TKD-0500','is_super_admin',false),
      jsonb_build_object('provider','email','providers',ARRAY['email']::TEXT[]),
      false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null
    ) ON CONFLICT (id) DO NOTHING;
  ELSE
    UPDATE auth.users SET
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_build_object('full_name','Athlète Demo','role','athlete','tkd_code','TKD-0500','is_super_admin',false),
      updated_at = now()
    WHERE id = v_athlete_id;
  END IF;
  INSERT INTO public.user_profiles (id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, updated_at)
  VALUES (v_athlete_id, 'athlete@tkd.tn', 'Athlète Demo', 'TKD-0500', 'athlete'::public.federation_role, true, false, now(), now())
  ON CONFLICT (id) DO UPDATE SET role = 'athlete'::public.federation_role, tkd_code = 'TKD-0500', is_active = true, updated_at = now();

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo account setup error: %', SQLERRM;
END $$;

-- 13. Confirm all demo account emails (ensure no email confirmation barrier)
UPDATE auth.users
SET email_confirmed_at = COALESCE(email_confirmed_at, now())
WHERE email IN (
  'superadmin@tkd.tn',
  'federation@tkd.tn',
  'ligue@tkd.tn',
  'club@tkd.tn',
  'coach@tkd.tn',
  'arbitre@tkd.tn',
  'maitre@tkd.tn',
  'athlete@tkd.tn'
);

-- 14. Ensure all demo profiles are active
UPDATE public.user_profiles
SET is_active = true
WHERE email IN (
  'superadmin@tkd.tn',
  'federation@tkd.tn',
  'ligue@tkd.tn',
  'club@tkd.tn',
  'coach@tkd.tn',
  'arbitre@tkd.tn',
  'maitre@tkd.tn',
  'athlete@tkd.tn'
);
