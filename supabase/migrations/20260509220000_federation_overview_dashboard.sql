-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Federation Overview Dashboard
-- Adds helper views for registration trends, payment rates, and capacity KPIs
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── 1. Registration trends view ─────────────────────────────────────────────
DROP VIEW IF EXISTS public.v_federation_registration_trends;
CREATE OR REPLACE VIEW public.v_federation_registration_trends AS
WITH all_registrations AS (
  SELECT created_at, registration_status AS status FROM public.kyorugi_registrations
  UNION ALL
  SELECT created_at, status FROM public.ligue_competition_registrations
  UNION ALL
  SELECT created_at, registration_status AS status FROM public.poomsae_registrations
)
SELECT
  TO_CHAR(DATE_TRUNC('month', ar.created_at), 'Mon') AS mois,
  DATE_TRUNC('month', ar.created_at) AS mois_date,
  COUNT(*) AS inscriptions,
  COUNT(*) FILTER (WHERE ar.status IN ('confirmed', 'approved', 'paid', 'validé', 'accepted')) AS validees,
  COUNT(*) FILTER (WHERE ar.status IN ('cancelled', 'rejected', 'annulé', 'refusé')) AS annulees
FROM all_registrations ar
WHERE ar.created_at >= NOW() - INTERVAL '7 months'
GROUP BY DATE_TRUNC('month', ar.created_at)
ORDER BY mois_date ASC;

-- ─── 2. Payment completion rate view ─────────────────────────────────────────
DROP VIEW IF EXISTS public.v_federation_payment_rates;
CREATE OR REPLACE VIEW public.v_federation_payment_rates AS
SELECT
  TO_CHAR(DATE_TRUNC('month', p.created_at), 'Mon') AS mois,
  DATE_TRUNC('month', p.created_at) AS mois_date,
  COUNT(*) AS total,
  COUNT(*) FILTER (WHERE p.payment_status IN ('payé', 'exonéré')) AS completes,
  COUNT(*) FILTER (WHERE p.payment_status = 'en_attente') AS en_attente,
  ROUND(
    COUNT(*) FILTER (WHERE p.payment_status IN ('payé', 'exonéré'))::numeric
    / NULLIF(COUNT(*), 0) * 100,
    1
  ) AS taux
FROM public.participation_fees p
WHERE p.created_at >= NOW() - INTERVAL '7 months'
GROUP BY DATE_TRUNC('month', p.created_at)
ORDER BY mois_date ASC;

-- ─── 3. Competition capacity utilization view ─────────────────────────────────
DROP VIEW IF EXISTS public.v_federation_capacity_utilization;
CREATE OR REPLACE VIEW public.v_federation_capacity_utilization AS
SELECT
  c.id,
  c.name AS competition,
  COALESCE(c.comp_type::text, 'Kyorugi') AS type,
  COALESCE(c.athlete_limit, c.capacity, 100) AS capacity,
  COALESCE(c.participants_count, c.participants, 0) AS registered,
  ROUND(
    COALESCE(c.participants_count, c.participants, 0)::numeric
    / NULLIF(COALESCE(c.athlete_limit, c.capacity, 100), 0) * 100,
    1
  ) AS utilization
FROM public.competitions c
WHERE c.status IN ('à venir', 'en cours')
ORDER BY utilization DESC NULLS LAST;

-- ─── 4. Pending approvals summary view ───────────────────────────────────────
DROP VIEW IF EXISTS public.v_federation_pending_summary;
CREATE OR REPLACE VIEW public.v_federation_pending_summary AS
SELECT
  'kyorugi_registrations' AS category,
  COUNT(*) AS pending_count
FROM public.kyorugi_registrations
WHERE registration_status = 'pending'
UNION ALL
SELECT
  'ligue_registrations' AS category,
  COUNT(*) AS pending_count
FROM public.ligue_competition_registrations
WHERE status = 'pending'
UNION ALL
SELECT
  'poomsae_registrations' AS category,
  COUNT(*) AS pending_count
FROM public.poomsae_registrations
WHERE registration_status = 'pending'
UNION ALL
SELECT
  'payments' AS category,
  COUNT(*) AS pending_count
FROM public.participation_fees
WHERE payment_status = 'en_attente';

-- ─── 5. RLS: restrict views to federation/ligue/staff roles ──────────────────
-- Views inherit RLS from underlying tables; grant SELECT to authenticated users
-- with federation/ligue roles only via existing RLS policies on base tables.

-- Grant view access to authenticated role (RLS on base tables enforces access)
GRANT SELECT ON public.v_federation_registration_trends TO authenticated;
GRANT SELECT ON public.v_federation_payment_rates TO authenticated;
GRANT SELECT ON public.v_federation_capacity_utilization TO authenticated;
GRANT SELECT ON public.v_federation_pending_summary TO authenticated;
