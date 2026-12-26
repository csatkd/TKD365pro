-- Lets visitors display the media library images used by published homepage content.
-- The federation-documents bucket stays private: anonymous users can only sign a
-- media-library file while an active landing_content row references it.
-- Run once in the Supabase SQL editor.
BEGIN;

DROP POLICY IF EXISTS media_library_published_read ON storage.objects;
CREATE POLICY media_library_published_read ON storage.objects
  FOR SELECT TO anon
  USING (
    bucket_id = 'federation-documents'
    AND name LIKE 'media-library/%'
    AND EXISTS (
      SELECT 1 FROM public.landing_content
      WHERE landing_content.is_active
        AND landing_content.image_url = 'storage://federation-documents/' || objects.name
    )
  );

COMMIT;
