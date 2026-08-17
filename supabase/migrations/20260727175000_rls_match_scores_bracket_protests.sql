-- ─────────────────────────────────────────────────────────────────────────────
-- RLS: match_scores, bracket_matches, competition_protests
-- Migration: 20260727175000
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. match_scores ──────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'match_scores') THEN
    CREATE TABLE public.match_scores (
      id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      competition_id uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
      bout_id        uuid,
      red_athlete_id uuid,
      blue_athlete_id uuid,
      red_score      integer NOT NULL DEFAULT 0,
      blue_score     integer NOT NULL DEFAULT 0,
      red_gam_jeom   integer NOT NULL DEFAULT 0,
      blue_gam_jeom  integer NOT NULL DEFAULT 0,
      winner         text CHECK (winner IN ('red','blue','draw','none')) DEFAULT 'none',
      victory_type   text CHECK (victory_type IN ('points','superiority','disqualification','rsc','draw')) DEFAULT NULL,
      category_name  text,
      round_name     text,
      tatami_number  integer,
      recorded_by    uuid REFERENCES auth.users(id),
      created_at     timestamptz NOT NULL DEFAULT now(),
      updated_at     timestamptz NOT NULL DEFAULT now()
    );
  ELSE
    -- Add missing columns if table already exists
    ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS competition_id uuid REFERENCES public.competitions(id) ON DELETE CASCADE;
    ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS bout_id uuid;
    ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS category_name text;
    ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS round_name text;
    ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS tatami_number integer;
  END IF;
END $$;

ALTER TABLE public.match_scores ENABLE ROW LEVEL SECURITY;

-- Drop existing policies to avoid conflicts
DROP POLICY IF EXISTS "match_scores_select_authenticated" ON public.match_scores;
DROP POLICY IF EXISTS "match_scores_insert_staff_referee" ON public.match_scores;
DROP POLICY IF EXISTS "match_scores_update_staff_referee" ON public.match_scores;
DROP POLICY IF EXISTS "match_scores_delete_admin" ON public.match_scores;

-- SELECT: authenticated users can read match scores
CREATE POLICY "match_scores_select_authenticated"
  ON public.match_scores FOR SELECT
  TO authenticated
  USING (true);

-- INSERT: federation staff, arbitres, and federation roles can record scores
CREATE POLICY "match_scores_insert_staff_referee"
  ON public.match_scores FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue','arbitre')
    )
  );

-- UPDATE: federation staff, arbitres, and federation roles can update scores
CREATE POLICY "match_scores_update_staff_referee"
  ON public.match_scores FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue','arbitre')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue','arbitre')
    )
  );

-- DELETE: federation admin only
CREATE POLICY "match_scores_delete_admin"
  ON public.match_scores FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  );

-- ── 2. bracket_matches ────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'bracket_matches') THEN
    CREATE TABLE public.bracket_matches (
      id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      competition_id  uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
      category_name   text,
      round_number    integer NOT NULL DEFAULT 1,
      match_position  integer NOT NULL DEFAULT 1,
      athlete1_name   text,
      athlete2_name   text,
      winner_name     text,
      loser_name      text,
      next_match_id   uuid REFERENCES public.bracket_matches(id),
      status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','cancelled')),
      completed_at    timestamptz,
      created_at      timestamptz NOT NULL DEFAULT now(),
      updated_at      timestamptz NOT NULL DEFAULT now()
    );
  ELSE
    -- Add missing columns if table already exists
    ALTER TABLE public.bracket_matches ADD COLUMN IF NOT EXISTS winner_name text;
    ALTER TABLE public.bracket_matches ADD COLUMN IF NOT EXISTS loser_name text;
    ALTER TABLE public.bracket_matches ADD COLUMN IF NOT EXISTS completed_at timestamptz;
  END IF;
END $$;

ALTER TABLE public.bracket_matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bracket_matches_select_all" ON public.bracket_matches;
DROP POLICY IF EXISTS "bracket_matches_insert_staff" ON public.bracket_matches;
DROP POLICY IF EXISTS "bracket_matches_update_staff_referee" ON public.bracket_matches;
DROP POLICY IF EXISTS "bracket_matches_delete_admin" ON public.bracket_matches;

-- SELECT: public read (bracket is public info)
CREATE POLICY "bracket_matches_select_all"
  ON public.bracket_matches FOR SELECT
  USING (true);

-- INSERT: federation staff can create bracket matches
CREATE POLICY "bracket_matches_insert_staff"
  ON public.bracket_matches FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  );

-- UPDATE: federation staff and arbitres can update (for advancing winners)
CREATE POLICY "bracket_matches_update_staff_referee"
  ON public.bracket_matches FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue','arbitre')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue','arbitre')
    )
  );

-- DELETE: federation admin only
CREATE POLICY "bracket_matches_delete_admin"
  ON public.bracket_matches FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  );

-- ── 3. competition_protests ───────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'competition_protests') THEN
    CREATE TABLE public.competition_protests (
      id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      competition_id  uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
      submitted_by    uuid REFERENCES auth.users(id),
      athlete_name    text,
      club_name       text,
      category_name   text,
      protest_type    text CHECK (protest_type IN ('score','eligibility','conduct','procedure','other')) DEFAULT 'score',
      description     text NOT NULL,
      status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending','under_review','resolved','rejected','withdrawn')),
      resolution_notes text,
      resolved_by     uuid REFERENCES auth.users(id),
      resolved_at     timestamptz,
      created_at      timestamptz NOT NULL DEFAULT now(),
      updated_at      timestamptz NOT NULL DEFAULT now()
    );
  ELSE
    -- Ensure status column has the right check constraint
    ALTER TABLE public.competition_protests ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES auth.users(id);
    ALTER TABLE public.competition_protests ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
  END IF;
END $$;

ALTER TABLE public.competition_protests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "competition_protests_select_authenticated" ON public.competition_protests;
DROP POLICY IF EXISTS "competition_protests_insert_authenticated" ON public.competition_protests;
DROP POLICY IF EXISTS "competition_protests_update_staff" ON public.competition_protests;
DROP POLICY IF EXISTS "competition_protests_delete_admin" ON public.competition_protests;

-- SELECT: authenticated users can see protests
CREATE POLICY "competition_protests_select_authenticated"
  ON public.competition_protests FOR SELECT
  TO authenticated
  USING (true);

-- INSERT: any authenticated user can submit a protest
CREATE POLICY "competition_protests_insert_authenticated"
  ON public.competition_protests FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- UPDATE: federation staff can update protest status/resolution
CREATE POLICY "competition_protests_update_staff"
  ON public.competition_protests FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  );

-- DELETE: federation admin only
CREATE POLICY "competition_protests_delete_admin"
  ON public.competition_protests FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('federation','ligue')
    )
  );

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_match_scores_competition ON public.match_scores(competition_id);
CREATE INDEX IF NOT EXISTS idx_match_scores_bout ON public.match_scores(bout_id);
CREATE INDEX IF NOT EXISTS idx_bracket_matches_competition ON public.bracket_matches(competition_id);
CREATE INDEX IF NOT EXISTS idx_bracket_matches_next ON public.bracket_matches(next_match_id);
