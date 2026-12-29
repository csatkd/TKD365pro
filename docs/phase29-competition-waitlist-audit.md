# Phase 29 — Audit et contrat de la liste d’attente des compétitions

**Statut :** audit de conception et première correction du panneau fédéral ; sans migration ni changement de données.  
**Base d’audit :** `main` au commit `c0feb9939cf0fe50c7aae9f218f76ad6694e4263`.  
**Périmètre :** inscriptions aux compétitions, statuts d’attente, capacité des catégories et transitions du cycle de vie.

## 1. Constat vérifié dans le dépôt

### Sources d’inscription existantes

- `athlete_competition_entries` est la source commune consultée par le panneau fédéral et par les contrôles du workflow de compétition.
- Le panneau fédéral `artifacts/tkd365pro/src/app/federation-competition-registrations/page.tsx` mappe déjà les valeurs `waitlisted` et `pending` depuis `entry_status` (avec repli sur `admin_approval_status`).
- Le module Kyorugi `artifacts/tkd365pro/src/app/kyorugi/page.tsx` utilise aussi `kyorugi_registrations`, possède un statut `waitlisted` et met à jour ce statut directement sur cette table. Il s’agit donc d’un flux historique distinct à préserver pendant toute évolution.
- Le flux public `competition_public_entries` est encore un autre modèle, avec ses propres statuts et paiements. Il ne doit pas être fusionné implicitement avec les inscriptions authentifiées.

### Défaut fonctionnel constaté dans le panneau fédéral

Dans `federation-competition-registrations/page.tsx`, les actions groupées « confirmer », « annuler » et « marquer payé » modifient actuellement l’état React et affichent un toast de succès, sans appel de persistance à Supabase. L’action « notifier » affiche également un succès sans preuve d’envoi. Ces retours visuels peuvent donc annoncer une opération qui n’a pas été enregistrée.

### Garde-fous du workflow

- Les prérequis de fermeture et de tirage s’appuient sur `athlete_competition_entries` et sur `admin_approval_status`.
- La transition officielle continue d’être portée par `competition_workflow_states.phase` et l’API `POST /api/competition/workflow-transition`.
- Une entrée en attente de liste ne doit jamais être promue implicitement par le simple changement d’écran ou par une transition de phase.

## 2. Décision d’architecture

Ne pas créer une seconde table générale d’inscriptions ni détourner `event_registrations` (réservée aux événements génériques).

La Phase 29 doit d’abord stabiliser les transitions de statut et les capacités sur les sources déjà présentes, en conservant des adaptateurs explicites pour les flux historiques. La source et la colonne de statut doivent être déterminées par type de dossier, et non par une mise à jour aveugle de plusieurs colonnes.

## 3. Contrat fonctionnel cible

1. **Admission en liste d’attente** : une inscription éligible qui ne peut entrer dans une catégorie complète reçoit un statut explicite et une date d’entrée immuable.
2. **Ordre déterministe** : classement par horodatage serveur, puis identifiant stable en cas d’égalité. Aucun ordre fondé sur l’ordre d’affichage du navigateur.
3. **Capacité atomique** : toute admission, annulation et promotion verrouille la même ligne de catégorie ou utilise une opération transactionnelle équivalente. Deux demandes concurrentes ne peuvent dépasser la capacité.
4. **Promotion contrôlée** : promotion du premier dossier encore éligible uniquement après libération d’une place. Revalidation côté serveur de l’état du dossier, de l’athlète, de la licence, des justificatifs et des règles propres à la discipline.
5. **Idempotence** : rejouer la même demande ne crée pas de seconde promotion ni de doublon d’audit.
6. **Audit** : acteur, compétition, catégorie, inscription, ancien/nouveau statut, motif, horodatage et identifiant de requête ; journal non modifiable par les rôles ordinaires.
7. **Sécurité** : RLS et contrôle serveur empêchent les lectures inter-club et les promotions par un athlète ou un rôle non autorisé.
8. **Workflow** : une entrée en attente ne satisfait jamais le seuil d’inscriptions approuvées et ne peut pas être incluse dans les tirages.
9. **Compatibilité** : les inscriptions historiques Kyorugi et les inscriptions publiques restent visibles et ne sont ni supprimées ni converties sans rapprochement vérifiable.

## 4. Conditions préalables avant la migration de production

Le dépôt contient des migrations historiques sous `.migration-backup/` et des correctifs actifs sous `supabase/fixes/`. Les définitions historiques ne prouvent pas à elles seules le schéma actuellement déployé.

