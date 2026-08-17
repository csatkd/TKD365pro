-- ============================================================
-- Migration: Production Readiness Fixes
-- Timestamp: 20260511044500
-- Fixes: email confirmation flow, role permissions, RLS policies
-- ============================================================

-- 1. Ensure user_profiles has all required columns for production
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'fr',
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS birth_year INTEGER,
  ADD COLUMN IF NOT EXISTS role_config JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS notification_preferences JSONB DEFAULT '{
    "email": true,
    "push": true,
    "sms": false,
    "frequency": "realtime",
    "theme": "system",
    "export_defaults": {"default_format": "csv"},
    "email_optin": {
      "marketing_emails": false,
      "competition_announcements": true,
      "event_reminders": true
    }
  }'::jsonb;

-- 2. Ensure handle_new_user trigger creates profile for ALL new signups
--    including those who sign up via email/password (not just OAuth)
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
    v_role := COALESCE(
      NULLIF(TRIM(NEW.raw_user_meta_data->>'role'), ''),
      'athlete'
    )::public.federation_role;
  EXCEPTION WHEN invalid_text_representation THEN
    v_role := 'athlete'::public.federation_role;
  END;

  v_is_super_admin := COALESCE((NEW.raw_user_meta_data->>'is_super_admin')::boolean, false);
  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
    split_part(NEW.email, '@', 1)
  );
  v_tkd_code := NULLIF(TRIM(NEW.raw_user_meta_data->>'tkd_code'), '');

  INSERT INTO public.user_profiles (
    id, email, full_name, avatar_url, role, tkd_code,
    is_active, is_super_admin, language,
    notification_preferences, role_config,
    created_at, updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    v_full_name,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'avatar_url', ''), ''),
    v_role,
    v_tkd_code,
    true,
    v_is_super_admin,
    'fr',
    '{
      "email": true, "push": true, "sms": false,
      "frequency": "realtime", "theme": "system",
      "export_defaults": {"default_format": "csv"},
      "email_optin": {
        "marketing_emails": false,
        "competition_announcements": true,
        "event_reminders": true
      }
    }'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name      = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.user_profiles.full_name),
    role           = COALESCE(EXCLUDED.role, public.user_profiles.role),
    is_super_admin = COALESCE(EXCLUDED.is_super_admin, public.user_profiles.is_super_admin),
    tkd_code       = COALESCE(EXCLUDED.tkd_code, public.user_profiles.tkd_code),
    updated_at     = now();

  RETURN NEW;
END;
$$;

-- Re-attach trigger (idempotent)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Ensure role_permissions table has all 7 roles populated
-- (idempotent — only inserts missing rows using actual boolean columns)
INSERT INTO public.role_permissions (role, can_manage_users, can_manage_events, can_manage_competitions, can_manage_grades, can_manage_athletes, can_manage_clubs, can_manage_formations, can_manage_documents, can_view_reports, can_export_data, can_send_notifications, can_manage_designations, description)
SELECT 'federation'::public.federation_role, true, true, true, true, true, true, true, true, true, true, true, true, 'Accès complet à toutes les fonctionnalités de la plateforme'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'federation'::public.federation_role
);

INSERT INTO public.role_permissions (role, can_manage_users, can_manage_events, can_manage_competitions, can_manage_grades, can_manage_athletes, can_manage_clubs, can_manage_formations, can_manage_documents, can_view_reports, can_export_data, can_send_notifications, can_manage_designations, description)
SELECT 'ligue'::public.federation_role, false, true, true, true, true, false, true, false, true, true, false, true, 'Gestion des événements et compétitions au niveau de la ligue'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'ligue'::public.federation_role
);

INSERT INTO public.role_permissions (role, can_manage_users, can_manage_events, can_manage_competitions, can_manage_grades, can_manage_athletes, can_manage_clubs, can_manage_formations, can_manage_documents, can_view_reports, can_export_data, can_send_notifications, can_manage_designations, description)
SELECT 'club'::public.federation_role, false, true, false, false, true, false, false, false, false, false, false, false, 'Gestion des athlètes et événements du club'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'club'::public.federation_role
);

INSERT INTO public.role_permissions (role, can_manage_users, can_manage_events, can_manage_competitions, can_manage_grades, can_manage_athletes, can_manage_clubs, can_manage_formations, can_manage_documents, can_view_reports, can_export_data, can_send_notifications, can_manage_designations, description)
SELECT 'coach'::public.federation_role, false, false, false, true, true, false, true, false, false, false, false, false, 'Gestion des grades et formations des athlètes'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'coach'::public.federation_role
);

INSERT INTO public.role_permissions (role, can_manage_users, can_manage_events, can_manage_competitions, can_manage_grades, can_manage_athletes, can_manage_clubs, can_manage_formations, can_manage_documents, can_view_reports, can_export_data, can_send_notifications, can_manage_designations, description)
SELECT 'arbitre'::public.federation_role, false, false, true, false, false, false, false, false, false, false, false, true, 'Accès aux compétitions et désignations'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'arbitre'::public.federation_role
);

INSERT INTO public.role_permissions (role, can_manage_users, can_manage_events, can_manage_competitions, can_manage_grades, can_manage_athletes, can_manage_clubs, can_manage_formations, can_manage_documents, can_view_reports, can_export_data, can_send_notifications, can_manage_designations, description)
SELECT 'maitre'::public.federation_role, false, false, false, true, true, false, true, false, false, false, false, false, 'Gestion des grades et formations'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'maitre'::public.federation_role
);

INSERT INTO public.role_permissions (role, can_manage_users, can_manage_events, can_manage_competitions, can_manage_grades, can_manage_athletes, can_manage_clubs, can_manage_formations, can_manage_documents, can_view_reports, can_export_data, can_send_notifications, can_manage_designations, description)
SELECT 'athlete'::public.federation_role, false, false, false, false, false, false, false, false, false, false, false, false, 'Accès en lecture seule au profil et résultats personnels'
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions WHERE role = 'athlete'::public.federation_role
);

-- 4. Ensure RLS is enabled on user_profiles and policies are correct
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Drop and recreate policies cleanly
DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can update all profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Service role bypass" ON public.user_profiles;
DROP POLICY IF EXISTS "Allow profile creation on signup" ON public.user_profiles;

-- Allow users to read their own profile
CREATE POLICY "Users can view own profile"
  ON public.user_profiles FOR SELECT
  USING (auth.uid() = id);

-- Allow users to update their own profile
CREATE POLICY "Users can update own profile"
  ON public.user_profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Allow federation/ligue admins to view all profiles
CREATE POLICY "Admins can view all profiles"
  ON public.user_profiles FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (
          up.is_super_admin = true
          OR up.role IN ('federation', 'ligue')
        )
    )
  );

-- Allow trigger to insert profile on signup (service role)
CREATE POLICY "Allow profile creation on signup"
  ON public.user_profiles FOR INSERT
  WITH CHECK (auth.uid() = id OR auth.role() = 'service_role');

-- 5. Ensure notifications table has RLS
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notifications') THEN
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

-- 6. Grant necessary permissions to authenticated users
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_profiles TO authenticated;
GRANT SELECT ON public.role_permissions TO authenticated;
