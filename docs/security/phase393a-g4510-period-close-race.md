# G45.10 — Sérialisation de clôture sous écritures concurrentes

## Objectif

Vérifier que la clôture mensuelle d'un club est sérialisée avec plusieurs écritures simultanées et que l'instantané comptable ne contient ni omission ni écriture postérieure à la clôture.

## Scénario

1. Enregistrer une écriture confirmée de référence dans une période historique ouverte.
2. Lancer cinq sessions clientes distinctes qui tentent d'enregistrer des écritures dans la même période, en parallèle avec un appel à `g45_finance_close`.
3. Accepter les écritures terminées avant la clôture ; les autres doivent être refusées explicitement comme période clôturée.
4. Recalculer depuis les transactions confirmées le nombre d'écritures, les revenus et les dépenses, puis comparer ces valeurs à l'instantané immuable de clôture.
5. Vérifier le journal d'audit des écritures effectivement acceptées et l'événement de clôture.
6. Tenter une nouvelle écriture après clôture ; elle doit être refusée.

## Rapport et critères d'acceptation

Le rapport `phase393a-g45-period-close-race.json` doit présenter le nombre de sessions concurrentes, les écritures acceptées et refusées, `snapshotConcordance: "passed"`, les nombres d'événements de journal attendus et `postClosureWrite: "denied"`. Le rapport reste synthétique, avec `productionAccess: 0` et `publication: "blocked"`.

La recette PostgreSQL ciblée doit réussir sur le même SHA que les tests Node. La recette globale (audit, TypeScript, compilation et navigateur) doit également être réussie avant de déclarer G45.10 qualifiée au niveau automatisé.

## Garde-fous et limites

Les identités, montants et écritures sont fictifs ; le cluster PostgreSQL est local et détruit après exécution. Aucune base de production, migration réelle, publication ou déploiement. Ce test ne constitue ni un benchmark de capacité, ni une attestation indépendante, ni une qualification institutionnelle. PR #37 reste ouverte et non fusionnée ; G46 demeure bloquée jusqu'à la clôture complète de G45.
