# G45.02 — Audit du périmètre financier et correction des gardes de nullité

Date : 30 décembre 2026  
Dépôt : `csatkd/TKD365pro`  
Branche : `security/phase-23-registration-documents`  
PR : #37 — maintenue ouverte et non fusionnée

## 1. Point de départ réconcilié

La tête de PR avant intervention était `d986d6d855037b4776e3c02b0c67c52623a09d9d`. Le workflow push #399 (`52836584991`) a terminé en échec. Les jobs « Recette structurelle métier ciblée » et « Régression synthétique (Node) » ont réussi ; le job « Recette automatisée complète » a échoué au contrôle TypeScript intégral.

Le journal du job complet signale quatre diagnostics TS18047 dans `src/app/club-finance/page.tsx`, lignes 233 et 465 : `unresolved` pouvait être `null` au moment de lire `club`. Les tests navigateur G45 finance/ligue ont passé (23/23 tests navigateur au total), mais cela ne remplace pas la compilation TypeScript intégrale.

## 2. Correction effectuée

- Remplacement des conditions utilisant un chaînage optionnel suivi d'un accès direct à `unresolved.club` par une garde explicite `unresolved && ...`.
- Ajout d'un test de régression vérifiant la présence de la garde non-null avant lecture de l'acteur et du club, et l'absence de l'ancienne forme fragile.
- Aucun changement de règle métier, de droits RLS, de données, de migration ou d'interface visuelle.

## 3. Périmètre audité

L'audit statique des sources G45 confirme les mécanismes déjà présents dans le candidat :
- lecture du registre filtrée par club et année ;
- liste des clubs dérivée du profil actif et de la chaîne territoriale ;
- écriture réservée au rôle club pour son club ;
- création via RPC avec identifiant stable et contrôle du rejeu ;
- interdiction de déplacer le club, l'identité ou le créateur d'une écriture ;
- correction par annulation motivée ou contre-écriture, sans suppression physique ;
- verrou transactionnel par club et refus des périodes clôturées ;
- consultation territoriale en lecture seule pour ligue/fédération dans l'interface.

Ces constats sont une revue de code et de candidat SQL, pas une preuve de déploiement ni une qualification de Supabase réel.

## 4. Vérifications et résultats

- Workflow initial #399 : échec global ; 2 jobs réussis, 2 jobs en échec, dont la réception contradictoire dépendante du job complet.
- Tests navigateur du job complet : 23/23 réussis, dont les scénarios G45 club et ligue.
- Tests synthétiques ciblés et reconstruction PostgreSQL jetable : job métier réussi.
- Après correction : la validation doit être rejouée sur le nouveau SHA ; aucun succès post-correction n'est présumé dans ce document.

## 5. Restrictions et réserves

Aucun accès Supabase production, aucune donnée réelle, aucune migration, aucun déploiement, aucun serveur réel, aucune fusion ou rebase de main. Les candidats SQL restent des artefacts de qualification isolée. Les essais multi-rôles et SQL jetables ne constituent pas une validation indépendante ni une décision institutionnelle.

## 6. Porte de sortie G45.02

G45.02 ne peut être considérée comme validée qu'après réussite de la CI complète sur le SHA corrigé, y compris TypeScript intégral, recette métier SQL jetable, tests de régression et contrôles dépendants. Toute défaillance persistante doit être instruite avant de poursuivre G45.03. G46 reste bloquée.
