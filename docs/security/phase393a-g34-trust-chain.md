# A05.02.03-E06.03.05-G34 — Chaîne de confiance documentaire

**Candidat GitHub uniquement. NO-GO production.** Le portail citoyen conserve exactement ses trois routes publiques et l'API anonyme G33. Aucun compte, mot de passe, CAPTCHA obligatoire ou paiement. L'archivage de ses reçus ne doit pas bloquer le contrôle documentaire direct. Aucun secret réel, accès Supabase production, migration réelle ou déploiement.

## Périmètre et séparation des autorités

Le registre G34 concerne les clés Ed25519 des archives de reçus G33, distinctes des clés de grades Phase 39.2, des JWT de transport et des secrets HMAC de quotas G33. Les clés privées ne sont jamais saisies dans le portail, la base, les fichiers publics ou GitHub. Deux super-administrateurs actifs distincts proposent et approuvent, puis deux des trois gardiens de clés racines **distinctes** signent le corps exact de la décision hors ligne. Une autorité d'horodatage (TSA) indépendante signe une empreinte de la décision signée. Le rôle technique `tkd365_g34_attestor` NOLOGIN, sans héritage ni contournement RLS, ne reçoit que des RPC d'import et d'ancrage. Son provisionnement et ses memberships sont volontairement absents.

**Important :** PostgreSQL contrôle la double décision, les transitions, les dates, le lien exact au registre et les empreintes, mais n'implémente pas la vérification Ed25519/RFC 3161. Celle-ci est effectuée par l'outil isolé G34, avec politique et dernier point de contrôle épinglés hors base. Un résultat SQL ne constitue pas à lui seul une preuve cryptographique ; une identité technique compromise doit être suspendue et ses écritures rapprochées du registre indépendant.

| Action | Effet après import vérifié |
|---|---|
| Activation | Une clé nouvelle (jamais réutilisée) devient active si aucune ne l'est. |
| Rotation | La précédente passe à « retirée » et la nouvelle à « active » dans une seule décision. |
| Retrait | Fin normale d'utilisation ; les anciens paquets horodatés avant le retrait restent vérifiables. |
| Révocation | Tous les paquets de cette clé sont mis en quarantaine, sans effacement ; même les anciens ne reçoivent plus de verdict de confiance automatique. |

Les demandes non exécutées restent historisées. Une attestation préparée sur un ancien point de contrôle est rejetée ; demander une nouvelle préparation. Ne pas importer une décision erronée ou un lot contesté. Le registre s'arrête à 512 événements, avec une cérémonie de renouvellement de registre planifiée avant épuisement. L'UI privée `/super-admin-documentary-trust` permet de proposer, approuver, préparer le corps à signer et suivre les compteurs. Aucun accès aux identités des citoyens.

## Préparer la politique de confiance indépendante

Sur un poste de garde hors ligne qualifié, créer la politique JSON `tkd365.g34.policy.v1` :
- `roots` : trois objets exacts `{id,spki}`, clé publique Ed25519 DER SPKI de 44 octets codée Base64, id SHA-256 du DER. Les trois gardiens et dispositifs privés sont indépendants. Les clés racines ne doivent pas servir de clés d'archive.
- `tsa` : de 1 à 8 objets `{id,ca_pem,ca_sha256,oid,status}`. id est SHA-256 du DER du certificat **signataire TSA**, ca_pem un certificat CA de confiance, ca_sha256 SHA-256 des octets PEM exacts, oid politique numérique explicitement autorisée, status trusted ou revoked.
- épingler le SHA-256 des octets de cette politique et le dernier hash du registre dans des canaux indépendants de la base et du paquet. Initialiser `ledger.json` à `{"schema":"tkd365.g34.key-ledger.v1","events":[]}` et son point de contrôle à 64 zéros. Ne jamais reprendre un point de contrôle ancien transmis avec une archive ; rapprocher avec le point national actuel. Toute modification politique, renouvellement des racines, certificat TSA, révocation ou changement de gardien nécessite une cérémonie distincte, avec preuves et révocation contrôlée. Les anciens éléments de politique restent conservés sous scellé.

