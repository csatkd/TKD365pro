-- Federation Staff Match Assignments
-- Allows federation staff to assign judges and referees to specific matches and rings

-- Table: match_official_assignments
CREATE TABLE IF NOT EXISTS public.match_official_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  match_calendar_id UUID REFERENCES public.tournament_match_calendar(id) ON DELETE CASCADE,
  official_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  official_name TEXT NOT NULL DEFAULT '',
  official_role TEXT NOT NULL DEFAULT 'referee',
  ring_number TEXT NOT NULL DEFAULT 'Ring 1',
  round_label TEXT NOT NULL DEFAULT '',
  discipline TEXT NOT NULL DEFAULT 'kyorugi',
  assignment_status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT NOT NULL DEFAULT '',
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_match_official_assignments_competition ON public.match_official_assignments(competition_id);
CREATE INDEX IF NOT EXISTS idx_match_official_assignments_match ON public.match_official_assignments(match_calendar_id);
CREATE INDEX IF NOT EXISTS idx_match_official_assignments_official ON public.match_official_assignments(official_id);
CREATE INDEX IF NOT EXISTS idx_match_official_assignments_ring ON public.match_official_assignments(ring_number);
CREATE INDEX IF NOT EXISTS idx_match_official_assignments_status ON public.match_official_assignments(assignment_status);

-- Enable RLS
ALTER TABLE public.match_official_assignments ENABLE ROW LEVEL SECURITY;

-- RLS Policies
DROP POLICY IF EXISTS "staff_manage_match_official_assignments" ON public.match_official_assignments;
CREATE POLICY "staff_manage_match_official_assignments"
ON public.match_official_assignments
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Updated_at trigger function (reuse or create)
CREATE OR REPLACE FUNCTION public.update_match_official_assignments_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_match_official_assignments_updated_at ON public.match_official_assignments;
CREATE TRIGGER trg_match_official_assignments_updated_at
BEFORE UPDATE ON public.match_official_assignments
FOR EACH ROW EXECUTE FUNCTION public.update_match_official_assignments_updated_at();

-- Mock data
DO $$
DECLARE
  v_competition_id UUID;
  v_match_id UUID;
  v_staff_id UUID;
BEGIN
  SELECT id INTO v_competition_id FROM public.competitions LIMIT 1;
  SELECT id INTO v_match_id FROM public.tournament_match_calendar LIMIT 1;
  SELECT id INTO v_staff_id FROM public.user_profiles LIMIT 1;

  IF v_competition_id IS NOT NULL AND v_match_id IS NOT NULL AND v_staff_id IS NOT NULL THEN
    INSERT INTO public.match_official_assignments
      (competition_id, match_calendar_id, official_id, official_name, official_role, ring_number, round_label, discipline, assignment_status, assigned_by)
    VALUES
      (v_competition_id, v_match_id, v_staff_id, 'Arbitre Central', 'referee', 'Ring 1', 'Tour de qualification', 'kyorugi', 'confirmed', v_staff_id),
      (v_competition_id, v_match_id, v_staff_id, 'Juge Latéral 1', 'judge', 'Ring 1', 'Tour de qualification', 'kyorugi', 'pending', v_staff_id)
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
