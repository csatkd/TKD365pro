# TKD365 Pro – phase 13 : supervision technique et reprise

## Périmètre

Extension en lecture seule du Centre de Commandement existant. Le thème, la navigation, les rôles, les règles métier et l'assistant de compétition à calculs locaux sont inchangés. Aucun modèle IA, service payant, nouvel appel de données sur Supabase, aucune modification de schéma, aucun déploiement. Le contrôle est limité au compte actif, à la compétition visible sélectionnée et à cet appareil. Les précédentes alertes de planning et les dossiers médicaux/réclamations ne sont pas remplacés.

## Indicateurs et interprétation

- Relevé récent : deux sources (sessions et créneaux) lisibles, même périmètre, âge de fin de lecture <= 90 s, navigateur en ligne et pas d'avertissement de lecture. Une lecture partielle ou ancienne suspend les rapprochements. Le canal Realtime et la lecture périodique décrivent la liaison navigateur, non les équipements. Les sources ne constituent pas une transaction commune ; un écart de référence reste une invitation à vérifier.
- Dernière modification : timestamp serveur, pas un heartbeat. Alerte indicative si une session active annoncée en marche n'a pas été modifiée depuis plus de 120 s, ou si sa date est illisible. Pas d'alerte de vieillissement pour une session arrêtée, en pause ou fermée. Les dates futures sont non vérifiables. Les seuils 90/120 s sont opérationnels, non des règles de compétition.
- Sessions multiples : ne pas choisir arbitrairement un état. Divergence de match : au plus une session et exactement un créneau en cours dont les références renseignées diffèrent ; avertissement, jamais correction.
- Files locales : réutilisation du contrôle de la phase 7/8, avec fraîcheur de 15 s du dernier contrôle de cet appareil ; compteur inconnu si une file est illisible, si la portée change ou si le contrôle est trop vieux. Le verdict existant exige un relevé commencé après le dernier point de contrôle clair.
- Journal PSS : lecture seule du format de phase 12, recontrôle toutes les 5 s et sur changements localStorage (autres onglets), focus et réseau. Illisible = inconnu. Un envoi non résolu d'une autre compétition bloque encore la saisie manuelle du compte, mais aucun détail de cette autre compétition n'est affiché. Aucun score, identifiant de match ou secret n'est exposé dans le panneau. L'absence d'entrée de journal concerne uniquement ce navigateur.
- Disponibilité matérielle : non mesurée, faute de télémétrie authentifiée ou de heartbeat d'adaptateur exploitable. Aucun pourcentage, marque de matériel détectée ou état de connexion de plastron inventé.
- Historique de la vue : maximum 30 entrées, en mémoire, datées en heure d'Abidjan. Résume les changements observés (total et aperçu des trois premiers signalements), demandes d'actualisation et prises en charge déclarées par l'opérateur. Un clic ne clôture ni ne corrige un conflit. Historique perdu au changement de périmètre, au rechargement ou à la sortie ; ne constitue ni un audit, ni une preuve de résolution. Les journaux existants sont inchangés.

## Reprise

Ne pas renvoyer un score incertain. Vérifier le tatami et le matériel avec les opérateurs habilités ; préserver la file ; traiter les anomalies dans les modules officiels. Relire le serveur, comparer les données et faire confirmer la reprise. Les liens n'accordent aucun droit supplémentaire : choisir la compétition correspondante dans le module officiel.

## Recette

- Nouveau test autonome : `scripts/tests/competition-supervision.test.mjs` (12 scénarios), intégré au plan existant.
- Recette navigateur synthétique : affichage du panneau aux trois largeurs prévues, interruption réseau, journal PSS corrompu conservé sans écriture, prise en charge déclarée ne clôturant pas le signalement.
- En environnement de recette autorisé : tester plusieurs comptes/compétitions, données masquées par RLS, suspensions, changement d'onglet, conflits sur deux appareils, circuit de secours terrain, vérification sur de vrais équipements avant toute indication de disponibilité.
- Le code ne change ni les protections précédentes ni le protocole v2 encore expérimental. Fusion de la PR uniquement après intégration des phases antérieures et validation complète de la chaîne.

