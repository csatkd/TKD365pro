'use client';
import React, { useState, useEffect, useCallback } from 'react';
import {
  FileEdit, DoorOpen, DoorClosed, Shuffle, Grid3X3, Swords,
  ClipboardCheck, Trophy, ChevronRight, CheckCircle2, AlertTriangle,
  ArrowRight, ArrowLeft, Loader2, RefreshCw, Clock, Shield,
  Info, XCircle, ChevronDown, ChevronUp, History, Lock, Unlock,
  Zap, Users, SkipForward, CalendarClock, Timer, Bot, Play, ToggleLeft, ToggleRight,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { PHASE_ORDER, PHASE_CONFIG, CompetitionPhase, CompetitionWorkflowStats, evaluateGuards, GuardCheck } from '@/lib/competitionStateMachine';
import Icon from '@/components/ui/AppIcon';
import { ROLE_LABELS, type AppRole } from '@/lib/rolePermissions';


// ─── Icon map ─────────────────────────────────────────────────────────────────

const ICON_MAP: Record<string, React.ElementType> = {
  FileEdit, DoorOpen, DoorClosed, Shuffle, Grid3X3, Swords,
  ClipboardCheck, Trophy,
};

function PhaseIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICON_MAP[name] ?? FileEdit;
  return <Icon className={className ?? 'w-4 h-4'} />;
}

// ─── Phase badge ──────────────────────────────────────────────────────────────

const BADGE_CLASSES: Record<string, string> = {
  slate:   'bg-slate-100 text-slate-700 border-slate-200',
  green:   'bg-green-100 text-green-700 border-green-200',
  orange:  'bg-orange-100 text-orange-700 border-orange-200',
  purple:  'bg-purple-100 text-purple-700 border-purple-200',
  blue:    'bg-blue-100 text-blue-700 border-blue-200',
  red:     'bg-red-100 text-red-700 border-red-200',
  amber:   'bg-amber-100 text-amber-700 border-amber-200',
  emerald: 'bg-emerald-100 text-emerald-700 border-emerald-200',
};

