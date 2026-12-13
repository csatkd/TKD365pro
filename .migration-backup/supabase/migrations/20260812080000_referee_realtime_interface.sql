-- ─── Referee Realtime Interface ──────────────────────────────────────────────
-- Tables for bracket matchup display, live score entry, ring sync, auto-advance

-- 1. Referee ring sessions (one per ring/tatami per competition)
CREATE TABLE IF NOT EXISTS public.referee_ring_sessions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  ring_number         INTEGER NOT NULL,
  ring_name           TEXT,
  current_match_id    UUID,
  session_status      TEXT NOT NULL DEFAULT 'idle'
                        CHECK (session_status IN ('idle','active','paused','completed')),
  assigned_referee_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  synced_at           TIMESTAMPTZ DEFAULT now(),
  created_at          TIMESTAMPTZ DEFAULT now(),
  updated_at          TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_referee_ring_sessions_comp
  ON public.referee_ring_sessions(competition_id);
CREATE INDEX IF NOT EXISTS idx_referee_ring_sessions_status
  ON public.referee_ring_sessions(session_status);

-- 2. Bracket matchup queue per ring (ordered list of matches to fight)
CREATE TABLE IF NOT EXISTS public.referee_bracket_queue (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  ring_number     INTEGER NOT NULL,
  match_order     INTEGER NOT NULL DEFAULT 0,
  category_name   TEXT,
  round_name      TEXT,
  red_athlete     TEXT NOT NULL DEFAULT '',
  red_club        TEXT,
  blue_athlete    TEXT NOT NULL DEFAULT '',
  blue_club       TEXT,
  match_status    TEXT NOT NULL DEFAULT 'pending'
                    CHECK (match_status IN ('pending','in_progress','completed','bye')),
  red_score       INTEGER NOT NULL DEFAULT 0,
  blue_score      INTEGER NOT NULL DEFAULT 0,
  red_warnings    INTEGER NOT NULL DEFAULT 0,
  blue_warnings   INTEGER NOT NULL DEFAULT 0,
  red_advantages  INTEGER NOT NULL DEFAULT 0,
  blue_advantages INTEGER NOT NULL DEFAULT 0,
  winner          TEXT CHECK (winner IN ('red','blue','draw',NULL)),
  source_match_id UUID,
  next_match_id   UUID,
  advanced_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_referee_bracket_queue_comp_ring
  ON public.referee_bracket_queue(competition_id, ring_number, match_order);
CREATE INDEX IF NOT EXISTS idx_referee_bracket_queue_status
  ON public.referee_bracket_queue(match_status);

-- 3. Live score events log (append-only audit trail)
CREATE TABLE IF NOT EXISTS public.referee_score_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_match_id  UUID REFERENCES public.referee_bracket_queue(id) ON DELETE CASCADE,
  competition_id  UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  ring_number     INTEGER NOT NULL,
  event_type      TEXT NOT NULL
                    CHECK (event_type IN ('point','warning','advantage','deduction','timer_start','timer_stop','timer_reset','winner_set','match_complete')),
  athlete_side    TEXT CHECK (athlete_side IN ('red','blue',NULL)),
  delta           INTEGER DEFAULT 0,
  new_red_score   INTEGER,
  new_blue_score  INTEGER,
  new_red_warnings  INTEGER,
  new_blue_warnings INTEGER,
  new_red_advantages  INTEGER,
  new_blue_advantages INTEGER,
  recorded_by     UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  recorded_at     TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_referee_score_events_match
  ON public.referee_score_events(queue_match_id);
CREATE INDEX IF NOT EXISTS idx_referee_score_events_comp
  ON public.referee_score_events(competition_id, ring_number);

-- 4. Ring sync broadcast (latest state per ring, upserted on every score change)
CREATE TABLE IF NOT EXISTS public.referee_ring_sync (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  ring_number     INTEGER NOT NULL,
  current_match_id UUID REFERENCES public.referee_bracket_queue(id) ON DELETE SET NULL,
  red_athlete     TEXT,
  blue_athlete    TEXT,
  red_score       INTEGER NOT NULL DEFAULT 0,
  blue_score      INTEGER NOT NULL DEFAULT 0,
  red_warnings    INTEGER NOT NULL DEFAULT 0,
  blue_warnings   INTEGER NOT NULL DEFAULT 0,
  red_advantages  INTEGER NOT NULL DEFAULT 0,
  blue_advantages INTEGER NOT NULL DEFAULT 0,
  timer_secs      INTEGER NOT NULL DEFAULT 120,
  timer_running   BOOLEAN NOT NULL DEFAULT false,
  match_status    TEXT NOT NULL DEFAULT 'pending',
  synced_at       TIMESTAMPTZ DEFAULT now(),
  UNIQUE(competition_id, ring_number)
);

CREATE INDEX IF NOT EXISTS idx_referee_ring_sync_comp
  ON public.referee_ring_sync(competition_id);

-- ─── Enable RLS ───────────────────────────────────────────────────────────────
ALTER TABLE public.referee_ring_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_bracket_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_score_events   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_ring_sync      ENABLE ROW LEVEL SECURITY;

-- ─── RLS Policies ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "referee_ring_sessions_all" ON public.referee_ring_sessions;
CREATE POLICY "referee_ring_sessions_all"
  ON public.referee_ring_sessions FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "referee_bracket_queue_all" ON public.referee_bracket_queue;
CREATE POLICY "referee_bracket_queue_all"
  ON public.referee_bracket_queue FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "referee_score_events_all" ON public.referee_score_events;
CREATE POLICY "referee_score_events_all"
  ON public.referee_score_events FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "referee_ring_sync_all" ON public.referee_ring_sync;
CREATE POLICY "referee_ring_sync_all"
  ON public.referee_ring_sync FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- ─── Realtime ────────────────────────────────────────────────────────────────
ALTER PUBLICATION supabase_realtime ADD TABLE public.referee_bracket_queue;
ALTER PUBLICATION supabase_realtime ADD TABLE public.referee_ring_sync;
ALTER PUBLICATION supabase_realtime ADD TABLE public.referee_score_events;
