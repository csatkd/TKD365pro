# TKD365 Pro — Phase 26 : recette opérationnelle et préparation préproduction

**Périmètre : dépôt, comptes et documents synthétiques. NO-GO si une preuve manque.** Aucun accès à la base réelle, aucun déploiement, aucune fusion.

## 1. Correctifs issus de la recette précédente

La recette de la phase 25 a confirmé les contrôles RLS/PSS, Phase 23 et Phase 25 (verdicts privés, identité de l'objet, approbation, quarantaine et agrégats). Son job TypeScript API a échoué sur le type du bloc reçu par le socket ClamAV (string ou buffer). Phase 26 rejette les blocs texte inattendus et conserve le protocole binaire.

Le service documentaire est renforcé sans modifier les droits ni l'identité des écrans :
- Vérification du compte et de la portée avant admission : **1 traitement par compte, 2 simultanés par processus, 60 Mio de capacité de fichiers réservée** (50 Mio pour club, 10 Mio pour athlète). Ce budget concerne les fichiers, pas la consommation mémoire totale du processus (copies et buffers possibles). Pas de file d'attente serveur illimitée, pas de registre persistant des identités.
- Une surcharge locale retourne 429 avec indication de nouvelle tentative. Le navigateur ne retente au maximum que deux fois et uniquement sur le signal explicite de saturation ; jamais une suppression, une panne générale, un refus de droits ou une quarantaine. Chaque tentative contrôle la session du même compte. Aucune création d'objet répétée automatiquement.
- Délais distincts pour les appels Auth/RPC/Storage de contrôle du circuit documentaire (10 s), téléchargement Storage (25 s), scan ClamAV (25 s) et délivrance du flux (120 s). Les délais ne constituent pas une mesure de performance réelle. Les autres routes gardent leurs contrats.
- Délivrance HTTP des octets contrôlés par flux borné, avec backpressure et libération de la réservation à la fin, à l'annulation ou au délai d'inactivité absolu. Aucun nouveau téléchargement ni lien Storage envoyé au navigateur.
- Portraits chargés lorsqu'ils approchent de la zone visible, file locale limitée et séquentielle (32 en attente), annulation lors du retrait d'une ligne ou d'un aperçu. Aucun cache documentaire persistant. Un portrait non chargé conserve le visuel automatique.
- Un scan déjà engagé côté serveur peut se terminer après annulation du navigateur ; son résultat reste privé, les droits sont revérifiés et la réservation est libérée. Aucune prétention de cancellation distribuée ou de limite globale multi-instance : dimensionner le proxy et la surveillance.

## 2. Recettes à exécuter

| Recette | Vérification | Preuve |
|---|---|---|
| Document — sécurité | Contrats Phase 23 à 25, formats, taille, résultats, identité | Tests autonomes + fixture SQL |
| Document — charge locale | Vraie route Express, Auth/Storage/clamd simulés, 24 requêtes simultanées pendant deux scans, comptes distincts et accès transversal interdits, reprise après libération | `PHASE26_HTTP_LOAD_PASSED` |
| Document — livraison | Octets exacts, absence de lien signé, refus après révocation, quarantaine persistante, reprise après erreur du scanner | Même scénario HTTP |
| Document — trafic navigateur | Retry borné, annulation, file des portraits, flux annulé / expiré | Tests autonomes |
| Sport — hors ligne | File de synchronisation par compte, divergence et conflits, mises à jour PWA, brouillons non sauvegardés | Tests compétition / PWA |
| Sauvegarde SQL | Export custom du cluster fictif, restauration dans une autre base du même cluster isolé ; comparaison de 15 empreintes de tables | `PHASE26_RESTORE_PASSED` |
| Sauvegarde — sécurité | Retest des ACL, RLS, droits inter-athlètes, quarantaine, réservation et approbations après restauration | Même scénario SQL |

```sh
node scripts/quality/run-quality.mjs quick
node scripts/quality/run-quality.mjs full
```

La recette complète s'exécute sur les builds et données de recette. Aucun test "online" avec les identifiants réels. Le test HTTP met en situation le contrat SDK et l'API, avec réponses Supabase synthétiques ; il ne mesure pas la capacité nationale. La fixture restauration teste des métadonnées et ACL avec les rôles déjà présents ; elle ne restaure pas un projet Supabase complet.

## 3. Test du vrai scanner local dédié à la recette

Installer/configurer le scanner sur une machine de recette séparée conformément à [Phase 25](phase25-document-governance.md), signatures à jour. Vérifier les alertes de limites et contenus chiffrés. Le test suivant ne crée ni ne lit aucun fichier personnel et n'exécute aucun contenu. Il envoie en mémoire un contrôle bénin puis la signature de test antivirus standard EICAR (sans logiciel malveillant réel) au socket local uniquement.

```sh
TKD365_CLAMD_SOCKET=/run/clamav/clamd.ctl node scripts/security/run-clamd-rehearsal.mjs --synthetic-local-clamd
```

Alternative : variable TKD365_CLAMD_LOCAL_PORT sur 127.0.0.1 seulement. Critère : `CLAMD_REHEARSAL_PASSED`. Une absence de scanner, un résultat non positif ou un signalement inattendu = NO-GO. Le test de deux échantillons ne garantit pas l'absence de malware ; compléter par les cas de taille, conteneurs, chiffrement, faux positifs et panne de scanner dans l'environnement réel de recette.

## 4. Recette opérationnelle distincte de préproduction

Créer un projet Supabase dédié de recette uniquement, et un environnement web/API distinct. Isoler les secrets, les buckets, les comptes, les sous-domaines et les notifications. Appliquer les correctifs approuvés dans leur ordre (Phase 23 puis Phase 25) et installer l'API et le web de la même révision. N'utiliser ni dossier, ni certificat, ni enfant réel.

| Parcours | Attendu |
|---|---|
| Super Admin / fédération | Superviser, inspecter le journal et la gouvernance, valider selon le périmètre, sans divulguer les objets aux autres acteurs |
| Organisateur / ligue | Créer un événement, configurer les catégories, contrôler ses compétitions et dossiers autorisés |
| Clubs A et B | Inscrire puis consulter uniquement leurs athlètes et pièces, gérer les anomalies et renouvellements |
| Coach / arbitre / juge | Respecter les rôles d'affectation ; tirage, pesée, scores selon droits ; aucun accès documentaire indu |
| Athlète majeur / mineur fictif | Dossier personnel uniquement, contrôle et confidentialité |
| Spectateur / presse | Résultats publics uniquement, pas de pièces d'inscription ni de données privées |
| Hors ligne | Coupure, reprise, conflits, refus de mélange inter-comptes, scores et file sportive cohérents |
| Incident | Scanner hors service, proxy lent, session révoquée, stockage indisponible, restauration dans un projet isolé |

Montées en charge proposées, **à faire uniquement sur l'environnement de recette approuvé** : 25, 50, 100 comptes simultanés, en séparant actions sportives, inscriptions et documents ; renseigner taux de réussite, 429, p50/p95, débit, erreurs, mémoire processus/clamd, saturation PostgreSQL et Storage. Augmenter progressivement et stopper à la moindre fuite, erreur de données, ou dépassement des seuils autorisés. Ne jamais interpréter les 24 requêtes locales comme une capacité de 24 scans simultanés ; deux scans sont le maximum par processus.

## 5. Déploiement et continuité

- **VPS :** proxy HTTPS vers le frontend et API Node, clamd local, permissions du socket, secrets uniquement côté serveur, supervision CPU/RAM/disque, limitation de requêtes et débit par identité/IP approuvée. Dimensionner les délais de proxy en fonction des délais du circuit et des connexions réelles ; ne pas mettre en cache l'API documentaire.
- **cPanel :** servir le build web via HTTPS et l'API Node sur cPanel uniquement si l'hébergeur autorise un scanner local et les ressources nécessaires. Sinon, frontend cPanel + API sur VPS via proxy de même origine contrôlé. Le frontend ne reçoit jamais de clé service_role ; aucun accès public aux buckets. Vérifier la présence des chemins /api et le routage SPA de secours.
- **Sauvegarde :** PostgreSQL, paramètres Auth/RLS/ACL, migrations, configuration, journaux autorisés et **contenus binaires Storage** sont des éléments distincts. Une restauration logique SQL Supabase ne contient que les métadonnées de Storage, pas les objets. Utiliser la procédure officielle de transfert d'objets et un inventaire chiffré contrôlé des tailles/empreintes. Ne pas restaurer directement sur la production ni recréer un bucket public.
- **Restauration :** projet isolé, rôles, secrets, clés et paramètres propres à la recette ; comparer les preuves SQL, vérifier inventaire et intégrité des objets, les droits et dates, puis rejouer les parcours et la synchronisation. Une restauration SQL seule ne prouve pas la récupération des pièces binaires. Documenter RPO (perte admissible) et RTO (délai maximal) à valider par le responsable technique et métier.

Sources de référence (versions actuelles à confirmer avant installation) :
- Supabase sauvegardes : https://supabase.com/docs/guides/platform/backups
- Supabase restauration : https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- EICAR test innocent : https://www.eicar.org/download-anti-malware-testfile/

## 6. Décision GO/NO-GO

GO seulement si rapport CI complet sur SHA exact sans échec ni étape sautée, scanner réel testé, parcours de chaque rôle validés en environnement distinct, performance mesurée et objectifs convenus, restauration métadonnées **et binaires** démontrée, procédures de rétention mineurs et incident approuvées. Aucune bascule automatique. Toute preuve manquante = NO-GO et anomalie documentée.

Suite : [Phase 27 — qualification de la version candidate](phase27-release-qualification.md).
