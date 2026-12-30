# Phase 26C — Permission financière individuelle des comptes Club

## Statut

- Branche dédiée : `security/phase26c-club-finance-permission-20261230`
- Base : `main` au commit `5a9cb1fd7f6d070f784a7a6c1f62dfe34a06dd64`
- Phase 26B reste séparée et non intégrée : sa branche comporte 14 commits d'avance sur `main`.
- Aucun changement Supabase live, aucune migration exécutée, PR #49 ouverte en brouillon, aucun merge ni déploiement.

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

Ces helpers et politiques ne réalisent donc pas la matrice financière confirmée : ils accordent un accès mutation trop large au personnel fédéral/ligue et ne distinguent pas les comptes Club autorisés à gérer les finances des autres comptes de rôle `club`.

L'écran réellement présent dans le dépôt est `artifacts/tkd365pro/src/app/club-finance/page.tsx` (et non `src/app/club-finance/page.tsx`). Il définit `CLUB_FINANCE_ROLES = ['club', 'federation', 'ligue']`, utilise `useClubGuard` et expose les opérations de lecture/écriture/suppression. Le garde frontend ne suffit pas à appliquer la gouvernance : l'autorisation doit être imposée par PostgreSQL/RLS.

Le helper historique `ap_is_club_admin()` (dans `.migration-backup/supabase/migrations/20261106160000_athlete_profiles_role_scoping.sql`) retourne vrai pour tout profil actif de rôle `club` avec un `club_id` ; il ne distingue donc pas réellement un administrateur Club d'un autre compte Club. En Phase 26C, l'accès financier effectif doit dépendre de la permission individuelle accordée par le super-admin. Les administrateurs Club et le personnel financier Club autorisés doivent recevoir cette permission ; le simple rôle `club` ne suffit pas. La distinction entre ces catégories ne doit pas être inventée à partir de `ap_is_club_admin()`.


## Résultats de l'audit Supabase en lecture seule (30 décembre 2026)

Projet inspecté : TKD365 `qywzetccwmneankasxgs`. Ces requêtes étaient des `SELECT` de catalogue et des agrégats ; aucune donnée ni aucun schéma n'ont été modifiés.

### Types et intégrité

- `user_profiles.id` est `uuid`, mais `user_profiles.club_id` est `text`.
- Les quatre colonnes financières `club_id` sont `uuid` et nullable.
- Les quatre tables référencent `clubs(id)`. Les tables budgets et transactions ont `ON DELETE CASCADE`; plans et factures ont `ON DELETE SET NULL`.
- Les quatre tables référencent `created_by` vers `user_profiles(id)` avec `ON DELETE SET NULL`.
- Les factures relient aussi `plan_id` aux plans avec `ON DELETE CASCADE` et `member_id` aux membres avec `ON DELETE CASCADE`.
- Les budgets et transactions ont une contrainte de mois 1–12. Les contraintes consultées ne fournissent pas de clé unique de permission financière ni de contrainte métier qui résolve les propriétaires historiques sans club.

### Données historiques orphelines : blocage de migration

Les agrégats lus sur les données actuelles montrent :
- `club_budgets` : 10 lignes, toutes avec `club_id IS NULL`.
- `club_transactions` : 27 lignes, toutes avec `club_id IS NULL`.
- `club_subscription_plans` : 3 lignes, toutes avec `club_id IS NULL`.
- `club_subscription_invoices` : aucune ligne.

Pour les 40 lignes sans club, `created_by` pointe vers des profils de rôle `club`, mais ces profils sont tous `is_active = false` et leur `club_id` ne permet pas d'établir une appartenance de club exploitable. Il est donc impossible d'attribuer sûrement ces 40 lignes à un club à partir des seules relations vérifiées. **Ne pas les backfiller automatiquement, ne pas leur donner un propriétaire par défaut et ne pas les rendre accessibles par un fallback `created_by`.** Prévoir une procédure de réconciliation documentée et une décision métier avant tout rattachement. Tant que la provenance n'est pas établie, les lignes doivent rester inaccessibles aux comptes Club sous la nouvelle politique.

### Triggers et fonctions actuels

