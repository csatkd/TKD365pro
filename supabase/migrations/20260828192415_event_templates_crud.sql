-- ─── Event Templates CRUD ────────────────────────────────────────────────────
-- Reusable competition templates with discipline presets, tatami counts, and deadline configs

CREATE TABLE IF NOT EXISTS public.event_templates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  discipline        TEXT NOT NULL DEFAULT 'kyorugi',
  description       TEXT,
  category_count    INTEGER NOT NULL DEFAULT 8,
  tatami_count      INTEGER NOT NULL DEFAULT 4,
  is_default        BOOLEAN NOT NULL DEFAULT false,
  -- Deadline configurations (in days before competition start)
  registration_deadline_days  INTEGER DEFAULT 14,
  late_registration_days      INTEGER DEFAULT 7,
  weigh_in_deadline_days      INTEGER DEFAULT 1,
  -- Extra config stored as JSONB
  config            JSONB DEFAULT '{}'::jsonb,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT now(),
  updated_at        TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_templates_discipline ON public.event_templates(discipline);
CREATE INDEX IF NOT EXISTS idx_event_templates_is_default ON public.event_templates(is_default);
CREATE INDEX IF NOT EXISTS idx_event_templates_created_by ON public.event_templates(created_by);

-- ─── Updated_at trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_event_templates_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_event_templates_updated_at ON public.event_templates;
CREATE TRIGGER trg_event_templates_updated_at
  BEFORE UPDATE ON public.event_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_event_templates_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.event_templates ENABLE ROW LEVEL SECURITY;

-- Public read (templates are federation-wide resources)
DROP POLICY IF EXISTS "event_templates_public_read" ON public.event_templates;
CREATE POLICY "event_templates_public_read"
  ON public.event_templates FOR SELECT
  TO authenticated
  USING (true);

-- Only federation staff / super admins can insert/update/delete
-- We use auth metadata to avoid recursion on user_profiles
DROP POLICY IF EXISTS "event_templates_admin_write" ON public.event_templates;
CREATE POLICY "event_templates_admin_write"
  ON public.event_templates FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (up.is_super_admin = true OR up.role = 'federation')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (up.is_super_admin = true OR up.role = 'federation')
    )
  );

-- ─── Sample data ──────────────────────────────────────────────────────────────

DO $$
DECLARE
  fed_user_id UUID;
BEGIN
  -- Try to find a federation staff user
  SELECT id INTO fed_user_id
  FROM public.user_profiles
  WHERE role = 'federation' OR is_super_admin = true
  LIMIT 1;

  INSERT INTO public.event_templates
    (id, name, discipline, description, category_count, tatami_count, is_default,
     registration_deadline_days, late_registration_days, weigh_in_deadline_days, created_by)
  VALUES
    (gen_random_uuid(), 'Championnat National Standard', 'kyorugi',
     'Modèle officiel pour les championnats nationaux Kyorugi avec toutes les catégories de poids',
     12, 6, true, 21, 7, 1, fed_user_id),
    (gen_random_uuid(), 'Open Régional Poomsae', 'poomsae',
     'Modèle standard pour les compétitions régionales Poomsae — individuel et par équipe',
     8, 4, true, 14, 5, 1, fed_user_id),
    (gen_random_uuid(), 'Tournoi Cassé Junior', 'casse',
     'Modèle adapté pour les compétitions juniors Cassé avec catégories par âge',
     6, 3, false, 14, 5, 0, fed_user_id),
    (gen_random_uuid(), 'Coupe Nationale Multi-Disciplines', 'multi',
     'Modèle complet pour événements multi-disciplines combinant Kyorugi, Poomsae et Cassé',
     24, 10, false, 30, 10, 2, fed_user_id),
    (gen_random_uuid(), 'Tournoi Régional Kyorugi', 'kyorugi',
     'Modèle allégé pour les tournois régionaux avec moins de catégories',
     8, 4, false, 14, 5, 1, fed_user_id),
    (gen_random_uuid(), 'Championnat Poomsae Élite', 'poomsae',
     'Modèle pour compétitions élite Poomsae avec notation avancée',
     10, 5, false, 21, 7, 1, fed_user_id)
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Event templates sample data: %', SQLERRM;
END $$;
