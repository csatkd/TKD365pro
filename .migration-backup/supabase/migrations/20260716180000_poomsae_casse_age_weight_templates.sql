-- ── Poomsae Age & Weight Category Templates ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.poomsae_age_weight_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  age_group     TEXT NOT NULL DEFAULT '',
  gender        TEXT NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  weight_min    NUMERIC NOT NULL DEFAULT 0,
  weight_max    NUMERIC NOT NULL DEFAULT 999,
  age_min       INTEGER DEFAULT NULL,
  age_max       INTEGER DEFAULT NULL,
  category_type TEXT NOT NULL DEFAULT 'individual' CHECK (category_type IN ('individual', 'pair', 'team', 'freestyle')),
  description   TEXT DEFAULT '',
  is_official   BOOLEAN DEFAULT false,
  is_active     BOOLEAN DEFAULT true,
  sort_order    INTEGER DEFAULT 0,
  created_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_poomsae_awt_age_group ON public.poomsae_age_weight_templates(age_group);
CREATE INDEX IF NOT EXISTS idx_poomsae_awt_gender ON public.poomsae_age_weight_templates(gender);
CREATE INDEX IF NOT EXISTS idx_poomsae_awt_active ON public.poomsae_age_weight_templates(is_active);

ALTER TABLE public.poomsae_age_weight_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_poomsae_awt" ON public.poomsae_age_weight_templates;
CREATE POLICY "public_read_poomsae_awt" ON public.poomsae_age_weight_templates
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_poomsae_awt" ON public.poomsae_age_weight_templates;
CREATE POLICY "auth_write_poomsae_awt" ON public.poomsae_age_weight_templates
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── Cassé (Breaking) Age & Weight Category Templates ─────────────────────────
CREATE TABLE IF NOT EXISTS public.casse_age_weight_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  age_group     TEXT NOT NULL DEFAULT '',
  gender        TEXT NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  weight_min    NUMERIC NOT NULL DEFAULT 0,
  weight_max    NUMERIC NOT NULL DEFAULT 999,
  age_min       INTEGER DEFAULT NULL,
  age_max       INTEGER DEFAULT NULL,
  break_type    TEXT NOT NULL DEFAULT 'power' CHECK (break_type IN ('power', 'speed', 'technical', 'freestyle')),
  description   TEXT DEFAULT '',
  is_official   BOOLEAN DEFAULT false,
  is_active     BOOLEAN DEFAULT true,
  sort_order    INTEGER DEFAULT 0,
  created_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_casse_awt_age_group ON public.casse_age_weight_templates(age_group);
CREATE INDEX IF NOT EXISTS idx_casse_awt_gender ON public.casse_age_weight_templates(gender);
CREATE INDEX IF NOT EXISTS idx_casse_awt_active ON public.casse_age_weight_templates(is_active);

ALTER TABLE public.casse_age_weight_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_casse_awt" ON public.casse_age_weight_templates;
CREATE POLICY "public_read_casse_awt" ON public.casse_age_weight_templates
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_casse_awt" ON public.casse_age_weight_templates;
CREATE POLICY "auth_write_casse_awt" ON public.casse_age_weight_templates
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── Seed Poomsae official WT categories ──────────────────────────────────────
DO $$
BEGIN
  INSERT INTO public.poomsae_age_weight_templates (name, age_group, gender, weight_min, weight_max, age_min, age_max, category_type, is_official, sort_order)
  VALUES
    -- Poussin
    ('Poussin H Individuel',   'Poussin',  'H', 0, 999, 6,  7,  'individual', true, 10),
    ('Poussin F Individuel',   'Poussin',  'F', 0, 999, 6,  7,  'individual', true, 11),
    ('Poussin Mixte Paire',    'Poussin',  'Mixte', 0, 999, 6, 7, 'pair',     true, 12),
    -- Benjamin
    ('Benjamin H Individuel',  'Benjamin', 'H', 0, 999, 8,  9,  'individual', true, 20),
    ('Benjamin F Individuel',  'Benjamin', 'F', 0, 999, 8,  9,  'individual', true, 21),
    ('Benjamin Mixte Paire',   'Benjamin', 'Mixte', 0, 999, 8, 9, 'pair',     true, 22),
    -- Minime
    ('Minime H Individuel',    'Minime',   'H', 0, 999, 10, 11, 'individual', true, 30),
    ('Minime F Individuel',    'Minime',   'F', 0, 999, 10, 11, 'individual', true, 31),
    ('Minime Mixte Paire',     'Minime',   'Mixte', 0, 999, 10, 11, 'pair',   true, 32),
    -- Cadet
    ('Cadet H Individuel',     'Cadet',    'H', 0, 999, 12, 13, 'individual', true, 40),
    ('Cadet F Individuel',     'Cadet',    'F', 0, 999, 12, 13, 'individual', true, 41),
    ('Cadet Mixte Paire',      'Cadet',    'Mixte', 0, 999, 12, 13, 'pair',   true, 42),
    ('Cadet H Équipe',         'Cadet',    'H', 0, 999, 12, 13, 'team',       true, 43),
    ('Cadet F Équipe',         'Cadet',    'F', 0, 999, 12, 13, 'team',       true, 44),
    -- Junior
    ('Junior H Individuel',    'Junior',   'H', 0, 999, 14, 17, 'individual', true, 50),
    ('Junior F Individuel',    'Junior',   'F', 0, 999, 14, 17, 'individual', true, 51),
    ('Junior Mixte Paire',     'Junior',   'Mixte', 0, 999, 14, 17, 'pair',   true, 52),
    ('Junior H Équipe',        'Junior',   'H', 0, 999, 14, 17, 'team',       true, 53),
    ('Junior F Équipe',        'Junior',   'F', 0, 999, 14, 17, 'team',       true, 54),
    -- Senior
    ('Senior H Individuel',    'Senior',   'H', 0, 999, 18, 99, 'individual', true, 60),
    ('Senior F Individuel',    'Senior',   'F', 0, 999, 18, 99, 'individual', true, 61),
    ('Senior Mixte Paire',     'Senior',   'Mixte', 0, 999, 18, 99, 'pair',   true, 62),
    ('Senior H Équipe',        'Senior',   'H', 0, 999, 18, 99, 'team',       true, 63),
    ('Senior F Équipe',        'Senior',   'F', 0, 999, 18, 99, 'team',       true, 64),
    ('Senior H Freestyle',     'Senior',   'H', 0, 999, 18, 99, 'freestyle',  true, 65),
    ('Senior F Freestyle',     'Senior',   'F', 0, 999, 18, 99, 'freestyle',  true, 66),
    -- Vétéran
    ('Vétéran H Individuel',   'Vétéran',  'H', 0, 999, 30, 99, 'individual', true, 70),
    ('Vétéran F Individuel',   'Vétéran',  'F', 0, 999, 30, 99, 'individual', true, 71),
    ('Vétéran Mixte Paire',    'Vétéran',  'Mixte', 0, 999, 30, 99, 'pair',   true, 72)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Poomsae seed skipped: %', SQLERRM;
