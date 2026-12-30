# G45.06 — Atomicité transactionnelle et sérialisation financière

## Objet

Vérifier que les opérations financières et leurs traces d'audit restent cohérentes en cas d'annulation transactionnelle, et que les écritures concurrentes d'un même club disposent d'un mécanisme de sérialisation commun.

## Contrôles ajoutés

- Le scénario PostgreSQL réalise une écriture financière valide dans un bloc transactionnel imbriqué, puis provoque volontairement une exception après le retour de la fonction.
- Après le rollback du sous-bloc, il vérifie simultanément l'absence de la transaction et l'absence de sa ligne de journal d'audit, ainsi que l'égalité des compteurs avant/après.
- La régression Node vérifie que les fonctions de réservation, contre-écriture, archivage budgétaire et clôture prennent toutes le verrou transactionnel advisory du club.
- La régression vérifie la présence des triggers d'audit après écriture et du trigger d'immutabilité du journal.

## Portée et limites

Le verrou advisory transactionnel par club sérialise les chemins d'écriture couverts par ces fonctions ; les clés d'opération et contraintes uniques complètent la protection contre les répétitions. Le test de rollback prouve l'atomicité dans une transaction PostgreSQL jetable.

Cette intervention ne constitue pas un test de charge multi-session ni une mesure de contention sous concurrence réelle. Un banc multi-connexions dédié reste requis avant toute qualification de capacité. Les scénarios utilisent uniquement des identités et données synthétiques.

Aucun accès à Supabase de production, aucune migration réelle, publication ou déploiement. Aucun résultat ne vaut attestation indépendante, preuve WORM ou validation institutionnelle.

## Critère de qualification

La recette PostgreSQL doit confirmer que la transaction et son journal sont annulés ensemble ; les tests Node doivent confirmer le verrou commun et les triggers. La qualification ne sera déclarée qu'après succès de la CI complète sur le commit exact.
