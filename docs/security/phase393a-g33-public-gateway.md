# A05.02.03-E06.03.05-G33 — Portail national public : candidat institutionnel

**Décision : NO-GO production.** GitHub uniquement, branche `security/phase-23-registration-documents`, PR 37. Ce lot ne contient aucune migration automatique ni donnée réelle, aucun secret ni autorisation de déployer.

## Contrat public non négociable
- `/verify-documents`, `/verify-license`, `/verify-institutional` restent gratuits, sans compte, sans authentification obligatoire ni CAPTCHA. Les anciens QR restent utilisables avec leur preuve complète ; aucune recherche par nom, aucun accès aux alias privés et aucune exposition de données des mineurs.
- POST même origine `/api/public/verify-document` : 1 KiB JSON non compressé, requête sans paramètres URL, quatre champs exacts (catégorie, UUID, SHA-256 et numéro exact pour une licence). Session navigateur non transmise ; seule la passerelle présente un jeton d'accès technique JWT dédié. Aucun jeton utilisateur ni service-role utilisé par la passerelle.
- Réponse minimale G32, sans nom, photographie, date de naissance, identifiant de personne ni numéro de licence. Un résultat non concluant n'est pas une preuve de fraude. Le reçu atteste le contrôle d'une preuve, non l'identité, le droit de participer ou l'intégrité du PDF. Aucun repli vers une RPC historique, un cache ou un résultat périmé. Hors ligne : vérification impossible ; autres fonctionnalités offline-first inchangées.
- 400 requête invalide, 405 méthode non permise, 429 quota (Retry-After 60), 503 indisponibilité (temporisation 15 lorsque applicable), 200 contrôle concluant/non concluant. Aucun paiement, inscription ou privilège de consultation.

## Défense en profondeur et disponibilité
| Niveau | Paramètre candidat |
|---|---|
| Source | Adresse du socket normalisée IPv4/IPv6 ; les IPv6 sont regroupées en /64. HMAC-SHA-256 du préfixe avec secret commun d'instance et jour UTC. |
| Limite locale | 24 consultations/source/minute, 4 096 entrées maximum, 24 appels simultanés/processus. |
| Quota transactionnel | 20 consultations/source/minute ou 8 non-concluantes ; verrou SQL et état commun à toutes les instances. Une source déjà bloquée ne consomme plus de quota global. |
| Limite globale | 180 admissions/minute G33 ; garde indépendante G32 à 120 tentatives/minute. Les quotas sont des fenêtres fixes, non glissantes. |
| Dégradation | Timeout RPC de 5 s, aucune relance automatique, circuit local de 15 s après 3 erreurs consécutives, une sonde de reprise. |
| Supervision | Super administrateur actif uniquement (contrôle SQL et route protégée), indicateurs agrégés 24 h, saturation, contrôles non concluants, retards archive et purge, sans accès individuel. |

Les adresses brutes ne sont ni stockées dans les nouvelles tables ni envoyées à la RPC. La pseudonymisation n'est pas l'anonymisation. NAT, écoles et clubs partageant une adresse peuvent subir le même quota, et une attaque distribuée peut épuiser la limite globale. Contrôler latence, refus par palier et accessibilité avant tout ajustement. Les résultats négatifs n'engendrent aucun reçu nominatif. Les agrégats ne représentent pas toutes les requêtes HTTP (rejets avant SQL et erreurs de transport sont visibles dans les métriques processus). Les quotas et circuit locaux sont des garde-fous, pas un service national à eux seuls.