- `ap_fill_club_id()` est un trigger `SECURITY DEFINER` avec `search_path = public`. Il remplit `club_id` à l'insertion depuis `member_id` pour les factures, sinon via `ap_current_club_id()` lorsque `is_staff_user()` est faux. Il ne corrige pas les lignes historiques et ne prouve pas l'appartenance d'un compte Club doté d'une permission.
- Les triggers `trg_fill_club_id` existent sur budgets, transactions, plans et factures (INSERT). Les triggers de mise à jour des deux tables d'abonnement ne font que rafraîchir `updated_at`.
- Les helpers actuels `ap_can_manage_club_row`, `ap_is_club_admin`, `is_staff_user` et `is_super_admin` sont `SECURITY DEFINER` dans `public`. Leurs définitions et risques d'héritage sont décrits plus haut ; la Phase 26C doit éviter de multiplier les fonctions privilégiées exposées.

### Journaux existants

- `admin_audit_events`, `audit_logs`, `audit_timeline_events` et `audit_role_logs` ont RLS activé.
- Les policies visibles offrent notamment INSERT/SELECT pour les deux premiers, SELECT et ALL super-admin pour la timeline, et INSERT/SELECT super-admin pour `audit_role_logs`.
- Ces tables ont des schémas hétérogènes ; aucune ne représente nativement et sans ambiguïté un cycle d'attribution/révocation de permission financière Club. La Phase 26C doit conserver un journal métier append-only dédié, ou démontrer précisément que le journal choisi garantit l'immutabilité, l'identité de l'acteur, la cible, le club, le motif et les événements de révocation.

### Conséquences de conception

1. Le club de la permission doit être un `uuid` dérivé côté serveur depuis `user_profiles.club_id`, après validation stricte du format et existence du club.
2. Le bénéficiaire doit être un profil `club` actif, non verrouillé, rattaché à un club valide. Les vérifications doivent utiliser `auth.uid()` pour l'acteur et ne jamais faire confiance à un `club_id` fourni par le client.
3. Les policies des quatre tables doivent refuser les lignes dont `club_id IS NULL`; ne pas conserver le fallback historique `created_by = auth.uid()`.
4. L'insertion doit fixer ou vérifier `club_id` côté serveur ; UPDATE doit empêcher toute réaffectation du club et contrôler les deux états avec `USING` et `WITH CHECK`.
5. Le super-admin peut gérer l'attribution et la révocation, mais n'obtient pas par ce seul fait un accès CRUD aux quatre tables.
6. La migration doit remplacer explicitement les anciennes policies permissives `FOR ALL` ; les policies permissives RLS se combinent par OR.
7. La fixture jetable doit inclure les 40 cas historiques sans club et vérifier qu'ils restent non visibles/non modifiables, ainsi que les profils bénéficiaires actifs, inactifs, verrouillés et réaffectés.

## Architecture à implémenter et valider

- Concevoir un modèle dédié de permission financière Club, avec bénéficiaire, club dérivé côté serveur, acteur super-admin, motif, dates et statut. Cette permission couvre les administrateurs Club désignés et le personnel financier Club désigné ; elle est accordée individuellement par le super-admin.
- Conserver les événements d'attribution/révocation de façon append-only ; définir les contraintes d'intégrité et les protections contre les doublons et réaffectations.
- N'autoriser les mutations de permission qu'après vérification serveur de `auth.uid()`, du statut actif et du flag super-admin du donneur d'ordre.
- Refuser l'auto-attribution, les cibles qui ne sont pas des comptes Club actifs, et toute tentative de fournir un club différent de celui du profil cible.
- Établir une fonction SQL de contrôle d'accès financier qui vérifie à chaque requête l'identité authentifiée, l'état actif du compte, le rôle Club, le club de la ligne et l'existence d'une permission actuellement active.
- Séparer les opérations SELECT, INSERT, UPDATE et DELETE dans les politiques RLS ; ne pas conserver une politique `FOR ALL` permissive héritée.
- Neutraliser les politiques permissives antérieures, car les politiques permissives RLS se combinent par OR.
- Limiter les droits SQL de la table et des fonctions ; fixer explicitement `search_path` pour toute fonction privilégiée et éviter toute exposition inutile de fonction `SECURITY DEFINER`.
- Auditer les interfaces et les appels applicatifs : une restriction d'interface ne remplace jamais le contrôle PostgreSQL.
- Ne pas accorder implicitement au super-admin l'accès aux données financières ; ne pas traiter la lecture fédérale comme résolue par cette phase.


## Implémentation préparatoire Phase 26C (branche dédiée)

