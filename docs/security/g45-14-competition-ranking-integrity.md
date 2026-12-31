# G45.14 — Intégrité des résultats et classements avant publication

## Objectif

Renforcer le verrou serveur de passage vers `published` en contrôlant la cohérence des rangs et médailles du registre standard `competition_final_results`. La validation Poomsae et Casse déjà présente reste inchangée et complémentaire.

## Règles contrôlées

- Chaque résultat doit avoir une discipline et une catégorie non vides.
- Le rang doit être un entier strictement positif.
- Rang 1 = médaille d'or, avec un seul vainqueur par discipline/catégorie.
- Rang 2 = médaille d'argent, au plus une par discipline/catégorie.
- Rang 3 = médaille de bronze ; deux bronzes sont autorisés pour tenir compte des tableaux Taekwondo.
- Les rangs supérieurs à 3 ne portent pas de médaille.
- Toute incohérence bloque la transition serveur vers la publication, y compris si un client tente de contourner l'interface.

## Périmètre

- Contrôle pur sans accès réseau dans `lifecycle-guards.ts`.
- Appel au contrôle dans la garde serveur `targetPhase === 'published'`.
- Tests synthétiques : classement cohérent, double vainqueur, médaille incompatible, rang invalide et jeu vide.
- Les validations Poomsae/Casse, les contrôles de résultats par catégorie et le verrou post-publication demeurent actifs.

## Restrictions et validation

Aucune migration, donnée réelle, clé de production, connexion Supabase de production, publication ni déploiement. La qualification repose sur les tests automatisés CI de la branche et sur des données synthétiques. La PR #37 doit rester ouverte et non fusionnée.
