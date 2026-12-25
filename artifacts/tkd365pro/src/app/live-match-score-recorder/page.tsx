'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Swords, Trophy, Play, CheckCircle2, Clock, X, Loader2, Wifi, WifiOff, RefreshCw, Plus, Minus, Crown, Save, Search, Zap, RotateCcw, Pause, Timer, ChevronRight, Shield, ListOrdered,  } from 'lucide-react';
import { effectiveKyorugiScore } from '@/lib/competitionRuleProfiles';
import { useCompetitionRuleSnapshot } from '@/hooks/useCompetitionRuleSnapshot';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type WinnerSide = 'red' | 'blue' | '';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city?: string | null;
  status: string;
}

interface LiveMatch {
  id: string;
  competition_id: string | null;
  red_athlete_name: string;
  red_athlete_id?: string | null;
  red_club: string;
  blue_athlete_name: string;
  blue_athlete_id?: string | null;
  blue_club: string;
  category_name: string | null;
  round_name: string | null;
  tatami_number: number;
  tatami_name: string | null;
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  bout_status: MatchStatus;
  winner: WinnerSide | 'draw' | 'none';
  notes: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  created_at: string;
  updated_at: string;
}

type BoutEventType =
  | 'point' | 'point_removed' | 'gam_jeom' | 'gam_jeom_removed' |'bout_started' | 'bout_saved' | 'result_confirmed' | 'bout_reopened';

interface BoutEvent {
  id: string;
  bout_id: string;
  event_type: BoutEventType;
  side: 'red' | 'blue' | null;
  athlete_id: string | null;
  athlete_name: string | null;
  delta: number;
  red_score: number;
  blue_score: number;
  red_gam_jeom: number;
  blue_gam_jeom: number;
  note: string | null;
  recorded_by_name: string | null;
  occurred_at: string;
}

const EVENT_LABELS: Record<BoutEventType, string> = {
  point: 'Point marqué',
  point_removed: 'Point retiré',
  gam_jeom: 'Gam-Jeom (pénalité)',
  gam_jeom_removed: 'Gam-Jeom retiré',
  bout_started: 'Match démarré',
  bout_saved: 'Match sauvegardé',
  result_confirmed: 'Résultat validé',
  bout_reopened: 'Match rouvert',
};