Avant toute migration, il faut vérifier sur une base de développement ou un instantané de schéma :
- colonnes réelles, types et valeurs autorisées de `athlete_competition_entries`, `kyorugi_registrations` et `competition_public_entries` ;
- définition réelle de `competition_categories.max_participants` et des relations catégorie/inscription ;
- contraintes uniques, index, triggers, fonctions RPC et politiques RLS déjà installés ;
- éventuels statuts `waitlisted` existants et leur historique ;
- cohérence entre `entry_status` et `admin_approval_status`.

**Aucune migration Supabase réelle n’est incluse ou exécutée dans cette phase d’audit.**

## 5. Tests d’acceptation à ajouter

- Deux admissions simultanées pour la dernière place : une seule admission confirmée, l’autre est mise en attente.
- Plusieurs dossiers en attente : promotion stricte du premier dossier éligible.
- Premier dossier devenu inéligible : il est ignoré avec motif d’audit, le suivant est évalué.
- Annulation répétée et promotion répétée : résultat idempotent.
- Changement de capacité pendant une file active : aucun dépassement de quota.
- Tentatives inter-club, compte suspendu, rôle athlète et rôle non fédéral : refus.
- Entrée en attente exclue des prérequis de tirage et des exports de participants confirmés.
- Actions groupées du panneau fédéral : persistance vérifiée, erreurs visibles, aucun toast de succès avant confirmation serveur.
- Flux Kyorugi historique : aucune perte de visibilité ni changement de statut involontaire.

## 6. Prochaine implémentation

**Première correction livrée dans cette PR :** les actions groupées confirmer, annuler et marquer payé utilisent désormais une mise à jour Supabase de `athlete_competition_entries`, limitée à la compétition sélectionnée, et n’affichent un succès qu’après retour serveur avec toutes les lignes attendues. Les statuts d’approbation sont enregistrés sous `approved` / `rejected` dans `entry_status` et `admin_approval_status`, et le paiement sous `paid`, conformément aux conventions déjà utilisées par le formulaire fédéral.

L’action notifier n’annonce plus un envoi fictif : elle avertit explicitement qu’aucun service d’envoi n’est raccordé. La modification de catégorie et de poids du panneau fédéral est également persistée dans `athlete_competition_entries` (`category_name`, `weight_category`) ; l’interface n’affiche un succès qu’après confirmation serveur et bloque la soumission pendant l’enregistrement. Les actions unitaires de confirmation d’inscription et de paiement sont désormais persistées elles aussi, avec filtrage par compétition, vérification du retour serveur, blocage du bouton pendant l’opération et retour d’erreur explicite. Le bouton « Actualiser » recharge maintenant les compétitions et les inscriptions depuis Supabase, conserve la compétition sélectionnée si elle existe toujours, vide la sélection d’actions devenue potentiellement obsolète et affiche les erreurs de lecture ; les clics répétés sont bloqués pendant le chargement. L’export CSV utilise un véritable BOM UTF-8 (`\\uFEFF`) et des séparateurs CRLF (`\\r\\n`) ; une correction complémentaire a éliminé des antislashs doublés qui auraient été écrits littéralement dans le fichier. En cas de mise à jour partielle ou refusée par RLS, l’interface affiche un avertissement ou l’erreur serveur au lieu de simuler une réussite.


**Correctif de périmètre multi-compétition :** les inscriptions conservent désormais leur `competition_id` dans le modèle d’affichage. Le tableau, les filtres, les indicateurs et la sélection d’actions ne présentent que les dossiers de la compétition active ; cela évite qu’une sélection visuelle mélange des compétitions alors que les mutations groupées sont volontairement bornées à une seule. L’édition de catégorie revalide aussi l’appartenance à la compétition active et ajoute ce périmètre à l’UPDATE Supabase. Le formulaire est remonté avec une clé liée à l’inscription afin de réinitialiser ses champs lorsqu’on ouvre un autre dossier.


**Correctif de cohérence des indicateurs et sélections :** les KPI, les catégories proposées dans les filtres et le décompte des résultats sont maintenant calculés uniquement sur les inscriptions de la compétition active. La sélection « tout sélectionner » agit sur les lignes visibles sans effacer les sélections masquées par les filtres ; le contrôle visuel reflète exactement l'état de toutes les lignes visibles. Avant export ou mutation groupée, les identifiants sont reconstruits depuis les inscriptions de la compétition active, ce qui ajoute une dernière barrière contre les sélections obsolètes ou hors périmètre. Les commandes de fermeture du modal catégorie sont désactivées pendant l'enregistrement afin d'éviter une fermeture accidentelle pendant une mutation en cours.

