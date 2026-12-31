# G45.13.10 — Dossier opératoire de qualification cPanel/VPS

## 1. Objet et limites

Ce runbook transforme les écarts du précontrôle G45.13.09 en preuves vérifiables pour un environnement de recette isolé. Il ne constitue ni une autorisation d'accès, ni un ordre de déploiement, ni une qualification automatique.

Périmètre de cette étape : collecte documentaire et contrôles en lecture seule, environnement de recette explicitement désigné et autorisé, comptes et données synthétiques uniquement.

Hors périmètre : Supabase ou toute base de production, identifiants de production, migrations, écritures métier, installations, démarrage/arrêt/rechargement de services, modification DNS/pare-feu/configuration/permissions/certificats, test de charge public, déploiement, publication ou fusion.

**Aucun contrôle distant ne doit être lancé avant d'avoir consigné l'environnement de recette, son propriétaire, son périmètre et l'autorisation explicite.** Ne jamais transmettre de mot de passe, clé privée, jeton, URL avec identifiants ou contenu de fichier `.env` dans un ticket, journal CI ou conversation.

## 2. Identifier le modèle d'hébergement

| Point | cPanel mutualisé | VPS dédié |
|---|---|---|
| Node.js | Confirmer que l'offre autorise l'application et son maintien en fonctionnement | Confirmer runtime et mécanisme de service autorisé |
| Reverse proxy | Obtenir la description exacte du routage fourni ; ne pas supposer que `.htaccess` proxyfie l'API | Examiner vhost Nginx/Apache et liaison API sur loopback |
| PostgreSQL | Confirmer service, version, accès et limites fournisseur | Confirmer serveur, réseau privé, rôles et extensions |
| PostgREST | Confirmer qu'un processus dédié est autorisé et comment les secrets sont protégés | Vérifier processus dédié, configuration protégée et périmètre réseau |
| Services système | Ne pas présumer d'un accès systemd/root | Confirmer droits administrateur et propriétaire du service |
| Sauvegardes | Obtenir politique, rétention et preuve de restauration | Vérifier politique, isolation et restauration de recette |

Le choix cPanel/VPS doit être confirmé par une fiche officielle du fournisseur. Si Node.js, le proxy API ou un service requis ne sont pas supportés, classer le point **bloquant** ; ne pas contourner les restrictions du fournisseur.

## 3. Fiche d'identification préalable

| Champ | Valeur / preuve attendue |
|---|---|
| Identifiant logique | Nom non sensible de l'environnement de recette |
| Fournisseur et offre | Référence documentaire, sans identifiant de compte |
| Type | cPanel mutualisé / VPS |
| Hôte | Nom DNS de recette uniquement |
| Propriétaire technique | Fonction/équipe responsable |
| Autorisation | Référence et date de l'autorisation de recette |
| Périmètre réseau | Origines, destinations et ports approuvés |
| Révision applicative | SHA Git complet attendu |
| Données | Confirmation : données synthétiques uniquement |
| Fenêtre de test | Créneau approuvé et contact de supervision |
| Procédure d'arrêt | Responsable et méthode approuvée, sans exécution ici |

Les détails d'accès restent dans le système sécurisé de l'organisation, jamais dans le rapport public.

## 4. Contrôles en lecture seule

Exécuter uniquement dans le compte ou la machine de **recette** autorisé. Capturer code de sortie et versions ; expurger hôtes internes et chemins sensibles si le rapport sort du cercle technique.

### 4.1 Contrôles génériques

```sh
date -u
uname -srm
node --version
npm --version
php --version
php -m
```

Comparer versions et extensions aux exigences applicatives et à l'offre. Si un binaire manque, noter « non disponible » ; ne pas l'installer. Ne pas utiliser `env`, `printenv`, `phpinfo()` ni afficher la configuration complète ou des fichiers de secrets.

### 4.2 cPanel mutualisé

Dans l'interface cPanel, relever sans copier de secret :
- présence de « Setup Node.js App » ou fonctionnalité équivalente ;
- version Node.js et mode de lancement pris en charge ;
- séparation répertoire applicatif / racine web ;
- mécanisme supporté de routage API vers Node, en conservant le préfixe `/api` ;
- TLS, renouvellement de certificat et redirection HTTPS ;
- limites CPU, mémoire, processus, stockage, inode et durée d'exécution ;
- disponibilité/limites PostgreSQL et PostgREST si hébergés sur l'offre ;
- journalisation et politique de sauvegarde/restauration.

`deploy/cpanel/.htaccess.example` fournit un fallback SPA et des règles de protection. Il **ne constitue pas** un reverse proxy API. Une confirmation écrite de l'hébergeur doit décrire le proxy ou l'architecture alternative supportée.

### 4.3 VPS Nginx / systemd

Consultation uniquement, si l'opérateur dispose déjà des droits :

```sh
nginx -v
nginx -t
systemctl --version
systemctl show tkd365-staging.service \
  -p LoadState -p ActiveState -p SubState -p User -p Group
```

Pour Apache, si utilisé :

```sh
apachectl -v
apachectl -t
```

