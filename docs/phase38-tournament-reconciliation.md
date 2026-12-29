# Phase 38 — Tournois, pointage et recette isolée

## Point de départ vérifié

PR 30, branche `security/phase-23-registration-documents`, révision Phase 37.6
`38eb11fb81083bb93c262acce23ec5a0ae596f5e`. Les trois jobs du
[run GitHub 52406066007](https://github.com/csatkd/TKD365pro/actions/runs/52406066007)
ont réussi. Le registre de contrats de l'artifact 18094279550 indique 3 244 sites,
2 498 correspondances, 164 objets et 67 références de colonnes manquants.
Ces chiffres sont ceux d'une reconstruction partielle, pas du système de production.

## Livrables

- Manifeste Phase 38 : 24 tables historiques (approbations, litiges, tirages,
  poules, planification, affectations, événements et pointage), 12 types enum et
  23 ajouts individuels de colonnes. Chaque extrait est contrôlé par son origine
  et SHA-256 ; aucune ancienne politique, donnée ou fonction n'est rejouée.
- Le premier passage PostgreSQL (run 52407942311) a confirmé 25 objets et 22 références initiales résolus, 140 objets et 49 références résiduels ; une nouvelle colonne P0 (event_checkins.holder_role) a été détectée et son ajout historique, avec CHECK, est désormais inclus. La relation accreditation_badges reste sans définition indexée : son FK n’est pas fabriquée. Les 23 tables structurelles hors pointage restent fermées aux rôles API.
  La présence d'une table ne constitue pas une validation fonctionnelle.
- Pointage Jour J : RPC dédiée avec identité authentifiée, rôle et compétition
  vérifiés, correspondance inscription/discipline, refus des mutations directes,
  journal de reçus non accessible aux rôles API, contrôle de concurrence et rejeu
  idempotent. Les dates serveur représentent la réception du pointage et non
  l'heure prétendue par un terminal hors ligne.
- Frontend : journal local avant envoi, même en ligne, reprise d'un envoi
  interrompu, isolation des comptes, traitement explicite des conflits et
  validation de la réponse serveur. Les anciens éléments du journal sont
  soumis aux nouvelles vérifications, pas automatiquement réattribués.
- PostgreSQL : scénarios synthétiques ligue propriétaire/autre ligue,
  fédération active/inactive, arbitre, club, athlète, anonyme, deux compétitions,
  deux types d'inscription, tentative de rejeu modifié et conflit concurrent.
  Les données de test sont annulées et le cluster jetable détruit.
- Recette cPanel/VPS : la configuration privée permet une paire optionnelle
  CRON_SECRET / TKD365_CRON_USER_ID ; présence partielle interdite, identifiants
  ou secrets interdits dans le paquet public. Les deux layouts sont testés
  sur des configurations fictives.

## Exécution et preuves

`node scripts/quality/run-quality.mjs quick` : 453 tests réussis localement.
Les autres contrôles sont exécutés sur la PR par le workflow de qualité.
Consulter les rapports associés à la révision exacte et notamment
`phase38-reconciliation.json` et `phase38-contract-ledger.json`.
Le registre calcule les écarts avant/après sur le même scan : objets résolus,
colonnes initiales résolues, colonnes nouvellement visibles mais manquantes,
et classification résiduelle P0/P1/P2. Les nouveaux contrats frontend peuvent
faire varier le dénominateur. Comparer les résultats sans assimiler le nombre
de DDL au nombre de contrats résolus.

## Limites et décision de recette

La Phase 38 n'autorise ni migration, ni fusion, ni déploiement. Aucun accès
à Supabase production. Les autres RPC historiques ne sont pas réactivées
sans audit de leurs effets et des autorisations ; les écarts non résolus
restent bloquants pour une publication générale. L'identité visuelle et les
deux cibles d'hébergement restent inchangées. La recette réelle avec opérateurs,
un projet Supabase distinct, des terminaux séparés et des identifiants de test
n'a pas été réalisée. Avant toute ouverture, vérifier les files existantes,
les droits sur le vrai schéma de recette, la politique de conservation des
reçus et les parcours complets d'inscription, de pesée, de combat et de
publication des résultats. Les candidats SQL demeurent des propositions
à examiner dans un environnement spécifiquement autorisé.
