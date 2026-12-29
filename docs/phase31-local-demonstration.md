# TKD365 Pro — Phase 31 : démonstration locale isolée

## 1. Décision de périmètre

Choix utilisateur : **préparer une démonstration locale isolée d'abord**. Aucun domaine, projet Supabase, compte ou hébergement de recette réel n'a été désigné ou autorisé. Cette phase ne se connecte à aucun projet Supabase réel, ne lance pas l'API de production, ne migre aucune donnée, ne publie ni service ni site. Les voies cPanel/VPS des [phases 28](phase28-industrialisation.md) et [30](phase30-pilot-launch.md) restent disponibles ultérieurement. Le gate de [phase 29](phase29-pilot-qualification.md) bloque toujours tout pilote réel.

Le démonstrateur réutilise **le build réel de l'application web** et ses écrans existants, avec les réponses synthétiques inspirées du test navigateur. Le bandeau visible « DÉMONSTRATION LOCALE — DONNÉES FICTIVES — LECTURE SEULE » est ajouté uniquement par le contexte navigateur de démonstration ; il n'affecte pas le code visuel livré ni les droits de l'application. Les profils sont des objets fictifs en mémoire, pas des comptes Auth et pas une validation de droits Supabase.

## 2. Scènes disponibles

| Commande de scène | Profil simulé | Ce que le visiteur peut voir |
|---|---|---|
| connexion | Visiteur | Écran de connexion et redirection d'une route réservée ; ne saisir aucune donnée réelle |
| supervision | Super administrateur fictif | Centre de commandement, calendrier, projection d'athlètes fictifs et supervision technique |
| tatami | Arbitre fictif | Gestion des aires de combat, session « Recette » |
| pss-arbitre | Arbitre fictif | Interface PSS et contrôle de la présence de la saisie manuelle |
| pss-federation | Fédération non arbitre | Interface PSS, sans commande de saisie manuelle |
| acces-suspendu | Personnel fictif suspendu | Refus d'accès à la route réservée |

Le scénario porte sur une compétition synthétique et un créneau de tatami. Il n'implémente pas les 20 exercices de recette, un classement réel, les autres parcours de club/athlète, la fourniture d'un compte de connexion, des écritures persistantes ou un appareil PSS effectivement connecté. Les pages non couvertes peuvent être vides ou présenter des erreurs de simulation. Ne pas introduire de données réelles ; aucun identifiant de personne, document, jeton réel ou secret n'est demandé. La coupure réseau/reconnexion est reproduite dans le scénario de supervision sur écran mobile, sans prétendre démontrer un dispositif de synchronisation de scores réel.

## 3. Lancer sur une machine locale

Prérequis : Node 24, pnpm correspondant au dépôt, Chromium/Playwright et checkout de confiance sur le SHA exact. Les builds et le rapport CI doivent être établis localement à cette même révision, **mode fixture**, sans données réelles. Le script full utilise exclusivement les paramètres synthétiques d'application et le garde réseau des tests Node ; les étapes installation/audit des dépendances peuvent nécessiter un accès au registre de paquets et l'installation Chromium des droits système. Vérifier le prérequis hôte et utiliser l'environnement de développement local autorisé, jamais un serveur de production.

```sh
node scripts/quality/run-quality.mjs full
```

