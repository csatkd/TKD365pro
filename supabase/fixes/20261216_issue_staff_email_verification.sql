-- Issue staff verification codes without requiring a unique staff_id constraint.
-- Run in Supabase SQL Editor after 20261214_close_open_table_access.sql.
-- Each request locks its staff row, removes older unused codes, and inserts the
-- replacement in one transaction.

BEGIN;

CREATE OR REPLACE FUNCTION public.issue_staff_email_verification(
  p_staff_id uuid,
  p_email text,
  p_token text,
  p_expires_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staff_email text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.is_active IS DISTINCT FROM false
      AND (
        p.role IN ('federation', 'ligue')
        OR coalesce(p.is_admin, false)
        OR coalesce(p.is_super_admin, false)
      )
  ) THEN
    RAISE EXCEPTION 'Not authorized to issue staff verification codes';
  END IF;
  IF p_staff_id IS NULL
    OR p_email IS NULL
    OR btrim(p_email) = ''
    OR p_token IS NULL
    OR p_token !~ '^[0-9]{6}$'
    OR p_expires_at IS NULL
    OR p_expires_at <= now()
  THEN
    RAISE EXCEPTION 'Invalid staff verification request';
  END IF;

  SELECT fs.email
  INTO v_staff_email
  FROM public.federation_staff fs
  WHERE fs.id = p_staff_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff member not found';
  END IF;
  IF v_staff_email IS NULL OR lower(btrim(v_staff_email)) <> lower(btrim(p_email)) THEN
    RAISE EXCEPTION 'Email does not match the staff record';
  END IF;

  DELETE FROM public.staff_email_verifications
  WHERE staff_id = p_staff_id
    AND verified_at IS NULL;

  INSERT INTO public.staff_email_verifications (
    staff_id,
    email,
    token,
    verified_at,
    expires_at,
    created_at
  )
  VALUES (
    p_staff_id,
    v_staff_email,
    p_token,
    NULL,
    p_expires_at,
    now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.issue_staff_email_verification(uuid, text, text, timestamptz)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_staff_email_verification(uuid, text, text, timestamptz)
  TO authenticated;

COMMIT;
