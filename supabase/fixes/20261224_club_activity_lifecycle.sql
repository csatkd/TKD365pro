-- Cycle de vie des activités extra-sportives des clubs.
-- À appliquer après 20261221_club_activity_registrations.sql
-- et 20261222_public_club_activity_registrations.sql.
-- Les compétitions et examens de grade restent dans leurs parcours dédiés.

BEGIN;

CREATE TABLE IF NOT EXISTS public.club_event_lifecycle_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.club_events(id) ON DELETE RESTRICT,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN (
    'confirmed', 'registration_opened', 'registration_closed', 'cancelled', 'completed'
  )),
  old_event_status text,
  new_event_status text,
  old_registration_open boolean,
  new_registration_open boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS club_event_lifecycle_audit_event_created_idx
  ON public.club_event_lifecycle_audit (event_id, created_at DESC);

ALTER TABLE public.club_event_lifecycle_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.club_event_lifecycle_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.club_event_lifecycle_audit TO authenticated;

DROP POLICY IF EXISTS club_event_lifecycle_audit_manager_select
  ON public.club_event_lifecycle_audit;
CREATE POLICY club_event_lifecycle_audit_manager_select
  ON public.club_event_lifecycle_audit FOR SELECT TO authenticated
  USING (public.ap_can_manage_club_activities(club_id));

