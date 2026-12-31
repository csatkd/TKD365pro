# G45.09 — Concurrence multi-club et cloisonnement financier

## Objectif

Vérifier que deux clubs distincts peuvent enregistrer des écritures simultanément avec des identités de club distinctes, sans partager leurs données financières ni leurs autorisations. Le scénario s'exécute dans le cluster PostgreSQL local jetable.

## Scénario

1. Créer un second compte synthétique de club rattaché à un second club de la même ligue.
2. Lancer huit appels financiers concurrents : quatre écritures pour le club A et quatre pour le club B, avec quatre sessions clientes par club.
3. Vérifier séparément les totaux financiers attendus (40 unités pour A, 80 pour B) et quatre événements de journal par club.
4. Sous l'identité du club A, tenter de lire les transactions du club B ; répéter l'opération dans l'autre sens.
5. Sous l'identité du club A, tenter de créer une écriture pour le club B ; l'opération doit échouer avec le refus métier `Finance scope denied`.

## Rapport et critères d'acceptation

Le rapport `phase393a-g45-multiclub-concurrency.json` doit enregistrer deux clubs, deux acteurs, huit écritures, les deux totaux et les deux nombres d'événements de journal. Il doit également indiquer `crossClubRead: "denied"`, `crossClubWrite: "denied"`, `productionAccess: 0` et `publication: "blocked"`.

La recette n'est acceptée que si toutes les écritures, les agrégats, les journaux et les refus interclubs sont confirmés dans la même exécution PostgreSQL jetable. Les tests Node et la recette globale doivent passer sur le même SHA.

## Garde-fous et limites

Identités et données synthétiques uniquement ; cluster détruit après exécution ; aucune base de production, migration réelle, publication ou déploiement. Ce test n'est pas un benchmark de capacité, une attestation indépendante ou une qualification institutionnelle. PR #37 demeure ouverte et non fusionnée ; G46 reste bloquée jusqu'à clôture complète de G45.
