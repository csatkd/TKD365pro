# TKD365 Pro — Phase 6 : pipeline de qualité sans publication

Cette phase s'appuie sur la consolidation des phases 1 à 5 (PR #9). Le pipeline est complété par les correctifs TypeScript et leurs régressions déjà validés en phase 7 ; aucune donnée, charte ou migration n'est modifiée.

## Fonctionnement

Le workflow GitHub Actions `.github/workflows/tkd365-quality.yml` exécute deux jobs sur une machine de recette jetable (Linux Ubuntu, Node 24). Il se déclenche à l'ouverture/actualisation d'une PR et pourra être déclenché manuellement lorsque le fichier sera disponible dans la branche par défaut. Permissions : lecture du dépôt uniquement, pas d'environnement production, pas de secret, pas de publication. Le job complet ne démarre pas si la régression ciblée échoue.

- **Rapide :** les sept suites de régression intégrées plus les tests du pipeline, sans dépendances externes.
- **Complet :** installation avec le lockfile figé, audit des dépendances à partir de la sévérité élevée, typecheck des bibliothèques, intégration web, intégralité des pages et API, tests de cycle de compétition, du démarrage guidé et des autorisations/exports, compilation Vite/API, installation Chromium et recette navigateur sur le build isolé.
- Les étapes indépendantes continuent après un échec ; une étape dépendante est marquée non exécutée. Un contrôle échoué, interrompu, absent ou non exécuté ne peut donner un verdict positif. Le contrôle intégral TypeScript inclut les erreurs historiques signalées dans `replit.md` ; aucun masquage ni faux succès. Ne pas interpréter le code de sortie d'un audit indisponible comme la présence confirmée d'une vulnérabilité.
- Chaque job produit un rapport Markdown et JSON dans `quality-results/<mode>/`, avec révision Git, résultat par étape et durée. GitHub présente le résumé et conserve le rapport 14 jours. Pas de copie de secrets, d'informations médicales, de dossiers utilisateurs ni de données réelles dans le rapport.

## Isolation de la recette

