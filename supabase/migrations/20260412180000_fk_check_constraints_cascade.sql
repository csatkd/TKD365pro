-- ============================================================
-- Migration: Comprehensive FK constraints, check constraints,
--            and cascade rules to prevent orphaned records
-- Timestamp: 20260412180000
-- ============================================================

-- ─── 1. participation_fees: payment amount constraints ───────────────────────

ALTER TABLE public.participation_fees
  ADD COLUMN IF NOT EXISTS amount_due NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(10,2) DEFAULT 0;

DO $$
BEGIN
  -- amount_due must be non-negative
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'participation_fees'
      AND constraint_name = 'chk_fees_amount_due_non_negative'
  ) THEN
    ALTER TABLE public.participation_fees
      ADD CONSTRAINT chk_fees_amount_due_non_negative CHECK (amount_due >= 0);
  END IF;

  -- amount_paid must be non-negative
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'participation_fees'
      AND constraint_name = 'chk_fees_amount_paid_non_negative'
  ) THEN
    ALTER TABLE public.participation_fees
      ADD CONSTRAINT chk_fees_amount_paid_non_negative CHECK (amount_paid >= 0);
  END IF;

  -- amount_paid cannot exceed amount_due
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'participation_fees'
      AND constraint_name = 'chk_fees_paid_lte_due'
  ) THEN
    ALTER TABLE public.participation_fees
      ADD CONSTRAINT chk_fees_paid_lte_due CHECK (amount_paid <= amount_due);
  END IF;

  -- NOTE: payment_status is typed as public.fee_payment_status (ENUM),
  -- so no additional CHECK constraint is needed — the ENUM enforces valid values.
END $$;

-- ─── 2. kyorugi_matches: score range constraints ─────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'kyorugi_matches'
      AND constraint_name = 'chk_match_red_score_range'
  ) THEN
    ALTER TABLE public.kyorugi_matches
      ADD CONSTRAINT chk_match_red_score_range CHECK (red_score >= 0 AND red_score <= 999);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'kyorugi_matches'
      AND constraint_name = 'chk_match_blue_score_range'
  ) THEN
    ALTER TABLE public.kyorugi_matches
      ADD CONSTRAINT chk_match_blue_score_range CHECK (blue_score >= 0 AND blue_score <= 999);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'kyorugi_matches'
      AND constraint_name = 'chk_match_winner_side_valid'
  ) THEN
    ALTER TABLE public.kyorugi_matches
      ADD CONSTRAINT chk_match_winner_side_valid
      CHECK (winner_side IN ('red', 'blue', 'draw', 'none', NULL));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'kyorugi_matches'
      AND constraint_name = 'chk_match_status_valid'
  ) THEN
    ALTER TABLE public.kyorugi_matches
      ADD CONSTRAINT chk_match_status_valid
      CHECK (match_status IN ('pending', 'in_progress', 'completed', 'cancelled', 'walkover', 'disqualified'));
  END IF;
END $$;

-- ─── 3. poomsae_scores: score range constraints ───────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'poomsae_scores'
      AND constraint_name = 'chk_poomsae_score_range'
  ) THEN
    ALTER TABLE public.poomsae_scores
      ADD CONSTRAINT chk_poomsae_score_range
      CHECK (final_score >= 0 AND final_score <= 10);
  END IF;
END $$;

-- ─── 4. event_registrations: status constraint ───────────────────────────────
-- NOTE: event_registrations uses public.registration_status ENUM for
-- registration_status; there is no payment_status column on this table.
-- The ENUM type enforces valid values — no additional CHECK constraint needed.

-- ─── 5. grade_passages: score range constraints ───────────────────────────────

-- NOTE: grade_passages uses public.exam_result ENUM ('reçu', 'ajourné', 'en attente')
-- for exam results. There is no numeric 'score' column on this table.
-- The ENUM type enforces valid values — no additional CHECK constraint needed.

-- ─── 6. match_protests: status constraint ────────────────────────────────────

-- NOTE: match_protests.protest_status is defined as TEXT with an inline CHECK constraint
-- in the table creation migration (20260412060000_competition_management_suite.sql):
-- CHECK (protest_status IN ('submitted', 'under_review', 'accepted', 'rejected', 'withdrawn'))
-- The inline CHECK already enforces valid values — no additional constraint needed here.

-- ─── 7. athlete_competition_entries: FK with cascade ─────────────────────────

DO $$
BEGIN
  -- FK: athlete_competition_entries → athletes (cascade delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'athlete_competition_entries'
      AND constraint_name = 'fk_ace_athlete_id'
  ) THEN
    ALTER TABLE public.athlete_competition_entries
      ADD CONSTRAINT fk_ace_athlete_id
      FOREIGN KEY (athlete_id) REFERENCES public.athletes(id) ON DELETE CASCADE;
  END IF;
END $$;

-- ─── 8. event_registrations: FK with cascade ─────────────────────────────────

