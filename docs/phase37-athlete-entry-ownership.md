# Phase 37 — Propriété des inscriptions aux compétitions

## Environnement et limites
- Projet inspecté en lecture seule : Supabase TKD365 (`qywzetccwmneankasxgs`).
- Table : `public.athlete_competition_entries`.
- Branche préparée depuis Phase 36 ; migration non exécutée sur TKD365.
- Aucun merge ni déploiement.

## Décision métier confirmée
- Un club/coach peut modifier et supprimer uniquement ses propres inscriptions tant que `entry_status='pending'` et `admin_approval_status='pending'`.
- Les champs de workflow, validation, paiement, vérification, résultats et pesée sont réservés aux profils actifs Federation, Ligue ou Super-admin.
- `is_admin=true` seul ne donne aucun privilège transversal.
- Un compte suspendu n'est pas staff.
- Les inscriptions anciennes sans `submitted_by_user_id` ne sont pas modifiables par un propriétaire via cette règle ; elles nécessitent une attribution propriétaire contrôlée avant toute ouverture de droit.

## Constat TKD365 (lecture seule)
Politiques actuellement observées :
- SELECT : `is_staff_user() OR ap_can_read_athlete(athlete_id)`.
- INSERT : `is_staff_user() OR ap_can_read_athlete(athlete_id)`.
- UPDATE : `is_staff_user() OR ap_can_read_athlete(athlete_id)`.
- DELETE : `is_staff_user() OR ap_can_read_athlete(athlete_id)`.

Le défaut est que le helper de lecture d'un athlète est réutilisé comme autorisation de mutation. Cela permet à des comptes associés à l'athlète de modifier ou supprimer la ligne, y compris des données de workflow et de pesée.

## Correction préparée
La migration :
1. Crée `private.is_competition_entry_staff()`, helper SECURITY DEFINER, `search_path=''`, vérifiant l'utilisateur courant, `is_active=true`, et le rôle Federation/Ligue ou le drapeau Super-admin.
2. Remplace la policy UPDATE : staff actif, ou déposant identifié par `submitted_by_user_id=auth.uid()` avec inscription toujours en attente.
3. Ajoute explicitement le déposant à la policy SELECT afin qu'il puisse consulter sa propre ligne, condition nécessaire à la visibilité des UPDATE.
4. Remplace la policy DELETE avec la même séparation staff/propriétaire-en-attente.
5. Ajoute un trigger serveur qui refuse aux non-staff les changements de colonnes sensibles même si un appel direct API contourne les contrôles de l'interface. Les champs concernés couvrent statut et revue, paiement et montants, vérifications licence/ceinture/certificat, résultats et pesée.
6. La policy INSERT reste inchangée dans cette phase.

## Limites et vérifications à faire avant approbation
- Vérifier la compatibilité de la liste de colonnes du trigger avec le schéma TKD365 avant exécution ; cette liste a été construite à partir de l'inventaire `information_schema.columns`.
- Le formulaire historique `athlete-registration` envoie certains champs sensibles pendant les mises à jour. Le trigger autorise les valeurs inchangées, mais refusera une modification effective de ces champs par un club/coach. L'interface doit masquer les actions de validation aux non-staff et ne pas laisser l'utilisateur croire qu'une action sensible a réussi.
- Vérifier la population et la fiabilité de `submitted_by_user_id` sur les anciennes lignes avant de prévoir une migration de données. Aucun backfill automatique n'est proposé.
- Le droit DELETE du staff est conservé ; les propriétaires peuvent supprimer seulement les lignes encore en attente.
- Les politiques SELECT et INSERT demeurent hors périmètre et doivent être auditées séparément, notamment l'INSERT basé sur `ap_can_read_athlete`.

## Tests
- Fixture PostgreSQL jetable : propriétaire propre, autre propriétaire, Federation, Ligue, Super-admin, admin seul, compte suspendu.
- Vérifie édition des champs ordinaires par le propriétaire en attente, refus des modifications paiement/workflow par non-staff, refus des modifications cross-owner, et suppression propriétaire en attente ou staff seulement.
- Cette fixture ne remplace pas une recette de préproduction avec de vrais profils et relations.

## État
- [x] Décision métier confirmée.
- [x] Policies UPDATE/DELETE inspectées sur TKD365 en lecture seule.
- [x] Migration préparée sur branche de travail.
- [ ] Fixture exécutée dans CI.
- [ ] Revue des écrans et garde UI.
- [ ] CI complète verte.
- [ ] Revue humaine.
- [ ] Migration non appliquée à TKD365.
