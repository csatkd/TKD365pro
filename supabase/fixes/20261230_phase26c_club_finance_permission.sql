-- Phase 26C — permission financière individuelle des comptes Club.
-- Préparée pour revue et tests en PostgreSQL jetable. Ne pas exécuter sur live sans autorisation.
BEGIN;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE TABLE IF NOT EXISTS private.club_finance_permission_events (
  event_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('granted','revoked')),
  actor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 1000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS club_finance_permission_latest_idx
  ON private.club_finance_permission_events(user_id, club_id, event_no DESC);

ALTER TABLE private.club_finance_permission_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.club_finance_permission_events FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.reject_finance_event_mutation()
RETURNS trigger LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'club finance permission history is append-only'
    USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.reject_finance_event_mutation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_finance_permission_events_immutable ON private.club_finance_permission_events;
CREATE TRIGGER trg_finance_permission_events_immutable
  BEFORE UPDATE OR DELETE ON private.club_finance_permission_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_finance_event_mutation();

CREATE OR REPLACE FUNCTION private.club_finance_permission_active(p_user_id uuid, p_club_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE((
    SELECT e.event_type = 'granted'
    FROM private.club_finance_permission_events e
    WHERE e.user_id = p_user_id AND e.club_id = p_club_id
    ORDER BY e.event_no DESC
    LIMIT 1
  ), false);
$$;
REVOKE ALL ON FUNCTION private.club_finance_permission_active(uuid,uuid) FROM PUBLIC, anon, authenticated;
-- Internal helper: executable only through the SECURITY DEFINER access checker.

CREATE OR REPLACE FUNCTION private.club_finance_access(p_club_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_club_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_profiles p
    WHERE p.id = auth.uid()
      AND p.role::text = 'club'
      AND p.is_active IS TRUE
      AND COALESCE(p.account_locked, false) IS FALSE
      AND (CASE
        WHEN NULLIF(btrim(p.club_id), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN btrim(p.club_id)::uuid
        ELSE NULL
      END) = p_club_id
      AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = p_club_id)
      AND private.club_finance_permission_active(p.id, p_club_id)
  );
$$;
REVOKE ALL ON FUNCTION private.club_finance_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.club_finance_access(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.grant_club_finance_permission(p_user_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_club_id uuid;
  v_event_id uuid;
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR p_user_id = v_actor
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'invalid permission grant request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles a
    WHERE a.id = v_actor AND a.is_super_admin IS TRUE
      AND a.is_active IS TRUE AND COALESCE(a.account_locked,false) IS FALSE
  ) THEN
    RAISE EXCEPTION 'active super-administrator required' USING ERRCODE = '42501';
  END IF;

  SELECT CASE WHEN NULLIF(btrim(t.club_id),'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN t.club_id::uuid ELSE NULL END
    INTO v_club_id
  FROM public.user_profiles t
  WHERE t.id = p_user_id AND t.role::text = 'club'
    AND t.is_active IS TRUE AND COALESCE(t.account_locked,false) IS FALSE
  FOR UPDATE;
  IF v_club_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.clubs c WHERE c.id=v_club_id) THEN
    RAISE EXCEPTION 'target must be an active, unlocked Club account linked to an existing club'
      USING ERRCODE = '42501';
  END IF;

  IF private.club_finance_permission_active(p_user_id,v_club_id) THEN
    RAISE EXCEPTION 'permission already active' USING ERRCODE = '23505';
  END IF;

  INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
  VALUES(p_user_id,v_club_id,'granted',v_actor,btrim(p_reason))
  RETURNING event_id INTO v_event_id;
  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_club_finance_permission(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_club_finance_permission(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_club_finance_permission(p_user_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_club_id uuid;
  v_event_id uuid;
  v_revoked_count integer := 0;
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR p_user_id = v_actor
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'invalid permission revoke request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles a
    WHERE a.id = v_actor AND a.is_super_admin IS TRUE
      AND a.is_active IS TRUE AND COALESCE(a.account_locked,false) IS FALSE
  ) THEN
    RAISE EXCEPTION 'active super-administrator required' USING ERRCODE = '42501';
  END IF;

  -- Serialize changes against grant/revoke for this beneficiary.
  PERFORM 1 FROM public.user_profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target profile not found' USING ERRCODE = '42501';
  END IF;

  -- Revoke every still-active club-scoped grant, including stale grants if the
  -- target was suspended, deactivated, or moved to another club.
  FOR v_club_id IN
    SELECT e.club_id
    FROM private.club_finance_permission_events e
    WHERE e.user_id = p_user_id
      AND e.event_type = 'granted'
      AND NOT EXISTS (
        SELECT 1 FROM private.club_finance_permission_events newer
        WHERE newer.user_id = e.user_id
          AND newer.club_id = e.club_id
          AND newer.event_no > e.event_no
      )
    ORDER BY e.event_no
  LOOP
    INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
    VALUES(p_user_id,v_club_id,'revoked',v_actor,btrim(p_reason))
    RETURNING event_id INTO v_event_id;
    v_revoked_count := v_revoked_count + 1;
  END LOOP;

  IF v_revoked_count = 0 THEN
    RAISE EXCEPTION 'permission is not active' USING ERRCODE = '23514';
  END IF;
  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_club_finance_permission(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_club_finance_permission(uuid,text) TO authenticated;

-- Drop every pre-existing policy on these four tables: permissive policies OR together.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname='public'
      AND tablename IN ('club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I',r.policyname,r.schemaname,r.tablename);
  END LOOP;
END $$;

-- Separate CRUD policies. NULL club_id rows are deliberately inaccessible.
ALTER TABLE public.club_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_invoices ENABLE ROW LEVEL SECURITY;

-- RLS does not govern TRUNCATE, REFERENCES or TRIGGER privileges.
REVOKE ALL ON TABLE public.club_budgets, public.club_transactions,
  public.club_subscription_plans, public.club_subscription_invoices FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.club_budgets, public.club_transactions,
  public.club_subscription_plans, public.club_subscription_invoices TO authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.club_budgets, public.club_transactions,
  public.club_subscription_plans, public.club_subscription_invoices FROM PUBLIC, anon, authenticated;

CREATE POLICY club_budgets_finance_select ON public.club_budgets FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_insert ON public.club_budgets FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_update ON public.club_budgets FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_delete ON public.club_budgets FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_transactions_finance_select ON public.club_transactions FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_insert ON public.club_transactions FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_update ON public.club_transactions FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_delete ON public.club_transactions FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_subscription_plans_finance_select ON public.club_subscription_plans FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_insert ON public.club_subscription_plans FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_update ON public.club_subscription_plans FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_delete ON public.club_subscription_plans FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_subscription_invoices_finance_select ON public.club_subscription_invoices FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_insert ON public.club_subscription_invoices FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_update ON public.club_subscription_invoices FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_delete ON public.club_subscription_invoices FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

COMMIT;
NOTIFY pgrst, 'reload schema';
\n               THEN btrim(p.club_id)::uuid ELSE NULL END) = p_club_id
      AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = p_club_id)
      AND private.club_finance_permission_active(p.id, p_club_id)
  );
$$;
REVOKE ALL ON FUNCTION private.club_finance_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.club_finance_access(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.grant_club_finance_permission(p_user_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_club_id uuid;
  v_event_id uuid;
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR p_user_id = v_actor
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'invalid permission grant request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles a
    WHERE a.id = v_actor AND a.is_super_admin IS TRUE
      AND a.is_active IS TRUE AND COALESCE(a.account_locked,false) IS FALSE
  ) THEN
    RAISE EXCEPTION 'active super-administrator required' USING ERRCODE = '42501';
  END IF;

  SELECT CASE WHEN NULLIF(btrim(t.club_id),'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN t.club_id::uuid ELSE NULL END
    INTO v_club_id
  FROM public.user_profiles t
  WHERE t.id = p_user_id AND t.role::text = 'club'
    AND t.is_active IS TRUE AND COALESCE(t.account_locked,false) IS FALSE
  FOR UPDATE;
  IF v_club_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.clubs c WHERE c.id=v_club_id) THEN
    RAISE EXCEPTION 'target must be an active, unlocked Club account linked to an existing club'
      USING ERRCODE = '42501';
  END IF;

  IF private.club_finance_permission_active(p_user_id,v_club_id) THEN
    RAISE EXCEPTION 'permission already active' USING ERRCODE = '23505';
  END IF;

  INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
  VALUES(p_user_id,v_club_id,'granted',v_actor,btrim(p_reason))
  RETURNING event_id INTO v_event_id;
  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_club_finance_permission(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_club_finance_permission(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_club_finance_permission(p_user_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_club_id uuid;
  v_event_id uuid;
  v_revoked_count integer := 0;
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR p_user_id = v_actor
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'invalid permission revoke request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles a
    WHERE a.id = v_actor AND a.is_super_admin IS TRUE
      AND a.is_active IS TRUE AND COALESCE(a.account_locked,false) IS FALSE
  ) THEN
    RAISE EXCEPTION 'active super-administrator required' USING ERRCODE = '42501';
  END IF;

  -- Serialize changes against grant/revoke for this beneficiary.
  PERFORM 1 FROM public.user_profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target profile not found' USING ERRCODE = '42501';
  END IF;

  -- Revoke every still-active club-scoped grant, including stale grants if the
  -- target was suspended, deactivated, or moved to another club.
  FOR v_club_id IN
    SELECT e.club_id
    FROM private.club_finance_permission_events e
    WHERE e.user_id = p_user_id
      AND e.event_type = 'granted'
      AND NOT EXISTS (
        SELECT 1 FROM private.club_finance_permission_events newer
        WHERE newer.user_id = e.user_id
          AND newer.club_id = e.club_id
          AND newer.event_no > e.event_no
      )
    ORDER BY e.event_no
  LOOP
    INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
    VALUES(p_user_id,v_club_id,'revoked',v_actor,btrim(p_reason))
    RETURNING event_id INTO v_event_id;
    v_revoked_count := v_revoked_count + 1;
  END LOOP;

  IF v_revoked_count = 0 THEN
    RAISE EXCEPTION 'permission is not active' USING ERRCODE = '23514';
  END IF;
  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_club_finance_permission(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_club_finance_permission(uuid,text) TO authenticated;

-- Drop every pre-existing policy on these four tables: permissive policies OR together.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname='public'
      AND tablename IN ('club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I',r.policyname,r.schemaname,r.tablename);
  END LOOP;
END $$;

-- Separate CRUD policies. NULL club_id rows are deliberately inaccessible.
ALTER TABLE public.club_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY club_budgets_finance_select ON public.club_budgets FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_insert ON public.club_budgets FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_update ON public.club_budgets FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_delete ON public.club_budgets FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_transactions_finance_select ON public.club_transactions FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_insert ON public.club_transactions FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_update ON public.club_transactions FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_delete ON public.club_transactions FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_subscription_plans_finance_select ON public.club_subscription_plans FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_insert ON public.club_subscription_plans FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_update ON public.club_subscription_plans FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_delete ON public.club_subscription_plans FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_subscription_invoices_finance_select ON public.club_subscription_invoices FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_insert ON public.club_subscription_invoices FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_update ON public.club_subscription_invoices FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_delete ON public.club_subscription_invoices FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

COMMIT;
NOTIFY pgrst, 'reload schema';
 THEN btrim(p.club_id)::uuid ELSE NULL END) = p_club_id
      AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = p_club_id)
      AND private.club_finance_permission_active(p.id, p_club_id)
  );
$$;
REVOKE ALL ON FUNCTION private.club_finance_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.club_finance_access(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.grant_club_finance_permission(p_user_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_club_id uuid;
  v_event_id uuid;
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR p_user_id = v_actor
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'invalid permission grant request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles a
    WHERE a.id = v_actor AND a.is_super_admin IS TRUE
      AND a.is_active IS TRUE AND COALESCE(a.account_locked,false) IS FALSE
  ) THEN
    RAISE EXCEPTION 'active super-administrator required' USING ERRCODE = '42501';
  END IF;

  SELECT CASE WHEN NULLIF(btrim(t.club_id),'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN t.club_id::uuid ELSE NULL END
    INTO v_club_id
  FROM public.user_profiles t
  WHERE t.id = p_user_id AND t.role::text = 'club'
    AND t.is_active IS TRUE AND COALESCE(t.account_locked,false) IS FALSE
  FOR UPDATE;
  IF v_club_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.clubs c WHERE c.id=v_club_id) THEN
    RAISE EXCEPTION 'target must be an active, unlocked Club account linked to an existing club'
      USING ERRCODE = '42501';
  END IF;

  IF private.club_finance_permission_active(p_user_id,v_club_id) THEN
    RAISE EXCEPTION 'permission already active' USING ERRCODE = '23505';
  END IF;

  INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
  VALUES(p_user_id,v_club_id,'granted',v_actor,btrim(p_reason))
  RETURNING event_id INTO v_event_id;
  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_club_finance_permission(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_club_finance_permission(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_club_finance_permission(p_user_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_club_id uuid;
  v_event_id uuid;
  v_revoked_count integer := 0;
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR p_user_id = v_actor
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'invalid permission revoke request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles a
    WHERE a.id = v_actor AND a.is_super_admin IS TRUE
      AND a.is_active IS TRUE AND COALESCE(a.account_locked,false) IS FALSE
  ) THEN
    RAISE EXCEPTION 'active super-administrator required' USING ERRCODE = '42501';
  END IF;

  -- Serialize changes against grant/revoke for this beneficiary.
  PERFORM 1 FROM public.user_profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target profile not found' USING ERRCODE = '42501';
  END IF;

  -- Revoke every still-active club-scoped grant, including stale grants if the
  -- target was suspended, deactivated, or moved to another club.
  FOR v_club_id IN
    SELECT e.club_id
    FROM private.club_finance_permission_events e
    WHERE e.user_id = p_user_id
      AND e.event_type = 'granted'
      AND NOT EXISTS (
        SELECT 1 FROM private.club_finance_permission_events newer
        WHERE newer.user_id = e.user_id
          AND newer.club_id = e.club_id
          AND newer.event_no > e.event_no
      )
    ORDER BY e.event_no
  LOOP
    INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
    VALUES(p_user_id,v_club_id,'revoked',v_actor,btrim(p_reason))
    RETURNING event_id INTO v_event_id;
    v_revoked_count := v_revoked_count + 1;
  END LOOP;

  IF v_revoked_count = 0 THEN
    RAISE EXCEPTION 'permission is not active' USING ERRCODE = '23514';
  END IF;
  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_club_finance_permission(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_club_finance_permission(uuid,text) TO authenticated;

-- Drop every pre-existing policy on these four tables: permissive policies OR together.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname='public'
      AND tablename IN ('club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I',r.policyname,r.schemaname,r.tablename);
  END LOOP;
END $$;

-- Separate CRUD policies. NULL club_id rows are deliberately inaccessible.
ALTER TABLE public.club_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY club_budgets_finance_select ON public.club_budgets FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_insert ON public.club_budgets FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_update ON public.club_budgets FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_delete ON public.club_budgets FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_transactions_finance_select ON public.club_transactions FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_insert ON public.club_transactions FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_update ON public.club_transactions FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_delete ON public.club_transactions FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_subscription_plans_finance_select ON public.club_subscription_plans FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_insert ON public.club_subscription_plans FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_update ON public.club_subscription_plans FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_delete ON public.club_subscription_plans FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_subscription_invoices_finance_select ON public.club_subscription_invoices FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_insert ON public.club_subscription_invoices FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_update ON public.club_subscription_invoices FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_delete ON public.club_subscription_invoices FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

COMMIT;
NOTIFY pgrst, 'reload schema';
\n               THEN btrim(p.club_id)::uuid ELSE NULL END) = p_club_id
      AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = p_club_id)
      AND private.club_finance_permission_active(p.id, p_club_id)
  );
$$;
REVOKE ALL ON FUNCTION private.club_finance_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.club_finance_access(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.grant_club_finance_permission(p_user_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_club_id uuid;
  v_event_id uuid;
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR p_user_id = v_actor
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'invalid permission grant request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles a
    WHERE a.id = v_actor AND a.is_super_admin IS TRUE
      AND a.is_active IS TRUE AND COALESCE(a.account_locked,false) IS FALSE
  ) THEN
    RAISE EXCEPTION 'active super-administrator required' USING ERRCODE = '42501';
  END IF;

  SELECT CASE WHEN NULLIF(btrim(t.club_id),'') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN t.club_id::uuid ELSE NULL END
    INTO v_club_id
  FROM public.user_profiles t
  WHERE t.id = p_user_id AND t.role::text = 'club'
    AND t.is_active IS TRUE AND COALESCE(t.account_locked,false) IS FALSE
  FOR UPDATE;
  IF v_club_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.clubs c WHERE c.id=v_club_id) THEN
    RAISE EXCEPTION 'target must be an active, unlocked Club account linked to an existing club'
      USING ERRCODE = '42501';
  END IF;

  IF private.club_finance_permission_active(p_user_id,v_club_id) THEN
    RAISE EXCEPTION 'permission already active' USING ERRCODE = '23505';
  END IF;

  INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
  VALUES(p_user_id,v_club_id,'granted',v_actor,btrim(p_reason))
  RETURNING event_id INTO v_event_id;
  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_club_finance_permission(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_club_finance_permission(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_club_finance_permission(p_user_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_club_id uuid;
  v_event_id uuid;
  v_revoked_count integer := 0;
BEGIN
  IF v_actor IS NULL OR p_user_id IS NULL OR p_user_id = v_actor
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'invalid permission revoke request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles a
    WHERE a.id = v_actor AND a.is_super_admin IS TRUE
      AND a.is_active IS TRUE AND COALESCE(a.account_locked,false) IS FALSE
  ) THEN
    RAISE EXCEPTION 'active super-administrator required' USING ERRCODE = '42501';
  END IF;

  -- Serialize changes against grant/revoke for this beneficiary.
  PERFORM 1 FROM public.user_profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target profile not found' USING ERRCODE = '42501';
  END IF;

  -- Revoke every still-active club-scoped grant, including stale grants if the
  -- target was suspended, deactivated, or moved to another club.
  FOR v_club_id IN
    SELECT e.club_id
    FROM private.club_finance_permission_events e
    WHERE e.user_id = p_user_id
      AND e.event_type = 'granted'
      AND NOT EXISTS (
        SELECT 1 FROM private.club_finance_permission_events newer
        WHERE newer.user_id = e.user_id
          AND newer.club_id = e.club_id
          AND newer.event_no > e.event_no
      )
    ORDER BY e.event_no
  LOOP
    INSERT INTO private.club_finance_permission_events(user_id,club_id,event_type,actor_id,reason)
    VALUES(p_user_id,v_club_id,'revoked',v_actor,btrim(p_reason))
    RETURNING event_id INTO v_event_id;
    v_revoked_count := v_revoked_count + 1;
  END LOOP;

  IF v_revoked_count = 0 THEN
    RAISE EXCEPTION 'permission is not active' USING ERRCODE = '23514';
  END IF;
  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_club_finance_permission(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_club_finance_permission(uuid,text) TO authenticated;

-- Drop every pre-existing policy on these four tables: permissive policies OR together.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname='public'
      AND tablename IN ('club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I',r.policyname,r.schemaname,r.tablename);
  END LOOP;
END $$;

-- Separate CRUD policies. NULL club_id rows are deliberately inaccessible.
ALTER TABLE public.club_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_subscription_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY club_budgets_finance_select ON public.club_budgets FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_insert ON public.club_budgets FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_update ON public.club_budgets FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_budgets_finance_delete ON public.club_budgets FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_transactions_finance_select ON public.club_transactions FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_insert ON public.club_transactions FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_update ON public.club_transactions FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_transactions_finance_delete ON public.club_transactions FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_subscription_plans_finance_select ON public.club_subscription_plans FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_insert ON public.club_subscription_plans FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_update ON public.club_subscription_plans FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_plans_finance_delete ON public.club_subscription_plans FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

CREATE POLICY club_subscription_invoices_finance_select ON public.club_subscription_invoices FOR SELECT TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_insert ON public.club_subscription_invoices FOR INSERT TO authenticated
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_update ON public.club_subscription_invoices FOR UPDATE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id))
  WITH CHECK (club_id IS NOT NULL AND private.club_finance_access(club_id));
CREATE POLICY club_subscription_invoices_finance_delete ON public.club_subscription_invoices FOR DELETE TO authenticated
  USING (club_id IS NOT NULL AND private.club_finance_access(club_id));

COMMIT;
NOTIFY pgrst, 'reload schema';
