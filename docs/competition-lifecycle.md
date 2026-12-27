# Competition lifecycle

The database row in `competition_workflow_states.phase` is the authoritative lifecycle state. The transition API is `POST /api/competition/workflow-transition`, with `competition_id`, `target_phase`, and optional `notes`. Only federation, league, and super-admin roles can request transitions; forcing is limited to federation and super-admin roles, requires a reason, and cannot publish or archive.

| Phase / move | Main screen and responsible role | Data source | Blocking prerequisites | Next phase |
| --- | --- | --- | --- | --- |
| Draft → open | Competition creation, wizard, or federation setup; federation/staff | `competitions`, active `competition_categories`, `competition_workflow_states` | At least one active category | Open enrollment |
| Open → closed | Workflow state panel; federation, league, super-admin | `athlete_competition_entries` for competition enrollment (not `event_registrations`, which belongs to generic events) | At least one competition entry | Staff validation and draws |
| Closed → draws | Staff payment validation, pre-competition Go/No-Go, and draw pages; staff/federation | Competition approvals from `athlete_competition_entries.admin_approval_status`; public-payment review from `competition_public_entries.payment_status`; approved Kyorugi weigh-ins from `weigh_in_status` | No pending/changes-requested approvals, at least two approved entries, no public payments in `pending_verification`, and completed/compliant weigh-in for approved Kyorugi entries when any exist | Generate and publish draws |
| Draws → tatami | Tatami scheduling and workflow state panel; staff/federation | Published bracket tables or generation sessions | At least one published draw | Scheduled matches |
| Tatami → scoring | Tatami scheduling and workflow state panel; staff/federation | Non-cancelled `tatami_match_slots`; `arbiter_availability_slots` with confirmed availability | At least one scheduled slot, every slot has a tatami, and every used tatami has a confirmed referee | Day-of execution and score entry |
| Scoring → results | Day-of execution and judge scoring; active referees for scores, federation/staff for transition | Kyorugi: `kyorugi_matches` and scheduled slots. Poomsae/Casse: `referee_bouts` and `referee_poomsae_scores` / `referee_casse_scores` | At least one recorded bout/slot and every recorded match or bout is completed or cancelled | Director review |
| Results → published | Director approval and results publication gate; director signs, federation/staff initiates formal publication | `competition_final_results`, signed `director_results_approvals`, club-ranking audit in `competition_workflow_audit_log`, workflow state | Every represented discipline/category has a first-place gold result, the club-ranking calculation is recorded, the latest director approval is signed with a signature hash, and the formal transition succeeds | Public results and ranking snapshot |
| Published → archived | Competition archive gate; authorized competition staff | Published final results, federal ranking flag, club-ranking audit, and `competition_archive_snapshots` | Published results and winners exist, every category has a winner, rankings are ready, and the archive snapshot exists; archiving cannot be forced | Immutable archive |

## Day-of data sources

The day-of roster combines shared `athlete_competition_entries` with legacy `kyorugi_registrations`, deduplicated by athlete and category. Attendance is saved in `competition_attendance` and points back to the correct source row. Kyorugi matches are read from `kyorugi_matches`; Poomsae and Casse bouts and their scores come from `referee_bouts` and the discipline-specific score tables. Tatami slots do not carry a discipline key, so the UI identifies one only when its category name maps to exactly one configured discipline.

## Scope boundaries

The competition workflow uses competition-entry records and their approval field; generic `event_registrations` must not satisfy a competition gate. The public-entry payment queue is a separate flow: its pending `competition_public_entries` rows block draw generation in the screen, pre-competition checklist, client guard, and server transition. Payment confirmation, registration submission, weigh-in synchronization, notifications, API club isolation, and QR attendance have separate accepted work and remain governed by those work items. No production schema change or data migration is part of this lifecycle review.

## Failure behavior

Prerequisite read errors block transitions instead of becoming zero counts. Client workflow guards read the formal `phase` and remain locked if the row is absent, unknown, or unreadable. Category edits retain saved rows until replacement writes succeed. Results are presented as official only after the formal publication transition succeeds. A blocked archive transition leaves the competition in `published` and eligible for retry; a failure to synchronize the secondary competition status after a successful archive is reported as a partial synchronization, not as a successful write.

## Centre personnel des anomalies pré-compétition

Accessible dans **Validation Pré-Compétition** (`/staff-precompetition-validation`). Le centre utilise les six contrôles déjà présents sur l'écran : paiements publics, tirages, affectations tatamis, arbitres, pesées Kyorugi approuvées et certificats médicaux. Il ne crée aucun prérequis de transition et ne déclenche ni correction ni démarrage de compétition.

- Sélectionner la compétition, puis lancer la validation. Les dossiers sont classés par lecture impossible, non-conformité bloquante ou avertissement.
- Une requête échouée, un nombre exact absent, une réponse tronquée (plus de lignes que le serveur renvoie), ou un contrôle interrompu reste **non vérifiable** : jamais de zéro déduit ni de résolution automatique. Le GO affiché est indicatif; le workflow serveur demeure l'autorité.
- « Suivre » ajoute le dossier au filtre « Mes anomalies en cours ». Le suivi n'est pas une assignation fédérale, ne modifie aucun statut officiel et ne masque jamais un blocage. Les dates de détection sur cet appareil, de dernière évolution et de dernière observation, ainsi que le tri, facilitent la reprise des dossiers.
- Une nouvelle observation vérifiée et positive lève le dossier. Une lecture impossible ne le clôture pas. Un dossier rouvert reçoit une nouvelle date de détection.
- Les renseignements enregistrés dans le navigateur sont limités aux identifiants des contrôles, états, dates, et marque personnelle; aucune pièce justificative, donnée médicale ou description des erreurs n'y est copiée. Clé isolée par compte et compétition, sans écriture Supabase. Le stockage illisible est conservé et bloqué en écriture. Une observation ancienne est explicitement datée; lancer un nouveau contrôle avant toute décision.
- Les liens ouvrent les modules existants; sélectionner la même compétition dans chaque module selon les droits de l'utilisateur.

### Vérification avant publication

```sh
pnpm --filter @workspace/scripts run test:precompetition-anomalies
```

Les tests sont exécutés avec des données fictives en mémoire : ils ne modifient pas la base de production. Vérifier également le build et, sans créer ni modifier de données officielles, le rendu du centre avec un compte autorisé, la sélection de compétition, la revérification, les filtres, les liens, le changement de compte et le mode de lecture indisponible. Ne pas effacer le stockage personnel d'un appareil de compétition. Après validation de la publication par le responsable, les corrections de données continuent d'emprunter les parcours officiels.
