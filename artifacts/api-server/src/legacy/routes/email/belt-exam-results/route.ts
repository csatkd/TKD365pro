// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/belt-exam-results
 * Sends official exam result emails to candidates after publication.
 *
 * Body: {
 *   sessionId: string;
 *   sessionTitle: string;
 *   examDate: string;
 *   examTime?: string;
 *   location?: string;
 *   targetBelt: string;
 *   targetBeltId: string;
 *   candidates: Array<{
 *     id: string; fullName: string; email: string;
 *     currentBelt: string; decision: string;
 *     score?: number; grade?: string;
 *   }>
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
    let emailDetails = {
      sessionTitle: body?.sessionTitle,
      examDate: body?.examDate,
      examTime: body?.examTime,
      location: body?.location,
      targetBelt: body?.targetBelt,
      candidates: Array.isArray(body?.candidates) ? body.candidates : [],
    };

    if (sessionId) {
      const supabase = await createClient();
      const { data: session, error: sessionError } = await supabase
        .from('exam_sessions')
        .select('id, title, exam_date, exam_time, location, target_belt_id, workflow_status')
        .eq('id', sessionId)
        .maybeSingle();
      if (sessionError) throw sessionError;

      if (session) {
        if (session.workflow_status !== 'terminée') {
          return NextResponse.json(
            { success: false, error: 'Les résultats doivent être publiés avant l’envoi des notifications.' },
            { status: 409 },
          );
        }

        const { data: rankings, error: rankingsError } = await supabase
          .from('exam_final_rankings')
          .select('candidate_id, overall_score, decision, published')
          .eq('session_id', sessionId)
          .eq('published', true);
        if (rankingsError) throw rankingsError;
        const validRankings = (rankings ?? []).filter(row =>
          ['réussi', 'échoué', 'absent'].includes(row.decision)
        );
        const candidateIds = [...new Set(validRankings.map(row => row.candidate_id).filter(Boolean))];
        const { data: candidateRows, error: candidatesError } = candidateIds.length
          ? await supabase
              .from('exam_session_candidates')
              .select('id, full_name, email, current_belt')
              .eq('session_id', sessionId)
              .in('id', candidateIds)
          : { data: [], error: null };
        if (candidatesError) throw candidatesError;
        const candidatesById = new Map((candidateRows ?? []).map(candidate => [candidate.id, candidate]));
        const { data: belt, error: beltError } = await supabase
          .from('belt_config')
          .select('label')
          .eq('belt_id', session.target_belt_id)
          .maybeSingle();
        if (beltError) throw beltError;

        emailDetails = {
          sessionTitle: session.title,
          examDate: session.exam_date,
          examTime: session.exam_time,
          location: session.location,
          targetBelt: belt?.label ?? session.target_belt_id,
          candidates: validRankings.map(row => {
            const candidate = candidatesById.get(row.candidate_id);
            if (!candidate) return null;
            return {
              id: candidate.id,
              fullName: candidate.full_name,
              email: candidate.email,
              currentBelt: candidate.current_belt,
              decision: row.decision === 'réussi' ? 'reçu' : row.decision === 'échoué' ? 'ajourné' : 'absent',
              score: row.overall_score,
            };
          }).filter(Boolean),
        };
      }
    }

    const { sessionTitle, examDate, examTime, location, targetBelt, candidates } = emailDetails;
    if (!sessionId || !sessionTitle || !examDate || !targetBelt || !candidates?.length) {
      return NextResponse.json(
        { success: false, error: 'sessionId, sessionTitle, examDate, targetBelt, and candidates are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl();

    const formattedDate = new Date(examDate).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const results: { candidateId: string; success: boolean; error?: string }[] = [];

    for (const candidate of candidates) {
      if (!candidate.email) {
        results.push({ candidateId: candidate.id, success: false, error: 'No email address' });
        continue;
      }

      const isReceived = candidate.decision === 'reçu';
      const isAbsent = candidate.decision === 'absent';

      const decisionLabel = isReceived
        ? '✅ REÇU(E) — Félicitations !'
        : isAbsent
        ? '⚠️ ABSENT(E)'
        : '🔄 AJOURNÉ(E)';

      const decisionMessage = isReceived
        ? `Félicitations ! Vous avez réussi votre examen de passage de ceinture. Votre ceinture a été mise à jour vers ${targetBelt}.`
        : isAbsent
        ? `Vous étiez absent(e) lors de l'examen. Veuillez contacter votre club pour planifier un rattrapage.`
        : `Votre passage de grade a été ajourné. Continuez votre entraînement et présentez-vous à la prochaine session.`;

      const emailPayload = {
        alertType: 'belt_exam_result',
        subject: `[TKD365] Résultat officiel — ${sessionTitle} — ${decisionLabel}`,
        title: 'Résultat officiel de votre examen de ceinture',
        body: decisionMessage,
        details: {
          'Examen': sessionTitle,
          'Ceinture visée': targetBelt,
          'Date': formattedDate,
          ...(examTime ? { 'Heure': examTime } : {}),
          ...(location ? { 'Lieu': location } : {}),
          'Candidat(e)': candidate.fullName,
          'Décision': decisionLabel,
          ...(candidate.score != null ? { 'Note obtenue': `${candidate.score}/20` } : {}),
          ...(candidate.grade ? { 'Mention': candidate.grade } : {}),
        },
        recipientEmail: candidate.email,
        recipientName: candidate.fullName,
        ctaLabel: isReceived ? 'Voir ma progression' : 'Accéder à mon espace',
        ctaUrl: isReceived
          ? `${siteUrl}/belt-progression`
          : `${siteUrl}/sign-up-login-screen`,
      };

      const { error } = await supabase.functions.invoke('send-email-alert', {
        body: emailPayload,
      });

      if (error) {
        results.push({ candidateId: candidate.id, success: false, error: error.message });
      } else {
        results.push({ candidateId: candidate.id, success: true });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failCount = results.filter((r) => !r.success).length;

    return NextResponse.json({
      success: true,
      sent: successCount,
      failed: failCount,
      results,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
