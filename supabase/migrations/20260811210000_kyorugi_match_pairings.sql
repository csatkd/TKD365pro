-- ============================================================
-- Kyorugi Match Pairings
-- Round-robin and knockout bracket pairings per weight category
-- with time slots, tatami/venue assignment, and live status
-- ============================================================

-- 1. Match pairings table
CREATE TABLE IF NOT EXISTS public.kyorugi_match_pairings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  weight_category     TEXT NOT NULL,
  age_category        TEXT NOT NULL,
  gender              TEXT NOT NULL CHECK (gender IN ('H', 'F', 'Mixte')),
  format              TEXT NOT NULL CHECK (format IN ('round_robin', 'knockout')),
  round_number        INTEGER NOT NULL DEFAULT 1,
  match_number        INTEGER NOT NULL DEFAULT 1,
  athlete1_name       TEXT NOT NULL,
  athlete1_license    TEXT,
  athlete1_club       TEXT,
  athlete2_name       TEXT,
  athlete2_license    TEXT,
  athlete2_club       TEXT,
  is_bye              BOOLEAN NOT NULL DEFAULT FALSE,
  tatami              TEXT,
  time_slot           TIMESTAMPTZ,
  duration_minutes    INTEGER DEFAULT 3,
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  winner_name         TEXT,
  winner_license      TEXT,
  score_athlete1      TEXT,
  score_athlete2      TEXT,
  notes               TEXT,
  created_by          UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_kyorugi_pairings_competition
  ON public.kyorugi_match_pairings(competition_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_pairings_weight_cat
  ON public.kyorugi_match_pairings(weight_category);

CREATE INDEX IF NOT EXISTS idx_kyorugi_pairings_status
  ON public.kyorugi_match_pairings(status);

CREATE INDEX IF NOT EXISTS idx_kyorugi_pairings_tatami
  ON public.kyorugi_match_pairings(tatami);

-- 3. Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_kyorugi_pairings_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_kyorugi_pairings_updated_at ON public.kyorugi_match_pairings;
CREATE TRIGGER trg_kyorugi_pairings_updated_at
  BEFORE UPDATE ON public.kyorugi_match_pairings
  FOR EACH ROW EXECUTE FUNCTION public.set_kyorugi_pairings_updated_at();

-- 4. RLS
ALTER TABLE public.kyorugi_match_pairings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_kyorugi_pairings" ON public.kyorugi_match_pairings;
CREATE POLICY "staff_manage_kyorugi_pairings"
  ON public.kyorugi_match_pairings
  FOR ALL
  TO authenticated
  USING (public.is_federation_staff() OR public.is_super_admin())
  WITH CHECK (public.is_federation_staff() OR public.is_super_admin());

DROP POLICY IF EXISTS "public_read_kyorugi_pairings" ON public.kyorugi_match_pairings;
CREATE POLICY "public_read_kyorugi_pairings"
  ON public.kyorugi_match_pairings
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- 5. Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.kyorugi_match_pairings;
