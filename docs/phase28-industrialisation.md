# Phase 28 — Exploitation contrôlée et industrialisation de la recette

## Périmètre

Cette phase complète les preuves de la [phase 27](phase27-release-qualification.md), sans changement de schéma, de droits métier, d'interface, de parcours utilisateur ou de stockage. Les modèles de déploiement et les sondes n'installent ni ne publient rien ; aucun accès au projet Supabase réel n'est nécessaire pour les tests automatisés.

## 1. Préparer un environnement réellement séparé

Créer avec l'administrateur une recette distincte : site HTTPS, projet Supabase (Auth, SQL, Storage), secrets, comptes fictifs, scanner local et passerelles PSS d'essai. Ne jamais recopier les pièces, comptes mineurs ou clés de production. Utiliser des objets de test non personnels. Désactiver l'envoi réel de courriel également dans le projet de recette (Auth et intégrations externes) ; l'absence de clé Resend ne garantit pas cette désactivation.

Copier [le modèle](../deploy/staging/staging.env.example) vers un fichier privé hors dépôt et hors racine web, droits 0600. Renseigner les valeurs contrôlées par l'opérateur. **Ne pas sourcer ce fichier combiné ni le copier dans la distribution.** Il ne sert qu'à la vérification hors ligne. Préparer séparément les trois valeurs publiques VITE autorisées et BASE_PATH pour construire le web, et les variables serveur nécessaires dans le gestionnaire privé de secrets. Les clés service role, scanner et opérateur n'appartiennent jamais au navigateur. Les paramètres du build doivent conserver la même origine API relative et le même projet Supabase de recette.

```sh
node scripts/release/check-staging-env.mjs --offline-staging-env \
  /chemin/prive/staging.env vps \
  https://site-production.example.invalid https://projet-prod.supabase.co
```

Remplacer les deux origines de production par des **identifiants publics fournis manuellement**, jamais des clés ; choisir `cpanel` ou `vps`. Les 15 contrôles vérifient entre autres la séparation des origines, la cohérence build/API, la catégorie déclarée des clés, les variables VITE, la liaison locale du scanner, l'absence de certains identifiants de messagerie/SQL, le port et l'arrêt. Seuls les noms des contrôles et leur verdict sont imprimés. Le script ne lit pas le schéma ni les données, n'exécute pas le fichier et ne fait aucun appel réseau. Il refuse les fichiers symboliques ou >64 Kio. Ce n'est **pas** une preuve d'isolation : des alias DNS peuvent viser le même projet, les JWT historiques ne sont pas vérifiés cryptographiquement, les clés modernes ne prouvent pas leur rattachement au projet ; confirmer ces éléments, les secrets effectifs et tous les fournisseurs avec l'administrateur de la recette. Le contrôle de syntaxe réussi laisse publication=blocked.

## 2. Deux voies d'hébergement, mêmes artefacts

| Voie | Préparation et preuves obligatoires |
|---|---|
| cPanel | Garder SPA et configuration existantes, avec Node accessible par proxy même origine ; exclure /api/ops avant le routage API, au niveau du proxy effectif et pas seulement du fallback .htaccess. Vérifier HTTPS, routes directes, cache, fichiers manquants, taille des corps et limites Passenger. Si le scanner local ou l'isolement du serveur ne sont pas disponibles, déporter l'API/scanner sur VPS derrière un proxy même origine. |
| VPS | Modèles [systemd](../deploy/vps/tkd365-staging.service.example) et [Nginx](../deploy/vps/nginx-staging.conf.example), utilisateur dédié sans root, environnement privé, TLS et API bind loopback. Adapter chemins, domaine, ports, droits du socket ClamAV, taille/délais proxy aux opérations réelles et rétention des logs. Vérifier nginx -t, unité systemd, certificats, accès réseau et permissions sur l'hôte avant activation. |

Les modèles ne sont pas des installateurs ; leur compatibilité avec une version réelle d'Apache/Nginx/systemd ou Passenger n'est pas prouvée par la CI. Conserver le manifeste d'origine, transférer web/API ensemble selon le [runbook de livraison](phase15-release-consolidation.md), vérifier l'empreinte et la révision. Aucune migration automatique. Faire valider la configuration et l'absence de secrets dans les artefacts et journaux par un second responsable. Ne jamais exposer publiquement le port Node ou les métriques. En particulier, un proxy local apparaît comme loopback pour Node : **le blocage /api/ops au proxy public est indispensable**, même avec un jeton valide. Vérifier les variantes d'URL et les routes normalisées sur l'hôte. Ne pas activer trust proxy sans qualification du chemin de confiance ; les quotas actuels peuvent être partagés derrière un proxy/NAT.

## 3. Supervision minimale et confidentialité

| Contrôle | Interprétation |
|---|---|
| GET /api/healthz | Processus HTTP joignable, comportement existant préservé |
| GET /api/readyz | Acceptation locale des requêtes : ready 200, draining 503, no-store ; ni test SQL, ni scanner, ni dépendances |
| GET /api/ops/metrics | Désactivé par défaut, jeton Bearer opérateur dédié (43–128 caractères URL-safe), connexion directe loopback ; 404 sans autorisation ; no-store |
| Limitation de requêtes | Quotas existants inchangés, maximum de 20 000 compartiments par processus ; saturation refuse les nouvelles sources temporairement, sans évincer les quotas actifs |