CREATE OR REPLACE FUNCTION public.ap_is_club_activity_type(p_event_type text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT p_event_type IN (
    'entrainement', 'reunion', 'stage', 'autre', 'sortie_educative',
    'benevolat', 'demonstration', 'activite_communautaire', 'culturelle'
  );
$$;

CREATE OR REPLACE FUNCTION public.ap_guard_club_activity_event_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_old_status text;
  v_new_status text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF public.ap_is_club_activity_type(OLD.event_type::text)
       AND NOT public.ap_is_club_activity_type(NEW.event_type::text) THEN
      RAISE EXCEPTION 'Une activité ne peut pas être convertie en compétition ou en examen.';
    END IF;
    IF NOT public.ap_is_club_activity_type(OLD.event_type::text)
       AND public.ap_is_club_activity_type(NEW.event_type::text) THEN
      RAISE EXCEPTION 'Une compétition ou un examen ne peut pas être converti en activité.';
    END IF;
    IF OLD.event_type::text IS DISTINCT FROM NEW.event_type::text
       AND OLD.event_status::text <> 'planifie' THEN
      RAISE EXCEPTION 'Le type d’une activité ne peut plus être modifié après confirmation.';
    END IF;
    IF OLD.event_type::text IS DISTINCT FROM NEW.event_type::text
       AND EXISTS (
         SELECT 1 FROM public.club_event_registrations r WHERE r.event_id = OLD.id
       ) THEN
      RAISE EXCEPTION 'Le type ne peut pas être modifié après la première inscription.';
    END IF;
  END IF;

  IF NOT public.ap_is_club_activity_type(NEW.event_type::text) THEN
    RETURN NEW;
  END IF;

  v_new_status := NEW.event_status::text;

  IF TG_OP = 'INSERT' THEN
    IF v_new_status <> 'planifie' OR NEW.registration_open IS TRUE THEN
      RAISE EXCEPTION 'Une activité doit être créée en brouillon avec les inscriptions fermées.';
    END IF;
    IF NEW.end_datetime <= NEW.start_datetime THEN
      RAISE EXCEPTION 'La date de fin doit être postérieure à la date de début.';
    END IF;
    RETURN NEW;
  END IF;

  v_old_status := OLD.event_status::text;

  IF v_new_status IS DISTINCT FROM v_old_status THEN
    IF NOT public.ap_can_manage_club_activities(OLD.club_id) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Vous ne pouvez pas gérer cette activité.';
    END IF;

    IF v_old_status = 'planifie' AND v_new_status = 'confirme' THEN
      IF NEW.start_datetime <= now() OR NEW.end_datetime <= NEW.start_datetime THEN
        RAISE EXCEPTION 'Une activité ne peut être confirmée qu’avant son début et avec des dates valides.';
      END IF;
      IF NEW.registration_open IS TRUE THEN
        RAISE EXCEPTION 'Confirmez d’abord l’activité, puis ouvrez séparément les inscriptions.';
      END IF;
    ELSIF v_old_status IN ('planifie', 'confirme') AND v_new_status = 'annule' THEN
      IF OLD.start_datetime <= now() THEN
        RAISE EXCEPTION 'Une activité ne peut plus être annulée après son début.';
      END IF;
    ELSIF v_old_status = 'confirme' AND v_new_status = 'termine' THEN
      IF OLD.end_datetime > now() THEN
        RAISE EXCEPTION 'Une activité ne peut être clôturée qu’après sa fin.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Cette transition du cycle de vie n’est pas autorisée.';
    END IF;

    IF v_new_status IN ('annule', 'termine') AND NEW.registration_open IS TRUE THEN
      RAISE EXCEPTION 'Les inscriptions doivent être fermées avant cette transition.';
    END IF;
  END IF;

  IF v_old_status <> 'planifie' AND (
    NEW.title IS DISTINCT FROM OLD.title
    OR NEW.description IS DISTINCT FROM OLD.description
    OR NEW.start_datetime IS DISTINCT FROM OLD.start_datetime
    OR NEW.end_datetime IS DISTINCT FROM OLD.end_datetime
    OR NEW.location IS DISTINCT FROM OLD.location
    OR NEW.room IS DISTINCT FROM OLD.room
    OR NEW.max_participants IS DISTINCT FROM OLD.max_participants
    OR NEW.registration_deadline IS DISTINCT FROM OLD.registration_deadline
    OR NEW.registration_visibility IS DISTINCT FROM OLD.registration_visibility
    OR NEW.target_audience IS DISTINCT FROM OLD.target_audience
    OR NEW.registration_instructions IS DISTINCT FROM OLD.registration_instructions
  ) THEN
    RAISE EXCEPTION 'Les informations principales sont verrouillées après confirmation.';
  END IF;

  IF NEW.registration_open IS TRUE THEN
    IF v_new_status <> 'confirme'
       OR NEW.start_datetime <= now()
       OR (NEW.registration_deadline IS NOT NULL AND NEW.registration_deadline < now())
       OR (NEW.registration_deadline IS NOT NULL AND NEW.registration_deadline > NEW.start_datetime) THEN
      RAISE EXCEPTION 'Les inscriptions ne peuvent être ouvertes que pour une activité confirmée, à venir et avec une échéance valide.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_guard_club_activity_event_lifecycle()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_club_activity_event_lifecycle ON public.club_events;
CREATE TRIGGER trg_guard_club_activity_event_lifecycle
  BEFORE INSERT OR UPDATE ON public.club_events
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_guard_club_activity_event_lifecycle();

CREATE OR REPLACE FUNCTION public.ap_log_club_activity_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_action text;
BEGIN
  IF NOT public.ap_is_club_activity_type(NEW.event_type::text) THEN
    RETURN NEW;
  END IF;

  IF NEW.event_status::text IS DISTINCT FROM OLD.event_status::text THEN
    v_action := CASE NEW.event_status::text
      WHEN 'confirme' THEN 'confirmed'
      WHEN 'annule' THEN 'cancelled'
      WHEN 'termine' THEN 'completed'
    END;
  ELSIF NEW.registration_open IS DISTINCT FROM OLD.registration_open THEN
    v_action := CASE WHEN NEW.registration_open THEN 'registration_opened' ELSE 'registration_closed' END;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.club_event_lifecycle_audit (
    event_id, club_id, actor_id, action,
    old_event_status, new_event_status,
    old_registration_open, new_registration_open
  )
  VALUES (
    NEW.id, NEW.club_id, auth.uid(), v_action,
    OLD.event_status::text, NEW.event_status::text,
    OLD.registration_open, NEW.registration_open
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_log_club_activity_lifecycle()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_log_club_activity_lifecycle ON public.club_events;
CREATE TRIGGER trg_log_club_activity_lifecycle
  AFTER UPDATE OF event_status, registration_open ON public.club_events
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_log_club_activity_lifecycle();

CREATE OR REPLACE FUNCTION public.ap_guard_club_activity_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF public.ap_is_club_activity_type(OLD.event_type::text) THEN
    IF OLD.event_status::text <> 'planifie' THEN
      RAISE EXCEPTION 'Seule une activité encore planifiée peut être supprimée; annulez les autres activités.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.club_event_registrations r WHERE r.event_id = OLD.id
    ) THEN
      RAISE EXCEPTION 'Cette activité a déjà des inscriptions. Annulez-la pour conserver son historique.';
    END IF;
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_guard_club_activity_delete()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_club_activity_delete ON public.club_events;
CREATE TRIGGER trg_guard_club_activity_delete
  BEFORE DELETE ON public.club_events
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_guard_club_activity_delete();

CREATE OR REPLACE FUNCTION public.ap_guard_club_activity_registration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_event public.club_events%ROWTYPE;
  v_check_registration_window boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.event_id IS DISTINCT FROM OLD.event_id
    OR NEW.club_id IS DISTINCT FROM OLD.club_id
    OR NEW.member_id IS DISTINCT FROM OLD.member_id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.email IS DISTINCT FROM OLD.email
  ) THEN
    RAISE EXCEPTION 'L’activité et l’identité associées à une inscription ne peuvent pas être modifiées.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_check_registration_window := NEW.status IN ('inscrit', 'liste_attente');
  ELSIF TG_OP = 'UPDATE' THEN
    v_check_registration_window :=
      NEW.status IN ('inscrit', 'liste_attente')
      AND NEW.status IS DISTINCT FROM OLD.status;
  END IF;

  IF v_check_registration_window THEN
    SELECT * INTO v_event
    FROM public.club_events
    WHERE id = NEW.event_id;
    IF NOT FOUND
       OR NOT public.ap_is_club_activity_type(v_event.event_type::text)
       OR v_event.event_status::text <> 'confirme'
       OR NOT v_event.registration_open
       OR v_event.start_datetime <= now()
       OR (v_event.registration_deadline IS NOT NULL AND v_event.registration_deadline < now()) THEN
      RAISE EXCEPTION 'Cette activité n’accepte pas actuellement d’inscriptions.';
    END IF;

    IF NEW.member_id IS NOT NULL THEN
      IF NEW.user_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.club_members m
        WHERE m.id = NEW.member_id
          AND m.club_id = NEW.club_id
          AND m.user_id = NEW.user_id
          AND m.member_status::text = 'actif'
      ) THEN
        RAISE EXCEPTION 'Seul un membre actif du club peut être inscrit comme membre.';
      END IF;
    ELSIF NEW.user_id IS NOT NULL OR NEW.email IS NULL OR v_event.registration_visibility <> 'public' THEN
      RAISE EXCEPTION 'Une inscription invitée exige une activité publique et une adresse e-mail.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_guard_club_activity_registration()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_club_activity_registration ON public.club_event_registrations;
