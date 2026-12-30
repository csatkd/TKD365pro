# A05.02.03–E06.03.05–G43 — collecte progressive et réception contradictoire

**NO-GO institutionnel.** Ce changement concerne uniquement les outils hors ligne de réception, leurs tests et la CI isolée. Il ne donne aucune autorisation de publication, n'accède à aucun projet Supabase, ne déploie rien et n'effectue aucune migration ou fusion. Ni le portail, ni les données métier, ni l'interface, ni offline-first, ni les options cPanel/VPS ne sont modifiés. La vérification citoyenne reste publique, gratuite, sans compte ni mot de passe.

## 1. Qualification constatée de G42

Candidat exact : `06c036e26b866d4ce2d8e12cce62200dee883c84`, PR 37, branche `security/phase-23-registration-documents`.
[Exécution push 52724773058](https://github.com/csatkd/TKD365pro/actions/runs/52724773058) : 4/4 jobs terminés avec succès, rapport complet 35/35 contrôles, G39 40/40 preuves, G40/G41 43/43 preuves.
Les quatre ZIP de cette exécution ont été téléchargés via le connecteur GitHub, leurs digests SHA-256 vérifiés, 43 preuves rejouées et trois reçus recalculés à l'identique avec les modules récupérés à ce SHA (empreintes Git des blobs contrôlées). Manifeste : `7f4dead1aabf7f882b093196593ca2d6228897a0ad09096340ed2eda69896eb1`.
Voir [observation G42](evidence/phase393a-g42-observation.json), [rejeu](evidence/phase393a-g42-archive-recheck.json). La date d'observation provient de l'horloge UTC du travail isolé ; le connecteur a retourné le run par SHA et événement, son état terminé, les quatre jobs et les digests. Le numéro de tentative est confirmé par le manifeste et les reçus, et `completed_at` est renseigné par le dernier timestamp du journal du job réception (09:55:30.945Z, et non un champ REST de fin exact). Le connecteur ne fournit pas `mergeable_state` : il est marqué `unknown`, et `mergeable=false` est constaté. Le fichier ne constitue ni signature GitHub ni attestation tierce.
Les ZIP ne sont pas commis.

Avant G43, comparaison GitHub : main `2dbb4daee52e62735865dc7bd19d1ce4eaacf8da`, ancêtre `a6d6f55004810788bdeba1d849c272d0a4cc21d6`, avance 113 / retard 6, état diverged ; unique chemin modifié des deux côtés d'après la liste accessible : `scripts/tests/ui-route-access.test.mjs`. PR ouverte non fusionnée, non draft, GitHub `mergeable=false`. Aucun essai de fusion, rebase, résolution ou contournement de ce blocage n'est réalisé. L'état doit être renouvelé après publication du candidat G43.

## 2. Dossier progressif et états

G43 conserve les règles historiques G38–G42 et ajoute un dossier qui ne suppose pas que les sept domaines arrivent ensemble. Deux modes :
- `collect` : CI isolée seulement, reconstruit les preuves techniques G41 d'après les octets reçus et le manifeste ; publie un inventaire provisoire de sept domaines en attente. Jamais de clés/mandats/justificatifs privés dans Actions.
- `review` : poste isolé de l'examinateur, checkout propre du SHA effectivement qualifié, dossiers externes au dépôt, nouvelle observation GitHub authentifiée en moins de 24 h, quatre ZIP réels et pins contrôlés par un canal indépendant. G42 rejoue les archives avant toute réception externe. Le logiciel vérifie les signatures Ed25519, les octets des preuves, l'autorisation d'exercice, les mandats et les limites déclarées ; l'autorité doit vérifier l'origine, le contenu et la réalité de ces pièces par ses propres moyens.

| Domaine | Rôle indépendant | Critères complémentaires G43 | Mesures déclarées |
|---|---|---|---|
| ci_sql | technical | role-isolation, rollback-boundary | — |
| build_browser | technical | public-free-no-account, offline-replay, cpanel-vps-compatibility | — |
| load | technical | threshold-comparison | records, p95_ms |
| physical_worm | infrastructure | authorized-isolated-exercise | retention_days |
| physical_multisite | infrastructure | authorized-isolated-exercise | rpo_seconds, rto_seconds |
| security_review | security | key-rotation-revocation, independent-review | — |
| data_protection | privacy | minor-privacy, guardian-mandate, public-data-minimization | — |

États : `pending` (pas de soumission), `invalid-or-incomplete` (rejet ou support manquant), `signed-adverse` (constat négatif signé), `signed-evidence-matched` (signature et octets concordants, tous critères et seuils déclarés satisfaits). Un résultat négatif ne se transforme pas en réussite. Sept dossiers concordants et PR observée propre sont nécessaires à l'éligibilité à l'instruction, mais jamais suffisants à l'autorisation. `physicalQualification=not-determined`, décision NO-GO et publication bloquée sont invariants. Une révocation actuelle met en quarantaine les domaines concernés, même si leurs signatures sont antérieures ; une politique obsolète, une clé/identité/mandat dupliqués, ou une observation périmée sont refusés.

## 3. Préparation institutionnelle — à obtenir réellement

L'autorité mandate quatre personnes distinctes (technique, infrastructure, sécurité, protection des données), contrôle leur indépendance et la garde/révocation des clés, définit avant les essais les limites mesurables, et autorise expressément un environnement isolé réversible, exclusivement synthétique, sans données personnelles réelles. Le test de charge doit documenter le volume, la distribution, la latence et la reprise. L'exercice WORM doit produire les preuves de verrouillage, refus d'écrasement/suppression, durée de rétention, restauration et audit. La continuité multisites requiert deux sites réellement distincts, perte du site et du réseau, intégrité de restauration, RPO/RTO mesurés et observateur indépendant. Les revues sécurité et vie privée doivent contrôler les révocations, droits, conservation, représentation légale et absence de fuite de données de mineurs. Le portail citoyen doit être testé sans authentification ou paiement, y compris sur les configurations d'hébergement retenues.

Aucun seuil de service réel n'est imposé arbitrairement par ce code. Les valeurs sont décidées et approuvées avant mesure par les responsables habilités. Les champs numériques sont entiers, en millisecondes, secondes, jours ou nombre d'enregistrements. Les vérifications automatiques comparent les déclarations signées à ces seuils ; elles ne mesurent pas elles-mêmes les systèmes. Aucun exercice physique ou mandat n'a été fourni dans le travail G43. Les clés générées par les tests sont éphémères et exclusivement synthétiques, jamais des attestations officielles.

## 4. Contrat d'entrée privé (aucun exemple signé ou clé réelle dans Git)

L'examinateur vérifie les pins SHA-256 sur un canal authentifié distinct avant la commande. Les 4 ZIP doivent conserver leurs noms G42. Le dossier privé n'est jamais un artefact GitHub. Il contient uniquement des éléments autorisés, synthétiques et expurgés ; stocker en zone à accès restreint, éliminer métadonnées personnelles, clés privées, secrets, comptes, informations de mineurs et références identifiantes. Le vérificateur ne peut pas détecter automatiquement les données sensibles cachées dans les fichiers binaires.

Politique JSON `tkd365.g43.reviewer-policy.v1`, champs exacts :
- schema, revision (40 hex), checked_at, expires_at (UTC ISO, fenêtre maximum de 24 h), reviewers (4).
- Chaque reviewer : role, assessor_sha256 (identifiant pseudonymisé obtenu d'un registre mandaté), public_key_der (SPKI Ed25519 DER base64 canonique), mandate_sha256, valid_from, valid_until, revoked_at (null ou date de révocation effective). Clés, identités et mandats distincts ; le statut courant doit être vérifié par l'autorité. Un pin n'est pas une preuve autonome de confiance.

Plan JSON `tkd365.g43.exercise-plan.v1` :
- schema, revision, manifest_sha256 (du run G43 candidat), environment_sha256 (identifiant opaque de l'environnement), authorization_sha256 (empreinte du support d'autorisation écrit), approved_at, expires_at (fenêtre maximum de 30 jours), scope=`authorized-isolated-reversible`, data_classification=`synthetic-redacted`.
- thresholds : min_records, max_p95_ms, min_retention_days, max_rpo_seconds, max_rto_seconds. Entiers positifs, sauf max_rpo_seconds pouvant être nul.

Dossier privé (noms fixes) :
- authorization.bin : support authentifié d'autorisation.
- technical/mandate.bin, infrastructure/mandate.bin, security/mandate.bin, privacy/mandate.bin.
- Pour chacun des sept domaines : submission.json, evidence.json (exact contrat G38 `tkd365.g38.external-evidence.v1`), proofs/CRITERION.bin pour chaque critère G38, additional/CRITERION.bin pour chaque critère complémentaire du tableau G43.
- submission.json, contrat `tkd365.g43.submission.v1` : schema, revision, manifest_sha256, plan_sha256, kind, assessor_sha256, evidence_sha256, signed_at, verdict (passed/failed), additional (liste d'objets criterion/verdict/proof_sha256), measurements (clés du tableau, objet vide pour les autres domaines), signature (64 octets Ed25519, base64 canonique).
- Signer exclusivement sur le poste contrôlé du signataire, après revue des supports, les octets retournés par `submissionBytes(submission)` du module G43, sans inclure signature dans ces octets. L'ordre du tableau additional est signé ; propriétés des objets et mesures sont canonisées par la fonction. Le hash des octets de evidence.json est signé. Il doit contenir exactement les critères G38 et une date mesurée après approbation et avant signature, avec deux identifiants opaques distincts pour multisite. Un verdict doit refléter aussi les critères supplémentaires et les seuils du plan. Aucun outil G43 n'émet de signature.
- Limites : 8 Kio soumission, 64 Kio plan/politique/evidence, 8 Mio par support, 64 Mio agrégés par réception (mandats et autorisation inclus). Liens et chemins échappant à la racine sont refusés. Maintenir le répertoire privé stable et en lecture seule pendant la vérification.

## 5. Exécution

Sur le checkout exact G43 (ou candidat ultérieur contenant ces règles), Node 24 et Python 3, sans réseau ni secret dans l'environnement de vérification :

```sh
node --test scripts/tests/phase393a-g43-intake.test.mjs
node scripts/release/g43-intake.mjs review SHA \
  /private/observation.json OBSERVATION_SHA256 /private/zips \
  /private/policy.json POLICY_SHA256 /private/plan.json PLAN_SHA256 \
  /private/submissions > /private/reception-g43.json
```

Une observation indépendante au format G41 et les archives du SHA candidat sont indispensables, pas celles de G42. Les fichiers privés et les sorties doivent rester hors checkout. Le statut de sortie 1 signale une réception bloquée/incomplète, et même un statut 0 ne vaut pas autorisation. Le rapport est volontairement limité aux états et empreintes, sans ouvrir le contenu des preuves à la CI.

## 6. Écarts restant ouverts

- 0/7 attestations réelles remises à cette intervention ; 0/4 examinateurs mandatés vérifiés. Aucun seuil réel ou plan écrit approuvé, aucune mesure de site ni stockage physique.
- Conflit PR observé ; pas de fusion. Rejouer les preuves du SHA G43, contrôler le statut GitHub et collecter des observations indépendantes à jour.
- Examiner contradictoirement les preuves et les constats négatifs, faire acter la clôture des anomalies par les autorités habilitées, puis seulement envisager une décision institutionnelle distincte. Pas de GO implicite.
- La réconciliation du schéma n'est pas modifiée par G43, et aucune nouvelle prétention de conformité légale n'est formulée.

Tests locaux : les fichiers importés du SHA G42 ont été récupérés via le connecteur (empreintes blob Git identiques). Les tests G42 (7) et G43 (10) sont exécutés hors réseau ; le checkout complet n'est pas disponible par Git CLI (chaîne TLS non reconnue), de sorte que la validation globale est laissée à la CI GitHub du candidat. Toutes les preuves du dépôt sont techniques ; aucune preuve privée n'est déposée. 
