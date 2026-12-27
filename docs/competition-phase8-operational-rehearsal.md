# Phase 8 — Recette opérationnelle et continuité Jour J

## Référence

Phase 7 : [PR 11](https://github.com/csatkd/TKD365pro/pull/11), [rapport Actions](https://github.com/csatkd/TKD365pro/actions/runs/52035959393) : 16/16 contrôles, zéro erreur TypeScript intégrale, 129 tests rapides et 9 tests Chromium. La phase 8 est empilée sur cette PR ; main et production restent inchangées.

## Correctifs

- Une action de score/chrono tatami mémorise le combat et le round, sans nouveau champ serveur. Le plan de reprise vérifie session, compétition, combat, round et valeurs d'origine avant toute décision (y compris « déjà appliqué »). La requête conditionnelle filtre aussi le combat, le round et les valeurs d'origine : changement simultané = aucun remplacement. Chaque nouveau champ modifié conserve sa première référence. Les champs inconnus et valeurs invalides sont refusés.
- Les anciennes copies non identifiées restent lisibles et conservées ; leur synchronisation demande examen. Une nouvelle copie sans combat/round vérifiable est conservée en conflit, sans replay automatique. Un tatami dont une action attend la reprise doit être examiné avant une nouvelle saisie directe en ligne. Les copies changées/disparues sont revérifiées ; le compte actif et la connexion sont contrôlés avant reprise. Pas de migration ni de suppression automatique des anciens enregistrements.
- Notification dans l'onglet après les cinq écritures locales réussies, en complément de l'événement inter-onglets et du polling : seule la portée du compte et le type de file sont transmis, jamais les scores. Une file ouverte suspend les projections et GO ; un relevé nouveau doit suivre le retour à l'état clair.
- Le Command Center interrompt ses lectures lors d'un changement réseau, refuse les réponses antérieures à celui-ci, conserve le dernier affichage avec avertissement, et suspend l'assistant jusqu'au nouveau relevé. Délai indicatif de lecture 20 s ; protections réseau et polling 30 s conservés. Ce contrôle n'est pas un verrou distribué global.

## Recette synthétique

Lancer `node scripts/quality/run-quality.mjs quick` (Node 24) puis consulter le rapport **full** de la PR. Le test `scripts/tests/competition-operational.test.mjs` comporte 10 scénarios : identité combat/round, première référence multi-champs, ancienne copie, données invalides, copie modifiée/supprimée, arbitres simultanés simulés, cinq notifications et échec quota, 600 inscrits et 24 clubs fictifs, 300 créneaux et 8 tatamis (3 disciplines), 590 présences, 295 terminés et 5 annulés, six lectures concurrentes de 3 000 créneaux (pagination et rejet de lecture incohérente), checklist GO suspendue et reprise. Les totaux sont des assertions sur fixtures ; ne pas les confondre avec des événements réels, des résultats validés ou un test de capacité Supabase.

Deux scénarios supplémentaires Chromium simulent la coupure/reconnexion et une action ajoutée depuis un deuxième document ; les requêtes externes sont bloquées. Les tests de phase 6 et 7 restent activés. Vérifier le verdict de la CI avant intégration. Aucun secret, compte réel, données personnelles, appel à la base, déploiement ou restauration.

## Matrice d'exploitation (validation humaine requise)

| Moment | Responsable | Vérification | Critère |
|---|---|---|---|
| J-7 | organisateur / administrateur | revue des accès et des catégories, licences, tirages, pesées, affectations | données cohérentes, aucun compte inutilisé actif sans raison |
| J-1 | responsable sportif | test des 6 contrôles, anomalies, tatamis et horaires | NO-GO si anomalie bloquante ou source indisponible |
| H-60 | coordinateur / arbitres | appareil par arbitre, batterie, connexion alternative, heure locale Abidjan, état des files | aucune action locale non résolue sur chaque appareil ; vérifier les modules officiels |
| Jour J | arbitres / coordinateur | perte réseau : garder le score local, noter match et round, signaler le conflit ; ne pas avancer si résultat incertain | pas d'écrasement ni de publication non vérifiée ; reprise après lecture et contrôle de la référence |
| Clôture | responsable résultats | rapprocher matches non annulés, résultats officiels, réclamations, classements et exports | revue humaine, contrôles serveur, compteurs expliqués |

Le repérage local est propre au navigateur et au compte, non exhaustif pour tous les appareils. La preuve de l'autorisation et de la validation des résultats reste côté serveur. Ne pas tester en écrivant des scores fictifs en production. Les vrais rôles RLS, latences de la base, équipements PSS, réseau du site, synchronisation multi-appareils en conditions réelles et restauration de l'hébergeur ne sont pas certifiés par les fixtures.

## Intégration et restauration : sans exécution

1. Vérifier que les PR précédentes #9, #10 et #11 sont validées, et que main n'a pas divergé. Intégrer dans l'ordre #9 → #10 → #11 → phase 8, en actualisant la base de chaque PR après fusion ; éviter toute fusion redondante des anciennes PR 5–8.
2. Exiger le passage de la recette complète sur **la révision intégrée**, revue du diff et validation métier ; vérifier la configuration de l'hébergeur et le dernier artefact publié vérifié. Ne pas publier le build synthétique (URL fictive).
3. Consigner dans le registre de publication : SHA candidat et SHA de main, identifiant/version du déploiement actuel, URL autorisée, responsable, date, preuve du build et rapport Actions, référence de l'artefact précédent, fenêtre de maintenance et conditions de retour arrière. Aucune donnée sensible dans le registre.
4. Vérifier auprès de l'hébergeur que l'artefact précédent est restaurable ; conserver les sauvegardes de données selon la procédure existante. Aucun changement de schéma n'est requis. Demander l'accord explicite de publication avant fusion si un déploiement automatique est configuré.
5. Après accord et publication uniquement : effectuer une recette de lecture autorisée, rapporter le SHA publié, vérifier login/rôles/centre de commandement/exports, conserver les files locales et surveiller erreurs. En cas d'écart critique, arrêter la publication et demander validation de la procédure officielle de restauration d'artefact. Ne jamais restaurer une base ou effacer une file locale sans autorisation spécifique.

**Décision :** candidat à la recette automatisée, pas une autorisation de mise en production. Voir aussi `docs/competition-release-readiness.md` et `docs/tkd365-quality-pipeline.md`.
