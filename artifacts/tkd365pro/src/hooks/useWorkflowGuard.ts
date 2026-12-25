'use client';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { PHASE_ORDER, type CompetitionPhase } from '@/lib/competitionStateMachine';
import {
  completedStepsForPhase,
  getWorkflowGuardState,
  type CompetitionWorkflowStep,
} from '@/lib/competitionWorkflowProgress';

export type WorkflowStep = CompetitionWorkflowStep;

export interface WorkflowGuardResult {
  /** true when the competition has no workflow state; it remains blocked until initialized */
  noWorkflowState: boolean;
  /** true when all required prior steps are completed */
  isUnlocked: boolean;
  /** list of step keys that are still missing */
  missingSteps: WorkflowStep[];
  /** human-readable labels for missing steps */
  missingStepLabels: string[];
  /** the current formal phase recorded in the DB */
  dbCurrentStep: string | null;
  /** completed steps recorded in the DB */
  dbCompletedSteps: WorkflowStep[];
  loading: boolean;
  loadError: string | null;
  refresh: () => Promise<void>;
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
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(false);
  const [noWorkflowState, setNoWorkflowState] = useState(false);
  const [dbCurrentStep, setDbCurrentStep] = useState<string | null>(null);
  const [dbCompletedSteps, setDbCompletedSteps] = useState<WorkflowStep[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const fetchState = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (!competitionId) {
      setLoading(false);
      setNoWorkflowState(false);
      setDbCurrentStep(null);
      setDbCompletedSteps([]);
      setLoadError(null);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competition_workflow_states')
        .select('phase')
        .eq('competition_id', competitionId)
        .maybeSingle();

      if (requestId !== requestIdRef.current) return;

      if (error) {
        setNoWorkflowState(false);
        setDbCurrentStep(null);
        setDbCompletedSteps([]);
        setLoadError(`Impossible de vérifier le cycle : ${error.message}`);
      } else if (!data) {
        setNoWorkflowState(true);
        setDbCurrentStep(null);
        setDbCompletedSteps([]);
        setLoadError('Le cycle de cette compétition n’est pas initialisé.');
      } else {
        const phase = typeof data.phase === 'string' ? data.phase : null;
        if (!phase || !PHASE_ORDER.includes(phase as CompetitionPhase)) {
          setNoWorkflowState(false);
          setDbCurrentStep(null);
          setDbCompletedSteps([]);
          setLoadError('La phase enregistrée pour cette compétition est inconnue.');
        } else {
          setNoWorkflowState(false);
          setDbCurrentStep(phase);
          setDbCompletedSteps(completedStepsForPhase(phase));
          setLoadError(null);
        }
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setNoWorkflowState(false);
      setDbCurrentStep(null);
      setDbCompletedSteps([]);
      setLoadError(`Impossible de vérifier le cycle : ${error instanceof Error ? error.message : 'erreur inconnue'}`);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [competitionId, supabase]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const guardState = getWorkflowGuardState(
    dbCurrentStep,
    requiredSteps,
    loadError ?? (noWorkflowState ? 'Le cycle de cette compétition n’est pas initialisé.' : null),
  );
  const missingSteps = guardState.missingSteps;
  const isUnlocked = guardState.isUnlocked;
  const missingStepLabels = guardState.missingStepLabels;

  return {
    noWorkflowState,
    isUnlocked,
    missingSteps,
    missingStepLabels,
    dbCurrentStep,
    dbCompletedSteps,
    loading,
    loadError,
    refresh: fetchState,
  };
}