Les processus reçoivent une liste restreinte de variables d'environnement. Le build/les tests utilisent uniquement des valeurs synthétiques, dont l'identifiant non résolvable `https://tkd365-ci.invalid` (ce n'est pas un autre projet Supabase). Le garde-fou réseau Node des tests refuse les fetch et connexions TCP non locales et les redirections automatiques. Ce contrôle est une défense supplémentaire, pas un sandbox OS de processus natifs. L'installation du registre, l'audit et l'installation du navigateur nécessitent Internet ; ne jamais ajouter les scripts de contrôle ou de migration Supabase au plan. Aucun build de publication n'est généré par le workflow ; le build de recette contient une configuration fictive.

Le navigateur exécute le vrai build Vite servi en HTTP sur loopback via un serveur statique. Service workers empêchés et requêtes HTTP/WebSocket interceptées. Seules les lectures de fixtures et les ressources locales sont autorisées ; les autres requêtes sont bloquées. Auth simulée : utilisateur inconnu, staff inactif et staff actif avec compétition et athlètes synthétiques. Vérifications :
- Accès anonyme à une route protégée : redirection vers connexion, basculement de visibilité du mot de passe sans authentification, pas de requête de créneaux.
- Compte suspendu : écran de refus sans lecture de compétition.
- Staff actif : Command Center, recherche d'athlète, intervalle de projection.
- Appareil avec score local en attente : assistant suspendu, reprise après effacement de la **seule fixture** et nouveau relevé.
- Formats 390×844, 768×1024 et 1440×900, absence de débordement horizontal de la page et d'erreur navigateur non capturée. Aucun envoi de score ou requête de mutation à la base.

Ce sont des tests de navigation et de présentation automatisés ciblés, pas une recette exhaustive. Les vraies politiques RLS et configurations Realtime ne sont pas validées par les fixtures.

## Exécution et interprétation

Dans un checkout complet du dépôt, Node 24 :

```sh
node scripts/quality/run-quality.mjs quick
# Sur le runner GitHub jetable (pnpm 11.25.0 et droits système pour Chromium) :
node scripts/quality/run-quality.mjs full
```

Le mode rapide est autonome. Le mode complet installe des dépendances et Chromium (y compris bibliothèques système sur Linux) : le lancer sur une machine de recette jetable, pas sur l'hébergeur de production. Le runner ne transmet pas les variables sensibles au sous-processus. Le build de recette (URL fictive) **ne doit jamais être publié**. Une compilation ou un contrôle complet rouge doit être diagnostiqué ; comparer les erreurs historiques à main, corriger les régressions, relancer. Un rapport absent ne vaut pas réussite.

### Vérifications effectuées dans cet environnement

120 tests ciblés (113 consolidés + 7 du pipeline) ont réussi dans le workspace partiel. Syntaxe JS des scripts et structure YAML contrôlées. Le checkout intégral et ses dépendances ne sont pas présents : le job complet, le build et la recette Chromium ne sont pas déclarés réussis localement. Consulter le statut réel des Actions après ouverture de la PR ; si le connecteur ne peut pas installer le fichier workflow, l'ajouter manuellement avec les permissions appropriées avant de lancer la recette.

### Publication

Même si le verdict automatique est positif, la validation humaine (droits réels, intégrité des données, exploitation et procédure de restauration de phase 5) et l'accord explicite de publication restent nécessaires. La PR #10 est désormais actualisée sur main et inclut les phases 1 à 5 ; ne pas fusionner #9 séparément en doublon. La PR #14 est une version consolidée plus récente : choisir une seule voie d'intégration après revue, sans écraser d'autres développements. Ne jamais lancer le workflow SQL existant comme contrôle qualité.

### Premier passage GitHub Actions

Le job rapide a réussi. Le premier job complet s'est arrêté sur `ERR_PNPM_IGNORED_BUILDS` (core-js et esbuild), les valeurs `allowBuilds` étant des chaînes indéterminées dans le dépôt. Correction limitée : refus du script optionnel de core-js, autorisation d'esbuild déjà présent dans la liste historique `onlyBuiltDependencies`. Le lockfile, la contrainte d'âge minimum des nouvelles dépendances et les autres contrôles sont conservés. Le nouveau passage doit confirmer l'installation figée avant les contrôles suivants.

### Réparation du contrôle intégral et de la divergence de branches

Le [deuxième passage historique](https://github.com/csatkd/TKD365pro/actions/runs/52034862681) a validé 14 des 15 contrôles complets, mais le contrôle TypeScript intégral a échoué : référence nullable au catalogue de compétitions (TS18047), profil/guide potentiellement absent (TS2345 et TS18048). Les corrections cohérentes de phase 7 sont réintégrées dans la branche de la phase 6, avec leurs tests (catalogue par compte, garde du guide, files de tatami déterministes et protection contre un ordre non vérifié). Les options strictes TypeScript demeurent inchangées ; aucun test n'est désactivé.

La comparaison à trois voies des empreintes et des modes de fichiers a vérifié que tous les changements de main depuis l'ancêtre commun étaient déjà présents ou prolongés dans la phase 6. Les cinq fichiers communs modifiés ont été relus : centre de commandement, validation précompétition, hook de lecture, modèle de commande et scripts. La fusion est réalisée **dans la branche de la phase 6 seulement** avec les deux parents Git, sans suppression de fichier propre à main, sans réécriture forcée et sans publication. La PR #10 peut être examinée directement vers main ; aucune autre PR n'est fusionnée ou fermée. La documentation propre à la phase 7 reste dans sa branche.

Les 129 tests ciblés passent localement dans les fuseaux Africa/Abidjan et America/New_York. Consulter la nouvelle recette complète GitHub de la PR #10 pour le verdict final, y compris TypeScript intégral, navigateur et audit des dépendances. Les droits réels Supabase et la recette terrain nécessitent toujours une validation distincte.

### Extension Phase 10

Le mode rapide inclut désormais les suites de contrôle des artefacts et du webhook PSS. Le mode complet ajoute après compilation `artifact-integrity` (inventaire SHA-256 et contrôle de configuration/budget) puis `static-rehearsal` (serveur de recette loopback). Consultez [le runbook de déploiement](phase10-deployment-runbook.md) pour les procédures et limites, ainsi que [la checklist de sécurité](phase10-production-security.md). Les deux rapports d'artefacts/charge statique sont archivés avec les autres résultats. Aucune publication automatique.

### Extension Phase 11

La phase 11 ajoute une recette PostgreSQL locale et isolée sur données fictives (aucune connexion
Supabase), ainsi que des tests du contrat de score PSS et de la saisie manuelle. Les critères et leurs
limites sont documentés dans [la recette sécurité et PSS](phase11-security-and-pss.md).

### Consolidation des PR #16 et #17

La phase 11 a été intégrée dans la branche de phase 10, puis réconciliée avec la
PR #16 sur une branche distincte issue de `main`. Le verrou de dépendances et les
règles de chaîne d'approvisionnement de `main` sont conservés. Le pipeline complet
ajoute les suites `session-access` (client SSR réel, transport simulé, priorité
au JWT PSS explicite), `club-isolation` et `score-archive`. Chacune conserve le
garde-fou réseau, les identités fictives et l'installation figée en prérequis.
La suite de vérification des jetons du personnel reste une recette distincte :
elle nécessite un PostgreSQL jetable et ne doit pas être exécutée en contournant
le garde-fou des sockets du pipeline. Le contrôle RLS synthétique reste obligatoire.
Aucune nouvelle migration ou publication n'est autorisée.

### Extension Phase 14

Le contrôle rapide inclut le retrait des clients de complétion payante et vérifie que le moteur de compétition local reste disponible. Le contrôle API teste la route retirée avec et sans session simulée. L’inventaire des builds refuse les références aux anciens endpoints et fournisseurs IA. Les tests antérieurs de sécurité, PSS, RLS, autorisations, projections et recette navigateur restent actifs. Voir [le dossier de retrait](paid-ai-removal.md).

### Extension Phase 15 — préparation d'une livraison isolée
Le mode rapide couvre le refus d'un manifeste ou d'une révision non conforme, la séparation des builds et la détection de fichiers altérés/supplémentaires/manquants ou liens symboliques. Le mode complet ajoute `handoff-rehearsal` après l'audit d'artefacts : copie privée des builds fictifs dans un dossier temporaire, vérification des empreintes, API copiée démarrée sur boucle locale avec configuration strictement synthétique, santé et 404 ; la copie est ensuite supprimée. Le résultat `handoff-rehearsal.json` n'autorise aucune publication. Voir [le guide de consolidation](phase15-release-consolidation.md).

### Phase 16
La recette autonome inclut la simulation de deux postes tatami et les tests du registre de préproduction (livraisons distinctes, intégrité, attestations, refus des preuves incomplètes ou obsolètes). La CI utilise exclusivement des données de test et ne remplit pas les reçus d'un environnement réel. Voir [le registre](phase16-preproduction-readiness.md).

### Phase 17
La recette de livraison vérifie aussi le routage web/API sur une origine de test, les en-têtes, le cache, un asset réel, les codes 404 et la coupure puis relance du processus API, sans connexion à une base réelle. Les exemples cPanel/VPS restent à configurer et vérifier sur l'hôte autorisé. Voir [la recette d'hébergement](phase17-hosting-rehearsal.md).

### Phase 18 — sources SQL et socle relationnel isolé

Le mode complet vérifie l'inventaire SHA-256 des 328 sources SQL historiques et
exécute une proposition relationnelle limitée à 17 tables dans un PostgreSQL
jetable avec RLS forcée et aucun accès client. Voir
[le périmètre et les limites](phase18-schema-bootstrap.md). Aucun SQL
historique n'est rejoué, aucune base Supabase n'est contactée.

### Phase 19 — couverture métier et contrôle précoce du contrat SQL

Les inventaires du dépôt et la nouvelle recette des 45 tables sont exécutés
dans un job GitHub dédié, bloquant avant la recette complète. Le mode complet
réexécute ces contrôles, pour un total de 28 étapes. Le rapport
`schema-consumer-inventory.json` est heuristique et ne certifie pas la
compatibilité des appels. Consulter [la phase 19](phase19-business-schema.md).
