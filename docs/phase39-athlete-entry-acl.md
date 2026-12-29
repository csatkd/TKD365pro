# Phase 39 — ACL SQL minimales pour athlete_competition_entries

## Environnement et limites
- Projet audité en lecture seule : Supabase TKD365 (`qywzetccwmneankasxgs`).
- Table : `public.athlete_competition_entries`.
- PR empilée sur Phase 38.
- Migration préparée uniquement dans GitHub ; non exécutée sur TKD365.
- Aucun merge ni déploiement.

## Constat live confirmé
- ACL table-level directes : `anon` et `authenticated` avaient chacun les privilèges `SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER`.
- La table comporte 48 colonnes. Les 192 lignes de l'ancien agrégat correspondent à 48 colonnes × 4 privilèges de colonnes hérités pour chacun des deux rôles, et non à 192 colonnes distinctes.
- Aucune ACL explicite par colonne n'a été trouvée (`attacl` absent).
- Aucun grant de séquence associé au nom de la table n'a été trouvé.
- Les policies live de la table sont toutes ciblées sur `authenticated` ; aucune policy `anon` n'a été trouvée.
- Le rôle `service_role` conserve ses privilèges actuels ; la migration ne le modifie pas.

## Choix de réduction
1. Révoquer tous les privilèges directs de table de `anon`.
2. Conserver `SELECT, INSERT, UPDATE, DELETE` pour `authenticated`, car les parcours applicatifs existants utilisent PostgREST directement.
3. Révoquer de `authenticated` les privilèges non nécessaires à ces parcours : `TRUNCATE, REFERENCES, TRIGGER`.
4. Ne pas modifier les policies RLS, les rôles de service, les fonctions/RPC ou les privilèges d'autres tables dans cette phase.

## Pourquoi conserver le CRUD authentifié
L'application utilise encore des opérations directes sur cette table depuis les parcours d'inscription, de gestion staff et de synchronisation de pesée. Une révocation plus large de `UPDATE` ou `DELETE` sans migration préalable de ces parcours vers des RPC pourrait casser des fonctions métier. La RLS et les triggers restent responsables du filtrage des lignes et des champs.

## Tests
- Fixture PostgreSQL isolée vérifiant l'absence de tous les privilèges table-level pour `anon`.
- Vérifie que `authenticated` conserve SELECT/INSERT/UPDATE/DELETE.
- Vérifie que `authenticated` ne conserve pas TRUNCATE/REFERENCES/TRIGGER.
- Smoke test d'INSERT/UPDATE authentifiés et refus de SELECT/INSERT anon.

## État
- [x] Audit ACL live en lecture seule.
- [x] Migration proposée et limitée à cette table.
- [x] Fixture synthétique ajoutée au runner.
- [ ] CI complète.
- [ ] Revue humaine.
- [ ] Migration non appliquée à TKD365.
