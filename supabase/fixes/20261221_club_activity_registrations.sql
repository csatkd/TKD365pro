-- Inscriptions et présences des activités de club.
-- Distinct des inscriptions aux compétitions et des passages de grade.
-- À exécuter dans Supabase SQL Editor. Les inscriptions publiques restent hors périmètre.

BEGIN;

ALTER TYPE public.club_event_type ADD VALUE IF NOT EXISTS 'sortie_educative';
ALTER TYPE public.club_event_type ADD VALUE IF NOT EXISTS 'benevolat';
ALTER TYPE public.club_event_type ADD VALUE IF NOT EXISTS 'demonstration';
ALTER TYPE public.club_event_type ADD VALUE IF NOT EXISTS 'activite_communautaire';
ALTER TYPE public.club_event_type ADD VALUE IF NOT EXISTS 'culturelle';

ALTER TABLE public.club_events
  ADD COLUMN IF NOT EXISTS registration_open boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS registration_deadline timestamptz,
  ADD COLUMN IF NOT EXISTS target_audience text NOT NULL DEFAULT 'Membres actifs du club',
  ADD COLUMN IF NOT EXISTS registration_instructions text;

UPDATE public.club_events
SET max_participants = 0
WHERE max_participants IS NULL OR max_participants < 0;

ALTER TABLE public.club_events
  ALTER COLUMN max_participants SET DEFAULT 0,
  ALTER COLUMN max_participants SET NOT NULL;

