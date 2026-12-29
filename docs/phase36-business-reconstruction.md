# TKD365 Pro — Phase 36 : reconstruction métier progressive

**NO-GO pour une installation réelle.** Travail exclusivement sur le dépôt Git,
sans accès au projet Supabase existant ni déploiement. Les interfaces, l'API
et le workflow de livraison sont conservés.

## Structure et provenance

Le manifeste Phase 35 (31 tables) reste intact. Le manifeste
`scripts/schema/phase36-structure.json` ajoute 162 instructions identifiées
par SHA-256 (31 tables, 96 index, 31 ajouts de colonnes et 4 enums). Six
déclarations enum supplémentaires sont extraites textuellement de blocs DO
identifiés par SHA-256; le bloc complet n'est jamais exécuté. Le compilateur
refuse tout changement d'empreinte, variante explicite ou dépendance de
relation non satisfaite, et permet une clé étrangère autoréférentielle.
Cela donne 62 tables et 39 types enum (structure partielle).

Le périmètre inclut les pesées, tableaux et plans de tatamis, flux PSS,
notifications et audit de workflow, pairages Kyorugi/Poomsae/Cassé, inscriptions
et notes Poomsae/Cassé, résultats, classements et instantanés d'archivage.
Les variantes concurrentes restent à réconcilier (notamment les deux versions
de `poomsae_registrations`, ici la déclaration du workflow d'août 2026).
Le schéma PostgreSQL local ne prétend pas reproduire toute l'instance Supabase.

La recette modifie les valeurs par défaut pays/fédération et nationalité
uniquement sur le modèle vide, selon `src/lib/countryProfile.ts` et
`club-competition-registration/page.tsx`. Aucune donnée de référence officielle
n'est inventée et aucune ligne historique n'est copiée.

## Sécurité et modèles d'accès testés

`phase36-authorization.sql` est une proposition de **recette**,
pas une migration à pousser. Sur le modèle vide, RLS reste activé sur toutes
les tables. La plupart restent fermées. Neuf tables ont un accès déterminé
par compte actif, rôle et relation métier :
- profil propre, lecture de colonnes utiles au RPC seulement ;
- lecture des inscriptions par fédération/super-admin, ligue responsable,
  club correspondant ou athlète lié au compte ;
- lecture des pesées staff/athlète, lecture du workflow et des tirages staff ;
- arbitrage lié au combat assigné, à la compétition et à la phase scoring ;
- résultats publics : projection minimale, état published **et** workflow
  publié ou archivé, sans notes privées.

Les fonctions de contrôle sont dans un schéma privé, avec search_path vide et
grants d'exécution explicites. Elles ne prennent pas d'identité arbitraire :
`auth.uid()` représente le compte. La simulation locale ne constitue pas un
test de JWT, PostgREST, Storage ni Realtime. Le rôle ligue reste conservateur
(créateur de la compétition) en attendant la réconciliation territoriale.
Les fonctions métier historiques non revues restent bloquées.

Le RPC invoker proposé en Phase 12 est véritablement exercé sur les tables
reconstruites : la variable de source du score utilise le type de la colonne,
au lieu de passer un texte à un enum PostgreSQL. La signature d'appel ne
change pas. La contrainte d'unicité compétition/tatami est ajoutée uniquement
au modèle vide. Les tests vérifient les rôles, le rejeu idempotent,
les conflits, l'absence de modification inter-compétition et la fermeture.
Les autorisations directes de mise à jour du score et d'ajout de journal
restent nécessaires au modèle invoker : une voie RPC exclusive et les
déclencheurs réels de clôture doivent encore être réconciliés avant publication.
La simulation change les phases via le propriétaire du modèle pour tester
la visibilité et la fermeture; ce n'est pas une recette des transitions
métier API de bout en bout. Aucun nouveau résultat réel n'est écrit.

## Contrats statiques et preuves

Après installation verrouillée des dépendances, l'analyse AST TypeScript
lit les sources Git frontend/API et relève les appels littéraux .from/.rpc
pour les récepteurs explicitement reconnus, colonnes simples de chaînes,
filtres, tris et écritures littérales. Pas de requête réseau, pas de lecture
de données, pas de validation des arguments RPC, chemins dynamiques ou
syntaxe PostgREST imbriquée. Les écarts d'objets/colonnes sont recensés et
ne sont pas effacés par l'octroi de droits. Les colonnes critiques du PSS
et le RPC doivent, eux, exister. Les fichiers JSON de rapport ne contiennent
que noms d'objets, positions source, compteurs et états.

Exécution via `node scripts/quality/run-quality.mjs full`, sur
PostgreSQL >=15 (cluster jetable sur socket Unix sans écoute TCP).
Le runner ne lit ni URL ni secret; les données d'essai sont annulées et le
cluster est détruit. Les rapports `phase36-business-rehearsal.json` et
`phase36-contract-gap-report.json` sont dans l'artefact de qualité complet.
Les tests rapides seuls ne prouvent pas l'exécution PostgreSQL. Un job ciblé indépendant, après la régression rapide, permet également de consulter les preuves de reconstruction métier sans attendre les builds et la recette navigateur; le contrôle complet demeure obligatoire.

## Suite

Étendre les tables et variantes nécessaires à partir des écarts réellement
observés, consolider les mutations et droits de l'API, les déclencheurs
d'inscription/pesée ainsi que les fonctions de résultat/ranking et les
contrats PostgREST complets. L'authentification et le stockage gérés par
Supabase restent à tester sur un projet indépendant après autorisation.
Les GRANT Data API et les policies RLS doivent être validés séparément.
Référence : https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
