'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { useRouter } from '@/lib/next-compat/navigation';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { Shield, Swords, Star, Zap, Plus, Minus, Save, RefreshCw, Wifi, WifiOff, AlertTriangle, CheckCircle2, Trophy, Flag, X, ChevronDown, Target, Crown, RotateCcw, Play, Pause, Send } from 'lucide-react';
import { getLastCompetitionForUser, readCompetitionSnapshot, setLastCompetitionForUser, writeCompetitionSnapshot } from '@/lib/competitionOfflineStore';
import { clearSyncedSlotScores, enqueueSlotScore, getQueuedSlotScores, updateQueuedSlotScore, type QueuedSlotScore } from '@/lib/offlineSlotScoreQueue';
import { useUnsavedWork } from '@/lib/unsavedWorkRegistry';
import { useScoreDraft, type ScoreDraftRecovery } from '@/hooks/useScoreDraft';
import { effectiveKyorugiScore, kyorugiPointGapApplies, kyorugiRuleSet } from '@/lib/competitionRuleProfiles';
import { useCompetitionRuleSnapshot } from '@/hooks/useCompetitionRuleSnapshot';
import {
  deleteScoreDraft,
  listScoreDrafts,
  subscribeToScoreDrafts,
  type ScoreDraftDiscipline,
  type ScoreDraftScope,
  type StoredScoreDraft,
} from '@/lib/scoreDraftStore';

// ─── Types ────────────────────────────────────────────────────────────────────
type MatchType = 'kyorugi' | 'poomsae' | 'casse';
type BoutStatus = 'pending' | 'in_progress' | 'paused' | 'completed';
type BoutWinner = 'red' | 'blue' | 'draw' | 'none';
type DecisionType = 'points' | 'gam_jeom' | 'superiority' | 'disqualification' | 'withdrawal' | 'knockout';

interface Competition { id: string; name: string; }
interface TatamiSlot {
  id: string;
  competition_id: string;
  tatami_number: number;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  scheduled_time: string;
  slot_status: string;
  notes: string | null;
}

async function advanceDoubleEliminationSlot(
  slot: TatamiSlot,
  winner: BoutWinner,
  competitionId: string,
): Promise<string | null> {
  if (!slot.match_id || (winner !== 'red' && winner !== 'blue')) {
    return null;
  }

  let lastError = 'Le score est enregistré, mais la progression du tableau n’a pas pu être confirmée.';
  for (const delayMs of [0, 350, 900]) {
    if (delayMs) await new Promise(resolve => window.setTimeout(resolve, delayMs));
    try {
      const response = await fetch('/api/competition/auto-advance-bracket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: competitionId,
          bout_id: slot.id,
          winner,
          red_athlete_name: slot.red_athlete,
          blue_athlete_name: slot.blue_athlete,
          category_name: slot.category_name,
          round_name: slot.round_name,
        }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.progression_warnings?.length) {
        return `Le résultat est enregistré. Tour suivant à vérifier : ${result.progression_warnings.join(' ; ')}`;
      }
      if (response.ok && result?.success) return null;
      lastError = result?.error || result?.message || 'Le tableau n’a pas avancé après l’enregistrement du score.';
      if (response.status < 500 && response.status !== 409) return lastError;
    } catch {
      lastError = 'Le score est enregistré, mais la progression du tableau n’a pas pu être confirmée.';
    }
  }
  return `${lastError} Réessayez la synchronisation.`;
}

class SlotScoreConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SlotScoreConflictError';
  }
}

// Kyorugi bout state
interface KyorugiState {
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  red_punch: number;
  red_kick_body: number;
  red_kick_head: number;
  red_turning_body: number;
  red_turning_head: number;
  blue_punch: number;
  blue_kick_body: number;
  blue_kick_head: number;
  blue_turning_body: number;
  blue_turning_head: number;
  round: number;
  time_remaining: number;
  is_running: boolean;
  winner: BoutWinner;
  decision: DecisionType;
  notes: string;
}

// Poomsae athlete score
interface PoomsaeAthleteScore {
  athlete_name: string;
  club: string;
  poomsae_name: string;
  accuracy: number;
  presentation: number;
  deduction: number;
}

