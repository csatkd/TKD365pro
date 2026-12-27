'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TopBar from '@/components/TopBar';
import PendingValidationQueueView, {
  type PendingValidationQueueItem,
} from '@/components/PendingValidationQueueView';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  findDuplicateGradeIds,
  findDuplicateRegistrationIds,
  getQueuePriority,
  getRegistrationReviewIssues,
  getValidationQueueAccess,
  type GradeCheckRow,
  type RegistrationCheckRow,
} from '@/lib/pendingValidationQueue';
import Link from '@/lib/next-compat/link';
import { AlertTriangle, ClipboardCheck, ExternalLink } from 'lucide-react';

export const dynamic = 'force-dynamic';

const QUEUE_LIMIT = 1000;

function relatedRecord(value: unknown): Record<string, unknown> {
  if (Array.isArray(value)) return (value[0] ?? {}) as Record<string, unknown>;
  return (value ?? {}) as Record<string, unknown>;
}

function toText(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function roleName(role: string | null | undefined, isSuperAdmin: boolean): string {
  if (isSuperAdmin) return 'Super administrateur';
  const names: Record<string, string> = {
    federation: 'Fédération',
    ligue: 'Ligue',
    maitre: 'Maître',
    club: 'Club',
    coach: 'Coach',
  };
  return names[role ?? ''] ?? 'Agent';
}

export default function ValidationCentraliseePage() {
  const { user, profile, loading: authLoading } = useAuth();
  const access = useMemo(() => getValidationQueueAccess(profile ? {
    role: profile.role,
    clubId: profile.clubId,
    isActive: profile.isActive,
    isAdmin: profile.isAdmin,
    isSuperAdmin: profile.isSuperAdmin,
  } : null), [profile]);
  const [items, setItems] = useState<PendingValidationQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const requestVersion = useRef(0);

  const loadQueue = useCallback(async () => {
    const requestId = ++requestVersion.current;
    if (!user || !access.authorized) {
      setItems([]);
      setLoadErrors([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadErrors([]);
    const supabase = createClient();
    const jobs: Array<Promise<{ items: PendingValidationQueueItem[]; error: string | null; source: string; truncated?: boolean }>> = [];

    if (access.canReadRegistrations) {
      jobs.push((async () => {
        const selection = [
          'id', 'athlete_id', 'competition_id', 'competition_name', 'competition_date',
          'discipline', 'category_name', 'weight_category', 'entry_status',
          'admin_approval_status', 'admin_notes', 'rejection_reason', 'submitted_at',
          'created_at', 'licence_url', 'licence_status', 'medical_cert_url',
          'medical_cert_status', 'payment_proof_url', 'payment_proof_status',
          'athlete:athletes!athlete_competition_entries_athlete_id_fkey!inner(name,club_id,clubs(name))',
        ].join(',');
        let query = supabase
          .from('athlete_competition_entries')
          .select(selection)
          .in('admin_approval_status', ['pending', 'changes_requested'])
          .order('submitted_at', { ascending: true })
          .limit(QUEUE_LIMIT);
        if (access.clubId) query = query.eq('athlete.club_id', access.clubId);

        const { data, error } = await query;
        if (error) return { items: [], error: error.message, source: 'Inscriptions de compétition' };
        const rows = (data ?? []) as unknown as Array<RegistrationCheckRow & Record<string, any>>;
        const duplicateIds = findDuplicateRegistrationIds(rows);
        const resultItems = rows.map((row) => {
          const athlete = relatedRecord(row.athlete);
          const club = relatedRecord(athlete.clubs);
          const checks = getRegistrationReviewIssues(row);
          if (duplicateIds.has(row.id)) checks.push('Doublon possible pour cet athlète, cette compétition et cette catégorie');
          const reason = checks.length > 0
            ? checks.join(' · ')
            : row.admin_approval_status === 'changes_requested'
              ? 'Des modifications demandées restent à examiner.'
              : 'La demande attend une décision de validation humaine.';
          const createdAt = row.submitted_at || row.created_at || null;
          const status = row.admin_approval_status === 'changes_requested'
            ? 'Modifications demandées'
            : 'En attente de validation';
          const athleteName = toText(athlete.name, 'Athlète sans nom');
          const competition = toText(row.competition_name, 'Compétition sans nom');
          return {
            id: `inscription-${row.id}`,
            source: 'registration' as const,
            title: `${athleteName} — ${competition}`,
            scope: [toText(club.name), toText(row.discipline), toText(row.category_name || row.weight_category)]
              .filter(Boolean).join(' · ') || 'Périmètre compétition',
            status,
            reason,
            checks,
            createdAt,
            href: access.clubId ? '/coach-club-registrations' : '/staff-registration-review',
            priority: getQueuePriority(createdAt),
          };
        });
        return {
          items: resultItems,
          error: null,
          source: 'Inscriptions de compétition',
          truncated: rows.length === QUEUE_LIMIT,
        };
      })());
    }

    if (access.canReadPayments) {
      jobs.push((async () => {
        const { data, error } = await supabase
          .from('staff_competition_payment_review')
          .select('id, competition_id, competition_name, athlete_full_name, athlete_license_no, club_name, payment_status, entry_fee, payment_amount, payment_ref, receipt_url, payment_submitted_at, created_at, updated_at, medical_cert_valid, licence_valid')
          .eq('payment_status', 'pending_verification')
          .order('created_at', { ascending: true })
          .limit(QUEUE_LIMIT);
        if (error) return { items: [], error: error.message, source: 'Paiements publics' };
        const rows = (data ?? []) as Array<Record<string, any>>;
        const referenceCounts = new Map<string, number>();
        rows.forEach((row) => {
          const reference = toText(row.payment_ref).trim().toLowerCase();
          if (reference) referenceCounts.set(reference, (referenceCounts.get(reference) ?? 0) + 1);
        });
        const resultItems = rows.map((row) => {
          const checks: string[] = [];
          if (!row.receipt_url) checks.push('Justificatif de paiement manquant');
          const reference = toText(row.payment_ref).trim().toLowerCase();
          if (reference && (referenceCounts.get(reference) ?? 0) > 1) checks.push('Référence de paiement potentiellement réutilisée');
          const amount = Number(row.payment_amount);
          const expected = Number(row.entry_fee);
          if (
            row.payment_amount != null &&
            row.entry_fee != null &&
            Number.isFinite(amount) &&
            Number.isFinite(expected) &&
            amount !== expected
          ) {
            checks.push('Montant soumis différent des frais attendus');
          }
          if (row.licence_valid === false) checks.push('Licence signalée non valide');
          if (row.medical_cert_valid === false) checks.push('Certificat médical signalé non valide');
          const createdAt = row.payment_submitted_at || row.created_at || row.updated_at || null;
          const athlete = toText(row.athlete_full_name, 'Athlète sans nom');
          const competition = toText(row.competition_name, 'Compétition sans nom');
          return {
            id: `paiement-${row.id}`,
            source: 'payment' as const,
            title: `${athlete} — ${competition}`,
            scope: toText(row.club_name, toText(row.athlete_license_no, 'Paiement d’inscription publique')),
            status: 'Paiement à vérifier',
            reason: checks.length > 0 ? checks.join(' · ') : 'Le paiement attend une vérification humaine.',
            checks,
            createdAt,
            href: '/staff-competition-payment-review',
            priority: getQueuePriority(createdAt),
          };
        });
        return {
          items: resultItems,
          error: null,
          source: 'Paiements publics',
          truncated: rows.length === QUEUE_LIMIT,
        };
      })());
    }

    if (access.canReadGrades) {
      jobs.push((async () => {
        const query = () => supabase
          .from('grade_passages')
          .select('id, athlete_id, candidate_name, license_no, club, club_id, ligue, current_belt, target_belt, exam_date, exam_result, approved_at, rejected_at, created_at')
          .order('created_at', { ascending: true })
          .limit(QUEUE_LIMIT);
        let approvalQuery = query().is('approved_at', null).is('rejected_at', null);
        let resultQuery = query().eq('exam_result', 'en attente').is('rejected_at', null);
        if (access.clubId) {
          approvalQuery = approvalQuery.eq('club_id', access.clubId);
          resultQuery = resultQuery.eq('club_id', access.clubId);
        }
        const [approvalResult, examResult] = await Promise.all([approvalQuery, resultQuery]);
        if (approvalResult.error && examResult.error) {
          return { items: [], error: `${approvalResult.error.message}; ${examResult.error.message}`, source: 'Passages de grade' };
        }
        const error = approvalResult.error || examResult.error;
        const rowsById = new Map<string, Record<string, any>>();
        [...(approvalResult.data ?? []), ...(examResult.data ?? [])].forEach((row: Record<string, any>) => rowsById.set(row.id, row));
        const rows = [...rowsById.values()].filter((row) =>
          !row.rejected_at &&
          (!row.approved_at || row.exam_result === 'en attente'),
        ) as Array<GradeCheckRow & Record<string, any>>;
        const duplicateIds = findDuplicateGradeIds(rows);
        const resultItems = rows.map((row) => {
          const checks: string[] = [];
          if (duplicateIds.has(row.id)) checks.push('Plusieurs demandes actives ciblent le même grade pour cet athlète');
          const awaitingApproval = !row.approved_at;
          const createdAt = row.created_at || null;
          return {
            id: `grade-${row.id}`,
            source: 'grade' as const,
            title: `${toText(row.candidate_name, 'Athlète sans nom')} — ${toText(row.target_belt, 'grade non précisé')}`,
            scope: [toText(row.club), toText(row.ligue), toText(row.license_no)].filter(Boolean).join(' · ') || 'Périmètre grade',
            status: awaitingApproval ? 'Validation en attente' : 'Résultat à enregistrer',
            reason: checks.length > 0
              ? checks.join(' · ')
              : awaitingApproval
                ? 'La demande attend une revue par le responsable habilité.'
                : 'Le résultat de grade reste à saisir dans le parcours officiel.',
            checks,
            createdAt,
            href: '/passage-grades',
            priority: getQueuePriority(createdAt),
          };
        });
        return {
          items: resultItems,
          error: error?.message ?? null,
          source: 'Passages de grade',
          truncated: approvalResult.data?.length === QUEUE_LIMIT || examResult.data?.length === QUEUE_LIMIT,
        };
      })());
    }

    if (access.canReadClubEvents) {
      jobs.push((async () => {
        let query = supabase
          .from('club_events')
          .select('id, club_id, title, event_type, event_status, start_datetime, created_at')
          .eq('event_status', 'planifie')
          .order('created_at', { ascending: true })
          .limit(QUEUE_LIMIT);
        if (access.clubId) query = query.eq('club_id', access.clubId);
        const { data, error } = await query;
        if (error) return { items: [], error: error.message, source: 'Activités de club' };
        const rows = (data ?? []) as Array<Record<string, any>>;
        const resultItems = rows.map((row) => {
          const createdAt = row.created_at || null;
          return {
            id: `activite-${row.id}`,
            source: 'club_event' as const,
            title: toText(row.title, 'Activité sans titre'),
            scope: toText(row.event_type, 'Activité de club'),
            status: 'À confirmer par le club',
            reason: 'L’activité est planifiée et attend la confirmation de son responsable.',
            checks: [],
            createdAt,
            href: '/club-agenda',
            priority: getQueuePriority(createdAt),
          };
        });
        return {
          items: resultItems,
          error: null,
          source: 'Activités de club',
          truncated: rows.length === QUEUE_LIMIT,
        };
      })());
    }

    if (access.canReadCompetitionWorkflow) {
      jobs.push((async () => {
        const { data: workflowRows, error: workflowError } = await supabase
          .from('competition_workflow_states')
          .select('competition_id, phase, current_step')
          .eq('phase', 'results')
          .limit(QUEUE_LIMIT);
        if (workflowError) return { items: [], error: workflowError.message, source: 'Validation des résultats' };
        const pendingWorkflows = (workflowRows ?? []) as Array<Record<string, any>>;
        const competitionIds = [...new Set(pendingWorkflows.map((row) => row.competition_id).filter(Boolean))];
        if (competitionIds.length === 0) return { items: [], error: null, source: 'Validation des résultats' };

        const [{ data: competitions, error: competitionsError }, { data: auditRows, error: auditError }] = await Promise.all([
          supabase
            .from('competitions')
            .select('id, name')
            .in('id', competitionIds),
          supabase
            .from('competition_workflow_audit_log')
            .select('competition_id, transitioned_at')
            .in('competition_id', competitionIds)
            .order('transitioned_at', { ascending: false })
            .limit(QUEUE_LIMIT),
        ]);
        const competitionNames = new Map((competitions ?? []).map((row: Record<string, any>) => [row.id, row.name]));
        const latestAudit = new Map<string, string>();
        (auditRows ?? []).forEach((row: Record<string, any>) => {
          if (row.competition_id && row.transitioned_at && !latestAudit.has(row.competition_id)) {
            latestAudit.set(row.competition_id, row.transitioned_at);
          }
        });
        return {
          items: pendingWorkflows.map((row) => {
            const createdAt = latestAudit.get(row.competition_id) ?? null;
            const name = toText(
              competitionNames.get(row.competition_id),
              `Compétition ${String(row.competition_id).slice(0, 8)}`,
            );
            return {
              id: `workflow-resultats-${row.competition_id}`,
              source: 'competition_workflow' as const,
              title: `${name} — résultats à valider`,
              scope: `Phase ${toText(row.phase, 'results')}${row.current_step ? ` · ${row.current_step}` : ''}`,
              status: 'Validation humaine requise',
              reason: 'Les résultats finaux doivent être examinés et validés dans le workflow avant leur publication.',
              checks: ['Aucune décision sportive n’est prise automatiquement'],
              createdAt,
              href: '/admin-event-panel?tab=workflow',
              priority: getQueuePriority(createdAt),
            };
          }),
          error: [competitionsError?.message, auditError?.message].filter(Boolean).join('; ') || null,
          source: 'Validation des résultats',
          truncated: pendingWorkflows.length === QUEUE_LIMIT || auditRows?.length === QUEUE_LIMIT,
        };
      })());
    }

    const results = await Promise.all(jobs);
    if (requestId !== requestVersion.current) return;
    const priorityOrder = { urgent: 0, high: 1, normal: 2 };
    setItems(results.flatMap((result) => result.items).sort((left, right) => {
      const byPriority = priorityOrder[left.priority] - priorityOrder[right.priority];
      if (byPriority !== 0) return byPriority;
      if (!left.createdAt) return 1;
      if (!right.createdAt) return -1;
      return new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
    }));
    setLoadErrors([
      ...results.filter((result) => result.error).map((result) => `${result.source} : ${result.error}`),
      ...results.filter((result) => result.truncated).map((result) => `${result.source} : limite de ${QUEUE_LIMIT} lignes atteinte; la file affichée peut être partielle.`),
    ]);
    setLoading(false);
  }, [access, user]);

  useEffect(() => {
    setItems([]);
    setLoadErrors([]);
    setLoading(authLoading || access.authorized);
    void loadQueue();
    return () => { requestVersion.current += 1; };
  }, [access.authorized, authLoading, loadQueue, profile?.id]);

  const officialChecklistAccess =
    profile?.isSuperAdmin === true ||
    ['federation', 'ligue', 'maitre'].includes(profile?.role ?? '');
  const workflowAccess = access.canReadCompetitionWorkflow;

  if (authLoading) {
    return <div className="min-h-screen bg-slate-50"><TopBar /><div className="mx-auto max-w-3xl p-10 text-center text-sm text-slate-500">Chargement du profil et des validations…</div></div>;
  }

  if (!access.authorized) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <main className="mx-auto max-w-2xl px-4 py-16 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Aucun périmètre de validation disponible</h1>
          <p className="mt-2 text-sm text-slate-600">Un compte actif de Fédération, Ligue, Maître, Club ou Coach avec un club rattaché est requis.</p>
        </main>
      </div>
    );
  }

  const error = loadErrors.length > 0 ? loadErrors.join(' ') : null;

  return (
    <div className="min-h-screen bg-[#f5f7f5]">
      <TopBar />
      <PendingValidationQueueView
        items={items}
        loading={loading}
        error={error}
        onRetry={() => void loadQueue()}
        onRefresh={() => void loadQueue()}
        roleLabel={roleName(profile?.role, profile?.isSuperAdmin === true)}
      />
      {officialChecklistAccess && (
        <div className="mx-auto mb-10 max-w-7xl px-4 sm:px-6 lg:px-8">
          <aside className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-indigo-950">Contrôles pré-compétition</h2>
                <p className="mt-1 text-xs leading-5 text-indigo-800">Les prérequis de brackets, tatamis, arbitres, pesées et certificats restent vérifiés dans la checklist dédiée. Les transitions et leur historique restent dans le workflow de compétition.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 self-start sm:self-auto">
              <Link href="/staff-precompetition-validation" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-indigo-300 bg-white px-3 text-sm font-semibold text-indigo-800 hover:bg-indigo-100" data-testid="link-precompetition-checklist">
                Checklist
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </Link>
              {workflowAccess && (
                <Link href="/admin-event-panel?tab=workflow" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-indigo-300 bg-white px-3 text-sm font-semibold text-indigo-800 hover:bg-indigo-100" data-testid="link-competition-workflow">
                  Workflow
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
