-- G45 isolated candidate. Own-club active members only; no public badge lookup.
CREATE FUNCTION tkd23_private.g45_badge_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT tkd23_private.g45_finance_write(NEW.club_id) THEN RAISE EXCEPTION 'Badge scope denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.club_members m WHERE m.id=NEW.member_id AND m.club_id=NEW.club_id AND (NOT NEW.is_active OR m.member_status::text='actif')) THEN
  RAISE EXCEPTION 'Member not eligible in this club' USING ERRCODE='42501'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.created_by IS DISTINCT FROM auth.uid() OR NOT NEW.is_active THEN RAISE EXCEPTION 'Invalid issue' USING ERRCODE='42501'; END IF;
  NEW.issued_at:=clock_timestamp(); NEW.revoked_at:=NULL;
 ELSIF NEW.qr_token IS DISTINCT FROM OLD.qr_token OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
  IF NEW.is_active THEN
   IF NEW.qr_token=OLD.qr_token OR NEW.created_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Renewal requires new QR' USING ERRCODE='42501'; END IF;
   NEW.issued_at:=clock_timestamp(); NEW.revoked_at:=NULL;
  ELSE
   IF NEW.qr_token IS DISTINCT FROM OLD.qr_token THEN RAISE EXCEPTION 'Revocation cannot change QR' USING ERRCODE='42501'; END IF;
   NEW.revoked_at:=clock_timestamp();
  END IF;
 ELSE
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN RAISE EXCEPTION 'Badge issuer immutable without renewal' USING ERRCODE='42501'; END IF;
  NEW.issued_at:=OLD.issued_at; NEW.revoked_at:=OLD.revoked_at;
 END IF;
 NEW.updated_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION tkd23_private.g45_badge_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER g45_badge_guard BEFORE INSERT OR UPDATE ON public.club_member_access_badges FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_badge_guard();
CREATE POLICY g45_design_read ON public.club_member_badge_designs FOR SELECT TO authenticated USING(tkd23_private.g45_finance_write(club_id));
CREATE POLICY g45_design_insert ON public.club_member_badge_designs FOR INSERT TO authenticated WITH CHECK(tkd23_private.g45_finance_write(club_id) AND updated_by=auth.uid());
CREATE POLICY g45_design_update ON public.club_member_badge_designs FOR UPDATE TO authenticated USING(tkd23_private.g45_finance_write(club_id)) WITH CHECK(tkd23_private.g45_finance_write(club_id) AND updated_by=auth.uid());
GRANT SELECT ON public.club_member_badge_designs TO authenticated;
GRANT INSERT(club_id,background_color,accent_color,header_text,footer_text,updated_by),UPDATE(club_id,background_color,accent_color,header_text,footer_text,updated_by) ON public.club_member_badge_designs TO authenticated;
CREATE POLICY g45_badge_read ON public.club_member_access_badges FOR SELECT TO authenticated USING(tkd23_private.g45_finance_write(club_id) AND tkd23_private.g44_finance_member(club_id,member_id));
CREATE POLICY g45_badge_insert ON public.club_member_access_badges FOR INSERT TO authenticated WITH CHECK(tkd23_private.g45_finance_write(club_id) AND created_by=auth.uid());
CREATE POLICY g45_badge_update ON public.club_member_access_badges FOR UPDATE TO authenticated USING(tkd23_private.g45_finance_write(club_id)) WITH CHECK(tkd23_private.g45_finance_write(club_id));
GRANT SELECT ON public.club_member_access_badges TO authenticated;
GRANT INSERT(member_id,club_id,qr_token,is_active,issued_at,revoked_at,created_by,updated_at),UPDATE(qr_token,is_active,issued_at,revoked_at,created_by,updated_at) ON public.club_member_access_badges TO authenticated;
CREATE POLICY g45_scan_read ON public.club_member_access_badge_scans FOR SELECT TO authenticated USING(tkd23_private.g45_finance_write(club_id));
GRANT SELECT ON public.club_member_access_badge_scans TO authenticated;

CREATE FUNCTION public.ap_check_club_member_access_badge(p_qr_token text,p_gate_name text DEFAULT 'Entrée du club') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c uuid; b public.club_member_access_badges%ROWTYPE; m public.club_members%ROWTYPE;
 decision text:='denied'; reason text:='Badge inconnu ou invalide pour ce club'; stamp timestamptz:=clock_timestamp(); gate text;
