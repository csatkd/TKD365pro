-- Competition Instance Management: templates, registration windows, archive support
-- Adds competition_templates table and archive/registration_window columns to competitions

-- 1. Add columns to competitions if not present
ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS registration_open_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS registration_close_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cloned_from_template_id UUID,
  ADD COLUMN IF NOT EXISTS instance_notes TEXT;

-- 2. Competition templates table
CREATE TABLE IF NOT EXISTS public.competition_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  comp_type TEXT NOT NULL DEFAULT 'Kyorugi',
  level TEXT DEFAULT 'national',
  location TEXT,
  city TEXT,
  venue TEXT,
  organizer TEXT,
  capacity INTEGER DEFAULT 200,
  tatami_count INTEGER DEFAULT 4,
  require_medical_cert BOOLEAN DEFAULT true,
  require_licence BOOLEAN DEFAULT true,
  require_federal_insurance BOOLEAN DEFAULT false,
  registration_duration_days INTEGER DEFAULT 30,
  template_config JSONB DEFAULT '{}'::jsonb,
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_competition_templates_comp_type ON public.competition_templates(comp_type);
CREATE INDEX IF NOT EXISTS idx_competition_templates_is_active ON public.competition_templates(is_active);
CREATE INDEX IF NOT EXISTS idx_competitions_is_archived ON public.competitions(is_archived);
CREATE INDEX IF NOT EXISTS idx_competitions_registration_open ON public.competitions(registration_open_at);
CREATE INDEX IF NOT EXISTS idx_competitions_registration_close ON public.competitions(registration_close_at);

-- 4. Enable RLS
ALTER TABLE public.competition_templates ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies for competition_templates
DROP POLICY IF EXISTS "staff_read_competition_templates" ON public.competition_templates;
CREATE POLICY "staff_read_competition_templates"
  ON public.competition_templates
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "staff_manage_competition_templates" ON public.competition_templates;
CREATE POLICY "staff_manage_competition_templates"
  ON public.competition_templates
  FOR ALL
  TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

-- 6. Updated_at trigger for templates
CREATE OR REPLACE FUNCTION public.update_competition_templates_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_templates_updated_at ON public.competition_templates;
CREATE TRIGGER trg_competition_templates_updated_at
  BEFORE UPDATE ON public.competition_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_competition_templates_updated_at();

-- 7. Seed sample templates
DO $$
DECLARE
  existing_user_id UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profiles'
  ) THEN
    SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;
  END IF;

  INSERT INTO public.competition_templates (id, name, description, comp_type, level, location, city, venue, organizer, capacity, tatami_count, require_medical_cert, require_licence, registration_duration_days, is_active, created_by)
  VALUES
    (gen_random_uuid(), 'Championnat National Kyorugi', 'Template standard pour championnats nationaux Kyorugi', 'Kyorugi', 'national', 'Palais des Sports', 'Paris', 'Salle A', 'Fédération TKD', 300, 6, true, true, 45, true, existing_user_id),
    (gen_random_uuid(), 'Tournoi Régional Poomsae', 'Template pour tournois régionaux Poomsae', 'Poomsae', 'regional', 'Gymnase Municipal', 'Lyon', 'Salle Principale', 'Ligue Régionale', 150, 3, true, true, 30, true, existing_user_id),
    (gen_random_uuid(), 'Coupe Nationale Cassé', 'Template pour coupes nationales Cassé', 'Casse', 'national', 'Centre Sportif', 'Marseille', 'Dojo Central', 'Fédération TKD', 200, 4, true, true, 30, true, existing_user_id),
    (gen_random_uuid(), 'Open International', 'Template pour compétitions internationales ouvertes', 'Kyorugi', 'international', 'Arena Internationale', 'Paris', 'Grande Salle', 'Fédération TKD', 500, 8, true, true, 60, true, existing_user_id)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Template seed failed: %', SQLERRM;
END $$;
