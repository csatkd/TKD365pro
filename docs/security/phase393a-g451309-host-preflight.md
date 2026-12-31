# G45.13.09 — Préqualification locale cPanel/VPS

## Objectif
Établir une première matrice des prérequis techniques sans se connecter à un hébergement réel. Cette intervention ne constitue pas un audit d'un serveur cPanel/VPS et ne doit pas être présentée comme une qualification d'hébergement.

## Matrice de prérequis

| Domaine | Contrôle local possible | Preuve nécessaire pour qualifier un hébergement |
|---|---|---|
| Node.js | Présence et version de l'exécutable | Version autorisée par l'hébergeur, limites CPU/RAM et gestion des processus |
| PHP | Présence et version de l'exécutable | Extensions, version, FPM/handler, limites et configuration effective |
| PostgreSQL | Présence du client psql | Version serveur, accès réseau, rôles, extensions, sauvegarde/restauration testée |
| PostgREST | Présence et version du binaire | Démarrage autorisé, configuration protégée, connexion DB dédiée, JWT, TLS et supervision |
| Serveur HTTP | Présence éventuelle d'Apache | Reverse proxy, routage, en-têtes, TLS et règles d'accès vérifiés |
| Gestionnaire de services | Présence éventuelle de systemd | Autorisation de créer/maintenir un service ou mécanisme de processus fourni par l'hébergeur |
| Stockage | Non qualifié par cette sonde | Permissions, quotas, persistance, chiffrement, sauvegarde et restauration |
| Réseau | Non qualifié par cette sonde | Ports, DNS, pare-feu, TLS, accès sortants et restrictions mutualisées |
| Continuité | Non qualifiée par cette sonde | Redémarrage, supervision, restauration, reprise et test de bascule documentés |

## Règles de sécurité
- Le script ne contacte aucun hôte distant et n'ouvre aucune connexion réseau.
- Il n'exécute que des commandes locales de version, avec délai maximal.
- Aucun secret, fichier de configuration, variable d'environnement sensible ou donnée utilisateur n'est lu ni inclus dans le rapport.
- Aucun service, conteneur ou serveur n'est démarré ; aucune migration n'est exécutée.
- Aucun accès Supabase ou production n'est effectué.

## Interprétation
Le rapport `quality-results/reception/g451309-host-preflight.json` décrit uniquement les exécutables visibles dans le runner qui l'a produit. Les résultats GitHub Actions ne prouvent pas la configuration d'un hébergement cPanel/VPS. Même si tous les exécutables sont présents, `compatibilityStatus` reste `not-qualified` et `publication` reste `blocked`.

## Preuves encore nécessaires
Une qualification cPanel/VPS exigera un environnement de test explicitement autorisé et isolé, la fiche technique de l'hébergeur, les versions serveur réelles, les permissions de processus, la configuration TLS/reverse proxy, les règles réseau, les quotas, les sauvegardes et un test de restauration. Toute validation doit être faite hors production, avec comptes et données synthétiques. Aucun test ne sera engagé sur un hébergement réel sans autorisation explicite et périmètre confirmé.
