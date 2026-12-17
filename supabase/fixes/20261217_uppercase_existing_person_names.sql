-- Backfill existing personal names to uppercase.
-- Run only in the external Supabase SQL editor after reviewing the target list.
-- This changes letter casing in place; it does not alter spacing or organization names.
-- The script skips any allowlisted column that is absent in the live schema.

BEGIN;

DO $$
DECLARE
  target RECORD;
  updated_rows BIGINT;
BEGIN
  FOR target IN
    SELECT * FROM (VALUES
      ('user_profiles', 'full_name'),
      ('athletes', 'name'),
      ('arbiters', 'full_name'),
      ('judge_profiles', 'full_name'),
      ('federation_staff', 'full_name'),
      ('club_members', 'full_name'),
      ('public_registrations', 'full_name'),
      ('public_club_join_requests', 'full_name'),
      ('event_registrations', 'full_name'),
      ('event_registrations', 'club_representative'),
      ('competition_public_entries', 'athlete_full_name'),
      ('competition_public_entries', 'club_contact_name'),
      ('competition_athlete_registrations', 'athlete_name'),
      ('belt_exam_candidates', 'full_name')
    ) AS allowed_names(table_name, column_name)
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND information_schema.columns.table_name = target.table_name
        AND information_schema.columns.column_name = target.column_name
        AND information_schema.columns.data_type IN ('text', 'character varying', 'character')
    ) THEN
      EXECUTE format(
        'UPDATE public.%I
         SET %I = UPPER(%I)
         WHERE %I IS NOT NULL AND %I IS DISTINCT FROM UPPER(%I)',
        target.table_name,
        target.column_name,
        target.column_name,
        target.column_name,
        target.column_name,
        target.column_name
      );
      GET DIAGNOSTICS updated_rows = ROW_COUNT;
      RAISE NOTICE 'public.%.% : % ligne(s) normalisée(s)',
        target.table_name, target.column_name, updated_rows;
    ELSE
      RAISE NOTICE 'Ignoré, colonne absente ou non textuelle : public.%.%',
        target.table_name, target.column_name;
    END IF;
  END LOOP;

  FOR target IN
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN (
        'user_profiles', 'athletes', 'arbiters', 'judge_profiles',
        'federation_staff', 'club_members', 'public_registrations',
        'public_club_join_requests', 'event_registrations',
        'competition_public_entries', 'competition_athlete_registrations',
        'belt_exam_candidates'
      )
      AND column_name IN ('first_name', 'last_name', 'given_name', 'family_name')
      AND data_type IN ('text', 'character varying', 'character')
  LOOP
    EXECUTE format(
      'UPDATE public.%I
       SET %I = UPPER(%I)
       WHERE %I IS NOT NULL AND %I IS DISTINCT FROM UPPER(%I)',
      target.table_name,
      target.column_name,
      target.column_name,
      target.column_name,
      target.column_name,
      target.column_name
    );
    GET DIAGNOSTICS updated_rows = ROW_COUNT;
    RAISE NOTICE 'public.%.% : % ligne(s) normalisée(s)',
      target.table_name, target.column_name, updated_rows;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_registrations'
      AND column_name = 'athlete_names'
      AND data_type = 'ARRAY'
      AND udt_name = '_text'
  ) THEN
    EXECUTE
      'UPDATE public.event_registrations
       SET athlete_names = ARRAY(
         SELECT UPPER(person_name)
         FROM unnest(athlete_names) AS names(person_name)
       )
       WHERE athlete_names IS NOT NULL
         AND athlete_names IS DISTINCT FROM ARRAY(
           SELECT UPPER(person_name)
           FROM unnest(athlete_names) AS names(person_name)
         )';
    GET DIAGNOSTICS updated_rows = ROW_COUNT;
    RAISE NOTICE 'public.event_registrations.athlete_names : % ligne(s) normalisée(s)', updated_rows;
  ELSE
    RAISE NOTICE 'Ignoré, colonne tableau absente : public.event_registrations.athlete_names';
  END IF;
END;
$$;

COMMIT;
