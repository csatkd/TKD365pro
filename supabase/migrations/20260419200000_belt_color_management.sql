-- Migration: Belt Color Management & Grading Period Configuration
-- Timestamp: 20260419200000

-- ─── 1. Belt Colors & Configuration Table ────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.belt_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  belt_id TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'couleur', -- 'couleur' | 'noire'
  display_order INTEGER NOT NULL DEFAULT 0,
  hex_color TEXT NOT NULL DEFAULT '#FFFFFF',
  text_hex TEXT NOT NULL DEFAULT '#1e293b',
  border_hex TEXT NOT NULL DEFAULT '#cbd5e1',
  dan_level INTEGER DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 2. Belt Grading Period Rules Table ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.belt_grading_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_belt_id TEXT NOT NULL,
  to_belt_id TEXT NOT NULL,
  min_months INTEGER NOT NULL DEFAULT 3,
  min_years INTEGER NOT NULL DEFAULT 0,
  min_age INTEGER DEFAULT NULL,
  max_age INTEGER DEFAULT NULL,
  requires_coach_approval BOOLEAN NOT NULL DEFAULT true,
  requires_federation_approval BOOLEAN NOT NULL DEFAULT false,
  min_competitions INTEGER DEFAULT NULL,
  notes TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(from_belt_id, to_belt_id)
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_belt_config_belt_id ON public.belt_config(belt_id);
CREATE INDEX IF NOT EXISTS idx_belt_config_category ON public.belt_config(category);
CREATE INDEX IF NOT EXISTS idx_belt_config_display_order ON public.belt_config(display_order);
CREATE INDEX IF NOT EXISTS idx_belt_grading_rules_from ON public.belt_grading_rules(from_belt_id);
CREATE INDEX IF NOT EXISTS idx_belt_grading_rules_to ON public.belt_grading_rules(to_belt_id);
CREATE INDEX IF NOT EXISTS idx_belt_grading_rules_active ON public.belt_grading_rules(is_active);

-- ─── 4. Enable RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.belt_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.belt_grading_rules ENABLE ROW LEVEL SECURITY;

-- ─── 5. RLS Policies ─────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "belt_config_read_all" ON public.belt_config;
CREATE POLICY "belt_config_read_all"
ON public.belt_config FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "belt_config_write_staff" ON public.belt_config;
CREATE POLICY "belt_config_write_staff"
ON public.belt_config FOR ALL TO authenticated
USING (public.is_federation_staff())
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "belt_grading_rules_read_all" ON public.belt_grading_rules;
CREATE POLICY "belt_grading_rules_read_all"
ON public.belt_grading_rules FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "belt_grading_rules_write_staff" ON public.belt_grading_rules;
CREATE POLICY "belt_grading_rules_write_staff"
ON public.belt_grading_rules FOR ALL TO authenticated
USING (public.is_federation_staff())
WITH CHECK (public.is_federation_staff());

-- ─── 6. Seed Default Belt Config ─────────────────────────────────────────────

INSERT INTO public.belt_config (belt_id, label, category, display_order, hex_color, text_hex, border_hex, dan_level, is_active) VALUES
  ('blanche', 'Blanche',  'couleur', 1,  '#FFFFFF', '#1e3a5f', '#93c5fd', NULL, true),
  ('jaune',   'Jaune',    'couleur', 2,  '#fef9c3', '#854d0e', '#fde047', NULL, true),
  ('orange',  'Orange',   'couleur', 3,  '#fff7ed', '#9a3412', '#fdba74', NULL, true),
  ('verte',   'Verte',    'couleur', 4,  '#f0fdf4', '#166534', '#86efac', NULL, true),
  ('bleue',   'Bleue',    'couleur', 5,  '#eff6ff', '#1d4ed8', '#93c5fd', NULL, true),
  ('rouge',   'Rouge',    'couleur', 6,  '#fef2f2', '#991b1b', '#fca5a5', NULL, true),
  ('1dan',    '1er Dan',  'noire',   7,  '#1e293b', '#f1f5f9', '#0f172a', 1,    true),
  ('2dan',    '2e Dan',   'noire',   8,  '#1e293b', '#f1f5f9', '#0f172a', 2,    true),
  ('3dan',    '3e Dan',   'noire',   9,  '#1e293b', '#f1f5f9', '#0f172a', 3,    true),
  ('4dan',    '4e Dan',   'noire',   10, '#1e293b', '#f1f5f9', '#0f172a', 4,    true),
  ('5dan',    '5e Dan',   'noire',   11, '#0f172a', '#fde047', '#ca8a04', 5,    true),
  ('6dan',    '6e Dan',   'noire',   12, '#0f172a', '#fde047', '#ca8a04', 6,    true)
ON CONFLICT (belt_id) DO NOTHING;

-- ─── 7. Seed Default Grading Period Rules ────────────────────────────────────

INSERT INTO public.belt_grading_rules (from_belt_id, to_belt_id, min_months, min_years, requires_coach_approval, requires_federation_approval, min_competitions, notes, is_active) VALUES
  ('blanche', 'jaune',  3,  0, true,  false, NULL, 'Examen de base — technique fondamentale', true),
  ('jaune',   'orange', 3,  0, true,  false, NULL, 'Taeguek 1 et 2 requis', true),
  ('orange',  'verte',  4,  0, true,  false, NULL, 'Taeguek 3 requis', true),
  ('verte',   'bleue',  4,  0, true,  false, NULL, 'Taeguek 4 requis', true),
  ('bleue',   'rouge',  5,  0, true,  false, NULL, 'Taeguek 5 et 6 requis', true),
  ('rouge',   '1dan',   6,  0, true,  true,  2,    'Passage Dan — validation fédérale obligatoire. Age minimum 15 ans.', true),
  ('1dan',    '2dan',   24, 2, true,  true,  3,    'Minimum 2 ans en 1er Dan', true),
  ('2dan',    '3dan',   36, 3, true,  true,  4,    'Minimum 3 ans en 2e Dan', true),
  ('3dan',    '4dan',   48, 4, true,  true,  5,    'Minimum 4 ans en 3e Dan', true),
  ('4dan',    '5dan',   60, 5, true,  true,  6,    'Minimum 5 ans en 4e Dan', true),
  ('5dan',    '6dan',   72, 6, true,  true,  8,    'Minimum 6 ans en 5e Dan', true)
ON CONFLICT (from_belt_id, to_belt_id) DO NOTHING;
