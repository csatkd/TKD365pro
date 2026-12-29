# Phase 40A — RLS des pesées Kyorugi

## Portée et garde-fous
- Projet observé en lecture seule : TKD365 (`qywzetccwmneankasxgs`).
- Table ciblée : `public.athlete_weigh_ins`.
- Cette PR prépare une migration ; elle ne l'applique pas à TKD365.
- Aucun merge ni déploiement.

## Constat live
- Une policy unique `auth_all_weigh_ins` est présente : `FOR ALL TO authenticated USING (true) WITH CHECK (true)`.
- La page `artifacts/tkd365pro/src/app/weigh-in/page.tsx` utilise `useStaffGuard()`, dont les rôles autorisés sont Federation, Ligue, Maître et Super-admin.
- Le guard navigateur n'est pas une barrière de sécurité SQL.
- La table possède trois triggers métier : affectation automatique de bracket, synchronisation vers les inscriptions et mise à jour de `updated_at`. La migration ne les modifie pas.

## Correction proposée
- Créer le schéma `private` s'il est absent, retirer son accès à PUBLIC et anon, et accorder uniquement USAGE à authenticated (aucun droit CREATE).
- Ajouter `private.is_weigh_in_staff()`, SECURITY DEFINER, STABLE, `SET search_path = ''`, avec références entièrement qualifiées.
- Autoriser uniquement un profil existant et actif dont le rôle est `federation`, `ligue`, `maitre`, ou dont `is_super_admin` est vrai.
- Ne pas accorder de privilège au simple drapeau `is_admin`.
- Ajouter une policy `AS RESTRICTIVE FOR ALL TO authenticated`. Elle contraint la policy permissive existante sans la supprimer, et couvre SELECT, INSERT, UPDATE et DELETE.
- Révoquer EXECUTE de PUBLIC et anon ; accorder EXECUTE à authenticated.

## Tests
Deux niveaux de tests sont exécutés dans le cluster PostgreSQL jetable :\n- La fixture comportementale couvre 14 identités authentifiées (Fédération, Ligue, Maître, Super-admin, simple admin, club, coach, athlète, profils suspendu/inactif/en attente, rôle inconnu, profil absent et identité vide) et les quatre opérations, plus anon.\n- La fixture d’intégration applique le fichier de migration réel dans des schémas `public` et `auth` simulés, vérifie la policy installée, les droits du schéma `private` et l’EXECUTE de la fonction, puis rejoue la matrice CRUD des 14 identités et anon. Elle n’utilise aucune connexion Supabase.

## Limites à vérifier avant approbation
- Les tests sont isolés et ne prouvent pas encore les parcours sur la base réelle.
- La policy staff-only suppose que la page de pesée doit rester réservée exactement aux rôles du guard. Confirmer les usages éventuels hors de cette page avant application.
- La migration reste à examiner et à exécuter uniquement après autorisation explicite.

## État
- [x] Audit live read-only.
- [x] Migration proposée.
- [x] Fixture PostgreSQL synthétique.
- [x] Intégration au runner global ; CI à relancer sur le commit contenant l’exécution réelle de la migration.
- [ ] Revue humaine.
- [ ] Application sur TKD365 non autorisée / non effectuée.