END $$;

-- ── Seed Cassé official categories ───────────────────────────────────────────
DO $$
BEGIN
  INSERT INTO public.casse_age_weight_templates (name, age_group, gender, weight_min, weight_max, age_min, age_max, break_type, is_official, sort_order)
  VALUES
    -- Minime
    ('Minime H Puissance',     'Minime',   'H', 0, 999, 10, 11, 'power',     true, 10),
    ('Minime F Puissance',     'Minime',   'F', 0, 999, 10, 11, 'power',     true, 11),
    ('Minime H Vitesse',       'Minime',   'H', 0, 999, 10, 11, 'speed',     true, 12),
    ('Minime F Vitesse',       'Minime',   'F', 0, 999, 10, 11, 'speed',     true, 13),
    -- Cadet
    ('Cadet H Puissance',      'Cadet',    'H', 0, 999, 12, 13, 'power',     true, 20),
    ('Cadet F Puissance',      'Cadet',    'F', 0, 999, 12, 13, 'power',     true, 21),
    ('Cadet H Vitesse',        'Cadet',    'H', 0, 999, 12, 13, 'speed',     true, 22),
    ('Cadet F Vitesse',        'Cadet',    'F', 0, 999, 12, 13, 'speed',     true, 23),
    ('Cadet H Technique',      'Cadet',    'H', 0, 999, 12, 13, 'technical', true, 24),
    ('Cadet F Technique',      'Cadet',    'F', 0, 999, 12, 13, 'technical', true, 25),
    -- Junior
    ('Junior H Puissance',     'Junior',   'H', 0, 999, 14, 17, 'power',     true, 30),
    ('Junior F Puissance',     'Junior',   'F', 0, 999, 14, 17, 'power',     true, 31),
    ('Junior H Vitesse',       'Junior',   'H', 0, 999, 14, 17, 'speed',     true, 32),
    ('Junior F Vitesse',       'Junior',   'F', 0, 999, 14, 17, 'speed',     true, 33),
    ('Junior H Technique',     'Junior',   'H', 0, 999, 14, 17, 'technical', true, 34),
    ('Junior F Technique',     'Junior',   'F', 0, 999, 14, 17, 'technical', true, 35),
    ('Junior H Freestyle',     'Junior',   'H', 0, 999, 14, 17, 'freestyle', true, 36),
    ('Junior F Freestyle',     'Junior',   'F', 0, 999, 14, 17, 'freestyle', true, 37),
    -- Senior
    ('Senior H Puissance',     'Senior',   'H', 0, 999, 18, 99, 'power',     true, 40),
    ('Senior F Puissance',     'Senior',   'F', 0, 999, 18, 99, 'power',     true, 41),
    ('Senior H Vitesse',       'Senior',   'H', 0, 999, 18, 99, 'speed',     true, 42),
    ('Senior F Vitesse',       'Senior',   'F', 0, 999, 18, 99, 'speed',     true, 43),
    ('Senior H Technique',     'Senior',   'H', 0, 999, 18, 99, 'technical', true, 44),
    ('Senior F Technique',     'Senior',   'F', 0, 999, 18, 99, 'technical', true, 45),
    ('Senior H Freestyle',     'Senior',   'H', 0, 999, 18, 99, 'freestyle', true, 46),
    ('Senior F Freestyle',     'Senior',   'F', 0, 999, 18, 99, 'freestyle', true, 47),
    -- Vétéran
    ('Vétéran H Puissance',    'Vétéran',  'H', 0, 999, 30, 99, 'power',     true, 50),
    ('Vétéran F Puissance',    'Vétéran',  'F', 0, 999, 30, 99, 'power',     true, 51),
    ('Vétéran H Vitesse',      'Vétéran',  'H', 0, 999, 30, 99, 'speed',     true, 52),
    ('Vétéran F Vitesse',      'Vétéran',  'F', 0, 999, 30, 99, 'speed',     true, 53)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Cassé seed skipped: %', SQLERRM;
END $$;
