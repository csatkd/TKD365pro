-- ─── Athlete Directory — Eligibility & Competition Filters ──────────────────
-- Adds a view and indexes to support searchable athlete directory
-- by competition, discipline, weight/belt category, registration status,
-- with eligibility verification (license, medical cert, payment).

-- 1. Indexes for performance on athlete_competition_entries
CREATE INDEX IF NOT EXISTS idx_ace_competition_id ON public.athlete_competition_entries(competition_id);
CREATE INDEX IF NOT EXISTS idx_ace_athlete_id ON public.athlete_competition_entries(athlete_id);
CREATE INDEX IF NOT EXISTS idx_ace_entry_status ON public.athlete_competition_entries(entry_status);

-- 2. Add discipline column to athlete_competition_entries if missing
ALTER TABLE public.athlete_competition_entries
  ADD COLUMN IF NOT EXISTS discipline TEXT DEFAULT 'Kyorugi',
  ADD COLUMN IF NOT EXISTS competition_type TEXT DEFAULT 'Kyorugi',
  ADD COLUMN IF NOT EXISTS belt_category TEXT,
  ADD COLUMN IF NOT EXISTS medical_cert_valid BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS license_valid BOOLEAN DEFAULT false;

-- 3. Create athlete_eligibility_view — joins athletes + competition entries + competitions
CREATE OR REPLACE VIEW public.athlete_eligibility_view AS
SELECT
  a.id                          AS athlete_id,
  a.name                        AS athlete_name,
  a.license_no,
  a.club,
  a.ligue,
  a.belt,
  a.status                      AS athlete_status,
  a.age,
  a.gender,
  a.weight,
  a.category,
  a.coach,
  a.profile_photo_url,
  a.national_ranking,
  -- Competition entry fields
  ace.id                        AS entry_id,
  ace.competition_id,
  c.name                        AS competition_name,
  ace.competition_type          AS competition_discipline,
  ace.discipline                AS entry_discipline,
  ace.weight_category,
  ace.belt_category,
  ace.entry_status              AS registration_status,
  ace.medical_cert_valid,
  ace.license_valid,
  ace.payment_status,
  -- Eligibility: all three checks must pass
  (
    COALESCE(ace.medical_cert_valid, false) AND
    COALESCE(ace.license_valid, false) AND
    COALESCE(ace.payment_status, 'unpaid') = 'approved'
  )                             AS is_eligible
FROM public.athletes a
LEFT JOIN public.athlete_competition_entries ace ON ace.athlete_id = a.id
LEFT JOIN public.competitions c ON c.id = ace.competition_id;

-- 4. RLS: allow authenticated users to read the view (views inherit base table RLS)
-- The view is read-only; underlying table RLS applies.

-- 5. Index on athletes.status for fast filtering
CREATE INDEX IF NOT EXISTS idx_athletes_status ON public.athletes(status);
CREATE INDEX IF NOT EXISTS idx_athletes_belt ON public.athletes(belt);
CREATE INDEX IF NOT EXISTS idx_athletes_club ON public.athletes(club);
CREATE INDEX IF NOT EXISTS idx_athletes_gender ON public.athletes(gender);

-- 6. Index on athlete_competition_entries for discipline/type lookups
CREATE INDEX IF NOT EXISTS idx_ace_competition_type ON public.athlete_competition_entries(competition_type);
CREATE INDEX IF NOT EXISTS idx_ace_discipline ON public.athlete_competition_entries(discipline);
