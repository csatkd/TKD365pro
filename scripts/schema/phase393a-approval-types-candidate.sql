-- Phase 39.3-A03: isolated local reconstruction candidate.
-- Source: .migration-backup/supabase/migrations/20260408041155_grade_passages.sql
-- Preserve the Phase 38 competition approval_status type.
-- Not a production migration. No historical data or policies are executed.
BEGIN;
CREATE TYPE public.grade_approval_status AS ENUM ('approuvé', 'en révision', 'rejeté', 'soumis');
DO $$
DECLARE actual text[];
BEGIN
 SELECT array_agg(e.enumlabel::text ORDER BY e.enumsortorder) INTO actual
 FROM pg_catalog.pg_enum e WHERE e.enumtypid = 'public.approval_status'::regtype;
 IF actual IS DISTINCT FROM ARRAY['pending','under_review','approved','rejected','disputed']::text[] THEN
  RAISE EXCEPTION 'Unexpected competition approval contract';
 END IF;
 SELECT array_agg(e.enumlabel::text ORDER BY e.enumsortorder) INTO actual
 FROM pg_catalog.pg_enum e WHERE e.enumtypid = 'public.grade_approval_status'::regtype;
 IF actual IS DISTINCT FROM ARRAY['approuvé','en révision','rejeté','soumis']::text[] THEN
  RAISE EXCEPTION 'Unexpected grade approval contract';
 END IF;
END $$;

-- Reconstruct the historical shape without its permissive policies.
DO $$ BEGIN
 IF to_regtype('public.exam_result') IS NULL THEN
  CREATE TYPE public.exam_result AS ENUM ('reçu','ajourné','en attente','absent');
 END IF;
 IF to_regtype('public.belt_category') IS NULL THEN
  CREATE TYPE public.belt_category AS ENUM ('couleur','noire');
 END IF;
END $$;
CREATE TABLE public.grade_passages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_name TEXT NOT NULL DEFAULT '',
  license_no TEXT NOT NULL DEFAULT '',
  club TEXT NOT NULL DEFAULT '',
  ligue TEXT NOT NULL DEFAULT '',
  current_belt public.belt_id DEFAULT 'blanche'::public.belt_id,
  target_belt public.belt_id DEFAULT 'jaune'::public.belt_id,
  belt_category public.belt_category DEFAULT 'couleur'::public.belt_category,
  exam_date TEXT NOT NULL DEFAULT '',
  exam_result public.exam_result DEFAULT 'en attente'::public.exam_result,
  approval_status public.grade_approval_status DEFAULT 'soumis'::public.grade_approval_status,
  coach TEXT NOT NULL DEFAULT '',
  age INTEGER DEFAULT 0,
  notes TEXT DEFAULT '',
  approved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejected_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE public.grade_passages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.grade_passages FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.exam_session_candidates ADD COLUMN grade_passage_id uuid REFERENCES public.grade_passages(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX phase393a_candidate_grade_passage_unique ON public.exam_session_candidates(grade_passage_id) WHERE grade_passage_id IS NOT NULL;
-- No direct grants: historical records are not certified or exposed by this fixture.

-- A05.01: exact athlete and club identities, never infer from names.
ALTER TABLE public.grade_passages
 ADD COLUMN athlete_id uuid REFERENCES public.athletes(id) ON DELETE RESTRICT,
 ADD COLUMN club_id uuid REFERENCES public.clubs(id) ON DELETE RESTRICT,
 ADD CONSTRAINT phase393a_identity_pair CHECK ((athlete_id IS NULL) = (club_id IS NULL));
CREATE INDEX phase393a_grade_athlete ON public.grade_passages(athlete_id);
CREATE INDEX phase393a_grade_club ON public.grade_passages(club_id);
CREATE FUNCTION public.phase393a_identity_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.athlete_id IS NOT NULL AND (NEW.athlete_id IS DISTINCT FROM OLD.athlete_id OR NEW.club_id IS DISTINCT FROM OLD.club_id) THEN
   RAISE EXCEPTION 'Historical affiliation cannot be overwritten' USING ERRCODE='23514';
  END IF;
  IF NEW.athlete_id IS NOT DISTINCT FROM OLD.athlete_id AND NEW.club_id IS NOT DISTINCT FROM OLD.club_id THEN RETURN NEW; END IF;
 END IF;
 IF NEW.athlete_id IS NOT NULL THEN
  PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id
   WHERE a.id=NEW.athlete_id AND c.id=NEW.club_id AND a.status::text='actif' AND c.status::text='actif' FOR SHARE OF a,c;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid athlete club affiliation' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_identity_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_identity_guard BEFORE INSERT OR UPDATE OF athlete_id,club_id ON public.grade_passages FOR EACH ROW EXECUTE FUNCTION public.phase393a_identity_guard();

-- A05.01-B: explicit territorial identity; no inferred affiliation.
ALTER TABLE public.grade_passages ADD COLUMN ligue_id uuid REFERENCES public.ligues(id) ON DELETE RESTRICT;
CREATE INDEX phase393a_grade_ligue ON public.grade_passages(ligue_id);
-- Keep territorial access closed until the canonical club affiliation is qualified.
ALTER TABLE public.grade_passages ADD CONSTRAINT phase393a_ligue_requires_identity CHECK (ligue_id IS NULL OR (athlete_id IS NOT NULL AND club_id IS NOT NULL));

-- A05.01-C: use the canonical club territorial reference, not display names.
CREATE FUNCTION public.phase393a_territory_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.ligue_id IS NOT NULL AND NEW.ligue_id IS DISTINCT FROM OLD.ligue_id THEN
   RAISE EXCEPTION 'Historical league cannot be overwritten' USING ERRCODE='23514';
  END IF;
  IF ROW(NEW.athlete_id,NEW.club_id,NEW.ligue_id) IS NOT DISTINCT FROM ROW(OLD.athlete_id,OLD.club_id,OLD.ligue_id) THEN RETURN NEW; END IF;
 END IF;
 IF NEW.club_id IS NOT NULL THEN
  PERFORM 1 FROM public.clubs c JOIN public.ligues l ON l.id=c.ligue_id
   WHERE c.id=NEW.club_id AND l.id=NEW.ligue_id AND c.status::text='actif' AND l.status::text='actif' FOR SHARE OF c,l;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid club league jurisdiction' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_territory_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_territory_guard BEFORE INSERT OR UPDATE OF athlete_id,club_id,ligue_id ON public.grade_passages FOR EACH ROW EXECUTE FUNCTION public.phase393a_territory_guard();
ALTER TABLE public.grade_passages ADD CONSTRAINT phase393a_complete_territory CHECK ((club_id IS NULL) = (ligue_id IS NULL));

-- A05.01-D: explicit federal affiliation; never select an arbitrary federation.
-- Local reconstruction only. No automatic backfill or historical data.
CREATE TABLE IF NOT EXISTS public.federations (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  short_name     TEXT,
  country        TEXT,
  founded_year   INTEGER,
  president_name TEXT,
  secretary_name TEXT,
  email          TEXT,
  phone          TEXT,
  website        TEXT,
  address        TEXT,
  city           TEXT,
  logo_url       TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.federations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.federations FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.ligues ADD COLUMN federation_id uuid REFERENCES public.federations(id) ON DELETE RESTRICT;
CREATE INDEX phase393a_ligue_federation ON public.ligues(federation_id);
ALTER TABLE public.grade_passages ADD COLUMN federation_id uuid REFERENCES public.federations(id) ON DELETE RESTRICT;
CREATE INDEX phase393a_grade_federation ON public.grade_passages(federation_id);
ALTER TABLE public.grade_passages ADD CONSTRAINT phase393a_complete_federation CHECK ((ligue_id IS NULL) = (federation_id IS NULL));
CREATE FUNCTION public.phase393a_federal_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.federation_id IS NOT NULL AND NEW.federation_id IS DISTINCT FROM OLD.federation_id THEN
   RAISE EXCEPTION 'Historical federation cannot be overwritten' USING ERRCODE='23514';
  END IF;
  IF ROW(NEW.ligue_id,NEW.federation_id) IS NOT DISTINCT FROM ROW(OLD.ligue_id,OLD.federation_id) THEN RETURN NEW; END IF;
 END IF;
 IF NEW.ligue_id IS NOT NULL THEN
  PERFORM 1 FROM public.ligues l JOIN public.federations f ON f.id=l.federation_id
   WHERE l.id=NEW.ligue_id AND f.id=NEW.federation_id AND l.status::text='actif' AND f.is_active IS TRUE FOR SHARE OF l,f;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid league federation affiliation' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_federal_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_federal_guard BEFORE INSERT OR UPDATE OF ligue_id,federation_id ON public.grade_passages FOR EACH ROW EXECUTE FUNCTION public.phase393a_federal_guard();
-- No new access grants or approval RPCs until scoped authority is tested.

-- A05.02.01: immutable affiliation observations, not retroactive claims.
CREATE TABLE public.phase393a_affiliation_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 grade_passage_id uuid NOT NULL UNIQUE REFERENCES public.grade_passages(id) ON DELETE RESTRICT,
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase393a_affiliation_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_affiliation_history FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX phase393a_history_athlete_time ON public.phase393a_affiliation_history(athlete_id,observed_at);
CREATE FUNCTION public.phase393a_record_affiliation() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.athlete_id IS NOT NULL THEN
  INSERT INTO public.phase393a_affiliation_history(athlete_id,club_id,ligue_id,federation_id,grade_passage_id)
  VALUES(NEW.athlete_id,NEW.club_id,NEW.ligue_id,NEW.federation_id,NEW.id)
  ON CONFLICT(grade_passage_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_record_affiliation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_record_affiliation AFTER INSERT OR UPDATE OF athlete_id,club_id,ligue_id,federation_id ON public.grade_passages FOR EACH ROW EXECUTE FUNCTION public.phase393a_record_affiliation();
CREATE FUNCTION public.phase393a_history_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 RAISE EXCEPTION 'Affiliation observation is immutable' USING ERRCODE='23514';
END $$;
REVOKE ALL ON FUNCTION public.phase393a_history_immutable() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_history_immutable BEFORE UPDATE OR DELETE ON public.phase393a_affiliation_history FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();

-- A05.02.02: isolated transfer request ledger; no approval or application grants.
CREATE TABLE public.phase393a_transfer_requests (
 id uuid PRIMARY KEY,
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 from_club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 to_club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 from_ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 to_ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(from_club_id<>to_club_id)
);
ALTER TABLE public.phase393a_transfer_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_transfer_requests FROM PUBLIC,anon,authenticated,service_role;
CREATE UNIQUE INDEX phase393a_one_transfer_request ON public.phase393a_transfer_requests(athlete_id);
CREATE FUNCTION public.phase393a_transfer_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id
 JOIN public.clubs d ON d.id=NEW.to_club_id
 JOIN public.ligues l ON l.id=c.ligue_id JOIN public.ligues m ON m.id=d.ligue_id
 JOIN public.federations f ON f.id=l.federation_id
 WHERE a.id=NEW.athlete_id AND c.id=NEW.from_club_id AND l.id=NEW.from_ligue_id AND m.id=NEW.to_ligue_id
 AND f.id=NEW.federation_id AND m.federation_id=f.id AND f.is_active IS TRUE
 AND a.status::text='actif' AND c.status::text='actif' AND d.status::text='actif' AND l.status::text='actif' AND m.status::text='actif'
 FOR SHARE OF a,c,d,l,m,f;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid transfer jurisdiction' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_transfer_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_transfer_guard BEFORE INSERT ON public.phase393a_transfer_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_transfer_guard();
CREATE TRIGGER phase393a_transfer_immutable BEFORE UPDATE OR DELETE ON public.phase393a_transfer_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();

-- A05.02.02-B: append-only administrative decisions; closed until actor scope is qualified.
CREATE TABLE public.phase393a_transfer_decisions (
 id uuid PRIMARY KEY,
 request_id uuid NOT NULL REFERENCES public.phase393a_transfer_requests(id) ON DELETE RESTRICT,
 step text NOT NULL CHECK(step IN ('origin_club','destination_club','origin_ligue','destination_ligue','federal')),
 decision text NOT NULL CHECK(decision IN ('approve','reject')),
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(request_id,step)
);
ALTER TABLE public.phase393a_transfer_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_transfer_decisions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_decision_immutable BEFORE UPDATE OR DELETE ON public.phase393a_transfer_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_decision_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public.phase393a_transfer_requests%ROWTYPE; expected text; n integer;
BEGIN
 SELECT * INTO STRICT r FROM public.phase393a_transfer_requests WHERE id=NEW.request_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.phase393a_transfer_decisions WHERE request_id=r.id AND decision='reject') THEN RAISE EXCEPTION 'Transfer rejected' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO n FROM public.phase393a_transfer_decisions WHERE request_id=r.id;
 expected:=(ARRAY['origin_club','destination_club','origin_ligue','destination_ligue','federal'])[n+1];
 IF NEW.step IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Invalid transfer transition' USING ERRCODE='23514'; END IF;
 IF NEW.actor_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Actor identity mismatch' USING ERRCODE='42501'; END IF;
 IF NEW.actor_id=r.requested_by THEN RAISE EXCEPTION 'Self review denied' USING ERRCODE='42501'; END IF;
 IF NEW.step='origin_club' AND NOT public.phase393a_club_territorial_clearance(r.from_club_id,r.from_ligue_id) THEN RAISE EXCEPTION 'Origin clearance required' USING ERRCODE='42501'; END IF;
 IF NEW.step='destination_club' AND NOT public.phase393a_club_territorial_clearance(r.to_club_id,r.to_ligue_id) THEN RAISE EXCEPTION 'Destination clearance required' USING ERRCODE='42501'; END IF;
 IF NEW.step='federal' THEN
  -- Explicit federal authority binding required.
  IF NOT EXISTS(SELECT 1 FROM public.phase393a_federal_authority f JOIN public.user_profiles u ON u.id=f.actor_id WHERE f.actor_id=NEW.actor_id AND f.federation_id=r.federation_id AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE) THEN RAISE EXCEPTION 'Federal actor scope denied' USING ERRCODE='42501'; END IF;
  RETURN NEW;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=NEW.actor_id AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND
 ((NEW.step='origin_club' AND u.role::text='club' AND u.club_id::text=r.from_club_id::text)
 OR (NEW.step='destination_club' AND u.role::text='club' AND u.club_id::text=r.to_club_id::text)
 OR (NEW.step='origin_ligue' AND u.role::text='ligue' AND u.ligue_id::text=r.from_ligue_id::text)
 OR (NEW.step='destination_ligue' AND u.role::text='ligue' AND u.ligue_id::text=r.to_ligue_id::text))) THEN
 RAISE EXCEPTION 'Decision outside institutional scope' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_decision_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_decision_guard BEFORE INSERT ON public.phase393a_transfer_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_decision_guard();

-- A05.02.02-C: explicitly provisioned federal scope, local fixture only.
CREATE TABLE public.phase393a_federal_authority (
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 PRIMARY KEY(actor_id,federation_id)
);
ALTER TABLE public.phase393a_federal_authority ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_federal_authority FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.phase393a_transfer_effects (
 request_id uuid PRIMARY KEY REFERENCES public.phase393a_transfer_requests(id) ON DELETE RESTRICT,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT
);
ALTER TABLE public.phase393a_transfer_effects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_transfer_effects FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_effect_immutable BEFORE UPDATE OR DELETE ON public.phase393a_transfer_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
DROP INDEX public.phase393a_one_transfer_request;
CREATE FUNCTION public.phase393a_pending_transfer_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.athletes WHERE id=NEW.athlete_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.phase393a_transfer_requests r WHERE r.athlete_id=NEW.athlete_id
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_transfer_effects e WHERE e.request_id=r.id)
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_transfer_decisions d WHERE d.request_id=r.id AND d.decision='reject')) THEN
 RAISE EXCEPTION 'Pending transfer exists' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_pending_transfer_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_pending_transfer_guard BEFORE INSERT ON public.phase393a_transfer_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_pending_transfer_guard();
