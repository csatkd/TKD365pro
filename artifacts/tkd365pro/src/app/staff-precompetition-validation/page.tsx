'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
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
  id: string;
  label: string;
  description: string;
  status: CheckStatus;
  detail: string;
  count?: number;
  total?: number;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
}

interface ValidationSummary {
  brackets: { assigned: number; total: number };
  tatami: { ready: number; total: number };
  referees: { confirmed: number; total: number };
  weighIn: { complete: number; total: number };
  medical: { verified: number; total: number };
}

// ─── Status Config ─────────────────────────────────────────────────────────────

const statusConfig: Record<CheckStatus, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  idle: { icon: Clock, color: 'text-slate-400', bg: 'bg-slate-50', label: 'En attente' },
  loading: { icon: Loader2, color: 'text-blue-500', bg: 'bg-blue-50', label: 'Vérification...' },
  ok: { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'Validé' },
  warning: { icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50', label: 'Attention' },
  error: { icon: XCircle, color: 'text-rose-600', bg: 'bg-rose-50', label: 'Non conforme' },
};

// ─── Component ─────────────────────────────────────────────────────────────────

export default function StaffPrecompetitionValidation() {
  const { user } = useAuth();
  const { isLoading: guardLoading } = useStaffGuard();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>('');
  const [loadingCompetitions, setLoadingCompetitions] = useState(true);
  const [validating, setValidating] = useState(false);
  const [validated, setValidated] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [goNoGo, setGoNoGo] = useState<'go' | 'no-go' | null>(null);

  const [checks, setChecks] = useState<CheckItem[]>([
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
  ]);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // Load competitions
  useEffect(() => {
    const fetchCompetitions = async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start, status')
        .in('status', ['à venir', 'en cours'])
        .order('date_start', { ascending: true })
        .limit(30);

      if (!error && data) {
        setCompetitions(data);
        if (data.length > 0) setSelectedCompetitionId(data[0].id);
      }
      setLoadingCompetitions(false);
    };
    fetchCompetitions();
  }, []);

  const updateCheck = (id: string, updates: Partial<CheckItem>) => {
    setChecks(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
  };

  const runValidation = useCallback(async () => {
    if (!selectedCompetitionId) {
      showToast('Veuillez sélectionner une compétition', 'info');
      return;
    }

    setValidating(true);
    setValidated(false);
    setGoNoGo(null);

    // Reset all to loading
    setChecks(prev => prev.map(c => ({ ...c, status: 'loading' as CheckStatus, detail: 'Vérification en cours...' })));

    try {
      const supabase = createClient();
      const compId = selectedCompetitionId;
      const countOf = (table: string) =>
        supabase.from(table).select('id', { count: 'exact', head: true }).eq('competition_id', compId);
      // A failed read is a blocking error: the checklist never reports GO on data it could not see.
      const readFailed = (id: string, subject: string, message: string) =>
        updateCheck(id, { status: 'error', detail: `Lecture impossible ${subject} : ${message}`, count: undefined, total: undefined });

      // ── 0. Public registration payments ──────────────────────────────────────
      const pendingPayments = await countOf('competition_public_entries')
        .eq('payment_status', 'pending_verification');
      if (pendingPayments.error) {
        readFailed('payments', 'des paiements publics', pendingPayments.error.message);
      } else {
        const count = pendingPayments.count ?? 0;
        updateCheck('payments', {
          status: count === 0 ? 'ok' : 'error',
          detail: count === 0
            ? 'Aucun paiement en attente de validation'
            : `${count} paiement(s) en attente de validation`,
          count: Math.max(0, count === 0 ? 1 : 0),
          total: 1,
        });
      }

      // ── 1. Draws published ─────────────────────────────────────────────────────
      // Same sources as the server prerequisite for the tatami phase.
      const [legacyDraws, sessionDraws] = await Promise.all([
        countOf('competition_brackets').eq('publication_status', 'published'),
        countOf('bracket_generation_sessions').eq('status', 'published'),
      ]);
      const drawsError = legacyDraws.error ?? sessionDraws.error;
      if (drawsError) {
        readFailed('brackets', 'des tirages', drawsError.message);
      } else {
        const published = (legacyDraws.count ?? 0) + (sessionDraws.count ?? 0);
        updateCheck('brackets', published > 0
          ? { status: 'ok', detail: `${published} tirage(s) publié(s)`, count: published, total: published }
          : { status: 'error', detail: 'Aucun tirage publié pour cette compétition', count: 0, total: 0 });
      }

      // ── 2. Tatami slots ────────────────────────────────────────────────────────
      const { data: slotRows, error: slotsError } = await supabase
        .from('tatami_match_slots')
        .select('tatami_number')
        .eq('competition_id', compId)
        .neq('slot_status', 'cancelled');
      const slots: Array<{ tatami_number: number | null }> = slotRows ?? [];
      const scheduledTatamis = [...new Set(
        slots.map(s => s.tatami_number).filter((n): n is number => typeof n === 'number'),
      )].sort((a, b) => a - b);
      if (slotsError) {
        readFailed('tatami', 'des créneaux tatamis', slotsError.message);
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

      // ── 3. Referees ────────────────────────────────────────────────────────────
      // A tatami is covered when an arbiter confirmed availability ('disponible') on it.
      if (slotsError) {
        readFailed('referees', 'des tatamis planifiés', slotsError.message);
      } else if (scheduledTatamis.length === 0) {
        updateCheck('referees', { status: 'error', detail: 'Planifiez les tatamis avant de confirmer les arbitres', count: 0, total: 0 });
      } else {
        const { data: confirmedRows, error } = await supabase
          .from('arbiter_availability_slots')
          .select('tatami_number')
          .eq('competition_id', compId)
          .eq('status', 'disponible')
          .in('tatami_number', scheduledTatamis);
        if (error) {
          readFailed('referees', 'des arbitres', error.message);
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

      // ── 4. Weigh-in (approved Kyorugi entries only) ────────────────────────────
      const { data: kyorugiEntries, error: weighInError } = await supabase
        .from('athlete_competition_entries')
        .select('id, weigh_in_status')
        .eq('competition_id', compId)
        .eq('admin_approval_status', 'approved')
        .ilike('competition_type', 'kyorugi');
      if (weighInError) {
        readFailed('weighIn', 'des pesées', weighInError.message);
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

      // ── 5. Medical certificates (approved entries) ─────────────────────────────
      const [{ data: competition, error: competitionError }, { data: entries, error: entriesError }] = await Promise.all([
        supabase.from('competitions').select('require_medical_cert').eq('id', compId).maybeSingle(),
        supabase
          .from('athlete_competition_entries')
          .select('id, medical_cert_status, medical_cert_valid')
          .eq('competition_id', compId)
          .eq('admin_approval_status', 'approved'),
      ]);
      const medicalError = competitionError ?? entriesError;
      if (medicalError) {
        readFailed('medical', 'des certificats médicaux', medicalError.message);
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

      setValidated(true);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'erreur inconnue';
      setChecks(prev => prev.map(c => c.status === 'loading'
        ? { ...c, status: 'error' as CheckStatus, detail: `Vérification interrompue : ${message}` }
        : c));
      setValidated(true);
      showToast('La validation n’a pas pu être terminée.', 'error');
    } finally {
      setValidating(false);
    }
  }, [selectedCompetitionId, showToast]);

  // Compute go/no-go after validation
  useEffect(() => {
    if (!validated) return;
    const allOk = checks.every(c => c.status === 'ok' || c.status === 'warning');
    const hasError = checks.some(c => c.status === 'error');
    setGoNoGo(hasError ? 'no-go' : 'go');
  }, [validated, checks]);

  const selectedCompetition = competitions.find(c => c.id === selectedCompetitionId);

  const okCount = checks.filter(c => c.status === 'ok').length;
  const warnCount = checks.filter(c => c.status === 'warning').length;
  const errorCount = checks.filter(c => c.status === 'error').length;

  if (guardLoading) {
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
          ) : competitions.length === 0 ? (
            <p className="text-sm text-slate-400 py-2">Aucune compétition active disponible</p>
          ) : (
            <div className="relative">
              <button
                onClick={() => setShowDropdown(!showDropdown)}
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
                      onClick={() => { setSelectedCompetitionId(c.id); setShowDropdown(false); setValidated(false); setGoNoGo(null); setChecks(prev => prev.map(ch => ({ ...ch, status: 'idle' as CheckStatus, detail: 'Sélectionnez une compétition pour vérifier' }))); }}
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
            disabled={validating || !selectedCompetitionId}
            className="mt-4 w-full flex items-center justify-center gap-2 px-5 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl font-semibold text-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
          >
            {validating ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Vérification en cours...</>
            ) : (
              <><RefreshCw className="w-4 h-4" /> Lancer la validation</>
            )}
          </button>
        </div>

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
                {goNoGo === 'go' ? '✓ GO — Compétition prête à démarrer' : '✗ NO-GO — Actions requises avant démarrage'}
              </div>
              <div className={`text-sm mt-1 ${goNoGo === 'go' ? 'text-emerald-600' : 'text-rose-600'}`}>
                {goNoGo === 'go'
                  ? `${okCount} point(s) validés${warnCount > 0 ? `, ${warnCount} avertissement(s) à surveiller` : ''} — La compétition peut démarrer`
                  : `${errorCount} point(s) non conforme(s) — Résolvez les problèmes avant de démarrer`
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
                        {statusConfig[check.status].label}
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
            Cette checklist vérifie en temps réel l'état de préparation de la compétition sélectionnée.
            Un statut <strong>GO</strong> indique que tous les prérequis critiques sont satisfaits.
            Les avertissements (<strong>Attention</strong>) n'empêchent pas le démarrage mais doivent être surveillés.
          </p>
        </div>

      </div>
    </div>
  );
}
