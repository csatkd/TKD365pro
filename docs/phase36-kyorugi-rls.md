# Phase 36 — RLS des inscriptions Kyorugi

## Périmètre et environnement

- Table contrôlée : `public.kyorugi_registrations`.
- Environnement inspecté en lecture seule : projet Supabase `TKD365` (`qywzetccwmneankasxgs`).
- Cette phase prépare une migration et un contrat de test isolé. **Aucun SQL de cette phase n'a été exécuté sur TKD365.**
- Branche : `security/phase36-kyorugi-rls-20261229`, empilée sur la branche de la PR #38 (Phase 35).

## Constat réel

La table avait les politiques permissives suivantes :

- `auth_write_kyorugi_reg` : `FOR ALL TO authenticated USING (true) WITH CHECK (true)`.
- `auth_read_kyorugi_reg` : `FOR SELECT TO authenticated USING (true)`.

Autres politiques observées : lecture du déposant, lecture staff, insertion du déposant, insertion propriétaire-ou-staff et mise à jour staff. La combinaison permissive permettait à la règle `FOR ALL` de neutraliser les restrictions attendues.

Le helper `public.is_federation_staff()` ne vérifie pas explicitement `user_profiles.is_active`. `public.is_staff_user()` vérifie `is_active = true`, mais son périmètre global inclut aussi `is_admin`. La Phase 36 n'utilise donc plus ce helper pour les inscriptions Kyorugi : elle définit `private.is_kyorugi_staff()`, qui n'autorise que les profils actifs Federation/Ligue ou Super-admin. Le helper dédié est `SECURITY DEFINER`, situé dans le schéma non exposé `private`, avec `search_path=''`, références qualifiées, et EXECUTE accordé uniquement à `authenticated`.

## Usages applicatifs examinés

- `kyorugi/page.tsx` : SELECT des inscriptions, INSERT d'une inscription et UPDATE du statut.
- `kyorugi-match-registration/page.tsx` et `kyorugi-multi-registration/page.tsx` : INSERT en lot et SELECT des inscriptions de la compétition.
- `kyorugi-registration-hub/page.tsx` : écran protégé par `useStaffGuard(['federation','ligue'])`, SELECT et UPDATE des décisions de revue (statut, motif, notes, reviewer et date).
- `kyorugi-bracket/page.tsx` et `kyorugi-pairings/page.tsx` : lecture des inscriptions approuvées pour les tableaux et appariements. Les deux écrans attendent la fin de `useStaffGuard(['federation','ligue'])`, puis n'affichent rien si `isAuthorized=false`. Le hook autorise aussi `isSuperAdmin`; les autres comptes sont redirigés avant l'affichage des données ou des outils.
- Le périmètre RLS Kyorugi et le garde d'interface sont alignés : Federation, Ligue et Super-admin actifs uniquement. Le drapeau `is_admin` seul n'accorde aucun privilège transversal Kyorugi.
- Aucun appel applicatif `DELETE` sur cette table n'a été trouvé dans la recherche ciblée.

## Politique cible proposée

| Opération | Autorisation |
|---|---|
| SELECT | Déposant (`submitted_by = auth.uid()`) ou staff Kyorugi actif (Federation/Ligue/Super-admin) |
| INSERT | Déposant lui-même ou staff Kyorugi actif |
| UPDATE | Staff Kyorugi actif uniquement |
| DELETE | Aucun accès client authentifié |

La migration supprime les politiques historiques et les remplace par trois règles explicites. Elle révoque aussi l'INSERT global de `anon` et `authenticated`, puis accorde à `authenticated` l'INSERT uniquement sur les colonnes réellement utilisées par les formulaires. `club_id` et `athlete_id` sont exclus : aucun des trois payloads ne les envoie. `athlete_email` reste autorisé car les deux formulaires multi-inscriptions l'envoient. Les colonnes de paiement, de décision, de revue et de présence ne sont pas insérables par le client. Les mises à jour restent soumises au privilège UPDATE existant et à la policy staff-only.

## Limites et points à traiter séparément

