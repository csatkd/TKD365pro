# G45.15 — Intégrité du palmarès des clubs

## Objectif

Empêcher la publication et l'archivage d'une compétition lorsque le journal du calcul du palmarès ne correspond pas aux lignes réellement persistées dans `club_medal_leaderboard`.

## Contrôles ajoutés

- Lecture du dernier journal `compute_club_rankings`, trié par `transitioned_at` décroissant.
- Lecture du palmarès complet de la compétition.
- Comparaison de `metadata.clubs_count` avec le nombre réel de clubs.
- Refus d'un journal absent, d'un palmarès vide, d'un nom de club manquant/dupliqué, d'un rang invalide/dupliqué ou non séquentiel, et de totaux de médailles/points négatifs ou non numériques.
- Échec fermé sur toute erreur de lecture.
- Application du contrôle avant les transitions vers `published` et `archived`.

## Tests

La suite `scripts/tests/competition-lifecycle.test.mjs` couvre le cas valide, le journal absent, le palmarès vide, le nombre de clubs incohérent, les rangs dupliqués, les noms dupliqués et les totaux invalides.

## Limites

Ce contrôle compare le dernier événement d'audit à l'état persistant courant. Il ne constitue pas une preuve cryptographique d'historique immuable et ne remplace pas une validation métier indépendante des points attribués. Les essais CI doivent rester synthétiques et locaux.

Aucun accès Supabase production, aucune migration réelle, aucun déploiement et aucune fusion ne sont autorisés par cette intervention.
