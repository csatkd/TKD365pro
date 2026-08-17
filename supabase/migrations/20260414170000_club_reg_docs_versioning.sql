-- ─── Club Registration Documents — File Upload & Versioning ─────────────────
-- Adds file storage path, version tracking, and parent document reference
-- to enable PDF/scan upload with full version history.

-- 1. Add versioning columns to existing club_registration_documents table
ALTER TABLE public.club_registration_documents
  ADD COLUMN IF NOT EXISTS file_path       TEXT,
  ADD COLUMN IF NOT EXISTS file_size       BIGINT,
  ADD COLUMN IF NOT EXISTS mime_type       TEXT,
  ADD COLUMN IF NOT EXISTS version         INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS parent_doc_id   UUID REFERENCES public.club_registration_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_latest       BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS version_label   TEXT,
  ADD COLUMN IF NOT EXISTS updated_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;

-- 2. Index for version history lookups
CREATE INDEX IF NOT EXISTS idx_club_reg_docs_parent_id ON public.club_registration_documents(parent_doc_id);
CREATE INDEX IF NOT EXISTS idx_club_reg_docs_is_latest ON public.club_registration_documents(dossier_id, is_latest);
CREATE INDEX IF NOT EXISTS idx_club_reg_docs_doc_type  ON public.club_registration_documents(dossier_id, document_type);

-- 3. Storage bucket for club dossier files
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'club-registration-docs',
  'club-registration-docs',
  false,
  52428800,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/tiff',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
ON CONFLICT (id) DO NOTHING;

-- 4. Storage RLS policies
DROP POLICY IF EXISTS "club_reg_docs_upload" ON storage.objects;
CREATE POLICY "club_reg_docs_upload"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'club-registration-docs'
  AND EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('club', 'federation', 'ligue')
  )
);

DROP POLICY IF EXISTS "club_reg_docs_select" ON storage.objects;
CREATE POLICY "club_reg_docs_select"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'club-registration-docs'
  AND EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('club', 'federation', 'ligue')
  )
);

DROP POLICY IF EXISTS "club_reg_docs_delete" ON storage.objects;
CREATE POLICY "club_reg_docs_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'club-registration-docs'
  AND (
    owner = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
      AND up.role IN ('federation', 'ligue')
    )
  )
);

-- 5. Function to mark previous versions as non-latest when a new version is uploaded
CREATE OR REPLACE FUNCTION public.mark_previous_versions_not_latest()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- When a new doc is inserted with a parent_doc_id, mark the parent chain as not latest
  IF NEW.parent_doc_id IS NOT NULL THEN
    UPDATE public.club_registration_documents
    SET is_latest = false
    WHERE id = NEW.parent_doc_id
       OR (parent_doc_id = NEW.parent_doc_id AND id != NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_club_reg_docs_versioning ON public.club_registration_documents;
CREATE TRIGGER trg_club_reg_docs_versioning
AFTER INSERT ON public.club_registration_documents
FOR EACH ROW EXECUTE FUNCTION public.mark_previous_versions_not_latest();
