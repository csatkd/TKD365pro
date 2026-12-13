-- TKD365 — Restreindre l'accès aux profils et dossiers par rôle.
-- À exécuter après 20261213_fix_user_profiles_rls_recursion.sql.
-- Idempotent. Ne modifie ni ne supprime de données métier.

BEGIN;

-- Les comptes désactivés ne conservent pas les accès fédéraux.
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
      AND p.is_active = true
      AND (p.role IN ('federation', 'ligue')
           OR coalesce(p.is_super_admin, false)
           OR coalesce(p.is_admin, false))
  );
$$;

-- Les champs qui déterminent un accès ou une identité ne sont pas modifiables
-- par l'utilisateur lui-même depuis un formulaire de profil.
CREATE OR REPLACE FUNCTION public.guard_user_profile_security_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() = OLD.id AND NOT public.is_staff_user() AND (
    NEW.email IS DISTINCT FROM OLD.email OR
    NEW.tkd_code IS DISTINCT FROM OLD.tkd_code OR
    NEW.role IS DISTINCT FROM OLD.role OR
    NEW.is_active IS DISTINCT FROM OLD.is_active OR
    NEW.is_admin IS DISTINCT FROM OLD.is_admin OR
    NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin OR
    NEW.club_id IS DISTINCT FROM OLD.club_id OR
    NEW.ligue_id IS DISTINCT FROM OLD.ligue_id OR
    NEW.permission_overrides IS DISTINCT FROM OLD.permission_overrides OR
    NEW.role_config IS DISTINCT FROM OLD.role_config OR
    NEW.pin_hash IS DISTINCT FROM OLD.pin_hash OR
    NEW.super_admin_verified_at IS DISTINCT FROM OLD.super_admin_verified_at OR
    NEW.super_admin_granted_by IS DISTINCT FROM OLD.super_admin_granted_by OR
    NEW.account_locked IS DISTINCT FROM OLD.account_locked OR
    NEW.locked_at IS DISTINCT FROM OLD.locked_at OR
    NEW.failed_login_attempts IS DISTINCT FROM OLD.failed_login_attempts
  ) THEN
    RAISE EXCEPTION 'Modification de champs réservés au personnel autorisé'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_user_profile_security_fields() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_user_profile_security_fields ON public.user_profiles;
CREATE TRIGGER trg_guard_user_profile_security_fields
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_profile_security_fields();

-- Accès aux dossiers : le propriétaire ou un membre actif du même club.
-- La fonction SECURITY DEFINER lit seulement le lien de club nécessaire et
-- évite de réintroduire une récursion entre politiques RLS.
CREATE OR REPLACE FUNCTION public.is_club_dossier_accessible(p_dossier_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.club_competition_dossiers d
    JOIN public.user_profiles p ON p.id = auth.uid()
    WHERE d.id = p_dossier_id
      AND p.is_active = true
      AND p.role = 'club'
      AND (
        (d.submitted_by = p.id AND (
          d.club_id IS NULL OR
          d.club_id = NULLIF(p.club_id, '')::uuid
        ))
        OR (
          NULLIF(p.club_id, '') IS NOT NULL
          AND d.club_id = NULLIF(p.club_id, '')::uuid
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_club_dossier_accessible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_club_dossier_accessible(uuid) TO authenticated;

DROP POLICY IF EXISTS club_manage_own_dossiers ON public.club_competition_dossiers;
DROP POLICY IF EXISTS club_dossiers_select_scoped ON public.club_competition_dossiers;
DROP POLICY IF EXISTS club_dossiers_insert_scoped ON public.club_competition_dossiers;
DROP POLICY IF EXISTS club_dossiers_update_scoped ON public.club_competition_dossiers;
DROP POLICY IF EXISTS club_dossiers_delete_scoped ON public.club_competition_dossiers;

CREATE POLICY club_dossiers_select_scoped
  ON public.club_competition_dossiers FOR SELECT TO authenticated
  USING (public.is_staff_user() OR public.is_club_dossier_accessible(id));

CREATE POLICY club_dossiers_insert_scoped
  ON public.club_competition_dossiers FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR (
      submitted_by = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.user_profiles p
        WHERE p.id = auth.uid()
          AND p.is_active = true
          AND p.role = 'club'
          AND (
            public.club_competition_dossiers.club_id IS NULL
            OR public.club_competition_dossiers.club_id = NULLIF(p.club_id, '')::uuid
          )
      )
    )
  );

CREATE POLICY club_dossiers_update_scoped
  ON public.club_competition_dossiers FOR UPDATE TO authenticated
  USING (public.is_staff_user() OR public.is_club_dossier_accessible(id))
  WITH CHECK (
    public.is_staff_user()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = true
        AND p.role = 'club'
        AND (
          (submitted_by = p.id AND (
            public.club_competition_dossiers.club_id IS NULL
            OR public.club_competition_dossiers.club_id = NULLIF(p.club_id, '')::uuid
          ))
          OR (
            NULLIF(p.club_id, '') IS NOT NULL
            AND public.club_competition_dossiers.club_id = NULLIF(p.club_id, '')::uuid
          )
        )
    )
  );

