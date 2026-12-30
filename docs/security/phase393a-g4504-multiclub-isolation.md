# G45.04 — Isolation financière multi-clubs

## Objet

Renforcer la recette PostgreSQL jetable G45 par des contrôles d'accès croisés sur les budgets, les périodes comptables et les clôtures, en complément des scénarios existants sur les transactions et les badges.

## Contrôles ajoutés

Dans `scripts/schema/phase393a-g45-probes.sql`, le responsable synthétique du club B vérifie désormais qu'il ne peut pas :
- lire le budget du club A ;
- lire les périodes comptables du club A ;
- clôturer une période du club A ;
- créer un budget rattaché au club A.

Le scénario vérifie également que la liste de périmètre financier ne retourne que le club B avec capacité d'écriture. Les contrôles s'exécutent dans le cluster PostgreSQL temporaire déjà construit par `run-business-rehearsal.mjs`, sous le rôle `authenticated` et avec des identités synthétiques.

Le test Node G45.04 vérifie la présence de ces assertions dans la recette SQL.

## Portée et limites

- Aucune donnée réelle ni aucun compte de production.
- Aucune migration, publication ou modification de Supabase.
- Les contrôles portent sur le schéma candidat G45 reconstruit localement ; ils ne constituent pas une preuve de déploiement ni une attestation indépendante.
- La recette complète doit réussir sur le SHA exact avant toute qualification de G45.

## Résultat attendu

Les accès inter-clubs doivent être refusés au niveau des politiques et fonctions PostgreSQL. Toute divergence fait échouer la recette complète et maintient le NO-GO.
