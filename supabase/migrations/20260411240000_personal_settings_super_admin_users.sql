-- Migration: Personal Settings & Super Admin Users
-- Adds language and notification_preferences columns to user_profiles

-- Add language preference column
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'fr';

-- Add notification preferences column (JSONB)
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS notification_preferences JSONB DEFAULT '{
  "email": true,
  "push": true,
  "sms": false,
  "new_event": true,
  "grade_updates": true,
  "competition_results": true,
  "system_alerts": true,
  "weekly_digest": false
}'::jsonb;

-- Index for language queries
CREATE INDEX IF NOT EXISTS idx_user_profiles_language ON public.user_profiles(language);
CREATE INDEX IF NOT EXISTS idx_user_profiles_role_active ON public.user_profiles(role, is_active);
