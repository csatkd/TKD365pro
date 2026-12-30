# Phase 40A — RLS des pesées Kyorugi

## Portée et garde-fous
- Projet observé en lecture seule : TKD365 (\`qywzetccwmneankasxgs\`).
- Table ciblée : \`public.athlete_weigh_ins\`, avec synchronisation liée vers \`public.athlete_competition_entries\`.
- Cette PR prépare une migration ; elle ne l'applique pas à TKD365.
- Aucun merge ni déploiement.

## Constat
- La policy initiale \`auth_all_weigh_ins\` autorise toutes les opérations aux utilisateurs authentifiés.
- La page \`/weigh-in\` réserve l'interface à Fédération, Ligue, Maître et Super-admin ; le guard navigateur ne remplace pas la RLS.
- Le helper Phase 37 n'accorde pas au rôle Maître les droits généraux de gestion des inscriptions.
- Le trigger live \`fn_sync_weigh_in_to_registration()\` met à jour les champs de pesée, et pour les pesées échouées/absentes certains champs de statut de traitement. Il interceptait auparavant toutes les erreurs, ce qui pouvait laisser la pesée enregistrée sans synchronisation effective.
- Le client effectuait en plus un UPDATE direct de \`weight_category\` sur \`athlete_competition_entries\`, qui échouait pour Maître.

## Correction proposée
- La policy restrictive de pesée continue d'autoriser uniquement les profils actifs Fédération, Ligue, Maître et Super-admin. \`is_admin=true\` seul ne suffit pas.
- Le helper de gestion générale des inscriptions Phase 37 reste inchangé : Maître n'obtient aucun droit global supplémentaire.
- Le guard Phase 37 accepte une exception extrêmement bornée pour Maître actif : uniquement un UPDATE imbriqué à la profondeur de trigger attendue (2), et seulement si les seules colonnes modifiées sont celles issues de la pesée : \`weigh_in_*\`, catégorie de poids et champs de statut/rejet dérivés de la pesée.
- Un UPDATE direct via l'API s'exécute à la profondeur 1 et reste refusé, y compris pour les champs de pesée.
- Le trigger de synchronisation met maintenant aussi à jour \`weight_category\` depuis le bracket assigné. Le client ne fait plus d'UPDATE secondaire sur \`athlete_competition_entries\`.
- Les erreurs de synchronisation ne sont plus absorbées : l'enregistrement de pesée et sa synchronisation doivent réussir ou échouer ensemble dans la même transaction.
- Le schéma \`private\` reste non exposé ; le helper de pesée n'est exécutable ni par PUBLIC ni par anon. La fonction trigger de synchronisation n'est pas une RPC accessible aux rôles API.

## Tests isolés
- Matrice de 14 identités authentifiées + anon : SELECT/INSERT/UPDATE/DELETE sur les pesées.
- Application du fichier de migration réel dans un cluster PostgreSQL jetable.
- Insertion réelle d'une pesée par Maître et vérification du déclenchement imbriqué du trigger vers l'inscription, y compris la catégorie de poids.
- Vérification qu'un UPDATE direct de Maître sur les champs de pesée, les paiements, ou un mélange des deux est rejeté.
- Aucun test ne se connecte à Supabase TKD365 ; les données et schémas sont synthétiques.

## Limites et garde-fous
- La profondeur de trigger est utilisée uniquement comme preuve d'un appel imbriqué ; la comparaison JSONB garantit qu'aucune colonne hors liste ne change pendant cette exception.
- Les triggers live d'affectation de bracket et de mise à jour \`updated_at\` ne sont pas supprimés.
- La migration reste à examiner et à exécuter uniquement après autorisation explicite.

## État
- [x] Audit live read-only.
- [x] Migration RLS et exception de synchronisation strictement bornée.
- [x] Client débarrassé de l'UPDATE direct secondaire.
- [x] Fixture PostgreSQL appliquant la migration réelle et testant le chemin imbriqué Maître.
- [ ] CI complète après ces changements.
- [ ] Revue humaine.
- [ ] Application sur TKD365 non autorisée / non effectuée.
