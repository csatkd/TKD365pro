-- ─── Federation / Club CSV Batch Athlete Import ──────────────────────────────
-- Migration: 20260509200000_federation_csv_athlete_import.sql

-- 1. ENUM types
DROP TYPE IF EXISTS public.csv_import_status CASCADE;
CREATE TYPE public.csv_import_status AS ENUM ('pending', 'processing', 'completed', 'failed', 'partial');

DROP TYPE IF EXISTS public.csv_row_status CASCADE;
CREATE TYPE public.csv_row_status AS ENUM ('ok', 'conflict', 'error', 'duplicate', 'skipped', 'imported');

DROP TYPE IF EXISTS public.csv_conflict_resolution CASCADE;
CREATE TYPE public.csv_conflict_resolution AS ENUM ('skip', 'overwrite', 'merge');

-- 2. Main import batch table
CREATE TABLE IF NOT EXISTS public.federation_athlete_imports (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uploaded_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  club_id             UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  file_name           TEXT NOT NULL,
  file_size           INTEGER,
  total_rows          INTEGER DEFAULT 0,
  ok_rows             INTEGER DEFAULT 0,
  conflict_rows       INTEGER DEFAULT 0,
  error_rows          INTEGER DEFAULT 0,
  imported_rows       INTEGER DEFAULT 0,
  skipped_rows        INTEGER DEFAULT 0,
  import_status       public.csv_import_status DEFAULT 'pending'::public.csv_import_status,
  default_resolution  public.csv_conflict_resolution DEFAULT 'skip'::public.csv_conflict_resolution,
  notes               TEXT,
  completed_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ DEFAULT now(),
  updated_at          TIMESTAMPTZ DEFAULT now()
);

-- 3. Per-row detail table
CREATE TABLE IF NOT EXISTS public.federation_athlete_import_rows (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id           UUID NOT NULL REFERENCES public.federation_athlete_imports(id) ON DELETE CASCADE,
  row_index           INTEGER NOT NULL,
  raw_data            JSONB,
  full_name           TEXT,
  license_no          TEXT,
  club_name           TEXT,
  belt                TEXT,
  category            TEXT,
  gender              TEXT,
  birth_date          DATE,
  email               TEXT,
  phone               TEXT,
  row_status          public.csv_row_status DEFAULT 'ok'::public.csv_row_status,
  conflict_fields     TEXT[],
  conflict_resolution public.csv_conflict_resolution DEFAULT 'skip'::public.csv_conflict_resolution,
  existing_athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  created_athlete_id  UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  error_message       TEXT,
  created_at          TIMESTAMPTZ DEFAULT now()
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_fed_athlete_imports_uploaded_by ON public.federation_athlete_imports(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_fed_athlete_imports_club_id ON public.federation_athlete_imports(club_id);
CREATE INDEX IF NOT EXISTS idx_fed_athlete_imports_status ON public.federation_athlete_imports(import_status);
CREATE INDEX IF NOT EXISTS idx_fed_athlete_import_rows_import_id ON public.federation_athlete_import_rows(import_id);
CREATE INDEX IF NOT EXISTS idx_fed_athlete_import_rows_status ON public.federation_athlete_import_rows(row_status);

-- 5. Updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_fed_import_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fed_athlete_imports_updated_at ON public.federation_athlete_imports;
CREATE TRIGGER trg_fed_athlete_imports_updated_at
  BEFORE UPDATE ON public.federation_athlete_imports
  FOR EACH ROW EXECUTE FUNCTION public.set_fed_import_updated_at();

-- 6. Enable RLS
ALTER TABLE public.federation_athlete_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.federation_athlete_import_rows ENABLE ROW LEVEL SECURITY;

-- 7. RLS Policies — federation_athlete_imports
DROP POLICY IF EXISTS "fed_import_select" ON public.federation_athlete_imports;
CREATE POLICY "fed_import_select"
  ON public.federation_athlete_imports
  FOR SELECT
  TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'club', 'coach')
    )
  );

DROP POLICY IF EXISTS "fed_import_insert" ON public.federation_athlete_imports;
CREATE POLICY "fed_import_insert"
  ON public.federation_athlete_imports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue', 'club', 'coach')
    )
  );

DROP POLICY IF EXISTS "fed_import_update" ON public.federation_athlete_imports;
CREATE POLICY "fed_import_update"
  ON public.federation_athlete_imports
  FOR UPDATE
  TO authenticated
  USING (uploaded_by = auth.uid())
  WITH CHECK (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "fed_import_delete" ON public.federation_athlete_imports;
CREATE POLICY "fed_import_delete"
  ON public.federation_athlete_imports
  FOR DELETE
  TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

-- 8. RLS Policies — federation_athlete_import_rows
DROP POLICY IF EXISTS "fed_import_rows_select" ON public.federation_athlete_import_rows;
CREATE POLICY "fed_import_rows_select"
  ON public.federation_athlete_import_rows
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.federation_athlete_imports fi
      WHERE fi.id = import_id
        AND (
          fi.uploaded_by = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.user_profiles up
            WHERE up.id = auth.uid()
              AND up.role IN ('federation', 'ligue', 'club', 'coach')
          )
        )
    )
  );

DROP POLICY IF EXISTS "fed_import_rows_insert" ON public.federation_athlete_import_rows;
CREATE POLICY "fed_import_rows_insert"
  ON public.federation_athlete_import_rows
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.federation_athlete_imports fi
      WHERE fi.id = import_id
        AND fi.uploaded_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "fed_import_rows_update" ON public.federation_athlete_import_rows;
CREATE POLICY "fed_import_rows_update"
  ON public.federation_athlete_import_rows
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.federation_athlete_imports fi
      WHERE fi.id = import_id
        AND fi.uploaded_by = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.federation_athlete_imports fi
      WHERE fi.id = import_id
        AND fi.uploaded_by = auth.uid()
    )
  );