CREATE FUNCTION public.phase393a_apply_transfer(p_request uuid) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public.phase393a_transfer_requests%ROWTYPE; actor uuid:=auth.uid();
BEGIN
 SELECT * INTO STRICT r FROM public.phase393a_transfer_requests WHERE id=p_request FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_federal_authority f JOIN public.user_profiles u ON u.id=f.actor_id WHERE f.actor_id=actor AND f.federation_id=r.federation_id AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE) THEN RAISE EXCEPTION 'Federal scope denied' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_transfer_effects WHERE request_id=r.id) THEN RETURN; END IF;
 IF (SELECT count(*) FROM public.phase393a_transfer_decisions WHERE request_id=r.id AND decision='approve')<>5 THEN RAISE EXCEPTION 'Incomplete approval' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id JOIN public.clubs d ON d.id=r.to_club_id JOIN public.ligues l ON l.id=c.ligue_id JOIN public.ligues m ON m.id=d.ligue_id JOIN public.federations f ON f.id=l.federation_id WHERE a.id=r.athlete_id AND c.id=r.from_club_id AND l.id=r.from_ligue_id AND m.id=r.to_ligue_id AND f.id=r.federation_id AND m.federation_id=f.id AND f.is_active AND a.status::text='actif' AND c.status::text='actif' AND d.status::text='actif' AND l.status::text='actif' AND m.status::text='actif' FOR UPDATE OF a FOR SHARE OF c,d,l,m,f;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stale transfer jurisdiction' USING ERRCODE='23514'; END IF;
 UPDATE public.athletes SET club_id=r.to_club_id WHERE id=r.athlete_id;
 INSERT INTO public.phase393a_transfer_effects(request_id,actor_id) VALUES(r.id,actor);
END $$;
REVOKE ALL ON FUNCTION public.phase393a_apply_transfer(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- A05.02.03-A: immutable territorial observations on grade records.
CREATE TABLE public.phase393a_club_territory_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 grade_passage_id uuid NOT NULL UNIQUE REFERENCES public.grade_passages(id) ON DELETE RESTRICT,
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase393a_club_territory_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_territory_history FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX phase393a_club_territory_time ON public.phase393a_club_territory_history(club_id,observed_at);
CREATE TRIGGER phase393a_club_territory_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_territory_history FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_record_club_territory() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.club_id IS NOT NULL THEN
 INSERT INTO public.phase393a_club_territory_history(club_id,ligue_id,federation_id,grade_passage_id)
 VALUES(NEW.club_id,NEW.ligue_id,NEW.federation_id,NEW.id) ON CONFLICT(grade_passage_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_record_club_territory() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_record_club_territory AFTER INSERT OR UPDATE OF club_id,ligue_id,federation_id ON public.grade_passages FOR EACH ROW EXECUTE FUNCTION public.phase393a_record_club_territory();

-- A05.02.03-B: closed territorial request ledger; no operational grants.
CREATE TABLE public.phase393a_club_territory_requests (
 id uuid PRIMARY KEY,
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 origin_ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 destination_ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 requested_effective_date date NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(origin_ligue_id<>destination_ligue_id),
 UNIQUE(club_id)
);
ALTER TABLE public.phase393a_club_territory_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_territory_requests FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_request_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_territory_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_club_request_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.requested_by IS DISTINCT FROM auth.uid() OR NOT EXISTS(
 SELECT 1 FROM public.user_profiles u WHERE u.id=NEW.requested_by AND u.role::text='club' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.club_id::text=NEW.club_id::text
 ) THEN RAISE EXCEPTION 'Club requester scope denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.clubs c JOIN public.ligues l ON l.id=c.ligue_id JOIN public.ligues m ON m.id=NEW.destination_ligue_id JOIN public.federations f ON f.id=l.federation_id
 WHERE c.id=NEW.club_id AND l.id=NEW.origin_ligue_id AND f.id=NEW.federation_id AND m.federation_id=f.id AND f.is_active IS TRUE AND c.status::text='actif' AND l.status::text='actif' AND m.status::text='actif' FOR UPDATE OF c FOR SHARE OF l,m,f;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid club territory' USING ERRCODE='23514'; END IF;
 IF NOT public.phase393a_club_territorial_clearance(NEW.club_id,NEW.origin_ligue_id) THEN RAISE EXCEPTION 'Territorial clearance required' USING ERRCODE='42501'; END IF;
 IF NEW.requested_effective_date < CURRENT_DATE THEN RAISE EXCEPTION 'Past effective date' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_transfer_requests r WHERE NEW.club_id IN (r.from_club_id,r.to_club_id)
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_transfer_effects e WHERE e.request_id=r.id)
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_transfer_decisions d WHERE d.request_id=r.id AND d.decision='reject')) THEN
 RAISE EXCEPTION 'Pending athlete transfer requires resolution' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_club_request_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_request_guard BEFORE INSERT ON public.phase393a_club_territory_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_club_request_guard();

-- A05.02.03-C: ordered territorial decisions, closed local candidate.
CREATE TABLE public.phase393a_club_territory_decisions (
 id uuid PRIMARY KEY,
 request_id uuid NOT NULL REFERENCES public.phase393a_club_territory_requests(id) ON DELETE RESTRICT,
 step text NOT NULL CHECK(step IN ('origin_ligue','destination_ligue')),
 decision text NOT NULL CHECK(decision IN ('approve','reject')),
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(request_id,step),
 UNIQUE(request_id,actor_id)
);
ALTER TABLE public.phase393a_club_territory_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_territory_decisions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_decision_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_territory_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_club_decision_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public.phase393a_club_territory_requests%ROWTYPE; expected text; scope_id uuid;
BEGIN
 SELECT * INTO STRICT r FROM public.phase393a_club_territory_requests WHERE id=NEW.request_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.phase393a_club_territory_decisions WHERE request_id=r.id AND decision='reject') THEN RAISE EXCEPTION 'Territory request rejected' USING ERRCODE='23514'; END IF;
 SELECT CASE count(*) WHEN 0 THEN 'origin_ligue' WHEN 1 THEN 'destination_ligue' WHEN 2 THEN 'federal' ELSE NULL END INTO expected FROM public.phase393a_club_territory_decisions WHERE request_id=r.id;
 IF NEW.step IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Invalid territory decision sequence' USING ERRCODE='23514'; END IF;
 scope_id:=CASE NEW.step WHEN 'origin_ligue' THEN r.origin_ligue_id ELSE r.destination_ligue_id END;
 IF NEW.step='federal' THEN
 IF NEW.actor_id IS DISTINCT FROM auth.uid() OR NEW.actor_id=r.requested_by OR NOT EXISTS(SELECT 1 FROM public.phase393a_federal_authority f JOIN public.user_profiles u ON u.id=f.actor_id WHERE f.actor_id=NEW.actor_id AND f.federation_id=r.federation_id AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE) THEN RAISE EXCEPTION 'Federal scope denied' USING ERRCODE='42501'; END IF;
 ELSE
 IF NEW.actor_id IS DISTINCT FROM auth.uid() OR NEW.actor_id=r.requested_by OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=NEW.actor_id AND u.role::text='ligue' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.ligue_id::text=scope_id::text) THEN RAISE EXCEPTION 'League decision scope denied' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM 1 FROM public.clubs c JOIN public.ligues l ON l.id=c.ligue_id JOIN public.ligues m ON m.id=r.destination_ligue_id JOIN public.federations f ON f.id=l.federation_id WHERE c.id=r.club_id AND l.id=r.origin_ligue_id AND f.id=r.federation_id AND m.federation_id=f.id AND f.is_active AND c.status::text='actif' AND l.status::text='actif' AND m.status::text='actif' FOR SHARE OF c,l,m,f;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stale territorial jurisdiction' USING ERRCODE='23514'; END IF;
 NEW.decided_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_club_decision_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_decision_guard BEFORE INSERT ON public.phase393a_club_territory_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_club_decision_guard();
