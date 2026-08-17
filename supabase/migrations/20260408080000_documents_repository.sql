-- ─── Documents Repository Migration ─────────────────────────────────────────
-- Centralized repository for athlete certificates, event permits,
-- competition results, and federation documents.

-- ─── 1. ENUM TYPES ────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.doc_category CASCADE;
CREATE TYPE public.doc_category AS ENUM (
  'certificat_athlete',
  'permis_evenement',
  'resultat_competition',
  'document_federation'
);

DROP TYPE IF EXISTS public.doc_status CASCADE;
CREATE TYPE public.doc_status AS ENUM (
  'actif',
  'archivé'
);

-- ─── 2. STORAGE BUCKET ────────────────────────────────────────────────────────

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'federation-documents',
  'federation-documents',
  false,
  52428800, -- 50 MB
  ARRAY['application/pdf','image/jpeg','image/png','image/webp','application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
)
ON CONFLICT (id) DO NOTHING;

-- ─── 3. CORE TABLE ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.federation_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  description     TEXT,
  category        public.doc_category NOT NULL,
  doc_status      public.doc_status NOT NULL DEFAULT 'actif',
  file_path       TEXT,
  file_name       TEXT,
  file_size       BIGINT,
  file_type       TEXT,
  tags            TEXT[] DEFAULT '{}',
  related_entity  TEXT,
  related_id      UUID,
  issued_date     DATE,
  expiry_date     DATE,
  uploaded_by     UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 4. INDEXES ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_fed_docs_category    ON public.federation_documents(category);
CREATE INDEX IF NOT EXISTS idx_fed_docs_status      ON public.federation_documents(doc_status);
CREATE INDEX IF NOT EXISTS idx_fed_docs_uploaded_by ON public.federation_documents(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_fed_docs_created_at  ON public.federation_documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fed_docs_issued_date ON public.federation_documents(issued_date);

-- ─── 5. UPDATED_AT TRIGGER FUNCTION ──────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_fed_docs_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fed_docs_updated_at ON public.federation_documents;
CREATE TRIGGER trg_fed_docs_updated_at
  BEFORE UPDATE ON public.federation_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_fed_docs_updated_at();

-- ─── 6. ENABLE RLS ────────────────────────────────────────────────────────────

ALTER TABLE public.federation_documents ENABLE ROW LEVEL SECURITY;

-- ─── 7. RLS POLICIES ─────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "fed_docs_authenticated_select" ON public.federation_documents;
CREATE POLICY "fed_docs_authenticated_select"
  ON public.federation_documents
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "fed_docs_authenticated_insert" ON public.federation_documents;
CREATE POLICY "fed_docs_authenticated_insert"
  ON public.federation_documents
  FOR INSERT
  TO authenticated
  WITH CHECK (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "fed_docs_authenticated_update" ON public.federation_documents;
CREATE POLICY "fed_docs_authenticated_update"
  ON public.federation_documents
  FOR UPDATE
  TO authenticated
  USING (uploaded_by = auth.uid())
  WITH CHECK (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "fed_docs_authenticated_delete" ON public.federation_documents;
CREATE POLICY "fed_docs_authenticated_delete"
  ON public.federation_documents
  FOR DELETE
  TO authenticated
  USING (uploaded_by = auth.uid());

-- ─── 8. STORAGE RLS POLICIES ─────────────────────────────────────────────────

DROP POLICY IF EXISTS "fed_docs_storage_select" ON storage.objects;
CREATE POLICY "fed_docs_storage_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'federation-documents');

DROP POLICY IF EXISTS "fed_docs_storage_insert" ON storage.objects;
CREATE POLICY "fed_docs_storage_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'federation-documents');

DROP POLICY IF EXISTS "fed_docs_storage_update" ON storage.objects;
CREATE POLICY "fed_docs_storage_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'federation-documents');

DROP POLICY IF EXISTS "fed_docs_storage_delete" ON storage.objects;
CREATE POLICY "fed_docs_storage_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'federation-documents');

-- ─── 9. MOCK DATA removed ─────────────────────────────────────────────────────
-- Documents are uploaded through the application UI.
