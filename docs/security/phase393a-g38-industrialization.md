# TKD365 Pro — A05.02.03-E06.03.05-G38
## Industrialisation candidate et dossier de mise en service

Ce travail est un **candidat GitHub, non une certification de production**. Il préserve le portail public /verify-documents, /verify-license, /verify-institutional, gratuit, libre, sans compte ni authentification, et les fonctionnalités existantes, le visuel, offline-first et les options cPanel/VPS. Aucune connexion Supabase production, migration réelle, activation de rôles, création de clés nationales, déploiement, fusion, ordonnanceur ou décision fédérale n'a eu lieu. Les opérations administratives restent privées et en ligne.

### 1. Audit historique segmenté à haut volume

Le registre cible les empreintes stockées G33 (archives) et G35 (file et traitements). Les cinq registres G36 restent couverts par la capture G37 ; les ancrages G37 sont qualifiés séparément par le cycle de témoins G38. Le contrôle segmenté ne remplace pas la vérification des reçus sous-jacents, des signatures/horodatages G34, des octets physiques ou des suppressions privilégiées. Le périmètre temporel est **la date d'enregistrement/se scellement**, non l'heure d'origine de l'archive : une archive tardive est un événement nouveau. Un historien doit couvrir toutes les périodes pertinentes, y compris les périodes ultérieures, et conserver les références indépendantes des preuves historiques.

- Une campagne immuable couvre une plage UTC alignée à la minute, fermée depuis au moins une heure entière, de 31 jours maximum.
- Chaque segment de 1 minute à 24 heures débute exactement à la fin du précédent, au maximum 5 000 segments par campagne. Limites de 120 archives et 64 MiB de manifestes, 10 000 événements, 5 000 traitements par segment. Dépassement => diviser la plage ; aucun tronquage silencieux. Si la limite est dépassée à la minute, une qualification ultérieure de sous-segmentation est requise.
- Les empreintes des manifestes G33 et des événements G35 sont recalculées ; liens avec le précédent y compris hors segment, cohérence de séquence et absence de traitement orphelin. Index temporels candidats à évaluer sur la volumétrie réelle.
- Les segments eux-mêmes sont enchaînés SHA-256 ; chacun est relu et comparé après la fin de la couverture. Relecture négative, lacune, erreur, segment non couvert, preuve altérée, campagne vide ou relecture de plus de 24 h => interdiction de scellement de réussite. Les preuves échouées demeurent conservées et une nouvelle campagne est nécessaire en cas d'altération.
- Le sceau G38 engage les références ordonnées de tous les segments et relectures. Ancrage externe possible comme sujet segmented_audit dans G37. Le contrôle hors ligne exige les empreintes indépendantes du sceau et des segments, vérifie couverture, chaîne, ordre, relectures et totaux.
- Le verrou de campagne ne bloque pas le service de vérification ni les traitements G35 ; cohérence du snapshot d'une requête et relectures ultérieures, pas un gel transactionnel sur plusieurs jours. Le sceau constate l'état observé, **ne garantit pas l'absence de modification ultérieure** ; une relecture ultérieure négative interdit un nouveau dossier prêt à examiner. Limiter les droits de modification, surveiller l'horloge, garder les pins en dehors de la base. Les agrégations et les temps de relecture doivent être qualifiés sur le PostgreSQL jetable et une infrastructure de recette représentative.

RPC privé du rôle tkd365_g38_auditor : phase393a_g38_open, phase393a_g38_append_segment, phase393a_g38_recheck, phase393a_g38_seal_campaign. Le détail exact issu du RPC est conservé séparément par l'opérateur ; l'accès direct aux tables est interdit. Exemples de commande hors ligne :

    node scripts/release/g38-qualification.mjs campaign campaign-seal.json SEAL_SHA independent-index.json

L'index privé est un tableau de références {segmentFile,segmentPin,recheckFile,recheckPin}. Fichiers exacts, pins provenant d'un canal indépendant. CLI bornée à 32 MiB de contenu cumulé ; ne pas réduire la couverture pour contourner la borne. Test de 1 000 segments et 10 000 événements **métadonnées synthétiques**, non recette de charge SQL.

