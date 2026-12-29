# A05.02.03-E06.03.05-G36 — Centre national de continuité documentaire

## Périmètre et limites d'autorisation

Candidat de recette hors production, dans la continuité de G32–G35. Le portail national /verify-documents, /verify-license, /verify-institutional reste **public, gratuit, sans compte ni authentification obligatoire**. Pas de changement du contrat public, de la logique offline-first existante, des options cPanel/VPS ou de l'identité graphique. L'administration est en ligne uniquement (la décision sur un incident ne doit pas être mise en file hors ligne).

Aucun accès Supabase de production, migration réelle, fusion, déploiement, envoi d'alerte, ordonnanceur ou émission de jeton n'est demandé par ce candidat. Les rôles NOLOGIN ne reçoivent aucune appartenance automatique ; le provisionnement éventuel reste soumis à une autorisation distincte.

## Gouvernance et preuves

- Cinq registres RLS, sans accès direct par les rôles applicatifs et protégés contre UPDATE/DELETE : inventaires, exercices, observations, incidents, événements d'incidents.
- Séparation des rôles tkd365_g36_monitor (sonde et observation), tkd365_g36_recovery (inventaire et déclaration d'exercice), administrateur institutionnel actif (tableau de bord, décision). Aucun accès au portail public n'est conditionné par G36. Les rôles de G33–G35 ne reçoivent pas ces pouvoirs.
- Inventaire UTC fermé de 1 à 24 heures, au plus 200 empreintes de paquets G34 ; inclut preuves révoquées et nombre d'heures de reçus sans ancre éligible. Texte exact et SHA-256 indépendant. Rejeu du même identifiant avec mêmes paramètres uniquement.
- Rapport immuable lié à l'inventaire, au SHA-256 du manifeste de sauvegarde, au registre G34 courant et à la politique cryptographique. Comptes cohérents et révocation non assimilable à un rétablissement. Le rôle de restauration est une frontière de confiance : la base ne reproduit pas OpenSSL ni ne prouve seule la présence physique des octets. Conserver les pins externes et contrôler l'attestation de l'opérateur séparément.
- Historique des observations et des décisions chaîné par SHA-256. Une empreinte n'est pas à elle seule une signature qualifiée, un horodatage tiers ou une protection contre un administrateur de base privilégié. La preuve G34 des archives elles-mêmes est vérifiée cryptographiquement. Ancrage externe du registre G36 et stockage WORM à qualifier.
- Détection -> prise en charge -> proposition de résolution -> approbation par un **autre** administrateur actif. Signal actif ou observation non fraîche (5 minutes maximum) interdit la clôture ; récidive avant approbation ramène à la prise en charge. Journal de décision append-only. Les alertes de contrôle échantillonné des archives et de la file restent verrouillées même si le défaut sort de l'échantillon : réconciliation spécialisée et preuve de correction à prévoir dans G37. Ne jamais écraser ni effacer une preuve pour faire disparaître une alerte.

## Supervision (seuils candidats, à qualifier)

| Signal | Déclenchement |
| --- | --- |
| public_probe | sonde anonyme non responsive (y compris non testée) |
| public_saturation | 3 minutes ou plus à 180 admissions dans l'heure |
| archive_backlog | heures de reçus non couvertes par une ancre éligible, 7 jours glissants, délai de 2 heures après heure fermée |
| blocked_jobs / expired_leases | au moins un traitement bloqué ou un bail expiré |
| quarantined_packages | au moins une ancre non éligible |
| integrity_mirror | séquence, empreintes et liens du miroir G34 |
| integrity_archive / integrity_queue | 2 archives G33 et 500 événements G35 les plus récents (contrôle borné, pas audit exhaustif) |
| exercise_stale | pas d'exercice qualifié récent, à la tête courante, ou exercice ultérieur non qualifié |

Observation idempotente par minute. Une sonde envoie uniquement une référence UUID aléatoire et une empreinte nulle synthétique à l'API publique, sans cookies ni jeton ; elle vérifie la réponse neutre attendue, pas la validité de documents réels. Le tableau de bord privé ne révèle pas de PII ni de contenu d'archive. Un succès sonde ne démontre pas disponibilité complète. Les requêtes agrégées (historique G34/G35, reçus jusqu'à 7 jours) nécessitent recette de charge. Le calcul d'empreinte du miroir ne vérifie pas des signatures G34 ; la restauration les vérifie.

L'opérateur pourra programmer une fréquence candidate de 3 minutes, avec surveillance indépendante de la disparition des battements, après validation institutionnelle. Sortie JSON minimale (type d'alerte, observation, empreinte) intégrable à un dispositif d'alerte. Aucun canal externe ni cron activé. Si base ou sonde indisponible, signaler l'échec par le superviseur indépendant, ne pas déduire que le portail est sain.

## Exercice de sauvegarde et restauration isolée

Les chemins ci-dessous sont des exemples pour un bac à sable avec des dossiers locaux privés sous contrôle exclusif de l'opérateur. Pas de clés privées ni de données de titulaire. Toutes les empreintes de référence doivent provenir d'un canal distinct de la sauvegarde ; une empreinte lue dans le même dossier n'est pas une preuve de référence. Les dossiers source et destination doivent être séparés et protégés contre les écritures concurrentes. Une copie locale n'est pas une copie hors site qualifiée.

    node scripts/release/g36-recovery.mjs backup inventory.json INVENTORY_SHA policy.json POLICY_SHA ledger.json LEDGER_HEAD primary secondary backup-new
    node scripts/release/g36-recovery.mjs restore backup-new BACKUP_SHA INVENTORY_SHA current-policy.json CURRENT_POLICY_SHA current-ledger.json CURRENT_LEDGER_HEAD restore-new RUN_UUID

- Le manifeste est écrit en dernier ; sauvegarde partielle sans manifeste : non qualifiée. Pour chaque paquet d'archive, vérification de l'empreinte ancrée ; pour les paquets éligibles, vérification cryptographique G34 (signature, TSA RFC3161, politique, registre, dates) et correspondance exacte avec l'inventaire. Repli sur seconde copie si la première est absente ou altérée. Conservation à part des octets révoqués sans leur attribuer de validité.
- Restauration sans écrasement vers un nouveau dossier isolé ; validation du manifeste, politique et registre d'origine, de la tête actuelle indépendante et de la continuité du registre (pas de retour arbitraire à une ancienne tête). Vérification sous politique et révocation actuelles, séparation verified/ et quarantine/, rapports de défaut sans données personnelles. En cas d'erreur de métadonnées aucun rapport de réussite n'est produit. Préserver le dossier incomplet pour enquête. Les fichiers sont ouverts sans suivi de lien final, bornés et écrits exclusivement puis synchronisés.
- Qualification candidate uniquement pour un inventaire de 24 h non vide, sans heure manquante ni paquet en échec/quarantaine, durée de l'exercice ≤ 120 s. Jusqu'à 200 paquets de 20 MiB ; l'échelle et le coût de vérification G34 doivent être mesurés. Ce seuil n'est **pas** un RTO/RPO contractuel, ni une restauration de base complète. Aucun failover réel, stockage physique WORM, rétention légale, site de secours, SLA haute disponibilité ou qualification d'autorité d'horodatage de production n'est démontré.

## Exécution candidate de supervision

Après provisionnement explicitement autorisé dans un environnement isolé, le point d'entrée est node scripts/release/g36-monitor.mjs tick. Il refuse de s'exécuter sans TKD365_G36_ENABLED=true, origine HTTPS racine, clé publique anonyme et JWT dédié à tkd365_g36_monitor non expiré. TKD365_G36_PUBLIC_ORIGIN doit être approuvée ; absence => non testée, pas de requête publique. Validation locale de rôle non équivalente à vérification JWT ; serveur doit valider signature, audience et droits. Aucune clé de service, redirection, relance automatique ou journal technique sensible. Ne jamais verser de jeton dans Git.

## Recette et décision de publication

Les scénarios autonomes incluent inventaire falsifié, refus du rôle privilégié, contrat de sonde anonyme, limitation et panne, vraie chaîne RFC3161 de laboratoire, récupération depuis la seconde réplique, paquet altéré, absence d'écrasement et révocation postérieure. Au 29 décembre 2026 : 53 tests ciblés phases 39–39.3a G31–G36 et 2 contrôles du plan de qualité réussis localement. Les sondes SQL structurelles sont intégrées à la reconstruction jetable avec RLS et vérification de rollback mais **non exécutées localement** (PostgreSQL indisponible). TypeScript intégral, build, navigateur, recette de charge et CI non confirmés au moment du commit.

Prochaine intervention recommandée G37 : qualification complète de la recette jetable, ancrage indépendant des preuves G36, résolution institutionnelle des alertes d'intégrité verrouillées, exercice de reprise après sinistre multi-sites, validation des objectifs RPO/RTO et de la conservation WORM, avec décision de mise en service séparée. Toujours maintenir l'accès public gratuit sans authentification.
