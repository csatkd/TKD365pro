-- Migration: Add profile completion fields to user_profiles
-- Adds birth_date, licence_no, and profile_completed_at for mandatory post-verification form

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS birth_date DATE,
  ADD COLUMN IF NOT EXISTS licence_no TEXT,
  ADD COLUMN IF NOT EXISTS profile_completed_at TIMESTAMPTZ;

-- Index for fast lookup of incomplete profiles
CREATE INDEX IF NOT EXISTS idx_user_profiles_profile_completed_at
  ON public.user_profiles (profile_completed_at)
  WHERE profile_completed_at IS NULL;