### 2. Gouvernance du cycle de vie des témoins

Les rôles techniques G38 sont NOLOGIN/NOINHERIT/NOBYPASSRLS ; neuf registres RLS append-only, sans privilège direct. L'administrateur institutionnel actif propose l'initialisation, la rotation de l'ensemble de trois témoins Ed25519 ou la révocation d'un témoin connu ; un second administrateur actif approuve. Le corps exact lié à la tête courante est ensuite signé par deux racines de gouvernance G38 distinctes, à partir d'une politique et d'un registre G34 épinglés de façon indépendante. Les racines de gouvernance ne sont ni les racines G34, ni les clés d'archive G34, ni un témoin. Les trois témoins nouveaux doivent également être distincts de tous ces ensembles et de tous les témoins déjà utilisés. Les tests utilisent des clés et une TSA de laboratoire, pas des identités fédérales réelles.

Le rôle tkd365_g38_attestor enregistre l'événement après **vérification hors ligne** du quorum, du jeton RFC3161, de la chaîne et de la tête externe. PostgreSQL vérifie structure, transition, empreintes, séquence, approbations indépendantes et fraîcheur ; il ne vérifie pas les signatures ni la TSA. Le rôle doit rester cloisonné et le vérificateur doit être imposé par le dispositif d'exploitation ; aucun jeton ou secret fourni par le candidat.

- Rotation : historique non supprimé ; signatures antérieures vérifiées dans leur cohorte temporelle, pas pour de nouveaux ancrages.
- Révocation : toute preuve signée par ce témoin est conservée, mais classée en quarantaine si elle était qualifiable. Les ancrages pré-G38 sans cohorte vérifiée restent non qualifiés, pas rétroactivement autorisés. Les nouveaux ancrages G37 exigent deux témoins actifs de la cohorte à l'heure attestée et actuelle. Rejeu exact reste historique ; aucun changement de preuve.
- Une perte de quorum bloque les nouveaux ancrages, **pas les vérifications publiques**. La réconciliation G37 et les dossiers G38 vérifient l'éligibilité actuelle des ancrages concernés. Une décision antérieurement close n'est pas effacée ou automatiquement annulée ; les conséquences institutionnelles d'une révocation rétrospective nécessitent instruction distincte.
- Les racines de gouvernance elles-mêmes ne sont pas automatiquement renouvelables par ce module. Une cérémonie contrôlée, gestion des compromis racines, KMS/HSM, indépendance effective des opérateurs, politique de TSA et ancrage indépendant du registre sont à qualifier. La chaîne offline est bornée à 512 événements, fail-closed au-delà.

Point d'entrée opérateur hors réseau (exemples, aucune clé réelle dans Git) :

    BASE=(governance.json GOVERNANCE_SHA trust.json TRUST_SHA g34-ledger.json G34_HEAD witness-records-index.json INDEPENDENT_WITNESS_HEAD)
    node scripts/release/g38-qualification.mjs ledger "${BASE[@]}"
    node scripts/release/g38-qualification.mjs sign "${BASE[@]}" event-body.json INDEPENDENT_BODY_SHA governance-a.pem > signature-a.json
    node scripts/release/g38-qualification.mjs sign "${BASE[@]}" event-body.json INDEPENDENT_BODY_SHA governance-b.pem > signature-b.json
    node scripts/release/g38-qualification.mjs query "${BASE[@]}" event-body.json INDEPENDENT_BODY_SHA signature-a.json signature-b.json TSA_ID > request.tsq
    # Remettre les octets exacts de request.tsq à une TSA autorisée par circuit distinct.
    node scripts/release/g38-qualification.mjs seal "${BASE[@]}" event-body.json INDEPENDENT_BODY_SHA signature-a.json signature-b.json TSA_ID request.tsq response.tsr > event.json
    node scripts/release/g38-qualification.mjs verify-anchor "${BASE[@]}" anchor.json INDEPENDENT_ANCHOR_SHA SUBJECT_SHA PREVIOUS_G37_SHA G37_SEQUENCE

