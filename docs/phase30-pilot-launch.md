# TKD365 Pro — Phase 30 : kit de lancement et formation pilote

## 1. Objectif, limites et gouvernance

Ce kit prépare un **événement fictif** et les opérateurs avant toute ouverture ; il ne remplace ni la [qualification de phase 29](phase29-pilot-qualification.md) ni la décision humaine. Aucun déploiement, connexion Supabase, création de compte, migration, import de données ou transmission de tickets par les scripts. L'application garde ses écrans, sa navigation, son architecture et ses droits existants. Les cinq guides de prise en main intégrés (fédération, ligue, club, arbitre, athlète) sont préservés ; les fiches supplémentaires couvrent aussi super admin, public/presse, technique et protection des données.

Prévoir au départ deux à trois clubs **fictifs** (les tests de séparation nécessitent au moins deux codes clubs), 12 à 100 athlètes fictifs et une compétition. Valeur de démonstration : 2 clubs, 50 athlètes. Les clubs réels volontaires peuvent participer à la formation, mais aucune personne réelle, date de naissance, contact, licence, certificat ou identifiant réel n'est nécessaire. Le rôle adulte/mineur est un scénario simulé ; les catégories de discipline sont pédagogiques, pas des catégories de poids/âge réglementaires. La charge 25/50/100 est une campagne distincte (comptes fictifs actifs, pas le nombre d'athlètes). Pilotage national seulement après autorisations institutionnelles, recettes et protection des données validées.

## 2. Générer et transférer le kit de formation

Node 24, checkout de confiance sur le SHA Git complet de la livraison, propre et sans fichiers modifiés. Récupérer le SHA de manière indépendante, pas depuis un manifeste transmis. Créer le **parent** privé distinct du dépôt, hors racine web, droits 0700, puis choisir un sous-répertoire inexistant. Un répertoire existant n'est jamais écrasé. Exemple (remplacer SHA par la vraie révision et utiliser le chemin privé autorisé) :

```sh
node scripts/release/manage-training-kit.mjs --create-offline-training-kit \
  /chemin/prive/kit-recette SHA_GIT_COMPLET cpanel 2 50
node scripts/release/manage-training-kit.mjs --verify-offline-training-kit \
  /chemin/prive/kit-recette SHA_GIT_COMPLET cpanel 2 50
```

Sélectionner `vps` pour l'autre voie ; les deux jeux de modèles sont inclus dans chaque kit. La sélection identifie la cible de l'exercice, ne transforme pas la configuration en installation. Le kit est reproductible et lie la révision, cible et dimensions. Il comprend :

- `scenario.json` : événement, clubs, disciplines Kyorugi/Poomsae/Casse, athlètes à codes opaques, profils de formation et 20 exercices alignés sur les contrôles Phase 29. Compte de formation signifie code de scénario, **pas** compte Auth créé. Le format n'est ni CSV d'import, ni schéma de base, ni source de données réglementaires. Répartir ces codes via saisie fictive autorisée quand la recette est créée.
- `guides-by-role.md` : fiches d'entraînement par rôle.
- `exercise-results.example.json` : résultats initialement pending, à copier vers un registre privé séparé ; ne jamais modifier le kit original. Un exercice coché ne vaut pas preuve réelle de recette.
- `support-log.example.json`, `support-categories.json` : registre vide et cas codés d'assistance.
- `deployment/` : modèles cPanel/VPS/staging et dossiers Phase 28/29 ; aucun secret, aucune configuration réelle, aucun artefact web/API compilé.
- `launch-runbook.md` et `manifest.json` : mode d'emploi, empreintes et inventaire SHA-256.

Le contrôle régénère le contenu attendu à partir du checkout exact et compare tous les octets, **pas simplement les hachages du manifeste inclus** ; il refuse absence, surplus, lien symbolique et altération, même si le manifeste fourni est réécrit. La vérification doit partir d'un checkout de confiance que personne ne modifie pendant la lecture. La destination doit rester privée, stable et sous contrôle de l'opérateur. Les commandes ne parcourent que les fichiers et modèles explicitement prévus ; aucun secret du système n'est recopié. Les liens relatifs de la documentation copiée renvoient au dépôt source ; consulter les documents associés depuis le checkout de confiance. Les fichiers ne sont pas un paquet installable. Transférer séparément le handoff web/API audité de la Phase 15 et le manifeste indépendant, les preuves de Phase 29 et les paramètres de recette.

