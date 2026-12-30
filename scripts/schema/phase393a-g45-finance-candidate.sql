-- G45: reviewed local candidate only; not a production migration.
ALTER TABLE public.club_transactions ADD COLUMN reversal_of uuid UNIQUE REFERENCES public.club_transactions(id) ON DELETE RESTRICT,
 ADD COLUMN correction_reason text CHECK (correction_reason IS NULL OR length(btrim(correction_reason)) BETWEEN 3 AND 500);
ALTER TABLE public.club_budgets ADD COLUMN archived_at timestamptz, ADD COLUMN archive_reason text;
CREATE TABLE public.phase393a_g45_finance_periods (
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 year integer NOT NULL CHECK(year BETWEEN 2000 AND 2100), month integer NOT NULL CHECK(month BETWEEN 1 AND 12),
 closed_by uuid NOT NULL, closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 confirmed_count integer NOT NULL, income numeric NOT NULL, expense numeric NOT NULL,
 PRIMARY KEY(club_id,year,month)
);
CREATE TABLE public.phase393a_g45_finance_journal (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE RESTRICT,
 entity text NOT NULL CHECK(entity IN('club_transactions','club_budgets','phase393a_g45_finance_periods')),
 row_id text NOT NULL, action text NOT NULL CHECK(action IN('INSERT','UPDATE')),
 actor_id uuid NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp(),
 before_sha256 text, after_sha256 text NOT NULL,
 CHECK(before_sha256 IS NULL OR before_sha256 ~ '^[0-9a-f]{64}$'), CHECK(after_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE public.phase393a_g45_finance_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phase393a_g45_finance_journal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phase393a_g45_finance_periods,public.phase393a_g45_finance_journal FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION tkd23_private.g45_finance_write(p_club uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT tkd23_private.g44_finance_scope(p_club) AND EXISTS(
 SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.role::text='club' AND p.club_id::text=p_club::text);
$$;
REVOKE ALL ON FUNCTION tkd23_private.g45_finance_write(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION tkd23_private.g45_finance_write(uuid) TO authenticated;

CREATE FUNCTION tkd23_private.g45_finance_lock(p_club uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path='' AS $$
 SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tkd365:g45:finance:'||p_club::text,0));
$$;
CREATE FUNCTION tkd23_private.g45_finance_open(p_club uuid,p_year int,p_month int) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2100 OR p_month IS NULL OR p_month NOT BETWEEN 1 AND 12 THEN
  RAISE EXCEPTION 'Invalid accounting period' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM public.phase393a_g45_finance_periods p WHERE p.club_id=p_club AND p.year=p_year AND p.month=p_month) THEN
  RAISE EXCEPTION 'Accounting period is closed' USING ERRCODE='55000';
 END IF;
END $$;
CREATE FUNCTION tkd23_private.g45_finance_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Financial record cannot be deleted' USING ERRCODE='55000'; END IF;
 IF NOT tkd23_private.g45_finance_write(NEW.club_id) OR auth.uid() IS NULL THEN
  RAISE EXCEPTION 'Finance scope denied' USING ERRCODE='42501';
 END IF;
 PERFORM tkd23_private.g45_finance_lock(NEW.club_id);
 PERFORM tkd23_private.g45_finance_open(NEW.club_id,NEW.year,NEW.month);
 IF TG_OP='UPDATE' THEN
  IF NEW.club_id IS DISTINCT FROM OLD.club_id OR NEW.id IS DISTINCT FROM OLD.id OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
   RAISE EXCEPTION 'Financial identity immutable' USING ERRCODE='55000';
  END IF;
  PERFORM tkd23_private.g45_finance_open(OLD.club_id,OLD.year,OLD.month);
  IF TG_TABLE_NAME='club_transactions' THEN
   IF OLD.status::text<>'en_attente' OR NEW.status::text<>'annule' OR
    (to_jsonb(NEW)-ARRAY['status','correction_reason','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','correction_reason','updated_at']) THEN
    RAISE EXCEPTION 'Posted financial record immutable' USING ERRCODE='55000';
   END IF;
  ELSIF OLD.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Archived budget immutable' USING ERRCODE='55000';
  END IF;
  NEW.updated_at:=clock_timestamp();
 END IF;
 IF TG_OP='INSERT' AND NEW.created_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Creator mismatch' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME='club_transactions' THEN
  IF NEW.year<>extract(year FROM NEW.transaction_date)::int OR NEW.month<>extract(month FROM NEW.transaction_date)::int OR
   NEW.amount<>trunc(NEW.amount) OR NEW.amount=0 OR (NEW.reversal_of IS NULL AND NEW.amount<0) OR (NEW.reversal_of IS NOT NULL AND NEW.amount>0)
   OR (TG_OP='INSERT' AND NOT tkd23_private.g44_finance_member(NEW.club_id,NEW.member_id)) THEN RAISE EXCEPTION 'Invalid financial record' USING ERRCODE='22023'; END IF;
 ELSE
  IF NEW.allocated_amount<=0 OR NEW.allocated_amount<>trunc(NEW.allocated_amount) THEN RAISE EXCEPTION 'Invalid budget' USING ERRCODE='22023'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION tkd23_private.g45_finance_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE before_hash text; after_hash text; entity_id text;
BEGIN
 IF TG_OP='UPDATE' THEN before_hash:=encode(sha256(convert_to(to_jsonb(OLD)::text,'UTF8')),'hex'); END IF;
 after_hash:=encode(sha256(convert_to(to_jsonb(NEW)::text,'UTF8')),'hex');
 IF TG_TABLE_NAME='phase393a_g45_finance_periods' THEN entity_id:=NEW.year::text||'-'||NEW.month::text;
 ELSE entity_id:=NEW.id::text; END IF;
 INSERT INTO public.phase393a_g45_finance_journal(club_id,entity,row_id,action,actor_id,before_sha256,after_sha256)
 VALUES(NEW.club_id,TG_TABLE_NAME,entity_id,TG_OP,auth.uid(),before_hash,after_hash);
 RETURN NEW;
END $$;
CREATE FUNCTION tkd23_private.g45_finance_no_change() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'Append-only financial evidence' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION tkd23_private.g45_finance_lock(uuid),tkd23_private.g45_finance_open(uuid,int,int),tkd23_private.g45_finance_guard(),tkd23_private.g45_finance_audit(),tkd23_private.g45_finance_no_change() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER g45_transaction_guard BEFORE INSERT OR UPDATE OR DELETE ON public.club_transactions FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_finance_guard();
CREATE TRIGGER g45_budget_guard BEFORE INSERT OR UPDATE OR DELETE ON public.club_budgets FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_finance_guard();
CREATE TRIGGER g45_transaction_audit AFTER INSERT OR UPDATE ON public.club_transactions FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_finance_audit();
CREATE TRIGGER g45_budget_audit AFTER INSERT OR UPDATE ON public.club_budgets FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_finance_audit();
CREATE TRIGGER g45_period_audit AFTER INSERT ON public.phase393a_g45_finance_periods FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_finance_audit();
CREATE TRIGGER g45_period_immutable BEFORE UPDATE OR DELETE ON public.phase393a_g45_finance_periods FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_finance_no_change();
CREATE TRIGGER g45_journal_immutable BEFORE UPDATE OR DELETE ON public.phase393a_g45_finance_journal FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_finance_no_change();
-- Direct transaction writes are replaced by explicitly scoped, replay-safe RPCs.
REVOKE ALL ON public.club_transactions FROM authenticated;
REVOKE INSERT(id,club_id,year,month,transaction_date,type,category,label,amount,status,member_id,reference,notes,created_by),UPDATE(year,month,transaction_date,type,category,label,amount,status,member_id,reference,notes) ON public.club_transactions FROM authenticated;
-- An historic entry belongs to the posting club even after the member moves.
-- The entry contains no current member profile; the membership was validated on insertion.
DROP POLICY g44_transaction_read ON public.club_transactions;
CREATE POLICY g45_transaction_read ON public.club_transactions FOR SELECT TO authenticated USING(tkd23_private.g44_finance_scope(club_id));
GRANT SELECT ON public.club_transactions TO authenticated;
REVOKE DELETE ON public.club_budgets FROM authenticated;
DROP POLICY g44_budget_add ON public.club_budgets;
DROP POLICY g44_budget_update ON public.club_budgets;
CREATE POLICY g45_budget_add ON public.club_budgets FOR INSERT TO authenticated WITH CHECK(tkd23_private.g45_finance_write(club_id) AND created_by=auth.uid());
CREATE POLICY g45_budget_update ON public.club_budgets FOR UPDATE TO authenticated USING(tkd23_private.g45_finance_write(club_id) AND archived_at IS NULL) WITH CHECK(tkd23_private.g45_finance_write(club_id) AND archived_at IS NULL);

CREATE FUNCTION public.g45_finance_clubs() RETURNS TABLE(club_id uuid,club_name text,can_write boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT c.id,c.name::text,tkd23_private.g45_finance_write(c.id) FROM public.clubs c
 WHERE tkd23_private.g44_finance_scope(c.id) ORDER BY c.name,c.id;
$$;
CREATE FUNCTION public.g45_finance_book(p_id uuid,p_club uuid,p_date date,p_type text,p_category text,p_label text,p_amount numeric,p_status text,p_reference text,p_notes text,p_member uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.club_transactions%ROWTYPE;
BEGIN
 IF NOT tkd23_private.g45_finance_write(p_club) OR NOT tkd23_private.g44_finance_member(p_club,p_member) THEN RAISE EXCEPTION 'Finance scope denied' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_date IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount<>trunc(p_amount) OR p_amount>9999999999 OR
  p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 1 AND 250 OR length(coalesce(p_notes,''))>2000 OR length(coalesce(p_reference,''))>250
  OR p_status IS NULL OR p_status NOT IN('confirme','en_attente','annule') OR p_type IS NULL OR p_category IS NULL THEN RAISE EXCEPTION 'Invalid transaction' USING ERRCODE='22023'; END IF;
 PERFORM tkd23_private.g45_finance_lock(p_club);
 SELECT * INTO t FROM public.club_transactions WHERE id=p_id;
 IF FOUND THEN
  IF t.club_id=p_club AND t.created_by=auth.uid() AND t.reversal_of IS NULL AND
   (t.transaction_date,t.type::text,t.category::text,t.label,t.amount,t.status::text,t.reference,t.notes,t.member_id)
     IS NOT DISTINCT FROM (p_date,p_type,p_category,btrim(p_label),p_amount,p_status,p_reference,p_notes,p_member) THEN RETURN t.id; END IF;
  RAISE EXCEPTION 'Operation identifier conflict' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.club_transactions(id,club_id,year,month,transaction_date,type,category,label,amount,status,reference,notes,member_id,created_by)
 VALUES(p_id,p_club,extract(year FROM p_date)::int,extract(month FROM p_date)::int,p_date,p_type::public.club_transaction_type,p_category::public.club_budget_category,btrim(p_label),p_amount,p_status::public.club_transaction_status,p_reference,p_notes,p_member,auth.uid());
 RETURN p_id;
END $$;
CREATE FUNCTION public.g45_finance_reverse(p_club uuid,p_id uuid,p_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.club_transactions%ROWTYPE; result_id uuid; today date:=(clock_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
 IF NOT tkd23_private.g45_finance_write(p_club) THEN RAISE EXCEPTION 'Finance scope denied' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Correction reason required' USING ERRCODE='22023'; END IF;
 PERFORM tkd23_private.g45_finance_lock(p_club);
 SELECT * INTO t FROM public.club_transactions WHERE id=p_id AND club_id=p_club;
 IF NOT FOUND OR t.reversal_of IS NOT NULL THEN RAISE EXCEPTION 'Record unavailable' USING ERRCODE='42501'; END IF;
 IF t.status::text='annule' THEN
  IF t.correction_reason IS NOT DISTINCT FROM btrim(p_reason) THEN RETURN t.id; END IF;
  RAISE EXCEPTION 'Record already cancelled' USING ERRCODE='55000';
 END IF;
 SELECT id INTO result_id FROM public.club_transactions WHERE reversal_of=t.id AND club_id=p_club;
 IF FOUND THEN
  IF EXISTS(SELECT 1 FROM public.club_transactions WHERE id=result_id AND correction_reason=btrim(p_reason)) THEN RETURN result_id; END IF;
  RAISE EXCEPTION 'Record already reversed' USING ERRCODE='55000';
 END IF;
 IF t.status::text='en_attente' THEN
  UPDATE public.club_transactions SET status='annule',correction_reason=btrim(p_reason) WHERE id=t.id; RETURN t.id;
 END IF;
 -- Do not copy personal member IDs/notes to the correction; preserve links by reversal_of.
 INSERT INTO public.club_transactions(club_id,year,month,transaction_date,type,category,label,amount,status,created_by,reversal_of,correction_reason)
 VALUES(p_club,extract(year FROM today)::int,extract(month FROM today)::int,today,t.type,t.category,'Contre-écriture',-t.amount,'confirme',auth.uid(),t.id,btrim(p_reason))
 RETURNING id INTO result_id;
 RETURN result_id;
END $$;
CREATE FUNCTION public.g45_finance_archive_budget(p_club uuid,p_id uuid,p_reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.club_budgets%ROWTYPE;
BEGIN
 IF NOT tkd23_private.g45_finance_write(p_club) THEN RAISE EXCEPTION 'Finance scope denied' USING ERRCODE='42501'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Archive reason required' USING ERRCODE='22023'; END IF;
 PERFORM tkd23_private.g45_finance_lock(p_club);
 SELECT * INTO b FROM public.club_budgets WHERE id=p_id AND club_id=p_club;
 IF NOT FOUND THEN RAISE EXCEPTION 'Record unavailable' USING ERRCODE='42501'; END IF;
 IF b.archived_at IS NOT NULL THEN
  IF b.archive_reason=btrim(p_reason) THEN RETURN b.id; END IF;
  RAISE EXCEPTION 'Budget already archived' USING ERRCODE='55000';
 END IF;
 UPDATE public.club_budgets SET archived_at=clock_timestamp(),archive_reason=btrim(p_reason) WHERE id=b.id; RETURN b.id;
END $$;
CREATE FUNCTION public.g45_finance_periods(p_club uuid,p_year integer) RETURNS TABLE(month integer,closed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p.month,p.closed_at FROM public.phase393a_g45_finance_periods p WHERE p.club_id=p_club AND p.year=p_year AND tkd23_private.g44_finance_scope(p_club) ORDER BY p.month;
$$;
CREATE FUNCTION public.g45_finance_close(p_club uuid,p_year integer,p_month integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT tkd23_private.g45_finance_write(p_club) THEN RAISE EXCEPTION 'Finance scope denied' USING ERRCODE='42501'; END IF;
 IF p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2100 OR p_month IS NULL OR p_month NOT BETWEEN 1 AND 12 THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023'; END IF;
 IF make_date(p_year,p_month,1)+interval '1 month'>CURRENT_DATE THEN RAISE EXCEPTION 'Period has not ended' USING ERRCODE='55000'; END IF;
 PERFORM tkd23_private.g45_finance_lock(p_club);
 IF EXISTS(SELECT 1 FROM public.phase393a_g45_finance_periods WHERE club_id=p_club AND year=p_year AND month=p_month) THEN RETURN true; END IF;
 IF EXISTS(SELECT 1 FROM public.club_transactions WHERE club_id=p_club AND year=p_year AND month=p_month AND status='en_attente') THEN RAISE EXCEPTION 'Pending transactions' USING ERRCODE='55000'; END IF;
 INSERT INTO public.phase393a_g45_finance_periods(club_id,year,month,closed_by,confirmed_count,income,expense)
 SELECT p_club,p_year,p_month,auth.uid(),count(*)::int,coalesce(sum(amount) FILTER(WHERE type IN('cotisation','budget_alloue','revenu','subvention')),0),coalesce(sum(amount) FILTER(WHERE type IN('depense','remboursement')),0)
 FROM public.club_transactions WHERE club_id=p_club AND year=p_year AND month=p_month AND status='confirme';
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.g45_finance_clubs(),public.g45_finance_book(uuid,uuid,date,text,text,text,numeric,text,text,text,uuid),public.g45_finance_reverse(uuid,uuid,text),public.g45_finance_archive_budget(uuid,uuid,text),public.g45_finance_periods(uuid,integer),public.g45_finance_close(uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.g45_finance_clubs(),public.g45_finance_book(uuid,uuid,date,text,text,text,numeric,text,text,text,uuid),public.g45_finance_reverse(uuid,uuid,text),public.g45_finance_archive_budget(uuid,uuid,text),public.g45_finance_periods(uuid,integer),public.g45_finance_close(uuid,integer,integer) TO authenticated;
