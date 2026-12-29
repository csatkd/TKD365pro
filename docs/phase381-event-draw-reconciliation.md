# Phase 38.1 — Pointage événementiel et validation des tirages

Base : PR 30, branche security/phase-23-registration-documents, commit
be057417c0a4a966ba5c10a6313399aa82e40d43. Le run 52408328878 a réussi ses trois
jobs (453 tests rapides, 35 contrôles complets). Le registre de départ : 140
objets, 48 références de colonnes, 187 tables RLS, 3216 colonnes, 95 enums.

## Candidats et règles

- Deux colonnes historiques réconciliées avec FK : bracket_approval_requests.bracket_id
  et bout_events.pairing_id ; nullabilité historique de bout_id ; contrainte nouvelle
  imposant exactement une cible. Les trois instructions historiques sont épinglées
  par SHA-256. Pas de réactivation des anciennes policies.
- Arrivée/départ événementiels : contrôle actif fédéral ou ligue propriétaire,
  inscription individuelle approuvée liée au compte de l'athlète, identité et
  horodatage serveur, sessions autorisées, verrou événement/athlète, index unique
  sur présence active, reçus explicites. Les inscriptions invitées sans compte
  et les badges coach/officiel restent bloqués : aucune définition indexée fiable
  d'accreditation_badges ni FK événement-compétition. Pas de reconstruction fictive.
  Une arrivée après un départ est une nouvelle présence; pas de garantie de
  rejeu après départ. Pas de nouvelle file offline événementielle, le pointage
  compétition Phase 38 reste inchangé.
- Tirages Kyorugi : soumission atomique à partir du tableau serveur, comparaison
  exacte avec le JSON brut chargé, verrou, rejet des résultats existants et
  idempotence de la demande. Publication atomique fédérale par un compte distinct,
  blocage si contestation ouverte/retenue ou vote négatif, même date serveur pour
  les deux écritures. Les mutations directes de transition et la suppression d’un tableau soumis sont bloquées. La référence client published_by retirée est remplacée par une preuve structurelle de présence dans le contrôle antérieur.
  Les autres interfaces de vote/approbation restent à qualifier, aucun quorum
  nouveau n'est présumé. L'accès au journal reste verrouillé dans le fixture,
  sa mutation multi-rôles et sa compatibilité historique restent à traiter.
- Le helper journal refuse deux cibles et n'effectue plus de résolution globale
  d'identité par nom lors de l'ajout. Les autres recherches d'athlètes historiques
  restent à examiner.
- Les sondes réelles PostgreSQL testent ligue propriétaire/étrangère, fédération,
  club, athlète, compte inactif, anonyme, échec des droits directs malgré une
  policy historique permissive, doublon, refus de l'inscription en attente,
  demande périmée et publication atomique. Toutes les données sont fictives.

## Délimitation

Exécuter le pipeline GitHub sur le dernier commit et consulter
phase381-reconciliation.json / phase381-contract-ledger.json. Le nombre d'écarts
peut évoluer avec le frontend; aucune équivalence entre structure et accès réel.
Les documents, designs, PWA et cPanel/VPS existants sont conservés. Les nouveaux
SQL sont des candidats, pas des migrations approuvées; ne pas les exécuter sur
une base réelle sans examen des doublons, anciens contrôles et interfaces
d'administration. Les tests réels multi-session, badge, votes/litiges, et
recette humaine isolée restent nécessaires. NO-GO production, PR brouillon.