CREATE POLICY club_dossiers_delete_scoped
  ON public.club_competition_dossiers FOR DELETE TO authenticated
  USING (public.is_staff_user() OR public.is_club_dossier_accessible(id));

-- Participant rows inherit the same owner/same-club boundary as their dossier.
DROP POLICY IF EXISTS crp_select_owner_or_staff ON public.club_registration_participants;
DROP POLICY IF EXISTS crp_insert_owner_or_staff ON public.club_registration_participants;
DROP POLICY IF EXISTS crp_update_delete_staff ON public.club_registration_participants;
DROP POLICY IF EXISTS crp_select_scoped ON public.club_registration_participants;
DROP POLICY IF EXISTS crp_insert_scoped ON public.club_registration_participants;
DROP POLICY IF EXISTS crp_update_scoped ON public.club_registration_participants;
DROP POLICY IF EXISTS crp_delete_scoped ON public.club_registration_participants;

CREATE POLICY crp_select_scoped
  ON public.club_registration_participants FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR public.is_club_dossier_accessible(dossier_id)
  );

CREATE POLICY crp_insert_scoped
  ON public.club_registration_participants FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR public.is_club_dossier_accessible(dossier_id)
  );

CREATE POLICY crp_update_scoped
  ON public.club_registration_participants FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    OR public.is_club_dossier_accessible(dossier_id)
  )
  WITH CHECK (
    public.is_staff_user()
    OR public.is_club_dossier_accessible(dossier_id)
  );

CREATE POLICY crp_delete_scoped
  ON public.club_registration_participants FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    OR public.is_club_dossier_accessible(dossier_id)
  );