DO $$
BEGIN
  -- FK: event_registrations → tkd_events (cascade delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'event_registrations'
      AND constraint_name = 'fk_er_event_id'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT fk_er_event_id
      FOREIGN KEY (event_id) REFERENCES public.tkd_events(id) ON DELETE CASCADE;
  END IF;

  -- NOTE: event_registrations has no athlete_id column — it uses user_id (UUID) for
  -- authenticated users and free-text fields (full_name, email) for public submissions.
  -- No athlete_id FK constraint is needed here.
END $$;

-- ─── 9. participation_fees: FK with cascade ───────────────────────────────────

DO $$
BEGIN
  -- FK: participation_fees → tkd_events (set null on delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'participation_fees'
      AND constraint_name = 'fk_pf_event_id'
  ) THEN
    ALTER TABLE public.participation_fees
      ADD CONSTRAINT fk_pf_event_id
      FOREIGN KEY (event_id) REFERENCES public.tkd_events(id) ON DELETE SET NULL;
  END IF;

  -- FK: participation_fees → athletes (set null on delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'participation_fees'
      AND constraint_name = 'fk_pf_athlete_id'
  ) THEN
    ALTER TABLE public.participation_fees
      ADD CONSTRAINT fk_pf_athlete_id
      FOREIGN KEY (athlete_id) REFERENCES public.athletes(id) ON DELETE SET NULL;
  END IF;

  -- FK: participation_fees → clubs (set null on delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'participation_fees'
      AND constraint_name = 'fk_pf_club_id'
  ) THEN
    ALTER TABLE public.participation_fees
      ADD CONSTRAINT fk_pf_club_id
      FOREIGN KEY (club_id) REFERENCES public.clubs(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ─── 10. kyorugi_matches: FK with cascade ────────────────────────────────────

DO $$
BEGIN
  -- FK: kyorugi_matches → competitions (cascade delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'kyorugi_matches'
      AND constraint_name = 'fk_km_competition_id'
  ) THEN
    ALTER TABLE public.kyorugi_matches
      ADD CONSTRAINT fk_km_competition_id
      FOREIGN KEY (competition_id) REFERENCES public.competitions(id) ON DELETE CASCADE;
  END IF;
END $$;

-- ─── 11. match_protests: FK with cascade ─────────────────────────────────────

DO $$
BEGIN
  -- FK: match_protests → kyorugi_matches (cascade delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'match_protests'
      AND constraint_name = 'fk_mp_match_id'
  ) THEN
    ALTER TABLE public.match_protests
      ADD CONSTRAINT fk_mp_match_id
      FOREIGN KEY (match_id) REFERENCES public.kyorugi_matches(id) ON DELETE CASCADE;
  END IF;
END $$;

-- ─── 12. event_leaderboards: FK with cascade ─────────────────────────────────

DO $$
BEGIN
  -- FK: event_leaderboards → competitions (cascade delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'event_leaderboards'
      AND constraint_name = 'fk_el_competition_id'
  ) THEN
    ALTER TABLE public.event_leaderboards
      ADD CONSTRAINT fk_el_competition_id
      FOREIGN KEY (competition_id) REFERENCES public.competitions(id) ON DELETE CASCADE;
  END IF;

  -- rank_position must be positive
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'event_leaderboards'
      AND constraint_name = 'chk_lb_rank_positive'
  ) THEN
    ALTER TABLE public.event_leaderboards
      ADD CONSTRAINT chk_lb_rank_positive CHECK (rank_position > 0);
  END IF;

  -- medal counts must be non-negative
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'event_leaderboards'
      AND constraint_name = 'chk_lb_medals_non_negative'
  ) THEN
    ALTER TABLE public.event_leaderboards
      ADD CONSTRAINT chk_lb_medals_non_negative
      CHECK (gold_medals >= 0 AND silver_medals >= 0 AND bronze_medals >= 0 AND total_points >= 0);
  END IF;
END $$;

-- ─── 13. notifications: FK with cascade ──────────────────────────────────────

DO $$
BEGIN
  -- FK: notifications → user_profiles (cascade delete)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'notifications'
      AND constraint_name = 'fk_notif_user_id'
  ) THEN
    ALTER TABLE public.notifications
      ADD CONSTRAINT fk_notif_user_id
      FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

-- ─── 14. audit_logs: FK with set null on delete ───────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'audit_logs'
      AND constraint_name = 'fk_audit_user_id'
  ) THEN
    ALTER TABLE public.audit_logs
      ADD CONSTRAINT fk_audit_user_id
      FOREIGN KEY (user_id) REFERENCES public.user_profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ─── 15. Indexes to support FK lookups ───────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_participation_fees_event_id   ON public.participation_fees(event_id);
CREATE INDEX IF NOT EXISTS idx_participation_fees_athlete_id ON public.participation_fees(athlete_id);
CREATE INDEX IF NOT EXISTS idx_participation_fees_club_id    ON public.participation_fees(club_id);
CREATE INDEX IF NOT EXISTS idx_participation_fees_status     ON public.participation_fees(payment_status);

CREATE INDEX IF NOT EXISTS idx_event_registrations_event_id   ON public.event_registrations(event_id);
-- NOTE: event_registrations has no athlete_id column; index removed.

CREATE INDEX IF NOT EXISTS idx_kyorugi_matches_competition_id ON public.kyorugi_matches(competition_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_matches_status         ON public.kyorugi_matches(match_status);

CREATE INDEX IF NOT EXISTS idx_match_protests_match_id        ON public.match_protests(match_id);
CREATE INDEX IF NOT EXISTS idx_match_protests_status          ON public.match_protests(protest_status);

CREATE INDEX IF NOT EXISTS idx_event_leaderboards_competition ON public.event_leaderboards(competition_id);
CREATE INDEX IF NOT EXISTS idx_event_leaderboards_published   ON public.event_leaderboards(is_published);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id          ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id             ON public.audit_logs(user_id);
