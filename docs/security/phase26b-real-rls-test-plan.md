# Phase 26B — recette RLS réelle et identité JWT

## Statut

Préparation technique. Cette phase ne modifie aucune politique RLS de production et n'exécute aucune migration sur une base Supabase réelle.

Branche dédiée : `security/phase26b-real-rls-auth-20261229`, créée depuis `main`.

## Constat établi sur le dépôt

La Phase 26 initiale (`scripts/security/phase26-tenant-isolation-fixture.sql`) utilise un schéma isolé `phase26`, des fonctions d'autorisation propres à la fixture et `current_setting('phase26.actor')`. Elle ne charge donc pas les véritables politiques métier.

Le dépôt contient déjà des politiques réelles utiles à cette recette :

- `public.club_budgets` : politique `club_budgets_scoped_all`.
- `public.club_transactions` : politique `club_transactions_scoped_all`.
- `public.club_subscription_invoices` : politique `sub_invoices_scoped_all`.
- `public.club_subscription_plans` : politique `sub_plans_scoped_all`.
- `public.participation_fees` : politiques `participation_fees_*_scoped`.
- `public.payment_validation_decisions` : politique `payment_validation_decisions_staff_all`.

Les quatre tables internes de club s'appuient sur `public.ap_can_manage_club_row(club_id, created_by)`. Les règles de frais de participation s'appuient notamment sur `public.ap_is_club_fee_accessible`. La recette existante `scripts/src/check-supabase-role-access.ts` vérifie déjà une partie des accès de ces tables, mais elle est conçue pour une connexion `SUPABASE_DB_URL` et ne constitue pas, à elle seule, une fixture PostgreSQL jetable intégrée au runner RLS.

## Matrice de gouvernance à préserver

| Identité | Lecture finance | INSERT | UPDATE | DELETE |
|---|---:|---:|---:|---:|
| Administrateur Fédération | Sa fédération et descendants | Non | Non | Non |
| Administrateur Ligue | Non | Non | Non | Non |
| Administrateur Club | Son club uniquement | Oui, son club | Oui, son club | Oui, son club |
| Personnel financier Club | Son club uniquement | Oui, son club | Oui, son club | Oui, son club |
| Compte suspendu | Non | Non | Non | Non |
| Compte sans rôle reconnu | Non | Non | Non | Non |

La portée fédérale doit être vérifiée à partir des liens organisationnels réels du schéma (fédération, ligue, club), pas à partir d'une hiérarchie synthétique parallèle.

## Contrat de la fixture Phase 26B

1. Construire une base PostgreSQL jetable à partir du schéma de test du dépôt.
2. Charger les définitions réelles des tables, fonctions et politiques RLS utilisées par les parcours financiers.
3. Utiliser le rôle PostgreSQL `authenticated` et définir l'identité avec `request.jwt.claim.sub` (et, si nécessaire, les claims JWT complets utilisés par le code). Les helpers réels doivent résoudre l'utilisateur via `auth.uid()`.
4. Ne jamais introduire une variable d'acteur applicative du type `phase26.actor` dans les assertions d'autorisation.
5. Exécuter les tests avec des UUID synthétiques et des données jetables, sans comptes réels.
6. Pour chaque identité et chaque table financière, vérifier SELECT, INSERT, UPDATE et DELETE, y compris l'écriture/suppression inter-club et la tentative de réaffectation de `club_id`.
7. Vérifier le comportement des anciennes politiques permissives : les assertions doivent porter sur les politiques effectivement chargées, et pas seulement sur une policy restrictive créée dans un schéma parallèle.
8. Faire échouer le runner si l'une des tables/fonctions/policies attendues manque ou si le marqueur final n'est pas produit.

## Points de conception à traiter avant le SQL exécutable

- Le rôle « administrateur Fédération » de la matrice Phase 26 est plus étroit que le helper générique `public.is_staff_user()`, qui peut autoriser le personnel fédéral à gérer les tables internes des clubs. La fixture doit démontrer les droits effectifs et ne doit pas assimiler automatiquement le personnel fédéral à l'administrateur Fédération demandé.
- Le dépôt distingue les rôles `federation`, `ligue`, `club` et les rôles financiers applicatifs. Il faut identifier le rôle exact du « personnel financier Club » dans `user_profiles` et dans `ap_can_manage_club_row` avant de créer l'identité de test.
- Les tables financières n'ont pas toutes le même contrat. `payment_validation_decisions` est réservée au personnel fédéral dans les politiques actuelles ; elle ne doit pas être incluse dans le CRUD du club sans une décision de gouvernance distincte.
- Le modèle actuel de la fixture doit utiliser les tables et colonnes réelles, y compris les triggers de remplissage de `club_id`, et contrôler les écritures qui tentent de forger ou changer le rattachement.

## Critères d'acceptation

- Les politiques et fonctions réellement utilisées sont chargées dans le cluster jetable.
- Les identités sont dérivées exclusivement de `auth.uid()` via les claims JWT de test.
- La matrice ci-dessus est couverte sur les tables financières retenues.
- Les quatre opérations CRUD et les changements de tenant sont testés positivement et négativement.
- Les comptes suspendus et sans rôle reconnu sont refusés.
- Les tests ne touchent jamais le projet Supabase réel.
- La CI complète passe avant de demander une revue.

## Sécurité / limites

Aucune migration de production, modification de données live, approbation, fusion ou déploiement n'est autorisé par cette préparation. Toute différence entre la matrice de gouvernance et les politiques réelles doit être documentée comme anomalie, sans élargir silencieusement les permissions.
