# Phase 38.6 — Classement fédéral transactionnel

## Périmètre et statut
Candidat GitHub uniquement sur la PR 30. La Phase 38.5 (workflow 52482653514) a terminé ses trois tâches avec succès. Dernier état Phase 38.5 : 202 tables RLS, 3 418 colonnes, 95 types enum, 129 objets et 45 références de colonnes résiduels, aucun P0 statique résiduel. Les nouveaux chiffres doivent être lus dans le ledger Phase 38.6 généré par PostgreSQL ; ne pas extrapoler à la production.

## Contrats
- Une RPC unique, exécutée avec le JWT de l'appelant, maintient historique, agrégat, reçu immuable, audit et indicateur dans la même transaction.
- Un verrou global sérialise les classements ; les sources d'une compétition sont verrouillées et les mutations structurantes scellées après reçu. Seule une autorité fédérale active et autorisée peut calculer.
- Le classement utilise les résultats génériques signés, une inscription approuvée de même discipline et un profil vérifié. Si des résultats spécialisés existent, la correspondance multiensemble doit être exacte avec les résultats génériques (fiche Kyorugi, licence non ambiguë pour Poomsae/Casse). Aucun regroupement par nom.
- Barème historique : 100, 70, 50, 35, 20, 10, 5 selon rang, coefficients 0,50 / 1 / 1,25 / 1,50 / 2 ; les points signés doivent concorder. Six extraits structurels épinglés par SHA-256.
- L'API conserve son chemin et le format métier, accepte l'ancien paramètre booléen force uniquement comme compatibilité sans contournement, valide UUID/pagination, masque les détails SQL ; pas de mutation cliente en cascade.
- Pas de changement visuel, offline-first, cPanel/VPS ou automatisation de production.

## Preuves et limites
- Local Node : 472/472 tests rapides ; 330/330 tests compétition (dont 19/19 tests handlers), dont erreur RPC, paramètres interdits, reçu incorrect, rejeu avec force).
- PostgreSQL synthétique : preuve ajoutée à la recette jetable (homonymes, trois disciplines génériques, miroirs Kyorugi/Poomsae/Casse, droits organisateur/athlète/anonyme, fraude du drapeau, panne d'audit et rollback, scellement, rejeu). Premier passage : assertions exécutées, mais le contrôleur a détecté une ligne de sortie parasite (set_config), corrigée sans modifier les assertions. Résultat GitHub final requis avant qualification ; le poste de travail ne possède pas PostgreSQL.
- Les résultats spécialisés seuls, équipes/paires, dossiers sans profil vérifiable, catégories ambiguës et historiques sans reçu restent bloqués, sans effacement ni reconstitution fictive. Les doublons de licences, les équipes et les paires doivent faire l’objet de cas de recette supplémentaires.
- Pas de reprise automatique du stock historique, pas de correction d'un résultat déjà classé, pas de preuve concurrente à plusieurs connexions ni d'attestation en environnement réel. Le refus est volontaire et requiert une phase de réconciliation, non un contournement.
- Les contrôles en environnement réel et le déploiement restent interdits ; ce fichier SQL est un candidat de recette, pas une migration à lancer.

## Définition de la suite
Phase 38.7 : rapprochement des résultats spécialisés et historiques non vérifiables, parcours de rectification fédérale avec annulation/contre-écriture documentée, tests concurrents et qualification des identités.
