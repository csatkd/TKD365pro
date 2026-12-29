# Phase 26B — écart confirmé entre gouvernance et politiques financières

Date de constat : 2026-12-29
Base examinée : `main`
Périmètre : politiques de budgets, transactions, factures et plans d'abonnement des clubs.

## Constat bloquant

La gouvernance Phase 26 exige :

- administrateur Fédération : lecture uniquement sur sa fédération et ses descendants ;
- administrateur Ligue : aucun accès financier ;
- administrateur Club et personnel financier Club : CRUD sur leur club uniquement ;
- compte suspendu ou rôle inconnu : aucun accès.

Or, les migrations présentes dans `main` définissent :

1. `public.is_staff_user()` comme vrai pour tout compte actif dont le rôle est `federation` ou `ligue`, ainsi que pour les comptes ayant `is_super_admin` ou `is_admin` activé.
2. `public.ap_can_manage_club_row(uuid, uuid)` comme vrai si `public.is_staff_user()` est vrai, ou si l'utilisateur est un compte actif de rôle `club` rattaché au club de la ligne.
3. Les politiques `club_budgets_scoped_all`, `club_transactions_scoped_all`, `sub_invoices_scoped_all` et `sub_plans_scoped_all` sont toutes des politiques `FOR ALL` dont `USING` et `WITH CHECK` appellent ce helper.

Conséquence logique : un utilisateur actif de rôle `ligue` ou `federation` qui satisfait `is_staff_user()` peut actuellement passer la policy `FOR ALL` sur ces quatre tables, donc potentiellement SELECT, INSERT, UPDATE et DELETE. C'est incompatible avec la matrice financière Phase 26 pour les administrateurs Fédération (lecture seule) et Ligue (aucun accès).

Cette conclusion est tirée des définitions de fonctions et policies du dépôt. Elle n'est pas présentée comme une mesure de l'état live de Supabase.

## Personnel financier Club

Le helper actuel n'identifie que le rôle `club` pour l'accès de club. Le rôle applicatif exact du personnel financier Club et sa représentation dans `user_profiles` / fonctions d'accès doivent être établis à partir du code et du schéma avant de prétendre que ce rôle est couvert. Aucun rôle ne sera inventé dans la fixture.

## Tables et assertions minimales

La recette doit charger les vraies migrations dans une base jetable et couvrir au minimum :

- `club_budgets`
- `club_transactions`
- `club_subscription_invoices`
- `club_subscription_plans`

Pour chaque identité : SELECT des lignes du club A et du club B, INSERT sur A et B, UPDATE de ligne propre et étrangère, tentative de changement de `club_id`, DELETE propre et étranger. Les tests doivent distinguer une opération refusée par exception d'une opération qui affecte zéro ligne sous RLS.

Les identités de test doivent être injectées par les claims JWT de test consommés par `auth.uid()`, sous le rôle `authenticated`. La fixture ne doit pas définir un helper d'autorisation alternatif ni une variable de session `phase26.actor`.

## Architecture du runner

Le runner actuel crée un cluster PostgreSQL temporaire local et exécute `scripts/security/rls-fixture.sql`. Cette fixture actuelle déclare un schéma synthétique `fixture` et ne charge pas le schéma métier TKD365. La phase 26 actuelle incluse par `\\ir` est également un modèle synthétique séparé.

La Phase 26B doit donc fournir une fixture métier dédiée, dérivée du schéma et des migrations du dépôt, et l'intégrer au runner dans son propre cluster. Elle ne doit ni se connecter à une base Supabase réelle, ni réutiliser les données d'un environnement de développement.

## Décision

La recette ne doit pas être marquée réussie avant que l'écart de gouvernance ci-dessus soit reproduit dans la fixture et que la matrice attendue soit confrontée aux politiques effectives. Une correction des politiques de production nécessitera une migration distincte et une validation explicite ; elle n'est pas incluse dans cette préparation de test.

## Vérification du rôle « personnel financier Club »

L'examen des types et de l'écran financier ne révèle pas de rôle distinct pour le personnel financier Club :

- `FederationRole` ne contient que `federation`, `ligue`, `club`, `coach`, `arbitre`, `maitre`, `athlete` et `organisateur` ;
- `src/app/club-finance/page.tsx` déclare `CLUB_FINANCE_ROLES = ['club', 'federation', 'ligue']` ;
- `useClubGuard` autorise un rôle applicatif de cette liste ou le super-admin ;
- `rolePermissions.ts` expose des indicateurs d'interface comme `canViewFinancials`, mais ils ne constituent pas une identité SQL distincte et ne sont pas consommés par `ap_can_manage_club_row`.

En l'état du code examiné, le personnel financier Club n'est donc pas représenté comme rôle distinct dans `user_profiles.role`. Il ne faut pas créer un acteur fictif dans la fixture ni considérer une permission d'interface comme une preuve d'autorisation RLS. La matrice Phase 26 contient une catégorie métier qui n'a pas encore de mapping de données/identité explicite.

## Conséquence pour la construction de la fixture

La fixture réelle peut reproduire de façon fiable les identités existantes `federation`, `ligue`, `club`, compte suspendu et rôle inconnu. Elle ne peut pas valider le cas « personnel financier Club » tant que le modèle d'identité correspondant n'est pas défini. Le test devra signaler ce cas comme non mappable / bloquant, et non le faire passer sous un faux rôle. La correction des policies doit également tenir compte du fait que la page web actuelle autorise encore les rôles Fédération et Ligue, même si la gouvernance financière demandée les restreint.
