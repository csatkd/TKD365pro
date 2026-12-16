type WorkflowStateSnapshot = {
  id: string;
  phase: string;
  completed_steps: unknown;
  last_transition_at: string | null;
  last_transition_by: string | null;
  notes: string | null;
};

type SupabaseLike = {
  from(table: string): any;
};

/**
 * Restore only the exact workflow row written by the failed transition.
 * The phase and timestamp filters prevent the compensation from overwriting
 * a later transition made by another request.
 */
export async function restoreUnauditedWorkflowTransition(
  supabase: SupabaseLike,
  options: {
    stateId: string;
    insertedByThisRequest: boolean;
    transitionedAt: string;
    targetPhase: string;
    previousState: WorkflowStateSnapshot | null;
  },
): Promise<{ restored: boolean; error: string | null }> {
  try {
    let query = supabase.from('competition_workflow_states');

    if (options.insertedByThisRequest) {
      query = query
        .delete()
        .eq('id', options.stateId)
        .eq('phase', options.targetPhase)
        .eq('last_transition_at', options.transitionedAt);
    } else {
      if (!options.previousState) {
        return { restored: false, error: 'Previous workflow state is unavailable' };
      }

      query = query
        .update({
          phase: options.previousState.phase,
          completed_steps: options.previousState.completed_steps,
          last_transition_at: options.previousState.last_transition_at,
          last_transition_by: options.previousState.last_transition_by,
          notes: options.previousState.notes,
        })
        .eq('id', options.stateId)
        .eq('phase', options.targetPhase)
        .eq('last_transition_at', options.transitionedAt);
    }

    const { data, error } = await query.select('id');
    if (error) return { restored: false, error: error.message };
    if (!Array.isArray(data) || data.length !== 1) {
      return {
        restored: false,
        error: 'The transition row was changed before compensation could be confirmed',
      };
    }

    return { restored: true, error: null };
  } catch (error) {
    return {
      restored: false,
      error: error instanceof Error ? error.message : 'Unknown compensation error',
    };
  }
}
