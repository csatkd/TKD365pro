// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { CompetitionPhase, PHASE_ORDER, PHASE_CONFIG } from '../../../competitionStateMachine';

/**
 * POST /api/competition/workflow-transition
 *
 * Effectue une transition formelle de phase dans le workflow d'une compétition. * Valide les prérequis, enregistre un journal d'audit et broadcast realtime.
 *
 * Body: {
 *   competition_id: string,
 *   target_phase: CompetitionPhase,
 *   notes?: string,
 * }
 */

const PHASE_LABELS: Record<CompetitionPhase, string> = {
  draft:     'Brouillon',
  open:      'Inscriptions ouvertes',
  closed:    'Inscriptions clôturées',
  draws:     'Tirages au sort',
  tatami:    'Planification des tatamis',
  scoring:   'Saisie des scores',
  results:   'Validation des résultats',
  published: 'Résultats publiés',
  archived:  'Archivée',
};

// ─── Prérequis par phase ──────────────────────────────────────────────────────

interface PrerequisiteCheck {
  key: string;
  label: string;
  passed: boolean;
  detail?: string;
}

async function checkPrerequisites(
  supabase: Awaited<ReturnType<typeof createClient>>,
  competitionId: string,
  targetPhase: CompetitionPhase
): Promise<{ passed: boolean; checks: PrerequisiteCheck[] }> {
  const checks: PrerequisiteCheck[] = [];

  if (targetPhase === 'open') {
    // Prérequis : au moins une catégorie définie
    const { count: catCount } = await supabase
      .from('competition_categories')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId);

    checks.push({
      key: 'has_categories',
      label: 'Au moins une catégorie définie',
      passed: (catCount ?? 0) > 0,
      detail: `${catCount ?? 0} catégorie(s)`,
    });
  }

  if (targetPhase === 'closed') {
    // Competition enrollment forms, bracket generation, and the workflow UI all
    // use athlete_competition_entries. event_registrations belongs to tkd_events.
    const { count, error } = await supabase
      .from('athlete_competition_entries')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId);

    checks.push({
      key: 'has_enrollments',
      label: 'Au moins une inscription à la compétition',
      passed: !error && (count ?? 0) > 0,
      detail: error
        ? `Impossible de vérifier les inscriptions : ${error.message}`
        : `${count ?? 0} inscription(s) trouvée(s)`,
    });
  }

  if (targetPhase === 'draws') {
    // Block until every ACE registration is reviewed; use the same approval
    // field as auto-seed-brackets and the workflow screen.
    const { count: pendingCount, error: pendingError } = await supabase
      .from('athlete_competition_entries')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId)
      .in('admin_approval_status', ['pending', 'changes_requested']);

    checks.push({
      key: 'no_pending_approvals',
      label: 'Aucune inscription en attente de validation',
      passed: !pendingError && (pendingCount ?? 0) === 0,
      detail: pendingError
        ? `Impossible de vérifier les validations : ${pendingError.message}`
        : `${pendingCount ?? 0} inscription(s) en attente`,
    });

    const { count: approvedCount, error: approvedError } = await supabase
      .from('athlete_competition_entries')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId)
      .eq('admin_approval_status', 'approved');

    checks.push({
      key: 'has_approved_registrations',
      label: 'Au moins deux inscriptions approuvées',
      passed: !approvedError && (approvedCount ?? 0) >= 2,
      detail: approvedError
        ? `Impossible de vérifier les approbations : ${approvedError.message}`
        : `${approvedCount ?? 0} inscription(s) approuvée(s)`,
    });

    // ── Guard pesée Kyorugi ───────────────────────────────────────────────────
    // Compter les athlètes Kyorugi inscrits (competition_type = 'Kyorugi')
    const { count: kyorugiTotal } = await supabase
      .from('athlete_competition_entries')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId)
      .ilike('competition_type', 'kyorugi');

    if ((kyorugiTotal ?? 0) > 0) {
      // Athlètes Kyorugi dont la pesée n'est pas encore complétée
      const { count: pendingWeighIn } = await supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .ilike('competition_type', 'kyorugi')
        .in('weigh_in_status', ['pending', 'not_required']);

      checks.push({
        key: 'kyorugi_weigh_in_completed',
        label: 'Pesée complétée pour tous les athlètes Kyorugi',
        passed: (pendingWeighIn ?? 0) === 0,
        detail: (pendingWeighIn ?? 0) === 0
          ? `Pesée complétée pour ${kyorugiTotal} athlète(s) Kyorugi`
          : `${pendingWeighIn} athlète(s) Kyorugi sans pesée complétée`,
      });

      // Vérification de conformité de catégorie de poids : aucun athlète hors catégorie
      const { count: failedWeighIn } = await supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('competition_id', competitionId)
        .ilike('competition_type', 'kyorugi')
        .eq('weigh_in_status', 'failed');

      checks.push({
        key: 'kyorugi_weight_category_compliance',
        label: 'Conformité catégorie de poids — aucun athlète Kyorugi hors catégorie',
        passed: (failedWeighIn ?? 0) === 0,
        detail: (failedWeighIn ?? 0) === 0
          ? 'Tous les athlètes Kyorugi sont conformes à leur catégorie de poids'
          : `${failedWeighIn} athlète(s) Kyorugi hors catégorie de poids (pesée échouée)`,
      });
    }
  }

  if (targetPhase === 'tatami') {
    // Prérequis : au moins un bracket/tirage publié
    const { count: drawsCount } = await supabase
      .from('competition_draws')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId)
      .eq('status', 'published');

    checks.push({
      key: 'draws_published',
      label: 'Tirages au sort publiés',
      passed: (drawsCount ?? 0) > 0,
      detail: `${drawsCount ?? 0} tirage(s) publié(s)`,
    });
  }

  if (targetPhase === 'scoring') {
    // Prérequis : au moins un créneau tatami planifié
    const { count: tatamiCount } = await supabase
      .from('tatami_match_schedule')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId);

    checks.push({
      key: 'tatami_slots_scheduled',
      label: 'Créneaux tatamis planifiés',
      passed: (tatamiCount ?? 0) > 0,
      detail: `${tatamiCount ?? 0} créneau(x) planifié(s)`,
    });

    // Guard : chaque tatami doit avoir un arbitre confirmé
    // Récupérer les numéros de tatami distincts utilisés dans cette compétition
    const { data: tatamiRows } = await supabase
      .from('tatami_match_schedule')
      .select('tatami_number')
      .eq('competition_id', competitionId)
      .not('tatami_number', 'is', null);

    const distinctTatamis = [...new Set((tatamiRows ?? []).map((r: any) => r.tatami_number as number))];

    if (distinctTatamis.length > 0) {
      // Tatamis ayant un arbitre confirmé (status = 'disponible')
      const { data: confirmedRows } = await supabase
        .from('arbiter_availability_slots')
        .select('tatami_number')
        .eq('competition_id', competitionId)
        .eq('status', 'disponible')
        .in('tatami_number', distinctTatamis);

      const confirmedTatamis = new Set((confirmedRows ?? []).map((r: any) => r.tatami_number as number));
      const tatamiWithoutReferee = distinctTatamis.filter(t => !confirmedTatamis.has(t));

      checks.push({
        key: 'all_tatamis_have_confirmed_referee',
        label: 'Arbitre confirmé sur chaque tatami',
        passed: tatamiWithoutReferee.length === 0,
        detail: tatamiWithoutReferee.length === 0
          ? `Tous les tatamis ont un arbitre confirmé (${distinctTatamis.length} tatami(s))`
          : `${tatamiWithoutReferee.length} tatami(s) sans arbitre confirmé : ${tatamiWithoutReferee.join(', ')}`,
      });
    }
  }

  if (targetPhase === 'results') {
    // Prérequis : tous les matchs sont scorés
    const { count: totalMatches } = await supabase
      .from('match_results')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId);

    const { count: completedMatches } = await supabase
      .from('match_results')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId)
      .eq('status', 'completed');

    const allScored = (totalMatches ?? 0) > 0 && totalMatches === completedMatches;
    checks.push({
      key: 'all_matches_scored',
      label: 'Tous les matchs scorés',
      passed: allScored,
      detail: `${completedMatches ?? 0}/${totalMatches ?? 0} match(s) complété(s)`,
    });
  }

  if (targetPhase === 'archived') {
    const { count: publishedResultsCount } = await supabase
      .from('competition_final_results')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId)
      .eq('publish_status', 'published');

    checks.push({
      key: 'has_published_results',
      label: 'Résultats finaux officiellement publiés',
      passed: (publishedResultsCount ?? 0) > 0,
      detail: `${publishedResultsCount ?? 0} résultat(s) publié(s)`,
    });

    const { count: winnersCount } = await supabase
      .from('competition_final_results')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competitionId)
      .eq('publish_status', 'published')
      .eq('final_rank', 1);

    checks.push({
      key: 'has_category_winner',
      label: 'Au moins une catégorie avec vainqueur publié',
      passed: (winnersCount ?? 0) > 0,
      detail: `${winnersCount ?? 0} vainqueur(s) enregistré(s)`,
    });
  }

  const passed = checks.length === 0 || checks.every(c => c.passed);
  return { passed, checks };
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    // Accept both target_phase (new) and target_step (legacy alias) for backward compat
    const rawTarget = body.target_phase ?? body.target_step;
    const { competition_id, notes, force } = body as {
      competition_id: string;
      notes?: string;
      force?: boolean;
    };

    if (!competition_id || !rawTarget) {
      return NextResponse.json(
        { success: false, error: 'competition_id et target_phase sont requis' },
        { status: 400 }
      );
    }

    // Normalise legacy step names to new phase names
    const LEGACY_STEP_MAP: Record<string, CompetitionPhase> = {
      enrollment: 'open',
      validation: 'closed',
      draws:      'draws',
      tatami:     'tatami',
      scoring:    'scoring',
      results:    'results',
    };

    const target_phase: CompetitionPhase =
      PHASE_ORDER.includes(rawTarget as CompetitionPhase)
        ? (rawTarget as CompetitionPhase)
        : (LEGACY_STEP_MAP[rawTarget] ?? null);

    if (!target_phase) {
      return NextResponse.json(
        { success: false, error: `Phase inconnue : ${rawTarget}` },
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

    // ── Vérification du rôle — seuls federation, ligue, super_admin peuvent déclencher une transition ──
    const { data: userProfile } = await supabase
      .from('user_profiles')
      .select('role, is_super_admin')
      .eq('id', user.id)
      .maybeSingle();

    const userRole = userProfile?.role ?? null;
    const isSuperAdmin = userProfile?.is_super_admin === true;
    const ALLOWED_ROLES = ['federation', 'ligue', 'super_admin'];

    if (!isSuperAdmin && (!userRole || !ALLOWED_ROLES.includes(userRole))) {
      return NextResponse.json(
        {
          success: false,
          error: `Accès refusé — seuls les rôles fédération, ligue et super_admin peuvent déclencher une transition de workflow. Votre rôle : ${userRole ?? 'inconnu'}`,
        },
        { status: 403 }
      );
    }

    if (target_phase === 'published') {
      const { data: signedApproval, error: approvalError } = await supabase
        .from('director_results_approvals')
        .select('id, approval_status, signature_hash')
        .eq('competition_id', competition_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (approvalError) {
        return NextResponse.json(
          { success: false, error: 'Impossible de vérifier la signature du directeur' },
          { status: 500 }
        );
      }
      if (signedApproval?.approval_status !== 'signed' || !signedApproval.signature_hash) {
        return NextResponse.json(
          { success: false, error: 'La signature du directeur est requise avant la publication officielle' },
          { status: 422 }
        );
      }
    }

    // ── Récupérer l'état actuel du workflow ───────────────────────────────────
    const { data: workflowState, error: stateError } = await supabase
      .from('competition_workflow_states')
      .select('id, phase, completed_steps')
      .eq('competition_id', competition_id)
      .maybeSingle();

    if (stateError) {
      return NextResponse.json(
        { success: false, error: 'Erreur lors de la récupération de l\'état workflow' },
        { status: 500 }
      );
    }

    // Si pas d'état, initialiser d'abord
    let currentPhase: CompetitionPhase = 'draft';
    let completedSteps: CompetitionPhase[] = [];

    if (!workflowState) {
      // Auto-init si manquant
      const { error: initError } = await supabase
        .from('competition_workflow_states')
        .insert({
          competition_id,
          phase: 'draft',
          completed_steps: [],
          last_transition_at: new Date().toISOString(),
          last_transition_by: user.id,
        });
      if (initError) {
        return NextResponse.json(
          { success: false, error: 'Impossible d\'initialiser l\'état workflow' },
          { status: 500 }
        );
      }
    } else {
      // Use phase column; fall back to mapping current_step if phase is missing
      const rawPhase = workflowState.phase;
      currentPhase = (PHASE_ORDER.includes(rawPhase as CompetitionPhase)
        ? rawPhase
        : 'draft') as CompetitionPhase;
      completedSteps = (workflowState.completed_steps ?? []) as CompetitionPhase[];
    }

    // ── Validation de la direction de la transition ───────────────────────────
    const currentIdx = PHASE_ORDER.indexOf(currentPhase);
    const targetIdx = PHASE_ORDER.indexOf(target_phase);

    if (targetIdx === currentIdx) {
      return NextResponse.json(
        { success: false, error: `La compétition est déjà à la phase "${PHASE_LABELS[target_phase]}"` },
        { status: 400 }
      );
    }

    // Autoriser uniquement la progression vers la phase suivante (ou retour arrière d'une phase)
    const phaseConfig = PHASE_CONFIG[currentPhase];
    const isAllowedForward = phaseConfig.allowedNext.includes(target_phase);
    const isAllowedBack = phaseConfig.allowedPrev.includes(target_phase);
    const allowForce = Boolean(force) && target_phase !== 'published' && target_phase !== 'archived';

    if (!isAllowedForward && !isAllowedBack && !allowForce) {
      const allowed = [...phaseConfig.allowedNext, ...phaseConfig.allowedPrev]
        .map(p => PHASE_LABELS[p])
        .join(', ') || 'aucune';
      return NextResponse.json(
        {
          success: false,
          error: `Transition non autorisée depuis "${PHASE_LABELS[currentPhase]}". Transitions autorisées : ${allowed}`,
        },
        { status: 400 }
      );
    }

    // ── Vérification des prérequis (uniquement pour progression en avant) ─────
    let prerequisiteChecks: PrerequisiteCheck[] = [];
    if (targetIdx > currentIdx) {
      const { passed, checks } = await checkPrerequisites(supabase, competition_id, target_phase);
      prerequisiteChecks = checks;

      if (!passed && !allowForce) {
        const failedChecks = checks.filter(c => !c.passed);
        return NextResponse.json(
          {
            success: false,
            error: 'Prérequis non satisfaits',
            prerequisite_checks: checks,
            failed_checks: failedChecks.map(c => c.label),
          },
          { status: 422 }
        );
      }
    }

    // ── Mise à jour de l'état workflow ────────────────────────────────────────
    const newCompletedSteps = targetIdx > currentIdx
      ? [...new Set([...completedSteps, currentPhase])]
      : completedSteps.filter(s => PHASE_ORDER.indexOf(s) < targetIdx);

    const { error: updateError } = await supabase
      .from('competition_workflow_states')
      .update({
        phase: target_phase,
        completed_steps: newCompletedSteps,
        last_transition_at: new Date().toISOString(),
        last_transition_by: user.id,
        notes: notes ?? null,
      })
      .eq('competition_id', competition_id);

    if (updateError) {
      return NextResponse.json(
        { success: false, error: 'Erreur lors de la mise à jour de l\'état workflow' },
        { status: 500 }
      );
    }

    // ── Journal d'audit ───────────────────────────────────────────────────────
    await supabase.from('competition_workflow_audit_log').insert({
      competition_id,
      from_step: currentPhase,
      to_step: target_phase,
      transitioned_by: user.id,
      transitioned_at: new Date().toISOString(),
      notes: notes ?? null,
      prerequisites_checked: prerequisiteChecks.reduce(
        (acc, c) => ({ ...acc, [c.key]: { passed: c.passed, detail: c.detail ?? '' } }),
        {}
      ),
      metadata: {
        user_email: user.email ?? '',
        completed_steps_after: newCompletedSteps,
      },
    });

    // ── Broadcast realtime via notification in-app ────────────────────────────
    const { data: competition } = await supabase
      .from('competitions')
      .select('name')
      .eq('id', competition_id)
      .maybeSingle();

    const competitionName = competition?.name ?? 'Compétition';
    const direction = targetIdx > currentIdx ? '→' : '←';

    const { data: staffProfiles } = await supabase
      .from('profiles')
      .select('id')
      .in('role', ['federation', 'ligue', 'staff', 'admin']);

    if (staffProfiles && staffProfiles.length > 0) {
      const notifRows = staffProfiles.map(p => ({
        user_id: p.id,
        title: `🔄 Workflow mis à jour — ${competitionName}`,
        message: `Phase ${direction} : ${PHASE_LABELS[currentPhase]} → ${PHASE_LABELS[target_phase]}`,
        type: 'info',
        is_read: false,
        created_at: new Date().toISOString(),
      }));
      await supabase.from('notifications').insert(notifRows);
    }

    // ── Auto-seed brackets when transitioning to 'draws' ─────────────────────
    let autoSeedResult: {
      generated?: Array<{ category: string; participants_count: number; bracket_type: string }>;
      skipped?: string[];
      errors?: Array<{ category: string; error: string }>;
      message?: string;
      error?: string;
    } | null = null;

    if (target_phase === 'draws' && targetIdx > currentIdx) {
      try {
        const baseUrl = getSiteUrl() ?? 'http://localhost:3000';
        const seedRes = await fetch(`${baseUrl}/api/competition/auto-seed-brackets`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: req.headers.get('cookie') ?? '',
          },
          body: JSON.stringify({ competition_id }),
        });
        if (seedRes.ok) {
          autoSeedResult = await seedRes.json();
        } else {
          const errBody = await seedRes.json().catch(() => ({}));
          autoSeedResult = { error: errBody.error ?? 'Erreur lors de l\'auto-génération des brackets' };
        }
      } catch (seedErr) {
        autoSeedResult = { error: seedErr instanceof Error ? seedErr.message : 'Erreur auto-seed' };
      }
    }

    // ── Auto-distribute tatami matches when transitioning to 'tatami' ─────────
    let autoTatamiResult: {
      generated?: Array<{ category: string; matches_scheduled: number; rounds: number; tatamis_used: number[] }>;
      skipped?: string[];
      errors?: Array<{ category: string; error: string }>;
      message?: string;
      error?: string;
      total_slots?: number;
      tatami_count?: number;
      recovery_interval_minutes?: number;
      schedule_window?: { start: string; end: string; duration_hours: number } | null;
    } | null = null;

    if (target_phase === 'tatami' && targetIdx > currentIdx) {
      try {
        const baseUrl = getSiteUrl() ?? 'http://localhost:3000';
        const tatamiRes = await fetch(`${baseUrl}/api/competition/auto-distribute-tatami`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: req.headers.get('cookie') ?? '',
          },
          body: JSON.stringify({ competition_id }),
        });
        if (tatamiRes.ok) {
          autoTatamiResult = await tatamiRes.json();
        } else {
          const errBody = await tatamiRes.json().catch(() => ({}));
          autoTatamiResult = { error: errBody.error ?? 'Erreur lors de la distribution automatique des tatamis' };
        }
      } catch (tatamiErr) {
        autoTatamiResult = { error: tatamiErr instanceof Error ? tatamiErr.message : 'Erreur auto-distribution tatami' };
      }
    }

    // ── Dispatch phase transition emails to clubs and staff ───────────────────
    let emailDispatchResult: {
      sent?: number;
      failed?: number;
      recipients_count?: number;
      skipped?: boolean;
      reason?: string;
      error?: string;
    } | null = null;

    if (targetIdx > currentIdx) {
      try {
        const baseUrl = getSiteUrl() ?? 'http://localhost:3000';
        const emailRes = await fetch(`${baseUrl}/api/email/competition-phase-transition`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: req.headers.get('cookie') ?? '',
          },
          body: JSON.stringify({
            competition_id,
            from_phase: currentPhase,
            to_phase: target_phase,
            competition_name: competitionName,
            notes: notes ?? null,
          }),
        });
        if (emailRes.ok) {
          emailDispatchResult = await emailRes.json();
        } else {
          const errBody = await emailRes.json().catch(() => ({}));
          emailDispatchResult = { error: errBody.error ?? 'Erreur lors de l\'envoi des emails de transition' };
        }
      } catch (emailErr) {
        emailDispatchResult = { error: emailErr instanceof Error ? emailErr.message : 'Erreur email dispatch' };
      }
    }

    // ── Calcul automatique du palmarès clubs lors de la publication ───────────
    let clubRankingsResult: {
      clubs_count?: number;
      top_clubs?: Array<{ rank: number; club: string; gold: number; silver: number; bronze: number; points: number }>;
      message?: string;
      published_at?: string;
      error?: string;
    } | null = null;

    if (target_phase === 'results' && targetIdx > currentIdx) {
      try {
        const baseUrl = getSiteUrl() ?? 'http://localhost:3000';
        const rankingsRes = await fetch(`${baseUrl}/api/competition/compute-club-rankings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: req.headers.get('cookie') ?? '',
          },
          body: JSON.stringify({ competition_id }),
        });
        if (rankingsRes.ok) {
          clubRankingsResult = await rankingsRes.json();
        } else {
          const errBody = await rankingsRes.json().catch(() => ({}));
          clubRankingsResult = { error: errBody.error ?? 'Erreur lors du calcul du palmarès clubs' };
        }
      } catch (rankingsErr) {
        clubRankingsResult = { error: rankingsErr instanceof Error ? rankingsErr.message : 'Erreur calcul palmarès' };
      }
    }

    // ── Mise à jour automatique du classement fédéral lors de la PUBLICATION ──
    // Déclenché sur la transition vers 'published' (et non 'results')
    let federalRankingsResult: {
      rows_snapshotted?: number;
      athletes_ranked?: number;
      top_rankings?: Array<{ rank: number; athlete: string; club: string | null; points: number }>;
      message?: string;
      computed_at?: string;
      skipped?: boolean;
      error?: string;
    } | null = null;

    if (target_phase === 'published' && targetIdx > currentIdx) {
      try {
        const baseUrl = getSiteUrl() ?? 'http://localhost:3000';
        const federalRes = await fetch(`${baseUrl}/api/competition/compute-federal-rankings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: req.headers.get('cookie') ?? '',
          },
          body: JSON.stringify({ competition_id }),
        });
        if (federalRes.ok) {
          federalRankingsResult = await federalRes.json();
        } else {
          const errBody = await federalRes.json().catch(() => ({}));
          federalRankingsResult = { error: errBody.error ?? 'Erreur lors de la mise à jour du classement fédéral' };
        }
      } catch (federalErr) {
        federalRankingsResult = { error: federalErr instanceof Error ? federalErr.message : 'Erreur classement fédéral' };
      }
    }

    // ── Appel automatique à workflow-step-notify après chaque transition réussie ──
    // Mappe les phases vers les steps de notification
    const PHASE_TO_NOTIFY_STEP: Partial<Record<CompetitionPhase, string>> = {
      open:      'enrollment',
      closed:    'validation',
      draws:     'draws',
      tatami:    'tatami',
      scoring:   'scoring',
      published: 'results',
    };

    let workflowNotifyResult: {
      notifications_sent?: number;
      emails_sent?: number;
      message?: string;
      skipped?: boolean;
      error?: string;
    } | null = null;

    const notifyStep = PHASE_TO_NOTIFY_STEP[target_phase];
    if (notifyStep && targetIdx > currentIdx) {
      try {
        const baseUrl = getSiteUrl() ?? 'http://localhost:3000';
        const notifyRes = await fetch(`${baseUrl}/api/competition/workflow-step-notify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: req.headers.get('cookie') ?? '',
          },
          body: JSON.stringify({
            competition_id,
            competition_name: competitionName,
            step: notifyStep,
            triggered_by: user.email ?? user.id,
          }),
        });
        if (notifyRes.ok) {
          workflowNotifyResult = await notifyRes.json();
        } else {
          const errBody = await notifyRes.json().catch(() => ({}));
          workflowNotifyResult = { error: errBody.error ?? 'Erreur lors de l\'envoi des notifications de phase' };
        }
      } catch (notifyErr) {
        workflowNotifyResult = { error: notifyErr instanceof Error ? notifyErr.message : 'Erreur workflow-step-notify' };
      }
    }

    return NextResponse.json({
      success: true,
      from_phase: currentPhase,
      to_phase: target_phase,
      from_phase_label: PHASE_LABELS[currentPhase],
      to_phase_label: PHASE_LABELS[target_phase],
      // Legacy aliases for backward compat
      from_step: currentPhase,
      to_step: target_phase,
      from_step_label: PHASE_LABELS[currentPhase],
      to_step_label: PHASE_LABELS[target_phase],
      completed_steps: newCompletedSteps,
      prerequisite_checks: prerequisiteChecks,
      message: `Transition effectuée : ${PHASE_LABELS[currentPhase]} ${direction} ${PHASE_LABELS[target_phase]}`,
      auto_seed: autoSeedResult,
      auto_tatami: autoTatamiResult,
      email_dispatch: emailDispatchResult,
      club_rankings: clubRankingsResult,
      federal_rankings: federalRankingsResult,
      workflow_notify: workflowNotifyResult,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    console.error('[workflow-transition] Error:', message);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