L'outil exige Node compatible et OpenSSL Linux approuvé (`/usr/bin/openssl`). Il ne contacte pas la TSA ni Internet ; les seuls objets à transmettre à la TSA choisie sont les requêtes RFC 3161 DER, qui portent les empreintes. Les réponses sont vérifiées avec le nonce de la requête, SHA-256, OID, signature, chaîne CA, certificat effectivement signataire épinglé et date du jeton. La politique actuelle attend un horodatage à la seconde (fraction nulle), UTC, et un certificat TSA dédié ; éviter les décisions de rotation la même seconde qu'un ancien scellement. Un timestamp situé plus de cinq secondes dans le futur est rejeté. L'horloge du vérificateur doit être surveillée. Aucun OCSP ou CRL en ligne automatique : avant toute mise en service, une politique institutionnelle doit vérifier la révocation des certificats, la disponibilité de l'autorité, sa chaîne et sa gouvernance. Une TSA révoquée bloque la vérification de ses preuves, y compris du registre ; ne pas contourner ce blocage.

## Cérémonie et ancrage

Utiliser des chemins protégés, un opérateur indépendant, des clés hors du dépôt. Les commandes suivantes sont des exemples pour environnement de qualification, sans clé fournie :

1. Proposer et approuver la demande dans l'interface. Préparer son corps exact JSON `body.json`. Les gardiens vérifient la décision institutionnelle et le point de contrôle indépendamment.
2. Chaque gardien signe ce corps avec **sa propre clé** :
   ```sh
   node scripts/release/g34-trust-chain.mjs sign-event body.json policy.json POLICY_SHA /coffre/gardien-A.pem sigA.json
   node scripts/release/g34-trust-chain.mjs sign-event body.json policy.json POLICY_SHA /coffre/gardien-B.pem sigB.json
   ```
   Constituer un tableau JSON `signatures.json` des deux objets signatures. Générer la requête, obtenir sa réponse auprès de la TSA approuvée, vérifier et écrire le nouveau registre sans écraser l'ancien :
   ```sh
   node scripts/release/g34-trust-chain.mjs event-query body.json signatures.json policy.json POLICY_SHA TSA_CERT_SHA event.tsq
   node scripts/release/g34-trust-chain.mjs append-event body.json signatures.json event.tsq event.tsr TSA_CERT_SHA policy.json POLICY_SHA ledger.json ANCIEN_HEAD ledger-suivant.json
   ```
   Conserver la sortie `head, sequence, trusted_at, event_text` avec les preuves. L'attestateur qualifié appelle `phase393a_g34_import_event(p_event_text,p_trusted_at)`, avec le texte **exact** et la date vérifiée ; comparer hash retourné et head. Après rapprochement, conserver et distribuer le nouveau point de contrôle indépendant par un canal sécurisé. Aucun import sur une branche de décision divergente ; instruire l'incident.
3. Vérifier le registre :
   ```sh
   node scripts/release/g34-trust-chain.mjs verify-ledger policy.json POLICY_SHA ledger-suivant.json HEAD_ACTUEL
   ```
4. Obtenir l'archive G33 close et signer avec la **clé d'archive active**, via l'outil G33 ; vérifier l'empreinte de clé. Horodater le paquet exact :
   ```sh
   node scripts/release/g34-trust-chain.mjs archive-query archive-signee.json policy.json POLICY_SHA ledger-suivant.json HEAD_ACTUEL TSA_CERT_SHA archive.tsq
   node scripts/release/g34-trust-chain.mjs seal-package archive-signee.json archive.tsq archive.tsr TSA_CERT_SHA policy.json POLICY_SHA ledger-suivant.json HEAD_ACTUEL paquet.json
   ```
   La sortie est un ancrage (heure UTC, nombre de reçus, SHA-256 du manifeste G33, paquet, clé, réponse TSA, point de contrôle, date vérifiée). Ne jamais accepter un paquet dont la clé est révoquée, dont la TSA ou le registre n'est pas vérifiable, dont le timestamp précède son activation ou est postérieur (ou égal) à son retrait.
