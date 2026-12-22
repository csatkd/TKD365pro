/**
 * Competition Workflow State Machine
 *
 * Phases: draft → open → closed → draws → tatami → scoring → results → published
 *
 * Each phase has:
 *  - allowed transitions (forward + optional rollback)
 *  - guard functions that validate prerequisites before a transition
 *  - metadata (label, description, color, icon name)
 */

// ─── Phase definitions ────────────────────────────────────────────────────────

export type CompetitionPhase =
  | 'draft' |'open' |'closed' |'draws' |'tatami' |'scoring' |'results' |'published' |'archived';

export const PHASE_ORDER: CompetitionPhase[] = [
  'draft',
  'open',
  'closed',
  'draws',
  'tatami',
  'scoring',
  'results',
  'published',
  'archived',
];

export interface PhaseConfig {
  key: CompetitionPhase;
  label: string;
  shortLabel: string;
  description: string;
  color: string;          // Tailwind bg/text classes
  badgeColor: string;     // badge variant
  iconName: string;       // lucide icon name
  /** Phases this phase can transition TO */
  allowedNext: CompetitionPhase[];
  /** Phases this phase can roll back TO (empty = no rollback) */
  allowedPrev: CompetitionPhase[];
}

export const PHASE_CONFIG: Record<CompetitionPhase, PhaseConfig> = {
  draft: {
    key: 'draft',
    label: 'Brouillon',
    shortLabel: 'Brouillon',
    description: 'Compétition en cours de configuration. Pas encore visible par les athlètes.',
    color: 'bg-slate-100 text-slate-700',
    badgeColor: 'slate',
    iconName: 'FileEdit',
    allowedNext: ['open'],
    allowedPrev: [],
  },
  open: {
    key: 'open',
    label: 'Inscriptions ouvertes',
    shortLabel: 'Ouvert',
    description: 'Les inscriptions sont ouvertes. Les athlètes peuvent s\'inscrire.',
    color: 'bg-green-100 text-green-700',
    badgeColor: 'green',
    iconName: 'DoorOpen',
    allowedNext: ['closed'],
    allowedPrev: ['draft'],
  },
  closed: {
    key: 'closed',
    label: 'Inscriptions clôturées',
    shortLabel: 'Clôturé',
    description: 'Les inscriptions sont fermées. En attente de validation et tirages.',
    color: 'bg-orange-100 text-orange-700',
    badgeColor: 'orange',
    iconName: 'DoorClosed',
    allowedNext: ['draws'],
    allowedPrev: ['open'],
  },
  draws: {
    key: 'draws',
    label: 'Tirages au sort',
    shortLabel: 'Tirages',
    description: 'Génération et publication des tableaux de compétition.',
    color: 'bg-purple-100 text-purple-700',
    badgeColor: 'purple',
    iconName: 'Shuffle',
    allowedNext: ['tatami'],
    allowedPrev: ['closed'],
  },
  tatami: {
    key: 'tatami',
    label: 'Planification tatamis',
    shortLabel: 'Tatamis',
    description: 'Affectation des matchs aux tatamis et créneaux horaires.',
    color: 'bg-blue-100 text-blue-700',
    badgeColor: 'blue',
    iconName: 'Grid3X3',
    allowedNext: ['scoring'],
    allowedPrev: ['draws'],
  },
  scoring: {
    key: 'scoring',
    label: 'Saisie des scores',
    shortLabel: 'Scores',
    description: 'Compétition en cours. Arbitrage et saisie des scores en direct.',
    color: 'bg-red-100 text-red-700',
    badgeColor: 'red',
    iconName: 'Swords',
    allowedNext: ['results'],
    allowedPrev: ['tatami'],
  },
  results: {
    key: 'results',
    label: 'Validation des résultats',
    shortLabel: 'Résultats',
    description: 'Vérification et validation des résultats finaux avant publication.',
    color: 'bg-amber-100 text-amber-700',
    badgeColor: 'amber',
    iconName: 'ClipboardCheck',
    allowedNext: ['published'],
    allowedPrev: ['scoring'],
  },
  published: {
    key: 'published',
    label: 'Résultats publiés',
    shortLabel: 'Publié',
    description: 'Résultats officiels publiés. Compétition terminée.',
    color: 'bg-emerald-100 text-emerald-700',
    badgeColor: 'emerald',
    iconName: 'Trophy',
    allowedNext: ['archived'],
    allowedPrev: ['results'],
  },
  archived: {
    key: 'archived',
    label: 'Archivée',
    shortLabel: 'Archivé',
    description: 'Compétition archivée. Snapshot immuable des résultats, statistiques et participants capturé.',
    color: 'bg-slate-100 text-slate-600',
    badgeColor: 'slate',
    iconName: 'Archive',
    allowedNext: [],
    allowedPrev: [],
  },
};

