-- Migration: Competition Day Attendance Verification
-- Adds attendance_status to registration tables and creates scan log table

-- 1. Add attendance_status to kyorugi_registrations
ALTER TABLE public.kyorugi_registrations
ADD COLUMN IF NOT EXISTS attendance_status TEXT DEFAULT 'absent'
  CHECK (attendance_status = ANY (ARRAY['present'::text, 'absent'::text, 'disqualified'::text]));

ALTER TABLE public.kyorugi_registrations
ADD COLUMN IF NOT EXISTS attendance_checked_at TIMESTAMPTZ;

ALTER TABLE public.kyorugi_registrations
ADD COLUMN IF NOT EXISTS attendance_checked_by UUID;

-- 2. Add attendance_status to poomsae_registrations
ALTER TABLE public.poomsae_registrations
ADD COLUMN IF NOT EXISTS attendance_status TEXT DEFAULT 'absent'
  CHECK (attendance_status = ANY (ARRAY['present'::text, 'absent'::text, 'disqualified'::text]));

ALTER TABLE public.poomsae_registrations
ADD COLUMN IF NOT EXISTS attendance_checked_at TIMESTAMPTZ;

ALTER TABLE public.poomsae_registrations
ADD COLUMN IF NOT EXISTS attendance_checked_by UUID;

-- 3. Create QR scan log table
CREATE TABLE IF NOT EXISTS public.competition_attendance_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL,
  discipline TEXT NOT NULL CHECK (discipline = ANY (ARRAY['kyorugi'::text, 'poomsae'::text])),
  athlete_name TEXT NOT NULL,
  athlete_license TEXT,
  category TEXT,
  attendance_status TEXT NOT NULL DEFAULT 'present'
    CHECK (attendance_status = ANY (ARRAY['present'::text, 'absent'::text, 'disqualified'::text])),
  scanned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  scanned_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  qr_payload TEXT,
  notes TEXT
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_competition_attendance_scans_competition_id
  ON public.competition_attendance_scans(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_attendance_scans_registration_id
  ON public.competition_attendance_scans(registration_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_attendance
  ON public.kyorugi_registrations(competition_id, attendance_status);

CREATE INDEX IF NOT EXISTS idx_poomsae_reg_attendance
  ON public.poomsae_registrations(competition_id, attendance_status);

-- 5. Enable RLS
ALTER TABLE public.competition_attendance_scans ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies
DROP POLICY IF EXISTS "staff_manage_attendance_scans" ON public.competition_attendance_scans;
CREATE POLICY "staff_manage_attendance_scans"
ON public.competition_attendance_scans
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);