**Étape suivante :** exécuter `scripts/security/phase29-competition-waitlist-preflight.sql` sur la base de développement / cible et examiner colonnes, contraintes, index, RLS, triggers et routines déjà installés. Ce préflight est strictement en lecture seule et ne présume pas que les migrations archivées sont déployées. La fonction de promotion transactionnelle et sa fixture PostgreSQL isolée seront conçues à partir de ces résultats, afin de ne pas inventer de colonnes ni contourner des protections existantes. Les notifications ne seront annoncées comme envoyées qu’après confirmation d’un service d’envoi réel.

## Phase 29 — export CSV complet du panneau fédéral

- Le bouton « Exporter tout » et l'action de rapport du tableau déclenchent désormais un téléchargement CSV réel.
- L'export complet est strictement limité aux inscriptions de la compétition active ; l'export groupé conserve le périmètre des lignes sélectionnées dans cette même compétition.
- Le format partagé conserve l'en-tête UTF-8 BOM, les fins de ligne CRLF et l'échappement des guillemets CSV.
- Les actions sont désactivées lorsqu'aucune compétition ou inscription n'est disponible ; aucun accès ni écriture Supabase supplémentaire n'est effectué.

## Phase 29 — durcissement de l'accès au panneau fédéral

- Le panneau des inscriptions exige désormais un profil actif et la permission dédiée `canAccessCompetitionAdmin`.
- L'ancienne condition acceptait aussi `canAccessAthleteManagement`, permission accordée aux rôles club, coach et maître : elle ouvrait donc l'écran fédéral à des rôles qui ne sont pas administrateurs de compétitions.
- La résolution des permissions prend maintenant en compte le drapeau de profil `isSuperAdmin`, afin de ne pas confondre le rôle fonctionnel avec le privilège super-administrateur.
- Ce contrôle est une barrière d'interface uniquement. La confidentialité et les mutations doivent rester garanties par les politiques RLS Supabase ; leur validation spécifique à `athlete_competition_entries` attend toujours le préflight complet (policies, contraintes, triggers et fonctions).


## Phase 30 — audit ciblé des permissions RLS des inscriptions

### Constat dans les migrations versionnées (à confirmer sur la base cible)

La migration historique `20261214_scope_registration_payment_access.sql` active RLS sur `athlete_competition_entries`, supprime plusieurs politiques nommées permissives, puis définit quatre politiques pour le rôle `authenticated`. Elles autorisent `SELECT`, mais aussi `INSERT`, `UPDATE` et `DELETE` dès que `is_staff_user()` ou `ap_can_read_athlete(athlete_id)` est vrai.

La fonction `ap_can_read_athlete` couvre le propriétaire de l'athlète, un club actif rattaché au club de l'athlète et un coach actif présent dans son roster. En conséquence, dans l'état décrit par ces migrations, l'accès à la ligne d'inscription est également un droit d'écriture et de suppression pour ces acteurs. La politique UPDATE ne limite pas les colonnes modifiables : un utilisateur autorisé à gérer l'athlète pourrait donc tenter de modifier des champs de statut, d'approbation ou de paiement. Ce constat est une analyse du code SQL versionné, pas une preuve de l'état actuellement déployé.

### Décision de sécurité

- Ne pas remplacer ces politiques par une règle supposée : il faut d'abord confirmer toutes les politiques permissives/restrictives effectives, les privilèges SQL, les rôles et les fonctions référencées sur la base cible.
- Séparer conceptuellement lecture, soumission propriétaire, gestion opérationnelle du club/coach et décisions fédérales (approbation, statut, paiement, suppression). Les droits de décision ne doivent pas découler automatiquement du droit de lire/gérer le dossier athlète.
- Étudier une restriction de colonnes pour les mises à jour non fédérales et/ou des RPC transactionnelles contrôlées côté serveur, sans accorder de droit d'approbation ou de paiement aux rôles club/coach.
- Ajouter des tests négatifs inter-club, coach hors roster, compte inactif, rôle athlète, et tentatives de modification de `entry_status`, `admin_approval_status`, `payment_status` et suppression.
- Aucun correctif RLS n'est appliqué dans cette phase : la sortie complète du préflight cible reste un prérequis. Le panneau React n'est pas une frontière de sécurité.

Le préflight a été étendu pour relever également les privilèges de table/colonne et les définitions/privilèges des fonctions de sécurité liées aux politiques. Exécuter le fichier complet sur l'environnement cible et joindre toutes les sorties avant de concevoir la migration.


## Phase 31 — fixture de non-régression RLS des inscriptions

