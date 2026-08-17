-- ─── Federation Repository — Version Control Extension ──────────────────────
-- Adds version history tracking to federation_documents.
-- The federation_documents table already exists; this migration adds:
--   1. document_versions table (version history per document)
--   2. Additional columns on federation_documents for version metadata
--   3. New categories for circulars and regulations

-- ─── 1. EXTEND doc_category ENUM ─────────────────────────────────────────────
-- Add new values safely (ALTER TYPE ADD VALUE is idempotent-safe via DO block)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'circulaire_officielle'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'doc_category' AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'))
  ) THEN
    ALTER TYPE public.doc_category ADD VALUE 'circulaire_officielle';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'reglement'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'doc_category' AND typnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public'))
  ) THEN
    ALTER TYPE public.doc_category ADD VALUE 'reglement';
  END IF;
END $$;

-- ─── 2. ADD VERSION COLUMNS TO federation_documents ──────────────────────────

ALTER TABLE public.federation_documents
  ADD COLUMN IF NOT EXISTS version_number   INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_latest        BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS parent_doc_id    UUID REFERENCES public.federation_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS change_summary   TEXT;

-- ─── 3. DOCUMENT VERSIONS TABLE ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.document_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES public.federation_documents(id) ON DELETE CASCADE,
  version_number  INTEGER NOT NULL,
  file_path       TEXT,
  file_name       TEXT,
  file_size       BIGINT,
  file_type       TEXT,
  change_summary  TEXT,
  uploaded_by     UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 4. INDEXES ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_doc_versions_document_id ON public.document_versions(document_id);
CREATE INDEX IF NOT EXISTS idx_doc_versions_created_at  ON public.document_versions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fed_docs_parent_doc_id   ON public.federation_documents(parent_doc_id);
CREATE INDEX IF NOT EXISTS idx_fed_docs_is_latest       ON public.federation_documents(is_latest);

-- ─── 5. ENABLE RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;

-- ─── 6. RLS POLICIES ─────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "doc_versions_authenticated_select" ON public.document_versions;
CREATE POLICY "doc_versions_authenticated_select"
  ON public.document_versions
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "doc_versions_authenticated_insert" ON public.document_versions;
CREATE POLICY "doc_versions_authenticated_insert"
  ON public.document_versions
  FOR INSERT
  TO authenticated
  WITH CHECK (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "doc_versions_authenticated_delete" ON public.document_versions;
CREATE POLICY "doc_versions_authenticated_delete"
  ON public.document_versions
  FOR DELETE
  TO authenticated
  USING (uploaded_by = auth.uid());
