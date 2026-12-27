'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { useCompetitionLocalIntegrity } from '@/hooks/useCompetitionLocalIntegrity';
import { inspectCompetitionLocalQueues } from '@/lib/offlineQueueIntegrity';
import { competitionIntegrityVerdict, integrityMessage, gatePrecompetitionDecision } from '@/lib/competitionReleaseIntegrity';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import PrecompetitionAnomalyCenter from '@/components/PrecompetitionAnomalyCenter';
import {
  completeCount, completeRows, precompetitionDecision, sameValidationScope,
  type PrecompetitionCheckId, type ValidationObservation, type ValidationScope,
} from '@/lib/precompetitionAnomalies';
import { CheckCircle2, XCircle, Clock, AlertTriangle, RefreshCw, ChevronDown, Shield, Scale, FileCheck, Layers, Play, Info, Loader2, MapPin, ClipboardList } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status: string;
}

type CheckStatus = 'loading' | 'ok' | 'warning' | 'error' | 'idle';

interface CheckItem {
  id: PrecompetitionCheckId;
  label: string;
  description: string;
  status: CheckStatus;
  source?: 'verified' | 'unavailable';
  detail: string;
  count?: number;
  total?: number;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
}

// ─── Status Config ─────────────────────────────────────────────────────────────

const statusConfig: Record<CheckStatus, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  idle: { icon: Clock, color: 'text-slate-400', bg: 'bg-slate-50', label: 'En attente' },
  loading: { icon: Loader2, color: 'text-blue-500', bg: 'bg-blue-50', label: 'Vérification...' },
  ok: { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'Validé' },
  warning: { icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50', label: 'Attention' },
  error: { icon: XCircle, color: 'text-rose-600', bg: 'bg-rose-50', label: 'Non conforme' },
};

const INITIAL_CHECKS: CheckItem[] = [
    {
      id: 'payments',
      label: 'Paiements des inscriptions publiques validés',
      description: 'Aucun paiement d’inscription publique ne reste en attente de validation',
      status: 'idle',
      detail: 'Sélectionnez une compétition pour vérifier',
      icon: FileCheck,
      color: 'text-emerald-700',
      bg: 'bg-emerald-50',
      border: 'border-emerald-200',
    },
    {
      id: 'brackets',
      label: 'Tirages publiés',
      description: 'Les tableaux de compétition ont été publiés',
      status: 'idle',
      detail: 'Sélectionnez une compétition pour vérifier',
      icon: Layers,
      color: 'text-violet-700',
      bg: 'bg-violet-50',
      border: 'border-violet-200',
    },
    {
      id: 'tatami',
      label: 'Matchs planifiés sur les tatamis',
      description: 'Chaque match planifié est affecté à un tatami',
      status: 'idle',
      detail: 'Sélectionnez une compétition pour vérifier',
      icon: MapPin,
      color: 'text-blue-700',
      bg: 'bg-blue-50',
      border: 'border-blue-200',
    },
    {
      id: 'referees',
      label: 'Arbitres confirmés',
      description: 'Un arbitre a confirmé sa disponibilité sur chaque tatami utilisé',
      status: 'idle',
      detail: 'Sélectionnez une compétition pour vérifier',
      icon: Shield,
      color: 'text-indigo-700',
      bg: 'bg-indigo-50',
      border: 'border-indigo-200',
    },
    {
      id: 'weighIn',
      label: 'Pesées complètes',
      description: 'Tous les athlètes Kyorugi approuvés ont passé la pesée',
      status: 'idle',
      detail: 'Sélectionnez une compétition pour vérifier',
      icon: Scale,
      color: 'text-amber-700',
      bg: 'bg-amber-50',
      border: 'border-amber-200',
    },
    {
      id: 'medical',
      label: 'Certificats médicaux vérifiés',
      description: 'Les certificats médicaux des inscriptions approuvées sont vérifiés',
      status: 'idle',
      detail: 'Sélectionnez une compétition pour vérifier',
      icon: FileCheck,
      color: 'text-rose-700',
      bg: 'bg-rose-50',
      border: 'border-rose-200',
    },
  ];

// ─── Component ─────────────────────────────────────────────────────────────────

