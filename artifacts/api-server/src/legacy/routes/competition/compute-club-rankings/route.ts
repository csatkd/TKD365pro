// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/competition/compute-club-rankings
 *
 * Calcule et publie le palmarès clubs pour une compétition :
 * - Agrège les médailles (or/argent/bronze) et points depuis toutes les disciplines
 *   (Kyorugi, Poomsae, Cassé) via competition_final_results + discipline-specific tables
 * - Upsert dans club_medal_leaderboard avec classement final
 * - Appelé automatiquement lors de la transition vers l'étape "results" (publication)
 *
 * Body: { competition_id: string }
 */

interface ClubStats {
  club_name: string;
  club_id?: string | null;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_medals: number;
  total_points: number;
  athletes_count: Set<string>;
}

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

    // ── Appel de la fonction PostgreSQL dédiée ────────────────────────────────
    // La fonction refresh_club_medal_leaderboard agrège competition_final_results
    // (qui est alimentée par les triggers des tables discipline-specific)
    const { error: refreshError } = await supabase.rpc('refresh_club_medal_leaderboard', {
      p_competition_id: competition_id,
    });

    if (refreshError) {
      // Fallback : calcul manuel depuis les tables discipline-specific
      console.warn('[compute-club-rankings] RPC failed, falling back to manual aggregation:', refreshError.message);

      const clubMap = new Map<string, ClubStats>();

      const addResults = (
        rows: Array<{
          athlete_club?: string | null;
          athlete_id?: string | null;
          medal?: string | null;
          ranking_points_awarded?: number | null;
        }>
      ) => {
        for (const row of rows) {
          const clubName = row.athlete_club?.trim() || 'Club Inconnu';
          if (!clubMap.has(clubName)) {
            clubMap.set(clubName, {
              club_name: clubName,
              gold_medals: 0,
              silver_medals: 0,
              bronze_medals: 0,
              total_medals: 0,
              total_points: 0,
              athletes_count: new Set(),
            });
          }
          const stats = clubMap.get(clubName)!;
          if (row.medal === 'gold') stats.gold_medals++;
          else if (row.medal === 'silver') stats.silver_medals++;
          else if (row.medal === 'bronze') stats.bronze_medals++;
          if (row.medal) stats.total_medals++;
          stats.total_points += row.ranking_points_awarded ?? 0;
          if (row.athlete_id) stats.athletes_count.add(row.athlete_id);
        }
      };

      // Kyorugi
      const { data: kyorugiRows } = await supabase
        .from('kyorugi_final_results')
        .select('athlete_club, athlete_id, medal, ranking_points_awarded')
        .eq('competition_id', competition_id)
        .not('medal', 'is', null);
      if (kyorugiRows) addResults(kyorugiRows);

      // Poomsae
      const { data: poomsaeRows } = await supabase
        .from('poomsae_final_results')
        .select('athlete_club, athlete_id, medal, ranking_points_awarded')
        .eq('competition_id', competition_id)
        .not('medal', 'is', null);
      if (poomsaeRows) addResults(poomsaeRows);

      // Cassé
      const { data: casseRows } = await supabase
        .from('casse_final_results')
        .select('athlete_club, athlete_id, medal, ranking_points_awarded')
        .eq('competition_id', competition_id)
        .not('medal', 'is', null);
      if (casseRows) addResults(casseRows);

      if (clubMap.size === 0) {
        return NextResponse.json({
          success: true,
          message: 'Aucun résultat avec médaille trouvé — palmarès vide',
          clubs_count: 0,
          published_at: new Date().toISOString(),
        });
      }

      // Trier et attribuer les rangs
      const sorted = Array.from(clubMap.values()).sort((a, b) => {
        if (b.gold_medals !== a.gold_medals) return b.gold_medals - a.gold_medals;
        if (b.silver_medals !== a.silver_medals) return b.silver_medals - a.silver_medals;
        if (b.bronze_medals !== a.bronze_medals) return b.bronze_medals - a.bronze_medals;
        return b.total_points - a.total_points;
      });

      // Upsert dans club_medal_leaderboard
      const upsertRows = sorted.map((stats, idx) => ({
        competition_id,
        club_name: stats.club_name,
        gold_medals: stats.gold_medals,
        silver_medals: stats.silver_medals,
        bronze_medals: stats.bronze_medals,
        total_medals: stats.total_medals,
        total_points: stats.total_points,
        athletes_count: stats.athletes_count.size,
        rank_position: idx + 1,
        last_updated_at: new Date().toISOString(),
      }));

      // Delete existing rows first, then insert
      await supabase
        .from('club_medal_leaderboard')
        .delete()
        .eq('competition_id', competition_id);

      const { error: upsertError } = await supabase
        .from('club_medal_leaderboard')
        .insert(upsertRows);

      if (upsertError) {
        return NextResponse.json(
          { success: false, error: `Erreur lors de l'upsert du palmarès : ${upsertError.message}` },
          { status: 500 }
        );
      }

      // Journaliser dans competition_workflow_audit_log
      await supabase.from('competition_workflow_audit_log').insert({
        competition_id,
        from_step: 'scoring',
        to_step: 'results',
        transitioned_by: user.id,
        transitioned_at: new Date().toISOString(),
        notes: `Palmarès clubs calculé automatiquement (fallback) — ${sorted.length} club(s)`,
        metadata: {
          action: 'compute_club_rankings',
          clubs_count: sorted.length,
          method: 'manual_aggregation',
        },
      }).maybeSingle();

      return NextResponse.json({
        success: true,
        message: `Palmarès clubs publié — ${sorted.length} club(s) classé(s)`,
        clubs_count: sorted.length,
        top_clubs: sorted.slice(0, 3).map((s, i) => ({
          rank: i + 1,
          club: s.club_name,
          gold: s.gold_medals,
          silver: s.silver_medals,
          bronze: s.bronze_medals,
          points: s.total_points,
        })),
        published_at: new Date().toISOString(),
      });
    }

    // ── Récupérer le résultat pour le retour ──────────────────────────────────
    const { data: leaderboard } = await supabase
      .from('club_medal_leaderboard')
      .select('club_name, gold_medals, silver_medals, bronze_medals, total_points, rank_position')
      .eq('competition_id', competition_id)
      .order('rank_position', { ascending: true })
      .limit(3);

    const clubsCount = await supabase
      .from('club_medal_leaderboard')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competition_id);

    // Journaliser dans competition_workflow_audit_log
    await supabase.from('competition_workflow_audit_log').insert({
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
    }).maybeSingle();

    return NextResponse.json({
      success: true,
      message: `Palmarès clubs publié — ${clubsCount.count ?? 0} club(s) classé(s)`,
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
