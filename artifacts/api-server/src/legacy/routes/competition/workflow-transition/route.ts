// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { runWorkflowEffect } from '../../../workflowEffects';
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { allPrerequisiteChecksPassed, evaluateCategoryWinners, validateStandardFinalResultRankings, validateClubRankingSnapshot, validateRegistrationResultCoverage, validateOptionalRegistrationResultCoverage } from './lifecycle-guards';
import { restoreUnauditedWorkflowTransition } from './audit-recovery';
import { PHASE_ORDER, PHASE_CONFIG } from '../../../competitionStateMachine';
import type { CompetitionPhase } from '../../../competitionStateMachine';
import { hasOnlyKeys, isBoundedString, isPlainObject, isUuid } from '../../../strict-input';

/**
 * POST /api/competition/workflow-transition
 *
 * Effectue une transition formelle de phase dans le workflow d'une compétition. * Valide les prérequis, enregistre un journal d'audit et broadcast realtime.
 *
 * Body: {
 *   competition_id: string,
 *   target_phase: CompetitionPhase,
 *   notes?: string,
 * }
 */

const PHASE_LABELS: Record<CompetitionPhase, string> = {
  draft:     'Brouillon',
  open:      'Inscriptions ouvertes',
  closed:    'Inscriptions clôturées',
  draws:     'Tirages au sort',
  tatami:    'Planification des tatamis',
  scoring:   'Saisie des scores',
  results:   'Validation des résultats',
  published: 'Résultats publiés',
  archived:  'Archivée',
};

function poomsaeCategoryName(registration: any): string {
  const rawGender = registration.athlete_gender || 'H';
  const gender = rawGender === 'F' ? 'Femmes' : rawGender === 'H' ? 'Hommes' : 'Mixte';
  const type = registration.registrant_type === 'team'
    ? 'Équipe'
    : registration.registrant_type === 'pair'
      ? 'Paire'
      : 'Individuel';
  return [
    registration.age_category || 'Âge non précisé',
    gender,
    registration.belt_grade || 'Ceinture non précisée',
    type,
  ].join(' · ');
}

function casseCategoryName(registration: any): string {
  const gender = registration.athlete_gender === 'F' ? 'Féminin' : 'Masculin';
  const difficultyLabels: Record<string, string> = {
    niveau_1: 'Niveau 1',
    niveau_2: 'Niveau 2',
    niveau_3: 'Niveau 3',
    niveau_4: 'Niveau 4',
    niveau_5: 'Niveau 5',
    debutant: 'Débutant',
    intermediaire: 'Intermédiaire',
    avance: 'Avancé',
    expert: 'Expert',
    elite: 'Élite',
  };
  const difficulty = difficultyLabels[registration.board_difficulty] ?? registration.board_difficulty ?? '';
  return `${registration.age_category || 'Senior'} ${gender} — ${difficulty} (${registration.weight_category || ''})`;
}

// ─── Prérequis par phase ──────────────────────────────────────────────────────

interface PrerequisiteCheck {
  key: string;
  label: string;
  passed: boolean;
  detail?: string;
}

async function countRows(
  query: PromiseLike<{ count: number | null; error: { message: string } | null }>,
): Promise<{ count: number; error: string | null }> {
  const { count, error } = await query;
  return { count: count ?? 0, error: error ? error.message : null };
}

function failedRead(key: string, label: string, subject: string, error: string): PrerequisiteCheck {
  return { key, label, passed: false, detail: `Impossible de vérifier ${subject} : ${error}` };
}

const FINISHED_KYORUGI_MATCH_STATUSES = '(completed,cancelled,walkover,disqualified)';
const FINISHED_SLOT_OR_BOUT_STATUSES = '(completed,cancelled)';

/**
 * Every prerequisite fails closed: a read error is reported as a failed check,
 * never as a zero count that could let the transition through or hide a guard.
 */
