-- SOURCE-DERIVED REPRODUCTION in a disposable PostgreSQL cluster only.
-- This does not load the complete TKD365 migrations or inspect live policies.
-- Source-derived from the finance table
-- migrations 20260607141000 / 20260607142000 and fix 20261214_close_open_table_access.sql.
-- No live Supabase connection is used. The tested helpers and policies below
-- intentionally preserve the current definitions so the governance gap is reproduced.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;

CREATE TABLE public.user_profiles (
  id uuid PRIMARY KEY, role text, is_active boolean,
  is_super_admin boolean DEFAULT false, is_admin boolean DEFAULT false, club_id text
);
CREATE TABLE public.clubs(id uuid PRIMARY KEY);
CREATE TABLE public.club_members(id uuid PRIMARY KEY, club_id uuid);
CREATE TYPE public.club_transaction_type AS ENUM
 ('cotisation','budget_alloue','revenu','depense','remboursement','subvention');
CREATE TYPE public.club_transaction_status AS ENUM ('confirme','en_attente','annule');
CREATE TYPE public.club_budget_category AS ENUM
 ('cotisations','competitions','formations','equipements','location','administratif','autre');
CREATE TYPE public.subscription_billing_cycle AS ENUM ('mensuel','trimestriel','semestriel','annuel');
CREATE TYPE public.subscription_invoice_status AS ENUM ('en_attente','paye','en_retard','annule');

-- Table definitions follow the repository's original finance migrations.
CREATE TABLE public.club_budgets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid REFERENCES public.clubs(id) ON DELETE CASCADE,
 year int NOT NULL, month int NOT NULL CHECK(month BETWEEN 1 AND 12),
 category public.club_budget_category NOT NULL DEFAULT 'autre', label text NOT NULL,
 allocated_amount numeric(12,2) NOT NULL DEFAULT 0, notes text,
 created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
 created_at timestamptz DEFAULT CURRENT_TIMESTAMP, updated_at timestamptz DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE public.club_transactions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid REFERENCES public.clubs(id) ON DELETE CASCADE,
 year int NOT NULL, month int NOT NULL CHECK(month BETWEEN 1 AND 12), transaction_date date NOT NULL,
 type public.club_transaction_type NOT NULL, category public.club_budget_category NOT NULL DEFAULT 'autre',
 label text NOT NULL, amount numeric(12,2) NOT NULL,
 status public.club_transaction_status NOT NULL DEFAULT 'confirme',
 member_id uuid REFERENCES public.club_members(id) ON DELETE SET NULL,
 reference text, notes text, created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
 created_at timestamptz DEFAULT CURRENT_TIMESTAMP, updated_at timestamptz DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE public.club_subscription_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
 name text NOT NULL, description text, amount numeric(10,2) NOT NULL DEFAULT 0,
 billing_cycle public.subscription_billing_cycle NOT NULL DEFAULT 'mensuel',
 is_active boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
 created_at timestamptz DEFAULT CURRENT_TIMESTAMP, updated_at timestamptz DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE public.club_subscription_invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 plan_id uuid REFERENCES public.club_subscription_plans(id) ON DELETE CASCADE,
 member_id uuid REFERENCES public.club_members(id) ON DELETE CASCADE,
 club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
 invoice_number text NOT NULL, amount numeric(10,2) NOT NULL DEFAULT 0,
 due_date date NOT NULL, paid_at timestamptz,
 payment_status public.subscription_invoice_status NOT NULL DEFAULT 'en_attente',
 notes text, created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
 created_at timestamptz DEFAULT CURRENT_TIMESTAMP, updated_at timestamptz DEFAULT CURRENT_TIMESTAMP
);

-- Actual helper definitions from 20261213_enforce_role_scoped_access.sql
-- and 20261214_close_open_table_access.sql.
CREATE FUNCTION public.is_staff_user() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active=true
   AND (p.role IN ('federation','ligue') OR coalesce(p.is_super_admin,false) OR coalesce(p.is_admin,false))
 )
$$;
CREATE FUNCTION public.ap_can_manage_club_row(p_club_id uuid,p_creator_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.is_staff_user() OR EXISTS (
  SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.is_active=true AND p.role::text='club'
   AND ((p_club_id IS NOT NULL AND nullif(p.club_id,'') IS NOT NULL AND p_club_id=nullif(p.club_id,'')::uuid)
    OR (p_club_id IS NULL AND p_creator_id=auth.uid()))
 )
$$;
REVOKE ALL ON FUNCTION public.is_staff_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ap_can_manage_club_row(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_staff_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ap_can_manage_club_row(uuid,uuid) TO authenticated;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO authenticated',t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.ap_can_manage_club_row(club_id,created_by)) WITH CHECK (public.ap_can_manage_club_row(club_id,created_by))',t||'_scoped_all',t);
 END LOOP;
END $$;

INSERT INTO public.clubs VALUES
 ('10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002');
INSERT INTO public.user_profiles(id,role,is_active,is_super_admin,is_admin,club_id) VALUES
 ('20000000-0000-0000-0000-000000000001','federation',true,false,false,null),
 ('20000000-0000-0000-0000-000000000002','ligue',true,false,false,null),
 ('20000000-0000-0000-0000-000000000003','club',true,false,false,'10000000-0000-0000-0000-000000000001'),
 ('20000000-0000-0000-0000-000000000004','club',true,false,false,'10000000-0000-0000-0000-000000000002'),
 ('20000000-0000-0000-0000-000000000005','club',false,false,false,'10000000-0000-0000-0000-000000000001'),
 ('20000000-0000-0000-0000-000000000006','unknown',true,false,false,null);

-- Seed one row per tenant in every protected table.
INSERT INTO public.club_budgets(id,club_id,year,month,label,created_by) VALUES
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',2026,1,'A','20000000-0000-0000-0000-000000000003'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',2026,1,'B','20000000-0000-0000-0000-000000000004');
INSERT INTO public.club_transactions(id,club_id,year,month,transaction_date,type,label,amount,created_by) VALUES
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',2026,1,current_date,'revenu','A',1,'20000000-0000-0000-0000-000000000003'),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',2026,1,current_date,'revenu','B',1,'20000000-0000-0000-0000-000000000004');
INSERT INTO public.club_subscription_plans(id,club_id,name,created_by) VALUES
 ('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','A','20000000-0000-0000-0000-000000000003'),
 ('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','B','20000000-0000-0000-0000-000000000004');
