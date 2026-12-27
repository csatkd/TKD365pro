-- Fictional clubs, profiles and object keys, no actual binary files.
INSERT INTO public.clubs(id,name,code) VALUES (md5('club-a')::uuid,'Same name','FA'),(md5('club-b')::uuid,'Same name','FB');
INSERT INTO auth.users(id) SELECT md5(x)::uuid FROM unnest(ARRAY['club-a-user','club-b-user','athlete-a-user','athlete-b-user','inactive','locked','independent','judge','unknown']) x;
INSERT INTO public.user_profiles(id,email,role,club_id,is_active,account_locked,is_independent_organizer)
SELECT md5(x)::uuid,x||'@example.invalid',CASE
 WHEN x LIKE 'athlete-%' THEN 'athlete'::public.federation_role
 WHEN x='judge' THEN 'arbitre'::public.federation_role ELSE 'club'::public.federation_role END,
 CASE WHEN x IN ('club-b-user','athlete-b-user') THEN md5('club-b')::uuid::text
 WHEN x='unknown' THEN 'Same name' ELSE md5('club-a')::uuid::text END,
 x<>'inactive',x='locked',x='independent'
FROM unnest(ARRAY['club-a-user','club-b-user','athlete-a-user','athlete-b-user','inactive','locked','independent','judge','unknown']) x;
INSERT INTO public.athletes(id,name,license_no,club_id,user_id) VALUES
 (md5('athlete-a')::uuid,'Synthetic','FA',md5('club-a')::uuid,md5('athlete-a-user')::uuid),
 (md5('athlete-b')::uuid,'Synthetic','FB',md5('club-b')::uuid,md5('athlete-b-user')::uuid);

-- Identical object key in different buckets: permissions must bind both parts.
INSERT INTO storage.objects(bucket_id,name,mime_type)
SELECT b.id,'verified/a.pdf','application/pdf' FROM storage.buckets b WHERE b.id IN ('athlete-certificates','athlete-documents','athlete-files');
INSERT INTO storage.objects(bucket_id,name,mime_type) VALUES
 ('id-photos','verified/a.png','image/png'),
 ('id-photos','verified/spoof.png','application/pdf'),
 ('athlete-documents','verified/b.pdf','application/pdf'),
 ('athlete-files','unverified/a.pdf','application/pdf'),
 ('athlete-files','contradiction/a.pdf','application/pdf'),
 ('athlete-files','orphan/a.pdf','application/pdf'),
 ('club-registration-docs','verified/a.pdf','application/pdf'),
 ('club-registration-docs','verified/b.pdf','application/pdf'),
 ('federation-documents','verified/a.pdf','application/pdf'),
 ('federation-documents','media-library/published.png','image/png'),
 ('federation-documents','media-library/draft.png','image/png'),
 ('federation-documents','media-library/spoof.png','application/pdf'),
 ('federation-documents','media-library/unlinked.png','image/png');
INSERT INTO fixture21.document_links(bucket_id,name,athlete_id,club_id,verified)
SELECT bucket_id,name,md5('athlete-a')::uuid,md5('club-a')::uuid,true
FROM storage.objects WHERE name='verified/a.pdf' AND bucket_id IN ('athlete-certificates','athlete-documents','athlete-files');
INSERT INTO fixture21.document_links VALUES
 ('id-photos','verified/a.png',md5('athlete-a')::uuid,md5('club-a')::uuid,true),
 ('id-photos','verified/spoof.png',md5('athlete-a')::uuid,md5('club-a')::uuid,true),
 ('athlete-documents','verified/b.pdf',md5('athlete-b')::uuid,md5('club-b')::uuid,true),
 ('athlete-files','unverified/a.pdf',md5('athlete-a')::uuid,md5('club-a')::uuid,false),
 ('athlete-files','contradiction/a.pdf',md5('athlete-b')::uuid,md5('club-a')::uuid,true),
 ('club-registration-docs','verified/a.pdf',NULL,md5('club-a')::uuid,true),
 ('club-registration-docs','verified/b.pdf',NULL,md5('club-b')::uuid,true);
INSERT INTO fixture21.published_media VALUES
 ('federation-documents','media-library/published.png',true),
 ('federation-documents','media-library/draft.png',false),
 ('federation-documents','media-library/spoof.png',true);

DO $invariant$
BEGIN
 IF EXISTS(SELECT 1 FROM storage.buckets WHERE public IS TRUE) THEN RAISE EXCEPTION 'public bucket'; END IF;
 BEGIN
  UPDATE storage.buckets SET public=true WHERE id='athlete-documents';
  RAISE EXCEPTION 'public bucket accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name,mime_type) VALUES('federation-documents','media-library/../private.png','image/png');
  INSERT INTO fixture21.published_media VALUES ('federation-documents','media-library/../private.png',true);
  RAISE EXCEPTION 'unsafe path accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
 WHERE n.nspname IN ('storage','fixture21') AND c.relkind='r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity))
 THEN RAISE EXCEPTION 'document table not protected'; END IF;
END;
$invariant$;

SET ROLE authenticated;
DO $scope$
DECLARE x text; n bigint; expected bigint;
BEGIN
 FOREACH x IN ARRAY ARRAY['club-a-user','club-b-user','athlete-a-user','athlete-b-user','inactive','locked','independent','judge','unknown','missing'] LOOP
  PERFORM set_config('request.jwt.claim.sub',md5(x)::uuid::text,false);
  -- Include public image for every identity; only private, verified links vary.
  expected:=CASE x WHEN 'club-a-user' THEN 6 WHEN 'club-b-user' THEN 3 WHEN 'athlete-a-user' THEN 5 WHEN 'athlete-b-user' THEN 2 ELSE 1 END;
  SELECT count(*) INTO n FROM storage.objects;
  IF n<>expected THEN RAISE EXCEPTION 'unexpected document count for %: % <> %',x,n,expected; END IF;
  IF EXISTS(SELECT 1 FROM storage.objects WHERE name IN ('unverified/a.pdf','contradiction/a.pdf','orphan/a.pdf','media-library/draft.png','media-library/spoof.png','media-library/unlinked.png','verified/spoof.png')
    OR (bucket_id='federation-documents' AND name<>'media-library/published.png'))
  THEN RAISE EXCEPTION 'protected object visible for %',x; END IF;
  IF x IN ('club-a-user','athlete-a-user') AND EXISTS(SELECT 1 FROM storage.objects WHERE name='verified/b.pdf')
  THEN RAISE EXCEPTION 'cross-club document exposed'; END IF;
  IF x IN ('club-b-user','athlete-b-user') AND EXISTS(SELECT 1 FROM storage.objects WHERE name IN ('verified/a.pdf','verified/a.png'))
  THEN RAISE EXCEPTION 'cross-club document exposed'; END IF;
 END LOOP;
END;
$scope$;
RESET ROLE;
SET ROLE anon;
DO $public$
BEGIN
 IF (SELECT count(*) FROM storage.objects)<>1
 OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='federation-documents' AND name='media-library/published.png')
 THEN RAISE EXCEPTION 'anonymous exposure'; END IF;
END;
$public$;
RESET ROLE;
