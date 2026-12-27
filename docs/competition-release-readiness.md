# TKD365 Pro — Phase 5 : recette intégrée et préparation de version

## Périmètre exact

La branche d'intégration réunit les quatre propositions de développement, à partir de main `29ff74ca170cf824d7430a30725f310283de0fcb` :

| Phase | PR | Révision source | Fonction |
|---|---|---|---|
| 1 | #5 | `c1a9c95f1322efce0fefb01fcbf5f074377e4459` | Inventaire et intégrité hors ligne |
| 2 | #6 | `ad981da4c0960766ef0567d30dc59f826467d9e7` | Centre personnel des anomalies pré-compétition |
| 3 | #7 | `b931202844d7a0d28817c618e47e44c43b7e2bc1` | Command Center fiable |
| 4 | #8 | `529bfa43a0e7fe15e97830a89a2c636944b34199` | Assistant de planification |

25 fichiers uniques ont été repris à leurs SHA Git exacts avant consolidation. La seule superposition est la page `competition-command-center` : la version phase 4 contient déjà la phase 3. La branche de consolidation conserve les historiques Git des phases. Ne pas fusionner séparément les anciennes PR et cette proposition sans revoir la topologie : si la consolidation est approuvée, choisir **une seule voie d'intégration**, vérifier main et refermer/retargeter les PR devenues redondantes ensuite.

## Correction transversale de phase 5

- Inventaire local des cinq files d'actions, par compte et compétition, sans lecture des autres comptes ni modification du stockage. États pending/syncing/failed/conflict non résolus ; synced/archived exclus. Une file illisible rend le contrôle non vérifiable même si les autres files sont lisibles.
- Une décision GO serveur est suspendue en cas d'action non résolue, lecture locale impossible, déconnexion ou lecture serveur trop ancienne par rapport au dernier moment où les files locales ont été observées sans action ouverte. Le NO-GO serveur n'est jamais annulé par un inventaire local positif. Les six contrôles et le suivi personnel des anomalies restent les sources serveur existantes.
- Le Command Center conserve ses indicateurs serveur, clairement distingués du contrôle local, et l'assistant masque les estimations/bilans tant que les conditions de fiabilité ne sont pas réunies. Le relevé ou la validation doit avoir **commencé** après la vérification locale, pas seulement s'être terminé après. Les files sont contrôlées au début et à la fin de la lecture. La copie du rapport recontrôle aussi les files au clic.
- Lecture locale réévaluée toutes les 5 s, à la reprise de focus, au changement réseau et à un événement de stockage des cinq clés du compte ; changement de clé et reconnexion invalident conservativement le dernier point de référence. En cas de correction, l'opérateur relance la validation pré-compétition ou actualise le relevé du Command Center (le polling de 30 s reste actif). Aucun déblocage automatique des opérations officielles.
- Limite importante : signal de cet appareil et de ce compte uniquement, pas une garantie que les autres appareils sont synchronisés ni un verrou transactionnel ; une action créée puis résolue entre observations peut ne pas être détectée. Les états serveur et RLS restent déterminants. Les anciennes files non attribuées restent accessibles dans l'inventaire hors ligne et ne sont pas attribuées artificiellement à la compétition.

## Tests reproductibles (aucun accès réseau/base)

Depuis la racine du dépôt, avec Node.js 24 :

```sh
cd scripts
node --import ./tests/register-release-ts-resolver.mjs --test \
  ./tests/competition-offline-storage.test.mjs \
  ./tests/tatami-offline-queue.test.mjs \
  ./tests/competition-precompetition-anomalies.test.mjs \
  ./tests/competition-command-center.test.mjs \
  ./tests/competition-assistant.test.mjs \
  ./tests/competition-release-integrity.test.mjs
```

Dans un checkout complet avec dépendances installées, le raccourci est `pnpm --filter @workspace/scripts test:competition-release`. Le runner Node 24 est autonome pour ces six suites ; il n'exécute pas les scripts `check:supabase-*`. Les 98 tests antérieurs et les 15 nouveaux tests ont réussi (113/113) sur données synthétiques. Le test de 5 000 créneaux vérifie la couverture et l'absence de mutation, pas une garantie de performance sur un appareil réel.

## Matrice de recette à compléter avant publication