Fichiers ajoutés sur la branche :
- `supabase/fixes/20261230_phase26c_club_finance_permission.sql` : table d'événements privée `private.club_finance_permission_events`, événements grant/revoke ordonnés par identité séquentielle, trigger empêchant UPDATE/DELETE, fonctions RPC réservées au super-admin actif et fonctions de contrôle RLS.
- Le trigger `trg_00_phase26c_invoice_member_club_guard` vérifie que `club_subscription_invoices.club_id` correspond au club du `member_id`, à l'insertion comme à la mise à jour. Un second trigger interdit le changement de club d'un membre tant qu'une facture le référence, pour préserver la cohérence historique.
- Un trigger sur `user_profiles` ajoute une révocation append-only dès que le club, le rôle, l'état actif ou le verrouillage du bénéficiaire change. Les événements automatiques enregistrent `auth.uid()` comme acteur déclencheur lorsqu'il est disponible et conservent un motif explicite ; un retour ultérieur à l'ancien club ne réactive pas l'ancienne permission.
- `scripts/security/phase26c-club-finance-fixture.sql` : fixture isolée avec rôles PostgreSQL `anon`/`authenticated`, shim `auth.uid()` lisant `request.jwt.claim.sub`, quatre tables financières, les 40 lignes historiques orphelines et inclusion de la migration Phase 26C réelle par `psql \\ir`.
- `scripts/security/run-rls-fixture.mjs` : exécute cette fixture dans un cluster jetable séparé.
- `.github/workflows/tkd365-quality.yml` : déclenchement CI sur les pushes de cette branche.

### Garanties mises en œuvre dans le draft SQL

- Permission représentée par un journal append-only : l'état effectif est déterminé par le dernier événement de la paire utilisateur/club. Une révocation ajoute un événement et ne supprime jamais l'attribution initiale.
- Attribution : acteur identifié par `auth.uid()`, super-admin actif et non verrouillé, cible différente de l'acteur, profil Club actif/non verrouillé et club UUID valide existant dérivé du profil.
- Révocation : réservée au même type d'acteur super-admin ; elle peut aussi révoquer une permission devenue inactive côté compte ou déplacée vers un autre club, afin qu'une ancienne autorisation ne puisse pas redevenir active lors d'une réactivation.
- Accès CRUD : réservé au profil Club actif/non verrouillé, au club courant dérivé du profil et à une permission active. Le super-admin, la Fédération, la Ligue, les comptes Club non autorisés et les autres clubs n'obtiennent pas d'accès implicite.
- Les anciennes policies des quatre tables sont supprimées dynamiquement avant création de policies SELECT/INSERT/UPDATE/DELETE séparées. Les lignes `club_id IS NULL` sont toujours refusées.
- `club_id` envoyé par le client ne peut pas étendre le périmètre : les clauses RLS vérifient l'égalité au club du profil pour chaque mutation et les deux côtés d'UPDATE.

### Portée et limites de la fixture

La fixture est exécutée dans un cluster PostgreSQL jetable et applique le fichier de migration Phase 26C réel sur un schéma minimal dérivé des tables sources. Elle vérifie la matrice d'identité, les opérations CRUD sur les quatre tables, le cloisonnement inter-club, la suppression des anciennes policies permissives, les refus des rôles Fédération/Ligue/super-admin, la révocation et l'immutabilité du journal, ainsi que la conservation et l'invisibilité des 40 lignes NULL. Elle teste aussi la révocation automatique après déplacement du profil, l'absence de réactivation après retour au club d'origine et le blocage du déplacement d'un membre référencé par une facture. Elle ne charge pas l'intégralité des migrations Supabase et ne prouve pas à elle seule que le schéma live est identique : c'est un test d'intégration de la migration sur un schéma minimal jetable, pas un test d'intégration live.

**Aucun SQL n'a été exécuté sur le projet Supabase TKD365.** Cette migration reste un draft à revoir ; la PR #49 reste en brouillon ; aucune approbation, fusion ou publication n'est incluse dans cette étape.

## Matrice de tests exigée

Pour chaque table financière, tester séparément SELECT, INSERT, UPDATE et DELETE pour :
- super-administrateur (gestion de permissions seulement, pas d'accès financier implicite) ;
- administrateur Fédération ;
- administrateur Ligue ;
- administrateur Club désigné avec permission financière active ;
- personnel financier Club désigné avec permission financière active ;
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