// Casse (breaking) attempt
interface CasseAttempt {
  athlete_name: string;
  club: string;
  technique: string;
  board_thickness: string;
  boards_broken: number;
  boards_attempted: number;
  power_score: number;
  technique_score: number;
  success: boolean;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const GAM_JEOM_DISQ = 10;
const DECISION_LABELS: Record<DecisionType, string> = {
  points: 'Points',
  gam_jeom: 'Gam-Jeom',
  superiority: 'Supériorité technique',
  disqualification: 'Disqualification',
  withdrawal: 'Abandon',
  knockout: 'KO / Blessure',
};

const TECHNIQUES_CASSE = [
  'Coup de pied retourné', 'Coup de pied sauté', 'Coup de pied retourné sauté',
  'Coup de pied 540°', 'Coup de pied axe', 'Coup de pied latéral',
  'Coup de pied circulaire', 'Coup de poing', 'Coup de tranchant',
];

const BOARD_THICKNESSES = ['1 cm', '1.5 cm', '2 cm', '2.5 cm', '3 cm'];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getSlotMatchNumber(matchId: string): number {
  const generatedSessionMatch = matchId.match(/:match:(\d+):/);
  if (generatedSessionMatch) return Number(generatedSessionMatch[1]) || 1;
  const labeledMatch = matchId.match(/(?:match|bout|m)[\s:_-]*(\d+)/i);
  if (labeledMatch) return Number(labeledMatch[1]) || 1;
  const numericMatch = matchId.match(/^\d+$/);
  return numericMatch ? Number(matchId) || 1 : 1;
}

function defaultKyorugi(): KyorugiState {
  return {
    red_score: 0, blue_score: 0,
    red_gam_jeom: 0, blue_gam_jeom: 0,
    red_punch: 0, red_kick_body: 0, red_kick_head: 0, red_turning_body: 0, red_turning_head: 0,
    blue_punch: 0, blue_kick_body: 0, blue_kick_head: 0, blue_turning_body: 0, blue_turning_head: 0,
    round: 1, time_remaining: 120, is_running: false,
    winner: 'none', decision: 'points', notes: '',
  };
}

function defaultPoomsae(): PoomsaeAthleteScore {
  return { athlete_name: '', club: '', poomsae_name: '', accuracy: 0, presentation: 0, deduction: 0 };
}

function defaultCasse(): CasseAttempt {
  return {
    athlete_name: '', club: '', technique: TECHNIQUES_CASSE[0],
    board_thickness: BOARD_THICKNESSES[0], boards_broken: 0, boards_attempted: 1,
    power_score: 0, technique_score: 0, success: false, notes: '',
  };
}

// ─── Validation Engine ────────────────────────────────────────────────────────
function validateKyorugi(
  state: KyorugiState,
  rules = kyorugiRuleSet(null),
  categoryName = '',
  roundName = '',
): { valid: boolean; warnings: string[]; autoResult: { winner: BoutWinner; decision: DecisionType; message: string } | null } {
  const warnings: string[] = [];
  let autoResult: { winner: BoutWinner; decision: DecisionType; message: string } | null = null;

  // Gam-Jeom disqualification
  if (state.red_gam_jeom >= GAM_JEOM_DISQ) {
    autoResult = { winner: 'blue', decision: 'disqualification', message: `Rouge disqualifié — ${GAM_JEOM_DISQ} Gam-Jeom atteints` };
  } else if (state.blue_gam_jeom >= GAM_JEOM_DISQ) {
    autoResult = { winner: 'red', decision: 'disqualification', message: `Bleu disqualifié — ${GAM_JEOM_DISQ} Gam-Jeom atteints` };
  }

  // Technical superiority
  const redEff = effectiveKyorugiScore(state.red_score, state.blue_gam_jeom * rules.penalties.standardGamJeomPoints);
  const blueEff = effectiveKyorugiScore(state.blue_score, state.red_gam_jeom * rules.penalties.standardGamJeomPoints);
  const gap = Math.abs(redEff - blueEff);
  if (!autoResult && kyorugiPointGapApplies(gap, categoryName, roundName, rules)) {
    const w: BoutWinner = redEff > blueEff ? 'red' : 'blue';
    autoResult = { winner: w, decision: 'superiority', message: `Supériorité technique — écart de ${gap} points` };
  }

  // Score consistency checks
  const expectedRed = state.red_punch * rules.points.punch
    + state.red_kick_body * rules.points.bodyKick
    + state.red_kick_head * rules.points.headKick
    + state.red_turning_body * rules.points.turningBodyKick
    + state.red_turning_head * rules.points.turningHeadKick;
  const expectedBlue = state.blue_punch * rules.points.punch
    + state.blue_kick_body * rules.points.bodyKick
    + state.blue_kick_head * rules.points.headKick
    + state.blue_turning_body * rules.points.turningBodyKick
    + state.blue_turning_head * rules.points.turningHeadKick;
  if (state.red_score !== expectedRed) warnings.push(`Score Rouge (${state.red_score}) ≠ somme des frappes (${expectedRed})`);
  if (state.blue_score !== expectedBlue) warnings.push(`Score Bleu (${state.blue_score}) ≠ somme des frappes (${expectedBlue})`);

  return { valid: warnings.length === 0, warnings, autoResult };
}

function validatePoomsae(score: PoomsaeAthleteScore): string[] {
  const errs: string[] = [];
  if (!score.athlete_name.trim()) errs.push('Nom de l\'athlète requis');
  if (score.accuracy < 0 || score.accuracy > 10) errs.push('Précision doit être entre 0 et 10');
  if (score.presentation < 0 || score.presentation > 10) errs.push('Présentation doit être entre 0 et 10');
  if (score.deduction < 0) errs.push('Déduction ne peut pas être négative');
  return errs;
}

function validateCasse(attempt: CasseAttempt): string[] {
  const errs: string[] = [];
  if (!attempt.athlete_name.trim()) errs.push('Nom de l\'athlète requis');
  if (attempt.boards_broken > attempt.boards_attempted) errs.push('Planches cassées > planches tentées');
  if (attempt.power_score < 0 || attempt.power_score > 10) errs.push('Score puissance entre 0 et 10');
  if (attempt.technique_score < 0 || attempt.technique_score > 10) errs.push('Score technique entre 0 et 10');
  return errs;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function scoreDraftScope(
  userId: string,
  slot: TatamiSlot | null,
  discipline: ScoreDraftDiscipline,
): ScoreDraftScope | null {
  if (!userId || !slot) return null;
  return {
    userId,
    competitionId: slot.competition_id,
    slotId: slot.id,
    discipline,
    tatamiNumber: slot.tatami_number,
    categoryName: slot.category_name,
    roundName: slot.round_name,
    matchId: slot.match_id,
  };
}

function ScoreDraftRecoveryPanel<T>({
  recovery,
  storageError,
  onRestore,
  onDiscard,
}: {
  recovery: ScoreDraftRecovery<T>;
  storageError: string;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  if (recovery.status === 'none') return null;
  const draft = recovery.status === 'available' ? recovery.draft : null;
  const disciplineLabel = draft?.discipline === 'kyorugi'
    ? 'Kyorugi'
    : draft?.discipline === 'poomsae' ? 'Poomsae' : 'Casse';

  return (
    <section role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
      <h3 className="font-bold">Un brouillon de score a été retrouvé</h3>
      {draft ? (
        <p className="mt-1 text-sm">
          {disciplineLabel} · {draft.tatamiLabel || (draft.tatamiNumber === null ? 'Tatami non numéroté' : `Tatami ${draft.tatamiNumber}`)} · {draft.categoryName} · {draft.roundName}.
          {' '}Enregistré le {new Date(draft.savedAt).toLocaleString('fr-FR')}.
        </p>
      ) : (
        <p className="mt-1 text-sm">
          {recovery.status === 'error' ? recovery.message : 'Le brouillon n’est pas disponible.'}
          {' '}Le contenu n’a pas été supprimé.
        </p>
      )}
      {storageError && <p className="mt-2 text-sm font-medium">{storageError}</p>}
      <p className="mt-2 text-xs">
        Ce brouillon reste local : il ne sera ni soumis ni validé automatiquement.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {draft && (
          <button
            type="button"
            onClick={onRestore}
            className="rounded-lg bg-amber-900 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-950"
          >
            Restaurer le brouillon
          </button>
        )}
        <button
          type="button"
          onClick={onDiscard}
          className="rounded-lg border border-amber-700 px-3 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100"
        >
          Supprimer le brouillon
        </button>
      </div>
    </section>
  );
}

function ScoreBtn({ label, onClick, color, disabled = false, size = 'md' }: {
  label: React.ReactNode; onClick: () => void; color: string; disabled?: boolean; size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = { sm: 'h-10 w-10 text-sm', md: 'h-14 w-14 text-xl', lg: 'h-20 w-20 text-3xl' };
  return (
    <button onClick={onClick} disabled={disabled}
      className={`${sizes[size]} rounded-2xl font-black flex items-center justify-center transition-all active:scale-90 shadow-md disabled:opacity-40 disabled:cursor-not-allowed select-none touch-manipulation ${color}`}>
      {label}
    </button>
  );
}

function NumInput({ label, value, onChange, min = 0, max, step = 1, disabled }: {
  label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; disabled?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide text-center">{label}</span>
      <div className="flex items-center gap-1.5">
        <button onClick={() => onChange(Math.max(min, value - step))} disabled={disabled || value <= min}
          className="w-8 h-8 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center font-bold disabled:opacity-40 touch-manipulation">
          <Minus size={12} />
        </button>
        <span className="w-10 text-center text-xl font-black text-slate-800">{value}</span>
        <button onClick={() => onChange(max !== undefined ? Math.min(max, value + step) : value + step)} disabled={disabled}
          className="w-8 h-8 rounded-lg bg-slate-600 hover:bg-slate-700 text-white flex items-center justify-center font-bold disabled:opacity-40 touch-manipulation">
          <Plus size={12} />
        </button>
      </div>
    </div>
  );
}

// ─── Kyorugi Panel ────────────────────────────────────────────────────────────
function KyorugiPanel({ slot, userId, onSubmit, saving }: {
  slot: TatamiSlot | null;
  userId: string;
  onSubmit: (data: KyorugiState) => Promise<boolean>;
  saving: boolean;
}) {
  const { snapshot: ruleSnapshot, kyorugiRules, error: ruleProfileError } = useCompetitionRuleSnapshot(slot?.competition_id);
  const [state, setState] = useState<KyorugiState>(defaultKyorugi());
  const [hasUnsavedScore, setHasUnsavedScore] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [autoAlert, setAutoAlert] = useState<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const scoreDraft = useScoreDraft(scoreDraftScope(userId, slot, 'kyorugi'), state, hasUnsavedScore);
  useUnsavedWork('arbiter-score-kyorugi', 'Score Kyorugi non soumis', hasUnsavedScore && !scoreDraft.isPersisted);

  // Sync score from strikes
  const syncScore = useCallback((s: KyorugiState): KyorugiState => ({
    ...s,
    red_score: s.red_punch * kyorugiRules.points.punch
      + s.red_kick_body * kyorugiRules.points.bodyKick
      + s.red_kick_head * kyorugiRules.points.headKick
      + s.red_turning_body * kyorugiRules.points.turningBodyKick
      + s.red_turning_head * kyorugiRules.points.turningHeadKick,
    blue_score: s.blue_punch * kyorugiRules.points.punch
      + s.blue_kick_body * kyorugiRules.points.bodyKick
      + s.blue_kick_head * kyorugiRules.points.headKick
      + s.blue_turning_body * kyorugiRules.points.turningBodyKick
      + s.blue_turning_head * kyorugiRules.points.turningHeadKick,
  }), [kyorugiRules]);

  const update = useCallback((patch: Partial<KyorugiState>) => {
    setHasUnsavedScore(true);
    setState(prev => {
      const next = syncScore({ ...prev, ...patch });
      const { autoResult } = validateKyorugi(next, kyorugiRules, slot?.category_name, slot?.round_name);
      if (autoResult) {
        setAutoAlert(autoResult.message);
        return { ...next, winner: autoResult.winner, decision: autoResult.decision };
      }
      return next;
    });
  }, [syncScore, kyorugiRules, slot?.category_name, slot?.round_name]);

  // Timer
  useEffect(() => {
    if (state.is_running) {
      timerRef.current = setInterval(() => {
        setState(prev => {
          if (prev.time_remaining <= 0) {
            clearInterval(timerRef.current!);
            return { ...prev, is_running: false };
          }
          return { ...prev, time_remaining: prev.time_remaining - 1 };
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [state.is_running]);

  const { warnings } = validateKyorugi(state, kyorugiRules, slot?.category_name, slot?.round_name);
  const redName = slot?.red_athlete || 'Rouge';
  const blueName = slot?.blue_athlete || 'Bleu';
  const submitScore = async () => {
    setShowConfirm(false);
    if (await onSubmit(state)) {
      scoreDraft.clearAfterSubmit();
      setHasUnsavedScore(false);
    }
  };

  const timerColor = state.time_remaining <= 30
    ? 'text-red-600' : state.time_remaining <= 60 ?'text-amber-600' : 'text-slate-800';

  if (scoreDraft.recovery.status !== 'none') {
    return (
      <ScoreDraftRecoveryPanel
        recovery={scoreDraft.recovery}
        storageError={scoreDraft.storageError}
        onRestore={() => {
          if (scoreDraft.recovery.status !== 'available') return;
          setState({ ...scoreDraft.recovery.draft.value, is_running: false });
          setHasUnsavedScore(true);
          scoreDraft.markRestored();
        }}
        onDiscard={() => {
          if (scoreDraft.discard()) setHasUnsavedScore(false);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {scoreDraft.storageError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          La dernière saisie n’a pas été conservée pour récupération : {scoreDraft.storageError}
        </div>
      )}
      {/* Auto-alert banner */}
      {autoAlert && (
        <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl">
          <AlertTriangle size={16} className="text-amber-500 flex-shrink-0" />
          <span className="text-sm font-semibold text-amber-700">{autoAlert}</span>
          <button onClick={() => setAutoAlert(null)} className="ml-auto p-1 rounded-lg hover:bg-amber-100 text-amber-500"><X size={14} /></button>
        </div>
      )}

      {/* Timer + Round */}
      <div className="bg-slate-900 rounded-2xl p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-slate-700 rounded-xl px-3 py-1.5">
            <span className="text-xs font-semibold text-slate-300">Round</span>
            <div className="flex items-center gap-1 mt-0.5">
              <button onClick={() => update({ round: Math.max(1, state.round - 1) })} className="text-slate-400 hover:text-white touch-manipulation"><Minus size={12} /></button>
              <span className="text-white font-black text-lg w-6 text-center">{state.round}</span>
              <button onClick={() => update({ round: Math.min(4, state.round + 1) })} className="text-slate-400 hover:text-white touch-manipulation"><Plus size={12} /></button>
            </div>
          </div>
          <div>
            <div className={`text-4xl font-black tabular-nums ${timerColor}`}>{formatTime(state.time_remaining)}</div>
            <div className="text-xs text-slate-400 mt-0.5">Temps restant</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => update({ is_running: !state.is_running })}
            className={`h-12 w-12 rounded-xl flex items-center justify-center font-bold transition-all touch-manipulation ${state.is_running ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-green-500 hover:bg-green-600 text-white'}`}>
            {state.is_running ? <Pause size={20} /> : <Play size={20} />}
          </button>
          <button onClick={() => update({ time_remaining: 120, is_running: false })}
            className="h-12 w-12 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 flex items-center justify-center touch-manipulation">
            <RotateCcw size={18} />
          </button>
        </div>
      </div>

      {/* Scoreboard */}
      <div className={`rounded-lg px-3 py-2 text-xs ${ruleProfileError ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-900'}`} data-testid="status-arbiter-kyorugi-rule-profile">
        {ruleProfileError
          ? `Profil non chargé : ${ruleProfileError}. Valeurs WT actuelles utilisées.`
          : ruleSnapshot?.discipline === 'Kyorugi'
            ? `Profil ${ruleSnapshot.version} · points ${kyorugiRules.points.punch}/${kyorugiRules.points.bodyKick}/${kyorugiRules.points.headKick}/${kyorugiRules.points.turningBodyKick}/${kyorugiRules.points.turningHeadKick}`
            : 'Aucun profil WT versionné associé; paramètres WT actuels utilisés.'}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {/* Red side */}
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-3">
          <div className="text-center">
            <div className="text-xs font-bold text-red-500 uppercase tracking-wide mb-1">🔴 {redName}</div>
            <div className="text-5xl font-black text-red-600">{state.red_score}</div>
            <div className="text-xs text-red-400 mt-1">GJ: {state.red_gam_jeom}</div>
          </div>
          {/* Strike inputs */}
          <div className="space-y-2 pt-2 border-t border-red-200">
            <div className="text-xs font-bold text-red-500 text-center mb-1">Frappes</div>
            <NumInput label={`Poing (+${kyorugiRules.points.punch}pt)`} value={state.red_punch} onChange={v => update({ red_punch: v })} />
            <NumInput label={`Corps (+${kyorugiRules.points.bodyKick}pts)`} value={state.red_kick_body} onChange={v => update({ red_kick_body: v })} />
            <NumInput label={`Tête (+${kyorugiRules.points.headKick}pts)`} value={state.red_kick_head} onChange={v => update({ red_kick_head: v })} />
            <NumInput label={`Tournant corps (+${kyorugiRules.points.turningBodyKick}pts)`} value={state.red_turning_body} onChange={v => update({ red_turning_body: v })} />
            <NumInput label={`Tournant tête (+${kyorugiRules.points.turningHeadKick}pts)`} value={state.red_turning_head} onChange={v => update({ red_turning_head: v })} />
          </div>
          {/* Gam-Jeom */}
          <div className="pt-2 border-t border-red-200">
            <div className="text-xs font-bold text-red-500 text-center mb-1">Gam-Jeom</div>
            <NumInput label="Pénalités" value={state.red_gam_jeom} onChange={v => update({ red_gam_jeom: v })} max={GAM_JEOM_DISQ} />
          </div>
        </div>

        {/* Center */}
        <div className="flex flex-col items-center justify-center gap-3">
          <div className="text-2xl font-black text-slate-300">VS</div>
          {/* Winner selector */}
          <div className="w-full space-y-1.5">
            <div className="text-xs font-semibold text-slate-500 text-center">Vainqueur</div>
            {(['red', 'blue', 'draw'] as BoutWinner[]).map(w => (
              <button key={w} onClick={() => update({ winner: w })}
                className={`w-full py-1.5 rounded-xl text-xs font-bold border transition-all touch-manipulation ${state.winner === w
                  ? w === 'red' ? 'bg-red-500 text-white border-red-500' : w === 'blue' ? 'bg-blue-500 text-white border-blue-500' : 'bg-slate-500 text-white border-slate-500' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                {w === 'red' ? '🔴 Rouge' : w === 'blue' ? '🔵 Bleu' : '🤝 Nul'}
              </button>
            ))}
          </div>
          {/* Decision */}
          <div className="w-full">
            <div className="text-xs font-semibold text-slate-500 text-center mb-1">Décision</div>
            <select value={state.decision} onChange={e => update({ decision: e.target.value as DecisionType })}
              className="w-full px-2 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300">
              {Object.entries(DECISION_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Blue side */}
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-3">
          <div className="text-center">
            <div className="text-xs font-bold text-blue-500 uppercase tracking-wide mb-1">🔵 {blueName}</div>
            <div className="text-5xl font-black text-blue-600">{state.blue_score}</div>
            <div className="text-xs text-blue-400 mt-1">GJ: {state.blue_gam_jeom}</div>
          </div>
          <div className="space-y-2 pt-2 border-t border-blue-200">
            <div className="text-xs font-bold text-blue-500 text-center mb-1">Frappes</div>
            <NumInput label={`Poing (+${kyorugiRules.points.punch}pt)`} value={state.blue_punch} onChange={v => update({ blue_punch: v })} />
            <NumInput label={`Corps (+${kyorugiRules.points.bodyKick}pts)`} value={state.blue_kick_body} onChange={v => update({ blue_kick_body: v })} />
            <NumInput label={`Tête (+${kyorugiRules.points.headKick}pts)`} value={state.blue_kick_head} onChange={v => update({ blue_kick_head: v })} />
            <NumInput label={`Tournant corps (+${kyorugiRules.points.turningBodyKick}pts)`} value={state.blue_turning_body} onChange={v => update({ blue_turning_body: v })} />
            <NumInput label={`Tournant tête (+${kyorugiRules.points.turningHeadKick}pts)`} value={state.blue_turning_head} onChange={v => update({ blue_turning_head: v })} />
          </div>
          <div className="pt-2 border-t border-blue-200">
            <div className="text-xs font-bold text-blue-500 text-center mb-1">Gam-Jeom</div>
            <NumInput label="Pénalités" value={state.blue_gam_jeom} onChange={v => update({ blue_gam_jeom: v })} max={GAM_JEOM_DISQ} />
          </div>
        </div>
      </div>

      {/* Validation warnings */}
      {warnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
          {warnings.map((w, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-amber-700">
              <AlertTriangle size={12} className="flex-shrink-0" />
              {w}
            </div>
          ))}
        </div>
      )}

      {/* Notes */}
      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-1">Notes arbitre</label>
        <textarea rows={2} value={state.notes} onChange={e => { setHasUnsavedScore(true); setState(s => ({ ...s, notes: e.target.value })); }}
          placeholder="Observations, incidents, protestations..."
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none" />
      </div>

      {/* Submit */}
      <button onClick={() => setShowConfirm(true)} disabled={saving || state.winner === 'none'}
        className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg hover:shadow-xl transition-all touch-manipulation">
        {saving ? <RefreshCw size={18} className="animate-spin" /> : <Send size={18} />}
        Soumettre le résultat Kyorugi
      </button>

      {/* Confirm modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center">
                  <Flag size={18} className="text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Confirmer la soumission</h3>
                  <p className="text-xs text-slate-500">Résultat Kyorugi — Round {state.round}</p>
                </div>
              </div>
              <button onClick={() => setShowConfirm(false)} className="p-2.5 rounded-xl hover:bg-slate-100 text-slate-400 touch-manipulation"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3 bg-slate-50 rounded-xl p-4">
                <div className="text-center">
                  <div className="text-xs font-semibold text-red-600 mb-1">🔴 {redName}</div>
                  <div className="text-3xl font-black text-red-600">{state.red_score}</div>
                  {state.red_gam_jeom > 0 && <div className="text-xs text-red-400">GJ: {state.red_gam_jeom}</div>}
                </div>
                <div className="flex items-center justify-center"><span className="text-2xl font-black text-slate-300">—</span></div>
                <div className="text-center">
                  <div className="text-xs font-semibold text-blue-600 mb-1">🔵 {blueName}</div>
                  <div className="text-3xl font-black text-blue-600">{state.blue_score}</div>
                  {state.blue_gam_jeom > 0 && <div className="text-xs text-blue-400">GJ: {state.blue_gam_jeom}</div>}
                </div>
              </div>
              <div className={`rounded-xl p-3 text-center border ${state.winner === 'red' ? 'bg-red-50 border-red-200' : state.winner === 'blue' ? 'bg-blue-50 border-blue-200' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center justify-center gap-2">
                  <Crown size={16} className={state.winner === 'red' ? 'text-red-500' : state.winner === 'blue' ? 'text-blue-500' : 'text-slate-400'} />
                  <span className={`font-bold text-sm ${state.winner === 'red' ? 'text-red-700' : state.winner === 'blue' ? 'text-blue-700' : 'text-slate-600'}`}>
                    {state.winner === 'red' ? redName : state.winner === 'blue' ? blueName : 'Match nul'} — {DECISION_LABELS[state.decision]}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => setShowConfirm(false)} className="flex-1 py-3.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 touch-manipulation">Annuler</button>
              <button onClick={() => void submitScore()} disabled={saving}
                className="flex-1 py-3.5 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold hover:bg-[#2d5a8e] disabled:opacity-50 flex items-center justify-center gap-2 touch-manipulation">
                {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Poomsae Panel ────────────────────────────────────────────────────────────
function PoomsaePanel({ slot, userId, onSubmit, saving }: {
  slot: TatamiSlot | null;
  userId: string;
  onSubmit: (scores: PoomsaeAthleteScore[]) => Promise<boolean>;
  saving: boolean;
}) {
  const [athletes, setAthletes] = useState<PoomsaeAthleteScore[]>([defaultPoomsae()]);
  const [hasUnsavedScores, setHasUnsavedScores] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const scoreDraft = useScoreDraft(scoreDraftScope(userId, slot, 'poomsae'), athletes, hasUnsavedScores);
  useUnsavedWork('arbiter-score-poomsae', 'Scores Poomsae non soumis', hasUnsavedScores && !scoreDraft.isPersisted);

  const updateAthlete = (idx: number, patch: Partial<PoomsaeAthleteScore>) => {
    setHasUnsavedScores(true);
    setAthletes(prev => prev.map((a, i) => i === idx ? { ...a, ...patch } : a));
  };

  const addAthlete = () => { setHasUnsavedScores(true); setAthletes(prev => [...prev, defaultPoomsae()]); };
  const removeAthlete = (idx: number) => { setHasUnsavedScores(true); setAthletes(prev => prev.filter((_, i) => i !== idx)); };

  const handleSubmit = async () => {
    const allErrors: string[] = [];
    athletes.forEach((a, i) => {
      const errs = validatePoomsae(a);
      errs.forEach(e => allErrors.push(`Athlète ${i + 1}: ${e}`));
    });
    if (allErrors.length > 0) { setErrors(allErrors); return; }
    setErrors([]);
    if (await onSubmit(athletes)) {
      scoreDraft.clearAfterSubmit();
      setHasUnsavedScores(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-300 bg-white';

  if (scoreDraft.recovery.status !== 'none') {
    return (
      <ScoreDraftRecoveryPanel
        recovery={scoreDraft.recovery}
        storageError={scoreDraft.storageError}
        onRestore={() => {
          if (scoreDraft.recovery.status !== 'available') return;
          setAthletes(scoreDraft.recovery.draft.value);
          setHasUnsavedScores(true);
          scoreDraft.markRestored();
        }}
        onDiscard={() => {
          if (scoreDraft.discard()) setHasUnsavedScores(false);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {scoreDraft.storageError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          La dernière saisie n’a pas été conservée pour récupération : {scoreDraft.storageError}
        </div>
      )}
      {athletes.map((a, idx) => {
        const finalScore = (a.accuracy + a.presentation - a.deduction);
        return (
          <div key={idx} className="bg-purple-50 border border-purple-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-purple-600 text-white text-xs font-black flex items-center justify-center">{idx + 1}</div>
                <span className="text-sm font-bold text-purple-800">Athlète {idx + 1}</span>
              </div>
              {athletes.length > 1 && (
                <button onClick={() => removeAthlete(idx)} className="p-1.5 rounded-lg hover:bg-purple-200 text-purple-500 touch-manipulation"><X size={14} /></button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nom *</label>
                <input className={inputCls} placeholder="Nom complet" value={a.athlete_name}
                  onChange={e => updateAthlete(idx, { athlete_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Club</label>
                <input className={inputCls} placeholder="Club" value={a.club}
                  onChange={e => updateAthlete(idx, { club: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Poomsae exécuté</label>
              <input className={inputCls} placeholder="ex: Taegeuk 5, Koryo, Keumgang..." value={a.poomsae_name}
                onChange={e => updateAthlete(idx, { poomsae_name: e.target.value })} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Précision (0–10)</label>
                <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                  value={a.accuracy || ''} onChange={e => updateAthlete(idx, { accuracy: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Présentation (0–10)</label>
                <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                  value={a.presentation || ''} onChange={e => updateAthlete(idx, { presentation: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Déduction</label>
                <input type="number" step="0.1" min="0" className={inputCls} placeholder="0.0"
                  value={a.deduction || ''} onChange={e => updateAthlete(idx, { deduction: parseFloat(e.target.value) || 0 })} />
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 flex items-center justify-between border border-purple-200">
              <span className="text-xs font-semibold text-purple-600">Score final</span>
              <span className={`text-2xl font-black ${finalScore >= 0 ? 'text-purple-700' : 'text-red-600'}`}>
                {finalScore.toFixed(2)}
              </span>
            </div>
          </div>
        );
      })}

      <button onClick={addAthlete}
        className="w-full py-3 rounded-xl border-2 border-dashed border-purple-300 text-purple-600 text-sm font-semibold hover:bg-purple-50 flex items-center justify-center gap-2 touch-manipulation">
        <Plus size={16} /> Ajouter un athlète
      </button>

      {errors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1">
          {errors.map((e, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-red-700">
              <AlertTriangle size={12} className="flex-shrink-0" />{e}
            </div>
          ))}
        </div>
      )}

      <button onClick={handleSubmit} disabled={saving}
        className="w-full py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-purple-800 text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg hover:shadow-xl transition-all touch-manipulation">
        {saving ? <RefreshCw size={18} className="animate-spin" /> : <Send size={18} />}
        Soumettre les scores Poomsae
      </button>
    </div>
  );
}

// ─── Casse Panel ──────────────────────────────────────────────────────────────
function CassePanel({ slot, userId, onSubmit, saving }: {
  slot: TatamiSlot | null;
  userId: string;
  onSubmit: (attempts: CasseAttempt[]) => Promise<boolean>;
  saving: boolean;
}) {
  const [attempts, setAttempts] = useState<CasseAttempt[]>([defaultCasse()]);
  const [hasUnsavedAttempts, setHasUnsavedAttempts] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const scoreDraft = useScoreDraft(scoreDraftScope(userId, slot, 'casse'), attempts, hasUnsavedAttempts);
  useUnsavedWork('arbiter-score-casse', 'Score Casse non soumis', hasUnsavedAttempts && !scoreDraft.isPersisted);

  const updateAttempt = (idx: number, patch: Partial<CasseAttempt>) => {
    setHasUnsavedAttempts(true);
    setAttempts(prev => prev.map((a, i) => i === idx ? { ...a, ...patch } : a));
  };

  const addAttempt = () => { setHasUnsavedAttempts(true); setAttempts(prev => [...prev, defaultCasse()]); };
  const removeAttempt = (idx: number) => { setHasUnsavedAttempts(true); setAttempts(prev => prev.filter((_, i) => i !== idx)); };

  const handleSubmit = async () => {
    const allErrors: string[] = [];
    attempts.forEach((a, i) => {
      const errs = validateCasse(a);
      errs.forEach(e => allErrors.push(`Tentative ${i + 1}: ${e}`));
    });
    if (allErrors.length > 0) { setErrors(allErrors); return; }
    setErrors([]);
    if (await onSubmit(attempts)) {
      scoreDraft.clearAfterSubmit();
      setHasUnsavedAttempts(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-orange-300 bg-white';
  const selectCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-orange-300';

  if (scoreDraft.recovery.status !== 'none') {
    return (
      <ScoreDraftRecoveryPanel
        recovery={scoreDraft.recovery}
        storageError={scoreDraft.storageError}
        onRestore={() => {
          if (scoreDraft.recovery.status !== 'available') return;
          setAttempts(scoreDraft.recovery.draft.value);
          setHasUnsavedAttempts(true);
          scoreDraft.markRestored();
        }}
        onDiscard={() => {
          if (scoreDraft.discard()) setHasUnsavedAttempts(false);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {scoreDraft.storageError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          La dernière saisie n’a pas été conservée pour récupération : {scoreDraft.storageError}
        </div>
      )}
      {attempts.map((a, idx) => {
        const totalScore = a.power_score + a.technique_score;
        const successRate = a.boards_attempted > 0 ? Math.round((a.boards_broken / a.boards_attempted) * 100) : 0;
        return (
          <div key={idx} className="bg-orange-50 border border-orange-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-orange-600 text-white text-xs font-black flex items-center justify-center">{idx + 1}</div>
                <span className="text-sm font-bold text-orange-800">Tentative {idx + 1}</span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${a.success ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                  {a.success ? '✓ Réussie' : '✗ Échouée'}
                </span>
              </div>
              {attempts.length > 1 && (
                <button onClick={() => removeAttempt(idx)} className="p-1.5 rounded-lg hover:bg-orange-200 text-orange-500 touch-manipulation"><X size={14} /></button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Athlète *</label>
                <input className={inputCls} placeholder="Nom complet" value={a.athlete_name}
                  onChange={e => updateAttempt(idx, { athlete_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Club</label>
                <input className={inputCls} placeholder="Club" value={a.club}
                  onChange={e => updateAttempt(idx, { club: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Technique</label>
                <select className={selectCls} value={a.technique}
                  onChange={e => updateAttempt(idx, { technique: e.target.value })}>
                  {TECHNIQUES_CASSE.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Épaisseur planche</label>
                <select className={selectCls} value={a.board_thickness}
                  onChange={e => updateAttempt(idx, { board_thickness: e.target.value })}>
                  {BOARD_THICKNESSES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Planches tentées</label>
                <input type="number" min="1" max="10" className={inputCls} value={a.boards_attempted}
                  onChange={e => updateAttempt(idx, { boards_attempted: parseInt(e.target.value) || 1 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Planches cassées</label>
                <input type="number" min="0" max={a.boards_attempted} className={inputCls} value={a.boards_broken}
                  onChange={e => updateAttempt(idx, { boards_broken: parseInt(e.target.value) || 0 })} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Score puissance (0–10)</label>
                <input type="number" step="0.5" min="0" max="10" className={inputCls} value={a.power_score || ''}
                  onChange={e => updateAttempt(idx, { power_score: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Score technique (0–10)</label>
                <input type="number" step="0.5" min="0" max="10" className={inputCls} value={a.technique_score || ''}
                  onChange={e => updateAttempt(idx, { technique_score: parseFloat(e.target.value) || 0 })} />
              </div>
            </div>

            {/* Success toggle */}
            <div className="flex items-center gap-3">
              <button onClick={() => updateAttempt(idx, { success: !a.success })}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl border font-semibold text-sm transition-all touch-manipulation ${a.success ? 'bg-green-500 text-white border-green-500' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                {a.success ? <CheckCircle2 size={16} /> : <X size={16} />}
                {a.success ? 'Tentative réussie' : 'Marquer comme réussie'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
              <input className={inputCls} placeholder="Observations..." value={a.notes}
                onChange={e => updateAttempt(idx, { notes: e.target.value })} />
            </div>

            {/* Summary */}
            <div className="bg-white rounded-xl p-3 grid grid-cols-2 gap-3 border border-orange-200">
              <div className="text-center">
                <div className="text-xs text-slate-500">Score total</div>
                <div className="text-xl font-black text-orange-700">{totalScore.toFixed(1)}</div>
              </div>
              <div className="text-center">
                <div className="text-xs text-slate-500">Taux réussite</div>
                <div className={`text-xl font-black ${successRate >= 80 ? 'text-green-600' : successRate >= 50 ? 'text-amber-600' : 'text-red-600'}`}>
                  {successRate}%
                </div>
              </div>
            </div>
          </div>
        );
      })}

      <button onClick={addAttempt}
        className="w-full py-3 rounded-xl border-2 border-dashed border-orange-300 text-orange-600 text-sm font-semibold hover:bg-orange-50 flex items-center justify-center gap-2 touch-manipulation">
        <Plus size={16} /> Ajouter une tentative
      </button>

      {errors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1">
          {errors.map((e, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-red-700">
              <AlertTriangle size={12} className="flex-shrink-0" />{e}
            </div>
          ))}
        </div>
      )}

      <button onClick={handleSubmit} disabled={saving}
        className="w-full py-4 rounded-2xl bg-gradient-to-r from-orange-500 to-orange-700 text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg hover:shadow-xl transition-all touch-manipulation">
        {saving ? <RefreshCw size={18} className="animate-spin" /> : <Send size={18} />}
        Soumettre les scores Casse
      </button>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ArbiterScoreSubmissionPage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { toasts, addToast, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();
  const router = useRouter();

  const [matchType, setMatchType] = useState<MatchType>('kyorugi');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [tatamiSlots, setTatamiSlots] = useState<TatamiSlot[]>([]);
  const [selectedTatami, setSelectedTatami] = useState<number | ''>('');
  const [selectedSlot, setSelectedSlot] = useState<TatamiSlot | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [submittedCount, setSubmittedCount] = useState(0);
  const [slotSnapshot, setSlotSnapshot] = useState<{ savedAt: string; stale: boolean } | null>(null);
  const [offlineWarning, setOfflineWarning] = useState('');
  const [queuedSlotScores, setQueuedSlotScores] = useState<QueuedSlotScore<TatamiSlot, KyorugiState>[]>([]);
  const [localScoreDrafts, setLocalScoreDrafts] = useState<StoredScoreDraft[]>([]);
  const [unreadableScoreDraftCount, setUnreadableScoreDraftCount] = useState(0);
  const [scoreDraftListError, setScoreDraftListError] = useState('');
  const [syncingSlotScores, setSyncingSlotScores] = useState(false);
  const syncingSlotScoresRef = useRef(false);
  const realtimeRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // Online detection
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    setIsOnline(navigator.onLine);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setQueuedSlotScores([]);
      return;
    }
    try {
      setQueuedSlotScores(getQueuedSlotScores<TatamiSlot, KyorugiState>(user.id));
    } catch (error) {
      setOfflineWarning(error instanceof Error ? error.message : 'Impossible de lire la file locale des scores.');
      setQueuedSlotScores([]);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) {
      setLocalScoreDrafts([]);
      setUnreadableScoreDraftCount(0);
      setScoreDraftListError('');
      return;
    }
    const refreshDrafts = () => {
      try {
        const result = listScoreDrafts(user.id);
        setLocalScoreDrafts(result.drafts.filter(draft => !draft.slotId.startsWith('live:')));
        setUnreadableScoreDraftCount(result.unreadableCount);
        setScoreDraftListError('');
      } catch (error) {
        setScoreDraftListError(error instanceof Error ? error.message : 'Impossible de lire les brouillons locaux.');
      }
    };
    refreshDrafts();
    const unsubscribe = subscribeToScoreDrafts(user.id, refreshDrafts);
    window.addEventListener('storage', refreshDrafts);
    return () => {
      unsubscribe();
      window.removeEventListener('storage', refreshDrafts);
    };
  }, [user?.id]);

  // Fetch competitions
  useEffect(() => {
    if (!user?.id) return;
    const loadCompetitions = async () => {
      try {
        const { data, error } = await supabase.from('competitions').select('id, name').order('date_start', { ascending: false });
        if (error) throw error;
        const list = (data ?? []) as Competition[];
        setCompetitions(list);
        try { writeCompetitionSnapshot(user.id, 'arbiter-score-competitions', 'all', list); }
        catch (error) { setOfflineWarning(error instanceof Error ? error.message : 'La liste des compétitions ne sera pas disponible hors ligne.'); }
        const preferred = activeCompetition?.id || getLastCompetitionForUser(user.id);
        const selected = list.find(item => item.id === preferred) ?? list[0];
        if (selected) setSelectedComp(selected.id);
      } catch {
        const cached = readCompetitionSnapshot<Competition[]>(user.id, 'arbiter-score-competitions', 'all');
        if (cached?.data?.length) {
          setCompetitions(cached.data);
          const preferred = activeCompetition?.id || getLastCompetitionForUser(user.id);
          const selected = cached.data.find(item => item.id === preferred) ?? cached.data[0];
          setSelectedComp(selected.id);
          setOfflineWarning(`Liste locale${cached.stale ? ' ancienne de plus de 24 h' : ''}.`);
        } else {
          setCompetitions([]);
          setOfflineWarning('Aucune copie locale des compétitions.');
        }
      }
    };
    void loadCompetitions();
  }, [user?.id]);

  // Sync active competition
  useEffect(() => {
    if (activeCompetition?.id && activeCompetition.id !== selectedComp) {
      setSelectedComp(activeCompetition.id);
    }
  }, [activeCompetition]);

  // Fetch tatami slots
  const fetchSlots = useCallback(async () => {
    if (!selectedComp || !user?.id) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('tatami_match_slots')
        .select('id, competition_id, tatami_number, category_name, match_id, red_athlete, blue_athlete, round_name, scheduled_time, slot_status, notes')
        .eq('competition_id', selectedComp)
        .in('slot_status', ['scheduled', 'in_progress'])
        .order('tatami_number')
        .order('scheduled_time');
      if (error) throw error;
      const slots = (data as TatamiSlot[]) || [];
      setTatamiSlots(slots);
      try {
        const savedAt = writeCompetitionSnapshot(user.id, 'arbiter-score-slots', selectedComp, slots);
        setSlotSnapshot({ savedAt, stale: false });
        setOfflineWarning('');
      } catch (error) {
        setSlotSnapshot(null);
        setOfflineWarning(error instanceof Error ? error.message : 'Les affectations ne seront pas disponibles hors ligne.');
      }
    } catch (error) {
      const cached = readCompetitionSnapshot<TatamiSlot[]>(user.id, 'arbiter-score-slots', selectedComp);
      if (cached) {
        setTatamiSlots(cached.data);
        setSlotSnapshot({ savedAt: cached.savedAt, stale: cached.stale });
        setOfflineWarning(`Mode hors ligne : affectations mises en cache${cached.stale ? ' depuis plus de 24 h' : ''}. Vérifiez leur validité.`);
      } else {
        setTatamiSlots([]);
        setSlotSnapshot(null);
        setOfflineWarning('Aucune copie locale des affectations pour cette compétition.');
      }
      if (navigator.onLine) addToast({ type: 'error', message: error instanceof Error ? error.message : 'Impossible de charger les affectations.' });
    } finally {
      setLoading(false);
    }
  }, [selectedComp, user?.id]);

  useEffect(() => { fetchSlots(); }, [fetchSlots]);

  // Realtime subscription
  useEffect(() => {
    if (!selectedComp) return;
    if (realtimeRef.current) supabase.removeChannel(realtimeRef.current);
    const ch = supabase.channel(`arbiter-score-sub-${selectedComp}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tatami_match_slots' }, () => {
        fetchSlots();
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bouts' }, () => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();
    realtimeRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp]);

  // Filtered slots by tatami
  const tatamiNumbers = [...new Set(tatamiSlots.map(s => s.tatami_number))].sort((a, b) => a - b);
  const filteredSlots = selectedTatami !== '' ? tatamiSlots.filter(s => s.tatami_number === selectedTatami) : tatamiSlots;

  const persistKyorugiSlotScore = async (slot: TatamiSlot, state: KyorugiState, submittedAt: string) => {
    const { data: existingValidation, error: validationLookupError } = await supabase
      .from('match_result_validations')
      .select('id, validation_status')
      .eq('match_score_id', slot.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (validationLookupError) throw validationLookupError;
    if (existingValidation) {
      throw new SlotScoreConflictError('Ce score a déjà été transmis à la validation. La valeur validée n’a pas été modifiée.');
    }

    const { data: currentSlot, error: slotLookupError } = await supabase
      .from('tatami_match_slots')
      .select('id, slot_status')
      .eq('id', slot.id)
      .eq('competition_id', slot.competition_id)
      .maybeSingle();
    if (slotLookupError) throw slotLookupError;
    if (!currentSlot) throw new SlotScoreConflictError('Ce créneau n’existe plus. Le score local reste conservé.');
    if (currentSlot.slot_status !== slot.slot_status && currentSlot.slot_status !== 'completed') {
      throw new SlotScoreConflictError('Le statut du créneau a changé sur le serveur. Le score local reste conservé.');
    }

    const resultNotes = [
      `Décision: ${state.decision}`,
      state.notes?.trim(),
    ].filter(Boolean).join(' — ') || null;
    const roundName = slot.round_name || `Round ${state.round}`;
    const boutPayload = {
      id: slot.id,
      competition_id: slot.competition_id,
      bout_type: 'kyorugi',
      bout_status: 'completed',
      tatami_number: slot.tatami_number,
      tatami_name: `Tatami ${slot.tatami_number}`,
      category_name: slot.category_name,
      round_name: roundName,
      red_athlete_name: slot.red_athlete,
      blue_athlete_name: slot.blue_athlete,
      red_score: state.red_score,
      blue_score: state.blue_score,
      red_gam_jeom: state.red_gam_jeom,
      blue_gam_jeom: state.blue_gam_jeom,
      winner: state.winner,
      time_remaining_secs: state.time_remaining,
      referee_id: user?.id ?? null,
      referee_name: profile?.fullName ?? user?.email ?? null,
      notes: resultNotes,
      ended_at: submittedAt,
    };
    const matchScorePayload = {
      id: slot.id,
      round_id: null,
      match_number: getSlotMatchNumber(slot.match_id),
      athlete_red_name: slot.red_athlete,
      athlete_blue_name: slot.blue_athlete,
      athlete_red_club: null,
      athlete_blue_club: null,
      score_red: state.red_score,
      score_blue: state.blue_score,
      penalties_red: state.red_gam_jeom,
      penalties_blue: state.blue_gam_jeom,
      winner_side: state.winner === 'none' ? null : state.winner,
      winner_athlete_id: null,
      duration_seconds: Math.max(0, 120 - state.time_remaining),
      notes: resultNotes,
      recorded_by: user?.id ?? null,
      competition_id: slot.competition_id,
      bout_id: slot.id,
      category_name: slot.category_name,
      round_name: roundName,
      tatami_number: slot.tatami_number,
    };

    const sameValue = (left: unknown, right: unknown) =>
      (left == null && right == null) || String(left) === String(right);
    const inspectExisting = async (table: 'referee_bouts' | 'match_scores', payload: Record<string, unknown>, fields: string[]) => {
      const { data, error } = await supabase.from(table).select(fields.join(',')).eq('id', slot.id).maybeSingle();
      if (error) throw error;
      if (!data) return false;
      const matches = fields.every(field => sameValue((data as any)[field], payload[field]));
      if (!matches) {
        throw new SlotScoreConflictError('Un score différent existe déjà pour ce créneau. Aucune donnée serveur n’a été remplacée.');
      }
      return true;
    };

    const boutExists = await inspectExisting('referee_bouts', boutPayload, [
      'competition_id', 'red_score', 'blue_score', 'red_gam_jeom', 'blue_gam_jeom', 'winner',
    ]);
    const scoreExists = await inspectExisting('match_scores', matchScorePayload, [
      'competition_id', 'score_red', 'score_blue', 'penalties_red', 'penalties_blue', 'winner_side',
    ]);
    if (currentSlot.slot_status === 'completed' && (!boutExists || !scoreExists)) {
      throw new SlotScoreConflictError('Le créneau est déjà clôturé sans correspondance exacte des scores. Une vérification est nécessaire.');
    }

    const insertOrVerify = async (table: 'referee_bouts' | 'match_scores', payload: Record<string, unknown>, fields: string[]) => {
      if (await inspectExisting(table, payload, fields)) return;
      const { data, error } = await supabase.from(table).insert(payload).select('id').maybeSingle();
      if (!error && data?.id) return;
      const existingAfterError = await inspectExisting(table, payload, fields);
      if (existingAfterError) return;
      if (error) throw error;
      throw new Error(`Supabase n’a pas confirmé l’enregistrement dans ${table}.`);
    };

    await insertOrVerify('referee_bouts', boutPayload, [
      'competition_id', 'red_score', 'blue_score', 'red_gam_jeom', 'blue_gam_jeom', 'winner',
    ]);
    await insertOrVerify('match_scores', matchScorePayload, [
      'competition_id', 'score_red', 'score_blue', 'penalties_red', 'penalties_blue', 'winner_side',
    ]);

    if (currentSlot.slot_status !== 'completed') {
      const { data: updatedSlot, error: updateError } = await supabase
        .from('tatami_match_slots')
        .update({ slot_status: 'completed' })
        .eq('id', slot.id)
        .eq('competition_id', slot.competition_id)
        .eq('slot_status', currentSlot.slot_status)
        .select('id')
        .maybeSingle();
      if (updateError) throw updateError;
      if (!updatedSlot) {
        const { data: afterUpdate, error: verifyError } = await supabase
          .from('tatami_match_slots')
          .select('slot_status')
          .eq('id', slot.id)
          .eq('competition_id', slot.competition_id)
          .maybeSingle();
        if (verifyError) throw verifyError;
        if (afterUpdate?.slot_status !== 'completed') {
          throw new SlotScoreConflictError('Le créneau a changé pendant l’enregistrement. Le score reste conservé pour vérification.');
        }
      }
    }
  };

  // Submit Kyorugi
  const handleKyorugiSubmit = async (state: KyorugiState): Promise<boolean> => {
    if (!selectedComp || !selectedSlot) {
      addToast({ type: 'error', message: 'Sélectionnez un match planifié avant de soumettre le score.' });
      return false;
    }

    setSaving(true);
    try {
      if (!isOnline) {
        if (!user?.id) throw new Error('Connectez-vous avant de conserver un score hors ligne.');
        enqueueSlotScore({
          id: selectedSlot.id,
          userId: user.id,
          competitionId: selectedComp,
          slotId: selectedSlot.id,
          slot: selectedSlot,
          payload: state,
          createdAt: new Date().toISOString(),
        });
        setQueuedSlotScores(getQueuedSlotScores<TatamiSlot, KyorugiState>(user.id));
        addToast({ type: 'success', message: 'Score conservé sur cet appareil; il sera synchronisé au retour du réseau.' });
        return true;
      }
      await persistKyorugiSlotScore(selectedSlot, state, new Date().toISOString());
      const progressionWarning = await advanceDoubleEliminationSlot(selectedSlot, state.winner, selectedComp);
      setSubmittedCount(c => c + 1);
      addToast(progressionWarning
        ? { type: 'error', message: `Score enregistré, mais ${progressionWarning}` }
        : { type: 'success', message: 'Score enregistré; il est disponible pour soumission à la révision.' });
      await fetchSlots();
      return true;
    } catch (err: any) {
      const networkFailure = !navigator.onLine || /failed to fetch|networkerror|network request failed|load failed/i.test(String(err?.message ?? ''));
      if (networkFailure && user?.id && selectedSlot) {
        try {
          enqueueSlotScore({
            id: selectedSlot.id,
            userId: user.id,
            competitionId: selectedComp,
            slotId: selectedSlot.id,
            slot: selectedSlot,
            payload: state,
            createdAt: new Date().toISOString(),
          });
          setQueuedSlotScores(getQueuedSlotScores<TatamiSlot, KyorugiState>(user.id));
          addToast({ type: 'success', message: 'Réseau interrompu; le score a été conservé localement.' });
          return true;
        } catch (queueError) {
          addToast({ type: 'error', message: queueError instanceof Error ? queueError.message : 'Impossible de conserver le score localement.' });
        }
      } else {
        addToast({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de l’enregistrement du score.' });
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  const syncQueuedSlotScores = useCallback(async (manual = false) => {
    if (syncingSlotScoresRef.current || !isOnline || !user?.id) return;
    let queue: QueuedSlotScore<TatamiSlot, KyorugiState>[];
    try {
      queue = getQueuedSlotScores<TatamiSlot, KyorugiState>(user.id);
    } catch (error) {
      if (manual) addToast({ type: 'error', message: error instanceof Error ? error.message : 'Impossible de lire la file locale.' });
      return;
    }
    const retryable = queue.filter(item => item.status === 'pending' || item.status === 'failed');
    if (retryable.length === 0) return;

    syncingSlotScoresRef.current = true;
    setSyncingSlotScores(true);
    let successCount = 0;
    let conflictCount = 0;
    try {
      for (const item of retryable) {
        updateQueuedSlotScore<TatamiSlot, KyorugiState>(user.id, item.slotId, {
          status: 'syncing',
          attempts: item.attempts + 1,
          errorMessage: undefined,
        });
        setQueuedSlotScores(getQueuedSlotScores<TatamiSlot, KyorugiState>(user.id));
        try {
          await persistKyorugiSlotScore(item.slot, item.payload, item.createdAt);
          const progressionWarning = await advanceDoubleEliminationSlot(
            item.slot,
            item.payload.winner,
            item.competitionId,
          );
          if (progressionWarning) throw new Error(progressionWarning);
          updateQueuedSlotScore<TatamiSlot, KyorugiState>(user.id, item.slotId, { status: 'synced', errorMessage: undefined });
          successCount += 1;
        } catch (error) {
          const conflict = error instanceof SlotScoreConflictError;
          updateQueuedSlotScore<TatamiSlot, KyorugiState>(user.id, item.slotId, {
            status: conflict ? 'conflict' : 'failed',
            errorMessage: error instanceof Error ? error.message : 'Échec de synchronisation.',
          });
          if (conflict) conflictCount += 1;
          if (!navigator.onLine) break;
        }
        setQueuedSlotScores(getQueuedSlotScores<TatamiSlot, KyorugiState>(user.id));
      }
    } catch (error) {
      addToast({ type: 'error', message: error instanceof Error ? error.message : 'La file locale n’a pas pu être actualisée.' });
    } finally {
      syncingSlotScoresRef.current = false;
      setSyncingSlotScores(false);
    }

    if (successCount > 0) {
      addToast({ type: 'success', message: `${successCount} score(s) synchronisé(s).` });
      await fetchSlots();
    }
    if (conflictCount > 0) {
      addToast({ type: 'error', message: `${conflictCount} conflit(s) détecté(s); les résultats serveur n’ont pas été remplacés.` });
    }
    if (manual && successCount === 0 && conflictCount === 0) {
      addToast({ type: 'error', message: 'Échec de synchronisation. Les scores restent conservés sur cet appareil.' });
    }
  }, [isOnline, user?.id, persistKyorugiSlotScore, fetchSlots]);

  useEffect(() => {
    if (isOnline && user?.id && queuedSlotScores.some(item => item.status === 'pending' || item.status === 'failed')) {
      void syncQueuedSlotScores();
    }
    // Queue length triggers a retry for newly stored actions, not every status change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, user?.id, queuedSlotScores.length]);

  // Submit Poomsae
  const handlePoomsaeSubmit = async (_scores: PoomsaeAthleteScore[]): Promise<boolean> => {
    addToast({
      type: 'error',
      message: 'La notation Poomsae doit passer par le jury officiel affecté de 5 ou 7 juges. Ouverture de la saisie officielle.',
    });
    window.location.assign('/staff-poomsae-scoring');
    return false;
  };

  // Submit Casse
  const handleCasseSubmit = async (attempts: CasseAttempt[]): Promise<boolean> => {
    if (!isOnline) {
      addToast({ type: 'error', message: 'Cette saisie Casse ne peut pas être envoyée hors ligne ici. Utilisez la file de saisie scores, qui conserve les actions localement.' });
      return false;
    }
    setSaving(true);
    try {
      if (!selectedComp || !selectedSlot) {
        throw new SlotScoreConflictError('Sélectionnez un créneau actif avant de soumettre le score Casse.');
      }
      const { data: currentSlot, error: slotError } = await supabase
        .from('tatami_match_slots')
        .select('id, slot_status')
        .eq('id', selectedSlot.id)
        .eq('competition_id', selectedComp)
        .maybeSingle();
      if (slotError) throw slotError;
      if (!currentSlot || !['scheduled', 'in_progress'].includes(currentSlot.slot_status)) {
        throw new SlotScoreConflictError('Le créneau a changé ou a été clôturé. Le brouillon reste conservé pour vérification.');
      }
      const { data: existingBout, error: boutLookupError } = await supabase
        .from('referee_bouts')
        .select('id, bout_type')
        .eq('id', selectedSlot.id)
        .maybeSingle();
      if (boutLookupError) throw boutLookupError;
      if (existingBout) {
        throw new SlotScoreConflictError('Un résultat existe déjà pour ce créneau. Aucune donnée existante n’a été remplacée.');
      }

      // Keep the score attached to its slot so duplicate submissions become conflicts.
      const total = (a?: CasseAttempt) => (a ? a.power_score + a.technique_score : 0);
      const boutPayload = {
        id: selectedSlot.id,
        competition_id: selectedComp,
        bout_type: 'casse',
        bout_status: 'completed',
        tatami_number: selectedSlot?.tatami_number ?? 1,
        category_name: selectedSlot?.category_name ?? null,
        round_name: selectedSlot?.round_name ?? null,
        red_athlete_name: attempts[0]?.athlete_name ?? null,
        blue_athlete_name: attempts[1]?.athlete_name ?? null,
        red_score: Math.round(total(attempts[0])),
        blue_score: Math.round(total(attempts[1])),
        red_gam_jeom: 0, blue_gam_jeom: 0,
        winner: 'none' as BoutWinner,
        referee_name: profile?.fullName ?? user?.email ?? null,
        ended_at: new Date().toISOString(),
      };
      const { data: boutData, error: boutError } = await supabase.from('referee_bouts').insert(boutPayload).select('id').single();
      if (boutError) {
        addToast({ type: 'error', message: boutError.message });
        return false;
      }

      const rows = attempts.map(a => ({
        bout_id: boutData.id,
        athlete_name: a.athlete_name,
        athlete_club: a.club || null,
        technique_name: `${a.technique} (${a.board_thickness} · ${a.boards_broken}/${a.boards_attempted}${a.success ? '' : ' · échec'})`,
        power_score: a.power_score,
        technique_score: a.technique_score,
        final_score: total(a),
        judge_name: profile?.fullName ?? user?.email ?? null,
        notes: a.notes || null,
      }));
      const { error } = await supabase.from('referee_casse_scores').insert(rows);
      if (error) {
        addToast({ type: 'error', message: error.message });
        return false;
      }
      const { data: completedSlot, error: completionError } = await supabase
        .from('tatami_match_slots')
        .update({ slot_status: 'completed' })
        .eq('id', selectedSlot.id)
        .eq('competition_id', selectedComp)
        .in('slot_status', ['scheduled', 'in_progress'])
        .select('id')
        .maybeSingle();
      if (completionError) throw completionError;
      if (!completedSlot) {
        throw new SlotScoreConflictError('Le créneau a changé pendant l’enregistrement. Le score Casse reste conservé pour vérification.');
      }
      setSubmittedCount(c => c + attempts.length);
      addToast({ type: 'success', message: `✅ ${attempts.length} tentative(s) Casse soumise(s)` });
      await fetchSlots();
      return true;
    } catch (error) {
      addToast({ type: 'error', message: error instanceof Error ? error.message : 'Erreur lors de l’enregistrement du score Casse.' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openSavedScoreDraft = (draft: StoredScoreDraft) => {
    if (draft.discipline === 'poomsae' && draft.slotId.startsWith('poomsae:')) {
      const round = Number(draft.slotId.match(/:round:(\d+)$/)?.[1] ?? 1);
      const query = new URLSearchParams({
        competitionId: draft.competitionId,
        registrationId: draft.matchId,
        round: String(round),
      });
      router.push(`/staff-poomsae-scoring?${query.toString()}`);
      return;
    }
    if (selectedComp !== draft.competitionId) {
      setSelectedComp(draft.competitionId);
      setSelectedSlot(null);
      setSelectedTatami(draft.tatamiNumber ?? '');
      addToast({ type: 'info', message: 'Compétition affichée. Ouvrez de nouveau le brouillon après le chargement des matchs.' });
      return;
    }
    const slot = tatamiSlots.find((item) => item.id === draft.slotId);
    if (!slot) {
      addToast({ type: 'error', message: 'Ce créneau n’est plus actif. Le brouillon est conservé pour vérification.' });
      return;
    }
    setMatchType(draft.discipline);
    setSelectedTatami(draft.tatamiNumber ?? '');
    setSelectedSlot(slot);
  };

  const removeSavedScoreDraft = (draft: StoredScoreDraft) => {
    try {
      deleteScoreDraft({
        userId: draft.userId,
        competitionId: draft.competitionId,
        slotId: draft.slotId,
        discipline: draft.discipline,
        tatamiNumber: draft.tatamiNumber,
        categoryName: draft.categoryName,
        roundName: draft.roundName,
        matchId: draft.matchId,
      });
      addToast({ type: 'success', message: 'Brouillon local supprimé.' });
    } catch (error) {
      addToast({ type: 'error', message: error instanceof Error ? error.message : 'Impossible de supprimer le brouillon local.' });
    }
  };

  const tabConfig: { type: MatchType; label: string; icon: React.ReactNode; color: string; activeColor: string }[] = [
    { type: 'kyorugi', label: 'Kyorugi', icon: <Swords size={16} />, color: 'text-red-600', activeColor: 'bg-red-600 text-white' },
    { type: 'poomsae', label: 'Poomsae', icon: <Star size={16} />, color: 'text-purple-600', activeColor: 'bg-purple-600 text-white' },
    { type: 'casse', label: 'Casse', icon: <Zap size={16} />, color: 'text-orange-600', activeColor: 'bg-orange-600 text-white' },
  ];

  if (guardLoading || !isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center">
                <Shield size={18} className="text-white" />
              </div>
              <h1 className="text-xl font-black text-slate-800">Saisie Scores Arbitre</h1>
            </div>
            <p className="text-sm text-slate-500">Formulaire temps réel — Kyorugi · Poomsae · Casse</p>
          </div>
          <div className="flex items-center gap-2">
            {submittedCount > 0 && (
              <span className="bg-green-100 text-green-700 text-xs font-bold px-2.5 py-1 rounded-full border border-green-200">
                {submittedCount} soumis
              </span>
            )}
            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${isOnline ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
              {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isOnline ? 'En ligne' : 'Hors ligne'}
            </div>
            {realtimePulse && (
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            )}
          </div>
        </div>

        <ActiveCompetitionBadge />

        {(localScoreDrafts.length > 0 || unreadableScoreDraftCount > 0 || scoreDraftListError) && (
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold">Brouillons de scores sur cet appareil</h2>
                <p className="mt-1 text-xs leading-5">
                  Ils ne sont ni envoyés ni validés automatiquement. Ouvrez un créneau actif pour restaurer son brouillon.
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-bold">
                {localScoreDrafts.length}
              </span>
            </div>
            {scoreDraftListError && <p role="alert" className="mt-2 text-xs font-semibold">{scoreDraftListError}</p>}
            {unreadableScoreDraftCount > 0 && (
              <p role="alert" className="mt-2 text-xs">
                {unreadableScoreDraftCount} brouillon(s) illisible(s) restent conservés sans modification.
              </p>
            )}
            {localScoreDrafts.length > 0 && (
              <div className="mt-3 space-y-2">
                {localScoreDrafts.map((draft) => {
                  const competitionName = competitions.find((competition) => competition.id === draft.competitionId)?.name
                    ?? `Compétition ${draft.competitionId.slice(0, 8)}`;
                  const isOfficialPoomsaeDraft = draft.discipline === 'poomsae' && draft.slotId.startsWith('poomsae:');
                  const activeSlot = !isOfficialPoomsaeDraft && selectedComp === draft.competitionId && !loading
                    ? tatamiSlots.find((slot) => slot.id === draft.slotId)
                    : undefined;
                  const currentlyOpen = selectedSlot?.id === draft.slotId
                    && selectedComp === draft.competitionId
                    && matchType === draft.discipline;
                  const disciplineLabel = draft.discipline === 'kyorugi'
                    ? 'Kyorugi'
                    : draft.discipline === 'poomsae' ? 'Poomsae' : 'Casse';
                  return (
                    <div key={`${draft.competitionId}:${draft.slotId}:${draft.discipline}`} className="rounded-xl border border-amber-200 bg-white p-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{competitionName} · {disciplineLabel}</p>
                          <p className="text-xs text-slate-600">
                            {draft.tatamiLabel || (draft.tatamiNumber === null ? 'Tatami non numéroté' : `Tatami ${draft.tatamiNumber}`)}
                            {draft.judgeNumber !== undefined && draft.judgeNumber !== null && ` · Juge ${draft.judgeNumber}`}
                            {' · '}{draft.categoryName} · {draft.roundName}
                            {' · '}Enregistré le {new Date(draft.savedAt).toLocaleString('fr-FR')}
                          </p>
                          {isOfficialPoomsaeDraft && (
                            <p className="mt-1 text-xs text-blue-700">
                              Brouillon de la notation officielle Poomsae à 5 ou 7 juges.
                            </p>
                          )}
                          {!isOfficialPoomsaeDraft && selectedComp === draft.competitionId && !loading && !activeSlot && (
                            <p className="mt-1 text-xs font-semibold text-red-700">
                              Ce créneau n’est plus dans les matchs actifs. Vérifiez son état avant toute soumission; le brouillon reste local.
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 gap-2">
                          {isOfficialPoomsaeDraft ? (
                            <button
                              type="button"
                              onClick={() => openSavedScoreDraft(draft)}
                              className="rounded-lg bg-[#1e3a5f] px-3 py-2 text-xs font-semibold text-white"
                            >
                              Ouvrir la saisie officielle
                            </button>
                          ) : selectedComp !== draft.competitionId ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedComp(draft.competitionId);
                                setSelectedSlot(null);
                                setSelectedTatami(draft.tatamiNumber ?? '');
                              }}
                              className="rounded-lg bg-[#1e3a5f] px-3 py-2 text-xs font-semibold text-white"
                            >
                              Afficher la compétition
                            </button>
                          ) : activeSlot ? (
                            <button
                              type="button"
                              onClick={() => openSavedScoreDraft(draft)}
                              className="rounded-lg bg-[#1e3a5f] px-3 py-2 text-xs font-semibold text-white"
                            >
                              {currentlyOpen ? 'Afficher le formulaire' : 'Ouvrir le brouillon'}
                            </button>
                          ) : (
                            <span className="self-center text-xs font-semibold text-red-700">
                              Créneau à vérifier
                            </span>
                          )}
                          {!currentlyOpen && (
                            <button
                              type="button"
                              onClick={() => removeSavedScoreDraft(draft)}
                              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Supprimer
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {(offlineWarning || slotSnapshot || !isOnline || queuedSlotScores.length > 0) && (
          <div className={`rounded-xl border p-4 ${offlineWarning || slotSnapshot?.stale || !isOnline || queuedSlotScores.some(item => item.status === 'conflict' || item.status === 'failed') ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                {!isOnline ? <WifiOff size={16} className="mt-0.5 shrink-0" /> : offlineWarning || slotSnapshot?.stale ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0" />}
                <div>
                  <p className="text-sm font-bold">
                    {!isOnline ? 'Mode hors ligne' : slotSnapshot?.stale ? 'Affectations en cache anciennes' : queuedSlotScores.length ? 'File de scores' : 'Affectations disponibles hors ligne'}
                  </p>
                  {slotSnapshot && <p className="mt-0.5 text-xs">Dernière copie : {new Date(slotSnapshot.savedAt).toLocaleString('fr-FR')}{slotSnapshot.stale ? ' — plus de 24 h' : ''}.</p>}
                  {offlineWarning && <p className="mt-0.5 text-xs">{offlineWarning}</p>}
                  {queuedSlotScores.length > 0 && (
                    <p className="mt-0.5 text-xs">
                      {queuedSlotScores.filter(item => item.status !== 'synced').length} action(s) non résolue(s); {queuedSlotScores.filter(item => item.status === 'conflict').length} conflit(s).
                      {' '}Les scores validés ne sont jamais remplacés automatiquement.
                    </p>
                  )}
                </div>
              </div>
              {isOnline && queuedSlotScores.some(item => item.status === 'pending' || item.status === 'failed') && (
                <button onClick={() => void syncQueuedSlotScores(true)} disabled={syncingSlotScores}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                  <RefreshCw size={13} className={syncingSlotScores ? 'animate-spin' : ''} />
                  Synchroniser
                </button>
              )}
            </div>
            {queuedSlotScores.length > 0 && (
              <div className="mt-3 space-y-1 border-t border-amber-200 pt-2">
                {queuedSlotScores.map(item => (
                  <p key={item.id} className="text-xs">
                    {item.slot.category_name} · Tatami {item.slot.tatami_number} · {item.slot.red_athlete} / {item.slot.blue_athlete}
                    {' — '}
                    <strong>{item.status === 'synced' ? 'Synchronisé' : item.status === 'conflict' ? 'Conflit' : item.status === 'failed' ? 'Échec' : item.status === 'syncing' ? 'Synchronisation' : 'En attente'}</strong>
                    {item.errorMessage ? ` · ${item.errorMessage}` : ''}
                  </p>
                ))}
              </div>
            )}
            {queuedSlotScores.some(item => item.status === 'synced') && user?.id && (
              <button onClick={() => {
                clearSyncedSlotScores(user.id);
                setQueuedSlotScores(getQueuedSlotScores<TatamiSlot, KyorugiState>(user.id));
              }} className="mt-2 text-xs font-semibold underline underline-offset-2">
                Effacer les scores synchronisés
              </button>
            )}
          </div>
        )}

        {/* Competition selector */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
            <Trophy size={16} className="text-[#1e3a5f]" />
            Sélection du contexte
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Compétition</label>
              <div className="relative">
                <select value={selectedComp} onChange={e => {
                  setSelectedComp(e.target.value);
                  setSelectedSlot(null);
                  setSelectedTatami('');
                  if (user?.id && e.target.value) {
                    try { setLastCompetitionForUser(user.id, e.target.value); }
                    catch (error) { setOfflineWarning(error instanceof Error ? error.message : 'La sélection ne sera pas conservée hors ligne.'); }
                  }
                }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-blue-300 pr-8">
                  <option value="">— Toutes les compétitions —</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Tatami</label>
              <div className="relative">
                <select value={selectedTatami} onChange={e => { setSelectedTatami(e.target.value === '' ? '' : parseInt(e.target.value)); setSelectedSlot(null); }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-blue-300 pr-8">
                  <option value="">— Tous les tatamis —</option>
                  {tatamiNumbers.map(n => <option key={n} value={n}>Tatami {n}</option>)}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Match slot selector */}
          {filteredSlots.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">Match en cours</label>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {filteredSlots.map(slot => (
                  <button key={slot.id} onClick={() => setSelectedSlot(selectedSlot?.id === slot.id ? null : slot)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border text-sm transition-all touch-manipulation ${selectedSlot?.id === slot.id ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-semibold">Tatami {slot.tatami_number}</span>
                        <span className="mx-1.5 text-xs opacity-60">·</span>
                        <span className="text-xs opacity-80">{slot.category_name}</span>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1">
                        {localScoreDrafts.some((draft) => draft.competitionId === slot.competition_id && draft.slotId === slot.id) && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Brouillon local
                          </span>
                        )}
                        <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${slot.slot_status === 'in_progress' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}>
                          {slot.slot_status === 'in_progress' ? 'En cours' : 'Planifié'}
                        </span>
                      </div>
                    </div>
                    <div className="text-xs mt-0.5 opacity-70">
                      🔴 {slot.red_athlete} <span className="mx-1">vs</span> 🔵 {slot.blue_athlete}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <RefreshCw size={12} className="animate-spin" /> Chargement des matchs...
            </div>
          )}
        </div>

        {/* Match type tabs */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex border-b border-slate-100">
            {tabConfig.map(tab => (
              <button key={tab.type} onClick={() => setMatchType(tab.type)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-3.5 text-sm font-bold transition-all touch-manipulation ${matchType === tab.type ? tab.activeColor : `${tab.color} hover:bg-slate-50`}`}>
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-4">
            {!selectedSlot ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-600">
                Sélectionnez un match actif pour associer et conserver le brouillon au bon créneau.
              </div>
            ) : (
              <>
                {matchType === 'kyorugi' && (
                  <KyorugiPanel
                    key={`${user?.id ?? ''}:${selectedSlot.competition_id}:${selectedSlot.id}`}
                    slot={selectedSlot}
                    userId={user?.id ?? ''}
                    onSubmit={handleKyorugiSubmit}
                    saving={saving}
                  />
                )}
                {matchType === 'poomsae' && (
                  <PoomsaePanel
                    key={`${user?.id ?? ''}:${selectedSlot.competition_id}:${selectedSlot.id}`}
                    slot={selectedSlot}
                    userId={user?.id ?? ''}
                    onSubmit={handlePoomsaeSubmit}
                    saving={saving}
                  />
                )}
                {matchType === 'casse' && (
                  <CassePanel
                    key={`${user?.id ?? ''}:${selectedSlot.competition_id}:${selectedSlot.id}`}
                    slot={selectedSlot}
                    userId={user?.id ?? ''}
                    onSubmit={handleCasseSubmit}
                    saving={saving}
                  />
                )}
              </>
            )}
          </div>
        </div>

        {/* Info footer */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex items-start gap-2">
          <Target size={14} className="text-blue-500 flex-shrink-0 mt-0.5" />
          <div className="text-xs text-blue-700 space-y-0.5">
            <div className="font-semibold">Règles de validation automatique (Kyorugi)</div>
            <div>• Disqualification automatique à {GAM_JEOM_DISQ} Gam-Jeom</div>
            <div>• L’écart de points et les valeurs de frappe suivent la version de règles associée à la compétition.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