5. Répliquer dans deux répertoires préexistants distincts, sous contrôle de gardiens de stockage :
   ```sh
   node scripts/release/g34-trust-chain.mjs replicate paquet.json policy.json POLICY_SHA ledger-suivant.json HEAD_ACTUEL PACKAGE_SHA /archives/primaire /archives/secondaire
   ```
   Écriture exclusive sans écrasement (rejeu exact possible), synchronisation disque et relecture intégrale. Tant que les deux preuves de dépôt ne sont pas rapprochées, ne pas ancrer. Le rôle attestateur appelle `phase393a_g34_anchor_archive` en mappant la sortie validée : p_hour=hour, p_receipt_count=receipt_count, p_manifest_sha=manifest_sha256, p_package_sha=package_sha256, p_key=key_id, p_trusted_at=trusted_at, p_timestamp_sha=timestamp_sha256, p_ledger_head=ledger_head. Le SQL vérifie l'archive G33 réelle, unicité heure/clé et état autorisé. Chaque ancrage porte son sceau, sans remplacement. Une nouvelle clé peut réattester un manifeste G33 après instruction : le paquet antérieur reste en quarantaine.
6. Restitution depuis la copie primaire puis secondaire seulement si la première ne vérifie pas, dans un chemin neuf et séparé :
   ```sh
   node scripts/release/g34-trust-chain.mjs restore policy.json POLICY_SHA ledger-suivant.json HEAD_ACTUEL PACKAGE_SHA /archives/primaire /archives/secondaire /recette/restitution.json
   ```
   Comparer l'empreinte indépendante, effectuer la relecture, historiser par `phase393a_g34_record_restoration` avec UUID de demande, ancrage, point courant, outcome verified et source primary/secondary uniquement sur preuve effective. Sinon outcome quarantined/unavailable sans source. Le journal est append-only ; n'effacer ni l'original corrompu ni les traces.

## Exploitation et limites

L'immuabilité logique (RLS, révocation de droits, triggers append-only et fichier à nom SHA-256 ouvert exclusivement) n'est **pas** un stockage WORM physique. Les copies testées sont de simples répertoires locaux. En exploitation, utiliser deux domaines de panne réellement distincts, stockage verrouillé en rétention, chiffrement au repos, contrôle d'accès administrateur séparé, preuves indépendantes de dépôt et audit, sauvegardes de la politique/du dernier head. Qualifier la rétention légale, la restauration hors site et les objectifs RPO/RTO. Le processus hors ligne peut être effectué depuis un poste séparé d'un hébergement cPanel ou VPS ; ne pas installer les secrets sur le serveur web. Les fichiers et historiques restent privés ; les preuves G33 ne contiennent pas de noms ni numéros de licence.

En cas de TSA indisponible, de clé révoquée ou de stockage défaillant : suspendre l'attestation, conserver les preuves G33 et le backlog, prévenir le responsable institutionnel ; le contrôle citoyen direct G33 continue, sans délivrer de preuve d'archive non qualifiée. Si l'API G33 elle-même est indisponible, son refus fermé demeure. Aucun cache ancien, contournement de quota ou authentification du public. La rotation des JWT et secrets HMAC de G33 conserve son propre circuit et est à organiser séparément. Les opérations cryptographiques G34 sont hors ligne et manuelles ; l'automatisation, la gestion de demandes annulées, les incidents et alertes opérationnelles/relances doivent être qualifiés séparément.

## Recette

Le test Node G34 génère des clés et une CA/TSA de recette (certificats courts, dossier temporaire effacé), utilise de vrais jetons RFC 3161 OpenSSL, altère les preuves, valide rotation, quarantaine, copie secondaire, restauration sans écrasement et indépendance de l'API anonyme. Les probes SQL G34 utilisent seulement une attestation **structurelle fictive** en transaction annulée, pour tester permissions, double contrôle, ordre, ancrage, conservation, revocation et RLS ; elles ne prouvent pas une signature dans PostgreSQL. Le script de recette ajoute cinq tables RLS dans la base jetable, avant les essais de concurrence G29. Le plan qualité est étendu à G34.

Le GO exige la recette SQL réelle jetable, CI intégrale, compilation TypeScript et navigateur, prestataire TSA et politique approuvés, audit des droits et des racines, tests de restauration sur stockage réellement immuable, basculement et mesure des objectifs, approbations et preuves d'exploitation. Aucune activation institutionnelle recommandée avant ces validations.

### Résultats locaux
38 tests ciblés réussis dont 8 G34, plus 2 contrôles du plan qualité. Syntaxe Node vérifiée. PostgreSQL, TypeScript intégral, navigateur, WORM/TSA réels et basculement de production restent non qualifiés.
