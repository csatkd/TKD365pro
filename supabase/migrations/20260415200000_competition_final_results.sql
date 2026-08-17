-- ─── Competition Final Results ────────────────────────────────────────────────
-- Stores final standings, medal placements, and ranking updates per category

CREATE TABLE IF NOT EXISTS public.competition_final_results (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id          UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_name           TEXT NOT NULL,
  event_type              TEXT NOT NULL DEFAULT 'Kyorugi',
  athlete_id              UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  athlete_name            TEXT NOT NULL,
  athlete_club            TEXT,
  final_rank              INTEGER NOT NULL,
  medal                   TEXT CHECK (medal IN ('gold', 'silver', 'bronze')),
  total_score             NUMERIC(8,2),
  ranking_points_awarded  INTEGER NOT NULL DEFAULT 0,
  ranking_delta           INTEGER NOT NULL DEFAULT 0,
  previous_rank           INTEGER,
  new_rank                INTEGER,
  notification_sent       BOOLEAN NOT NULL DEFAULT false,
  notes                   TEXT,
  created_by              UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cfr_competition_id ON public.competition_final_results(competition_id);
CREATE INDEX IF NOT EXISTS idx_cfr_athlete_id     ON public.competition_final_results(athlete_id);
CREATE INDEX IF NOT EXISTS idx_cfr_category       ON public.competition_final_results(category_name);
CREATE INDEX IF NOT EXISTS idx_cfr_medal          ON public.competition_final_results(medal) WHERE medal IS NOT NULL;

-- ─── Updated_at trigger ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_cfr_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cfr_updated_at ON public.competition_final_results;
CREATE TRIGGER trg_cfr_updated_at
  BEFORE UPDATE ON public.competition_final_results
  FOR EACH ROW EXECUTE FUNCTION public.set_cfr_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.competition_final_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cfr_public_read" ON public.competition_final_results;
CREATE POLICY "cfr_public_read"
  ON public.competition_final_results
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "cfr_auth_write" ON public.competition_final_results;
CREATE POLICY "cfr_auth_write"
  ON public.competition_final_results
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── Mock data ────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_comp_id UUID;
  v_user_id UUID;
BEGIN
  -- Get an existing competition
  SELECT id INTO v_comp_id FROM public.competitions LIMIT 1;
  SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;

  IF v_comp_id IS NOT NULL THEN
    -- Kyorugi -58kg Hommes
    INSERT INTO public.competition_final_results
      (competition_id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score, ranking_points_awarded, ranking_delta, previous_rank, new_rank, notification_sent)
    VALUES
      (v_comp_id, '-58kg Hommes', 'Kyorugi', 'Karim Benali',    'Club Taekwondo Alger',   1, 'gold',   NULL, 100, 3,  4, 1, false),
      (v_comp_id, '-58kg Hommes', 'Kyorugi', 'Youcef Hamidi',   'Ligue Oran',             2, 'silver', NULL,  75, 1,  3, 2, false),
      (v_comp_id, '-58kg Hommes', 'Kyorugi', 'Mehdi Saidi',     'Club Constantine',       3, 'bronze', NULL,  50, -1, 2, 3, false),
      (v_comp_id, '-58kg Hommes', 'Kyorugi', 'Amine Khelil',    'Club Annaba',            4, NULL,     NULL,  30, -2, 2, 4, false),
      (v_comp_id, '-58kg Hommes', 'Kyorugi', 'Riad Bouzid',     'Club Sétif',             5, NULL,     NULL,  20, 0,  5, 5, false)
    ON CONFLICT (id) DO NOTHING;

    -- Kyorugi -49kg Femmes
    INSERT INTO public.competition_final_results
      (competition_id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score, ranking_points_awarded, ranking_delta, previous_rank, new_rank, notification_sent)
    VALUES
      (v_comp_id, '-49kg Femmes', 'Kyorugi', 'Sara Meziane',    'Club Alger Centre',      1, 'gold',   NULL, 100, 5,  6, 1, false),
      (v_comp_id, '-49kg Femmes', 'Kyorugi', 'Nadia Bensalem',  'Ligue Blida',            2, 'silver', NULL,  75, 2,  4, 2, false),
      (v_comp_id, '-49kg Femmes', 'Kyorugi', 'Amira Touati',    'Club Tizi Ouzou',        3, 'bronze', NULL,  50, -1, 2, 3, false)
    ON CONFLICT (id) DO NOTHING;

    -- Poomsae Individuel Hommes
    INSERT INTO public.competition_final_results
      (competition_id, category_name, event_type, athlete_name, athlete_club, final_rank, medal, total_score, ranking_points_awarded, ranking_delta, previous_rank, new_rank, notification_sent)
    VALUES
      (v_comp_id, 'Individuel Hommes', 'Poomsae', 'Bilal Cherif',    'Club Batna',         1, 'gold',   8.75, 100, 2,  3, 1, false),
      (v_comp_id, 'Individuel Hommes', 'Poomsae', 'Sofiane Aouadi',  'Club Béjaïa',        2, 'silver', 8.60,  75, 1,  3, 2, false),
      (v_comp_id, 'Individuel Hommes', 'Poomsae', 'Nassim Brahim',   'Club Médéa',         3, 'bronze', 8.45,  50, 0,  3, 3, false),
      (v_comp_id, 'Individuel Hommes', 'Poomsae', 'Walid Ferhat',    'Club Chlef',         4, NULL,     8.30,  30, -1, 3, 4, false)
    ON CONFLICT (id) DO NOTHING;
  ELSE
    RAISE NOTICE 'No competition found — skipping mock data for competition_final_results';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
