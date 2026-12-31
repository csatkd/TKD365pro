# G45.11 — Parcours navigateur du module financier et contrats RPC

## Objectif

Compléter les recettes PostgreSQL G45.07–G45.10 par des contrôles navigateur sur l'interface compilée du module financier. Ces scénarios utilisent des réponses HTTP synthétiques et un client Supabase simulé ; ils ne prétendent pas exécuter PostgREST réel ni remplacer les recettes SQL dans PostgreSQL jetable.

## Scénarios ajoutés

### Création de budget et rejeu après réponse incertaine

- Le navigateur ouvre l'onglet Budgets et crée un budget de club.
- Le premier appel POST reçoit un délai/échec synthétique.
- L'utilisateur réessaie sans fermer le formulaire.
- Le test vérifie que le deuxième appel réutilise exactement le même identifiant et le même payload, notamment `club_id`, `created_by` et le montant.

### Contrats des mutations financières

Avec une identité de club synthétique, le navigateur déclenche :
- `g45_finance_reverse` pour une transaction ;
- `g45_finance_archive_budget` pour un budget ;
- `g45_finance_close` pour une période.

Le test vérifie les paramètres exacts transmis : club sélectionné, identifiant de l'objet, motif et année/mois de clôture.

## Portée et limites

Les tests navigateur utilisent le build réel de l'application, mais les réponses Supabase/PostgREST sont simulées par des fixtures HTTP locales en lecture/écriture contrôlée. Ils vérifient l'interface, les payloads RPC et la reprise après réponse incertaine ; ils ne prouvent pas le chemin réseau vers une instance PostgREST ni la persistance SQL réelle. Les recettes G45.07 à G45.10 assurent séparément les invariants métier dans PostgreSQL jetable.

## Critères d'acceptation

Les deux nouveaux tests doivent passer dans la suite navigateur complète sur le même SHA que les tests Node, la recette structurelle PostgreSQL et l'audit/TypeScript/build. Toute anomalie doit être corrigée avant de déclarer G45.11 qualifiée au niveau automatisé.

## Garde-fous

Données et identités fictives uniquement ; aucun accès production, aucune migration réelle, aucun déploiement. Les fixtures réseau restent locales et les tests ne publient aucune donnée. PR #37 demeure ouverte et non fusionnée ; G46 reste bloquée jusqu'à clôture complète de G45.
