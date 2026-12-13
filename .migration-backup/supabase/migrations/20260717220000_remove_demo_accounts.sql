-- ============================================================
-- Migration: Remove All Demo/Test Accounts and Demo Data
-- Timestamp: 20260717220000
-- ============================================================
-- Removes all demo accounts created by previous migrations:
--   superadmin@tkd.tn, federation@tkd.tn, ligue@tkd.tn,
--   club@tkd.tn, coach@tkd.tn, arbitre@tkd.tn,
--   maitre@tkd.tn, athlete@tkd.tn, demo@tkd.tn,
--   test@tkd.tn, admin@tkd.tn
-- ============================================================

DO $$
DECLARE
  demo_emails TEXT[] := ARRAY[
    'superadmin@tkd.tn',
    'federation@tkd.tn',
    'ligue@tkd.tn',
    'club@tkd.tn',
    'coach@tkd.tn',
    'arbitre@tkd.tn',
    'maitre@tkd.tn',
    'athlete@tkd.tn',
    'demo@tkd.tn',
    'test@tkd.tn',
    'admin@tkd.tn'
  ];
  demo_ids UUID[];
BEGIN
  -- Collect IDs of all demo accounts
  SELECT ARRAY_AGG(id) INTO demo_ids
  FROM auth.users
  WHERE email = ANY(demo_emails);

  IF demo_ids IS NOT NULL AND array_length(demo_ids, 1) > 0 THEN

    -- Remove dependent records to avoid FK violations
    DELETE FROM public.notifications          WHERE user_id = ANY(demo_ids);
    DELETE FROM public.audit_logs             WHERE user_id = ANY(demo_ids);
    DELETE FROM public.audit_timeline_events  WHERE performed_by = ANY(demo_ids);
    DELETE FROM public.admin_audit_events     WHERE performed_by = ANY(demo_ids);
    DELETE FROM public.account_generation_logs WHERE generated_by = ANY(demo_ids);
    DELETE FROM public.staff_account_audit    WHERE staff_id = ANY(demo_ids);
    DELETE FROM public.user_invitations       WHERE invited_by = ANY(demo_ids);
    DELETE FROM public.user_permission_overrides WHERE user_id = ANY(demo_ids);
    DELETE FROM public.user_access_overrides  WHERE user_id = ANY(demo_ids);
    DELETE FROM public.notification_preferences WHERE user_id = ANY(demo_ids);
    DELETE FROM public.generated_credentials  WHERE created_by = ANY(demo_ids);
    DELETE FROM public.staff_email_verifications WHERE staff_id = ANY(demo_ids);
    DELETE FROM public.coach_athlete_roster   WHERE coach_id = ANY(demo_ids);
    DELETE FROM public.athlete_performance_metrics WHERE athlete_id = ANY(demo_ids);
    DELETE FROM public.athlete_competition_entries WHERE athlete_id = ANY(demo_ids);
    DELETE FROM public.poomsae_scores         WHERE athlete_id = ANY(demo_ids);
    DELETE FROM public.federation_staff       WHERE user_id = ANY(demo_ids);

    -- Remove user profiles
    DELETE FROM public.user_profiles WHERE id = ANY(demo_ids);

    -- Remove auth identities (avoids FK error on auth.users delete)
    DELETE FROM auth.identities WHERE user_id = ANY(demo_ids);

    -- Remove auth sessions
    DELETE FROM auth.sessions WHERE user_id = ANY(demo_ids);

    -- Remove auth refresh tokens
    DELETE FROM auth.refresh_tokens WHERE user_id = ANY(demo_ids);

    -- Finally remove auth users
    DELETE FROM auth.users WHERE id = ANY(demo_ids);

    RAISE NOTICE 'Removed % demo account(s) and associated data', array_length(demo_ids, 1);
  ELSE
    RAISE NOTICE 'No demo accounts found — nothing to remove';
  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Demo account removal warning: %', SQLERRM;
END $$;

-- Also clear demo/mock data from coach screen tables
DO $$
BEGIN
  -- Clear coach mock data (entries linked to no real user)
  DELETE FROM public.athlete_competition_entries
  WHERE notes IN ('Médaille or', 'Médaille argent', 'Médaille bronze')
    AND competition_name IN ('Championnat National 2026', 'Coupe de la Ligue 2026', 'Tournoi Régional Est');

  DELETE FROM public.athlete_performance_metrics
  WHERE period_label IN ('Mars 2026', 'Février 2026')
    AND period_year = 2026
    AND period_month IN (2, 3);

  RAISE NOTICE 'Coach screen mock data cleaned up';
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data cleanup warning: %', SQLERRM;
END $$;
