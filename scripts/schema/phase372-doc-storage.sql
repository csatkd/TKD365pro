-- Synthetic local metadata only; no Storage service, bytes, credentials or live DB.
CREATE SCHEMA storage;
CREATE TABLE storage.objects(bucket_id text NOT NULL,name text NOT NULL,PRIMARY KEY(bucket_id,name));
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON SCHEMA storage FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON storage.objects FROM PUBLIC,anon,authenticated,service_role;
