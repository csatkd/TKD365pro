# TKD365 Pro — Phase 27 : qualification de la version candidate

**Statut de principe : publication bloquée.** Le dépôt reste la seule source de travail ; aucune consultation ni modification d'un projet Supabase réel. Aucune mise en service ni homologation sportive n'est déclarée par ce document.

## 1. Correction du circuit sportif

Les six effets du workflow (génération des tableaux, distribution tatamis, courriel de transition, classement clubs, classement fédéral et notification) sont désormais des appels internes au même processus API. Le registre des routes est la source de la politique POST ; cette politique est réévaluée avec la session originale. Les réponses et les prérequis existants sont conservés. Plus de requête HTTP vers une URL composée avec les en-têtes Host/X-Forwarded-Host ou le domaine public : aucun cookie ou jeton n'est envoyé à un hôte choisi par l'appelant. Les rôles et RLS ne sont pas contournés. Les effets restent distincts de l'écriture du cycle et peuvent échouer : afficher et traiter leurs erreurs comme avant, et ne jamais relancer aveuglément une phase déjà appliquée.

Les liens générés par ces effets utilisent SITE_URL configurée côté serveur, ou le domaine historique publié en l'absence de configuration (et non un Host fourni par une requête). Configurer SITE_URL explicitement dans chaque environnement, notamment le domaine cPanel/VPS et le sous-domaine de recette. Aucun changement de thème, logo, écran ou schéma de production.

## 2. Recette automatisée à preuves distinctes

| Contrôle | Périmètre exact | Critère |
|---|---|---|
| Parcours sportif | Route Express et handler workflow réels, base et effets simulés ; données Kyorugi fabriquées à chaque étape | 8 transitions de brouillon à archivé, refus de rôle, catégorie manquante, panne de lecture, validation/pesée, tirage, arbitre, scores, signature, résultats et snapshot ; rollback de publication si l'audit échoue |
| Effets internes | Registre et contrôle de rôle réels, handlers des effets simulés, cookie / x-sb-token / Bearer | Aucun appel externe, pas de forwarding Host, même acteur ; les six effets sont atteints |
| Paliers de charge HTTP | 25, 50 puis 100 comptes fictifs distincts simultanés, Express et route PSS réels, SDK et RPC fictifs | 20 % scores acceptés, 20 % conflits hors périmètre, 40 % refus de rôle, 20 % sessions expirées ; zéro réponse inattendue, replay non destructif |
| Concurrence transactionnelle | 12 connexions PostgreSQL indépendantes, 12 profils arbitres, même score/verrou/version, proposition RPC Phase 12 dans le cluster jetable | 1 écriture, 11 conflits, rejeu identique, aucun événement orphelin, autre compétition intacte |
| Documents | Recette Phase 26, restauration des 15 tables, droits et quarantaines, deux objets binaires fictifs restaurés localement | Empreintes et nombres exacts, refus de modification à taille identique, fichier manquant, supplémentaire, référence dangereuse, doublon, symlink |
| Interface | Build Vite en contexte fictif, navigateur à 390×844 / 768×1024 / 1440×900 ; PWA et simulation de perte de réseau | Contrôle des accès et affichage sans débordement sur les parcours existants |

Le rapport de charge `quality-results/full/phase27-load.json` contient durées, p50/p95 et statuts. Les 175 requêtes initiales réparties en trois paliers sont **des requêtes HTTP locales avec doubles**, pas une mesure Supabase, ni 175 connexions PostgreSQL ou 100 opérations simultanées sur un serveur déployé. Le test PostgreSQL distinct mesure des conflits corrects, pas la capacité d'un serveur de production.

```sh
node scripts/quality/run-quality.mjs quick
node scripts/quality/run-quality.mjs full
```

La CI n'exécute pas les tests avec des données de mineurs réels, n'envoie pas de courriel et ne prétend pas tester le vrai matériel PSS ou scanner ClamAV.

## 3. Preuves de sauvegarde et restauration de préproduction

En plus de la recette SQL (Phase 26), préparer un export des octets Storage d'un projet **de recette autorisé**, exclusivement synthétique. L'inventaire indépendant doit être conservé hors de la sauvegarde et protégé, associé à la même période d'export SQL. La procédure de copie/transport des binaires elle-même n'est pas fournie par le vérificateur, qui ne possède aucune clé Supabase et ne se connecte à aucun service. Conserver exports et manifeste dans un espace privé chiffré et contrôler la rétention. Vérifier le caractère privé des buckets, les rôles et accès après restauration séparément.

Manifeste JSON (exemple descriptif ; renseigner empreintes réelles calculées depuis la source de recette) :
- schema : 1 ; scope : staging ;
- objects : tableau des objets, chaque entrée contenant bucket, path (clé relative à ce bucket), bytes (taille réelle), sha256 (64 caractères hexadécimaux).
- Arborescence d'export : racine/bucket/path, uniquement les fichiers référencés, pas de liens symboliques ni fichier manifeste dans l'arborescence.

