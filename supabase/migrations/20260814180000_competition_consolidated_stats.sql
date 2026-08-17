-- ─── Competition Consolidated Statistics ─────────────────────────────────────
-- This module reads from existing tables: kyorugi_registrations, poomsae_registrations,
-- casse_registrations, competition_categories, kyorugi_final_results, poomsae_final_results,
-- casse_final_results, kyorugi_match_pairings, poomsae_match_pairings, casse_match_pairings,
-- medical_incidents, athlete_forfeits, competition_protests, club_competition_standings,
-- competition_invoices, participation_fees
-- No new tables required — all data already exists in the schema.

-- ─── Performance Indexes ──────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_kyorugi_registrations_competition_id
  ON public.kyorugi_registrations(competition_id);

CREATE INDEX IF NOT EXISTS idx_poomsae_registrations_competition_id
  ON public.poomsae_registrations(competition_id);

CREATE INDEX IF NOT EXISTS idx_casse_registrations_competition_id
  ON public.casse_registrations(competition_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_final_results_competition_id
  ON public.kyorugi_final_results(competition_id);

CREATE INDEX IF NOT EXISTS idx_poomsae_final_results_competition_id
  ON public.poomsae_final_results(competition_id);

CREATE INDEX IF NOT EXISTS idx_casse_final_results_competition_id
  ON public.casse_final_results(competition_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_match_pairings_competition_id
  ON public.kyorugi_match_pairings(competition_id);

CREATE INDEX IF NOT EXISTS idx_poomsae_match_pairings_competition_id
  ON public.poomsae_match_pairings(competition_id);

CREATE INDEX IF NOT EXISTS idx_casse_match_pairings_competition_id
  ON public.casse_match_pairings(competition_id);

CREATE INDEX IF NOT EXISTS idx_medical_incidents_competition_id
  ON public.medical_incidents(competition_id);

CREATE INDEX IF NOT EXISTS idx_athlete_forfeits_competition_id
  ON public.athlete_forfeits(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_protests_competition_id
  ON public.competition_protests(competition_id);

CREATE INDEX IF NOT EXISTS idx_competition_invoices_competition_id
  ON public.competition_invoices(competition_id);

CREATE INDEX IF NOT EXISTS idx_club_competition_standings_competition_id
  ON public.club_competition_standings(competition_id);
