-- ─── Unified Athlete Registry ────────────────────────────────────────────────
-- Adds a unified view and supporting indexes for the athlete registry page.
-- Combines athletes, belt history, exam records, club affiliation, and contact info.
-- Timestamp: 20260812120000

-- 1. Indexes for performance on athlete_belt_history
CREATE INDEX IF NOT EXISTS idx_abh_athlete_id_date ON public.athlete_belt_history(athlete_id, exam_date DESC);

-- 2. Indexes for exam_session_candidates
CREATE INDEX IF NOT EXISTS idx_esc_athlete_id ON public.exam_session_candidates(athlete_id);
CREATE INDEX IF NOT EXISTS idx_esc_session_id ON public.exam_session_candidates(session_id);

-- 3. Indexes for belt_exam_candidates
CREATE INDEX IF NOT EXISTS idx_bec_athlete_id ON public.belt_exam_candidates(athlete_id);

-- 4. Indexes for athlete_club_transfers
CREATE INDEX IF NOT EXISTS idx_act_athlete_id_date ON public.athlete_club_transfers(athlete_id, transfer_date DESC);

-- 5. Add contact fields to athletes if missing
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS national_id TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact TEXT,
  ADD COLUMN IF NOT EXISTS emergency_phone TEXT,
  ADD COLUMN IF NOT EXISTS medical_notes TEXT;

-- 6. Create unified athlete registry view
CREATE OR REPLACE VIEW public.athlete_registry_view AS
SELECT
  a.id,
  a.name,
  a.license_no,
  a.club,
  a.ligue,
  a.belt,
  a.status,
  a.age,
  a.gender,
  a.weight,
  a.category,
  a.coach,
  a.join_date,
  a.profile_photo_url,
  a.national_ranking,
  a.bio,
  a.phone,
  a.email,
  a.date_of_birth,
  a.national_id,
  a.emergency_contact,
  a.emergency_phone,
  a.medical_notes,
  a.created_at,
  -- Belt history count
  (SELECT COUNT(*) FROM public.athlete_belt_history abh WHERE abh.athlete_id = a.id) AS belt_history_count,
  -- Latest belt exam date from belt_history
  (SELECT MAX(abh.exam_date) FROM public.athlete_belt_history abh WHERE abh.athlete_id = a.id) AS last_belt_exam_date,
  -- Exam session count (new workflow)
  (SELECT COUNT(*) FROM public.exam_session_candidates esc WHERE esc.athlete_id = a.id) AS exam_sessions_count,
  -- Belt exam count (legacy)
  (SELECT COUNT(*) FROM public.belt_exam_candidates bec WHERE bec.athlete_id = a.id) AS belt_exams_count,
  -- Club transfer count
  (SELECT COUNT(*) FROM public.athlete_club_transfers act WHERE act.athlete_id = a.id) AS club_transfers_count,
  -- Competition entries count
  (SELECT COUNT(*) FROM public.athlete_competition_entries ace WHERE ace.athlete_id = a.id) AS competition_entries_count
FROM public.athletes a;

-- 7. RLS: The view inherits RLS from the underlying athletes table.
-- Ensure athletes table has RLS enabled (idempotent)
ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;

-- 8. Ensure read policy exists for athletes
DROP POLICY IF EXISTS "registry_athletes_read" ON public.athletes;
CREATE POLICY "registry_athletes_read"
  ON public.athletes FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "registry_athletes_write" ON public.athletes;
CREATE POLICY "registry_athletes_write"
  ON public.athletes FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'club', 'maitre')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'club', 'maitre')
    )
  );
