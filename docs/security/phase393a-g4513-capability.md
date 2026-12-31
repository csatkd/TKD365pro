# G45.13.01 — Sonde de capacité runtime locale

## Objectif
Établir, sur le runner CI et sur un SHA précis, si les composants nécessaires à une vraie intégration locale Frontend → HTTP/PostgREST → PostgreSQL sont disponibles.

## Périmètre strict
- Sonde en lecture seule de la disponibilité des exécutables.
- Aucun démarrage de conteneur, service ou serveur.
- Aucun accès Supabase, aucune donnée réelle, aucun secret.
- Aucune migration, publication ou modification de production.
- Le rapport est une preuve de capacité du runner, pas une preuve d'intégration applicative.

## Critère technique
La présence de PostgreSQL, Docker ou Podman ne vaut pas présence de PostgREST. Le transport PostgREST n'est considéré disponible que si l'exécutable `postgrest` est présent et répond à `--version`. Sa présence seule ne qualifie pas le runtime : un smoke test isolé devra ensuite démontrer la chaîne HTTP réelle, les JWT synthétiques, les rôles et les politiques RLS.

## Résultat attendu
Le rapport `quality-results/reception/g4513-runtime-capability.json` est lié au SHA courant. En l'absence de PostgREST, `integrationStatus` est explicitement `blocked-postgrest-binary-unavailable`. Le job CI peut réussir la sonde sans que G45.13 soit qualifiée.

## Suite conditionnelle
Si PostgREST est absent, concevoir une acquisition reproductible et vérifiable du binaire (version épinglée, checksum contrôlé, provenance documentée) avant d'ajouter le smoke test. Ne pas remplacer PostgREST par un serveur HTTP simulé et ne pas présenter ce dernier comme une intégration runtime.
