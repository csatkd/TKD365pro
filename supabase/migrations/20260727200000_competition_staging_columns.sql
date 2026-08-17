-- Migration: Add competition staging columns
-- Adds staging_status, tatami_count, bracket_rules, tatami_configs and related columns
-- to the existing competitions table for the federation admin staging workflow

-- Add staging_status column
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS staging_status TEXT DEFAULT 'draft'
  CHECK (staging_status IN ('draft', 'configured', 'staged', 'open', 'locked'));

-- Add tatami_count column
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS tatami_count INTEGER DEFAULT 0;

-- Add bracket_rules JSONB column (stores per-category bracket generation rules)
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS bracket_rules JSONB DEFAULT '[]'::jsonb;

-- Add tatami_configs JSONB column (stores per-tatami configuration)
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS tatami_configs JSONB DEFAULT '[]'::jsonb;

-- Add contact columns if not present
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS contact_email TEXT DEFAULT '';

ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS contact_phone TEXT DEFAULT '';

-- Add requirement flags
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS require_medical_cert BOOLEAN DEFAULT true;

ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS require_licence BOOLEAN DEFAULT true;

ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS require_federal_insurance BOOLEAN DEFAULT true;

-- Add staging notes
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS staging_notes TEXT DEFAULT '';

-- Add level column if not present
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS level TEXT DEFAULT 'National';

-- Add address column if not present
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '';

-- Add organizer column if not present
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS organizer TEXT DEFAULT '';

-- Add is_public column if not present
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT true;

-- Add registration_deadline column if not present
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS registration_deadline TEXT DEFAULT '';

-- Add venue column if not present
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS venue TEXT DEFAULT '';

-- Add city column if not present
ALTER TABLE public.competitions
ADD COLUMN IF NOT EXISTS city TEXT DEFAULT '';

-- Index for staging_status filtering
CREATE INDEX IF NOT EXISTS idx_competitions_staging_status
  ON public.competitions(staging_status);

-- Index for comp_type filtering
CREATE INDEX IF NOT EXISTS idx_competitions_comp_type
  ON public.competitions(comp_type);

-- RLS: Allow federation staff to manage competitions
-- (competitions table already has RLS enabled from previous migrations)

DROP POLICY IF EXISTS "federation_staff_manage_competitions" ON public.competitions;
CREATE POLICY "federation_staff_manage_competitions"
ON public.competitions
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);
