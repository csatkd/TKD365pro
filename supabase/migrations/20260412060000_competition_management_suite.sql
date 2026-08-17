-- Competition Management Suite Migration
-- Tables: athlete_weigh_ins, tatami_sessions, live_scores, match_protests, officials_summons, pss_data_feeds, competition_brackets, event_leaderboards

-- ─── ENUMS ────────────────────────────────────────────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'weigh_in_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.weigh_in_status AS ENUM ('pending', 'passed', 'failed', 'absent');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tatami_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.tatami_status AS ENUM ('idle', 'active', 'break', 'closed');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'summons_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.summons_status AS ENUM ('pending', 'confirmed', 'declined', 'absent');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'bracket_type' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.bracket_type AS ENUM ('single_elimination', 'double_elimination', 'repechage', 'round_robin', 'pool_play');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'pss_source' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.pss_source AS ENUM ('daedo', 'kpnp', 'manual');
  END IF;
END $$;

-- ─── TABLES ───────────────────────────────────────────────────────────────────

-- Athlete Weigh-In Module
CREATE TABLE IF NOT EXISTS public.athlete_weigh_ins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  athlete_id UUID,
  license_no TEXT,
  athlete_name TEXT NOT NULL,
  club TEXT,
  declared_weight NUMERIC(5,2),
  measured_weight NUMERIC(5,2),
  category_name TEXT,
  category_confirmed BOOLEAN DEFAULT false,
  weigh_in_status public.weigh_in_status DEFAULT 'pending',
  weigh_in_time TIMESTAMPTZ,
  official_id UUID,
  official_name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Tatami Sessions (live scoring control per tatami)
CREATE TABLE IF NOT EXISTS public.tatami_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  tatami_number INTEGER NOT NULL,
  tatami_name TEXT,
  tatami_status public.tatami_status DEFAULT 'idle',
  current_match_id UUID,
  red_athlete TEXT,
  red_club TEXT,
  red_score INTEGER DEFAULT 0,
  red_gam_jeom INTEGER DEFAULT 0,
  blue_athlete TEXT,
  blue_club TEXT,
  blue_score INTEGER DEFAULT 0,
  blue_gam_jeom INTEGER DEFAULT 0,
  round_number INTEGER DEFAULT 1,
  time_remaining_secs INTEGER DEFAULT 120,
  is_running BOOLEAN DEFAULT false,
  category_name TEXT,
  round_name TEXT,
  referee_name TEXT,
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Match Protests / Claims Module
-- protest_status stored as TEXT with CHECK to avoid type/column name collision
CREATE TABLE IF NOT EXISTS public.match_protests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  match_id UUID,
  match_reference TEXT,
  protesting_club TEXT NOT NULL,
  protesting_athlete TEXT,
  protest_reason TEXT NOT NULL,
  protest_details TEXT,
  protest_status TEXT NOT NULL DEFAULT 'submitted' CHECK (protest_status IN ('submitted', 'under_review', 'accepted', 'rejected', 'withdrawn')),
  submitted_by UUID,
  submitted_at TIMESTAMPTZ DEFAULT now(),
  reviewed_by UUID,
  reviewed_by_name TEXT,
  reviewed_at TIMESTAMPTZ,
  resolution_notes TEXT,
  tatami_number INTEGER,
  category_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Officials / Staff Summons Management
CREATE TABLE IF NOT EXISTS public.officials_summons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  official_id UUID,
  official_name TEXT NOT NULL,
  official_role TEXT NOT NULL,
  club_or_ligue TEXT,
  email TEXT,
  phone TEXT,
  summons_status public.summons_status DEFAULT 'pending',
  assigned_tatami INTEGER,
  assigned_session TEXT,
  report_time TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- PSS Daedo / KPNP Interface Data Feed
CREATE TABLE IF NOT EXISTS public.pss_data_feeds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  tatami_number INTEGER,
  match_id UUID,
  pss_source public.pss_source DEFAULT 'manual',
  raw_payload JSONB,
  red_score INTEGER DEFAULT 0,
  red_gam_jeom INTEGER DEFAULT 0,
  blue_score INTEGER DEFAULT 0,
  blue_gam_jeom INTEGER DEFAULT 0,
  time_remaining_secs INTEGER,
  round_number INTEGER DEFAULT 1,
  is_active BOOLEAN DEFAULT true,
  received_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Competition Brackets
CREATE TABLE IF NOT EXISTS public.competition_brackets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_name TEXT NOT NULL,
  bracket_type public.bracket_type DEFAULT 'single_elimination',
  bracket_data JSONB,
  participants_count INTEGER DEFAULT 0,
  is_generated BOOLEAN DEFAULT false,
  generated_at TIMESTAMPTZ,
  generated_by UUID,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Event Leaderboards (best team/club/athlete)
