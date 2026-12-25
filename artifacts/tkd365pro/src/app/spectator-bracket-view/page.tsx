'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import { getStandardFooterText } from '@/lib/footerBranding';
import { Swords, Star, Zap, Trophy, RefreshCw, Radio, Clock, CheckCircle2, MapPin, Calendar, Activity, Eye, ChevronDown, Play, Wifi, WifiOff, Filter, Users, Award, Pause, Edit3, UserCheck, Timer, Save, X, Settings, AlertCircle, RotateCcw, Plus, Minus, Shield } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string | null;
  location?: string;
}

interface KyorugiMatch {
  id: string;
  competition_id: string;
  weight_category: string;
  age_category: string;
  gender: string;
  format: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  is_bye: boolean;
  tatami: string;
  time_slot: string | null;
  duration_minutes: number;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
}

interface PoomsaeMatch {
  id: string;
  competition_id: string;
  belt_grade: string;
  age_category: string;
  gender: string;
  registrant_type: string;
  format: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  is_bye: boolean;
  tatami: string;
  time_slot: string | null;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
}

interface CasseMatch {
  id: string;
  competition_id: string;
  belt_grade: string;
  weight_category: string;
  board_difficulty: string;
  age_category: string;
  gender: string;
  format: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  is_bye: boolean;
  tatami: string;
  time_slot: string | null;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
}

interface NormalizedMatch {
  id: string;
  match_number: number;
  round_number: number;
  round_label: string;
  tatami: string;
  time_slot: string | null;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
  is_bye: boolean;
  category_label: string;
}

interface JudgeAssignment {
  matchId: string;
  centerJudge: string;
  sideJudge1: string;
  sideJudge2: string;
}

interface MatchTimer {
  matchId: string;
  elapsed: number; // seconds
  running: boolean;
  startedAt: number | null; // timestamp
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<MatchStatus, { label: string; badge: string; dot: string; icon: React.ReactNode }> = {
  pending:     { label: 'En attente',  badge: 'bg-slate-100 text-slate-600 border-slate-200',     dot: 'bg-slate-400',                    icon: <Clock size={10} /> },
  in_progress: { label: 'En cours',    badge: 'bg-orange-100 text-orange-700 border-orange-200',  dot: 'bg-orange-500 animate-pulse',     icon: <Play size={10} /> },
  completed:   { label: 'Terminé',     badge: 'bg-emerald-100 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500',                icon: <CheckCircle2 size={10} /> },
  cancelled:   { label: 'Annulé',      badge: 'bg-red-100 text-red-500 border-red-200',           dot: 'bg-red-400',                      icon: <span>×</span> },
};

const DISCIPLINE_CONFIG = {
  kyorugi: {
    label: 'Kyorugi',
    icon: <Swords size={16} />,
    color: 'orange',
    gradient: 'from-orange-600 to-red-600',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    badge: 'bg-orange-100 text-orange-700',
    activeBg: 'bg-orange-600',
    description: 'Combat — Matchs par catégorie poids',
  },
  poomsae: {
    label: 'Poomsae',
    icon: <Star size={16} />,
    color: 'blue',
    gradient: 'from-blue-600 to-indigo-600',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    badge: 'bg-blue-100 text-blue-700',
    activeBg: 'bg-blue-600',
    description: 'Formes — Matchs par grade ceinture',
  },
  casse: {
    label: 'Casse',
    icon: <Zap size={16} />,
    color: 'purple',
    gradient: 'from-purple-600 to-pink-600',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    badge: 'bg-purple-100 text-purple-700',
    activeBg: 'bg-purple-600',
    description: 'Casse — Matchs par difficulté',
  },
};

const TATAMI_OPTIONS = ['Tatami 1', 'Tatami 2', 'Tatami 3', 'Tatami 4', 'Tatami 5', 'Tatami 6', 'Tatami A', 'Tatami B', 'Tatami C'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

// ─── Live Ticker ──────────────────────────────────────────────────────────────

function LiveTicker({ liveMatches }: { liveMatches: Array<{ tatami: string; round: string; a1: string; a2: string; s1: string; s2: string; discipline: Discipline }> }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (liveMatches.length <= 1) return;
    const t = setInterval(() => setIdx(i => (i + 1) % liveMatches.length), 4000);
    return () => clearInterval(t);
  }, [liveMatches.length]);

  if (liveMatches.length === 0) return null;
  const m = liveMatches[idx % liveMatches.length];
  const dc = DISCIPLINE_CONFIG[m.discipline];

  return (
    <div className={`bg-gradient-to-r ${dc.gradient} text-white px-4 py-2 flex items-center gap-3 overflow-hidden`}>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
        <span className="text-xs font-bold uppercase tracking-widest">Live</span>
        {liveMatches.length > 1 && <span className="text-xs opacity-60">{(idx % liveMatches.length) + 1}/{liveMatches.length}</span>}
      </div>
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span className="text-xs opacity-80 shrink-0 font-semibold">{dc.label} · {m.tatami} · {m.round}</span>
        <span className="text-sm font-bold truncate">{m.a1 || 'À déterminer'}</span>
        <span className="flex items-center gap-1 shrink-0">
          <span className="font-extrabold text-base text-white/90">{m.s1}</span>
          <span className="text-xs opacity-60">vs</span>
          <span className="font-extrabold text-base text-white/90">{m.s2}</span>
        </span>
        <span className="text-sm font-bold truncate">{m.a2 || 'À déterminer'}</span>
      </div>
    </div>
  );
}

// ─── Judge Assignment Modal ───────────────────────────────────────────────────

