-- Candidate only: environment-neutral, derived from the development archive contract. No real migration.
BEGIN;
CREATE TABLE IF NOT EXISTS public.live_score_conflict_archive_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  local_action_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL,
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
  pairing_id uuid,
  discipline text NOT NULL CHECK (discipline IN ('kyorugi', 'poomsae', 'casse')),
  score_payload jsonb NOT NULL,
  pairing_snapshot jsonb,
  verification_note text NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT live_score_conflict_archive_actor_action_unique UNIQUE (actor_id, local_action_id),
  CONSTRAINT live_score_conflict_archive_payload_size CHECK (octet_length(score_payload::text) <= 65536),
  CONSTRAINT live_score_conflict_archive_pairing_size CHECK (
    pairing_snapshot IS NULL OR octet_length(pairing_snapshot::text) <= 24576
  )
);

CREATE INDEX IF NOT EXISTS live_score_conflict_archive_competition_time_idx
  ON public.live_score_conflict_archive_audit (competition_id, archived_at DESC);
CREATE INDEX IF NOT EXISTS live_score_conflict_archive_actor_time_idx
  ON public.live_score_conflict_archive_audit (actor_id, archived_at DESC);

ALTER TABLE public.live_score_conflict_archive_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.live_score_conflict_archive_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.live_score_conflict_archive_audit TO authenticated;
REVOKE ALL ON TABLE public.live_score_conflict_archive_audit FROM service_role;

DROP POLICY IF EXISTS live_score_conflict_archive_audit_federation_read
  ON public.live_score_conflict_archive_audit;
CREATE POLICY live_score_conflict_archive_audit_federation_read
  ON public.live_score_conflict_archive_audit
  FOR SELECT TO authenticated
  USING (public.phase375_federal_actor());

CREATE POLICY phase375_archive_read_cap ON public.live_score_conflict_archive_audit AS RESTRICTIVE FOR SELECT TO authenticated
 USING (public.phase375_federal_actor());
CREATE POLICY phase375_archive_anon_deny ON public.live_score_conflict_archive_audit AS RESTRICTIVE FOR ALL TO anon USING(false) WITH CHECK(false);
CREATE POLICY phase375_archive_insert_deny ON public.live_score_conflict_archive_audit AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(false);
CREATE POLICY phase375_archive_update_deny ON public.live_score_conflict_archive_audit AS RESTRICTIVE FOR UPDATE TO authenticated USING(false) WITH CHECK(false);
CREATE POLICY phase375_archive_delete_deny ON public.live_score_conflict_archive_audit AS RESTRICTIVE FOR DELETE TO authenticated USING(false);

