BEGIN;

CREATE TABLE IF NOT EXISTS public.password_recovery_rate_limits (
  key_hash text PRIMARY KEY CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.password_recovery_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.password_recovery_rate_limits
  FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX IF NOT EXISTS password_recovery_rate_limits_updated_at_idx
  ON public.password_recovery_rate_limits (updated_at);

CREATE OR REPLACE FUNCTION public.consume_password_recovery_rate_limit(
  p_ip_hash text,
  p_identifier_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_key text;
  v_window_minutes integer;
  v_max_attempts integer;
  v_attempt_count integer;
  v_allowed boolean := true;
BEGIN
  IF p_ip_hash !~ '^[0-9a-f]{64}$'
     OR p_identifier_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid password-recovery rate-limit key';
  END IF;

  FOR v_key IN
    SELECT DISTINCT candidate
    FROM unnest(ARRAY[p_ip_hash, p_identifier_hash]) AS keys(candidate)
    ORDER BY candidate
  LOOP
    IF v_key = p_ip_hash THEN
      v_window_minutes := 15;
      v_max_attempts := 8;
    ELSE
      v_window_minutes := 60;
      v_max_attempts := 4;
    END IF;

    INSERT INTO public.password_recovery_rate_limits
      (key_hash, window_started_at, attempt_count, updated_at)
    VALUES (v_key, now(), 1, now())
    ON CONFLICT (key_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN public.password_recovery_rate_limits.window_started_at
               <= now() - (v_window_minutes * interval '1 minute')
            THEN now()
          ELSE public.password_recovery_rate_limits.window_started_at
        END,
        attempt_count = CASE
          WHEN public.password_recovery_rate_limits.window_started_at
               <= now() - (v_window_minutes * interval '1 minute')
            THEN 1
          ELSE least(
            public.password_recovery_rate_limits.attempt_count + 1,
            v_max_attempts + 1
          )
        END,
        updated_at = now()
    RETURNING attempt_count INTO v_attempt_count;

    IF v_attempt_count > v_max_attempts THEN
      v_allowed := false;
    END IF;
  END LOOP;

  WITH expired AS (
    SELECT key_hash
    FROM public.password_recovery_rate_limits
    WHERE updated_at < now() - interval '36 hours'
    ORDER BY updated_at
    LIMIT 100
  )
  DELETE FROM public.password_recovery_rate_limits AS limits
  USING expired
  WHERE limits.key_hash = expired.key_hash;

  RETURN v_allowed;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_password_recovery_rate_limit(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_password_recovery_rate_limit(text, text)
  TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
