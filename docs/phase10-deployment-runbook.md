# TKD365 Pro — Phase 10 : préparation à l'exploitation

**Aucune publication, sauvegarde ni migration exécutée.** Les phases précédentes sont intégrées à main. Cette phase préserve l'interface et les données ; elle prépare les artefacts, le contrôle de la cible Supabase, la recette de charge et les gestes d'exploitation. Voir le [guide de revue de sécurité](phase10-production-security.md) : NO GO tant que les critères de sécurité ne sont pas satisfaits et que la publication n'est pas explicitement autorisée. Ne jamais publier de constats propres à une instance dans un dépôt public.

## 1. Recette automatisée isolée

`node scripts/quality/run-quality.mjs quick` (Node 24, sans dépendances externes). Via GitHub Actions : installation figée pnpm 11.25.0, audit dépendances, typecheck, tests métier, build web/API, audit des builds, charge statique loopback et recette navigateur. Les rapports `quality-results/full/release-artifacts.json` et `static-rehearsal.json` complètent le rapport global. Les artefacts de recette contiennent des réglages fictifs : **NE JAMAIS LES PUBLIER**. Le seuil de 2 MiB gzip concerne seulement les fichiers JS/CSS directement référencés par index.html, pas la totalité des imports dynamiques ni la latence réelle.

La charge statique effectue 200 requêtes avec concurrence 20 sur loopback, avec accès racine, route SPA, manifeste/service worker et tests de refus des faux chemins d'API/fichiers. Elle ne mesure ni débit cPanel/VPS, ni sessions simultanées Supabase, ni Realtime, ni charge de compétition. Les statistiques p95 et débit sont descriptives, dépendantes du runner. Les tests du webhook simulent la base et le matériel, sans connexion réelle.

## 2. Candidat de publication — hors CI et seulement après autorisation

Sur une machine de construction maîtrisée, checkout d'une révision validée, Node 24 et pnpm 11.25.0, lockfile figé. Construire à la racine du domaine. Configurer par injection sécurisée les variables `BASE_PATH=/`, `PORT` (port autorisé), `NODE_ENV=production`, `VITE_SUPABASE_URL`, `SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_ANON_KEY`, `TKD365_EXPECTED_SUPABASE_ORIGIN` (cible de production confirmée indépendamment). Garder la configuration serveur et ses secrets hors web et Git. Les noms de variables historiques restent inchangés ; une clé publishable ou un ancien JWT de rôle anon est acceptable à titre structurel. Aucune clé privilégiée côté Vite ; vérifier séparément la validité et les droits par rôle. La future transition des clés Supabase mérite une opération planifiée, pas une rotation spontanée.

```sh
pnpm install --frozen-lockfile
pnpm --filter @workspace/tkd365pro run build
pnpm --filter @workspace/api-server run build
node scripts/release/audit-build.mjs candidate
# Conserver le manifeste via un canal de confiance, puis avant transfert/promotion :
node scripts/release/audit-build.mjs candidate --verify
```

L'audit vérifie l'origine publique, les signatures de clés privilégiées usuelles, l'absence de certains fichiers indésirables, les liens vers JS/CSS et les SHA-256 de chaque fichier. Ce n'est ni un scanner exhaustif de secrets, ni un mécanisme de signature, ni un test de connexion. Conserver le manifeste original et l'identifiant de révision séparément, protéger contre les modifications, ne pas régénérer pour masquer une différence. Le verdict `publication: blocked` est volontaire ; jamais d'autorisation automatique, même si `status: passed`.

## 3. Déploiement cPanel / VPS (exemple, non installé)