Les mesures sont agrégées sur cinq compartiments minute, par groupes fixes (auth, documents, scores, competition, email, system, other ; sondes exclues). Elles distinguent les requêtes terminées, interrompues, erreurs 4xx/5xx, conflits 409, restrictions 429, histogramme de latence, requêtes en vol, mémoire RSS et durée de vie du processus. Les compteurs ne représentent ni un audit métier, ni une vision globale multi-instance, ni une disponibilité Supabase. Ils disparaissent au redémarrage. Les journaux HTTP et erreurs centrales n'incluent plus les chemins bruts ou corps d'erreur ; cela ne constitue pas une certification de tous les journaux des routes historiques, du proxy ou des prestataires.

Seuils initiaux pour un groupe avec au moins 20 échantillons (et 20 réponses terminées pour les ratios sur réponses) :

| Signal | Seuil | Action |
|---|---:|---|
| SERVER_ERROR_RATE | 5 % ou plus de 5xx | Critique : enquêter et suspendre le passage à l'échelle |
| THROTTLE_RATE | 10 % ou plus de 429 | Identifier quota, proxy, concurrence ; ne pas relever aveuglément |
| ABORT_RATE | 10 % ou plus d'interruptions | Contrôler réseau et réconciliation |
| SLOW_RESPONSES | Plus de 5 % au-delà de 2,5 s | Analyser scanner/API/SQL selon le parcours |
| PROCESS_DRAINING | Arrêt engagé | Ne plus admettre de nouvelle opération |

Ces seuils ne sont pas des SLA. Ajuster selon les preuves réelles et convenir des responsables. Un conflit 409 isolé ne vaut pas alerte ; vérifier l'intégrité métier. Pour la sonde locale, injecter le jeton aléatoire dans l'environnement privé du processus de supervision, sans arguments ni historique shell :

```sh
node scripts/release/probe-local-ops.mjs --loopback-port 5199
```

Code 0 : sonde locale confirmée sans signal ; 2 : arrêt ou signal ; 1 : sonde non confirmée. La sonde ne transmet rien à un fournisseur ni ne vérifie Auth, SQL, Storage, PSS, ClamAV. Aucun ordonnanceur ni notification automatique n'est installé : prévoir collecte privée, filtrage des logs, rotation et alerte humaine sur l'hôte de recette. Vérifier aussi la disponibilité HTTPS depuis un point autorisé sans révéler le jeton.

## 4. Arrêt contrôlé et procédure incident

SIGINT/SIGTERM : refus des nouvelles opérations déjà connectées (503 et Retry-After), fermeture du listener et attente des opérations admises au maximum 150 s par défaut (configurable 1–180 s). Les sondes locales reflètent le drain tant que le listener est accessible. Si le délai expire, fermeture forcée et sortie non nulle. Une requête interrompue peut avoir déjà écrit en base : ne jamais rejouer automatiquement une écriture de score, inscription ou pièce sans vérifier son identifiant et son état. Le délai du superviseur doit dépasser celui de Node (modèle 190 s). Ne pas compter sur un délai de grâce si l'hébergeur tue immédiatement le processus.

- **P1 — critique** : fuite interclubs, donnée d'un mineur exposée, score incohérent, perte de pièce ou soupçon de compromission : arrêter les opérations concernées, préserver les preuves privées, prévenir les responsables technique/métier et protection des données, réconcilier avant reprise.
- **P2 — majeur** : indisponibilité, incidents de synchronisation, scanner ou Auth défaillant : limiter les nouveaux flux, passer à la procédure métier de continuité autorisée et vérifier les états avant resynchronisation.
- **P3 — dégradation** : latence, saturation répétée : diagnostiquer et corriger en recette, vérifier le retour aux objectifs convenus.

Consigner date UTC, SHA, catégorie, symptômes, détection/fin, responsable, action, références aux preuves sécurisées et décision. Pas de noms, documents, jetons, scores nominatifs dans un ticket ou canal public. Revenir aux artefacts précédents seulement après contrôle de compatibilité des données et du schéma ; ne pas écraser les inscriptions/scores nouveaux par restauration aveugle. Références : [phase 26](phase26-operational-acceptance.md), [phase 27](phase27-release-qualification.md).

## 5. Qualification et ouverture progressive

La suite rapide couvre les composants autonomes (fenêtre, quotas, alertes, token, suppression des valeurs sensibles, préflight et modèles). La répétition de livraison full utilise l'API compilée, les valeurs synthétiques et loopback : accès refusés, vraie limitation HTTP, métriques, sonde, logs et arrêt avec requête en vol. Rien ne contactera un service réel.

Avant tout pilote : recette séparée explicitement autorisée, restauration SQL/Storage prouvée, App/PSS/ClamAV et droits réels de recette vérifiés, profils fictifs, paliers HTTP 25/50/100 qualifiés, contrôle d'accès externe aux métriques, supervision et arrêt/retour arrière répétés avec l'hébergeur. Ensuite seulement pilote à périmètre approuvé (clubs volontaires, compétition fictive puis encadrée, règles de protection mineurs). Tout contrôle manquant ou P1 non levé impose NO-GO ; la production reste inchangée.

Suite : [Phase 29 — qualification de recette et préparation du pilote](phase29-pilot-qualification.md).
