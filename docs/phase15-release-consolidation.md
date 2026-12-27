# TKD365 Pro — Phase 15 : consolidation et dossier de livraison 2027

## 1. État de référence observé le 27 décembre 2026

Les PR #18, #19, #20 et #21 sont fermées comme fusionnées. Attention : leurs destinations ne sont pas toutes `main`. La PR #18 est sur `main` (`e73eeb9ee64d881e95133fb38df434337f45e524`). Les PR #19, #20 et #21 ont été fusionnées sur leurs branches précédentes. La dernière fusion #21 (`46edd7e5320dafbb17ec7ff02422b59b2aa89469`) porte le même arbre que le dernier commit de développement phase 14 (`7856f5b0c1b239f67f5e71eb8e8a7c726e33f9dd`).

Comparaison complète des arbres :
- L'arbre de `main` est identique à celui de la tête #18 ; aucun travail ultérieur propre à main n'a été constaté lors du contrôle.
- Le dernier arbre de phase 14 comprend tous les commits de développement 11 à 14 ; par rapport à main, il ajoute 10 fichiers, modifie 26 fichiers et retire uniquement les 5 modules de complétion IA explicitement demandés. Le lockfile et les 91 overrides restent identiques.
- La branche de consolidation est construite depuis main et la dernière fusion de phase 14, en gardant les arbres et les protections précédentes, plus les outils de livraison de cette phase. Les branches historiques et les anciennes PR ne sont ni réécrites ni refusionnées. La nouvelle PR cible main ; elle n'est pas une publication.

## 2. Ce qui est livré et ce qui reste à vérifier

| Domaine | Contrôle automatisé | Recette réelle obligatoire |
|---|---|---|
| Accès, sessions, rôles | Tests API et navigateur, PostgreSQL jetable RLS | Politiques et privilèges de la cible Supabase, isolation effective clubs/compétitions |
| Scores/PSS | Contrat historique, version/idempotence/rollback du prototype sur fixture, journal de dernière saisie | Équipements Daedo/KPNP, protocoles et adaptateurs, session concurrente, droits réels ; le SQL v2 reste une proposition dans docs/sql, jamais une migration automatique |
| Exploitation et hors ligne | Files et conflits, reprise locale, supervision, alertes, projection | Perte réseau, deux appareils, sessions de terrain, validation de la procédure de reprise |
| IA payante | Absence des sources et appels connus, analyse des builds et ancienne route 404 | Publier web et API ensemble ; vérifier autres usages des clés hébergeur avant révocation, aucune facture ou configuration externe n'a été inspectée |
| Livrable | Inventaire des fichiers, séparation web/API, empreintes SHA-256, démarrage API synthétique sur boucle locale | Compatibilité du gestionnaire Node, proxy TLS, droits, ressources, vrais parcours d'authentification et API |

La vérification de compatibilité Supabase reste limitée au contrat logiciel et aux fixtures. Aucun accès à la base réelle, aucun changement de schéma, migration, données ou clés. L'assistant de compétition reste déterministe ; le scan de documents payant ne revient pas.

## 3. Construire une livraison candidate, uniquement sur un checkout de confiance

Conditions : préproduction autorisée, révision exacte, checkout propre, Node 24 et pnpm 11.25.0 conformément au pipeline. Utiliser une machine contrôlée et une configuration injectée hors Git ; pas de fichier de secrets dans le document root. Le rapport complet doit correspondre au HEAD exact (un rapport GitHub d'une révision de merge de test différente n'est pas suffisant).

1. Exécuter la recette complète sur cette révision. Le pipeline utilise exclusivement des réglages fictifs pour les builds et essais ; il ne constitue pas une autorisation de publication.

```sh
node scripts/quality/run-quality.mjs full
```

2. Sur la même révision et après réussite, reconstruire le web et l'API en mode candidat, avec la cible Supabase autorisée et confirmée hors bande. Suivre les variables documentées dans [le runbook de phase 10](phase10-deployment-runbook.md). Ne pas réutiliser les builds fictifs de la CI. Vérifier l'absence de variables privilégiées côté navigateur et de réglages d'une autre instance.

```sh
pnpm install --frozen-lockfile
pnpm --filter @workspace/tkd365pro run build
pnpm --filter @workspace/api-server run build
node scripts/release/audit-build.mjs candidate
node scripts/release/audit-build.mjs candidate --verify
node scripts/release/prepare-candidate.mjs
```

3. Le script crée un nouveau dossier privé `quality-results/candidate/handoff-candidate-...` et affiche son chemin, uniquement si l'audit original candidat, les fichiers reconstruits et le rapport complet correspondent à la révision. Ne pas publier `quality-results/` en entier. Le dossier contient seulement :

