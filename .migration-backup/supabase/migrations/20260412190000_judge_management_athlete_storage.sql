-- Migration: Judge Management + Athlete Profile Storage
-- Timestamp: 20260412190000

-- ─── Storage bucket for athlete certificates ─────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'athlete-certificates',
  'athlete-certificates',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS policies for athlete-certificates bucket
DROP POLICY IF EXISTS "Authenticated users can upload athlete certificates" ON storage.objects;
CREATE POLICY "Authenticated users can upload athlete certificates"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'athlete-certificates');

DROP POLICY IF EXISTS "Authenticated users can view athlete certificates" ON storage.objects;
CREATE POLICY "Authenticated users can view athlete certificates"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'athlete-certificates');

DROP POLICY IF EXISTS "Authenticated users can update athlete certificates" ON storage.objects;
CREATE POLICY "Authenticated users can update athlete certificates"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'athlete-certificates');

DROP POLICY IF EXISTS "Authenticated users can delete athlete certificates" ON storage.objects;
CREATE POLICY "Authenticated users can delete athlete certificates"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'athlete-certificates');

-- ─── Extend athletes table with profile photo and certificate URLs ─────────────
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS profile_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS profile_photo_path TEXT,
  ADD COLUMN IF NOT EXISTS certificate_urls JSONB DEFAULT '[]'::jsonb;

-- ─── Judge assignments table ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.judge_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  match_id UUID REFERENCES public.kyorugi_matches(id) ON DELETE CASCADE,
  judge_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  judge_name TEXT NOT NULL,
  judge_role TEXT NOT NULL DEFAULT 'juge_lateral' CHECK (judge_role IN ('juge_central', 'juge_lateral_1', 'juge_lateral_2', 'juge_poomsae', 'superviseur')),
  tatami_number INTEGER,
  session_label TEXT,
  assignment_status TEXT NOT NULL DEFAULT 'assigned' CHECK (assignment_status IN ('assigned', 'confirmed', 'active', 'completed', 'cancelled')),
  conflict_flag BOOLEAN DEFAULT false,
  conflict_reason TEXT,
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_judge_assignments_competition ON public.judge_assignments(competition_id);
CREATE INDEX IF NOT EXISTS idx_judge_assignments_match ON public.judge_assignments(match_id);
CREATE INDEX IF NOT EXISTS idx_judge_assignments_judge ON public.judge_assignments(judge_id);
CREATE INDEX IF NOT EXISTS idx_judge_assignments_status ON public.judge_assignments(assignment_status);

-- ─── Judge conflicts table ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.judge_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  judge_id UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  judge_name TEXT NOT NULL,
  conflicting_athlete_id UUID REFERENCES public.athletes(id) ON DELETE CASCADE,
  conflicting_athlete_name TEXT NOT NULL,
  conflict_type TEXT NOT NULL DEFAULT 'club' CHECK (conflict_type IN ('club', 'family', 'personal', 'financial', 'other')),
  conflict_description TEXT,
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  is_active BOOLEAN DEFAULT true,
  reported_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  resolved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_judge_conflicts_judge ON public.judge_conflicts(judge_id);
CREATE INDEX IF NOT EXISTS idx_judge_conflicts_athlete ON public.judge_conflicts(conflicting_athlete_id);
CREATE INDEX IF NOT EXISTS idx_judge_conflicts_competition ON public.judge_conflicts(competition_id);
CREATE INDEX IF NOT EXISTS idx_judge_conflicts_active ON public.judge_conflicts(is_active);

-- ─── Live match scores table ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.live_match_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES public.kyorugi_matches(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  judge_assignment_id UUID REFERENCES public.judge_assignments(id) ON DELETE SET NULL,
  judge_name TEXT NOT NULL,
  athlete_red_name TEXT,
  athlete_blue_name TEXT,
  score_red INTEGER DEFAULT 0 CHECK (score_red >= 0),
  score_blue INTEGER DEFAULT 0 CHECK (score_blue >= 0),
  penalties_red INTEGER DEFAULT 0 CHECK (penalties_red >= 0),
  penalties_blue INTEGER DEFAULT 0 CHECK (penalties_blue >= 0),
  round_number INTEGER DEFAULT 1,
  match_status TEXT NOT NULL DEFAULT 'pending' CHECK (match_status IN ('pending', 'in_progress', 'completed', 'disputed')),
  winner TEXT CHECK (winner IN ('red', 'blue', 'draw', NULL)),
  notes TEXT,
  recorded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_live_match_scores_match ON public.live_match_scores(match_id);
CREATE INDEX IF NOT EXISTS idx_live_match_scores_competition ON public.live_match_scores(competition_id);
CREATE INDEX IF NOT EXISTS idx_live_match_scores_status ON public.live_match_scores(match_status);

-- ─── Updated_at trigger function ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_judge_mgmt_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS judge_assignments_updated_at ON public.judge_assignments;
CREATE TRIGGER judge_assignments_updated_at
BEFORE UPDATE ON public.judge_assignments
FOR EACH ROW EXECUTE FUNCTION public.set_judge_mgmt_updated_at();

DROP TRIGGER IF EXISTS judge_conflicts_updated_at ON public.judge_conflicts;
CREATE TRIGGER judge_conflicts_updated_at
BEFORE UPDATE ON public.judge_conflicts
FOR EACH ROW EXECUTE FUNCTION public.set_judge_mgmt_updated_at();

DROP TRIGGER IF EXISTS live_match_scores_updated_at ON public.live_match_scores;
CREATE TRIGGER live_match_scores_updated_at
BEFORE UPDATE ON public.live_match_scores
FOR EACH ROW EXECUTE FUNCTION public.set_judge_mgmt_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.judge_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_match_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "judge_assignments_public_read" ON public.judge_assignments;
CREATE POLICY "judge_assignments_public_read"
ON public.judge_assignments FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "judge_assignments_auth_write" ON public.judge_assignments;
CREATE POLICY "judge_assignments_auth_write"
ON public.judge_assignments FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "judge_conflicts_public_read" ON public.judge_conflicts;
CREATE POLICY "judge_conflicts_public_read"
ON public.judge_conflicts FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "judge_conflicts_auth_write" ON public.judge_conflicts;
CREATE POLICY "judge_conflicts_auth_write"
ON public.judge_conflicts FOR ALL TO authenticated
USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "live_match_scores_public_read" ON public.live_match_scores;
CREATE POLICY "live_match_scores_public_read"
ON public.live_match_scores FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "live_match_scores_auth_write" ON public.live_match_scores;
CREATE POLICY "live_match_scores_auth_write"
ON public.live_match_scores FOR ALL TO authenticated
USING (true) WITH CHECK (true);
