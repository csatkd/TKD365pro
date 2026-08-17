-- ─── Club Competition Registrations ─────────────────────────────────────────
-- Allows clubs to register competitors & coaches, manage categories,
-- pay fees, and complete administrative dossiers for competitions.

-- 1. Types
DROP TYPE IF EXISTS public.club_reg_status CASCADE;
CREATE TYPE public.club_reg_status AS ENUM ('brouillon', 'soumis', 'validé', 'rejeté', 'annulé');

DROP TYPE IF EXISTS public.club_reg_payment_status CASCADE;
CREATE TYPE public.club_reg_payment_status AS ENUM ('en_attente', 'payé', 'exonéré', 'annulé');

DROP TYPE IF EXISTS public.club_registrant_role CASCADE;
CREATE TYPE public.club_registrant_role AS ENUM ('compétiteur', 'coach', 'chef_équipe');

-- 2. Club Competition Registration Dossiers (one per club per competition)
CREATE TABLE IF NOT EXISTS public.club_competition_dossiers (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id               UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  submitted_by          UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  dossier_status        public.club_reg_status DEFAULT 'brouillon'::public.club_reg_status,
  payment_status        public.club_reg_payment_status DEFAULT 'en_attente'::public.club_reg_payment_status,
  total_fee             NUMERIC(10,2) DEFAULT 0,
  amount_paid           NUMERIC(10,2) DEFAULT 0,
  payment_reference     TEXT,
  payment_date          DATE,
  club_name             TEXT,
  club_city             TEXT,
  contact_name          TEXT,
  contact_email         TEXT,
  contact_phone         TEXT,
  notes                 TEXT,
  admin_notes           TEXT,
  submitted_at          TIMESTAMPTZ,
  validated_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Club Competition Registrants (competitors + coaches per dossier)
CREATE TABLE IF NOT EXISTS public.club_competition_registrants (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id            UUID REFERENCES public.club_competition_dossiers(id) ON DELETE CASCADE,
  club_id               UUID REFERENCES public.clubs(id) ON DELETE CASCADE,
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  athlete_id            UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  registrant_role       public.club_registrant_role DEFAULT 'compétiteur'::public.club_registrant_role,
  full_name             TEXT NOT NULL,
  license_no            TEXT,
  gender                TEXT DEFAULT 'H' CHECK (gender = ANY (ARRAY['H','F'])),
  birth_date            DATE,
  belt_grade            TEXT,
  weight                NUMERIC(5,2),
  category_id           UUID REFERENCES public.competition_categories(id) ON DELETE SET NULL,
  category_name         TEXT,
  age_group             TEXT,
  medical_cert_valid    BOOLEAN DEFAULT false,
  id_photo_url          TEXT,
  passport_no           TEXT,
  nationality           TEXT DEFAULT 'TUN',
  reg_status            public.club_reg_status DEFAULT 'brouillon'::public.club_reg_status,
  fee_amount            NUMERIC(10,2) DEFAULT 0,
  notes                 TEXT,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 4. Club Registration Documents (admin dossier files)
CREATE TABLE IF NOT EXISTS public.club_registration_documents (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id            UUID REFERENCES public.club_competition_dossiers(id) ON DELETE CASCADE,
  document_type         TEXT NOT NULL, -- 'liste_officielle', 'certificats_medicaux', 'licences', 'autorisation', 'autre'
  document_name         TEXT NOT NULL,
  file_url              TEXT,
  uploaded_by           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  is_required           BOOLEAN DEFAULT false,
  is_validated          BOOLEAN DEFAULT false,
  notes                 TEXT,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_club_dossiers_club_id ON public.club_competition_dossiers(club_id);
CREATE INDEX IF NOT EXISTS idx_club_dossiers_competition_id ON public.club_competition_dossiers(competition_id);
CREATE INDEX IF NOT EXISTS idx_club_dossiers_status ON public.club_competition_dossiers(dossier_status);
CREATE INDEX IF NOT EXISTS idx_club_registrants_dossier_id ON public.club_competition_registrants(dossier_id);
CREATE INDEX IF NOT EXISTS idx_club_registrants_competition_id ON public.club_competition_registrants(competition_id);
CREATE INDEX IF NOT EXISTS idx_club_registrants_role ON public.club_competition_registrants(registrant_role);
CREATE INDEX IF NOT EXISTS idx_club_reg_docs_dossier_id ON public.club_registration_documents(dossier_id);

-- 6. Updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_club_dossier_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- 7. Enable RLS
ALTER TABLE public.club_competition_dossiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_competition_registrants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_registration_documents ENABLE ROW LEVEL SECURITY;

-- 8. RLS Policies
DROP POLICY IF EXISTS "club_manage_own_dossiers" ON public.club_competition_dossiers;
CREATE POLICY "club_manage_own_dossiers"
ON public.club_competition_dossiers
FOR ALL
TO authenticated
USING (
  submitted_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue', 'club')
  )
)
WITH CHECK (
  submitted_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue', 'club')
  )
);

DROP POLICY IF EXISTS "club_manage_own_registrants" ON public.club_competition_registrants;
CREATE POLICY "club_manage_own_registrants"
ON public.club_competition_registrants
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.club_competition_dossiers d
    WHERE d.id = dossier_id
    AND (
      d.submitted_by = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'club')
      )
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.club_competition_dossiers d
    WHERE d.id = dossier_id
    AND (
      d.submitted_by = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'club')
      )
    )
  )
);

DROP POLICY IF EXISTS "club_manage_own_reg_docs" ON public.club_registration_documents;
CREATE POLICY "club_manage_own_reg_docs"
ON public.club_registration_documents
FOR ALL
TO authenticated
USING (
  uploaded_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue', 'club')
  )
)
WITH CHECK (
  uploaded_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue', 'club')
  )
);

-- 9. Triggers
DROP TRIGGER IF EXISTS trg_club_dossiers_updated_at ON public.club_competition_dossiers;
CREATE TRIGGER trg_club_dossiers_updated_at
BEFORE UPDATE ON public.club_competition_dossiers
FOR EACH ROW EXECUTE FUNCTION public.set_club_dossier_updated_at();

DROP TRIGGER IF EXISTS trg_club_registrants_updated_at ON public.club_competition_registrants;
CREATE TRIGGER trg_club_registrants_updated_at
BEFORE UPDATE ON public.club_competition_registrants
FOR EACH ROW EXECUTE FUNCTION public.set_club_dossier_updated_at();
