-- ═══════════════════════════════════════════════════════════════════════════════
-- TKD365 — Tables manquantes sans équivalent (à exécuter dans Supabase > SQL Editor)
--
-- Prérequis : exécuter d'abord 20261213_fix_user_profiles_rls_recursion.sql
-- (il crée public.is_staff_user() et les tables arbiter_availability_slots /
-- arbiter_conflicts).
--
-- Les autres tables manquantes référencées par les pages (events,
-- competition_registrations, match_slots, competition_tatamis,
-- weigh_in_records, live_competition_results, competition_draws,
-- tatami_match_schedule, casse_scores, …) n'ont PAS besoin d'être créées :
-- les pages ont été rebranchées sur les tables existantes équivalentes
-- (tkd_events, athlete_competition_entries, tatami_match_slots,
-- tatami_sessions, athlete_weigh_ins, competition_final_results,
-- competition_brackets, referee_casse_scores, …).
--
-- Ce script crée les 3 tables restantes, sans équivalent dans la base :
--   1. federations                    — profil de la fédération (Panneau admin › Fédération)
--   2. permission_matrix_overrides    — matrice des permissions par rôle (Rôles du staff)
--   3. club_registration_participants — lignes par catégorie d'un dossier club
--                                       (Portail compétitions clubs)
--
-- Le script est idempotent : il peut être relancé sans risque.
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. federations ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.federations (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  short_name     TEXT,
  country        TEXT,
  founded_year   INTEGER,
  president_name TEXT,
  secretary_name TEXT,
  email          TEXT,
  phone          TEXT,
  website        TEXT,
  address        TEXT,
  city           TEXT,
  logo_url       TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.federations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS federations_select_authenticated ON public.federations;
CREATE POLICY federations_select_authenticated ON public.federations
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS federations_write_staff ON public.federations;
CREATE POLICY federations_write_staff ON public.federations
  FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

-- La page lit une seule ligne (.single()) puis la met à jour : on crée la
-- ligne initiale si la table est vide. Les informations sont ensuite
-- modifiables depuis le Panneau admin › Fédération.
INSERT INTO public.federations (name)
SELECT 'Fédération Ivoirienne de Taekwondo'
WHERE NOT EXISTS (SELECT 1 FROM public.federations);

-- ─── 2. permission_matrix_overrides ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.permission_matrix_overrides (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role           TEXT NOT NULL,
  permission_key TEXT NOT NULL,
  is_granted     BOOLEAN NOT NULL,
  updated_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- cible du upsert(..., { onConflict: 'role,permission_key' })
  CONSTRAINT permission_matrix_overrides_role_permission_key UNIQUE (role, permission_key)
);

ALTER TABLE public.permission_matrix_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pmo_select_authenticated ON public.permission_matrix_overrides;
CREATE POLICY pmo_select_authenticated ON public.permission_matrix_overrides
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS pmo_write_staff ON public.permission_matrix_overrides;
CREATE POLICY pmo_write_staff ON public.permission_matrix_overrides
  FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

-- ─── 3. club_registration_participants ────────────────────────────────────────
-- Une ligne par catégorie inscrite dans un dossier club (club_competition_dossiers).
CREATE TABLE IF NOT EXISTS public.club_registration_participants (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id     UUID NOT NULL REFERENCES public.club_competition_dossiers(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_id    UUID REFERENCES public.competition_categories(id) ON DELETE SET NULL,
  category_name  TEXT,
  athlete_count  INTEGER NOT NULL DEFAULT 0 CHECK (athlete_count >= 0),
  coach_count    INTEGER NOT NULL DEFAULT 0 CHECK (coach_count >= 0),
  fee_amount     NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes          TEXT,
  reg_status     public.club_reg_status NOT NULL DEFAULT 'soumis',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_reg_participants_dossier
  ON public.club_registration_participants(dossier_id);
CREATE INDEX IF NOT EXISTS idx_club_reg_participants_competition
  ON public.club_registration_participants(competition_id);

ALTER TABLE public.club_registration_participants ENABLE ROW LEVEL SECURITY;

-- Le club qui a soumis le dossier peut lire / ajouter ses lignes ; le staff fédéral voit tout.
DROP POLICY IF EXISTS crp_select_owner_or_staff ON public.club_registration_participants;
CREATE POLICY crp_select_owner_or_staff ON public.club_registration_participants
  FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR EXISTS (
      SELECT 1 FROM public.club_competition_dossiers d
      WHERE d.id = dossier_id AND d.submitted_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS crp_insert_owner_or_staff ON public.club_registration_participants;
CREATE POLICY crp_insert_owner_or_staff ON public.club_registration_participants
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR EXISTS (
      SELECT 1 FROM public.club_competition_dossiers d
      WHERE d.id = dossier_id AND d.submitted_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS crp_update_delete_staff ON public.club_registration_participants;
CREATE POLICY crp_update_delete_staff ON public.club_registration_participants
  FOR ALL TO authenticated
  USING (public.is_staff_user())
  WITH CHECK (public.is_staff_user());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.federations,
  public.permission_matrix_overrides,
  public.club_registration_participants TO authenticated;

COMMIT;

-- Recharge le cache de schéma PostgREST pour que les nouvelles tables soient visibles immédiatement.
NOTIFY pgrst, 'reload schema';
