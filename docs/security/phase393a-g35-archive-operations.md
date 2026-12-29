# A05.02.03-E06.03.05-G35 — Industrialisation du circuit d'archivage institutionnel

**Candidat GitHub exclusivement. NO-GO production.** Le portail national `/verify-documents`, `/verify-license`, `/verify-institutional` et sa passerelle G33 restent gratuits, publics et sans compte. Le processus G35 et sa supervision privée ne participent pas au chemin critique d'une consultation.

## Circuit transactionnel

1. Découverte bornée des heures UTC closes contenant des reçus (20 par tick, maximum 50 par appel). Par défaut, les 24 dernières heures closes. Pour reprendre l'histoire, passer `p_from` (heure UTC exacte) à la RPC de découverte, par fenêtre de 24 h ; avancer seulement après un inventaire réconcilié. Aucun reçu, archive ou ancrage antérieur n'est effacé. Les heures déjà ancrées sont exclues : la réattestation après révocation relève du circuit G34, pas d'une nouvelle signature automatique.
2. Job unique par heure, événements append-only, chaîne SHA-256 liée à l'événement précédent. Bail de cinq minutes, jeton aléatoire et contrôle de l'état courant ; une reprise après expiration reçoit un nouveau bail. Une admission concurrente est sérialisée par verrou DB, une seule heure est réclamée par tick. Aucun verrou de file pendant le scellement G33 ; les opérations de clôture prennent le verrou de confiance puis celui de file.
3. Phase préparation : scellement idempotent G33 de l'heure, signature d'archive par la clé G34 active, création de la requête d'horodatage RFC 3161. Le poste écrit un spool privé à nom de job et la requête .tsq en mode exclusif, synchronise et relit avant d'avancer. Le même job ne génère pas un nouveau nonce s'il possède déjà un spool valide. La file retient l'empreinte exacte du manifeste et du spool, impossible à remplacer au changement de phase.
4. Phase attestation : réponse .tsr obtenue séparément auprès de la TSA approuvée ; paquet vérifié selon le point de contrôle G34 actuel. La première réponse vérifiée est conservée à l'identique ; une autre réponse, même valide pour le même nonce, est un incident à instruire. Paquet répliqué et relu dans deux répertoires distincts, dont les SHA-256 sont contrôlés. Cette opération n'est pas une preuve WORM physique.
5. L'attestateur G34 indépendant, avec politique et point de contrôle épinglés, vérifie le paquet, la conservation et l'ancrage ; il enregistre le résultat via sa RPC distincte. Le rôle de traitement ne peut pas créer un ancrage. Il ne clôture que si l'ancrage G34 correspond à l'heure, au manifeste du job et à une clé toujours admissible. Un paquet dont la clé est ensuite révoquée reste conservé et apparaît parmi les clôtures en quarantaine.
6. Repli : attente TSA ou attente attestateur, reprise différée (120 secondes au premier échec, exponentielle plafonnée à une heure), maximum six admissions par phase avant blocage. Un défaut de confiance ou de conservation bloque immédiatement. Les opérations réseau ambiguës ne sont pas relancées automatiquement ; le bail expire et le job est repris. La file ne présente pas un échec comme une clôture.
7. Le Super Administrateur actif consulte les agrégats, les 50 plus anciens jobs bloqués et peut confirmer une reprise **après** instruction de l'incident. Les preuves déjà enregistrées sont conservées ; la reprise remet le nombre de tentatives à zéro dans un événement historisé, sans modifier la phase ou les empreintes.

Les limites (5 minutes, 6 admissions et fenêtre 24 h) sont des paramètres candidats. Les opérations longues de vérification de registre, les latences TSA et l'attestation humaine nécessitent un étalonnage sur environnement isolé. La fenêtre de découverte évite de balayer tout l'historique à chaque tick ; les heures antérieures à la fenêtre doivent être rapprochées par backfill explicite. Qualifier la concurrence, les index et le coût des agrégats sur volume national avant service.

## Exécution candidate (non activée)

`tkd365_g35_worker` est un rôle NOLOGIN, NOINHERIT, NOBYPASSRLS. Seulement les RPC de découverte/claim/préparation/déférer/état d'ancrage/clôture. Aucun accès direct aux tables, aucun rôle de gestion des clés ni d'ancrage G34. L'authenticator, l'émission du JWT dédié et la surveillance sont des opérations à autoriser séparément. N'utiliser ni service_role ni token utilisateur.

L'outil `scripts/release/g35-worker.mjs` exécute **un seul tick** si explicitement autorisé ; aucun cron ou service n'est créé. Le poste d'archive doit être séparé du serveur web cPanel/VPS et placé dans un domaine de confiance avec accès limité, clés protégées, journalisation des métadonnées uniquement et rapprochement des droits. Le poste doit disposer de Node et de l'OpenSSL configuré par G34. Secrets et chemins ne doivent jamais être placés dans le dépôt, Vite ou les journaux.

