# TKD365 Pro — Centre de commandement (phase 3)

## Périmètre

La route existante `/competition-command-center` conserve TopBar, thème ardoise sombre, accents orange/rose, cartes tatami claires et scores rouge/bleu. Le centre est en lecture seule : aucune modification des résultats, de l'arbitrage, des files d'appel, du schéma ou des enregistrements de production. Les corrections se font dans les modules officiels de supervision, planning, incidents médicaux et réclamations ; sélectionner la même compétition dans le module cible.

## Données et règles

- Compétitions de statut `en cours`, selon les droits de lecture existants. Garde staff active avant toute lecture ; résultat isolé par compte et compétition.
- Sessions, catégories et tous les statuts de créneaux lus avec pagination stable par identifiant, comptage exact et limite défensive de 10 000 lignes/source. Les lignes partielles, les doublons, les réponses incohérentes ou les erreurs sont signalés ; aucune estimation aléatoire. Toutes les valeurs concernent les lignes visibles selon les politiques RLS existantes (un zéro ne prouve pas l'absence de lignes invisibles).
- Progression = terminés / (planifiés + en cours + terminés). Annulés exclus du dénominateur. Les disciplines s'appuient sur la correspondance exacte des catégories du module Jour J ; les cas non résolus restent non identifiés.
- Retard = créneau encore planifié à l'heure du relevé, dépassant le seuil choisi (5/10/15/30 minutes). Horaires sans fuseau interprétés en UTC/Abidjan. Ne pas confondre retard de planning avec retard officiellement déclaré.
- Files d'appel issues de la fonction tatami existante. Alertes déterministes : conflits d'appels/matchs, sessions multiples, absence de session disponible, horaires invalides, tatamis non attribués, retards ; information d'appel manquante signalée.
- Incidents médicaux et réclamations : seulement les comptages des dossiers non clos via requêtes HEAD exactes, aucun détail sensible. Pas de souscription Realtime à ces tables.
- État de score et chronomètre = dernière valeur serveur disponible, pas de simulation ni de chronométrage officiel.

## Fraîcheur et limites

Invalidation par événements Realtime pour sessions et créneaux et lecture périodique toutes les 30 secondes ; rafales limitées à une nouvelle lecture toutes les cinq secondes. Pas de lectures simultanées pour un même périmètre. En hors ligne, le dernier relevé de la session courante reste affiché avec avertissement, sans copie persistante ; une reconnexion déclenche une lecture. Chaque source est lue séparément, aucune garantie de transaction cohérente inter-sources : l'heure affichée est celle de la fin du relevé, pas un horodatage officiel du combat. Au-delà de la limite ou si la pagination change, la source est indisponible. Les politiques RLS et la publication Realtime doivent être validées dans l'environnement autorisé avant fusion/déploiement.

## Recette

- Vérifier les tests `scripts/tests/competition-command-center.test.mjs` selon le runner de tests du dépôt.
- En environnement de recette autorisé : compte staff actif/inactif, changement rapide de compétition et de compte, données vides, rejet RLS/erreur réseau, plusieurs tatamis, appel conflictuel, retard seuil, onglet hors ligne puis reconnexion, resynchronisation lorsque Realtime indisponible, affichage mobile et ordinateur, liens officiels.
- Contrôler que les totaux correspondent au planning officiel et que la progression ne varie pas à données identiques.
- Vérifier la compilation complète et l'intégration des trois PR de développement avant toute mise en production.

Aucune migration ni écriture en base. Aucun déploiement dans cette phase.