BEGIN
 SELECT cl.id INTO c FROM public.clubs cl WHERE tkd23_private.g45_finance_write(cl.id);
 IF c IS NULL THEN RAISE EXCEPTION 'Club actif requis' USING ERRCODE='42501'; END IF;
 gate:=coalesce(nullif(left(btrim(p_gate_name),80),''),'Entrée du club');
 IF p_qr_token ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  SELECT * INTO b FROM public.club_member_access_badges x WHERE x.club_id=c AND x.qr_token=p_qr_token::uuid FOR UPDATE;
  IF FOUND THEN
   SELECT * INTO m FROM public.club_members x WHERE x.id=b.member_id AND x.club_id=c;
   IF FOUND AND b.is_active AND m.member_status::text='actif' THEN
    decision:='granted'; reason:='Adhésion active';
    UPDATE public.club_member_access_badges SET scan_count=scan_count+1,last_scanned_at=stamp WHERE id=b.id;
   END IF;
  END IF;
 END IF;
 INSERT INTO public.club_member_access_badge_scans(club_id,badge_id,member_id,holder_name,gate_name,decision,reason,scanned_by,scanned_at)
 VALUES(c,CASE WHEN decision='granted' THEN b.id END,CASE WHEN decision='granted' THEN m.id END,
 CASE WHEN decision='granted' THEN 'Membre reconnu' ELSE 'Badge non reconnu' END,gate,decision,reason,auth.uid(),stamp);
 RETURN jsonb_build_object('decision',decision,'title',CASE WHEN decision='granted' THEN 'Accès autorisé' ELSE 'Accès refusé' END,'detail',reason,
  'holder_name',CASE WHEN decision='granted' THEN m.full_name END,'member_status',CASE WHEN decision='granted' THEN m.member_status::text END,'scanned_at',stamp);
END $$;
REVOKE ALL ON FUNCTION public.ap_check_club_member_access_badge(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ap_check_club_member_access_badge(text,text) TO authenticated;

-- Event templates are not official competition results. Authority comes from
-- the federal registry, never from JWT metadata or a client-supplied owner.
ALTER TABLE public.event_templates ADD COLUMN federation_id uuid REFERENCES public.federations(id) ON DELETE RESTRICT;
CREATE FUNCTION tkd23_private.g45_template_authority(p_federation uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_profiles p JOIN public.phase393a_federal_authority a ON a.actor_id=p.id
 WHERE p.id=auth.uid() AND p.is_active IS TRUE AND p.role::text='federation' AND p.is_independent_organizer IS NOT TRUE AND a.federation_id=p_federation);
$$;
CREATE FUNCTION tkd23_private.g45_template_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ids uuid[];
BEGIN
 SELECT array_agg(a.federation_id) INTO ids FROM public.phase393a_federal_authority a WHERE a.actor_id=auth.uid() AND tkd23_private.g45_template_authority(a.federation_id);
 IF coalesce(cardinality(ids),0)<>1 THEN RAISE EXCEPTION 'Unique federation authority required' USING ERRCODE='42501'; END IF;
 NEW.federation_id:=ids[1]; NEW.created_by:=auth.uid(); NEW.updated_at:=clock_timestamp(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION tkd23_private.g45_template_authority(uuid),tkd23_private.g45_template_insert() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION tkd23_private.g45_template_authority(uuid) TO authenticated;
CREATE TRIGGER g45_template_insert BEFORE INSERT ON public.event_templates FOR EACH ROW EXECUTE FUNCTION tkd23_private.g45_template_insert();
CREATE POLICY g45_template_read ON public.event_templates FOR SELECT TO authenticated USING(tkd23_private.g45_template_authority(federation_id));
CREATE POLICY g45_template_add ON public.event_templates FOR INSERT TO authenticated WITH CHECK(tkd23_private.g45_template_authority(federation_id) AND created_by=auth.uid());
CREATE POLICY g45_template_edit ON public.event_templates FOR UPDATE TO authenticated USING(tkd23_private.g45_template_authority(federation_id)) WITH CHECK(tkd23_private.g45_template_authority(federation_id));
CREATE POLICY g45_template_delete ON public.event_templates FOR DELETE TO authenticated USING(tkd23_private.g45_template_authority(federation_id));
GRANT SELECT,DELETE ON public.event_templates TO authenticated;
GRANT INSERT(name,discipline,description,category_count,tatami_count,is_default,registration_deadline_days,late_registration_days,weigh_in_deadline_days,config),UPDATE(name,discipline,description,category_count,tatami_count,is_default,registration_deadline_days,late_registration_days,weigh_in_deadline_days,config) ON public.event_templates TO authenticated;

-- Consumer contract (athlete-registration-portal AgeWeightTemplate.color_code: string | null).
-- No historical values, seed or authority inferred; category table remains locked.
ALTER TABLE public.kyorugi_age_weight_templates ADD COLUMN color_code text;