Un fixture PostgreSQL synthétique a été ajouté dans `scripts/security/competition-entry-rls-fixture.sql` et raccordé au runner isolé `scripts/security/run-rls-fixture.mjs` via `scripts/security/rls-fixture.sql`.

Le contrat simulé vérifie :
- lecture limitée au personnel fédéral, au propriétaire, au club lié ou au coach autorisé ;
- insertion réservée au propriétaire de l'athlète ou au personnel ;
- mise à jour des statuts d'inscription, d'approbation et de paiement réservée au personnel ;
- suppression réservée au personnel ;
- refus des comptes inactifs, des acteurs sans lien et des accès inter-clubs ;
- cas négatif renforcé : un club suspendu conserve volontairement un lien synthétique avec un athlète, afin de prouver que le contrôle `active` bloque réellement l'accès et pas seulement l'absence d'association.
- ajout d'un coach actif sans entrée de roster : il doit voir zéro inscription, et des tentatives distinctes de soumission et de suppression sont aussi vérifiées comme refusées ; ses tentatives de modification des statuts restent refusées dans la boucle de contrôle des mutations.

Le runner échoue désormais si le verdict explicite `COMPETITION_ENTRY_RLS_FIXTURE_PASSED` n'est pas produit. Ce fixture teste un contrat de sécurité cible dans un cluster PostgreSQL jetable ; il ne prouve pas l'état RLS du projet Supabase et n'est pas une migration. Il doit être exécuté par CI ou localement avec PostgreSQL >= 15, sous un utilisateur non-root. Les résultats du préflight réel restent indispensables avant toute correction de production.

Le workflow `.github/workflows/tkd365-quality.yml` exécute désormais ce runner dans un job dédié sur Ubuntu avec PostgreSQL 16, et la recette complète attend la réussite de ce job. Le statut du workflow sur le dernier commit doit être contrôlé avant de considérer le contrat testé.


## Phase 33 — revue des politiques RLS effectivement relevées

**Source :** résultat de la requête en lecture seule sur `pg_policies`, transmis le 29 décembre 2026. Les constats ci-dessous décrivent les expressions retournées par la base interrogée ; ils ne renseignent pas à eux seuls les privilèges SQL (`GRANT`), l'état `relrowsecurity`, les droits au niveau colonne, ni le contenu des fonctions référencées.

### Risques prioritaires

- **`kyorugi_registrations` — critique :** `auth_write_kyorugi_reg` autorise `ALL` à `authenticated` avec `USING (true)` et `WITH CHECK (true)`. `auth_read_kyorugi_reg` autorise également `SELECT` avec `USING (true)`. Ces politiques permissives ne restreignent donc pas les lignes pour les utilisateurs authentifiés auxquels les privilèges SQL correspondants sont accordés. Les politiques plus étroites présentes sur la table ne neutralisent pas ces autorisations permissives.
- **`athlete_competition_entries` — critique :** les politiques `UPDATE` et `DELETE` acceptent `is_staff_user() OR ap_can_read_athlete(athlete_id)`. La fonction de lecture du dossier athlète étant également accordée à certains propriétaires, clubs et coaches, cette condition étend les mutations de la ligne d'inscription au-delà du personnel fédéral. L'UPDATE n'a pas de restriction de colonnes dans la politique présentée : les champs de statut, approbation et paiement sont donc concernés par le risque. Les privilèges de colonnes et le corps exact de la fonction restent à recouper.
- **`competition_public_entries` — élevé à examiner :** trois politiques d'insertion destinées à `public` ont `WITH CHECK (true)`. La politique `auth_users_update_own_entries` autorise la mise à jour des lignes du soumissionnaire, sans restriction de colonnes visible dans la politique. `staff_manage_all_entries` s'appuie sur le rôle fédération/ligue du profil, sans condition explicite `is_active` dans son expression. Vérifier aussi si l'accès public en insertion est intentionnel et quelles colonnes sont réellement accordées.
  
### Autres observations

- **`competitions` :** plusieurs politiques `SELECT` autorisent `true` aux utilisateurs authentifiés et certaines lectures sont ouvertes à `public`. Plusieurs politiques d'écriture fédérales/administrateur se chevauchent, et `p3_organisateur` autorise `ALL` à un organisateur indépendant approuvé sur ses propres lignes. Il faut vérifier les attentes de confidentialité des compétitions et les fonctions `is_federation_staff()`, `is_federation_or_ligue()` et `is_staff_user()` avant de simplifier.
- **`competition_categories` :** la lecture est ouverte à `public` et deux politiques publiques de lecture se chevauchent. À conserver si la publication des catégories est intentionnelle ; vérifier séparément la fonction `ccd_is_category_admin()` pour l'écriture.
- **`competition_public_entries` :** la politique de lecture `anon` `entries_anon_read_just_created` utilise `created_at = now()`. Son comportement exact et sa nécessité fonctionnelle sont à vérifier ; ne pas présumer que cela constitue une protection suffisante.

