# Phase 38.2 — Accréditations et traçabilité sportive

Base : PR 30, branche security/phase-23-registration-documents,
b904b4eb4312ec81b9a009b736d4ffea17f60348 (Phase 38.1, run 52421366132,
3 jobs réussis ; 458 tests rapides, 35 contrôles complets ; 187 tables RLS,
3218 colonnes, 95 enums, 140 objets et 45 références de colonnes résiduels).

## Candidat SQL isolé
- Nouveau contrat versionné phase382_badges / phase382_badge_scans, **pas**
  une reconstruction historique ni une migration des anciens badges.
  Aucune lecture/écriture directe API. Jeton aléatoire opaque généré serveur,
  uniquement son SHA-256 conservé, validité maximale 30 jours, zones
  obligatoires, compétition et inscription approuvée, émission atomique
  par lot de 200 au plus, réémission révoquant le précédent. Contrôle
  de l'éligibilité à chaque scan, historique limité et cloisonné, auteur
  et horodatage serveur ; aucune identité d'une autre compétition en retour.
- RPC journal : cible unique, contrôle fédéral/ligue propriétaire ou arbitre
  effectivement affecté au combat avec affectation confirmée de discipline
  et tour compatibles. Pairing limité au gestionnaire faute de lien exact
  arbitre/pairing. Acteur et participant résolus côté serveur. Rejeu via
  identifiant d'action stable, rejet du rejeu modifié. Observations bornées
  et distinctes de l'écriture du score officiel ; lecture cloisonnée,
  mutations directes interdites même avec ancienne policy permissive.
  Le type gam_jeom_late_special déjà utilisé par l'interface est accepté.
- Écran de génération PDF, scan, pesée et pointage événementiel : pas de
  lecture ou écriture directe des anciens badges, pas de succès sur scan
  non confirmé. Le pointage événementiel ne présume aucun lien
  événement-compétition. Saisie de licence distincte des badges.

## Qualification et limites
Candidat GitHub uniquement ; sondes SQL synthétiques transactionnelles,
tests de contrats frontend, rapport phase382-reconciliation.json et
phase382-contract-ledger.json. Le nouveau contrat ne constitue pas une
preuve d'équivalence des objets historiques disparus des références.
Aucune base réelle, migration de production, fusion ou déploiement.
PWA, fichiers de déploiement cPanel/VPS et mise en page conservés.

Restent à qualifier : badges historiques, coachs/officiels/staff, attribution
des postes physiques et contrôles de zones par opérateur, révocation UI,
politique de conservation et purge, tests multi-session et charge, validation
de l'ancienne FK en cascade du journal, autres mutations de scores.
La réémission annule l'ancien jeton même si le reçu est perdu : ne pas
réémettre automatiquement. Rejeu via actionId fourni par l'appelant, pas
de nouvelle file durable pour le journal ni de validation de badge offline ;
pas d'accès positif hors ligne sur des données périmées.
Pas de conformité réglementaire ou GO production déclaré. Recette et
validation des rôles métier nécessaires.