ALTER TABLE public.phase393a_club_territory_requests DROP CONSTRAINT phase393a_club_territory_requests_club_id_key;
CREATE FUNCTION public.phase393a_club_pending_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.clubs WHERE id=NEW.club_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.phase393a_club_territory_requests r WHERE r.club_id=NEW.club_id AND NOT EXISTS(SELECT 1 FROM public.phase393a_club_territory_effects e WHERE e.request_id=r.id) AND NOT EXISTS(SELECT 1 FROM public.phase393a_club_territory_decisions d WHERE d.request_id=r.id AND d.decision='reject')) THEN RAISE EXCEPTION 'Pending territory request exists' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_club_pending_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_pending_guard BEFORE INSERT ON public.phase393a_club_territory_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_club_pending_guard();

-- A05.02.03-D: federal decision and immutable execution receipt, local only.
CREATE TABLE public.phase393a_club_territory_effects (
 request_id uuid PRIMARY KEY REFERENCES public.phase393a_club_territory_requests(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase393a_club_territory_effects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_territory_effects FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_effect_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_territory_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
ALTER TABLE public.phase393a_club_territory_decisions DROP CONSTRAINT phase393a_club_territory_decisions_step_check;
ALTER TABLE public.phase393a_club_territory_decisions ADD CHECK(step IN ('origin_ligue','destination_ligue','federal'));
CREATE FUNCTION public.phase393a_apply_club_territory(p_request uuid) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public.phase393a_club_territory_requests%ROWTYPE; actor uuid:=auth.uid();
BEGIN
 SELECT * INTO STRICT r FROM public.phase393a_club_territory_requests WHERE id=p_request FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_federal_authority f JOIN public.user_profiles u ON u.id=f.actor_id WHERE f.actor_id=actor AND f.federation_id=r.federation_id AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE) THEN RAISE EXCEPTION 'Federal scope denied' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_club_territory_effects WHERE request_id=r.id) THEN RETURN; END IF;
 IF (SELECT count(*) FROM public.phase393a_club_territory_decisions WHERE request_id=r.id AND decision='approve')<>3 OR CURRENT_DATE<r.requested_effective_date THEN RAISE EXCEPTION 'Approval or effective date incomplete' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.clubs c JOIN public.ligues l ON l.id=c.ligue_id JOIN public.ligues m ON m.id=r.destination_ligue_id JOIN public.federations f ON f.id=l.federation_id WHERE c.id=r.club_id AND l.id=r.origin_ligue_id AND f.id=r.federation_id AND m.federation_id=f.id AND f.is_active AND c.status::text='actif' AND l.status::text='actif' AND m.status::text='actif' FOR UPDATE OF c FOR SHARE OF l,m,f;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stale territory' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_transfer_requests t WHERE r.club_id IN(t.from_club_id,t.to_club_id) AND NOT EXISTS(SELECT 1 FROM public.phase393a_transfer_effects e WHERE e.request_id=t.id) AND NOT EXISTS(SELECT 1 FROM public.phase393a_transfer_decisions d WHERE d.request_id=t.id AND d.decision='reject')) THEN RAISE EXCEPTION 'Pending athlete transfer' USING ERRCODE='23514'; END IF;
 UPDATE public.clubs SET ligue_id=r.destination_ligue_id WHERE id=r.club_id;
 INSERT INTO public.phase393a_club_territory_effects(request_id,actor_id) VALUES(r.id,actor);
