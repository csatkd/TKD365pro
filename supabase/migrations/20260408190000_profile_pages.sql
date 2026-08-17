-- ─── Profile Pages Migration ──────────────────────────────────────────────────
-- Adds emergency contact, address, email, and date_of_birth fields to athletes
-- Adds emergency contact and address fields to federation_staff

-- ─── Athletes: add missing profile columns ────────────────────────────────────
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS emergency_contact_relation TEXT DEFAULT '';

-- ─── Federation Staff: add missing profile columns ────────────────────────────
ALTER TABLE public.federation_staff
  ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS emergency_contact_relation TEXT DEFAULT '';

-- ─── Indexes ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_athletes_email ON public.athletes(email);
CREATE INDEX IF NOT EXISTS idx_athletes_license_no ON public.athletes(license_no);
CREATE INDEX IF NOT EXISTS idx_federation_staff_email ON public.federation_staff(email);