Puis, substituer au paramètre SHA le SHA complet du checkout validé (un rapport d'un commit de fusion temporaire GitHub Actions différent ne suffit pas) :

```sh
node scripts/release/run-local-demo.mjs --launch-local-demo SHA_GIT_COMPLET supervision
```

Lancer une autre scène par la même commande, sans changement de comptes réel ; chaque session a un contexte navigateur non persistant. La fenêtre Chromium s'ouvre localement sur un port éphémère. Elle se ferme au bout de 15 minutes au maximum, à la fermeture de la page ou à Ctrl-C / SIGTERM. Aucun URL publique, tunnel ou partage réseau n'est créé. Pour la présentation institutionnelle, partager l'écran local autorisé, ou les captures de CI (voir §5). Ne jamais exposer le port hors boucle locale, utiliser une machine dédiée et ne pas accéder à des comptes réels dans ce navigateur. Aucun besoin de renseigner les clés Supabase, Resend, paiement ou PSS.

## 4. Barrières techniques

- Exiger un checkout propre au SHA attendu, rapport full réussi complet, manifeste d'audit **fixture** de la même révision ; un manifeste candidat est refusé.
- Préparer un handoff temporaire dans un répertoire privé extérieur au build, vérifier les octets et retirer le répertoire à la sortie normale. Aucun paquet de production exécuté ; seuls les fichiers web du handoff sont servis.
- Serveur HTTP exclusivement sur 127.0.0.1 et port éphémère, Host exact, aucune méthode d'écriture, route API/Auth/Storage/REST et fichier caché refusés. Chaque réponse vérifie la taille et l'empreinte du fichier attendu ; en cas d'altération, 503. Aucun journal de requêtes personnelles, cache persistant ou fichier externe.
- Navigateur dédié : service workers bloqués, téléchargements refusés, WebSockets non connectés, intercepts avant tout appel à Supabase, Auth/REST à l'origine fictive, un RPC explicitement simulé en mémoire, autres écritures refusées. L'API locale n'est jamais réellement appelée. Les requêtes vers une origine étrangère sont abandonnées ; politique CSP supplémentaire et résolution DNS du navigateur limitée. Ces mesures ne sont pas un pare-feu système ; une machine administrée, un environnement réseau isolé et la surveillance restent requis pour une recette institutionnelle.
- Réponses fixes ne reproduisant ni URL, corps de requête, secret ni résultat confidentiel ; table non simulée refusée. Ceci n'est **pas** un moteur de RLS ou une copie d'un projet Supabase. L'application ne reçoit pas le vrai schéma et aucune preuve réelle d'accès, sauvegarde ou PSS n'est établie.
- Profil invité, profil suspendu et rôles fictifs ont des sessions séparées. La démonstration en lecture seule ne peut ni publier, ni envoyer, ni créer de compte, ni inscrire un athlète réel, ni écrire un score dans une base. Le marqueur publication=blocked subsiste. Les cookies fictifs ne doivent pas être utilisés en dehors du contexte.

## 5. Répétition automatique et captures

Le pipeline full ajoute une répétition après les 29 contrôles précédents : serveur réel en boucle locale, accès API/fichiers cachés refusés, six scènes desktop et une scène mobile. La CI utilise le vrai Chromium et le build web audité, vérifie les en-têtes, les écrans attendus, la différence entre l'arbitre et la fédération PSS, une coupure réseau/relecture, l'absence de débordement horizontal et le refus d'une écriture fictive. La sortie attendue est `PHASE31_LOCAL_DEMO_PASSED` et le rapport `quality-results/full/phase31-demo-rehearsal.json` ; le rapport identifie le sous-répertoire généré contenant les captures PNG dans l'artefact full. Chaque capture est obtenue sur l'écran réel du build avec le bandeau « Démonstration locale ». Aucun résultat de cette répétition ne vaut recette de production. La CI ne vérifie pas la fenêtre graphique interactive sur la machine finale ; celle-ci exige un environnement Chromium graphique local.

## 6. Présentation et suite

Proposition de présentation en 15 minutes, avec données exclusivement fictives : démarrer par la connexion et l'accès suspendu (2 min), Centre de commandement (5 min), tatami (3 min), PSS arbitre vs fédération (3 min), expliquer les limitations et le passage contrôlé à la recette (2 min).

Les étapes suivantes nécessitent une autorisation distincte : désigner sous-domaine HTTPS de recette et projet Supabase séparé, vérifier l'hébergeur cPanel ou VPS, les sauvegardes, les services réels de recette, la synchronisation et dérouler la Phase 29. Ne jamais considérer des captures ou une authentification fictive comme certification du service réel. Aucune mise en production ni ouverture de données personnelles.

Pour organiser et documenter la répétition avec les responsables sans transformer la CI en validation humaine, utiliser le [kit de recette institutionnelle Phase 32](phase32-institutional-acceptance.md).
