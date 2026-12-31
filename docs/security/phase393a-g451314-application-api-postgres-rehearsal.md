# G45.13.14 — Recette applicative intégrée Frontend → API → PostgreSQL

## Statut

- État : **spécification technique préparatoire**, non qualifiée.
- Référence de départ : `8de75a209ad63c5bf7dff50322edc08f053b1e84`.
- Portée : données exclusivement synthétiques, PostgreSQL éphémère, services liés au test sur loopback.
- Publication, migration, déploiement et fusion : interdits.
- Accès Supabase de production, secrets de production et données réelles : interdits.

Ce document ne constitue pas une preuve d'exécution de la recette applicative.

## Écart que cette intervention doit fermer

La recette G45.13.08 exerce PostgREST v18 par HTTP sur PostgreSQL jetable et vérifie notamment l'isolation des périmètres. Les tests de route existants vérifient séparément le routeur Express, la politique d'accès et les sessions. Ces deux preuves ne démontrent pas encore qu'une action initiée par l'interface traverse le gestionnaire applicatif réel, la route réelle `POST /api/competition/workflow-transition`, puis persiste et relit son état dans la même base PostgreSQL éphémère.

La recette G45.13.14 devra relier ces couches sans remplacer le gestionnaire de transition par un faux handler.

## Parcours vertical retenu

Utiliser une compétition et des identités entièrement synthétiques. Le parcours principal doit rester limité à une transition non terminale, de `draft` vers `open`, afin d'éviter les opérations irréversibles de publication ou d'archivage.

1. Démarrer un cluster PostgreSQL jetable, isolé et sans écoute réseau externe.
2. Reconstruire le schéma métier et les politiques nécessaires depuis les sources versionnées.
3. Démarrer PostgREST v18 sur loopback avec un rôle de base de données limité.
4. Démarrer le serveur API réel et monter `createLegacyRouter()`; enregistrer le vrai module de `/competition/workflow-transition`.
5. Configurer uniquement les variables d'environnement de test. L'adaptateur d'authentification doit émettre et vérifier des identités synthétiques; aucun JWT ni secret externe ne doit être réutilisé.
6. Ouvrir l'interface de recette dans le navigateur et déclencher l'action réelle d'ouverture des inscriptions.
7. Vérifier la réponse HTTP, l'identité authentifiée, les prérequis métier, la ligne `competition_workflow_states` et l'audit persistant par relecture SQL indépendante.
8. Vérifier qu'un rejeu/stale request ne crée pas une seconde transition ni un second audit.
9. Vérifier les refus pour une identité non autorisée, un compte inactif, une compétition inexistante, des prérequis manquants et une erreur de lecture simulée.
10. Arrêter proprement les processus de test et supprimer le répertoire temporaire même en cas d'échec.

## Contrat de sécurité et de fidélité

- Le vrai routeur et le vrai handler de transition doivent être exécutés.
- Le client de base de données doit atteindre le PostgREST local et le PostgreSQL jetable; aucun mock ne peut remplacer les écritures métier faisant l'objet de l'assertion.
- Les assertions de persistance doivent être effectuées depuis une seconde connexion PostgreSQL, indépendante du client applicatif.
- Les doubles de test sont permis uniquement pour l'identité synthétique ou les effets externes non pertinents; leur périmètre doit être explicite dans le rapport.
- Les politiques RLS et la portée d'identité doivent être actives pendant les appels applicatifs.
- Aucun contournement du garde-fou Kyorugi, des prérequis métier, de l'audit, ou des politiques d'accès n'est autorisé.
- La recette doit échouer fermée si PostgreSQL, PostgREST, l'API, le navigateur ou la relecture indépendante ne sont pas disponibles.
- Ne pas exposer les JWT, clés, mots de passe ou variables sensibles dans les journaux ou artefacts.

## Matrice minimale d'acceptation

| Cas | Résultat exigé |
|---|---|
| Session staff synthétique valide, prérequis satisfaits | HTTP de succès et phase `open` persistée |
| Relecture SQL indépendante | Phase et audit cohérents |
| Rejeu de la même action | Pas de double transition ni double audit |
| Athlète ou club non autorisé | Refus, aucune mutation |
| Profil inactif | Refus, aucune mutation |
| Prérequis métier manquant | Refus, aucune mutation |
| Lecture des prérequis en erreur | Refus fermé, aucune mutation |
| Compétition inconnue | Refus, aucune mutation |
| Arrêt ou indisponibilité d'un service local | Échec explicite et nettoyage des ressources |

## Livrables exigés avant qualification

- Script reproductible de recette, intégré au job structurel CI.
- Test navigateur exécutant l'action depuis l'interface réelle.
- Rapport JSON comprenant le SHA testé, les versions des composants, les cas exécutés et les résultats.
- Traces expurgées démontrant le trajet HTTP et les lectures SQL indépendantes.
- Résultat CI vert sur le SHA exact.

Tant que ces livrables n'existent pas et que la recette ne passe pas, G45.13.14 reste **non qualifiée** et G46 reste bloquée.