export default function StaffPrecompetitionValidation() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const ownerId = user?.id ? String(user.id) : '';

  const [competitionList, setCompetitionList] = useState<{ ownerId: string; items: Competition[]; error: string } | null>(null);
  const currentList = isAuthorized && competitionList?.ownerId === ownerId ? competitionList : null;
  const competitions = currentList?.items ?? [];
  const [listRetry, setListRetry] = useState(0);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>('');
  const loadingCompetitions = !currentList;
  const [validatingScope, setValidatingScope] = useState<ValidationScope | null>(null);
  const [validation, setValidation] = useState<(ValidationObservation & { checks: CheckItem[]; readStartedAt?: number }) | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const scope: ValidationScope | null = isAuthorized && currentList?.items.some(item => item.id === selectedCompetitionId)
    ? { ownerId, competitionId: selectedCompetitionId } : null;
  const currentValidation = sameValidationScope(validation, scope) ? validation : null;
  const validating = sameValidationScope(validatingScope, scope);
  const validated = Boolean(currentValidation);
  const checks: CheckItem[] = currentValidation?.checks ?? INITIAL_CHECKS.map(check => validating
    ? { ...check, status: 'loading' as const, detail: 'Vérification en cours...' }
    : check);
  const localIntegrity = useCompetitionLocalIntegrity(scope);
  const integrityVerdict = competitionIntegrityVerdict(scope, localIntegrity, currentValidation?.readStartedAt);
  const serverDecision = currentValidation ? precompetitionDecision(checks) : null;
  const localSuspension = serverDecision === 'go' && integrityVerdict !== 'ready';
  const goNoGo = gatePrecompetitionDecision(serverDecision, integrityVerdict);
  const runIdRef = useRef(0);
  const lockedRunRef = useRef<number | null>(null);
  const scopeRef = useRef<ValidationScope | null>(null);
  scopeRef.current = scope;


  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // Load only for an authorized account. An old async response is never shared
  // across accounts or confused with the currently selected competition.
  useEffect(() => {
    let cancelled = false;
    setCompetitionList(null);
    setSelectedCompetitionId('');
    setValidation(null);
    setValidatingScope(null);
    setShowDropdown(false);
    runIdRef.current += 1;
    lockedRunRef.current = null;
    if (!isAuthorized || !ownerId) return;
    const fetchCompetitions = async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('competitions')
          .select('id, name, date_start, status')
          .in('status', ['à venir', 'en cours'])
          .order('date_start', { ascending: true })
          .limit(30);
        if (cancelled) return;
        if (error || !Array.isArray(data)) throw new Error('Lecture des compétitions impossible.');
        setCompetitionList({ ownerId, items: data, error: '' });
        if (data.length > 0) setSelectedCompetitionId(data[0].id);
      } catch {
        if (!cancelled) setCompetitionList({ ownerId, items: [], error: 'Impossible de charger les compétitions. Réessayez.' });
      }
    };
    fetchCompetitions();
    return () => { cancelled = true; runIdRef.current += 1; lockedRunRef.current = null; };
  }, [ownerId, isAuthorized, listRetry]);

  const selectCompetition = (competitionId: string) => {
    if (validating) return;
    runIdRef.current += 1;
    lockedRunRef.current = null;
    // Invalidate synchronously in case an old promise settles before React renders.
    scopeRef.current = null;
    setSelectedCompetitionId(competitionId);
    setShowDropdown(false);
    setValidation(null);
    setValidatingScope(null);
  };

  const runValidation = useCallback(async () => {
    const activeScope = scopeRef.current;
    if (!activeScope || lockedRunRef.current !== null) {
      if (!activeScope) showToast('Veuillez sélectionner une compétition', 'info');
      return;
    }
    const readStartedAt = inspectCompetitionLocalQueues(activeScope.ownerId, activeScope.competitionId).status === 'clear' && navigator.onLine ? Date.now() : undefined;
    const runId = ++runIdRef.current;
    lockedRunRef.current = runId;
    const isCurrentRun = () => runIdRef.current === runId && sameValidationScope(scopeRef.current, activeScope);
    setValidatingScope(activeScope);
    setValidation(null);

    let results: CheckItem[] = INITIAL_CHECKS.map(check => ({
      ...check, status: 'loading' as const, detail: 'Vérification en cours...',
    }));
    const updateCheck = (id: PrecompetitionCheckId, updates: Partial<CheckItem>) => {
      results = results.map(check => check.id === id ? { ...check, source: 'verified' as const, ...updates } : check);
    };
    const readFailed = (id: PrecompetitionCheckId, subject: string, message: string) =>
      updateCheck(id, { status: 'error' as const, source: 'unavailable' as const, detail: `Lecture impossible ${subject} : ${message}`, count: undefined, total: undefined });
    const incompleteMessage = 'Réponse incomplète; aucune absence de donnée ne peut être confirmée.';

    try {
      const supabase = createClient();
      const compId = activeScope.competitionId;
      const countOf = (table: string) =>
        supabase.from(table).select('id', { count: 'exact', head: true }).eq('competition_id', compId);

      // ── 0. Public registration payments ──────────────────────────────────────
      const pendingPayments = await countOf('competition_public_entries')
        .eq('payment_status', 'pending_verification');
      if (pendingPayments.error || !completeCount(pendingPayments.count)) {
        readFailed('payments', 'des paiements publics', pendingPayments.error?.message ?? incompleteMessage);
      } else {
        const count = pendingPayments.count;
        updateCheck('payments', {
          status: count === 0 ? 'ok' : 'error',
          detail: count === 0
            ? 'Aucun paiement en attente de validation'
            : `${count} paiement(s) en attente de validation`,
          count: Math.max(0, count === 0 ? 1 : 0),
          total: 1,
        });
      }

      if (!isCurrentRun()) return;

      // ── 1. Draws published ─────────────────────────────────────────────────────
      // Same sources as the server prerequisite for the tatami phase.
      const [legacyDraws, sessionDraws] = await Promise.all([
        countOf('competition_brackets').eq('publication_status', 'published'),
        countOf('bracket_generation_sessions').eq('status', 'published'),
      ]);
      const drawsError = legacyDraws.error ?? sessionDraws.error;
      if (drawsError || !completeCount(legacyDraws.count) || !completeCount(sessionDraws.count)) {
        readFailed('brackets', 'des tirages', drawsError?.message ?? incompleteMessage);
      } else {
        const published = legacyDraws.count + sessionDraws.count;
        updateCheck('brackets', published > 0
          ? { status: 'ok', detail: `${published} tirage(s) publié(s)`, count: published, total: published }
          : { status: 'error', detail: 'Aucun tirage publié pour cette compétition', count: 0, total: 0 });
      }

      if (!isCurrentRun()) return;

      // ── 2. Tatami slots ────────────────────────────────────────────────────────
      const { data: slotRows, error: slotsError, count: slotsCount } = await supabase
        .from('tatami_match_slots')
        .select('tatami_number', { count: 'exact' })
        .eq('competition_id', compId)
        .neq('slot_status', 'cancelled');
      const slotsReadable = !slotsError && completeRows(slotRows, slotsCount);
      const slots: Array<{ tatami_number: number | null }> = slotsReadable ? slotRows : [];
      const scheduledTatamis = [...new Set(
        slots.map(s => s.tatami_number).filter((n): n is number => typeof n === 'number'),
      )].sort((a, b) => a - b);
      if (!slotsReadable) {
        readFailed('tatami', 'des créneaux tatamis', slotsError?.message ?? incompleteMessage);
      } else if (slots.length === 0) {
        updateCheck('tatami', { status: 'error', detail: 'Aucun match planifié sur les tatamis', count: 0, total: 0 });
      } else {
        const withTatami = slots.filter(s => typeof s.tatami_number === 'number').length;
        updateCheck('tatami', {
          status: withTatami === slots.length ? 'ok' : 'error',
          detail: withTatami === slots.length
            ? `${slots.length} match(s) planifié(s) sur ${scheduledTatamis.length} tatami(s)`
            : `${slots.length - withTatami} match(s) planifié(s) sans tatami`,
          count: withTatami, total: slots.length,
        });
      }

      if (!isCurrentRun()) return;

      // ── 3. Referees ────────────────────────────────────────────────────────────
      // A tatami is covered when an arbiter confirmed availability ('disponible') on it.
      if (!slotsReadable) {
        readFailed('referees', 'des tatamis planifiés', slotsError?.message ?? incompleteMessage);
      } else if (scheduledTatamis.length === 0) {
        updateCheck('referees', { status: 'error', detail: 'Planifiez les tatamis avant de confirmer les arbitres', count: 0, total: 0 });
      } else {
        const { data: confirmedRows, error, count: confirmedCount } = await supabase
          .from('arbiter_availability_slots')
          .select('tatami_number', { count: 'exact' })
          .eq('competition_id', compId)
          .eq('status', 'disponible')
          .in('tatami_number', scheduledTatamis);
        if (error || !completeRows(confirmedRows, confirmedCount)) {
          readFailed('referees', 'des arbitres', error?.message ?? incompleteMessage);
        } else {
          const confirmed = new Set((confirmedRows ?? []).map((r: { tatami_number: number }) => r.tatami_number));
          const missing = scheduledTatamis.filter(t => !confirmed.has(t));
          updateCheck('referees', {
            status: missing.length === 0 ? 'ok' : 'error',
            detail: missing.length === 0
              ? `Arbitre confirmé sur les ${scheduledTatamis.length} tatami(s)`
              : `Tatami(s) sans arbitre confirmé : ${missing.join(', ')}`,
            count: scheduledTatamis.length - missing.length, total: scheduledTatamis.length,
          });
        }
      }

      if (!isCurrentRun()) return;

      // ── 4. Weigh-in (approved Kyorugi entries only) ────────────────────────────
      const { data: kyorugiEntries, error: weighInError, count: weighInCount } = await supabase
        .from('athlete_competition_entries')
        .select('id, weigh_in_status', { count: 'exact' })
        .eq('competition_id', compId)
        .eq('admin_approval_status', 'approved')
        .ilike('competition_type', 'kyorugi');
      if (weighInError || !completeRows(kyorugiEntries, weighInCount)) {
        readFailed('weighIn', 'des pesées', weighInError?.message ?? incompleteMessage);
      } else if (!kyorugiEntries || kyorugiEntries.length === 0) {
        updateCheck('weighIn', { status: 'ok', detail: 'Non requis : aucun athlète Kyorugi approuvé', count: 0, total: 0 });
      } else {
        const total = kyorugiEntries.length;
        const pending = kyorugiEntries.filter((e: { weigh_in_status: string | null }) => e.weigh_in_status === 'pending' || e.weigh_in_status === 'not_required').length;
        const failed = kyorugiEntries.filter((e: { weigh_in_status: string | null }) => e.weigh_in_status === 'failed').length;
        const done = total - pending;
        updateCheck('weighIn', {
          status: pending === 0 && failed === 0 ? 'ok' : 'error',
          detail: pending > 0
            ? `${pending} athlète(s) Kyorugi sans pesée complétée sur ${total}`
            : failed > 0
              ? `${failed} athlète(s) Kyorugi hors catégorie de poids`
              : `${total} pesée(s) Kyorugi complétée(s)`,
          count: done, total,
        });
      }

      if (!isCurrentRun()) return;

      // ── 5. Medical certificates (approved entries) ─────────────────────────────
      const [{ data: competition, error: competitionError }, { data: entries, error: entriesError, count: entriesCount }] = await Promise.all([
        supabase.from('competitions').select('require_medical_cert').eq('id', compId).maybeSingle(),
        supabase
          .from('athlete_competition_entries')
          .select('id, medical_cert_status, medical_cert_valid', { count: 'exact' })
          .eq('competition_id', compId)
          .eq('admin_approval_status', 'approved'),
      ]);
      const medicalError = competitionError ?? entriesError;
      if (medicalError || !competition || !completeRows(entries, entriesCount)) {
        readFailed('medical', 'des certificats médicaux', medicalError?.message ?? incompleteMessage);
      } else if (!entries || entries.length === 0) {
        updateCheck('medical', { status: 'error', detail: 'Aucune inscription approuvée pour cette compétition', count: 0, total: 0 });
      } else {
        const total = entries.length;
        const verified = entries.filter((e: { medical_cert_status: string | null; medical_cert_valid: boolean | null }) => e.medical_cert_status === 'verified' || e.medical_cert_valid === true).length;
        const required = competition?.require_medical_cert !== false;
        updateCheck('medical', {
          status: verified === total ? 'ok' : required ? 'error' : 'warning',
          detail: verified === total
            ? `${total} certificat(s) médicaux vérifiés`
            : `${verified}/${total} certificats vérifiés${required ? '' : ' (certificat non obligatoire pour cette compétition)'}`,
          count: verified, total,
        });
      }

    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'erreur inconnue';
      results = results.map(check => check.status === 'loading'
        ? { ...check, status: 'error' as const, source: 'unavailable' as const, detail: `Vérification interrompue : ${message}`, count: undefined, total: undefined }
        : check);
      if (isCurrentRun()) showToast('La validation n’a pas pu être terminée.', 'error');
    } finally {
      if (isCurrentRun()) {
        // Fail closed even if a control was unexpectedly skipped.
        results = results.map(check => check.status === 'loading' || check.status === 'idle'
          ? { ...check, status: 'error' as const, source: 'unavailable' as const, detail: 'Contrôle non terminé; relancez la vérification.' }
          : check);
        setValidation({ ...activeScope, readStartedAt: inspectCompetitionLocalQueues(activeScope.ownerId, activeScope.competitionId).status === 'clear' && navigator.onLine ? readStartedAt : undefined, checkedAt: new Date().toISOString(), checks: results });
        setValidatingScope(null);
      }
      if (lockedRunRef.current === runId) lockedRunRef.current = null;
    }
  }, [showToast]);

  const selectedCompetition = competitions.find(c => c.id === selectedCompetitionId);

  const okCount = checks.filter(c => c.status === 'ok').length;
  const warnCount = checks.filter(c => c.status === 'warning').length;
  const errorCount = checks.filter(c => c.status === 'error').length;

  if (guardLoading || !isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Toast */}
      {toast && (
        <div className={`fixed top-20 right-4 z-50 px-5 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all ${
          toast.type === 'success' ? 'bg-emerald-600 text-white' :
          toast.type === 'error'? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'
        }`}>
          {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> :
           toast.type === 'error' ? <XCircle className="w-4 h-4" /> :
           <Info className="w-4 h-4" />}
          {toast.message}
        </div>
      )}

      <div className="max-w-4xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow">
              <ClipboardList className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Validation Pré-Compétition</h1>
              <p className="text-sm text-slate-500">Checklist go/no-go avant le démarrage officiel</p>
            </div>
          </div>
        </div>

        {/* Competition Selector */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-6">
          <label className="block text-sm font-semibold text-slate-700 mb-2">
            Compétition à valider
          </label>
          {loadingCompetitions ? (
            <div className="flex items-center gap-2 text-slate-400 text-sm py-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Chargement des compétitions...
            </div>
          ) : currentList?.error ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-800" role="alert">
              {currentList.error}<button type="button" onClick={() => setListRetry(value => value + 1)} className="rounded-lg border border-rose-200 px-3 py-2 font-semibold">Réessayer</button>
            </div>
          ) : competitions.length === 0 ? (
            <p className="text-sm text-slate-400 py-2">Aucune compétition active disponible</p>
          ) : (
            <div className="relative">
              <button
                onClick={() => setShowDropdown(!showDropdown)}
                disabled={validating}
                className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 hover:border-blue-400 transition-colors"
              >
                <span className="font-medium">
                  {selectedCompetition ? selectedCompetition.name : 'Sélectionner une compétition'}
                </span>
                <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showDropdown ? 'rotate-180' : ''}`} />
              </button>
              {showDropdown && (
                <div className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                  {competitions.map(c => (
                    <button
                      key={c.id}
                      onClick={() => selectCompetition(c.id)}
                      disabled={validating}
                      className={`w-full text-left px-4 py-3 text-sm hover:bg-slate-50 transition-colors border-b border-slate-100 last:border-0 ${c.id === selectedCompetitionId ? 'bg-blue-50 text-blue-700 font-medium' : 'text-slate-700'}`}
                    >
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{c.date_start ? new Date(c.date_start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''} · {c.status}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            onClick={runValidation}
            disabled={validating || !scope}
            className="mt-4 w-full flex items-center justify-center gap-2 px-5 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl font-semibold text-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
          >
            {validating ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Vérification en cours...</>
            ) : (
              <><RefreshCw className="w-4 h-4" /> Lancer la validation</>
            )}
          </button>
        </div>

        {scope && <div role="status" className={'mb-6 rounded-xl border p-4 flex flex-wrap gap-2 justify-between items-center text-sm ' + (integrityVerdict === 'ready' ? 'bg-white border-slate-200 text-slate-600' : 'bg-amber-50 border-amber-200 text-amber-900')}>
          <span>{integrityMessage(integrityVerdict, localIntegrity)} <span className="text-xs">Contrôle limité à cet appareil.</span></span>
          <Link href="/offline" className="font-semibold underline">Centre hors ligne</Link>
        </div>}

        {/* Go / No-Go Banner */}
        {goNoGo && (
          <div className={`rounded-2xl border-2 p-5 mb-6 flex items-center gap-4 ${
            goNoGo === 'go' ?'bg-emerald-50 border-emerald-300' :'bg-rose-50 border-rose-300'
          }`}>
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 ${
              goNoGo === 'go' ? 'bg-emerald-100' : 'bg-rose-100'
            }`}>
              {goNoGo === 'go'
                ? <Play className="w-7 h-7 text-emerald-600" />
                : <AlertTriangle className="w-7 h-7 text-rose-600" />
              }
            </div>
            <div>
              <div className={`text-xl font-bold ${goNoGo === 'go' ? 'text-emerald-800' : 'text-rose-800'}`}>
                {goNoGo === 'go' ? '✓ GO indicatif — Checklist conforme' : (localSuspension ? 'GO suspendu — Intégrité locale à vérifier' : '✗ NO-GO — Actions requises avant démarrage')}
              </div>
              <div className={`text-sm mt-1 ${goNoGo === 'go' ? 'text-emerald-600' : 'text-rose-600'}`}>
                {goNoGo === 'go'
                  ? `${okCount} point(s) validés${warnCount > 0 ? `, ${warnCount} avertissement(s) à surveiller` : ''} — Autorisation officielle à confirmer`
                  : localSuspension ? integrityMessage(integrityVerdict, localIntegrity) : `${errorCount} point(s) bloquant(s) ou non vérifiables — Consultez le centre des anomalies`
                }
              </div>
            </div>
          </div>
        )}

        {/* KPI Summary */}
        {validated && (
          <div className="grid grid-cols-3 gap-3 mb-6">
            <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
              <div className="text-2xl font-bold text-emerald-600">{okCount}</div>
              <div className="text-xs text-slate-500 mt-1">Validés</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
              <div className="text-2xl font-bold text-amber-500">{warnCount}</div>
              <div className="text-xs text-slate-500 mt-1">Avertissements</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
              <div className="text-2xl font-bold text-rose-600">{errorCount}</div>
              <div className="text-xs text-slate-500 mt-1">Non conformes</div>
            </div>
          </div>
        )}

        {scope && selectedCompetition && (
          <PrecompetitionAnomalyCenter
            key={`${ownerId}:${selectedCompetitionId}`}
            ownerId={ownerId}
            competitionId={selectedCompetitionId}
            competitionName={selectedCompetition.name}
            observation={currentValidation}
            validating={validating}
            onRecheck={runValidation}
          />
        )}

        {/* Checklist */}
        <div className="space-y-3">
          {checks.map((check, idx) => {
            const StatusIcon = statusConfig[check.status].icon;
            const CheckIcon = check.icon;
            const isLoading = check.status === 'loading';
            const progressPct = check.total && check.total > 0 ? Math.round(((check.count ?? 0) / check.total) * 100) : null;

            return (
              <div
                key={check.id}
                className={`bg-white rounded-2xl border shadow-sm p-5 transition-all ${
                  check.status === 'ok' ? 'border-emerald-200' :
                  check.status === 'error' ? 'border-rose-200' :
                  check.status === 'warning'? 'border-amber-200' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start gap-4">
                  {/* Check Icon */}
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${check.bg}`}>
                    <CheckIcon className={`w-5 h-5 ${check.color}`} />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">#{idx + 1}</span>
                        <h3 className="font-semibold text-slate-900 text-sm">{check.label}</h3>
                      </div>
                      {/* Status Badge */}
                      <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${statusConfig[check.status].bg} ${statusConfig[check.status].color}`}>
                        <StatusIcon className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        {check.source === 'unavailable' ? 'Lecture impossible' : statusConfig[check.status].label}
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 mb-2">{check.description}</p>

                    {/* Detail */}
                    <p className={`text-xs font-medium ${
                      check.status === 'ok' ? 'text-emerald-700' :
                      check.status === 'error' ? 'text-rose-700' :
                      check.status === 'warning'? 'text-amber-700' : 'text-slate-400'
                    }`}>
                      {check.detail}
                    </p>

                    {/* Progress Bar */}
                    {progressPct !== null && check.status !== 'idle' && check.status !== 'loading' && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                          <span>{check.count} / {check.total}</span>
                          <span>{progressPct}%</span>
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${
                              progressPct === 100 ? 'bg-emerald-500' :
                              progressPct >= 50 ? 'bg-amber-400': 'bg-rose-400'
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Info Footer */}
        <div className="mt-6 bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-start gap-3">
          <Info className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
          <p className="text-xs text-blue-700">
            Cette checklist présente les contrôles réalisés lors de la dernière vérification de la compétition sélectionnée.
            Un statut <strong>GO indicatif</strong> indique que les contrôles de cet écran sont conformes ; la transition officielle reste régie par le workflow serveur.
            Les avertissements (<strong>Attention</strong>) n'empêchent pas le démarrage mais doivent être surveillés.
          </p>
        </div>

      </div>
    </div>
  );
}
