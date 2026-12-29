# Phase 38.4 — Recours, preuves et publication des classements

## Périmètre et décision
Branche `security/phase-23-registration-documents`, PR 30, candidat de recette uniquement.
Point de départ : Phase 38.3, workflow GitHub 52435544698 réussi ; 190 tables sur 190 sous RLS, 3 254 colonnes, 95 enums, 138 objets et 45 références de colonnes résiduels, aucun objet P0 restant dans le scan littéral.
Les chiffres de la Phase 38.4 sont générés par le ledger de la recette SQL ; ne pas les déduire uniquement du nombre de tables ajoutées.

- 33 extraits DDL de huit sources historiques épinglées par SHA-256, sans rejouer les anciens triggers, policies ou données.
- Six tables historiques reconstruites : competition_protests, formal_appeal_timeline_events, bracket_matches, bracket_rollback_log, bracket_advancement_log, leaderboard_publish_log. Deux registres nouveaux : pièces et actions de publication. RLS et restrictions explicites sur toutes.
- Recours : club actif avec inscription approuvée, ou gestionnaire de compétition ; droits propres au déposant, contestation horodatée, transitions autorisées, décision fédérale séparée du déposant et de l'auteur de l'escalade. Les noms fournis demeurent des déclarations et ne constituent pas une identité vérifiée.
- Une décision favorable ou partielle conserve la demande de correction, bloque la signature/publication et n'altère pas les scores/medals/brackets. Le rapprochement des corrections et la levée contrôlée du blocage sont à implémenter avant déploiement.
- Timeline atomique et pièces jointes sur réservation à chemin généré, accès limité aux objets scellés, retrait logique avec conservation de la preuve, pas de suppression client. Anciennes références `appeals/` et `dispute-evidence/` mises en quarantaine ; ne pas signer ni migrer sans inventaire autorisé.
- Le bucket privé `phase384-appeal-evidence` doit être créé dans une recette Storage isolée ; limite de 20 MiB, MIME PDF/JPEG/PNG/WebP, analyse antivirus et validité du contenu réelles à éprouver. La fixture PG ne simule que les métadonnées : tailles et MIME déclarés ne sont pas une preuve du contenu. Les URLs signées ont une durée de 60 s ; une URL déjà émise n'est pas immédiatement révocable. L'audit exhaustif des consultations et l'élimination contrôlée des objets orphelins restent à qualifier.
- Publication de catégorie : fédération uniquement, état officiel publié, attestation actuelle, catégorie réelle, médaille d'or unique et scores présents. Comparaison de l'état attendu, mise à jour et audit atomiques. Pas de notification de masse contenant des informations personnelles.
- Avancement historique : lien exact bout/bracket, résultat enregistré, emplacement suivant cohérent et libre, verrou et audit atomique. Les rapprochements approximatifs par noms sont refusés ; les tableaux générés restent inchangés.
- Pas de changement de branding, architecture offline-first, configuration cPanel/VPS. Les opérations sensibles nécessitent une confirmation serveur ; une coupure ne crée pas une fausse confirmation. Les fichiers binaires ne sont pas mis en queue offline. 
- L'affichage public est limité aux métadonnées publiées non identifiantes ; accès temps réel complet et visibilité des utilisateurs connectés hors périmètre nécessitent recette dédiée.

## Preuves
Tests statiques `scripts/tests/phase384-appeals.test.mjs`, TypeScript complet web, pipeline rapide, puis GitHub Actions pour PostgreSQL jetable, API, lifecycle, PWA, audit, build, navigateur, kits cPanel/VPS. Les résultats définitifs sont ceux attachés au SHA du candidat, artefacts `phase384-*.json`.
Le dépôt reste en NO-GO : aucune consultation de Supabase production, aucune migration réelle, fusion, déploiement, création de bucket ou envoi de notifications.
