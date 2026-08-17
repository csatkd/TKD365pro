-- ─── Staff Bracket Generator Migration ───────────────────────────────────────
-- Adds bracket_generation_sessions table to track staff-generated bracket sessions
-- with auto-seeding, preview, and publish workflow per discipline.

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.bracket_gen_status CASCADE;
CREATE TYPE public.bracket_gen_status AS ENUM ('draft', 'preview', 'published', 'archived');

DROP TYPE IF EXISTS public.bracket_discipline CASCADE;
CREATE TYPE public.bracket_discipline AS ENUM ('kyorugi', 'poomsae', 'casse');

DROP TYPE IF EXISTS public.seeding_method CASCADE;
CREATE TYPE public.seeding_method AS ENUM ('belt_rank', 'category', 'belt_and_category', 'random');

-- ─── Tables ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.bracket_generation_sessions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  discipline          public.bracket_discipline NOT NULL,
  category_name       TEXT NOT NULL DEFAULT '',
  seeding_method      public.seeding_method NOT NULL DEFAULT 'belt_and_category',
  status              public.bracket_gen_status NOT NULL DEFAULT 'draft',
  total_athletes      INTEGER NOT NULL DEFAULT 0,
  total_matchups      INTEGER NOT NULL DEFAULT 0,
  generated_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  published_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  published_at        TIMESTAMPTZ,
  generation_notes    TEXT,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.bracket_athlete_seeds (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id          UUID REFERENCES public.bracket_generation_sessions(id) ON DELETE CASCADE,
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  discipline          public.bracket_discipline NOT NULL,
  category_name       TEXT NOT NULL DEFAULT '',
  athlete_name        TEXT NOT NULL DEFAULT '',
  athlete_club        TEXT NOT NULL DEFAULT '',
  belt_rank           TEXT NOT NULL DEFAULT '',
  belt_rank_order     INTEGER NOT NULL DEFAULT 99,
  weight_category     TEXT,
  age_category        TEXT,
  seed_number         INTEGER NOT NULL DEFAULT 1,
  matchup_slot        INTEGER,
  opponent_seed_id    UUID REFERENCES public.bracket_athlete_seeds(id) ON DELETE SET NULL,
  is_bye              BOOLEAN NOT NULL DEFAULT false,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_bracket_gen_sessions_competition ON public.bracket_generation_sessions(competition_id);
CREATE INDEX IF NOT EXISTS idx_bracket_gen_sessions_discipline ON public.bracket_generation_sessions(discipline);
CREATE INDEX IF NOT EXISTS idx_bracket_gen_sessions_status ON public.bracket_generation_sessions(status);
CREATE INDEX IF NOT EXISTS idx_bracket_athlete_seeds_session ON public.bracket_athlete_seeds(session_id);
CREATE INDEX IF NOT EXISTS idx_bracket_athlete_seeds_competition ON public.bracket_athlete_seeds(competition_id);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_bracket_gen_session_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bracket_gen_session_updated_at ON public.bracket_generation_sessions;
CREATE TRIGGER trg_bracket_gen_session_updated_at
  BEFORE UPDATE ON public.bracket_generation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_bracket_gen_session_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.bracket_generation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_athlete_seeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_bracket_gen_sessions" ON public.bracket_generation_sessions;
CREATE POLICY "staff_manage_bracket_gen_sessions"
  ON public.bracket_generation_sessions
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "staff_manage_bracket_athlete_seeds" ON public.bracket_athlete_seeds;
CREATE POLICY "staff_manage_bracket_athlete_seeds"
  ON public.bracket_athlete_seeds
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── Mock Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_comp_id UUID;
  v_user_id UUID;
  v_session_kyorugi UUID := gen_random_uuid();
  v_session_poomsae UUID := gen_random_uuid();
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'competitions'
  ) THEN
    SELECT id INTO v_comp_id FROM public.competitions LIMIT 1;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO v_user_id FROM public.user_profiles LIMIT 1;
  END IF;

  IF v_comp_id IS NOT NULL THEN
    INSERT INTO public.bracket_generation_sessions
      (id, competition_id, discipline, category_name, seeding_method, status, total_athletes, total_matchups, generated_by)
    VALUES
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'belt_and_category', 'preview', 8, 4, v_user_id),
      (v_session_poomsae, v_comp_id, 'poomsae', 'Juniors Individuels', 'belt_rank', 'draft', 6, 3, v_user_id)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.bracket_athlete_seeds
      (session_id, competition_id, discipline, category_name, athlete_name, athlete_club, belt_rank, belt_rank_order, seed_number, matchup_slot)
    VALUES
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'Karim Benali',    'Club Alger Centre',  'Ceinture Noire 2e Dan', 1, 1, 1),
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'Yacine Meziane',  'Club Oran TKD',      'Ceinture Noire 1er Dan', 2, 2, 1),
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'Sofiane Aït Amar','Club Tizi Ouzou',    'Ceinture Noire 1er Dan', 2, 3, 2),
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'Riad Hamidi',     'Club Constantine',   'Ceinture Brune',        3, 4, 2),
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'Anis Bouzid',     'Club Annaba',        'Ceinture Brune',        3, 5, 3),
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'Mehdi Larbi',     'Club Sétif',         'Ceinture Bleue',        4, 6, 3),
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'Omar Khelifi',    'Club Blida',         'Ceinture Bleue',        4, 7, 4),
      (v_session_kyorugi, v_comp_id, 'kyorugi', 'Seniors -68kg Hommes', 'Bilal Saadi',     'Club Batna',         'Ceinture Rouge',        5, 8, 4)
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
