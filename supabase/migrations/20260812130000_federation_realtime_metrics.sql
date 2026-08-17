-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Federation Real-Time Metrics Dashboard
-- Views for exam pass rates, competition participants, belt funnel,
-- club activity, and staff workload — powered by audit_logs
-- Timestamp: 20260812130000
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── 1. Exam pass rates by belt grade ────────────────────────────────────────
DROP VIEW IF EXISTS public.v_exam_pass_rates_by_grade;
CREATE OR REPLACE VIEW public.v_exam_pass_rates_by_grade AS
SELECT
  COALESCE(bec.exam_grade, bec.current_belt, 'Inconnu') AS grade,
  COUNT(*) AS total_candidates,
  COUNT(*) FILTER (WHERE bec.exam_decision = 'reçu') AS passed,
  COUNT(*) FILTER (WHERE bec.exam_decision = 'ajourné') AS failed,
  COUNT(*) FILTER (WHERE bec.exam_decision = 'absent') AS absent,
  ROUND(
    COUNT(*) FILTER (WHERE bec.exam_decision = 'reçu')::numeric
    / NULLIF(COUNT(*) FILTER (WHERE bec.exam_decision IN ('reçu', 'ajourné')), 0) * 100,
    1
  ) AS pass_rate
FROM public.belt_exam_candidates bec
WHERE bec.exam_decision IS NOT NULL
GROUP BY COALESCE(bec.exam_grade, bec.current_belt, 'Inconnu')
ORDER BY pass_rate DESC NULLS LAST;

-- ─── 2. Competition participant counts ───────────────────────────────────────
DROP VIEW IF EXISTS public.v_competition_participant_counts;
CREATE OR REPLACE VIEW public.v_competition_participant_counts AS
SELECT
  c.id AS competition_id,
  c.name AS competition_name,
  COALESCE(c.comp_type::text, 'Kyorugi') AS discipline,
  c.status,
  c.date_start,
  COALESCE(
    (SELECT COUNT(*) FROM public.kyorugi_registrations kr WHERE kr.competition_id = c.id AND kr.registration_status NOT IN ('cancelled', 'rejected')),
    0
  ) +
  COALESCE(
    (SELECT COUNT(*) FROM public.poomsae_registrations pr WHERE pr.competition_id = c.id AND pr.registration_status NOT IN ('cancelled', 'rejected')),
    0
  ) AS total_participants,
  COALESCE(c.athlete_limit, c.capacity, 0) AS capacity
FROM public.competitions c
WHERE (c.date_start = '' OR c.date_start IS NULL OR c.date_start::date >= (NOW() - INTERVAL '6 months')::date)
ORDER BY c.date_start DESC;

-- ─── 3. Belt progression funnel ──────────────────────────────────────────────
DROP VIEW IF EXISTS public.v_belt_progression_funnel;
CREATE OR REPLACE VIEW public.v_belt_progression_funnel AS
WITH belt_order AS (
  SELECT unnest(ARRAY[
    'blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge',
    '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'
  ]::public.belt_id[]) AS belt,
  generate_series(1, 12) AS belt_rank
)
SELECT
  bo.belt::text AS belt,
  bo.belt_rank,
  COUNT(a.id) AS athlete_count
FROM belt_order bo
LEFT JOIN public.athletes a ON a.belt = bo.belt
GROUP BY bo.belt, bo.belt_rank
ORDER BY bo.belt_rank;