## 3. Installation guidée, deux options préservées

Avant toute installation réelle de recette, obtenir l'accord de l'administrateur, établir un sous-domaine et un projet Supabase dédiés. Les modèles ne sont pas des instructions d'application automatique ni des valeurs initiales valides.

| Étape | cPanel | VPS |
|---|---|---|
| Séparation | Sous-domaine de recette, projet Auth/SQL/Storage distinct, Node isolé | Même principe, utilisateur système dédié et TLS |
| Paramètres | Préflight hors ligne Phase 28 avec cible cpanel, fichiers privés hors document root | Préflight avec cible vps, liaison loopback, secrets privés |
| Front/API | Servir web et API vérifiés même origine, compatibilité Passenger/hébergeur | Modèles Nginx + systemd, chemins et utilisateur adaptés |
| Privé | Refus de /api/ops au proxy effectif, pas seulement .htaccess, scanner local | Refus externe /api/ops, port privé et scanner local |
| Validation | Vérifier routes SPA, cache, HTTPS, taille des corps et délais | Validation du service et proxy, ressources, cache et délais |
| Repli | Si cPanel ne permet pas scanner/isolement, déporter API sur VPS derrière proxy même origine | Conserver version compatible, plan de réconciliation et restauration isolée |

Suivre [Phase 28](phase28-industrialisation.md), [Phase 29](phase29-pilot-qualification.md), et le runbook de livraison du dépôt. Ne jamais servir le fichier combiné de paramètres ; injecter seulement variables publiques dans le build et variables privées côté serveur. Les identifiants d'exemple doivent être remplacés par les valeurs de recette approuvées, jamais production. Confirmer l'interdiction d'envoi courriel/SMS/WhatsApp réel, de paiement réel et les restrictions PSS. Les modèles exigent vérification sur l'hôte. Aucune commande du kit ne réalise ces opérations.

## 4. Formation et répétition (programme indicatif)

| Séance | Participants | Exercice et résultat attendu |
|---|---|---|
| 30 min — briefing | Tous, responsables | Règles fictives, codes, rôle, sécurité, procédure de signalement et arrêt |
| 60 min — gestion | Super admin/fédération/ligue | Publication de recette, catégories, affectations, contrôle du périmètre |
| 45 min — inscription | Clubs et athlètes fictifs | Dossier incomplet/valide, refus interclubs, calendrier et suivi |
| 60 min — arbitrage | Arbitres/juges/organisateur | Pesée, tirage, tatami, saisie, relecture et conflit ; PSS réel seulement sur recette |
| 30 min — public | Presse/public fictif | Programme, résultats, refus accès privé |
| 60 min — continuité | Technique, métier et protection | Coupure, scanner/PSS, conflits, limitations, réconciliation, arrêt contrôlé |
| 30 min — clôture | Trois responsables | État des exercices, anomalies, bilan, décision de suite |

Durées proposées, non imposées. Le parcours individuel reprend la prise en main existante. L'ensemble des 20 exercices couvre une matrice positive/négative, y compris confidentialité et sauvegardes. Le coordinateur conserve un registre privé de présence/formation distinct, sans identité de mineur ; les résultats d'exercice doivent être expurgés et examinés par les responsables. Le kit n'atteste pas une présence ni un succès. Reporter uniquement les statuts `pending`, `passed` ou `failed` sur la copie privée du modèle de résultats, avec date UTC et rôle relecteur (technique, métier/functional ou protection/privacy selon la Phase 29 ; codes `technical`, `functional`, `privacy`). Les lignes pending ont date et rôle null. Vérifier avec la commande ci-dessous ; elle exige 20 exercices uniques et tous déclarés réussis pour un statut éligible à la revue, jamais une preuve de qualification.

```sh
node scripts/release/check-training-support.mjs --offline-training-exercises \
  /chemin/prive/resultats-exercices.json SHA_GIT_COMPLET
```

## 5. Assistance pendant la répétition

Le coordinateur reçoit un incident, le classe, assigne le responsable et collecte une preuve privée expurgée. Le support ne reçoit aucun nom, licence, score nominatif, document, photo, jeton, URL signée, identifiant projet ou corps de requête. Si incident réel, utiliser le canal privé autorisé de l'organisation, pas ce registre synthétique. Aucun canal WhatsApp, courriel ou ticket distant n'est activé.