CREATE OR REPLACE FUNCTION public.record_live_score_conflict_archive(
  p_action_id uuid,
  p_competition_id uuid,
  p_pairing_id uuid,
  p_discipline text,
  p_verified boolean,
  p_score_payload jsonb,
  p_pairing_snapshot jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_actor_role text;
  v_pairing_exists boolean := false;
  v_saved public.live_score_conflict_archive_audit;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentification requise' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id=v_actor_id AND p.is_active IS TRUE AND (p.is_super_admin IS TRUE OR (p.role='arbitre' AND p.is_independent_organizer IS NOT TRUE))) THEN
    RAISE EXCEPTION 'Seuls les arbitres actifs et super-administrateurs peuvent archiver ce conflit'
      USING ERRCODE = '42501';
  END IF;

  SELECT up.full_name, up.role::text
    INTO v_actor_name, v_actor_role
  FROM public.user_profiles up
  WHERE up.id = v_actor_id
    AND up.is_active = true
    AND (up.role = 'arbitre' OR up.is_super_admin = true);

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'Profil arbitre actif requis' USING ERRCODE = '42501';
  END IF;

  IF p_action_id IS NULL OR p_competition_id IS NULL OR p_discipline IS NULL
     OR p_discipline NOT IN ('kyorugi', 'poomsae', 'casse')
     OR p_verified IS DISTINCT FROM true
     OR p_score_payload IS NULL
     OR jsonb_typeof(p_score_payload) NOT IN ('object', 'array')
     OR octet_length(p_score_payload::text) > 65536
     OR (p_pairing_snapshot IS NOT NULL AND (
       jsonb_typeof(p_pairing_snapshot) <> 'object'
       OR octet_length(p_pairing_snapshot::text) > 24576
     )) THEN
    RAISE EXCEPTION 'Confirmation ou données de score invalides' USING ERRCODE = '22023';
  END IF;

  -- Confirmed, available assignment to the competition/discipline; mere referee role is insufficient.
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles u WHERE u.id=v_actor_id
      AND (u.is_super_admin IS TRUE OR EXISTS (
        SELECT 1 FROM public.referee_assignments r
        WHERE r.referee_id=u.id AND r.competition_id=p_competition_id
          AND r.discipline=p_discipline AND r.assignment_status::text='confirmed'
          AND r.availability_status='available'))
  ) THEN
    RAISE EXCEPTION 'Affectation officielle requise' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.competitions c WHERE c.id = p_competition_id) THEN
    RAISE EXCEPTION 'Compétition introuvable' USING ERRCODE = 'P0002';
  END IF;

  IF p_pairing_id IS NULL THEN
    IF p_pairing_snapshot IS NOT NULL THEN
      RAISE EXCEPTION 'Un score sans combat ne doit pas contenir de combat de référence'
        USING ERRCODE = '22023';
    END IF;
  ELSE
    CASE p_discipline
      WHEN 'kyorugi' THEN
        SELECT EXISTS (
          SELECT 1 FROM public.kyorugi_match_pairings p
          WHERE p.id = p_pairing_id AND p.competition_id = p_competition_id
        ) INTO v_pairing_exists;
      WHEN 'poomsae' THEN
        SELECT EXISTS (
          SELECT 1 FROM public.poomsae_match_pairings p
          WHERE p.id = p_pairing_id AND p.competition_id = p_competition_id
        ) INTO v_pairing_exists;
      WHEN 'casse' THEN
        SELECT EXISTS (
          SELECT 1 FROM public.casse_match_pairings p
          WHERE p.id = p_pairing_id AND p.competition_id = p_competition_id
        ) INTO v_pairing_exists;
    END CASE;

    IF NOT v_pairing_exists THEN
      RAISE EXCEPTION 'Le combat ne correspond pas à cette compétition et discipline'
        USING ERRCODE = 'P0002';
    END IF;
    IF p_pairing_snapshot->>'id' IS DISTINCT FROM p_pairing_id::text
       OR p_pairing_snapshot->>'competition_id' IS DISTINCT FROM p_competition_id::text THEN
      RAISE EXCEPTION 'Les informations enregistrées du combat ne correspondent pas'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.live_score_conflict_archive_audit (
    local_action_id,
    actor_id,
    actor_name,
    actor_role,
    competition_id,
    pairing_id,
    discipline,
    score_payload,
    pairing_snapshot,
    verification_note
  )
  VALUES (
    p_action_id,
    v_actor_id,
    COALESCE(NULLIF(btrim(v_actor_name), ''), 'Arbitre'),
    v_actor_role,
    p_competition_id,
    p_pairing_id,
    p_discipline,
    p_score_payload,
    p_pairing_snapshot,
    'Résultat officiel vérifié par l’arbitre; copie locale archivée sans synchronisation.'
  )
  ON CONFLICT (actor_id, local_action_id) DO NOTHING
  RETURNING * INTO v_saved;

  IF NOT FOUND THEN
    SELECT * INTO v_saved
    FROM public.live_score_conflict_archive_audit
    WHERE actor_id = v_actor_id AND local_action_id = p_action_id
    FOR UPDATE;

    IF v_saved.competition_id IS DISTINCT FROM p_competition_id
       OR v_saved.pairing_id IS DISTINCT FROM p_pairing_id
       OR v_saved.discipline IS DISTINCT FROM p_discipline
       OR v_saved.score_payload IS DISTINCT FROM p_score_payload
       OR v_saved.pairing_snapshot IS DISTINCT FROM p_pairing_snapshot THEN
      RAISE EXCEPTION 'Cet identifiant de score est déjà lié à une autre trace'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'audit_id', v_saved.id,
    'archived_at', v_saved.archived_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_live_score_conflict_archive(
  uuid, uuid, uuid, text, boolean, jsonb, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_live_score_conflict_archive(
  uuid, uuid, uuid, text, boolean, jsonb, jsonb
) TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_live_score_conflict_archive_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'L’historique des conflits de scores est immuable'
    USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION public.prevent_live_score_conflict_archive_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_live_score_conflict_archive_mutation
  ON public.live_score_conflict_archive_audit;
CREATE TRIGGER trg_prevent_live_score_conflict_archive_mutation
  BEFORE UPDATE OR DELETE ON public.live_score_conflict_archive_audit
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_live_score_conflict_archive_mutation();

COMMIT;
