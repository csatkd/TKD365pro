-- ─── Event Files Migration ────────────────────────────────────────────────────
-- Adds storage bucket and metadata table for event-related file uploads
-- (posters, technical sheets, etc.) for competitions, formations, and grades

-- 1. Create event_file_type enum
DROP TYPE IF EXISTS public.event_file_type CASCADE;
CREATE TYPE public.event_file_type AS ENUM ('poster', 'fiche_technique', 'programme', 'resultats', 'autre');

-- 2. Create event_files metadata table
CREATE TABLE IF NOT EXISTS public.event_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL CHECK (event_type IN ('competition', 'formation', 'grade')),
  event_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size INTEGER,
  mime_type TEXT,
  file_category public.event_file_type DEFAULT 'autre'::public.event_file_type,
  uploaded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_event_files_event ON public.event_files(event_type, event_id);
CREATE INDEX IF NOT EXISTS idx_event_files_uploaded_by ON public.event_files(uploaded_by);

-- 4. Enable RLS
ALTER TABLE public.event_files ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies
DROP POLICY IF EXISTS "event_files_select_authenticated" ON public.event_files;
CREATE POLICY "event_files_select_authenticated"
ON public.event_files
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "event_files_insert_authenticated" ON public.event_files;
CREATE POLICY "event_files_insert_authenticated"
ON public.event_files
FOR INSERT
TO authenticated
WITH CHECK (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "event_files_delete_own" ON public.event_files;
CREATE POLICY "event_files_delete_own"
ON public.event_files
FOR DELETE
TO authenticated
USING (uploaded_by = auth.uid());

-- 6. Storage bucket creation via SQL (Supabase storage API)
-- Note: The bucket 'event-files' must be created via Supabase dashboard or API.
-- This migration creates the metadata table; bucket creation is handled by the application.
