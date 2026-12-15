// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/competition/compute-club-rankings
 *
 * Calcule et publie le palmarès clubs pour une compétition :
 * - Agrège les médailles (or/argent/bronze) et points depuis toutes les disciplines
 *   (Kyorugi, Poomsae, Casse) via competition_final_results + discipline-specific tables
 * - Upsert dans club_medal_leaderboard avec classement final
 * - Appelé automatiquement lors de la transition vers l'étape "results" (publication)
 *
 * Body: { competition_id: string }
 */

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { competition_id } = body as { competition_id: string };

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

    const { data: workflowState, error: workflowError } = await supabase
      .from('competition_workflow_states')
      .select('phase')
      .eq('competition_id', competition_id)
      .maybeSingle();
    if (workflowError) {
      return NextResponse.json(
        { success: false, error: 'Impossible de vérifier la phase du cycle' },
        { status: 500 }
      );
    }
    if (workflowState?.phase !== 'results') {
      return NextResponse.json(
        { success: false, error: 'Le classement des clubs se calcule uniquement pendant la phase Résultats.' },
        { status: 409 }
      );
    }

    // ── Appel de la fonction PostgreSQL dédiée ────────────────────────────────
    // La fonction refresh_club_medal_leaderboard agrège competition_final_results
    // (qui est alimentée par les triggers des tables discipline-specific)
    const { error: refreshError } = await supabase.rpc('refresh_club_medal_leaderboard', {
      p_competition_id: competition_id,
    });

    if (refreshError) {
      return NextResponse.json(
        { success: false, error: `Le calcul du classement des clubs a échoué : ${refreshError.message}` },
        { status: 500 }
      );
    }

    // ── Récupérer le résultat pour le retour ──────────────────────────────────
    const { data: leaderboard, error: leaderboardError } = await supabase
      .from('club_medal_leaderboard')
      .select('club_name, gold_medals, silver_medals, bronze_medals, total_points, rank_position')
      .eq('competition_id', competition_id)
      .order('rank_position', { ascending: true })
      .limit(3);

    const clubsCount = await supabase
      .from('club_medal_leaderboard')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competition_id);

    if (leaderboardError || clubsCount.error) {
      return NextResponse.json(
        { success: false, error: 'Le classement a été calculé, mais sa vérification a échoué.' },
        { status: 500 }
      );
    }

    // Journaliser dans competition_workflow_audit_log
    const { error: auditError } = await supabase.from('competition_workflow_audit_log').insert({
      competition_id,
      from_step: 'scoring',
      to_step: 'results',
      transitioned_by: user.id,
      transitioned_at: new Date().toISOString(),
      notes: `Palmarès clubs calculé automatiquement — ${clubsCount.count ?? 0} club(s)`,
      metadata: {
        action: 'compute_club_rankings',
        clubs_count: clubsCount.count ?? 0,
        method: 'rpc_refresh',
      },
    });

    if (auditError) {
      return NextResponse.json(
        { success: false, error: 'Le classement a été calculé, mais son journal d’audit n’a pas été enregistré.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Palmarès clubs calculé — ${clubsCount.count ?? 0} club(s) classé(s)`,
      clubs_count: clubsCount.count ?? 0,
      top_clubs: (leaderboard ?? []).map(r => ({
        rank: r.rank_position,
        club: r.club_name,
        gold: r.gold_medals,
        silver: r.silver_medals,
        bronze: r.bronze_medals,
        points: r.total_points,
      })),
      published_at: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    console.error('[compute-club-rankings] Error:', message);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

/**
 * GET /api/competition/compute-club-rankings?competition_id=xxx
 * Aperçu du palmarès actuel sans recalcul
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const competition_id = searchParams.get('competition_id');

    if (!competition_id) {
      return NextResponse.json(
        { success: false, error: 'competition_id est requis' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    const { data: leaderboard, error } = await supabase
      .from('club_medal_leaderboard')
      .select('*')
      .eq('competition_id', competition_id)
      .order('rank_position', { ascending: true });

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      competition_id,
      clubs: leaderboard ?? [],
      clubs_count: (leaderboard ?? []).length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
