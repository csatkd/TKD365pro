# Phase 7 — Corrections TypeScript et optimisation des files

Cette phase prolonge la consolidation (#9) et le pipeline qualité (#10), sans modifier le schéma, les données, le routage, les permissions, les styles ni les migrations.

## Diagnostic reproductible

Le [passage GitHub Actions de phase 6](https://github.com/csatkd/TKD365pro/actions/runs/52034862681) a réussi 14 des 15 contrôles complets : installation figée, audit haut/critique, types des bibliothèques/web/API, cycle compétition (191 tests), droits API (8), permissions fédérales (3), exports (32), builds Vite et API, Chromium et 8 tests navigateur. Les 120 tests rapides ont également réussi. Le contrôle intégral TypeScript a signalé huit erreurs : une référence au catalogue possiblement absent et sept références au profil/guide de démarrage possiblement absents.

## Changements

- Catalogue rattaché explicitement à son propriétaire : aucun catalogue mis en cache d'un autre compte n'est rendu. Le guide attend un profil et un guide réellement présents et la clé de progression du compte/rôle chargé. Pas d'assertion non-null ajoutée ni d'exclusion du compilateur.
- Étapes de démarrage dédupliquées lors de leur lecture/sauvegarde, en conservant les clés locales et le format existant. Lecture non destructive ; pas de migration.
- Groupement des créneaux par tatami en un seul passage, dates de tri précalculées, index des compteurs et sessions non fermées. Horaires invalides après les horaires valides ; priorité d'appel préservée. Tri déterministe, sans modifier les objets source.
- Un appel est vérifiable uniquement si explicitement nul ou si sa date est interprétable. Un appel inconnu ne produit pas un faux appel confirmé. Les files concernées signalent les informations indéterminées ; un conflit ou horaire manquant empêche de présenter un ordre non vérifié comme fiable. Les créneaux historiques sans information d'appel n'empêchent pas la vérification des appels actuels. Même règle appliquée à l'assistant de compétition.
- Neuf nouveaux tests autonomes, dont un lot synthétique de 10 000 créneaux sur 100 tatamis. Suite de démarrage guidé ajoutée au plan complet ; un test navigateur supplémentaire contrôle l'état d'appel invalide.

## Mesures locales (données synthétiques uniquement)

129/129 tests ciblés réussis dans chacun des fuseaux Africa/Abidjan et America/New_York, avec les protections réseau du pipeline.

Microbenchmark local du seul calcul buildTatamiQueues : 10 000 créneaux avec horaires valides, 100 tatamis, même résultat avant/après, Node 24, 15 mesures par version après préchauffage, médianes ~31,6 ms avant et ~4,5 ms après (environ 7× dans ce scénario). Mesure indicative, pas une promesse de latence réelle : le rendu, le réseau et la base ne sont pas inclus.

## Contrôle et publication

Consulter le passage GitHub Actions associé à la PR de phase 7 pour le nouveau verdict du contrôle TypeScript intégral, l'installation figée, les builds et la recette Chromium. Les vérifications locales dans le workspace partiel ne remplacent pas ces contrôles. Les scripts rapides et complets utilisent des fixtures et n'exécutent aucun déploiement, migration ni script Supabase.

La phase 7 est empilée sur la phase 6 : attendre la validation puis intégrer les PR dans l'ordre #9, #10, phase 7 (retargeter chacune après fusion de sa base). Les vrais droits RLS et la recette terrain nécessitent une validation séparée et une autorisation explicite avant publication.
