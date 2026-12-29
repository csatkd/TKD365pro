BEGIN;

ALTER TABLE public.club_events
  ADD COLUMN IF NOT EXISTS registration_visibility text NOT NULL DEFAULT 'club';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.club_events'::regclass
      AND conname = 'club_events_registration_visibility_check'
  ) THEN
    ALTER TABLE public.club_events
      ADD CONSTRAINT club_events_registration_visibility_check
      CHECK (registration_visibility IN ('club', 'public'));
  END IF;
END;
$$;

ALTER TABLE public.club_event_registrations
  ALTER COLUMN member_id DROP NOT NULL,
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS full_name text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS club_name text;

UPDATE public.club_event_registrations r
SET full_name = COALESCE(NULLIF(btrim(r.full_name), ''), NULLIF(btrim(m.full_name), ''), NULLIF(btrim(p.full_name), ''), 'Membre'),
    email = COALESCE(NULLIF(lower(btrim(r.email)), ''), NULLIF(lower(btrim(m.email)), ''), NULLIF(lower(btrim(u.email)), '')),
    phone = COALESCE(NULLIF(btrim(r.phone), ''), NULLIF(btrim(m.phone), '')),
    club_name = COALESCE(NULLIF(btrim(r.club_name), ''), c.name)
FROM public.club_members m
LEFT JOIN public.user_profiles p ON p.id = m.user_id
LEFT JOIN auth.users u ON u.id = m.user_id
LEFT JOIN public.clubs c ON c.id = m.club_id
WHERE r.member_id = m.id;

ALTER TABLE public.club_event_registrations
  ALTER COLUMN full_name SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.club_event_registrations'::regclass
      AND conname = 'club_event_registrations_identity_check'
  ) THEN
    ALTER TABLE public.club_event_registrations
      ADD CONSTRAINT club_event_registrations_identity_check
      CHECK (
        (member_id IS NOT NULL AND user_id IS NOT NULL)
        OR (member_id IS NULL AND user_id IS NULL AND email IS NOT NULL)
      );
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS club_event_registrations_guest_email_active_uidx
  ON public.club_event_registrations (event_id, lower(btrim(email)))
  WHERE member_id IS NULL AND email IS NOT NULL AND status IN ('inscrit', 'liste_attente');

