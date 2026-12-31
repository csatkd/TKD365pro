# G45.13.14 — banc d'intégration verticale (plan d'exécution)

## Statut

**Banc spécifié, exécution réelle non encore qualifiée.** Ce document ne constitue pas une preuve d'exécution.

## Périmètre

Le banc doit appeler le véritable export `POST` de
`artifacts/api-server/src/legacy/routes/competition/workflow-transition/route.ts`,
après import du vrai routeur/handler, et diriger les requêtes de données vers
un PostgREST v18 lancé sur le cluster PostgreSQL jetable de la recette métier.

Le test doit utiliser une compétition, une catégorie active et un profil fédération
synthétiques. Le seul scénario nominal autorisé est `draft -> open`.

## Architecture d'exécution

1. Réutiliser le cluster PostgreSQL jetable créé par
   `scripts/schema/run-business-rehearsal.mjs`; ne jamais lire les variables
   ou secrets d'un environnement de production.
2. Créer dans ce cluster un rôle PostgREST dédié, un secret JWT aléatoire
   à durée courte et les seules lignes synthétiques nécessaires.
3. Démarrer PostgREST v18 sur `127.0.0.1`, port éphémère réservé par le runner.
4. Importer le vrai handler TypeScript avec le chargeur TypeScript déjà utilisé
   par les tests du workspace. Injecter un adaptateur Supabase de test qui :
   - retourne une identité synthétique pour `auth.getUser()`;
   - transmet `from()` et `rpc()` au vrai client Supabase configuré vers le
     PostgREST local, avec le JWT synthétique ;
   - n'expose aucune clé de service et ne remplace pas les requêtes SQL métier.
5. Construire une vraie `NextRequest` du module local `next-server` et appeler
   `POST(req)`. La couche de route HTTP ne doit pas être simulée.
6. Pour la transition `draft -> open`, le prérequis métier est une catégorie
   active dans `competition_categories`. L'effet de notification déclenché
   ensuite doit être intercepté à la frontière d'effet, avant toute tentative
   d'email, de réseau ou d'appel externe. Le rapport doit compter ces effets
   interceptés et prouver qu'aucun effet externe n'a été envoyé.
7. Lire l'état et l'audit avec une seconde connexion PostgreSQL indépendante
   (pas avec le client Supabase ayant exécuté le handler).

## Cas obligatoires

| Cas | Exécution | Résultat exigé |
|---|---|---|
| Autorisé | Profil fédération actif, `draft -> open` | HTTP 200, phase `open`, audit unique |
| Prérequis absent | Catégorie active absente | HTTP 422, phase inchangée, aucun audit |
| Non authentifié | `auth.getUser()` sans utilisateur | HTTP 401, aucune mutation |
| Rôle non autorisé | Profil athlète actif | HTTP 403, aucune mutation |
| Profil absent/inactif | Profil absent ou inactif | Refus, aucune mutation |
| Rejeu | Répéter `draft -> open` après succès | Refus sans deuxième audit ni mutation |
| Concurrence | Deux POST simultanés sur le même état `draft` | Un seul gagnant ; un seul audit ; un conflit pour l'autre |
| Audit en échec | Simuler uniquement l'échec d'insertion d'audit | Retour d'erreur et restauration vérifiée de `draft` |
| Lecture indépendante | Connexion SQL distincte après chaque cas | Valeurs persistées conformes au résultat HTTP |

## Assertions de sécurité

- Le serveur PostgREST écoute exclusivement sur loopback.
- Le secret JWT est aléatoire, synthétique et limité à la durée du job.
- Aucun `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` ou secret de production
  n'est lu ou transmis.
- Les variables de production ne sont ni chargées depuis un fichier .env,
  ni copiées dans le processus enfant.
- Les effets email, notification, webhook et publication sont neutralisés.
- Le rapport fixe `productionAccess=0`, `productionCredentialsRead=0`,
  `publication=blocked`, `externalEffectsSent=0`.
- Le `finally` arrête PostgREST, supprime les fixtures et le rôle de test.
- Toute erreur de nettoyage fait échouer la recette.

## Conditions de clôture G45.13.14

La qualification n'est acquise que si les cas obligatoires passent dans le job CI,
si le rapport JSON et les journaux HTTP sont conservés comme artefacts, et si les
lectures SQL indépendantes concordent avec les réponses du handler. Les tests
statiques de câblage existants ne satisfont pas cette condition.

## Blocage technique à lever avant le code d'exécution

Le handler importe `runWorkflowEffect` et appelle ses effets de continuation
dans le même processus. Le banc doit donc injecter une frontière d'effet explicite
ou utiliser un point d'injection de test strictement borné, sans modifier le
comportement de production. Ne pas contourner cette frontière en remplaçant le
handler ou son Compare-And-Set : ces deux éléments sont précisément sous test.
