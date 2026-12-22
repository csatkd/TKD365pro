-- Let club accounts report an incorrect federal assignment without changing
-- their club link or permissions. Federation review and the account notice are
-- completed through guarded RPCs in one transaction.

BEGIN;

CREATE TABLE IF NOT EXISTS public.federal_club_assignment_correction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reported_club_id text,
  reported_club_name text,
  details text NOT NULL CHECK (char_length(btrim(details)) BETWEEN 10 AND 1000),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'resolved')),
  decision text CHECK (decision IN ('corrected', 'confirmed')),
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  resolved_by uuid,
  CONSTRAINT federal_club_assignment_correction_resolution_check CHECK (
    (status = 'pending' AND decision IS NULL AND resolution_note IS NULL
      AND resolved_at IS NULL AND resolved_by IS NULL)
    OR
    (status = 'resolved' AND decision IS NOT NULL
      AND resolution_note IS NOT NULL
      AND char_length(btrim(resolution_note)) BETWEEN 3 AND 1000
      AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS federal_club_assignment_corrections_pending_idx
  ON public.federal_club_assignment_correction_requests (created_at, id)
  WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS federal_club_assignment_corrections_one_pending_per_user_uidx
  ON public.federal_club_assignment_correction_requests (user_id)
  WHERE status = 'pending';

ALTER TABLE public.federal_club_assignment_correction_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.federal_club_assignment_correction_requests
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.submit_federal_club_assignment_correction(
  p_details text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_role text;
  v_active boolean;
  v_club_id text;
  v_club_name text;
  v_details text := btrim(p_details);
  v_request_id uuid;
  v_already_pending boolean := false;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Connectez-vous pour signaler un rattachement.'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.role::text, p.is_active, p.club_id::text
    INTO v_role, v_active, v_club_id
  FROM public.user_profiles p
  WHERE p.id = v_user_id;

  IF v_role <> 'club' OR v_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Seul un compte club actif peut signaler un rattachement.'
      USING ERRCODE = '42501';
  END IF;

  IF v_details IS NULL OR char_length(v_details) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Décrivez le problème en 10 à 1 000 caractères.'
      USING ERRCODE = '22023';
  END IF;

  SELECT c.name INTO v_club_name
  FROM public.clubs c
  WHERE c.id::text = v_club_id;

  INSERT INTO public.federal_club_assignment_correction_requests (
    user_id, reported_club_id, reported_club_name, details
  )
  VALUES (v_user_id, v_club_id, v_club_name, v_details)
  ON CONFLICT (user_id) WHERE status = 'pending' DO NOTHING
  RETURNING id INTO v_request_id;

  IF v_request_id IS NULL THEN
    v_already_pending := true;
    SELECT r.id INTO v_request_id
    FROM public.federal_club_assignment_correction_requests r
    WHERE r.user_id = v_user_id AND r.status = 'pending'
    ORDER BY r.created_at DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'request_id', v_request_id,
    'already_pending', v_already_pending
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_federal_club_assignment_corrections()
RETURNS TABLE (
  id uuid,
  reported_club_name text,
  details text,
  status text,
  decision text,
  resolution_note text,
  created_at timestamptz,
  resolved_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT r.id, r.reported_club_name, r.details, r.status, r.decision,
         r.resolution_note, r.created_at, r.resolved_at
  FROM public.federal_club_assignment_correction_requests r
  WHERE r.user_id = auth.uid()
  ORDER BY r.created_at DESC
  LIMIT 20;
$$;

CREATE OR REPLACE FUNCTION public.get_federation_club_assignment_corrections()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  user_name text,
  user_email text,
  reported_club_id text,
  reported_club_name text,
  details text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.role::text = 'federation'
      AND p.is_active = true
  ) THEN
    RAISE EXCEPTION 'Réservé au personnel fédéral actif.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT r.id, r.user_id, COALESCE(p.full_name, p.email), p.email,
         r.reported_club_id, r.reported_club_name, r.details, r.created_at
  FROM public.federal_club_assignment_correction_requests r
  JOIN public.user_profiles p ON p.id = r.user_id
  WHERE r.status = 'pending'
  ORDER BY r.created_at, r.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_federal_club_assignment_correction(
  p_request_id uuid,
  p_decision text,
  p_resolution_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_target_user_id uuid;
  v_note text := btrim(p_resolution_note);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.id = v_actor_id
      AND p.role::text = 'federation'
      AND p.is_active = true
  ) THEN
    RAISE EXCEPTION 'Réservé au personnel fédéral actif.'
      USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('corrected', 'confirmed') THEN
    RAISE EXCEPTION 'Décision de traitement invalide.'
      USING ERRCODE = '22023';
  END IF;
  IF v_note IS NULL OR char_length(v_note) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Ajoutez une réponse de 3 à 1 000 caractères.'
      USING ERRCODE = '22023';
  END IF;

  SELECT r.user_id INTO v_target_user_id
  FROM public.federal_club_assignment_correction_requests r
  WHERE r.id = p_request_id AND r.status = 'pending'
  FOR UPDATE;

  IF v_target_user_id IS NULL THEN
    RAISE EXCEPTION 'Cette demande n’existe plus ou a déjà été traitée.'
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.federal_club_assignment_correction_requests
  SET status = 'resolved',
      decision = p_decision,
      resolution_note = v_note,
      resolved_at = clock_timestamp(),
      resolved_by = v_actor_id
  WHERE id = p_request_id AND status = 'pending';

  INSERT INTO public.notifications (
    user_id, type, priority, title, message, action_url, action_label, is_read
  )
  VALUES (
    v_target_user_id,
    'role_action',
    'medium',
    'Réponse à votre signalement de rattachement',
    CASE p_decision
      WHEN 'corrected' THEN 'La Fédération indique avoir corrigé le rattachement de votre compte.'
      ELSE 'La Fédération a vérifié le rattachement de votre compte.'
    END || ' ' || v_note,
    '/notification-hub',
    'Voir la réponse',
    false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_federal_club_assignment_correction(text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_federal_club_assignment_corrections()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_federation_club_assignment_corrections()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_federal_club_assignment_correction(uuid, text, text)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_federal_club_assignment_correction(text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_federal_club_assignment_corrections()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_federation_club_assignment_corrections()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_federal_club_assignment_correction(uuid, text, text)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
