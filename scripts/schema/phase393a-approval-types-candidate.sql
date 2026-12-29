-- Phase 39.3-A03: isolated local reconstruction candidate.
-- Source: .migration-backup/supabase/migrations/20260408041155_grade_passages.sql
-- Preserve the Phase 38 competition approval_status type.
-- Not a production migration. No historical data or policies are executed.
BEGIN;
CREATE TYPE public.grade_approval_status AS ENUM ('approuvé', 'en révision', 'rejeté', 'soumis');
DO $$
DECLARE actual text[];
BEGIN
 SELECT array_agg(e.enumlabel::text ORDER BY e.enumsortorder) INTO actual
 FROM pg_catalog.pg_enum e WHERE e.enumtypid = 'public.approval_status'::regtype;
 IF actual IS DISTINCT FROM ARRAY['pending','under_review','approved','rejected','disputed']::text[] THEN
  RAISE EXCEPTION 'Unexpected competition approval contract';
 END IF;
 SELECT array_agg(e.enumlabel::text ORDER BY e.enumsortorder) INTO actual
 FROM pg_catalog.pg_enum e WHERE e.enumtypid = 'public.grade_approval_status'::regtype;
 IF actual IS DISTINCT FROM ARRAY['approuvé','en révision','rejeté','soumis']::text[] THEN
  RAISE EXCEPTION 'Unexpected grade approval contract';
 END IF;
END $$;

-- Reconstruct the historical shape without its permissive policies.
DO $$ BEGIN
 IF to_regtype('public.exam_result') IS NULL THEN
  CREATE TYPE public.exam_result AS ENUM ('reçu','ajourné','en attente','absent');
 END IF;
 IF to_regtype('public.belt_category') IS NULL THEN
  CREATE TYPE public.belt_category AS ENUM ('couleur','noire');
 END IF;
END $$;
CREATE TABLE public.grade_passages (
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
  approval_status public.grade_approval_status DEFAULT 'soumis'::public.grade_approval_status,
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
ALTER TABLE public.grade_passages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.grade_passages FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.exam_session_candidates ADD COLUMN grade_passage_id uuid REFERENCES public.grade_passages(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX phase393a_candidate_grade_passage_unique ON public.exam_session_candidates(grade_passage_id) WHERE grade_passage_id IS NOT NULL;
-- No direct grants: historical records are not certified or exposed by this fixture.
COMMIT;
