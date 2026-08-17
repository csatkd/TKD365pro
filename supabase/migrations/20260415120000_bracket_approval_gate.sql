-- ─── Bracket Approval Gate & Dispute Resolution ─────────────────────────────
-- Tables: bracket_approval_requests, bracket_disputes, bracket_approval_votes

-- 1. ENUM TYPES
DROP TYPE IF EXISTS public.approval_status CASCADE;
CREATE TYPE public.approval_status AS ENUM ('pending', 'under_review', 'approved', 'rejected', 'disputed');

DROP TYPE IF EXISTS public.dispute_status CASCADE;
CREATE TYPE public.dispute_status AS ENUM ('open', 'investigating', 'resolved_upheld', 'resolved_dismissed');

DROP TYPE IF EXISTS public.dispute_type CASCADE;
CREATE TYPE public.dispute_type AS ENUM ('score_error', 'wrong_winner', 'rule_violation', 'technical_issue', 'other');

DROP TYPE IF EXISTS public.vote_decision CASCADE;
CREATE TYPE public.vote_decision AS ENUM ('approve', 'reject', 'abstain');

-- 2. CORE TABLES

-- Bracket approval requests (one per competition bracket/category)
CREATE TABLE IF NOT EXISTS public.bracket_approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  competition_name TEXT NOT NULL,
  discipline TEXT NOT NULL CHECK (discipline IN ('kyorugi', 'poomsae', 'casse')),
  category TEXT NOT NULL,
  submitted_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  submitted_by_name TEXT NOT NULL DEFAULT '',
  approval_status public.approval_status DEFAULT 'pending'::public.approval_status,
  total_matches INTEGER DEFAULT 0,
  completed_matches INTEGER DEFAULT 0,
  bracket_data JSONB DEFAULT '{}',
  results_summary JSONB DEFAULT '{}',
  reviewer_notes TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_by_name TEXT,
  reviewed_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Approval votes by arbiters/staff
CREATE TABLE IF NOT EXISTS public.bracket_approval_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.bracket_approval_requests(id) ON DELETE CASCADE,
  voter_id UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  voter_name TEXT NOT NULL DEFAULT '',
  voter_role TEXT NOT NULL DEFAULT '',
  decision public.vote_decision NOT NULL,
  comment TEXT,
  voted_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(request_id, voter_id)
);

-- Dispute records
CREATE TABLE IF NOT EXISTS public.bracket_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.bracket_approval_requests(id) ON DELETE CASCADE,
  match_id TEXT,
  match_description TEXT,
  dispute_type public.dispute_type NOT NULL DEFAULT 'other'::public.dispute_type,
  dispute_status public.dispute_status DEFAULT 'open'::public.dispute_status,
  raised_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  raised_by_name TEXT NOT NULL DEFAULT '',
  raised_by_role TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  evidence_notes TEXT,
  resolution_notes TEXT,
  resolved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  resolved_by_name TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. INDEXES
CREATE INDEX IF NOT EXISTS idx_bracket_approval_requests_competition ON public.bracket_approval_requests(competition_id);
CREATE INDEX IF NOT EXISTS idx_bracket_approval_requests_status ON public.bracket_approval_requests(approval_status);
CREATE INDEX IF NOT EXISTS idx_bracket_approval_requests_discipline ON public.bracket_approval_requests(discipline);
CREATE INDEX IF NOT EXISTS idx_bracket_approval_votes_request ON public.bracket_approval_votes(request_id);
CREATE INDEX IF NOT EXISTS idx_bracket_disputes_request ON public.bracket_disputes(request_id);
CREATE INDEX IF NOT EXISTS idx_bracket_disputes_status ON public.bracket_disputes(dispute_status);

-- 4. UPDATED_AT TRIGGER FUNCTION
CREATE OR REPLACE FUNCTION public.update_bracket_approval_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- 5. ENABLE RLS
ALTER TABLE public.bracket_approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_approval_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_disputes ENABLE ROW LEVEL SECURITY;