// ─── Guard definitions ────────────────────────────────────────────────────────

export interface GuardCheck {
  key: string;
  label: string;
  passed: boolean;
  detail?: string;
  blocking: boolean; // false = warning only
}

export interface GuardResult {
  canTransition: boolean;
  checks: GuardCheck[];
  blockingFailures: GuardCheck[];
  warnings: GuardCheck[];
}

/**
 * Client-side guard evaluation (uses pre-fetched stats).
 * Server-side guards are enforced in the API route.
 */
export function evaluateGuards(
  from: CompetitionPhase,
  to: CompetitionPhase,
  stats: CompetitionWorkflowStats
): GuardResult {
  const checks: GuardCheck[] = [];

  // ── Guard: direction must be allowed ─────────────────────────────────────
  const config = PHASE_CONFIG[from];
  const isAllowedForward = config.allowedNext.includes(to);
  const isAllowedBack = config.allowedPrev.includes(to);

  if (!isAllowedForward && !isAllowedBack) {
    checks.push({
      key: 'transition_allowed',
      label: `Transition ${from} → ${to} non autorisée`,
      passed: false,
      detail: `Transitions autorisées depuis "${PHASE_CONFIG[from].label}" : ${[...config.allowedNext, ...config.allowedPrev].map(p => PHASE_CONFIG[p].label).join(', ') || 'aucune'}`,
      blocking: true,
    });
    return buildResult(checks);
  }

  // ── Stats must load completely; a failed read never counts as zero ───────
  if (stats.loadError) {
    checks.push({
      key: 'stats_loaded',
      label: 'Données de contrôle chargées',
      passed: false,
      detail: stats.loadError,
      blocking: true,
    });
  }

  // ── Guards for specific transitions ──────────────────────────────────────

  if (to === 'open') {
    checks.push({
      key: 'has_categories',
      label: 'Au moins une catégorie définie',
      passed: (stats.categoriesCount ?? 0) > 0,
      detail: `${stats.categoriesCount ?? 0} catégorie(s)`,
      blocking: true,
    });
    checks.push({
      key: 'has_registration_deadline',
      label: 'Date limite d\'inscription définie',
      passed: !!stats.registrationDeadline,
      detail: stats.registrationDeadline
        ? `Deadline : ${new Date(stats.registrationDeadline).toLocaleDateString('fr-FR')}`
        : 'Aucune date limite définie',
      blocking: false,
    });
  }

  if (to === 'closed') {
    checks.push({
      key: 'has_registrations',
      label: 'Au moins une inscription reçue',
      passed: (stats.totalRegistrations ?? 0) > 0,
      detail: `${stats.totalRegistrations ?? 0} inscription(s)`,
      blocking: true,
    });
    checks.push({
      key: 'min_participants',
      label: 'Nombre minimum de participants atteint',
      passed: (stats.approvedRegistrations ?? 0) >= 2,
      detail: `${stats.approvedRegistrations ?? 0} inscription(s) approuvée(s)`,
      blocking: false,
    });
  }

  if (to === 'draws') {
    checks.push({
      key: 'no_pending_approvals',
      label: 'Aucune inscription en attente d\'approbation',
      passed: (stats.pendingApprovals ?? 0) === 0,
      detail: `${stats.pendingApprovals ?? 0} inscription(s) en attente`,
      blocking: true,
    });
    checks.push({
      key: 'has_approved_registrations',
      label: 'Inscriptions approuvées présentes',
      passed: (stats.approvedRegistrations ?? 0) >= 2,
      detail: `${stats.approvedRegistrations ?? 0} inscription(s) approuvée(s)`,
      blocking: true,
    });
    checks.push({
      key: 'no_pending_payments',
      label: 'Aucun paiement public en attente de validation',
      passed: (stats.pendingPublicPayments ?? 0) === 0,
      detail: `${stats.pendingPublicPayments ?? 0} paiement(s) public(s) en attente`,
      blocking: true,
    });

    // Guard pesée Kyorugi — obligatoire avant génération des brackets
    if ((stats.kyorugiAthletesTotal ?? 0) > 0) {
      checks.push({
        key: 'kyorugi_weigh_in_completed',
        label: 'Pesée complétée pour tous les athlètes Kyorugi',
        passed: (stats.kyorugiPendingWeighIn ?? 0) === 0,
        detail: (stats.kyorugiPendingWeighIn ?? 0) === 0
          ? `Pesée complétée pour ${stats.kyorugiAthletesTotal} athlète(s) Kyorugi`
          : `${stats.kyorugiPendingWeighIn} athlète(s) Kyorugi sans pesée complétée`,
        blocking: true,
      });

      checks.push({
        key: 'kyorugi_weight_category_compliance',
        label: 'Conformité catégorie de poids — aucun athlète Kyorugi hors catégorie',
        passed: (stats.kyorugiFailedWeighIn ?? 0) === 0,
        detail: (stats.kyorugiFailedWeighIn ?? 0) === 0
          ? 'Tous les athlètes Kyorugi sont conformes à leur catégorie de poids'
          : `${stats.kyorugiFailedWeighIn} athlète(s) Kyorugi hors catégorie de poids`,
        blocking: true,
      });
    }
  }

  if (to === 'tatami') {
    checks.push({
      key: 'draws_published',
      label: 'Tirages au sort publiés',
      passed: (stats.drawsPublished ?? 0) > 0,
      detail: `${stats.drawsPublished ?? 0} tirage(s) publié(s)`,
      blocking: true,
    });
  }

  if (to === 'scoring') {
    checks.push({
      key: 'tatami_scheduled',
      label: 'Matchs planifiés sur les tatamis',
      passed: (stats.tatamiSlotsCount ?? 0) > 0,
      detail: `${stats.tatamiSlotsCount ?? 0} créneau(x) planifié(s)`,
      blocking: true,
    });

    // Guard arbitre confirmé sur chaque tatami
    checks.push({
      key: 'all_tatamis_have_confirmed_referee',
      label: 'Arbitre confirmé sur chaque tatami',
      passed: (stats.tatamiWithoutReferee ?? 0) === 0,
      detail: (stats.tatamiWithoutReferee ?? 0) === 0
        ? 'Tous les tatamis ont un arbitre confirmé'
        : `${stats.tatamiWithoutReferee} tatami(s) sans arbitre confirmé`,
      blocking: true,
    });
  }

  if (to === 'results') {
    const matchSourcesPresent = (stats.matchesTotal ?? 0) > 0 || (stats.pairingsTotal ?? 0) > 0;
    const completedPairings = Math.max(0, (stats.pairingsTotal ?? 0) - (stats.unfinishedPairings ?? 0));
    const matchSourcesComplete =
      ((stats.matchesTotal ?? 0) === 0 || stats.matchesCompleted === stats.matchesTotal) &&
      (stats.unfinishedPairings ?? 0) === 0;
    checks.push({
      key: 'matches_in_progress',
      label: 'Des matchs ont été joués',
      passed: (stats.matchesCompleted ?? 0) > 0 || completedPairings > 0,
      detail: `${stats.matchesCompleted ?? 0}/${stats.matchesTotal ?? 0} match(s) complété(s); ${completedPairings} tableau(x) terminé(s)`,
      blocking: false,
    });
    checks.push({
      key: 'all_matches_scored',
      label: 'Tous les matchs scorés',
      passed: matchSourcesPresent && matchSourcesComplete,
      detail: matchSourcesComplete
        ? `${stats.matchesCompleted ?? 0}/${stats.matchesTotal ?? 0} combats terminés; ${stats.pairingsTotal ?? 0} tableau(x) contrôlé(s)`
        : `${stats.matchesCompleted ?? 0}/${stats.matchesTotal ?? 0} combats terminés; ${stats.unfinishedPairings ?? 0} combat(s) ouvert(s) dans les tableaux`,
      blocking: true, // matches the server prerequisite: every bout must be finished or cancelled
    });
    checks.push({
      key: 'pairings_closed',
      label: 'Tableaux de combat clôturés',
      passed: (stats.unfinishedPairings ?? 0) === 0,
      detail: (stats.unfinishedPairings ?? 0) === 0
        ? 'Aucun tableau ne contient de combat ouvert'
        : `${stats.unfinishedPairings} combat(s) restent ouverts dans les tableaux`,
      blocking: true,
    });
  }

  if (to === 'published') {
    checks.push({
      key: 'results_validated',
      label: 'Résultats validés',
      passed: (stats.resultsPublished ?? false) || (stats.matchesCompleted ?? 0) > 0,
      detail: stats.resultsPublished ? 'Résultats marqués comme validés' : 'Résultats non encore validés',
      blocking: false,
    });
  }

  if (to === 'archived') {
    checks.push({
      key: 'competition_published',
      label: 'Compétition dans l\'état publié',
      passed: true, // enforced at page level
      detail: 'La compétition doit être publiée avant archivage',
      blocking: false,
    });
    checks.push({
      key: 'snapshot_ready',
      label: 'Snapshot des résultats disponible',
      passed: (stats.matchesCompleted ?? 0) > 0 || (stats.resultsPublished ?? false),
      detail: 'Les résultats finaux doivent être enregistrés',
      blocking: false,
    });
  }

  return buildResult(checks);
}

