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
COMMIT;
