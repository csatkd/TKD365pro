# TKD365 Pro — Phase 35 : reconstruction progressive du schéma

**Décision : NO-GO pour toute migration réelle.** Cette phase n'est ni un
installateur, ni une sauvegarde de production, ni un schéma complet. La seule
source métier est le dépôt Git à la révision testée. L'accès au projet Supabase
existant reste exclu. Aucun code interface, API ou modèle métier historique n'a
été remplacé.

## Inventaire et résolution

`scripts/schema/source-catalog.mjs` vérifie les fichiers des deux groupes
inventoriés en phase 34 contre les blobs Git, puis relève les limites des
instructions (commentaires imbriqués, chaînes simples et échappées, identifiants
et corps dollar-quotés). Le rapport ne contient pas de SQL, de données, ni de
corps de fonctions. Les instructions de données, blocs DO opaques, suppressions,
privilèges et requêtes sont distingués. Les collisions de noms de définitions
et références statiques manquantes sont des **candidats à examiner**, non des
erreurs PostgreSQL établies : surcharge de fonctions, SQL dynamique, relations
créées dans DO, CREATE conditionnel, différences de formatage ou ordre effectif
peuvent expliquer ces cas. Pas de parsing AST, ni d'analyse des corps ou de
l'ensemble des dépendances de types/colonnes. Les fichiers illisibles sont
isolés du catalogue; une instruction sélectionnée manquante bloque la recette.

Pour la révision de départ, 330 fichiers (263 historiques + 67 correctifs),
6 173 instructions repérées, 275 noms de tables et 191 groupes de définitions
répétées. Les variantes explicites développement/production ne sont pas
interchangeables. La référence documentaire ou la présence d'un fichier ne
prouve pas son application passée.

## Socle structurel partiel

Le manifeste `scripts/schema/approved-baseline.json` fixe 160 instructions
identifiées par fichier, type, objet et SHA-256 exact; les 23 fichiers d'origine
ne sont exécutés **ni en bloc ni en entier**. Le compilateur valide l'identité,
l'ordre des références statiques et l'absence de doublons. Il n'autorise que les
types enum, tables, index, ajouts de colonnes, une fonction d'horodatage
invoker et ses six triggers déjà présents dans le dépôt. Il n'y a pas de
relecture automatique des correctifs futurs : toute évolution du manifeste
requiert une nouvelle revue.

Ce périmètre comprend :
- les profils, ligues, clubs, athlètes, compétitions, formations et événements ;
- les inscriptions publiques, événementielles, aux compétitions et dossiers de
  clubs, leurs participants, pièces justificatives, versions et revue ;
- les liens coach-athlète, membres, affiliations, documents fédéraux et clubs ;
- les trois tables privées de journalisation, inspection et réservation de
  suppression (phases 23 et 25).

Les définitions historiques restent fidèles à leurs sources, y compris certains
anciens types, valeurs par défaut tunisiennes et champs hérités; elles ne sont
**pas** approuvées comme schéma final ivoirien. Les données de référence
(ceintures, règles et autres) doivent être reconstruites séparément après examen.
Les définitions de 28 tables public et 3 tables privées ne représentent
qu'une fraction des tables potentielles cataloguées. Aucune donnée métier,
compte, seed, règle RLS historique, accès direct Storage ou fonction
`SECURITY DEFINER` héritée n'est intégré dans ce socle. La politique temporaire
est restrictive : RLS activé sur chaque table, aucun droit applicatif et zéro
policy permissive. Le vrai RBAC et le fonctionnement de l'application ne sont
**pas** validés par cette recette négative. Les fixtures existantes phases
23–27 continuent de vérifier leurs cas synthétiques séparément.

## Exécution isolée et preuves

```sh
node --test scripts/tests/phase35-schema-reconstruction.test.mjs
node scripts/schema/run-schema-rehearsal.mjs
```

Exécution de la seconde commande uniquement comme utilisateur non-root avec
PostgreSQL >= 15 installé dans /usr/lib/postgresql. Aucun argument accepté,
aucune URL ou clé héritée, aucun service distant : cluster temporaire
(Unix socket privé, écoute TCP désactivée), rôle admin synthétique, Auth réduit
à une table de référence vide. Deux bases vierges distinctes sont construites;
leurs catalogues (colonnes, types, clés/contraintes, index, fonctions, triggers)
doivent être identiques. Les tests négatifs vérifient FK, enum, CHECK,
horodatage, absence de droits, accès RLS refusé même après octroi fictif
transactionnel, absence de données et rollback. L'arborescence temporaire est
détruite. En l'absence des binaires ou sur erreur, le verdict reste non validé.

Rapports CI (pas de SQL exécutable ni de dump) :
- `quality-results/full/phase35-source-catalog.json`
- `quality-results/full/phase35-schema-rehearsal.json`

La recette complète inclut cette étape après les tests historiques RLS, avant
les builds et le candidat. Elle n'a pas vocation à permettre un déploiement.

## Suite : réconcilier par domaines avant une recette Supabase indépendante

1. Couvrir les tables et évolutions manquantes par domaine fonctionnel;
   rapprocher les définitions répétées et les dépendances non résolues. Relever
   explicitement les défauts historiques hors Côte d'Ivoire.
2. Reconstituer les vues, fonctions et triggers après revue de sécurité (en
   particulier la fonction historique de création de profil qui utilisait des
   métadonnées utilisateur pour le rôle; ne jamais la réintroduire telle quelle).
3. Établir les grants explicites par table/role et toutes les politiques RLS,
   intégrant les durcissements 23–25; vérifier les accès positifs et négatifs
   avec les rôles et les relations réels du modèle fonctionnel.
4. Préparer séparément la configuration Storage/Auth/Realtime, les données de
   référence sans renseignements personnels et le rapprochement des contrats API.
5. Tester l'ensemble sur un nouveau projet indépendant **après autorisation**
   (aucune consultation du projet existant, aucun déploiement). Les nouveaux
   projets Supabase nécessitent une revue explicite de l'exposition Data API :
   GRANT et RLS sont deux contrôles distincts.
   Référence : https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically

Un succès local partiel ne remplace ni un schéma complet, ni la validation par
l'équipe de recette, ni l'autorisation de mise en préproduction.
