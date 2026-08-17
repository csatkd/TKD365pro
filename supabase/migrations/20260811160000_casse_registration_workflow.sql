-- ─── Cassé Competition Registration Workflow ─────────────────────────────────
-- Migration: 20260811160000_casse_registration_workflow.sql
-- Extends the Kyorugi/Poomsae model to Cassé: registrations with board difficulty,
-- weight category, registration status, and payment tracking.

-- ── casse_registrations ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.casse_registrations (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_name             text NOT NULL DEFAULT '',
  athlete_name          text NOT NULL DEFAULT '',
  athlete_license       text DEFAULT '',
  athlete_dob           date DEFAULT NULL,
  athlete_gender        text NOT NULL DEFAULT 'H' CHECK (athlete_gender IN ('H', 'F')),
  belt_grade            text DEFAULT '',
  age_category          text DEFAULT '',
  weight_category       text NOT NULL DEFAULT '',
  board_difficulty      text NOT NULL DEFAULT 'niveau_1'
    CHECK (board_difficulty IN ('niveau_1', 'niveau_2', 'niveau_3', 'niveau_4', 'niveau_5')),
  board_count           integer NOT NULL DEFAULT 1 CHECK (board_count >= 1 AND board_count <= 10),
  technique_type        text DEFAULT '',
  coach1_name           text DEFAULT '',
  coach1_license        text DEFAULT '',
  coach2_name           text DEFAULT '',
  coach2_license        text DEFAULT '',
  registration_status   text NOT NULL DEFAULT 'pending'
    CHECK (registration_status IN ('pending', 'approved', 'rejected', 'waitlisted')),
  payment_status        text NOT NULL DEFAULT 'en_attente'
    CHECK (payment_status IN ('en_attente', 'payé', 'exonéré', 'remboursé')),
  notes                 text DEFAULT '',
  submitted_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by           uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at           timestamptz DEFAULT NULL,
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_casse_reg_competition  ON public.casse_registrations(competition_id);
CREATE INDEX IF NOT EXISTS idx_casse_reg_status       ON public.casse_registrations(registration_status);
CREATE INDEX IF NOT EXISTS idx_casse_reg_club         ON public.casse_registrations(club_name);
CREATE INDEX IF NOT EXISTS idx_casse_reg_athlete      ON public.casse_registrations(athlete_name);
CREATE INDEX IF NOT EXISTS idx_casse_reg_difficulty   ON public.casse_registrations(board_difficulty);
CREATE INDEX IF NOT EXISTS idx_casse_reg_weight       ON public.casse_registrations(weight_category);

ALTER TABLE public.casse_registrations ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "casse_reg_read" ON public.casse_registrations
    FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "casse_reg_insert" ON public.casse_registrations
    FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "casse_reg_update" ON public.casse_registrations
    FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

DO $$ BEGIN
  CREATE POLICY "casse_reg_delete" ON public.casse_registrations
    FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END; $$;

-- Enable realtime for live updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.casse_registrations;