END $$;
REVOKE ALL ON FUNCTION public.phase393a_apply_club_territory(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- A05.02.03-E01: immutable athlete impact snapshot at territorial execution.
CREATE TABLE public.phase393a_club_athlete_impacts (
 request_id uuid NOT NULL REFERENCES public.phase393a_club_territory_effects(request_id) ON DELETE RESTRICT,
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 PRIMARY KEY(request_id,athlete_id)
);
ALTER TABLE public.phase393a_club_athlete_impacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_athlete_impacts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_athlete_impact_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_athlete_impacts FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_capture_club_athlete_impacts() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.phase393a_club_athlete_impacts(request_id,athlete_id)
 SELECT NEW.request_id,a.id FROM public.athletes a JOIN public.phase393a_club_territory_requests r ON r.club_id=a.club_id WHERE r.id=NEW.request_id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_capture_club_athlete_impacts() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_capture_club_athlete_impacts AFTER INSERT ON public.phase393a_club_territory_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_capture_club_athlete_impacts();

-- A05.02.03-E02: technical staff observations, not a grant or transfer of authority.
CREATE TABLE public.phase393a_club_technical_impacts (
 request_id uuid NOT NULL REFERENCES public.phase393a_club_territory_effects(request_id) ON DELETE RESTRICT,
 profile_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 observed_role text NOT NULL CHECK(observed_role IN ('coach','maitre')),
 observed_active boolean,
 observed_ligue_id text,
 PRIMARY KEY(request_id,profile_id)
);
ALTER TABLE public.phase393a_club_technical_impacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_technical_impacts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_technical_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_technical_impacts FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_capture_club_technical_impacts() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.phase393a_club_technical_impacts(request_id,profile_id,observed_role,observed_active,observed_ligue_id)
 SELECT NEW.request_id,u.id,u.role::text,u.is_active,u.ligue_id::text
 FROM public.user_profiles u JOIN public.phase393a_club_territory_requests r ON u.club_id::text=r.club_id::text
 WHERE r.id=NEW.request_id AND u.role::text IN ('coach','maitre');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_capture_club_technical_impacts() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_capture_club_technical_impacts AFTER INSERT ON public.phase393a_club_territory_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_capture_club_technical_impacts();

-- E03: verified arbitre role only; no inference of other official mandates.
CREATE TABLE public.phase393a_club_official_impacts (
 request_id uuid NOT NULL REFERENCES public.phase393a_club_territory_effects(request_id) ON DELETE RESTRICT,
 profile_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 observed_role text NOT NULL CHECK(observed_role='arbitre'),
 observed_active boolean,
 observed_ligue_id text,
 review_required boolean NOT NULL DEFAULT true CHECK(review_required),
 PRIMARY KEY(request_id,profile_id)
);
ALTER TABLE public.phase393a_club_official_impacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_official_impacts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_official_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_official_impacts FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_capture_club_official_impacts() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.phase393a_club_official_impacts(request_id,profile_id,observed_role,observed_active,observed_ligue_id)
 SELECT NEW.request_id,u.id,u.role::text,u.is_active,u.ligue_id::text FROM public.user_profiles u JOIN public.phase393a_club_territory_requests r ON u.club_id::text=r.club_id::text WHERE r.id=NEW.request_id AND u.role::text='arbitre';
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_capture_club_official_impacts() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_capture_club_official_impacts AFTER INSERT ON public.phase393a_club_territory_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_capture_club_official_impacts();

-- E04: snapshot club administrative profiles; never infer a signature mandate.
CREATE TABLE public.phase393a_club_admin_impacts (
 request_id uuid NOT NULL REFERENCES public.phase393a_club_territory_effects(request_id) ON DELETE RESTRICT,
 profile_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 observed_role text NOT NULL CHECK(observed_role='club'),
 observed_active boolean,
 observed_ligue_id text,
 review_required boolean NOT NULL DEFAULT true CHECK(review_required),
 PRIMARY KEY(request_id,profile_id)
);
ALTER TABLE public.phase393a_club_admin_impacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_admin_impacts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_admin_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_admin_impacts FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_capture_club_admin_impacts() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.phase393a_club_admin_impacts(request_id,profile_id,observed_role,observed_active,observed_ligue_id)
 SELECT NEW.request_id,u.id,u.role::text,u.is_active,u.ligue_id::text
 FROM public.user_profiles u JOIN public.phase393a_club_territory_requests r ON u.club_id::text=r.club_id::text
 WHERE r.id=NEW.request_id AND u.role::text='club' AND u.is_independent_organizer IS NOT TRUE;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_capture_club_admin_impacts() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_capture_club_admin_impacts AFTER INSERT ON public.phase393a_club_territory_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_capture_club_admin_impacts();

-- E05: closed account inventory and fail-closed candidate territorial predicate.
CREATE TABLE public.phase393a_club_account_impacts (
 request_id uuid NOT NULL REFERENCES public.phase393a_club_territory_effects(request_id) ON DELETE RESTRICT,
 profile_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
 observed_role text,
 observed_active boolean,
 observed_ligue_id text,
 observed_independent boolean,
 PRIMARY KEY(request_id,profile_id)
);
ALTER TABLE public.phase393a_club_account_impacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_club_account_impacts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_club_account_immutable BEFORE UPDATE OR DELETE ON public.phase393a_club_account_impacts FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_capture_club_account_impacts() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.phase393a_club_account_impacts(request_id,profile_id,observed_role,observed_active,observed_ligue_id,observed_independent)
 SELECT NEW.request_id,u.id,u.role::text,u.is_active,u.ligue_id::text,u.is_independent_organizer
 FROM public.user_profiles u JOIN public.phase393a_club_territory_requests r ON u.club_id::text=r.club_id::text WHERE r.id=NEW.request_id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_capture_club_account_impacts() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_capture_club_account_impacts AFTER INSERT ON public.phase393a_club_territory_effects FOR EACH ROW EXECUTE FUNCTION public.phase393a_capture_club_account_impacts();
-- This predicate is an additional restriction, never a standalone authorization.
-- Until explicit reauthorization is implemented, any recorded territorial impact denies.
CREATE FUNCTION public.phase393a_club_territorial_clearance(p_club uuid,p_ligue uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(
 SELECT 1 FROM public.user_profiles u JOIN public.clubs c ON u.club_id::text=c.id::text
 JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id
 WHERE u.id=auth.uid() AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE
 AND u.role::text IN ('club','coach','maitre','arbitre') AND c.id=p_club AND l.id=p_ligue
 AND u.ligue_id::text=l.id::text AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_club_account_impacts i WHERE i.profile_id=u.id)
 );
$$;
REVOKE ALL ON FUNCTION public.phase393a_club_territorial_clearance(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- E05.2: explicit federal clearance of an individual impact, bound to current role and jurisdiction.
CREATE TABLE public.phase393a_account_clearances (
 request_id uuid NOT NULL,
 profile_id uuid NOT NULL,
 approved_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 approved_role text NOT NULL CHECK(approved_role IN ('club','coach','maitre','arbitre')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(request_id,profile_id),
 FOREIGN KEY(request_id,profile_id) REFERENCES public.phase393a_club_account_impacts(request_id,profile_id) ON DELETE RESTRICT,
 CHECK(profile_id<>approved_by)
);
ALTER TABLE public.phase393a_account_clearances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_account_clearances FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_account_clearance_immutable BEFORE UPDATE OR DELETE ON public.phase393a_account_clearances FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_account_clearance_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public.phase393a_club_territory_requests%ROWTYPE;
BEGIN
 SELECT * INTO STRICT r FROM public.phase393a_club_territory_requests WHERE id=NEW.request_id;
 IF NEW.approved_by IS DISTINCT FROM auth.uid() OR NEW.approved_by=NEW.profile_id OR NOT EXISTS(
 SELECT 1 FROM public.phase393a_federal_authority f JOIN public.user_profiles u ON u.id=f.actor_id
 WHERE f.actor_id=auth.uid() AND f.federation_id=r.federation_id AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE
 ) THEN RAISE EXCEPTION 'Federal clearance denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.clubs c JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id
 JOIN public.user_profiles u ON u.club_id::text=c.id::text
 WHERE c.id=r.club_id AND l.id=r.destination_ligue_id AND f.id=r.federation_id AND f.is_active IS TRUE
 AND c.status::text='actif' AND l.status::text='actif' AND u.id=NEW.profile_id AND u.is_active IS TRUE
 AND u.is_independent_organizer IS NOT TRUE AND u.ligue_id::text=l.id::text AND u.role::text=NEW.approved_role
 FOR SHARE OF c,l,f,u;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current jurisdiction or role mismatch' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_club_account_impacts i JOIN public.phase393a_club_territory_effects e ON e.request_id=i.request_id JOIN public.phase393a_club_territory_effects previous_effect ON previous_effect.request_id=NEW.request_id WHERE i.profile_id=NEW.profile_id AND i.request_id<>NEW.request_id AND e.applied_at>=previous_effect.applied_at) THEN RAISE EXCEPTION 'Superseded territorial impact' USING ERRCODE='23514'; END IF;
 NEW.approved_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_account_clearance_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_account_clearance_guard BEFORE INSERT ON public.phase393a_account_clearances FOR EACH ROW EXECUTE FUNCTION public.phase393a_account_clearance_guard();
CREATE OR REPLACE FUNCTION public.phase393a_club_territorial_clearance(p_club uuid,p_ligue uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(
 SELECT 1 FROM public.user_profiles u JOIN public.clubs c ON u.club_id::text=c.id::text
 JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id
 WHERE u.id=auth.uid() AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE
 AND u.role::text IN ('club','coach','maitre','arbitre') AND c.id=p_club AND l.id=p_ligue
 AND u.ligue_id::text=l.id::text AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE
 AND NOT EXISTS(
 SELECT 1 FROM public.phase393a_club_account_impacts i JOIN public.phase393a_club_territory_effects e ON e.request_id=i.request_id
 WHERE i.profile_id=u.id AND NOT EXISTS(
 SELECT 1 FROM public.phase393a_club_account_impacts j JOIN public.phase393a_club_territory_effects newer ON newer.request_id=j.request_id
 WHERE j.profile_id=u.id AND newer.applied_at>e.applied_at)
 AND NOT EXISTS(SELECT 1 FROM public.phase393a_account_clearances a JOIN public.phase393a_club_territory_requests r ON r.id=a.request_id
 WHERE a.request_id=i.request_id AND a.profile_id=u.id AND a.approved_role=u.role::text AND r.club_id=c.id AND r.destination_ligue_id=l.id AND r.federation_id=f.id)
 )
 );
$$;
REVOKE ALL ON FUNCTION public.phase393a_club_territorial_clearance(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- E05.3.05: server-side authorization epoch, not a JWT claim or session revocation.
ALTER TABLE public.user_profiles ADD COLUMN phase393a_authz_epoch bigint NOT NULL DEFAULT 0 CHECK(phase393a_authz_epoch>=0);
CREATE FUNCTION public.phase393a_profile_epoch_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF ROW(NEW.role,NEW.is_active,NEW.club_id,NEW.ligue_id,NEW.is_independent_organizer,NEW.is_super_admin)
 IS DISTINCT FROM ROW(OLD.role,OLD.is_active,OLD.club_id,OLD.ligue_id,OLD.is_independent_organizer,OLD.is_super_admin) THEN
 NEW.phase393a_authz_epoch:=OLD.phase393a_authz_epoch+1;
 ELSIF NEW.phase393a_authz_epoch IS DISTINCT FROM OLD.phase393a_authz_epoch THEN
 RAISE EXCEPTION 'Authorization epoch is server managed' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_profile_epoch_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_profile_epoch_guard BEFORE UPDATE ON public.user_profiles FOR EACH ROW EXECUTE FUNCTION public.phase393a_profile_epoch_guard();
-- A queued operation must supply its observed epoch; this is only an additional guard.
CREATE FUNCTION public.phase393a_check_operation_epoch(p_epoch bigint,p_club uuid,p_ligue uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT COALESCE(public.phase393a_club_territorial_clearance(p_club,p_ligue) AND EXISTS(
 SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.phase393a_authz_epoch=p_epoch
 ),false);
$$;
REVOKE ALL ON FUNCTION public.phase393a_check_operation_epoch(bigint,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- E05.3.06: closed, actor-bound receipt for deferred operation admission.
-- Admission is NOT business execution. A future dispatcher must recheck in its transaction.
CREATE TABLE public.phase393a_deferred_admissions (
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 operation_id uuid NOT NULL,
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 observed_epoch bigint NOT NULL CHECK(observed_epoch>=0),
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 admitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(actor_id,operation_id)
);
ALTER TABLE public.phase393a_deferred_admissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_deferred_admissions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_deferred_admission_immutable BEFORE UPDATE OR DELETE ON public.phase393a_deferred_admissions FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_admit_deferred(p_operation uuid,p_club uuid,p_ligue uuid,p_epoch bigint,p_digest text) RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); prior public.phase393a_deferred_admissions%ROWTYPE;
BEGIN
 IF actor IS NULL OR p_operation IS NULL OR p_epoch IS NULL OR p_epoch<0 OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid deferred operation' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.clubs WHERE id=p_club FOR SHARE;
 PERFORM 1 FROM public.user_profiles WHERE id=actor FOR UPDATE;
 IF NOT public.phase393a_check_operation_epoch(p_epoch,p_club,p_ligue) THEN RAISE EXCEPTION 'Deferred authorization stale or denied' USING ERRCODE='42501'; END IF;
 INSERT INTO public.phase393a_deferred_admissions(actor_id,operation_id,club_id,ligue_id,observed_epoch,payload_sha256)
 VALUES(actor,p_operation,p_club,p_ligue,p_epoch,p_digest) ON CONFLICT(actor_id,operation_id) DO NOTHING;
 IF FOUND THEN RETURN 'admitted'; END IF;
 SELECT * INTO STRICT prior FROM public.phase393a_deferred_admissions WHERE actor_id=actor AND operation_id=p_operation;
 IF ROW(prior.club_id,prior.ligue_id,prior.observed_epoch,prior.payload_sha256) IS DISTINCT FROM ROW(p_club,p_ligue,p_epoch,p_digest) THEN RAISE EXCEPTION 'Deferred operation identifier conflict' USING ERRCODE='23505'; END IF;
 RETURN 'duplicate';
END $$;
REVOKE ALL ON FUNCTION public.phase393a_admit_deferred(uuid,uuid,uuid,bigint,text) FROM PUBLIC,anon,authenticated,service_role;

-- E05.3.07: narrow typed dispatcher; no dynamic SQL or client-supplied digest.
-- Admission and business insertion share the same transaction.
CREATE FUNCTION public.phase393a_submit_deferred_territory(
 p_operation uuid,p_club uuid,p_origin uuid,p_destination uuid,p_federation uuid,
 p_epoch bigint,p_reason text,p_evidence text,p_effective date
) RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE digest text; admission text; actor uuid:=auth.uid();
BEGIN
 IF p_club IS NULL OR p_origin IS NULL OR p_destination IS NULL OR p_federation IS NULL
 OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 2000
 OR p_evidence IS NULL OR p_evidence !~ '^[0-9a-f]{64}$' OR p_effective IS NULL THEN
 RAISE EXCEPTION 'Invalid territory payload' USING ERRCODE='22023'; END IF;
 digest:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
 pg_catalog.jsonb_build_array('club_territory_request_v1',p_club,p_origin,p_destination,p_federation,p_reason,p_evidence,p_effective::text)::text,'UTF8')),'hex');
 admission:=public.phase393a_admit_deferred(p_operation,p_club,p_origin,p_epoch,digest);
 IF admission='duplicate' THEN
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_club_territory_requests r WHERE r.id=p_operation AND r.requested_by=actor AND r.club_id=p_club AND r.origin_ligue_id=p_origin AND r.destination_ligue_id=p_destination AND r.federation_id=p_federation AND r.reason=p_reason AND r.evidence_sha256=p_evidence AND r.requested_effective_date=p_effective) THEN
 RAISE EXCEPTION 'Admission without matching business receipt' USING ERRCODE='23514'; END IF;
 RETURN 'duplicate';
 END IF;
 INSERT INTO public.phase393a_club_territory_requests(id,club_id,origin_ligue_id,destination_ligue_id,federation_id,requested_by,reason,evidence_sha256,requested_effective_date)
 VALUES(p_operation,p_club,p_origin,p_destination,p_federation,actor,p_reason,p_evidence,p_effective);
 RETURN 'submitted';
END $$;
REVOKE ALL ON FUNCTION public.phase393a_submit_deferred_territory(uuid,uuid,uuid,uuid,uuid,bigint,text,text,date) FROM PUBLIC,anon,authenticated,service_role;

-- E06.02: protect permanent athlete UUID across affiliation changes.
-- No historical backfill and no new identity namespace.
CREATE FUNCTION public.phase393a_athlete_identity_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id THEN RAISE EXCEPTION 'Permanent athlete identity cannot be rewritten' USING ERRCODE='23514'; END IF;
 IF NEW.club_id IS DISTINCT FROM OLD.club_id AND NEW.license_no IS DISTINCT FROM OLD.license_no THEN
 RAISE EXCEPTION 'Affiliation change cannot rewrite license simultaneously' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_athlete_identity_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_athlete_identity_guard BEFORE UPDATE ON public.athletes FOR EACH ROW EXECUTE FUNCTION public.phase393a_athlete_identity_guard();

-- E06.03: immutable observations of license numbers, not issuance or renewal.
CREATE TABLE public.phase393a_license_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 previous_license text,
 observed_license text,
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(previous_license IS DISTINCT FROM observed_license)
);
ALTER TABLE public.phase393a_license_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_history FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_license_history_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_history FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_record_license() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.license_no IS NOT NULL THEN INSERT INTO public.phase393a_license_history(athlete_id,observed_license) VALUES(NEW.id,NEW.license_no); END IF;
 ELSIF NEW.license_no IS DISTINCT FROM OLD.license_no THEN
 INSERT INTO public.phase393a_license_history(athlete_id,previous_license,observed_license) VALUES(NEW.id,OLD.license_no,NEW.license_no);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_record_license() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_record_license AFTER INSERT OR UPDATE OF license_no ON public.athletes FOR EACH ROW EXECUTE FUNCTION public.phase393a_record_license();

-- E06.03.05: closed candidate season registry; dates are explicit, not inferred.
CREATE TABLE public.phase393a_license_seasons (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 code text NOT NULL CHECK(length(btrim(code)) BETWEEN 1 AND 40),
 starts_on date NOT NULL,
 ends_on date NOT NULL CHECK(ends_on>=starts_on),
 created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(federation_id,code)
);
ALTER TABLE public.phase393a_license_seasons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_seasons FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_season_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_seasons FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_season_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.federations WHERE id=NEW.federation_id AND is_active IS TRUE FOR UPDATE;
 IF NOT FOUND OR NEW.created_by IS DISTINCT FROM auth.uid() OR NOT EXISTS(
 SELECT 1 FROM public.phase393a_federal_authority f JOIN public.user_profiles u ON u.id=f.actor_id
 WHERE f.actor_id=NEW.created_by AND f.federation_id=NEW.federation_id AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE
 ) THEN RAISE EXCEPTION 'Season authority denied' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_seasons s WHERE s.federation_id=NEW.federation_id AND daterange(s.starts_on,s.ends_on,'[]') && daterange(NEW.starts_on,NEW.ends_on,'[]')) THEN RAISE EXCEPTION 'Overlapping license seasons' USING ERRCODE='23514'; END IF;
 NEW.created_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_season_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_season_guard BEFORE INSERT ON public.phase393a_license_seasons FOR EACH ROW EXECUTE FUNCTION public.phase393a_season_guard();

