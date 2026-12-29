# Phase 37 — Réconciliation structurelle et mutations PSS

**Périmètre :** PostgreSQL jetable, données fictives exclusivement. Aucun accès Supabase, aucune migration ni publication. Ce travail ne transforme pas les anciens SQL en un installateur. La Phase 36 (62 tables, 269 objets et 157 références de colonnes manquants sur 3 239 appels statiques) reste l'étalon.

## Sélection contrôlée
- 38 tables supplémentaires, 9 enums et 48 instructions additives explicitement désignées par chemin et empreinte SHA-256. Les définitions couvrent inscriptions, catégories, scores/résultats, finances compétition, notifications, calendrier, partenaires, règles et données officielles fédérales, activités de club.
- Les anciennes politiques, fonctions, DO, données et privilèges ne sont pas rejoués. Les nouvelles tables sont vides, RLS activée, aucun droit pour anon/authenticated/service_role. Les clauses IF NOT EXISTS historiques peuvent conserver une colonne déjà présente : elles ne prouvent pas l'identité de ses contraintes ou types. Les divergences restent à vérifier. Valeur de nationalité CIV adaptée pour la maquette uniquement.
- Les écarts non pris en charge ne sont pas remplacés par des stubs ou des colonnes au type supposé.

## Registre généré
La CI écrit `phase37-contract-ledger.json` : tous les écarts initiaux avec sites de code, priorité P0/P1/P2, statut et provenance indexée si disponible. Les colonnes qui deviennent visibles parce que leur table existe sont comptées séparément. Les rapports Phase 36 et 37 comparent exactement le même corpus AST. Présence ne signifie ni droit, ni signature, ni équivalence métier. Les appels dynamiques, chaînes fragmentées et sélections imbriquées demeurent hors couverture. Le fichier `phase37-pss-contract.json` rapproche les noms réels des paramètres PostgreSQL et les arguments de l'API, et liste les mutations directes historiques statiques.

## Opération atomique PSS
La proposition Phase 12 reste inchangée. Dans la maquette uniquement, la fonction existante est confiée à un rôle dédié NOLOGIN, NOINHERIT, NOBYPASSRLS, sans adhésion des rôles API, avec les seules permissions requises et search_path vide. Les mêmes politiques de périmètre restent applicables à l'exécuteur, auth.uid() reste l'identité du demandeur. Les écritures directes de score et insertions de journal sont refusées aux arbitres et super-administrateurs authentifiés ; passage obligatoire par la RPC pour cette simulation. Les tests de Phase 36 sont rejoués avec deux sondes supplémentaires de refus des mutations.

**Limites bloquantes :** des écrans et appels historiques utilisent encore la mutation directe, notamment configuration/scoring/tatami et webhook ancien sans event_id ; ils ne sont pas supprimés ou modifiés silencieusement. Il faut séparer les autorisations de configuration, transitions et scoring, et valider l'ensemble des chemins legacy avant toute migration réelle. Les autres RPC ne sont pas reconstruites par approximation. L'identité Auth/Storage managée, les contraintes historiques concurrentes, la concurrence entre fermeture et score, les tests PostgREST réels, et les intégrations métier complètes restent à qualifier.

## Reproduction
`node scripts/quality/run-quality.mjs quick` puis `node scripts/quality/run-quality.mjs full` sur environnement de CI isolé. Le job ciblé exécute aussi `node --import=./scripts/quality/guard-local-network.mjs scripts/schema/run-business-rehearsal.mjs`. Les preuves de réussite sont les rapports JSON et marqueurs de recette après destruction du cluster. Le rapport doit conserver NO-GO publication. Aucun changement de design, déploiement cPanel/VPS, ni suppression de fonctionnalité.
