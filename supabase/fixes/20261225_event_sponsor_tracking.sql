-- Event-specific sponsor tracking for competitions and TKD activities.
-- Apply only after reviewing the target database and approving the migration.
-- This is separate from the federation-wide federation_partners directory.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.user_profiles') IS NULL
     OR to_regclass('public.competitions') IS NULL
     OR to_regclass('public.tkd_events') IS NULL
     OR to_regclass('public.clubs') IS NULL THEN
    RAISE EXCEPTION 'Pré requis absent : user_profiles, competitions, tkd_events et clubs sont requis.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'role'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'is_active'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'is_super_admin'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'ligue_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'club_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'is_independent_organizer'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'organizer_application_status'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competitions' AND column_name = 'created_by'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competitions' AND column_name = 'is_public'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'competitions' AND column_name = 'published'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tkd_events' AND column_name = 'created_by'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tkd_events' AND column_name = 'event_status'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clubs' AND column_name = 'created_by'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clubs' AND column_name = 'ligue_id'
  ) THEN
    RAISE EXCEPTION 'Schéma incompatible : colonnes de rôles, groupes, publication ou créateurs manquantes.';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.event_sponsors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid REFERENCES public.competitions(id) ON DELETE RESTRICT,
  tkd_event_id uuid REFERENCES public.tkd_events(id) ON DELETE RESTRICT,
  organization_name text NOT NULL CHECK (char_length(btrim(organization_name)) BETWEEN 2 AND 180),
  public_name text CHECK (public_name IS NULL OR char_length(btrim(public_name)) BETWEEN 2 AND 180),
  recognition_level text NOT NULL DEFAULT 'partenaire'
    CHECK (recognition_level IN ('partenaire', 'bronze', 'argent', 'or', 'principal')),
  support_type text NOT NULL DEFAULT 'cash'
    CHECK (support_type IN ('cash', 'in_kind', 'services', 'mixed')),
  promised_cash_fcfa bigint NOT NULL DEFAULT 0 CHECK (promised_cash_fcfa >= 0),
  received_cash_fcfa bigint NOT NULL DEFAULT 0 CHECK (received_cash_fcfa >= 0),
  promised_in_kind text,
  received_in_kind text,
  contact_name text,
  contact_email text,
  contact_phone text,
  website_url text,
  logo_url text,
  status text NOT NULL DEFAULT 'prospect'
    CHECK (status IN ('prospect', 'agreed', 'active', 'completed', 'archived')),
  show_public boolean NOT NULL DEFAULT false,
  starts_on date,
  ends_on date,
  internal_notes text,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_sponsors_exactly_one_event
    CHECK ((competition_id IS NOT NULL) <> (tkd_event_id IS NOT NULL)),
  CONSTRAINT event_sponsors_date_order
    CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT event_sponsors_received_not_over_promised
    CHECK (received_cash_fcfa <= promised_cash_fcfa OR promised_cash_fcfa = 0)
);

CREATE TABLE IF NOT EXISTS public.event_sponsor_deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsor_id uuid NOT NULL REFERENCES public.event_sponsors(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 180),
  due_on date,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'in_progress', 'done', 'cancelled')),
  completed_at timestamptz,
  internal_notes text,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS event_sponsors_competition_status_idx
  ON public.event_sponsors (competition_id, status, sort_order)
  WHERE competition_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_sponsors_activity_status_idx
  ON public.event_sponsors (tkd_event_id, status, sort_order)
  WHERE tkd_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_sponsor_deliverables_sponsor_status_idx
  ON public.event_sponsor_deliverables (sponsor_id, status, due_on);
CREATE INDEX IF NOT EXISTS event_sponsors_public_display_idx
  ON public.event_sponsors (sort_order, organization_name)
  WHERE show_public IS TRUE AND status IN ('agreed', 'active', 'completed');

