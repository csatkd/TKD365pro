-- Migration: User Invitations & Admin User Management
-- Timestamp: 20260407090000

-- 1. Invitation status enum
DROP TYPE IF EXISTS public.invitation_status CASCADE;
CREATE TYPE public.invitation_status AS ENUM ('pending', 'accepted', 'expired', 'revoked');

-- 2. User invitations table
CREATE TABLE IF NOT EXISTS public.user_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  role public.federation_role NOT NULL DEFAULT 'athlete'::public.federation_role,
  invited_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  status public.invitation_status DEFAULT 'pending'::public.invitation_status,
  token TEXT NOT NULL DEFAULT encode(gen_random_bytes(32), 'hex'),
  message TEXT,
  expires_at TIMESTAMPTZ DEFAULT (CURRENT_TIMESTAMP + INTERVAL '7 days'),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_user_invitations_email ON public.user_invitations(email);
CREATE INDEX IF NOT EXISTS idx_user_invitations_status ON public.user_invitations(status);
CREATE INDEX IF NOT EXISTS idx_user_invitations_invited_by ON public.user_invitations(invited_by);
CREATE INDEX IF NOT EXISTS idx_user_invitations_token ON public.user_invitations(token);

-- 4. Add federation_admin column to user_profiles if not exists
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT false;

-- 5. Updated_at trigger for invitations
DROP TRIGGER IF EXISTS on_user_invitations_updated ON public.user_invitations;
CREATE TRIGGER on_user_invitations_updated
  BEFORE UPDATE ON public.user_invitations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 6. Enable RLS
ALTER TABLE public.user_invitations ENABLE ROW LEVEL SECURITY;

-- 7. Helper function: is federation admin (uses auth metadata to avoid recursion)
CREATE OR REPLACE FUNCTION public.is_federation_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (au.raw_user_meta_data->>'role' = 'federation')
  )
$$;

-- 8. RLS Policies for user_invitations
DROP POLICY IF EXISTS "federation_manage_invitations" ON public.user_invitations;
CREATE POLICY "federation_manage_invitations"
ON public.user_invitations
FOR ALL
TO authenticated
USING (public.is_federation_admin())
WITH CHECK (public.is_federation_admin());

DROP POLICY IF EXISTS "invitee_view_own_invitation" ON public.user_invitations;
CREATE POLICY "invitee_view_own_invitation"
ON public.user_invitations
FOR SELECT
TO authenticated
USING (email = (SELECT email FROM auth.users WHERE id = auth.uid()));

-- 9. Additional RLS policy: federation admins can update user_profiles (activate/deactivate)
DROP POLICY IF EXISTS "federation_admin_manage_profiles" ON public.user_profiles;
CREATE POLICY "federation_admin_manage_profiles"
ON public.user_profiles
FOR ALL
TO authenticated
USING (
  id = auth.uid()
  OR public.is_federation_admin()
)
WITH CHECK (
  id = auth.uid()
  OR public.is_federation_admin()
);

-- 10. Mock invitation data removed
-- Invitations are created through the application UI.
