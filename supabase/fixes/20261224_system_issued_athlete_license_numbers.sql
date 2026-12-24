BEGIN;

DO $$
DECLARE
  v_missing_columns TEXT;
BEGIN
  IF to_regclass('public.athletes') IS NULL
     OR to_regclass('public.license_registry') IS NULL
     OR to_regclass('public.public_registrations') IS NULL
     OR to_regclass('public.user_profiles') IS NULL
     OR to_regclass('public.clubs') IS NULL THEN
    RAISE EXCEPTION 'Required athlete license tables are missing; no changes were applied.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_class AS relation
    JOIN pg_namespace AS ns ON ns.oid = relation.relnamespace
    WHERE ns.nspname = 'public'
      AND relation.relname = 'athletes'
      AND relation.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Row-level security must already be enabled on public.athletes; no changes were applied.';
  END IF;

  SELECT STRING_AGG(required.table_name || '.' || required.column_name, ', ')
  INTO v_missing_columns
  FROM (
    VALUES
      ('athletes', 'license_no'),
      ('license_registry', 'registration_id'),
      ('license_registry', 'athlete_name'),
      ('license_registry', 'athlete_email'),
      ('license_registry', 'license_number'),
      ('license_registry', 'discipline'),
      ('license_registry', 'category'),
      ('license_registry', 'belt_grade'),
      ('license_registry', 'club_name'),
      ('license_registry', 'gender'),
      ('license_registry', 'date_of_birth'),
      ('license_registry', 'issued_at'),
      ('license_registry', 'issued_by'),
      ('license_registry', 'valid_until'),
      ('license_registry', 'license_status'),
      ('license_registry', 'pdf_generated'),
      ('license_registry', 'license_email_sent'),
      ('public_registrations', 'id'),
      ('public_registrations', 'role'),
      ('public_registrations', 'registration_status'),
      ('public_registrations', 'full_name'),
      ('public_registrations', 'email'),
      ('public_registrations', 'club_id'),
      ('public_registrations', 'club_name_manual'),
      ('public_registrations', 'discipline'),
      ('public_registrations', 'category'),
      ('public_registrations', 'belt_grade'),
      ('public_registrations', 'gender'),
      ('public_registrations', 'date_of_birth'),
      ('public_registrations', 'license_no'),
      ('public_registrations', 'license_generated_at'),
      ('user_profiles', 'id'),
      ('user_profiles', 'role'),
      ('user_profiles', 'is_active'),
      ('user_profiles', 'is_super_admin'),
      ('clubs', 'id'),
      ('clubs', 'name')
  ) AS required(table_name, column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns AS existing
    WHERE existing.table_schema = 'public'
      AND existing.table_name = required.table_name
      AND existing.column_name = required.column_name
  );

  IF v_missing_columns IS NOT NULL THEN
    RAISE EXCEPTION 'Required license columns are missing (%); no changes were applied.', v_missing_columns;
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.athletes
    WHERE NULLIF(BTRIM(license_no), '') IS NOT NULL
    GROUP BY license_no
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate athlete license numbers exist; resolve them before applying this migration.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.license_registry
    WHERE NULLIF(BTRIM(license_number), '') IS NOT NULL
    GROUP BY license_number
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate registry license numbers exist; resolve them before applying this migration.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.license_registry
    WHERE registration_id IS NOT NULL
    GROUP BY registration_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'A registration has multiple registry rows; resolve them before applying this migration.';
  END IF;
END;
$$;

CREATE SEQUENCE IF NOT EXISTS public.tkd_official_license_number_seq AS BIGINT START WITH 1;

DO $$
DECLARE
  v_existing_max BIGINT;
  v_sequence_value BIGINT;
  v_sequence_called BOOLEAN;
BEGIN
  SELECT GREATEST(
    COALESCE((
      SELECT MAX(regexp_replace(license_no, '^TKD-[0-9]{4}-', '')::BIGINT)
      FROM public.athletes
      WHERE license_no ~ '^TKD-[0-9]{4}-[0-9]+$'
    ), 0),
    COALESCE((
      SELECT MAX(regexp_replace(license_number, '^TKD-[0-9]{4}-', '')::BIGINT)
      FROM public.license_registry
      WHERE license_number ~ '^TKD-[0-9]{4}-[0-9]+$'
    ), 0)
  )
  INTO v_existing_max;

  SELECT last_value, is_called
  INTO v_sequence_value, v_sequence_called
  FROM public.tkd_official_license_number_seq;

  IF v_existing_max > 0 OR v_sequence_called THEN
    PERFORM setval(
      'public.tkd_official_license_number_seq',
      GREATEST(v_existing_max, v_sequence_value),
      TRUE
    );
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS athletes_license_no_unique_nonempty_idx
  ON public.athletes (license_no)
  WHERE NULLIF(BTRIM(license_no), '') IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS license_registry_number_unique_nonempty_idx
  ON public.license_registry (license_number)
  WHERE NULLIF(BTRIM(license_number), '') IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS license_registry_registration_unique_idx
  ON public.license_registry (registration_id)
  WHERE registration_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.can_create_official_athlete_profile()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.is_active = TRUE
      AND (
        profile.role::TEXT = 'federation'
        OR COALESCE(profile.is_super_admin, FALSE)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_create_official_athlete_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_create_official_athlete_profile() TO authenticated;

DROP POLICY IF EXISTS athletes_federation_insert_only ON public.athletes;
CREATE POLICY athletes_federation_insert_only
  ON public.athletes AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.can_create_official_athlete_profile());

