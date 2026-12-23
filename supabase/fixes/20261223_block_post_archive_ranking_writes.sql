-- Protect post-competition rankings from writes after a competition is archived.
-- RLS blocks ordinary writes; the trigger takes a workflow-row lock to close the
-- race where a ranking write and the archive transition happen concurrently.

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.post_competition_rankings') IS NULL THEN
    RAISE EXCEPTION 'Required table public.post_competition_rankings is missing';
  END IF;
  IF to_regclass('public.competition_workflow_states') IS NULL THEN
    RAISE EXCEPTION 'Required table public.competition_workflow_states is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'post_competition_rankings'
      AND column_name = 'competition_id'
  ) THEN
    RAISE EXCEPTION 'post_competition_rankings.competition_id is missing';
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.guard_post_competition_rankings_archive()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_competition_id uuid;
  v_phase text;
BEGIN
  FOR v_competition_id IN
    SELECT DISTINCT candidate_id
    FROM unnest(
      CASE
        WHEN TG_OP = 'INSERT' THEN ARRAY[NEW.competition_id]
        WHEN TG_OP = 'DELETE' THEN ARRAY[OLD.competition_id]
        ELSE ARRAY[OLD.competition_id, NEW.competition_id]
      END
    ) AS candidates(candidate_id)
    WHERE candidate_id IS NOT NULL
    ORDER BY candidate_id
  LOOP
    v_phase := NULL;
    SELECT phase
      INTO v_phase
      FROM public.competition_workflow_states
     WHERE competition_id = v_competition_id
     FOR SHARE;

    IF v_phase = 'archived' THEN
      RAISE EXCEPTION 'Post-competition rankings are immutable after archival'
        USING ERRCODE = '55000';
    END IF;
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_post_competition_rankings_archive()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_post_competition_rankings_archive
  ON public.post_competition_rankings;
CREATE TRIGGER trg_guard_post_competition_rankings_archive
  BEFORE INSERT OR UPDATE OR DELETE ON public.post_competition_rankings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_post_competition_rankings_archive();

DROP POLICY IF EXISTS tkd365_post_competition_rankings_staff_write_insert
  ON public.post_competition_rankings;
DROP POLICY IF EXISTS tkd365_post_competition_rankings_staff_write_update
  ON public.post_competition_rankings;
DROP POLICY IF EXISTS tkd365_post_competition_rankings_staff_write_delete
  ON public.post_competition_rankings;

CREATE POLICY tkd365_post_competition_rankings_staff_write_insert
  ON public.post_competition_rankings AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff_user()
    AND NOT EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = post_competition_rankings.competition_id
        AND w.phase = 'archived'
    )
  );

CREATE POLICY tkd365_post_competition_rankings_staff_write_update
  ON public.post_competition_rankings AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (
    public.is_staff_user()
    AND NOT EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = post_competition_rankings.competition_id
        AND w.phase = 'archived'
    )
  )
  WITH CHECK (
    public.is_staff_user()
    AND NOT EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = post_competition_rankings.competition_id
        AND w.phase = 'archived'
    )
  );

CREATE POLICY tkd365_post_competition_rankings_staff_write_delete
  ON public.post_competition_rankings AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (
    public.is_staff_user()
    AND NOT EXISTS (
      SELECT 1
      FROM public.competition_workflow_states w
      WHERE w.competition_id = post_competition_rankings.competition_id
        AND w.phase = 'archived'
    )
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
