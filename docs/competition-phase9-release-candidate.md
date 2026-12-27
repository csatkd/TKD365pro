# Phase 9 — Version candidate 2027 et cohérence des autorisations

## Intégration
La branche candidate réunit les développements successifs des phases 1 à 8 et l'état de main observé lors de la préparation. La comparaison des empreintes des fichiers a confirmé que les changements de main depuis l'ancêtre commun sont repris à l'identique ou prolongés dans la phase 8. Aucun fichier propre à main n'a été écarté. La fusion sur main et le déploiement restent des décisions séparées.

## Contrôle des rôles
- La saisie de scores (12 écrans dédiés et alias) utilise le profil utilisateur provenant de la base : arbitre actif ou super-administrateur actif, pas un simple indicateur administrateur ni les métadonnées modifiables du compte.
- Les autorisations de navigation et les gardes des écrans concordent. La fédération et les ligues conservent la supervision, les tirages non scorés, les créneaux et la planification.
- Tatami : pas de lecture, abonnement PSS ni ajout/rejeu local sans autorisation de saisie. Les réponses obsolètes d'un autre compte ne doivent pas remplacer les données affichées.
- PSS : la supervision et la configuration restent disponibles au staff autorisé, tandis que la saisie manuelle et l'écriture vers le scoreboard sont réservées aux rôles de saisie. Une propagation non confirmée n'est plus présentée comme réussie. Une valeur de temps à zéro reste zéro.
- La permission liée à une affectation de tatami distingue la lecture/la planification de l'écriture (fédération et ligue en lecture seule sur les scores).

## Recette
La matrice synthétique couvre les rôles, les accès directs, les métadonnées falsifiées, les profils manquants/inactifs, les administrateurs ordinaires, l'affectation et la navigation. La recette Chromium utilise un build isolé et des données fictives, sans mutation. Le pipeline complet ajoute les contrôles de routes et de liens existants.

## Limites et passage en production
Aucune migration, aucun changement de connexion Supabase, aucune donnée officielle modifiée, aucun déploiement. Ces tests ne remplacent pas un audit RBAC/RLS sur un environnement de recette autorisé, ni des essais physiques PSS Daedo/KPNP, ni la recette opérationnelle des comptes et affectations réels. La politique des affectations au niveau de chaque ligne reste à vérifier côté serveur ; le contrôle des routes n'est pas une frontière de sécurité de base de données.
Avant publication : revue de la PR candidate, sauvegarde vérifiée, validation RLS/API et matériel sur un environnement de recette, vérification du plan de retour arrière, approbation explicite. Éviter de fusionner séparément les anciennes PR qui proposent déjà les mêmes phases.
