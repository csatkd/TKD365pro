// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/email/match-result
// Body: {
//   competitionName, competitionId?,
//   categoryName, roundName?,
//   redAthleteName, redAthleteEmail?, redScore, redGamJeom?,
//   blueAthleteName, blueAthleteEmail?, blueScore, blueGamJeom?,
//   winner: 'red' | 'blue' | 'draw',
//   victoryType?: 'points' | 'superiority' | 'disqualification' | 'rsc' | 'draw',
//   recordedBy?
// }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      competitionName,
      categoryName,
      roundName,
      redAthleteName,
      redAthleteEmail,
      redScore,
      redGamJeom,
      blueAthleteName,
      blueAthleteEmail,
      blueScore,
      blueGamJeom,
      winner,
      victoryType,
      recordedBy,
    } = body;

    if (!competitionName || !redAthleteName || !blueAthleteName || !winner) {
      return NextResponse.json(
        { success: false, error: 'competitionName, redAthleteName, blueAthleteName, and winner are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const winnerName =
      winner === 'red' ? redAthleteName :
      winner === 'blue' ? blueAthleteName :
      'Match nul';

    const victoryLabels: Record<string, string> = {
      points: 'Points',
      superiority: 'Supériorité technique',
      disqualification: 'Disqualification',
      rsc: 'RSC (Referee Stops Contest)',
      draw: 'Match nul',
    };
    const victoryLabel = victoryType ? victoryLabels[victoryType] ?? victoryType : 'Points';

    const sharedDetails: Record<string, string> = {
      'Compétition': competitionName,
      ...(categoryName ? { 'Catégorie': categoryName } : {}),
      ...(roundName ? { 'Tour': roundName } : {}),
      'Athlète Rouge': `${redAthleteName} — ${redScore ?? 0} pts${(redGamJeom ?? 0) > 0 ? ` (GJ: ${redGamJeom})` : ''}`,
      'Athlète Bleu': `${blueAthleteName} — ${blueScore ?? 0} pts${(blueGamJeom ?? 0) > 0 ? ` (GJ: ${blueGamJeom})` : ''}`,
      'Vainqueur': winner === 'draw' ? '— Match nul —' : `🏆 ${winnerName}`,
      'Type de victoire': victoryLabel,
      'Enregistré par': recordedBy || 'Arbitre TKD365',
    };

    const results: { success: boolean; error?: string }[] = [];

    // ── Send to red athlete ──────────────────────────────────────────────────
    if (redAthleteEmail) {
      const isWinner = winner === 'red';
      const isDraw = winner === 'draw';
      const payload = {
        alertType: 'match_assignment',
        subject: isWinner
          ? `[TKD365] 🏆 Victoire — ${competitionName} · ${categoryName ?? ''}`
          : isDraw
          ? `[TKD365] ⚖️ Match nul — ${competitionName} · ${categoryName ?? ''}`
          : `[TKD365] Résultat de match — ${competitionName} · ${categoryName ?? ''}`,
        title: isWinner ? '🏆 Victoire !' : isDraw ? '⚖️ Match nul' : 'Résultat de match',
        body: isWinner
          ? `Félicitations ${redAthleteName} ! Vous avez remporté votre match lors de la compétition ${competitionName}.`
          : isDraw
          ? `Bonjour ${redAthleteName}, votre match s'est terminé sur un match nul lors de la compétition ${competitionName}.`
          : `Bonjour ${redAthleteName}, le résultat de votre match a été enregistré lors de la compétition ${competitionName}.`,
        details: sharedDetails,
        recipientEmail: redAthleteEmail,
        recipientName: redAthleteName,
        ctaLabel: 'Voir mes résultats',
        ctaUrl: `${siteUrl}/athlete-competition-hub`,
      };
      const { error } = await supabase.functions.invoke('send-email-alert', { body: payload });
      results.push({ success: !error, error: error?.message });
    }

    // ── Send to blue athlete ─────────────────────────────────────────────────
    if (blueAthleteEmail) {
      const isWinner = winner === 'blue';
      const isDraw = winner === 'draw';
      const payload = {
        alertType: 'match_assignment',
        subject: isWinner
          ? `[TKD365] 🏆 Victoire — ${competitionName} · ${categoryName ?? ''}`
          : isDraw
          ? `[TKD365] ⚖️ Match nul — ${competitionName} · ${categoryName ?? ''}`
          : `[TKD365] Résultat de match — ${competitionName} · ${categoryName ?? ''}`,
        title: isWinner ? '🏆 Victoire !' : isDraw ? '⚖️ Match nul' : 'Résultat de match',
        body: isWinner
          ? `Félicitations ${blueAthleteName} ! Vous avez remporté votre match lors de la compétition ${competitionName}.`
          : isDraw
          ? `Bonjour ${blueAthleteName}, votre match s'est terminé sur un match nul lors de la compétition ${competitionName}.`
          : `Bonjour ${blueAthleteName}, le résultat de votre match a été enregistré lors de la compétition ${competitionName}.`,
        details: sharedDetails,
        recipientEmail: blueAthleteEmail,
        recipientName: blueAthleteName,
        ctaLabel: 'Voir mes résultats',
        ctaUrl: `${siteUrl}/athlete-competition-hub`,
      };
      const { error } = await supabase.functions.invoke('send-email-alert', { body: payload });
      results.push({ success: !error, error: error?.message });
    }

    // ── Broadcast to federation (match_assignment alert type) ────────────────
    const broadcastPayload = {
      alertType: 'match_assignment',
      subject: `[TKD365] Résultat enregistré — ${competitionName} · ${categoryName ?? ''}`,
      title: 'Résultat de match enregistré',
      body: `Un résultat de match a été enregistré pour la compétition ${competitionName}.`,
      details: sharedDetails,
    };
    const { error: broadcastError } = await supabase.functions.invoke('send-email-alert', { body: broadcastPayload });
    results.push({ success: !broadcastError, error: broadcastError?.message });

    const anySuccess = results.some(r => r.success);
    return NextResponse.json({
      success: anySuccess,
      sent: results.filter(r => r.success).length,
      total: results.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
