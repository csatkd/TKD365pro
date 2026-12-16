import { PHASE_ORDER, type CompetitionPhase } from './competitionStateMachine';

export type CompetitionWorkflowStep =
  | 'enrollment'
  | 'validation'
  | 'draws'
  | 'tatami'
  | 'scoring'
  | 'results';

const STEP_COMPLETION_PHASE: Record<CompetitionWorkflowStep, CompetitionPhase> = {
  enrollment: 'closed',
  validation: 'draws',
  draws: 'tatami',
  tatami: 'scoring',
  scoring: 'results',
  results: 'published',
};

export function completedStepsForPhase(phase: string | null | undefined): CompetitionWorkflowStep[] {
  if (!phase || !PHASE_ORDER.includes(phase as CompetitionPhase)) return [];
  const currentIndex = PHASE_ORDER.indexOf(phase as CompetitionPhase);
  return (Object.keys(STEP_COMPLETION_PHASE) as CompetitionWorkflowStep[])
    .filter(step => currentIndex >= PHASE_ORDER.indexOf(STEP_COMPLETION_PHASE[step]));
}

export function getWorkflowGuardState(
  phase: string | null | undefined,
  requiredSteps: CompetitionWorkflowStep[],
  unavailableReason?: string | null,
): {
  isUnlocked: boolean;
  missingSteps: CompetitionWorkflowStep[];
  missingStepLabels: string[];
} {
  const stepLabels: Record<CompetitionWorkflowStep, string> = {
    enrollment: 'Inscriptions',
    validation: 'Validation des paiements',
    draws: 'Tirages au sort',
    tatami: 'Planification des tatamis',
    scoring: 'Saisie des scores',
    results: 'Résultats finaux',
  };
  const missingSteps = requiredSteps.filter(step => !completedStepsForPhase(phase).includes(step));
  const missingStepLabels = unavailableReason
    ? [unavailableReason]
    : missingSteps.map(step => stepLabels[step]);

  return {
    isUnlocked: !unavailableReason && missingSteps.length === 0,
    missingSteps,
    missingStepLabels,
  };
}
