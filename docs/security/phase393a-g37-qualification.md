# TKD365 Pro — A05.02.03-E06.03.05-G37
## Qualification candidate, réconciliation et ancrage indépendant

Candidat de recette jetable exclusivement dans GitHub. Aucun accès Supabase production, migration réelle, fusion, déploiement, emission de jetons, provisionnement de témoins, activation d'ordonnanceur ou notification externe. Le portail /verify-documents, /verify-license et /verify-institutional demeure **public, gratuit, libre et sans authentification obligatoire**. Aucun changement du contrat public, de l'identité visuelle, des fonctions hors ligne existantes ni des options cPanel/VPS.

### 1. Séparation institutionnelle
Cinq registres append-only, RLS et sans accès direct : audits, approbations, instantanés G36, paires d'exercices et ancrages. Deux rôles techniques NOLOGIN/NOINHERIT/NOBYPASSRLS :
- tkd365_g37_auditor : rapport indépendant de réconciliation, capture des cinq registres G36 et déclaration d'une paire logique de restaurations.
- tkd365_g37_witness : préparation du corps canonique SQL et enregistrement exact d'une enveloppe déjà vérifiée cryptographiquement hors ligne. Aucun pouvoir de clôture ou de publication.
- Super Administrateur institutionnel actif : lecture agrégée, approbation indépendante d'un audit actuel, puis parcours G36 de résolution et clôture. L'agent ayant pris en charge l'incident ne peut approuver son audit ; la clôture G36 exige un autre administrateur que le proposant.

Le rôle witness doit impérativement être opéré avec le vérificateur hors ligne et des clés/identités distinctes ; PostgreSQL vérifie le contrat structurel, le lien transactionnel, la tête, la fraîcheur et les empreintes mais **ne vérifie pas lui-même les signatures ni la TSA**. Protection des secrets et journal externe restent des exigences distinctes.

### 2. Réconciliation des alertes verrouillées

G36 vérifiait seulement les 2 archives et 500 événements les plus récents. Le nouvel audit vérifie le périmètre **complet des empreintes stockées** G33 ou G35 dans les limites suivantes : 2 000 archives et 256 MiB de manifestes, ou 20 000 événements et 5 000 traitements. Contrôle de continuité et de séquence de la file, empreintes recalculées, traitements orphelins. Couverture vide ou dépassement de borne => non complète ; erreur non nulle => interdiction de levée. Cela ne remplace pas la vérification exhaustive des signatures G34, des reçus sous-jacents, du stockage réel ou des suppressions par un administrateur privilégié. Les empreintes externes historiques doivent être conservées et rapprochées.

1. G36 : prise en charge de l'incident par un administrateur actif.
2. L'auditeur prépare et conserve le dossier externe, avec référence de preuve SHA-256 indépendante, et enregistre G37 l'audit de l'incident et du dernier événement de prise en charge. Aucun effacement ni réécriture de preuve.
3. Deux témoins distincts signent le corps exact lié à l'audit. TSA de confiance vérifiée, puis enregistrement par le rôle witness.
4. Un autre administrateur approuve si le rapport est ancré, complet, sans erreur, frais (24 h maximum) et correspond toujours exactement à l'état contrôlé.
5. La prochaine observation G36 peut lever le verrou **seulement** si la preuve est toujours actuelle, puis demande de résolution et clôture indépendantes. Le serveur refait le contrôle avant chaque décision ; un changement (même légitime) du périmètre exige une nouvelle preuve. Une réapparition du signal relance l'instruction. La prise en charge manuelle est de nouveau possible après récidive automatique sans acteur.

Les seuils et opérations agrégées doivent être qualifiés à l'échelle réelle. Pour le volume dépassant les bornes, employer ultérieurement des segments ancrés et réconciliés, jamais assouplir les règles sans recette. L'audit sans erreur n'est pas preuve de conformité réglementaire.

### 3. Ancrage cryptographique G37

La capture G36 couvre les cinq tables : inventaires, exercices, observations, incidents et événements. Les textes, métadonnées et chaînes sont contrôlés et les engagements calculés par ordre déterministe ; bornes de 20 000 objets par registre et de 256 MiB par ensemble de textes. La sortie est un corps sans contenu citoyen, à ancrer hors base. Le pin de sujet, la tête G34 et la tête G37 doivent être confiés depuis des canaux indépendants, et non déduits de l'enveloppe proposée. Les enveloppes exactes sont chaînées (séquence, précédent, identité et empreinte du sujet, tête G34). Préparation et enregistrement du corps doivent coïncider, sans saut, substitution ou rejeu divergent. Rétention indépendante des enveloppes et pins en dehors de la base ; la racine SHA-256 seule ne prouve pas une rétention physique.

