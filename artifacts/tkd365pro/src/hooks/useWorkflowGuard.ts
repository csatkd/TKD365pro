'use client';
import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';

export type WorkflowStep = 'enrollment' | 'validation' | 'draws' | 'tatami' | 'scoring' | 'results';

const STEP_ORDER: WorkflowStep[] = ['enrollment', 'validation', 'draws', 'tatami', 'scoring', 'results'];

const STEP_LABELS: Record<WorkflowStep, string> = {
  enrollment: 'Inscriptions',
  validation: 'Validation des paiements',
  draws: 'Tirages au sort',
  tatami: 'Planification des tatamis',
  scoring: 'Saisie des scores',
  results: 'Résultats finaux',
};

export interface WorkflowGuardResult {
  /** true when the competition has no workflow state yet (not blocking) */
  noWorkflowState: boolean;
  /** true when all required prior steps are completed */
  isUnlocked: boolean;
  /** list of step keys that are still missing */
  missingSteps: WorkflowStep[];
  /** human-readable labels for missing steps */
  missingStepLabels: string[];
  /** the current step recorded in the DB */
  dbCurrentStep: WorkflowStep | null;
  /** completed steps recorded in the DB */
  dbCompletedSteps: WorkflowStep[];
  loading: boolean;
  refresh: () => void;
}

/**
 * useWorkflowGuard
 *
 * @param competitionId  – the selected competition UUID (empty string = skip check)
 * @param requiredSteps  – steps that MUST be completed before this page is usable
 *                         e.g. ['enrollment', 'validation'] for draws
 */
export function useWorkflowGuard(
  competitionId: string,
  requiredSteps: WorkflowStep[]
): WorkflowGuardResult {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [noWorkflowState, setNoWorkflowState] = useState(false);
  const [dbCurrentStep, setDbCurrentStep] = useState<WorkflowStep | null>(null);
  const [dbCompletedSteps, setDbCompletedSteps] = useState<WorkflowStep[]>([]);

  const fetchState = useCallback(async () => {
    if (!competitionId) {
      setNoWorkflowState(false);
      setDbCurrentStep(null);
      setDbCompletedSteps([]);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from('competition_workflow_states')
      .select('current_step, completed_steps')
      .eq('competition_id', competitionId)
      .maybeSingle();

    if (error || !data) {
      // No workflow state row → treat as unlocked (legacy competitions)
      setNoWorkflowState(true);
      setDbCurrentStep(null);
      setDbCompletedSteps([]);
    } else {
      setNoWorkflowState(false);
      setDbCurrentStep(data.current_step as WorkflowStep);
      setDbCompletedSteps((data.completed_steps ?? []) as WorkflowStep[]);
    }
    setLoading(false);
  }, [competitionId]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  // A step is considered "done" if it appears in completed_steps OR if the
  // current_step index is strictly greater than that step's index.
  const isStepDone = useCallback(
    (step: WorkflowStep): boolean => {
      if (noWorkflowState) return true; // no state → don't block
      if (dbCompletedSteps.includes(step)) return true;
      if (dbCurrentStep) {
        const currentIdx = STEP_ORDER.indexOf(dbCurrentStep);
        const stepIdx = STEP_ORDER.indexOf(step);
        return currentIdx > stepIdx;
      }
      return false;
    },
    [noWorkflowState, dbCompletedSteps, dbCurrentStep]
  );

  const missingSteps = requiredSteps.filter(s => !isStepDone(s));
  const isUnlocked = noWorkflowState || missingSteps.length === 0;
  const missingStepLabels = missingSteps.map(s => STEP_LABELS[s]);

  return {
    noWorkflowState,
    isUnlocked,
    missingSteps,
    missingStepLabels,
    dbCurrentStep,
    dbCompletedSteps,
    loading,
    refresh: fetchState,
  };
}