function PhaseBadge({ phase }: { phase: CompetitionPhase }) {
  const cfg = PHASE_CONFIG[phase];
  const cls = BADGE_CLASSES[cfg.badgeColor] ?? 'bg-gray-100 text-gray-700 border-gray-200';
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cls}`}>
      <PhaseIcon name={cfg.iconName} className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

// ─── Guard check row ──────────────────────────────────────────────────────────

function GuardRow({ check }: { check: GuardCheck }) {
  return (
    <div className={`flex items-start gap-2.5 px-3 py-2 rounded-lg text-xs ${
      check.passed
        ? 'bg-emerald-50 text-emerald-700'
        : check.blocking
        ? 'bg-red-50 text-red-700' :'bg-amber-50 text-amber-700'
    }`}>
      {check.passed ? (
        <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
      ) : check.blocking ? (
        <XCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
      ) : (
        <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
      )}
      <div>
        <span className="font-semibold">{check.label}</span>
        {check.detail && <span className="ml-1 opacity-75">— {check.detail}</span>}
        {!check.passed && !check.blocking && (
          <span className="ml-1 italic opacity-60">(avertissement)</span>
        )}
      </div>
    </div>
  );
}

// ─── Transition confirmation modal ────────────────────────────────────────────

interface TransitionModalProps {
  from: CompetitionPhase;
  to: CompetitionPhase;
  stats: CompetitionWorkflowStats;
  canForce: boolean;
  onConfirm: (notes: string, force: boolean) => void;
  onCancel: () => void;
  loading: boolean;
}

function TransitionModal({ from, to, stats, canForce, onConfirm, onCancel, loading }: TransitionModalProps) {
  const [notes, setNotes] = useState('');
  const [force, setForce] = useState(false);
  const guardResult = evaluateGuards(from, to, stats);
  const isForward = PHASE_ORDER.indexOf(to) > PHASE_ORDER.indexOf(from);
  const toCfg = PHASE_CONFIG[to];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className={`px-6 py-4 rounded-t-2xl ${isForward ? 'bg-gradient-to-r from-blue-600 to-blue-700' : 'bg-gradient-to-r from-amber-500 to-amber-600'}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <PhaseIcon name={toCfg.iconName} className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-xs text-white/70 font-medium">
                {isForward ? 'Avancer vers' : 'Revenir à'}
              </p>
              <h3 className="text-lg font-bold text-white">{toCfg.label}</h3>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Description */}
          <div className="flex items-start gap-2 p-3 bg-slate-50 rounded-xl text-sm text-slate-600">
            <Info className="w-4 h-4 mt-0.5 flex-shrink-0 text-slate-400" />
            <p>{toCfg.description}</p>
          </div>

          {/* Guard checks */}
          {guardResult.checks.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                Vérifications préalables
              </p>
              <div className="space-y-1.5">
                {guardResult.checks.map(c => <GuardRow key={c.key} check={c} />)}
              </div>
            </div>
          )}

          {/* Blocking failures */}
          {!guardResult.canTransition && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl">
              <p className="text-xs font-semibold text-red-700 mb-1 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Transition bloquée
              </p>
              <p className="text-xs text-red-600">
                {guardResult.blockingFailures.map(f => f.label).join(' · ')}
              </p>
              {canForce ? (
                <label className="flex items-center gap-2 mt-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={force}
                    onChange={e => setForce(e.target.checked)}
                    className="w-4 h-4 rounded border-red-300 text-red-600 focus:ring-red-500"
                  />
                  <span className="text-xs text-red-700 font-medium">
                    Forcer la transition (Fédération ou super admin)
                  </span>
                </label>
              ) : (
                <p className="mt-3 text-xs text-red-700 font-medium">
                  Le forçage est réservé aux rôles Fédération et super admin.
                </p>
              )}
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">
              {force ? 'Justification obligatoire du forçage' : 'Notes de transition'}
              {!force && <span className="text-slate-400 font-normal"> (optionnel)</span>}
            </label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              required={force}
              rows={2}
              placeholder="Raison de la transition, observations..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            onClick={() => onConfirm(notes, force)}
            disabled={loading || (!guardResult.canTransition && !force) || (force && !notes.trim())}
            className={`inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              isForward
                ? 'bg-blue-600 hover:bg-blue-700' :'bg-amber-500 hover:bg-amber-600'
            }`}
          >
            {loading ? (
              <><Loader2 className="w-4 h-4 animate-spin" />Transition…</>
            ) : (
              <>
                {isForward ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
                {force ? 'Forcer la transition' : 'Confirmer'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Audit history row ────────────────────────────────────────────────────────

interface AuditEntry {
  id: string;
  from_step: string;
  to_step: string;
  transitioned_at: string;
  notes: string | null;
  metadata: Record<string, unknown>;
}

function AuditRow({ entry }: { entry: AuditEntry }) {
  // from_step and to_step now store phase names directly (draft/open/closed/…)
  const fromPhase = (PHASE_ORDER.includes(entry.from_step as CompetitionPhase)
    ? entry.from_step
    : 'draft') as CompetitionPhase;
  const toPhase = (PHASE_ORDER.includes(entry.to_step as CompetitionPhase)
    ? entry.to_step
    : 'draft') as CompetitionPhase;
  const isForced = entry.metadata?.forced === true || entry.metadata?.phase_transition === true;
  const forcedByRole = typeof entry.metadata?.forced_by_role === 'string'
    ? entry.metadata.forced_by_role.trim()
    : '';
  const forcedRoleLabel = forcedByRole
    ? ROLE_LABELS[forcedByRole as AppRole] ?? forcedByRole
    : null;

  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-slate-100 last:border-0">
      <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0 mt-0.5">
        <History className="w-3.5 h-3.5 text-slate-500" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <PhaseBadge phase={fromPhase} />
          <ArrowRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <PhaseBadge phase={toPhase} />
          {isForced && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-600 border border-red-200">
              <Shield className="w-3 h-3" />Forcé{forcedRoleLabel && ` · ${forcedRoleLabel}`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-1">
          <Clock className="w-3 h-3 text-slate-400 flex-shrink-0" />
          <span className="text-xs text-slate-500">
            {new Date(entry.transitioned_at).toLocaleString('fr-FR', {
              day: '2-digit', month: 'short', year: 'numeric',
              hour: '2-digit', minute: '2-digit',
            })}
          </span>
        </div>
        {entry.notes && (
          <p className="text-xs text-slate-500 mt-1 italic">"{entry.notes}"</p>
        )}
      </div>
    </div>
  );
}

// ─── Auto-seed result banner ──────────────────────────────────────────────────

interface AutoSeedResult {
  generated?: Array<{ category: string; participants_count: number; bracket_type: string }>;
  skipped?: string[];
  errors?: Array<{ category: string; error: string }>;
  message?: string;
  error?: string;
}

function AutoSeedBanner({ result, onDismiss }: { result: AutoSeedResult; onDismiss: () => void }) {
  const hasGenerated = (result.generated?.length ?? 0) > 0;
  const hasErrors = (result.errors?.length ?? 0) > 0;
  const hasSkipped = (result.skipped?.length ?? 0) > 0;
  const isError = !!result.error || hasErrors;

  return (
    <div className={`rounded-2xl border p-4 ${
      isError
        ? 'bg-red-50 border-red-200'
        : hasGenerated
        ? 'bg-emerald-50 border-emerald-200' :'bg-amber-50 border-amber-200'
    }`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
            isError ? 'bg-red-100' : hasGenerated ? 'bg-emerald-100' : 'bg-amber-100'
          }`}>
            {isError ? (
              <XCircle className="w-4 h-4 text-red-600" />
            ) : hasGenerated ? (
              <Zap className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            )}
          </div>
          <div className="flex-1">
            <p className={`text-sm font-semibold ${
              isError ? 'text-red-700' : hasGenerated ? 'text-emerald-700' : 'text-amber-700'
            }`}>
              {result.error
                ? `Erreur auto-génération : ${result.error}`
                : hasErrors && hasGenerated
                  ? 'Génération partielle : certaines catégories nécessitent une correction'
                  : hasErrors
                    ? 'Aucun tableau valide n’a été généré'
                    : result.message ?? 'Génération automatique des brackets'}
            </p>

            {/* Generated categories */}
            {hasGenerated && (
              <div className="mt-2 space-y-1">
                {result.generated!.map(g => (
                  <div key={g.category} className="flex items-center gap-2 text-xs text-emerald-700">
                    <CheckCircle2 className="w-3 h-3 flex-shrink-0" />
                    <span className="font-medium">{g.category}</span>
                    <span className="text-emerald-500">—</span>
                    <Users className="w-3 h-3" />
                    <span>{g.participants_count} participant(s)</span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-600 font-medium">
                      {g.bracket_type.replace('_', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Skipped categories */}
            {hasSkipped && (
              <div className="mt-2 space-y-1">
                {result.skipped!.map(s => (
                  <div key={s} className="flex items-center gap-2 text-xs text-amber-600">
                    <SkipForward className="w-3 h-3 flex-shrink-0" />
                    <span>{s}</span>
                    <span className="opacity-60">— déjà généré</span>
                  </div>
                ))}
              </div>
            )}

            {/* Error categories */}
            {hasErrors && (
              <div className="mt-2 space-y-1">
                {result.errors!.map(e => (
                  <div key={e.category} className="flex items-center gap-2 text-xs text-red-600">
                    <XCircle className="w-3 h-3 flex-shrink-0" />
                    <span className="font-medium">{e.category}</span>
                    <span>— {e.error}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <button
          onClick={onDismiss}
          className="text-slate-400 hover:text-slate-600 transition-colors flex-shrink-0"
        >
          <XCircle className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// ─── Auto-tatami distribution result banner ───────────────────────────────────

interface AutoTatamiResult {
  generated?: Array<{ category: string; matches_scheduled: number; rounds: number; tatamis_used: number[] }>;
  skipped?: string[];
  errors?: Array<{ category: string; error: string }>;
  message?: string;
  error?: string;
  total_slots?: number;
  tatami_count?: number;
  recovery_interval_minutes?: number;
  schedule_window?: { start: string; end: string; duration_hours: number } | null;
}

function AutoTatamiBanner({ result, onDismiss }: { result: AutoTatamiResult; onDismiss: () => void }) {
  const hasGenerated = (result.generated?.length ?? 0) > 0;
  const hasErrors = (result.errors?.length ?? 0) > 0;
  const hasSkipped = (result.skipped?.length ?? 0) > 0;
  const isError = !!result.error;

  return (
    <div className={`rounded-2xl border p-4 ${
      isError
        ? 'bg-red-50 border-red-200'
        : hasGenerated
        ? 'bg-blue-50 border-blue-200' :'bg-amber-50 border-amber-200'
    }`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
            isError ? 'bg-red-100' : hasGenerated ? 'bg-blue-100' : 'bg-amber-100'
          }`}>
            {isError ? (
              <XCircle className="w-4 h-4 text-red-600" />
            ) : hasGenerated ? (
              <CalendarClock className="w-4 h-4 text-blue-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            )}
          </div>
          <div className="flex-1">
            <p className={`text-sm font-semibold ${
              isError ? 'text-red-700' : hasGenerated ? 'text-blue-700' : 'text-amber-700'
            }`}>
              {isError
                ? `Erreur distribution tatami : ${result.error}`
                : result.message ?? 'Distribution automatique des tatamis'}
            </p>

            {/* Schedule window */}
            {result.schedule_window && (
              <div className="flex items-center gap-2 mt-1.5 text-xs text-blue-600">
                <Timer className="w-3 h-3 flex-shrink-0" />
                <span>
                  {new Date(result.schedule_window.start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  {' → '}
                  {new Date(result.schedule_window.end).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  {' '}({result.schedule_window.duration_hours}h)
                </span>
                {result.tatami_count && (
                  <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-medium">
                    {result.tatami_count} tatami(s)
                  </span>
                )}
                {result.recovery_interval_minutes && (
                  <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-medium">
                    Récup. {result.recovery_interval_minutes} min
                  </span>
                )}
              </div>
            )}

            {/* Generated categories */}
            {hasGenerated && (
              <div className="mt-2 space-y-1">
                {result.generated!.map(g => (
                  <div key={g.category} className="flex items-center gap-2 text-xs text-blue-700 flex-wrap">
                    <CheckCircle2 className="w-3 h-3 flex-shrink-0" />
                    <span className="font-medium">{g.category}</span>
                    <span className="text-blue-400">—</span>
                    <span>{g.matches_scheduled} match(s)</span>
                    <span className="text-blue-400">·</span>
                    <span>{g.rounds} round(s)</span>
                    {g.tatamis_used.length > 0 && (
                      <>
                        <span className="text-blue-400">·</span>
                        <span>Tatami(s) {g.tatamis_used.join(', ')}</span>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Skipped categories */}
            {hasSkipped && (
              <div className="mt-2 space-y-1">
                {result.skipped!.map(s => (
                  <div key={s} className="flex items-center gap-2 text-xs text-amber-600">
                    <SkipForward className="w-3 h-3 flex-shrink-0" />
                    <span>{s}</span>
                    <span className="opacity-60">— déjà planifié</span>
                  </div>
                ))}
              </div>
            )}

            {/* Error categories */}
            {hasErrors && (
              <div className="mt-2 space-y-1">
                {result.errors!.map(e => (
                  <div key={e.category} className="flex items-center gap-2 text-xs text-red-600">
                    <XCircle className="w-3 h-3 flex-shrink-0" />
                    <span className="font-medium">{e.category}</span>
                    <span>— {e.error}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <button
          onClick={onDismiss}
          className="text-slate-400 hover:text-slate-600 transition-colors flex-shrink-0"
        >
          <XCircle className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// ─── Auto-Advance Panel ───────────────────────────────────────────────────────

interface AutoAdvanceState {
  enabled: boolean;
  phase_deadline: string | null;
  last_auto_advance_at: string | null;
  recent_log: Array<{
    id: string;
    from_phase: string;
    to_phase: string;
    trigger_reason: string;
    trigger_detail: string | null;
    advanced_at: string;
    success: boolean;
    error_message: string | null;
  }>;
}

function AutoAdvancePanel({
  competitionId,
  currentPhase,
}: {
  competitionId: string;
  currentPhase: CompetitionPhase;
}) {
  const [state, setState] = useState<AutoAdvanceState | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [deadlineInput, setDeadlineInput] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [showLog, setShowLog] = useState(false);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/competition/auto-advance-status?competition_id=${competitionId}`);
      const data = await res.json();
      if (data.success) {
        setState({
          enabled: data.auto_advance_enabled,
          phase_deadline: data.phase_deadline,
          last_auto_advance_at: data.last_auto_advance_at,
          recent_log: data.recent_log ?? [],
        });
        if (data.phase_deadline) {
          setDeadlineInput(data.phase_deadline.slice(0, 16));
        }
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleToggleAutoAdvance = async () => {
    if (!state) return;
    setSaving(true);
    try {
      const res = await fetch('/api/competition/auto-advance-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: competitionId,
          auto_advance_enabled: !state.enabled,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setState(s => s ? { ...s, enabled: !s.enabled } : s);
        showToast('success', `Avancement automatique ${!state.enabled ? 'activé' : 'désactivé'}`);
      } else {
        showToast('error', data.error ?? 'Erreur lors de la mise à jour');
      }
    } catch {
      showToast('error', 'Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDeadline = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/competition/auto-advance-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: competitionId,
          phase_deadline: deadlineInput ? new Date(deadlineInput).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setState(s => s ? { ...s, phase_deadline: deadlineInput ? new Date(deadlineInput).toISOString() : null } : s);
        showToast('success', 'Délai de phase enregistré');
      } else {
        showToast('error', data.error ?? 'Erreur lors de la sauvegarde');
      }
    } catch {
      showToast('error', 'Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    try {
      const res = await fetch('/api/competition/auto-advance-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competition_id: competitionId, source: 'manual' }),
      });
      const data = await res.json();
      if (data.success) {
        if (data.advanced) {
          showToast('success', `✅ Phase avancée : ${data.from_phase} → ${data.to_phase} (${data.reason})`);
        } else {
          showToast('success', `ℹ️ Aucun avancement : ${data.reason}`);
        }
        await loadState();
      } else {
        showToast('error', data.error ?? 'Erreur lors de l\'exécution');
      }
    } catch {
      showToast('error', 'Erreur réseau');
    } finally {
      setRunning(false);
    }
  };

  const TRIGGER_LABELS: Record<string, string> = {
    deadline_expired: 'Délai expiré',
    prerequisites_met: 'Prérequis satisfaits',
    manual: 'Manuel',
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toast */}
      {toast && (
        <div className={`px-4 py-3 rounded-xl text-sm font-medium ${
          toast.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
        }`}>
          {toast.msg}
        </div>
      )}

      {/* Enable/disable toggle */}
      <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${state?.enabled ? 'bg-emerald-100' : 'bg-slate-200'}`}>
            <Bot className={`w-4 h-4 ${state?.enabled ? 'text-emerald-600' : 'text-slate-400'}`} />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-700">Avancement automatique</p>
            <p className="text-xs text-slate-500">
              {state?.enabled
                ? 'Actif — la phase avance automatiquement si les conditions sont remplies'
                : 'Inactif — transitions manuelles uniquement'}
            </p>
          </div>
        </div>
        <button
          onClick={handleToggleAutoAdvance}
          disabled={saving || currentPhase === 'published'}
          className="flex-shrink-0 disabled:opacity-40"
          title={state?.enabled ? 'Désactiver' : 'Activer'}
        >
          {state?.enabled ? (
            <ToggleRight className="w-8 h-8 text-emerald-500 hover:text-emerald-600 transition-colors" />
          ) : (
            <ToggleLeft className="w-8 h-8 text-slate-400 hover:text-slate-500 transition-colors" />
          )}
        </button>
      </div>

      {/* Conditions info */}
      <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
        <p className="text-xs font-semibold text-blue-700 mb-2 flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5" />
          Conditions de déclenchement automatique
        </p>
        <ul className="space-y-1.5 text-xs text-blue-700">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-blue-500" />
            <span><strong>Prérequis satisfaits</strong> — tous les critères de la prochaine phase sont remplis (inscriptions approuvées, tirages publiés, tatamis planifiés, matchs complétés…)</span>
          </li>
          <li className="flex items-start gap-2">
            <Clock className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-blue-500" />
            <span><strong>Délai de phase expiré</strong> — la date/heure limite définie ci-dessous est dépassée</span>
          </li>
        </ul>
        <p className="text-xs text-blue-500 mt-2 italic">
          Vérification automatique toutes les 15 minutes via cron job.
        </p>
      </div>

      {/* Phase deadline */}
      <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide flex items-center gap-1.5">
          <CalendarClock className="w-3.5 h-3.5" />
          Délai de phase (optionnel)
        </p>
        <p className="text-xs text-slate-500">
          Si défini, la phase avancera automatiquement à cette date/heure même si les prérequis ne sont pas tous satisfaits.
        </p>
        <div className="flex items-center gap-2">
          <input
            type="datetime-local"
            value={deadlineInput}
            onChange={e => setDeadlineInput(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
          />
          <button
            onClick={handleSaveDeadline}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Enregistrer'}
          </button>
          {deadlineInput && (
            <button
              onClick={() => { setDeadlineInput(''); handleSaveDeadline(); }}
              disabled={saving}
              className="px-3 py-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 text-xs transition-colors disabled:opacity-50"
              title="Effacer le délai"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {state?.phase_deadline && (
          <p className="text-xs text-amber-600 flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5" />
            Délai actuel : {new Date(state.phase_deadline).toLocaleString('fr-FR', {
              day: '2-digit', month: 'short', year: 'numeric',
              hour: '2-digit', minute: '2-digit',
            })}
            {new Date(state.phase_deadline) < new Date() && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-red-100 text-red-600 font-medium">Expiré</span>
            )}
          </p>
        )}
      </div>

      {/* Manual trigger */}
      <div className="flex items-center justify-between p-4 bg-white border border-slate-200 rounded-xl">
        <div>
          <p className="text-sm font-semibold text-slate-700">Vérifier maintenant</p>
          <p className="text-xs text-slate-500">Lance immédiatement la vérification des conditions d'avancement</p>
          {state?.last_auto_advance_at && (
            <p className="text-xs text-slate-400 mt-1">
              Dernier avancement auto : {new Date(state.last_auto_advance_at).toLocaleString('fr-FR', {
                day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
              })}
            </p>
          )}
        </div>
        <button
          onClick={handleRunNow}
          disabled={running || !state?.enabled || currentPhase === 'published'}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
          title={!state?.enabled ? 'Activez l\'avancement automatique d\'abord' : ''}
        >
          {running ? (
            <><Loader2 className="w-3.5 h-3.5 animate-spin" />Vérification…</>
          ) : (
            <><Play className="w-3.5 h-3.5" />Vérifier</>
          )}
        </button>
      </div>

      {/* Recent log */}
      {(state?.recent_log?.length ?? 0) > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <button
            onClick={() => setShowLog(l => !l)}
            className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-600">Journal d'avancement automatique</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-medium text-slate-500">
                {state?.recent_log?.length ?? 0}
              </span>
            </div>
            {showLog ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
          </button>
          {showLog && (
            <div className="px-4 pb-4 space-y-2">
              {state?.recent_log?.map(entry => (
                <div key={entry.id} className={`flex items-start gap-3 p-3 rounded-xl text-xs ${
                  entry.success ? 'bg-emerald-50' : 'bg-red-50'
                }`}>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${
                    entry.success ? 'bg-emerald-100' : 'bg-red-100'
                  }`}>
                    {entry.success
                      ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      : <XCircle className="w-3.5 h-3.5 text-red-600" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`font-semibold ${entry.success ? 'text-emerald-700' : 'text-red-700'}`}>
                        {entry.from_phase} → {entry.to_phase}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        entry.trigger_reason === 'prerequisites_met' ?'bg-blue-100 text-blue-700'
                          : entry.trigger_reason === 'deadline_expired' ?'bg-amber-100 text-amber-700' :'bg-slate-100 text-slate-600'
                      }`}>
                        {TRIGGER_LABELS[entry.trigger_reason] ?? entry.trigger_reason}
                      </span>
                    </div>
                    {entry.trigger_detail && (
                      <p className="text-slate-500 mt-0.5 truncate">{entry.trigger_detail}</p>
                    )}
                    {entry.error_message && (
                      <p className="text-red-600 mt-0.5">{entry.error_message}</p>
                    )}
                    <p className="text-slate-400 mt-0.5">
                      {new Date(entry.advanced_at).toLocaleString('fr-FR', {
                        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface WorkflowStateMachineTabProps {
  competitions: Array<{ id: string; name: string; status: string }>;
}

export default function WorkflowStateMachineTab({ competitions }: WorkflowStateMachineTabProps) {
  const supabase = createClient();

  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [canForceTransition, setCanForceTransition] = useState(false);
  const [currentPhase, setCurrentPhase] = useState<CompetitionPhase>('draft');
  const [stats, setStats] = useState<CompetitionWorkflowStats>({});
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [modal, setModal] = useState<{ from: CompetitionPhase; to: CompetitionPhase } | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [autoSeedResult, setAutoSeedResult] = useState<AutoSeedResult | null>(null);
  const [autoTatamiResult, setAutoTatamiResult] = useState<AutoTatamiResult | null>(null);
  const [showAutoAdvance, setShowAutoAdvance] = useState(false);

  useEffect(() => {
    let active = true;
    let permissionRequest = 0;
    const loadForcePermission = async (userId: string | null) => {
      const request = ++permissionRequest;
      setCanForceTransition(false);
      if (!userId) return;
      const { data: profile, error } = await supabase
        .from('user_profiles')
        .select('role, is_super_admin')
        .eq('id', userId)
        .maybeSingle();
      if (!active || request !== permissionRequest || error) return;
      setCanForceTransition(
        profile?.role === 'federation' ||
        profile?.role === 'super_admin' ||
        profile?.is_super_admin === true,
      );
    };
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (active) void loadForcePermission(user?.id ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setCanForceTransition(false);
      setTimeout(() => {
        void loadForcePermission(session?.user.id ?? null);
      }, 0);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  // ── Load workflow state ───────────────────────────────────────────────────
  const loadWorkflowState = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    try {
      // Workflow state
      const { data: ws } = await supabase
        .from('competition_workflow_states')
        .select('phase, current_step, completed_steps, phase_history')
        .eq('competition_id', compId)
        .maybeSingle();

      if (ws) {
        const phase = (PHASE_ORDER.includes(ws.phase as CompetitionPhase)
          ? ws.phase
          : 'draft') as CompetitionPhase;
        setCurrentPhase(phase);
      } else {
        setCurrentPhase('draft');
      }

      // Stats for guards — same sources and filters as the server prerequisites.
      const countOf = (table: string) => supabase.from(table).select('id', { count: 'exact', head: true }).eq('competition_id', compId);
      const approvedKyorugi = () => countOf('athlete_competition_entries').eq('admin_approval_status', 'approved').ilike('competition_type', 'kyorugi');
      const [
        catCount,
        totalReg,
        approvedReg,
        pendingReg,
        pendingPublicPayments,
        legacyDraws,
        sessionDraws,
        kyorugiMatchesTotal,
        kyorugiMatchesOpen,
        slotsTotal,
        slotsOpen,
        boutsTotal,
        boutsOpen,
        kyorugiPairingsTotal,
        kyorugiPairingsOpen,
        poomsaePairingsTotal,
        poomsaePairingsOpen,
        cassePairingsTotal,
        cassePairingsOpen,
        compData,
        kyorugiTotal,
        kyorugiPending,
        kyorugiFailed,
        activeSlotsResult,
      ] = await Promise.all([
        countOf('competition_categories').eq('is_active', true),
        countOf('athlete_competition_entries'),
        countOf('athlete_competition_entries').eq('admin_approval_status', 'approved'),
        countOf('athlete_competition_entries').in('admin_approval_status', ['pending', 'changes_requested']),
        countOf('competition_public_entries').eq('payment_status', 'pending_verification'),
        countOf('competition_brackets').eq('publication_status', 'published'),
        countOf('bracket_generation_sessions').eq('status', 'published'),
        countOf('kyorugi_matches'),
        countOf('kyorugi_matches').not('match_status', 'in', '(completed,cancelled,walkover,disqualified)'),
        countOf('tatami_match_slots'),
        countOf('tatami_match_slots').not('slot_status', 'in', '(completed,cancelled)'),
        countOf('referee_bouts'),
        countOf('referee_bouts').not('bout_status', 'in', '(completed,cancelled)'),
        countOf('kyorugi_match_pairings'),
        countOf('kyorugi_match_pairings').or('status.is.null,status.not.in.(completed,cancelled)'),
        countOf('poomsae_match_pairings'),
        countOf('poomsae_match_pairings').or('status.is.null,status.not.in.(completed,cancelled)'),
        countOf('casse_match_pairings'),
        countOf('casse_match_pairings').or('status.is.null,status.not.in.(completed,cancelled)'),
        supabase.from('competitions').select('registration_deadline').eq('id', compId).maybeSingle(),
        // Kyorugi weigh-in stats for closed → draws guard (approved entries only)
        approvedKyorugi(),
        approvedKyorugi().in('weigh_in_status', ['pending', 'not_required']),
        approvedKyorugi().eq('weigh_in_status', 'failed'),
        // Scheduled slots and their tatamis for tatami → scoring guards
        supabase.from('tatami_match_slots').select('tatami_number').eq('competition_id', compId).neq('slot_status', 'cancelled'),
      ]);

      const firstError = [
        catCount, totalReg, approvedReg, pendingReg, pendingPublicPayments, legacyDraws, sessionDraws,
        kyorugiMatchesTotal, kyorugiMatchesOpen, slotsTotal, slotsOpen, boutsTotal, boutsOpen,
        kyorugiPairingsTotal, kyorugiPairingsOpen, poomsaePairingsTotal, poomsaePairingsOpen,
        cassePairingsTotal, cassePairingsOpen,
        compData, kyorugiTotal, kyorugiPending, kyorugiFailed, activeSlotsResult,
      ].map(r => r.error).find(Boolean);

      // Compute tatamiWithoutReferee
      const activeSlots = activeSlotsResult.data ?? [];
      const distinctTatamis = [...new Set(
        activeSlots.map((r: any) => r.tatami_number).filter((n: unknown): n is number => typeof n === 'number'),
      )];
      let tatamiWithoutReferee = 0;
      let refereeError: string | null = null;
      if (distinctTatamis.length > 0) {
        const { data: confirmedRows, error } = await supabase
          .from('arbiter_availability_slots')
          .select('tatami_number')
          .eq('competition_id', compId)
          .eq('status', 'disponible')
          .in('tatami_number', distinctTatamis);
        if (error) refereeError = error.message;
        const confirmedSet = new Set((confirmedRows ?? []).map((r: any) => r.tatami_number as number));
        tatamiWithoutReferee = distinctTatamis.filter(t => !confirmedSet.has(t)).length;
      }

      const loadError = firstError?.message ?? refereeError;
      const matchesTotal = (kyorugiMatchesTotal.count ?? 0) + (slotsTotal.count ?? 0) + (boutsTotal.count ?? 0);
      const matchesOpen = (kyorugiMatchesOpen.count ?? 0) + (slotsOpen.count ?? 0) + (boutsOpen.count ?? 0);

      setStats({
        categoriesCount: catCount.count ?? 0,
        registrationDeadline: compData.data?.registration_deadline ?? null,
        totalRegistrations: totalReg.count ?? 0,
        approvedRegistrations: approvedReg.count ?? 0,
        pendingApprovals: pendingReg.count ?? 0,
        pendingPublicPayments: pendingPublicPayments.count ?? 0,
        drawsPublished: (legacyDraws.count ?? 0) + (sessionDraws.count ?? 0),
        tatamiSlotsCount: activeSlots.length,
        matchesTotal,
        matchesCompleted: matchesTotal - matchesOpen,
        pairingsTotal: (kyorugiPairingsTotal.count ?? 0)
          + (poomsaePairingsTotal.count ?? 0)
          + (cassePairingsTotal.count ?? 0),
        unfinishedPairings: (kyorugiPairingsOpen.count ?? 0)
          + (poomsaePairingsOpen.count ?? 0)
          + (cassePairingsOpen.count ?? 0),
        resultsPublished: false,
        kyorugiAthletesTotal: kyorugiTotal.count ?? 0,
        kyorugiPendingWeighIn: kyorugiPending.count ?? 0,
        kyorugiFailedWeighIn: kyorugiFailed.count ?? 0,
        tatamiWithoutReferee,
        loadError: loadError ? `Lecture impossible des données de contrôle : ${loadError}` : null,
      });
      if (loadError) setToast({ type: 'error', msg: `Contrôles du workflow incomplets : ${loadError}` });

      // Audit log
      const { data: audit } = await supabase
        .from('competition_workflow_audit_log')
        .select('id, from_step, to_step, transitioned_at, notes, metadata')
        .eq('competition_id', compId)
        .order('transitioned_at', { ascending: false })
        .limit(20);

      setAuditLog((audit ?? []) as AuditEntry[]);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (selectedCompId) loadWorkflowState(selectedCompId);
  }, [selectedCompId, loadWorkflowState]);

  // ── Perform transition ────────────────────────────────────────────────────
  const handleTransition = useCallback(async (notes: string, force: boolean) => {
    if (!modal || !selectedCompId) return;
    setTransitioning(true);
    try {
      const res = await fetch('/api/competition/workflow-transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: selectedCompId,
          target_phase: modal.to,
          notes: notes || undefined,
          force,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setCurrentPhase(modal.to);
        setToast({ type: 'success', msg: `✅ ${data.message ?? `Transition vers "${PHASE_CONFIG[modal.to].label}" effectuée`}` });
        setModal(null);
        // Show auto-seed result if transitioning to draws
        if (modal.to === 'draws' && data.auto_seed) {
          setAutoSeedResult(data.auto_seed);
        }
        // Show auto-tatami distribution result if transitioning to tatami
        if (modal.to === 'tatami' && data.auto_tatami) {
          setAutoTatamiResult(data.auto_tatami);
        }
        await loadWorkflowState(selectedCompId);
      } else if (data.code === 'WORKFLOW_PHASE_CONFLICT' || data.code === 'LIVE_SCORE_CONFLICT') {
        setModal(null);
        await loadWorkflowState(selectedCompId);
        setToast({ type: 'error', msg: data.error ?? 'Le cycle a changé. L’état actuel a été rechargé.' });
      } else {
        setToast({ type: 'error', msg: `❌ ${data.error ?? 'Erreur lors de la transition'}` });
      }
    } catch {
      setToast({ type: 'error', msg: '❌ Erreur réseau lors de la transition' });
    } finally {
      setTransitioning(false);
    }
  }, [modal, selectedCompId, loadWorkflowState]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const currentIdx = PHASE_ORDER.indexOf(currentPhase);
  const nextPhase = PHASE_CONFIG[currentPhase].allowedNext[0] ?? null;
  const prevPhase = PHASE_CONFIG[currentPhase].allowedPrev[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium max-w-sm ${
          toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            Machine à états du workflow
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Transitions contrôlées entre les phases de compétition avec guards automatiques
          </p>
        </div>
        {selectedCompId && (
          <button
            onClick={() => loadWorkflowState(selectedCompId)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        )}
      </div>

      {/* Competition selector */}
      <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-2">
          Sélectionner une compétition
        </label>
        <select
          value={selectedCompId}
          onChange={e => setSelectedCompId(e.target.value)}
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
        >
          <option value="">— Choisir une compétition —</option>
          {competitions.map(c => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      {!selectedCompId && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
            <Shield className="w-8 h-8 text-slate-400" />
          </div>
          <p className="font-semibold text-slate-600">Sélectionnez une compétition</p>
          <p className="text-sm text-slate-400 mt-1">pour gérer son workflow et ses transitions de phase</p>
        </div>
      )}

      {selectedCompId && loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
        </div>
      )}

      {selectedCompId && !loading && (
        <>
          {/* Auto-seed result banner */}
          {autoSeedResult && (
            <AutoSeedBanner
              result={autoSeedResult}
              onDismiss={() => setAutoSeedResult(null)}
            />
          )}

          {/* Auto-tatami distribution result banner */}
          {autoTatamiResult && (
            <AutoTatamiBanner
              result={autoTatamiResult}
              onDismiss={() => setAutoTatamiResult(null)}
            />
          )}

          {/* Phase stepper */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">
              Progression du workflow
            </p>
            <div className="flex items-center gap-0 overflow-x-auto pb-2">
              {PHASE_ORDER.map((phase, idx) => {
                const cfg = PHASE_CONFIG[phase];
                const isActive = phase === currentPhase;
                const isDone = idx < currentIdx;
                const isFuture = idx > currentIdx;

                return (
                  <React.Fragment key={phase}>
                    <div className={`flex flex-col items-center gap-1.5 flex-shrink-0 min-w-[72px] ${isFuture ? 'opacity-40' : ''}`}>
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-md shadow-blue-200 ring-2 ring-blue-300 ring-offset-1'
                          : isDone
                          ? 'bg-emerald-100 text-emerald-600' :'bg-slate-100 text-slate-400'
                      }`}>
                        {isDone ? (
                          <CheckCircle2 className="w-5 h-5" />
                        ) : (
                          <PhaseIcon name={cfg.iconName} className="w-5 h-5" />
                        )}
                      </div>
                      <span className={`text-[10px] font-semibold text-center leading-tight ${
                        isActive ? 'text-blue-700' : isDone ? 'text-emerald-600' : 'text-slate-400'
                      }`}>
                        {cfg.shortLabel}
                      </span>
                      {isActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                      )}
                    </div>
                    {idx < PHASE_ORDER.length - 1 && (
                      <ChevronRight className={`w-4 h-4 flex-shrink-0 mx-0.5 mb-4 ${
                        idx < currentIdx ? 'text-emerald-400' : 'text-slate-200'
                      }`} />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Current phase card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${PHASE_CONFIG[currentPhase].color}`}>
                  <PhaseIcon name={PHASE_CONFIG[currentPhase].iconName} className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Phase actuelle</p>
                  <h3 className="text-lg font-bold text-slate-800">{PHASE_CONFIG[currentPhase].label}</h3>
                  <p className="text-sm text-slate-500 mt-0.5">{PHASE_CONFIG[currentPhase].description}</p>
                </div>
              </div>
              <PhaseBadge phase={currentPhase} />
            </div>

            {/* Stats grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
              {[
                { label: 'Catégories', value: stats.categoriesCount ?? 0, icon: <Grid3X3 className="w-4 h-4" /> },
                { label: 'Inscriptions', value: stats.totalRegistrations ?? 0, icon: <ClipboardCheck className="w-4 h-4" /> },
                { label: 'Approuvées', value: stats.approvedRegistrations ?? 0, icon: <CheckCircle2 className="w-4 h-4" /> },
                { label: 'En attente', value: stats.pendingApprovals ?? 0, icon: <Clock className="w-4 h-4" /> },
              ].map(s => (
                <div key={s.label} className="bg-slate-50 rounded-xl p-3 text-center">
                  <div className="flex items-center justify-center gap-1 text-slate-400 mb-1">{s.icon}</div>
                  <p className="text-xl font-bold text-slate-800">{s.value}</p>
                  <p className="text-xs text-slate-500">{s.label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Transition actions */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">
              Transitions disponibles
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              {/* Rollback */}
              {prevPhase && (
                <button
                  onClick={() => setModal({ from: currentPhase, to: prevPhase })}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-700 text-sm font-semibold transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Revenir : {PHASE_CONFIG[prevPhase].shortLabel}</span>
                </button>
              )}

              {/* Advance */}
              {nextPhase && (
                <button
                  onClick={() => setModal({ from: currentPhase, to: nextPhase })}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-sm font-semibold transition-colors"
                >
                  <span>Avancer : {PHASE_CONFIG[nextPhase].shortLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {!nextPhase && !prevPhase && (
                <div className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-semibold">
                  <Trophy className="w-4 h-4" />
                  Compétition terminée — aucune transition disponible
                </div>
              )}
            </div>

            {/* Quick guard preview for next transition */}
            {nextPhase && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                  Prérequis pour avancer vers "{PHASE_CONFIG[nextPhase].label}"
                </p>
                <div className="space-y-1.5">
                  {evaluateGuards(currentPhase, nextPhase, stats).checks.map(c => (
                    <GuardRow key={c.key} check={c} />
                  ))}
                  {evaluateGuards(currentPhase, nextPhase, stats).checks.length === 0 && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-xs">
                      <Unlock className="w-3.5 h-3.5" />
                      Aucun prérequis — transition libre
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Audit history */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <button
              onClick={() => setShowHistory(h => !h)}
              className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-500" />
                <span className="text-sm font-semibold text-slate-700">
                  Historique des transitions
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-medium text-slate-600">
                  {auditLog.length}
                </span>
              </div>
              {showHistory ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>

            {showHistory && (
              <div className="px-5 pb-4">
                {auditLog.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-4">Aucune transition enregistrée</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {auditLog.map(entry => <AuditRow key={entry.id} entry={entry} />)}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Auto-advance panel */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <button
              onClick={() => setShowAutoAdvance(a => !a)}
              className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-emerald-600" />
                <span className="text-sm font-semibold text-slate-700">
                  Avancement automatique des phases
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-xs font-medium text-emerald-700">
                  Auto
                </span>
              </div>
              {showAutoAdvance ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>
            {showAutoAdvance && (
              <div className="px-5 pb-5">
                <AutoAdvancePanel
                  competitionId={selectedCompId}
                  currentPhase={currentPhase}
                />
              </div>
            )}
          </div>
        </>
      )}

      {/* Transition modal */}
      {modal && (
        <TransitionModal
          from={modal.from}
          to={modal.to}
          stats={stats}
          canForce={canForceTransition}
          onConfirm={handleTransition}
          onCancel={() => setModal(null)}
          loading={transitioning}
        />
      )}
    </div>
  );
}
