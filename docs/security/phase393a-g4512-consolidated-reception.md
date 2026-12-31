# G45.12 — Réception consolidée et convergence des preuves

## Objectif

Fermer les lacunes de convergence des recettes G45.07.02 à G45.11. Les recettes isolées réussies ne suffisent pas si le contrôle final ne compare pas leurs rapports, ne vérifie pas leur SHA commun ou ne tient pas compte de la suite navigateur. G45.12 rend ces conditions obligatoires dans le contrôle de réception de la PR #37.

## Preuves exigées

Les rapports suivants doivent exister dans les sorties `business` et `full`, porter exactement le SHA du checkout et être identiques octet logique / structure JSON après parsing :
- `phase393a-g45-functional.json` et `phase393a-g45-contract-ledger.json` ;
- `phase393a-g45-concurrency.json` : rejeu identique et conflit, sérialisation clôture, indépendance des verrous par club, libération après interruption, charge bornée de huit sessions ;
- `phase393a-g45-operation-races.json` : contre-écriture idempotente, somme nette nulle, archivage rejoué une seule fois et journal attendu ;
- `phase393a-g45-multiclub-concurrency.json` : deux clubs, deux acteurs, huit écritures, totaux et journaux distincts, lecture/écriture interclubs refusées ;
- `phase393a-g45-period-close-race.json` : cinq sessions d'écriture concurrentes, instantané concordant et refus après clôture.

Pour la course écriture/clôture, le nombre d'écritures acceptées dépend légitimement de l'ordonnancement des sessions. La réception compare donc les champs stables entre reconstructions, puis vérifie séparément pour chacune que les comptes acceptés/refusés sont entiers, non négatifs et totalisent cinq ; elle exige aussi que le nombre de lignes d'audit des écritures soit égal au nombre d'écritures acceptées plus l'écriture de référence, et que l'événement de clôture reste unique. Elle ne masque donc pas une divergence de SHA, de snapshot, de journal ou de refus après clôture.

La réception doit aussi exiger le succès des trois jobs amont (régression synthétique, recette PostgreSQL jetable, recette complète) et de la suite navigateur, qui couvre les contrats RPC, la liaison du budget au club/créateur et le rejeu du même identifiant après réponse incertaine.

## Garde-fous et portée

Les preuves sont exclusivement synthétiques et locales. Chaque rapport doit conserver `productionAccess: 0` et `publication: "blocked"`. Le rapport de réception doit continuer à signaler l'absence d'attestation externe et la compatibilité runtime non qualifiée. La convergence automatisée ne constitue pas une qualification de production, une preuve de persistance physique du journal, une validation de reprise après panne réelle ou une attestation institutionnelle.

Aucune connexion Supabase de production, migration réelle, déploiement, fusion ou ouverture de publication. PR #37 reste ouverte et non fusionnée ; G46 reste bloquée tant que les réserves de G45 ne sont pas levées.
