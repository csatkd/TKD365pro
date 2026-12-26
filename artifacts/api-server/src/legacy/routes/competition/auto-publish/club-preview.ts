import { NextResponse } from '../../../next-server';
import {
  buildRecipientPreview,
  loadClubDirectory,
  normalizeClubName,
  type MedalResult,
} from '../club-recipients';

export interface ClubPreviewRequest {
  competition_id: string;
  preview?: boolean;
  relink?: { result_id?: string; club_id?: string; athlete_profile_id?: string };
}

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

async function readPhase(supabase: any, competitionId: string) {
  const { data, error } = await supabase
    .from('competition_workflow_states')
    .select('phase')
    .eq('competition_id', competitionId)
    .maybeSingle();
  return { phase: data?.phase as string | undefined, error };
}

async function loadContext(supabase: any, competitionId: string) {
  const { data: results, error: resultsError } = await supabase
    .from('competition_final_results')
    .select('id, athlete_id, athlete_name, athlete_club, category_name, medal, publish_status')
    .eq('competition_id', competitionId)
    .in('medal', ['gold', 'silver', 'bronze']);
  if (resultsError) throw new Error(resultsError.message);
  const medalResults: Array<MedalResult & { publish_status: string | null }> =
    (results ?? []).filter((row: { publish_status: string | null }) => row.publish_status !== 'archived');

  const athleteIds = [...new Set(medalResults.map((row) => row.athlete_id).filter(Boolean))];
  const { data: athletes, error: athletesError } = athleteIds.length
    ? await supabase.from('user_profiles').select('id, club_id').in('id', athleteIds)
    : { data: [], error: null };
  if (athletesError) throw new Error(athletesError.message);

  const clubs = await loadClubDirectory(supabase);
  if (clubs.error) throw new Error(clubs.error.message);

  const { data: managers, error: managersError } = await supabase
    .from('user_profiles')
    .select('club_id')
    .eq('role', 'club')
    .eq('is_active', true);
  if (managersError) throw new Error(managersError.message);

  return {
    medalResults,
    clubs: clubs.data,
    athleteClubIds: new Map<string, string | null>(
      (athletes ?? []).map((row: { id: string; club_id: string | null }) => [row.id, row.club_id]),
    ),
    managedClubIds: new Set<string>(
      (managers ?? []).map((row: { club_id: string | null }) => row.club_id).filter(Boolean),
    ),
  };
}

/** Athlete accounts that can tell homonymous clubs apart: same person name, one of those clubs. */
async function homonymCandidates(
  supabase: any,
  athleteName: string,
  clubName: string,
  clubs: Array<{ id: string; name: string; code?: string | null; city?: string | null }>,
) {
  const matching = clubs.filter((club) => normalizeClubName(club.name) === normalizeClubName(clubName));
  if (!matching.length) return [];
  const { data, error } = await supabase
    .from('user_profiles')
    .select('id, full_name, club_id')
    .eq('role', 'athlete')
    .in('club_id', matching.map((club) => club.id));
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((row: { full_name: string | null }) => normalizeClubName(row.full_name) === normalizeClubName(athleteName))
    .map((row: { id: string; club_id: string }) => {
      const club = matching.find((item) => item.id === row.club_id)!;
      return { profileId: row.id, clubLabel: [club.name, club.code, club.city].filter(Boolean).join(' · ') };
    });
}

/** Read-only preview, plus result attribution fixes before publication. Never sends anything. */
export async function handleClubPreview(supabase: any, request: ClubPreviewRequest): Promise<Response> {
  const { competition_id, relink } = request;
  const { phase, error: phaseError } = await readPhase(supabase, competition_id);
  if (phaseError) return fail('Impossible de vérifier la phase de la compétition', 500);
  const editable = phase !== 'published' && phase !== 'archived';

  let context = await loadContext(supabase, competition_id);

  if (relink) {
    if (!editable) return fail('Les résultats sont déjà publiés : le rattachement ne peut plus être modifié ici.', 409);
    const result = context.medalResults.find((row) => row.id === relink.result_id);
    if (!result) return fail('Médaille introuvable pour cette compétition', 404);
    if (result.publish_status === 'published') return fail('Ce résultat est déjà publié', 409);
    if (result.athlete_id && context.athleteClubIds.get(result.athlete_id)) {
      return fail('Ce club vient du profil de l’athlète : corrigez le profil pour le modifier.', 409);
    }

    let patch: { athlete_club?: string; athlete_id?: string };
    if (relink.athlete_profile_id) {
      const candidates = await homonymCandidates(
        supabase, result.athlete_name ?? '', result.athlete_club ?? '', context.clubs,
      );
      if (!candidates.some((item: { profileId: string }) => item.profileId === relink.athlete_profile_id)) {
        return fail('Ce compte athlète ne correspond pas à la médaille', 400);
      }
      patch = { athlete_id: relink.athlete_profile_id };
    } else {
      const club = context.clubs.find((item) => item.id === relink.club_id);
      if (!club) return fail('Club introuvable', 404);
      const sameName = context.clubs.filter((item) => normalizeClubName(item.name) === normalizeClubName(club.name));
      if (sameName.length > 1) return fail('Plusieurs clubs portent ce nom : il ne permet pas de les distinguer.', 409);
      patch = { athlete_club: club.name };
    }

    const { data: updated, error: updateError } = await supabase
      .from('competition_final_results')
      .update(patch)
      .eq('id', result.id)
      .eq('competition_id', competition_id)
      .select('id');
    if (updateError) return fail(updateError.message, 500);
    if (!updated?.length) return fail('Aucune correction enregistrée : vérifiez vos droits.', 409);
    context = await loadContext(supabase, competition_id);
  }

  const groups = buildRecipientPreview(
    context.medalResults, context.athleteClubIds, context.clubs, context.managedClubIds,
  );
  const clubs = await Promise.all(groups.map(async (group) => ({
    ...group,
    athletes: group.status !== 'homonym' ? group.athletes : await Promise.all(group.athletes.map(async (athlete) => ({
      ...athlete,
      candidates: await homonymCandidates(supabase, athlete.athleteName, group.clubName, context.clubs),
    }))),
  })));

  const counts = new Map<string, number>();
  for (const club of context.clubs) {
    const name = normalizeClubName(club.name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  return NextResponse.json({
    success: true,
    preview: true,
    editable,
    clubs,
    // Only clubs whose name identifies them can be chosen as a correction.
    directory: context.clubs
      .filter((club) => counts.get(normalizeClubName(club.name)) === 1)
      .map((club) => ({ id: club.id, name: club.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  });
}
