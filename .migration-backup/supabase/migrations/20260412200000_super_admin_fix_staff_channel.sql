-- ============================================================
-- Migration: Super Admin Login Fix + Staff Channel
-- Timestamp: 20260412200000
-- ============================================================

-- ─── 1. Fix super admin auth.users password ──────────────────────────────────
-- Reset the super admin password so signInWithPassword works correctly
DO $$
DECLARE
  sa_id UUID;
  sa_email TEXT := 'superadmin@tkd.tn';
BEGIN
  -- Get existing super admin ID from user_profiles
  SELECT id INTO sa_id
  FROM public.user_profiles
  WHERE tkd_code = 'TKD-0001'
  LIMIT 1;

  IF sa_id IS NOT NULL THEN
    -- Update auth.users password to plain bcrypt-compatible hash
    UPDATE auth.users
    SET
      encrypted_password = crypt('1234', gen_salt('bf', 10)),
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      updated_at = now(),
      raw_user_meta_data = jsonb_build_object(
        'full_name', 'Super Administrateur',
        'role', 'federation',
        'tkd_code', 'TKD-0001',
        'is_super_admin', true
      )
    WHERE id = sa_id;

    -- Ensure user_profiles is also correct
    UPDATE public.user_profiles
    SET
      is_super_admin = true,
      is_active = true,
      pin_hash = crypt('1234', gen_salt('bf', 10)),
      full_name = 'Super Administrateur',
      updated_at = now()
    WHERE id = sa_id;

    RAISE NOTICE 'Super admin password reset for id: %', sa_id;
  ELSE
    -- Super admin does not exist — create fresh
    DECLARE
      new_sa_id UUID := gen_random_uuid();
    BEGIN
      INSERT INTO auth.users (
        id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
        created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
        is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
        recovery_token, recovery_sent_at, email_change_token_new, email_change,
        email_change_sent_at, email_change_token_current, email_change_confirm_status,
        reauthentication_token, reauthentication_sent_at, phone, phone_change,
        phone_change_token, phone_change_sent_at
      ) VALUES (
        new_sa_id,
        '00000000-0000-0000-0000-000000000000',
        'authenticated',
        'authenticated',
        sa_email,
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
      ON CONFLICT (email) DO UPDATE SET
        encrypted_password = crypt('1234', gen_salt('bf', 10)),
        email_confirmed_at = COALESCE(auth.users.email_confirmed_at, now()),
        updated_at = now();

      INSERT INTO public.user_profiles (
        id, email, full_name, tkd_code, role, is_active, is_super_admin, pin_hash,
        created_at, updated_at
      ) VALUES (
        new_sa_id,
        sa_email,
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
        tkd_code = 'TKD-0001',
        pin_hash = crypt('1234', gen_salt('bf', 10)),
        is_active = true,
        full_name = 'Super Administrateur',
        updated_at = now();

      RAISE NOTICE 'Super admin created fresh with id: %', new_sa_id;
    END;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Super admin fix error: %', SQLERRM;
END $$;

-- ─── 2. Staff Channel tables ─────────────────────────────────────────────────

-- Channel type enum
DROP TYPE IF EXISTS public.staff_channel_type CASCADE;
CREATE TYPE public.staff_channel_type AS ENUM (
  'judge_assignments',
  'disputes',
  'event_operations',
  'general'
);

-- Staff channels table
CREATE TABLE IF NOT EXISTS public.staff_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  channel_type public.staff_channel_type DEFAULT 'general'::public.staff_channel_type,
  allowed_roles TEXT[] NOT NULL DEFAULT ARRAY['federation', 'ligue', 'maitre']::TEXT[],
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  pinned_message_id UUID,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Staff channel messages
CREATE TABLE IF NOT EXISTS public.staff_channel_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.staff_channels(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'system', 'alert', 'resolution')),
  metadata JSONB DEFAULT '{}'::jsonb,
  is_edited BOOLEAN NOT NULL DEFAULT false,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Staff channel members (who has joined/is subscribed)
CREATE TABLE IF NOT EXISTS public.staff_channel_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.staff_channels(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  last_read_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  joined_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(channel_id, user_id)
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_staff_channels_type ON public.staff_channels(channel_type);
CREATE INDEX IF NOT EXISTS idx_staff_channels_active ON public.staff_channels(is_active);
CREATE INDEX IF NOT EXISTS idx_staff_channel_messages_channel_id ON public.staff_channel_messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_staff_channel_messages_sender_id ON public.staff_channel_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_staff_channel_messages_created_at ON public.staff_channel_messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_channel_members_channel_id ON public.staff_channel_members(channel_id);
CREATE INDEX IF NOT EXISTS idx_staff_channel_members_user_id ON public.staff_channel_members(user_id);

-- ─── 4. Helper function: check staff channel access ──────────────────────────
CREATE OR REPLACE FUNCTION public.can_access_staff_channel(channel_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
SELECT EXISTS (
  SELECT 1
  FROM public.staff_channels sc
  JOIN public.user_profiles up ON up.id = auth.uid()
  WHERE sc.id = channel_uuid
    AND sc.is_active = true
    AND (
      up.is_super_admin = true
      OR up.role::TEXT = ANY(sc.allowed_roles)
    )
)
$$;

-- ─── 5. Updated_at trigger ────────────────────────────────────────────────────
DROP TRIGGER IF EXISTS on_staff_channels_updated ON public.staff_channels;
CREATE TRIGGER on_staff_channels_updated
  BEFORE UPDATE ON public.staff_channels
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS on_staff_channel_messages_updated ON public.staff_channel_messages;
CREATE TRIGGER on_staff_channel_messages_updated
  BEFORE UPDATE ON public.staff_channel_messages
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ─── 6. Enable RLS ────────────────────────────────────────────────────────────
ALTER TABLE public.staff_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_channel_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_channel_members ENABLE ROW LEVEL SECURITY;

-- ─── 7. RLS Policies ─────────────────────────────────────────────────────────

-- staff_channels
DROP POLICY IF EXISTS "staff_can_view_channels" ON public.staff_channels;
CREATE POLICY "staff_can_view_channels"
ON public.staff_channels
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND (
        up.is_super_admin = true
        OR up.role::TEXT = ANY(allowed_roles)
      )
  )
);

DROP POLICY IF EXISTS "super_admin_manage_channels" ON public.staff_channels;
CREATE POLICY "super_admin_manage_channels"
ON public.staff_channels
FOR ALL
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- staff_channel_messages
DROP POLICY IF EXISTS "staff_can_view_channel_messages" ON public.staff_channel_messages;
CREATE POLICY "staff_can_view_channel_messages"
ON public.staff_channel_messages
FOR SELECT
TO authenticated
USING (public.can_access_staff_channel(channel_id));

DROP POLICY IF EXISTS "staff_can_send_channel_messages" ON public.staff_channel_messages;
CREATE POLICY "staff_can_send_channel_messages"
ON public.staff_channel_messages
FOR INSERT
TO authenticated
WITH CHECK (
  sender_id = auth.uid()
  AND public.can_access_staff_channel(channel_id)
);

DROP POLICY IF EXISTS "sender_can_edit_own_message" ON public.staff_channel_messages;
CREATE POLICY "sender_can_edit_own_message"
ON public.staff_channel_messages
FOR UPDATE
TO authenticated
USING (sender_id = auth.uid())
WITH CHECK (sender_id = auth.uid());

-- staff_channel_members
DROP POLICY IF EXISTS "staff_can_view_channel_members" ON public.staff_channel_members;
CREATE POLICY "staff_can_view_channel_members"
ON public.staff_channel_members
FOR SELECT
TO authenticated
USING (public.can_access_staff_channel(channel_id));

DROP POLICY IF EXISTS "staff_can_join_channel" ON public.staff_channel_members;
CREATE POLICY "staff_can_join_channel"
ON public.staff_channel_members
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND public.can_access_staff_channel(channel_id)
);

