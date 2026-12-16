-- Prevent simultaneous check-in devices from creating duplicate active rows.
-- A checkout ends the active period; a different session remains independent.
-- Existing attendance rows are never deleted or modified by this fix.

BEGIN;

DO $$
DECLARE
  duplicate_groups text;
BEGIN
  SELECT string_agg(
    format(
      'event=%s, license=%s, session=%s (%s active rows)',
      event_id,
      license_no,
      session_key,
      row_count
    ),
    '; '
  )
  INTO duplicate_groups
  FROM (
    SELECT
      event_id,
      license_no,
      COALESCE(session_label, '') AS session_key,
      count(*) AS row_count
    FROM public.event_checkins
    WHERE checkout_at IS NULL
      AND event_id IS NOT NULL
      AND license_no IS NOT NULL
    GROUP BY event_id, license_no, COALESCE(session_label, '')
    HAVING count(*) > 1
    ORDER BY event_id, license_no, session_key
    LIMIT 10
  ) AS active_duplicates;

  IF duplicate_groups IS NOT NULL THEN
    RAISE EXCEPTION
      'Cannot add active check-in uniqueness because duplicate rows already exist. Review and resolve these groups without deleting attendance history: %',
      duplicate_groups;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS event_checkins_one_active_athlete_event_session
  ON public.event_checkins (
    event_id,
    license_no,
    (COALESCE(session_label, ''))
  )
  WHERE checkout_at IS NULL
    AND event_id IS NOT NULL
    AND license_no IS NOT NULL;

COMMIT;
