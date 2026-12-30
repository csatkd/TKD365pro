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

## Rectification — portée réelle de la fixture Phase 26B

La première fixture ajoutée sous `scripts/security/phase26b-real-rls-fixture.sql` n'est **pas** encore une exécution des migrations réelles ni des policies réellement installées. Elle reconstruit dans une base jetable les DDL minimaux, les helpers et une policy `FOR ALL` dérivés des sources. Elle utilise bien `auth.uid()` et les claims JWT, mais ne charge pas le schéma complet TKD365 et ne prouve donc pas que les policies effectives de l'environnement live sont identiques à cette reproduction.

Le libellé CI `PHASE26B_REAL_RLS_REPRODUCED` est trop affirmatif. Le résultat doit être interprété comme une **reproduction source-derived** de la logique identifiée, et non comme un audit des policies déployées. La fixture reste utile comme test de non-régression ciblé, mais elle ne doit pas être utilisée seule pour déclarer la Phase 26B validée.

## Données de rattachement actuellement identifiées

Les migrations et le code examinés montrent :
- `user_profiles.club_id` et `user_profiles.ligue_id` existent ;
- `clubs.ligue_id` relie un club à une ligue ;
- `ligues.federation` est un champ texte, pas une clé étrangère vers une table Fédération ;
- aucun `user_profiles.federation_id` n'a été identifié dans les recherches du dépôt ;
- aucun rôle distinct `club_finance` / `finance_staff` n'a été identifié dans le type de rôle applicatif.

Cela ne suffit pas à calculer sans ambiguïté « sa fédération et tous ses descendants » si plusieurs fédérations sont possibles, ni à distinguer un administrateur Club d'un membre du personnel financier. Une règle ne doit pas convertir implicitement le texte `ligues.federation` en relation d'autorisation.

## Conditions préalables à la Phase 26C

1. Définir la relation canonique Fédération → Ligues → Clubs (identifiant stable et clé étrangère), ou confirmer explicitement qu'il n'existe qu'une seule fédération dans le périmètre du produit.
2. Définir comment le personnel financier Club est représenté : rôle dédié, permission persistée et contrôlée côté serveur, ou table d'affectation dédiée.
3. Refaire la recette dans un cluster jetable en chargeant les migrations et fixes sources dans leur ordre réel, avec leurs dépendances. Si un chargement complet n'est pas réalisable, le rapport doit nommer précisément les objets source-derived et les objets simulés.
4. Tester les quatre commandes CRUD, la visibilité inter-club, la réaffectation de `club_id`, ainsi que les cas NULL et les comptes suspendus/inconnus.
5. Ne préparer la migration corrective qu'après validation de ces deux décisions de modèle et de périmètre.

Aucune migration de production n'est autorisée par ce document.

## Décision utilisateur — personnel financier Club (option B)

Décision confirmée : conserver le rôle applicatif existant `club` et attribuer les droits financiers séparément, au moyen d'une permission persistée et vérifiée côté serveur. Aucun nouveau rôle applicatif `club_finance` ne doit être créé.

### Garde-fous obligatoires pour cette permission

- Elle doit être attribuée/révoquée par une fonction ou un acteur explicitement autorisé, jamais par l'utilisateur lui-même.
- Elle doit être liée à un `club_id` déterminé côté serveur ; un bénéficiaire ne peut ni choisir ni modifier son périmètre.
- Elle doit être ignorée pour tout compte inactif/suspendu et tout rôle autre que `club`.
- Elle doit être vérifiée dans les fonctions SQL utilisées par les policies RLS, pas seulement dans l'interface.
- Elle ne donne que les droits financiers sur les quatre tables ciblées ; elle n'accorde aucun droit de gestion des inscriptions, des membres ou des autres données du club.
- Les administrateurs Club conservent leurs droits financiers CRUD sur leur club conformément à la matrice. Le personnel financier autorisé reçoit les mêmes droits CRUD, limités au même club.

### État du code existant et choix d'implémentation

Le code protège déjà les champs `user_profiles.permission_overrides` et `role_config` contre les modifications directes par l'utilisateur lui-même dans le trigger `guard_user_profile_security_fields`. Toutefois, l'existence de ces champs ne prouve pas qu'ils soient une source d'autorisation RLS fiable : aucun usage SQL de ces valeurs dans `ap_can_manage_club_row` n'a été établi dans l'audit actuel.

La Phase 26C doit donc d'abord examiner le schéma et les politiques des tables d'override existantes (`user_permission_overrides`, `user_access_overrides`) et leur modèle d'administration. Si elles permettent une attribution explicite, scellée au club et auditable, les réutiliser ; sinon, préparer une table d'affectation dédiée avec historique d'attribution/révocation. Ne pas interpréter un booléen frontend `canViewFinancials` comme une autorisation SQL.

La décision B règle le modèle de permission du personnel financier ; elle ne résout pas encore le lien canonique Fédération → Ligue → Club. La lecture Fédération limitée à son périmètre reste bloquée tant que ce rattachement n'est pas déterminé.


## Décision utilisateur — autorité d'attribution financière (option A)

Décision confirmée : **le super-administrateur uniquement** peut accorder ou révoquer la permission financière individuelle d'un compte Club.

Conséquences obligatoires pour la Phase 26C :
- aucun administrateur Fédération, Ligue ou Club ne peut attribuer, modifier ou révoquer cette permission ;
- l'opération doit être protégée côté PostgreSQL, avec vérification de l'identité authentifiée et du statut super-administrateur actif ;
- le bénéficiaire conserve le rôle applicatif `club` ; la permission ne s'applique qu'aux quatre tables financières ciblées et au club déterminé côté serveur ;
- chaque attribution et révocation doit conserver un historique append-only indiquant bénéficiaire, club, acteur, action, motif et horodatage ;
- une permission expirée, révoquée, liée à un autre club ou associée à un compte inactif ne donne aucun accès ;
- la fixture doit tester les tentatives d'attribution par Fédération, Ligue, administrateur Club, bénéficiaire et compte suspendu, ainsi que l'attribution/révocation par super-administrateur.

Cette décision complète l'option B relative au modèle de permission individuelle. Elle n'autorise aucune migration sur le projet Supabase live, aucune fusion ni aucun déploiement.
