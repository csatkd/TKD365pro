-- Manual READ-ONLY inventory on the independently confirmed test instance.
-- NOT a migration. No data records, secrets, policy expressions or function
-- definitions are read. Results remain private; never commit real findings.
BEGIN TRANSACTION READ ONLY;

-- Empty schemas appear explicitly. This is only the public/storage inventory,
-- not a claim that no other schema is exposed through the Data API.
WITH desired(schema_name) AS (VALUES ('public'),('storage')),
rels AS (
  SELECT n.nspname, c.oid, c.relkind, c.relrowsecurity,
    EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid) AS has_policy,
    (coalesce(c.reloptions,ARRAY[]::text[]) @> ARRAY['security_invoker=true']) AS invoker,
    (has_table_privilege('anon',c.oid,'SELECT') OR
     has_table_privilege('anon',c.oid,'INSERT') OR
     has_table_privilege('anon',c.oid,'UPDATE') OR
     has_table_privilege('anon',c.oid,'DELETE') OR
     has_table_privilege('authenticated',c.oid,'SELECT') OR
     has_table_privilege('authenticated',c.oid,'INSERT') OR
     has_table_privilege('authenticated',c.oid,'UPDATE') OR
     has_table_privilege('authenticated',c.oid,'DELETE')) AS client_granted,
    (has_table_privilege('anon',c.oid,'SELECT') OR
     has_table_privilege('authenticated',c.oid,'SELECT')) AS client_readable
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('public','storage') AND c.relkind IN ('r','p','v','m')
)
SELECT d.schema_name,
  count(r.oid) FILTER (WHERE r.relkind IN ('r','p')) AS tables,
  count(r.oid) FILTER (WHERE r.relkind IN ('r','p') AND r.relrowsecurity) AS rls_enabled,
  count(r.oid) FILTER (WHERE r.relkind IN ('r','p') AND NOT r.relrowsecurity AND r.client_granted) AS unprotected_granted_tables,
  count(r.oid) FILTER (WHERE r.relkind IN ('r','p') AND r.relrowsecurity AND NOT r.has_policy AND r.client_granted) AS granted_rls_without_policy,
  count(r.oid) FILTER (WHERE r.relkind IN ('v','m')) AS views,
  count(r.oid) FILTER (WHERE r.relkind IN ('v','m') AND NOT r.invoker AND r.client_readable) AS readable_non_invoker_views
FROM desired d LEFT JOIN rels r ON r.nspname=d.schema_name
GROUP BY d.schema_name ORDER BY d.schema_name;

-- Core references from the existing app; presence is necessary, not sufficient.
WITH expected(name) AS (VALUES ('competitions'),('user_profiles'),('tatami_sessions'),
  ('tatami_match_slots'),('competition_categories'),('athlete_competition_entries'),('kyorugi_registrations'))
SELECT name, EXISTS (
  SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relname=expected.name AND c.relkind IN ('r','p','v','m')
) AS present FROM expected ORDER BY name;

-- Review of executable SECURITY DEFINER functions: an aggregate signal,
-- not a determination of exploitability. Some managed functions are intended.
SELECT count(*) FILTER (WHERE has_function_privilege('anon',p.oid,'EXECUTE')) AS anon_executable,
       count(*) FILTER (WHERE has_function_privilege('authenticated',p.oid,'EXECUTE')) AS authenticated_executable
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prosecdef AND p.prokind IN ('f','p');

COMMIT;