function buildResult(checks: GuardCheck[]): GuardResult {
  const blockingFailures = checks.filter(c => !c.passed && c.blocking);
  const warnings = checks.filter(c => !c.passed && !c.blocking);
  return {
    canTransition: blockingFailures.length === 0,
    checks,
    blockingFailures,
    warnings,
  };
}

// ─── Stats interface (fetched from DB) ───────────────────────────────────────

export interface CompetitionWorkflowStats {
  categoriesCount?: number;
  registrationDeadline?: string | null;
  totalRegistrations?: number;
  approvedRegistrations?: number;
  pendingApprovals?: number;
  pendingPublicPayments?: number;
  drawsPublished?: number;
  tatamiSlotsCount?: number;
  matchesTotal?: number;
  matchesCompleted?: number;
  pairingsTotal?: number;
  unfinishedPairings?: number;
  resultsPublished?: boolean;
  /** Kyorugi weigh-in stats — used for closed → draws guard */
  kyorugiAthletesTotal?: number;
  kyorugiPendingWeighIn?: number;
  kyorugiFailedWeighIn?: number;
  tatamiWithoutReferee?: number;
  /** Set when a stats query failed; blocks every transition until reloaded. */
  loadError?: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getPhaseIndex(phase: CompetitionPhase): number {
  return PHASE_ORDER.indexOf(phase);
}

export function isPhaseCompleted(
  phase: CompetitionPhase,
  currentPhase: CompetitionPhase
): boolean {
  return getPhaseIndex(phase) < getPhaseIndex(currentPhase);
}

export function isPhaseActive(
  phase: CompetitionPhase,
  currentPhase: CompetitionPhase
): boolean {
  return phase === currentPhase;
}

export function getNextPhase(current: CompetitionPhase): CompetitionPhase | null {
  const cfg = PHASE_CONFIG[current];
  return cfg.allowedNext[0] ?? null;
}

export function getPrevPhase(current: CompetitionPhase): CompetitionPhase | null {
  const cfg = PHASE_CONFIG[current];
  return cfg.allowedPrev[0] ?? null;
}
