-- Conserver une trace immuable des affectations de club réalisées par le
-- personnel fédéral actif. La ligne est créée dans la même transaction que
-- l'insertion ou la modification du profil.

BEGIN;

CREATE TABLE IF NOT EXISTS public.federation_club_assignment_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('federation', 'ligue')),
  target_user_id uuid NOT NULL,
  target_user_name text NOT NULL,
  target_user_email text,
  old_club_id text,
  old_club_name text,
  new_club_id text,
  new_club_name text,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE public.federation_club_assignment_audit ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_read_federation_club_assignment_audit()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('federation', 'ligue')
  );
$$;

REVOKE ALL ON FUNCTION public.can_read_federation_club_assignment_audit()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_federation_club_assignment_audit()
  TO authenticated;

DROP POLICY IF EXISTS federation_club_assignment_audit_read
  ON public.federation_club_assignment_audit;
CREATE POLICY federation_club_assignment_audit_read
  ON public.federation_club_assignment_audit
  FOR SELECT TO authenticated
  USING (public.can_read_federation_club_assignment_audit());

-- Aucun compte connecté, notamment aucun compte club, ne peut écrire dans
-- l'historique. Seul le déclencheur SECURITY DEFINER ci-dessous peut y ajouter
-- une ligne.
REVOKE ALL ON TABLE public.federation_club_assignment_audit
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.federation_club_assignment_audit
  TO authenticated;

CREATE OR REPLACE FUNCTION public.record_federal_club_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_actor_role text;
  v_old_club_id text;
  v_old_club_name text;
  v_new_club_name text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.club_id IS NOT DISTINCT FROM OLD.club_id THEN
      RETURN NEW;
    END IF;
    v_old_club_id := OLD.club_id;
  END IF;

  -- Une création de profil sans club n'est pas une affectation.
  IF NEW.club_id IS NULL AND v_old_club_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.full_name, p.role::text
    INTO v_actor_name, v_actor_role
  FROM public.user_profiles p
  WHERE p.id = v_actor_id
    AND p.is_active = true
    AND p.role IN ('federation', 'ligue');

  -- Les actions sans session fédérale active (par exemple une mise à jour
  -- interne par service) ne sont pas attribuées à un acteur inventé.
  IF v_actor_id IS NULL OR v_actor_role IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_old_club_id IS NOT NULL THEN
    SELECT c.name INTO v_old_club_name
    FROM public.clubs c
    WHERE c.id::text = v_old_club_id;
  END IF;

  IF NEW.club_id IS NOT NULL THEN
    SELECT c.name INTO v_new_club_name
    FROM public.clubs c
    WHERE c.id::text = NEW.club_id;
  END IF;

  INSERT INTO public.federation_club_assignment_audit (
    actor_id,
    actor_name,
    actor_role,
    target_user_id,
    target_user_name,
    target_user_email,
    old_club_id,
    old_club_name,
    new_club_id,
    new_club_name
  )
  VALUES (
    v_actor_id,
    COALESCE(v_actor_name, v_actor_id::text),
    v_actor_role,
    NEW.id,
    COALESCE(NEW.full_name, NEW.email, NEW.id::text),
    NEW.email,
    v_old_club_id,
    v_old_club_name,
    NEW.club_id,
    v_new_club_name
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.record_federal_club_assignment()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_record_federal_club_assignment
  ON public.user_profiles;
CREATE TRIGGER trg_record_federal_club_assignment
  AFTER INSERT OR UPDATE OF club_id ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.record_federal_club_assignment();

CREATE OR REPLACE FUNCTION public.prevent_federation_club_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'L’historique des affectations de club est immuable'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_federation_club_audit_mutation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_federation_club_audit_mutation
  ON public.federation_club_assignment_audit;
CREATE TRIGGER trg_prevent_federation_club_audit_mutation
  BEFORE UPDATE OR DELETE ON public.federation_club_assignment_audit
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_federation_club_audit_mutation();

NOTIFY pgrst, 'reload schema';
COMMIT;
