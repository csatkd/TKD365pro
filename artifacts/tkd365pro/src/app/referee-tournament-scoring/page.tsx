'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Shield, Play, Pause, RotateCcw, Plus, Minus, X, Loader2, Wifi, WifiOff, RefreshCw, Trophy, CheckCircle2, Flag, Crown, Timer, Swords, ChevronRight, Search, Zap, Save, AlertCircle, Ban, Star, Clock, ListOrdered,  } from 'lucide-react';
import BoutJournalTimeline from '@/components/BoutJournalTimeline';
import { findAthleteIdByName, insertBoutEvent, loadBoutEvents, type BoutEvent, type BoutEventInput } from '@/lib/boutJournal';
import {
  effectiveKyorugiScore,
  gamJeomAwardPoints,
  isKyorugiLastTenSeconds,
  LATE_SPECIAL_GAMJEOM_REASONS,
  totalGamJeomAwardPoints,
  type KyorugiRuleSet,
} from '@/lib/competitionRuleProfiles';
import { useCompetitionRuleSnapshot } from '@/hooks/useCompetitionRuleSnapshot';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type BoutStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
type WinnerSide = 'red' | 'blue' | 'draw' | 'none';
type WarningSeverity = 'kyong-go' | 'gam-jeom';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city?: string | null;
  status: string;
}

