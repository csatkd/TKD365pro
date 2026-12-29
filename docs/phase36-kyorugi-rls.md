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

Le helper `public.is_federation_staff()` ne vérifie pas explicitement `user_profiles.is_active`. Le helper `public.is_staff_user()` vérifie au contraire `is_active = true` et reconnaît les rôles federation/ligue ainsi que les drapeaux super-admin/admin. La migration choisit ce dernier helper pour les opérations staff.

## Usages applicatifs examinés

- `kyorugi/page.tsx` : SELECT des inscriptions, INSERT d'une inscription et UPDATE du statut.
- `kyorugi-match-registration/page.tsx` et `kyorugi-multi-registration/page.tsx` : INSERT en lot et SELECT des inscriptions de la compétition.
- `kyorugi-registration-hub/page.tsx` : écran protégé par `useStaffGuard(['federation','ligue'])`, SELECT et UPDATE des décisions de revue (statut, motif, notes, reviewer et date).
- `kyorugi-bracket/page.tsx` et `kyorugi-pairings/page.tsx` : lecture des inscriptions approuvées pour les tableaux et appariements. La Phase 36 ajoute `useStaffGuard(['federation','ligue'])` à ces deux écrans ; les comptes non staff sont redirigés avant d'afficher les données ou les outils de génération/modification.
- Aucun appel applicatif `DELETE` sur cette table n'a été trouvé dans la recherche ciblée.

## Politique cible proposée

| Opération | Autorisation |
|---|---|
| SELECT | Déposant (`submitted_by = auth.uid()`) ou staff actif (`is_staff_user()`) |
| INSERT | Déposant lui-même ou staff actif |
| UPDATE | Staff actif uniquement |
| DELETE | Aucun accès client authentifié |

La migration supprime les politiques historiques et les remplace par trois règles explicites. Elle révoque aussi l'INSERT global de `anon` et `authenticated`, puis accorde à `authenticated` l'INSERT uniquement sur les colonnes nécessaires au dépôt (identité de soumission, données sportives et coordonnées de contact). Les colonnes de paiement, de décision, de revue et de présence ne sont pas insérables par le client. Les mises à jour restent soumises au privilège UPDATE existant et à la policy staff-only.

## Limites et points à traiter séparément

1. Les payloads d'inscription n'envoient plus les champs de paiement ni les statuts de workflow. Les formulaires affichent désormais que la confirmation du paiement est réservée au staff. Les champs financiers restent consultables par les parcours autorisés et modifiables par le staff ; leur rapprochement avec un prestataire de paiement reste hors périmètre.
2. Les pages `kyorugi-bracket` et `kyorugi-pairings` lisent les inscriptions approuvées sans garde staff visible dans ces fichiers. Avec la lecture limitée au déposant/staff, les comptes non staff ne verront plus les inscriptions d'autres déposants. Vérifier le parcours produit et, si nécessaire, créer une vue minimale dédiée aux tableaux plutôt que rétablir une lecture globale de la table contenant des données personnelles.
3. `is_staff_user()` autorise aussi les profils actifs avec `is_admin` ou `is_super_admin`. Confirmer que ce périmètre correspond à la gouvernance attendue.
4. Les tests synthétiques vérifient la logique de politiques dans un PostgreSQL jetable ; ils ne remplacent pas une recette sur un environnement de préproduction avec comptes/relations réels.

## Vérifications

- Fixture Phase 36 ajoutée au runner PostgreSQL isolé ; elle vérifie aussi que les colonnes sensibles ne sont pas insérables et que les valeurs par défaut restent sûres.
- Le run #223 (`52589774441`) a validé avec succès les tests Node et le contrat PostgreSQL isolé ; la recette complète était encore en cours au dernier relevé.
- Après les ajustements d'interface, le run #224 (`52589921497`) a été déclenché ; sa conclusion doit être vérifiée avant approbation.
- Tests ciblés : lecture own/staff, insertion own, refus insertion cross-owner pour non-staff, mise à jour staff uniquement, suppression refusée et staff inactif refusé.
- À la date de préparation, les jobs de la PR #38 « Contrat RLS » et « Régression synthétique » sont réussis ; la recette complète avait terminé ses étapes de test avec succès, son job n'avait pas encore affiché une conclusion finale.
- Les deux pages de tableaux sont protégées côté interface par `useStaffGuard(['federation','ligue'])`; la RLS reste la barrière d'autorisation des données.
- Migration non exécutée sur TKD365 ; PR en brouillon en attente de CI et de revue.