CREATE TRIGGER trg_guard_club_activity_registration
  BEFORE INSERT OR UPDATE ON public.club_event_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_guard_club_activity_registration();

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
  IF NEW.event_status::text <> 'confirme'
     OR NOT NEW.registration_open
     OR NEW.start_datetime <= now()
     OR (NEW.registration_deadline IS NOT NULL AND NEW.registration_deadline < now()) THEN
    RETURN NEW;
  END IF;

  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations r
  WHERE r.event_id = NEW.id AND r.status = 'inscrit';

  LOOP
    EXIT WHEN NEW.max_participants > 0 AND v_registered >= NEW.max_participants;
    SELECT r.id INTO v_waiting_id
    FROM public.club_event_registrations r
    LEFT JOIN public.club_members m ON m.id = r.member_id
    WHERE r.event_id = NEW.id
      AND r.status = 'liste_attente'
      AND (r.member_id IS NULL OR m.member_status::text = 'actif')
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

REVOKE ALL ON FUNCTION public.ap_promote_club_activity_waitlist()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_promote_club_activity_waitlist ON public.club_events;
CREATE TRIGGER trg_promote_club_activity_waitlist
  AFTER UPDATE OF max_participants, registration_open, event_status ON public.club_events
  FOR EACH ROW
  WHEN (
    NEW.max_participants IS DISTINCT FROM OLD.max_participants
    OR NEW.registration_open IS DISTINCT FROM OLD.registration_open
    OR NEW.event_status IS DISTINCT FROM OLD.event_status
  )
  EXECUTE FUNCTION public.ap_promote_club_activity_waitlist();

