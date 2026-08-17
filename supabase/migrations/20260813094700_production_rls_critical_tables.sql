-- ═══════════════════════════════════════════════════════════════════════════════
-- PRODUCTION RLS — Tables critiques TKD365
-- Migration: 20260813094700
-- Objectif: Activer et renforcer les politiques RLS sur toutes les tables
--           critiques avant mise en production.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── Helper: s'assurer que RLS est activé sur une table ──────────────────────
-- (idempotent — ALTER TABLE ... ENABLE ROW LEVEL SECURITY est safe à répéter)

-- ══════════════════════════════════════════════════════════════════════════════
-- 1. PROFILES / USER_PROFILES
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user_profiles') THEN
    ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

-- user_profiles: chaque utilisateur voit son propre profil; le staff fédéral voit tout
DROP POLICY IF EXISTS "user_profiles_select_own_or_staff" ON public.user_profiles;
DROP POLICY IF EXISTS "user_profiles_update_own" ON public.user_profiles;
DROP POLICY IF EXISTS "user_profiles_insert_own" ON public.user_profiles;

CREATE POLICY "user_profiles_select_own_or_staff"
  ON public.user_profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
    )
  );

CREATE POLICY "user_profiles_update_own"
  ON public.user_profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "user_profiles_insert_own"
  ON public.user_profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

-- profiles table (alias)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    EXECUTE 'DROP POLICY IF EXISTS "profiles_select_own_or_staff" ON public.profiles';
    EXECUTE 'DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles';
    EXECUTE 'DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles';
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    EXECUTE $policy$
      CREATE POLICY "profiles_select_own_or_staff"
        ON public.profiles FOR SELECT
        TO authenticated
        USING (
          id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "profiles_update_own"
        ON public.profiles FOR UPDATE
        TO authenticated
        USING (id = auth.uid())
        WITH CHECK (id = auth.uid())
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "profiles_insert_own"
        ON public.profiles FOR INSERT
        TO authenticated
        WITH CHECK (id = auth.uid())
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 2. ATHLETES
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'athletes') THEN
    ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "athletes_select_authenticated" ON public.athletes;
DROP POLICY IF EXISTS "athletes_insert_staff_or_self" ON public.athletes;
DROP POLICY IF EXISTS "athletes_update_staff_or_self" ON public.athletes;
DROP POLICY IF EXISTS "athletes_delete_admin" ON public.athletes;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'athletes') THEN
    -- SELECT: tout utilisateur authentifié peut lire les athlètes (annuaire)
    EXECUTE $policy$
      CREATE POLICY "athletes_select_authenticated"
        ON public.athletes FOR SELECT
        TO authenticated
        USING (true)
    $policy$;

    -- INSERT: staff fédéral ou l'athlète lui-même
    EXECUTE $policy$
      CREATE POLICY "athletes_insert_staff_or_self"
        ON public.athletes FOR INSERT
        TO authenticated
        WITH CHECK (
          user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue', 'club', 'coach') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    -- UPDATE: staff fédéral ou l'athlète lui-même
    EXECUTE $policy$
      CREATE POLICY "athletes_update_staff_or_self"
        ON public.athletes FOR UPDATE
        TO authenticated
        USING (
          user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue', 'club', 'coach') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue', 'club', 'coach') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    -- DELETE: fédération uniquement
    EXECUTE $policy$
      CREATE POLICY "athletes_delete_admin"
        ON public.athletes FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 3. COMPETITIONS
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'competitions') THEN
    ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "competitions_select_public" ON public.competitions;
DROP POLICY IF EXISTS "competitions_insert_staff" ON public.competitions;
DROP POLICY IF EXISTS "competitions_update_staff" ON public.competitions;
DROP POLICY IF EXISTS "competitions_delete_admin" ON public.competitions;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'competitions') THEN
    -- SELECT: public (compétitions visibles par tous)
    EXECUTE $policy$
      CREATE POLICY "competitions_select_public"
        ON public.competitions FOR SELECT
        USING (true)
    $policy$;

    -- INSERT: staff fédéral uniquement
    EXECUTE $policy$
      CREATE POLICY "competitions_insert_staff"
        ON public.competitions FOR INSERT
        TO authenticated
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    -- UPDATE: staff fédéral uniquement
    EXECUTE $policy$
      CREATE POLICY "competitions_update_staff"
        ON public.competitions FOR UPDATE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    -- DELETE: fédération uniquement
    EXECUTE $policy$
      CREATE POLICY "competitions_delete_admin"
        ON public.competitions FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 4. COMPETITION_FINAL_RESULTS
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'competition_final_results') THEN
    ALTER TABLE public.competition_final_results ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "competition_final_results_select_public" ON public.competition_final_results;
