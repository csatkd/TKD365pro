// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { getSiteUrl } from '../../../requestContext';

// POST /api/email/competition-notification
// Mode 1 (default): announce a new competition
//   Body: { competitionName, competitionType, date, location, registrationDeadline?, organizer, recipientEmail?, recipientName? }
// Mode 2: notify a medalist of their result
//   Body: { mode: 'medalist', athleteName, athleteEmail, competitionName, categoryName, eventType, finalRank, medal, rankingPointsAwarded, competitionDate? }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = await createClient();

    // ── Medalist notification mode ──────────────────────────────────────────
    if (body.mode === 'medalist') {
      const {
        athleteName,
        athleteEmail,
        competitionName,
        categoryName,
        eventType,
        finalRank,
        medal,
        rankingPointsAwarded,
        competitionDate,
      } = body;

      if (!athleteName || !competitionName || !categoryName || !finalRank || !medal) {
        return NextResponse.json(
          { success: false, error: 'athleteName, competitionName, categoryName, finalRank, and medal are required for medalist mode' },
          { status: 400 }
        );
      }

      const medalEmoji: Record<string, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };
      const medalLabel: Record<string, string> = { gold: 'Médaille d\'Or', silver: 'Médaille d\'Argent', bronze: 'Médaille de Bronze' };
      const rankLabel: Record<number, string> = { 1: '1ère place', 2: '2ème place', 3: '3ème place' };

      const emoji = medalEmoji[medal] ?? '🏅';
      const label = medalLabel[medal] ?? 'Médaillé';
      const rank = rankLabel[finalRank] ?? `${finalRank}ème place`;

      const emailPayload = {
        alertType: 'athlete_certified',
        subject: `[TKD365] ${emoji} Félicitations ${athleteName} — ${label} · ${competitionName}`,
        title: `${emoji} Résultats officiels — ${label}`,
        body: `Félicitations ${athleteName} ! Vos résultats officiels ont été publiés par la fédération. Vous avez décroché la ${rank} dans votre catégorie lors de cette compétition.`,
        details: {
          'Compétition':       competitionName,
          'Discipline':        eventType || 'Kyorugi',
          'Catégorie':         categoryName,
          'Classement':        rank,
          'Distinction':       `${emoji} ${label}`,
          ...(rankingPointsAwarded ? { 'Points classement': `+${rankingPointsAwarded} pts` } : {}),
          ...(competitionDate ? { 'Date': competitionDate } : {}),
        },
        ...(athleteEmail ? { recipientEmail: athleteEmail } : {}),
        recipientName: athleteName,
        ctaLabel: 'Voir les résultats officiels',
        ctaUrl: getSiteUrl('/official-competition-results'),
      };

      const { data, error } = await supabase.functions.invoke('send-email-alert', {
        body: emailPayload,
      });

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, data });
    }

    // ── Default mode: new competition announcement ──────────────────────────
    const {
      competitionName,
      competitionType,
      date,
      location,
      registrationDeadline,
      organizer,
      recipientEmail,
      recipientName,
    } = body;

    if (!competitionName || !date || !location || !organizer) {
      return NextResponse.json(
        { success: false, error: 'competitionName, date, location, and organizer are required' },
        { status: 400 }
      );
    }

    const emailPayload = {
      alertType: 'federation_event',
      subject: `[TKD365] Nouvelle compétition : ${competitionName}`,
      title: 'Nouvelle compétition annoncée',
      body: `Une nouvelle compétition vient d'être publiée sur la plateforme TKD365. Consultez les détails ci-dessous et inscrivez-vous avant la date limite.`,
      details: {
        'Compétition': competitionName,'Type':         competitionType || 'Compétition','Date': date,'Lieu':         location,
        ...(registrationDeadline ? { 'Clôture inscriptions': registrationDeadline } : {}),
        'Organisateur': organizer,
      },
      ...(recipientEmail ? { recipientEmail } : {}),
      ...(recipientName ? { recipientName } : {}),
      ctaLabel: 'Voir les compétitions',ctaUrl: getSiteUrl('/competitions-publiques'),
    };

    const { data, error } = await supabase.functions.invoke('send-email-alert', {
      body: emailPayload,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