Le module scripts/release/g37-witness.mjs vérifie la politique témoin distincte des racines G34, trois clés publiques Ed25519 uniques, deux signatures de témoins différents sur les octets exacts du corps, et un jeton RFC 3161 vérifié par la politique TSA G34 préalablement épinglée. La CLI vérifie aussi le registre G34 indépendamment épinglé et refuse la réutilisation de ses clés d'archive. Elle n'envoie rien en ligne ; les clés privées restent exclusivement sur les postes de signature, distincts des services de vérification et de restauration. La politique témoin est épinglée hors archive : aucun générateur de clés nationales, aucune émission ni rotation de clés réelle. Un futur cycle de révocation/rotation des témoins et des checkpoints segmentés reste à qualifier. La vérification de chaîne en mémoire est limitée à 512 ancrages et exige les pins des sujets et de la tête indépendante.

### 4. Point d'entrée opérateur (environnement de recette autorisé uniquement)

Le corps exact vient de phase393a_g37_prepare(kind,id) pour un sujet conservé (audit, instantané ou paire). Dans les exemples suivants, les variables représentent des références indépendantes, jamais des valeurs lues et réputées sûres depuis l'enveloppe elle-même :

    COMMON=(body.json SUBJECT_SHA PREVIOUS_SHA SEQUENCE witnesses.json WITNESS_POLICY_SHA trust.json TRUST_POLICY_SHA ledger.json G34_LEDGER_HEAD)
    node scripts/release/g37-witness.mjs sign "${COMMON[@]}" witness-a-private.pem > signature-a.json
    node scripts/release/g37-witness.mjs sign "${COMMON[@]}" witness-b-private.pem > signature-b.json
    node scripts/release/g37-witness.mjs query "${COMMON[@]}" signature-a.json signature-b.json TSA_ID > request.tsq
    # Fournir la requête exacte à une TSA autorisée par un circuit distinct ; aucune TSA appelée par le module.
    node scripts/release/g37-witness.mjs seal "${COMMON[@]}" signature-a.json signature-b.json TSA_ID request.tsq response.tsr > anchor.json
    node scripts/release/g37-witness.mjs verify "${COMMON[@]}" anchor.json INDEPENDENT_ANCHOR_SHA

Conserver les octets exacts signés (pas de reformatage ni saut de ligne ajouté). Les deux commandes de signature doivent être exécutées de manière cloisonnée par les témoins séparés. Enregistrer l'enveloppe exacte et l'horodatage vérifié via le rôle witness. Le programme ne réalise aucune connexion et n'atteste pas l'indépendance organisationnelle des détenteurs de clés. En cas de modification du checkpoint ou de la tête avant enregistrement, reprendre la procédure avec une nouvelle requête, conserver les anciennes preuves.

### 5. Double restauration logique et limites

La fonction qualifyLogicalPair et la commande pair du module prennent deux copies de sauvegarde G36, deux pins indépendants, le même inventaire et la tête courante, et deux destinations neuves non imbriquées, avec deux UUID de restauration distincts. Fichier JSON de paramètres : backupA, backupB, backupPinA, backupPinB, inventoryPin, policyFile, policyPin, ledgerFile, head, restoreA, restoreB, runA, runB. Les deux rapports G36 doivent être qualifiés, de même inventaire/registre. Une copie dégradée interdit une déclaration de paire qualifiée. Enregistrable avec les IDs des deux exercices G36 et le pin de preuve ; une même paire ne peut être comptée deux fois. Les résultats sont clairement marqués logical-isolation-only, physical_worm=not-qualified, real_failover=not-qualified, publication=blocked.

    node scripts/release/g37-witness.mjs pair pair-fixture.json > pair-evidence.json

Deux répertoires distincts ne prouvent ni une séparation géographique, ni la conformité WORM, ni la résilience au sinistre, ni un RTO/RPO contractuel. La qualification réelle nécessite notamment deux sites indépendants documentés, simulations de perte réseau/de site et de restaurations, garde des clés, stockage WORM et tests de verrouillage/rétention, traces externes vérifiables et validation formelle. Aucun bouton ou RPC de mise en production : le tableau de bord reste bloqué par conception.

### 6. Recette

60 tests autonomes ciblés phases 39, 39.1, 39.2, G31–G37 et 2 contrôles du plan qualité réussis localement (29 décembre 2026). Quorum réel Ed25519/RFC 3161 avec CA de laboratoire, épinglage externe, substitution, rollback de checkpoint, CLI sign/verify, deux restaurations logiques et échec si la seconde copie est altérée. Les sondes SQL sont ajoutées au runner PostgreSQL jetable (dont rôles, preuves structurelles, audit incomplet, non-auto-approbation, verrou et conservation). **Non exécutées localement : PostgreSQL indisponible.** La vérification intégrale TypeScript, le build, la recette navigateur/charge et la CI sont à confirmer. Les preuves SQL structurelles ne sont pas des signatures nationales réelles.

G38 recommandé : qualification complète de la chaîne CI/SQL et applicative, contrôle des témoins/revocation, audit historique segmenté à haute volumétrie, exercice de reprise multisites et WORM en environnement de recette autorisé, dossier formel de décision institutionnelle de mise en service (sans déploiement automatique).