CREATE OR REPLACE FUNCTION public.ap_promote_one_club_activity_waitlisted(p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_event public.club_events%ROWTYPE;
  v_registered integer;
  v_waiting_id uuid;
BEGIN
  SELECT * INTO v_event
  FROM public.club_events
  WHERE id = p_event_id
  FOR UPDATE;
  IF NOT FOUND
     OR v_event.event_status::text IS DISTINCT FROM 'confirme'
     OR v_event.registration_open IS NOT TRUE
     OR v_event.start_datetime <= now()
     OR (v_event.registration_deadline IS NOT NULL AND v_event.registration_deadline < now()) THEN
    RETURN false;
  END IF;

  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations r
  WHERE r.event_id = p_event_id AND r.status = 'inscrit';
  IF v_event.max_participants > 0 AND v_registered >= v_event.max_participants THEN
    RETURN false;
  END IF;

  SELECT r.id INTO v_waiting_id
  FROM public.club_event_registrations r
  LEFT JOIN public.club_members m ON m.id = r.member_id
  WHERE r.event_id = p_event_id
    AND r.status = 'liste_attente'
    AND r.club_id = v_event.club_id
    AND (r.member_id IS NULL OR (m.member_status::text = 'actif' AND m.club_id=r.club_id AND m.user_id=r.user_id))
  ORDER BY r.created_at, r.id
  LIMIT 1
  FOR UPDATE OF r SKIP LOCKED;
  IF v_waiting_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.club_event_registrations
  SET status = 'inscrit', updated_at = now()
  WHERE id = v_waiting_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_promote_one_club_activity_waitlisted(uuid)
  FROM PUBLIC, anon, authenticated;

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
  v_promoted boolean := false;
  v_registered integer;
BEGIN
  IF v_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id=v_user_id AND p.is_active IS TRUE) THEN
    RAISE EXCEPTION 'Connectez-vous pour annuler.';
  END IF;

  SELECT * INTO v_event
  FROM public.club_events
  WHERE id = p_event_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cette activité est introuvable.';
  END IF;
  SELECT m.id INTO v_member_id
  FROM public.club_members m
  WHERE m.club_id = v_event.club_id
    AND m.user_id = v_user_id
  ORDER BY m.created_at, m.id
  LIMIT 1;

  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Accès réservé au membre de ce club.' USING ERRCODE='42501';
  END IF;
  IF v_event.start_datetime <= now() THEN
    RAISE EXCEPTION 'Une participation ne peut plus être annulée après le début de l’activité.';
  END IF;
  SELECT * INTO v_registration
  FROM public.club_event_registrations
  WHERE event_id = p_event_id
    AND member_id = v_member_id AND user_id = v_user_id AND club_id = v_event.club_id
  FOR UPDATE;
  IF NOT FOUND OR v_registration.status = 'annule' THEN
    RETURN jsonb_build_object('status', 'annule', 'already_cancelled', true);
  END IF;

  UPDATE public.club_event_registrations
  SET status = 'annule',
      attendance_status = NULL,
      updated_at = now()
  WHERE id = v_registration.id;

  IF v_registration.status = 'inscrit' THEN
    v_promoted := public.ap_promote_one_club_activity_waitlisted(p_event_id);
  END IF;

  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations
  WHERE event_id = p_event_id AND status = 'inscrit';
  RETURN jsonb_build_object(
    'status', 'annule',
    'registered_count', v_registered,
    'promoted_from_waitlist', v_promoted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_club_event_registration(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_club_event_registration(uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_public_club_event_guest(
  p_event_id uuid,
  p_cancel_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_event public.club_events%ROWTYPE;
  v_registration public.club_event_registrations%ROWTYPE;
  v_was_registered boolean;
  v_promoted boolean := false;
  v_registered integer;
BEGIN
  IF p_cancel_token IS NULL OR length(p_cancel_token) < 32 OR length(p_cancel_token) > 128 THEN
    RAISE EXCEPTION 'Le code d’annulation est invalide.';
  END IF;

  SELECT * INTO v_event
  FROM public.club_events
  WHERE id = p_event_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cette activité est introuvable.';
  END IF;
  IF v_event.start_datetime <= now() THEN
    RAISE EXCEPTION 'Une inscription ne peut plus être annulée après le début de l’activité.';
  END IF;

  SELECT r.* INTO v_registration
  FROM public.club_event_registrations r
  JOIN public.club_event_guest_cancel_tokens t ON t.registration_id = r.id
  WHERE r.event_id = p_event_id
    AND r.member_id IS NULL
    AND t.token_hash = md5(p_cancel_token)
  FOR UPDATE OF r, t;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Le code d’annulation est invalide.';
  END IF;

  v_was_registered := v_registration.status = 'inscrit';
  UPDATE public.club_event_registrations
  SET status = 'annule',
      attendance_status = NULL,
      updated_at = now()
  WHERE id = v_registration.id;
  DELETE FROM public.club_event_guest_cancel_tokens
  WHERE registration_id = v_registration.id;

  IF v_was_registered THEN
    v_promoted := public.ap_promote_one_club_activity_waitlisted(p_event_id);
  END IF;

  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations
  WHERE event_id = p_event_id AND status = 'inscrit';
  RETURN jsonb_build_object(
    'status', 'annule',
    'registered_count', v_registered,
    'promoted_from_waitlist', v_promoted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_public_club_event_guest(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_public_club_event_guest(uuid, text)
  TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.transition_club_activity_event(
  p_event_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_event public.club_events%ROWTYPE;
  v_next_status text;
  v_registration_open boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Connectez-vous pour gérer cette activité.';
  END IF;

  SELECT * INTO v_event
  FROM public.club_events
  WHERE id = p_event_id
  FOR UPDATE;
  IF NOT FOUND OR NOT public.ap_is_club_activity_type(v_event.event_type::text) THEN
    RAISE EXCEPTION 'Cette activité est introuvable.';
  END IF;
  IF NOT public.ap_can_manage_club_activities(v_event.club_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Vous ne pouvez pas gérer cette activité.';
  END IF;

  CASE p_action
    WHEN 'confirm' THEN
      IF v_event.event_status::text <> 'planifie' THEN
        RAISE EXCEPTION 'Seule une activité planifiée peut être confirmée.';
      END IF;
      UPDATE public.club_events
      SET event_status = 'confirme', updated_at = now()
      WHERE id = p_event_id;

    WHEN 'open_registrations' THEN
      IF v_event.event_status::text <> 'confirme' OR v_event.registration_open THEN
        RAISE EXCEPTION 'Les inscriptions ne peuvent pas être ouvertes dans cet état.';
      END IF;
      UPDATE public.club_events
      SET registration_open = true, updated_at = now()
      WHERE id = p_event_id;

    WHEN 'close_registrations' THEN
      IF v_event.event_status::text <> 'confirme' OR NOT v_event.registration_open THEN
        RAISE EXCEPTION 'Les inscriptions ne peuvent pas être fermées dans cet état.';
      END IF;
      UPDATE public.club_events
      SET registration_open = false, updated_at = now()
      WHERE id = p_event_id;

    WHEN 'cancel' THEN
      IF v_event.event_status::text NOT IN ('planifie', 'confirme') THEN
        RAISE EXCEPTION 'Cette activité ne peut plus être annulée.';
      END IF;
      IF v_event.start_datetime <= now() THEN
        RAISE EXCEPTION 'Une activité ne peut plus être annulée après son début.';
      END IF;
      UPDATE public.club_events
      SET event_status = 'annule',
          registration_open = false,
          updated_at = now()
      WHERE id = p_event_id;
      UPDATE public.club_event_registrations
      SET status = 'annule', attendance_status = NULL, updated_at = now()
      WHERE event_id = p_event_id
        AND status IN ('inscrit', 'liste_attente');
      DELETE FROM public.club_event_guest_cancel_tokens t
      USING public.club_event_registrations r
      WHERE t.registration_id = r.id
        AND r.event_id = p_event_id;

    WHEN 'complete' THEN
      IF v_event.event_status::text <> 'confirme' OR v_event.end_datetime > now() THEN
        RAISE EXCEPTION 'Seule une activité confirmée et terminée peut être clôturée.';
      END IF;
      UPDATE public.club_events
      SET event_status = 'termine',
          registration_open = false,
          updated_at = now()
      WHERE id = p_event_id;

    ELSE
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Action de cycle de vie inconnue.';
  END CASE;

  SELECT event_status::text, registration_open
  INTO v_next_status, v_registration_open
  FROM public.club_events
  WHERE id = p_event_id;
  RETURN jsonb_build_object(
    'event_id', p_event_id,
    'event_status', v_next_status,
    'registration_open', v_registration_open
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transition_club_activity_event(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_club_activity_event(uuid, text)
  TO authenticated;

-- After closure/cancellation, no active registration may be reintroduced.
-- Cancellation helpers promote waitlisted participants only while registration
-- is still open, and the event triggers handle waitlist promotions on reopen.
CREATE OR REPLACE FUNCTION public.ap_validate_club_activity_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_event public.club_events%ROWTYPE;
BEGIN
  IF NEW.attendance_status IS DISTINCT FROM OLD.attendance_status
     AND NEW.attendance_status IS NOT NULL THEN
    SELECT * INTO v_event
    FROM public.club_events
    WHERE id = NEW.event_id;
    IF NOT FOUND OR v_event.event_status::text <> 'termine' THEN
      RAISE EXCEPTION 'Le pointage est disponible après la clôture de l’activité.';
    END IF;
    IF NOT public.ap_can_manage_club_activities(NEW.club_id) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Vous ne pouvez pas pointer cette activité.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ap_validate_club_activity_attendance()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_validate_club_activity_attendance ON public.club_event_registrations;
CREATE TRIGGER trg_validate_club_activity_attendance
  BEFORE UPDATE OF attendance_status ON public.club_event_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.ap_validate_club_activity_attendance();

COMMIT;
NOTIFY pgrst, 'reload schema';