DROP POLICY IF EXISTS "competition_final_results_insert_staff" ON public.competition_final_results;
DROP POLICY IF EXISTS "competition_final_results_update_staff" ON public.competition_final_results;
DROP POLICY IF EXISTS "competition_final_results_delete_admin" ON public.competition_final_results;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'competition_final_results') THEN
    EXECUTE $policy$
      CREATE POLICY "competition_final_results_select_public"
        ON public.competition_final_results FOR SELECT
        USING (true)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "competition_final_results_insert_staff"
        ON public.competition_final_results FOR INSERT
        TO authenticated
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue', 'arbitre') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "competition_final_results_update_staff"
        ON public.competition_final_results FOR UPDATE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "competition_final_results_delete_admin"
        ON public.competition_final_results FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 5. KYORUGI_FINAL_RESULTS
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'kyorugi_final_results') THEN
    ALTER TABLE public.kyorugi_final_results ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "kyorugi_final_results_select_public" ON public.kyorugi_final_results;
DROP POLICY IF EXISTS "kyorugi_final_results_insert_staff" ON public.kyorugi_final_results;
DROP POLICY IF EXISTS "kyorugi_final_results_update_staff" ON public.kyorugi_final_results;
DROP POLICY IF EXISTS "kyorugi_final_results_delete_admin" ON public.kyorugi_final_results;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'kyorugi_final_results') THEN
    EXECUTE $policy$
      CREATE POLICY "kyorugi_final_results_select_public"
        ON public.kyorugi_final_results FOR SELECT
        USING (true)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "kyorugi_final_results_insert_staff"
        ON public.kyorugi_final_results FOR INSERT
        TO authenticated
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue', 'arbitre') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "kyorugi_final_results_update_staff"
        ON public.kyorugi_final_results FOR UPDATE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "kyorugi_final_results_delete_admin"
        ON public.kyorugi_final_results FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 6. POOMSAE_FINAL_RESULTS
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'poomsae_final_results') THEN
    ALTER TABLE public.poomsae_final_results ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "poomsae_final_results_select_public" ON public.poomsae_final_results;
DROP POLICY IF EXISTS "poomsae_final_results_insert_staff" ON public.poomsae_final_results;
DROP POLICY IF EXISTS "poomsae_final_results_update_staff" ON public.poomsae_final_results;
DROP POLICY IF EXISTS "poomsae_final_results_delete_admin" ON public.poomsae_final_results;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'poomsae_final_results') THEN
    EXECUTE $policy$
      CREATE POLICY "poomsae_final_results_select_public"
        ON public.poomsae_final_results FOR SELECT
        USING (true)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "poomsae_final_results_insert_staff"
        ON public.poomsae_final_results FOR INSERT
        TO authenticated
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue', 'arbitre') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "poomsae_final_results_update_staff"
        ON public.poomsae_final_results FOR UPDATE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "poomsae_final_results_delete_admin"
        ON public.poomsae_final_results FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 7. CASSE_FINAL_RESULTS
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'casse_final_results') THEN
    ALTER TABLE public.casse_final_results ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "casse_final_results_select_public" ON public.casse_final_results;
DROP POLICY IF EXISTS "casse_final_results_insert_staff" ON public.casse_final_results;
DROP POLICY IF EXISTS "casse_final_results_update_staff" ON public.casse_final_results;
DROP POLICY IF EXISTS "casse_final_results_delete_admin" ON public.casse_final_results;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'casse_final_results') THEN
    EXECUTE $policy$
      CREATE POLICY "casse_final_results_select_public"
        ON public.casse_final_results FOR SELECT
        USING (true)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "casse_final_results_insert_staff"
        ON public.casse_final_results FOR INSERT
        TO authenticated
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue', 'arbitre') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "casse_final_results_update_staff"
        ON public.casse_final_results FOR UPDATE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "casse_final_results_delete_admin"
        ON public.casse_final_results FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 8. FEDERATION_RANKING_POINTS_HISTORY
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'federation_ranking_points_history') THEN
    ALTER TABLE public.federation_ranking_points_history ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "fed_ranking_points_select_authenticated" ON public.federation_ranking_points_history;
