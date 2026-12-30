# A05.02.03-E06.03.05-G39 — Recette générale préopérationnelle

## Périmètre

Suite de G38 (`66924f78d1a78c22c2e8dcfefe83b73f03dae2b8`), branche `security/phase-23-registration-documents`, PR 37. Le portail national de vérification documentaire reste **public, gratuit, sans compte ni mot de passe**. Rien ne modifie les écrans, les chemins publics, les permissions citoyennes, le passeport sportif, le stockage hors ligne, les modèles cPanel/VPS ou les preuves historiques. Aucun accès à Supabase production, aucune migration réelle, fusion ou publication.

## Corrections candidates

- Le dossier G38 pouvait omettre un segment privé de contre-vérification (`CROSS JOIN LATERAL`). La composition G39 exige une contre-vérification présente et concordante pour chaque segment; les contraintes portent sur les identifiants, la séquence, les bornes horaires, les empreintes, la capture et la relation contre-vérification/segment. Le rejeu d'un scellement ne masque plus une contre-vérification absente ou non concordante.
- Avant la proposition, l'approbation ou l'enregistrement d'un événement témoin et avant de déclarer une ancre éligible, contrôle de la continuité des événements (512 maximum, aligné sur le vérificateur indépendant G38), de l'empreinte des enveloppes, de la demande rattachée et du sceau de l'approbation indépendante; retour non qualifié si le miroir est corrompu.
- Les nouvelles fonctions internes n'accordent aucun droit d'exécution aux rôles citoyens ou techniques. Aucune nouvelle table ni nouvelle permission. Le candidat est réservé au cluster PostgreSQL jetable de recette. Les anciennes preuves ne sont ni réécrites ni supprimées.
- Les contrôles SQL restent structurels; ils ne remplacent ni la vérification indépendante Ed25519/TSA ni un point de contrôle externe du registre. L'empreinte ne constitue pas un horodatage qualifié ou une preuve physique.

## Chaîne de preuve CI et PV

Le workflow qualité vérifie le SHA exact de la branche candidate, collecte également les rapports `phase393a-*.json` jusque-là non inclus dans l'artefact métier, et publie un procès-verbal technique provisoire G39, y compris en cas d'échec. PostgreSQL local est préparé seulement dans les jobs de recette. Le workflow de migration de production reste intact.

`node scripts/release/g39-reception.mjs collect` exige 40 éléments: quick + full, rapports métier G31 à G39, contrats G32 à G39 et preuves de concurrence G31/G32, chacun dans les deux exécutions métier/full. Il vérifie révision, verdicts, couverture des contrôles et absence de régression des contrats critiques. Il produit `quality-results/reception/collected-report.{json,md}` et `manifest.json`; les artefacts CI ont une rétention de 14 jours, pas une conservation WORM.

Sur un checkout vérifié identique et avec les artefacts extraits dans les emplacements prescrits, un examinateur externe peut exécuter :

```sh
node scripts/release/g39-reception.mjs verify REVISION MANIFEST_PATH EXTERNAL_SHA256
```

L'empreinte du manifeste doit être transmise par un canal indépendant et obtenue d'une source authentifiée; une empreinte fournie avec le fichier ne prouve pas son origine. Même toutes les preuves conformes donnent au plus « eligible-for-independent-technical-review », jamais une autorisation. Le rapport ne contient pas de données de citoyens et ne reproduit pas les messages d'erreur non fiables. Décision par défaut, toujours dans le collecteur : NO-GO.

## Résultats réellement observés le 30 décembre 2026

- Régression ciblée G31–G39 et pipeline: **69/69 réussis** (Node 24, réseau externe bloqué).
- Nouveaux scénarios G39: **6/6 réussis**. Collecte complète simulée, preuve absente, ancien SHA, contrôle dupliqué/manquant, dérive contractuelle, empreinte modifiée, frontière CI et charge simulée.
- Recette quick élargie sur espace partiel: **509 tests, 484 réussis, 25 échecs**. Les erreurs constatées concernent des sources historiques absentes et des commandes Git impossibles dans ce workspace non cloné; aucune conclusion de conformité générale. Les fichiers présents ont été récupérés depuis le dépôt par empreinte de blob. La révision exacte du workspace complet n'est pas attestée.
- Paliers synthétiques 25/50/100 requêtes simultanées: 24 admises chacune; 1/26/76 refus HTTP 503 contrôlés, aucun repli vers un ancien RPC et aucune donnée personnelle dans les réponses testées. Aucun débit national, latence SLA, réseau réel ou équilibrage multisite certifié.
- Les sondes PostgreSQL G39 et la répétition G38 sont préparées, **non exécutées** ici (absence de PostgreSQL et de checkout Git complet). Build, audit de dépendances, navigateur, SQL, CI intégrale et examen externe restent à confirmer. Le collecteur local refuse la réception (0/40 preuves CI conformes, révision non attestée).

## Conditions de levée du NO-GO

1. CI sur le même SHA : quick, full, reconstruction et sondes PostgreSQL, build, audit, navigateur et tests d'autorisation.
2. Correction et contre-test de tout écart résiduel, sans exception silencieuse.
3. Qualification en environnement dédié, volumes réels représentatifs anonymisés, sauvegardes immuables, restauration, rotation/révocation, exercices multisites, vérification du dossier G38 et des ancres par examinateurs indépendants.
4. Procès-verbal contradictoire signé des responsables compétents, protection des données, décision institutionnelle explicite. 
5. Aucune de ces conditions n'impose un compte au public; administration séparée et strictement authentifiée.

**G39 ne constitue ni une réception définitive ni une autorisation de mise en service.**
