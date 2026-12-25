import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const migration = readFileSync(
  new URL("../../supabase/fixes/20261225_federation_partner_directory.sql", import.meta.url),
  "utf8",
);

test("the private directory is separate from homepage logo records", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.federation_partners/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.federation_partner_agreements/);
  assert.doesNotMatch(migration, /ALTER TABLE public\.landing_partners/);
  assert.doesNotMatch(migration, /DROP TABLE public\.landing_partners/);
});

test("only active federation profiles and super admins can manage private records", () => {
  assert.match(migration, /profile\.is_active IS TRUE/);
  assert.match(migration, /profile\.role::text = 'federation'/);
  assert.match(migration, /profile\.is_super_admin IS TRUE/);
  assert.match(migration, /ALTER TABLE public\.federation_partners ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /ALTER TABLE public\.federation_partner_agreements ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /CREATE POLICY federation_partners_manager_insert/);
  assert.match(migration, /CREATE POLICY federation_partner_agreements_manager_update/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.federation_partners TO authenticated/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.federation_partner_agreements TO authenticated/);
  assert.doesNotMatch(migration, /GRANT [^;]*DELETE ON TABLE public\.federation_partner/);
});

test("the anonymous listing returns only explicitly public partner fields", () => {
  const rpcBody = migration.match(
    /CREATE OR REPLACE FUNCTION public\.list_public_federation_partners\(\)([\s\S]*?)\$\$;/,
  )?.[1];
  assert.ok(rpcBody, "public partner listing function exists");
  assert.match(rpcBody, /SECURITY DEFINER/);
  assert.match(rpcBody, /partner\.status = 'active'/);
  assert.match(rpcBody, /partner\.show_on_public_page IS TRUE/);
  assert.match(rpcBody, /partner\.organization_name/);
  assert.match(rpcBody, /partner\.logo_url/);
  assert.doesNotMatch(rpcBody, /contact_name|contact_email|contact_phone|notes|amount_fcfa|agreement/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.list_public_federation_partners\(\) TO anon, authenticated/);
});

test("cash amounts are whole FCFA and non-cash support is described separately", () => {
  assert.match(migration, /amount_fcfa\s+bigint/);
  assert.match(migration, /support_type = 'cash' AND amount_fcfa IS NOT NULL/);
  assert.match(migration, /support_type IN \('in_kind', 'services'\) AND amount_fcfa IS NULL/);
  assert.match(migration, /ends_on >= starts_on/);
});
