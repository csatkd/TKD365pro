-- ═══════════════════════════════════════════════════════════════════════════════
-- TKD365 — Correctif base de données (à exécuter dans Supabase > SQL Editor)
--
-- 1. Supprime la récursion infinie des politiques RLS sur public.user_profiles
--    (erreur 42P17 « infinite recursion detected in policy for relation
--    user_profiles »). La politique « user_profiles_select_own_or_staff »
--    interrogeait user_profiles depuis sa propre politique ; toute requête qui
--    touche user_profiles (directement ou via la politique d'une autre table)
--    échouait.
-- 2. Crée les tables arbiter_availability_slots / arbiter_conflicts dont la
--    migration 20260727175100 n'a jamais été appliquée.
--
-- Le script est idempotent : il peut être relancé sans risque.
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. Fonctions d'aide SECURITY DEFINER (contournent la RLS, pas de récursion) ──
CREATE OR REPLACE FUNCTION public.is_staff_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND (p.role IN ('federation', 'ligue')
           OR coalesce(p.is_super_admin, false)
           OR coalesce(p.is_admin, false))
  );
$$;

REVOKE ALL ON FUNCTION public.is_staff_user() FROM public;
GRANT EXECUTE ON FUNCTION public.is_staff_user() TO anon, authenticated;

-- ─── 2. Remise à plat des politiques de user_profiles ─────────────────────────
-- Plusieurs migrations successives ont empilé des politiques sur cette table ;
-- on les supprime toutes puis on recrée un jeu minimal sans auto-référence.
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_profiles'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.user_profiles', pol.policyname);
  END LOOP;
END $$;

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_profiles_select_own_or_staff"
  ON public.user_profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_staff_user());

CREATE POLICY "user_profiles_insert_own"
  ON public.user_profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

CREATE POLICY "user_profiles_update_own"
  ON public.user_profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "user_profiles_update_staff"
  ON public.user_profiles FOR UPDATE
  TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

-- ─── 3. Tables arbitres manquantes (migration 20260727175100) ─────────────────
CREATE TABLE IF NOT EXISTS public.arbiter_availability_slots (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  arbiter_id     uuid NOT NULL REFERENCES public.arbiters(id) ON DELETE CASCADE,
  competition_id uuid REFERENCES public.competitions(id) ON DELETE SET NULL,
  tatami_number  integer,
  date_start     timestamptz NOT NULL,
  date_end       timestamptz NOT NULL,
  status         text NOT NULL DEFAULT 'disponible' CHECK (status IN ('disponible','indisponible','sous_reserve')),
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT arbiter_availability_slots_dates_check CHECK (date_end > date_start)
);
ALTER TABLE public.arbiter_availability_slots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "arbiter_avail_select" ON public.arbiter_availability_slots;
DROP POLICY IF EXISTS "arbiter_avail_write"  ON public.arbiter_availability_slots;
CREATE POLICY "arbiter_avail_select" ON public.arbiter_availability_slots
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "arbiter_avail_write" ON public.arbiter_availability_slots
  FOR ALL TO authenticated USING (public.is_staff_user()) WITH CHECK (public.is_staff_user());
CREATE INDEX IF NOT EXISTS idx_arbiter_avail_arbiter     ON public.arbiter_availability_slots(arbiter_id);
CREATE INDEX IF NOT EXISTS idx_arbiter_avail_competition ON public.arbiter_availability_slots(competition_id);
CREATE INDEX IF NOT EXISTS idx_arbiter_avail_dates       ON public.arbiter_availability_slots(date_start, date_end);

CREATE TABLE IF NOT EXISTS public.arbiter_conflicts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  arbiter_id       uuid NOT NULL REFERENCES public.arbiters(id) ON DELETE CASCADE,
  athlete_name     text NOT NULL,
  athlete_club     text,
  athlete_ligue    text,
  conflict_type    text NOT NULL DEFAULT 'club' CHECK (conflict_type IN ('club','ligue','family','personal','other')),
  competition_id   uuid REFERENCES public.competitions(id) ON DELETE SET NULL,
  is_active        boolean NOT NULL DEFAULT true,
  resolution_notes text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.arbiter_conflicts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "arbiter_conflicts_select" ON public.arbiter_conflicts;
DROP POLICY IF EXISTS "arbiter_conflicts_write"  ON public.arbiter_conflicts;
CREATE POLICY "arbiter_conflicts_select" ON public.arbiter_conflicts
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "arbiter_conflicts_write" ON public.arbiter_conflicts
  FOR ALL TO authenticated USING (public.is_staff_user()) WITH CHECK (public.is_staff_user());
CREATE INDEX IF NOT EXISTS idx_arbiter_conflicts_arbiter     ON public.arbiter_conflicts(arbiter_id);
CREATE INDEX IF NOT EXISTS idx_arbiter_conflicts_competition ON public.arbiter_conflicts(competition_id);

COMMIT;

-- Recharge le cache de schéma de l'API Supabase (nouvelles tables visibles tout de suite)
NOTIFY pgrst, 'reload schema';