La politique de gouvernance est {schema:"tkd365.g38.governance-policy.v1",roots:[{id,spki},...]}, exactement 3 racines. L'index du registre témoin est un tableau ordonné de chemins de fichiers enveloppes ; la tête indépendante est requise. Les commandes sign doivent être exécutées dans des domaines de garde différents. Conserver le corps et les enveloppes exacts (pas de reformatage). L'opérateur qualifié vérifie la preuve et inscrit l'événement et le temps TSA via l'attestor. L'ancienne CLI G37 est une primitive de signature/verification, pas un vérificateur de révocation suffisant ; utiliser verify-anchor G38 pour l'éligibilité.

### 3. Certification technique multisites, WORM et dossier institutionnel

Le candidat crée un registre d'attestations liées à une **révision Git exacte** (SHA 40 hex) et à une référence opaque d'évaluateur. Sept familles : CI/SQL jetable, compilation/navigateur, charge, WORM physique, reprise multisite réelle, revue sécurité, protection des données. Le dernier résultat de chaque famille pour cette révision prévaut ; résultat absent, laboratoire, échec, pièce altérée ou datant de plus de 30 jours = manque. Aucun document, PII, secret ou clé privée dans les RPC de qualification.

Le validateur de pièces externes impose un corps exact, pin indépendant, révision, évaluateur, périmètre (laboratory / external_attestation) et critères avec verdict et empreinte de preuve. Multisite : deux identifiants de sites distincts, perte de site et de réseau, intégrité de restauration, mesure RPO/RTO, observateur indépendant. WORM : verrouillage de rétention, refus d'écrasement et de suppression, restauration indépendante et audit de rétention. Un résultat structuré « passed » ne prouve pas que le site, le stockage ou l'attestation existent ou ont été examinés ; l'évaluateur doit vérifier les pièces originales, le signataire, les contrats et les traces physiques indépendamment. Les évaluations de laboratoire ne sont jamais assimilées à une attestation réelle.

    node scripts/release/g38-qualification.mjs evidence evidence.json INDEPENDENT_EVIDENCE_SHA CANDIDATE_REVISION

Le rôle tkd365_g38_qualifier enregistre le pin et le verdict et constitue le dossier avec une campagne G38 complète ancrée, une paire de restaurations G37 récente ancrée, tête G34 et tête des témoins, et les pièces pour la même révision. Les corps et empreintes sont conservés ; dossier lui-même ancrable comme institutional_dossier. Un dossier complet peut seulement être **prêt pour revue indépendante**, jamais autorisé à publier par une déclaration technique. Vérifier de nouveau l'état des preuves et des témoins à la date de décision : un dossier ancien est un instantané historique, pas un état actuel. La décision de la FITKD doit être explicite, indépendante des exécutants, documentée et séparée de tout déploiement futur. Dashboard privé G38 avec publication bloquée par conception.

### 4. Qualification et limites actuelles

Les scénarios autonomes vérifient la chaîne de campagne sur 1 000 segments synthétiques, lacunes et relectures altérées, quorum de gouvernance, vrai horodatage RFC3161 de laboratoire, rotation, révocation, maintien des preuves et refus de réemploi des témoins. Les contrôles de rôle, relectures, intégrité SQL structurelle et absence de publication sont intégrés au runner de reconstruction jetable. PostgreSQL non disponible localement ; **sondes SQL non exécutées**. TypeScript complet, compilation, navigateur, charge et CI à confirmer. Aucun exercice physique multisite, mesure RPO/RTO contractuelle, mécanisme WORM réel ni certification juridique/organisationnelle n'a été qualifié. Ne pas mettre en service sur ce seul résultat.

Résultat local au 29 décembre 2026 : 66 tests de régression ciblés réussis (phases 39, 39.1, 39.2, G31–G38), auxquels s'ajoute le scénario CLI d'audit indépendant réussi (67 distincts au total), et 2 contrôles du plan de qualité réussis. Aucun accès production. La recette complète reste bloquée jusqu'à qualification et validation indépendante.
