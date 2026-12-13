-- Federation Official Profiles Management
-- Adds availability windows, credentials, qualifications, and contact info
-- for judges and referees before tournament assignments

-- ── 1. Add credential/qualification columns to judge_profiles ────────────────
ALTER TABLE public.judge_profiles
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT,
  ADD COLUMN IF NOT EXISTS years_experience INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS languages TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS availability_notes TEXT,
  ADD COLUMN IF NOT EXISTS overall_availability TEXT NOT NULL DEFAULT 'available'
    CHECK (overall_availability IN ('available', 'unavailable', 'limited', 'on_request'));

-- ── 2. New table: official_availability_windows ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.official_availability_windows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  official_type TEXT NOT NULL DEFAULT 'judge'
    CHECK (official_type IN ('judge', 'referee')),
  judge_profile_id UUID REFERENCES public.judge_profiles(id) ON DELETE CASCADE,
  referee_user_id UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  date_from DATE NOT NULL,
  date_to DATE NOT NULL,
  availability_status TEXT NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'unavailable', 'tentative')),
  disciplines TEXT[] DEFAULT ARRAY['kyorugi']::TEXT[],
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ── 3. Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_official_availability_judge ON public.official_availability_windows(judge_profile_id);
CREATE INDEX IF NOT EXISTS idx_official_availability_referee ON public.official_availability_windows(referee_user_id);
CREATE INDEX IF NOT EXISTS idx_official_availability_competition ON public.official_availability_windows(competition_id);
CREATE INDEX IF NOT EXISTS idx_official_availability_status ON public.official_availability_windows(availability_status);
CREATE INDEX IF NOT EXISTS idx_official_availability_dates ON public.official_availability_windows(date_from, date_to);

-- ── 4. Enable RLS ────────────────────────────────────────────────────────────
ALTER TABLE public.official_availability_windows ENABLE ROW LEVEL SECURITY;

-- ── 5. RLS Policies ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "federation_manage_official_availability" ON public.official_availability_windows;
CREATE POLICY "federation_manage_official_availability"
ON public.official_availability_windows
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ── 6. Updated_at trigger ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_official_availability_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_official_availability_updated_at ON public.official_availability_windows;
CREATE TRIGGER trg_official_availability_updated_at
BEFORE UPDATE ON public.official_availability_windows
FOR EACH ROW EXECUTE FUNCTION public.update_official_availability_updated_at();

-- ── 7. Realtime publication ──────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'official_availability_windows'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.official_availability_windows;
  END IF;
END $$;

-- ── 8. Mock data ─────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_judge_id UUID;
  v_comp_id UUID;
  v_user_id UUID;
BEGIN
  SELECT id INTO v_judge_id FROM public.judge_profiles LIMIT 1;
  SELECT id INTO v_comp_id FROM public.competitions LIMIT 1;
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;

  IF v_judge_id IS NOT NULL AND v_comp_id IS NOT NULL AND v_user_id IS NOT NULL THEN
    -- Update judge profile with extra fields
    UPDATE public.judge_profiles
    SET
      city = COALESCE(city, 'Alger'),
      years_experience = COALESCE(years_experience, 5),
      overall_availability = 'available',
      availability_notes = 'Disponible week-ends et jours feries'
    WHERE id = v_judge_id;

    -- Insert availability windows
    INSERT INTO public.official_availability_windows
      (official_type, judge_profile_id, competition_id, date_from, date_to,
       availability_status, disciplines, notes, created_by)
    VALUES
      ('judge', v_judge_id, v_comp_id, CURRENT_DATE, CURRENT_DATE + 7,
       'available', ARRAY['kyorugi', 'poomsae']::TEXT[], 'Disponible toute la semaine', v_user_id),
      ('judge', v_judge_id, v_comp_id, CURRENT_DATE + 14, CURRENT_DATE + 21,
       'tentative', ARRAY['kyorugi']::TEXT[], 'Sous reserve de confirmation', v_user_id)
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