-- E06.03.05-B: immutable seasonal issuance snapshot; no public issuance endpoint.
CREATE TABLE public.phase393a_season_licenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 season_id uuid NOT NULL REFERENCES public.phase393a_license_seasons(id) ON DELETE RESTRICT,
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 license_no text NOT NULL CHECK(length(btrim(license_no)) BETWEEN 1 AND 120 AND license_no=btrim(license_no)),
 valid_from date NOT NULL,
 valid_until date NOT NULL CHECK(valid_until>=valid_from),
 issued_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(athlete_id,season_id),
 UNIQUE(season_id,license_no)
);
ALTER TABLE public.phase393a_season_licenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_season_licenses FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_season_license_immutable BEFORE UPDATE OR DELETE ON public.phase393a_season_licenses FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_season_license_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.issued_by IS DISTINCT FROM auth.uid() OR NOT EXISTS(
 SELECT 1 FROM public.phase393a_federal_authority f JOIN public.user_profiles u ON u.id=f.actor_id
 WHERE f.actor_id=NEW.issued_by AND f.federation_id=NEW.federation_id AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE
 ) THEN RAISE EXCEPTION 'License authority denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id JOIN public.phase393a_license_seasons s ON s.federation_id=f.id
 WHERE a.id=NEW.athlete_id AND c.id=NEW.club_id AND l.id=NEW.ligue_id AND f.id=NEW.federation_id AND s.id=NEW.season_id
 AND a.status::text='actif' AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE
 AND a.license_no=NEW.license_no AND NEW.valid_from>=s.starts_on AND NEW.valid_until<=s.ends_on
 FOR SHARE OF a,c,l,f,s;
 IF NOT FOUND THEN RAISE EXCEPTION 'License identity, territory or season mismatch' USING ERRCODE='23514'; END IF;
 NEW.issued_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_season_license_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_season_license_guard BEFORE INSERT ON public.phase393a_season_licenses FOR EACH ROW EXECUTE FUNCTION public.phase393a_season_license_guard();

-- E06.03.05-C: individual candidate dossier prepared by the affiliated club.
CREATE TABLE public.phase393a_license_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 season_id uuid NOT NULL REFERENCES public.phase393a_license_seasons(id) ON DELETE RESTRICT,
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 request_kind text NOT NULL CHECK(request_kind IN ('initial','renewal')),
 prior_license_id uuid REFERENCES public.phase393a_season_licenses(id) ON DELETE RESTRICT,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((request_kind='renewal')=(prior_license_id IS NOT NULL)),
 UNIQUE(athlete_id,season_id)
);
ALTER TABLE public.phase393a_license_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_requests FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_license_request_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_license_request_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.clubs WHERE id=NEW.club_id FOR UPDATE;
 IF NEW.requested_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_club_territorial_clearance(NEW.club_id,NEW.ligue_id) OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.role::text='club') THEN RAISE EXCEPTION 'License request authority denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id JOIN public.phase393a_license_seasons s ON s.federation_id=f.id
 WHERE a.id=NEW.athlete_id AND c.id=NEW.club_id AND l.id=NEW.ligue_id AND f.id=NEW.federation_id AND s.id=NEW.season_id AND a.status::text='actif' AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE AND CURRENT_DATE<=s.ends_on FOR SHARE OF a,l,f,s;
 IF NOT FOUND THEN RAISE EXCEPTION 'License request territory or season mismatch' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_season_licenses x WHERE x.athlete_id=NEW.athlete_id AND x.season_id=NEW.season_id) THEN RAISE EXCEPTION 'License already issued' USING ERRCODE='23514'; END IF;
 IF NEW.request_kind='renewal' AND NOT EXISTS(SELECT 1 FROM public.phase393a_season_licenses x JOIN public.phase393a_license_seasons p ON p.id=x.season_id JOIN public.phase393a_license_seasons n ON n.id=NEW.season_id WHERE x.id=NEW.prior_license_id AND x.athlete_id=NEW.athlete_id AND x.federation_id=NEW.federation_id AND p.ends_on<n.starts_on) THEN RAISE EXCEPTION 'Invalid prior license' USING ERRCODE='23514'; END IF;
 IF NEW.request_kind='initial' AND EXISTS(SELECT 1 FROM public.phase393a_season_licenses x WHERE x.athlete_id=NEW.athlete_id AND x.federation_id=NEW.federation_id) THEN RAISE EXCEPTION 'Existing license requires renewal' USING ERRCODE='23514'; END IF;
 NEW.requested_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_request_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_license_request_guard BEFORE INSERT ON public.phase393a_license_requests FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_request_guard();