Vérification hors ligne sur Linux dans un répertoire local privé, immuable pendant le contrôle :
```sh
node scripts/release/verify-private-object-export.mjs --local-staging-export /chemin/prive/manifeste.json /chemin/prive/objets-restaures
```

Le vérificateur refuse le moindre objet manquant, en trop, modifié, hors des quatre buckets documentaires ciblés, dépassement de taille ou référence non sûre ; empreintes SHA-256 calculées par flux borné. Maximum 20 000 fichiers par lot ; traiter séparément les lots plus grands avec inventaires indépendants. Pas de secret, ni nom de pièce dans les messages de succès/échec. Les exportateurs, le chiffrement, la conservation des ACL, les autres buckets, la cohérence exacte SQL/Storage dans l'environnement Supabase et les objectifs RPO/RTO restent à vérifier sur la vraie recette.

## 4. Dossier de décision de mise en service

Renseigner un procès-verbal daté, révision Git exacte, empreintes du build, références des preuves, responsable et statut pour chaque contrôle. Aucune case ne vaut approbation implicite. Utiliser le guide Phase 26 et la procédure de livraison existante Phase 15.

| Domaine | Preuve exigée avant autorisation humaine |
|---|---|
| CI et livrables | Résultat full sans échec ni omission, validé sur le SHA exact qui sera livré ; vérification du manifeste d'origine et du transfert |
| Auth et rôles | Super Admin, fédération, ligue, organisateur, club/coach, arbitre/juge, athlète majeur/mineur fictif, spectateur/presse (positifs et négatifs) |
| Compétition | Jeux de données fictifs Kyorugi, Poomsae, Casse et disciplines configurées ; étapes publication à archivage, paiements, pesées, tirages, scores, litiges, classements, exports |
| PSS / hors ligne | Matériels et passerelles de recette, relecture après délai, score concurrent, journal et reconnexion ; pas de réémission avec nouvel ID en cas d'incertitude |
| Documents | ClamAV local et signatures à jour, échantillons d'essai, refus format/taille, quarantaine, isolation clubs/athlètes et accès mineurs |
| Charge | Exécuter les paliers 25/50/100 sur le serveur de recette approuvé (mix lectures, inscriptions, scores, documents) ; seuils p95, taux d'erreurs, 429, CPU/RAM, PostgreSQL et scanner à convenir avant test ; arrêt à la moindre fuite ou incohérence |
| Sauvegardes | Restaurer SQL/rôles/politiques et contenus binaires Storage dans un projet distinct, vérifier empreintes et politiques ; perte et délai RPO/RTO convenus |
| cPanel | Build SPA, routes directes, cache index/sw/manifest, /api vers Node même origine, HTTPS, absence de secrets publiés ; déport API sur VPS si ClamAV local interdit |
| VPS | Proxy HTTPS, ressources, délais documentaires, interface d'administration non exposée, socket ClamAV, limite requêtes, journalisation minimale, alertes, SITE_URL et rotation des secrets |
| Exploitation | Responsable technique et métier désignés, procédures incident, support, protection des mineurs et règles de conservation validées |
| Retour arrière | Version précédente et manifeste retenus, procédure réversible répétée en environnement de recette, stratégie SQL en cas d'incompatibilité |

Le scénario navigateur actuel n'est pas une recette humaine exhaustive de tous les rôles et modules. Un rapport CI vert signifie **candidat techniquement testable**, jamais homologation réelle ou autorisation automatique. Toute preuve manquante implique NO-GO.

## 5. Bascule et retour arrière (à faire seulement après approbation)

1. Valider l'environnement de recette dédié et la révision candidate. Comparer les artefacts au manifeste indépendant et tester la restauration complète.
2. Identifier la dernière version stable, conserver son artefact et ses paramètres séparément ; noter les versions et chemins web/API. Inventorier les changements SQL dans leur ordre, vérifier compatibilité ascendante et plan de retour avec l'administrateur. Aucune migration n'est lancée automatiquement.
3. En fenêtre autorisée, stopper les écritures si nécessaire et conserver un point de sauvegarde cohérent. Publier web/API de la même version, tester /api/healthz et les parcours par rôle ; surveiller erreurs, délais, authentification, documents, scores et service worker.
4. Si une anomalie critique survient, interrompre la bascule et protéger les écritures. Basculer les artefacts vers la version précédente après vérification de compatibilité du schéma ; ne pas restaurer aveuglément une vieille base qui écraserait les nouvelles inscriptions ou scores. Arbitrer la reprise et la réconciliation avec le responsable technique.
5. Consigner le résultat et les écarts. Ne pas effacer les journaux, files hors ligne ou preuves d'incident. Reprendre progressivement sur décision humaine.

Références internes : [Phase 26](phase26-operational-acceptance.md), [Phase 15](phase15-release-consolidation.md), [Phase 10](phase10-deployment-runbook.md), [qualité](tkd365-quality-pipeline.md).

Suite : [Phase 28 — exploitation contrôlée et industrialisation de la recette](phase28-industrialisation.md).