DROP POLICY IF EXISTS athletes_federation_insert_allow ON public.athletes;
CREATE POLICY athletes_federation_insert_allow
  ON public.athletes AS PERMISSIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.can_create_official_athlete_profile());

CREATE OR REPLACE FUNCTION public.next_official_tkd_license_number()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_license_number TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Authentication is required to issue a license number.';
  END IF;

  IF NOT public.can_create_official_athlete_profile() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Only federation staff may issue official license numbers.';
  END IF;

  LOOP
    v_license_number := FORMAT(
      'TKD-%s-%s',
      TO_CHAR(CURRENT_DATE, 'YYYY'),
      LPAD(NEXTVAL('public.tkd_official_license_number_seq')::TEXT, 6, '0')
    );

    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.athletes AS a WHERE a.license_no = v_license_number
    ) AND NOT EXISTS (
      SELECT 1 FROM public.license_registry AS lr WHERE lr.license_number = v_license_number
    );
  END LOOP;

  RETURN v_license_number;
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_license_for_approved_registration(p_registration_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_registration public.public_registrations%ROWTYPE;
  v_existing public.license_registry%ROWTYPE;
  v_license_number TEXT;
  v_issued_at TIMESTAMPTZ;
  v_valid_until DATE;
  v_club_name TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Authentication is required to issue a license.';
  END IF;

  IF NOT public.can_create_official_athlete_profile() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Only federation staff may issue official licenses.';
  END IF;

  SELECT *
  INTO v_registration
  FROM public.public_registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Registration was not found.';
  END IF;

  IF COALESCE(v_registration.role::TEXT, '') <> 'athlete'
     OR COALESCE(v_registration.registration_status::TEXT, '') <> 'approved' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'The athlete registration must be federally approved first.';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.license_registry
  WHERE registration_id = p_registration_id
  FOR UPDATE;

  IF FOUND THEN
    RETURN JSONB_BUILD_OBJECT(
      'license_number', v_existing.license_number,
      'issued_at', v_existing.issued_at,
      'valid_until', v_existing.valid_until
    );
  END IF;

  v_license_number := public.next_official_tkd_license_number();
  v_issued_at := NOW();
  v_valid_until := (CURRENT_DATE + INTERVAL '1 year')::DATE;

  SELECT c.name
  INTO v_club_name
  FROM public.clubs AS c
  WHERE c.id = v_registration.club_id;

  v_club_name := COALESCE(v_club_name, v_registration.club_name_manual);

  INSERT INTO public.license_registry (
    registration_id,
    athlete_name,
    athlete_email,
    license_number,
    discipline,
    category,
    belt_grade,
    club_name,
    gender,
    date_of_birth,
    issued_at,
    issued_by,
    valid_until,
    license_status,
    pdf_generated,
    license_email_sent
  )
  VALUES (
    p_registration_id,
    v_registration.full_name,
    v_registration.email,
    v_license_number,
    v_registration.discipline,
    v_registration.category,
    v_registration.belt_grade,
    v_club_name,
    v_registration.gender,
    v_registration.date_of_birth,
    v_issued_at,
    v_user_id,
    v_valid_until,
    'active',
    FALSE,
    FALSE
  )
  RETURNING * INTO v_existing;

  UPDATE public.public_registrations
  SET license_no = v_license_number,
      license_generated_at = v_issued_at
  WHERE id = p_registration_id;

  RETURN JSONB_BUILD_OBJECT(
    'license_number', v_existing.license_number,
    'issued_at', v_existing.issued_at,
    'valid_until', v_existing.valid_until
  );
END;
$$;

REVOKE ALL ON FUNCTION public.next_official_tkd_license_number() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.issue_license_for_approved_registration(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_official_tkd_license_number() TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_license_for_approved_registration(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
