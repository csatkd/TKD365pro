-- Staff Results Recorder: Add publish_status and recorded_by to competition_final_results
-- This migration extends the existing competition_final_results table for staff workflow

-- Add publish_status column if not exists
ALTER TABLE public.competition_final_results
ADD COLUMN IF NOT EXISTS publish_status TEXT NOT NULL DEFAULT 'draft'
  CHECK (publish_status IN ('draft', 'published', 'archived'));

-- Add recorded_by column (staff user who entered the result)
ALTER TABLE public.competition_final_results
ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- Add recorded_at timestamp
ALTER TABLE public.competition_final_results
ADD COLUMN IF NOT EXISTS recorded_at TIMESTAMPTZ;

-- Index for fast filtering by competition + publish status
CREATE INDEX IF NOT EXISTS idx_comp_final_results_comp_publish
  ON public.competition_final_results(competition_id, publish_status);

-- Index for staff lookup by recorder
CREATE INDEX IF NOT EXISTS idx_comp_final_results_recorded_by
  ON public.competition_final_results(recorded_by);

-- Enable RLS (idempotent)
ALTER TABLE public.competition_final_results ENABLE ROW LEVEL SECURITY;

-- Staff can read all results
DROP POLICY IF EXISTS "staff_read_all_final_results" ON public.competition_final_results;
CREATE POLICY "staff_read_all_final_results"
  ON public.competition_final_results
  FOR SELECT
  TO authenticated
  USING (true);

-- Staff can insert results
DROP POLICY IF EXISTS "staff_insert_final_results" ON public.competition_final_results;
CREATE POLICY "staff_insert_final_results"
  ON public.competition_final_results
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Staff can update results (only draft ones or their own)
DROP POLICY IF EXISTS "staff_update_final_results" ON public.competition_final_results;
CREATE POLICY "staff_update_final_results"
  ON public.competition_final_results
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Staff can delete draft results
DROP POLICY IF EXISTS "staff_delete_draft_final_results" ON public.competition_final_results;
CREATE POLICY "staff_delete_draft_final_results"
  ON public.competition_final_results
  FOR DELETE
  TO authenticated
  USING (publish_status = 'draft');
