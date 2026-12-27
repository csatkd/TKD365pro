-- Phase 21: isolated CONTRACT TEST ONLY. Not a Supabase migration.
-- storage is a local substitute; no real bucket, object, upload or signed URL.
BEGIN;
DO $guard$
DECLARE t text; n bigint;
BEGIN
 IF current_database()<>'tkd365_phase18_fixture' OR current_user<>'fixture_admin'
 OR current_setting('tkd365.phase21_fixture',true) IS DISTINCT FROM 'local-disposable'
 OR inet_server_addr() IS NOT NULL
 OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>63
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public')<>17
 OR EXISTS(SELECT 1 FROM auth.users)
 OR to_regnamespace('storage') IS NOT NULL OR to_regnamespace('fixture21') IS NOT NULL
 THEN RAISE EXCEPTION 'phase21 requires empty isolated phase20 fixture'; END IF;
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
  EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
  IF n<>0 THEN RAISE EXCEPTION 'phase21 requires empty baseline'; END IF;
 END LOOP;
END;
$guard$;

CREATE SCHEMA storage;
CREATE SCHEMA fixture21;
REVOKE ALL ON SCHEMA storage,fixture21 FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA storage,fixture21 TO anon,authenticated;
CREATE TABLE storage.buckets (
 id text PRIMARY KEY,
 public boolean NOT NULL DEFAULT false CHECK(public IS FALSE)
);
CREATE TABLE storage.objects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL REFERENCES storage.buckets(id),
 name text NOT NULL, mime_type text NOT NULL, UNIQUE(bucket_id,name)
);
-- Trusted, admin-side registry; clients cannot insert, edit, transfer or delete.
-- Exact bucket + key, never infer ownership from names, prefixes, uploader or display labels.
CREATE TABLE fixture21.document_links(
 bucket_id text NOT NULL, name text NOT NULL,
 athlete_id uuid REFERENCES public.athletes(id) ON DELETE RESTRICT,
 club_id uuid REFERENCES public.clubs(id) ON DELETE RESTRICT,
 verified boolean NOT NULL DEFAULT false,
 PRIMARY KEY(bucket_id,name), FOREIGN KEY(bucket_id,name) REFERENCES storage.objects(bucket_id,name) ON DELETE RESTRICT,
 CHECK(name ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.[A-Za-z0-9]+$'),
 CHECK((bucket_id IN ('athlete-certificates','athlete-documents','athlete-files','id-photos')
         AND athlete_id IS NOT NULL AND club_id IS NOT NULL)
    OR (bucket_id='club-registration-docs' AND athlete_id IS NULL AND club_id IS NOT NULL))
);
-- Separate protected publication registry: only exact, approved, raster media
-- in the existing media-library prefix, never federation/financial documents.
CREATE TABLE fixture21.published_media (
 bucket_id text NOT NULL CHECK(bucket_id='federation-documents'),
 name text NOT NULL CHECK(name ~ '^media-library/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(jpeg|jpg|png|webp|gif)$'),
 active boolean NOT NULL DEFAULT false,
 PRIMARY KEY(bucket_id,name), FOREIGN KEY(bucket_id,name) REFERENCES storage.objects(bucket_id,name) ON DELETE RESTRICT
);

DO $lock$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['storage.buckets','storage.objects','fixture21.document_links','fixture21.published_media'] LOOP
  EXECUTE 'ALTER TABLE '||t||' ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE '||t||' FORCE ROW LEVEL SECURITY';
  EXECUTE 'REVOKE ALL ON '||t||' FROM PUBLIC,anon,authenticated,service_role';
 END LOOP;
END;
$lock$;

GRANT SELECT(bucket_id,name,athlete_id,club_id,verified) ON fixture21.document_links TO authenticated;
CREATE POLICY own_verified_document ON fixture21.document_links FOR SELECT TO authenticated
USING (verified IS TRUE AND EXISTS (
 SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid()
 AND p.club_id=document_links.club_id::text AND (
  (p.role='club' AND document_links.athlete_id IS NULL AND document_links.bucket_id='club-registration-docs')
  OR (p.role IN ('club','athlete') AND EXISTS(SELECT 1 FROM public.athletes a
      WHERE a.id=document_links.athlete_id AND a.club_id=document_links.club_id
      AND (p.role='club' OR a.user_id=p.id)))
 )
));

GRANT SELECT(bucket_id,name,active) ON fixture21.published_media TO anon,authenticated;
CREATE POLICY approved_public_media ON fixture21.published_media FOR SELECT TO anon,authenticated
USING(active IS TRUE);

GRANT SELECT(id,bucket_id,name,mime_type) ON storage.objects TO anon,authenticated;
CREATE POLICY scoped_document ON storage.objects FOR SELECT TO authenticated
USING((bucket_id<>'id-photos' OR mime_type IN ('image/jpeg','image/png','image/webp','image/gif'))
 AND EXISTS(SELECT 1 FROM fixture21.document_links d
 WHERE d.bucket_id=objects.bucket_id AND d.name=objects.name));
CREATE POLICY published_raster_media ON storage.objects FOR SELECT TO anon,authenticated
USING(bucket_id='federation-documents' AND mime_type IN ('image/jpeg','image/png','image/webp','image/gif')
 AND EXISTS(SELECT 1 FROM fixture21.published_media m WHERE m.bucket_id=objects.bucket_id AND m.name=objects.name AND m.active));

INSERT INTO storage.buckets(id) VALUES ('athlete-certificates'),('athlete-documents'),('athlete-files'),
 ('club-registration-docs'),('federation-documents'),('id-photos');
COMMIT;
