-- ── Kyorugi Age & Weight Category Templates ──────────────────────────────────
-- Global reference table for age groups and weight categories (not competition-specific)

CREATE TABLE IF NOT EXISTS public.kyorugi_age_weight_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  age_group     TEXT NOT NULL DEFAULT '',
  gender        TEXT NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  weight_min    NUMERIC NOT NULL DEFAULT 0,
  weight_max    NUMERIC NOT NULL DEFAULT 999,
  age_min       INTEGER DEFAULT NULL,
  age_max       INTEGER DEFAULT NULL,
  description   TEXT DEFAULT '',
  is_official   BOOLEAN DEFAULT false,
  is_active     BOOLEAN DEFAULT true,
  sort_order    INTEGER DEFAULT 0,
  created_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_kyorugi_awt_age_group ON public.kyorugi_age_weight_templates(age_group);
CREATE INDEX IF NOT EXISTS idx_kyorugi_awt_gender ON public.kyorugi_age_weight_templates(gender);
CREATE INDEX IF NOT EXISTS idx_kyorugi_awt_active ON public.kyorugi_age_weight_templates(is_active);

ALTER TABLE public.kyorugi_age_weight_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_kyorugi_awt" ON public.kyorugi_age_weight_templates;
CREATE POLICY "public_read_kyorugi_awt" ON public.kyorugi_age_weight_templates
  FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "auth_write_kyorugi_awt" ON public.kyorugi_age_weight_templates;
