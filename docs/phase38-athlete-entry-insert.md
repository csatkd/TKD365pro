# Phase 38 — Sécurisation des INSERT d'inscriptions athlètes

## Environnement et limites
- Projet audité en lecture seule : Supabase TKD365 (`qywzetccwmneankasxgs`).
- Table : `public.athlete_competition_entries`.
- Branche empilée sur `security/phase37-athlete-entry-ownership-20261229`.
- Migration préparée dans GitHub uniquement ; non exécutée sur TKD365.
- Aucun merge ni déploiement.

## Constat confirmé sur TKD365
La policy INSERT en place était :
`is_staff_user() OR ap_can_read_athlete(athlete_id)`.

Le helper `is_staff_user()` inclut `is_admin=true`, même sans rôle Federation/Ligue ni Super-admin. Le helper `ap_can_read_athlete` inclut aussi ce raccourci staff et les relations athlète/propriétaire, club et coach.

La policy ne vérifiait pas `submitted_by_user_id = auth.uid()`. Aucun trigger INSERT ne protégeait les champs sensibles. Les valeurs par défaut de la table ne suffisent pas, car un client peut fournir explicitement les colonnes à l'insertion.

Le formulaire `athlete-registration` envoyait directement des valeurs de workflow, validation et paiement, ainsi que l'identité du déposant issue du navigateur.

## Risques
Un client non staff pouvait tenter de créer une ligne en falsifiant notamment :
- `submitted_by_user_id` et `submitted_by_role` ;
- `entry_status` et `admin_approval_status` ;
- `payment_status`, `fee_amount`, `entry_fee`, `fee_confirmed` ;
- les validations de certificat/licence/ceinture ;
- les informations de revue, résultats et pesée.

Le rôle `is_admin=true` seul pouvait aussi emprunter le chemin staff de l'ancienne policy.

## Correction proposée dans cette branche
1. Ajoute un trigger `BEFORE INSERT` en `SECURITY DEFINER`, `search_path=''`, qui vérifie l'identité Auth, exige un profil existant et actif, et refuse les rôles inconnus.
2. L'identité du déposant, son rôle et les horodatages sont imposés par la base, jamais par le navigateur.
3. Pour les non-staff, le trigger force l'inscription à l'état pending, les montants à zéro, le paiement à unpaid, les validations à false/pending, et neutralise les champs de revue, résultat et pesée.
4. Les profils actifs Federation/Ligue/Super-admin conservent le flux staff ; `is_admin=true` seul ne suffit pas.
5. Le privilège INSERT est retiré à `anon`. La policy INSERT autorise le staff via `private.is_competition_entry_staff()`, ou un propriétaire/club/coach non-staff autorisé par `ap_can_read_athlete`, avec identité et états pending imposés.
6. L'interface n'envoie plus les champs workflow/finance/validation pour les insertions non-staff ; les protections serveur restent l'autorité.

## Tests
- Fixture PostgreSQL jetable ajoutée au runner global.
- Couvre déposant falsifié, rôle falsifié, statut approuvé, montant et paiement falsifiés, validation, revue, résultat et pesée.
- Vérifie les chemins club, coach, athlète propriétaire, Federation, Ligue et Super-admin.
- Vérifie le refus d'un autre club, d'un profil admin seul (y compris rôle athlete avec `is_admin=true`), d'un profil suspendu, d'un rôle inconnu, d'une identité sans profil et d'une session anonyme.

## Points à vérifier en CI et revue
- Fixture Phase 38 doit passer dans le cluster PostgreSQL isolé.
- Vérifier TypeScript/build/recette navigateur.
- Vérifier que les types SQL de TKD365 correspondent toujours au trigger (inventaire live effectué en lecture seule).
- Le helper Phase 37 `private.is_competition_entry_staff()` est une dépendance ; cette PR reste empilée sur Phase 37.
- Les ACL table-level trop larges observées sur TKD365 restent suivies dans les phases ACL précédentes ; cette PR ne prétend pas les corriger.

## État
- [x] Audit INSERT live en lecture seule.
- [x] Migration proposée.
- [x] Fixture synthétique ajoutée au runner.
- [x] Formulaire non-staff aligné.
- [x] Fixture Phase 38 validée en CI (run initial ; revalidation après durcissement en cours).
- [x] CI complète verte (run initial ; revalidation après durcissement en cours).
- [ ] Revue humaine.
- [ ] Migration non appliquée à TKD365.
