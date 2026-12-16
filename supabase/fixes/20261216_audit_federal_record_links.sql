-- Keep an immutable history of federal athlete and club link changes.
-- Apply after 20261214_scope_registration_payment_access.sql.

BEGIN;

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS athlete_id uuid
  REFERENCES public.athletes(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_registrations'::regclass
      AND conname = 'event_registrations_athlete_id_fkey'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT event_registrations_athlete_id_fkey
      FOREIGN KEY (athlete_id) REFERENCES public.athletes(id) ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS event_registrations_athlete_id_idx
  ON public.event_registrations (athlete_id);

CREATE TABLE IF NOT EXISTS public.federation_record_link_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (
    target_type IN (
      'public_registration',
      'event_registration',
      'competition_entry',
      'participation_fee',
      'athlete'
    )
  ),
  target_id uuid NOT NULL,
  previous_athlete_id uuid,
  previous_athlete_name text,
  new_athlete_id uuid,
  new_athlete_name text,
  previous_club_id uuid,
  previous_club_name text,
  new_club_id uuid,
  new_club_name text,
  actor_id uuid NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('federation', 'ligue')),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS federation_record_link_audit_changed_at_idx
  ON public.federation_record_link_audit (changed_at DESC);
CREATE INDEX IF NOT EXISTS federation_record_link_audit_target_idx
  ON public.federation_record_link_audit (target_type, target_id, changed_at DESC);

ALTER TABLE public.federation_record_link_audit ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_read_federation_record_link_audit()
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

REVOKE ALL ON FUNCTION public.can_read_federation_record_link_audit()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_federation_record_link_audit()
  TO authenticated;

DROP POLICY IF EXISTS federation_record_link_audit_read
  ON public.federation_record_link_audit;
CREATE POLICY federation_record_link_audit_read
  ON public.federation_record_link_audit
  FOR SELECT TO authenticated
  USING (public.can_read_federation_record_link_audit());

REVOKE ALL ON TABLE public.federation_record_link_audit
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.federation_record_link_audit TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_federal_record_link_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
  v_link_changed boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'athletes' THEN
    v_link_changed := v_old->>'club_id' IS DISTINCT FROM v_new->>'club_id';
  ELSIF TG_TABLE_NAME IN ('public_registrations', 'event_registrations') THEN
    v_link_changed :=
      v_old->>'club_id' IS DISTINCT FROM v_new->>'club_id'
      OR v_old->>'user_id' IS DISTINCT FROM v_new->>'user_id'
      OR v_old->>'athlete_id' IS DISTINCT FROM v_new->>'athlete_id'
      OR (
        v_old->>'club_link_verified_at' IS NULL
        AND v_old->>'club_link_verified_by' IS NULL
        AND NULLIF(v_new->>'club_id', '') IS NOT NULL
      );
  ELSIF TG_TABLE_NAME = 'athlete_competition_entries' THEN
    v_link_changed := v_old->>'athlete_id' IS DISTINCT FROM v_new->>'athlete_id';
  ELSIF TG_TABLE_NAME = 'participation_fees' THEN
    v_link_changed :=
      v_old->>'athlete_id' IS DISTINCT FROM v_new->>'athlete_id'
      OR v_old->>'club_id' IS DISTINCT FROM v_new->>'club_id';
  END IF;

  IF NOT v_link_changed THEN
    RETURN NEW;
  END IF;

  SELECT p.role::text
    INTO v_actor_role
  FROM public.user_profiles p
  WHERE p.id = v_actor_id
    AND p.is_active = true
    AND p.role IN ('federation', 'ligue');

  IF v_actor_id IS NULL OR v_actor_role IS NULL THEN
    RAISE EXCEPTION 'La correction des rattachements est réservée au personnel fédéral actif'
      USING ERRCODE = '42501';
  END IF;

  -- The database, not the browser, owns the verifier identity and time.
  IF TG_TABLE_NAME IN ('public_registrations', 'event_registrations') THEN
    NEW.club_link_verified_at := clock_timestamp();
    NEW.club_link_verified_by := v_actor_id;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_federal_record_link_change()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_federal_record_link_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_actor_role text;
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
  v_old_athlete_id uuid;
  v_new_athlete_id uuid;
  v_old_club_id uuid;
  v_new_club_id uuid;
  v_old_user_id uuid;
  v_new_user_id uuid;
  v_old_athlete_name text;
  v_new_athlete_name text;
  v_old_club_name text;
  v_new_club_name text;
  v_target_type text;
  v_found_entry boolean := false;
  v_entry record;
