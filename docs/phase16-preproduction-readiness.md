# TKD365 Pro — Phase 16 : recette de préproduction et résilience

**Aucun accès au serveur réel, à la base Supabase, aux équipements ou aux sauvegardes.** L'outil de recette ci-dessous travaille uniquement sur des fichiers locaux. Les 14 justificatifs sont des attestations à renseigner et relire par les opérateurs autorisés, pas des tests réels exécutés par le programme ni une preuve signée.

## Changements applicatifs

Deux postes hors ligne peuvent détenir le même score de tatami. Le premier écrit avec les filtres conditionnels existants (session, compétition, combat, round, valeurs initiales). Si le second ne modifie aucune ligne, il relit le serveur : uniquement si la lecture réussit, que le contexte complet est identique et que **toutes** les valeurs demandées correspondent, le second retire sa copie locale comme déjà appliquée. Sinon il conserve un conflit. Aucun second UPDATE n'est envoyé. Les gardes d'autorisation avant/après les requêtes restent en place, les autres protections et formats de stockage ne changent pas. Les tests à deux postes utilisent deux stockages locaux distincts et un modèle de mise à jour conditionnelle, pas deux appareils physiques ni une base réelle.

## Registre de recette — à remplir hors dépôt

| Justificatif (fichier JSON) | Vérification à effectuer réellement par l'opérateur |
|---|---|
| target-binding | Instance dédiée et autorisée, aucun secret dans le web, versions candidate et précédente compatibles avec données et configuration de la cible ; ne pas utiliser une cible de production |
| https-routing | HTTPS, routes profondes, API JSON de vie et 404 des anciens endpoints IA/assets absents, cache index/manifest/SW, proxy Node privé |
| role-access | Comptes de test par rôle : fédération, organisateur, club, arbitre, athlète, spectateur ; restrictions, sessions suspendues, permissions d'écriture |
| data-isolation | Clubs et compétitions distincts, tester refus des accès croisés (lectures, écritures, RPC et Storage) avec les vrais rôles de préproduction |
| physical-pss | Équipements autorisés, adaptateur exact, identité, duplicate/replay, changement de round, preuve d'absence d'écrasement ; ne pas activer le prototype SQL v2 sans revue dédiée |
| two-device-offline | Deux appareils : même saisie, saisies divergentes, réseau coupé puis rétabli, rechargement, volumes d'actions, changement de combat/round, vérification des deux files et du résultat serveur |
| db-backup | Sauvegarde de l'instance de test, méthode, inventaire et reprise ; moins de 24 h au contrôle |
| db-restore | Restaurer dans une destination distincte autorisée, vérifier intégrité, identifiants, inscriptions, scores, politiques ; mesurer le point de reprise (RPO) |
| storage-backup | Sauvegarde séparée des objets et correspondance métadonnées ; moins de 24 h au contrôle |
| storage-restore | Restaurer les objets en destination isolée, vérifier empreintes, accès et correspondance aux métadonnées ; mesurer RPO |
| app-rollback | Répéter le retour à la paire web/API précédente (pas de rollback DB), vérifier santé, accès, fichiers historiques et compatibilité des données ; mesurer délai réel (RTO) |
| capacity | Mesurer la charge autorisée, postes, connexions et latences sur l'environnement de test ; documenter le seuil et les observations |
| local-queues | Inventorier les files en attente et conflits, obtenir rapprochement ou prise en charge explicite ; aucune purge de données |
| operator-review | Contrôle indépendant des justificatifs, des limites connues, validation du responsable de recette, plan d'arrêt hors compétition |