## Préparation cPanel et VPS (aucune activation)
Prérequis à faire valider par le responsable de sécurité :
1. Fournir côté API uniquement `SUPABASE_URL` HTTPS, `SUPABASE_ANON_KEY`, `TKD365_PUBLIC_VERIFY_GATEWAY_JWT` (JWT signé par émetteur accepté par PostgREST, rôle exact `tkd365_g33_gateway`, expiration courte), `TKD365_PUBLIC_VERIFY_RATE_KEY` (base64url canonique de 32 octets aléatoires minimum), et éventuellement `TKD365_PUBLIC_VERIFY_TRUSTED_PROXIES` (liste d'IP exactes du dernier proxy fiable, maximum 16, pas de CIDR). Ne jamais injecter ces deux secrets TKD365 dans Vite, les artefacts ou les journaux. Renouveler les JWT avant échéance et coordonner la rotation de clé HMAC sur toutes les instances (préférer une frontière UTC).
2. Le candidat crée deux rôles NOLOGIN, NOINHERIT, NOBYPASSRLS, sans membership ni accès aux tables, droits EXECUTE distincts. Examiner **tous** les droits hérités via PUBLIC, schémas/extensions, fonctions SECURITY DEFINER et rôles existants avant d'autoriser un authenticator PostgREST à prendre le rôle dédié. Ne pas utiliser service_role comme contournement. L'archiviste est une autre identité technique, hors API publique.
3. VPS : backends accessibles uniquement depuis le proxy ou directement avec socket client fiable. Proxy TLS, requêtes de taille et délais limités, suppression des entêtes de provenance clients injectés, journalisation sans query/body/credentials. Exemple Nginx pour un dernier proxy recevant le client réel, à adapter :
   ```nginx
   location = /api/public/verify-document {
       client_max_body_size 1k;
       client_body_timeout 5s;
       proxy_set_header X-TKD365-Client-IP $remote_addr;
       proxy_set_header Authorization "";
       proxy_set_header Cookie "";
       proxy_set_header X-SB-Token "";
       proxy_next_upstream off;
       proxy_connect_timeout 2s;
       proxy_read_timeout 10s;
       proxy_pass http://tkd365_api;
   }
   ```
   Si CDN/proxy supplémentaire, valider d'abord la chaîne de confiance avec les adresses d'origine autorisées. Ne jamais copier X-Forwarded-For fourni par un client. En accès direct, l'entête fourni est ignoré. En cPanel, faire configurer le mapping HTTPS même origine `/api` vers l'application Node, écrasement de l'entête par proxy de confiance ; si ces garanties ne sont pas disponibles, conserver le candidat fermé. L'application refuse une provenance absente/invalide depuis un proxy déclaré. Auditer aussi les journaux de CDN, proxy, hébergeur, fournisseur DB : aucun corps de requête ni secret ; restreindre l'accès et la rétention.
4. Architecture horizontale : deux instances sans état métier local derrière le répartiteur, mêmes clés et DB transactionnelle ; chemin de santé local `/api/readyz`, drainage existant. Le quota est partagé même en alternant les instances. Tests à prévoir : perte d'instance, perte DB, latence, saturation, redémarrage, TTL, rétablissement, paliers 25/50/100 et charge cible réelle sur données synthétiques. Pas de retry de POST ambigu. Haute disponibilité réelle, SLA/RPO/RTO et basculement de base **non qualifiés**.

## Conservation et réversibilité
- Reçus G32 append-only et SHA-256 préservés ; fenêtre d'heure UTC close, verrou partagé avec émission, contrôle de chaque empreinte avant agrégation. L'archive JSON exacte et son SHA-256 sont inscrits en registre privé non modifiable par les rôles applicatifs ; le scellement et la récupération sont idempotents. Une heure déjà scellée interdit une insertion antidatée. Limites : 10 000 reçus et 8 MiB par heure ; au-delà, erreur à instruire, aucune suppression.
- L'archiviste autorisé appelle `phase393a_g33_archive_hour(<heure UTC close>)` pour chaque heure non vide, récupère exactement la réponse JSON dans un fichier protégé. Les heures sans reçu retournent `no_receipts`. Exporter vers un espace privé et signer hors ligne par **Ed25519**, avec empreinte de clé publique SPKI épinglée et clé privée conservée dans un coffre hors dépôt :
   ```sh
   node scripts/release/g33-receipt-archive.mjs sign archive.json archive-signee.json /coffre/archive-private.pem EMPREINTE_SHA256_PUBLIQUE
   node scripts/release/g33-receipt-archive.mjs verify archive-signee.json /coffre/archive-public.pem EMPREINTE_SHA256_PUBLIQUE
   ```
- L'outil vérifie structure autorisée, heure, nombre, ordre, unicité des reçus et SHA-256 du **texte original**, puis signe les octets séparés par domaine. La vérification indépendante refuse l'altération et la substitution de clé. Ne jamais accepter une clé livrée avec le document sans empreinte approuvée. Le scellement technique et la signature Ed25519 ne constituent pas une signature qualifiée, un horodatage opposable ni un stockage WORM. Définir durée de conservation, sauvegarde chiffrée, support immuable, rétention, rotation/révocation de clés, copie hors site, procédure de restitution et contrôle par un tiers habilité avant activation.
- Maintenance : appel archiver `phase393a_g33_prune_sources(10000)` répété par lot jusqu'à zéro, pour nettoyer les pseudonymes de plus de 48 h seulement ; ni reçu ni archive ni agrégat supprimé. Cette purge et l'archivage ne sont pas planifiés automatiquement dans ce candidat. Suivre backlog, volume agrégats et anciens compteurs G32, définir rotation des agrégats selon politique approuvée. Les heures plus anciennes que 24 h nécessitent un inventaire archiviste, non couvert par l'indicateur courant.
- Retour arrière : ne pas rouvrir G32 aux navigateurs sans revue ; suspendre l'API de vérification en cas de défaut et conserver les reçus et scellés. Garder la version de l'API, du schéma et de l'interface synchronisées. Ne jamais effacer les preuves pour restaurer un service.

## Recette et publication
- `node --test scripts/tests/phase393a-g33-public-gateway.test.mjs` : tests sans réseau (IP/proxy, HMAC, DTO, échec fermé, quotas locaux, concurrence, deux instances simulées, signature et routes). Les suites G31–G33 figurent maintenant dans le pipeline qualité explicite.
- `scripts/schema/run-business-rehearsal.mjs` charge successivement G32 et G33 dans une base **locale jetable** après les preuves G32. Probes transactionnelles : absence de droits directs, limite partagée, licence historique, scellement/rejeu, modification interdite, purge, agrégats, deux connexions concurrentes. Aucun SQL en production.
- Avant GO : compilation intégrale, retour CI y compris PostgreSQL/RLS et navigateur, charge réelle sur staging isolé, audit des droits globaux et de l'émetteur JWT, procédure prouvée de disponibilité et d'archivage, approbation fédérale documentée. Ne pas présenter le présent candidat comme une production qualifiée.

### Résultats locaux du 29 décembre 2026
30 tests autonomes ciblés (G31, G32, G33 et régressions 39, 39.1, 39.2) réussis, dont 10 G33. Deux contrôles du plan qualité réussis. Vérifications syntaxiques Node du runner et de l’outil d’archive réussies. PostgreSQL, TypeScript complet, navigateur et qualification HA non exécutés dans cet environnement partiel ; CI à confirmer.
