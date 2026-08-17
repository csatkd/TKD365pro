-- Migration: Grade Passages Management
-- Timestamp: 20260408041155

-- ─── 1. ENUMs ────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.exam_result CASCADE;
CREATE TYPE public.exam_result AS ENUM ('reçu', 'ajourné', 'en attente');

DROP TYPE IF EXISTS public.approval_status CASCADE;
CREATE TYPE public.approval_status AS ENUM ('approuvé', 'en révision', 'rejeté', 'soumis');

DROP TYPE IF EXISTS public.belt_category CASCADE;
CREATE TYPE public.belt_category AS ENUM ('couleur', 'noire');

-- ─── 2. Grade Passages Table ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.grade_passages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_name TEXT NOT NULL DEFAULT '',
  license_no TEXT NOT NULL DEFAULT '',
  club TEXT NOT NULL DEFAULT '',
  ligue TEXT NOT NULL DEFAULT '',
  current_belt public.belt_id DEFAULT 'blanche'::public.belt_id,
  target_belt public.belt_id DEFAULT 'jaune'::public.belt_id,
  belt_category public.belt_category DEFAULT 'couleur'::public.belt_category,
  exam_date TEXT NOT NULL DEFAULT '',
  exam_result public.exam_result DEFAULT 'en attente'::public.exam_result,
  approval_status public.approval_status DEFAULT 'soumis'::public.approval_status,
  coach TEXT NOT NULL DEFAULT '',
  age INTEGER DEFAULT 0,
  notes TEXT DEFAULT '',
  approved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejected_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ─── 3. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_grade_passages_approval ON public.grade_passages(approval_status);
CREATE INDEX IF NOT EXISTS idx_grade_passages_result ON public.grade_passages(exam_result);
CREATE INDEX IF NOT EXISTS idx_grade_passages_belt_cat ON public.grade_passages(belt_category);
CREATE INDEX IF NOT EXISTS idx_grade_passages_exam_date ON public.grade_passages(exam_date);
CREATE INDEX IF NOT EXISTS idx_grade_passages_created_by ON public.grade_passages(created_by);

-- ─── 4. Enable RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.grade_passages ENABLE ROW LEVEL SECURITY;

-- ─── 5. RLS Policies ─────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "grade_passages_read_authenticated" ON public.grade_passages;
CREATE POLICY "grade_passages_read_authenticated"
ON public.grade_passages FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "grade_passages_insert_staff" ON public.grade_passages;
CREATE POLICY "grade_passages_insert_staff"
ON public.grade_passages FOR INSERT TO authenticated
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "grade_passages_update_staff" ON public.grade_passages;
CREATE POLICY "grade_passages_update_staff"
ON public.grade_passages FOR UPDATE TO authenticated
USING (public.is_federation_staff())
WITH CHECK (public.is_federation_staff());

DROP POLICY IF EXISTS "grade_passages_delete_staff" ON public.grade_passages;
CREATE POLICY "grade_passages_delete_staff"
ON public.grade_passages FOR DELETE TO authenticated
USING (public.is_federation_staff());

-- ─── 6. Mock Data removed ─────────────────────────────────────────────────────
-- Grade passages are created through the application UI.