| Configuration (poste dédié) | Objet |
|---|---|
| `TKD365_G35_ENABLED=true` | Autorisation explicite d'un tick (à ne pas renseigner sur le web public) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TKD365_G35_WORKER_JWT` | Origine HTTPS racine approuvée, jeton technique à durée courte |
| `TKD365_G35_POLICY_FILE`, `TKD365_G35_POLICY_SHA` | Politique G34 épinglée indépendamment |
| `TKD365_G35_LEDGER_FILE`, `TKD365_G35_LEDGER_HEAD` | Registre G34 et point courant indépendant |
| `TKD365_G35_ARCHIVE_KEY_FILE`, `TKD365_G35_TSA_ID` | Clé d'archive active en coffre ; empreinte certificat TSA, jamais la racine |
| `TKD365_G35_SPOOL`, `TKD365_G35_TSA_INBOX` | Répertoires privés préexistants, export .tsq vers TSA et réception .tsr associés au job |
| `TKD365_G35_PRIMARY`, `TKD365_G35_SECONDARY` | Deux lieux distincts ; exiger domaines de panne indépendants et WORM en production |
| `TKD365_G35_BACKFILL_FROM` | Facultatif : fenêtre historique fixe d'une journée, heure UTC exacte |

Commande de qualification autorisée sur environnement isolé seulement :
```sh
node scripts/release/g35-worker.mjs tick
```

Le worker ne contacte pas la TSA : transmettre la requête DER à la TSA approuvée par la procédure institutionnelle ; déposer exactement la réponse `JOB_ID.tsr` dans l'inbox protégée. L'outil expose aussi les commandes locales indépendantes, permettant une séparation réseau/poste hors ligne :
```sh
node scripts/release/g35-archive-job.mjs prepare claim.json archive.json /coffre/archive.pem policy.json POLICY_SHA ledger.json HEAD TSA_ID /spool
node scripts/release/g35-archive-job.mjs finalize claim-attest.json JOB_ID.tsr policy.json POLICY_SHA ledger.json HEAD /spool /primary /secondary
```
Le premier résultat permet à l'opérateur d'appeler `phase393a_g35_defer` avec outcome awaiting_timestamp et les deux hashes. Le second donne l'ancrage à transmettre à l'attestateur G34. La clôture par `phase393a_g35_complete` utilise un bail actuel et le package SHA indépendant ; si la preuve manque, continuer l'attente sans recréer un paquet. Les répertoires sont administrés séparément : préserver aussi le spool, les réponses, politique et points de contrôle lors d'une sauvegarde. En cas de réponse substituée, corruption, clés révoquées ou répertoires indisponibles, bloquer le traitement et enregistrer l'incident.

La supervision `/super-admin-archive-operations` est accessible depuis le tableau G34, en ligne uniquement, avec RPC protégées par le profil actif super-admin. Elle ne rend publiques ni les baux ni les preuves.

## Recette et décision

- Tests autonomes G35 : validation de bail et phase, endpoint et rôle dédiés, préparation/attente, refus de clôturer sans ancrage, quarantaine, absence de relance ambiguë, accès public préservé.
- Essai intégré G34/G35 avec véritable TSA OpenSSL **fictive**, requête et réponse reprises à l'identique, deux réplications privées, spool altéré et réponse substituée refusés. Aucun appel Internet.
- Probes SQL G35 dans base jetable : séparation des rôles, découverte et baux, expiration simulée, liens G33/G34, preuves de file et blocage/réouverture, chaîne des événements et immuabilité. Le fixture G34 est structurel ; ne pas confondre avec la vérification RFC3161 de l'outil.
- Une exploitation réelle exige la recette PostgreSQL et la CI complète, un fournisseur de TSA valablement approuvé, une infrastructure WORM et une politique de garde des clés, test de crash et concurrence multi-instance, inventaires de backfill et de restauration, plan de continuité, approbation institutionnelle, mise en place d'un ordonnanceur dédié avec alertes (aucun ordonnanceur activé ici). Les seuils et la charge cible restent à mesurer, la capacité et la disponibilité réelles ne sont pas qualifiées.

### Résultats locaux
46 tests autonomes ciblés réussis (8 contrôles G35, dont l’essai cryptographique intégré ; 38 régressions G31–G34 et 39/39.1/39.2) et 2 contrôles du plan qualité. Syntaxe Node du runner et des outils vérifiée. Les probes SQL et la compilation web intégrale restent à exécuter en CI, PostgreSQL et dépendances TypeScript absents du contexte local.
