-- Migration: Add email_verified_at to user_profiles
-- Persists the timestamp when a user confirms their email via OTP

-- 1. Add email_verified_at column to user_profiles (idempotent)
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ DEFAULT NULL;

-- 2. Index for fast lookup of unverified users
CREATE INDEX IF NOT EXISTS idx_user_profiles_email_verified_at
  ON public.user_profiles(email_verified_at);

-- 3. Backfill: mark existing confirmed users as verified
-- (users who signed up before this migration and already confirmed their email)
UPDATE public.user_profiles up
SET email_verified_at = au.email_confirmed_at
FROM auth.users au
WHERE up.id = au.id
  AND au.email_confirmed_at IS NOT NULL
  AND up.email_verified_at IS NULL;