DROP POLICY IF EXISTS "staff_can_update_own_membership" ON public.staff_channel_members;
CREATE POLICY "staff_can_update_own_membership"
ON public.staff_channel_members
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- ─── 8. Seed default staff channels ──────────────────────────────────────────
DO $$
DECLARE
  sa_id UUID;
BEGIN
  SELECT id INTO sa_id FROM public.user_profiles WHERE tkd_code = 'TKD-0001' LIMIT 1;

  INSERT INTO public.staff_channels (id, name, description, channel_type, allowed_roles, created_by)
  VALUES
    (
      gen_random_uuid(),
      'Désignations Juges',
      'Coordination des affectations de juges aux matchs et sessions',
      'judge_assignments'::public.staff_channel_type,
      ARRAY['federation', 'ligue', 'maitre']::TEXT[],
      sa_id
    ),
    (
      gen_random_uuid(),
      'Protestations & Litiges',
      'Gestion des protestations, litiges et décisions arbitrales',
      'disputes'::public.staff_channel_type,
      ARRAY['federation', 'ligue', 'maitre']::TEXT[],
      sa_id
    ),
    (
      gen_random_uuid(),
      'Opérations Événement',
      'Coordination logistique et opérationnelle des événements en cours',
      'event_operations'::public.staff_channel_type,
      ARRAY['federation', 'ligue', 'maitre']::TEXT[],
      sa_id
    ),
    (
      gen_random_uuid(),
      'Canal Général Staff',
      'Canal de communication général pour tout le staff fédéral',
      'general'::public.staff_channel_type,
      ARRAY['federation', 'ligue', 'maitre']::TEXT[],
      sa_id
    )
  ON CONFLICT DO NOTHING;

  RAISE NOTICE 'Staff channels seeded successfully';
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Staff channel seed error: %', SQLERRM;
END $$;