CREATE TABLE IF NOT EXISTS public.club_event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.club_events(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.club_members(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'inscrit'
    CHECK (status IN ('inscrit', 'liste_attente', 'annule')),
  attendance_status text
    CHECK (attendance_status IS NULL OR attendance_status IN ('present', 'absent')),
  marked_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT club_event_registrations_event_member_unique UNIQUE (event_id, member_id)
);

CREATE INDEX IF NOT EXISTS club_event_registrations_club_event_status_idx
  ON public.club_event_registrations (club_id, event_id, status, created_at);
CREATE INDEX IF NOT EXISTS club_event_registrations_user_event_idx
  ON public.club_event_registrations (user_id, event_id);

-- Resolve management rights from the authenticated profile and trusted club link.
CREATE OR REPLACE FUNCTION public.ap_can_manage_club_activities(p_club_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND (
        COALESCE(p.is_super_admin, false)
        OR (
          p.role::text = 'club'
          AND (
            p.club_id::text = p_club_id::text
            OR EXISTS (
              SELECT 1
              FROM public.clubs c
              WHERE c.id = p_club_id
                AND c.created_by = p.id
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.ap_is_active_club_activity_member(p_club_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.club_members m
    WHERE m.club_id = p_club_id
      AND m.user_id = p_user_id
      AND m.member_status::text = 'actif'
  );
$$;

REVOKE ALL ON FUNCTION public.ap_can_manage_club_activities(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ap_is_active_club_activity_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ap_can_manage_club_activities(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_is_active_club_activity_member(uuid, uuid) TO authenticated;

-- One-time repair: old agenda rows carried manually entered/demo counters.
UPDATE public.club_events e
SET registered_count = (
  SELECT count(*)::integer
  FROM public.club_event_registrations r
  WHERE r.event_id = e.id
    AND r.status = 'inscrit'
);

-- Keep the displayed counter aligned even when an authorized SQL operation
-- changes registration rows outside the RPC implementation.
CREATE OR REPLACE FUNCTION public.ap_sync_club_event_registration_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_event_id uuid := COALESCE(NEW.event_id, OLD.event_id);
BEGIN
  UPDATE public.club_events e
  SET registered_count = (
    SELECT count(*)::integer
    FROM public.club_event_registrations r
    WHERE r.event_id = v_event_id
      AND r.status = 'inscrit'
  )
  WHERE e.id = v_event_id;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_club_event_registration_count ON public.club_event_registrations;
CREATE TRIGGER trg_sync_club_event_registration_count
  AFTER INSERT OR UPDATE OF status OR DELETE ON public.club_event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.ap_sync_club_event_registration_count();

CREATE OR REPLACE FUNCTION public.ap_guard_club_activity_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_registered integer;
BEGIN
  IF NEW.max_participants IS NULL OR NEW.max_participants < 0 THEN
    RAISE EXCEPTION 'La capacité doit être zéro ou un entier positif.';
  END IF;

  IF NEW.max_participants > 0 THEN
    SELECT count(*)::integer INTO v_registered
    FROM public.club_event_registrations r
    WHERE r.event_id = NEW.id AND r.status = 'inscrit';

    IF v_registered > NEW.max_participants THEN
      RAISE EXCEPTION 'La capacité ne peut pas être inférieure aux inscriptions déjà confirmées (%).', v_registered;
    END IF;
  END IF;
  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations r
  WHERE r.event_id = NEW.id AND r.status = 'inscrit';
  NEW.registered_count := COALESCE(v_registered, 0);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_club_activity_capacity ON public.club_events;
CREATE TRIGGER trg_guard_club_activity_capacity
  BEFORE INSERT OR UPDATE OF max_participants, registered_count ON public.club_events
  FOR EACH ROW EXECUTE FUNCTION public.ap_guard_club_activity_capacity();

CREATE OR REPLACE FUNCTION public.ap_promote_club_activity_waitlist()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_registered integer;
  v_waiting_id uuid;
BEGIN
  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations r
  WHERE r.event_id = NEW.id AND r.status = 'inscrit';

  LOOP
    EXIT WHEN NEW.max_participants > 0 AND v_registered >= NEW.max_participants;
    SELECT r.id INTO v_waiting_id
    FROM public.club_event_registrations r
    JOIN public.club_members m ON m.id = r.member_id
    WHERE r.event_id = NEW.id
      AND r.status = 'liste_attente'
      AND m.member_status::text = 'actif'
    ORDER BY r.created_at, r.id
    LIMIT 1
    FOR UPDATE OF r SKIP LOCKED;
    EXIT WHEN v_waiting_id IS NULL;

    UPDATE public.club_event_registrations
    SET status = 'inscrit', updated_at = now()
    WHERE id = v_waiting_id;
    v_registered := v_registered + 1;
    v_waiting_id := NULL;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_promote_club_activity_waitlist ON public.club_events;
CREATE TRIGGER trg_promote_club_activity_waitlist
  AFTER UPDATE OF max_participants ON public.club_events
  FOR EACH ROW
  WHEN (NEW.max_participants IS DISTINCT FROM OLD.max_participants)
  EXECUTE FUNCTION public.ap_promote_club_activity_waitlist();

REVOKE ALL ON FUNCTION public.ap_sync_club_event_registration_count() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ap_guard_club_activity_capacity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ap_promote_club_activity_waitlist() FROM PUBLIC, anon, authenticated;

-- Replace the old permissive policy that exposed every club's agenda to every
-- signed-in account. Members can see only their own club's event calendar.
DROP POLICY IF EXISTS "club_events_select" ON public.club_events;
DROP POLICY IF EXISTS club_events_select_scoped ON public.club_events;
CREATE POLICY club_events_select_scoped
  ON public.club_events FOR SELECT TO authenticated
  USING (
    public.ap_can_manage_club_activities(club_id)
    OR public.ap_is_active_club_activity_member(club_id, auth.uid())
  );

DROP POLICY IF EXISTS "club_events_insert" ON public.club_events;
DROP POLICY IF EXISTS club_events_insert_scoped ON public.club_events;
CREATE POLICY club_events_insert_scoped
  ON public.club_events FOR INSERT TO authenticated
  WITH CHECK (
    public.ap_can_manage_club_activities(club_id)
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "club_events_update" ON public.club_events;
DROP POLICY IF EXISTS club_events_update_scoped ON public.club_events;
CREATE POLICY club_events_update_scoped
  ON public.club_events FOR UPDATE TO authenticated
  USING (public.ap_can_manage_club_activities(club_id))
  WITH CHECK (public.ap_can_manage_club_activities(club_id));

DROP POLICY IF EXISTS "club_events_delete" ON public.club_events;
DROP POLICY IF EXISTS club_events_delete_scoped ON public.club_events;
CREATE POLICY club_events_delete_scoped
  ON public.club_events FOR DELETE TO authenticated
  USING (public.ap_can_manage_club_activities(club_id));

ALTER TABLE public.club_event_registrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS club_event_registrations_select_scoped ON public.club_event_registrations;
CREATE POLICY club_event_registrations_select_scoped
  ON public.club_event_registrations FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.ap_can_manage_club_activities(club_id)
  );

-- All changes to registration state must go through the atomic RPCs below.
REVOKE ALL ON public.club_event_registrations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.club_event_registrations TO authenticated;

CREATE OR REPLACE FUNCTION public.register_club_event_participant(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_event public.club_events%ROWTYPE;
  v_member_id uuid;
  v_existing public.club_event_registrations%ROWTYPE;
  v_status text;
  v_registered integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Connectez-vous pour vous inscrire.';
  END IF;

  SELECT * INTO v_event
  FROM public.club_events
  WHERE id = p_event_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette activité est introuvable.'; END IF;
  IF v_event.event_type::text NOT IN (
    'entrainement', 'reunion', 'stage', 'autre', 'sortie_educative',
    'benevolat', 'demonstration', 'activite_communautaire', 'culturelle'
  ) THEN
    RAISE EXCEPTION 'Les inscriptions de cette catégorie sont gérées dans un autre parcours.';
  END IF;
  IF v_event.event_status::text IN ('annule', 'termine')
    OR v_event.start_datetime <= now()
    OR NOT v_event.registration_open
    OR (v_event.registration_deadline IS NOT NULL AND v_event.registration_deadline < now()) THEN
    RAISE EXCEPTION 'Les inscriptions à cette activité sont fermées.';
  END IF;

  SELECT m.id INTO v_member_id
  FROM public.club_members m
  WHERE m.club_id = v_event.club_id
    AND m.user_id = v_user_id
    AND m.member_status::text = 'actif'
  ORDER BY m.created_at, m.id
  LIMIT 1;
  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Seuls les membres actifs du club peuvent s’inscrire.';
  END IF;

  SELECT * INTO v_existing
  FROM public.club_event_registrations
  WHERE event_id = p_event_id AND member_id = v_member_id
  FOR UPDATE;
  IF FOUND AND v_existing.status IN ('inscrit', 'liste_attente') THEN
    RETURN jsonb_build_object('status', v_existing.status, 'already_registered', true);
  END IF;

  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations
  WHERE event_id = p_event_id AND status = 'inscrit';

  v_status := CASE
    WHEN v_event.max_participants = 0 OR v_registered < v_event.max_participants THEN 'inscrit'
    ELSE 'liste_attente'
  END;

  IF v_existing.id IS NULL THEN
    INSERT INTO public.club_event_registrations (
      event_id, club_id, member_id, user_id, status
    ) VALUES (
      p_event_id, v_event.club_id, v_member_id, v_user_id, v_status
    );
  ELSE
    UPDATE public.club_event_registrations
    SET user_id = v_user_id,
        status = v_status,
        created_at = now(),
        attendance_status = NULL,
        marked_by = NULL,
        updated_at = now()
    WHERE id = v_existing.id;
  END IF;

  RETURN jsonb_build_object(
    'status', v_status,
    'registered_count', CASE WHEN v_status = 'inscrit' THEN v_registered + 1 ELSE v_registered END,
    'max_participants', v_event.max_participants
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_club_event_registration(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_event public.club_events%ROWTYPE;
  v_member_id uuid;
  v_registration public.club_event_registrations%ROWTYPE;
  v_promoted_id uuid;
  v_registered integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour annuler.'; END IF;
  SELECT * INTO v_event FROM public.club_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette activité est introuvable.'; END IF;
  IF v_event.start_datetime <= now() THEN
    RAISE EXCEPTION 'Une participation ne peut plus être annulée après le début de l’activité.';
  END IF;

  SELECT m.id INTO v_member_id
  FROM public.club_members m
  WHERE m.club_id = v_event.club_id AND m.user_id = v_user_id
  ORDER BY m.created_at, m.id
  LIMIT 1;
  SELECT * INTO v_registration
  FROM public.club_event_registrations
  WHERE event_id = p_event_id AND member_id = v_member_id
  FOR UPDATE;
  IF NOT FOUND OR v_registration.status = 'annule' THEN
    RETURN jsonb_build_object('status', 'annule', 'already_cancelled', true);
  END IF;

  UPDATE public.club_event_registrations
  SET status = 'annule', attendance_status = NULL, updated_at = now()
  WHERE id = v_registration.id;

  IF v_registration.status = 'inscrit' THEN
    SELECT r.id INTO v_promoted_id
    FROM public.club_event_registrations r
    JOIN public.club_members m ON m.id = r.member_id
    WHERE r.event_id = p_event_id
      AND r.status = 'liste_attente'
      AND m.member_status::text = 'actif'
    ORDER BY r.created_at, r.id
    LIMIT 1
    FOR UPDATE OF r SKIP LOCKED;

    IF v_promoted_id IS NOT NULL THEN
      UPDATE public.club_event_registrations
      SET status = 'inscrit', updated_at = now()
      WHERE id = v_promoted_id;
    END IF;
  END IF;

  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations
  WHERE event_id = p_event_id AND status = 'inscrit';
  RETURN jsonb_build_object(
    'status', 'annule',
    'registered_count', v_registered,
    'promoted_from_waitlist', v_promoted_id IS NOT NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_club_event_attendance(
  p_registration_id uuid,
  p_attendance_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_registration public.club_event_registrations%ROWTYPE;
  v_event public.club_events%ROWTYPE;
BEGIN
  IF p_attendance_status IS NULL OR p_attendance_status NOT IN ('present', 'absent') THEN
    RAISE EXCEPTION 'Le statut de présence est invalide.';
  END IF;
  SELECT * INTO v_registration
  FROM public.club_event_registrations
  WHERE id = p_registration_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette inscription est introuvable.'; END IF;
  IF NOT public.ap_can_manage_club_activities(v_registration.club_id) THEN
    RAISE EXCEPTION 'Vous ne pouvez pas gérer les participants de ce club.';
  END IF;
  SELECT * INTO v_event FROM public.club_events WHERE id = v_registration.event_id;
  IF v_event.end_datetime > now() AND v_event.event_status::text <> 'termine' THEN
    RAISE EXCEPTION 'Les présences seront disponibles après l’activité.';
  END IF;
  IF v_registration.status <> 'inscrit' THEN
    RAISE EXCEPTION 'Seuls les participants inscrits peuvent recevoir un statut de présence.';
  END IF;

  UPDATE public.club_event_registrations
  SET attendance_status = p_attendance_status,
      marked_by = auth.uid(),
      updated_at = now()
  WHERE id = p_registration_id;
  RETURN jsonb_build_object('status', p_attendance_status, 'registration_id', p_registration_id);
END;
$$;

REVOKE ALL ON FUNCTION public.register_club_event_participant(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_club_event_registration(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_club_event_attendance(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_club_event_participant(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_club_event_registration(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_club_event_attendance(uuid, text) TO authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
