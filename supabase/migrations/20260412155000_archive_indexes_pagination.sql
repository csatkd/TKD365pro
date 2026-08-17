-- ─── Performance Indexes for Archive & Dashboard ─────────────────────────────
-- Adds indexes to frequently filtered columns to improve query performance
-- and support paginated result sets on competition archive and dashboard pages.

-- tatami_sessions: competition_id (used in live dashboard and archive filters)
CREATE INDEX IF NOT EXISTS idx_tatami_sessions_competition_id
  ON public.tatami_sessions (competition_id);

-- tatami_sessions: tatami_status (used in live dashboard active session filter)
CREATE INDEX IF NOT EXISTS idx_tatami_sessions_status
  ON public.tatami_sessions (tatami_status);

-- event_registrations: event_id (used in participation/attendance queries)
CREATE INDEX IF NOT EXISTS idx_event_registrations_event_id
  ON public.event_registrations (event_id);

-- event_registrations: user_id (used in per-user registration lookups)
CREATE INDEX IF NOT EXISTS idx_event_registrations_user_id
  ON public.event_registrations (user_id);

-- match_protests: match_id (used in protest resolution and audit exports)
CREATE INDEX IF NOT EXISTS idx_match_protests_match_id
  ON public.match_protests (match_id);

-- match_protests: competition_id (used in per-competition dispute exports)
CREATE INDEX IF NOT EXISTS idx_match_protests_competition_id
  ON public.match_protests (competition_id);

-- match_protests: status (used in open/resolved protest filters)
CREATE INDEX IF NOT EXISTS idx_match_protests_status
  ON public.match_protests (protest_status);

-- competitions: type + status (used in archive type/status filters)
CREATE INDEX IF NOT EXISTS idx_competitions_type_status
  ON public.competitions (comp_type, status);

-- competitions: date_start (used in date range filters and ordering)
CREATE INDEX IF NOT EXISTS idx_competitions_date_start
  ON public.competitions (date_start DESC);

-- competition_outcomes: competition_id (used in bracket result lookups)
CREATE INDEX IF NOT EXISTS idx_competition_outcomes_competition_id
  ON public.competition_outcomes (competition_id);

-- competition_outcomes: is_final (used in final score exports)
CREATE INDEX IF NOT EXISTS idx_competition_outcomes_is_final
  ON public.competition_outcomes (competition_id, is_final)
  WHERE is_final = true;

-- event_checkins: event_id (used in attendance export queries)
CREATE INDEX IF NOT EXISTS idx_event_checkins_event_id
  ON public.event_checkins (event_id);

-- notifications: user_id + is_dismissed (used in TopBar notification fetch)
CREATE INDEX IF NOT EXISTS idx_notifications_user_id_dismissed
  ON public.notifications (user_id, is_dismissed, created_at DESC);

-- audit_timeline_events: created_at (used in timeline ordering)
CREATE INDEX IF NOT EXISTS idx_audit_timeline_events_created_at
  ON public.audit_timeline_events (created_at DESC);

-- participation_fees: event_id (used in fee management queries)
CREATE INDEX IF NOT EXISTS idx_participation_fees_event_id
  ON public.participation_fees (event_id);