CREATE TABLE IF NOT EXISTS public.club_event_guest_cancel_tokens (
  registration_id uuid PRIMARY KEY REFERENCES public.club_event_registrations(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.club_event_guest_cancel_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.club_event_guest_cancel_tokens FROM PUBLIC, anon, authenticated;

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

CREATE OR REPLACE FUNCTION public.register_club_event_participant(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_event public.club_events%ROWTYPE;
  v_member public.club_members%ROWTYPE;
  v_member_id uuid;
  v_existing public.club_event_registrations%ROWTYPE;
  v_status text;
  v_registered integer;
  v_full_name text;
  v_email text;
  v_phone text;
  v_club_name text;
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

  SELECT m.* INTO v_member
  FROM public.club_members m
  WHERE m.club_id = v_event.club_id
    AND m.user_id = v_user_id
    AND m.member_status::text = 'actif'
  ORDER BY m.created_at, m.id
  LIMIT 1;
  v_member_id := v_member.id;
  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Seuls les membres actifs du club peuvent s’inscrire.';
  END IF;

  SELECT COALESCE(
           NULLIF(btrim(v_member.full_name), ''),
           NULLIF(btrim((SELECT p.full_name FROM public.user_profiles p WHERE p.id = v_user_id)), ''),
           'Membre'
         ),
         COALESCE(
           NULLIF(lower(btrim(v_member.email)), ''),
           NULLIF(lower(btrim((SELECT u.email FROM auth.users u WHERE u.id = v_user_id))), '')
         ),
         NULLIF(btrim(v_member.phone), ''),
         (SELECT c.name FROM public.clubs c WHERE c.id = v_event.club_id)
  INTO v_full_name, v_email, v_phone, v_club_name;

  SELECT * INTO v_existing
  FROM public.club_event_registrations
  WHERE event_id = p_event_id AND member_id = v_member_id
  FOR UPDATE;
  IF FOUND AND v_existing.status IN ('inscrit', 'liste_attente') THEN
    RETURN jsonb_build_object('status', v_existing.status, 'already_registered', true);
  END IF;
  IF v_email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.club_event_registrations r
    WHERE r.event_id = p_event_id
      AND r.status IN ('inscrit', 'liste_attente')
      AND lower(btrim(r.email)) = v_email
      AND r.member_id IS DISTINCT FROM v_member_id
  ) THEN
    RAISE EXCEPTION 'Une inscription active existe déjà avec cette adresse e-mail.';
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
      event_id, club_id, member_id, user_id, full_name, email, phone, club_name, status
    ) VALUES (
      p_event_id, v_event.club_id, v_member_id, v_user_id, v_full_name, v_email, v_phone, v_club_name, v_status
    );
  ELSE
    UPDATE public.club_event_registrations
    SET user_id = v_user_id,
        full_name = v_full_name,
        email = v_email,
        phone = v_phone,
        club_name = v_club_name,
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
    LEFT JOIN public.club_members m ON m.id = r.member_id
    WHERE r.event_id = p_event_id
      AND r.status = 'liste_attente'
      AND (r.member_id IS NULL OR m.member_status::text = 'actif')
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

CREATE OR REPLACE FUNCTION public.register_public_club_event_guest(
  p_event_id uuid,
  p_full_name text,
  p_email text,
  p_phone text DEFAULT NULL,
  p_club_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_event public.club_events%ROWTYPE;
  v_existing public.club_event_registrations%ROWTYPE;
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_full_name text := upper(btrim(COALESCE(p_full_name, '')));
  v_cancel_token text;
  v_status text;
  v_registered integer;
BEGIN
  IF length(v_full_name) < 2 OR length(v_full_name) > 160 THEN
    RAISE EXCEPTION 'Saisissez un nom complet valide.';
  END IF;
  IF length(v_email) > 254 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Saisissez une adresse e-mail valide.';
  END IF;
  IF length(COALESCE(p_phone, '')) > 40 OR length(COALESCE(p_club_name, '')) > 160 THEN
    RAISE EXCEPTION 'Les coordonnées dépassent la longueur autorisée.';
  END IF;

  SELECT * INTO v_event
  FROM public.club_events
  WHERE id = p_event_id
  FOR UPDATE;
  IF NOT FOUND
     OR v_event.registration_visibility <> 'public'
     OR v_event.event_status::text <> 'confirme'
     OR v_event.event_type::text NOT IN (
       'entrainement', 'reunion', 'stage', 'autre', 'sortie_educative',
       'benevolat', 'demonstration', 'activite_communautaire', 'culturelle'
     )
     OR NOT v_event.registration_open
     OR v_event.start_datetime <= now()
     OR (v_event.registration_deadline IS NOT NULL AND v_event.registration_deadline < now()) THEN
    RAISE EXCEPTION 'Cette activité publique n’accepte pas les inscriptions.';
  END IF;

  SELECT * INTO v_existing
  FROM public.club_event_registrations r
  WHERE r.event_id = p_event_id
    AND r.status IN ('inscrit', 'liste_attente')
    AND lower(btrim(r.email)) = v_email
  ORDER BY r.created_at DESC
  LIMIT 1
  FOR UPDATE;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'already_registered', true
    );
  END IF;

  SELECT * INTO v_existing
  FROM public.club_event_registrations r
  WHERE r.event_id = p_event_id
    AND r.member_id IS NULL
    AND r.status = 'annule'
    AND lower(btrim(r.email)) = v_email
  ORDER BY r.created_at DESC
  LIMIT 1
  FOR UPDATE;

  SELECT count(*)::integer INTO v_registered
  FROM public.club_event_registrations r
  WHERE r.event_id = p_event_id AND r.status = 'inscrit';
  v_status := CASE
    WHEN v_event.max_participants = 0 OR v_registered < v_event.max_participants THEN 'inscrit'
    ELSE 'liste_attente'
  END;
  v_cancel_token := gen_random_uuid()::text || gen_random_uuid()::text;

  IF v_existing.id IS NULL THEN
    INSERT INTO public.club_event_registrations (
      event_id, club_id, full_name, email, phone, club_name, status
    ) VALUES (
      p_event_id, v_event.club_id, v_full_name, v_email,
      NULLIF(btrim(COALESCE(p_phone, '')), ''),
      NULLIF(btrim(COALESCE(p_club_name, '')), ''),
      v_status
    )
    RETURNING * INTO v_existing;
  ELSE
    UPDATE public.club_event_registrations
    SET full_name = v_full_name,
        email = v_email,
        phone = NULLIF(btrim(COALESCE(p_phone, '')), ''),
        club_name = NULLIF(btrim(COALESCE(p_club_name, '')), ''),
        status = v_status,
        created_at = now(),
        attendance_status = NULL,
        marked_by = NULL,
        updated_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_existing;
  END IF;

  INSERT INTO public.club_event_guest_cancel_tokens (registration_id, token_hash)
  VALUES (v_existing.id, md5(v_cancel_token))
  ON CONFLICT (registration_id)
  DO UPDATE SET token_hash = EXCLUDED.token_hash, created_at = now();

  RETURN jsonb_build_object(
    'status', v_status,
    'registered_count', CASE WHEN v_status = 'inscrit' THEN v_registered + 1 ELSE v_registered END,
    'max_participants', v_event.max_participants,
    'cancel_token', v_cancel_token
  );
END;
$$;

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
  v_promoted_id uuid;
  v_registered integer;
BEGIN
  IF p_cancel_token IS NULL OR length(p_cancel_token) < 32 OR length(p_cancel_token) > 128 THEN
    RAISE EXCEPTION 'Le code d’annulation est invalide.';
  END IF;
  SELECT * INTO v_event
  FROM public.club_events
  WHERE id = p_event_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette activité est introuvable.'; END IF;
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
  IF NOT FOUND THEN RAISE EXCEPTION 'Le code d’annulation est invalide.'; END IF;

  v_was_registered := v_registration.status = 'inscrit';
  UPDATE public.club_event_registrations
  SET status = 'annule', attendance_status = NULL, updated_at = now()
  WHERE id = v_registration.id;
  DELETE FROM public.club_event_guest_cancel_tokens WHERE registration_id = v_registration.id;

  IF v_was_registered THEN
    SELECT r.id INTO v_promoted_id
    FROM public.club_event_registrations r
    LEFT JOIN public.club_members m ON m.id = r.member_id
    WHERE r.event_id = p_event_id
      AND r.status = 'liste_attente'
      AND (r.member_id IS NULL OR m.member_status::text = 'actif')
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

CREATE OR REPLACE FUNCTION public.get_public_club_activities()
RETURNS TABLE (
  id uuid,
  title text,
  description text,
  event_type text,
  club_name text,
  start_datetime timestamptz,
  end_datetime timestamptz,
  location text,
  max_participants integer,
  registered_count integer,
  registration_deadline timestamptz,
  registration_instructions text,
  registration_open boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT e.id, e.title, e.description, e.event_type::text, c.name,
         e.start_datetime, e.end_datetime, e.location, e.max_participants,
         e.registered_count, e.registration_deadline, e.registration_instructions,
         e.registration_open
  FROM public.club_events e
  JOIN public.clubs c ON c.id = e.club_id
  WHERE e.registration_visibility = 'public'
    AND e.event_status::text = 'confirme'
    AND e.end_datetime >= now()
  ORDER BY e.start_datetime, e.id;
$$;

CREATE OR REPLACE FUNCTION public.get_my_public_club_activity_registrations(p_event_ids uuid[])
RETURNS TABLE (event_id uuid, status text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active IS TRUE) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT r.event_id, r.status
  FROM public.club_event_registrations r
  JOIN public.club_events e ON e.id = r.event_id
  WHERE r.user_id = auth.uid()
    AND r.club_id = e.club_id
    AND r.event_id = ANY(COALESCE(p_event_ids, ARRAY[]::uuid[]))
    AND r.status IN ('inscrit', 'liste_attente')
    AND e.registration_visibility = 'public'
    AND e.event_status::text = 'confirme'
    AND e.end_datetime >= now();
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_club_activity_guest_cancellation(
  p_event_id uuid,
  p_cancel_token text
)
RETURNS TABLE (
  id uuid,
  title text,
  description text,
  event_type text,
  club_name text,
  start_datetime timestamptz,
  end_datetime timestamptz,
  location text,
  max_participants integer,
  registered_count integer,
  registration_deadline timestamptz,
  registration_instructions text,
  registration_open boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT e.id, e.title, e.description, e.event_type::text, c.name,
         e.start_datetime, e.end_datetime, e.location, e.max_participants,
         e.registered_count, e.registration_deadline, e.registration_instructions,
         false
  FROM public.club_events e
  JOIN public.clubs c ON c.id = e.club_id
  JOIN public.club_event_registrations r ON r.event_id = e.id
  JOIN public.club_event_guest_cancel_tokens t ON t.registration_id = r.id
  WHERE e.id = p_event_id
    AND r.member_id IS NULL
    AND r.status IN ('inscrit', 'liste_attente')
    AND p_cancel_token IS NOT NULL
    AND length(p_cancel_token) BETWEEN 32 AND 128
    AND t.token_hash = md5(p_cancel_token);
$$;

REVOKE ALL ON FUNCTION public.register_club_event_participant(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_club_event_registration(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.register_public_club_event_guest(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_public_club_event_guest(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_public_club_activities() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_public_club_activity_registrations(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_public_club_activity_guest_cancellation(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_club_event_participant(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_club_event_registration(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_public_club_event_guest(uuid, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_public_club_event_guest(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_club_activities() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_public_club_activity_registrations(uuid[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_club_activity_guest_cancellation(uuid, text) TO anon, authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
