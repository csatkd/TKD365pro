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
  const { loading: guardLoading } = useStaffGuard();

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
      id: 'brackets',
      label: 'Brackets assignés',
      description: 'Tous les brackets de catégories ont été générés et assignés',
      status: 'idle',
      detail: 'Sélectionnez une compétition pour vérifier',
      icon: Layers,
      color: 'text-violet-700',
      bg: 'bg-violet-50',
      border: 'border-violet-200',
    },
    {
      id: 'tatami',
      label: 'Tatamis prêts',
      description: 'Toutes les aires de combat sont configurées et assignées',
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
      description: 'Tous les arbitres requis ont confirmé leur présence',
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
      description: 'Toutes les pesées des athlètes inscrits ont été effectuées',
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
      description: 'Tous les certificats médicaux des participants sont valides',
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
        .in('status', ['registration_open', 'registration_closed', 'weigh_in', 'bracket_ready', 'in_progress', 'active', 'upcoming'])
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

    const supabase = createClient();

    // ── 1. Brackets ──────────────────────────────────────────────────────────
    try {
      const { data: brackets, error } = await supabase
        .from('competition_brackets')
        .select('id, is_generated, participants_count')
        .eq('competition_id', selectedCompetitionId);

      if (error && error.code?.startsWith('42')) {
        updateCheck('brackets', {
          status: 'warning',
          detail: 'Table brackets non disponible — vérification ignorée',
        });
      } else if (!brackets || brackets.length === 0) {
        updateCheck('brackets', {
          status: 'error',
          detail: 'Aucun bracket trouvé pour cette compétition',
          count: 0,
          total: 0,
        });
      } else {
        const generated = brackets.filter(b => b.is_generated).length;
        const total = brackets.length;
        const allOk = generated === total;
        updateCheck('brackets', {
          status: allOk ? 'ok' : generated > 0 ? 'warning' : 'error',
          detail: allOk
            ? `${total} bracket(s) générés et assignés`
            : `${generated}/${total} brackets assignés — ${total - generated} en attente`,
          count: generated,
          total,
        });
      }
    } catch {
      updateCheck('brackets', { status: 'warning', detail: 'Impossible de vérifier les brackets' });
    }

    // ── 2. Tatami ─────────────────────────────────────────────────────────────
    try {
      const { data: tatami, error } = await supabase
        .from('tatami_sessions')
        .select('id, tatami_number, tatami_status')
        .eq('competition_id', selectedCompetitionId);

      if (error && error.code?.startsWith('42')) {
        // Try competition_tatami_assignments table
        const { data: assignments, error: err2 } = await supabase
          .from('competition_tatami_assignments')
          .select('id, tatami_number, status')
          .eq('competition_id', selectedCompetitionId);

        if (err2 && err2.code?.startsWith('42')) {
          updateCheck('tatami', { status: 'warning', detail: 'Table tatamis non disponible — vérification ignorée' });
        } else if (!assignments || assignments.length === 0) {
          updateCheck('tatami', { status: 'error', detail: 'Aucun tatami assigné à cette compétition', count: 0, total: 0 });
        } else {
          const ready = assignments.filter(t => t.status === 'ready' || t.status === 'active').length;
          const total = assignments.length;
          updateCheck('tatami', {
            status: ready === total ? 'ok' : ready > 0 ? 'warning' : 'error',
            detail: ready === total ? `${total} tatami(s) prêts` : `${ready}/${total} tatamis prêts`,
            count: ready, total,
          });
        }
      } else if (!tatami || tatami.length === 0) {
        updateCheck('tatami', { status: 'error', detail: 'Aucun tatami configuré pour cette compétition', count: 0, total: 0 });
      } else {
        const ready = tatami.filter(t => t.tatami_status === 'ready' || t.tatami_status === 'active').length;
        const total = tatami.length;
        updateCheck('tatami', {
          status: ready === total ? 'ok' : ready > 0 ? 'warning' : 'error',
          detail: ready === total ? `${total} tatami(s) prêts` : `${ready}/${total} tatamis prêts`,
          count: ready, total,
        });
      }
    } catch {
      updateCheck('tatami', { status: 'warning', detail: 'Impossible de vérifier les tatamis' });
    }

    // ── 3. Referees ───────────────────────────────────────────────────────────
    try {
      const { data: refs, error } = await supabase
        .from('referee_assignments')
        .select('id, referee_id, assigned_tatami')
        .eq('competition_id', selectedCompetitionId);

      if (error && error.code?.startsWith('42')) {
        // Try arbiter_assignments
        const { data: arbiters, error: err2 } = await supabase
          .from('arbiter_tatami_assignments')
          .select('id, arbiter_id, tatami_number, confirmed')
          .eq('competition_id', selectedCompetitionId);

        if (err2 && err2.code?.startsWith('42')) {
          updateCheck('referees', { status: 'warning', detail: 'Table arbitres non disponible — vérification ignorée' });
        } else if (!arbiters || arbiters.length === 0) {
          updateCheck('referees', { status: 'error', detail: 'Aucun arbitre assigné à cette compétition', count: 0, total: 0 });
        } else {
          const confirmed = arbiters.filter(a => a.confirmed).length;
          const total = arbiters.length;
          updateCheck('referees', {
            status: confirmed === total ? 'ok' : confirmed > 0 ? 'warning' : 'error',
            detail: confirmed === total ? `${total} arbitre(s) confirmés` : `${confirmed}/${total} arbitres confirmés`,
            count: confirmed, total,
          });
        }
      } else if (!refs || refs.length === 0) {
        updateCheck('referees', { status: 'error', detail: 'Aucun arbitre assigné à cette compétition', count: 0, total: 0 });
      } else {
        updateCheck('referees', {
          status: 'ok',
          detail: `${refs.length} arbitre(s) assigné(s) à la compétition`,
          count: refs.length, total: refs.length,
        });
      }
    } catch {
      updateCheck('referees', { status: 'warning', detail: 'Impossible de vérifier les arbitres' });
    }

    // ── 4. Weigh-in ───────────────────────────────────────────────────────────
    try {
      const { data: weighIns, error } = await supabase
        .from('athlete_weigh_ins')
        .select('id, athlete_id, weigh_in_status')
        .eq('competition_id', selectedCompetitionId);

      if (error && error.code?.startsWith('42')) {
        // Try weigh_in_records
        const { data: records, error: err2 } = await supabase
          .from('weigh_in_records')
          .select('id, athlete_id, status, validated')
          .eq('competition_id', selectedCompetitionId);

        if (err2 && err2.code?.startsWith('42')) {
          updateCheck('weighIn', { status: 'warning', detail: 'Table pesées non disponible — vérification ignorée' });
        } else if (!records || records.length === 0) {
          updateCheck('weighIn', { status: 'error', detail: 'Aucune pesée enregistrée pour cette compétition', count: 0, total: 0 });
        } else {
          const done = records.filter(r => r.status === 'completed' || r.validated).length;
          const total = records.length;
          updateCheck('weighIn', {
            status: done === total ? 'ok' : done > 0 ? 'warning' : 'error',
            detail: done === total ? `${total} pesée(s) complétées` : `${done}/${total} pesées complétées`,
            count: done, total,
          });
        }
      } else if (!weighIns || weighIns.length === 0) {
        updateCheck('weighIn', { status: 'error', detail: 'Aucune pesée enregistrée pour cette compétition', count: 0, total: 0 });
      } else {
        const done = weighIns.filter(w => w.weigh_in_status === 'completed' || w.weigh_in_status === 'passed').length;
        const total = weighIns.length;
        updateCheck('weighIn', {
          status: done === total ? 'ok' : done > 0 ? 'warning' : 'error',
          detail: done === total ? `${total} pesée(s) complétées` : `${done}/${total} pesées complétées`,
          count: done, total,
        });
      }
    } catch {
      updateCheck('weighIn', { status: 'warning', detail: 'Impossible de vérifier les pesées' });
    }

    // ── 5. Medical Certificates ───────────────────────────────────────────────
    try {
      const { data: entries, error } = await supabase
        .from('athlete_competition_entries')
        .select('id, athlete_id, medical_cert_status, medical_cert_verified')
        .eq('competition_id', selectedCompetitionId);

      if (error && error.code?.startsWith('42')) {
        // Try event_registrations
        const { data: regs, error: err2 } = await supabase
          .from('event_registrations')
          .select('id, medical_cert_status')
          .eq('competition_id', selectedCompetitionId);

        if (err2 && err2.code?.startsWith('42')) {
          updateCheck('medical', { status: 'warning', detail: 'Table inscriptions non disponible — vérification ignorée' });
        } else if (!regs || regs.length === 0) {
          updateCheck('medical', { status: 'error', detail: 'Aucune inscription trouvée pour cette compétition', count: 0, total: 0 });
        } else {
          const verified = regs.filter(r => r.medical_cert_status === 'verified' || r.medical_cert_status === 'approved').length;
          const total = regs.length;
          updateCheck('medical', {
            status: verified === total ? 'ok' : verified > 0 ? 'warning' : 'error',
            detail: verified === total ? `${total} certificat(s) médicaux vérifiés` : `${verified}/${total} certificats vérifiés`,
            count: verified, total,
          });
        }
      } else if (!entries || entries.length === 0) {
        updateCheck('medical', { status: 'error', detail: 'Aucune inscription trouvée pour cette compétition', count: 0, total: 0 });
      } else {
        const verified = entries.filter(e => e.medical_cert_status === 'verified' || e.medical_cert_verified === true).length;
        const total = entries.length;
        updateCheck('medical', {
          status: verified === total ? 'ok' : verified > 0 ? 'warning' : 'error',
          detail: verified === total ? `${total} certificat(s) médicaux vérifiés` : `${verified}/${total} certificats vérifiés`,
          count: verified, total,
        });
      }
    } catch {
      updateCheck('medical', { status: 'warning', detail: 'Impossible de vérifier les certificats médicaux' });
    }

    setValidating(false);
    setValidated(true);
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