function JudgeSchedulingModal({
  match,
  assignment,
  onSave,
  onClose,
}: {
  match: NormalizedMatch;
  assignment: JudgeAssignment;
  onSave: (a: JudgeAssignment) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<JudgeAssignment>({ ...assignment });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    await new Promise(r => setTimeout(r, 400));
    onSave(form);
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-white">
            <UserCheck size={18} />
            <div>
              <p className="text-sm font-bold">Planification des Juges</p>
              <p className="text-xs opacity-75">Match #{match.match_number} · {match.round_label}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Match info */}
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span className="font-semibold">{match.athlete1_name || 'À déterminer'}</span>
              <span className="font-bold text-slate-400">VS</span>
              <span className="font-semibold">{match.athlete2_name || 'À déterminer'}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <MapPin size={10} />
              <span>{match.tatami || 'Tatami non assigné'}</span>
              {match.time_slot && <><Clock size={10} /><span>{match.time_slot}</span></>}
            </div>
          </div>

          {/* Judge fields */}
          {[
            { key: 'centerJudge', label: 'Juge Central', icon: <Shield size={14} className="text-indigo-500" /> },
            { key: 'sideJudge1', label: 'Juge Latéral 1', icon: <UserCheck size={14} className="text-blue-500" /> },
            { key: 'sideJudge2', label: 'Juge Latéral 2', icon: <UserCheck size={14} className="text-blue-500" /> },
          ].map(({ key, label, icon }) => (
            <div key={key}>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
                {icon}
                {label}
              </label>
              <input
                type="text"
                value={form[key as keyof JudgeAssignment]}
                onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                placeholder={`Nom du ${label.toLowerCase()}…`}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-300 transition-all"
              />
            </div>
          ))}
        </div>

        <div className="px-5 pb-5 flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold transition-colors disabled:opacity-60"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Match Timing Controls ────────────────────────────────────────────────────

function MatchTimingControls({
  matchId,
  timer,
  onStart,
  onPause,
  onReset,
  onAdjust,
}: {
  matchId: string;
  timer: MatchTimer;
  onStart: (id: string) => void;
  onPause: (id: string) => void;
  onReset: (id: string) => void;
  onAdjust: (id: string, delta: number) => void;
}) {
  const isRunning = timer.running;
  const elapsed = timer.elapsed;

  return (
    <div className="bg-slate-900 rounded-xl p-3 space-y-2">
      {/* Timer display */}
      <div className="flex items-center justify-center">
        <div className={`font-mono text-2xl font-extrabold tracking-widest ${isRunning ? 'text-orange-400' : elapsed > 0 ? 'text-slate-300' : 'text-slate-500'}`}>
          {formatTimer(elapsed)}
        </div>
        {isRunning && (
          <span className="ml-2 w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onAdjust(matchId, -30)}
          className="flex items-center justify-center w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors"
          title="-30s"
        >
          <Minus size={11} />
        </button>
        {!isRunning ? (
          <button
            onClick={() => onStart(matchId)}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition-colors"
          >
            <Play size={12} />
            Démarrer
          </button>
        ) : (
          <button
            onClick={() => onPause(matchId)}
            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-yellow-500 hover:bg-yellow-600 text-white text-xs font-bold transition-colors"
          >
            <Pause size={12} />
            Pause
          </button>
        )}
        <button
          onClick={() => onReset(matchId)}
          className="flex items-center justify-center w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors"
          title="Réinitialiser"
        >
          <RotateCcw size={11} />
        </button>
        <button
          onClick={() => onAdjust(matchId, 30)}
          className="flex items-center justify-center w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors"
          title="+30s"
        >
          <Plus size={11} />
        </button>
      </div>
    </div>
  );
}

// ─── Match Card ───────────────────────────────────────────────────────────────

function MatchCard({
  match,
  discipline,
  isStaffMode,
  judgeAssignment,
  timer,
  onTatamiChange,
  onTimeSlotChange,
  onStatusChange,
  onOpenJudgeModal,
  onTimerStart,
  onTimerPause,
  onTimerReset,
  onTimerAdjust,
}: {
  match: NormalizedMatch;
  discipline: Discipline;
  isStaffMode: boolean;
  judgeAssignment?: JudgeAssignment;
  timer?: MatchTimer;
  onTatamiChange: (id: string, tatami: string) => void;
  onTimeSlotChange: (id: string, slot: string) => void;
  onStatusChange: (id: string, status: MatchStatus) => void;
  onOpenJudgeModal: (match: NormalizedMatch) => void;
  onTimerStart: (id: string) => void;
  onTimerPause: (id: string) => void;
  onTimerReset: (id: string) => void;
  onTimerAdjust: (id: string, delta: number) => void;
}) {
  const [editingTatami, setEditingTatami] = useState(false);
  const [editingTime, setEditingTime] = useState(false);
  const [tatamiDraft, setTatamiDraft] = useState(match.tatami);
  const [timeDraft, setTimeDraft] = useState(match.time_slot ?? '');
  const [savingTatami, setSavingTatami] = useState(false);
  const [savingTime, setSavingTime] = useState(false);

  const sc = STATUS_CONFIG[match.status] ?? STATUS_CONFIG.pending;
  const isLive = match.status === 'in_progress';
  const isDone = match.status === 'completed';
  const dc = DISCIPLINE_CONFIG[discipline];

  const a1Won = isDone && match.winner_name === match.athlete1_name;
  const a2Won = isDone && match.winner_name === match.athlete2_name;

  const handleSaveTatami = async () => {
    setSavingTatami(true);
    await new Promise(r => setTimeout(r, 300));
    onTatamiChange(match.id, tatamiDraft);
    setEditingTatami(false);
    setSavingTatami(false);
  };

  const handleSaveTime = async () => {
    setSavingTime(true);
    await new Promise(r => setTimeout(r, 300));
    onTimeSlotChange(match.id, timeDraft);
    setEditingTime(false);
    setSavingTime(false);
  };

  return (
    <div className={`bg-white rounded-xl border overflow-hidden transition-all duration-200 ${
      isLive
        ? `border-${dc.color}-300 shadow-md ring-1 ring-${dc.color}-200`
        : isDone
          ? 'border-emerald-200 shadow-sm'
          : 'border-slate-200 shadow-sm'
    }`}>
      {/* Header */}
      <div className={`px-3 py-2 flex items-center justify-between border-b ${
        isLive ? `${dc.bg} border-${dc.color}-100` : isDone ? 'bg-emerald-50 border-emerald-100' : 'bg-slate-50 border-slate-100'
      }`}>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-slate-500">#{match.match_number}</span>
          <span className="text-xs text-slate-500">{match.round_label}</span>

          {/* Tatami — editable in staff mode */}
          {isStaffMode && editingTatami ? (
            <div className="flex items-center gap-1">
              <select
                value={tatamiDraft}
                onChange={e => setTatamiDraft(e.target.value)}
                className="text-xs border border-indigo-300 rounded-lg px-1.5 py-0.5 bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                autoFocus
              >
                <option value="">— Aucun —</option>
                {TATAMI_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <button onClick={handleSaveTatami} disabled={savingTatami} className="text-emerald-600 hover:text-emerald-700">
                {savingTatami ? <RefreshCw size={11} className="animate-spin" /> : <Save size={11} />}
              </button>
              <button onClick={() => { setEditingTatami(false); setTatamiDraft(match.tatami); }} className="text-slate-400 hover:text-slate-600">
                <X size={11} />
              </button>
            </div>
          ) : (
            <span
              className={`flex items-center gap-1 text-xs text-slate-500 ${isStaffMode ? 'cursor-pointer hover:text-indigo-600 group' : ''}`}
              onClick={() => isStaffMode && setEditingTatami(true)}
            >
              <MapPin size={10} />
              {match.tatami || <span className="italic text-slate-300">Tatami</span>}
              {isStaffMode && <Edit3 size={9} className="opacity-0 group-hover:opacity-100 text-indigo-400 transition-opacity" />}
            </span>
          )}

          {/* Time slot — editable in staff mode */}
          {isStaffMode && editingTime ? (
            <div className="flex items-center gap-1">
              <input
                type="time"
                value={timeDraft}
                onChange={e => setTimeDraft(e.target.value)}
                className="text-xs border border-indigo-300 rounded-lg px-1.5 py-0.5 bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                autoFocus
              />
              <button onClick={handleSaveTime} disabled={savingTime} className="text-emerald-600 hover:text-emerald-700">
                {savingTime ? <RefreshCw size={11} className="animate-spin" /> : <Save size={11} />}
              </button>
              <button onClick={() => { setEditingTime(false); setTimeDraft(match.time_slot ?? ''); }} className="text-slate-400 hover:text-slate-600">
                <X size={11} />
              </button>
            </div>
          ) : (
            match.time_slot || isStaffMode ? (
              <span
                className={`flex items-center gap-1 text-xs text-slate-400 ${isStaffMode ? 'cursor-pointer hover:text-indigo-600 group' : ''}`}
                onClick={() => isStaffMode && setEditingTime(true)}
              >
                <Clock size={10} />
                {match.time_slot || <span className="italic text-slate-300">Heure</span>}
                {isStaffMode && <Edit3 size={9} className="opacity-0 group-hover:opacity-100 text-indigo-400 transition-opacity" />}
              </span>
            ) : null
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Status control in staff mode */}
          {isStaffMode ? (
            <select
              value={match.status}
              onChange={e => onStatusChange(match.id, e.target.value as MatchStatus)}
              className={`text-xs px-2 py-0.5 rounded-full border font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-300 cursor-pointer ${sc.badge}`}
            >
              {(Object.keys(STATUS_CONFIG) as MatchStatus[]).map(s => (
                <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
              ))}
            </select>
          ) : (
            <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${sc.badge}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
              {sc.label}
            </span>
          )}
        </div>
      </div>

      {/* Athletes */}
      <div className="p-3 space-y-2">
        {match.is_bye ? (
          <div className="text-center py-2">
            <span className="text-xs text-slate-400 italic">Match exempt (BYE)</span>
          </div>
        ) : (
          <>
            <div className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 ${a1Won ? 'bg-emerald-50' : 'bg-slate-50'}`}>
              <div className="flex items-center gap-2 min-w-0">
                {a1Won && <Trophy size={12} className="text-yellow-500 shrink-0" />}
                <div className="min-w-0">
                  <p className={`text-sm truncate ${a1Won ? 'font-bold text-emerald-700' : 'font-semibold text-slate-700'}`}>
                    {match.athlete1_name || <span className="italic text-slate-400 text-xs font-normal">À déterminer</span>}
                  </p>
                  {match.athlete1_club && <p className="text-xs text-slate-400 truncate">{match.athlete1_club}</p>}
                </div>
              </div>
              {match.score_athlete1 && (
                <span className={`font-extrabold text-lg shrink-0 ${a1Won ? 'text-emerald-600' : 'text-slate-600'}`}>
                  {match.score_athlete1}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 px-2">
              <div className="flex-1 h-px bg-slate-100" />
              <span className="text-xs font-bold text-slate-300">VS</span>
              <div className="flex-1 h-px bg-slate-100" />
            </div>

            <div className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 ${a2Won ? 'bg-emerald-50' : 'bg-slate-50'}`}>
              <div className="flex items-center gap-2 min-w-0">
                {a2Won && <Trophy size={12} className="text-yellow-500 shrink-0" />}
                <div className="min-w-0">
                  <p className={`text-sm truncate ${a2Won ? 'font-bold text-emerald-700' : 'font-semibold text-slate-700'}`}>
                    {match.athlete2_name || <span className="italic text-slate-400 text-xs font-normal">À déterminer</span>}
                  </p>
                  {match.athlete2_club && <p className="text-xs text-slate-400 truncate">{match.athlete2_club}</p>}
                </div>
              </div>
              {match.score_athlete2 && (
                <span className={`font-extrabold text-lg shrink-0 ${a2Won ? 'text-emerald-600' : 'text-slate-600'}`}>
                  {match.score_athlete2}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Staff Controls Panel */}
      {isStaffMode && !match.is_bye && (
        <div className="border-t border-slate-100 p-3 space-y-3 bg-slate-50/60">
          {/* Judge assignment row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserCheck size={13} className="text-indigo-500" />
              <span className="text-xs font-semibold text-slate-600">Juges assignés</span>
            </div>
            <button
              onClick={() => onOpenJudgeModal(match)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-semibold transition-colors"
            >
              <Edit3 size={10} />
              {judgeAssignment?.centerJudge ? 'Modifier' : 'Assigner'}
            </button>
          </div>
          {judgeAssignment?.centerJudge && (
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: 'Central', value: judgeAssignment.centerJudge, color: 'bg-indigo-100 text-indigo-700' },
                { label: 'Latéral 1', value: judgeAssignment.sideJudge1, color: 'bg-blue-100 text-blue-700' },
                { label: 'Latéral 2', value: judgeAssignment.sideJudge2, color: 'bg-blue-100 text-blue-700' },
              ].map(j => (
                <div key={j.label} className={`rounded-lg px-2 py-1.5 ${j.color}`}>
                  <p className="text-xs font-bold leading-tight truncate">{j.value || '—'}</p>
                  <p className="text-xs opacity-70 leading-tight">{j.label}</p>
                </div>
              ))}
            </div>
          )}

          {/* Timer */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Timer size={13} className="text-orange-500" />
              <span className="text-xs font-semibold text-slate-600">Chronomètre du match</span>
            </div>
            {timer && (
              <MatchTimingControls
                matchId={match.id}
                timer={timer}
                onStart={onTimerStart}
                onPause={onTimerPause}
                onReset={onTimerReset}
                onAdjust={onTimerAdjust}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Category Group ───────────────────────────────────────────────────────────

function CategoryGroup({
  title,
  subtitle,
  matches,
  discipline,
  isStaffMode,
  judgeAssignments,
  timers,
  onTatamiChange,
  onTimeSlotChange,
  onStatusChange,
  onOpenJudgeModal,
  onTimerStart,
  onTimerPause,
  onTimerReset,
  onTimerAdjust,
}: {
  title: string;
  subtitle?: string;
  matches: NormalizedMatch[];
  discipline: Discipline;
  isStaffMode: boolean;
  judgeAssignments: Record<string, JudgeAssignment>;
  timers: Record<string, MatchTimer>;
  onTatamiChange: (id: string, tatami: string) => void;
  onTimeSlotChange: (id: string, slot: string) => void;
  onStatusChange: (id: string, status: MatchStatus) => void;
  onOpenJudgeModal: (match: NormalizedMatch) => void;
  onTimerStart: (id: string) => void;
  onTimerPause: (id: string) => void;
  onTimerReset: (id: string) => void;
  onTimerAdjust: (id: string, delta: number) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const dc = DISCIPLINE_CONFIG[discipline];
  const liveCount = matches.filter(m => m.status === 'in_progress').length;
  const doneCount = matches.filter(m => m.status === 'completed').length;
  const pendingCount = matches.filter(m => m.status === 'pending').length;

  const rounds = Array.from(new Set(matches.map(m => m.round_number))).sort((a, b) => a - b);

  return (
    <div className={`rounded-2xl border overflow-hidden ${liveCount > 0 ? `border-${dc.color}-300 shadow-md` : 'border-slate-200 shadow-sm'}`}>
      <button
        onClick={() => setExpanded(e => !e)}
        className={`w-full px-4 py-3 flex items-center justify-between text-left transition-colors ${
          liveCount > 0 ? `${dc.bg} hover:bg-${dc.color}-100` : 'bg-slate-50 hover:bg-slate-100'
        }`}
      >
        <div className="flex items-center gap-3">
          {liveCount > 0 && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500 text-white text-xs font-bold">
              <Radio size={9} />
              {liveCount} en direct
            </span>
          )}
          <div>
            <p className="text-sm font-bold text-slate-800">{title}</p>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {doneCount}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
              {pendingCount}
            </span>
          </div>
          <div className="w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-700"
              style={{ width: matches.length > 0 ? `${Math.round((doneCount / matches.length) * 100)}%` : '0%' }}
            />
          </div>
          <ChevronDown size={14} className={`text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {expanded && (
        <div className="p-4 space-y-4">
          {rounds.map(roundNum => {
            const roundMatches = matches.filter(m => m.round_number === roundNum);
            const roundLabel = roundMatches[0]?.round_label ?? `Round ${roundNum}`;
            const roundLive = roundMatches.filter(m => m.status === 'in_progress').length;
            return (
              <div key={roundNum}>
                <div className="flex items-center gap-2 mb-2">
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${roundLive > 0 ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-600'}`}>
                    {roundLabel}
                  </span>
                  <div className="flex-1 h-px bg-slate-100" />
                  <span className="text-xs text-slate-400">{roundMatches.length} match{roundMatches.length > 1 ? 's' : ''}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {roundMatches.map(m => (
                    <MatchCard
                      key={m.id}
                      match={m}
                      discipline={discipline}
                      isStaffMode={isStaffMode}
                      judgeAssignment={judgeAssignments[m.id]}
                      timer={timers[m.id]}
                      onTatamiChange={onTatamiChange}
                      onTimeSlotChange={onTimeSlotChange}
                      onStatusChange={onStatusChange}
                      onOpenJudgeModal={onOpenJudgeModal}
                      onTimerStart={onTimerStart}
                      onTimerPause={onTimerPause}
                      onTimerReset={onTimerReset}
                      onTimerAdjust={onTimerAdjust}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── KPI Strip ────────────────────────────────────────────────────────────────

function KpiStrip({ matches, discipline }: { matches: Array<{ status: MatchStatus }>; discipline: Discipline }) {
  const dc = DISCIPLINE_CONFIG[discipline];
  const total = matches.length;
  const live = matches.filter(m => m.status === 'in_progress').length;
  const done = matches.filter(m => m.status === 'completed').length;
  const pending = matches.filter(m => m.status === 'pending').length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const kpis = [
    { label: 'Total', value: total, icon: <Users size={14} />, color: 'text-slate-600', bg: 'bg-slate-100' },
    { label: 'En cours', value: live, icon: <Radio size={14} />, color: 'text-orange-600', bg: 'bg-orange-100' },
    { label: 'Terminés', value: done, icon: <CheckCircle2 size={14} />, color: 'text-emerald-600', bg: 'bg-emerald-100' },
    { label: 'En attente', value: pending, icon: <Clock size={14} />, color: 'text-slate-500', bg: 'bg-slate-100' },
    { label: 'Progression', value: `${pct}%`, icon: <Activity size={14} />, color: `text-${dc.color}-600`, bg: `bg-${dc.color}-100` },
  ];

  return (
    <div className="grid grid-cols-5 gap-2">
      {kpis.map(k => (
        <div key={k.label} className={`rounded-xl p-3 ${k.bg} flex flex-col items-center gap-1`}>
          <span className={k.color}>{k.icon}</span>
          <span className={`text-lg font-extrabold ${k.color}`}>{k.value}</span>
          <span className="text-xs text-slate-500 text-center leading-tight">{k.label}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Tatami Overview ──────────────────────────────────────────────────────────

function TatamiOverview({ allMatches, isStaffMode, onTatamiChange }: {
  allMatches: Array<{ id: string; tatami: string; status: MatchStatus; athlete1_name: string; athlete2_name: string; score_athlete1: string; score_athlete2: string; round_label: string; discipline: Discipline }>;
  isStaffMode: boolean;
  onTatamiChange: (id: string, tatami: string) => void;
}) {
  const tatamis = Array.from(new Set(allMatches.map(m => m.tatami).filter(Boolean))).sort();

  if (tatamis.length === 0) return null;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {tatamis.map(tatami => {
        const tMatches = allMatches.filter(m => m.tatami === tatami);
        const liveMatch = tMatches.find(m => m.status === 'in_progress');
        const nextMatch = tMatches.find(m => m.status === 'pending');
        const doneCount = tMatches.filter(m => m.status === 'completed').length;
        const dc = liveMatch ? DISCIPLINE_CONFIG[liveMatch.discipline] : null;

        return (
          <div key={tatami} className={`rounded-xl border overflow-hidden transition-all ${
            liveMatch ? `border-orange-300 shadow-md ring-1 ring-orange-200` : 'border-slate-200 shadow-sm'
          }`}>
            <div className={`px-3 py-2 flex items-center justify-between border-b ${
              liveMatch ? 'bg-orange-50 border-orange-100' : 'bg-slate-50 border-slate-100'
            }`}>
              <div className="flex items-center gap-1.5">
                <MapPin size={12} className={liveMatch ? 'text-orange-500' : 'text-slate-400'} />
                <span className={`text-xs font-bold ${liveMatch ? 'text-orange-700' : 'text-slate-600'}`}>{tatami}</span>
              </div>
              {liveMatch && (
                <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-xs font-bold">
                  <Radio size={8} />
                  Live
                </span>
              )}
            </div>
            <div className="p-2">
              {liveMatch ? (
                <div className="space-y-1">
                  <span className={`text-xs font-semibold ${dc ? `text-${dc.color}-600` : 'text-slate-600'}`}>{dc?.label} · {liveMatch.round_label}</span>
                  <p className="text-xs font-semibold text-slate-700 truncate">{liveMatch.athlete1_name || '—'}</p>
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-extrabold text-slate-800">{liveMatch.score_athlete1 || '0'}</span>
                    <span className="text-xs text-slate-300">vs</span>
                    <span className="text-sm font-extrabold text-slate-800">{liveMatch.score_athlete2 || '0'}</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-700 truncate">{liveMatch.athlete2_name || '—'}</p>
                </div>
              ) : nextMatch ? (
                <div className="space-y-1">
                  <span className="text-xs text-slate-400 flex items-center gap-1"><Clock size={9} />Prochain</span>
                  <p className="text-xs font-semibold text-slate-600 truncate">{nextMatch.athlete1_name || 'À déterminer'}</p>
                  <p className="text-xs text-slate-400 text-center">vs</p>
                  <p className="text-xs font-semibold text-slate-600 truncate">{nextMatch.athlete2_name || 'À déterminer'}</p>
                </div>
              ) : (
                <div className="text-center py-2">
                  <CheckCircle2 size={16} className="text-emerald-400 mx-auto mb-1" />
                  <p className="text-xs text-slate-400">Terminé</p>
                </div>
              )}
              <div className="mt-2 h-1 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all"
                  style={{ width: tMatches.length > 0 ? `${Math.round((doneCount / tMatches.length) * 100)}%` : '0%' }}
                />
              </div>
              <p className="text-xs text-slate-400 text-center mt-1">{doneCount}/{tMatches.length}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Staff Mode Banner ────────────────────────────────────────────────────────

function StaffModeBanner({ onClose }: { onClose: () => void }) {
  return (
    <div className="bg-gradient-to-r from-indigo-600 to-violet-600 rounded-2xl p-4 flex items-start gap-3 text-white shadow-lg">
      <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
        <Settings size={18} className="text-white" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold">Mode Personnel Actif</p>
        <p className="text-xs opacity-80 mt-0.5">
          Vous pouvez modifier les tatamis, planifier les juges et contrôler le timing des matchs. Cliquez sur un champ pour l'éditer.
        </p>
        <div className="flex flex-wrap gap-2 mt-2">
          {[
            { icon: <MapPin size={10} />, label: 'Édition tatami en direct' },
            { icon: <UserCheck size={10} />, label: 'Planification juges' },
            { icon: <Timer size={10} />, label: 'Contrôle timing' },
            { icon: <AlertCircle size={10} />, label: 'Gestion statuts' },
          ].map(f => (
            <span key={f.label} className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-xs font-semibold">
              {f.icon}
              {f.label}
            </span>
          ))}
        </div>
      </div>
      <button onClick={onClose} className="text-white/60 hover:text-white transition-colors shrink-0">
        <X size={16} />
      </button>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SpectatorBracketViewPage() {
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [activeDiscipline, setActiveDiscipline] = useState<Discipline>('kyorugi');
  const [activeView, setActiveView] = useState<'brackets' | 'tatamis'>('brackets');
  const [filterStatus, setFilterStatus] = useState<MatchStatus | 'all'>('all');

  const [kyorugiMatches, setKyorugiMatches] = useState<KyorugiMatch[]>([]);
  const [poomsaeMatches, setPoomsaeMatches] = useState<PoomsaeMatch[]>([]);
  const [casseMatches, setCasseMatches] = useState<CasseMatch[]>([]);

  const [loading, setLoading] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [isConnected, setIsConnected] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Staff mode state ───────────────────────────────────────────────────────
  const [isStaffMode, setIsStaffMode] = useState(false);
  const [showStaffBanner, setShowStaffBanner] = useState(true);

  // Judge assignments: matchId → JudgeAssignment
  const [judgeAssignments, setJudgeAssignments] = useState<Record<string, JudgeAssignment>>({});
  const [judgeModalMatch, setJudgeModalMatch] = useState<NormalizedMatch | null>(null);

  // Timers: matchId → MatchTimer
  const [timers, setTimers] = useState<Record<string, MatchTimer>>({});
  const timerTickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Local overrides for tatami/time/status (so edits persist without full reload)
  const [tatamiOverrides, setTatamiOverrides] = useState<Record<string, string>>({});
  const [timeSlotOverrides, setTimeSlotOverrides] = useState<Record<string, string>>({});
  const [statusOverrides, setStatusOverrides] = useState<Record<string, MatchStatus>>({});

  // ── Timer tick ─────────────────────────────────────────────────────────────
  useEffect(() => {
    timerTickRef.current = setInterval(() => {
      setTimers(prev => {
        const next = { ...prev };
        let changed = false;
        Object.keys(next).forEach(id => {
          if (next[id].running && next[id].startedAt !== null) {
            const nowElapsed = Math.floor((Date.now() - (next[id].startedAt ?? Date.now())) / 1000) + (next[id].elapsed ?? 0);
            // We store elapsed as base + running delta
            changed = true;
            next[id] = { ...next[id], elapsed: next[id].elapsed + 1 };
          }
        });
        return changed ? next : prev;
      });
    }, 1000);
    return () => { if (timerTickRef.current) clearInterval(timerTickRef.current); };
  }, []);

  // ── Timer helpers ──────────────────────────────────────────────────────────
  const ensureTimer = useCallback((matchId: string) => {
    setTimers(prev => {
      if (prev[matchId]) return prev;
      return { ...prev, [matchId]: { matchId, elapsed: 0, running: false, startedAt: null } };
    });
  }, []);

  const handleTimerStart = useCallback((matchId: string) => {
    ensureTimer(matchId);
    setTimers(prev => ({
      ...prev,
      [matchId]: { ...prev[matchId], running: true, startedAt: Date.now() },
    }));
  }, [ensureTimer]);

  const handleTimerPause = useCallback((matchId: string) => {
    setTimers(prev => ({
      ...prev,
      [matchId]: { ...prev[matchId], running: false, startedAt: null },
    }));
  }, []);

  const handleTimerReset = useCallback((matchId: string) => {
    setTimers(prev => ({
      ...prev,
      [matchId]: { matchId, elapsed: 0, running: false, startedAt: null },
    }));
  }, []);

  const handleTimerAdjust = useCallback((matchId: string, delta: number) => {
    setTimers(prev => ({
      ...prev,
      [matchId]: { ...prev[matchId], elapsed: Math.max(0, (prev[matchId]?.elapsed ?? 0) + delta) },
    }));
  }, []);

  // ── Load competitions ──────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, status, date_start, location')
      .in('status', ['en cours', 'à venir'])
      .order('date_start', { ascending: false })
      .limit(20);
    if (data && data.length > 0) {
      setCompetitions(data);
      setSelectedCompId(prev => prev || data[0].id);
    }
  }, [supabase]);

  // ── Load matches ───────────────────────────────────────────────────────────

  const loadMatches = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    try {
      const [kyRes, poRes, caRes] = await Promise.all([
        supabase.from('kyorugi_match_pairings').select('*').eq('competition_id', compId).order('round_number').order('match_number'),
        supabase.from('poomsae_match_pairings').select('*').eq('competition_id', compId).order('round_number').order('match_number'),
        supabase.from('casse_match_pairings').select('*').eq('competition_id', compId).order('round_number').order('match_number'),
      ]);
      if (kyRes.data) {
        setKyorugiMatches(kyRes.data);
        kyRes.data.forEach(m => ensureTimer(m.id));
      }
      if (poRes.data) {
        setPoomsaeMatches(poRes.data);
        poRes.data.forEach(m => ensureTimer(m.id));
      }
      if (caRes.data) {
        setCasseMatches(caRes.data);
        caRes.data.forEach(m => ensureTimer(m.id));
      }
      setLastRefresh(new Date());
      setIsConnected(true);
    } catch {
      setIsConnected(false);
    } finally {
      setLoading(false);
    }
  }, [supabase, ensureTimer]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);

  useEffect(() => {
    if (selectedCompId) loadMatches(selectedCompId);
  }, [selectedCompId, loadMatches]);

  // Auto-refresh every 15s
  useEffect(() => {
    if (!selectedCompId) return;
    intervalRef.current = setInterval(() => loadMatches(selectedCompId), 15000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [selectedCompId, loadMatches]);

  // ── Realtime subscriptions ─────────────────────────────────────────────────

  useEffect(() => {
    if (!selectedCompId) return;
    const channel = supabase.channel('spectator-bracket-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_match_pairings', filter: `competition_id=eq.${selectedCompId}` }, () => loadMatches(selectedCompId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poomsae_match_pairings', filter: `competition_id=eq.${selectedCompId}` }, () => loadMatches(selectedCompId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_match_pairings', filter: `competition_id=eq.${selectedCompId}` }, () => loadMatches(selectedCompId))
      .subscribe(status => setIsConnected(status === 'SUBSCRIBED'));
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId, supabase, loadMatches]);

  // ── Staff edit handlers ────────────────────────────────────────────────────

  const handleTatamiChange = useCallback(async (matchId: string, tatami: string) => {
    setTatamiOverrides(prev => ({ ...prev, [matchId]: tatami }));
    // Persist to DB (best-effort)
    const tables = ['kyorugi_match_pairings', 'poomsae_match_pairings', 'casse_match_pairings'];
    for (const table of tables) {
      await supabase.from(table).update({ tatami }).eq('id', matchId);
    }
  }, [supabase]);

  const handleTimeSlotChange = useCallback(async (matchId: string, slot: string) => {
    setTimeSlotOverrides(prev => ({ ...prev, [matchId]: slot }));
    const tables = ['kyorugi_match_pairings', 'poomsae_match_pairings', 'casse_match_pairings'];
    for (const table of tables) {
      await supabase.from(table).update({ time_slot: slot || null }).eq('id', matchId);
    }
  }, [supabase]);

  const handleStatusChange = useCallback(async (matchId: string, status: MatchStatus) => {
    setStatusOverrides(prev => ({ ...prev, [matchId]: status }));
    const tables = ['kyorugi_match_pairings', 'poomsae_match_pairings', 'casse_match_pairings'];
    for (const table of tables) {
      await supabase.from(table).update({ status }).eq('id', matchId);
    }
  }, [supabase]);

  const handleJudgeSave = useCallback((assignment: JudgeAssignment) => {
    setJudgeAssignments(prev => ({ ...prev, [assignment.matchId]: assignment }));
    setJudgeModalMatch(null);
  }, []);

  // ── Derived data ───────────────────────────────────────────────────────────

  // Apply local overrides to matches
  function applyOverrides<T extends { id: string; tatami: string; time_slot: string | null; status: MatchStatus }>(matches: T[]): T[] {
    return matches.map(m => ({
      ...m,
      tatami: tatamiOverrides[m.id] ?? m.tatami,
      time_slot: timeSlotOverrides[m.id] !== undefined ? (timeSlotOverrides[m.id] || null) : m.time_slot,
      status: statusOverrides[m.id] ?? m.status,
    }));
  }

  const kyorugiResolved = applyOverrides(kyorugiMatches);
  const poomsaeResolved = applyOverrides(poomsaeMatches);
  const casseResolved = applyOverrides(casseMatches);

  const currentMatches = activeDiscipline === 'kyorugi' ? kyorugiResolved : activeDiscipline === 'poomsae' ? poomsaeResolved : casseResolved;
  const filteredMatches = filterStatus === 'all' ? currentMatches : currentMatches.filter(m => m.status === filterStatus);

  // Build category groups
  const kyorugiGroups = (() => {
    const map = new Map<string, { title: string; subtitle: string; matches: KyorugiMatch[] }>();
    kyorugiResolved.forEach(m => {
      const key = `${m.gender}-${m.age_category}-${m.weight_category}`;
      if (!map.has(key)) map.set(key, { title: `${m.weight_category} — ${m.gender}`, subtitle: m.age_category, matches: [] });
      map.get(key)!.matches.push(m);
    });
    return Array.from(map.entries());
  })();

  const poomsaeGroups = (() => {
    const map = new Map<string, { title: string; subtitle: string; matches: PoomsaeMatch[] }>();
    poomsaeResolved.forEach(m => {
      const key = `${m.belt_grade}-${m.age_category}-${m.registrant_type}`;
      if (!map.has(key)) map.set(key, { title: `${m.belt_grade} — ${m.registrant_type ?? ''}`, subtitle: m.age_category, matches: [] });
      map.get(key)!.matches.push(m);
    });
    return Array.from(map.entries());
  })();

  const casseGroups = (() => {
    const map = new Map<string, { title: string; subtitle: string; matches: CasseMatch[] }>();
    casseResolved.forEach(m => {
      const key = `${m.weight_category}-${m.board_difficulty}-${m.gender}`;
      if (!map.has(key)) map.set(key, { title: `${m.weight_category} — ${m.board_difficulty}`, subtitle: `${m.gender} · ${m.age_category}`, matches: [] });
      map.get(key)!.matches.push(m);
    });
    return Array.from(map.entries());
  })();

  const allLiveMatches = [
    ...kyorugiResolved.filter(m => m.status === 'in_progress').map(m => ({
      tatami: m.tatami, round: `R${m.round_number}`, a1: m.athlete1_name, a2: m.athlete2_name,
      s1: m.score_athlete1, s2: m.score_athlete2, discipline: 'kyorugi' as Discipline,
    })),
    ...poomsaeResolved.filter(m => m.status === 'in_progress').map(m => ({
      tatami: m.tatami, round: `R${m.round_number}`, a1: m.athlete1_name, a2: m.athlete2_name,
      s1: m.score_athlete1, s2: m.score_athlete2, discipline: 'poomsae' as Discipline,
    })),
    ...casseResolved.filter(m => m.status === 'in_progress').map(m => ({
      tatami: m.tatami, round: `R${m.round_number}`, a1: m.athlete1_name, a2: m.athlete2_name,
      s1: m.score_athlete1, s2: m.score_athlete2, discipline: 'casse' as Discipline,
    })),
  ];

  const allMatchesForTatami = [
    ...kyorugiResolved.map(m => ({ ...m, round_label: `Round ${m.round_number}`, discipline: 'kyorugi' as Discipline })),
    ...poomsaeResolved.map(m => ({ ...m, round_label: `Round ${m.round_number}`, discipline: 'poomsae' as Discipline })),
    ...casseResolved.map(m => ({ ...m, round_label: `Round ${m.round_number}`, discipline: 'casse' as Discipline })),
  ];

  function normalizeKyorugi(m: KyorugiMatch): NormalizedMatch {
    return { ...m, round_label: `Round ${m.round_number}`, category_label: `${m.weight_category} ${m.gender}` };
  }
  function normalizePoomsae(m: PoomsaeMatch): NormalizedMatch {
    return { ...m, round_label: `Round ${m.round_number}`, category_label: `${m.belt_grade}` };
  }
  function normalizeCasse(m: CasseMatch): NormalizedMatch {
    return { ...m, round_label: `Round ${m.round_number}`, category_label: `${m.weight_category}` };
  }

  const selectedComp = competitions.find(c => c.id === selectedCompId);
  const dc = DISCIPLINE_CONFIG[activeDiscipline];

  // Staff mode active timers count
  const activeTimersCount = Object.values(timers).filter(t => t.running).length;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* ── Top Nav ─────────────────────────────────────────────────────────── */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slate-800 to-slate-600 flex items-center justify-center">
              <Eye size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-800 leading-tight">Vue Spectateur</h1>
              <p className="text-xs text-slate-400">Brackets en temps réel — Kyorugi · Poomsae · Casse</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Staff mode toggle */}
            <button
              onClick={() => { setIsStaffMode(s => !s); setShowStaffBanner(true); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                isStaffMode
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Settings size={12} />
              <span className="hidden sm:inline">Personnel</span>
              {isStaffMode && activeTimersCount > 0 && (
                <span className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-xs font-bold">
                  <Timer size={8} />
                  {activeTimersCount}
                </span>
              )}
            </button>

            {/* Connection status */}
            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-semibold ${isConnected ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>
              {isConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
              {isConnected ? 'Temps réel' : 'Hors ligne'}
            </div>
            {lastRefresh && (
              <span className="text-xs text-slate-400 hidden sm:block">
                Màj {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
            <button
              onClick={() => selectedCompId && loadMatches(selectedCompId)}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-colors"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
            <Link href="/home-dashboard" className="text-xs text-slate-400 hover:text-slate-600 transition-colors hidden sm:block">
              ← Tableau de bord
            </Link>
          </div>
        </div>
      </header>

      {/* ── Live Ticker ─────────────────────────────────────────────────────── */}
      <LiveTicker liveMatches={allLiveMatches} />

      {/* ── Main Content ────────────────────────────────────────────────────── */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-6 space-y-6">

        {/* Staff mode banner */}
        {isStaffMode && showStaffBanner && (
          <StaffModeBanner onClose={() => setShowStaffBanner(false)} />
        )}

        {/* Competition selector */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-center gap-2 shrink-0">
              <Trophy size={16} className="text-slate-500" />
              <span className="text-sm font-bold text-slate-700">Compétition</span>
            </div>
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-300"
            >
              {competitions.length === 0 && <option value="">Aucune compétition active</option>}
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}{c.location ? ` — ${c.location}` : ''}</option>
              ))}
            </select>
            {selectedComp?.date_start && (
              <div className="flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
                <Calendar size={12} />
                {new Date(selectedComp.date_start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
              </div>
            )}
          </div>
        </div>

        {/* Discipline tabs */}
        <div className="flex gap-2 flex-wrap">
          {(['kyorugi', 'poomsae', 'casse'] as Discipline[]).map(d => {
            const cfg = DISCIPLINE_CONFIG[d];
            const matchCount = d === 'kyorugi' ? kyorugiResolved.length : d === 'poomsae' ? poomsaeResolved.length : casseResolved.length;
            const liveCount = d === 'kyorugi' ? kyorugiResolved.filter(m => m.status === 'in_progress').length : d === 'poomsae' ? poomsaeResolved.filter(m => m.status === 'in_progress').length : casseResolved.filter(m => m.status === 'in_progress').length;
            const isActive = activeDiscipline === d;
            return (
              <button
                key={d}
                onClick={() => setActiveDiscipline(d)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
                  isActive
                    ? `${cfg.activeBg} text-white shadow-md`
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {cfg.icon}
                {cfg.label}
                {liveCount > 0 && (
                  <span className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-orange-100 text-orange-600'}`}>
                    <Radio size={8} />
                    {liveCount}
                  </span>
                )}
                {matchCount > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
                    {matchCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* KPI Strip */}
        <KpiStrip matches={currentMatches} discipline={activeDiscipline} />

        {/* View toggle + filters */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-sm">
            <button
              onClick={() => setActiveView('brackets')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeView === 'brackets' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <Award size={12} />
              Brackets
            </button>
            <button
              onClick={() => setActiveView('tatamis')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeView === 'tatamis' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <MapPin size={12} />
              Tatamis
            </button>
          </div>

          <div className="flex items-center gap-2 ml-auto flex-wrap">
            <Filter size={12} className="text-slate-400" />
            <span className="text-xs text-slate-500 font-semibold">Statut :</span>
            {(['all', 'pending', 'in_progress', 'completed'] as const).map(s => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                  filterStatus === s
                    ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                {s === 'all' ? 'Tous' : STATUS_CONFIG[s].label}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        {loading && currentMatches.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <div className="text-center space-y-3">
              <RefreshCw size={28} className="text-slate-300 mx-auto animate-spin" />
              <p className="text-sm text-slate-400">Chargement des matchs…</p>
            </div>
          </div>
        ) : activeView === 'tatamis' ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <MapPin size={16} className="text-slate-500" />
              <h2 className="text-sm font-bold text-slate-700">Vue par Tatami — Toutes disciplines</h2>
            </div>
            <TatamiOverview
              allMatches={allMatchesForTatami}
              isStaffMode={isStaffMode}
              onTatamiChange={handleTatamiChange}
            />
            {allMatchesForTatami.length === 0 && (
              <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
                <MapPin size={32} className="text-slate-200 mx-auto mb-3" />
                <p className="text-sm text-slate-400 font-semibold">Aucun tatami assigné pour le moment</p>
                <p className="text-xs text-slate-300 mt-1">Les tatamis apparaîtront dès que les matchs seront planifiés</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {activeDiscipline === 'kyorugi' && (
              kyorugiGroups.length === 0 ? (
                <EmptyState discipline="kyorugi" />
              ) : (
                kyorugiGroups.map(([key, group]) => {
                  const filtered = filterStatus === 'all' ? group.matches : group.matches.filter(m => m.status === filterStatus);
                  if (filtered.length === 0) return null;
                  return (
                    <CategoryGroup
                      key={key}
                      title={group.title}
                      subtitle={group.subtitle}
                      matches={filtered.map(normalizeKyorugi)}
                      discipline="kyorugi"
                      isStaffMode={isStaffMode}
                      judgeAssignments={judgeAssignments}
                      timers={timers}
                      onTatamiChange={handleTatamiChange}
                      onTimeSlotChange={handleTimeSlotChange}
                      onStatusChange={handleStatusChange}
                      onOpenJudgeModal={setJudgeModalMatch}
                      onTimerStart={handleTimerStart}
                      onTimerPause={handleTimerPause}
                      onTimerReset={handleTimerReset}
                      onTimerAdjust={handleTimerAdjust}
                    />
                  );
                })
              )
            )}
            {activeDiscipline === 'poomsae' && (
              poomsaeGroups.length === 0 ? (
                <EmptyState discipline="poomsae" />
              ) : (
                poomsaeGroups.map(([key, group]) => {
                  const filtered = filterStatus === 'all' ? group.matches : group.matches.filter(m => m.status === filterStatus);
                  if (filtered.length === 0) return null;
                  return (
                    <CategoryGroup
                      key={key}
                      title={group.title}
                      subtitle={group.subtitle}
                      matches={filtered.map(normalizePoomsae)}
                      discipline="poomsae"
                      isStaffMode={isStaffMode}
                      judgeAssignments={judgeAssignments}
                      timers={timers}
                      onTatamiChange={handleTatamiChange}
                      onTimeSlotChange={handleTimeSlotChange}
                      onStatusChange={handleStatusChange}
                      onOpenJudgeModal={setJudgeModalMatch}
                      onTimerStart={handleTimerStart}
                      onTimerPause={handleTimerPause}
                      onTimerReset={handleTimerReset}
                      onTimerAdjust={handleTimerAdjust}
                    />
                  );
                })
              )
            )}
            {activeDiscipline === 'casse' && (
              casseGroups.length === 0 ? (
                <EmptyState discipline="casse" />
              ) : (
                casseGroups.map(([key, group]) => {
                  const filtered = filterStatus === 'all' ? group.matches : group.matches.filter(m => m.status === filterStatus);
                  if (filtered.length === 0) return null;
                  return (
                    <CategoryGroup
                      key={key}
                      title={group.title}
                      subtitle={group.subtitle}
                      matches={filtered.map(normalizeCasse)}
                      discipline="casse"
                      isStaffMode={isStaffMode}
                      judgeAssignments={judgeAssignments}
                      timers={timers}
                      onTatamiChange={handleTatamiChange}
                      onTimeSlotChange={handleTimeSlotChange}
                      onStatusChange={handleStatusChange}
                      onOpenJudgeModal={setJudgeModalMatch}
                      onTimerStart={handleTimerStart}
                      onTimerPause={handleTimerPause}
                      onTimerReset={handleTimerReset}
                      onTimerAdjust={handleTimerAdjust}
                    />
                  );
                })
              )
            )}
          </div>
        )}
      </main>

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <footer className="border-t border-slate-200 bg-white py-4 px-4 mt-auto">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <p className="text-xs text-slate-400">Mise à jour automatique toutes les 15 secondes · {getStandardFooterText()}</p>
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <Link href="/kyorugi-spectator-view" className="hover:text-slate-600 transition-colors">Kyorugi Live</Link>
            <Link href="/poomsae-spectator-view" className="hover:text-slate-600 transition-colors">Poomsae Live</Link>
            <Link href="/casse-spectator-view" className="hover:text-slate-600 transition-colors">Casse Live</Link>
          </div>
        </div>
      </footer>

      {/* ── Judge Scheduling Modal ───────────────────────────────────────────── */}
      {judgeModalMatch && (
        <JudgeSchedulingModal
          match={judgeModalMatch}
          assignment={judgeAssignments[judgeModalMatch.id] ?? {
            matchId: judgeModalMatch.id,
            centerJudge: '',
            sideJudge1: '',
            sideJudge2: '',
          }}
          onSave={handleJudgeSave}
          onClose={() => setJudgeModalMatch(null)}
        />
      )}
    </div>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState({ discipline }: { discipline: Discipline }) {
  const dc = DISCIPLINE_CONFIG[discipline];
  return (
    <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
      <div className={`w-14 h-14 rounded-2xl ${dc.bg} flex items-center justify-center mx-auto mb-4`}>
        <span className={`text-${dc.color}-500`}>{dc.icon}</span>
      </div>
      <p className="text-sm font-bold text-slate-600">Aucun match {dc.label} pour cette compétition</p>
      <p className="text-xs text-slate-400 mt-1">Les appariements apparaîtront dès qu'ils seront générés</p>
    </div>
  );
}
