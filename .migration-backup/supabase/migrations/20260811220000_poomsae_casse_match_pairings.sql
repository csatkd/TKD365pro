-- ─── Poomsae & Cassé Match Pairings ──────────────────────────────────────────
-- Migration: 20260811220000_poomsae_casse_match_pairings.sql
-- Round-robin and knockout pairings for Poomsae (belt/age/type) and Cassé
-- (belt/weight/difficulty) with time slots and tatami assignment.

-- ── poomsae_match_pairings ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.poomsae_match_pairings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  -- Category dimensions
  belt_grade          text NOT NULL DEFAULT '',
  age_category        text NOT NULL DEFAULT '',
  registrant_type     text NOT NULL DEFAULT 'individual' CHECK (registrant_type IN ('individual', 'pair', 'team')),
  gender              text NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  -- Format
  format              text NOT NULL DEFAULT 'round_robin' CHECK (format IN ('round_robin', 'knockout')),
  round_number        integer NOT NULL DEFAULT 1,
  match_number        integer NOT NULL DEFAULT 1,
  -- Participants
  athlete1_name       text NOT NULL DEFAULT '',
  athlete1_license    text DEFAULT '',
  athlete1_club       text DEFAULT '',
  athlete2_name       text NOT NULL DEFAULT '',
  athlete2_license    text DEFAULT '',
  athlete2_club       text DEFAULT '',
  is_bye              boolean NOT NULL DEFAULT false,
  -- Scheduling
  tatami              text NOT NULL DEFAULT 'Tatami 1',
  time_slot           timestamptz DEFAULT NULL,
  duration_minutes    integer NOT NULL DEFAULT 3,
  -- Status & results
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  winner_name         text DEFAULT '',
  score_athlete1      text DEFAULT '',
  score_athlete2      text DEFAULT '',
  notes               text DEFAULT '',
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_poomsae_pairings_competition ON public.poomsae_match_pairings(competition_id);
CREATE INDEX IF NOT EXISTS idx_poomsae_pairings_status      ON public.poomsae_match_pairings(status);
CREATE INDEX IF NOT EXISTS idx_poomsae_pairings_belt        ON public.poomsae_match_pairings(belt_grade);

ALTER TABLE public.poomsae_match_pairings ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
CREATE POLICY "poomsae_pairings_read" ON public.poomsae_match_pairings FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
CREATE POLICY "poomsae_pairings_insert" ON public.poomsae_match_pairings FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
CREATE POLICY "poomsae_pairings_update" ON public.poomsae_match_pairings FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
CREATE POLICY "poomsae_pairings_delete" ON public.poomsae_match_pairings FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- ── casse_match_pairings ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.casse_match_pairings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  -- Category dimensions
  belt_grade          text NOT NULL DEFAULT '',
  weight_category     text NOT NULL DEFAULT '',
  board_difficulty    text NOT NULL DEFAULT 'niveau_1' CHECK (board_difficulty IN ('niveau_1', 'niveau_2', 'niveau_3', 'niveau_4', 'niveau_5')),
  age_category        text NOT NULL DEFAULT '',
  gender              text NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  -- Format
  format              text NOT NULL DEFAULT 'round_robin' CHECK (format IN ('round_robin', 'knockout')),
  round_number        integer NOT NULL DEFAULT 1,
  match_number        integer NOT NULL DEFAULT 1,
  -- Participants
  athlete1_name       text NOT NULL DEFAULT '',
  athlete1_license    text DEFAULT '',
  athlete1_club       text DEFAULT '',
  athlete2_name       text NOT NULL DEFAULT '',
  athlete2_license    text DEFAULT '',
  athlete2_club       text DEFAULT '',
  is_bye              boolean NOT NULL DEFAULT false,
  -- Scheduling
  tatami              text NOT NULL DEFAULT 'Tatami 1',
  time_slot           timestamptz DEFAULT NULL,
  duration_minutes    integer NOT NULL DEFAULT 5,
  -- Status & results
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  winner_name         text DEFAULT '',
  score_athlete1      text DEFAULT '',
  score_athlete2      text DEFAULT '',
  notes               text DEFAULT '',
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_casse_pairings_competition ON public.casse_match_pairings(competition_id);
CREATE INDEX IF NOT EXISTS idx_casse_pairings_status      ON public.casse_match_pairings(status);
CREATE INDEX IF NOT EXISTS idx_casse_pairings_weight      ON public.casse_match_pairings(weight_category);
CREATE INDEX IF NOT EXISTS idx_casse_pairings_difficulty  ON public.casse_match_pairings(board_difficulty);

ALTER TABLE public.casse_match_pairings ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
CREATE POLICY "casse_pairings_read" ON public.casse_match_pairings FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
CREATE POLICY "casse_pairings_insert" ON public.casse_match_pairings FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
CREATE POLICY "casse_pairings_update" ON public.casse_match_pairings FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
CREATE POLICY "casse_pairings_delete" ON public.casse_match_pairings FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- ── updated_at triggers ───────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_poomsae_pairings_updated_at') THEN
    CREATE TRIGGER trg_poomsae_pairings_updated_at
      BEFORE UPDATE ON public.poomsae_match_pairings
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END; $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_casse_pairings_updated_at') THEN
    CREATE TRIGGER trg_casse_pairings_updated_at
      BEFORE UPDATE ON public.casse_match_pairings
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END; $$;

-- ── Realtime ──────────────────────────────────────────────────────────────────
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.poomsae_match_pairings;
EXCEPTION WHEN others THEN NULL; END; $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.casse_match_pairings;
EXCEPTION WHEN others THEN NULL; END; $$;
