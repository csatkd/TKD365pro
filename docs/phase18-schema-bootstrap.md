# Phase 18 — Inventaire SQL et socle relationnel jetable

**Périmètre : dépôt Git uniquement. Aucun accès à TKD365 (production), aucune écriture sur TKD365pro-dev, aucun déploiement.**

À la suite du constat de préproduction de la phase 17 (schéma public vide), il faut reconstruire une base propre plutôt que rejouer les scripts archivés. Le présent lot ne modifie ni l'application métier ni la charte graphique, ne copie aucune donnée historique et ne réactive aucun service IA payant.

## 1. Inventaire verrouillé

Le scanner lit exclusivement les fichiers SQL directs de `.migration-backup/supabase/migrations` (263) et `supabase/fixes` (65), sans les exécuter. Les empreintes SHA-256, tailles, chemins et marqueurs lexicaux sont vérifiés par le verrou `schema18-source-lock.json`. Une modification d'un fichier source entraîne un échec explicite. Le rapport de CI n'exporte ni contenu SQL, ni valeurs littérales.

| Indicateur heuristique | Nombre |
|---|---:|
| Fichiers | 328 |
| Octets | 2 166 464 |
| Noms candidats CREATE TABLE | 275 |
| Noms candidats CREATE TYPE AS ENUM | 133 |
| Marqueurs destructifs (DROP, TRUNCATE, DELETE FROM) | 269 |
| Marqueurs d'écriture | 120 |
| Marqueurs de privilèges/politiques | 266 |
| SECURITY DEFINER | 106 |
| Marqueurs procéduraux | 255 |
| Blocs dollar-quoted ou opaques | 252 |
| Références auth/storage | 159 |
| Références réseau/planification/coffre | 4 |

Les nombres ne constituent pas une analyse sémantique : un DROP POLICY idempotent est aussi un marqueur destructif et un bloc dollar-quoted peut être un littéral plutôt qu'un programme. L'analyse ne découvre pas tous les SQL dynamiques et identifiants complexes. Tous les scripts doivent être revus individuellement avant toute migration. L'inventaire des noms compare les déclarations CREATE, pas la version effective d'un objet.

Conflit repéré : `public.approval_status` a deux ensembles incompatibles de valeurs dans les sources historiques (workflow de passage de grades et workflow d'approbation des tableaux). Ne pas supprimer/recréer le type. Réconcilier le modèle et ses consommateurs après validation métier. Le socle ne crée ni ce type, ni `bracket_approval_requests`, ni la FK correspondante.

## 2. Proposition relationnelle locale, non déployable

`scripts/security/schema-core-fixture.sql` est une proposition **partielle** pour PostgreSQL 15+, explicitement hors des migrations actives.
Elle combine des CREATE TABLE/TYPE archivés, des ajouts sélectionnés et des index; les sources sont indiquées dans le fichier.
Le garde refuse une base autre que la fixture nommée, un utilisateur autre que son administrateur synthétique, une session réseau, une base publique non vide ou l'absence du marqueur de session. Ces contrôles renforcent l'isolation, ils ne rendent pas le script apte à la production.

| Domaine | Tables candidates |
|---|---|
| Identité et structure | user_profiles, ligues, clubs, athletes, belt_config |
| Compétition et règles | competitions, competition_rule_profiles, competition_categories, category_template_sets, category_template_set_items |
| Inscriptions et pesée | athlete_competition_entries, kyorugi_registrations, athlete_weigh_ins |
| Tirage et tatami | competition_brackets, tatami_sessions, tatami_match_slots |
| Cycle | competition_workflow_states |

17 tables, 10 enums, dont les sept objets prioritaires du contrôle de phase 17. Ce n'est pas une preuve de compatibilité complète des écrans, contrats API, rôles ou événements Realtime. Les valeurs par défaut historiques de pays/fédération sont neutralisées **dans la fixture seulement**, sans enregistrer de pays ou fédération fictifs dans un environnement réel. Aucun compte réel, aucune inscription réelle.

La proposition est volontairement fermée : RLS activée et forcée sur chaque table, aucun GRANT métier, aucun accès anon/authenticated/service_role, aucune politique ou fonction importée. L'administrateur fictif sert uniquement à vérifier les contraintes dans un cluster isolé. Ce n'est pas un modèle d'autorisation fonctionnel. Ne pas ajouter de politique permissive pour rendre les tests verts.

## 3. Contrôles automatisés

- `node scripts/release/run-schema-inventory.mjs` : lecture locale, verrou source, rapport dans quality-results/full.
- `node scripts/security/run-schema-core-fixture.mjs` : cluster PostgreSQL temporaire, utilisateur non root, socket Unix privé, aucun port TCP, aucun identifiant hérité, authentification fictive.
- Le garde est testé avant chargement et après chargement. Vérification du nombre d'objets, des tables vides, RLS forcée, absence de privilèges pour les trois rôles, absence de politiques et fonctions publiques. Insertion de données synthétiques exclusivement, intégrité référentielle, unicité licence et workflow, contrôle de statut, refus de lecture et écriture client.
- Toutes les données de la fixture sont supprimées à la fin. Pas de base distante; l'échec ou l'absence de PostgreSQL est un échec du contrôle.
- Les deux étapes bloquantes sont intégrées au pipeline complet (26 étapes). Elles ne remplacent aucun contrôle de phase antérieure.

## 4. Étapes restant obligatoires avant préproduction

1. Réconcilier les autres objets (Poomsae, résultats, classement, arbitrage, PSS, agréments, paiements, vues, RPC, stockage, Auth et publication Realtime), ainsi que les changements de colonnes/contraintes/types dans les archives.
2. Cartographier chaque consommateur actuel et les dépendances. Les 275 noms candidats n'équivalent pas à 275 tables finales.
3. Définir les politiques de moindre privilège et les GRANT explicites par rôle; les vérifier avec les tests d'isolation interclubs et multi-opérateurs, y compris les fonctions SECURITY DEFINER, Storage et accès anonymes.
4. Préparer un lot de migrations versionnées via la CLI Supabase sur une base locale, avec tests de création à partir de zéro et de mises à niveau. Sauvegarde/restauration et plan de rollback vérifiés.
5. Obtenir une autorisation distincte avant toute écriture sur TKD365pro-dev. La production n'est pas consultée. Ne jamais prendre cette fixture comme migration de production.

Références Supabase : [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security), [sécuriser la Data API](https://supabase.com/docs/guides/api/securing-your-api).

Suite : [phase 19 — complément métier et accès candidats](phase19-business-schema.md).
La fixture de phase 18 reste inchangée ; la nouvelle extension locale possède
son propre garde, ses tests et ses limites.