interface NewMatchForm {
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

const ROUND_OPTIONS = ['Préliminaires', 'Quarts de finale', 'Demi-finales', 'Finale', 'Petite finale', 'Round 1', 'Round 2', 'Round 3'];
const CATEGORY_OPTIONS = ['Poids léger', 'Poids moyen', 'Poids lourd', 'Toutes catégories', '-45kg', '-49kg', '-53kg', '-57kg', '-62kg', '-67kg', '-73kg', '-80kg', '+80kg'];
const DEFAULT_ROUND_SECS = 120;

// ─── Round Timer ──────────────────────────────────────────────────────────────

function RoundTimer({ matchStatus }: { matchStatus: MatchStatus }) {
  const [seconds, setSeconds] = useState(DEFAULT_ROUND_SECS);
  const [running, setRunning] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isLocked = matchStatus === 'completed' || matchStatus === 'cancelled';

  useEffect(() => {
    if (running && seconds > 0) {
      intervalRef.current = setInterval(() => setSeconds(s => s - 1), 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (seconds === 0) setRunning(false);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [running, seconds]);

  const toggle = () => { if (!isLocked) setRunning(r => !r); };
  const reset = () => { setRunning(false); setSeconds(DEFAULT_ROUND_SECS); };

  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const pct = (seconds / DEFAULT_ROUND_SECS) * 100;
  const urgent = seconds <= 30 && seconds > 0;
  const expired = seconds === 0;

  return (
    <div className={`flex flex-col items-center gap-3 px-6 py-4 rounded-2xl border-2 transition-all ${
      expired ? 'border-red-400 bg-red-950/30' : urgent ?'border-amber-400 bg-amber-950/20': running ?'border-emerald-500 bg-emerald-950/20': 'border-slate-600 bg-slate-800/50'
    }`}>
      {/* Progress arc */}
      <div className="relative w-28 h-28">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
          <circle
            cx="50" cy="50" r="44" fill="none"
            stroke={expired ? '#ef4444' : urgent ? '#f59e0b' : running ? '#10b981' : '#64748b'}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * 44}`}
            strokeDashoffset={`${2 * Math.PI * 44 * (1 - pct / 100)}`}
            style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.3s' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-3xl font-black tabular-nums leading-none ${
            expired ? 'text-red-400' : urgent ? 'text-amber-400' : 'text-white'
          }`}>
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </span>
          {expired && <span className="text-xs text-red-400 font-bold mt-0.5 animate-pulse">TEMPS!</span>}
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={reset}
          disabled={isLocked}
          className="p-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors disabled:opacity-40"
          title="Réinitialiser"
        >
          <RotateCcw size={14} />
        </button>
        <button
          onClick={toggle}
          disabled={isLocked || expired}
          className={`flex items-center gap-1.5 px-5 py-2 rounded-xl font-bold text-sm transition-all disabled:opacity-40 ${
            running
              ? 'bg-amber-500 hover:bg-amber-400 text-white' :'bg-emerald-500 hover:bg-emerald-400 text-white'
          }`}
        >
          {running ? <><Pause size={14} /> Pause</> : <><Play size={14} /> {seconds < DEFAULT_ROUND_SECS ? 'Reprendre' : 'Démarrer'}</>}
        </button>
      </div>
      <p className="text-xs text-slate-500 font-medium">Chrono du round</p>
    </div>
  );
}

// ─── Big Score Button ─────────────────────────────────────────────────────────

function BigScoreButton({
  value, onAdd, onSub, disabled, side, scoreValues,
}: {
  value: number; onAdd: (points: number) => void; onSub: () => void;
  disabled?: boolean; side: 'red' | 'blue';
  scoreValues: number[];
}) {
  const isRed = side === 'red';
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="grid grid-cols-5 gap-1.5 w-full">
        {scoreValues.map(points => (
          <button
            key={points}
            type="button"
            onClick={() => onAdd(points)}
            disabled={disabled}
            className={`rounded-xl py-3 text-sm font-black transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
              isRed ? 'bg-red-600 hover:bg-red-500 text-white' : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
            data-testid={`button-live-score-${side}-${points}`}
          >
            +{points}
          </button>
        ))}
      </div>
      <div className={`text-7xl font-black tabular-nums leading-none ${isRed ? 'text-red-400' : 'text-blue-400'}`}>
        {value}
      </div>
      <button
        onClick={onSub}
        disabled={disabled || value <= 0}
        className="w-full py-3 rounded-2xl bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Minus size={20} className="mx-auto" />
      </button>
    </div>
  );
}

// ─── Opponent Summary Card ────────────────────────────────────────────────────

function OpponentSummary({
  name, club, score, gamJeom, effectiveScore, side, isWinner,
}: {
  name: string; club: string; score: number; gamJeom: number;
  effectiveScore: number; side: 'red' | 'blue'; isWinner: boolean;
}) {
  const isRed = side === 'red';
  return (
    <div className={`rounded-2xl border-2 p-4 transition-all ${
      isWinner
        ? isRed ? 'border-red-400 bg-red-950/40' : 'border-blue-400 bg-blue-950/40' :'border-slate-700 bg-slate-800/60'
    }`}>
      <div className={`flex items-center gap-2 mb-3 ${isRed ? '' : 'flex-row-reverse'}`}>
        <div className={`w-4 h-4 rounded-full shrink-0 ${isRed ? 'bg-red-500' : 'bg-blue-500'}`} />
        <div className={`flex-1 min-w-0 ${isRed ? '' : 'text-right'}`}>
          <p className="text-white font-bold text-sm truncate">{name}</p>
          <p className="text-slate-400 text-xs truncate">{club || '—'}</p>
        </div>
        {isWinner && <Crown size={16} className={isRed ? 'text-red-400' : 'text-blue-400'} />}
      </div>
      <div className={`grid grid-cols-3 gap-2 text-center`}>
        <div className="bg-slate-900/60 rounded-xl py-2">
          <p className={`text-2xl font-black ${isRed ? 'text-red-400' : 'text-blue-400'}`}>{effectiveScore}</p>
          <p className="text-xs text-slate-500">Score eff.</p>
        </div>
        <div className="bg-slate-900/60 rounded-xl py-2">
          <p className="text-2xl font-black text-slate-300">{score}</p>
          <p className="text-xs text-slate-500">Points</p>
        </div>
        <div className="bg-slate-900/60 rounded-xl py-2">
          <p className="text-2xl font-black text-amber-400">{gamJeom}</p>
          <p className="text-xs text-slate-500">Gam-Jeom</p>
        </div>
      </div>
    </div>
  );
}

// ─── Result Confirmation Overlay ──────────────────────────────────────────────

function ResultConfirmOverlay({
  match, redScore, blueScore, redGamJeom, blueGamJeom,
  redEffective, blueEffective, winner, onConfirm, onCancel, saving,
}: {
  match: LiveMatch;
  redScore: number; blueScore: number;
  redGamJeom: number; blueGamJeom: number;
  redEffective: number; blueEffective: number;
  winner: WinnerSide;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  saving: boolean;
}) {
  const winnerName = winner === 'red' ? match.red_athlete_name : winner === 'blue' ? match.blue_athlete_name : '—';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <h3 className="text-lg font-black text-white flex items-center gap-2">
          <CheckCircle2 size={20} className="text-emerald-400" /> Confirmer le résultat
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <OpponentSummary
            name={match.red_athlete_name} club={match.red_club}
            score={redScore} gamJeom={redGamJeom} effectiveScore={redEffective}
            side="red" isWinner={winner === 'red'}
          />
          <OpponentSummary
            name={match.blue_athlete_name} club={match.blue_club}
            score={blueScore} gamJeom={blueGamJeom} effectiveScore={blueEffective}
            side="blue" isWinner={winner === 'blue'}
          />
        </div>
        <p className="text-sm text-slate-300">
          Vainqueur : <strong className="text-white">{winnerName}</strong>
        </p>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl border border-slate-700 text-sm font-semibold text-slate-400 hover:bg-slate-800"
          >
            Annuler
          </button>
          <button
            onClick={() => { void onConfirm(); }}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Valider
          </button>
        </div>
      </div>
    </div>
  );
}

function BoutEventTimeline({ events }: { events: BoutEvent[] }) {
  const fmt = (iso: string) => {
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} UTC`;
  };
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-2">
        <ListOrdered size={14} className="text-slate-400" />
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wide">Journal des actions</span>
        <span className="ml-auto text-xs text-slate-600">{events.length}</span>
      </div>
      <div className="max-h-64 overflow-y-auto divide-y divide-slate-800">
        {events.length === 0 ? (
          <p className="text-center text-xs text-slate-600 py-6">Aucune action enregistrée</p>
        ) : (
          [...events].reverse().map(ev => (
            <div key={ev.id} className="px-4 py-2.5 flex items-start gap-3">
              <span className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                ev.side === 'red' ? 'bg-red-500' : ev.side === 'blue' ? 'bg-blue-500' : 'bg-slate-500'
              }`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-200">
                  {EVENT_LABELS[ev.event_type] || ev.event_type}
                  {ev.athlete_name ? ` · ${ev.athlete_name}` : ''}
                </p>
                <p className="text-xs text-slate-500">
                  {ev.red_score + 0}–{ev.blue_score} pts · GJ {ev.red_gam_jeom}–{ev.blue_gam_jeom}
                  {ev.recorded_by_name ? ` · par ${ev.recorded_by_name}` : ''}
                </p>
              </div>
              <span className="text-xs text-slate-500 tabular-nums shrink-0">{fmt(ev.occurred_at)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ─── Active Match Workstation ─────────────────────────────────────────────────

function ActiveMatchWorkstation({
  match, onUpdate, onClose, onLogEvent, events,
}: {
  match: LiveMatch;
  onUpdate: (id: string, updates: Partial<LiveMatch>, silent?: boolean) => Promise<void>;
  onClose: () => void;
  onLogEvent: (match: LiveMatch, ev: {
    event_type: BoutEventType; side?: 'red' | 'blue' | null; delta?: number;
    red_score: number; blue_score: number; red_gam_jeom: number; blue_gam_jeom: number; note?: string | null;
  }) => Promise<void>;
  events: BoutEvent[];
}) {
  const [redScore, setRedScore] = useState(match.red_score);
  const [blueScore, setBlueScore] = useState(match.blue_score);
  const [redGamJeom, setRedGamJeom] = useState(match.red_gam_jeom);
  const [blueGamJeom, setBlueGamJeom] = useState(match.blue_gam_jeom);
  const [winner, setWinner] = useState<WinnerSide>(
    match.winner === 'red' ? 'red' : match.winner === 'blue' ? 'blue' : ''
  );
  const [notes, setNotes] = useState(match.notes || '');
  const [saving, setSaving] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const { snapshot: ruleSnapshot, kyorugiRules, error: ruleProfileError } = useCompetitionRuleSnapshot(match.competition_id);

  const isLocked = match.bout_status === 'completed' || match.bout_status === 'cancelled';

  const redEffective = effectiveKyorugiScore(redScore, blueGamJeom * kyorugiRules.penalties.standardGamJeomPoints);
  const blueEffective = effectiveKyorugiScore(blueScore, redGamJeom * kyorugiRules.penalties.standardGamJeomPoints);
  const scoreValues = [
    kyorugiRules.points.punch,
    kyorugiRules.points.bodyKick,
    kyorugiRules.points.headKick,
    kyorugiRules.points.turningBodyKick,
    kyorugiRules.points.turningHeadKick,
  ];

  // Auto-suggest winner based on effective score
  const suggestedWinner: WinnerSide = redEffective > blueEffective ? 'red' : blueEffective > redEffective ? 'blue' : '';

  const snapshot = (over: Partial<{ r: number; b: number; rg: number; bg: number }> = {}) => ({
    red_score: over.r ?? redScore,
    blue_score: over.b ?? blueScore,
    red_gam_jeom: over.rg ?? redGamJeom,
    blue_gam_jeom: over.bg ?? blueGamJeom,
  });

  const changePoints = (side: 'red' | 'blue', delta: number) => {
    if (isLocked) return;
    const cur = side === 'red' ? redScore : blueScore;
    const next = Math.max(0, Math.min(99, cur + delta));
    if (next === cur) return;
    if (side === 'red') setRedScore(next); else setBlueScore(next);
    void onLogEvent(match, {
      event_type: delta > 0 ? 'point' : 'point_removed', side, delta: next - cur,
      ...snapshot(side === 'red' ? { r: next } : { b: next }),
    });
    void onUpdate(match.id, side === 'red' ? { red_score: next } : { blue_score: next }, true);
  };

  const changeGamJeom = (side: 'red' | 'blue', delta: 1 | -1) => {
    if (isLocked) return;
    const cur = side === 'red' ? redGamJeom : blueGamJeom;
    const next = Math.max(0, Math.min(99, cur + delta));
    if (next === cur) return;
    if (side === 'red') setRedGamJeom(next); else setBlueGamJeom(next);
    void onLogEvent(match, {
      event_type: delta > 0 ? 'gam_jeom' : 'gam_jeom_removed', side, delta: next - cur,
      ...snapshot(side === 'red' ? { rg: next } : { bg: next }),
    });
    void onUpdate(match.id, side === 'red' ? { red_gam_jeom: next } : { blue_gam_jeom: next }, true);
  };

  const handleSave = async (status: MatchStatus) => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const updates: Partial<LiveMatch> = {
        red_score: redScore, blue_score: blueScore,
        red_gam_jeom: redGamJeom, blue_gam_jeom: blueGamJeom,
        winner: winner || 'none', bout_status: status,
        notes: notes || null,
      };
      if (status === 'in_progress' && !match.started_at) updates.started_at = nowIso;
      if (status === 'completed') updates.ended_at = nowIso;
      await onUpdate(match.id, updates);
      await onLogEvent(match, {
        event_type: status === 'completed' ? 'result_confirmed' : match.bout_status === 'pending' ? 'bout_started' : 'bout_saved',
        side: status === 'completed' && winner ? winner : null,
        ...snapshot(),
        note: status === 'completed' ? (notes || null) : null,
      });
    } finally {
      setSaving(false);
      setShowConfirm(false);
    }
  };

  const handleConfirmResult = async () => {
    await handleSave('completed');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-950 flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-3 bg-slate-900 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-3">
          <Shield size={18} className="text-primary-400" />
          <div>
            <p className="text-white font-bold text-sm leading-tight">
              {match.category_name || 'Match'}{match.round_name ? ` · ${match.round_name}` : ''}
            </p>
            <p className="text-slate-400 text-xs">{match.tatami_name || `Tatami ${match.tatami_number}`}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {match.bout_status === 'pending' && (
            <button
              onClick={() => handleSave('in_progress')}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-white text-xs font-bold rounded-xl transition-colors"
            >
              <Play size={12} /> Démarrer
            </button>
          )}
          {match.bout_status === 'in_progress' && (
            <button
              onClick={() => handleSave('in_progress')}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold rounded-xl transition-colors"
            >
              {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Sauvegarder
            </button>
          )}
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Main workstation */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
          <p className={`rounded-lg px-3 py-2 text-xs ${ruleProfileError ? 'bg-amber-950/60 text-amber-200' : 'bg-slate-800 text-slate-300'}`} data-testid="status-live-match-rule-profile">
            {ruleProfileError
              ? `Profil WT non chargé : ${ruleProfileError}. Valeurs WT actuelles utilisées.`
              : ruleSnapshot?.discipline === 'Kyorugi'
                ? `Profil ${ruleSnapshot.version} · effet ${ruleSnapshot.effectiveOn}`
                : 'Aucun profil WT versionné associé; valeurs WT actuelles utilisées.'}
          </p>

          {/* Opponent summaries */}
          <div className="grid grid-cols-2 gap-4">
            <OpponentSummary
              name={match.red_athlete_name} club={match.red_club}
              score={redScore} gamJeom={redGamJeom} effectiveScore={redEffective}
              side="red" isWinner={winner === 'red'}
            />
            <OpponentSummary
              name={match.blue_athlete_name} club={match.blue_club}
              score={blueScore} gamJeom={blueGamJeom} effectiveScore={blueEffective}
              side="blue" isWinner={winner === 'blue'}
            />
          </div>

          {/* Score controls + timer */}
          <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-start">
            {/* Red score */}
            <div className="space-y-3">
              <p className="text-center text-xs font-bold text-red-400 uppercase tracking-widest">Rouge — Points</p>
                 <BigScoreButton
                value={redScore}
                 onAdd={points => changePoints('red', points)}
                onSub={() => changePoints('red', -1)}
                 disabled={isLocked} side="red" scoreValues={scoreValues}
              />
              <div className="mt-2">
                <p className="text-center text-xs font-bold text-amber-400 uppercase tracking-widest mb-2">Gam-Jeom</p>
                <div className="flex items-center justify-center gap-3">
                  <button
                    onClick={() => changeGamJeom('red', -1)}
                    disabled={isLocked || redGamJeom <= 0}
                    className="w-10 h-10 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 flex items-center justify-center transition-colors disabled:opacity-30"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="text-3xl font-black text-amber-400 w-10 text-center">{redGamJeom}</span>
                  <button
                    onClick={() => changeGamJeom('red', 1)}
                    disabled={isLocked}
                    className="w-10 h-10 rounded-xl bg-amber-600 hover:bg-amber-500 text-white flex items-center justify-center transition-colors disabled:opacity-30"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            </div>

            {/* Center: timer + vs */}
            <div className="flex flex-col items-center gap-4 pt-6">
              <RoundTimer matchStatus={match.bout_status} />
              <div className="text-slate-600 font-black text-2xl">VS</div>
            </div>

            {/* Blue score */}
            <div className="space-y-3">
              <p className="text-center text-xs font-bold text-blue-400 uppercase tracking-widest">Bleu — Points</p>
                 <BigScoreButton
                value={blueScore}
                 onAdd={points => changePoints('blue', points)}
                onSub={() => changePoints('blue', -1)}
                 disabled={isLocked} side="blue" scoreValues={scoreValues}
              />
              <div className="mt-2">
                <p className="text-center text-xs font-bold text-amber-400 uppercase tracking-widest mb-2">Gam-Jeom</p>
                <div className="flex items-center justify-center gap-3">
                  <button
                    onClick={() => changeGamJeom('blue', -1)}
                    disabled={isLocked || blueGamJeom <= 0}
                    className="w-10 h-10 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 flex items-center justify-center transition-colors disabled:opacity-30"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="text-3xl font-black text-amber-400 w-10 text-center">{blueGamJeom}</span>
                  <button
                    onClick={() => changeGamJeom('blue', 1)}
                    disabled={isLocked}
                    className="w-10 h-10 rounded-xl bg-amber-600 hover:bg-amber-500 text-white flex items-center justify-center transition-colors disabled:opacity-30"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Winner designation */}
          {!isLocked && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 mb-1">
                <Crown size={14} className="text-slate-400" />
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Désigner le vainqueur</p>
                {suggestedWinner && !winner && (
                  <span className="text-xs text-amber-400 bg-amber-950/40 border border-amber-800 px-2 py-0.5 rounded-full">
                    Suggestion: {suggestedWinner === 'red' ? match.red_athlete_name : match.blue_athlete_name}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setWinner(winner === 'red' ? '' : 'red')}
                  className={`flex items-center gap-3 px-4 py-3.5 rounded-2xl border-2 transition-all font-bold ${
                    winner === 'red' ?'border-red-500 bg-red-950/50 text-red-300' :'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-red-700'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-red-500 shrink-0" />
                  <span className="truncate text-sm">{match.red_athlete_name}</span>
                  {winner === 'red' && <Crown size={14} className="text-red-400 ml-auto shrink-0" />}
                </button>
                <button
                  onClick={() => setWinner(winner === 'blue' ? '' : 'blue')}
                  className={`flex items-center gap-3 px-4 py-3.5 rounded-2xl border-2 transition-all font-bold ${
                    winner === 'blue' ?'border-blue-500 bg-blue-950/50 text-blue-300' :'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-blue-700'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-blue-500 shrink-0" />
                  <span className="truncate text-sm">{match.blue_athlete_name}</span>
                  {winner === 'blue' && <Crown size={14} className="text-blue-400 ml-auto shrink-0" />}
                </button>
              </div>
            </div>
          )}

          {/* Notes */}
          {!isLocked && (
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Notes (DSQ, RSC, abandon, blessure…)"
              rows={2}
              className="w-full text-sm border border-slate-700 rounded-2xl px-4 py-3 bg-slate-900 text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          )}

          {/* Completed result */}
          {isLocked && (
            <div className="bg-emerald-950/40 border border-emerald-700 rounded-2xl px-5 py-4 flex items-center gap-3">
              <CheckCircle2 size={20} className="text-emerald-400 shrink-0" />
              <div>
                <p className="text-emerald-300 font-bold text-sm">Résultat validé</p>
                <p className="text-slate-400 text-xs">
                  Vainqueur : <strong className="text-white">
                    {match.winner === 'red' ? match.red_athlete_name : match.winner === 'blue' ? match.blue_athlete_name : 'Nul'}
                  </strong>
                  {match.notes && ` · ${match.notes}`}
                </p>
              </div>
              <button
                onClick={() => {
                  void onLogEvent(match, {
                    event_type: 'bout_reopened', ...snapshot(),
                  });
                  void onUpdate(match.id, { bout_status: 'in_progress', winner: 'none', ended_at: null });
                }}
                className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-400 bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors"
              >
                <RotateCcw size={12} /> Rouvrir
              </button>
            </div>
          )}

          {/* Action log with timestamps + athlete tracking */}
          <BoutEventTimeline events={events} />

          {/* Validate result CTA */}
          {!isLocked && (
            <button
              onClick={() => setShowConfirm(true)}
              disabled={!winner || saving}
              className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-base transition-all active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/40"
            >
              <CheckCircle2 size={20} /> Valider le résultat du match
            </button>
          )}
        </div>
      </div>

      {/* Confirmation overlay */}
      {showConfirm && (
        <ResultConfirmOverlay
          match={match}
          redScore={redScore} blueScore={blueScore}
          redGamJeom={redGamJeom} blueGamJeom={blueGamJeom}
          redEffective={redEffective} blueEffective={blueEffective}
          winner={winner}
          onConfirm={handleConfirmResult}
          onCancel={() => setShowConfirm(false)}
          saving={saving}
        />
      )}
    </div>
  );
}

// ─── Match Queue Item ─────────────────────────────────────────────────────────

function MatchQueueItem({
  match, isActive, onClick,
}: {
  match: LiveMatch; isActive: boolean; onClick: () => void;
}) {
  const redEffective = effectiveKyorugiScore(match.red_score, match.blue_gam_jeom);
  const blueEffective = effectiveKyorugiScore(match.blue_score, match.red_gam_jeom);

  const statusDot: Record<MatchStatus, string> = {
    pending: 'bg-slate-500',
    in_progress: 'bg-amber-400 animate-pulse',
    completed: 'bg-emerald-500',
    cancelled: 'bg-red-500',
  };

  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-3 py-3 rounded-xl border transition-all ${
        isActive
          ? 'border-primary-500 bg-primary-950/40'
          : match.bout_status === 'in_progress' ?'border-amber-700/60 bg-amber-950/20 hover:border-amber-600'
          : match.bout_status === 'completed' ?'border-emerald-800/40 bg-emerald-950/10 hover:border-emerald-700' :'border-slate-700 bg-slate-800/40 hover:border-slate-600'
      }`}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <span className={`w-2 h-2 rounded-full shrink-0 ${statusDot[match.bout_status]}`} />
        <span className="text-xs text-slate-400 truncate flex-1">
          {match.category_name || '—'}{match.round_name ? ` · ${match.round_name}` : ''}
        </span>
        {isActive && <ChevronRight size={12} className="text-primary-400 shrink-0" />}
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
            <span className="text-xs text-slate-200 font-semibold truncate">{match.red_athlete_name}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
            <span className="text-xs text-slate-200 font-semibold truncate">{match.blue_athlete_name}</span>
          </div>
        </div>
        {match.bout_status !== 'pending' && (
          <div className="text-right shrink-0">
            <span className="text-sm font-black text-red-400">{redEffective}</span>
            <span className="text-slate-600 mx-1">–</span>
            <span className="text-sm font-black text-blue-400">{blueEffective}</span>
          </div>
        )}
        {match.bout_status === 'completed' && match.winner !== 'none' && (
          <Trophy size={12} className="text-amber-400 shrink-0" />
        )}
      </div>
    </button>
  );
}

// ─── New Match Modal ──────────────────────────────────────────────────────────

function NewMatchModal({
  competitionId, onClose, onCreated, addToast,
}: {
  competitionId: string | null; onClose: () => void;
  onCreated: () => void; addToast: (t: { type?: 'success' | 'error' | 'warning' | 'info'; message: string }) => void;
}) {
  const supabase = createClient();
  const [form, setForm] = useState<NewMatchForm>({
    red_athlete_name: '', red_club: '',
    blue_athlete_name: '', blue_club: '',
    category_name: '', round_name: '',
    tatami_number: '1', tatami_name: 'Tatami 1',
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof NewMatchForm, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleCreate = async () => {
    if (!form.red_athlete_name.trim() || !form.blue_athlete_name.trim()) {
      addToast({ type: 'error', message: 'Les noms des deux athlètes sont requis' });
      return;
    }
    setSaving(true);
    const findAthleteId = async (name: string): Promise<string | null> => {
      const { data } = await supabase.from('athletes').select('id').ilike('name', name.trim()).limit(2);
      return data && data.length === 1 ? (data[0].id as string) : null;
    };
    const [redAthleteId, blueAthleteId] = await Promise.all([
      findAthleteId(form.red_athlete_name),
      findAthleteId(form.blue_athlete_name),
    ]);
    const { error } = await supabase.from('referee_bouts').insert({
      competition_id: competitionId || null,
      bout_type: 'kyorugi', bout_status: 'pending',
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
      winner: 'none', duration_secs: 0,
      time_remaining_secs: 120, is_running: false,
    });
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Match créé avec succès' });
    onCreated();
    onClose();
  };

  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-slate-600 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 bg-slate-800';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-800 sticky top-0 bg-slate-900 z-10">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Swords size={16} className="text-primary-400" /> Nouveau match
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"><X size={16} /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="bg-red-950/30 border border-red-900/50 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-red-500" /><p className="text-sm font-bold text-red-400">Athlète Rouge</p></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-semibold text-slate-400 mb-1">Nom *</label><input className={inputCls} placeholder="Nom complet" value={form.red_athlete_name} onChange={e => set('red_athlete_name', e.target.value)} /></div>
              <div><label className="block text-xs font-semibold text-slate-400 mb-1">Club</label><input className={inputCls} placeholder="Club" value={form.red_club} onChange={e => set('red_club', e.target.value)} /></div>
            </div>
          </div>
          <div className="bg-blue-950/30 border border-blue-900/50 rounded-xl p-4 space-y-3">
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
              <input className={inputCls} placeholder="ex: Tatami A" value={form.tatami_name} onChange={e => set('tatami_name', e.target.value)} />
            </div>
          </div>
        </div>
        <div className="flex gap-3 p-5 pt-0 sticky bottom-0 bg-slate-900 border-t border-slate-800">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-700 text-sm font-semibold text-slate-400 hover:bg-slate-800">Annuler</button>
          <button onClick={handleCreate} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center gap-2">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Créer le match
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function LiveMatchScoreRecorderPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { addToast, toasts, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [showNewModal, setShowNewModal] = useState(false);
  const [filterStatus, setFilterStatus] = useState<MatchStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [stats, setStats] = useState({ total: 0, pending: 0, inProgress: 0, completed: 0 });
  const [events, setEvents] = useState<BoutEvent[]>([]);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase.from('competitions').select('id, name, date_start, city, status')
      .in('status', ['en cours', 'à venir'])
      .order('date_start', { ascending: false }).limit(20);
    if (data && data.length > 0) {
      setCompetitions(data); setSelectedCompId(data[0].id);
    } else {
      const { data: all } = await supabase.from('competitions').select('id, name, date_start, city, status')
        .order('date_start', { ascending: false }).limit(10);
      if (all) { setCompetitions(all); if (all.length > 0) setSelectedCompId(all[0].id); }
    }
  }, [supabase]);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    let query = supabase.from('referee_bouts').select('*').eq('bout_type', 'kyorugi').order('created_at', { ascending: false });
    if (selectedCompId) query = query.eq('competition_id', selectedCompId);
    const { data, error } = await query;
    setLoading(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    const rows = (data || []) as LiveMatch[];
    setMatches(rows);
    setStats({
      total: rows.length,
      pending: rows.filter(m => m.bout_status === 'pending').length,
      inProgress: rows.filter(m => m.bout_status === 'in_progress').length,
      completed: rows.filter(m => m.bout_status === 'completed').length,
    });
  }, [supabase, selectedCompId, addToast]);

  const setupRealtime = useCallback(() => {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    const channel = supabase.channel('live-match-recorder')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bouts' }, () => loadMatches())
      .subscribe(status => setIsOnline(status === 'SUBSCRIBED'));
    channelRef.current = channel;
  }, [supabase, loadMatches]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);
  useEffect(() => {
    loadMatches(); setupRealtime();
    return () => { if (channelRef.current) supabase.removeChannel(channelRef.current); };
  }, [loadMatches, setupRealtime]);

  const handleUpdate = useCallback(async (id: string, updates: Partial<LiveMatch>, silent?: boolean) => {
    const { error } = await supabase.from('referee_bouts').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    if (!silent) addToast({ type: 'success', message: 'Match mis à jour' });
    await loadMatches();
  }, [supabase, addToast, loadMatches]);

  const loadEvents = useCallback(async (boutId: string) => {
    const { data } = await supabase.from('bout_events').select('*').eq('bout_id', boutId).order('occurred_at', { ascending: true });
    setEvents((data || []) as BoutEvent[]);
  }, [supabase]);

  const handleLogEvent = useCallback(async (
    match: LiveMatch,
    ev: {
      event_type: BoutEventType; side?: 'red' | 'blue' | null; delta?: number;
      red_score: number; blue_score: number; red_gam_jeom: number; blue_gam_jeom: number; note?: string | null;
    },
  ) => {
    const side = ev.side ?? null;
    const { error } = await supabase.from('bout_events').insert({
      bout_id: match.id,
      competition_id: match.competition_id,
      event_type: ev.event_type,
      side,
      athlete_id: side === 'red' ? match.red_athlete_id ?? null : side === 'blue' ? match.blue_athlete_id ?? null : null,
      athlete_name: side === 'red' ? match.red_athlete_name : side === 'blue' ? match.blue_athlete_name : null,
      delta: ev.delta ?? 0,
      red_score: ev.red_score, blue_score: ev.blue_score,
      red_gam_jeom: ev.red_gam_jeom, blue_gam_jeom: ev.blue_gam_jeom,
      note: ev.note ?? null,
      recorded_by: user?.id ?? null,
      recorded_by_name: (user as { email?: string } | null)?.email ?? null,
      occurred_at: new Date().toISOString(),
    });
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    await loadEvents(match.id);
  }, [supabase, user, addToast, loadEvents]);

  useEffect(() => {
    if (!activeMatchId) { setEvents([]); return; }
    loadEvents(activeMatchId);
    const ch = supabase.channel(`bout-events-${activeMatchId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bout_events', filter: `bout_id=eq.${activeMatchId}` }, () => loadEvents(activeMatchId))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [activeMatchId, supabase, loadEvents]);

  const handleDelete = useCallback(async (id: string) => {
    if (!confirm('Supprimer ce match ?')) return;
    const { error } = await supabase.from('referee_bouts').delete().eq('id', id);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Match supprimé' });
    if (activeMatchId === id) setActiveMatchId(null);
    await loadMatches();
  }, [supabase, addToast, loadMatches, activeMatchId]);

  const filteredMatches = matches.filter(m => {
    const statusOk = filterStatus === 'all' || m.bout_status === filterStatus;
    const searchOk = !searchQuery ||
      m.red_athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.blue_athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.red_club || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.blue_club || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.category_name || '').toLowerCase().includes(searchQuery.toLowerCase());
    return statusOk && searchOk;
  });

  const activeMatch = activeMatchId ? matches.find(m => m.id === activeMatchId) : null;

  return (
    <div className="min-h-screen bg-slate-950">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {showNewModal && (
        <NewMatchModal
          competitionId={selectedCompId || null}
          onClose={() => setShowNewModal(false)}
          onCreated={loadMatches}
          addToast={addToast}
        />
      )}

      {activeMatch && (
        <ActiveMatchWorkstation
          match={activeMatch}
          onUpdate={handleUpdate}
          onClose={() => setActiveMatchId(null)}
          onLogEvent={handleLogEvent}
          events={events}
        />
      )}

      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Shield size={22} className="text-primary-400" />
              <h1 className="text-2xl font-black text-white">Poste Arbitre</h1>
              <span className={`flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                isOnline ? 'bg-emerald-900/60 text-emerald-400 border border-emerald-800' : 'bg-red-900/60 text-red-400 border border-red-800'
              }`}>
                {isOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
                {isOnline ? 'Temps réel' : 'Hors ligne'}
              </span>
            </div>
            <p className="text-sm text-slate-500">Station de travail dédiée — saisie des scores, chrono et validation des résultats</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={loadMatches} className="p-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-400 transition-colors" title="Actualiser">
              <RefreshCw size={16} />
            </button>
            <button onClick={() => setShowNewModal(true)} className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-colors shadow-sm">
              <Plus size={16} /> Nouveau match
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Total', value: stats.total, color: 'bg-slate-800 text-slate-300 border-slate-700', icon: <ListOrdered size={14} /> },
            { label: 'En attente', value: stats.pending, color: 'bg-slate-800 text-slate-400 border-slate-700', icon: <Clock size={14} /> },
            { label: 'En cours', value: stats.inProgress, color: 'bg-amber-950/60 text-amber-400 border-amber-800', icon: <Zap size={14} /> },
            { label: 'Terminés', value: stats.completed, color: 'bg-emerald-950/60 text-emerald-400 border-emerald-800', icon: <Trophy size={14} /> },
          ].map(s => (
            <div key={s.label} className={`rounded-2xl p-3 border ${s.color} flex flex-col items-center gap-1`}>
              {s.icon}
              <p className="text-2xl font-black">{s.value}</p>
              <p className="text-xs font-semibold opacity-80">{s.label}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-[280px_1fr] gap-5">
          {/* Left sidebar: queue */}
          <div className="space-y-4">
            {/* Competition selector */}
            {competitions.length > 0 && (
              <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Compétition</label>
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
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  placeholder="Rechercher…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-700 text-sm bg-slate-800 text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div className="flex gap-1 flex-wrap">
                {(['all', 'pending', 'in_progress', 'completed'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setFilterStatus(s)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      filterStatus === s ? 'bg-primary-600 text-white' : 'bg-slate-800 border border-slate-700 text-slate-400 hover:bg-slate-700'
                    }`}
                  >
                    {s === 'all' ? 'Tous' : s === 'pending' ? 'Attente' : s === 'in_progress' ? 'En cours' : 'Terminés'}
                  </button>
                ))}
              </div>
            </div>

            {/* Match queue */}
            <div className="bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-2">
                <ListOrdered size={14} className="text-slate-400" />
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wide">File des matchs</span>
                <span className="ml-auto text-xs text-slate-600">{filteredMatches.length}</span>
              </div>
              <div className="p-2 space-y-1.5 max-h-[calc(100vh-420px)] overflow-y-auto">
                {loading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 size={20} className="animate-spin text-primary-500" />
                  </div>
                ) : filteredMatches.length === 0 ? (
                  <div className="text-center py-8">
                    <Swords size={28} className="text-slate-700 mx-auto mb-2" />
                    <p className="text-slate-500 text-xs">Aucun match</p>
                    <button onClick={() => setShowNewModal(true)} className="mt-3 text-xs text-primary-400 hover:text-primary-300 font-semibold flex items-center gap-1 mx-auto">
                      <Plus size={12} /> Créer un match
                    </button>
                  </div>
                ) : (
                  filteredMatches.map(m => (
                    <MatchQueueItem
                      key={m.id}
                      match={m}
                      isActive={activeMatchId === m.id}
                      onClick={() => setActiveMatchId(activeMatchId === m.id ? null : m.id)}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right: workstation prompt */}
          <div className="bg-slate-900 border border-slate-700 rounded-2xl flex flex-col items-center justify-center min-h-[500px] p-8 text-center">
            {activeMatchId && !activeMatch ? (
              <Loader2 size={32} className="animate-spin text-primary-500" />
            ) : (
              <>
                <div className="w-20 h-20 rounded-3xl bg-slate-800 border border-slate-700 flex items-center justify-center mb-5">
                  <Shield size={36} className="text-slate-600" />
                </div>
                <h2 className="text-xl font-black text-white mb-2">Station Arbitre</h2>
                <p className="text-slate-500 text-sm max-w-xs mb-6">
                  Sélectionnez un match dans la file pour ouvrir le poste de travail plein écran avec chrono, scores et validation.
                </p>
                <div className="grid grid-cols-3 gap-3 w-full max-w-sm text-left">
                  {[
                    { icon: <Timer size={16} className="text-emerald-400" />, label: 'Chrono du round', desc: 'Démarrer / pause / reset' },
                    { icon: <Swords size={16} className="text-red-400" />, label: 'Scores en direct', desc: 'Points + Gam-Jeom' },
                    { icon: <CheckCircle2 size={16} className="text-amber-400" />, label: 'Validation', desc: 'Confirmation instantanée' },
                  ].map(f => (
                    <div key={f.label} className="bg-slate-800/60 border border-slate-700 rounded-xl p-3">
                      <div className="mb-2">{f.icon}</div>
                      <p className="text-xs font-bold text-slate-300">{f.label}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{f.desc}</p>
                    </div>
                  ))}
                </div>
                {stats.inProgress > 0 && (
                  <div className="mt-5 flex items-center gap-2 text-xs text-amber-400 bg-amber-950/30 border border-amber-800/50 px-3 py-2 rounded-xl">
                    <Zap size={12} className="animate-pulse" />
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
