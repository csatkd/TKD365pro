-- Phase 39: remove excess SQL table privileges for athlete competition entries.
-- Prepared for review only. Do not execute on TKD365 without explicit approval.
-- Keep authenticated CRUD because existing app workflows still use direct PostgREST
-- reads/writes; RLS and the Phase 37/38 guards remain the row/field boundaries.

BEGIN;

REVOKE ALL PRIVILEGES
  ON TABLE public.athlete_competition_entries
  FROM anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.athlete_competition_entries
  FROM authenticated;

-- Fail closed if the intended ACL contract is not achieved.
DO $$
BEGIN
  IF has_table_privilege('anon', 'public.athlete_competition_entries', 'SELECT')
     OR has_table_privilege('anon', 'public.athlete_competition_entries', 'INSERT')
     OR has_table_privilege('anon', 'public.athlete_competition_entries', 'UPDATE')
     OR has_table_privilege('anon', 'public.athlete_competition_entries', 'DELETE')
     OR has_table_privilege('anon', 'public.athlete_competition_entries', 'TRUNCATE')
     OR has_table_privilege('anon', 'public.athlete_competition_entries', 'REFERENCES')
     OR has_table_privilege('anon', 'public.athlete_competition_entries', 'TRIGGER') THEN
    RAISE EXCEPTION 'Phase 39 ACL contract failed: anon retains table privileges';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.athlete_competition_entries', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.athlete_competition_entries', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.athlete_competition_entries', 'UPDATE')
     OR NOT has_table_privilege('authenticated', 'public.athlete_competition_entries', 'DELETE') THEN
    RAISE EXCEPTION 'Phase 39 ACL contract failed: authenticated CRUD was not preserved';
  END IF;

  IF has_table_privilege('authenticated', 'public.athlete_competition_entries', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.athlete_competition_entries', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.athlete_competition_entries', 'TRIGGER') THEN
    RAISE EXCEPTION 'Phase 39 ACL contract failed: authenticated retains excess table privileges';
  END IF;
END;
$$;

COMMIT;
