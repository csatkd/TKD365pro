# TKD365 Pro — Phase 19 : complément relationnel et droits de lecture candidats

Périmètre strict : **dépôt GitHub uniquement, aucune consultation du projet Supabase de production ou de préproduction, aucune migration ni modification de données**. La phase 18 a réussi les 26 contrôles du workflow, y compris la recette PostgreSQL de 17 tables. La phase 19 en conserve les fichiers de fixture sans modification.

## 1. Complément de schéma

La nouvelle extension `scripts/security/schema-business-fixture.sql` n'est exécutable que dans le cluster PostgreSQL jetable de la phase 18, avec marqueur distinct, base locale vide, utilisateur synthétique et garde RLS. Elle ne joue aucune migration historique entière et n'est pas une migration.

| Domaine | Tables ajoutées |
|---|---:|
| Événements et inscriptions (tkd_events, event_registrations, public_registrations) | 3 |
| Paiements (participation_fees, payment_verifications, payment_receipts, payment_status_overrides, payment_admin_audit_trail) | 5 |
| Poomsae (registrations, scores, judge_scores, round_aggregates, final_results, match_pairings, judge_assignments) | 7 |
| Kyorugi (match_pairings, judge_scores, round_aggregates, final_results) et affectations match_referee_assignments | 5 |
| Résultats, classements et PSS (competition_final_results, athlete_federal_rankings, federation_ranking_points_history, pss_data_feeds) | 4 |
| Grades et approbation des tableaux (grade_passages, bracket_approval_requests, bracket_approval_votes, bracket_disputes) | 4 |
| **Total supplémentaire** | **28** |
| **Total avec phase 18** | **45** |

19 enums supplémentaires (29 au total). Les valeurs historiques incompatibles sont séparées dans **deux types propres à la proposition** :
- `grade_approval_status` : approuvé, en révision, rejeté, soumis.
- `bracket_approval_status` : pending, under_review, approved, rejected, disputed.

Aucun DROP TYPE CASCADE ni conversion de données existantes. Les noms de types sont des propositions à valider avant toute migration. Les variantes Poomsae de 20260411 et 20260811 divergent ; la seconde sert de base de la fixture, avec ajouts identifiés. Les tableaux double élimination, panels 5/7 et identifiants de source des snapshots sont repris des correctifs identifiés. Le défaut monétaire historique TND est supprimé **dans la fixture seulement** : la devise doit être explicitement fournie. Les autres contraintes nouvelles, notamment les FK composites Poomsae et le contrôle de médaille, sont des propositions pour empêcher les associations intercompétitions. Aucune FK de résultat Kyorugi n'est inventée pour les identifiants de provenance ambiguë.

## 2. Recette d'accès : lecture minimale, refus par défaut

`schema-business-access-fixture.sql` constitue uniquement une expérience PostgreSQL de politiques RLS avec un substitut local d'Auth. Pas de SECURITY DEFINER, pas de rôle avec BYPASSRLS ou LOGIN, pas de fonctions publiques, pas de service_role privilégié. RLS activée et forcée sur les 45 tables. L'admin local de la fixture initialise des données fictives; jamais un utilisateur métier.

| Rôle synthétique / relation | Lecture autorisée dans la recette |
|---|---|
| Profil actif, non verrouillé, non organisateur indépendant | Identité minimale de son propre profil uniquement |
| Club | IDs des athlètes de son UUID club, inscriptions au lien vérifié, montants/statuts des frais avec lien athlète cohérent |
| Athlète | Identifiants propres, inscriptions vérifiées et frais propres concordants |
| Arbitre Poomsae | Ses affectations, IDs et état des matches du couple compétition/tatami assigné |
| Arbitre Kyorugi | Ses affectations et IDs/état des matches assignés exactement |
| Autre, anonyme, service_role de fixture, non affecté, inactif, verrouillé, organisateur indépendant | Aucun accès aux données métier |

