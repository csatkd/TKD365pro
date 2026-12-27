# TKD365 Pro — Phase 11 : contrat de score et recette RLS

Cette phase est une proposition de code, sans migration ni publication automatique.
La référence est la phase 10 ; identité visuelle et données existantes conservées.
Ne jamais publier de diagnostic d'instance ou de SQL ciblant une instance réelle dans un dépôt public.

## Contrat de saisie

- Les rôles habilités sont un arbitre actif non indépendant ou un super-administrateur actif.
  Le personnel de supervision conserve les droits de planning qui ne modifient pas les scores.
  Un rôle présumé ou un secret matériel ne se substitue pas à la session utilisateur vérifiée.
- PSS : le POST et sa politique de route vérifient l'identité ; le handler utilise le même client
  Supabase que celui autorisé. Un JWT explicite est préféré aux cookies et ne bascule jamais sur
  une autre identité s'il échoue. Une clé PSS est un contrôle de transport supplémentaire
  facultatif ; si fournie elle doit être valide. Une clé seule ne permet pas de modifier les scores.
  Privilégier un adaptateur authentifié par JWT d'un compte de score autorisé, avec la clé facultative
  en x-api-key. Ne jamais fournir un service_role au navigateur ou au matériel.
- Le contrat actif exige les UUID compétition ET combat, le tatami positif, le round explicite,
  les deux scores et les deux pénalités entiers non négatifs. Un combat/round non confirmé est refusé
  avant enregistrement. La mise à jour vérifie également la version de la session lue par le serveur.
  Les champs libres non validés et les clés ne sont pas persistés.
- La saisie manuelle utilise le même endpoint : sélection d'un tatami unique, indication du combat et du
  round effectivement lus, et transmission obligatoire de la version exacte de session lue, vérification de la session de l'opérateur, valeurs strictes, puis envoi.
  Aucun appel direct de mutation dans cet écran et aucune relance automatique lorsque le résultat est incertain.
  La configuration de démonstration ne simule pas une connexion réelle.

## Recette de base

La suite rapide valide les décisions pures et la structure des garde-fous. La suite complète inclut
un cluster PostgreSQL local neuf (>=15, runner Ubuntu uniquement), créé avec un socket Unix privé,
sans listener réseau, sans variables PostgreSQL héritées et sans accès Supabase. Le fichier
`scripts/security/rls-fixture.sql` contient uniquement des rôles et des données fictifs : 13 profils,
anonyme, politiques permissives/restrictives, insertion, modification, suppression, supervision non
scorée, vue security_invoker et retrait ciblé des règles ajoutées. Le cluster est arrêté et supprimé.
Un échec ou une absence de PostgreSQL est une non-validation, jamais un succès implicite.
Ce test vérifie les mécanismes PostgreSQL, pas la conformité du schéma ou des politiques d'une instance.

## Validation humaine obligatoire

1. Vérifier l'autorité du compte et les affectations compétition/tatami/juge, pour l'UI, les RPC,
   l'API directe et les vues. Ne pas extrapoler des tests simulés à l'état d'une instance réelle.
2. Revoir individuellement les vues, les fonctions privilégiées, leurs dépendances, les privilèges
   EXECUTE et leur search_path ; préserver les usages réellement publics et les rapports légitimes.
3. Avant tout changement de politiques, définir la validation des droits, les sauvegardes (base et
   objets Storage), les conditions de retour arrière et les contrôles après intervention. Ne jamais
   appliquer sur base réelle sans l'autorisation explicite du responsable.
4. Contrôler lors d'une recette matérielle Daedo/KPNP le JWT, le périmètre, le round, le changement
   de combat, la latence et le traitement des réponses 409 ou synchronized=false. Les messages
   historiques sans match_id et round_number ou avec seulement une clé doivent être adaptés.
5. L'enregistrement et la propagation restent deux opérations non atomiques. L'optimisme de version
   protège une modification concurrente, mais ne déduplique pas les événements ni ne garantit leur
   ordre d'arrivée à l'intérieur d'un round. Une transaction RPC et des clés d'idempotence restent
   à concevoir et valider. Ne pas réessayer à l'aveugle en cas d'échec de propagation.

Références : [RLS Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security),
[views security_invoker](https://supabase.com/docs/guides/database/views),
[PostgreSQL CREATE POLICY](https://www.postgresql.org/docs/17/sql-createpolicy.html).
