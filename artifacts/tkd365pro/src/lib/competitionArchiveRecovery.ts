export interface ArchiveWorkflowState {
  competition_id: string;
  phase: string;
}

export interface ArchiveFlagRow {
  id: string;
  is_archived?: boolean | null;
}

export function partitionArchiveCompetitions<T extends ArchiveFlagRow>(
  workflowStates: readonly ArchiveWorkflowState[],
  competitions: readonly T[],
): { published: T[]; pendingSync: T[] } {
  const phaseByCompetitionId = new Map(
    workflowStates.map(({ competition_id, phase }) => [competition_id, phase]),
  );

  return {
    published: competitions.filter(
      (competition) =>
        competition.is_archived !== true &&
        phaseByCompetitionId.get(competition.id) === 'published',
    ),
    pendingSync: competitions.filter(
      (competition) =>
        competition.is_archived !== true &&
        phaseByCompetitionId.get(competition.id) === 'archived',
    ),
  };
}

interface SupabaseResult<T> {
  data: T | null;
  error: { message: string } | null;
}

interface ArchiveRecoveryClient {
  from(table: string): any;
}

export type ArchiveSyncRetryResult =
  | { success: true; archivedAt: string }
  | { success: false; error: string };

export async function retryArchivedCompetitionLegacySync(
  supabase: ArchiveRecoveryClient,
  competitionId: string,
): Promise<ArchiveSyncRetryResult> {
  if (!competitionId.trim()) {
    return { success: false, error: 'Aucune compétition sélectionnée.' };
  }

  const { data: workflow, error: workflowError } = await supabase
    .from('competition_workflow_states')
    .select('phase')
    .eq('competition_id', competitionId)
    .maybeSingle() as SupabaseResult<{ phase: string }>;

  if (workflowError) {
    return {
      success: false,
      error: `Impossible de confirmer l’archivage officiel : ${workflowError.message}`,
    };
  }
  if (workflow?.phase !== 'archived') {
    return {
      success: false,
      error: 'La compétition n’est pas en phase archivée; aucune synchronisation n’a été modifiée.',
    };
  }

  const { data: snapshot, error: snapshotError } = await supabase
    .from('competition_archive_snapshots')
    .select('archived_at')
    .eq('competition_id', competitionId)
    .maybeSingle() as SupabaseResult<{ archived_at: string }>;

  if (snapshotError) {
    return {
      success: false,
      error: `Impossible de vérifier le snapshot d’archive : ${snapshotError.message}`,
    };
  }
  if (!snapshot?.archived_at) {
    return {
      success: false,
      error: 'Le snapshot d’archive est introuvable; la fiche n’a pas été synchronisée.',
    };
  }

  const { data: updatedCompetition, error: updateError } = await supabase
    .from('competitions')
    .update({
      status: 'terminée',
      is_archived: true,
      archived_at: snapshot.archived_at,
    })
    .eq('id', competitionId)
    .or('is_archived.is.null,is_archived.eq.false')
    .select('id')
    .maybeSingle() as SupabaseResult<{ id: string }>;

  if (updateError) {
    return {
      success: false,
      error: `La transition est déjà archivée, mais la fiche n’a pas pu être synchronisée : ${updateError.message}`,
    };
  }
  if (!updatedCompetition) {
    return {
      success: false,
      error: 'La fiche n’est plus en attente de synchronisation. Actualisez la liste.',
    };
  }

  return { success: true, archivedAt: snapshot.archived_at };
}
