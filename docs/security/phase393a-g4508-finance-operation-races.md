# G45.08 — Courses entre opérations financières

## Objectif

Étendre la recette G45.07 au-delà de la réservation de verrous et des écritures simples, en vérifiant l'idempotence de deux opérations financières métier concurrentes. Les scénarios utilisent des clients PostgreSQL distincts et un cluster local jetable.

## Scénarios

### Contre-écriture simultanée

1. Créer une écriture financière synthétique confirmée de 50 unités.
2. Lancer simultanément deux appels à `g45_finance_reverse` pour la même écriture et le même motif.
3. Vérifier que les deux appels retournent le même identifiant de contre-écriture.
4. Vérifier qu'une seule contre-écriture existe, que le journal contient une entrée pour l'écriture initiale et une pour la contre-écriture, et que le solde net de la paire est nul.

### Archivage simultané d'un budget

1. Créer un budget synthétique dans le périmètre du club.
2. Lancer simultanément deux appels identiques à `g45_finance_archive_budget`.
3. Vérifier que les deux appels retournent l'identifiant du même budget.
4. Vérifier que le budget est archivé et que le journal conserve exactement les deux événements attendus : création et archivage.

## Rapport et critères d'acceptation

Le rapport `phase393a-g45-operation-races.json` doit indiquer `concurrentReversal: "passed"`, `reversalEffects: 1`, `reversalNetAmount: 0`, `concurrentArchiveReplay: "passed"` et `archiveAuditRows: 2`. Le rapport doit également conserver `productionAccess: 0` et `publication: "blocked"`.

Le scénario n'est qualifié que si la recette PostgreSQL ciblée et les tests Node passent sur le même SHA. La recette globale (audit, TypeScript, compilation et navigateur) doit ensuite être vérifiée sur ce SHA avant toute conclusion de qualification automatisée.

## Garde-fous et limites

Les données, identités et montants sont synthétiques. Aucun accès à Supabase de production, aucune migration réelle, publication ou déploiement. Le cluster jetable doit être détruit à la fin de la recette. Ces essais ne constituent ni un benchmark de capacité, ni une attestation indépendante, ni une qualification de production ou institutionnelle. PR #37 reste ouverte et non fusionnée ; G46 demeure bloquée jusqu'à la clôture de G45.