-- E06.03.05-D: atomic immutable collective submission, closed candidate.
CREATE TABLE public.phase393a_license_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 season_id uuid NOT NULL REFERENCES public.phase393a_license_seasons(id) ON DELETE RESTRICT,
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 request_count integer NOT NULL CHECK(request_count BETWEEN 1 AND 1000),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE TABLE public.phase393a_license_batch_items (
 batch_id uuid NOT NULL REFERENCES public.phase393a_license_batches(id) ON DELETE RESTRICT,
 request_id uuid NOT NULL REFERENCES public.phase393a_license_requests(id) ON DELETE RESTRICT,
 PRIMARY KEY(batch_id,request_id), UNIQUE(request_id)
);
ALTER TABLE public.phase393a_license_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_license_batch_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_batches,public.phase393a_license_batch_items FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_batch_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_batches FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_batch_item_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_batch_items FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_submit_license_batch(p_id uuid,p_season uuid,p_club uuid,p_ligue uuid,p_federation uuid,p_requests uuid[]) RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE n integer; digest text; actor uuid:=auth.uid();
BEGIN
 n:=cardinality(p_requests);
 IF p_id IS NULL OR n IS NULL OR n NOT BETWEEN 1 AND 1000 OR (SELECT count(DISTINCT x) FROM unnest(p_requests) x)<>n THEN RAISE EXCEPTION 'Invalid batch manifest' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.clubs WHERE id=p_club FOR UPDATE;
 IF NOT public.phase393a_club_territorial_clearance(p_club,p_ligue) OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=actor AND u.role::text='club') THEN RAISE EXCEPTION 'Batch authority denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.phase393a_license_seasons s JOIN public.ligues l ON l.federation_id=s.federation_id WHERE s.id=p_season AND s.federation_id=p_federation AND l.id=p_ligue AND CURRENT_DATE<=s.ends_on FOR SHARE OF s,l;
 IF NOT FOUND THEN RAISE EXCEPTION 'Batch season mismatch' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.phase393a_license_requests r JOIN public.athletes a ON a.id=r.athlete_id WHERE r.id=ANY(p_requests) AND r.season_id=p_season AND r.club_id=p_club AND r.ligue_id=p_ligue AND r.federation_id=p_federation AND a.club_id=p_club AND a.status::text='actif' ORDER BY r.id FOR UPDATE OF r,a;
 IF (SELECT count(*) FROM public.phase393a_license_requests r JOIN public.athletes a ON a.id=r.athlete_id WHERE r.id=ANY(p_requests) AND r.season_id=p_season AND r.club_id=p_club AND r.ligue_id=p_ligue AND r.federation_id=p_federation AND a.club_id=p_club AND a.status::text='actif')<>n THEN RAISE EXCEPTION 'Batch request scope mismatch' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_requests r JOIN public.phase393a_season_licenses x ON x.athlete_id=r.athlete_id AND x.season_id=r.season_id WHERE r.id=ANY(p_requests)) THEN RAISE EXCEPTION 'Already issued license in batch' USING ERRCODE='23514'; END IF;
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_batch_v1',p_id,p_season,p_club,p_ligue,p_federation,actor,(SELECT jsonb_agg(jsonb_build_array(r.id,r.evidence_sha256) ORDER BY r.id) FROM public.phase393a_license_requests r WHERE r.id=ANY(p_requests)))::text,'UTF8')),'hex') INTO digest;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_batches b WHERE b.id=p_id AND b.manifest_sha256=digest AND b.submitted_by=actor) THEN RETURN p_id; END IF;
 INSERT INTO public.phase393a_license_batches(id,season_id,club_id,ligue_id,federation_id,submitted_by,request_count,manifest_sha256) VALUES(p_id,p_season,p_club,p_ligue,p_federation,actor,n,digest);
 INSERT INTO public.phase393a_license_batch_items(batch_id,request_id) SELECT p_id,x FROM unnest(p_requests) x;
 RETURN p_id;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_submit_license_batch(uuid,uuid,uuid,uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

-- E06.03.05-E: immutable league receipt and independent manifest verification.
CREATE TABLE public.phase393a_license_batch_receipts (
 batch_id uuid PRIMARY KEY REFERENCES public.phase393a_license_batches(id) ON DELETE RESTRICT,
 received_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE public.phase393a_license_batch_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_batch_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_batch_receipt_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_batch_receipts FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_receive_license_batch() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE b public.phase393a_license_batches; digest text; n integer;
BEGIN
 SELECT * INTO b FROM public.phase393a_license_batches WHERE id=NEW.batch_id FOR UPDATE;
 IF NOT FOUND OR NEW.received_by IS DISTINCT FROM auth.uid() OR NOT EXISTS(
 SELECT 1 FROM public.user_profiles u JOIN public.ligues l ON l.id=b.ligue_id JOIN public.clubs c ON c.id=b.club_id JOIN public.federations f ON f.id=b.federation_id
 WHERE u.id=NEW.received_by AND u.role::text='ligue' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.ligue_id::text=l.id::text AND l.federation_id=f.id AND c.ligue_id=l.id AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE
 ) THEN RAISE EXCEPTION 'League receipt authority denied' USING ERRCODE='42501'; END IF;
 SELECT count(*),pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_batch_v1',b.id,b.season_id,b.club_id,b.ligue_id,b.federation_id,b.submitted_by,jsonb_agg(jsonb_build_array(r.id,r.evidence_sha256) ORDER BY r.id))::text,'UTF8')),'hex') INTO n,digest
 FROM public.phase393a_license_batch_items i JOIN public.phase393a_license_requests r ON r.id=i.request_id
 WHERE i.batch_id=b.id AND r.season_id=b.season_id AND r.club_id=b.club_id AND r.ligue_id=b.ligue_id AND r.federation_id=b.federation_id;
 IF n<>b.request_count OR n<>(SELECT count(*) FROM public.phase393a_license_batch_items WHERE batch_id=b.id) OR digest IS DISTINCT FROM b.manifest_sha256 THEN RAISE EXCEPTION 'Batch manifest mismatch' USING ERRCODE='23514'; END IF;
 NEW.manifest_sha256:=digest; NEW.received_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_receive_license_batch() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_batch_receipt_guard BEFORE INSERT ON public.phase393a_license_batch_receipts FOR EACH ROW EXECUTE FUNCTION public.phase393a_receive_license_batch();
CREATE TABLE public.phase393a_license_league_decisions (
 batch_id uuid NOT NULL REFERENCES public.phase393a_license_batch_receipts(batch_id) ON DELETE RESTRICT,
 request_id uuid NOT NULL,
 decided_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(batch_id,request_id),
 FOREIGN KEY(batch_id,request_id) REFERENCES public.phase393a_license_batch_items(batch_id,request_id) ON DELETE RESTRICT
);
ALTER TABLE public.phase393a_license_league_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_league_decisions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_league_decision_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_league_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_license_league_decision_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.phase393a_license_batches b JOIN public.user_profiles u ON u.id=NEW.decided_by JOIN public.ligues l ON l.id=b.ligue_id JOIN public.clubs c ON c.id=b.club_id JOIN public.federations f ON f.id=b.federation_id
 WHERE b.id=NEW.batch_id AND NEW.decided_by=auth.uid() AND NEW.decided_by<>b.submitted_by AND u.role::text='ligue' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.ligue_id::text=l.id::text AND l.federation_id=f.id AND c.ligue_id=l.id AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE FOR UPDATE OF b;
 IF NOT FOUND THEN RAISE EXCEPTION 'League decision authority denied' USING ERRCODE='42501'; END IF;
 IF NEW.decision='approved' AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_requests r JOIN public.athletes a ON a.id=r.athlete_id JOIN public.phase393a_license_seasons s ON s.id=r.season_id WHERE r.id=NEW.request_id AND a.club_id=r.club_id AND a.status::text='actif' AND CURRENT_DATE<=s.ends_on AND NOT EXISTS(SELECT 1 FROM public.phase393a_season_licenses x WHERE x.athlete_id=r.athlete_id AND x.season_id=r.season_id)) THEN RAISE EXCEPTION 'Request no longer eligible' USING ERRCODE='23514'; END IF;
 NEW.decided_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_league_decision_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_league_decision_guard BEFORE INSERT ON public.phase393a_license_league_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_league_decision_guard();

-- E06.03.05-E: closed forwarding receipt, only after every item is decided.
CREATE TABLE public.phase393a_license_league_forwardings (
 batch_id uuid PRIMARY KEY REFERENCES public.phase393a_license_batch_receipts(batch_id) ON DELETE RESTRICT,
 forwarded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 forwarded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_count integer NOT NULL CHECK(approved_count>0),
 rejected_count integer NOT NULL CHECK(rejected_count>=0),
 decisions_sha256 text NOT NULL CHECK(decisions_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE public.phase393a_license_league_forwardings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_league_forwardings FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_forwarding_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_league_forwardings FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_license_forwarding_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE b public.phase393a_license_batches; n integer; yes_count integer; digest text;
BEGIN
 SELECT * INTO b FROM public.phase393a_license_batches WHERE id=NEW.batch_id FOR UPDATE;
 IF NOT FOUND OR NEW.forwarded_by IS DISTINCT FROM auth.uid() OR NOT EXISTS(SELECT 1 FROM public.user_profiles u JOIN public.ligues l ON l.id=b.ligue_id JOIN public.clubs c ON c.id=b.club_id JOIN public.federations f ON f.id=b.federation_id JOIN public.phase393a_license_seasons s ON s.id=b.season_id WHERE u.id=NEW.forwarded_by AND u.role::text='ligue' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.ligue_id::text=l.id::text AND c.ligue_id=l.id AND l.federation_id=f.id AND s.federation_id=f.id AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE AND CURRENT_DATE<=s.ends_on) THEN RAISE EXCEPTION 'Forwarding authority denied' USING ERRCODE='42501'; END IF;
 SELECT count(*),count(*) FILTER(WHERE d.decision='approved'),pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_league_forwarding_v1',b.id,b.manifest_sha256,jsonb_agg(jsonb_build_array(d.request_id,d.decision,d.reason,d.decided_by,d.decided_at) ORDER BY d.request_id))::text,'UTF8')),'hex') INTO n,yes_count,digest FROM public.phase393a_license_league_decisions d WHERE d.batch_id=b.id;
 IF n<>b.request_count OR yes_count=0 THEN RAISE EXCEPTION 'Incomplete or entirely rejected batch' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_league_decisions d JOIN public.phase393a_license_requests r ON r.id=d.request_id JOIN public.athletes a ON a.id=r.athlete_id WHERE d.batch_id=b.id AND d.decision='approved' AND (a.club_id IS DISTINCT FROM b.club_id OR a.status::text IS DISTINCT FROM 'actif' OR EXISTS(SELECT 1 FROM public.phase393a_season_licenses x WHERE x.athlete_id=a.id AND x.season_id=b.season_id))) THEN RAISE EXCEPTION 'Approved request no longer eligible' USING ERRCODE='23514'; END IF;
 NEW.approved_count:=yes_count; NEW.rejected_count:=n-yes_count; NEW.decisions_sha256:=digest; NEW.forwarded_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_forwarding_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_forwarding_guard BEFORE INSERT ON public.phase393a_license_league_forwardings FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_forwarding_guard();

-- E25: closed atomic consolidation of reviewed club batches.
CREATE TABLE public.phase393a_license_consolidations (
 id uuid PRIMARY KEY,
 season_id uuid NOT NULL REFERENCES public.phase393a_license_seasons(id) ON DELETE RESTRICT,
 ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 batch_count integer NOT NULL CHECK(batch_count BETWEEN 1 AND 1000),
 approved_count bigint NOT NULL CHECK(approved_count>0),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE TABLE public.phase393a_license_consolidation_items (
 consolidation_id uuid NOT NULL REFERENCES public.phase393a_license_consolidations(id) ON DELETE RESTRICT,
 batch_id uuid NOT NULL REFERENCES public.phase393a_license_league_forwardings(batch_id) ON DELETE RESTRICT,
 PRIMARY KEY(consolidation_id,batch_id), UNIQUE(batch_id)
);
ALTER TABLE public.phase393a_license_consolidations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_license_consolidation_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_consolidations,public.phase393a_license_consolidation_items FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_consolidation_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_consolidations FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_consolidation_item_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_consolidation_items FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_consolidate_license_batches(p_id uuid,p_season uuid,p_ligue uuid,p_federation uuid,p_batches uuid[]) RETURNS uuid LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE actor uuid:=auth.uid(); n integer; total bigint; digest text;
BEGIN
 IF p_id IS NULL OR cardinality(p_batches) IS NULL OR cardinality(p_batches) NOT BETWEEN 1 AND 1000 OR (SELECT count(DISTINCT x) FROM unnest(p_batches) x)<>cardinality(p_batches) THEN RAISE EXCEPTION 'Invalid consolidation manifest' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.ligues l JOIN public.federations f ON f.id=l.federation_id JOIN public.phase393a_license_seasons s ON s.federation_id=f.id JOIN public.user_profiles u ON u.id=actor WHERE l.id=p_ligue AND f.id=p_federation AND s.id=p_season AND CURRENT_DATE<=s.ends_on AND l.status::text='actif' AND f.is_active IS TRUE AND u.role::text='ligue' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.ligue_id::text=l.id::text FOR UPDATE OF l;
 IF NOT FOUND THEN RAISE EXCEPTION 'Consolidation authority denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.phase393a_license_batches b WHERE b.id=ANY(p_batches) ORDER BY b.id FOR UPDATE;
 SELECT count(*),sum(w.approved_count),pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_consolidation_v1',p_id,p_season,p_ligue,p_federation,actor,jsonb_agg(jsonb_build_array(b.id,b.manifest_sha256,w.decisions_sha256,w.approved_count,w.rejected_count) ORDER BY b.id))::text,'UTF8')),'hex') INTO n,total,digest FROM public.phase393a_license_league_forwardings w JOIN public.phase393a_license_batches b ON b.id=w.batch_id JOIN public.clubs c ON c.id=b.club_id WHERE b.id=ANY(p_batches) AND b.season_id=p_season AND b.ligue_id=p_ligue AND b.federation_id=p_federation AND c.ligue_id=p_ligue AND c.status::text='actif';
 IF n<>cardinality(p_batches) THEN RAISE EXCEPTION 'Consolidation batch scope mismatch' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_consolidations WHERE id=p_id AND manifest_sha256=digest AND created_by=actor) THEN RETURN p_id; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_league_decisions d JOIN public.phase393a_license_requests r ON r.id=d.request_id JOIN public.athletes a ON a.id=r.athlete_id WHERE d.batch_id=ANY(p_batches) AND d.decision='approved' AND (a.club_id IS DISTINCT FROM r.club_id OR a.status::text IS DISTINCT FROM 'actif' OR EXISTS(SELECT 1 FROM public.phase393a_season_licenses x WHERE x.athlete_id=a.id AND x.season_id=p_season))) THEN RAISE EXCEPTION 'Consolidated request no longer eligible' USING ERRCODE='23514'; END IF;
 INSERT INTO public.phase393a_license_consolidations(id,season_id,ligue_id,federation_id,created_by,batch_count,approved_count,manifest_sha256) VALUES(p_id,p_season,p_ligue,p_federation,actor,n,total,digest);
 INSERT INTO public.phase393a_license_consolidation_items(consolidation_id,batch_id) SELECT p_id,x FROM unnest(p_batches) x;
 RETURN p_id;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_consolidate_license_batches(uuid,uuid,uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

-- F: federal receipt, independent consolidation verification and final authorization.
CREATE TABLE public.phase393a_license_federal_receipts (
 consolidation_id uuid PRIMARY KEY REFERENCES public.phase393a_license_consolidations(id) ON DELETE RESTRICT,
 received_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE TABLE public.phase393a_license_federal_decisions (
 consolidation_id uuid NOT NULL REFERENCES public.phase393a_license_federal_receipts(consolidation_id) ON DELETE RESTRICT,
 request_id uuid PRIMARY KEY REFERENCES public.phase393a_license_requests(id) ON DELETE RESTRICT,
 decided_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.phase393a_license_federal_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_license_federal_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_federal_receipts,public.phase393a_license_federal_decisions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_federal_receipt_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_federal_receipts FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_federal_decision_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_federal_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_license_federal_actor(p_federation uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.phase393a_federal_authority f JOIN public.user_profiles u ON u.id=f.actor_id JOIN public.federations z ON z.id=f.federation_id WHERE f.actor_id=auth.uid() AND f.federation_id=p_federation AND u.role::text='federation' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND z.is_active IS TRUE)
$$;
REVOKE ALL ON FUNCTION public.phase393a_license_federal_actor(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_license_federal_receipt_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_license_consolidations; n integer; total bigint; digest text;
BEGIN
 SELECT * INTO c FROM public.phase393a_license_consolidations WHERE id=NEW.consolidation_id FOR UPDATE;
 IF NOT FOUND OR NEW.received_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_license_federal_actor(c.federation_id) THEN RAISE EXCEPTION 'Federal receipt authority denied' USING ERRCODE='42501'; END IF;
 SELECT count(*),sum(w.approved_count),pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_consolidation_v1',c.id,c.season_id,c.ligue_id,c.federation_id,c.created_by,jsonb_agg(jsonb_build_array(b.id,b.manifest_sha256,w.decisions_sha256,w.approved_count,w.rejected_count) ORDER BY b.id))::text,'UTF8')),'hex') INTO n,total,digest FROM public.phase393a_license_consolidation_items i JOIN public.phase393a_license_league_forwardings w ON w.batch_id=i.batch_id JOIN public.phase393a_license_batches b ON b.id=w.batch_id WHERE i.consolidation_id=c.id AND b.season_id=c.season_id AND b.ligue_id=c.ligue_id AND b.federation_id=c.federation_id;
 IF n<>c.batch_count OR n<>(SELECT count(*) FROM public.phase393a_license_consolidation_items WHERE consolidation_id=c.id) OR total IS DISTINCT FROM c.approved_count OR digest IS DISTINCT FROM c.manifest_sha256 THEN RAISE EXCEPTION 'Federal consolidation manifest mismatch' USING ERRCODE='23514'; END IF;
 NEW.manifest_sha256:=digest; NEW.received_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_federal_receipt_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_federal_receipt_guard BEFORE INSERT ON public.phase393a_license_federal_receipts FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_federal_receipt_guard();
CREATE FUNCTION public.phase393a_license_federal_decision_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE c public.phase393a_license_consolidations;
BEGIN
 SELECT * INTO c FROM public.phase393a_license_consolidations WHERE id=NEW.consolidation_id FOR UPDATE;
 IF NOT FOUND OR NEW.decided_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_license_federal_actor(c.federation_id) OR NEW.decided_by=c.created_by THEN RAISE EXCEPTION 'Federal decision authority denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_consolidation_items i JOIN public.phase393a_license_league_decisions d ON d.batch_id=i.batch_id JOIN public.phase393a_license_requests r ON r.id=d.request_id WHERE i.consolidation_id=c.id AND d.request_id=NEW.request_id AND d.decision='approved' AND r.season_id=c.season_id AND r.ligue_id=c.ligue_id AND r.federation_id=c.federation_id AND d.decided_by<>NEW.decided_by AND r.requested_by<>NEW.decided_by) THEN RAISE EXCEPTION 'No favorable league decision in consolidation' USING ERRCODE='23514'; END IF;
 IF NEW.decision='approved' AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_requests r JOIN public.athletes a ON a.id=r.athlete_id JOIN public.clubs b ON b.id=a.club_id JOIN public.ligues l ON l.id=b.ligue_id JOIN public.phase393a_license_seasons s ON s.id=r.season_id WHERE r.id=NEW.request_id AND a.club_id=r.club_id AND b.ligue_id=r.ligue_id AND l.federation_id=r.federation_id AND s.federation_id=r.federation_id AND a.status::text='actif' AND b.status::text='actif' AND l.status::text='actif' AND CURRENT_DATE<=s.ends_on AND NOT EXISTS(SELECT 1 FROM public.phase393a_season_licenses x WHERE x.athlete_id=a.id AND x.season_id=s.id)) THEN RAISE EXCEPTION 'Federal eligibility failed' USING ERRCODE='23514'; END IF;
 NEW.decided_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_federal_decision_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_federal_decision_guard BEFORE INSERT ON public.phase393a_license_federal_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_federal_decision_guard();
-- Mandatory federal approval link for future issuance (candidate registry has no production data).
ALTER TABLE public.phase393a_season_licenses ADD COLUMN authorized_request_id uuid NOT NULL UNIQUE REFERENCES public.phase393a_license_federal_decisions(request_id) ON DELETE RESTRICT;
CREATE FUNCTION public.phase393a_license_issuance_authorization_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_federal_decisions d JOIN public.phase393a_license_requests r ON r.id=d.request_id WHERE d.request_id=NEW.authorized_request_id AND d.decision='approved' AND r.athlete_id=NEW.athlete_id AND r.season_id=NEW.season_id AND r.club_id=NEW.club_id AND r.ligue_id=NEW.ligue_id AND r.federation_id=NEW.federation_id) THEN RAISE EXCEPTION 'Federal approval required for issuance' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_issuance_authorization_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_issuance_authorization_guard BEFORE INSERT ON public.phase393a_season_licenses FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_issuance_authorization_guard();

-- F28: final immutable closure, including entirely rejected consolidations.
CREATE TABLE public.phase393a_license_federal_closures (
 consolidation_id uuid PRIMARY KEY REFERENCES public.phase393a_license_federal_receipts(consolidation_id) ON DELETE RESTRICT,
 closed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_count bigint NOT NULL CHECK(approved_count>=0),
 rejected_count bigint NOT NULL CHECK(rejected_count>=0),
 decisions_sha256 text NOT NULL CHECK(decisions_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE public.phase393a_license_federal_closures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_federal_closures FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_federal_closure_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_federal_closures FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_license_closure_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_license_consolidations; n bigint; yes_count bigint; expected bigint; digest text;
BEGIN
 SELECT * INTO c FROM public.phase393a_license_consolidations WHERE id=NEW.consolidation_id FOR UPDATE;
 IF NOT FOUND OR NEW.closed_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_license_federal_actor(c.federation_id) THEN RAISE EXCEPTION 'Federal closure authority denied' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO expected FROM public.phase393a_license_consolidation_items i JOIN public.phase393a_license_league_decisions d ON d.batch_id=i.batch_id WHERE i.consolidation_id=c.id AND d.decision='approved';
 SELECT count(*),count(*) FILTER(WHERE d.decision='approved'),pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_federal_closure_v1',c.id,c.manifest_sha256,NEW.closed_by,jsonb_agg(jsonb_build_array(d.request_id,d.decision,d.reason,d.decided_by,d.decided_at) ORDER BY d.request_id))::text,'UTF8')),'hex') INTO n,yes_count,digest FROM public.phase393a_license_federal_decisions d WHERE d.consolidation_id=c.id AND EXISTS(SELECT 1 FROM public.phase393a_license_consolidation_items i JOIN public.phase393a_license_league_decisions l ON l.batch_id=i.batch_id WHERE i.consolidation_id=c.id AND l.request_id=d.request_id AND l.decision='approved');
 IF expected<>c.approved_count OR n<>expected OR n=0 OR n<>(SELECT count(*) FROM public.phase393a_license_federal_decisions WHERE consolidation_id=c.id) THEN RAISE EXCEPTION 'Federal decisions incomplete or inconsistent' USING ERRCODE='23514'; END IF;
 NEW.approved_count:=yes_count; NEW.rejected_count:=n-yes_count; NEW.decisions_sha256:=digest; NEW.closed_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_closure_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_federal_closure_guard BEFORE INSERT ON public.phase393a_license_federal_closures FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_closure_guard();
CREATE VIEW public.phase393a_license_authorized_registry WITH (security_invoker=true) AS
 SELECT d.request_id,d.consolidation_id,r.athlete_id,r.season_id,r.club_id,r.ligue_id,r.federation_id,d.decided_by,d.decided_at,c.closed_at,c.decisions_sha256
 FROM public.phase393a_license_federal_decisions d JOIN public.phase393a_license_federal_closures c ON c.consolidation_id=d.consolidation_id JOIN public.phase393a_license_requests r ON r.id=d.request_id WHERE d.decision='approved';
REVOKE ALL ON public.phase393a_license_authorized_registry FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.phase393a_license_issuance_authorization_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_authorized_registry r WHERE r.request_id=NEW.authorized_request_id AND r.athlete_id=NEW.athlete_id AND r.season_id=NEW.season_id AND r.club_id=NEW.club_id AND r.ligue_id=NEW.ligue_id AND r.federation_id=NEW.federation_id) THEN RAISE EXCEPTION 'Closed federal approval required for issuance' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

-- G: atomic issuance from closed federal authorization, with immutable receipt.
CREATE TABLE public.phase393a_license_issuance_receipts (
 license_id uuid PRIMARY KEY REFERENCES public.phase393a_season_licenses(id) ON DELETE RESTRICT,
 request_id uuid NOT NULL UNIQUE REFERENCES public.phase393a_license_federal_decisions(request_id) ON DELETE RESTRICT,
 issued_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE public.phase393a_license_issuance_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_issuance_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_issuance_receipt_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_issuance_receipts FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_record_license_issuance() RETURNS trigger LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE digest text; closure_digest text;
BEGIN
 SELECT decisions_sha256 INTO STRICT closure_digest FROM public.phase393a_license_authorized_registry WHERE request_id=NEW.authorized_request_id;
 digest:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_issuance_v1',NEW.id,NEW.authorized_request_id,NEW.athlete_id,NEW.season_id,NEW.club_id,NEW.ligue_id,NEW.federation_id,NEW.license_no,NEW.valid_from,NEW.valid_until,NEW.issued_by,NEW.issued_at,closure_digest)::text,'UTF8')),'hex');
 INSERT INTO public.phase393a_license_issuance_receipts(license_id,request_id,issued_by,payload_sha256) VALUES(NEW.id,NEW.authorized_request_id,NEW.issued_by,digest);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_record_license_issuance() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_record_license_issuance AFTER INSERT ON public.phase393a_season_licenses FOR EACH ROW EXECUTE FUNCTION public.phase393a_record_license_issuance();
CREATE FUNCTION public.phase393a_issue_season_license(p_request uuid) RETURNS uuid LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE r public.phase393a_license_requests; s public.phase393a_license_seasons; existing_id uuid; number text; result_id uuid;
BEGIN
 SELECT * INTO r FROM public.phase393a_license_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR NOT public.phase393a_license_federal_actor(r.federation_id) THEN RAISE EXCEPTION 'Issuance authority denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_authorized_registry v WHERE v.request_id=r.id) THEN RAISE EXCEPTION 'Closed federal authorization required' USING ERRCODE='23514'; END IF;
 SELECT id INTO existing_id FROM public.phase393a_season_licenses WHERE authorized_request_id=r.id;
 IF FOUND THEN
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_issuance_receipts WHERE license_id=existing_id AND request_id=r.id) THEN RAISE EXCEPTION 'Issuance receipt missing' USING ERRCODE='23514'; END IF;
 RETURN existing_id;
 END IF;
 SELECT * INTO STRICT s FROM public.phase393a_license_seasons WHERE id=r.season_id FOR SHARE;
 IF CURRENT_DATE>s.ends_on THEN RAISE EXCEPTION 'Season expired' USING ERRCODE='23514'; END IF;
 SELECT a.license_no INTO number FROM public.athletes a WHERE a.id=r.athlete_id AND a.club_id=r.club_id AND a.status::text='actif' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Athlete not eligible' USING ERRCODE='23514'; END IF;
 number:=public.phase393a_assign_national_number(r.id);
 INSERT INTO public.phase393a_season_licenses(athlete_id,season_id,club_id,ligue_id,federation_id,license_no,valid_from,valid_until,issued_by,authorized_request_id)
 VALUES(r.athlete_id,r.season_id,r.club_id,r.ligue_id,r.federation_id,number,GREATEST(CURRENT_DATE,s.starts_on),s.ends_on,auth.uid(),r.id) RETURNING id INTO result_id;
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_issue_season_license(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- G26: atomic collective issuance, immutable operation and receipt links.
CREATE TABLE public.phase393a_license_issuance_batches (
 id uuid PRIMARY KEY,
 consolidation_id uuid NOT NULL REFERENCES public.phase393a_license_federal_closures(consolidation_id) ON DELETE RESTRICT,
 issued_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 license_count integer NOT NULL CHECK(license_count BETWEEN 1 AND 1000),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE TABLE public.phase393a_license_issuance_batch_items (
 batch_id uuid NOT NULL REFERENCES public.phase393a_license_issuance_batches(id) ON DELETE RESTRICT,
 license_id uuid NOT NULL REFERENCES public.phase393a_license_issuance_receipts(license_id) ON DELETE RESTRICT,
 PRIMARY KEY(batch_id,license_id), UNIQUE(license_id)
);
ALTER TABLE public.phase393a_license_issuance_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_license_issuance_batch_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_issuance_batches,public.phase393a_license_issuance_batch_items FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_issuance_batch_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_issuance_batches FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_issuance_batch_item_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_issuance_batch_items FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_issue_license_batch(p_id uuid,p_consolidation uuid,p_requests uuid[]) RETURNS uuid LANGUAGE plpgsql SET search_path='' SET TimeZone='UTC' AS $$
DECLARE c public.phase393a_license_consolidations; n integer; req uuid; lic uuid; ids uuid[]:=ARRAY[]::uuid[]; digest text; actor uuid:=auth.uid(); prior public.phase393a_license_issuance_batches;
BEGIN
 n:=cardinality(p_requests);
 IF p_id IS NULL OR n IS NULL OR n NOT BETWEEN 1 AND 1000 OR (SELECT count(DISTINCT x) FROM unnest(p_requests) x)<>n THEN RAISE EXCEPTION 'Invalid issuance batch' USING ERRCODE='23514'; END IF;
 SELECT * INTO c FROM public.phase393a_license_consolidations WHERE id=p_consolidation FOR UPDATE;
 IF NOT FOUND OR NOT public.phase393a_license_federal_actor(c.federation_id) THEN RAISE EXCEPTION 'Batch issuance authority denied' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM public.phase393a_license_authorized_registry WHERE consolidation_id=c.id AND request_id=ANY(p_requests))<>n THEN RAISE EXCEPTION 'Batch authorization mismatch' USING ERRCODE='23514'; END IF;
 SELECT * INTO prior FROM public.phase393a_license_issuance_batches WHERE id=p_id;
 IF FOUND THEN
 IF prior.consolidation_id=c.id AND prior.issued_by=actor AND prior.license_count=n AND (SELECT count(*) FROM public.phase393a_license_issuance_batch_items i JOIN public.phase393a_license_issuance_receipts z ON z.license_id=i.license_id WHERE i.batch_id=p_id AND z.request_id=ANY(p_requests))=n THEN RETURN p_id; END IF;
 RAISE EXCEPTION 'Conflicting issuance batch replay' USING ERRCODE='23505';
 END IF;
 FOR req IN SELECT x FROM unnest(p_requests) x ORDER BY x LOOP
 PERFORM 1 FROM public.phase393a_license_requests WHERE id=req FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.phase393a_season_licenses WHERE authorized_request_id=req) THEN RAISE EXCEPTION 'Authorization already consumed' USING ERRCODE='23505'; END IF;
 lic:=public.phase393a_issue_season_license(req);
 ids:=array_append(ids,lic);
 END LOOP;
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('license_issuance_batch_v1',p_id,c.id,actor,jsonb_agg(jsonb_build_array(z.request_id,z.license_id,z.payload_sha256) ORDER BY z.request_id))::text,'UTF8')),'hex') INTO digest FROM public.phase393a_license_issuance_receipts z WHERE z.license_id=ANY(ids);
 INSERT INTO public.phase393a_license_issuance_batches(id,consolidation_id,issued_by,license_count,manifest_sha256) VALUES(p_id,c.id,actor,n,digest);
 INSERT INTO public.phase393a_license_issuance_batch_items(batch_id,license_id) SELECT p_id,x FROM unnest(ids) x;
 RETURN p_id;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_issue_license_batch(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

-- G27: permanent national number registry; historical numbers are reserved, never recycled.
CREATE TABLE public.phase393a_national_license_numbers (
 athlete_id uuid PRIMARY KEY REFERENCES public.athletes(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 license_no text NOT NULL CHECK(length(btrim(license_no)) BETWEEN 1 AND 120 AND license_no=btrim(license_no)),
 authorized_request_id uuid NOT NULL UNIQUE REFERENCES public.phase393a_license_federal_decisions(request_id) ON DELETE RESTRICT,
 assigned_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 source text NOT NULL CHECK(source IN ('legacy','generated'))
);
CREATE UNIQUE INDEX phase393a_national_number_unique ON public.phase393a_national_license_numbers(federation_id,lower(license_no));
ALTER TABLE public.phase393a_national_license_numbers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_national_license_numbers FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_national_number_immutable BEFORE UPDATE OR DELETE ON public.phase393a_national_license_numbers FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_assign_national_number(p_request uuid) RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public.phase393a_license_requests; a public.athletes; existing public.phase393a_national_license_numbers; num text; origin text;
BEGIN
 SELECT * INTO r FROM public.phase393a_license_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR NOT public.phase393a_license_federal_actor(r.federation_id) THEN RAISE EXCEPTION 'Number assignment authority denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_license_authorized_registry WHERE request_id=r.id) THEN RAISE EXCEPTION 'Closed authorization required' USING ERRCODE='23514'; END IF;
 SELECT * INTO a FROM public.athletes WHERE id=r.athlete_id AND club_id=r.club_id AND status::text='actif' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Athlete not eligible' USING ERRCODE='23514'; END IF;
 SELECT * INTO existing FROM public.phase393a_national_license_numbers WHERE athlete_id=a.id;
 IF FOUND THEN
 IF existing.federation_id<>r.federation_id OR a.license_no IS DISTINCT FROM existing.license_no THEN RAISE EXCEPTION 'Permanent number mismatch' USING ERRCODE='23514'; END IF;
 RETURN existing.license_no;
 END IF;
 num:=a.license_no; origin:='legacy';
 IF num IS NULL OR btrim(num)='' THEN
 IF r.request_kind<>'initial' THEN RAISE EXCEPTION 'Renewal requires existing number' USING ERRCODE='23514'; END IF;
 num:='TKD-'||upper(replace(a.id::text,'-','')); origin:='generated';
 END IF;
 IF EXISTS(SELECT 1 FROM public.athletes x WHERE x.id<>a.id AND lower(btrim(x.license_no))=lower(btrim(num))) OR EXISTS(SELECT 1 FROM public.phase393a_license_history h WHERE h.athlete_id<>a.id AND (lower(btrim(h.previous_license))=lower(btrim(num)) OR lower(btrim(h.observed_license))=lower(btrim(num)))) THEN RAISE EXCEPTION 'Historical number collision' USING ERRCODE='23505'; END IF;
 INSERT INTO public.phase393a_national_license_numbers(athlete_id,federation_id,license_no,authorized_request_id,assigned_by,source) VALUES(a.id,r.federation_id,num,r.id,auth.uid(),origin);
 IF a.license_no IS DISTINCT FROM num THEN UPDATE public.athletes SET license_no=num WHERE id=a.id; END IF;
 RETURN num;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_assign_national_number(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.phase393a_permanent_number_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers n WHERE n.athlete_id=NEW.id AND n.license_no IS DISTINCT FROM NEW.license_no) OR EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers n WHERE n.athlete_id<>NEW.id AND lower(n.license_no)=lower(btrim(NEW.license_no))) THEN RAISE EXCEPTION 'Permanent national number conflict' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_permanent_number_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_permanent_number_guard BEFORE INSERT OR UPDATE OF license_no ON public.athletes FOR EACH ROW EXECUTE FUNCTION public.phase393a_permanent_number_guard();
CREATE FUNCTION public.phase393a_season_number_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.phase393a_national_license_numbers n WHERE n.athlete_id=NEW.athlete_id AND n.federation_id=NEW.federation_id AND n.license_no=NEW.license_no) THEN RAISE EXCEPTION 'Permanent national number required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_season_number_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_season_number_guard BEFORE INSERT ON public.phase393a_season_licenses FOR EACH ROW EXECUTE FUNCTION public.phase393a_season_number_guard();

-- G28: read-only historical audit and immutable institutional correction cases.
CREATE VIEW public.phase393a_license_anomalies WITH (security_invoker=true) AS
 SELECT a.id AS athlete_id,a.license_no,'missing'::text AS anomaly FROM public.athletes a WHERE a.license_no IS NULL OR btrim(a.license_no)=''
 UNION ALL SELECT a.id,a.license_no,'format' FROM public.athletes a WHERE a.license_no IS NOT NULL AND (a.license_no<>btrim(a.license_no) OR length(a.license_no)>120)
 UNION ALL SELECT a.id,a.license_no,'duplicate' FROM public.athletes a WHERE btrim(a.license_no)<>'' AND EXISTS(SELECT 1 FROM public.athletes b WHERE b.id<>a.id AND lower(btrim(b.license_no))=lower(btrim(a.license_no)))
 UNION ALL SELECT a.id,a.license_no,'registry_mismatch' FROM public.athletes a JOIN public.phase393a_national_license_numbers n ON n.athlete_id=a.id WHERE a.license_no IS DISTINCT FROM n.license_no
 UNION ALL SELECT a.id,a.license_no,'historical_collision' FROM public.athletes a WHERE btrim(a.license_no)<>'' AND EXISTS(SELECT 1 FROM public.phase393a_license_history h WHERE h.athlete_id<>a.id AND (lower(btrim(h.previous_license))=lower(btrim(a.license_no)) OR lower(btrim(h.observed_license))=lower(btrim(a.license_no))));
REVOKE ALL ON public.phase393a_license_anomalies FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.phase393a_license_correction_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 athlete_id uuid NOT NULL REFERENCES public.athletes(id) ON DELETE RESTRICT,
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 ligue_id uuid NOT NULL REFERENCES public.ligues(id) ON DELETE RESTRICT,
 federation_id uuid NOT NULL REFERENCES public.federations(id) ON DELETE RESTRICT,
 observed_number text,
 proposed_number text NOT NULL CHECK(length(btrim(proposed_number)) BETWEEN 1 AND 120 AND proposed_number=btrim(proposed_number)),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(observed_number IS DISTINCT FROM proposed_number)
);
CREATE TABLE public.phase393a_license_correction_decisions (
 case_id uuid NOT NULL REFERENCES public.phase393a_license_correction_cases(id) ON DELETE RESTRICT,
 step text NOT NULL CHECK(step IN ('league','federal_review','federal_final')),
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(case_id,step), UNIQUE(case_id,actor_id)
);
ALTER TABLE public.phase393a_license_correction_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_license_correction_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_license_correction_cases,public.phase393a_license_correction_decisions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_correction_case_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_correction_cases FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE TRIGGER phase393a_correction_decision_immutable BEFORE UPDATE OR DELETE ON public.phase393a_license_correction_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_history_immutable();
CREATE FUNCTION public.phase393a_license_correction_case_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.requested_by IS DISTINCT FROM auth.uid() OR NOT public.phase393a_club_territorial_clearance(NEW.club_id,NEW.ligue_id) OR NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.role::text='club') THEN RAISE EXCEPTION 'Correction request authority denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.athletes a JOIN public.clubs c ON c.id=a.club_id JOIN public.ligues l ON l.id=c.ligue_id JOIN public.federations f ON f.id=l.federation_id WHERE a.id=NEW.athlete_id AND c.id=NEW.club_id AND l.id=NEW.ligue_id AND f.id=NEW.federation_id AND a.license_no IS NOT DISTINCT FROM NEW.observed_number AND c.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE FOR UPDATE OF a;
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction identity mismatch' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_cases q WHERE q.athlete_id=NEW.athlete_id AND NOT EXISTS(SELECT 1 FROM public.phase393a_license_correction_decisions d WHERE d.case_id=q.id AND d.decision='rejected')) THEN RAISE EXCEPTION 'Existing correction case' USING ERRCODE='23505'; END IF;
 NEW.requested_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_correction_case_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_correction_case_guard BEFORE INSERT ON public.phase393a_license_correction_cases FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_correction_case_guard();
