# TKD365 Pro — Phase 17 : préproduction, passerelle et reprise API

Cette phase livre deux modèles d'hébergement **non installés** et une recette automatisée sur les vrais artefacts compilés en configuration fictive. Elle n'expose aucun service local sur le réseau, ne crée aucune instance Supabase, ne provisionne aucune table et n'accorde aucune autorisation de publication. Les observations propres à une instance, identifiants, URL, résultats de sécurité, sauvegardes et clés restent hors dépôt.

## 1. Recette intégrée de la même origine

Le vérificateur de phase 15 assemble les dossiers web/API dans un répertoire temporaire, puis la passerelle de recette les utilise uniquement en mode fixture. Le serveur Node privé et le frontal écoutent sur 127.0.0.1 ; aucun réseau externe n'est autorisé par le garde de test. La passerelle ne prend pas de cible distante, ne publie pas de candidat et ne sert que les fichiers web inventoriés avec SHA-256 vérifié à chaque lecture. Elle est un outil de recette, **pas** un reverse proxy destiné à être exploité en production.

La recette actuelle vérifie :

- Entrée web, route profonde du centre de commandement, manifeste/service worker et un vrai asset JS audité (SHA-256, HEAD et cache revalidation).
- Même origine et préfixe /api intact ; santé JSON 200 ; ancienne route IA payante et route API inconnue 404.
- Refus des fichiers cachés, faux fichiers API, inventaire privé, asset absent et chemins directs de type Supabase ; refus POST sur une route web.
- Simulation d'arrêt réel du processus API : 502 côté passerelle, page web toujours disponible 200, puis relance du même processus (nouvelle instance) et santé API 200. Aucun RTO de production n'est démontré.
- Tests supplémentaires avec API simulée : méthode, corps de requête, query string, cookies, en-têtes relayés de manière contrôlée, rejet des traversées de chemins et d'un corps trop volumineux, altération après vérification.

L'état de vie 200 ne prouve pas que Supabase ou les opérations métier sont disponibles. Le rapport `quality-results/full/handoff-rehearsal.json` indique les codes HTTP et reste bloqué pour publication. Les données et les fichiers de recette sont supprimés après les contrôles. La recette ne modifie pas l'interface.

## 2. Comparaison des deux hébergements

| Sujet | cPanel + Node / Passenger | VPS Linux + Nginx + systemd |
|---|---|---|
| Précondition | Offre hébergeur avec Application Manager/Node compatible et possibilité d'acheminer /api intact vers l'application privée | Accès administrateur au VPS, Node compatible, Nginx, gestion de compte de service et TLS |
| Document root | Uniquement le dossier web audité | Uniquement le dossier web audité |
| API | Application Node privée, entrée index.mjs ; l'hébergeur configure le mapping du même domaine | Service dédié, boucle locale, proxy HTTPS vers /api |
| Configuration | Privée, hors public_html, injectée par le gestionnaire | Fichier privé de service hors du document root |
| Contrôle du proxy | À obtenir de l'hébergeur ; .htaccess seul ne le configure pas | Modèles fournis, à adapter puis vérifier avec nginx -t |
| Continuité | Vérifier comportement du gestionnaire et redémarrage de l'API | Redémarrage contrôlé par systemd ; superviser, ne pas confondre redémarrage automatique et reprise métier |

### cPanel

- Conserver web et API séparément et vérifier le manifeste d'origine via phase 15 après transfert.
- Le modèle `deploy/cpanel/.htaccess.example` refuse chemins cachés, faux chemins Supabase et mutations sur routes web ; laisse le chemin /api au proxy de l'hébergeur. Demander à l'hébergeur de désactiver l'indexation des répertoires, vérifier les directives autorisées, le traitement des erreurs et le mapping /api avant de copier le modèle. L'exception ACME est réservée à l'hébergeur ; ne pas y placer de document privé.
- Confirmer Node 24 et le mécanisme de démarrage de l'entrée ESM. Selon le gestionnaire de processus, le port ou le socket est fourni par l'hébergeur ; ne pas imposer le port VPS à Passenger. Vérifier la possibilité réelle de conserver /api intact ; sinon pas de recette validée.
- L'Application Manager dépend des capacités et réglages du fournisseur. Une offre PHP seule ne suffit pas.