CREATE POLICY "auth_write_kyorugi_awt" ON public.kyorugi_age_weight_templates
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── Seed official WT categories ───────────────────────────────────────────────
DO $$
BEGIN
  -- Poussin (U8) — Homme
  INSERT INTO public.kyorugi_age_weight_templates (name, age_group, gender, weight_min, weight_max, age_min, age_max, is_official, sort_order)
  VALUES
    ('Poussin H -20kg',  'Poussin',  'H', 0,   20,  6,  7,  true, 10),
    ('Poussin H -22kg',  'Poussin',  'H', 20,  22,  6,  7,  true, 11),
    ('Poussin H -24kg',  'Poussin',  'H', 22,  24,  6,  7,  true, 12),
    ('Poussin H -26kg',  'Poussin',  'H', 24,  26,  6,  7,  true, 13),
    ('Poussin H +26kg',  'Poussin',  'H', 26,  999, 6,  7,  true, 14),
    -- Poussin — Femme
    ('Poussin F -20kg',  'Poussin',  'F', 0,   20,  6,  7,  true, 20),
    ('Poussin F -22kg',  'Poussin',  'F', 20,  22,  6,  7,  true, 21),
    ('Poussin F -24kg',  'Poussin',  'F', 22,  24,  6,  7,  true, 22),
    ('Poussin F +24kg',  'Poussin',  'F', 24,  999, 6,  7,  true, 23),
    -- Benjamin (U10) — Homme
    ('Benjamin H -24kg', 'Benjamin', 'H', 0,   24,  8,  9,  true, 30),
    ('Benjamin H -26kg', 'Benjamin', 'H', 24,  26,  8,  9,  true, 31),
    ('Benjamin H -28kg', 'Benjamin', 'H', 26,  28,  8,  9,  true, 32),
    ('Benjamin H -30kg', 'Benjamin', 'H', 28,  30,  8,  9,  true, 33),
    ('Benjamin H -33kg', 'Benjamin', 'H', 30,  33,  8,  9,  true, 34),
    ('Benjamin H +33kg', 'Benjamin', 'H', 33,  999, 8,  9,  true, 35),
    -- Benjamin — Femme
    ('Benjamin F -22kg', 'Benjamin', 'F', 0,   22,  8,  9,  true, 40),
    ('Benjamin F -24kg', 'Benjamin', 'F', 22,  24,  8,  9,  true, 41),
    ('Benjamin F -26kg', 'Benjamin', 'F', 24,  26,  8,  9,  true, 42),
    ('Benjamin F -28kg', 'Benjamin', 'F', 26,  28,  8,  9,  true, 43),
    ('Benjamin F +28kg', 'Benjamin', 'F', 28,  999, 8,  9,  true, 44),
    -- Minime (U12) — Homme
    ('Minime H -30kg',   'Minime',   'H', 0,   30,  10, 11, true, 50),
    ('Minime H -33kg',   'Minime',   'H', 30,  33,  10, 11, true, 51),
    ('Minime H -37kg',   'Minime',   'H', 33,  37,  10, 11, true, 52),
    ('Minime H -41kg',   'Minime',   'H', 37,  41,  10, 11, true, 53),
    ('Minime H -45kg',   'Minime',   'H', 41,  45,  10, 11, true, 54),
    ('Minime H +45kg',   'Minime',   'H', 45,  999, 10, 11, true, 55),
    -- Minime — Femme
    ('Minime F -29kg',   'Minime',   'F', 0,   29,  10, 11, true, 60),
    ('Minime F -32kg',   'Minime',   'F', 29,  32,  10, 11, true, 61),
    ('Minime F -35kg',   'Minime',   'F', 32,  35,  10, 11, true, 62),
    ('Minime F -38kg',   'Minime',   'F', 35,  38,  10, 11, true, 63),
    ('Minime F +38kg',   'Minime',   'F', 38,  999, 10, 11, true, 64),
    -- Cadet (U14) — Homme
    ('Cadet H -33kg',    'Cadet',    'H', 0,   33,  12, 13, true, 70),
    ('Cadet H -37kg',    'Cadet',    'H', 33,  37,  12, 13, true, 71),
    ('Cadet H -41kg',    'Cadet',    'H', 37,  41,  12, 13, true, 72),
    ('Cadet H -45kg',    'Cadet',    'H', 41,  45,  12, 13, true, 73),
    ('Cadet H -49kg',    'Cadet',    'H', 45,  49,  12, 13, true, 74),
    ('Cadet H -53kg',    'Cadet',    'H', 49,  53,  12, 13, true, 75),
    ('Cadet H -57kg',    'Cadet',    'H', 53,  57,  12, 13, true, 76),
    ('Cadet H -61kg',    'Cadet',    'H', 57,  61,  12, 13, true, 77),
    ('Cadet H -65kg',    'Cadet',    'H', 61,  65,  12, 13, true, 78),
    ('Cadet H +65kg',    'Cadet',    'H', 65,  999, 12, 13, true, 79),
    -- Cadet — Femme
    ('Cadet F -29kg',    'Cadet',    'F', 0,   29,  12, 13, true, 80),
    ('Cadet F -33kg',    'Cadet',    'F', 29,  33,  12, 13, true, 81),
    ('Cadet F -37kg',    'Cadet',    'F', 33,  37,  12, 13, true, 82),
    ('Cadet F -41kg',    'Cadet',    'F', 37,  41,  12, 13, true, 83),
    ('Cadet F -44kg',    'Cadet',    'F', 41,  44,  12, 13, true, 84),
    ('Cadet F -47kg',    'Cadet',    'F', 44,  47,  12, 13, true, 85),
    ('Cadet F -51kg',    'Cadet',    'F', 47,  51,  12, 13, true, 86),
    ('Cadet F -55kg',    'Cadet',    'F', 51,  55,  12, 13, true, 87),
    ('Cadet F +55kg',    'Cadet',    'F', 55,  999, 12, 13, true, 88),
    -- Junior (U17) — Homme
    ('Junior H -45kg',   'Junior',   'H', 0,   45,  14, 17, true, 90),
    ('Junior H -48kg',   'Junior',   'H', 45,  48,  14, 17, true, 91),
    ('Junior H -51kg',   'Junior',   'H', 48,  51,  14, 17, true, 92),
    ('Junior H -55kg',   'Junior',   'H', 51,  55,  14, 17, true, 93),
    ('Junior H -59kg',   'Junior',   'H', 55,  59,  14, 17, true, 94),
    ('Junior H -63kg',   'Junior',   'H', 59,  63,  14, 17, true, 95),
    ('Junior H -68kg',   'Junior',   'H', 63,  68,  14, 17, true, 96),
    ('Junior H -73kg',   'Junior',   'H', 68,  73,  14, 17, true, 97),
    ('Junior H -78kg',   'Junior',   'H', 73,  78,  14, 17, true, 98),
    ('Junior H +78kg',   'Junior',   'H', 78,  999, 14, 17, true, 99),
    -- Junior — Femme
    ('Junior F -42kg',   'Junior',   'F', 0,   42,  14, 17, true, 100),
    ('Junior F -44kg',   'Junior',   'F', 42,  44,  14, 17, true, 101),
    ('Junior F -46kg',   'Junior',   'F', 44,  46,  14, 17, true, 102),
    ('Junior F -49kg',   'Junior',   'F', 46,  49,  14, 17, true, 103),
    ('Junior F -52kg',   'Junior',   'F', 49,  52,  14, 17, true, 104),
    ('Junior F -55kg',   'Junior',   'F', 52,  55,  14, 17, true, 105),
    ('Junior F -59kg',   'Junior',   'F', 55,  59,  14, 17, true, 106),
    ('Junior F -63kg',   'Junior',   'F', 59,  63,  14, 17, true, 107),
    ('Junior F +63kg',   'Junior',   'F', 63,  999, 14, 17, true, 108),
    -- Senior — Homme (WT Olympic)
    ('Senior H -54kg',   'Senior',   'H', 0,   54,  18, 99, true, 110),
    ('Senior H -58kg',   'Senior',   'H', 54,  58,  18, 99, true, 111),
    ('Senior H -63kg',   'Senior',   'H', 58,  63,  18, 99, true, 112),
    ('Senior H -68kg',   'Senior',   'H', 63,  68,  18, 99, true, 113),
    ('Senior H -74kg',   'Senior',   'H', 68,  74,  18, 99, true, 114),
    ('Senior H -80kg',   'Senior',   'H', 74,  80,  18, 99, true, 115),
    ('Senior H -87kg',   'Senior',   'H', 80,  87,  18, 99, true, 116),
    ('Senior H +87kg',   'Senior',   'H', 87,  999, 18, 99, true, 117),
    -- Senior — Femme (WT Olympic)
    ('Senior F -46kg',   'Senior',   'F', 0,   46,  18, 99, true, 120),
    ('Senior F -49kg',   'Senior',   'F', 46,  49,  18, 99, true, 121),
    ('Senior F -53kg',   'Senior',   'F', 49,  53,  18, 99, true, 122),
    ('Senior F -57kg',   'Senior',   'F', 53,  57,  18, 99, true, 123),
    ('Senior F -62kg',   'Senior',   'F', 57,  62,  18, 99, true, 124),
    ('Senior F -67kg',   'Senior',   'F', 62,  67,  18, 99, true, 125),
    ('Senior F -73kg',   'Senior',   'F', 67,  73,  18, 99, true, 126),
    ('Senior F +73kg',   'Senior',   'F', 73,  999, 18, 99, true, 127),
    -- Vétéran — Homme
    ('Vétéran H -54kg',  'Vétéran',  'H', 0,   54,  30, 99, true, 130),
    ('Vétéran H -63kg',  'Vétéran',  'H', 54,  63,  30, 99, true, 131),
    ('Vétéran H -74kg',  'Vétéran',  'H', 63,  74,  30, 99, true, 132),
    ('Vétéran H -87kg',  'Vétéran',  'H', 74,  87,  30, 99, true, 133),
    ('Vétéran H +87kg',  'Vétéran',  'H', 87,  999, 30, 99, true, 134),
    -- Vétéran — Femme
    ('Vétéran F -49kg',  'Vétéran',  'F', 0,   49,  30, 99, true, 140),
    ('Vétéran F -57kg',  'Vétéran',  'F', 49,  57,  30, 99, true, 141),
    ('Vétéran F -67kg',  'Vétéran',  'F', 57,  67,  30, 99, true, 142),
    ('Vétéran F +67kg',  'Vétéran',  'F', 67,  999, 30, 99, true, 143)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Seed data insertion skipped: %', SQLERRM;
END $$;
