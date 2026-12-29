# Phase 35 — audit des ACL applicatives des inscriptions de compétition

**État :** migration candidate préparée, non exécutée.  
**Base examinée :** projet Supabase TKD365, contrôle metadata/ACL en lecture seule du 29 décembre 2026.  
**Branche :** `security/phase35-competition-acl-20261229`.

## 1. Résultat ACL confirmé

Les ACL brutes des cinq tables étaient identiques :

```
{postgres=arwdDxtm/postgres,
 anon=arwdDxtm/postgres,
 authenticated=arwdDxtm/postgres,
 service_role=arwdDxtm/postgres}
```

Les privilèges effectifs de `anon` et `authenticated` étaient donc tous vrais pour SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES et TRIGGER. Aucun ACL de colonne explicite n'a été relevé. Le schéma `public` accorde USAGE à anon et authenticated, sans CREATE à ces rôles.

Les privilèges excessifs à retirer en priorité sont TRUNCATE, REFERENCES et TRIGGER pour les deux rôles API, ainsi que les opérations anon non nécessaires sur les tables privées.

## 2. Appels applicatifs vérifiés

Les appels actifs examinés comprennent notamment :

| Table | Lecture | Insertion | Mise à jour | Suppression |
|---|---|---|---|---|
| `competitions` | public et authentifié | administration authentifiée | administration authentifiée | administration authentifiée |
| `competition_categories` | public et authentifié | administration authentifiée | administration authentifiée | administration authentifiée |
| `athlete_competition_entries` | athlète / panneau fédéral | formulaires authentifiés | panneau fédéral et suivi | écrans d'administration/inscriptions |
| `kyorugi_registrations` | écran Kyorugi | formulaire Kyorugi | changement de statut Kyorugi | aucun appel actif trouvé dans les fichiers recherchés |
| `competition_public_entries` | confirmation et consultation publique / revue | formulaire public | revue authentifiée à préserver | aucun appel actif trouvé dans les fichiers recherchés |

Exemples concrets dans le dépôt :
- `athlete-competition-registration-form/page.tsx` et `athlete-competition-self-registration/page.tsx` insèrent dans `athlete_competition_entries`.
- `federation-competition-registrations/page.tsx` lit et met à jour les inscriptions.
- `athlete-registration/page.tsx` et `staff-event-registration/page.tsx` suppriment des inscriptions.
- `kyorugi/page.tsx` lit, insère et met à jour `kyorugi_registrations`.
- `competition-admin/page.tsx` et `competition-management/page.tsx` utilisent le CRUD sur `competitions` et `competition_categories`.
- `competition-entry/page.tsx` soumet et relit les inscriptions publiques.

Cet inventaire est ciblé sur les références actives retrouvées et ne prétend pas remplacer une recherche exhaustive de chaque chemin d'exécution, route API, tâche planifiée ou code externe.

## 3. Ajustement public nécessaire

Le formulaire public envoyait explicitement `entry_status` et `payment_status`. Les valeurs par défaut réelles de la base sont respectivement `pending` et `unpaid`.

Le code a donc été ajusté pour ne plus envoyer ces deux champs. La migration candidate :
- accorde à `anon` uniquement SELECT sur `competitions` et `competition_categories` ;
- accorde à `anon` INSERT uniquement sur les colonnes de saisie du formulaire public, sans les colonnes de statut ;
- accorde à `anon` SELECT uniquement sur les colonnes nécessaires au retour de confirmation et à la consultation ;
- n'accorde aucune mutation anonyme sur les quatre autres tables ;
- conserve les opérations DML authentifiées identifiées dans les écrans actifs, mais retire leurs privilèges non-DML excessifs.

**Réserve financière à traiter avant application :** la migration candidate conserve l'INSERT public sur `entry_fee`, car le formulaire actif l'envoie et la colonne a un défaut `0`. Cette valeur est fournie par le navigateur et ne constitue donc pas une source de vérité. Un client malveillant peut tenter de la modifier ; la Phase 35 ne doit pas être présentée comme une protection contre la fraude au montant. Avant mise en production, déplacer le calcul/contrôle du montant dans une RPC ou un trigger serveur à partir de la catégorie réelle, puis retirer `entry_fee` des colonnes INSERT accessibles à `anon`.

La politique RLS anonyme `entries_anon_read_just_created` fondée sur `created_at = now()` reste une limite : le droit SELECT accordé aux colonnes n'autorise pas à lui seul la consultation ultérieure d'une inscription. La consultation par code/email doit être revue séparément avec une politique ou RPC à divulgation minimale.

## 4. Limites de sécurité — ne pas confondre ACL et RLS

La migration ne corrige volontairement aucune politique RLS. Les défauts déjà confirmés restent bloquants :
- `kyorugi_registrations.auth_write_kyorugi_reg` autorise ALL pour authenticated avec des expressions true ;
- `athlete_competition_entries` permet des mutations via `ap_can_read_athlete`, ce qui confond accès au dossier et décision fédérale ;
- `competition_public_entries` possède plusieurs politiques INSERT publiques avec `WITH CHECK (true)` ;
- `competitions` possède des politiques SELECT permissives chevauchantes.

Le GRANT authentifié reste un droit de table et n'isole pas les colonnes sensibles. Une phase RLS distincte doit restreindre les acteurs, les lignes et les champs de statut/paiement/approbation. Ne pas considérer cette Phase 35 comme une correction complète des risques.

## 5. Migration candidate

Fichier : `supabase/fixes/20261229_phase35_competition_acl_hardening.sql`.

Elle est transactionnelle et limitée aux ACL des cinq tables. Elle ne modifie aucune ligne, politique, fonction, trigger ou schéma. Elle n'a pas été exécutée sur TKD365. Avant tout déploiement, faire passer les tests de non-régression sur une base isolée puis sur une base de développement, notamment les retours `INSERT ... SELECT`, les rôles anon/authenticated et les écrans de suppression.

**Aucune exécution Supabase, fusion ou publication n'a été effectuée.**