Les neuf tables ouvertes en lecture ont uniquement des **GRANT SELECT par colonne**, jamais SELECT sur la table entière. Les champs nominatifs, notes, emails, téléphones, documents, références de paiement, flux PSS et scores bruts ne sont pas exposés. Les tests vérifient deux clubs de même nom, les liaisons absentes, non vérifiées et contradictoires, les identités inexistantes, les juges non affectés et les périmètres compétition/tatami. Toutes les écritures des rôles clients sont refusées. Les résultats et classements publics restent fermés dans la fixture : les protections applicatives actuelles ne sont pas remplacées et les règles effectives de publication restent à réconcilier avant exposition.

La politique candidate ne sert **pas** de matrice de droits de production : le substitut auth.uid est uniquement utilisable dans ce cluster privé; les droits fédéraux, organisateurs, arbitres/score atomique, affichage public et Storage nécessiteront validation par cas d'usage.

## 3. Cartographie des consommateurs

`scripts/release/run-schema-consumer-inventory.mjs` inventorie les appels littéraux .from/.rpc dans les fichiers JS/TS suivis par Git des deux applications actives (pas les anciennes arborescences ni les fichiers ignorés). Les relations candidates sont classées : présentes dans une fixture, mentionnées dans un CREATE TABLE historique, dans un CREATE VIEW/MATERIALIZED VIEW historique (classe distincte), ou définition non retrouvée dans les sources SQL inventoriées. RPC et stockage sont signalés mais non validés; les noms de buckets avec tirets sont reconnus lorsqu'ils suivent explicitement .storage.from. Huit écrans réels, vérifiés au SHA de phase 18, fournissent des ancres de régression. Toute suppression d'un appel attendu doit être revue avec l'ancre.

Les résultats sont heuristiques : méthodes non-Supabase, commentaires, vues générées dynamiquement, identifiants complexes, appels dynamiques/indirects et fonctions hors des répertoires SQL inventoriés peuvent fausser la couverture. Les rapports ne contiennent que noms d'objets, fichiers et catégories, aucun extrait de SQL ni secret. La CI produit les chiffres du checkout complet, pas ceux du workspace local partiel.

**Blocage attesté :** `accreditation_badges` et `accreditation_scan_logs` sont utilisées par `accreditation-scan/page.tsx` et référencées par les correctifs d'accès, mais aucun CREATE TABLE n'est retrouvé dans les 328 SQL historiques. Il faut compléter la provenance depuis le dépôt (incluant historiques/contrats typés), puis valider les colonnes, le cycle des scans et les liens de club. Aucun modèle inventé n'est publié. Les dossiers collectifs, casse, résultats/bracket_matches, match_scores, Storage, Auth réel, RPC et vues non couverts restent à réconcilier. Les classements historiques par nom posent également un problème d'homonymie qui ne peut être résolu sans arbitrage des identifiants de référence.

## 4. Qualité et préparation ultérieure

- 28 contrôles du plan complet, dont inventaire des consommateurs et recette métier additionnels.
- Nouveau job précoce `schema-contract` : inventaires et fixtures isolés, avant les étapes longues de build/navigateur. Il utilise l'environnement nettoyé et le garde réseau. Le plan complet réexécute ces contrôles.
- Recette : 45 tables, 29 enums, 9 politiques de lecture avec privilèges de colonnes, 14 identités/scénarios; contraintes de statut, panel invalide, FK intercompétitions, devise obligatoire, unicité snapshot, contrôles d'écriture et de lecture sensible.
- Les données fictives sont détruites en fin de recette. Aucune connexion externe, aucun changement Supabase.
- Phase suivante : reconstruire les objets manquants à partir de preuves du dépôt, cartographier les RPC et la visibilité des résultats, puis préparer une vraie suite de tests de politiques et des migrations versionnées via Supabase CLI. Obtenir une autorisation séparée avant toute écriture de préproduction.
