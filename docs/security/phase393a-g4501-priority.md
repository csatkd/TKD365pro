# A05.02.03–E06.03.05–G45.01 — plan d'intervention prioritaire

Date de cadrage : 30 décembre 2026  
Dépôt : `csatkd/TKD365pro`  
Branche cible : `security/phase-23-registration-documents`  
PR de suivi : #37 (ne pas fusionner)

## 1. Référence et état d'entrée

Le rapport G44 consigné dans la discussion de la PR #37 indique le workflow GitHub Actions `52752080733` avec 4/4 jobs réussis, 35/35 contrôles du rapport full, 21/21 tests navigateur et 10/10 tests ciblés G44. Les réserves métier et opérationnelles restent ouvertes : rattachement explicite du club lors des créations financières, autorisation des templates, recette intégrée complète frontend–API–PostgreSQL et qualification réelle cPanel/VPS. Le rapport signale également 117 objets et 40 références de colonnes résiduels, sans P0 identifié sur le référentiel contrôlé.

Le document G44 est une qualification automatisée isolée, pas une autorisation de production. Les tests, jeux de données et configurations synthétiques ne prouvent pas le comportement d'un environnement réel.

## 2. Ordre de priorité G45.01

### P0 — Réconcilier l'état Git et les preuves G44
- Confirmer le SHA réel de la tête de branche et sa correspondance avec la révision testée par le workflow G44.
- Vérifier les artefacts, rapports, empreintes et statuts des jobs à partir des liens GitHub Actions.
- En cas de divergence entre la tête PR, la branche et la révision G44, ne pas empiler de changements métier avant d'avoir établi un point de départ unique.
- Ne pas rebaser, fusionner ou modifier la branche principale.

### P1 — Finance : rattachement club explicite
- Cartographier les formulaires, services API, RPC et mutations qui créent ou modifient une écriture.
- Exiger un rattachement club explicite et vérifier côté serveur que l'acteur dispose d'un mandat actif sur ce club.
- Vérifier que le membre associé, le club de l'écriture et le périmètre territorial concordent.
- Refuser les changements de club, les usurpations de créateur et les identifiants fournis par le client qui contournent le périmètre autorisé.
- Couvrir création, lecture, modification, annulation et export par tests multi-rôles ; préserver les règles existantes et l'historique.

Critères d'acceptation : aucune mutation financière sans club déterminé côté serveur ; tests négatifs inter-clubs et inter-ligues ; tests positifs pour les rôles autorisés ; absence de fuite de données entre périmètres.

### P2 — Templates compétition
- Maintenir l'accès fermé par défaut.
- Identifier le propriétaire métier, les rôles habilités, le cycle de vie et les champs autorisés.
- Ne rouvrir aucun accès avant une décision métier documentée et des tests RLS/RBAC/API couvrant lecture, création, modification, suppression et accès indirect.

Critères d'acceptation : politique d'accès justifiée, autorisation serveur vérifiée, tests positifs et négatifs, aucun accès anonyme ou transversal non autorisé. À défaut de preuve, conserver le blocage et documenter le NO-GO.

### P3 — Recette intégrée frontend → API → PostgreSQL jetable
- Couvrir les parcours financiers, clubs, membres, licences/passeports, grades/mandats et portail public.
- Tester les identités et rôles autorisés, les refus, les erreurs, les transactions et les régressions.
- Utiliser exclusivement une base PostgreSQL locale/éphémère reconstruite depuis les sources épinglées.
- Vérifier que les données de test sont synthétiques et que le cluster de test est détruit après la recette.

Critères d'acceptation : scénarios de bout en bout reproductibles, rapports attachés à un SHA exact, aucune dépendance à un compte ou une donnée réelle.

### P4 — Qualification cPanel/VPS et continuité
- Auditer les fichiers de configuration, les secrets, les permissions, les sauvegardes, la restauration, les tâches planifiées, les limites d'exécution et les procédures de reprise.
- Distinguer explicitement les contrôles statiques/synthétiques des essais réalisés sur un serveur réel.
- Ne pas déclarer un certificat, un hôte, une sauvegarde restaurée ou une bascule physique comme vérifiés sans preuve d'exécution.

Critères d'acceptation : contrôles statiques réussis et procédures documentées ; les essais réels restent « non qualifiés » tant qu'ils ne sont pas réalisés et autorisés séparément.

## 3. Contrôles transversaux obligatoires
- TypeScript API et frontend, lint/build et suites de tests existantes.
- RLS, RBAC, isolation multi-clubs/multi-ligues, anti-contournement et accès anonyme au seul périmètre public.
- Offline-first, reprise réseau, idempotence et conflits de synchronisation.
- Réconciliation des objets et références résiduels sans suppression ni réactivation permissive automatique.
- Vérification de l'absence de régression visuelle et fonctionnelle ; aucune modification de l'identité graphique ou de l'architecture sans nécessité démontrée.

## 4. Restrictions impératives
- Aucun accès à Supabase production, à ses données ou à ses métadonnées.
- Supabase de développement : lecture seule si une consultation est indispensable ; préférer PostgreSQL jetable.
- Aucune migration réelle, aucun déploiement, aucune opération sur un serveur réel.
- Aucune fusion de PR #37, aucun rebase de la branche principale.
- Aucune attestation indépendante, preuve WORM, horodatage tiers ou qualification juridique simulés.
- Le portail national public reste gratuit et sans authentification obligatoire.
- Ne pas annoncer de test réussi sans journal/artefact vérifiable attaché au commit exact.

## 5. Livrables G45.01
1. Tableau de traçabilité exigence → code → test → artefact.
2. Rapport d'audit finance et décision d'accès aux templates.
3. Rapport de recette intégrée avec SHA, commandes, versions et résultats.
4. Rapport de qualification cPanel/VPS séparant contrôles statiques et essais réels non effectués.
5. Registre des écarts restants et décision GO/NO-GO G46.

## 6. Porte de sortie
G45.01 ne vaut pas validation de G45. G46 reste bloquée tant que les contrôles obligatoires ne sont pas tous qualifiés, que les réserves bloquantes ne sont pas résolues ou formellement maintenues en NO-GO, et que la preuve de recette complète n'est pas rattachée à la révision exacte candidate.

**État initial : cadrage documenté ; implémentation et tests G45.01 non déclarés comme exécutés.**