Les documents de preuve complets (journaux, mesures, sauvegardes, copies d'écran anonymisées) restent sur un support privé autorisé ; le dépôt ne reçoit ni données réelles, identifiants personnels, URL Supabase, clés, exports DB/Storage, ni même les attestations complétées. Utiliser un code pseudonyme pour la cible et le relecteur. Le contrôle ne peut pas confirmer que l'auteur est habilité ou que l'attestation dit vrai.

### Préparer la paire de livraisons

1. Appliquer la phase 15 à la version candidate et conserver la **précédente** paire web/API compatible, issue de son propre manifeste original validé. Les deux révisions doivent être distinctes ; ne jamais générer un manifeste pour maquiller une ancienne livraison. Si aucun précédent compatible n'existe, NO GO (faire approuver un plan de première mise en service séparé).
2. Garder les deux manifestes originaux et le rapport complet du HEAD candidat sur un canal indépendant, hors des dossiers de livraison et de recette. Le rapport doit correspondre à la révision exacte et à tous les contrôles de qualité actuels, non à un commit de merge de test distinct.
3. Créer un dossier privé de recette contenant `dossier.json` et les 14 fichiers `<id>.json`. Le format de dossier est celui-ci, **exemple incomplet, bloquant** :

```json
{
  "schema": 1,
  "environment": "preproduction",
  "targetCode": "STAGE-001",
  "candidateRevision": "REMPLACER_PAR_SHA_GIT_40",
  "rollbackRevision": "REMPLACER_PAR_SHA_GIT_PRECEDENT_40",
  "candidateManifestSha256": "REMPLACER_PAR_SHA256_64",
  "rollbackManifestSha256": "REMPLACER_PAR_SHA256_64",
  "receipts": {
    "target-binding": null,
    "https-routing": null,
    "role-access": null,
    "data-isolation": null,
    "physical-pss": null,
    "two-device-offline": null,
    "db-backup": null,
    "db-restore": null,
    "storage-backup": null,
    "storage-restore": null,
    "app-rollback": null,
    "capacity": null,
    "local-queues": null,
    "operator-review": null
  }
}
```

Chaque fichier de reçu reprend **exactement** les sept champs de contexte communs (schema, environment, targetCode, candidateRevision, rollbackRevision, candidateManifestSha256, rollbackManifestSha256) puis `check` (ID), `observedAt` (horodatage UTC ISO 8601 avec millisecondes), `reviewerCode` (code majuscule pseudonyme), `status` (`passed` uniquement après succès observé, sinon `failed`). Pour db-restore et storage-restore ajouter `rpoSeconds` (entier mesuré), pour app-rollback ajouter `rtoSeconds` (entier mesuré). Aucun champ supplémentaire. Calculer l'empreinte SHA-256 en hex minuscule de **chaque fichier exact** et compléter uniquement la valeur correspondante dans receipts ; conserver les sources originales. Le SHA seul ne signe pas un document.

La recette est liée aux deux révisions et aux empreintes des deux manifestes, et à un code de cible ; pas de réutilisation sur une version différente. Les reçus de sauvegarde ont une durée de validité maximale de 24 h et les autres de 30 jours, sans date future. Seuils proposés hérités du runbook : RTO applicatif 1 800 s et RPO critique 900 s (DB et Storage), à confirmer par le responsable ; aucun seuil n'est prétendu atteint. Une valeur supérieure refuse la revue.

### Vérifier sans publication

Depuis le checkout candidat exact et propre (Node 24) :

```sh
node scripts/release/check-preproduction.mjs \
  /prive/recette /prive/transfert/candidat /canal-prive/candidat-original.json \
  /prive/transfert/precedent /canal-prive/precedent-original.json \
  /canal-prive/rapport-complet.json
```

Le contrôle vérifie le dossier, les deux inventaires et tous leurs octets par le vérificateur phase 15, le rapport complet candidat, les 14 reçus (format, empreinte, contexte, dates, statut, seuils). Il refuse les liens symboliques directs, les fichiers supplémentaires dans les livraisons et les entrées de confiance contenues dans les dossiers transférés. Les répertoires doivent être isolés et sous contrôle de l'opérateur. Le rapport n'affiche que des identifiants de contrôle fixes et des codes d'erreur. Il n'exécute aucun fichier reçu et n'accède à aucun service.

- `NO_GO`, code de sortie 1 : corriger les causes, obtenir les preuves réelles manquantes, ne pas publier.
- `REVIEW_REQUIRED`, code 0 : dossier **cohérent** à examiner manuellement, pas une autorisation de publication.
- Dans tous les cas : `publication: blocked`. Pas de déploiement, de sauvegarde, de restauration ni de migration automatique.

La base et le Storage de production nécessiteront leurs propres preuves, sauvegardes et autorisations. Un retour applicatif ne signifie pas une restauration ni une annulation des écritures SQL. Ne jamais restaurer pendant une compétition sans décision explicite du propriétaire et plan de rapprochement des écritures.

## Intégration Git

Au lancement de cette phase, #22 (phase 15, consolidation sur main) était ouverte et tous ses tests précédents étaient verts. La nouvelle branche prend cette révision comme base pour ne perdre aucun changement. Si #22 est encore ouverte, la PR de phase 16 cible sa branche ; ne pas fusionner vers une branche intermédiaire en oubliant main. Après intégration de #22 dans main, vérifier l'arbre et retargeter la nouvelle PR si elle est encore ouverte avant validation. Aucun merge automatique.

## Extension Phase 17
La [recette intégrée de même origine et les deux modèles d'hébergement](phase17-hosting-rehearsal.md) ajoutent les essais de panne/redémarrage de l'API sur boucle locale et une méthode d'inventaire du schéma de test en lecture seule. Les attestations réelles restent manuelles ; pas de GO automatique.