### VPS

- Adapter `deploy/vps/tkd365.nginx.conf.example` (domaine, chemins certificats TLS, chemin web, port) et `deploy/vps/tkd365.service.example` (compte non privilégié, chemin Node 24, dossier API, fichier d'environnement privé). Ne pas installer ces exemples tels quels. Le port loopback 5199 est proposé, pas imposé à un autre environnement.
- Le fichier d'environnement privé du service doit définir PORT=5199, TKD365_BIND_HOST=127.0.0.1, NODE_ENV=production, et les réglages serveur autorisés. Ne pas exposer le port ni le fichier privé via Nginx. Le modèle garde /api, le corps et la query ; refuse l'interception des erreurs et le cache API ; fixe les en-têtes de proxy pour le domaine confirmé.
- Le compte de service doit pouvoir lire l'API, et le compte du serveur web seulement les fichiers web. Les dossiers de preuve et les anciens manifests ne sont pas publics. Les protections systemd en lecture seule doivent faire l'objet d'une recette avec les dépendances runtime réelles ; en cas de besoin d'écriture, autoriser seulement le chemin nécessaire.
- Vérifier la syntaxe de la configuration Nginx (`nginx -t`) et du service (`systemd-analyze verify` sur le vrai fichier adapté), TLS, firewall, taille maximale des requêtes légitimes, délais et journalisation sans secrets. Pas d'activation de service, ouverture de port, modification de DNS ou certificat automatique par les scripts de ce dépôt.
- Nginx et cPanel ne sont pas installés par la CI : les tests de modèles sont statiques, la passerelle Node de recette ne remplace pas une vraie validation Apache/Nginx.

## 3. Instance Supabase de test dédiée — condition bloquante de recette métier

Ne jamais utiliser la base de production pour des tests de concurrence, PSS, restauration ou comptes fictifs. Si une instance de test est vide, l'inventaire de sécurité de ses composants système ne suffit pas à établir la disponibilité métier. Le script générique `docs/sql/preproduction-schema-inventory.sql` vérifie uniquement les métadonnées de relations, RLS, droits, vues et sept objets prioritaires ; il n'est ni une migration ni un contrôle exhaustif d'autorisation. Les politiques effectives, schémas exposés, grants, fonctions et accès par rôle exigent ensuite une recette réelle.

Le dépôt ne contient pas un historique de migrations prêt à rejouer sans revue : les archives .migration-backup et les SQL de correction supabase/fixes ont des finalités différentes. Ne pas exécuter les archives en bloc, les scripts de peuplement, les corrections historiques, ni le prototype PSS atomique. Préparer d'abord un schéma de référence versionné avec dépendances, extensions, fonctions, tables, vues, grants, RLS et règles Storage revus ; le tester sur une base jetable avec données entièrement fictives. Demander au propriétaire une autorisation distincte avant toute application sur la vraie préproduction, même si elle est vide. Aucune lecture de production n'est nécessaire pour cette étape sans décision du propriétaire.

Après provisionnement autorisé, tester les sept objets et tous les parcours, les vrais rôles de test, la concurrence et l'absence d'accès croisés, puis compléter le registre de phase 16 en conservant les preuves indépendantes. La production nécessite ses propres contrôles de sauvegarde et son autorisation.

Références : [cPanel Application Manager](https://docs.cpanel.net/cpanel/software/application-manager/), [Nginx proxy_pass et en-têtes](https://nginx.org/en/docs/http/ngx_http_proxy_module.html), [Nginx try_files](https://nginx.org/en/docs/http/ngx_http_core_module.html), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase Data API et grants](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically).

Suite : [phase 18 — inventaire historique et socle relationnel jetable](phase18-schema-bootstrap.md).
Cette étape reste entièrement locale et n'autorise aucune écriture sur la préproduction.
