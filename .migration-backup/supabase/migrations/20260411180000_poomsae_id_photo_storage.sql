-- Migration: Poomsae tables + ID photo storage bucket
-- Timestamp: 20260411180000

-- ─── Storage bucket for ID photos ───────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'id-photos',
  'id-photos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS policies for id-photos bucket
DROP POLICY IF EXISTS "Authenticated users can upload id photos" ON storage.objects;
CREATE POLICY "Authenticated users can upload id photos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'id-photos');

DROP POLICY IF EXISTS "Authenticated users can view id photos" ON storage.objects;
CREATE POLICY "Authenticated users can view id photos"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'id-photos');

DROP POLICY IF EXISTS "Authenticated users can update id photos" ON storage.objects;
CREATE POLICY "Authenticated users can update id photos"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'id-photos');

DROP POLICY IF EXISTS "Authenticated users can delete id photos" ON storage.objects;
CREATE POLICY "Authenticated users can delete id photos"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'id-photos');

-- ─── Poomsae competitions table ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.poomsae_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_name TEXT NOT NULL,
  registrant_type TEXT NOT NULL DEFAULT 'individual' CHECK (registrant_type IN ('individual', 'team', 'pair')),
  athlete_name TEXT,
  athlete_license TEXT,
  athlete_dob DATE,
  athlete_gender TEXT DEFAULT 'H',
  belt_grade TEXT,
  age_category TEXT,
  poomsae_pattern TEXT,
  id_photo_url TEXT,
  coach1_name TEXT,
  coach1_license TEXT,
  coach2_name TEXT,
  coach2_license TEXT,
  team_name TEXT,
  team_members JSONB DEFAULT '[]'::jsonb,
  pair_partner_name TEXT,
  pair_partner_license TEXT,
  registration_status TEXT NOT NULL DEFAULT 'pending' CHECK (registration_status IN ('pending', 'approved', 'rejected', 'waitlisted')),
  payment_status TEXT DEFAULT 'en_attente',
  notes TEXT,
  submitted_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_poomsae_registrations_competition ON public.poomsae_registrations(competition_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_registrations_status ON public.poomsae_registrations(registration_status);
CREATE INDEX IF NOT EXISTS idx_poomsae_registrations_submitted_by ON public.poomsae_registrations(submitted_by);

-- ─── Poomsae scores table ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.poomsae_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID REFERENCES public.poomsae_registrations(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  round_number INTEGER DEFAULT 1,
  score_accuracy NUMERIC(5,2) DEFAULT 0,
  score_presentation NUMERIC(5,2) DEFAULT 0,
  score_total NUMERIC(5,2) GENERATED ALWAYS AS (score_accuracy + score_presentation) STORED,
  deductions NUMERIC(5,2) DEFAULT 0,
  final_score NUMERIC(5,2),
  rank_position INTEGER,
  judge_notes TEXT,
  recorded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_poomsae_scores_registration ON public.poomsae_scores(registration_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_scores_competition ON public.poomsae_scores(competition_id);

-- ─── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.poomsae_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "poomsae_registrations_all_authenticated" ON public.poomsae_registrations;
CREATE POLICY "poomsae_registrations_all_authenticated"
ON public.poomsae_registrations FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "poomsae_scores_all_authenticated" ON public.poomsae_scores;
CREATE POLICY "poomsae_scores_all_authenticated"
ON public.poomsae_scores FOR ALL TO authenticated
USING (true) WITH CHECK (true);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_poomsae_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS poomsae_registrations_updated_at ON public.poomsae_registrations;
CREATE TRIGGER poomsae_registrations_updated_at
BEFORE UPDATE ON public.poomsae_registrations
FOR EACH ROW EXECUTE FUNCTION public.set_poomsae_updated_at();
