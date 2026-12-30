-- Local-only proposed authorization, not a production migration. The historical
-- unrestricted policies are deliberately not loaded. Scope is derived from the
-- active database profile and the authoritative territorial chain.
CREATE FUNCTION tkd23_private.g44_finance_scope(p_club uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.user_profiles p
  JOIN public.clubs c ON c.id=p_club
  LEFT JOIN public.ligues l ON l.id=c.ligue_id
  WHERE p.id=auth.uid() AND p.is_active IS TRUE AND p.is_independent_organizer IS NOT TRUE
   AND ((p.role::text='club' AND p.club_id::text=c.id::text)
     OR (p.role::text='ligue' AND p.ligue_id::text=c.ligue_id::text)
     OR (p.role::text='federation' AND EXISTS(
       SELECT 1 FROM public.phase393a_federal_authority a
       WHERE a.actor_id=p.id AND a.federation_id=l.federation_id)))
 );
$$;
CREATE FUNCTION tkd23_private.g44_finance_member(p_club uuid,p_member uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT tkd23_private.g44_finance_scope(p_club) AND
 (p_member IS NULL OR EXISTS(SELECT 1 FROM public.club_members m WHERE m.id=p_member AND m.club_id=p_club));
$$;
REVOKE ALL ON FUNCTION tkd23_private.g44_finance_scope(uuid),tkd23_private.g44_finance_member(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION tkd23_private.g44_finance_scope(uuid),tkd23_private.g44_finance_member(uuid,uuid) TO authenticated;

CREATE POLICY g44_budget_read ON public.club_budgets FOR SELECT TO authenticated USING(tkd23_private.g44_finance_scope(club_id));
CREATE POLICY g44_budget_add ON public.club_budgets FOR INSERT TO authenticated WITH CHECK(tkd23_private.g44_finance_scope(club_id) AND created_by=auth.uid());
CREATE POLICY g44_budget_update ON public.club_budgets FOR UPDATE TO authenticated USING(tkd23_private.g44_finance_scope(club_id)) WITH CHECK(tkd23_private.g44_finance_scope(club_id));
CREATE POLICY g44_budget_delete ON public.club_budgets FOR DELETE TO authenticated USING(tkd23_private.g44_finance_scope(club_id));

CREATE POLICY g44_transaction_read ON public.club_transactions FOR SELECT TO authenticated USING(tkd23_private.g44_finance_member(club_id,member_id));
CREATE POLICY g44_transaction_add ON public.club_transactions FOR INSERT TO authenticated WITH CHECK(tkd23_private.g44_finance_member(club_id,member_id) AND created_by=auth.uid());
CREATE POLICY g44_transaction_update ON public.club_transactions FOR UPDATE TO authenticated USING(tkd23_private.g44_finance_member(club_id,member_id)) WITH CHECK(tkd23_private.g44_finance_member(club_id,member_id));
CREATE POLICY g44_transaction_delete ON public.club_transactions FOR DELETE TO authenticated USING(tkd23_private.g44_finance_member(club_id,member_id));

-- The identity, owner, creation metadata and club cannot be moved through UPDATE.
GRANT SELECT,DELETE ON public.club_budgets,public.club_transactions TO authenticated;
GRANT INSERT(id,club_id,year,month,category,label,allocated_amount,notes,created_by) ON public.club_budgets TO authenticated;
GRANT UPDATE(year,month,category,label,allocated_amount,notes) ON public.club_budgets TO authenticated;
GRANT INSERT(id,club_id,year,month,transaction_date,type,category,label,amount,status,member_id,reference,notes,created_by) ON public.club_transactions TO authenticated;
GRANT UPDATE(year,month,transaction_date,type,category,label,amount,status,member_id,reference,notes) ON public.club_transactions TO authenticated;
