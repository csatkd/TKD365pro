-- ─── Athlete Registration Portal — Discipline & Category Columns ─────────────
-- Adds discipline, category, weight_class, competition_level to public_registrations
-- Timestamp: 20260419100000

-- ─── Extend public_registrations ─────────────────────────────────────────────

ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS discipline TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS weight_class TEXT,
  ADD COLUMN IF NOT EXISTS competition_level TEXT,
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT;

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_public_registrations_discipline ON public.public_registrations(discipline);
CREATE INDEX IF NOT EXISTS idx_public_registrations_category ON public.public_registrations(category);
