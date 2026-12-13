-- ─── Enrollment Portal — Ligue Competition Registrations ─────────────────────
-- Creates ligue_competition_registrations and ligue_registration_categories tables
-- Also adds versioning columns to club_registration_documents if missing
-- Timestamp: 20260509010000

-- ─── 1. Ligue Competition Registrations (main dossier per ligue per competition) ──

CREATE TABLE IF NOT EXISTS public.ligue_competition_registrations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  ligue_id          UUID REFERENCES public.ligues(id) ON DELETE SET NULL,
  ligue_name        TEXT,
  contact_name      TEXT,
  contact_email     TEXT,
  contact_phone     TEXT,
  notes             TEXT,
  total_fee         NUMERIC(10,2) DEFAULT 0,
  amount_paid       NUMERIC(10,2) DEFAULT 0,
  payment_reference TEXT,
  payment_date      DATE,
  status            TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','submitted','validated','rejected','cancelled')),
  discipline        TEXT,
  submitted_at      TIMESTAMPTZ,
  validated_at      TIMESTAMPTZ,
  admin_notes       TEXT,
  submitted_by      UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 2. Ligue Registration Category Lines ────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.ligue_registration_categories (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id   UUID NOT NULL REFERENCES public.ligue_competition_registrations(id) ON DELETE CASCADE,
  category_id       UUID REFERENCES public.competition_categories(id) ON DELETE SET NULL,
  category_name     TEXT,
  athlete_count     INTEGER NOT NULL DEFAULT 1,
  club_count        INTEGER NOT NULL DEFAULT 0,
  fee               NUMERIC(10,2) DEFAULT 0,
  notes             TEXT,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 3. Add versioning columns to club_registration_documents if missing ──────

ALTER TABLE public.club_registration_documents
  ADD COLUMN IF NOT EXISTS file_path   TEXT,
  ADD COLUMN IF NOT EXISTS file_size   BIGINT,
  ADD COLUMN IF NOT EXISTS mime_type   TEXT,
  ADD COLUMN IF NOT EXISTS version     INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS parent_doc_id UUID REFERENCES public.club_registration_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_latest   BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS version_label TEXT;

-- ─── 4. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_ligue_regs_competition_id
  ON public.ligue_competition_registrations(competition_id);

CREATE INDEX IF NOT EXISTS idx_ligue_regs_ligue_id
  ON public.ligue_competition_registrations(ligue_id);

CREATE INDEX IF NOT EXISTS idx_ligue_regs_status
  ON public.ligue_competition_registrations(status);

CREATE INDEX IF NOT EXISTS idx_ligue_regs_submitted_by
  ON public.ligue_competition_registrations(submitted_by);

CREATE INDEX IF NOT EXISTS idx_ligue_reg_cats_registration_id
  ON public.ligue_registration_categories(registration_id);

CREATE INDEX IF NOT EXISTS idx_ligue_reg_cats_category_id
  ON public.ligue_registration_categories(category_id);

-- ─── 5. Updated_at trigger function ──────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_ligue_reg_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- ─── 6. Enable RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.ligue_competition_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ligue_registration_categories ENABLE ROW LEVEL SECURITY;

-- ─── 7. RLS Policies ─────────────────────────────────────────────────────────

-- Ligue registrations: ligue/federation/super_admin can manage; public can insert (portal)
DROP POLICY IF EXISTS "ligue_manage_own_registrations" ON public.ligue_competition_registrations;
CREATE POLICY "ligue_manage_own_registrations"
ON public.ligue_competition_registrations
FOR ALL
TO authenticated
USING (
  submitted_by = auth.uid()
  OR public.is_super_admin()
  OR EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue')
  )
)
WITH CHECK (
  submitted_by = auth.uid()
  OR public.is_super_admin()
  OR EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue')
  )
);

-- Category lines: accessible through parent registration ownership
DROP POLICY IF EXISTS "ligue_manage_reg_categories" ON public.ligue_registration_categories;
CREATE POLICY "ligue_manage_reg_categories"
ON public.ligue_registration_categories
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.ligue_competition_registrations r
    WHERE r.id = registration_id
    AND (
      r.submitted_by = auth.uid()
      OR public.is_super_admin()
      OR EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
      )
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.ligue_competition_registrations r
    WHERE r.id = registration_id
    AND (
      r.submitted_by = auth.uid()
      OR public.is_super_admin()
      OR EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
      )
    )
  )
);

-- ─── 8. Triggers ──────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS trg_ligue_regs_updated_at ON public.ligue_competition_registrations;
CREATE TRIGGER trg_ligue_regs_updated_at
BEFORE UPDATE ON public.ligue_competition_registrations
FOR EACH ROW EXECUTE FUNCTION public.set_ligue_reg_updated_at();
