# Phase 38.7 — Réconciliation fédérale à double validation

## Point de départ et restrictions
Phase 38.6 : trois tâches GitHub Actions réussies (workflow 52484695321), 203/203 tables RLS, 3 426 colonnes, 95 enums, 127 objets et 45 références de colonnes résiduels, aucun P0 statique. Schéma reconstruit depuis GitHub uniquement. Aucun accès à une base réelle, migration, fusion ou déploiement. Aucune modification des options offline-first/cPanel/VPS.

## Deux opérations distinctes
- **Certifier (adopt)** : la compétition doit être publiée/archivée et signée, sans recours bloquant. Le multiensemble des résultats/inscriptions individuels et des sources spécialisées doit concorder exactement avec chaque entrée historique (profil, ID source, discipline, catégorie, rang, médaille, barème, coefficient, points). L'agrégat existant doit être exact. Alors deux responsables fédéraux distincts et actifs peuvent créer un reçu et rétablir le drapeau à partir de ce reçu, sans réécrire l'historique, les points ou le podium.
- **Réparer (repair)** : un agrégat incorrect peut être recalculé seulement à partir d'un historique intégralement certifié, avec empreinte des sources et contrôle de publication et de l'identité sur chaque compétition. Aucun agrégat orphelin n'est effacé. Le journal historique et les reçus existants sont conservés.
- Diagnostic privé et borné aux codes d'écart et nombres de lignes, sans exposition des licences ou données nominatives supplémentaires. Empreinte SHA-256 de l'état, identifiant de demande, verrou transactionnel partagé avec Phase 38.6, mutation du reçu/agrégat et audit atomiques, replay du même identifiant sans doublon. Autorité et portée vérifiées au serveur. Toute modification concurrente rend le diagnostic obsolète.
- Interface dans la porte de publication existante : diagnostic, proposition, transmission de l'identifiant et empreinte, validation par le second responsable. Les actions de classement restent en ligne, non mises en file offline; aucune donnée sensible n'est persistée localement par le nouveau composant. L'identité visuelle existante est conservée.

## Vérifications
- Local : 475 tests rapides, 31 tests API/handlers, contrôles TypeScript API et web réussis avant dernier contrôle GitHub. La CI rejoue la reconstruction PostgreSQL (cluster local jetable), dont historique divergent, adoption sans réécriture, refus de l'auto-validation, empreinte périmée, rejeu, réparation de projection, rôles interdits, protection de l'historique scellé et contention du verrou avec deux connexions distinctes.
- Les tests ne justifient pas une conformité de production. Des traces historiques de rang avant/après ne sont pas recalculées ni attestées rétroactivement; la comparaison porte sur les contributions et la projection actuelle. Les historiques sans ID source/profil ou avec agrégat incompatible restent bloqués, comme les équipes/paires et résultats spécialisés non rapprochés.
- La correction d'un podium après publication, la réattribution de médailles/points suite à un recours tardif et la contre-écriture sportive n'ont PAS été autorisées par cette phase; elles nécessitent un circuit de décision opposable distinct. Le contrôle concurrent à deux connexions porte sur le verrou, non sur un scénario complet de deux validations simultanées.

## Suite
Phase 38.8 : circuit fédéral de recours après publication et rectification sportive non destructive, rapprochement collectif (équipes/paires) avec preuve des membres, puis recette concurrente complète, schéma résiduel et pilote isolé cPanel/VPS.