Ne pas utiliser `systemctl start/stop/restart/reload/enable`, `nginx -s reload`, `apachectl graceful`, `chmod`, `chown`, `ufw`, `iptables` ou des commandes d'installation. Ne pas afficher les unités complètes, fichiers d'environnement, configurations avec secrets ou clés TLS.

`deploy/vps/tkd365-staging.service.example` et `deploy/vps/nginx-staging.conf.example` sont des exemples à faire examiner par l'administrateur ; ils ne doivent pas être activés tels quels.

### 4.4 HTTP/TLS de recette

Seulement après confirmation du DNS de recette, de l'autorisation et du périmètre réseau :

```sh
curl --head --max-time 10 https://STAGING_HOST/
openssl s_client -connect STAGING_HOST:443 -servername STAGING_HOST \
  -brief </dev/null
```

Remplacer `STAGING_HOST` par le DNS de recette autorisé. Ne pas utiliser un domaine de production. Vérifier certificat, chaîne, nom, validité, TLS et absence de redirection vers HTTP. Conserver le statut HTTP et les métadonnées TLS utiles, pas les cookies ni les échanges applicatifs. Les routes internes sensibles doivent rester inaccessibles publiquement ; ne pas tester les routes d'administration avec un compte réel.

## 5. PostgreSQL, PostgREST et sauvegardes

Avant toute connexion à une base, obtenir :
- confirmation écrite qu'il s'agit d'une base de recette isolée ;
- version PostgreSQL et extensions requises ;
- rôle applicatif dédié, privilèges minimaux et séparation des rôles ;
- politique réseau (pas d'exposition publique inutile) et TLS ;
- modèle JWT et secret conservé uniquement dans le mécanisme secret du fournisseur ;
- politique de sauvegarde, rétention, chiffrement et responsable ;
- preuve d'une restauration récente vers une **base de recette distincte**, avec contrôle d'intégrité.

Cette étape ne réalise aucune connexion SQL et n'exécute aucune migration. Une future connexion devra être autorisée séparément, utiliser un compte de recette à privilèges minimaux et ne jamais imprimer la chaîne de connexion.

Pour PostgREST, vérifier version, exécution, protection des secrets, identité DB, schémas exposés, rôles JWT, TLS et restriction réseau. Ne pas démarrer le service ici.

## 6. Matrice des preuves

Pour chaque ligne, joindre une référence interne vers une preuve expurgée, la date UTC, l'opérateur et le SHA applicatif.

| Domaine | Preuve exigée | Statut initial |
|---|---|---|
| Identité / autorisation | Fiche d'environnement et autorisation | À établir |
| Offre / limites | Documentation fournisseur | À établir |
| Node.js / PHP | Versions effectives de recette | À établir |
| Routage API / SPA | Configuration examinée + tests HTTP recette | À établir |
| TLS / DNS | Contrôle TLS du domaine de recette | À établir |
| Processus / permissions | Identité processus, droits minimaux, supervision | À établir |
| PostgreSQL | Version, isolation, rôles, extensions, réseau | À établir |
| PostgREST | Version, JWT, schémas, réseau, TLS | À établir |
| Stockage | Quotas, permissions, persistance | À établir |
| Sauvegarde / restauration | Rapport de restauration sur cible distincte | À établir |
| Journaux / supervision | Rétention, accès restreint, alertes | À établir |
| Continuité | Redémarrage contrôlé et reprise testés en recette, dans une intervention ultérieure | À établir |
| Sécurité applicative | Parcours synthétiques et contrôles d'accès | À établir |

Valeurs autorisées : `not-started`, `passed`, `blocked`, `failed`, `not-applicable`. Une preuve manquante reste `not-started` ou `blocked`, jamais `passed`.

## 7. Critères de décision

**GO documentaire uniquement** si l'environnement est identifié et autorisé ; le fournisseur confirme le modèle d'exécution et le routage ; versions, extensions et limites sont compatibles ; TLS, réseau, processus et permissions sont documentés ; base de recette, rôles et secrets sont séparés ; sauvegarde et restauration sur cible distincte sont prouvées ; toutes les preuves sont datées, expurgées et rattachées au SHA contrôlé.

Un GO documentaire autorise seulement la préparation d'une **recette technique isolée distincte** ; il n'autorise ni migration, ni déploiement, ni publication.

**NO-GO** dès qu'une capacité requise est absente, non supportée ou non démontrée. Ne pas neutraliser une protection, élargir un privilège ou exposer un service pour faire passer le contrôle.

## 8. Rapport de clôture attendu

Le rapport de qualification devra contenir : identifiant logique et type d'hébergement ; référence d'autorisation et période ; SHA Git exact ; matrice de preuves avec liens internes expurgés ; écarts, responsables et actions correctives ; décision du responsable technique et du propriétaire de l'environnement ; périmètre exclu (production, données réelles, migration et publication).

En l'absence de ces preuves, conserver `compatibilityStatus: not-qualified` et `publication: blocked`. G46 demeure bloqué jusqu'à la clôture de toutes les conditions G45 applicables.

## 9. État de cette intervention

Ce document est un runbook versionné. Il n'atteste aucun contrôle sur un serveur réel. Sa rédaction n'utilise ni accès distant, ni secret, ni service, ni base, ni migration, ni sauvegarde, ni déploiement.
