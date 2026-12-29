# Phase 38.3 — Validation des résultats, réclamations et décisions sportives

Base GitHub : PR 30, branche security/phase-23-registration-documents,
95b868a19cb4627dbe26998ff2592ea3caa8917c. Phase 38.2 : run 52427232325,
3 jobs réussis, 460 tests rapides, 189 tables sur 189 avec RLS, 3238 colonnes,
95 enums, 138 objets / 45 références de colonnes résiduels, 0 P0 statique.

## Contrats candidats
- Quatre colonnes match_scores extraites littéralement d'un DO historique épinglé
  (bout_id, category_name, round_name, tatami_number). Jamais de replay du DO.
- Circuit historique match_protests : réception par gestionnaire actif de la
  compétition, édition par son auteur tant que soumis, examen par un autre
  compte, acceptation/rejet fédéral motivé, retrait par auteur motivé. Les noms
  libres restent des déclarations, pas des identifiants d'athlète vérifiés.
  Pas de modification automatique du combat sur une simple acceptation.
- Validation de match : snapshot de la ligne match_scores et du tour, verrou
  de la source, empreinte SHA-256, comparaison de version, correction motivée,
  validation fédérale, attestation par un compte fédéral distinct du déposant
  et du validateur. Audit historique et nouveau journal transactionnels.
  Le score brut reste inchangé. Les anciens dossiers sans empreinte ne sont
  pas implicitement approuvés ; reprise contrôlée nécessaire.
- Attestation directeur : état results, gestionnaire ouvre la revue, un autre
  compte fédéral atteste l'empreinte des classements présents (générique,
  Poomsae, casse). Pas de signature électronique qualifiée ; empreinte serveur.
  Le gate API et un trigger de phase vérifient la fraîcheur de l'attestation.
  Le nouveau contrat n'est pas une homologation juridique. Les résultats
  validés ne génèrent plus de médailles ou notifications client par déduction
  des noms ; la publication et les classements restent dans le workflow
  officiel. La publication d'un journal individuel exige la compétition
  officiellement publiée. Reprise des calculs de médailles à qualifier.
- L'arbitre reçoit uniquement l'état verrouillé du score avant synchronisation ;
  un échec/absence de preuve conserve le brouillon offline ; aucune nouvelle
  file offline pour les décisions sensibles. Les décisions exigent le serveur.
- Journal privé sans accès direct, snapshots avant/après, acteur et date
  serveur. Les écritures directes sur les dossiers et audits sont interdites
  même face à une ancienne policy permissive. Pas de suppression de journal
  ouverte aux rôles API.

## Limites et recette
Ne pas appliquer sur production : candidats de recette synthétique. Les
circuits distincts competition_protests / appels formels / preuves storage /
bracket_rollback_log restent à réconcilier ; les écrans correspondants ne sont
pas considérés qualifiés. La séparation de pouvoirs utilise les rôles
historiques fédération/ligue, pas un nouveau rôle jury inexistant. Les badges
non-athlètes de 38.2 restent non qualifiés. Pas de réactivation de règles
historiques permissives. La concurrence multi-session sur l'ensemble des
sources de classement, les notifications, la conservation des audits et les
grants historiques doivent encore être vérifiés. Pas de garantie d'intégrité
globale, pas de migration réelle, fusion ou déploiement.
Identité visuelle et architecture de déploiement inchangées.

Le RPC phase383_slot_score_locked est un P0 nouveau explicitement attendu
comme absent aux étapes 37.6–38.2 du registre courant ; la phase 38.3 exige
sa résolution et zéro P0 résiduel, sans exemption des autres références.