async function checkPrerequisites(
  supabase: Awaited<ReturnType<typeof createClient>>,
  competitionId: string,
  targetPhase: CompetitionPhase
): Promise<{ passed: boolean; checks: PrerequisiteCheck[] }> {
  const checks: PrerequisiteCheck[] = [];

  if (targetPhase === 'open') {
    const categories = await countRows(supabase
      .from('competition_categories')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId)
      .eq('is_active', true));

    checks.push(categories.error
      ? failedRead('has_categories', 'Au moins une catégorie définie', 'les catégories', categories.error)
      : {
          key: 'has_categories',
          label: 'Au moins une catégorie définie',
          passed: categories.count > 0,
          detail: `${categories.count} catégorie(s) active(s)`,
        });
  }

  if (targetPhase === 'closed') {
    const [entries, poomsaeEntries, casseEntries] = await Promise.all([
      countRows(supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase
        .from('poomsae_registrations')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase
        .from('casse_registrations')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
    ]);
    const enrollmentError = entries.error ?? poomsaeEntries.error ?? casseEntries.error;
    const enrollmentCount = entries.count + poomsaeEntries.count + casseEntries.count;

    checks.push(enrollmentError
      ? failedRead('has_enrollments', 'Au moins une inscription à la compétition', 'les inscriptions', enrollmentError)
      : {
          key: 'has_enrollments',
          label: 'Au moins une inscription à la compétition',
          passed: enrollmentCount > 0,
          detail: `${enrollmentCount} inscription(s) trouvée(s)`,
        });
  }

  if (targetPhase === 'draws') {
    // Use the same approval field as auto-seed-brackets and the workflow screen.
    const [
      pending,
      approved,
      pendingPublicPayments,
      kyorugiApproved,
      kyorugiNotPassed,
      kyorugiFailed,
      poomsaePending,
      poomsaeApproved,
      cassePending,
      casseApproved,
      cassePendingPayments,
    ] = await Promise.all([
      countRows(supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .in('admin_approval_status', ['pending', 'changes_requested'])),
      countRows(supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('admin_approval_status', 'approved')),
      // The public competition-entry flow tracks payment review separately;
      // apply the same server-side gate used by the draw-generation screen.
      countRows(supabase
        .from('competition_public_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('payment_status', 'pending_verification')),
      // Weigh-in applies to approved Kyorugi entries only; Poomsae and Casse have no weight category.
      countRows(supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('admin_approval_status', 'approved')
        .ilike('competition_type', 'kyorugi')),
      countRows(supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('admin_approval_status', 'approved')
        .ilike('competition_type', 'kyorugi')
        .or('weigh_in_status.is.null,weigh_in_status.neq.passed')),
      countRows(supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('admin_approval_status', 'approved')
        .ilike('competition_type', 'kyorugi')
        .eq('weigh_in_status', 'failed')),
      countRows(supabase
        .from('poomsae_registrations')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('registration_status', 'pending')),
      countRows(supabase
        .from('poomsae_registrations')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved')),
      countRows(supabase
        .from('casse_registrations')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('registration_status', 'pending')),
      countRows(supabase
        .from('casse_registrations')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved')),
      countRows(supabase
        .from('casse_registrations')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('payment_status', 'en_attente')),
    ]);

    const pendingError = pending.error ?? poomsaePending.error ?? cassePending.error;
    const approvedError = approved.error ?? poomsaeApproved.error ?? casseApproved.error;
    const pendingCount = pending.count + poomsaePending.count + cassePending.count;
    checks.push(pendingError
      ? failedRead('no_pending_approvals', 'Aucune inscription en attente de validation', 'les validations', pendingError)
      : {
          key: 'no_pending_approvals',
          label: 'Aucune inscription en attente de validation',
          passed: pendingCount === 0,
          detail: `${pendingCount} inscription(s) en attente`,
        });

    checks.push(approvedError
      ? failedRead('has_approved_registrations', 'Inscriptions approuvées suffisantes selon la discipline', 'les approbations', approvedError)
      : {
          key: 'has_approved_registrations',
          label: 'Inscriptions approuvées suffisantes selon la discipline',
          passed: approved.count >= 2 || poomsaeApproved.count >= 1 || casseApproved.count >= 1,
          detail: `${approved.count} inscription(s) Kyorugi et ${poomsaeApproved.count} Poomsae, ${casseApproved.count} Casse approuvée(s)`,
        });

    checks.push(pendingPublicPayments.error
      ? failedRead('no_pending_payments', 'Aucun paiement public en attente de validation', 'les paiements publics', pendingPublicPayments.error)
      : {
          key: 'no_pending_payments',
          label: 'Aucun paiement public en attente de validation',
          passed: pendingPublicPayments.count === 0,
          detail: `${pendingPublicPayments.count} paiement(s) public(s) en attente`,
        });
    checks.push(cassePendingPayments.error
      ? failedRead('no_pending_casse_payments', 'Aucun paiement Casse en attente', 'les paiements Casse', cassePendingPayments.error)
      : {
          key: 'no_pending_casse_payments',
          label: 'Aucun paiement Casse en attente',
          passed: cassePendingPayments.count === 0,
          detail: `${cassePendingPayments.count} paiement(s) Casse en attente`,
        });

    const weighInError = kyorugiApproved.error ?? kyorugiNotPassed.error ?? kyorugiFailed.error;
    if (weighInError) {
      checks.push(failedRead('kyorugi_weigh_in_completed', 'Pesée complétée pour tous les athlètes Kyorugi', 'les pesées Kyorugi', weighInError));
    } else if (kyorugiApproved.count > 0) {
      checks.push({
        key: 'kyorugi_weigh_in_completed',
        label: 'Pesée complétée pour tous les athlètes Kyorugi',
        passed: kyorugiNotPassed.count === 0,
        detail: kyorugiNotPassed.count === 0
          ? `Pesée complétée pour ${kyorugiApproved.count} athlète(s) Kyorugi approuvé(s)`
          : `${kyorugiNotPassed.count} athlète(s) Kyorugi approuvé(s) n’ont pas une pesée validée`,
      });
      checks.push({
        key: 'kyorugi_weight_category_compliance',
        label: 'Conformité catégorie de poids — aucun athlète Kyorugi hors catégorie',
        passed: kyorugiFailed.count === 0,
        detail: kyorugiFailed.count === 0
          ? 'Tous les athlètes Kyorugi approuvés sont conformes à leur catégorie de poids'
          : `${kyorugiFailed.count} athlète(s) Kyorugi approuvé(s) hors catégorie de poids (pesée échouée)`,
      });
    }
  }

  if (targetPhase === 'tatami') {
    // Draws are published either as legacy competition brackets or as generated bracket sessions.
    const [legacyDraws, sessionDraws, poomsaeDraws, casseDraws] = await Promise.all([
      countRows(supabase
        .from('competition_brackets')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('publication_status', 'published')),
      countRows(supabase
        .from('bracket_generation_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('status', 'published')),
      countRows(supabase
        .from('poomsae_match_pairings')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase
        .from('casse_match_pairings')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
    ]);
    const drawsError = legacyDraws.error ?? sessionDraws.error ?? poomsaeDraws.error ?? casseDraws.error;
    const drawsCount = legacyDraws.count + sessionDraws.count + poomsaeDraws.count + casseDraws.count;
    checks.push(drawsError
      ? failedRead('draws_published', 'Tirages au sort publiés', 'les tirages', drawsError)
      : {
          key: 'draws_published',
          label: 'Tirages au sort publiés',
          passed: drawsCount > 0,
          detail: `${drawsCount} tirage(s) ou passage(s) publié(s)`,
        });
  }

  if (targetPhase === 'scoring') {
    const [slotsQuery, poomsaePairingsQuery, cassePairingsQuery] = await Promise.all([
      supabase
        .from('tatami_match_slots')
        .select('tatami_number')
        .eq('competition_id', competitionId)
        .neq('slot_status', 'cancelled'),
      supabase
        .from('poomsae_match_pairings')
        .select('tatami, format, is_bye, athlete2_registration_id, status, notes')
        .eq('competition_id', competitionId),
      supabase
        .from('casse_match_pairings')
        .select('tatami, status')
        .eq('competition_id', competitionId),
    ]);
    const scheduleError = slotsQuery.error ?? poomsaePairingsQuery.error ?? cassePairingsQuery.error;
    if (scheduleError) {
      checks.push(failedRead('tatami_slots_scheduled', 'Créneaux et passages planifiés', 'les créneaux', scheduleError.message));
    } else {
      const slots = slotsQuery.data ?? [];
      const poomsaeScoringPairings = (poomsaePairingsQuery.data ?? []).filter((pairing: any) =>
        !pairing.is_bye
        || (pairing.format === 'round_robin'
          && !pairing.athlete2_registration_id
          && pairing.notes === 'Passage individuel sans adversaire'),
      );
      const missingPoomsaeTatami = poomsaeScoringPairings.filter((pairing: any) => !pairing.tatami?.trim()).length;
      const casseScoringPairings = cassePairingsQuery.data ?? [];
      const missingCasseTatami = casseScoringPairings.filter((pairing: any) => !pairing.tatami?.trim()).length;
      checks.push({
        key: 'tatami_slots_scheduled',
        label: 'Créneaux et passages planifiés',
        passed: slots.length + poomsaeScoringPairings.length + casseScoringPairings.length > 0,
        detail: `${slots.length} créneau(x), ${poomsaeScoringPairings.length} passage(s) Poomsae et ${casseScoringPairings.length} combat(s) Casse`,
      });

      if (slots.some((slot: any) => slot.tatami_number == null)) {
        checks.push({
          key: 'all_slots_have_tatami',
          label: 'Chaque créneau est affecté à un tatami',
          passed: false,
          detail: `${slots.filter((slot: any) => slot.tatami_number == null).length} créneau(x) sans tatami`,
        });
      }
      if (missingPoomsaeTatami > 0) {
        checks.push({
          key: 'poomsae_pairings_have_tatami',
          label: 'Chaque passage Poomsae est affecté à un tatami',
          passed: false,
          detail: `${missingPoomsaeTatami} passage(s) sans tatami`,
        });
      }
      if (missingCasseTatami > 0) {
        checks.push({
          key: 'casse_pairings_have_tatami',
          label: 'Chaque combat Casse est affecté à un tatami',
          passed: false,
          detail: `${missingCasseTatami} combat(s) Casse sans tatami`,
        });
      }

      const distinctTatamis = [...new Set(
        slots.map((slot: any) => slot.tatami_number).filter((number: unknown): number is number => typeof number === 'number'),
      )];
      if (distinctTatamis.length > 0) {
        const { data: confirmedRows, error: refereeError } = await supabase
          .from('arbiter_availability_slots')
          .select('tatami_number')
          .eq('competition_id', competitionId)
          .eq('status', 'disponible')
          .in('tatami_number', distinctTatamis);

        if (refereeError) {
          checks.push(failedRead('all_tatamis_have_confirmed_referee', 'Arbitre confirmé sur chaque tatami', 'les arbitres', refereeError.message));
        } else {
          const confirmedTatamis = new Set((confirmedRows ?? []).map((row: any) => row.tatami_number as number));
          const tatamiWithoutReferee = distinctTatamis.filter(tatami => !confirmedTatamis.has(tatami));
          checks.push({
            key: 'all_tatamis_have_confirmed_referee',
            label: 'Arbitre confirmé sur chaque tatami',
            passed: tatamiWithoutReferee.length === 0,
            detail: tatamiWithoutReferee.length === 0
              ? `Tous les tatamis ont un arbitre confirmé (${distinctTatamis.length} tatami(s))`
              : `${tatamiWithoutReferee.length} tatami(s) sans arbitre confirmé : ${tatamiWithoutReferee.join(', ')}`,
          });
        }
      }

      const poomsaeTatamis = [...new Set(
        poomsaeScoringPairings
          .map((pairing: any) => pairing.tatami?.trim())
          .filter((tatami: unknown): tatami is string => typeof tatami === 'string' && tatami.length > 0),
      )];
      if (poomsaeTatamis.length > 0) {
        const { data: assignmentRows, error: assignmentError } = await supabase
          .from('poomsae_judge_assignments')
          .select('tatami_label, judge_number, judge_id')
          .eq('competition_id', competitionId)
          .in('tatami_label', poomsaeTatamis);
        if (assignmentError) {
          checks.push(failedRead('poomsae_judges_assigned', 'Cinq juges affectés à chaque tatami Poomsae', 'les affectations des juges Poomsae', assignmentError.message));
        } else {
          const incompletePanels = poomsaeTatamis.filter((tatami) => {
            const panel = (assignmentRows ?? []).filter((row: any) => row.tatami_label === tatami);
            return panel.length !== 5
              || new Set(panel.map((row: any) => row.judge_number)).size !== 5
              || new Set(panel.map((row: any) => row.judge_id)).size !== 5;
          });
          checks.push({
            key: 'poomsae_judges_assigned',
            label: 'Cinq juges affectés à chaque tatami Poomsae',
            passed: incompletePanels.length === 0,
            detail: incompletePanels.length === 0
              ? `Panel complet sur ${poomsaeTatamis.length} tatami(s)`
              : `Panel incomplet sur ${incompletePanels.length} tatami(s) : ${incompletePanels.join(', ')}`,
          });
        }
      }
    }
  }

  if (targetPhase === 'results') {
    // Kyorugi bouts live in kyorugi_matches and scheduled tatami slots; Poomsae and
    // Casse bouts live in referee_bouts. Every one must be finished or cancelled.
    const [
      kyorugiTotal,
      kyorugiOpen,
      slotsTotal,
      slotsOpen,
      boutsTotal,
      boutsOpen,
      kyorugiPairingsTotal,
      kyorugiPairingsOpen,
      poomsaePairingsTotal,
      poomsaePairingsOpen,
      cassePairingsTotal,
      cassePairingsOpen,
      casseRegistrationsQuery,
      casseAggregatesQuery,
      kyorugiRegistrationsQuery,
    ] = await Promise.all([
      countRows(supabase.from('kyorugi_matches').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase.from('kyorugi_matches').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .not('match_status', 'in', FINISHED_KYORUGI_MATCH_STATUSES)),
      countRows(supabase.from('tatami_match_slots').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase.from('tatami_match_slots').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .not('slot_status', 'in', FINISHED_SLOT_OR_BOUT_STATUSES)),
      countRows(supabase.from('referee_bouts').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase.from('referee_bouts').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .not('bout_status', 'in', FINISHED_SLOT_OR_BOUT_STATUSES)),
      countRows(supabase.from('kyorugi_match_pairings').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase.from('kyorugi_match_pairings').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .or('status.is.null,status.not.in.(completed,cancelled)')),
      countRows(supabase.from('poomsae_match_pairings').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase.from('poomsae_match_pairings').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .or('status.is.null,status.not.in.(completed,cancelled)')),
      countRows(supabase.from('casse_match_pairings').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
      countRows(supabase.from('casse_match_pairings').select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .or('status.is.null,status.not.in.(completed,cancelled)')),
      supabase.from('casse_registrations')
        .select('id')
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved'),
      supabase.from('casse_round_aggregates')
        .select('registration_id, round_number, judges_count, is_finalized')
        .eq('competition_id', competitionId),
    ]);
    const readError = [
      kyorugiTotal, kyorugiOpen, slotsTotal, slotsOpen, boutsTotal, boutsOpen,
      kyorugiPairingsTotal, kyorugiPairingsOpen, poomsaePairingsTotal, poomsaePairingsOpen,
      cassePairingsTotal, cassePairingsOpen, casseRegistrationsQuery, casseAggregatesQuery,
    ]
      .map(r => r.error)
      .find(Boolean);

    if (readError) {
      checks.push(failedRead('all_matches_scored', 'Tous les matchs scorés', 'les matchs', readError));
    } else {
      const total = kyorugiTotal.count + slotsTotal.count + boutsTotal.count
        + kyorugiPairingsTotal.count + poomsaePairingsTotal.count + cassePairingsTotal.count;
      const open = kyorugiOpen.count + slotsOpen.count + boutsOpen.count
        + kyorugiPairingsOpen.count + poomsaePairingsOpen.count + cassePairingsOpen.count;
      const casseRegistrations = casseRegistrationsQuery.data ?? [];
      const casseAggregates = casseAggregatesQuery.data ?? [];
      const incompleteCasseScores = casseRegistrations.filter((registration: any) =>
        [1, 2, 3].some((roundNumber) => !casseAggregates.some((aggregate: any) =>
          aggregate.registration_id === registration.id
          && aggregate.round_number === roundNumber
          && aggregate.is_finalized === true
          && Number(aggregate.judges_count) >= 3
          && Number(aggregate.judges_count) <= 5,
        )),
      );
      const casseScoresReady = incompleteCasseScores.length === 0;
      checks.push({
        key: 'casse_attempts_complete',
        label: 'Trois tentatives Casse finalisées par 3 à 5 juges',
        passed: casseScoresReady,
        detail: casseScoresReady
          ? `${casseRegistrations.length} inscription(s) Casse vérifiée(s)`
          : `${incompleteCasseScores.length} inscription(s) Casse sans trois tentatives finalisées`,
      });
      checks.push({
        key: 'all_matches_scored',
        label: 'Tous les matchs scorés',
        passed: (total > 0 || casseRegistrations.length > 0) && open === 0 && casseScoresReady,
        detail: total === 0
          ? casseRegistrations.length > 0
            ? 'Aucun tableau de match; les tentatives Casse sont vérifiées ci-dessus'
            : 'Aucun match enregistré pour cette compétition'
          : open === 0
            ? casseScoresReady
              ? 'Tous les matchs sont terminés ou annulés et les trois tentatives Casse sont finalisées'
              : 'Les matchs sont clos, mais certaines tentatives Casse restent incomplètes'
            : `${open} enregistrement(s) de match non clos détecté(s) dans les tableaux de scores`,
      });
    }
  }

  if (targetPhase === 'published') {
    const [
      finalResultsQuery,
      poomsaeResultsQuery,
      poomsaeRegistrationsQuery,
      poomsaePairingsQuery,
      poomsaeAggregatesQuery,
      casseResultsQuery,
      casseRegistrationsQuery,
      casseAggregatesQuery,
      kyorugiRegistrationsQuery,
      kyorugiResultsQuery,
    ] = await Promise.all([
      supabase
        .from('competition_final_results')
        .select('id, category_name, event_type, final_rank, medal')
        .eq('competition_id', competitionId),
      supabase
        .from('poomsae_final_results')
        .select('registration_id, category_name, final_rank, medal, total_score')
        .eq('competition_id', competitionId),
      supabase
        .from('poomsae_registrations')
        .select('id, age_category, athlete_gender, registrant_type, belt_grade')
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved'),
      supabase
        .from('poomsae_match_pairings')
        .select('round_number, athlete1_registration_id, athlete2_registration_id, format, is_bye, status, notes')
        .eq('competition_id', competitionId),
      supabase
        .from('poomsae_round_aggregates')
        .select('registration_id, round_number, round_total, is_finalized')
        .eq('competition_id', competitionId),
      supabase
        .from('casse_final_results')
        .select('registration_id, category_name, final_rank, medal, attempt1_score, attempt2_score, attempt3_score, total_score')
        .eq('competition_id', competitionId),
      supabase
        .from('casse_registrations')
        .select('id, age_category, athlete_gender, weight_category, board_difficulty')
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved'),
      supabase
        .from('casse_round_aggregates')
        .select('registration_id, round_number, judges_count, round_total, is_finalized')
        .eq('competition_id', competitionId),
      supabase
        .from('kyorugi_registrations')
        .select('id')
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved'),
      supabase
        .from('kyorugi_final_results')
        .select('registration_id, category_name, final_rank, medal')
        .eq('competition_id', competitionId),
    ]);

    const finalResultsError = finalResultsQuery.error
      ?? poomsaeResultsQuery.error
      ?? poomsaeRegistrationsQuery.error
      ?? poomsaePairingsQuery.error
      ?? poomsaeAggregatesQuery.error
      ?? casseResultsQuery.error
      ?? casseRegistrationsQuery.error
      ?? casseAggregatesQuery.error
      ?? kyorugiRegistrationsQuery.error
      ?? kyorugiResultsQuery.error;
    if (finalResultsError) {
      checks.push(failedRead(
        'final_results_ready',
        'Résultats finaux complets par catégorie',
        'les résultats finaux',
        finalResultsError,
      ));
    } else {
      const poomsaeResults = poomsaeResultsQuery.data ?? [];
      const casseResults = casseResultsQuery.data ?? [];
      const poomsaeRegistrations = poomsaeRegistrationsQuery.data ?? [];
      const poomsaePairings = poomsaePairingsQuery.data ?? [];
      const poomsaeAggregates = poomsaeAggregatesQuery.data ?? [];
      const casseRegistrations = casseRegistrationsQuery.data ?? [];
      const kyorugiRegistrations = kyorugiRegistrationsQuery.data ?? [];
      const poomsaeCoverage = validateOptionalRegistrationResultCoverage({
        approvedRegistrationKeys: poomsaeRegistrations.map((row: any) => `poomsae:${row.id}`),
        finalResultRegistrationKeys: poomsaeResults.map((row: any) =>
          typeof row.registration_id === 'string' && row.registration_id.trim()
            ? `poomsae:${row.registration_id}`
            : '',
        ),
        unlinkedFinalResultCount: poomsaeResults.filter((row: any) =>
          typeof row.registration_id !== 'string' || !row.registration_id.trim(),
        ).length,
      });
      const casseCoverage = validateOptionalRegistrationResultCoverage({
        approvedRegistrationKeys: casseRegistrations.map((row: any) => `casse:${row.id}`),
        finalResultRegistrationKeys: casseResults.map((row: any) =>
          typeof row.registration_id === 'string' && row.registration_id.trim()
            ? `casse:${row.registration_id}`
            : '',
        ),
        unlinkedFinalResultCount: casseResults.filter((row: any) =>
          typeof row.registration_id !== 'string' || !row.registration_id.trim(),
        ).length,
      });
      const kyorugiCoverage = validateOptionalRegistrationResultCoverage({
        approvedRegistrationKeys: kyorugiRegistrations.map((row: any) => `kyorugi:${row.id}`),
        finalResultRegistrationKeys: (kyorugiResultsQuery.data ?? []).map((row: any) =>
          typeof row.registration_id === 'string' && row.registration_id.trim()
            ? `kyorugi:${row.registration_id}`
            : '',
        ),
        unlinkedFinalResultCount: (kyorugiResultsQuery.data ?? []).filter((row: any) =>
          typeof row.registration_id !== 'string' || !row.registration_id.trim(),
        ).length,
      });
      const kyorugiCoveragePassed = kyorugiCoverage.passed;
      checks.push({
        key: 'registration_result_coverage',
        label: 'Couverture des inscriptions approuvées par les résultats définitifs',
        passed: poomsaeCoverage.passed && casseCoverage.passed && kyorugiCoveragePassed,
        detail: [
          `Poomsae : ${poomsaeCoverage.approvedCount} inscription(s), ${poomsaeCoverage.missingCount} sans résultat, ${poomsaeCoverage.duplicateResultCount} doublon(s), ${poomsaeCoverage.unapprovedResultCount} résultat(s) non approuvé(s)`,
          `Casse : ${casseCoverage.approvedCount} inscription(s), ${casseCoverage.missingCount} sans résultat, ${casseCoverage.duplicateResultCount} doublon(s), ${casseCoverage.unapprovedResultCount} résultat(s) non approuvé(s)`,
          `Kyorugi : ${kyorugiCoverage.approvedCount} inscription(s), ${kyorugiCoverage.missingCount} sans résultat, ${kyorugiCoverage.duplicateResultCount} doublon(s), ${kyorugiCoverage.unapprovedResultCount} résultat(s) non approuvé(s)`,
        ].join(' ; '),
      });
      const categoryWinners = evaluateCategoryWinners([
        ...(finalResultsQuery.data ?? []).filter((result: any) => result.event_type !== 'Kyorugi'),
        ...(kyorugiResultsQuery.data ?? []).map((result: any) => ({ ...result, event_type: 'Kyorugi' })),
        ...poomsaeResults.map((result: any) => ({ ...result, event_type: 'Poomsae' })),
        ...casseResults.map((result: any) => ({ ...result, event_type: 'Casse' })),
      ]);
      const standardRankingIntegrity = validateStandardFinalResultRankings([
        ...(finalResultsQuery.data ?? []).filter((result: any) => result.event_type !== 'Kyorugi'),
        ...(kyorugiResultsQuery.data ?? []).map((result: any) => ({ ...result, event_type: 'Kyorugi' })),
      ]);
      checks.push({
        key: 'standard_rankings_integrity',
        label: 'Cohérence des rangs et médailles — résultats officiels',
        passed: standardRankingIntegrity.passed,
        detail: standardRankingIntegrity.passed
          ? `${standardRankingIntegrity.categoryCount} catégorie(s) vérifiées; rangs et médailles cohérents`
          : `${standardRankingIntegrity.issues.length} anomalie(s) de rang ou de médaille : ${standardRankingIntegrity.issues.slice(0, 5).join('; ')}`,
      });

      checks.push({
        key: 'final_results_ready',
        label: 'Résultats finaux complets par catégorie',
        passed: categoryWinners.passed,
        detail: categoryWinners.categoryCount === 0
          ? 'Aucun résultat final enregistré'
          : categoryWinners.incompleteCategoryCount === 0
            ? `${categoryWinners.categoryCount} catégorie(s) avec vainqueur officiel`
            : `${categoryWinners.incompleteCategoryCount} catégorie(s) sans vainqueur officiel`,
      });

      if (poomsaeRegistrations.length > 0) {
        const expectedRegistrationIds = new Set(poomsaeRegistrations.map((registration: any) => registration.id));
        const missingOrUnscored: string[] = [];
        const rankingIssues: string[] = [];
        const scoreByRegistration = new Map<string, number>();
        const registrationResults = new Map<string, any[]>();
        for (const result of poomsaeResults) {
          const rows = registrationResults.get(result.registration_id) ?? [];
          rows.push(result);
          registrationResults.set(result.registration_id, rows);
        }
        if (
          poomsaeResults.length !== expectedRegistrationIds.size
          || poomsaeResults.some((result: any) => !expectedRegistrationIds.has(result.registration_id))
        ) {
          rankingIssues.push('nombre de résultats différent du nombre d’inscriptions');
        }

        for (const registration of poomsaeRegistrations as any[]) {
          const expectedCategory = poomsaeCategoryName(registration);
          const expectedRounds = [...new Set(
            poomsaePairings
              .filter((pairing: any) => {
                const includesRegistration = pairing.athlete1_registration_id === registration.id
                  || pairing.athlete2_registration_id === registration.id;
                const soloPerformance = pairing.format === 'round_robin'
                  && pairing.is_bye === true
                  && !pairing.athlete2_registration_id
                  && pairing.notes === 'Passage individuel sans adversaire';
                return includesRegistration && (!pairing.is_bye || soloPerformance);
              })
              .map((pairing: any) => pairing.round_number),
          )];
          const matchingResults = registrationResults.get(registration.id) ?? [];
          const result = matchingResults[0];
          if (expectedRounds.length === 0 || matchingResults.length !== 1) {
            missingOrUnscored.push(registration.id);
            continue;
          }
          const finalizedAggregates = expectedRounds.map((roundNumber) =>
            poomsaeAggregates.find((aggregate: any) =>
              aggregate.registration_id === registration.id
              && aggregate.round_number === roundNumber
              && aggregate.is_finalized === true,
            ),
          );
          if (finalizedAggregates.some((aggregate) => !aggregate)) {
            missingOrUnscored.push(registration.id);
            continue;
          }
          const computedScore = finalizedAggregates.reduce(
            (sum, aggregate: any) => sum + Number(aggregate.round_total ?? 0),
            0,
          );
          scoreByRegistration.set(registration.id, computedScore);
          if (Math.abs(computedScore - Number(result.total_score ?? 0)) > 0.02) {
            missingOrUnscored.push(registration.id);
          }
          if (result.category_name !== expectedCategory) {
            rankingIssues.push(expectedCategory);
          }
        }
        const registrationsByCategory = new Map<string, any[]>();
        for (const registration of poomsaeRegistrations as any[]) {
          const category = poomsaeCategoryName(registration);
          const grouped = registrationsByCategory.get(category) ?? [];
          grouped.push(registration);
          registrationsByCategory.set(category, grouped);
        }
        for (const [category, categoryRegistrations] of registrationsByCategory) {
          const ranked = categoryRegistrations
            .filter((registration: any) => scoreByRegistration.has(registration.id))
            .sort((left: any, right: any) =>
              (scoreByRegistration.get(right.id) ?? 0) - (scoreByRegistration.get(left.id) ?? 0),
            );
          const hasTie = ranked.some((registration: any, index: number) => index > 0
            && Number((scoreByRegistration.get(registration.id) ?? 0).toFixed(2))
              === Number((scoreByRegistration.get(ranked[index - 1].id) ?? 0).toFixed(2)));
          if (hasTie) rankingIssues.push(`${category} : égalité non départagée`);
          for (const [index, registration] of ranked.entries()) {
            const result = registrationResults.get(registration.id)?.[0];
            const expectedMedal = index === 0 ? 'gold' : index === 1 ? 'silver' : index === 2 ? 'bronze' : null;
            if (
              !result
              || result.category_name !== category
              || result.final_rank !== index + 1
              || result.medal !== expectedMedal
            ) {
              rankingIssues.push(category);
            }
          }
        }
        const expectedCategories = new Set(registrationsByCategory.keys());
        const poomsaeWinnerCategories = new Set(
          poomsaeResults
            .filter((result: any) => result.final_rank === 1 && result.medal === 'gold')
            .map((result: any) => result.category_name),
        );
        const missingCategories = [...expectedCategories].filter((category) => !poomsaeWinnerCategories.has(category));
        const uniqueRankingIssues = [...new Set(rankingIssues)];
        const poomsaeResultsComplete = missingOrUnscored.length === 0
          && missingCategories.length === 0
          && uniqueRankingIssues.length === 0;
        checks.push({
          key: 'poomsae_results_complete',
          label: 'Agrégats et résultats Poomsae officiels complets',
          passed: poomsaeResultsComplete,
          detail: poomsaeResultsComplete
            ? `${expectedRegistrationIds.size} inscription(s) reliées aux agrégats finalisés; ${expectedCategories.size} catégorie(s) couvertes`
            : `${missingOrUnscored.length} inscription(s) sans score officiel complet, ${missingCategories.length} catégorie(s) sans vainqueur et ${uniqueRankingIssues.length} problème(s) de rang, médaille, catégorie ou égalité`,
        });
      }

      if (casseRegistrations.length > 0) {
        const casseAggregates = casseAggregatesQuery.data ?? [];
        const expectedIds = new Set(casseRegistrations.map((registration: any) => registration.id));
        const resultRows = new Map<string, any[]>();
        const scoreByRegistration = new Map<string, number>();
        const issues: string[] = [];
        for (const result of casseResults) {
          const rows = resultRows.get(result.registration_id) ?? [];
          rows.push(result);
          resultRows.set(result.registration_id, rows);
        }
        if (
          casseResults.length !== expectedIds.size
          || casseResults.some((result: any) => !expectedIds.has(result.registration_id))
        ) {
          issues.push('nombre de résultats différent du nombre d’inscriptions');
        }
        for (const registration of casseRegistrations as any[]) {
          const rounds = [1, 2, 3].map((roundNumber) =>
            casseAggregates.find((aggregate: any) =>
              aggregate.registration_id === registration.id
              && aggregate.round_number === roundNumber
              && aggregate.is_finalized === true
              && Number(aggregate.judges_count) >= 3
              && Number(aggregate.judges_count) <= 5,
            ),
          );
          const rows = resultRows.get(registration.id) ?? [];
          if (rounds.some((aggregate) => !aggregate) || rows.length !== 1) {
            issues.push(registration.id);
            continue;
          }
          const scores = rounds.map((aggregate: any) => Number(aggregate.round_total ?? 0));
          const bestAttempt = Math.max(...scores);
          scoreByRegistration.set(registration.id, bestAttempt);
          const [result] = rows;
          const expectedCategory = casseCategoryName(registration);
          const resultScores = [
            Number(result.attempt1_score ?? 0),
            Number(result.attempt2_score ?? 0),
            Number(result.attempt3_score ?? 0),
          ];
          if (
            result.category_name !== expectedCategory
            || resultScores.some((score, index) => Math.abs(score - scores[index]) > 0.02)
            || Math.abs(Number(result.total_score ?? 0) - bestAttempt) > 0.02
          ) {
            issues.push(registration.id);
          }
        }
        const categories = new Map<string, any[]>();
        for (const registration of casseRegistrations as any[]) {
          const category = casseCategoryName(registration);
          const members = categories.get(category) ?? [];
          members.push(registration);
          categories.set(category, members);
        }
        for (const [category, registrations] of categories) {
          const ranked = registrations
            .filter((registration: any) => scoreByRegistration.has(registration.id))
            .sort((left: any, right: any) =>
              (scoreByRegistration.get(right.id) ?? 0) - (scoreByRegistration.get(left.id) ?? 0),
            );
          if (ranked.length !== registrations.length) {
            issues.push(`${category}: scores manquants`);
            continue;
          }
          if (ranked.some((registration, index) => index > 0
            && Number((scoreByRegistration.get(registration.id) ?? 0).toFixed(2))
              === Number((scoreByRegistration.get(ranked[index - 1].id) ?? 0).toFixed(2)))) {
            issues.push(`${category}: égalité à départager`);
          }
          for (const [index, registration] of ranked.entries()) {
            const result = resultRows.get(registration.id)?.[0];
            const expectedMedal = index === 0 ? 'gold' : index === 1 ? 'silver' : index === 2 ? 'bronze' : null;
            if (
              !result
              || result.final_rank !== index + 1
              || result.medal !== expectedMedal
              || result.category_name !== category
            ) {
              issues.push(`${category}: rang ou médaille incorrect`);
            }
          }
        }
        const uniqueIssues = [...new Set(issues)];
        checks.push({
          key: 'casse_results_complete',
          label: 'Trois essais Casse finalisés et résultats cohérents',
          passed: uniqueIssues.length === 0,
          detail: uniqueIssues.length === 0
            ? `${expectedIds.size} athlète(s), trois essais finalisés et classements sans égalité`
            : `${uniqueIssues.length} problème(s) de score, d’essai, de rang, de médaille ou d’égalité à corriger`,
        });
      }
    }

    const [clubRankingAudit, clubRankingRows] = await Promise.all([
      supabase.from('competition_workflow_audit_log')
        .select('metadata, transitioned_at')
        .eq('competition_id', competitionId)
        .contains('metadata', { action: 'compute_club_rankings' })
        .order('transitioned_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('club_medal_leaderboard')
        .select('club_name, rank_position, gold_medals, silver_medals, bronze_medals, total_points')
        .eq('competition_id', competitionId)
        .order('rank_position', { ascending: true }),
    ]);
    const clubRankingReadError = clubRankingAudit.error ?? clubRankingRows.error;
    if (clubRankingReadError) {
      checks.push(failedRead('club_rankings_ready', 'Classement des clubs cohérent', 'le journal ou le palmarès des clubs', clubRankingReadError.message));
    } else {
      const integrity = validateClubRankingSnapshot(clubRankingAudit.data, clubRankingRows.data ?? []);
      checks.push({
        key: 'club_rankings_ready',
        label: 'Classement des clubs cohérent',
        passed: integrity.passed,
        detail: integrity.passed
          ? `${integrity.actualCount} club(s) classé(s), journal et palmarès concordants`
          : integrity.issues.slice(0, 4).join('; '),
      });
    }
  }

  if (targetPhase === 'archived') {
    const [
      publishedResults,
      publishedCasseResults,
      publishedKyorugiResults,
      poomsaeArchiveResults,
      poomsaeArchiveRegistrations,
      casseArchiveResults,
      casseArchiveRegistrations,
      kyorugiArchiveRegistrations,
      kyorugiArchiveResults,
      winners,
      casseWinners,
      kyorugiWinners,
      categoryResults,
      casseCategoryResults,
      kyorugiCategoryResults,
      rankingState,
      clubRankingAudit,
      clubRankingRows,
      archiveSnapshot,
    ] = await Promise.all([
      countRows(supabase
        .from('competition_final_results')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('publish_status', 'published')),
      countRows(supabase
        .from('casse_final_results')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .not('published_at', 'is', null)),
      countRows(supabase
        .from('kyorugi_final_results')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .not('published_at', 'is', null)),
      supabase
        .from('poomsae_final_results')
        .select('registration_id')
        .eq('competition_id', competitionId),
      supabase
        .from('poomsae_registrations')
        .select('id')
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved'),
      supabase
        .from('casse_final_results')
        .select('registration_id')
        .eq('competition_id', competitionId)
        .not('published_at', 'is', null),
      supabase
        .from('casse_registrations')
        .select('id')
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved'),
      supabase
        .from('kyorugi_registrations')
        .select('id')
        .eq('competition_id', competitionId)
        .eq('registration_status', 'approved'),
      supabase
        .from('kyorugi_final_results')
        .select('registration_id, category_name, final_rank, medal')
        .eq('competition_id', competitionId)
        .not('published_at', 'is', null),
      countRows(supabase
        .from('competition_final_results')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .eq('publish_status', 'published')
        .eq('final_rank', 1)),
      countRows(supabase
        .from('casse_final_results')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .not('published_at', 'is', null)
        .eq('final_rank', 1)),
      countRows(supabase
        .from('kyorugi_final_results')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .not('published_at', 'is', null)
        .eq('final_rank', 1)),
      supabase
        .from('competition_final_results')
        .select('category_name, event_type, final_rank, medal')
        .eq('competition_id', competitionId)
        .eq('publish_status', 'published'),
      supabase
        .from('casse_final_results')
        .select('category_name, final_rank, medal')
        .eq('competition_id', competitionId)
        .not('published_at', 'is', null),
      supabase
        .from('kyorugi_final_results')
        .select('category_name, final_rank, medal')
        .eq('competition_id', competitionId)
        .not('published_at', 'is', null),
      supabase
        .from('competition_workflow_states')
        .select('federal_ranking_snapshotted')
        .eq('competition_id', competitionId)
        .maybeSingle(),
      supabase.from('competition_workflow_audit_log')
        .select('metadata, transitioned_at')
        .eq('competition_id', competitionId)
        .contains('metadata', { action: 'compute_club_rankings' })
        .order('transitioned_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('club_medal_leaderboard')
        .select('club_name, rank_position, gold_medals, silver_medals, bronze_medals, total_points')
        .eq('competition_id', competitionId)
        .order('rank_position', { ascending: true }),
      countRows(supabase
        .from('competition_archive_snapshots')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)),
    ]);

    const coverageReadError = poomsaeArchiveResults.error
      ?? poomsaeArchiveRegistrations.error
      ?? casseArchiveResults.error
      ?? casseArchiveRegistrations.error
      ?? kyorugiArchiveRegistrations.error
      ?? kyorugiArchiveResults.error;
    if (coverageReadError) {
      checks.push(failedRead(
        'archive_registration_result_coverage',
        'Couverture des inscriptions vérifiée avant archivage',
        'les inscriptions et résultats par discipline',
        coverageReadError,
      ));
    } else {
      const poomsaeArchiveCoverage = validateOptionalRegistrationResultCoverage({
        approvedRegistrationKeys: (poomsaeArchiveRegistrations.data ?? []).map((row: any) => 'poomsae:' + row.id),
        finalResultRegistrationKeys: (poomsaeArchiveResults.data ?? []).map((row: any) =>
          typeof row.registration_id === 'string' && row.registration_id.trim()
            ? 'poomsae:' + row.registration_id : '',
        ),
        unlinkedFinalResultCount: (poomsaeArchiveResults.data ?? []).filter((row: any) =>
          typeof row.registration_id !== 'string' || !row.registration_id.trim(),
        ).length,
      });
      const casseArchiveCoverage = validateOptionalRegistrationResultCoverage({
        approvedRegistrationKeys: (casseArchiveRegistrations.data ?? []).map((row: any) => 'casse:' + row.id),
        finalResultRegistrationKeys: (casseArchiveResults.data ?? []).map((row: any) =>
          typeof row.registration_id === 'string' && row.registration_id.trim()
            ? 'casse:' + row.registration_id : '',
        ),
        unlinkedFinalResultCount: (casseArchiveResults.data ?? []).filter((row: any) =>
          typeof row.registration_id !== 'string' || !row.registration_id.trim(),
        ).length,
      });
      const kyorugiArchiveCoverage = validateOptionalRegistrationResultCoverage({
        approvedRegistrationKeys: (kyorugiArchiveRegistrations.data ?? []).map((row: any) => 'kyorugi:' + row.id),
        finalResultRegistrationKeys: (kyorugiArchiveResults.data ?? []).map((row: any) =>
          typeof row.registration_id === 'string' && row.registration_id.trim()
            ? 'kyorugi:' + row.registration_id : '',
        ),
        unlinkedFinalResultCount: (kyorugiArchiveResults.data ?? []).filter((row: any) =>
          typeof row.registration_id !== 'string' || !row.registration_id.trim(),
        ).length,
      });
      const coveragePassed = poomsaeArchiveCoverage.passed
        && casseArchiveCoverage.passed
        && kyorugiArchiveCoverage.passed;
      checks.push({
        key: 'archive_registration_result_coverage',
        label: 'Couverture des inscriptions vérifiée avant archivage',
        passed: coveragePassed,
        detail: [
          'Poomsae : ' + poomsaeArchiveCoverage.approvedCount + ' inscription(s), ' + poomsaeArchiveCoverage.missingCount + ' sans résultat, ' + poomsaeArchiveCoverage.duplicateResultCount + ' doublon(s)',
          'Casse : ' + casseArchiveCoverage.approvedCount + ' inscription(s), ' + casseArchiveCoverage.missingCount + ' sans résultat, ' + casseArchiveCoverage.duplicateResultCount + ' doublon(s)',
          'Kyorugi : ' + kyorugiArchiveCoverage.approvedCount + ' inscription(s), ' + kyorugiArchiveCoverage.missingCount + ' sans résultat, ' + kyorugiArchiveCoverage.duplicateResultCount + ' doublon(s), ' + kyorugiArchiveCoverage.unapprovedResultCount + ' résultat(s) non approuvé(s)',
        ].join(' ; '),
      });
    }

    const publishedReadError = publishedResults.error ?? publishedCasseResults.error ?? publishedKyorugiResults.error;
    const publishedCount = publishedResults.count + publishedCasseResults.count + publishedKyorugiResults.count;
    checks.push(publishedReadError
      ? failedRead('has_published_results', 'Résultats finaux officiellement publiés', 'les résultats publiés', publishedReadError)
      : {
          key: 'has_published_results',
          label: 'Résultats finaux officiellement publiés',
          passed: publishedCount > 0,
          detail: `${publishedCount} résultat(s) publié(s)`,
        });

    const winnersReadError = winners.error ?? casseWinners.error ?? kyorugiWinners.error;
    const winnerCount = winners.count + casseWinners.count + kyorugiWinners.count;
    checks.push(winnersReadError
      ? failedRead('has_category_winner', 'Au moins une catégorie avec vainqueur publié', 'les vainqueurs', winnersReadError)
      : {
          key: 'has_category_winner',
          label: 'Au moins une catégorie avec vainqueur publié',
          passed: winnerCount > 0,
          detail: `${winnerCount} vainqueur(s) enregistré(s)`,
        });

    const categoriesReadError = categoryResults.error ?? casseCategoryResults.error ?? kyorugiCategoryResults.error;
    if (categoriesReadError) {
      checks.push(failedRead('all_categories_have_winners', 'Chaque catégorie publiée a un vainqueur', 'les catégories publiées', categoriesReadError));
    } else {
      const categoryWinners = evaluateCategoryWinners([
        ...(categoryResults.data ?? []).filter((result: any) => result.event_type !== 'Kyorugi'),
        ...(kyorugiCategoryResults.data ?? []).map((result: any) => ({ ...result, event_type: 'Kyorugi' })),
        ...(casseCategoryResults.data ?? []).map((result: any) => ({ ...result, event_type: 'Casse' })),
      ]);
      checks.push({
        key: 'all_categories_have_winners',
        label: 'Chaque catégorie publiée a un vainqueur',
        passed: categoryWinners.passed,
        detail: categoryWinners.categoryCount === 0
          ? 'Aucune catégorie publiée'
          : categoryWinners.incompleteCategoryCount === 0
            ? `${categoryWinners.categoryCount} catégorie(s) avec vainqueur`
            : `${categoryWinners.incompleteCategoryCount} catégorie(s) sans vainqueur`,
      });
    }

    checks.push(rankingState.error
      ? failedRead('federal_rankings_ready', 'Classement fédéral calculé', 'le statut du classement fédéral', rankingState.error)
      : {
          key: 'federal_rankings_ready',
          label: 'Classement fédéral calculé',
          passed: rankingState.data?.federal_ranking_snapshotted === true,
          detail: rankingState.data?.federal_ranking_snapshotted === true
            ? 'Le snapshot fédéral est enregistré'
            : 'Le classement fédéral doit être calculé avant l’archivage',
        });

    const clubRankingReadError = clubRankingAudit.error ?? clubRankingRows.error;
    if (clubRankingReadError) {
      checks.push(failedRead('club_rankings_ready', 'Classement des clubs cohérent', 'le journal ou le palmarès des clubs', clubRankingReadError.message));
    } else {
      const integrity = validateClubRankingSnapshot(clubRankingAudit.data, clubRankingRows.data ?? []);
      checks.push({
        key: 'club_rankings_ready',
        label: 'Classement des clubs cohérent',
        passed: integrity.passed,
        detail: integrity.passed
          ? `${integrity.actualCount} club(s) classé(s), journal et palmarès concordants`
          : integrity.issues.slice(0, 4).join('; '),
      });
    }

    checks.push(archiveSnapshot.error
      ? failedRead('archive_snapshot_ready', 'Snapshot d’archivage enregistré', 'le snapshot d’archivage', archiveSnapshot.error)
      : {
          key: 'archive_snapshot_ready',
          label: 'Snapshot d’archivage enregistré',
          passed: archiveSnapshot.count > 0,
          detail: archiveSnapshot.count > 0
            ? 'Le snapshot complet est conservé'
            : 'Enregistrez le snapshot avant de verrouiller la compétition',
        });
  }

  const passed = allPrerequisiteChecksPassed(checks);
  return { passed, checks };
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: 'Corps de requête JSON invalide' }, { status: 400 });
    }
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['competition_id', 'target_phase', 'target_step', 'notes', 'force'])) {
      return NextResponse.json({ success: false, error: 'Le corps contient des champs inconnus' }, { status: 400 });
    }
    // Accept both target_phase (new) and target_step (legacy alias) for backward compat
    const rawTarget = body.target_phase ?? body.target_step;
    const { competition_id, notes, force } = body as {
      competition_id: string;
      notes?: string;
      force?: boolean;
    };

    if (!isUuid(competition_id) || typeof rawTarget !== 'string' || !rawTarget.trim()) {
      return NextResponse.json(
        { success: false, error: 'competition_id doit être un UUID et target_phase est requis' },
        { status: 400 }
      );
    }
    if (body.target_phase !== undefined && body.target_step !== undefined) {
      return NextResponse.json({ success: false, error: 'Utilisez target_phase ou son alias target_step, pas les deux' }, { status: 400 });
    }
    if (notes !== undefined && !isBoundedString(notes, 2000)) {
      return NextResponse.json({ success: false, error: 'notes doit être une chaîne de 2 000 caractères maximum' }, { status: 400 });
    }
    if (force !== undefined && typeof force !== 'boolean') {
      return NextResponse.json({ success: false, error: 'force doit être un booléen' }, { status: 400 });
    }

    // Normalise legacy step names to new phase names
    const LEGACY_STEP_MAP: Record<string, CompetitionPhase> = {
      enrollment: 'open',
      validation: 'closed',
      draws:      'draws',
      tatami:     'tatami',
      scoring:    'scoring',
      results:    'results',
    };

    const target_phase: CompetitionPhase =
      PHASE_ORDER.includes(rawTarget as CompetitionPhase)
        ? (rawTarget as CompetitionPhase)
        : (LEGACY_STEP_MAP[rawTarget] ?? null);

    if (!target_phase) {
      return NextResponse.json(
        { success: false, error: `Phase inconnue : ${rawTarget}` },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // ── Authentification ──────────────────────────────────────────────────────
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'Non authentifié' },
        { status: 401 }
      );
    }

    // ── Rôle requis pour déclencher une transition ───────────────────────────
    const { data: userProfile } = await supabase
      .from('user_profiles')
      .select('role, is_super_admin')
      .eq('id', user.id)
      .maybeSingle();

    const userRole = userProfile?.role ?? null;
    const isSuperAdmin = userProfile?.is_super_admin === true;
    const ALLOWED_ROLES = ['federation', 'ligue', 'super_admin'];

    if (!isSuperAdmin && (!userRole || !ALLOWED_ROLES.includes(userRole))) {
      return NextResponse.json(
        {
          success: false,
          error: `Accès refusé — seuls les rôles fédération, ligue et super_admin peuvent déclencher une transition de workflow. Votre rôle : ${userRole ?? 'inconnu'}`,
        },
        { status: 403 }
      );
    }

    const canForceTransition =
      isSuperAdmin || userRole === 'super_admin' || userRole === 'federation';
    const forceRequested = force === true;

    if (forceRequested && !canForceTransition) {
      return NextResponse.json(
        {
          success: false,
          error: 'Accès refusé — le forçage est réservé aux rôles fédération et super_admin.',
        },
        { status: 403 }
      );
    }

    if (forceRequested && (!notes || !notes.trim())) {
      return NextResponse.json(
        {
          success: false,
          error: 'Une justification est obligatoire pour forcer une transition.',
        },
        { status: 400 }
      );
    }

    if (forceRequested && (target_phase === 'published' || target_phase === 'archived')) {
      return NextResponse.json(
        {
          success: false,
          error: 'Le forçage est interdit pour la publication et l’archivage.',
        },
        { status: 400 }
      );
    }

    if (target_phase === 'published') {
      const { data: signedApproval, error: approvalError } = await supabase
        .from('director_results_approvals')
        .select('id, approval_status, signature_hash')
        .eq('competition_id', competition_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (approvalError) {
        return NextResponse.json(
          { success: false, error: 'Impossible de vérifier la signature du directeur' },
          { status: 500 }
        );
      }
      if (signedApproval?.approval_status !== 'signed' || !signedApproval.signature_hash) {
        return NextResponse.json(
          { success: false, error: 'La signature du directeur est requise avant la publication officielle' },
          { status: 422 }
        );
      }
    }

    if (target_phase === 'published') {
      const { data: ready, error: readyError } = await supabase.rpc('phase383_publication_ready', { p_competition: competition_id });
      if (readyError || ready !== true) {
        return NextResponse.json({ success: false, error: 'Attestation serveur absente, périmée ou litige en cours.' }, { status: readyError ? 503 : 422 });
      }
    }

    // ── Récupérer l'état actuel du workflow ───────────────────────────────────
    const { data: workflowState, error: stateError } = await supabase
      .from('competition_workflow_states')
      .select('id, phase, completed_steps, last_transition_at, last_transition_by, notes')
      .eq('competition_id', competition_id)
      .maybeSingle();

    if (stateError) {
      return NextResponse.json(
        { success: false, error: 'Erreur lors de la récupération de l\'état workflow' },
        { status: 500 }
      );
    }

    // Si pas d'état, initialiser d'abord
    let currentPhase: CompetitionPhase = 'draft';
    let completedSteps: CompetitionPhase[] = [];
    let workflowStateId: string | null = workflowState?.id ?? null;
    let insertedWorkflowState = false;

    if (!workflowState) {
      // Auto-init si manquant
      const { data: initializedState, error: initError } = await supabase
        .from('competition_workflow_states')
        .insert({
          competition_id,
          phase: 'draft',
          completed_steps: [],
          last_transition_at: new Date().toISOString(),
          last_transition_by: user.id,
        })
        .select('id')
        .single();
      if (initError) {
        return NextResponse.json(
          { success: false, error: 'Impossible d\'initialiser l\'état workflow' },
          { status: 500 }
        );
      }
      workflowStateId = initializedState.id;
      insertedWorkflowState = true;
    } else {
      // Use phase column; fall back to mapping current_step if phase is missing
      const rawPhase = workflowState.phase;
      currentPhase = (PHASE_ORDER.includes(rawPhase as CompetitionPhase)
        ? rawPhase
        : 'draft') as CompetitionPhase;
      completedSteps = (workflowState.completed_steps ?? []) as CompetitionPhase[];
    }

    // Officially published results are immutable in the lifecycle. A correction must use a separately audited revision process; even a forced transition cannot reopen publication.
    if (currentPhase === 'published' && target_phase !== 'archived') {
      return NextResponse.json(
        { success: false, error: 'Les résultats publiés sont définitifs. Une correction doit passer par une procédure de révision auditée.' },
        { status: 409 },
      );
    }

    // ── Validation de la direction de la transition ───────────────────────────
    const currentIdx = PHASE_ORDER.indexOf(currentPhase);
    const targetIdx = PHASE_ORDER.indexOf(target_phase);

    if (targetIdx === currentIdx) {
      return NextResponse.json(
        { success: false, error: `La compétition est déjà à la phase "${PHASE_LABELS[target_phase]}"` },
        { status: 400 }
      );
    }

    // Autoriser uniquement la progression vers la phase suivante (ou retour arrière d'une phase)
    const phaseConfig = PHASE_CONFIG[currentPhase];
    const isAllowedForward = phaseConfig.allowedNext.includes(target_phase);
    const isAllowedBack = phaseConfig.allowedPrev.includes(target_phase);
    const allowForce = forceRequested && canForceTransition;

    if (!isAllowedForward && !isAllowedBack && !allowForce) {
      const allowed = [...phaseConfig.allowedNext, ...phaseConfig.allowedPrev]
        .map(p => PHASE_LABELS[p])
        .join(', ') || 'aucune';
      return NextResponse.json(
        {
          success: false,
          error: `Transition non autorisée depuis "${PHASE_LABELS[currentPhase]}". Transitions autorisées : ${allowed}`,
        },
        { status: 400 }
      );
    }

    // ── Vérification des prérequis (uniquement pour progression en avant) ─────
    let prerequisiteChecks: PrerequisiteCheck[] = [];
    if (targetIdx > currentIdx) {
      const { passed, checks } = await checkPrerequisites(supabase, competition_id, target_phase);
      prerequisiteChecks = checks;

      if (!passed && !allowForce) {
        const failedChecks = checks.filter(c => !c.passed);
        return NextResponse.json(
          {
            success: false,
            error: 'Prérequis non satisfaits',
            prerequisite_checks: checks,
            failed_checks: failedChecks.map(c => c.label),
          },
          { status: 422 }
        );
      }
    }

    // ── Mise à jour de l'état workflow ────────────────────────────────────────
    const newCompletedSteps = targetIdx > currentIdx
      ? [...new Set([...completedSteps, currentPhase])]
      : completedSteps.filter(s => PHASE_ORDER.indexOf(s) < targetIdx);

    const transitionedAt = new Date().toISOString();
    // Compare-and-set the phase so two concurrent requests cannot both
    // complete the same transition and dispatch duplicate lifecycle effects.
    const { data: transitionedState, error: updateError } = await supabase
      .from('competition_workflow_states')
      .update({
        phase: target_phase,
        completed_steps: newCompletedSteps,
        last_transition_at: transitionedAt,
        last_transition_by: user.id,
        notes: notes ?? null,
      })
      .eq('id', workflowStateId)
      .eq('phase', currentPhase)
      .select('id')
      .maybeSingle();

    if (updateError) {
      const liveScoreConflict = /score|combat|cl[oô]ture|résultat|resultat/i.test(updateError.message ?? '');
      return NextResponse.json(
        {
          success: false,
          error: liveScoreConflict
            ? updateError.message
            : 'Erreur lors de la mise à jour de l\'état workflow',
          ...(liveScoreConflict ? { code: 'LIVE_SCORE_CONFLICT' } : {}),
        },
        { status: liveScoreConflict ? 409 : 500 }
      );
    }
    if (!transitionedState) {
      return NextResponse.json(
        {
          success: false,
          error: 'Le cycle de la compétition a changé pendant cette opération. Rechargez son état avant de réessayer.',
          code: 'WORKFLOW_PHASE_CONFLICT',
        },
        { status: 409 }
      );
    }

    const restoreWorkflowTransition = () => restoreUnauditedWorkflowTransition(supabase, {
      stateId: workflowStateId!,
      insertedByThisRequest: insertedWorkflowState,
      transitionedAt,
      targetPhase: target_phase,
      previousState: workflowState
        ? {
            id: workflowState.id,
            phase: workflowState.phase ?? 'draft',
            completed_steps: workflowState.completed_steps ?? [],
            last_transition_at: workflowState.last_transition_at ?? null,
            last_transition_by: workflowState.last_transition_by ?? null,
            notes: workflowState.notes ?? null,
          }
        : null,
    });
    let resultPublicationSnapshot: Array<{ id: string; publish_status: string | null }> = [];
    let cassePublicationSnapshot: Array<{ id: string; published_at: string | null; published_by: string | null }> = [];

    // The workflow phase is the publication authority for discipline-specific
    // results. The generic table retains its existing publish_status field.
    if (target_phase === 'published' && targetIdx > currentIdx) {
      const [genericResults, poomsaeResults, casseResults] = await Promise.all([
        supabase
          .from('competition_final_results')
          .select('id, publish_status')
          .eq('competition_id', competition_id),
        supabase
          .from('poomsae_final_results')
          .select('id')
          .eq('competition_id', competition_id),
        supabase
          .from('casse_final_results')
          .select('id, published_at, published_by')
          .eq('competition_id', competition_id),
      ]);
      const resultReadError = genericResults.error ?? poomsaeResults.error ?? casseResults.error;
      const resultRows = genericResults.data ?? [];
      const hasPoomsaeResults = (poomsaeResults.data ?? []).length > 0;
      const casseResultRows = casseResults.data ?? [];
      const hasCasseResults = casseResultRows.length > 0;

      if (resultReadError || (!resultRows.length && !hasPoomsaeResults && !hasCasseResults)) {
        const recovery = await restoreWorkflowTransition();
        const detail = resultReadError?.message ?? 'Aucun résultat final enregistré';
        return NextResponse.json(
          {
            success: false,
            error: recovery.restored
              ? `Impossible de vérifier les résultats officiels; la transition a été annulée. ${detail}`
              : `Impossible de vérifier les résultats officiels et l’état du cycle doit être vérifié. ${detail}`,
            transition_applied: recovery.restored ? false : null,
            recovery: recovery.restored
              ? { status: 'rolled_back' }
              : {
                  status: 'manual_action_required',
                  phase_state: 'unknown',
                  competition_id,
                  previous_phase: currentPhase,
                  attempted_phase: target_phase,
                  detail: recovery.error,
                },
          },
          { status: resultReadError ? 500 : 422 },
        );
      }
      resultPublicationSnapshot = resultRows;
      cassePublicationSnapshot = casseResultRows;

      if (resultRows.length > 0) {
        const { data: publishedRows, error: publishError } = await supabase
          .from('competition_final_results')
          .update({ publish_status: 'published' })
          .eq('competition_id', competition_id)
          .select('id');

        if (publishError || !publishedRows?.length) {
          const recovery = await restoreWorkflowTransition();
          const detail = publishError?.message ?? 'Aucun résultat final générique n’a été mis à jour';
          return NextResponse.json(
            {
              success: false,
              error: recovery.restored
                ? `Impossible de publier les résultats officiels; la transition a été annulée. ${detail}`
                : `Impossible de publier les résultats officiels et l’état du cycle doit être vérifié. ${detail}`,
              transition_applied: recovery.restored ? false : null,
              recovery: recovery.restored
                ? { status: 'rolled_back' }
                : {
                    status: 'manual_action_required',
                    phase_state: 'unknown',
                    competition_id,
                    previous_phase: currentPhase,
                    attempted_phase: target_phase,
                    detail: recovery.error,
                  },
            },
            { status: publishError ? 500 : 422 },
          );
        }
      }

      if (casseResultRows.length > 0) {
        const { data: publishedCasseRows, error: cassePublishError } = await supabase
          .from('casse_final_results')
          .update({ published_at: new Date().toISOString(), published_by: user.id })
          .eq('competition_id', competition_id)
          .select('id');
        if (cassePublishError || publishedCasseRows?.length !== casseResultRows.length) {
          const recovery = await restoreWorkflowTransition();
          let rollbackError: string | null = null;
          if (recovery.restored) {
            for (const row of casseResultRows) {
              const { error } = await supabase
                .from('casse_final_results')
                .update({ published_at: row.published_at, published_by: row.published_by })
                .eq('id', row.id);
              if (error) {
                rollbackError = error.message;
                break;
              }
            }
            if (!rollbackError && resultRows.length > 0) {
              const statuses = new Map<string | null, string[]>();
              for (const row of resultPublicationSnapshot) {
                if (row.publish_status === 'published') continue;
                const ids = statuses.get(row.publish_status) ?? [];
                ids.push(row.id);
                statuses.set(row.publish_status, ids);
              }
              for (const [status, ids] of statuses) {
                let restoreQuery = supabase
                  .from('competition_final_results')
                  .update({ publish_status: status })
                  .in('id', ids);
                restoreQuery = status === null
                  ? restoreQuery.is('publish_status', 'published')
                  : restoreQuery.eq('publish_status', 'published');
                const { data: restoredRows, error } = await restoreQuery.select('id');
                if (error || restoredRows?.length !== ids.length) {
                  rollbackError = error?.message ?? 'Le statut des résultats génériques n’a pas été rétabli';
                  break;
                }
              }
            }
          }
          const fullyRestored = recovery.restored && !rollbackError;
          const detail = cassePublishError?.message
            ?? 'La publication de tous les résultats Casse n’a pas été confirmée';
          return NextResponse.json(
            {
              success: false,
              error: fullyRestored
                ? `Impossible de publier les résultats Casse; la transition a été annulée. ${detail}`
                : `La publication Casse a échoué et l’état doit être vérifié. ${rollbackError ?? recovery.error ?? detail}`,
              transition_applied: fullyRestored ? false : null,
              recovery: fullyRestored
                ? { status: 'rolled_back' }
                : { status: 'manual_action_required', competition_id, detail: rollbackError ?? recovery.error ?? detail },
            },
            { status: 500 },
          );
        }
      }
    }

    // ── Journal d'audit ───────────────────────────────────────────────────────
    let auditError: { message: string } | null = null;
    try {
      const { error } = await supabase.from('competition_workflow_audit_log').insert({
        competition_id,
        from_step: currentPhase,
        to_step: target_phase,
        transitioned_by: user.id,
        transitioned_at: transitionedAt,
        notes: notes ?? null,
        prerequisites_checked: prerequisiteChecks.reduce(
          (acc, c) => ({ ...acc, [c.key]: { passed: c.passed, detail: c.detail ?? '' } }),
          {}
        ),
        metadata: {
          user_email: user.email ?? '',
          completed_steps_after: newCompletedSteps,
          ...(forceRequested ? {
            forced: true,
            forced_by_role: isSuperAdmin ? 'super_admin' : userRole,
            force_reason: notes!.trim(),
          } : {}),
        },
      });
      auditError = error;
    } catch (error) {
      auditError = { message: error instanceof Error ? error.message : 'Unknown audit error' };
    }

    if (auditError) {
      const recovery = await restoreWorkflowTransition();
      let publicationRestoreError: string | null = null;
      if (recovery.restored && resultPublicationSnapshot.length > 0) {
        const statuses = new Map<string | null, string[]>();
        for (const row of resultPublicationSnapshot) {
          if (row.publish_status === 'published') continue;
          const ids = statuses.get(row.publish_status) ?? [];
          ids.push(row.id);
          statuses.set(row.publish_status, ids);
        }
        for (const [status, ids] of statuses) {
          let restoreQuery = supabase
            .from('competition_final_results')
            .update({ publish_status: status })
            .in('id', ids);
          restoreQuery = status === null
            ? restoreQuery.is('publish_status', 'published')
            : restoreQuery.eq('publish_status', 'published');
          const { data: restoredRows, error: statusError } = await restoreQuery.select('id');
          if (statusError || restoredRows?.length !== ids.length) {
            publicationRestoreError = statusError?.message ?? 'Le statut de tous les résultats n’a pas été rétabli';
            break;
          }
        }
      }
      if (recovery.restored && !publicationRestoreError && cassePublicationSnapshot.length > 0) {
        for (const row of cassePublicationSnapshot) {
          const { error } = await supabase
            .from('casse_final_results')
            .update({ published_at: row.published_at, published_by: row.published_by })
            .eq('id', row.id);
          if (error) {
            publicationRestoreError = error.message;
            break;
          }
        }
      }
      const fullyRestored = recovery.restored && !publicationRestoreError;

      return NextResponse.json(
        {
          success: false,
          error: fullyRestored
            ? 'Le journal d’audit n’a pas été enregistré; la transition et les statuts de publication ont été annulés.'
            : 'Le journal d’audit n’a pas été enregistré et l’état de la phase doit être vérifié.',
          audit_recorded: false,
          transition_applied: fullyRestored ? false : null,
          recovery: fullyRestored
            ? { status: 'rolled_back' }
            : {
                status: 'manual_action_required',
                phase_state: 'unknown',
                competition_id,
                previous_phase: currentPhase,
                attempted_phase: target_phase,
                detail: publicationRestoreError ?? recovery.error,
              },
        },
        { status: 500 },
      );
    }

    // ── Broadcast realtime via notification in-app ────────────────────────────
    const { data: competition } = await supabase
      .from('competitions')
      .select('name')
      .eq('id', competition_id)
      .maybeSingle();

    const competitionName = competition?.name ?? 'Compétition';
    const direction = targetIdx > currentIdx ? '→' : '←';

    const { data: staffProfiles } = await supabase
      .from('profiles')
      .select('id')
      .in('role', ['federation', 'ligue', 'staff', 'admin']);

    if (staffProfiles && staffProfiles.length > 0) {
      const notifRows = staffProfiles.map(p => ({
        user_id: p.id,
        title: `🔄 Workflow mis à jour — ${competitionName}`,
        message: `Phase ${direction} : ${PHASE_LABELS[currentPhase]} → ${PHASE_LABELS[target_phase]}`,
        type: 'info',
        is_read: false,
        created_at: new Date().toISOString(),
      }));
      await supabase.from('notifications').insert(notifRows);
    }

    // ── Auto-seed brackets when transitioning to 'draws' ─────────────────────
    let autoSeedResult: {
      generated?: Array<{ category: string; participants_count: number; bracket_type: string }>;
      skipped?: string[];
      errors?: Array<{ category: string; error: string }>;
      message?: string;
      error?: string;
    } | null = null;

    if (target_phase === 'draws' && targetIdx > currentIdx) {
      try {
        const [genericEntries, poomsaeEntries, casseEntries] = await Promise.all([
          supabase
            .from('athlete_competition_entries')
            .select('id', { count: 'exact', head: true })
            .eq('competition_id', competition_id)
            .eq('admin_approval_status', 'approved'),
          supabase
            .from('poomsae_registrations')
            .select('id', { count: 'exact', head: true })
            .eq('competition_id', competition_id)
            .eq('registration_status', 'approved'),
          supabase
            .from('casse_registrations')
            .select('id', { count: 'exact', head: true })
            .eq('competition_id', competition_id)
            .eq('registration_status', 'approved'),
        ]);
        const drawReadError = genericEntries.error ?? poomsaeEntries.error ?? casseEntries.error;
        if (drawReadError) {
          autoSeedResult = { error: `Impossible de vérifier les inscriptions approuvées : ${drawReadError.message}` };
        } else if ((genericEntries.count ?? 0) === 0
          && ((poomsaeEntries.count ?? 0) > 0 || (casseEntries.count ?? 0) > 0)) {
          autoSeedResult = {
            message: 'Les tirages Poomsae et Casse se préparent dans leurs pages dédiées aux appariements.',
            skipped: ['Aucune inscription Kyorugi à tirer automatiquement'],
          };
        } else {
          const seedRes = await runWorkflowEffect(req, '/competition/auto-seed-brackets', { competition_id });
          if (seedRes.ok) {
            autoSeedResult = await seedRes.json();
          } else {
            const errBody = await seedRes.json().catch(() => ({}));
            autoSeedResult = { error: errBody.error ?? 'Erreur lors de l\'auto-génération des brackets' };
          }
        }
      } catch (seedErr) {
        autoSeedResult = { error: seedErr instanceof Error ? seedErr.message : 'Erreur auto-seed' };
      }
    }

    // ── Auto-distribute tatami matches when transitioning to 'tatami' ─────────
    let autoTatamiResult: {
      generated?: Array<{ category: string; matches_scheduled: number; rounds: number; tatamis_used: number[] }>;
      skipped?: string[];
      errors?: Array<{ category: string; error: string }>;
      message?: string;
      error?: string;
      total_slots?: number;
      tatami_count?: number;
      recovery_interval_minutes?: number;
      schedule_window?: { start: string; end: string; duration_hours: number } | null;
    } | null = null;

    if (target_phase === 'tatami' && targetIdx > currentIdx) {
      try {
        const [genericDraws, poomsaePairings, cassePairings] = await Promise.all([
          supabase
            .from('competition_brackets')
            .select('id', { count: 'exact', head: true })
            .eq('competition_id', competition_id),
          supabase
            .from('poomsae_match_pairings')
            .select('id', { count: 'exact', head: true })
            .eq('competition_id', competition_id),
          supabase
            .from('casse_match_pairings')
            .select('id', { count: 'exact', head: true })
            .eq('competition_id', competition_id),
        ]);
        const scheduleReadError = genericDraws.error ?? poomsaePairings.error ?? cassePairings.error;
        if (scheduleReadError) {
          autoTatamiResult = {
            error: `Impossible de vérifier les tirages avant la planification : ${scheduleReadError.message}`,
          };
        } else if ((genericDraws.count ?? 0) === 0
          && ((poomsaePairings.count ?? 0) > 0 || (cassePairings.count ?? 0) > 0)) {
          autoTatamiResult = {
            message: 'Les passages Poomsae et Casse conservent les créneaux et tatamis définis dans leurs appariements.',
            skipped: ['Aucun tirage Kyorugi à redistribuer'],
            total_slots: (poomsaePairings.count ?? 0) + (cassePairings.count ?? 0),
          };
        } else {
          const tatamiRes = await runWorkflowEffect(req, '/competition/auto-distribute-tatami', { competition_id });
          if (tatamiRes.ok) {
            autoTatamiResult = await tatamiRes.json();
          } else {
            const errBody = await tatamiRes.json().catch(() => ({}));
            autoTatamiResult = { error: errBody.error ?? 'Erreur lors de la distribution automatique des tatamis' };
          }
        }
      } catch (tatamiErr) {
        autoTatamiResult = { error: tatamiErr instanceof Error ? tatamiErr.message : 'Erreur auto-distribution tatami' };
      }
    }

    // ── Dispatch phase transition emails to clubs and staff ───────────────────
    let emailDispatchResult: {
      sent?: number;
      failed?: number;
      recipients_count?: number;
      skipped?: boolean;
      reason?: string;
      error?: string;
    } | null = null;

    if (targetIdx > currentIdx) {
      try {
        const emailRes = await runWorkflowEffect(req, '/email/competition-phase-transition', {
            competition_id,
            from_phase: currentPhase,
            to_phase: target_phase,
            competition_name: competitionName,
            notes: notes ?? null,
          });
        if (emailRes.ok) {
          emailDispatchResult = await emailRes.json();
        } else {
          const errBody = await emailRes.json().catch(() => ({}));
          emailDispatchResult = { error: errBody.error ?? 'Erreur lors de l\'envoi des emails de transition' };
        }
      } catch (emailErr) {
        emailDispatchResult = { error: emailErr instanceof Error ? emailErr.message : 'Erreur email dispatch' };
      }
    }

    // ── Calcul automatique du palmarès clubs lors de la publication ───────────
    let clubRankingsResult: {
      clubs_count?: number;
      top_clubs?: Array<{ rank: number; club: string; gold: number; silver: number; bronze: number; points: number }>;
      message?: string;
      published_at?: string;
      error?: string;
    } | null = null;

    if (target_phase === 'results' && targetIdx > currentIdx) {
      try {
        const rankingsRes = await runWorkflowEffect(req, '/competition/compute-club-rankings', { competition_id });
        if (rankingsRes.ok) {
          clubRankingsResult = await rankingsRes.json();
        } else {
          const errBody = await rankingsRes.json().catch(() => ({}));
          clubRankingsResult = { error: errBody.error ?? 'Erreur lors du calcul du palmarès clubs' };
        }
      } catch (rankingsErr) {
        clubRankingsResult = { error: rankingsErr instanceof Error ? rankingsErr.message : 'Erreur calcul palmarès' };
      }
    }

    // ── Mise à jour automatique du classement fédéral lors de la PUBLICATION ──
    // Déclenché sur la transition vers 'published' (et non 'results')
    let federalRankingsResult: {
      rows_snapshotted?: number;
      athletes_ranked?: number;
      top_rankings?: Array<{ rank: number; athlete: string; club: string | null; points: number }>;
      message?: string;
      computed_at?: string;
      skipped?: boolean;
      error?: string;
    } | null = null;

    if (target_phase === 'published' && targetIdx > currentIdx) {
      try {
        const federalRes = await runWorkflowEffect(req, '/competition/compute-federal-rankings', { competition_id });
        if (federalRes.ok) {
          federalRankingsResult = await federalRes.json();
        } else {
          const errBody = await federalRes.json().catch(() => ({}));
          federalRankingsResult = { error: errBody.error ?? 'Erreur lors de la mise à jour du classement fédéral' };
        }
      } catch (federalErr) {
        federalRankingsResult = { error: federalErr instanceof Error ? federalErr.message : 'Erreur classement fédéral' };
      }
    }

    // ── Appel automatique à workflow-step-notify après chaque transition réussie ──
    // Mappe les phases vers les steps de notification
    const PHASE_TO_NOTIFY_STEP: Partial<Record<CompetitionPhase, string>> = {
      open:      'enrollment',
      closed:    'validation',
      draws:     'draws',
      tatami:    'tatami',
      scoring:   'scoring',
      published: 'results',
    };

    let workflowNotifyResult: {
      notifications_sent?: number;
      emails_sent?: number;
      message?: string;
      skipped?: boolean;
      error?: string;
    } | null = null;

    const notifyStep = PHASE_TO_NOTIFY_STEP[target_phase];
    if (notifyStep && targetIdx > currentIdx) {
      try {
        const notifyRes = await runWorkflowEffect(req, '/competition/workflow-step-notify', {
            competition_id,
            competition_name: competitionName,
            step: notifyStep,
            triggered_by: user.email ?? user.id,
          });
        if (notifyRes.ok) {
          workflowNotifyResult = await notifyRes.json();
        } else {
          const errBody = await notifyRes.json().catch(() => ({}));
          workflowNotifyResult = { error: errBody.error ?? 'Erreur lors de l\'envoi des notifications de phase' };
        }
      } catch (notifyErr) {
        workflowNotifyResult = { error: notifyErr instanceof Error ? notifyErr.message : 'Erreur workflow-step-notify' };
      }
    }

    return NextResponse.json({
      success: true,
      from_phase: currentPhase,
      to_phase: target_phase,
      from_phase_label: PHASE_LABELS[currentPhase],
      to_phase_label: PHASE_LABELS[target_phase],
      // Legacy aliases for backward compat
      from_step: currentPhase,
      to_step: target_phase,
      from_step_label: PHASE_LABELS[currentPhase],
      to_step_label: PHASE_LABELS[target_phase],
      completed_steps: newCompletedSteps,
      prerequisite_checks: prerequisiteChecks,
      message: `Transition effectuée : ${PHASE_LABELS[currentPhase]} ${direction} ${PHASE_LABELS[target_phase]}`,
      auto_seed: autoSeedResult,
      auto_tatami: autoTatamiResult,
      email_dispatch: emailDispatchResult,
      club_rankings: clubRankingsResult,
      federal_rankings: federalRankingsResult,
      workflow_notify: workflowNotifyResult,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    console.error('[workflow-transition] Error:', message);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