interface TournamentBout {
  id: string;
  competition_id: string | null;
  bout_type: string;
  bout_status: BoutStatus;
  tatami_number: number;
  tatami_name: string | null;
  category_name: string | null;
  round_name: string | null;
  red_athlete_name: string | null;
  red_athlete_id?: string | null;
  red_club: string | null;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete_name: string | null;
  blue_athlete_id?: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_gam_jeom: number;
  winner: WinnerSide;
  duration_secs: number;
  time_remaining_secs: number;
  is_running: boolean;
  referee_name: string | null;
  notes: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface WarningEntry {
  side: 'red' | 'blue';
  type: WarningSeverity;
  reason: string;
  timestamp: number;
  timeRemainingSeconds: number;
  specialLateGamJeom: boolean;
}

interface WarningReasonOption {
  value: string;
  label: string;
  specialLateGamJeom?: boolean;
}

interface NewBoutForm {
  red_athlete_name: string;
  red_club: string;
  blue_athlete_name: string;
  blue_club: string;
  category_name: string;
  round_name: string;
  tatami_number: string;
  tatami_name: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROUND_DURATION = 120;
const ROUND_OPTIONS = ['Préliminaires', 'Round 1', 'Round 2', 'Round 3', 'Quarts de finale', 'Demi-finales', 'Petite finale', 'Finale'];
const CATEGORY_OPTIONS = ['-45kg', '-49kg', '-53kg', '-57kg', '-62kg', '-67kg', '-73kg', '-80kg', '+80kg', 'Poids léger', 'Poids moyen', 'Poids lourd'];
const WARNING_REASONS: WarningReasonOption[] = [
  ...LATE_SPECIAL_GAMJEOM_REASONS.map(reason => ({ ...reason, specialLateGamJeom: true })),
  { value: 'grabbing', label: 'Saisie' },
  { value: 'illegal_attack', label: 'Attaque illégale' },
  { value: 'unsportsmanlike_conduct', label: 'Comportement antisportif' },
  { value: 'delay', label: 'Retard de jeu' },
  { value: 'other', label: 'Autre' },
];

const STATUS_LABELS: Record<BoutStatus, string> = {
  pending: 'En attente',
  in_progress: 'En cours',
  paused: 'Pause',
  completed: 'Terminé',
  cancelled: 'Annulé',
};

const STATUS_COLORS: Record<BoutStatus, string> = {
  pending: 'bg-slate-700 text-slate-300',
  in_progress: 'bg-amber-900/60 text-amber-300 border border-amber-700',
  paused: 'bg-blue-900/60 text-blue-300 border border-blue-700',
  completed: 'bg-emerald-900/60 text-emerald-300 border border-emerald-700',
  cancelled: 'bg-red-900/60 text-red-300 border border-red-700',
};

// ─── Round Timer ──────────────────────────────────────────────────────────────

function RoundTimer({
  boutStatus, initialSecs, onTick,
}: {
  boutStatus: BoutStatus;
  initialSecs: number;
  onTick?: (secs: number) => void;
}) {
  const [secs, setSecs] = useState(initialSecs);
  const [running, setRunning] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isLocked = boutStatus === 'completed' || boutStatus === 'cancelled';

  useEffect(() => {
    setSecs(initialSecs);
  }, [initialSecs]);

  useEffect(() => {
    if (running && secs > 0) {
      intervalRef.current = setInterval(() => {
        setSecs(s => {
          const next = s - 1;
          onTick?.(next);
          return next;
        });
      }, 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (secs === 0) setRunning(false);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [running, secs, onTick]);

  const toggle = () => { if (!isLocked) setRunning(r => !r); };
  const reset = () => { setRunning(false); setSecs(ROUND_DURATION); };

  const mins = Math.floor(secs / 60);
  const seconds = secs % 60;
  const pct = (secs / ROUND_DURATION) * 100;
  const urgent = secs <= 30 && secs > 0;
  const expired = secs === 0;

  const ringColor = expired ? '#ef4444' : urgent ? '#f59e0b' : running ? '#22c55e' : '#475569';
  const textColor = expired ? 'text-red-400' : urgent ? 'text-amber-400' : 'text-white';

  return (
    <div className={`flex flex-col items-center gap-3 px-5 py-4 rounded-2xl border-2 transition-all ${
      expired ? 'border-red-500/60 bg-red-950/20' : urgent ?'border-amber-500/60 bg-amber-950/20': running ?'border-emerald-500/60 bg-emerald-950/20': 'border-slate-700 bg-slate-800/40'
    }`}>
      {/* SVG arc timer */}
      <div className="relative w-32 h-32">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="7" />
          <circle
            cx="50" cy="50" r="42" fill="none"
            stroke={ringColor}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * 42}`}
            strokeDashoffset={`${2 * Math.PI * 42 * (1 - pct / 100)}`}
            style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.3s' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-3xl font-black tabular-nums leading-none ${textColor}`}>
            {String(mins).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
          </span>
          {expired && <span className="text-[10px] text-red-400 font-black mt-0.5 animate-pulse tracking-widest">TEMPS!</span>}
          {running && !expired && <span className="text-[10px] text-emerald-400 font-semibold mt-0.5 tracking-widest">EN COURS</span>}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={reset}
          disabled={isLocked}
          className="p-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-400 transition-colors disabled:opacity-40"
          title="Réinitialiser"
        >
          <RotateCcw size={13} />
        </button>
        <button
          onClick={toggle}
          disabled={isLocked || expired}
          className={`flex items-center gap-1.5 px-5 py-2 rounded-xl font-bold text-sm transition-all disabled:opacity-40 ${
            running ? 'bg-amber-500 hover:bg-amber-400 text-white' : 'bg-emerald-500 hover:bg-emerald-400 text-white'
          }`}
        >
          {running ? <><Pause size={13} /> Pause</> : <><Play size={13} /> {secs < ROUND_DURATION && secs > 0 ? 'Reprendre' : 'Démarrer'}</>}
        </button>
      </div>
      <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-widest">Chrono du round</p>
    </div>
  );
}

// ─── Warning Panel ────────────────────────────────────────────────────────────

function WarningPanel({
  side, gamJeom, timeRemaining, onAddWarning, disabled,
}: {
  side: 'red' | 'blue';
  gamJeom: number;
  timeRemaining: number;
  onAddWarning: (type: WarningSeverity, reason: WarningReasonOption) => void;
  disabled: boolean;
}) {
  const [showReasons, setShowReasons] = useState(false);
  const [pendingType, setPendingType] = useState<WarningSeverity | null>(null);
  const isRed = side === 'red';
  const inLateWindow = isKyorugiLastTenSeconds(timeRemaining);

  const handleTypeClick = (type: WarningSeverity) => {
    if (disabled) return;
    setPendingType(type);
    setShowReasons(true);
  };

  const handleReason = (reason: WarningReasonOption) => {
    if (pendingType) {
      onAddWarning(pendingType, reason);
    }
    setShowReasons(false);
    setPendingType(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className={`text-[10px] font-black uppercase tracking-widest ${isRed ? 'text-red-400' : 'text-blue-400'}`}>
          Avertissements
        </p>
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-slate-500">Gam-Jeom:</span>
          <span className="text-sm font-black text-amber-400">{gamJeom}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          onClick={() => handleTypeClick('kyong-go')}
          disabled={disabled}
          className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-900/40 border border-amber-700/50 hover:border-amber-500 text-amber-300 text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <AlertCircle size={12} /> Kyong-Go
        </button>
        <button
          onClick={() => handleTypeClick('gam-jeom')}
          disabled={disabled}
          className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-red-900/40 border border-red-700/50 hover:border-red-500 text-red-300 text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Ban size={12} /> Gam-Jeom
        </button>
      </div>

      {showReasons && (
        <div className="bg-slate-800 border border-slate-600 rounded-xl p-2 space-y-1">
          <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider px-1 mb-1.5">
            Motif — {pendingType === 'kyong-go' ? 'Kyong-Go' : 'Gam-Jeom'}
          </p>
          {inLateWindow && pendingType === 'gam-jeom' && (
            <p className="px-1 pb-1 text-[10px] leading-relaxed text-amber-300" role="note">
              Dans les 10 dernières secondes, limite, chute et fuite/évitement valent 2 points.
            </p>
          )}
          {WARNING_REASONS.map(r => (
            <button
              key={r.value}
              onClick={() => handleReason(r)}
              className="w-full flex items-center justify-between gap-2 text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
            >
              <span>{r.label}</span>
              {inLateWindow && pendingType === 'gam-jeom' && r.specialLateGamJeom && (
                <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                  2 points
                </span>
              )}
            </button>
          ))}
          <button
            onClick={() => { setShowReasons(false); setPendingType(null); }}
            className="w-full text-center px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-400 transition-colors"
          >
            Annuler
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Score Column ─────────────────────────────────────────────────────────────

function ScoreColumn({
  side, athleteName, club, score, gamJeom, timeRemaining, effectiveScore, penaltyPointsAwarded, lateSpecialGamJeomCount, isWinner, isLocked,
  onScoreAdd, onScoreSub, onAddWarning, scoringValues,
}: {
  side: 'red' | 'blue';
  athleteName: string;
  club: string;
  score: number;
  gamJeom: number;
  timeRemaining: number;
  effectiveScore: number | null;
  penaltyPointsAwarded: number | null;
  lateSpecialGamJeomCount: number | null;
  isWinner: boolean;
  isLocked: boolean;
  onScoreAdd: (points: number) => void;
  onScoreSub: (points: number) => void;
  onAddWarning: (type: WarningSeverity, reason: WarningReasonOption) => void;
  scoringValues: { value: number; label: string }[];
}) {
  const isRed = side === 'red';

  return (
    <div className={`flex flex-col gap-3 p-4 rounded-2xl border-2 transition-all ${
      isWinner
        ? isRed ? 'border-red-500 bg-red-950/30' : 'border-blue-500 bg-blue-950/30' :'border-slate-700 bg-slate-800/30'
    }`}>
      {/* Athlete header */}
      <div className={`flex items-center gap-2 ${isRed ? '' : 'flex-row-reverse'}`}>
        <div className={`w-4 h-4 rounded-full shrink-0 ${isRed ? 'bg-red-500' : 'bg-blue-500'}`} />
        <div className={`flex-1 min-w-0 ${isRed ? '' : 'text-right'}`}>
          <p className="text-white font-black text-sm truncate leading-tight">{athleteName || '—'}</p>
          <p className="text-slate-400 text-xs truncate">{club || '—'}</p>
        </div>
        {isWinner && <Crown size={14} className={isRed ? 'text-red-400' : 'text-blue-400'} />}
      </div>

      {/* Effective score display */}
      <div className="text-center">
        <p className={`text-6xl font-black tabular-nums leading-none ${isRed ? 'text-red-400' : 'text-blue-400'}`}>
          {effectiveScore ?? '—'}
        </p>
        <p className="text-xs text-slate-500 mt-1">Score effectif</p>
        <p className="text-xs text-slate-600">
          {score} pts marqués + {penaltyPointsAwarded === null ? '—' : penaltyPointsAwarded} pts de Gam-Jeom
        </p>
        {lateSpecialGamJeomCount !== null && lateSpecialGamJeomCount > 0 && (
          <p className="text-[10px] font-semibold text-amber-400">
            {lateSpecialGamJeomCount} Gam-Jeom tardif{lateSpecialGamJeomCount > 1 ? 's' : ''} à 2 points
          </p>
        )}
      </div>

      {/* WT point values */}
      <div className="space-y-2">
        <div className="grid grid-cols-3 gap-1.5" aria-label="Ajouter les points WT">
          {scoringValues.map(point => (
            <button
              key={point.value}
              type="button"
              onClick={() => onScoreAdd(point.value)}
              disabled={isLocked}
              title={point.label}
              className={`rounded-lg py-2 text-xs font-black transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                isRed ? 'bg-red-600 hover:bg-red-500 text-white' : 'bg-blue-600 hover:bg-blue-500 text-white'
              }`}
              data-testid={`button-score-${isRed ? 'red' : 'blue'}-${point.value}`}
            >
              +{point.value} <span className="block truncate text-[9px] font-medium opacity-80">{point.label}</span>
            </button>
          ))}
        </div>
        <button
          onClick={() => onScoreSub(1)}
          disabled={isLocked || score <= 0}
          className="w-full py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <span className="inline-flex items-center gap-1"><Minus size={14} /> Retirer 1 point</span>
        </button>
      </div>

      {/* Warning panel */}
      <WarningPanel
        side={side}
        gamJeom={gamJeom}
        timeRemaining={timeRemaining}
        onAddWarning={onAddWarning}
        disabled={isLocked}
      />
    </div>
  );
}

// ─── Active Bout Workstation ──────────────────────────────────────────────────

function ActiveBoutWorkstation({
  bout, onUpdate, onClose, onLogEvent, onRetryAudit, events, eventsLoading, eventsError,
}: {
  bout: TournamentBout;
  onUpdate: (id: string, updates: Partial<TournamentBout>, silent?: boolean) => Promise<boolean>;
  onClose: () => void;
  onLogEvent: (bout: TournamentBout, ev: BoutEventInput) => Promise<boolean>;
  onRetryAudit: (boutId: string) => void;
  events: BoutEvent[];
  eventsLoading: boolean;
  eventsError: string | null;
}) {
  const [redScore, setRedScore] = useState(bout.red_score);
  const [blueScore, setBlueScore] = useState(bout.blue_score);
  const [redGamJeom, setRedGamJeom] = useState(bout.red_gam_jeom);
  const [blueGamJeom, setBlueGamJeom] = useState(bout.blue_gam_jeom);
  const [winner, setWinner] = useState<WinnerSide>(bout.winner === 'none' ? 'none' : bout.winner);
  const [notes, setNotes] = useState(bout.notes || '');
  const [warnings, setWarnings] = useState<WarningEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [savingWarning, setSavingWarning] = useState(false);
  const [scoreIntegrityError, setScoreIntegrityError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(bout.time_remaining_secs ?? ROUND_DURATION);
  const { snapshot: ruleSnapshot, kyorugiRules, error: ruleProfileError } = useCompetitionRuleSnapshot(bout.competition_id);

  const isLocked = bout.bout_status === 'completed' || bout.bout_status === 'cancelled';
  const scoringBlocked = isLocked || savingWarning || eventsLoading || !!eventsError || !!scoreIntegrityError;
  const redSpecialGamJeomCount = events.filter(ev => ev.event_type === 'gam_jeom_late_special' && ev.side === 'red').length;
  const blueSpecialGamJeomCount = events.filter(ev => ev.event_type === 'gam_jeom_late_special' && ev.side === 'blue').length;
  const scoresReliable = !savingWarning && !eventsLoading && !eventsError && !scoreIntegrityError;
  const redGamJeomAward = scoresReliable
    ? totalGamJeomAwardPoints(kyorugiRules, blueGamJeom, blueSpecialGamJeomCount)
    : null;
  const blueGamJeomAward = scoresReliable
    ? totalGamJeomAwardPoints(kyorugiRules, redGamJeom, redSpecialGamJeomCount)
    : null;

  const redEffective = redGamJeomAward === null ? null : effectiveKyorugiScore(redScore, redGamJeomAward);
  const blueEffective = blueGamJeomAward === null ? null : effectiveKyorugiScore(blueScore, blueGamJeomAward);
  const scoringValues = [
    { value: kyorugiRules.points.punch, label: 'Poing' },
    { value: kyorugiRules.points.bodyKick, label: 'Corps' },
    { value: kyorugiRules.points.headKick, label: 'Tête' },
    { value: kyorugiRules.points.turningBodyKick, label: 'Tournant corps' },
    { value: kyorugiRules.points.turningHeadKick, label: 'Tournant tête' },
  ];
  const suggestedWinner: WinnerSide = redEffective === null || blueEffective === null
    ? 'none'
    : redEffective > blueEffective ? 'red' : blueEffective > redEffective ? 'blue' : 'none';

  const snapshot = (over: Partial<{ r: number; b: number; rg: number; bg: number }> = {}) => ({
    red_score: over.r ?? redScore,
    blue_score: over.b ?? blueScore,
    red_gam_jeom: over.rg ?? redGamJeom,
    blue_gam_jeom: over.bg ?? blueGamJeom,
  });

  const changePoints = (side: 'red' | 'blue', delta: number) => {
    if (scoringBlocked) return;
    const cur = side === 'red' ? redScore : blueScore;
    const next = Math.max(0, Math.min(99, cur + delta));
    if (next === cur) return;
    if (side === 'red') setRedScore(next); else setBlueScore(next);
    void onLogEvent(bout, {
      event_type: delta > 0 ? 'point' : 'point_removed', side, delta: next - cur,
      note: `${Math.abs(next - cur)} point(s) WT`,
      round_clock_secs: timeRemaining,
      ...snapshot(side === 'red' ? { r: next } : { b: next }),
    });
    void onUpdate(bout.id, side === 'red' ? { red_score: next } : { blue_score: next }, true);
  };

  const addGamJeom = async (side: 'red' | 'blue', note: string, specialLateConduct = false): Promise<boolean> => {
    if (scoringBlocked) return false;
    const cur = side === 'red' ? redGamJeom : blueGamJeom;
    const next = Math.min(99, cur + 1);
    if (next === cur) return false;
    const isSpecialLate = specialLateConduct && isKyorugiLastTenSeconds(timeRemaining);
    const awardedPoints = gamJeomAwardPoints(kyorugiRules, isSpecialLate, isSpecialLate);
    const eventNote = isSpecialLate
      ? `${note} — ${awardedPoints} points à l’adversaire`
      : note;
    setSavingWarning(true);
    const field = side === 'red' ? 'red_gam_jeom' : 'blue_gam_jeom';
    const updated = await onUpdate(bout.id, { [field]: next }, true);
    if (!updated) {
      setSavingWarning(false);
      return false;
    }
    const logged = await onLogEvent(bout, {
      event_type: isSpecialLate ? 'gam_jeom_late_special' : 'gam_jeom',
      side,
      delta: next - cur,
      note: eventNote,
      round_clock_secs: timeRemaining,
      ...snapshot(side === 'red' ? { rg: next } : { bg: next }),
    });
    if (!logged) {
      const rolledBack = await onUpdate(bout.id, { [field]: cur }, true);
      if (!rolledBack) {
        setScoreIntegrityError('Le Gam-Jeom n’a pas pu être inscrit dans le journal et son annulation a échoué. Suspendre la saisie et faire vérifier le combat.');
      }
      setSavingWarning(false);
      return false;
    }
    if (side === 'red') setRedGamJeom(next); else setBlueGamJeom(next);
    setSavingWarning(false);
    return true;
  };

  const handleAddWarning = async (side: 'red' | 'blue', type: WarningSeverity, reason: WarningReasonOption) => {
    if (scoringBlocked) return;
    const specialLateGamJeom = type === 'gam-jeom'
      && !!reason.specialLateGamJeom
      && isKyorugiLastTenSeconds(timeRemaining);
    const entry: WarningEntry = {
      side,
      type,
      reason: reason.label,
      timestamp: Date.now(),
      timeRemainingSeconds: timeRemaining,
      specialLateGamJeom,
    };
    if (type === 'gam-jeom') {
      if (await addGamJeom(side, reason.label, specialLateGamJeom)) {
        setWarnings(w => [...w, entry]);
      }
    } else {
      setWarnings(w => [...w, entry]);
      // 2 Kyong-Go = 1 Gam-Jeom
      const kyongGoCount = warnings.filter(w => w.side === side && w.type === 'kyong-go').length + 1;
      if (kyongGoCount % 2 === 0) {
        await addGamJeom(side, `2 Kyong-Go — ${reason.label}`);
      }
    }
  };

  const handleSave = async (status: BoutStatus) => {
    if (scoringBlocked) return;
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const updates: Partial<TournamentBout> = {
        red_score: redScore,
        blue_score: blueScore,
        red_gam_jeom: redGamJeom,
        blue_gam_jeom: blueGamJeom,
        winner: winner === 'none' ? 'none' : winner,
        bout_status: status,
        notes: notes || null,
        time_remaining_secs: timeRemaining,
      };
      if (status === 'in_progress' && !bout.started_at) updates.started_at = nowIso;
      if (status === 'completed') updates.ended_at = nowIso;
      await onUpdate(bout.id, updates);
      await onLogEvent(bout, {
        event_type: status === 'completed' ? 'result_confirmed' : bout.bout_status === 'pending' ? 'bout_started' : 'bout_saved',
        side: status === 'completed' && (winner === 'red' || winner === 'blue') ? winner : null,
        ...snapshot(),
        round_clock_secs: timeRemaining,
        note: status === 'completed' ? (notes || null) : null,
      });
    } finally {
      setSaving(false);
      setShowConfirm(false);
    }
  };

  const handleConfirm = async () => {
    if (scoringBlocked) return;
    await handleSave('completed');
    onClose();
  };

  const redKyongGo = warnings.filter(w => w.side === 'red' && w.type === 'kyong-go').length;
  const blueKyongGo = warnings.filter(w => w.side === 'blue' && w.type === 'kyong-go').length;

  return (
    <div className="fixed inset-0 z-40 bg-slate-950 flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-3 bg-slate-900 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-3">
          <div className={`w-2.5 h-2.5 rounded-full ${
            bout.bout_status === 'in_progress' ? 'bg-amber-400 animate-pulse' :
            bout.bout_status === 'completed' ? 'bg-emerald-400' : 'bg-slate-500'
          }`} />
          <div>
            <p className="text-white font-black text-sm leading-tight">
              {bout.category_name || 'Match'}{bout.round_name ? ` · ${bout.round_name}` : ''}
            </p>
            <p className="text-slate-400 text-xs">{bout.tatami_name || `Tatami ${bout.tatami_number}`}</p>
          </div>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS_COLORS[bout.bout_status]}`}>
            {STATUS_LABELS[bout.bout_status]}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {bout.bout_status === 'pending' && (
            <button
              onClick={() => handleSave('in_progress')}
              disabled={saving || scoringBlocked}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-white text-xs font-bold rounded-xl transition-colors"
            >
              <Play size={11} /> Démarrer
            </button>
          )}
          {bout.bout_status === 'in_progress' && (
            <button
              onClick={() => handleSave('in_progress')}
              disabled={saving || scoringBlocked}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold rounded-xl transition-colors"
            >
              {saving ? <Loader2 size={11} className="animate-spin" /> : <Save size={11} />} Sauvegarder
            </button>
          )}
          <button onClick={onClose} className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 transition-colors">
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 py-5 space-y-4">
          {ruleProfileError && (
            <div role="alert" className="rounded-xl border border-amber-700/60 bg-amber-950/50 p-3 text-xs text-amber-200" data-testid="warning-kyorugi-rule-profile">
              Profil WT non chargé ({ruleProfileError}). Les valeurs WT actuellement programmées sont utilisées; vérifiez la migration et la compétition avant de reprendre le score.
            </div>
          )}
          {eventsLoading && (
            <div role="status" className="rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs text-slate-300">
              Chargement du journal officiel du combat. La saisie est temporairement suspendue.
            </div>
          )}
          {eventsError && (
            <div role="alert" className="rounded-xl border border-red-700 bg-red-950/50 p-3 text-xs text-red-200">
              {eventsError} Le score reste en lecture seule tant que le journal n’est pas vérifiable.
              <button
                type="button"
                onClick={() => onRetryAudit(bout.id)}
                className="ml-2 rounded-lg border border-red-700 px-2 py-1 font-bold hover:bg-red-900/60"
              >
                Réessayer
              </button>
            </div>
          )}
          {scoreIntegrityError && (
            <div role="alert" className="rounded-xl border border-red-700 bg-red-950/50 p-3 text-xs font-semibold text-red-200">
              {scoreIntegrityError}
            </div>
          )}
          {isKyorugiLastTenSeconds(timeRemaining) && (
            <div role="status" className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-3 text-xs text-amber-200">
              Dernières 10 secondes : franchissement de la ligne, chute ou fuite/évitement = un Gam-Jeom et {kyorugiRules.penalties.lastTenSecondsSpecialGamJeomPoints} points pour l’adversaire.
            </div>
          )}

          {/* Score columns + timer */}
          <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-start">
            <ScoreColumn
              side="red"
              athleteName={bout.red_athlete_name || ''}
              club={bout.red_club || ''}
              score={redScore}
              gamJeom={redGamJeom}
              timeRemaining={timeRemaining}
              effectiveScore={redEffective}
              penaltyPointsAwarded={redGamJeomAward}
              lateSpecialGamJeomCount={scoresReliable ? Math.min(blueGamJeom, blueSpecialGamJeomCount) : null}
              isWinner={winner === 'red'}
              isLocked={scoringBlocked}
              onScoreAdd={points => changePoints('red', points)}
              onScoreSub={points => changePoints('red', -points)}
              onAddWarning={(type, reason) => handleAddWarning('red', type, reason)}
              scoringValues={scoringValues}
            />

            {/* Center column */}
            <div className="flex flex-col items-center gap-4 pt-2">
              <RoundTimer
                boutStatus={bout.bout_status}
                initialSecs={timeRemaining}
                onTick={setTimeRemaining}
              />
              <div className="text-slate-600 font-black text-xl">VS</div>
              {/* Score comparison */}
              <div className="bg-slate-800/60 border border-slate-700 rounded-2xl px-4 py-3 text-center w-full">
                <div className="flex items-center justify-center gap-3">
                  <span className="text-2xl font-black text-red-400">{redEffective ?? '—'}</span>
                  <span className="text-slate-600 font-bold">—</span>
                  <span className="text-2xl font-black text-blue-400">{blueEffective ?? '—'}</span>
                </div>
                <p className="text-[10px] text-slate-500 mt-1">Scores effectifs</p>
              </div>
            </div>

            <ScoreColumn
              side="blue"
              athleteName={bout.blue_athlete_name || ''}
              club={bout.blue_club || ''}
              score={blueScore}
              gamJeom={blueGamJeom}
              timeRemaining={timeRemaining}
              effectiveScore={blueEffective}
              penaltyPointsAwarded={blueGamJeomAward}
              lateSpecialGamJeomCount={scoresReliable ? Math.min(redGamJeom, redSpecialGamJeomCount) : null}
              isWinner={winner === 'blue'}
              isLocked={scoringBlocked}
              onScoreAdd={points => changePoints('blue', points)}
              onScoreSub={points => changePoints('blue', -points)}
              onAddWarning={(type, reason) => handleAddWarning('blue', type, reason)}
              scoringValues={scoringValues}
            />
          </div>

          {/* Warning log */}
          {warnings.length > 0 && (
            <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Flag size={13} className="text-amber-400" />
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Journal des avertissements</p>
                <span className="ml-auto text-xs text-slate-600">{warnings.length}</span>
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {warnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${w.side === 'red' ? 'bg-red-500' : 'bg-blue-500'}`} />
                    <span className={`font-bold ${w.type === 'gam-jeom' ? 'text-red-400' : 'text-amber-400'}`}>
                      {w.type === 'gam-jeom' ? 'Gam-Jeom' : 'Kyong-Go'}
                    </span>
                    <span className="text-slate-400">{w.reason}</span>
                    {w.specialLateGamJeom && (
                      <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 font-bold text-amber-300">
                        +{kyorugiRules.penalties.lastTenSecondsSpecialGamJeomPoints} pts · {String(Math.floor(w.timeRemainingSeconds / 60)).padStart(2, '0')}:{String(w.timeRemainingSeconds % 60).padStart(2, '0')}
                      </span>
                    )}
                    <span className="ml-auto text-slate-600 text-[10px]">
                      {w.side === 'red' ? 'Rouge' : 'Bleu'}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-4 mt-3 pt-3 border-t border-slate-800 text-xs text-slate-500">
                <span>Rouge: <strong className="text-amber-400">{redKyongGo} KG</strong> · <strong className="text-red-400">{redGamJeom} GJ</strong></span>
                <span>Bleu: <strong className="text-amber-400">{blueKyongGo} KG</strong> · <strong className="text-blue-400">{blueGamJeom} GJ</strong></span>
              </div>
            </div>
          )}

          {/* Journal des actions */}
          <BoutJournalTimeline events={events} />

          {/* Winner designation */}
          {!scoringBlocked && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Crown size={13} className="text-slate-400" />
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Désigner le vainqueur</p>
                {suggestedWinner !== 'none' && winner === 'none' && (
                  <span className="text-[10px] text-amber-400 bg-amber-950/40 border border-amber-800 px-2 py-0.5 rounded-full">
                    Suggestion: {suggestedWinner === 'red' ? bout.red_athlete_name : bout.blue_athlete_name}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => setWinner(winner === 'red' ? 'none' : 'red')}
                  disabled={scoringBlocked}
                  className={`flex items-center gap-2 px-3 py-3 rounded-xl border-2 transition-all font-bold text-sm ${
                    winner === 'red' ? 'border-red-500 bg-red-950/40 text-red-300' : 'border-slate-700 bg-slate-800/40 text-slate-400 hover:border-red-700'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-red-500 shrink-0" />
                  <span className="truncate text-xs">{bout.red_athlete_name || 'Rouge'}</span>
                  {winner === 'red' && <Crown size={12} className="text-red-400 ml-auto shrink-0" />}
                </button>
                <button
                  onClick={() => setWinner(winner === 'draw' ? 'none' : 'draw')}
                  disabled={scoringBlocked}
                  className={`flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl border-2 transition-all font-bold text-xs ${
                    winner === 'draw' ? 'border-slate-400 bg-slate-700 text-white' : 'border-slate-700 bg-slate-800/40 text-slate-500 hover:border-slate-500'
                  }`}
                >
                  <Star size={12} /> Nul
                </button>
                <button
                  onClick={() => setWinner(winner === 'blue' ? 'none' : 'blue')}
                  disabled={scoringBlocked}
                  className={`flex items-center gap-2 px-3 py-3 rounded-xl border-2 transition-all font-bold text-sm ${
                    winner === 'blue' ? 'border-blue-500 bg-blue-950/40 text-blue-300' : 'border-slate-700 bg-slate-800/40 text-slate-400 hover:border-blue-700'
                  }`}
                >
                  {winner === 'blue' && <Crown size={12} className="text-blue-400 shrink-0" />}
                  <span className="truncate text-xs flex-1 text-right">{bout.blue_athlete_name || 'Bleu'}</span>
                  <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
                </button>
              </div>
            </div>
          )}

          {/* Notes */}
          {!isLocked && (
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              disabled={scoringBlocked}
              placeholder="Notes arbitre (DSQ, RSC, abandon, blessure, décision des juges…)"
              rows={2}
              className="w-full text-sm border border-slate-700 rounded-xl px-4 py-3 bg-slate-900 text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          )}

          {/* Completed result */}
          {isLocked && (
            <div className="bg-emerald-950/30 border border-emerald-700/60 rounded-2xl px-5 py-4 flex items-center gap-3">
              <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              <div>
                <p className="text-emerald-300 font-bold text-sm">Résultat validé</p>
                <p className="text-slate-400 text-xs">
                  Vainqueur: <strong className="text-white">
                    {bout.winner === 'red' ? bout.red_athlete_name :
                     bout.winner === 'blue' ? bout.blue_athlete_name :
                     bout.winner === 'draw' ? 'Nul' : '—'}
                  </strong>
                  {bout.notes && ` · ${bout.notes}`}
                </p>
              </div>
            </div>
          )}

          {/* Validate CTA */}
          {!isLocked && (
            <button
              onClick={() => setShowConfirm(true)}
              disabled={winner === 'none' || saving || scoringBlocked}
              className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-base transition-all active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/30"
            >
              <CheckCircle2 size={18} /> Valider le résultat du match
            </button>
          )}
        </div>
      </div>

      {/* Confirm overlay */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
            <div className="p-5 text-center space-y-4">
              <Trophy size={28} className={winner === 'red' ? 'text-red-400 mx-auto' : winner === 'blue' ? 'text-blue-400 mx-auto' : 'text-slate-400 mx-auto'} />
              <h3 className="text-lg font-black text-white">Confirmer le résultat</h3>
              <div className={`text-xl font-black ${winner === 'red' ? 'text-red-400' : winner === 'blue' ? 'text-blue-400' : 'text-slate-300'}`}>
                {winner === 'red' ? `🏆 ${bout.red_athlete_name}` :
                 winner === 'blue' ? `🏆 ${bout.blue_athlete_name}` :
                 '🤝 Match nul'}
              </div>
              <div className="bg-slate-800 rounded-xl p-3 flex items-center justify-around text-sm">
                <div className="text-center">
                  <p className="text-xs text-slate-400 truncate max-w-[80px]">{bout.red_athlete_name}</p>
                  <p className="text-2xl font-black text-red-400">{redEffective ?? '—'}</p>
                </div>
                <span className="text-slate-600 font-bold">vs</span>
                <div className="text-center">
                  <p className="text-xs text-slate-400 truncate max-w-[80px]">{bout.blue_athlete_name}</p>
                  <p className="text-2xl font-black text-blue-400">{blueEffective ?? '—'}</p>
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowConfirm(false)}
                  disabled={saving}
                  className="flex-1 py-3 rounded-xl border border-slate-600 text-slate-300 font-semibold hover:bg-slate-800 transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={saving || scoringBlocked}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black transition-colors flex items-center justify-center gap-2"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  Valider
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Bout Queue Item ──────────────────────────────────────────────────────────

function BoutQueueItem({
  bout, isActive, onClick, specialGamJeom, rules, scoreAuditReady,
}: {
  bout: TournamentBout;
  isActive: boolean;
  onClick: () => void;
  specialGamJeom: { red: number; blue: number };
  rules: KyorugiRuleSet;
  scoreAuditReady: boolean;
}) {
  const redEff = effectiveKyorugiScore(
    bout.red_score,
    totalGamJeomAwardPoints(rules, bout.blue_gam_jeom, specialGamJeom.blue),
  );
  const blueEff = effectiveKyorugiScore(
    bout.blue_score,
    totalGamJeomAwardPoints(rules, bout.red_gam_jeom, specialGamJeom.red),
  );

  const dotColors: Record<BoutStatus, string> = {
    pending: 'bg-slate-500',
    in_progress: 'bg-amber-400 animate-pulse',
    paused: 'bg-blue-400',
    completed: 'bg-emerald-500',
    cancelled: 'bg-red-500',
  };

  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-3 py-3 rounded-xl border transition-all ${
        isActive ? 'border-primary-500 bg-primary-950/30' :
        bout.bout_status === 'in_progress' ? 'border-amber-700/50 bg-amber-950/20 hover:border-amber-600' :
        bout.bout_status === 'completed'? 'border-emerald-800/40 bg-emerald-950/10 hover:border-emerald-700' : 'border-slate-700 bg-slate-800/30 hover:border-slate-600'
      }`}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotColors[bout.bout_status]}`} />
        <span className="text-xs text-slate-400 truncate flex-1">
          {bout.category_name || '—'}{bout.round_name ? ` · ${bout.round_name}` : ''}
        </span>
        <span className="text-[10px] text-slate-600 shrink-0">T{bout.tatami_number}</span>
        {isActive && <ChevronRight size={11} className="text-primary-400 shrink-0" />}
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
            <span className="text-xs text-slate-200 font-semibold truncate">{bout.red_athlete_name || '—'}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
            <span className="text-xs text-slate-200 font-semibold truncate">{bout.blue_athlete_name || '—'}</span>
          </div>
        </div>
        {bout.bout_status !== 'pending' && scoreAuditReady && (
          <div className="text-right shrink-0">
            <span className="text-sm font-black text-red-400">{redEff}</span>
            <span className="text-slate-600 mx-1">–</span>
            <span className="text-sm font-black text-blue-400">{blueEff}</span>
          </div>
        )}
        {bout.bout_status !== 'pending' && !scoreAuditReady && (
          <span className="text-[10px] text-red-300">Journal indisponible</span>
        )}
        {bout.bout_status === 'completed' && bout.winner !== 'none' && (
          <Trophy size={11} className="text-amber-400 shrink-0" />
        )}
      </div>
    </button>
  );
}

// ─── New Bout Modal ───────────────────────────────────────────────────────────

function NewBoutModal({
  competitionId, onClose, onCreated, addToast,
}: {
  competitionId: string | null;
  onClose: () => void;
  onCreated: () => void;
  addToast: (t: { type?: 'success' | 'error' | 'warning' | 'info'; message: string }) => void;
}) {
  const supabase = createClient();
  const [form, setForm] = useState<NewBoutForm>({
    red_athlete_name: '', red_club: '',
    blue_athlete_name: '', blue_club: '',
    category_name: '', round_name: '',
    tatami_number: '1', tatami_name: 'Tatami 1',
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof NewBoutForm, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleCreate = async () => {
    if (!form.red_athlete_name.trim() || !form.blue_athlete_name.trim()) {
      addToast({ type: 'error', message: 'Les noms des deux athlètes sont requis' });
      return;
    }
    setSaving(true);
    const [redAthleteId, blueAthleteId] = await Promise.all([
      findAthleteIdByName(supabase, form.red_athlete_name),
      findAthleteIdByName(supabase, form.blue_athlete_name),
    ]);
    const { error } = await supabase.from('referee_bouts').insert({
      competition_id: competitionId || null,
      bout_type: 'kyorugi',
      bout_status: 'pending',
      red_athlete_name: form.red_athlete_name.trim(),
      red_athlete_id: redAthleteId,
      red_club: form.red_club.trim() || null,
      blue_athlete_name: form.blue_athlete_name.trim(),
      blue_athlete_id: blueAthleteId,
      blue_club: form.blue_club.trim() || null,
      category_name: form.category_name.trim() || null,
      round_name: form.round_name.trim() || null,
      tatami_number: parseInt(form.tatami_number) || 1,
      tatami_name: form.tatami_name.trim() || null,
      red_score: 0, blue_score: 0,
      red_gam_jeom: 0, blue_gam_jeom: 0,
      winner: 'none',
      duration_secs: 0,
      time_remaining_secs: ROUND_DURATION,
      is_running: false,
    });
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Match créé' });
    onCreated();
    onClose();
  };

  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-slate-600 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 bg-slate-800';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-800 sticky top-0 bg-slate-900 z-10">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Swords size={15} className="text-primary-400" /> Nouveau match
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"><X size={15} /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="bg-red-950/20 border border-red-900/40 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-red-500" /><p className="text-sm font-bold text-red-400">Athlète Rouge</p></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-semibold text-slate-400 mb-1">Nom *</label><input className={inputCls} placeholder="Nom complet" value={form.red_athlete_name} onChange={e => set('red_athlete_name', e.target.value)} /></div>
              <div><label className="block text-xs font-semibold text-slate-400 mb-1">Club</label><input className={inputCls} placeholder="Club" value={form.red_club} onChange={e => set('red_club', e.target.value)} /></div>
            </div>
          </div>
          <div className="bg-blue-950/20 border border-blue-900/40 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-blue-500" /><p className="text-sm font-bold text-blue-400">Athlète Bleu</p></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-semibold text-slate-400 mb-1">Nom *</label><input className={inputCls} placeholder="Nom complet" value={form.blue_athlete_name} onChange={e => set('blue_athlete_name', e.target.value)} /></div>
              <div><label className="block text-xs font-semibold text-slate-400 mb-1">Club</label><input className={inputCls} placeholder="Club" value={form.blue_club} onChange={e => set('blue_club', e.target.value)} /></div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-semibold text-slate-400 mb-1">Catégorie</label>
              <select className={inputCls} value={form.category_name} onChange={e => set('category_name', e.target.value)}>
                <option value="">— Sélectionner —</option>
                {CATEGORY_OPTIONS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div><label className="block text-xs font-semibold text-slate-400 mb-1">Round</label>
              <select className={inputCls} value={form.round_name} onChange={e => set('round_name', e.target.value)}>
                <option value="">— Sélectionner —</option>
                {ROUND_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div><label className="block text-xs font-semibold text-slate-400 mb-1">N° Tatami</label>
              <input type="number" min="1" max="20" className={inputCls} value={form.tatami_number} onChange={e => set('tatami_number', e.target.value)} />
            </div>
            <div><label className="block text-xs font-semibold text-slate-400 mb-1">Nom Tatami</label>
              <input className={inputCls} placeholder="ex: Ring A" value={form.tatami_name} onChange={e => set('tatami_name', e.target.value)} />
            </div>
          </div>
        </div>
        <div className="flex gap-3 p-5 pt-0 sticky bottom-0 bg-slate-900 border-t border-slate-800">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-700 text-sm font-semibold text-slate-400 hover:bg-slate-800">Annuler</button>
          <button onClick={handleCreate} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center gap-2">
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Créer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function RefereeTournamentScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { addToast, toasts, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [bouts, setBouts] = useState<TournamentBout[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [showNewModal, setShowNewModal] = useState(false);
  const [filterStatus, setFilterStatus] = useState<BoutStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeBoutId, setActiveBoutId] = useState<string | null>(null);
  const [events, setEvents] = useState<BoutEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventAuditError, setEventAuditError] = useState<string | null>(null);
  const [specialGamJeomByBout, setSpecialGamJeomByBout] = useState<Record<string, { red: number; blue: number }>>({});
  const { kyorugiRules: listKyorugiRules } = useCompetitionRuleSnapshot(selectedCompId || null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const stats = {
    total: bouts.length,
    pending: bouts.filter(b => b.bout_status === 'pending').length,
    inProgress: bouts.filter(b => b.bout_status === 'in_progress').length,
    completed: bouts.filter(b => b.bout_status === 'completed').length,
  };

  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, status')
      .order('date_start', { ascending: false })
      .limit(20);
    if (data && data.length > 0) {
      setCompetitions(data);
      setSelectedCompId(data[0].id);
    }
  }, [supabase]);

  const loadBouts = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from('referee_bouts')
      .select('*')
      .eq('bout_type', 'kyorugi')
      .order('created_at', { ascending: false });
    if (selectedCompId) query = query.eq('competition_id', selectedCompId);
    const { data, error } = await query;
    if (error) {
      setLoading(false);
      addToast({ type: 'error', message: error.message });
      return;
    }
    const rows = (data || []) as TournamentBout[];
    const counts: Record<string, { red: number; blue: number }> = {};
    const boutIds = rows.map(bout => bout.id);
    if (boutIds.length > 0) {
      const { data: lateEvents, error: lateEventsError } = await supabase
        .from('bout_events')
        .select('bout_id, side')
        .eq('event_type', 'gam_jeom_late_special')
        .in('bout_id', boutIds);
      if (lateEventsError) {
        setEventAuditError(`Impossible de vérifier les Gam-Jeom tardifs (${lateEventsError.message}).`);
        setSpecialGamJeomByBout({});
      } else {
        for (const event of (lateEvents || []) as { bout_id: string | null; side: string | null }[]) {
          if (!event.bout_id || (event.side !== 'red' && event.side !== 'blue')) continue;
          const count = counts[event.bout_id] ?? { red: 0, blue: 0 };
          count[event.side] += 1;
          counts[event.bout_id] = count;
        }
        setEventAuditError(null);
        setSpecialGamJeomByBout(counts);
      }
    } else {
      setEventAuditError(null);
      setSpecialGamJeomByBout({});
    }
    setBouts(rows);
    setLoading(false);
  }, [supabase, selectedCompId, addToast]);

  const setupRealtime = useCallback(() => {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    const channel = supabase
      .channel('referee-tournament-scoring')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bouts' }, () => loadBouts())
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'bout_events',
        filter: 'event_type=eq.gam_jeom_late_special',
      }, () => loadBouts())
      .subscribe(status => setIsOnline(status === 'SUBSCRIBED'));
    channelRef.current = channel;
  }, [supabase, loadBouts]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);
  useEffect(() => {
    loadBouts();
    setupRealtime();
    return () => { if (channelRef.current) supabase.removeChannel(channelRef.current); };
  }, [loadBouts, setupRealtime]);

  const handleUpdate = useCallback(async (id: string, updates: Partial<TournamentBout>, silent?: boolean): Promise<boolean> => {
    const { error } = await supabase
      .from('referee_bouts')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) { addToast({ type: 'error', message: error.message }); return false; }
    if (!silent) addToast({ type: 'success', message: 'Match mis à jour' });
    await loadBouts();
    return true;
  }, [supabase, addToast, loadBouts]);

  const refreshEvents = useCallback(async (boutId: string) => {
    setEventsLoading(true);
    setEventsError(null);
    try {
      setEvents(await loadBoutEvents(supabase, { boutId }));
    } catch (error) {
      setEvents([]);
      setEventsError(error instanceof Error ? error.message : 'Erreur de lecture du journal.');
    } finally {
      setEventsLoading(false);
    }
  }, [supabase]);

  const handleLogEvent = useCallback(async (bout: TournamentBout, ev: BoutEventInput): Promise<boolean> => {
    const errMsg = await insertBoutEvent(
      supabase,
      {
        boutId: bout.id,
        competitionId: bout.competition_id,
        redAthleteId: bout.red_athlete_id,
        redAthleteName: bout.red_athlete_name,
        blueAthleteId: bout.blue_athlete_id,
        blueAthleteName: bout.blue_athlete_name,
      },
      ev,
      { id: user?.id ?? null, name: (user as { email?: string } | null)?.email ?? null },
    );
    if (errMsg) { addToast({ type: 'error', message: errMsg }); return false; }
    await refreshEvents(bout.id);
    if (ev.event_type === 'gam_jeom_late_special') await loadBouts();
    return true;
  }, [supabase, user, addToast, refreshEvents, loadBouts]);

  const retryAudit = useCallback((boutId: string) => {
    void Promise.all([refreshEvents(boutId), loadBouts()]);
  }, [refreshEvents, loadBouts]);

  useEffect(() => {
    if (!activeBoutId) {
      setEvents([]);
      setEventsError(null);
      setEventsLoading(false);
      return;
    }
    refreshEvents(activeBoutId);
    const ch = supabase.channel(`bout-events-${activeBoutId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bout_events', filter: `bout_id=eq.${activeBoutId}` }, () => refreshEvents(activeBoutId))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [activeBoutId, supabase, refreshEvents]);

  const filteredBouts = bouts.filter(b => {
    const statusOk = filterStatus === 'all' || b.bout_status === filterStatus;
    const q = searchQuery.toLowerCase();
    const searchOk = !q ||
      (b.red_athlete_name || '').toLowerCase().includes(q) ||
      (b.blue_athlete_name || '').toLowerCase().includes(q) ||
      (b.red_club || '').toLowerCase().includes(q) ||
      (b.blue_club || '').toLowerCase().includes(q) ||
      (b.category_name || '').toLowerCase().includes(q) ||
      (b.round_name || '').toLowerCase().includes(q);
    return statusOk && searchOk;
  });

  const activeBout = activeBoutId ? bouts.find(b => b.id === activeBoutId) : null;
  const toggleActiveBout = (boutId: string) => {
    const nextId = activeBoutId === boutId ? null : boutId;
    setEventsError(null);
    setEventsLoading(!!nextId);
    setActiveBoutId(nextId);
  };

  if (guardLoading || !isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-950">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      {eventAuditError && (
        <div role="alert" className="mx-auto mt-3 max-w-6xl rounded-xl border border-red-700 bg-red-950/50 p-3 text-xs text-red-200">
          {eventAuditError} Les scores concernés sont masqués et la saisie est suspendue.
        </div>
      )}

      {showNewModal && (
        <NewBoutModal
          competitionId={selectedCompId || null}
          onClose={() => setShowNewModal(false)}
          onCreated={loadBouts}
          addToast={addToast}
        />
      )}

      {activeBout && (
        <ActiveBoutWorkstation
          bout={activeBout}
          onUpdate={handleUpdate}
          onClose={() => setActiveBoutId(null)}
          onLogEvent={handleLogEvent}
          onRetryAudit={retryAudit}
          events={events}
          eventsLoading={eventsLoading}
          eventsError={eventsError || eventAuditError}
        />
      )}

      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl bg-primary-900/60 border border-primary-700/50 flex items-center justify-center">
                <Shield size={18} className="text-primary-400" />
              </div>
              <h1 className="text-2xl font-black text-white">Arbitrage — Scores Tournoi</h1>
              <span className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                isOnline
                  ? 'bg-emerald-900/40 text-emerald-400 border-emerald-700' :'bg-red-900/40 text-red-400 border-red-700'
              }`}>
                {isOnline ? <Wifi size={10} /> : <WifiOff size={10} />}
                {isOnline ? 'Temps réel' : 'Hors ligne'}
              </span>
            </div>
            <p className="text-sm text-slate-500 ml-11.5">Interface arbitre — saisie points, avertissements & résultats en direct</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadBouts}
              className="p-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-400 transition-colors"
              title="Actualiser"
            >
              <RefreshCw size={15} />
            </button>
            <button
              onClick={() => setShowNewModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-colors shadow-sm"
            >
              <Plus size={15} /> Nouveau match
            </button>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Total', value: stats.total, cls: 'border-slate-700 bg-slate-800/40 text-slate-300', icon: <ListOrdered size={13} /> },
            { label: 'En attente', value: stats.pending, cls: 'border-slate-700 bg-slate-800/40 text-slate-400', icon: <Clock size={13} /> },
            { label: 'En cours', value: stats.inProgress, cls: 'border-amber-700/50 bg-amber-950/30 text-amber-400', icon: <Zap size={13} /> },
            { label: 'Terminés', value: stats.completed, cls: 'border-emerald-700/50 bg-emerald-950/30 text-emerald-400', icon: <Trophy size={13} /> },
          ].map(s => (
            <div key={s.label} className={`rounded-2xl p-3 border ${s.cls} flex flex-col items-center gap-1`}>
              {s.icon}
              <p className="text-2xl font-black">{s.value}</p>
              <p className="text-[10px] font-semibold opacity-80 uppercase tracking-wide">{s.label}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-[280px_1fr] gap-5">
          {/* Left sidebar */}
          <div className="space-y-4">
            {/* Competition selector */}
            {competitions.length > 0 && (
              <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2">Compétition</label>
                <select
                  value={selectedCompId}
                  onChange={e => setSelectedCompId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-700 text-sm text-slate-200 bg-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">— Tous les matchs —</option>
                  {competitions.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.city ? ` · ${c.city}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Search + filter */}
            <div className="space-y-2">
              <div className="relative">
                <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  placeholder="Rechercher athlète, club…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-700 text-xs bg-slate-800 text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div className="flex gap-1 flex-wrap">
                {(['all', 'pending', 'in_progress', 'completed'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setFilterStatus(s)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                      filterStatus === s ? 'bg-primary-600 text-white' : 'bg-slate-800 border border-slate-700 text-slate-400 hover:bg-slate-700'
                    }`}
                  >
                    {s === 'all' ? 'Tous' : s === 'pending' ? 'Attente' : s === 'in_progress' ? 'En cours' : 'Terminés'}
                  </button>
                ))}
              </div>
            </div>

            {/* Bout queue */}
            <div className="bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-2">
                <ListOrdered size={13} className="text-slate-400" />
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">File des matchs</span>
                <span className="ml-auto text-[10px] text-slate-600">{filteredBouts.length}</span>
              </div>
              <div className="p-2 space-y-1.5 max-h-[calc(100vh-440px)] overflow-y-auto">
                {loading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 size={18} className="animate-spin text-primary-500" />
                  </div>
                ) : filteredBouts.length === 0 ? (
                  <div className="text-center py-8">
                    <Swords size={24} className="text-slate-700 mx-auto mb-2" />
                    <p className="text-slate-500 text-xs">Aucun match</p>
                    <button
                      onClick={() => setShowNewModal(true)}
                      className="mt-3 text-xs text-primary-400 hover:text-primary-300 font-semibold flex items-center gap-1 mx-auto"
                    >
                      <Plus size={11} /> Créer un match
                    </button>
                  </div>
                ) : (
                  filteredBouts.map(b => (
                    <BoutQueueItem
                      key={b.id}
                      bout={b}
                      isActive={activeBoutId === b.id}
                      onClick={() => toggleActiveBout(b.id)}
                      specialGamJeom={specialGamJeomByBout[b.id] ?? { red: 0, blue: 0 }}
                      rules={listKyorugiRules}
                      scoreAuditReady={!eventAuditError}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right: workstation prompt */}
          <div className="bg-slate-900 border border-slate-700 rounded-2xl flex flex-col items-center justify-center min-h-[500px] p-8 text-center">
            {activeBoutId && !activeBout ? (
              <Loader2 size={28} className="animate-spin text-primary-500" />
            ) : (
              <>
                <div className="w-20 h-20 rounded-3xl bg-slate-800 border border-slate-700 flex items-center justify-center mb-5">
                  <Shield size={34} className="text-slate-600" />
                </div>
                <h2 className="text-xl font-black text-white mb-2">Poste Arbitre</h2>
                <p className="text-slate-500 text-sm max-w-xs mb-6">
                  Sélectionnez un match dans la file pour ouvrir le poste de travail plein écran.
                </p>
                <div className="grid grid-cols-2 gap-3 w-full max-w-sm text-left">
                  {[
                    { icon: <Timer size={15} className="text-emerald-400" />, label: 'Chrono du round', desc: 'Démarrer, pause, reset' },
                    { icon: <Swords size={15} className="text-red-400" />, label: 'Points en direct', desc: '+1 / -1 par athlète' },
                    { icon: <Flag size={15} className="text-amber-400" />, label: 'Avertissements', desc: 'Kyong-Go & Gam-Jeom' },
                    { icon: <CheckCircle2 size={15} className="text-primary-400" />, label: 'Résultat final', desc: 'Vainqueur & validation' },
                  ].map(f => (
                    <div key={f.label} className="bg-slate-800/60 border border-slate-700 rounded-xl p-3">
                      <div className="mb-1.5">{f.icon}</div>
                      <p className="text-xs font-bold text-slate-300">{f.label}</p>
                      <p className="text-[10px] text-slate-600 mt-0.5">{f.desc}</p>
                    </div>
                  ))}
                </div>
                {stats.inProgress > 0 && (
                  <div className="mt-5 flex items-center gap-2 text-xs text-amber-400 bg-amber-950/30 border border-amber-800/50 px-3 py-2 rounded-xl">
                    <Zap size={11} className="animate-pulse" />
                    {stats.inProgress} match{stats.inProgress > 1 ? 's' : ''} en cours — sélectionnez-en un
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
