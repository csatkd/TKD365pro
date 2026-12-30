# G29 — Application transactionnelle des rectifications de numéros de licence

Candidat exclusivement destiné à la répétition locale synthétique de la PR 37. Ne pas exécuter sur une base métier. Charger après `phase393a-approval-types-candidate.sql`.

## Contrat institutionnel

- Le dossier G28 doit avoir trois approbations distinctes dans l'ordre ligue, instruction fédérale, décision fédérale définitive. L'exécutant fédéral actif doit être habilité pour la fédération et distinct du demandeur, de l'agent de ligue et du réviseur fédéral ; l'autorité finale peut exécuter.
- `phase393a_apply_license_correction(case_id)` est une routine interne SECURITY INVOKER, sans droit d'exécution client, ni exposition service_role. Le moteur revérifie le contexte territorial et l'ancien numéro courant, verrouille l'identité et les habilitations, et échoue si le dossier est incomplet, rejeté, périmé ou en collision.
- Un effet immutable par dossier contient l'UUID permanent, les numéros exacts observés et enregistrés (si différents), le nouveau numéro, l'exécutant et l'heure UTC. Le SHA-256 versionné couvre également le dossier, son empreinte de preuve et les trois décisions. Ce scellement local est une empreinte d'intégrité, pas une signature qualifiée, un horodatage tiers ou une preuve contre un administrateur de base tout-puissant.
- L'effet, la mise à jour limitée du registre G27 (si déjà enregistré), l'identité sportive et l'observation historique G29 sont dans la même transaction. Les métadonnées originelles d'attribution G27 restent inchangées. Les anciennes licences saisonnières, reçus, grades et liens par UUID ne sont pas réécrits. Sans registre G27 préexistant, aucune autorisation de délivrance n'est inventée.
- Les anciens numéros non vides sont réservés à l'échelle du registre, sans distinction casse/espaces de bord. Une correction de présentation seule conserve la même clé active. Une collision historique ambiguë est bloquée plutôt qu'arbitrée automatiquement. Un titulaire déjà enregistré qui conserve son numéro n'est pas réattribué. Les clients ne peuvent pas relire ni modifier directement les registres.
- Le verrou transactionnel commun aux corrections, écritures de numéros et délivrances exige READ COMMITTED. Il privilégie la sûreté sur le débit; mesurer la contention avant ouverture. Les transferts institutionnels restent indépendants ; une modification de contexte invalide l'application du dossier. Les contraintes héritées non modifiées continuent de s'appliquer.
- La vue interne de statut distingue pending, authorized, rejected, applied. Rejouer un dossier appliqué ne crée aucun effet. Une nouvelle demande peut suivre un dossier appliqué ou rejeté. Un dossier autorisé devenu inexécutable reste bloqué, à instruire par un futur circuit institutionnel d'annulation/remplacement, sans effacement de décisions.

## Recette

Le runner `scripts/schema/run-business-rehearsal.mjs` charge le candidat et vérifie les droits fermés, l'application/réexécution, les décisions, les collisions, les anciens numéros, le rollback, la conservation du registre et des licences, le renouvellement et le grade existant. Il teste aussi deux sessions concurrentes et le rejeu concurrent avec une base jetable. Les marqueurs CI attendus sont `PHASE393A_G29_PROBES_PASSED` et `PHASE393A_G29_CONCURRENT_CORRECTIONS_PASSED`. Les rapports ne sont probants qu'après exécution effective du workflow au commit correspondant.

Pas de migration réelle, historique importé, accès Supabase production, fusion, déploiement, nouveau droit client ou interface modifiée. L'API publique, la présentation des alias dans le passeport, les notifications, l'annulation des dossiers bloqués et un scellement externe relèvent d'une intervention ultérieure.
