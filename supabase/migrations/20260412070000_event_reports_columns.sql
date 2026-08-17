-- Migration: Event Reports & Offline Session Support
-- Timestamp: 20260412070000

-- Ensure competition_brackets has needed columns for reports
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='competition_brackets' AND column_name='red_score') THEN
    ALTER TABLE public.competition_brackets ADD COLUMN red_score INTEGER DEFAULT NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='competition_brackets' AND column_name='blue_score') THEN
    ALTER TABLE public.competition_brackets ADD COLUMN blue_score INTEGER DEFAULT NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='competition_brackets' AND column_name='winner_side') THEN
    ALTER TABLE public.competition_brackets ADD COLUMN winner_side TEXT DEFAULT NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='competition_brackets' AND column_name='red_athlete_name') THEN
    ALTER TABLE public.competition_brackets ADD COLUMN red_athlete_name TEXT DEFAULT '';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='competition_brackets' AND column_name='blue_athlete_name') THEN
    ALTER TABLE public.competition_brackets ADD COLUMN blue_athlete_name TEXT DEFAULT '';
  END IF;
END $$;

-- Ensure event_leaderboards has needed columns
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='event_leaderboards' AND column_name='medal_type') THEN
    ALTER TABLE public.event_leaderboards ADD COLUMN medal_type TEXT DEFAULT NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='event_leaderboards' AND column_name='total_score') THEN
    ALTER TABLE public.event_leaderboards ADD COLUMN total_score INTEGER DEFAULT 0;
  END IF;
END $$;

-- Ensure athlete_weigh_ins has needed columns
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='athlete_weigh_ins' AND column_name='weigh_in_time') THEN
    ALTER TABLE public.athlete_weigh_ins ADD COLUMN weigh_in_time TIMESTAMPTZ DEFAULT NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='athlete_weigh_ins' AND column_name='weigh_in_status') THEN
    ALTER TABLE public.athlete_weigh_ins ADD COLUMN weigh_in_status TEXT NOT NULL DEFAULT 'pending' CHECK (weigh_in_status IN ('pending', 'passed', 'failed', 'no_show'));
  END IF;
END $$;

-- Ensure match_protests has submitted_at column
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='match_protests' AND column_name='submitted_at') THEN
    ALTER TABLE public.match_protests ADD COLUMN submitted_at TIMESTAMPTZ DEFAULT NOW();
  END IF;
END $$;

-- Ensure pss_data_feeds has is_active column
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='pss_data_feeds' AND column_name='is_active') THEN
    ALTER TABLE public.pss_data_feeds ADD COLUMN is_active BOOLEAN DEFAULT TRUE;
  END IF;
END $$;