-- ─── 4. Club activity metrics ────────────────────────────────────────────────
DROP VIEW IF EXISTS public.v_club_activity_metrics;
CREATE OR REPLACE VIEW public.v_club_activity_metrics AS
SELECT
  c.id AS club_id,
  c.name AS club_name,
  COALESCE(c.ligue_name, '') AS ligue,
  COALESCE(c.status, 'actif') AS status,
  -- Athlete count
  (SELECT COUNT(*) FROM public.athletes a WHERE a.club = c.id::text) AS athlete_count,
  -- Audit log activity (last 30 days)
  (SELECT COUNT(*) FROM public.audit_logs al
   WHERE al.details->>'club_id' = c.id::text
     AND al.created_at >= NOW() - INTERVAL '30 days') AS audit_actions_30d,
  -- Exam candidates
  (SELECT COUNT(*) FROM public.belt_exam_candidates bec
   WHERE bec.club_name = c.name
     AND bec.created_at >= NOW() - INTERVAL '90 days') AS exam_candidates_90d,
  -- Competition entries
  (SELECT COUNT(*) FROM public.kyorugi_registrations kr
   WHERE kr.club_id = c.id
     AND kr.created_at >= NOW() - INTERVAL '90 days') AS competition_entries_90d,
  c.created_at
FROM public.clubs c
WHERE COALESCE(c.status::text, 'actif') != 'suspendu'
ORDER BY athlete_count DESC NULLS LAST;

-- ─── 5. Staff workload from audit trails ─────────────────────────────────────
DROP VIEW IF EXISTS public.v_staff_workload_audit;
CREATE OR REPLACE VIEW public.v_staff_workload_audit AS
SELECT
  al.user_id,
  al.user_name,
  al.user_role,
  COUNT(*) AS total_actions,
  COUNT(*) FILTER (WHERE al.created_at >= NOW() - INTERVAL '7 days') AS actions_7d,
  COUNT(*) FILTER (WHERE al.created_at >= NOW() - INTERVAL '30 days') AS actions_30d,
  COUNT(*) FILTER (WHERE al.action_type = 'approve') AS approvals,
  COUNT(*) FILTER (WHERE al.action_type = 'create') AS creations,
  COUNT(*) FILTER (WHERE al.action_type = 'update') AS updates,
  COUNT(*) FILTER (WHERE al.action_type = 'reject') AS rejections,
  MAX(al.created_at) AS last_action_at,
  COUNT(*) FILTER (WHERE al.status = 'error') AS error_count
FROM public.audit_logs al
WHERE al.user_id IS NOT NULL
  AND al.created_at >= NOW() - INTERVAL '90 days'
GROUP BY al.user_id, al.user_name, al.user_role
ORDER BY actions_30d DESC NULLS LAST;

-- ─── 6. Federation KPI summary ───────────────────────────────────────────────
DROP VIEW IF EXISTS public.v_federation_metrics_summary;
CREATE OR REPLACE VIEW public.v_federation_metrics_summary AS
SELECT
  (SELECT COUNT(*) FROM public.athletes) AS total_athletes,
  (SELECT COUNT(*) FROM public.clubs WHERE COALESCE(status::text, 'actif') != 'suspendu') AS active_clubs,
  (SELECT COUNT(*) FROM public.competitions WHERE status IN ('à venir', 'en cours')) AS upcoming_competitions,
  (SELECT COUNT(*) FROM public.belt_exam_candidates WHERE exam_decision = 'reçu' AND created_at >= NOW() - INTERVAL '30 days') AS exams_passed_30d,
  (SELECT COUNT(*) FROM public.belt_exam_candidates WHERE exam_decision IS NOT NULL AND created_at >= NOW() - INTERVAL '30 days') AS exams_total_30d,
  (SELECT COUNT(*) FROM public.audit_logs WHERE created_at >= NOW() - INTERVAL '24 hours') AS audit_actions_24h,
  (SELECT COUNT(DISTINCT user_id) FROM public.audit_logs WHERE created_at >= NOW() - INTERVAL '24 hours') AS active_staff_24h;

-- ─── RLS: Views inherit base table RLS; grant select to authenticated ─────────
GRANT SELECT ON public.v_exam_pass_rates_by_grade TO authenticated;
GRANT SELECT ON public.v_competition_participant_counts TO authenticated;
GRANT SELECT ON public.v_belt_progression_funnel TO authenticated;
GRANT SELECT ON public.v_club_activity_metrics TO authenticated;
GRANT SELECT ON public.v_staff_workload_audit TO authenticated;
GRANT SELECT ON public.v_federation_metrics_summary TO authenticated;
