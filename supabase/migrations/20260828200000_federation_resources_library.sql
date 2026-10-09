-- ─── Fédération Ressources Library Migration ─────────────────────────────────
-- Documents, guides, and competition templates that federation staff can
-- upload, organize, and share through the Bibliothèque Ressources tab.

-- ─── 1. ENUM TYPES ────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.resource_type CASCADE;
CREATE TYPE public.resource_type AS ENUM (
  'document',
  'guide',
  'regulation',
  'form',
  'template',
  'video'
);

DROP TYPE IF EXISTS public.resource_category CASCADE;
CREATE TYPE public.resource_category AS ENUM (
  'Réglements',
  'Formation',
  'Formulaires',
  'Gouvernance',
  'Médical',
  'Compétitions',
  'Technique',
  'Administratif'
);

-- ─── 2. CORE TABLE ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.federation_resources (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  description     TEXT,
  resource_type   public.resource_type NOT NULL DEFAULT 'document',
  category        public.resource_category NOT NULL DEFAULT 'Administratif',
  file_path       TEXT,
  file_name       TEXT,
  file_size       BIGINT,
  file_mime_type  TEXT,
  external_url    TEXT,
  tags            TEXT[] DEFAULT '{}',
  is_public       BOOLEAN NOT NULL DEFAULT true,
  downloads       INTEGER NOT NULL DEFAULT 0,
  version         TEXT DEFAULT '1.0',
  uploaded_by     UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 3. INDEXES ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_fed_resources_type     ON public.federation_resources(resource_type);
CREATE INDEX IF NOT EXISTS idx_fed_resources_category ON public.federation_resources(category);
CREATE INDEX IF NOT EXISTS idx_fed_resources_public   ON public.federation_resources(is_public);
CREATE INDEX IF NOT EXISTS idx_fed_resources_created  ON public.federation_resources(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fed_resources_uploader ON public.federation_resources(uploaded_by);

-- ─── 4. UPDATED_AT TRIGGER ────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_fed_resources_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fed_resources_updated_at ON public.federation_resources;
CREATE TRIGGER trg_fed_resources_updated_at
  BEFORE UPDATE ON public.federation_resources
  FOR EACH ROW EXECUTE FUNCTION public.set_fed_resources_updated_at();

-- ─── 5. ENABLE RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.federation_resources ENABLE ROW LEVEL SECURITY;

-- ─── 6. RLS POLICIES ─────────────────────────────────────────────────────────

-- All authenticated users can read resources
DROP POLICY IF EXISTS "fed_resources_select" ON public.federation_resources;
CREATE POLICY "fed_resources_select"
  ON public.federation_resources
  FOR SELECT
  TO authenticated
  USING (true);

-- Only federation staff / super admins can insert
DROP POLICY IF EXISTS "fed_resources_insert" ON public.federation_resources;
CREATE POLICY "fed_resources_insert"
  ON public.federation_resources
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND (up.role = 'federation' OR up.is_super_admin = true)
    )
  );

-- Only uploader or super admin can update
DROP POLICY IF EXISTS "fed_resources_update" ON public.federation_resources;
CREATE POLICY "fed_resources_update"
  ON public.federation_resources
  FOR UPDATE
  TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid() AND up.is_super_admin = true
    )
  )
  WITH CHECK (
    uploaded_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid() AND up.is_super_admin = true
    )
  );

-- Only uploader or super admin can delete
DROP POLICY IF EXISTS "fed_resources_delete" ON public.federation_resources;
CREATE POLICY "fed_resources_delete"
  ON public.federation_resources
  FOR DELETE
  TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid() AND up.is_super_admin = true
    )
  );

-- ─── 7. MOCK DATA ─────────────────────────────────────────────────────────────

DO $$
DECLARE
  staff_user_id UUID;
BEGIN
  SELECT id INTO staff_user_id
  FROM public.user_profiles
  WHERE role = 'federation' OR is_super_admin = true
  LIMIT 1;

  IF staff_user_id IS NULL THEN
    SELECT id INTO staff_user_id FROM public.user_profiles LIMIT 1;
  END IF;

  IF staff_user_id IS NOT NULL THEN
    INSERT INTO public.federation_resources
      (id, title, description, resource_type, category, file_name, file_size, is_public, downloads, version, uploaded_by)
    VALUES
      (gen_random_uuid(), 'Règlement Officiel Kyorugi 2026', 'Règlement complet pour les compétitions Kyorugi — édition 2026', 'regulation', 'Réglements', 'reglement_kyorugi_2026.pdf', 2457600, true, 1247, '2.0', staff_user_id),
      (gen_random_uuid(), 'Guide Arbitrage Poomsae', 'Manuel complet pour les arbitres Poomsae incluant les critères de notation', 'guide', 'Formation', 'guide_arbitrage_poomsae.pdf', 5345280, true, 834, '1.3', staff_user_id),
      (gen_random_uuid(), 'Formulaire Inscription Compétition', 'Formulaire officiel d''inscription aux compétitions fédérales', 'form', 'Formulaires', 'formulaire_inscription_competition.pdf', 307200, true, 2156, '3.1', staff_user_id),
      (gen_random_uuid(), 'Modèle Compétition Nationale Standard', 'Modèle de compétition nationale avec configuration complète Kyorugi', 'template', 'Compétitions', 'modele_competition_nationale.docx', 245760, true, 312, '1.0', staff_user_id),
      (gen_random_uuid(), 'Charte Fédérale 2026', 'Document officiel de gouvernance de la fédération nationale de Taekwondo', 'document', 'Gouvernance', 'charte_federale_2026.pdf', 1887436, true, 567, '4.0', staff_user_id),
      (gen_random_uuid(), 'Protocole Médical Compétitions', 'Procédures médicales obligatoires pour les compétitions officielles', 'document', 'Médical', 'protocole_medical_competitions.pdf', 921600, false, 423, '2.1', staff_user_id),
      (gen_random_uuid(), 'Guide Technique Cassé', 'Référentiel technique officiel pour les épreuves de Cassé', 'guide', 'Technique', 'guide_technique_casse.pdf', 3145728, true, 198, '1.1', staff_user_id),
      (gen_random_uuid(), 'Modèle Tournoi Régional Poomsae', 'Modèle de tournoi régional Poomsae avec catégories et tatamis préconfigurés', 'template', 'Compétitions', 'modele_tournoi_regional_poomsae.docx', 184320, true, 145, '1.0', staff_user_id)
    ON CONFLICT (id) DO NOTHING;
  ELSE
    RAISE NOTICE 'No user found to assign as uploader for mock resources.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
