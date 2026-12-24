-- Prepare only: apply to the dedicated Supabase development project after review.
-- Official result rows are published only after the workflow enters `published`.
-- Preserve the installed discipline-aware medal refresh function and widen only
-- its allowed phase guard. The preparatory/results phase and archived phase stay
-- rejected; only active staff may call the public wrapper.

DO $migration$
DECLARE
  v_definition text;
  v_old_guard text := 'AND phase = ''results''';
  v_new_guard text := 'AND phase IN (''results'', ''published'')';
  v_old_count integer;
  v_new_count integer;
BEGIN
  IF to_regprocedure('public.refresh_club_medal_leaderboard(uuid)') IS NULL
     OR to_regprocedure('public.refresh_club_medal_leaderboard_unchecked(uuid)') IS NULL
     OR to_regprocedure('public.is_staff_user()') IS NULL THEN
    RAISE EXCEPTION
      'Medal refresh migration preflight failed: required ranking functions are missing.';
  END IF;

  SELECT pg_get_functiondef(
    'public.refresh_club_medal_leaderboard(uuid)'::regprocedure
  )
  INTO v_definition;

  v_old_count :=
    (length(v_definition) - length(replace(v_definition, v_old_guard, '')))
    / length(v_old_guard);
  v_new_count :=
    (length(v_definition) - length(replace(v_definition, v_new_guard, '')))
    / length(v_new_guard);

  IF v_old_count = 0 AND v_new_count = 1 THEN
    RETURN;
  END IF;

  IF v_old_count <> 1 OR v_new_count <> 0 THEN
    RAISE EXCEPTION
      'Medal refresh migration stopped: expected exactly one results-only phase guard.';
  END IF;

  v_definition := replace(v_definition, v_old_guard, v_new_guard);

  IF position(v_new_guard IN v_definition) = 0
     OR position(v_old_guard IN v_definition) > 0 THEN
    RAISE EXCEPTION
      'Medal refresh migration stopped: the phase guard could not be replaced safely.';
  END IF;

  EXECUTE v_definition;
  PERFORM pg_catalog.pg_notify('pgrst', 'reload schema');
END;
$migration$;
