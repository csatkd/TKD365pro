# Phase 20 — Contrats manquants, publication, RPC et stockage

**Proposition de recette seulement, non déployable.** Basée sur la phase 19, le dépôt et les 328 archives SQL verrouillées. Aucun accès à Supabase, aucune donnée réelle, pas de reprise automatique des migrations. Les sept nouveaux contrats inférés ne décrivent pas avec certitude le schéma réel.

## Périmètre

- 11 déclarations historiques sélectionnées : inscriptions, notes, agrégats, résultats et appariements de casse, résultats de casse enregistrés, classements post-compétition, modèles âge/poids Poomsae et Casse, publications et journal de publication.
- 7 contrats proposés à partir des appels applicatifs : accréditations et scans, catégories Poomsae et Casse, paiements manuels, poussées de classements nationaux et classements de clubs. Aucun contenu officiel ni seed importé.
- 45 → 63 tables dans la fixture. Les politiques existantes de la phase 19 restent inchangées ; 8 projections supplémentaires en lecture seule. Aucune écriture depuis les rôles applicatifs.
- Casse : vérification de l'identité de la compétition pour les scores, agrégats et résultats liés à une inscription. La contrainte historique `medal IN (...,NULL)` est remplacée par une liste valide acceptant toujours NULL ; les appariements reprennent le format double élimination. Le statut de publication par défaut est **draft** dans la proposition.
- Accréditations : UUID club vérifié obligatoire pour la projection club, accès aux scans par la même relation, jeton QR, nom, coordonnées et notes jamais projetés. Aucun RPC de scan atomique proposé ici ; le double enregistrement existant dans le client doit être étudié.
- Publication agrégée : workflow officiel + confirmation de publication + état publié/archivé de la publication + résultat individuellement publié/archivé ou daté. Lecture minimale sans identité, nom, licence ni notes. Aucune ouverture des classements fédéraux, paiements, journaux ou standings par nom de club.
- Inventaire lexical des RPC et buckets : traces de déclaration, marqueurs SECURITY DEFINER/INVOKER, GRANT/REVOKE EXECUTE et références bucket dans des INSERT/politiques storage.objects. Les propositions (PSS phase 12) sont séparées des archives SQL. Aucun code historique n'est exécuté, aucune permission réelle déduite.

## Lacunes et critères de sortie

`profiles` demeure non résolu : deux anciennes routes de notification utilisent des rôles et des colonnes qui ne correspondent pas de façon certaine à `user_profiles`. Ne pas créer de vue de compatibilité ouverte ni étendre le destinataire sans valider le contrat d'identité. Les sept contrats inférés nécessitent comparaison des signatures, nullabilité, contraintes et valeurs avec une future source autorisée ; leurs projections ne constituent pas une compatibilité fonctionnelle de l'interface existante. La date de programme d'un badge, les codes d'état des paiements et les identifiants de clubs dans les standings restent notamment à confirmer.

Les 56 RPC et 6 buckets repérés par la phase 19 sont des références littérales, non des fonctionnalités vérifiées. Les résultats de l'inventaire distinguent déclaration historique candidate, proposition seule et définition non trouvée. Surcharges, paramètres, SQL dynamique, ordre des archives, propriétaire, search_path, privilèges implicites, accès aux objets et visibilité des buckets restent à examiner. La phase 20 n'a créé aucun objet RPC ou stockage réel et n'autorise ni exécution ni déploiement.

## Recette

`node scripts/security/run-schema-completion-fixture.mjs` sur Linux non-root avec binaires PostgreSQL >=15 : cluster privé sans écoute réseau, socket local, environnement nettoyé, garde stricte sur le schéma initial vide et le marqueur de fixture, rejet d'une réapplication. Test des clubs homonymes, comptes bloqués/inactifs/indépendants, identité inconnue, jetons protégés, FK multicolonne, médailles invalides, absence de droits d'écriture, paiements et standings interdits. Résultats testés pour publication officielle, archive, brouillon, publication absente/en brouillon, confirmation manquante et résultat individuel non publié. La recette complète conserve toutes les étapes antérieures et ajoute les deux contrôles de cette phase.

Ne pas appliquer ces fichiers SQL sur un serveur partagé. La branche et la PR restent en brouillon, sans merge ni mise en production.