```text
handoff-candidate-.../
  web/                     # contenu web audité
  api/                     # build API, à garder en espace privé
  release-artifacts.json   # inventaire, révision et empreintes
```

Aucune dépendance installée, aucun secret ni source SQL n'est ajouté par le script. Aucun écrasement de livraison antérieure ; pas de publication. Les fichiers sont privés pour leur propriétaire et les permissions de lecture nécessaires au serveur doivent être réglées de manière ciblée par l'hébergeur. L'inventaire bloque toujours la publication automatique. Les rapports ne sont pas signés : conserver **l'original** `quality-results/candidate/release-artifacts.json` et le rapport de qualité sur un canal de confiance distinct du dossier transféré.

4. Avant tout transfert, puis après transfert dans un emplacement privé (avec accès au checkout exact et au manifeste original), vérifier les octets :

```sh
node scripts/release/prepare-candidate.mjs --verify /chemin/prive/handoff-candidate-...
```

La vérification refuse un manifeste remplacé, une révision différente, tout fichier manquant, supplémentaire, modifié ou lien symbolique. Ne jamais régénérer le manifeste original pour faire accepter un dossier altéré. Une empreinte SHA-256 ne remplace pas une signature ni une revue du canal de livraison.

## 4. Hébergement et contrôles

- cPanel : confirmer avec l'hébergeur le support Node et le proxy du même domaine. Seul le **contenu** de web/ est destiné au document root ; examiner séparément `deploy/cpanel/.htaccess.example`. Le gestionnaire doit acheminer `/api/*` intact vers l'API privée. Le modèle Apache ne configure pas ce proxy.
- VPS : configurer le gestionnaire de processus, le reverse proxy et TLS. `TKD365_BIND_HOST=127.0.0.1` permet de lier explicitement l'API à la boucle locale derrière un proxy ; sans variable le comportement précédent est conservé. Le port est un entier de 1 à 65535. Configurer les variables serveur privées, contrôler les dépendances runtime de l'environnement et les droits, ne pas exposer le port directement.
- Pour le premier test de recette, vérifier `/api/healthz` (vie du processus uniquement), le 404 réel de l'ancienne route IA et des assets manquants, accès direct SPA, HTTPS, caches index/sw/manifest, authentification, rôles (fédération/ligue/club/arbitre/athlète), planning/tatamis, PSS et hors ligne. Ne pas effectuer d'essais avec données de production sans autorisation.

La nouvelle étape CI prépare une copie isolée de véritables builds de test, vérifie les SHA-256, démarre l'API copiée sur 127.0.0.1 avec des paramètres fictifs et vérifie santé/404. La copie temporaire est supprimée ; seul le rapport synthétique est archivé. Ni la santé du serveur Supabase, ni les fonctionnalités externes ne sont démontrées par ce test.

## 5. Sauvegarde, restauration, retour arrière : registre à remplir avant GO

| Preuve à obtenir (hors dépôt) | Critère |
|---|---|
| Révision opérationnelle et fichiers précédents | Identifiant Git, manifeste vérifié, paire web/API compatible, configuration privée précédente, chemin de retour documenté |
| Sauvegarde de la base | Export ou sauvegarde/PITR selon environnement et plan, restaurée dans une instance isolée autorisée ; contrôler comptes, clés de rapprochement, inscriptions, scores et droits |
| Sauvegarde Storage | Inventaire et copie des objets autorisés séparément de la base ; contrôler taille/empreintes/liaisons et politiques |
| État des postes hors ligne et PSS | Files ouvertes et saisies incertaines inventoriées, préservation des données et prise en charge par les responsables, aucune purge |
| Recette et capacité | Compte de test par rôle, parcours et retour arrière répétés, temps réellement mesurés, validation matériel et réseau |
| Décision et fenêtre | Responsable désigné, calendrier hors compétition, critères d'arrêt et autorisation explicite |

Si une vérification échoue : suspendre l'ouverture ; conserver journaux et files locales. Si une publication autorisée doit être annulée, remettre ensemble les anciens artefacts web et API compatibles avec la configuration et les données actuelles, conserver les assets nécessaires aux anciens clients et revalider les accès. Ne pas restaurer la base automatiquement : une restauration DB/Storage est une décision distincte du propriétaire et doit tenir compte des nouvelles écritures et de la perte potentielle de données. Les objectifs RTO/RPO de phase 10 restent des propositions à mesurer.

**Verdict de publication : NO GO tant que les validations réelles, la sauvegarde/restauration et l'accord explicite ne sont pas obtenus.**

## Extension Phase 16

Voir [la recette de préproduction et de résilience](phase16-preproduction-readiness.md) pour contrôler la paire de livraisons distinctes, les attestations de recette et les mesures de reprise. Le vérificateur est local, en lecture seule, et ne donne jamais d'autorisation de publication.
