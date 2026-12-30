# G45.05 — Hiérarchie financière et immutabilité des rattachements

## Objet

Étendre les contrôles dynamiques G45 sur les périmètres hiérarchiques et l'intégrité des écritures budgétaires dans la recette PostgreSQL jetable.

## Contrôles ajoutés

Dans `scripts/schema/phase393a-g45-probes.sql` :

- un responsable de club ne peut pas réaffecter un budget à un autre club ;
- il ne peut pas modifier le créateur d'un budget ;
- les valeurs `club_id` et `created_by` restent inchangées après les tentatives refusées ;
- une ligue ne voit que les clubs de son périmètre et ne peut ni enregistrer une opération ni clôturer une période ;
- une fédération voit uniquement les clubs de sa fédération, sans capacité d'écriture ;
- une fédération distincte ne reçoit que les clubs de sa propre fédération, en lecture seule, sans accès aux clubs des autres fédérations.

Les contrôles s'exécutent avec des identités synthétiques dans le PostgreSQL temporaire reconstruit par `run-business-rehearsal.mjs`.

## Vérifications automatisées

Le test Node G45.05 vérifie la présence des scénarios dans la recette SQL. La qualification réelle dépend du résultat de la recette PostgreSQL complète sur le SHA correspondant.

## Limites

- Aucun accès à Supabase de production ni à des données réelles.
- Aucune migration réelle, publication, ni déploiement.
- Ces scénarios ne constituent pas une attestation indépendante, une preuve WORM ou une validation institutionnelle.
- La hiérarchie contrôlée est celle des fixtures synthétiques ; elle ne prouve pas l'état des comptes ni des rattachements en production.

## Résultat attendu

Toute tentative de changement d'identité budgétaire ou d'écriture hors périmètre doit faire échouer le scénario. Les lectures de ligue et de fédération doivent rester strictement limitées à leur rattachement ; une fédération étrangère doit voir son propre périmètre (et non zéro club), sans accès transversal.
