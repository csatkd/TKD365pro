// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/competition/compute-federal-rankings
 *
 * Met à jour le classement fédéral après la publication d'une compétition :
 * 1. Appelle snapshot_federation_ranking_points (Kyorugi + Poomsae + Cassé)
 * 2. Appelle refresh_athlete_federal_rankings pour recalculer les rangs globaux
 * 3. Marque la compétition comme snapshotée dans competition_workflow_states
 * 4. Journalise dans competition_workflow_audit_log
 *
 * Body: { competition_id: string, force?: boolean }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { competition_id, force } = body as { competition_id: string; force?: boolean };

    if (!competition_id) {
      return NextResponse.json(
        { success: false, error: 'competition_id est requis' },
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

    // ── Vérifier si déjà snapshoté (éviter les doublons) ─────────────────────
    const { data: workflowState, error: workflowError } = await supabase
      .from('competition_workflow_states')
      .select('phase, federal_ranking_snapshotted, federal_ranking_snapshotted_at')
      .eq('competition_id', competition_id)
      .maybeSingle();

    if (workflowError) {
      return NextResponse.json(
        { success: false, error: 'Impossible de vérifier la phase et le statut du classement fédéral.' },
        { status: 500 }
      );
    }
    if (!workflowState) {
      return NextResponse.json(
        { success: false, error: 'Aucun état de workflow trouvé pour cette compétition.' },
        { status: 404 }
      );
    }
    if (workflowState.phase !== 'published') {
      return NextResponse.json(
        { success: false, error: 'Le classement fédéral se calcule uniquement après la publication officielle.' },
        { status: 409 }
      );
    }

    if (workflowState?.federal_ranking_snapshotted && !force) {
      return NextResponse.json({
        success: true,
        skipped: true,
        message: 'Classement fédéral déjà calculé pour cette compétition. Utilisez force=true pour recalculer.',
        snapshotted_at: workflowState.federal_ranking_snapshotted_at,
      });
    }

    // ── Récupérer le nom de la compétition ────────────────────────────────────
    const { data: competition, error: competitionError } = await supabase
      .from('competitions')
      .select('name')
      .eq('id', competition_id)
      .maybeSingle();

    if (competitionError || !competition) {
      return NextResponse.json(
        { success: false, error: 'Impossible de charger cette compétition.' },
        { status: competitionError ? 500 : 404 }
      );
    }

    const competitionName = competition.name ?? 'Compétition';

    // ── Étape 1 : Snapshot des points fédéraux (toutes disciplines) ───────────
    const { data: snapshotCount, error: snapshotError } = await supabase.rpc(
      'snapshot_federation_ranking_points',
      { p_competition_id: competition_id }
    );

    if (snapshotError) {
      console.error('[compute-federal-rankings] snapshot RPC error:', snapshotError.message);
      return NextResponse.json(
        { success: false, error: `Erreur snapshot classement fédéral : ${snapshotError.message}` },
        { status: 500 }
      );
    }

    const rowsSnapshotted = (snapshotCount as number) ?? 0;
    if (rowsSnapshotted === 0) {
      return NextResponse.json(
        { success: false, error: 'Aucun résultat admissible n’a été intégré au classement fédéral.' },
        { status: 422 }
      );
    }

    // ── Étape 2 : Recalcul des rangs globaux ──────────────────────────────────
    const { data: refreshCount, error: refreshError } = await supabase.rpc(
      'refresh_athlete_federal_rankings'
    );

    if (refreshError) {
      return NextResponse.json(
        { success: false, error: `Le recalcul du classement fédéral a échoué : ${refreshError.message}` },
        { status: 500 }
      );
    }

    const athletesRanked = (refreshCount as number) ?? 0;

    // ── Étape 3 : Récupérer le top 5 du classement fédéral mis à jour ─────────
    const { data: topRankings, error: rankingsError } = await supabase
      .from('athlete_federal_rankings')
      .select('rank_position, athlete_name, athlete_club, total_points, gold_medals, silver_medals, bronze_medals')
      .order('rank_position', { ascending: true })
      .limit(5);
    if (rankingsError) {
      return NextResponse.json(
        { success: false, error: 'Le classement fédéral a été recalculé, mais sa lecture de contrôle a échoué.' },
        { status: 500 }
      );
    }

    // ── Étape 4 : Journaliser ─────────────────────────────────────────────────
    const { error: auditError } = await supabase.from('competition_workflow_audit_log').insert({
      competition_id,
      from_step: 'scoring',
      to_step: 'results',
      transitioned_by: user.id,
      transitioned_at: new Date().toISOString(),
      notes: `Classement fédéral mis à jour — ${rowsSnapshotted} entrée(s) snapshotée(s), ${athletesRanked} athlète(s) reclassé(s)`,
      metadata: {
        action: 'compute_federal_rankings',
        competition_name: competitionName,
        rows_snapshotted: rowsSnapshotted,
        athletes_ranked: athletesRanked,
        forced: force ?? false,
      },
    });
    if (auditError) {
      return NextResponse.json(
        { success: false, error: 'Le classement fédéral a été recalculé, mais son journal d’audit n’a pas été enregistré.' },
        { status: 500 }
      );
    }

    // Set the completion flag only after the snapshot, refresh, verification,
    // and audit log all succeed.
    const { error: stateUpdateError } = await supabase
      .from('competition_workflow_states')
      .update({
        federal_ranking_snapshotted: true,
        federal_ranking_snapshotted_at: new Date().toISOString(),
      })
      .eq('competition_id', competition_id);
    if (stateUpdateError) {
      return NextResponse.json(
        { success: false, error: 'Le classement a été recalculé, mais son état n’a pas pu être enregistré.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      competition_id,
      competition_name: competitionName,
      rows_snapshotted: rowsSnapshotted,
      athletes_ranked: athletesRanked,
      top_rankings: (topRankings ?? []).map(r => ({
        rank: r.rank_position,
        athlete: r.athlete_name,
        club: r.athlete_club,
        points: r.total_points,
        gold: r.gold_medals,
        silver: r.silver_medals,
        bronze: r.bronze_medals,
      })),
      message: `Classement fédéral mis à jour — ${rowsSnapshotted} résultat(s) intégré(s), ${athletesRanked} athlète(s) reclassé(s)`,
      computed_at: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    console.error('[compute-federal-rankings] Error:', message);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

/**
 * GET /api/competition/compute-federal-rankings
 * Retourne le classement fédéral actuel (top 50) sans recalcul.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get('limit') ?? '50', 10), 200);
    const offset = parseInt(searchParams.get('offset') ?? '0', 10);

    const supabase = await createClient();

    const { data: rankings, error } = await supabase
      .from('athlete_federal_rankings')
      .select('*')
      .order('rank_position', { ascending: true, nullsFirst: false })
      .range(offset, offset + limit - 1);

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    const { count } = await supabase
      .from('athlete_federal_rankings')
      .select('id', { count: 'exact', head: true });

    return NextResponse.json({
      success: true,
      rankings: rankings ?? [],
      total: count ?? 0,
      limit,
      offset,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
