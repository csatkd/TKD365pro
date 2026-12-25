-- Independent organizer self-registration with explicit super-admin approval.
-- Safe to apply more than once. Does not grant organizer privileges to pending requests.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.user_profiles') IS NULL
     OR to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Pré requis absent : auth.users et public.user_profiles doivent exister.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_profiles'
      AND column_name = 'role'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_profiles'
      AND column_name = 'is_active'
  ) THEN
    RAISE EXCEPTION 'Schéma incompatible : user_profiles.role et user_profiles.is_active sont requis.';
  END IF;
END $$;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS is_independent_organizer boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS organizer_application_status text,
  ADD COLUMN IF NOT EXISTS organizer_name text,
  ADD COLUMN IF NOT EXISTS organizer_phone text,
  ADD COLUMN IF NOT EXISTS organizer_region text,
  ADD COLUMN IF NOT EXISTS organizer_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS organizer_reviewed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS organizer_review_note text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_profiles'::regclass
      AND conname = 'user_profiles_organizer_application_status_check'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_organizer_application_status_check
      CHECK (
        organizer_application_status IS NULL
        OR organizer_application_status IN ('pending', 'approved', 'rejected')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_profiles'::regclass
      AND conname = 'user_profiles_organizer_fields_length_check'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_organizer_fields_length_check
      CHECK (
        (organizer_name IS NULL OR length(organizer_name) <= 120)
        AND (organizer_phone IS NULL OR length(organizer_phone) <= 40)
        AND (organizer_region IS NULL OR length(organizer_region) <= 120)
        AND (organizer_review_note IS NULL OR length(organizer_review_note) <= 500)
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.prepare_independent_organizer_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_metadata jsonb;
BEGIN
  SELECT COALESCE(u.raw_user_meta_data, '{}'::jsonb)
    INTO v_metadata
  FROM auth.users AS u
  WHERE u.id = NEW.id;

  IF COALESCE(v_metadata->>'requested_account_type', '') <> 'independent_organizer' THEN
    RETURN NEW;
  END IF;

  IF length(btrim(COALESCE(v_metadata->>'organizer_name', ''))) < 2
     OR length(COALESCE(v_metadata->>'organizer_name', '')) > 120
     OR length(btrim(COALESCE(v_metadata->>'organizer_phone', ''))) < 8
     OR length(COALESCE(v_metadata->>'organizer_phone', '')) > 40
     OR length(btrim(COALESCE(v_metadata->>'organizer_region', ''))) < 2
     OR length(COALESCE(v_metadata->>'organizer_region', '')) > 120 THEN
    RAISE EXCEPTION 'Les coordonnées de la demande organisateur sont incomplètes ou invalides.'
      USING ERRCODE = '22023';
  END IF;

  -- Do not trust client-supplied role or activation fields.
  NEW.role := 'athlete';
  NEW.is_active := false;
  NEW.is_independent_organizer := false;
  NEW.organizer_application_status := 'pending';
  NEW.organizer_name := btrim(v_metadata->>'organizer_name');
  NEW.organizer_phone := btrim(v_metadata->>'organizer_phone');
  NEW.organizer_region := btrim(v_metadata->>'organizer_region');
  NEW.organizer_reviewed_at := NULL;
  NEW.organizer_reviewed_by := NULL;
  NEW.organizer_review_note := NULL;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_independent_organizer_signup() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_prepare_independent_organizer_signup ON public.user_profiles;
CREATE TRIGGER trg_prepare_independent_organizer_signup
  BEFORE INSERT ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_independent_organizer_signup();

CREATE OR REPLACE FUNCTION public.guard_independent_organizer_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_is_super_admin boolean := false;
BEGIN
  IF auth.uid() = OLD.id THEN
    SELECT COALESCE(p.is_super_admin, false) AND COALESCE(p.is_active, false)
      INTO v_actor_is_super_admin
    FROM public.user_profiles AS p
    WHERE p.id = auth.uid();

    IF NOT COALESCE(v_actor_is_super_admin, false) AND (
      NEW.is_independent_organizer IS DISTINCT FROM OLD.is_independent_organizer
      OR NEW.organizer_application_status IS DISTINCT FROM OLD.organizer_application_status
      OR NEW.organizer_name IS DISTINCT FROM OLD.organizer_name
      OR NEW.organizer_phone IS DISTINCT FROM OLD.organizer_phone
      OR NEW.organizer_region IS DISTINCT FROM OLD.organizer_region
      OR NEW.organizer_reviewed_at IS DISTINCT FROM OLD.organizer_reviewed_at
      OR NEW.organizer_reviewed_by IS DISTINCT FROM OLD.organizer_reviewed_by
      OR NEW.organizer_review_note IS DISTINCT FROM OLD.organizer_review_note
    ) THEN
      RAISE EXCEPTION 'Seul le super administrateur peut modifier ou valider une demande organisateur.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_independent_organizer_profile_fields() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_independent_organizer_profile_fields ON public.user_profiles;
CREATE TRIGGER trg_guard_independent_organizer_profile_fields
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_independent_organizer_profile_fields();

CREATE OR REPLACE FUNCTION public.list_independent_organizer_applications()
RETURNS TABLE (
  user_id uuid,
  is_independent_organizer boolean,
  organizer_application_status text,
  organizer_name text,
  organizer_phone text,
  organizer_region text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.user_profiles AS actor
    WHERE actor.id = auth.uid()
      AND actor.is_active = true
      AND actor.is_super_admin = true
  ) THEN
    RAISE EXCEPTION 'Réservé au super administrateur.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT p.id, p.is_independent_organizer, p.organizer_application_status,
           p.organizer_name, p.organizer_phone, p.organizer_region
    FROM public.user_profiles AS p
    WHERE p.organizer_application_status IS NOT NULL
       OR p.is_independent_organizer = true
    ORDER BY p.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_independent_organizer_applications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_independent_organizer_applications() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_organizer_access()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'is_independent_organizer', COALESCE(p.is_independent_organizer, false),
    'organizer_application_status', p.organizer_application_status
  )
  FROM public.user_profiles AS p
  WHERE p.id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.get_my_organizer_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_organizer_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.review_independent_organizer_application(
  p_user_id uuid,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_rows integer;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.user_profiles AS actor
    WHERE actor.id = auth.uid()
      AND actor.is_active = true
      AND actor.is_super_admin = true
  ) THEN
    RAISE EXCEPTION 'Réservé au super administrateur.'
      USING ERRCODE = '42501';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Décision invalide.'
      USING ERRCODE = '22023';
  END IF;

  IF p_review_note IS NOT NULL AND length(p_review_note) > 500 THEN
    RAISE EXCEPTION 'La note de décision ne peut pas dépasser 500 caractères.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.user_profiles
  SET organizer_application_status = p_decision,
      is_independent_organizer = (p_decision = 'approved'),
      is_active = (p_decision = 'approved'),
      organizer_reviewed_at = now(),
      organizer_reviewed_by = auth.uid(),
      organizer_review_note = NULLIF(btrim(p_review_note), '')
  WHERE id = p_user_id
    AND organizer_application_status = 'pending';

  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
  IF v_updated_rows <> 1 THEN
    RAISE EXCEPTION 'Aucune demande organisateur en attente pour ce compte.'
      USING ERRCODE = '40001';
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.review_independent_organizer_application(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_independent_organizer_application(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.independent_organizer_signup_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'user_profiles'
        AND column_name = 'organizer_application_status'
    )
    AND EXISTS (
      SELECT 1
      FROM pg_trigger AS t
      WHERE t.tgrelid = 'public.user_profiles'::regclass
        AND t.tgname = 'trg_prepare_independent_organizer_signup'
        AND NOT t.tgisinternal
    )
    AND EXISTS (
      SELECT 1
      FROM pg_trigger AS t
      WHERE t.tgrelid = 'public.user_profiles'::regclass
        AND t.tgname = 'trg_guard_independent_organizer_profile_fields'
        AND NOT t.tgisinternal
    )
    AND to_regprocedure('public.list_independent_organizer_applications()') IS NOT NULL
    AND to_regprocedure('public.get_my_organizer_access()') IS NOT NULL
    AND to_regprocedure('public.review_independent_organizer_application(uuid,text,text)') IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.independent_organizer_signup_enabled() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.independent_organizer_signup_enabled() TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