-- 6. RLS POLICIES
DROP POLICY IF EXISTS "bracket_approval_requests_all_authenticated" ON public.bracket_approval_requests;
CREATE POLICY "bracket_approval_requests_all_authenticated"
ON public.bracket_approval_requests
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "bracket_approval_votes_all_authenticated" ON public.bracket_approval_votes;
CREATE POLICY "bracket_approval_votes_all_authenticated"
ON public.bracket_approval_votes
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "bracket_disputes_all_authenticated" ON public.bracket_disputes;
CREATE POLICY "bracket_disputes_all_authenticated"
ON public.bracket_disputes
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 7. TRIGGERS
DROP TRIGGER IF EXISTS trg_bracket_approval_requests_updated_at ON public.bracket_approval_requests;
CREATE TRIGGER trg_bracket_approval_requests_updated_at
  BEFORE UPDATE ON public.bracket_approval_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_bracket_approval_updated_at();

DROP TRIGGER IF EXISTS trg_bracket_disputes_updated_at ON public.bracket_disputes;
CREATE TRIGGER trg_bracket_disputes_updated_at
  BEFORE UPDATE ON public.bracket_disputes
  FOR EACH ROW EXECUTE FUNCTION public.update_bracket_approval_updated_at();

-- 8. MOCK DATA
DO $$
DECLARE
  existing_user_id UUID;
  existing_comp_id UUID;
  req1_id UUID := gen_random_uuid();
  req2_id UUID := gen_random_uuid();
  req3_id UUID := gen_random_uuid();
BEGIN
  SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;
  SELECT id INTO existing_comp_id FROM public.competitions LIMIT 1;

  IF existing_user_id IS NOT NULL THEN
    INSERT INTO public.bracket_approval_requests (
      id, competition_id, competition_name, discipline, category,
      submitted_by, submitted_by_name, approval_status,
      total_matches, completed_matches, reviewer_notes
    ) VALUES
    (
      req1_id,
      existing_comp_id,
      'Championnat National Senior 2026',
      'kyorugi',
      '-68kg Hommes',
      existing_user_id,
      'Karim Benali',
      'under_review'::public.approval_status,
      7, 7,
      'Tous les matchs complétés. En attente de validation arbitrale.'
    ),
    (
      req2_id,
      existing_comp_id,
      'Championnat National Senior 2026',
      'poomsae',
      'Individuel Hommes Senior',
      existing_user_id,
      'Hamza Aouad',
      'pending'::public.approval_status,
      6, 6,
      NULL
    ),
    (
      req3_id,
      existing_comp_id,
      'Championnat National Senior 2026',
      'casse',
      'Cassé Hommes Senior',
      existing_user_id,
      'Omar Belkacem',
      'disputed'::public.approval_status,
      5, 5,
      'Contestation soulevée sur le score final.'
    )
    ON CONFLICT (id) DO NOTHING;

    -- Votes for req1
    INSERT INTO public.bracket_approval_votes (
      request_id, voter_id, voter_name, voter_role, decision, comment
    ) VALUES
    (
      req1_id, existing_user_id, 'Arbitre Meziane', 'Arbitre Central',
      'approve'::public.vote_decision,
      'Résultats conformes aux règles WTF. Aucune anomalie détectée.'
    )
    ON CONFLICT (request_id, voter_id) DO NOTHING;

    -- Dispute for req3
    INSERT INTO public.bracket_disputes (
      request_id, match_id, match_description,
      dispute_type, dispute_status,
      raised_by, raised_by_name, raised_by_role,
      description, evidence_notes
    ) VALUES
    (
      req3_id,
      'match-casse-finale',
      'Finale Cassé H Senior — Match 5',
      'score_error'::public.dispute_type,
      'investigating'::public.dispute_status,
      existing_user_id,
      'Coach Tarek Bouzid',
      'Entraîneur',
      'Le score attribué à l''athlète Mourad Kaci (8.5) semble incorrect. La technique exécutée méritait au moins 9.0 selon les critères officiels.',
      'Vidéo du match disponible. Trois juges présents. Écart de notation supérieur à 1.0 point entre juges.'
    )
    ON CONFLICT (id) DO NOTHING;
  ELSE
    RAISE NOTICE 'No user_profiles found. Skipping mock data.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