- Valider que l'offre cPanel comprend un gestionnaire Node (Application Manager / Passenger ou équivalent) et une version compatible ; un hébergement PHP seul ne suffit pas à l'API. Sinon VPS avec service Node supervisé et reverse proxy TLS. Vérifier RAM, stockage, limites processus, capacité réseau, support HTTPS et domaine. Préparer une recette de routage avec l'hébergeur ; pas de commandes à exécuter sur le serveur en cours de compétition.
- Web : uniquement `artifacts/tkd365pro/dist/public` dans le document root. Adapter `deploy/cpanel/.htaccess.example` après confirmation des directives permises (Apache mod_rewrite et éventuellement mod_headers). Faire servir les fichiers et préserver les routes React lors d'un rafraîchissement ; les chemins API et fichiers absents ne doivent jamais retourner index.html. Ne pas supprimer arbitrairement les anciens assets hachés tant que des clients utilisent l'ancien index/service worker.
- API : `artifacts/api-server/dist` et dépendances d'exécution requises dans une application Node privée, entrée `index.mjs`, démarrage selon le gestionnaire du serveur. Ne jamais placer l'API, les source maps serveur, les sauvegardes ou les variables d'environnement dans public_html. Le serveur/reverse proxy doit acheminer le préfixe **/api** intact vers l'application (dont `/api/healthz` est le contrôle de vie, pas de disponibilité complète de la base). Le modèle .htaccess ne configure pas ce proxy ; faire valider par l'hébergeur. Ne jamais exposer le port Node directement à Internet.
- Checks avant ouverture : HTTPS, en-têtes de cache index/sw/manifest, chemins profonds, fichier JS manquant réellement 404, endpoint de vie JSON, cookies sécurisés, callbacks auth, connexion par rôles, navigation et Realtime. Ne pas déclarer un environnement sain si les données ne sont pas accessibles avec le bon rôle. Ne pas lancer de migrations dans la procédure applicative.

## 4. Continuité et reprise : jalons proposés

| Équipement / donnée | Sauvegarde ou validation | Retour arrière |
|---|---|---|
| Application web et API | Révision Git et manifeste + précédent build compatible | Restaurer ensemble les artefacts/configuration validés ; conserver les assets nécessaires |
| Base Supabase | Vérifier rétention du plan, sauvegarde/PITR et restauration autorisée dans un environnement isolé | Procédure distincte et autorisée, jamais retour de schéma/destruction spontané |
| Storage Supabase | Inventaire des buckets, versions et sauvegarde des objets séparément (backup DB ne contient que métadonnées Storage) | Vérifier correspondance fichiers/métadonnées et droits |
| Files offline / PSS | Vérifier les postes, files non synchronisées, transactions/identifiants, rapprochements | Suspendre la saisie en cas d'état ambigu ; ne jamais effacer les files pour faciliter une mise à jour |

Objectifs **proposés** à valider avec le responsable : RTO applicatif 30 min, RPO données critiques 15 min si le plan et la stratégie le permettent. Ne pas annoncer ces objectifs comme atteints. Définir le canal d'incident, un responsable de décision et un registre horodaté. Répéter restauration et retour arrière hors compétition avec données autorisées ; aucune mesure de restauration actuelle.

## 5. Autorisation GO/NO GO (responsable de publication)

- [ ] CI verte sur la révision exacte, manifeste vérifié, candidat sans configuration fictive.
- [ ] Vues, fonctions et circuits de scores prioritaires corrigés/retestés après approbation ; rôles, isolation des compétitions, PSS physique vérifiés.
- [ ] Sauvegarde vérifiée (DB ET Storage), test de restauration et de rollback applicatif réussi ; aucune file hors ligne à risque.
- [ ] Recette sur hébergement autorisé, capacité mesurée et calendrier hors compétition convenu.
- [ ] Validation explicite de l'autorité de publication.

Sources : [cPanel Application Manager](https://docs.cpanel.net/cpanel/software/application-manager/), [Apache mod_rewrite](https://httpd.apache.org/docs/2.4/mod/mod_rewrite.html), [Supabase production checklist](https://supabase.com/docs/guides/deployment/going-into-prod), [sauvegardes](https://supabase.com/docs/guides/platform/backups), [clés API](https://supabase.com/docs/guides/api/api-keys).

## Extension Phase 15
La consolidation introduit une préparation locale de livraison avec preuve de recette complète pour la révision exacte, séparation web/API et vérification du dossier transféré contre le manifeste original. Voir [le dossier de livraison 2027](phase15-release-consolidation.md). La préproduction réelle et l'autorisation de publication restent obligatoires.