CREATE OR REPLACE FUNCTION public.can_manage_event_sponsors(
  p_competition_id uuid,
  p_tkd_event_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor public.user_profiles%ROWTYPE;
  v_owner_id uuid;
  v_owner public.user_profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL
     OR ((p_competition_id IS NULL) = (p_tkd_event_id IS NULL)) THEN
    RETURN false;
  END IF;

  SELECT * INTO v_actor
  FROM public.user_profiles
  WHERE id = auth.uid() AND is_active IS TRUE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF COALESCE(v_actor.is_super_admin, false) OR v_actor.role::text = 'federation' THEN
    RETURN true;
  END IF;

  IF p_competition_id IS NOT NULL THEN
    SELECT created_by INTO v_owner_id
    FROM public.competitions WHERE id = p_competition_id;
  ELSE
    SELECT created_by INTO v_owner_id
    FROM public.tkd_events WHERE id = p_tkd_event_id;
  END IF;

  IF v_owner_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_owner
  FROM public.user_profiles
  WHERE id = v_owner_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_actor.role::text = 'ligue'
     AND v_actor.ligue_id IS NOT NULL
     AND (
       v_actor.ligue_id::text = v_owner.ligue_id::text
       OR EXISTS (
         SELECT 1
         FROM public.clubs club
         WHERE club.ligue_id::text = v_actor.ligue_id::text
           AND (
             club.created_by = v_owner_id
             OR club.id::text = v_owner.club_id::text
           )
       )
     ) THEN
    RETURN true;
  END IF;

  IF v_actor.role::text = 'club'
     AND v_actor.club_id IS NOT NULL
     AND v_actor.club_id::text = v_owner.club_id::text THEN
    RETURN true;
  END IF;

  -- Approved independent organizers may manage only the events they created.
  RETURN v_actor.is_independent_organizer IS TRUE
     AND v_actor.organizer_application_status::text = 'approved'
     AND v_owner_id = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_event_sponsor(p_sponsor_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.event_sponsors sponsor
    WHERE sponsor.id = p_sponsor_id
      AND public.can_manage_event_sponsors(sponsor.competition_id, sponsor.tkd_event_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.set_event_sponsor_audit_fields()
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
    NEW.competition_id := OLD.competition_id;
    NEW.tkd_event_id := OLD.tkd_event_id;
  END IF;
  NEW.updated_by := auth.uid();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_event_sponsor_deliverable_audit_fields()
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
    NEW.sponsor_id := OLD.sponsor_id;
  END IF;
  IF NEW.status = 'done' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done' THEN
      NEW.completed_at := now();
    END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;
  NEW.updated_by := auth.uid();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

ALTER TABLE public.event_sponsors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_sponsor_deliverables ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_sponsors_manager_select ON public.event_sponsors;
CREATE POLICY event_sponsors_manager_select
  ON public.event_sponsors FOR SELECT TO authenticated
  USING (public.can_manage_event_sponsors(competition_id, tkd_event_id));
DROP POLICY IF EXISTS event_sponsors_manager_insert ON public.event_sponsors;
CREATE POLICY event_sponsors_manager_insert
  ON public.event_sponsors FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_event_sponsors(competition_id, tkd_event_id));
DROP POLICY IF EXISTS event_sponsors_manager_update ON public.event_sponsors;
CREATE POLICY event_sponsors_manager_update
  ON public.event_sponsors FOR UPDATE TO authenticated
  USING (public.can_manage_event_sponsors(competition_id, tkd_event_id))
  WITH CHECK (public.can_manage_event_sponsors(competition_id, tkd_event_id));

DROP POLICY IF EXISTS event_sponsor_deliverables_manager_select ON public.event_sponsor_deliverables;
CREATE POLICY event_sponsor_deliverables_manager_select
  ON public.event_sponsor_deliverables FOR SELECT TO authenticated
  USING (public.can_manage_event_sponsor(sponsor_id));
DROP POLICY IF EXISTS event_sponsor_deliverables_manager_insert ON public.event_sponsor_deliverables;
CREATE POLICY event_sponsor_deliverables_manager_insert
  ON public.event_sponsor_deliverables FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_event_sponsor(sponsor_id));
DROP POLICY IF EXISTS event_sponsor_deliverables_manager_update ON public.event_sponsor_deliverables;
CREATE POLICY event_sponsor_deliverables_manager_update
  ON public.event_sponsor_deliverables FOR UPDATE TO authenticated
  USING (public.can_manage_event_sponsor(sponsor_id))
  WITH CHECK (public.can_manage_event_sponsor(sponsor_id));

REVOKE ALL ON TABLE public.event_sponsors FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.event_sponsor_deliverables FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.event_sponsors TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.event_sponsor_deliverables TO authenticated;

REVOKE ALL ON FUNCTION public.can_manage_event_sponsors(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_event_sponsor(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_event_sponsor_audit_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_event_sponsor_deliverable_audit_fields() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_event_sponsors(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_event_sponsor(uuid) TO authenticated;

DROP TRIGGER IF EXISTS event_sponsors_set_audit_fields ON public.event_sponsors;
CREATE TRIGGER event_sponsors_set_audit_fields
  BEFORE INSERT OR UPDATE ON public.event_sponsors
  FOR EACH ROW EXECUTE FUNCTION public.set_event_sponsor_audit_fields();
DROP TRIGGER IF EXISTS event_sponsor_deliverables_set_audit_fields ON public.event_sponsor_deliverables;
CREATE TRIGGER event_sponsor_deliverables_set_audit_fields
  BEFORE INSERT OR UPDATE ON public.event_sponsor_deliverables
  FOR EACH ROW EXECUTE FUNCTION public.set_event_sponsor_deliverable_audit_fields();

-- Public output is opt-in and contains no financial amounts, contacts, notes, or deliverables.
CREATE OR REPLACE FUNCTION public.list_public_event_sponsors(
  p_event_type text DEFAULT NULL,
  p_event_id uuid DEFAULT NULL
)
RETURNS TABLE (
  event_type text,
  event_id uuid,
  sponsor_id uuid,
  display_name text,
  recognition_level text,
  logo_url text,
  website_url text,
  sort_order integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT 'competition'::text AS event_type,
         sponsor.competition_id AS event_id,
         sponsor.id AS sponsor_id,
         COALESCE(NULLIF(btrim(sponsor.public_name), ''), sponsor.organization_name) AS display_name,
         sponsor.recognition_level AS recognition_level,
         CASE WHEN sponsor.logo_url ~* '^https://' THEN sponsor.logo_url ELSE NULL END AS logo_url,
         CASE WHEN sponsor.website_url ~* '^https://' THEN sponsor.website_url ELSE NULL END AS website_url,
         sponsor.sort_order AS sort_order
  FROM public.event_sponsors sponsor
  JOIN public.competitions event ON event.id = sponsor.competition_id
  WHERE sponsor.competition_id IS NOT NULL
    AND event.is_public IS TRUE
    AND event.published IS TRUE
    AND sponsor.show_public IS TRUE
    AND sponsor.status IN ('agreed', 'active', 'completed')
    AND (p_event_type IS NULL OR p_event_type = 'competition')
    AND (p_event_id IS NULL OR p_event_id = sponsor.competition_id)
  UNION ALL
  SELECT 'activity'::text AS event_type,
         sponsor.tkd_event_id AS event_id,
         sponsor.id AS sponsor_id,
         COALESCE(NULLIF(btrim(sponsor.public_name), ''), sponsor.organization_name) AS display_name,
         sponsor.recognition_level AS recognition_level,
         CASE WHEN sponsor.logo_url ~* '^https://' THEN sponsor.logo_url ELSE NULL END AS logo_url,
         CASE WHEN sponsor.website_url ~* '^https://' THEN sponsor.website_url ELSE NULL END AS website_url,
         sponsor.sort_order AS sort_order
  FROM public.event_sponsors sponsor
  JOIN public.tkd_events event ON event.id = sponsor.tkd_event_id
  WHERE sponsor.tkd_event_id IS NOT NULL
    AND event.event_status::text IN ('publié', 'en cours', 'terminé')
    AND sponsor.show_public IS TRUE
    AND sponsor.status IN ('agreed', 'active', 'completed')
    AND (p_event_type IS NULL OR p_event_type = 'activity')
    AND (p_event_id IS NULL OR p_event_id = sponsor.tkd_event_id)
  ORDER BY sort_order, display_name;
$$;

REVOKE ALL ON FUNCTION public.list_public_event_sponsors(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_event_sponsors(text, uuid) TO anon, authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