CREATE TABLE IF NOT EXISTS public.event_leaderboards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('athlete', 'club', 'team', 'ligue')),
  entity_name TEXT NOT NULL,
  entity_id UUID,
  gold_medals INTEGER DEFAULT 0,
  silver_medals INTEGER DEFAULT 0,
  bronze_medals INTEGER DEFAULT 0,
  total_points INTEGER DEFAULT 0,
  participants_count INTEGER DEFAULT 0,
  rank_position INTEGER,
  category_name TEXT,
  is_published BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ─── INDEXES ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_weigh_ins_competition ON public.athlete_weigh_ins(competition_id);
CREATE INDEX IF NOT EXISTS idx_weigh_ins_license ON public.athlete_weigh_ins(license_no);
CREATE INDEX IF NOT EXISTS idx_tatami_sessions_competition ON public.tatami_sessions(competition_id);
CREATE INDEX IF NOT EXISTS idx_tatami_sessions_number ON public.tatami_sessions(tatami_number);
CREATE INDEX IF NOT EXISTS idx_protests_competition ON public.match_protests(competition_id);
CREATE INDEX IF NOT EXISTS idx_protests_status ON public.match_protests(protest_status);
CREATE INDEX IF NOT EXISTS idx_summons_competition ON public.officials_summons(competition_id);
CREATE INDEX IF NOT EXISTS idx_pss_feeds_competition ON public.pss_data_feeds(competition_id);
CREATE INDEX IF NOT EXISTS idx_pss_feeds_tatami ON public.pss_data_feeds(tatami_number);
CREATE INDEX IF NOT EXISTS idx_brackets_competition ON public.competition_brackets(competition_id);
CREATE INDEX IF NOT EXISTS idx_leaderboards_competition ON public.event_leaderboards(competition_id);

-- ─── UPDATED_AT TRIGGERS ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS trg_weigh_ins_updated_at ON public.athlete_weigh_ins;
CREATE TRIGGER trg_weigh_ins_updated_at BEFORE UPDATE ON public.athlete_weigh_ins FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_tatami_sessions_updated_at ON public.tatami_sessions;
CREATE TRIGGER trg_tatami_sessions_updated_at BEFORE UPDATE ON public.tatami_sessions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_protests_updated_at ON public.match_protests;
CREATE TRIGGER trg_protests_updated_at BEFORE UPDATE ON public.match_protests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_summons_updated_at ON public.officials_summons;
CREATE TRIGGER trg_summons_updated_at BEFORE UPDATE ON public.officials_summons FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_brackets_updated_at ON public.competition_brackets;
CREATE TRIGGER trg_brackets_updated_at BEFORE UPDATE ON public.competition_brackets FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_leaderboards_updated_at ON public.event_leaderboards;
CREATE TRIGGER trg_leaderboards_updated_at BEFORE UPDATE ON public.event_leaderboards FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.athlete_weigh_ins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tatami_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_protests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.officials_summons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pss_data_feeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_brackets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_leaderboards ENABLE ROW LEVEL SECURITY;

-- Weigh-ins: authenticated full access
DROP POLICY IF EXISTS "auth_all_weigh_ins" ON public.athlete_weigh_ins;
CREATE POLICY "auth_all_weigh_ins" ON public.athlete_weigh_ins FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Tatami sessions: authenticated full access, public read
DROP POLICY IF EXISTS "auth_all_tatami_sessions" ON public.tatami_sessions;
CREATE POLICY "auth_all_tatami_sessions" ON public.tatami_sessions FOR ALL TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_read_tatami_sessions" ON public.tatami_sessions;
CREATE POLICY "public_read_tatami_sessions" ON public.tatami_sessions FOR SELECT TO public USING (true);

-- Protests: authenticated full access
DROP POLICY IF EXISTS "auth_all_protests" ON public.match_protests;
CREATE POLICY "auth_all_protests" ON public.match_protests FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Summons: authenticated full access
DROP POLICY IF EXISTS "auth_all_summons" ON public.officials_summons;
CREATE POLICY "auth_all_summons" ON public.officials_summons FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- PSS feeds: authenticated full access, public read
DROP POLICY IF EXISTS "auth_all_pss_feeds" ON public.pss_data_feeds;
CREATE POLICY "auth_all_pss_feeds" ON public.pss_data_feeds FOR ALL TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_read_pss_feeds" ON public.pss_data_feeds;
CREATE POLICY "public_read_pss_feeds" ON public.pss_data_feeds FOR SELECT TO public USING (true);

-- Brackets: authenticated full access, public read
DROP POLICY IF EXISTS "auth_all_brackets" ON public.competition_brackets;
CREATE POLICY "auth_all_brackets" ON public.competition_brackets FOR ALL TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_read_brackets" ON public.competition_brackets;
CREATE POLICY "public_read_brackets" ON public.competition_brackets FOR SELECT TO public USING (true);

-- Leaderboards: authenticated full access, public read published
DROP POLICY IF EXISTS "auth_all_leaderboards" ON public.event_leaderboards;
CREATE POLICY "auth_all_leaderboards" ON public.event_leaderboards FOR ALL TO authenticated USING (true) WITH CHECK (true);