CREATE FUNCTION public.phase393a_license_correction_decision_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE c public.phase393a_license_correction_cases; n integer;
BEGIN
 SELECT * INTO c FROM public.phase393a_license_correction_cases WHERE id=NEW.case_id FOR UPDATE;
 IF NOT FOUND OR NEW.actor_id IS DISTINCT FROM auth.uid() OR NEW.actor_id=c.requested_by THEN RAISE EXCEPTION 'Correction decision authority denied' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_license_correction_decisions WHERE case_id=c.id AND decision='rejected') THEN RAISE EXCEPTION 'Correction rejected' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO n FROM public.phase393a_license_correction_decisions WHERE case_id=c.id;
 IF NEW.step IS DISTINCT FROM (CASE n WHEN 0 THEN 'league' WHEN 1 THEN 'federal_review' WHEN 2 THEN 'federal_final' END) THEN RAISE EXCEPTION 'Correction step out of order' USING ERRCODE='23514'; END IF;
 IF NEW.step='league' THEN
 IF NOT EXISTS(SELECT 1 FROM public.user_profiles u WHERE u.id=auth.uid() AND u.role::text='ligue' AND u.is_active IS TRUE AND u.is_independent_organizer IS NOT TRUE AND u.ligue_id::text=c.ligue_id::text) THEN RAISE EXCEPTION 'League authority denied' USING ERRCODE='42501'; END IF;
 ELSIF NOT public.phase393a_license_federal_actor(c.federation_id) THEN RAISE EXCEPTION 'Federal authority denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.athletes a JOIN public.clubs b ON b.id=a.club_id JOIN public.ligues l ON l.id=b.ligue_id JOIN public.federations f ON f.id=l.federation_id WHERE a.id=c.athlete_id AND b.id=c.club_id AND l.id=c.ligue_id AND f.id=c.federation_id AND a.license_no IS NOT DISTINCT FROM c.observed_number AND b.status::text='actif' AND l.status::text='actif' AND f.is_active IS TRUE) THEN RAISE EXCEPTION 'Correction context changed' USING ERRCODE='23514'; END IF;
 NEW.decided_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.phase393a_license_correction_decision_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER phase393a_correction_decision_guard BEFORE INSERT ON public.phase393a_license_correction_decisions FOR EACH ROW EXECUTE FUNCTION public.phase393a_license_correction_decision_guard();
COMMIT;