| Contrôle | État au 27/12/2026 |
|---|---|
| Concordance des fichiers source des 4 phases | Vérifiée par empreinte SHA |
| Tests de régression ciblés et transversal synthétique | Réussis |
| Projection d'une charge synthétique de 5 000 créneaux | Réussie |
| Compilation TypeScript et build Vite sur checkout complet | À faire (dépendances absentes du workspace d'intégration partiel) |
| Suite complète du cycle de vie + tests de sécurité/autorisation | À faire dans checkout complet |
| Recette réelle de navigation et clavier, formats 390×844, 768×1024, 1440×900 | À faire |
| Vérification des rôles et visibilité RLS (lecture seule autorisée) | À faire |
| Realtime/fraîcheur et mesures navigateur sur charge autorisée | À faire |
| Vérification de restauration et approbation explicite de publication | À faire |

Dans un checkout complet, utiliser le lockfile sans modification arbitraire et conserver les contrôles de chaîne d'approvisionnement du dépôt. Exemples de commandes de code/build (ne lancent pas de migration) :

```sh
pnpm install --frozen-lockfile
pnpm --filter @workspace/scripts test:competition-release
pnpm --filter @workspace/scripts test:competition-lifecycle
pnpm --filter @workspace/tkd365pro run typecheck
pnpm --filter @workspace/tkd365pro run typecheck:all
PORT=5000 BASE_PATH=/ NODE_ENV=production pnpm --filter @workspace/tkd365pro run build
```

Le dépôt indique des erreurs de typage préexistantes dans des pages portées : distinguer les régressions nouvelles des problèmes antérieurs, comparer les journaux main/candidat et documenter les écarts. Ne pas supprimer de contrôles de type pour masquer une régression. Ne pas injecter de secrets production dans un build de recette et ne pas changer de projet Supabase. Les commandes sont à exécuter dans un environnement de compilation autorisé, sans publication.

## Scénarios de vérification

1. Compte staff actif : choisir une compétition, lancer la validation, vérifier le nombre d'anomalies et les corrections officielles. Tester un compte non autorisé/compte désactivé et un changement rapide de compte et de compétition ; aucune donnée du périmètre précédent ne doit subsister.
2. Simuler localement les états pending, syncing, failed, conflict et un stockage inaccessible sur un jeu de test synthétique. Observer GO suspendu même avec six contrôles serveur conformes, assistant bloqué, inventaire lisible et aucune suppression. Après synchronisation simulée, observer l'attente d'un nouveau relevé, puis la reprise. Vérifier duplication ou écriture entre onglets, reconnexion et copie du bilan après expiration.
3. Vérifier les totaux du dashboard avec le planning autorisé : progression, annulations, appels, conflits, pauses ; projections avec 0/2/5/10 minutes et ambiguïté des horodatages. Ne pas saisir, valider, annuler ou déplacer un combat de production pour faire un test.
4. Contrôler sur téléphone/tablette/ordinateur : sélecteurs, défilement des tableaux, focus, affichage hors ligne, lisibilité des messages de blocage, liens des modules officiels et absence de débordement. Examiner temps de lecture, mémoire et fréquence des demandes sur une compétition autorisée.
5. Examiner le statut du compte, droits RLS et latence de lecture selon les rôles à l'aide de lectures autorisées uniquement. Ne pas exécuter des scripts qui insèrent, modifient ou effacent des données de production sans confirmation spécifique.

## Décision et publication réversible

- Statut actuel : **candidat à la recette, pas prêt à publier**. Obtenir la validation des points précédents, confirmer le contenu avec le responsable et relever le SHA exact de main et de la version publiée.
- Conserver une copie vérifiée de l'artefact publié (ou la référence du déploiement précédent) et le mécanisme de restauration de l'hébergeur. Examiner le diff final des fichiers, le build et les résultats de tests. Aucune migration n'est nécessaire pour cette proposition.
- Demander l'accord explicite de publication, puis utiliser le processus officiel du dépôt/hébergeur. Avant tout accès d'écriture à Supabase, demander une autorisation séparée ; ne pas déclencher le workflow SQL existant.
- En cas de régression, arrêter la publication si possible, revenir à l'artefact connu validé par le processus officiel et conserver les files locales non résolues. Ne jamais supprimer de données ni revenir à une sauvegarde DB sans accord spécifique. Refaire les contrôles de lecture après restauration.

Aucune action de production, fusion, publication, migration ou restauration n'a été exécutée dans cette phase.