INSERT INTO public.club_subscription_invoices(id,club_id,invoice_number,due_date,created_by) VALUES
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','A',current_date,'20000000-0000-0000-0000-000000000003'),
 ('60000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','B',current_date,'20000000-0000-0000-0000-000000000004');

CREATE FUNCTION public.phase26b_probe_actor(p_actor uuid,p_expected_rows integer,p_should_manage boolean,p_club uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE t text; n integer; affected integer; inserted boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub',p_actor::text,true);
 FOREACH t IN ARRAY ARRAY['club_budgets','club_transactions','club_subscription_plans','club_subscription_invoices'] LOOP
  EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
  IF n<>p_expected_rows THEN RAISE EXCEPTION 'Phase26B SELECT mismatch for %: got %, expected %',t,n,p_expected_rows; END IF;
  inserted:=true;
  BEGIN
   IF t='club_budgets' THEN
    INSERT INTO public.club_budgets(club_id,year,month,label,created_by) VALUES (p_club,2026,2,'probe',p_actor);
   ELSIF t='club_transactions' THEN
    INSERT INTO public.club_transactions(club_id,year,month,transaction_date,type,label,amount,created_by) VALUES (p_club,2026,2,current_date,'revenu','probe',1,p_actor);
   ELSIF t='club_subscription_plans' THEN
    INSERT INTO public.club_subscription_plans(club_id,name,created_by) VALUES (p_club,'probe',p_actor);
   ELSE
    INSERT INTO public.club_subscription_invoices(club_id,invoice_number,due_date,created_by) VALUES (p_club,'probe-'||p_actor,current_date,p_actor);
   END IF;
  EXCEPTION WHEN insufficient_privilege THEN inserted:=false;
  END;
  IF inserted IS DISTINCT FROM p_should_manage THEN RAISE EXCEPTION 'Phase26B INSERT mismatch for %',t; END IF;
  IF p_should_manage THEN
   EXECUTE format('UPDATE public.%I SET updated_at=now()',t);
   GET DIAGNOSTICS affected=ROW_COUNT;
   IF affected<>p_expected_rows+1 THEN RAISE EXCEPTION 'Phase26B UPDATE visibility mismatch for %: %',t,affected; END IF;
   EXECUTE format('DELETE FROM public.%I',t);
   GET DIAGNOSTICS affected=ROW_COUNT;
   IF affected<>p_expected_rows+1 THEN RAISE EXCEPTION 'Phase26B DELETE visibility mismatch for %: %',t,affected; END IF;
  ELSE
   EXECUTE format('UPDATE public.%I SET updated_at=now()',t);
   GET DIAGNOSTICS affected=ROW_COUNT;
   IF affected<>0 THEN RAISE EXCEPTION 'Phase26B unauthorized UPDATE affected rows in %',t; END IF;
   EXECUTE format('DELETE FROM public.%I',t);
   GET DIAGNOSTICS affected=ROW_COUNT;
   IF affected<>0 THEN RAISE EXCEPTION 'Phase26B unauthorized DELETE affected rows in %',t; END IF;
  END IF;
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.phase26b_probe_actor(uuid,integer,boolean,uuid) TO authenticated;

SET ROLE authenticated;
-- Existing rules incorrectly grant global CRUD to both federation and league.
BEGIN;
SELECT public.phase26b_probe_actor('20000000-0000-0000-0000-000000000001',2,true,'10000000-0000-0000-0000-000000000001');
ROLLBACK;
BEGIN;
SELECT public.phase26b_probe_actor('20000000-0000-0000-0000-000000000002',2,true,'10000000-0000-0000-0000-000000000001');
ROLLBACK;
-- Club accounts are isolated to their own tenant.
BEGIN;
SELECT public.phase26b_probe_actor('20000000-0000-0000-0000-000000000003',1,true,'10000000-0000-0000-0000-000000000001');
ROLLBACK;
BEGIN;
SELECT public.phase26b_probe_actor('20000000-0000-0000-0000-000000000004',1,true,'10000000-0000-0000-0000-000000000002');
ROLLBACK;
-- Suspended and unknown roles are denied.
BEGIN;
SELECT public.phase26b_probe_actor('20000000-0000-0000-0000-000000000005',0,false,'10000000-0000-0000-0000-000000000001');
ROLLBACK;
BEGIN;
SELECT public.phase26b_probe_actor('20000000-0000-0000-0000-000000000006',0,false,'10000000-0000-0000-0000-000000000001');
ROLLBACK;
RESET ROLE;

SELECT 'PHASE26B_SOURCE_DERIVED_REPRODUCED: auth.uid JWT claims; 4 finance tables; SELECT/INSERT/UPDATE/DELETE; federation and league overreach confirmed' AS verdict;
