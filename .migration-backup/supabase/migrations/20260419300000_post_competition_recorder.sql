-- ─── Post-Competition Recorder Migration ─────────────────────────────────────
-- Adds casse_match_results and post_competition_rankings tables
-- Kyorugi uses existing match_scores + match_rounds
-- Poomsae uses existing poomsae_scores
-- Cassé needs a new dedicated table

-- ─── 1. Casse Match Results ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.casse_match_results (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  category            TEXT NOT NULL,
  stage               TEXT NOT NULL DEFAULT 'finale',
  match_number        INTEGER NOT NULL DEFAULT 1,
  athlete_name        TEXT NOT NULL,
  athlete_club        TEXT,
  board_breaks        INTEGER NOT NULL DEFAULT 0,
  technique_score     NUMERIC(5,2) NOT NULL DEFAULT 0,
  difficulty_score    NUMERIC(5,2) NOT NULL DEFAULT 0,
  total_score         NUMERIC(5,2) GENERATED ALWAYS AS (technique_score + difficulty_score) STORED,
  final_rank          INTEGER,
  medal               TEXT CHECK (medal IN ('gold','silver','bronze',NULL)),
  notes               TEXT,
  recorded_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 2. Post-Competition Athlete Rankings ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.post_competition_rankings (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  discipline            TEXT NOT NULL CHECK (discipline IN ('Kyorugi','Poomsae','Casse')),
  category              TEXT NOT NULL,
  athlete_id            UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  athlete_name          TEXT NOT NULL,
  athlete_club          TEXT,
  final_rank            INTEGER NOT NULL,
  medal                 TEXT CHECK (medal IN ('gold','silver','bronze',NULL)),
  total_score           NUMERIC(7,2),
  ranking_points        INTEGER NOT NULL DEFAULT 0,
  previous_ranking      INTEGER,
  new_ranking           INTEGER,
  ranking_delta         INTEGER GENERATED ALWAYS AS (
                          CASE WHEN previous_ranking IS NOT NULL AND new_ranking IS NOT NULL
                               THEN previous_ranking - new_ranking
                               ELSE 0 END
                        ) STORED,
  notes                 TEXT,
  recorded_by           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (competition_id, discipline, category, final_rank)
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_casse_match_results_competition ON public.casse_match_results(competition_id);
CREATE INDEX IF NOT EXISTS idx_casse_match_results_category ON public.casse_match_results(category);
CREATE INDEX IF NOT EXISTS idx_post_competition_rankings_competition ON public.post_competition_rankings(competition_id);
CREATE INDEX IF NOT EXISTS idx_post_competition_rankings_discipline ON public.post_competition_rankings(discipline);
CREATE INDEX IF NOT EXISTS idx_post_competition_rankings_athlete ON public.post_competition_rankings(athlete_id);

-- ─── 4. Updated_at trigger function (reuse if exists) ─────────────────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_casse_match_results_updated_at ON public.casse_match_results;
CREATE TRIGGER set_casse_match_results_updated_at
  BEFORE UPDATE ON public.casse_match_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_post_competition_rankings_updated_at ON public.post_competition_rankings;
CREATE TRIGGER set_post_competition_rankings_updated_at
  BEFORE UPDATE ON public.post_competition_rankings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── 5. Enable RLS ────────────────────────────────────────────────────────────
ALTER TABLE public.casse_match_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_competition_rankings ENABLE ROW LEVEL SECURITY;

-- ─── 6. RLS Policies ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "public_read_casse_match_results" ON public.casse_match_results;
CREATE POLICY "public_read_casse_match_results"
  ON public.casse_match_results FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_manage_casse_match_results" ON public.casse_match_results;
CREATE POLICY "auth_manage_casse_match_results"
  ON public.casse_match_results FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_post_competition_rankings" ON public.post_competition_rankings;
CREATE POLICY "public_read_post_competition_rankings"
  ON public.post_competition_rankings FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_manage_post_competition_rankings" ON public.post_competition_rankings;
CREATE POLICY "auth_manage_post_competition_rankings"
  ON public.post_competition_rankings FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- ─── 7. Mock Data ─────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_comp_id UUID;
  v_user_id UUID;
BEGIN
  SELECT id INTO v_comp_id FROM public.competitions LIMIT 1;
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;

  IF v_comp_id IS NOT NULL THEN
    -- Casse mock results
    INSERT INTO public.casse_match_results
      (competition_id, category, stage, match_number, athlete_name, athlete_club,
       board_breaks, technique_score, difficulty_score, final_rank, medal, recorded_by)
    VALUES
      (v_comp_id, 'Senior Homme', 'finale', 1, 'Karim Benali', 'Club Alger Centre',
       5, 8.50, 7.80, 1, 'gold', v_user_id),
      (v_comp_id, 'Senior Homme', 'finale', 2, 'Yacine Hamdi', 'Club Oran Est',
       4, 8.10, 7.40, 2, 'silver', v_user_id),
      (v_comp_id, 'Senior Femme', 'finale', 1, 'Amira Khelifi', 'Club Constantine',
       4, 8.70, 7.90, 1, 'gold', v_user_id)
    ON CONFLICT DO NOTHING;

    -- Post-competition rankings mock
    INSERT INTO public.post_competition_rankings
      (competition_id, discipline, category, athlete_name, athlete_club,
       final_rank, medal, total_score, ranking_points, previous_ranking, new_ranking, recorded_by)
    VALUES
      (v_comp_id, 'Kyorugi', '-68kg Homme', 'Sofiane Meziane', 'Club Alger Nord',
       1, 'gold', 12.00, 100, 3, 1, v_user_id),
      (v_comp_id, 'Kyorugi', '-68kg Homme', 'Riad Bouazza', 'Club Blida',
       2, 'silver', 8.00, 75, 1, 2, v_user_id),
      (v_comp_id, 'Poomsae', 'Senior Homme', 'Tarek Mansouri', 'Club Annaba',
       1, 'gold', 17.80, 100, 2, 1, v_user_id),
      (v_comp_id, 'Casse', 'Senior Homme', 'Karim Benali', 'Club Alger Centre',
       1, 'gold', 16.30, 100, 4, 1, v_user_id)
    ON CONFLICT DO NOTHING;
  ELSE
    RAISE NOTICE 'No competition found — mock data skipped';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