DROP POLICY IF EXISTS "fed_ranking_points_insert_staff" ON public.federation_ranking_points_history;
DROP POLICY IF EXISTS "fed_ranking_points_update_staff" ON public.federation_ranking_points_history;
DROP POLICY IF EXISTS "fed_ranking_points_delete_admin" ON public.federation_ranking_points_history;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'federation_ranking_points_history') THEN
    EXECUTE $policy$
      CREATE POLICY "fed_ranking_points_select_authenticated"
        ON public.federation_ranking_points_history FOR SELECT
        TO authenticated
        USING (true)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "fed_ranking_points_insert_staff"
        ON public.federation_ranking_points_history FOR INSERT
        TO authenticated
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "fed_ranking_points_update_staff"
        ON public.federation_ranking_points_history FOR UPDATE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "fed_ranking_points_delete_admin"
        ON public.federation_ranking_points_history FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 9. SCHEDULER_ASSIGNMENTS
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'scheduler_assignments') THEN
    ALTER TABLE public.scheduler_assignments ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "scheduler_assignments_select_staff" ON public.scheduler_assignments;
DROP POLICY IF EXISTS "scheduler_assignments_insert_staff" ON public.scheduler_assignments;
DROP POLICY IF EXISTS "scheduler_assignments_update_staff" ON public.scheduler_assignments;
DROP POLICY IF EXISTS "scheduler_assignments_delete_admin" ON public.scheduler_assignments;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'scheduler_assignments') THEN
    EXECUTE $policy$
      CREATE POLICY "scheduler_assignments_select_staff"
        ON public.scheduler_assignments FOR SELECT
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue', 'arbitre') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "scheduler_assignments_insert_staff"
        ON public.scheduler_assignments FOR INSERT
        TO authenticated
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "scheduler_assignments_update_staff"
        ON public.scheduler_assignments FOR UPDATE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "scheduler_assignments_delete_admin"
        ON public.scheduler_assignments FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 10. LIVE_STREAMS
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'live_streams') THEN
    ALTER TABLE public.live_streams ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "live_streams_select_public" ON public.live_streams;
DROP POLICY IF EXISTS "live_streams_insert_staff" ON public.live_streams;
DROP POLICY IF EXISTS "live_streams_update_staff" ON public.live_streams;
DROP POLICY IF EXISTS "live_streams_delete_admin" ON public.live_streams;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'live_streams') THEN
    -- SELECT: public (les streams sont visibles par tous)
    EXECUTE $policy$
      CREATE POLICY "live_streams_select_public"
        ON public.live_streams FOR SELECT
        USING (true)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "live_streams_insert_staff"
        ON public.live_streams FOR INSERT
        TO authenticated
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "live_streams_update_staff"
        ON public.live_streams FOR UPDATE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "live_streams_delete_admin"
        ON public.live_streams FOR DELETE
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 11. NOTIFICATIONS (sécurité: chaque user voit ses propres notifs)
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notifications') THEN
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
DROP POLICY IF EXISTS "notifications_insert_system" ON public.notifications;
DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notifications') THEN
    EXECUTE $policy$
      CREATE POLICY "notifications_select_own"
        ON public.notifications FOR SELECT
        TO authenticated
        USING (user_id = auth.uid())
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "notifications_insert_system"
        ON public.notifications FOR INSERT
        TO authenticated
        WITH CHECK (auth.uid() IS NOT NULL)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "notifications_update_own"
        ON public.notifications FOR UPDATE
        TO authenticated
        USING (user_id = auth.uid())
        WITH CHECK (user_id = auth.uid())
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "notifications_delete_own"
        ON public.notifications FOR DELETE
        TO authenticated
        USING (user_id = auth.uid())
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- 12. AUDIT_LOGS (lecture staff uniquement, écriture système)
-- ══════════════════════════════════════════════════════════════════════════════
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
    ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DROP POLICY IF EXISTS "audit_logs_select_staff" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_insert_authenticated" ON public.audit_logs;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
    EXECUTE $policy$
      CREATE POLICY "audit_logs_select_staff"
        ON public.audit_logs FOR SELECT
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.user_profiles p
            WHERE p.id = auth.uid()
              AND (p.role IN ('federation', 'ligue') OR p.is_super_admin = true OR p.is_admin = true)
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "audit_logs_insert_authenticated"
        ON public.audit_logs FOR INSERT
        TO authenticated
        WITH CHECK (auth.uid() IS NOT NULL)
    $policy$;
  END IF;
END $$;

-- ══════════════════════════════════════════════════════════════════════════════
-- COMMENTAIRE FINAL
-- ══════════════════════════════════════════════════════════════════════════════
-- Cette migration active et renforce les politiques RLS sur 12 tables critiques.
-- Toutes les politiques sont idempotentes (DROP IF EXISTS + CREATE).
-- Les tables inexistantes sont ignorées gracieusement (DO $$ BEGIN IF EXISTS).
-- Super admin et admin identifiés via colonnes booléennes is_super_admin/is_admin
-- (pas via l'enum federation_role qui ne contient pas ces valeurs).
-- ══════════════════════════════════════════════════════════════════════════════
