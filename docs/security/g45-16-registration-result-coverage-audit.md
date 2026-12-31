# G45.16.01 — Audit des sources d’inscription et des résultats définitifs

Révision auditée : `d64fee0204ba2d8db2f1dd78b96d3967edcbc0ba`  
Branche : `security/phase-23-registration-documents`  
Périmètre : lecture statique des routes, migrations historiques et fixtures de recette. Aucune connexion Supabase, aucune migration et aucune donnée réelle.

## Décision

**G45.16.01 : audit effectué — implémentation du contrôle de couverture suspendue à la résolution du référentiel Kyorugi.**

Les disciplines Poomsae et Casse disposent d’un lien technique direct par `registration_id`. Le modèle Kyorugi présente plusieurs générations de tables et deux formes de résultats. Un rapprochement par nom, licence ou club ne doit pas être utilisé comme substitut à une clé relationnelle fiable.

## Cartographie observée

| Discipline / flux | Inscriptions observées | Approbation observée | Résultats observés | Clé de rapprochement |
|---|---|---|---|---|
| Kyorugi — workflow API actuel | `athlete_competition_entries` | `admin_approval_status = approved` | `competition_final_results` | Pas de `registration_id` dans le schéma historique de `competition_final_results`; `athlete_id` y référence historiquement `user_profiles`, alors que les autres modèles utilisent `athletes`. |
| Kyorugi — modèle spécialisé | `kyorugi_registrations` | `registration_status = approved` | `kyorugi_final_results` | `registration_id` ; la table de résultats déclare une contrainte unique sur cette clé. |
| Kyorugi — modèle de tirage / classement historique | `competition_athlete_registrations` | `registration_status = approved` | `competition_final_results` | Identifiant athlète et discipline, mais pas de FK directe de résultat vers inscription dans le schéma observé. |
| Poomsae | `poomsae_registrations` | `registration_status = approved` | `poomsae_final_results` | `registration_id`; couvre aussi les inscriptions individuelles, paires et équipes. |
| Casse | `casse_registrations` | `registration_status = approved` | `casse_final_results` | `registration_id`. |

## Preuves de code et de schéma

- La transition de workflow actuelle compte les inscriptions Kyorugi via `athlete_competition_entries.admin_approval_status`, et les inscriptions Poomsae/Casse via leurs tables spécialisées.
- La publication lit `competition_final_results`, `poomsae_final_results` et `casse_final_results`; elle ne lit pas `kyorugi_final_results` dans le bloc de prérequis publié.
- La migration historique de `competition_final_results` déclare `athlete_id` comme référence à `user_profiles(id)` et ne déclare pas `registration_id`.
- Le modèle spécialisé Kyorugi déclare `kyorugi_final_results.registration_id` et une unicité par inscription.
- Les modèles Poomsae et Casse déclarent également `registration_id` dans leurs tables de résultats.
- Poomsae autorise `individual`, `pair` et `team` : une validation par nombre d’athlètes ne serait donc pas équivalente à une validation par inscription.

## Risques empêchant un contrôle fiable immédiat

1. **Double source Kyorugi** : les inscriptions peuvent provenir de modèles différents selon le parcours historique ou courant.
2. **Résultat Kyorugi non relié à l’inscription** : le modèle générique ne permet pas une couverture exacte par identifiant d’inscription.
3. **Identifiants d’athlètes hétérogènes** : `user_profiles.id` et `athletes.id` ne doivent pas être comparés sans jointure explicitement vérifiée.
4. **Poomsae collectif** : une ligne de résultat représente une inscription de paire ou d’équipe, pas nécessairement un athlète unique.
5. **Casse et Poomsae** : le lien par `registration_id` est disponible et doit être préféré à tout rapprochement textuel.
6. **État de publication** : les lignes brouillon, publiées et les éventuelles lignes historiques doivent être traitées explicitement ; une simple présence dans une table ne prouve pas qu’un résultat est définitif.

## Contrat recommandé pour G45.16.02

Le validateur devra recevoir des ensembles normalisés construits côté serveur, sans supposer de schéma supplémentaire :

- `approvedRegistrationKeys` : une clé stable par inscription approuvée et par discipline ;
- `finalResultRegistrationKeys` : une clé stable par inscription couverte par un résultat final ;
- `unlinkedFinalResultCount` : résultats finaux impossibles à rattacher sans ambiguïté ;
- `readErrors` : toute erreur de lecture, qui entraîne un échec fermé.

Règles minimales :

- chaque inscription approuvée doit avoir exactement une couverture finale selon le contrat de discipline ;
- aucun résultat final ne doit être rattaché à une inscription absente, non approuvée ou ambiguë ;
- les doublons de résultat pour une même inscription bloquent la publication ;
- les inscriptions rejetées, en attente ou retirées sont exclues du dénominateur ;
- les erreurs de lecture bloquent publication et archivage ;
- Poomsae paire/équipe est évalué au niveau de `registration_id`, jamais au nombre de personnes ;
- aucun rapprochement sur le seul nom ou le seul nom de club n’est accepté.

## Condition de levée du blocage Kyorugi

Avant d’activer le garde-fou, choisir et documenter un seul flux Kyorugi faisant autorité pour chaque parcours pris en charge, puis prouver une jointure univoque inscription → résultat. Si `competition_final_results` demeure le résultat officiel, il faudra établir un lien fiable vers l’inscription (ou prouver une clé alternative unique et stable à partir du schéma réellement utilisé). Aucune colonne ni migration n’est proposée dans cet audit.

## Prochaine intervention

G45.16.02 : construire le validateur pur et ses tests sur des données synthétiques pour les cas non ambigus (notamment Poomsae/Casse), tout en conservant le contrôle Kyorugi en échec fermé tant que son référentiel n’est pas résolu. Ensuite seulement, intégrer les lectures et le garde-fou avant publication et archivage.

## Restrictions maintenues

PR #37 reste ouverte et non fusionnée. Pas de Supabase production, pas de données réelles, pas de migration exécutée, pas de déploiement, pas de publication. Cet audit est une revue statique du code et des migrations présentes dans le dépôt, pas une attestation de compatibilité runtime.


## G45.16.03 — Intégration initiale du garde-fou avant publication

Commits de l’intervention :

- `b663deb` — intégration du contrôle de couverture à la transition vers `published`.
- `706e242` — test de régression du blocage Kyorugi en l’absence de lien prouvé.

Comportement ajouté :

- Poomsae : comparaison des inscriptions approuvées et des résultats par `registration_id`.
- Casse : même contrôle par `registration_id`.
- Les résultats sans identifiant de registration, les résultats orphelins et les doublons échouent.
- Kyorugi : toute inscription approuvée issue de `athlete_competition_entries` bloque la publication tant que la correspondance avec le résultat officiel générique n’est pas prouvée.
- Les erreurs de lecture des inscriptions Kyorugi sont incluses dans l’échec fermé des prérequis.

Une régression synthétique a été ajoutée pour vérifier qu’une inscription Kyorugi approuvée non rapprochable empêche la publication et ne modifie pas l’état de la compétition.

**État de validation :** workflow GitHub `52982100608` déclenché sur le SHA `706e242a41ace1c1001cc6d61b883a9a12e75596`, en attente de démarrage au dernier contrôle. Les nouveaux changements ne sont donc pas encore qualifiés par CI.

**Limite actuelle :** cette intervention ajoute le contrôle explicite avant publication. Le contrôle symétrique avant archivage, la résolution du modèle Kyorugi et la recette complète restent à finaliser. Pas de migration exécutée ni de modification Supabase.