1. Les payloads d'inscription n'envoient plus les champs de paiement ni les statuts de workflow. Les formulaires affichent désormais que la confirmation du paiement est réservée au staff. Les champs financiers restent consultables par les parcours autorisés et modifiables par le staff ; leur rapprochement avec un prestataire de paiement reste hors périmètre.
2. Les pages de tableaux sont désormais gardées côté interface ; un non-staff ne peut pas y afficher les inscriptions ou les outils. Si un affichage public est nécessaire, créer une vue/API minimale dédiée aux tableaux plutôt que rétablir une lecture globale de la table contenant des données personnelles.
3. `is_staff_user()` autorise les profils actifs avec `is_admin` ou `is_super_admin`, tandis que `useStaffGuard(['federation','ligue'])` autorise les rôles federation/ligue et `isSuperAdmin`. Un profil `is_admin` seul est donc autorisé par RLS mais bloqué dans les écrans de tableaux. La gouvernance doit choisir le périmètre voulu ; ne pas élargir le hook global sans revue de ses autres usages.
4. Les tests synthétiques vérifient la logique de politiques dans un PostgreSQL jetable ; ils ne remplacent pas une recette sur un environnement de préproduction avec comptes/relations réels.

## Revue finale de sécurité — 29 décembre 2026

- [x] Comparaison du schéma réel TKD365 avec les trois payloads d'INSERT.
- [x] `competition_id`, `club_name`, `athlete_name` et `registrant_type` sont autorisés ; les champs requis non envoyés par certains formulaires ont des valeurs par défaut vérifiées.
- [x] `athlete_email` autorisé car présent dans les deux formulaires multi-inscriptions.
- [x] `club_id` et `athlete_id` exclus du droit INSERT car absents des payloads ; ils pourraient sinon être forgés via un appel direct à l'API.
- [x] Paiement, workflow, revue et présence exclus du droit INSERT ; valeurs par défaut réelles : `payment_status='en_attente'`, `registration_status='pending'`.
- [x] Les écrans bracket/pairings attendent le garde et retournent `null` si non autorisés.
- [x] Décision de gouvernance : `is_admin` seul n'accorde aucun accès staff Kyorugi ; seuls Federation, Ligue et Super-admin actifs sont autorisés.
- [ ] Recette de préproduction avec profils federation, ligue, admin, super-admin, athlète, coach et compte suspendu.
- [x] Décision de gouvernance : tableaux staff-only ; aucune vue publique n'est créée.

## Vérifications

- Fixture Phase 36 ajoutée au runner PostgreSQL isolé ; elle vérifie aussi que les colonnes sensibles ne sont pas insérables et que les valeurs par défaut restent sûres.
- Le run #225 (`52590012068`) est terminé avec succès : contrat PostgreSQL isolé, tests Node et recette automatisée complète ; TypeScript intégral, compilations Vite/API et 17 tests navigateur ont réussi.
- La PR #39 applique la décision de gouvernance : helper RLS dédié sans `is_admin`, garde UI aligné, onglet de gestion masqué aux non-staff et fixture couvrant le refus des admins seuls. Nouvelle CI requise avant approbation.
- Tests ciblés : lecture own/staff, insertion own, refus insertion cross-owner pour non-staff, mise à jour staff uniquement, suppression refusée et staff inactif refusé.
- À la date de préparation, les jobs de la PR #38 « Contrat RLS » et « Régression synthétique » sont réussis ; la recette complète avait terminé ses étapes de test avec succès, son job n'avait pas encore affiché une conclusion finale.
- Les pages bracket/pairings et le hub de gestion sont protégés par `useStaffGuard(['federation','ligue'])`, qui autorise également les Super-admins actifs ; la RLS applique le même périmètre via `private.is_kyorugi_staff()`.
- La page générale `kyorugi/page.tsx` masque désormais « Gérer les inscriptions » aux comptes autres que Federation, Ligue et Super-admin actifs ; le gestionnaire de statut vérifie aussi cette autorisation avant mutation.
- Migration non exécutée sur TKD365 ; PR en brouillon, en attente d'arbitrage de gouvernance et de nouvelle CI.
