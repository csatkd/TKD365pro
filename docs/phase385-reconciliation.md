# Phase 38.5 — corrections, propagation et classements
Candidat uniquement. Phase 38.4 : les trois travaux GitHub du workflow 52472312013 ont réussi ; 198 tables RLS, 3 373 colonnes, 132 objets et 45 références de colonnes résiduels. Aucun accès production.
 
## Correction indépendante
La décision favorable reste bloquante tant qu'une autre autorité fédérale active (distincte du déposant, de l'escalade et de la décision) n'a pas vérifié puis appliqué l'aperçu horodaté et empreinté. La RPC ne reçoit aucun score libre lors de l'application : elle reprend la proposition motivée et contrôle la concordance exacte du bout, des deux athlètes, des scores historiques, du tableau et de la place suivante. Mise à jour atomique du bout, du score, du résumé, du vainqueur et du tableau, journal de rollback et reçu idempotent. Les sources corrigées sont verrouillées contre les réécritures de score. Les identifiants et l'empreinte d'avant correction ne sont pas des clés publiques.
 
Périmètre volontaire : ancien Kyorugi par points, avant création de résultats dérivés, sans tableau généré ni lien tatami incertain, sans validation de score déjà signée/soumise, sans match suivant engagé. Aucun recalcul automatique de podiums, points fédéraux ou classements déjà calculés n'est prétendu ; tous ces cas restent bloqués. La projection des résultats est sérialisée avec la correction et refusée en présence d'un recours ouvert. Une nouvelle validation de score et attestation restent nécessaires à la publication.
 
## Classements et notification
Deux tables historiques réintégrées par extraits SHA-256 exacts : federation_ranking_points_history et club_medal_leaderboard. Aucun déclencheur ou RLS historique rejoué. Le RPC de palmarès agrège les résultats génériques persistés de la compétition, avec contrôle fédéral/manager, phase Résultats, attestation des combats, contrôle des recours et dédoublonnage. Les noms de club sont des libellés historiques et ne sont pas des identités de club vérifiées ; club_id n'est pas deviné. Le recalcul des points fédéraux historiques et le rapprochement des disciplines restent à qualifier.
 
Le déposant actif identifié par UUID reçoit une notification in-app minimale et idempotente après décision finale effective, sans diffusion collective ni données sportives/noms dans le contenu. Le champ parties_notified n'est pas falsifié : les autres destinataires doivent encore être identifiés. Aucun envoi externe. Le bucket réel des preuves et la qualification Storage restent hors périmètre.
 
Frontend : résumé de correction confirmé par le serveur et consentement explicite avant application, aucune confirmation en cas de réseau absent ; mécanismes hors ligne existants conservés, les corrections fédérales ne sont pas mises en file automatique. Branding cPanel/VPS inchangés.
 
## Qualification
Tests autonomes et recette PostgreSQL jetable : indépendance, empreinte obsolète, rejeu, propagation, scellement, notification unique et visibilité, palmarès et accès hors périmètre. Les rapports GitHub phase385-*.json font foi. NO-GO production maintenu : aucun accès à Supabase production, aucune migration réelle, fusion ou déploiement.
