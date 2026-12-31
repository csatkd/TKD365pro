# Cycle de vie des compétitions — verrouillage de la publication

## Chaîne fonctionnelle

1. **Brouillon** — création de la compétition, discipline(s), dates, lieu, organisateur, catégories et règlement.
2. **Inscriptions ouvertes** — dépôt des candidatures par les clubs/athlètes, pièces et paiements requis.
3. **Inscriptions clôturées** — fin des dépôts; contrôle des dossiers et approbations.
4. **Tirages** — génération et publication des tableaux; en Kyorugi, les pesées des inscrits approuvés doivent être validées.
5. **Planification tatamis** — affectation des combats/passages et des arbitres/juges requis.
6. **Saisie des scores** — pointage, arbitrage et enregistrement des scores selon la discipline.
7. **Validation des résultats** — contrôle de clôture des rencontres, agrégats et classements par catégorie.
8. **Résultats publiés** — publication officielle après validation et signature requise.
9. **Archivage** — snapshot d'archive, classement fédéral et classement des clubs vérifiés.

## Invariants de sécurité et de gestion

- Les transitions sont séquentielles; les prérequis serveur font foi et échouent en mode fermé en cas d'erreur de lecture.
- Les contrôles sont spécifiques à la discipline : Kyorugi (pesée, combats), Poomsae (passages, panels de juges, agrégats) et Casse (trois tentatives, 3 à 5 juges, meilleur essai).
- Une publication ne peut pas être forcée.
- **Une publication officielle est terminale dans le cycle courant** : le workflow ne peut plus revenir à « résultats » ni à une phase antérieure. Une correction post-publication doit être traitée par une procédure de révision dédiée, tracée et autorisée; elle ne doit pas réouvrir silencieusement le cycle initial.
- L'archivage n'est autorisé qu'après publication et vérification des snapshots et classements.
- Les transitions sont journalisées; en cas d'échec d'audit, le système tente de restaurer l'état précédent et signale explicitement toute récupération manuelle requise.
- Les opérations restent soumises aux permissions serveur et à l'isolation des compétitions.

## Portée de cette intervention

Cette intervention renforce le verrou de fin de cycle après publication. Elle ne constitue ni une validation de production, ni une migration, ni une recette d'hébergement cPanel/VPS. Les validations doivent être effectuées sur les environnements CI isolés et données synthétiques.
