# G45.07 — Concurrence multi-session des écritures financières

## Objet

Qualifier le comportement des opérations financières lorsque deux connexions PostgreSQL indépendantes tentent d'agir simultanément sur un même club. Le banc est exécuté par `scripts/schema/run-business-rehearsal.mjs` dans le cluster PostgreSQL jetable déjà reconstruit par la CI.

## Scénarios de concurrence exécutés

- **Rejeu identique simultané :** deux sessions soumettent le même identifiant d'opération et les mêmes paramètres. Une seule transaction et une seule entrée de journal doivent exister.
- **Collision d'identifiant :** deux sessions soumettent simultanément le même identifiant avec des montants différents. Une seule opération doit être acceptée ; l'autre doit recevoir le conflit métier explicite.
- **Clôture et écriture :** une session enregistre une opération pendant qu'une autre clôture la période. L'état final doit correspondre à un ordre sérialisé cohérent : opération incluse dans la clôture, ou opération refusée comme période déjà clôturée.

Les sessions sont lancées en parallèle via des processus clients PostgreSQL distincts, et non par deux appels séquentiels dans une seule transaction. Le scénario génère un rapport `phase393a-g45-concurrency.json` indiquant les contrôles exécutés.

## Résultats déjà observés

Sur le commit `e8c1379326a32e2a0b3787883d23fb1bed9a2877`, le job « Recette structurelle métier ciblée » du workflow #427 a émis le marqueur `PHASE393A_G45_CONCURRENCY_PASSED`. Le workflow #427 a terminé ses quatre jobs avec succès. Cette observation couvre uniquement les scénarios décrits ci-dessus, dans le cluster jetable de cette exécution.

## Limites

- Le banc actuel utilise deux sessions par course ; il ne constitue pas un test de charge ni une mesure de capacité.
- L'isolation de contention entre deux clubs distincts et la libération de verrou après interruption de session ne sont pas encore démontrées par cette recette.
- Aucun résultat ne prouve une disponibilité physique, une continuité multisite, une attestation indépendante ou une qualification institutionnelle.

## Garde-fous

Toutes les identités et données sont synthétiques. Le cluster local est détruit après la recette. Aucune connexion à Supabase de production, migration réelle, publication ou déploiement n'est autorisé. La PR #37 demeure ouverte et non fusionnée.

## Critères de suite

Avant de considérer la concurrence financière comme entièrement qualifiée, ajouter et exécuter des contrôles dédiés à l'indépendance entre clubs, à la libération des verrous après abandon d'une session et à une charge concurrente bornée, tout en vérifiant les totaux et le journal d'audit.