### Décisions immédiates

1. Ne pas concevoir la promotion atomique de la liste d'attente sur ces permissions non clarifiées.
2. Préparer une correction séparée des politiques Kyorugi et des mutations de `athlete_competition_entries`, avec un modèle de rôles explicite : soumission, lecture du dossier, gestion opérationnelle, décision fédérale et suppression.
3. Avant toute migration, récupérer les privilèges de table/colonne, l'état RLS des cinq tables, les définitions des fonctions des politiques et leurs grants EXECUTE ; vérifier les triggers et contraintes associés.
4. Ajouter des tests négatifs contre lecture/modification inter-utilisateur et inter-club, changement de statut/paiement par un club ou coach, suppression non fédérale, compte inactif et insertion publique de champs sensibles.
5. Aucune politique n'est modifiée dans Supabase à ce stade. Le résultat `pg_policies` ne prouve pas à lui seul que les rôles disposent des privilèges SQL permettant d'exercer chaque opération.



## Phase 34 — inventaire ACL SQL et plan de tests négatifs

Le préflight en lecture seule a été étendu pour compléter les vues `information_schema` par les ACL PostgreSQL directes. Il relève maintenant :
- les privilèges de table, y compris les droits accordés à `PUBLIC` et les propriétaires ;
- les privilèges explicites au niveau colonne ;
- les privilèges effectifs `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES` et `TRIGGER` des rôles Supabase usuels présents ;
- les privilèges effectifs par colonne pour `SELECT`, `INSERT`, `UPDATE` et `REFERENCES` ;
- les appartenances entre rôles API et rôles accordés.

Cette extension est nécessaire parce que les politiques RLS ne suffisent pas à déterminer si une opération est exécutable : les privilèges SQL et RLS se cumulent comme deux couches de contrôle. Le résultat doit être interprété avec les politiques, l'état RLS, les propriétaires de tables et les fonctions de sécurité.

### Matrice de tests négatifs à appliquer aux politiques corrigées

| Acteur synthétique | Opération interdite à vérifier | Résultat attendu |
|---|---|---|
| Athlète A | lire ou modifier l'inscription de l'athlète B | zéro ligne visible / mutation refusée |
| Club A | lire ou modifier un athlète du club B | zéro ligne visible / mutation refusée |
| Club suspendu, même encore lié à l'athlète | lire, insérer ou modifier | refus |
| Coach actif sans entrée roster | lire ou modifier l'inscription | refus |
| Coach autorisé sur son roster | changer approbation, paiement ou statut fédéral | refus |
| Propriétaire d'inscription | s'auto-approuver, marquer payé ou supprimer | refus |
| Utilisateur authentifié non fédéral | modifier/supprimer une inscription d'un tiers | refus |
| Compte fédéral inactif | approuver, payer, supprimer ou gérer | refus |
| Rôle `anon` | lire des inscriptions privées ou injecter des statuts sensibles | refus, sauf champs publics explicitement nécessaires |
| Personnel fédéral actif | opération de gestion permise dans le périmètre | réussite attendue |
| Organisateur indépendant approuvé | modifier une compétition étrangère ou les inscriptions d'autrui | refus |

Les tests doivent également couvrir les mises à jour partielles, les tentatives de changement des colonnes `entry_status`, `admin_approval_status`, `payment_status`, les suppressions, et la réexécution des mêmes opérations. Pour les politiques permissives, un test doit vérifier qu'aucune politique `USING (true)` ou `WITH CHECK (true)` non intentionnelle ne ré-ouvre l'accès malgré une politique restrictive plus précise.

### Limite et prochaine décision

Aucune migration corrective n'est encore écrite : les privilèges réels de la base cible doivent d'abord être collectés. Après réception des sorties, les corrections seront conçues table par table, avec une séparation explicite entre lecture, soumission, gestion opérationnelle et décisions fédérales. Les tests de fixture devront reproduire les droits réellement souhaités, puis être complétés par des tests sur une base de développement avec les rôles et fonctions de la cible. Ne pas utiliser `service_role` comme acteur de test pour valider les restrictions RLS, car ce rôle contourne normalement RLS.
