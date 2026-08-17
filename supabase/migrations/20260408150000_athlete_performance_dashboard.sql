-- ─── Athlete Performance Dashboard Tables ─────────────────────────────────────
-- Performance metrics and training recommendations for athlete dashboard

-- 1. Athlete Performance Metrics (monthly snapshots)
CREATE TABLE IF NOT EXISTS public.athlete_performance_metrics (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id      UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  period_label    TEXT NOT NULL DEFAULT '',
  period_month    INTEGER,
  period_year     INTEGER,
  wins            INTEGER DEFAULT 0,
  losses          INTEGER DEFAULT 0,
  draws           INTEGER DEFAULT 0,
  total_matches   INTEGER DEFAULT 0,
  win_rate        NUMERIC(5,2) DEFAULT 0,
  avg_score       NUMERIC(5,2) DEFAULT 0,
  poomsae_avg     NUMERIC(5,2) DEFAULT 0,
  attendance_rate NUMERIC(5,2) DEFAULT 0,
  sessions_attended INTEGER DEFAULT 0,
  sessions_total  INTEGER DEFAULT 0,
  notes           TEXT,
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_perf_metrics_athlete ON public.athlete_performance_metrics(athlete_id);
CREATE INDEX IF NOT EXISTS idx_perf_metrics_period ON public.athlete_performance_metrics(athlete_id, period_year, period_month);

ALTER TABLE public.athlete_performance_metrics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "perf_metrics_read" ON public.athlete_performance_metrics;
CREATE POLICY "perf_metrics_read"
  ON public.athlete_performance_metrics FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "perf_metrics_write" ON public.athlete_performance_metrics;
CREATE POLICY "perf_metrics_write"
  ON public.athlete_performance_metrics FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- 2. Training Recommendations
CREATE TABLE IF NOT EXISTS public.athlete_training_recommendations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id      UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT,
  category        TEXT DEFAULT 'technique',
  priority        TEXT DEFAULT 'medium',
  status          TEXT DEFAULT 'active',
  target_date     DATE,
  progress        INTEGER DEFAULT 0,
  coach_name      TEXT,
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_training_recs_athlete ON public.athlete_training_recommendations(athlete_id);

ALTER TABLE public.athlete_training_recommendations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "training_recs_read" ON public.athlete_training_recommendations;
CREATE POLICY "training_recs_read"
  ON public.athlete_training_recommendations FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "training_recs_write" ON public.athlete_training_recommendations;
CREATE POLICY "training_recs_write"
  ON public.athlete_training_recommendations FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- 3. Athlete Competition Participations (links athletes to competitions)
CREATE TABLE IF NOT EXISTS public.athlete_competition_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id      UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  competition_id  UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  competition_name TEXT NOT NULL DEFAULT '',
  competition_type TEXT DEFAULT 'Kyorugi',
  competition_date TEXT DEFAULT '',
  location        TEXT DEFAULT '',
  category        TEXT DEFAULT '',
  result          TEXT DEFAULT '',
  rank_position   INTEGER,
  notes           TEXT,
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_comp_entries_athlete ON public.athlete_competition_entries(athlete_id);

ALTER TABLE public.athlete_competition_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "comp_entries_read" ON public.athlete_competition_entries;
CREATE POLICY "comp_entries_read"
  ON public.athlete_competition_entries FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "comp_entries_write" ON public.athlete_competition_entries;
CREATE POLICY "comp_entries_write"
  ON public.athlete_competition_entries FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
