-- Recette de politiques CANDIDATES en lecture seule sur la fixture 19.
-- Ni migration Supabase, ni politique fonctionnelle définitive.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'tkd365_phase18_fixture'
    OR current_user <> 'fixture_admin'
    OR current_setting('tkd365.phase19_fixture',true) IS DISTINCT FROM 'local-disposable'
    OR inet_server_addr() IS NOT NULL
    OR (SELECT count(*) FROM pg_tables WHERE schemaname='public') <> 45
    OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public')
    OR EXISTS(SELECT 1 FROM auth.users)
  THEN RAISE EXCEPTION 'phase19 access requires empty isolated business fixture'; END IF;
END;
$guard$;

-- Auth.uid() est un substitut de test. Le cluster n'a que des rôles NOLOGIN
-- et l'administrateur simule une identité authentifiée. Pas de jeton réel.
CREATE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog
AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
REVOKE ALL ON FUNCTION auth.uid() FROM PUBLIC, anon, service_role;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;

-- 1. Identité en lecture minimale : aucune modification de profil ou de rôle.
GRANT SELECT(id,role,club_id,is_active,account_locked,is_independent_organizer) ON public.user_profiles TO authenticated;
CREATE POLICY fixture19_self_active_profile ON public.user_profiles FOR SELECT TO authenticated
USING (id=auth.uid() AND is_active IS TRUE AND account_locked IS FALSE AND is_independent_organizer IS FALSE);

-- 2. Relations d'athlètes : uniquement identifiants, pas de noms ni documents.
GRANT SELECT(id,club_id,user_id) ON public.athletes TO authenticated;
CREATE POLICY fixture19_athlete_scope ON public.athletes FOR SELECT TO authenticated
USING (EXISTS(SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND
 ((p.role='club' AND athletes.club_id IS NOT NULL AND p.club_id=athletes.club_id::text)
 OR (p.role='athlete' AND athletes.user_id=p.id AND athletes.club_id IS NOT NULL AND p.club_id=athletes.club_id::text))));

-- 3. Inscriptions : uniquement un rattachement UUID vérifié, jamais le nom.
GRANT SELECT(id,event_id,user_id,club_id,club_link_verified_at,club_link_verified_by,registration_status)
 ON public.event_registrations TO authenticated;
CREATE POLICY fixture19_event_registration_scope ON public.event_registrations FOR SELECT TO authenticated
USING (club_id IS NOT NULL AND club_link_verified_at IS NOT NULL AND club_link_verified_by IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid()
  AND p.club_id=event_registrations.club_id::text
  AND (p.role='club' OR (p.role='athlete' AND event_registrations.user_id=p.id))));
GRANT SELECT(id,user_id,club_id,club_link_verified_at,club_link_verified_by,registration_status)
 ON public.public_registrations TO authenticated;
CREATE POLICY fixture19_public_registration_scope ON public.public_registrations FOR SELECT TO authenticated
USING (club_id IS NOT NULL AND club_link_verified_at IS NOT NULL AND club_link_verified_by IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid()
  AND p.club_id=public_registrations.club_id::text
  AND (p.role='club' OR (p.role='athlete' AND public_registrations.user_id=p.id))));

-- 4. Paiements : montant et état seulement, exclusion des coordonnées, reçus,
-- références bancaires et données Mobile Money. Le lien athlète doit corroborer
-- le club explicite; absence ou conflit d'identifiants = refus.
GRANT SELECT(id,event_id,athlete_id,user_id,club_id,fee_type,amount_due,amount_paid,payment_status)
 ON public.participation_fees TO authenticated;
CREATE POLICY fixture19_fee_scope ON public.participation_fees FOR SELECT TO authenticated
USING (club_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid()
 AND p.club_id=participation_fees.club_id::text
 AND (
  (p.role='club' AND
    (participation_fees.athlete_id IS NULL OR EXISTS(SELECT 1 FROM public.athletes a
      WHERE a.id=participation_fees.athlete_id AND a.club_id=participation_fees.club_id)))
  OR (p.role='athlete' AND participation_fees.user_id=p.id AND EXISTS(SELECT 1 FROM public.athletes a
      WHERE a.id=participation_fees.athlete_id AND a.user_id=p.id AND a.club_id=participation_fees.club_id))
 )));

-- 5. Poomsae : le juge actif ne voit que ses affectations et les identifiants
-- des matches de son exact couple (compétition,tatami). Aucune note de juge,
-- photo, nom, résultat non publié ou écriture directe.
GRANT SELECT(id,competition_id,tatami_label,judge_id,judge_number,panel_size)
 ON public.poomsae_judge_assignments TO authenticated;
CREATE POLICY fixture19_poomsae_own_assignment ON public.poomsae_judge_assignments FOR SELECT TO authenticated
USING (judge_id=auth.uid() AND EXISTS(SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.role='arbitre'));
GRANT SELECT(id,competition_id,tatami,round_number,status,athlete1_registration_id,athlete2_registration_id)
 ON public.poomsae_match_pairings TO authenticated;
CREATE POLICY fixture19_poomsae_assigned_pairing ON public.poomsae_match_pairings FOR SELECT TO authenticated
USING (EXISTS(SELECT 1 FROM public.poomsae_judge_assignments j
 WHERE j.judge_id=auth.uid() AND j.competition_id=poomsae_match_pairings.competition_id
 AND j.tatami_label=poomsae_match_pairings.tatami));

-- 6. Kyorugi : affectation au match exact, jamais accès à tout un tatami.
GRANT SELECT(id,pairing_id,referee_user_id) ON public.match_referee_assignments TO authenticated;
CREATE POLICY fixture19_referee_own_assignment ON public.match_referee_assignments FOR SELECT TO authenticated
USING (referee_user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.role='arbitre'));
GRANT SELECT(id,competition_id,tatami,round_number,match_number,status) ON public.kyorugi_match_pairings TO authenticated;
CREATE POLICY fixture19_kyorugi_assigned_pairing ON public.kyorugi_match_pairings FOR SELECT TO authenticated
USING (EXISTS(SELECT 1 FROM public.match_referee_assignments a
 WHERE a.referee_user_id=auth.uid() AND a.pairing_id=kyorugi_match_pairings.id));

-- Aucun GRANT d'écriture, aucun accès public, aucun accès brut aux résultats,
-- classements, flux PSS, documents financiers, passages de grades ou votes.
COMMIT;
