-- Federal partner directory.
-- Additive and idempotent. Do not apply to production without explicit approval.
-- This schema is deliberately separate from landing_partners, which only stores
-- public homepage logos and links.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.user_profiles') IS NULL THEN
    RAISE EXCEPTION 'Prerequisite missing: public.user_profiles';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_profiles'
      AND column_name = 'role'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_profiles'
      AND column_name = 'is_active'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_profiles'
      AND column_name = 'is_super_admin'
  ) THEN
    RAISE EXCEPTION 'Prerequisite missing: user_profiles role, is_active, or is_super_admin';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.can_manage_federation_partner_directory()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.is_active IS TRUE
      AND (
        profile.role::text = 'federation'
        OR profile.is_super_admin IS TRUE
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_manage_federation_partner_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_federation_partner_directory() TO authenticated;

CREATE TABLE IF NOT EXISTS public.federation_partners (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_name     text NOT NULL
                        CHECK (char_length(btrim(organization_name)) BETWEEN 2 AND 180),
  category              text NOT NULL
                        CHECK (category IN ('institution', 'entreprise', 'media', 'sponsor', 'autre')),
  contact_name          text,
  contact_email         text,
  contact_phone         text,
  website_url           text,
  logo_url              text,
  status                text NOT NULL DEFAULT 'prospect'
                        CHECK (status IN ('prospect', 'active', 'inactive', 'archived')),
  show_on_public_page   boolean NOT NULL DEFAULT false,
  public_sort_order     integer NOT NULL DEFAULT 0,
  last_contact_date     date,
  notes                 text,
  created_by            uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_by            uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.federation_partner_agreements (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id            uuid NOT NULL REFERENCES public.federation_partners(id) ON DELETE CASCADE,
  title                 text NOT NULL
                        CHECK (char_length(btrim(title)) BETWEEN 2 AND 180),
  support_type          text NOT NULL
                        CHECK (support_type IN ('cash', 'in_kind', 'services', 'mixed')),
  amount_fcfa           bigint
                        CHECK (amount_fcfa IS NULL OR amount_fcfa >= 0),
  support_description   text,
  starts_on             date,
  ends_on               date,
  status                text NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft', 'active', 'completed', 'cancelled')),
  notes                 text,
  created_by            uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_by            uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT federation_partner_agreements_date_order
    CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT federation_partner_agreements_support_amount
    CHECK (
      (support_type = 'cash' AND amount_fcfa IS NOT NULL)
      OR (support_type = 'mixed' AND amount_fcfa IS NOT NULL AND NULLIF(btrim(support_description), '') IS NOT NULL)
      OR (support_type IN ('in_kind', 'services') AND amount_fcfa IS NULL AND NULLIF(btrim(support_description), '') IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS federation_partners_status_category_idx
  ON public.federation_partners (status, category);
CREATE INDEX IF NOT EXISTS federation_partners_public_order_idx
  ON public.federation_partners (public_sort_order, organization_name)
  WHERE status = 'active' AND show_on_public_page IS TRUE;
CREATE INDEX IF NOT EXISTS federation_partner_agreements_partner_idx
  ON public.federation_partner_agreements (partner_id, status);
CREATE INDEX IF NOT EXISTS federation_partner_agreements_end_date_idx
  ON public.federation_partner_agreements (ends_on)
  WHERE status = 'active';

ALTER TABLE public.federation_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.federation_partner_agreements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS federation_partners_manager_select ON public.federation_partners;
CREATE POLICY federation_partners_manager_select
  ON public.federation_partners
  FOR SELECT TO authenticated
  USING (public.can_manage_federation_partner_directory());

DROP POLICY IF EXISTS federation_partners_manager_insert ON public.federation_partners;
CREATE POLICY federation_partners_manager_insert
  ON public.federation_partners
  FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_federation_partner_directory());

DROP POLICY IF EXISTS federation_partners_manager_update ON public.federation_partners;
CREATE POLICY federation_partners_manager_update
  ON public.federation_partners
  FOR UPDATE TO authenticated
  USING (public.can_manage_federation_partner_directory())
  WITH CHECK (public.can_manage_federation_partner_directory());

DROP POLICY IF EXISTS federation_partner_agreements_manager_select ON public.federation_partner_agreements;
CREATE POLICY federation_partner_agreements_manager_select
  ON public.federation_partner_agreements
  FOR SELECT TO authenticated
  USING (public.can_manage_federation_partner_directory());

DROP POLICY IF EXISTS federation_partner_agreements_manager_insert ON public.federation_partner_agreements;
CREATE POLICY federation_partner_agreements_manager_insert
  ON public.federation_partner_agreements
  FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_federation_partner_directory());

DROP POLICY IF EXISTS federation_partner_agreements_manager_update ON public.federation_partner_agreements;
CREATE POLICY federation_partner_agreements_manager_update
  ON public.federation_partner_agreements
  FOR UPDATE TO authenticated
  USING (public.can_manage_federation_partner_directory())
  WITH CHECK (public.can_manage_federation_partner_directory());

REVOKE ALL ON TABLE public.federation_partners FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.federation_partner_agreements FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.federation_partners TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.federation_partner_agreements TO authenticated;

CREATE OR REPLACE FUNCTION public.set_federation_partner_audit_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
    NEW.created_at := now();
  ELSE
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;

  NEW.updated_by := auth.uid();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_federation_partner_audit_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_federation_partner_audit_fields() TO authenticated;

DROP TRIGGER IF EXISTS federation_partners_set_audit_fields ON public.federation_partners;
CREATE TRIGGER federation_partners_set_audit_fields
  BEFORE INSERT OR UPDATE ON public.federation_partners
  FOR EACH ROW EXECUTE FUNCTION public.set_federation_partner_audit_fields();

DROP TRIGGER IF EXISTS federation_partner_agreements_set_audit_fields ON public.federation_partner_agreements;
CREATE TRIGGER federation_partner_agreements_set_audit_fields
  BEFORE INSERT OR UPDATE ON public.federation_partner_agreements
  FOR EACH ROW EXECUTE FUNCTION public.set_federation_partner_audit_fields();

-- This RPC deliberately returns only public-facing fields.
CREATE OR REPLACE FUNCTION public.list_public_federation_partners()
RETURNS TABLE (
  id uuid,
  organization_name text,
  category text,
  logo_url text,
  website_url text,
  public_sort_order integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT
    partner.id,
    partner.organization_name,
    partner.category,
    partner.logo_url,
    partner.website_url,
    partner.public_sort_order
  FROM public.federation_partners AS partner
  WHERE partner.status = 'active'
    AND partner.show_on_public_page IS TRUE
  ORDER BY partner.public_sort_order, partner.organization_name;
$$;

REVOKE ALL ON FUNCTION public.list_public_federation_partners() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_federation_partners() TO anon, authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