-- Supprimer les anciennes politiques permissives de lecture des dossiers
-- athlètes. La lecture publique reste limitée aux profils explicitement publics.
CREATE OR REPLACE FUNCTION public.ap_can_read_athlete(p_athlete_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.athletes a
    LEFT JOIN public.user_profiles p ON p.id = auth.uid()
    WHERE a.id = p_athlete_id
      AND (
        public.is_staff_user()
        OR a.user_id = auth.uid()
        OR (
          p.is_active = true
          AND p.role = 'club'
          AND NULLIF(p.club_id, '')::uuid = a.club_id
        )
        OR (
          p.is_active = true
          AND p.role = 'coach'
          AND EXISTS (
            SELECT 1
            FROM public.coach_athlete_roster r
            WHERE r.coach_id = p.id
              AND r.athlete_id = a.id
              AND r.is_active = true
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.ap_can_read_athlete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_can_read_athlete(uuid) TO authenticated;

DROP POLICY IF EXISTS ap_authenticated_read ON public.athletes;
DROP POLICY IF EXISTS athletes_read_all ON public.athletes;
DROP POLICY IF EXISTS athletes_select_authenticated ON public.athletes;
DROP POLICY IF EXISTS registry_athletes_read ON public.athletes;
DROP POLICY IF EXISTS staff_read_all_athletes ON public.athletes;
DROP POLICY IF EXISTS athletes_federation_staff_all ON public.athletes;
DROP POLICY IF EXISTS club_staff_read_own_club_athletes ON public.athletes;
DROP POLICY IF EXISTS athletes_scoped_select ON public.athletes;
CREATE POLICY athletes_scoped_select
  ON public.athletes FOR SELECT TO authenticated
  USING (public.ap_can_read_athlete(id));

DROP POLICY IF EXISTS ap_club_insert ON public.athletes;
CREATE POLICY ap_club_insert
  ON public.athletes FOR INSERT TO authenticated
  WITH CHECK (
    public.ap_is_club_admin()
    AND club_id = public.ap_current_club_id()
  );

DROP POLICY IF EXISTS ap_club_update ON public.athletes;
CREATE POLICY ap_club_update
  ON public.athletes FOR UPDATE TO authenticated
  USING (
    public.ap_is_club_admin()
    AND club_id = public.ap_current_club_id()
  )
  WITH CHECK (
    public.ap_is_club_admin()
    AND club_id = public.ap_current_club_id()
  );

-- Coaches may only see/manage their active roster; club managers may manage
-- roster links only inside their own club; active federal staff may manage all.
CREATE OR REPLACE FUNCTION public.ap_can_manage_roster_entry(
  p_coach_id uuid,
  p_athlete_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.athletes a
    JOIN public.user_profiles actor ON actor.id = auth.uid()
    WHERE a.id = p_athlete_id
      AND actor.is_active = true
      AND NULLIF(actor.club_id, '') IS NOT NULL
      AND NULLIF(actor.club_id, '')::uuid = a.club_id
      AND (
        (actor.role = 'coach' AND p_coach_id = actor.id)
        OR (
          actor.role = 'club'
          AND EXISTS (
            SELECT 1 FROM public.user_profiles target_coach
            WHERE target_coach.id = p_coach_id
              AND target_coach.role = 'coach'
              AND target_coach.is_active = true
              AND target_coach.club_id = actor.club_id
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.ap_can_manage_roster_entry(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_can_manage_roster_entry(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS authenticated_view_roster ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coach_roster_select_all ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coach_roster_insert ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coach_roster_update ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coach_roster_delete ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coaches_manage_own_roster ON public.coach_athlete_roster;
DROP POLICY IF EXISTS federation_admin_manage_coach_roster ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coach_roster_select_scoped ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coach_roster_insert_scoped ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coach_roster_update_scoped ON public.coach_athlete_roster;
DROP POLICY IF EXISTS coach_roster_delete_scoped ON public.coach_athlete_roster;

CREATE POLICY coach_roster_select_scoped
  ON public.coach_athlete_roster FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_can_manage_roster_entry(coach_id, athlete_id)
  );

CREATE POLICY coach_roster_insert_scoped
  ON public.coach_athlete_roster FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_can_manage_roster_entry(coach_id, athlete_id)
  );

CREATE POLICY coach_roster_update_scoped
  ON public.coach_athlete_roster FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_can_manage_roster_entry(coach_id, athlete_id)
  )
  WITH CHECK (
    public.is_staff_user()
    OR public.ap_can_manage_roster_entry(coach_id, athlete_id)
  );

CREATE POLICY coach_roster_delete_scoped
  ON public.coach_athlete_roster FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    OR public.ap_can_manage_roster_entry(coach_id, athlete_id)
  );

-- La liste des clubs reste consultable pour l'annuaire. Les modifications
-- des clubs sont réservées au personnel fédéral ou à leur propre club.
DROP POLICY IF EXISTS federation_manage_clubs ON public.clubs;
DROP POLICY IF EXISTS clubs_update_own_club ON public.clubs;
CREATE POLICY clubs_update_own_club
  ON public.clubs FOR UPDATE TO authenticated
  USING (
    public.ap_is_club_admin()
    AND id = public.ap_current_club_id()
  )
  WITH CHECK (
    public.ap_is_club_admin()
    AND id = public.ap_current_club_id()
  );

COMMIT;
NOTIFY pgrst, 'reload schema';
