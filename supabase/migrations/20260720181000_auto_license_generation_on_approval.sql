-- ─── Auto License Generation on Approval ───────────────────────────────────
-- 1. Adds license_email_sent tracking columns to license_registry
-- 2. Adds a DB trigger on public_registrations to auto-generate a license
--    entry whenever registration_status is set to 'approved'
-- Timestamp: 20260720181000

-- ─── 1. Add email tracking columns to license_registry ───────────────────────

ALTER TABLE public.license_registry
  ADD COLUMN IF NOT EXISTS license_email_sent BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS license_email_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_license_registry_email_sent
  ON public.license_registry(license_email_sent);

-- ─── 2. Function: generate a unique license number ───────────────────────────

CREATE OR REPLACE FUNCTION public.generate_license_number()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_year TEXT;
  v_rand TEXT;
  v_candidate TEXT;
  v_exists BOOLEAN;
BEGIN
  v_year := to_char(now(), 'YYYY');
  LOOP
    v_rand := upper(substring(md5(gen_random_uuid()::text) FROM 1 FOR 6));
    v_candidate := 'TKD-' || v_year || '-' || v_rand;
    SELECT EXISTS (
      SELECT 1 FROM public.license_registry WHERE license_number = v_candidate
    ) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;
  RETURN v_candidate;
END;
$$;

-- ─── 3. Trigger function: auto-insert license on approval ─────────────────────

CREATE OR REPLACE FUNCTION public.auto_generate_license_on_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_license_number TEXT;
  v_valid_until DATE;
  v_club_name TEXT;
BEGIN
  -- Only fire when status transitions TO 'approved'
  IF NEW.registration_status = 'approved' AND
     (OLD.registration_status IS DISTINCT FROM 'approved') THEN

    -- Check if a license already exists for this registration
    IF EXISTS (
      SELECT 1 FROM public.license_registry
      WHERE registration_id = NEW.id
    ) THEN
      RETURN NEW;
    END IF;

    -- Resolve club name
    v_club_name := COALESCE(
      (SELECT name FROM public.clubs WHERE id = NEW.club_id LIMIT 1),
      NEW.club_name_manual
    );

    v_license_number := public.generate_license_number();
    v_valid_until := (CURRENT_DATE + INTERVAL '1 year')::DATE;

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
    ) VALUES (
      NEW.id,
      NEW.full_name,
      NEW.email,
      v_license_number,
      NEW.discipline,
      NEW.category,
      NEW.belt_grade,
      v_club_name,
      NEW.gender,
      NEW.date_of_birth,
      now(),
      NEW.reviewed_by,
      v_valid_until,
      'active',
      false,
      false
    );

    -- Stamp license_generated_at on the registration row
    NEW.license_generated_at := now();

  END IF;

  RETURN NEW;
END;
$$;

-- ─── 4. Attach trigger to public_registrations ────────────────────────────────

DROP TRIGGER IF EXISTS trg_auto_generate_license ON public.public_registrations;
CREATE TRIGGER trg_auto_generate_license
  BEFORE UPDATE ON public.public_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_generate_license_on_approval();

-- ─── 5. Add license_generated_at column if missing ───────────────────────────

ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS license_generated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_public_registrations_license_generated
  ON public.public_registrations(license_generated_at);
