# Phase 26C — Permission financière individuelle des comptes Club

## Statut

- Branche dédiée : `security/phase26c-club-finance-permission-20261230`
- Base : `main` au commit `5a9cb1fd7f6d070f784a7a6c1f62dfe34a06dd64`
- Phase 26B reste séparée et non intégrée : sa branche comporte 14 commits d'avance sur `main`.
- Aucun changement Supabase live, aucune migration exécutée, aucune PR créée, aucun merge ni déploiement.

## Décisions métier confirmées

1. Le compte bénéficiaire conserve le rôle applicatif `club`.
2. L'accès du personnel financier Club est une permission individuelle persistée, distincte du rôle.
3. Seul un super-administrateur peut accorder ou révoquer cette permission.
4. Les administrateurs Fédération, Ligue et Club ne peuvent ni attribuer ni révoquer cette permission.
5. Le bénéficiaire ne choisit jamais son `club_id` : le club est dérivé côté serveur depuis son profil.
6. Les comptes suspendus, inactifs ou inconnus n'ont aucun accès financier.
7. L'autorisation s'applique exclusivement à `club_budgets`, `club_transactions`, `club_subscription_plans` et `club_subscription_invoices`.
8. Toute attribution et révocation doit être conservée dans un historique auditable ; une révocation ne doit pas effacer l'événement d'attribution.
9. La capacité du super-administrateur à gérer les permissions ne lui confère pas automatiquement un droit de lecture ou de mutation des données financières.
10. La gouvernance de lecture fédérale limitée à sa fédération et à ses descendants reste un chantier distinct : la relation canonique Fédération → Ligues → Clubs doit être établie avant de l'implémenter.

## Constat technique initial sur `main`

Le correctif `supabase/fixes/20261214_close_open_table_access.sql` définit les quatre politiques financières en `FOR ALL TO authenticated` et les fait toutes dépendre de `public.ap_can_manage_club_row(club_id, created_by)`.

Dans ce même correctif, `ap_can_manage_club_row` autorise :
- tout compte pour lequel `public.is_staff_user()` retourne vrai ;
- tout compte actif de rôle `club` rattaché au club de la ligne (ou créateur des anciennes lignes sans club).

Le correctif `supabase/fixes/20261213_enforce_role_scoped_access.sql` définit `is_staff_user()` comme vrai pour les comptes actifs de rôle `federation` ou `ligue`, ainsi que les comptes actifs avec `is_super_admin` ou `is_admin`.

Ces helpers et politiques ne réalisent donc pas la matrice financière confirmée : ils accordent un accès mutation trop large au personnel fédéral/ligue et ne distinguent pas le personnel financier Club des autres comptes de rôle `club`.

## Architecture à implémenter et valider

- Concevoir un modèle dédié de permission financière Club, avec bénéficiaire, club dérivé côté serveur, acteur super-admin, motif, dates et statut.
- Conserver les événements d'attribution/révocation de façon append-only ; définir les contraintes d'intégrité et les protections contre les doublons et réaffectations.
- N'autoriser les mutations de permission qu'après vérification serveur de `auth.uid()`, du statut actif et du flag super-admin du donneur d'ordre.
- Refuser l'auto-attribution, les cibles qui ne sont pas des comptes Club actifs, et toute tentative de fournir un club différent de celui du profil cible.
- Établir une fonction SQL de contrôle d'accès financier qui vérifie à chaque requête l'identité authentifiée, l'état actif du compte, le rôle Club, le club de la ligne et l'existence d'une permission actuellement active.
- Séparer les opérations SELECT, INSERT, UPDATE et DELETE dans les politiques RLS ; ne pas conserver une politique `FOR ALL` permissive héritée.
- Neutraliser les politiques permissives antérieures, car les politiques permissives RLS se combinent par OR.
- Limiter les droits SQL de la table et des fonctions ; fixer explicitement `search_path` pour toute fonction privilégiée et éviter toute exposition inutile de fonction `SECURITY DEFINER`.
- Auditer les interfaces et les appels applicatifs : une restriction d'interface ne remplace jamais le contrôle PostgreSQL.
- Ne pas accorder implicitement au super-admin l'accès aux données financières ; ne pas traiter la lecture fédérale comme résolue par cette phase.

## Matrice de tests exigée

Pour chaque table financière, tester séparément SELECT, INSERT, UPDATE et DELETE pour :
- super-administrateur (gestion de permissions seulement, pas d'accès financier implicite) ;
- administrateur Fédération ;
- administrateur Ligue ;
- administrateur Club ;
- compte Club avec permission financière active ;
- compte Club sans permission ;
- compte Club dont la permission a été révoquée ;
- compte suspendu ou inactif ;
- rôle inconnu ;
- utilisateur anonyme.

Tester également :
- identité basée sur `auth.uid()` et JWT authentifié, jamais sur un setting d'acteur arbitraire ;
- impossibilité d'auto-attribution et d'attribution par Fédération/Ligue/Club ;
- dérivation serveur du `club_id` et impossibilité de changer de club ;
- isolation entre deux clubs ;
- révocation effective immédiate ;
- conservation de l'historique ;
- absence d'accès aux cinq autres tables non incluses dans le périmètre ;
- comportement avec données historiques dont `club_id` est NULL ;
- interaction avec les anciennes politiques permissives et les privilèges SQL.

## Séquence de réalisation

1. Vérifier les types réels des colonnes et les contraintes des quatre tables, le modèle des comptes et les journaux d'audit existants.
2. Recenser les usages frontend/backend des helpers et des overrides de permissions avant toute modification.
3. Écrire une migration additive et idempotente, sans l'exécuter sur l'environnement live.
4. Construire une fixture issue des migrations réelles, exécutée dans un cluster PostgreSQL jetable, puis vérifier toute la matrice ci-dessus.
5. Corriger l'interface pour refléter les droits serveur, exécuter lint/typecheck/build/tests et la recette complète.
6. Documenter les limites restantes et présenter les résultats pour revue ; ne pas créer/merger une PR ni déployer sans autorisation explicite.
