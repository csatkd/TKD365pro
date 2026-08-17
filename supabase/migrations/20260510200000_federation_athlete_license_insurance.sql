-- Federation Athlete License & Insurance Management
-- Adds license status, insurance validity, and bulk control columns to athletes table

-- Add new columns to athletes table
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS license_status TEXT DEFAULT 'active' CHECK (license_status IN ('active', 'expired', 'suspended', 'pending')),
  ADD COLUMN IF NOT EXISTS license_expiry_date DATE,
  ADD COLUMN IF NOT EXISTS insurance_valid BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS insurance_expiry_date DATE,
  ADD COLUMN IF NOT EXISTS insurance_provider TEXT,
  ADD COLUMN IF NOT EXISTS federation_notes TEXT,
  ADD COLUMN IF NOT EXISTS last_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT;

-- Create athlete_bulk_actions table for audit trail of bulk operations
CREATE TABLE IF NOT EXISTS public.athlete_bulk_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type TEXT NOT NULL CHECK (action_type IN ('status_change', 'license_renewal', 'insurance_update', 'suspend', 'activate', 'export')),
  athlete_ids UUID[] NOT NULL,
  performed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  performed_by_name TEXT,
  details JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_athletes_license_status ON public.athletes(license_status);
CREATE INDEX IF NOT EXISTS idx_athletes_insurance_valid ON public.athletes(insurance_valid);
CREATE INDEX IF NOT EXISTS idx_athletes_license_expiry ON public.athletes(license_expiry_date);
CREATE INDEX IF NOT EXISTS idx_athletes_insurance_expiry ON public.athletes(insurance_expiry_date);
CREATE INDEX IF NOT EXISTS idx_bulk_actions_created ON public.athlete_bulk_actions(created_at DESC);

-- Enable RLS
ALTER TABLE public.athlete_bulk_actions ENABLE ROW LEVEL SECURITY;

-- RLS Policies for bulk_actions
DROP POLICY IF EXISTS "staff_manage_bulk_actions" ON public.athlete_bulk_actions;
CREATE POLICY "staff_manage_bulk_actions"
ON public.athlete_bulk_actions
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('federation', 'ligue')
  )
);

DROP POLICY IF EXISTS "staff_read_bulk_actions" ON public.athlete_bulk_actions;
CREATE POLICY "staff_read_bulk_actions"
ON public.athlete_bulk_actions
FOR SELECT
TO authenticated
USING (true);

-- Update existing athletes with mock license/insurance data
DO $$
DECLARE
  athlete_rec RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'athletes'
  ) THEN
    FOR athlete_rec IN SELECT id FROM public.athletes LOOP
      UPDATE public.athletes
      SET
        license_status = CASE (FLOOR(RANDOM() * 4))::INT
          WHEN 0 THEN 'active'
          WHEN 1 THEN 'active'
          WHEN 2 THEN 'expired'
          ELSE 'pending'
        END,
        license_expiry_date = CURRENT_DATE + (FLOOR(RANDOM() * 730 - 180))::INT,
        insurance_valid = (RANDOM() > 0.2),
        insurance_expiry_date = CURRENT_DATE + (FLOOR(RANDOM() * 365 - 60))::INT,
        insurance_provider = CASE (FLOOR(RANDOM() * 3))::INT
          WHEN 0 THEN 'MAIF Sport'
          WHEN 1 THEN 'AXA Fédérations'
          ELSE 'Groupama Sport'
        END
      WHERE id = athlete_rec.id
        AND license_status IS NULL;
    END LOOP;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data update skipped: %', SQLERRM;
END $$;