BEGIN
  IF TG_TABLE_NAME = 'athletes' THEN
    v_old_club_id := NULLIF(v_old->>'club_id', '')::uuid;
    v_new_club_id := NULLIF(v_new->>'club_id', '')::uuid;
    v_old_athlete_id := OLD.id;
    v_new_athlete_id := NEW.id;
    v_target_type := 'competition_entry';

    SELECT name INTO v_old_athlete_name FROM public.athletes WHERE id = OLD.id;
    v_new_athlete_name := COALESCE(NEW.name, NEW.id::text);

    FOR v_entry IN
      SELECT id FROM public.athlete_competition_entries WHERE athlete_id = NEW.id
    LOOP
      v_found_entry := true;
      INSERT INTO public.federation_record_link_audit (
        target_type, target_id,
        previous_athlete_id, previous_athlete_name,
        new_athlete_id, new_athlete_name,
        previous_club_id, previous_club_name,
        new_club_id, new_club_name,
        actor_id, actor_name, actor_role
      )
      SELECT
        'competition_entry', v_entry.id,
        OLD.id, COALESCE(v_old_athlete_name, OLD.id::text),
        NEW.id, COALESCE(v_new_athlete_name, NEW.id::text),
        v_old_club_id, old_club.name,
        v_new_club_id, new_club.name,
        v_actor_id, COALESCE(p.full_name, v_actor_id::text), p.role::text
      FROM public.user_profiles p
      LEFT JOIN public.clubs old_club ON old_club.id = v_old_club_id
      LEFT JOIN public.clubs new_club ON new_club.id = v_new_club_id
      WHERE p.id = v_actor_id
        AND p.is_active = true
        AND p.role IN ('federation', 'ligue');
    END LOOP;

    IF NOT v_found_entry THEN
      v_target_type := 'athlete';
    ELSE
      RETURN NEW;
    END IF;
  ELSE
    IF TG_TABLE_NAME = 'public_registrations' THEN
      v_target_type := 'public_registration';
    ELSIF TG_TABLE_NAME = 'event_registrations' THEN
      v_target_type := 'event_registration';
    ELSIF TG_TABLE_NAME = 'athlete_competition_entries' THEN
      v_target_type := 'competition_entry';
    ELSE
      v_target_type := 'participation_fee';
    END IF;

    IF v_old ? 'athlete_id' THEN
      v_old_athlete_id := NULLIF(v_old->>'athlete_id', '')::uuid;
    END IF;
    IF v_new ? 'athlete_id' THEN
      v_new_athlete_id := NULLIF(v_new->>'athlete_id', '')::uuid;
    END IF;

    IF v_old_athlete_id IS NULL
       AND v_old ? 'user_id'
       AND (
         (TG_TABLE_NAME = 'public_registrations' AND v_old->>'role' = 'athlete')
         OR (TG_TABLE_NAME = 'event_registrations' AND v_old->>'registrant_type' = 'athlete')
       ) THEN
      v_old_user_id := NULLIF(v_old->>'user_id', '')::uuid;
      SELECT id INTO v_old_athlete_id
      FROM public.athletes WHERE user_id = v_old_user_id ORDER BY id LIMIT 1;
    END IF;
    IF v_new_athlete_id IS NULL
       AND v_new ? 'user_id'
       AND (
         (TG_TABLE_NAME = 'public_registrations' AND v_new->>'role' = 'athlete')
         OR (TG_TABLE_NAME = 'event_registrations' AND v_new->>'registrant_type' = 'athlete')
       ) THEN
      v_new_user_id := NULLIF(v_new->>'user_id', '')::uuid;
      SELECT id INTO v_new_athlete_id
      FROM public.athletes WHERE user_id = v_new_user_id ORDER BY id LIMIT 1;
    END IF;

    IF v_old ? 'club_id' THEN
      v_old_club_id := NULLIF(v_old->>'club_id', '')::uuid;
    ELSIF v_old_athlete_id IS NOT NULL THEN
      SELECT club_id INTO v_old_club_id FROM public.athletes WHERE id = v_old_athlete_id;
    END IF;
    IF v_new ? 'club_id' THEN
      v_new_club_id := NULLIF(v_new->>'club_id', '')::uuid;
    ELSIF v_new_athlete_id IS NOT NULL THEN
      SELECT club_id INTO v_new_club_id FROM public.athletes WHERE id = v_new_athlete_id;
    END IF;

    SELECT name INTO v_old_athlete_name FROM public.athletes WHERE id = v_old_athlete_id;
    SELECT name INTO v_new_athlete_name FROM public.athletes WHERE id = v_new_athlete_id;
  END IF;

  SELECT p.full_name, p.role::text
    INTO v_actor_name, v_actor_role
  FROM public.user_profiles p
  WHERE p.id = v_actor_id
    AND p.is_active = true
    AND p.role IN ('federation', 'ligue');

  IF v_actor_id IS NULL OR v_actor_role IS NULL THEN
    RAISE EXCEPTION 'La correction des rattachements est réservée au personnel fédéral actif'
      USING ERRCODE = '42501';
  END IF;

  SELECT name INTO v_old_club_name FROM public.clubs WHERE id = v_old_club_id;
  SELECT name INTO v_new_club_name FROM public.clubs WHERE id = v_new_club_id;

  INSERT INTO public.federation_record_link_audit (
    target_type, target_id,
    previous_athlete_id, previous_athlete_name,
    new_athlete_id, new_athlete_name,
    previous_club_id, previous_club_name,
    new_club_id, new_club_name,
    actor_id, actor_name, actor_role
  )
  VALUES (
    v_target_type, NEW.id,
    v_old_athlete_id, COALESCE(v_old_athlete_name, v_old_athlete_id::text),
    v_new_athlete_id, COALESCE(v_new_athlete_name, v_new_athlete_id::text),
    v_old_club_id, v_old_club_name,
    v_new_club_id, v_new_club_name,
    v_actor_id, COALESCE(v_actor_name, v_actor_id::text), v_actor_role
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.record_federal_record_link_change()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_federal_public_registration_link
  ON public.public_registrations;
CREATE TRIGGER trg_guard_federal_public_registration_link
  BEFORE UPDATE OF club_id, user_id ON public.public_registrations
  FOR EACH ROW EXECUTE FUNCTION public.guard_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_audit_federal_public_registration_link
  ON public.public_registrations;
CREATE TRIGGER trg_audit_federal_public_registration_link
  AFTER UPDATE OF club_id, user_id ON public.public_registrations
  FOR EACH ROW EXECUTE FUNCTION public.record_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_guard_federal_event_registration_link
  ON public.event_registrations;
CREATE TRIGGER trg_guard_federal_event_registration_link
  BEFORE UPDATE OF club_id, user_id, athlete_id ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.guard_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_audit_federal_event_registration_link
  ON public.event_registrations;
CREATE TRIGGER trg_audit_federal_event_registration_link
  AFTER UPDATE OF club_id, user_id, athlete_id ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.record_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_guard_federal_competition_entry_link
  ON public.athlete_competition_entries;
CREATE TRIGGER trg_guard_federal_competition_entry_link
  BEFORE UPDATE OF athlete_id ON public.athlete_competition_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_audit_federal_competition_entry_link
  ON public.athlete_competition_entries;
CREATE TRIGGER trg_audit_federal_competition_entry_link
  AFTER UPDATE OF athlete_id ON public.athlete_competition_entries
  FOR EACH ROW EXECUTE FUNCTION public.record_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_guard_federal_participation_fee_link
  ON public.participation_fees;
CREATE TRIGGER trg_guard_federal_participation_fee_link
  BEFORE UPDATE OF athlete_id, club_id ON public.participation_fees
  FOR EACH ROW EXECUTE FUNCTION public.guard_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_audit_federal_participation_fee_link
  ON public.participation_fees;
CREATE TRIGGER trg_audit_federal_participation_fee_link
  AFTER UPDATE OF athlete_id, club_id ON public.participation_fees
  FOR EACH ROW EXECUTE FUNCTION public.record_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_guard_federal_athlete_club_link
  ON public.athletes;
CREATE TRIGGER trg_guard_federal_athlete_club_link
  BEFORE UPDATE OF club_id ON public.athletes
  FOR EACH ROW EXECUTE FUNCTION public.guard_federal_record_link_change();

DROP TRIGGER IF EXISTS trg_audit_federal_athlete_club_link
  ON public.athletes;
CREATE TRIGGER trg_audit_federal_athlete_club_link
  AFTER UPDATE OF club_id ON public.athletes
  FOR EACH ROW EXECUTE FUNCTION public.record_federal_record_link_change();

CREATE OR REPLACE FUNCTION public.prevent_federation_record_link_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'L’historique des rattachements fédéraux est immuable'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_federation_record_link_audit_mutation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_federation_record_link_audit_mutation
  ON public.federation_record_link_audit;
CREATE TRIGGER trg_prevent_federation_record_link_audit_mutation
  BEFORE UPDATE OR DELETE ON public.federation_record_link_audit
  FOR EACH ROW EXECUTE FUNCTION public.prevent_federation_record_link_audit_mutation();

NOTIFY pgrst, 'reload schema';
COMMIT;
