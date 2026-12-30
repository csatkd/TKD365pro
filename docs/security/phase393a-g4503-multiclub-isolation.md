# G45.03 — Contrôles de périmètre financier multi-clubs

Date : 30 décembre 2026  
Dépôt : `csatkd/TKD365pro`  
Branche : `security/phase-23-registration-documents`  
PR : #37 — ouverte, non fusionnée

## 1. Périmètre

Cette intervention ajoute des assertions de régression ciblées sur l'isolation multi-clubs du module financier. Elle ne modifie ni le schéma SQL candidat, ni les politiques RLS, ni les fonctions RPC, ni les données, ni l'interface.

## 2. Contrôles couverts par les assertions

- Chaque RPC financière d'écriture/annulation/archivage/clôture vérifie l'autorité sur le club demandé.
- Les lectures ciblées des écritures et périodes sont bornées par l'identifiant du club.
- Les budgets sont protégés par des clauses `USING` et `WITH CHECK` portant sur le même périmètre de club.
- Les écritures directes sur les transactions restent révoquées au rôle `authenticated`.
- Les identifiants de club et de créateur restent immuables lors d'une modification.
- L'interface limite le droit d'écriture au rôle club ; ligue et fédération restent en consultation.

## 3. Modification publiée

Fichier : `scripts/tests/phase393a-g45-functional.test.mjs`  
Commit : `41e9bef3147e2f5565dfbdc8fb5864596e5db2f6`

Trois tests d'assertions statiques G45.03 ont été ajoutés. Ils vérifient la présence des barrières dans le SQL candidat et le client. Ils ne constituent pas, à eux seuls, une preuve d'exécution multi-identités RLS, d'isolation réelle en base, ni de sécurité de chaque chemin API/RPC.

## 4. Validation CI

Le workflow #402, déclenché sur le commit G45.02 corrigé, avait les jobs structurel et synthétique terminés avec succès. Au dernier contrôle, le job complet restait en cours ; aucune conclusion globale n'est présumée.

Le commit G45.03 doit être qualifié par son propre workflow CI. Aucun résultat post-commit n'est présumé dans ce document.

## 5. Réserves

Aucun accès Supabase production, aucune donnée réelle, aucune migration réelle, aucun déploiement, aucune fusion ni rebase de `main`. La validation dynamique multi-rôles avec fixtures PostgreSQL éphémères demeure une étape nécessaire avant toute qualification complète de l'isolation multi-clubs.

## 6. Porte de sortie

G45.03 reste en attente de CI sur son SHA exact et d'une preuve d'exécution multi-rôles PostgreSQL éphémère. G46 demeure bloquée jusqu'à qualification complète de G45.
