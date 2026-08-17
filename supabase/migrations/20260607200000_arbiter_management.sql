-- ─── Arbiter Management Migration ────────────────────────────────────────────
-- Tables: arbiters, arbiter_assignments, arbiter_evaluations

-- ─── ENUM Types ───────────────────────────────────────────────────────────────

DO $$ BEGIN
  CREATE TYPE arbiter_availability_status AS ENUM ('disponible', 'indisponible', 'sous_reserve');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE arbiter_assignment_status AS ENUM ('en_attente', 'confirmé', 'refusé', 'terminé');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE arbiter_competition_type AS ENUM ('kyorugi', 'poomsae', 'mixte', 'stage', 'examen');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE arbiter_eval_decision AS ENUM ('excellent', 'satisfaisant', 'insuffisant');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ─── Table: arbiters ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.arbiters (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name            TEXT NOT NULL,
  email                TEXT,
  phone                TEXT,
  license_no           TEXT,
  certification_level  TEXT,
  club_name            TEXT,
  specialties          TEXT[] DEFAULT '{}',
  availability_status  arbiter_availability_status NOT NULL DEFAULT 'disponible',
  notes                TEXT,
  created_by           UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Table: arbiter_assignments ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.arbiter_assignments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  arbiter_id        UUID NOT NULL REFERENCES public.arbiters(id) ON DELETE CASCADE,
  competition_name  TEXT NOT NULL,
  competition_type  arbiter_competition_type NOT NULL DEFAULT 'kyorugi',
  competition_date  DATE NOT NULL,
  location          TEXT,
  role              TEXT,
  status            arbiter_assignment_status NOT NULL DEFAULT 'en_attente',
  notes             TEXT,
  assigned_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Table: arbiter_evaluations ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.arbiter_evaluations (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  arbiter_id           UUID NOT NULL REFERENCES public.arbiters(id) ON DELETE CASCADE,
  assignment_id        UUID REFERENCES public.arbiter_assignments(id) ON DELETE SET NULL,
  competition_name     TEXT NOT NULL,
  competition_date     DATE NOT NULL,
  evaluator_name       TEXT,
  technical_score      SMALLINT NOT NULL DEFAULT 7 CHECK (technical_score BETWEEN 0 AND 10),
  impartiality_score   SMALLINT NOT NULL DEFAULT 7 CHECK (impartiality_score BETWEEN 0 AND 10),
  communication_score  SMALLINT NOT NULL DEFAULT 7 CHECK (communication_score BETWEEN 0 AND 10),
  overall_score        SMALLINT NOT NULL DEFAULT 7 CHECK (overall_score BETWEEN 0 AND 10),
  decision             arbiter_eval_decision NOT NULL DEFAULT 'satisfaisant',
  comments             TEXT,
  evaluated_by         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_arbiters_availability ON public.arbiters(availability_status);
CREATE INDEX IF NOT EXISTS idx_arbiter_assignments_arbiter ON public.arbiter_assignments(arbiter_id);
CREATE INDEX IF NOT EXISTS idx_arbiter_assignments_date ON public.arbiter_assignments(competition_date);
CREATE INDEX IF NOT EXISTS idx_arbiter_assignments_type ON public.arbiter_assignments(competition_type);
CREATE INDEX IF NOT EXISTS idx_arbiter_evaluations_arbiter ON public.arbiter_evaluations(arbiter_id);

-- ─── updated_at Triggers ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_updated_at_arbiters()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_arbiters_updated_at ON public.arbiters;
CREATE TRIGGER trg_arbiters_updated_at
  BEFORE UPDATE ON public.arbiters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_arbiters();

CREATE OR REPLACE FUNCTION public.set_updated_at_arbiter_assignments()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_arbiter_assignments_updated_at ON public.arbiter_assignments;
CREATE TRIGGER trg_arbiter_assignments_updated_at
  BEFORE UPDATE ON public.arbiter_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_arbiter_assignments();

CREATE OR REPLACE FUNCTION public.set_updated_at_arbiter_evaluations()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_arbiter_evaluations_updated_at ON public.arbiter_evaluations;
CREATE TRIGGER trg_arbiter_evaluations_updated_at
  BEFORE UPDATE ON public.arbiter_evaluations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_arbiter_evaluations();

-- ─── RLS Policies ─────────────────────────────────────────────────────────────

ALTER TABLE public.arbiters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arbiter_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arbiter_evaluations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "arbiters_authenticated_all" ON public.arbiters;
CREATE POLICY "arbiters_authenticated_all" ON public.arbiters
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "arbiter_assignments_authenticated_all" ON public.arbiter_assignments;
CREATE POLICY "arbiter_assignments_authenticated_all" ON public.arbiter_assignments
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "arbiter_evaluations_authenticated_all" ON public.arbiter_evaluations;
CREATE POLICY "arbiter_evaluations_authenticated_all" ON public.arbiter_evaluations
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Demo Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  arb1 UUID := gen_random_uuid();
  arb2 UUID := gen_random_uuid();
  arb3 UUID := gen_random_uuid();
  arb4 UUID := gen_random_uuid();
  asgn1 UUID := gen_random_uuid();
  asgn2 UUID := gen_random_uuid();
  asgn3 UUID := gen_random_uuid();
BEGIN
  -- Arbiters
  INSERT INTO public.arbiters (id, full_name, email, phone, license_no, certification_level, club_name, availability_status, notes)
  VALUES
    (arb1, 'Karim Benali',    'k.benali@tkd365.fr',    '+33 6 11 22 33 44', 'ARB-2024-001', 'National A',        'Club TKD Paris',      'disponible',   'Spécialiste Kyorugi, disponible week-ends'),
    (arb2, 'Sophie Marchand', 's.marchand@tkd365.fr',  '+33 6 55 66 77 88', 'ARB-2024-002', 'International',     'TKD Lyon Centre',     'disponible',   'Arbitre internationale, Poomsae & Kyorugi'),
    (arb3, 'Youssef Tahir',   'y.tahir@tkd365.fr',     '+33 6 99 00 11 22', 'ARB-2024-003', 'Régional B',        'Club Bordeaux TKD',   'sous_reserve', 'Disponible sauf juillet-août'),
    (arb4, 'Marie Dupont',    'm.dupont@tkd365.fr',    '+33 6 33 44 55 66', 'ARB-2024-004', 'National B',        'TKD Marseille',       'indisponible', 'Congé maternité jusqu''en septembre 2026');

  -- Assignments
  INSERT INTO public.arbiter_assignments (id, arbiter_id, competition_name, competition_type, competition_date, location, role, status)
  VALUES
    (asgn1, arb1, 'Championnat Régional Kyorugi Île-de-France', 'kyorugi', '2026-07-12', 'Paris — Salle Charenton',  'Arbitre central',   'confirmé'),
    (asgn2, arb2, 'Open National Poomsae 2026',                 'poomsae', '2026-08-03', 'Lyon — Palais des Sports', 'Juge principal',    'en_attente'),
    (asgn3, arb3, 'Tournoi Mixte Bordeaux',                     'mixte',   '2026-09-20', 'Bordeaux — Gymnase Mériadeck', 'Arbitre central', 'en_attente');

  -- Evaluations
  INSERT INTO public.arbiter_evaluations (arbiter_id, assignment_id, competition_name, competition_date, evaluator_name, technical_score, impartiality_score, communication_score, overall_score, decision, comments)
  VALUES
    (arb1, asgn1, 'Championnat Régional Kyorugi Île-de-France', '2026-07-12', 'Directeur Technique Fédéral', 9, 8, 9, 9, 'excellent',    'Excellente maîtrise des règles, décisions rapides et précises.'),
    (arb2, NULL,  'Coupe de France Poomsae 2025',               '2025-11-15', 'Responsable Arbitrage',       8, 9, 7, 8, 'satisfaisant', 'Bonne impartialité, communication à améliorer en fin de journée.'),
    (arb3, NULL,  'Tournoi Régional Cadets 2025',               '2025-10-05', 'Directeur Technique Régional',6, 6, 5, 6, 'insuffisant',  'Hésitations sur les règles de combat, formation complémentaire recommandée.');
END $$;