| Criticité | Exemples et conduite | Responsables |
|---|---|---|
| P1 — critique | Isolation, mineur, intégrité du score : arrêter le flux concerné, préserver preuve privée, ne pas republier ni rejouer aveuglément ; examiner et réconcilier avant reprise | Protection ou métier + technique |
| P2 — majeur | Conflit hors ligne, Auth, scanner : réduire le flux et reprendre après état vérifié | Métier ou technique |
| P3 — dégradation | Latence, 429 : observer, diagnostiquer, confirmer retour aux objectifs | Technique |

Les catégories et résolutions possibles du registre sont fixes et présentes dans `support-categories.json`. Copier le modèle vide hors du kit vers un fichier privé et renseigner une ligne par incident fictif, par exemple (heure fictive à remplacer par l'heure UTC observée) :

```json
{
  "id": "INC-001",
  "category": "SCORE_INTEGRITY",
  "exercise": "EX-10",
  "state": "open",
  "detectedAt": "2027-01-10T10:00:00.000Z",
  "acknowledgedAt": null,
  "resolvedAt": null,
  "reviewedAt": null,
  "resolution": null,
  "reviewerRole": null,
  "secondReviewRole": null
}
```

`open` : aucun accusé/résolution/revue. `triaged` : accusé renseigné, autres champs null. `resolved` : accusé, résolution puis revue en UTC ISO à millisecondes (dates ordonnées et non futures) ; valeur de résolution et rôle propriétaire exacts selon le catalogue ; `secondReviewRole=technical` pour P1, null sinon. Le registre ne contient pas de champ de texte libre. Ne pas inventer la résolution d'un incident ; un P1 non résolu interdit la reprise dans le périmètre concerné. Le contrôle ne prétend ni authentifier les relecteurs ni vérifier l'état sportif ou les preuves humaines.

```sh
node scripts/release/check-training-support.mjs --offline-training-support \
  /chemin/prive/registre-synthetique.json SHA_GIT_COMPLET
```

Le script imprime seulement des compteurs par criticité/état et la couverture des huit catégories. Il refuse champs supplémentaires, catégories, dates, doublons, incohérence de revue ou SHA ; un registre vide n'est pas une confirmation. Code 0 seulement si les huit cas ont été couverts et tous les incidents sont déclarés résolus selon le contrat, statut `exercise-reviewable`. Code 1 autrement ; un incident P1 nécessite une revue technique en plus du propriétaire. Dans tous les cas, publication et pilote réel restent bloqués. Cette revue syntaxique n'est ni une autorisation de reprise ni une qualification Phase 29.

## 6. Accompagnement progressif et bilan

- J-7 à J-2 : obtenir autorisations, projet de recette désigné, hôte et séparation validés ; fixer responsables, seuils, canal privé, horaires, supports et règles d'arrêt.
- J-1 : répétition des profils et 20 exercices, état du scanner/PSS, simulation réseau et restauration ; renseigner preuves et registre hors dépôt.
- J : briefing, déroulement de l'événement fictif, point de contrôle à chaque transition, suspension à la moindre perte ou fuite.
- J+1 : bilan des écarts, compteurs agrégés, preuves, réconciliation et actions correctives. Trois responsables examinent les preuves Phase 29 ; aucune autorisation automatique.
- Ensuite : si les responsables et clubs volontaires le valident, nouvelle répétition élargie toujours fictive. Étendre à des ligues puis à la FITKD uniquement avec son accord, en fonction des preuves et ressources ; un pilote avec données réelles requiert décision et cadre distincts.

Pour le bilan, noter le SHA, code événement de recette, nombre de séances réalisées, résultats des 20 exercices, compteurs par P1/P2/P3, mesures de charge et restauration, points ouverts et décisions humaines. Ne jamais présenter les codes fictifs ou tests de CI comme une compétition réelle ni un déploiement national réussi.

La CI full produit `phase30-training-rehearsal.json` et le marqueur `PHASE30_TRAINING_KITS_PASSED` après génération et vérification des deux kits via les CLI, puis refus des registres vides ou en attente. Elle ne qualifie ni un hôte ni une compétition réelle.

Suite : [Phase 31 — démonstration locale isolée](phase31-local-demonstration.md).
