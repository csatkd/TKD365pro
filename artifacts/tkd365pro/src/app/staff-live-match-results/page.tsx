'use client';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, Star, Zap, Trophy, Save, Play, CheckCircle2, Clock, X, Loader2, Wifi, WifiOff, RefreshCw, Plus, Minus, Search, Crown, ChevronDown, ChevronRight,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import BoutJournalTimeline from '@/components/BoutJournalTimeline';
import { findAthleteIdByName, insertBoutEvent, loadBoutEvents, type BoutEvent, type BoutEventInput } from '@/lib/boutJournal';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city?: string;
  status: string;
}

// Kyorugi match
interface KyorugiMatch {
  id: string;
  competition_id: string;
  weight_category: string;
  age_category: string;
  gender: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete1_id?: string | null;
  athlete2_name: string;
  athlete2_club: string;
  athlete2_id?: string | null;
  tatami: string;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
  notes: string;
  started_at?: string | null;
  ended_at?: string | null;
}

// Poomsae registration
interface PoomsaeReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  age_category: string;
  poomsae_pattern: string;
  registration_status: string;
}

// Poomsae score
interface PoomsaeScore {
  id?: string;
  registration_id: string;
  round_number: number;
  judge_number: number;
  judge_name: string;
  score_accuracy: number;
  score_presentation: number;
  technique_quality: number;
  deductions: number;
  judge_notes: string;
  is_locked: boolean;
}

// Cassé registration
interface CasseReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  weight_category: string;
  technique_type: string;
  registration_status: string;
}

// Cassé score
interface CasseScore {
  id?: string;
  registration_id: string;
  round_number: number;
  judge_number: number;
  judge_name: string;
  technique_power: number;
  score_presentation: number;
  board_difficulty_score: number;
  deductions: number;
  judge_notes: string;
  is_locked: boolean;
  score_technique: number;
  technique_execution: number;
  technique_speed: number;
  board_feedback: string;
  round_label: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINE_CONFIG: Record<Discipline, {
  label: string; color: string; bg: string; border: string;
  headerBg: string; icon: React.ReactNode; accent: string;
}> = {
  Kyorugi: {
    label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50',
    border: 'border-red-200', headerBg: 'bg-red-600', icon: <Swords size={16} />, accent: 'red',
  },
  Poomsae: {
    label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50',
    border: 'border-violet-200', headerBg: 'bg-violet-600', icon: <Star size={16} />, accent: 'purple',
  },
  Casse: {
    label: 'Cassé', color: 'text-orange-700', bg: 'bg-orange-50',
    border: 'border-orange-200', headerBg: 'bg-orange-600', icon: <Zap size={16} />, accent: 'orange',
  },
};

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:     { label: 'En attente',  color: 'bg-slate-100 text-slate-600',   icon: <Clock size={12} /> },
  in_progress: { label: 'En cours',    color: 'bg-amber-100 text-amber-700',   icon: <Play size={12} /> },
  completed:   { label: 'Terminé',     color: 'bg-green-100 text-green-700',   icon: <CheckCircle2 size={12} /> },
  cancelled:   { label: 'Annulé',      color: 'bg-red-100 text-red-600',       icon: <X size={12} /> },
};

const ROUNDS_POOMSAE = [
  { number: 1, label: 'Préliminaires' },
  { number: 2, label: 'Demi-finales' },
  { number: 3, label: 'Finale' },
];

const ROUNDS_CASSE = [
  { number: 1, label: 'Qualifications' },
  { number: 2, label: 'Demi-finales' },
  { number: 3, label: 'Finale' },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

function ScoreCounter({
  value, onChange, disabled, label, color = 'blue',
}: {
  value: number; onChange: (v: number) => void;
  disabled?: boolean; label: string; color?: 'red' | 'blue' | 'amber';
}) {
  const colorMap = {
    red:   { btn: 'bg-red-500 hover:bg-red-600',     text: 'text-red-700',   border: 'border-red-200',   label: 'text-red-600' },
    blue:  { btn: 'bg-blue-500 hover:bg-blue-600',   text: 'text-blue-700',  border: 'border-blue-200',  label: 'text-blue-600' },
    amber: { btn: 'bg-amber-500 hover:bg-amber-600', text: 'text-amber-700', border: 'border-amber-200', label: 'text-amber-600' },
  };
  const c = colorMap[color];
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className={`text-xs font-semibold uppercase tracking-wide ${c.label}`}>{label}</span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={disabled || value <= 0}
          className="w-9 h-9 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed font-bold"
        >
          <Minus size={14} />
        </button>
        <div className={`w-16 h-12 flex items-center justify-center text-2xl font-bold ${c.text} border-2 ${c.border} rounded-xl bg-white`}>
          {value}
        </div>
        <button
          onClick={() => onChange(Math.min(99, value + 1))}
          disabled={disabled || value >= 99}
          className={`w-9 h-9 rounded-xl text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${c.btn}`}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

function ScoreStepper({
  label, value, onChange, max = 10, step = 0.1, disabled = false, accent = 'blue',
}: {
  label: string; value: number; onChange: (v: number) => void;
  max?: number; step?: number; disabled?: boolean; accent?: string;
}) {
  const accentMap: Record<string, { btn: string; val: string; bar: string }> = {
    purple: { btn: 'bg-violet-500 hover:bg-violet-600', val: 'text-violet-700', bar: 'bg-violet-500' },
    blue:   { btn: 'bg-blue-500 hover:bg-blue-600',     val: 'text-blue-700',   bar: 'bg-blue-500' },
    orange: { btn: 'bg-orange-500 hover:bg-orange-600', val: 'text-orange-700', bar: 'bg-orange-500' },
    red:    { btn: 'bg-red-400 hover:bg-red-500',       val: 'text-red-600',    bar: 'bg-red-500' },
    blue2:  { btn: 'bg-blue-500 hover:bg-blue-600',     val: 'text-blue-700',   bar: 'bg-blue-500' },
  };
  const c = accentMap[accent] || accentMap.blue;
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{label}</span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(Math.max(0, parseFloat((value - step).toFixed(2))))}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <div className="flex-1 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <input
              type="number" min={0} max={max} step={step} value={value}
              onChange={e => onChange(Math.min(max, Math.max(0, parseFloat(e.target.value) || 0)))}
              disabled={disabled}
              className={`w-16 text-center text-xl font-bold border border-slate-200 rounded-xl py-1 focus:outline-none focus:ring-2 focus:ring-violet-300 ${c.val} disabled:bg-slate-50 disabled:text-slate-400`}
            />
            <span className="text-xs text-slate-400">/ {max}</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div className={`h-full rounded-full transition-all duration-300 ${c.bar}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
        <button
          onClick={() => onChange(Math.min(max, parseFloat((value + step).toFixed(2))))}
          disabled={disabled || value >= max}
          className={`w-8 h-8 rounded-xl text-white flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${c.btn}`}
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}

// ─── Kyorugi Match Card ───────────────────────────────────────────────────────

function KyorugiMatchCard({
  match, onSave, onLogEvent, saving,
}: {
  match: KyorugiMatch;
  onSave: (id: string, pts1: number, pts2: number, pen1: number, pen2: number, winner: string, status: MatchStatus, notes: string) => Promise<void>;
  onLogEvent: (match: KyorugiMatch, ev: BoutEventInput) => Promise<void>;
  saving: boolean;
}) {
  const [pts1, setPts1] = useState(parseInt(match.score_athlete1) || 0);
  const [pts2, setPts2] = useState(parseInt(match.score_athlete2) || 0);
  const [pen1, setPen1] = useState(parseInt((match.score_athlete1 || '').split('|')[1] || '0') || 0);
  const [pen2, setPen2] = useState(parseInt((match.score_athlete2 || '').split('|')[1] || '0') || 0);
  const [winner, setWinner] = useState<'athlete1' | 'athlete2' | ''>(
    match.winner_name === match.athlete1_name ? 'athlete1'
    : match.winner_name === match.athlete2_name ? 'athlete2' : ''
  );
  const [notes, setNotes] = useState(match.notes || '');
  const [expanded, setExpanded] = useState(match.status === 'in_progress');
  const [localSaving, setLocalSaving] = useState(false);
  const [events, setEvents] = useState<BoutEvent[]>([]);
  const supabaseClient = React.useMemo(() => createClient(), []);

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    const refresh = async () => {
      const list = await loadBoutEvents(supabaseClient, { pairingId: match.id });
      if (!cancelled) setEvents(list);
    };
    refresh();
    const ch = supabaseClient.channel(`pairing-events-${match.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bout_events', filter: `pairing_id=eq.${match.id}` }, () => { refresh(); })
      .subscribe();
    return () => { cancelled = true; supabaseClient.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, match.id]);

  const isCompleted = match.status === 'completed';
  const isBusy = localSaving || saving;

  const snap = (o: Partial<{ p1: number; p2: number; n1: number; n2: number }> = {}) => ({
    red_score: o.p1 ?? pts1,
    blue_score: o.p2 ?? pts2,
    red_gam_jeom: o.n1 ?? pen1,
    blue_gam_jeom: o.n2 ?? pen2,
  });

  // Live, logged counter changes (athlete1 = rouge, athlete2 = bleu)
  const changeCounter = (
    kind: 'points' | 'penalty', side: 'red' | 'blue', next: number,
  ) => {
    if (isCompleted) return;
    const cur = kind === 'points' ? (side === 'red' ? pts1 : pts2) : (side === 'red' ? pen1 : pen2);
    if (next === cur) return;
    if (kind === 'points') { if (side === 'red') setPts1(next); else setPts2(next); }
    else { if (side === 'red') setPen1(next); else setPen2(next); }
    const over = kind === 'points'
      ? (side === 'red' ? { p1: next } : { p2: next })
      : (side === 'red' ? { n1: next } : { n2: next });
    void onLogEvent(match, {
      event_type: kind === 'points' ? (next > cur ? 'point' : 'point_removed') : (next > cur ? 'gam_jeom' : 'gam_jeom_removed'),
      side, delta: next - cur, ...snap(over),
    });
  };

  const handleSave = async (newStatus: MatchStatus) => {
    setLocalSaving(true);
    try {
      const winnerName = winner === 'athlete1' ? match.athlete1_name : winner === 'athlete2' ? match.athlete2_name : '';
      await onSave(match.id, pts1, pts2, pen1, pen2, winnerName, newStatus, notes);
      await onLogEvent(match, {
        event_type: newStatus === 'completed' ? 'result_confirmed' : match.status === 'pending' ? 'bout_started' : 'bout_saved',
        side: newStatus === 'completed' ? (winner === 'athlete1' ? 'red' : winner === 'athlete2' ? 'blue' : null) : null,
        ...snap(),
        note: newStatus === 'completed' ? (notes || null) : null,
      });
    } finally {
      setLocalSaving(false);
    }
  };

  const net1 = pts1 - pen1;
  const net2 = pts2 - pen2;

  return (
    <div className={`border rounded-2xl overflow-hidden transition-all ${
      isCompleted ? 'border-green-200 bg-green-50/30' :
      match.status === 'in_progress' ? 'border-amber-300 bg-amber-50/30 shadow-md' :
      'border-slate-200 bg-white'
    }`}>
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50/50 transition-colors"
      >
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm font-semibold text-slate-700">Match #{match.match_number}</span>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_CONFIG[match.status].color}`}>
            {STATUS_CONFIG[match.status].icon}
            {STATUS_CONFIG[match.status].label}
          </span>
          {match.tatami && (
            <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{match.tatami}</span>
          )}
          <span className="text-xs text-slate-500">{match.weight_category} · {match.age_category}</span>
        </div>
        <div className="flex items-center gap-3">
          {isCompleted && match.winner_name && (
            <span className="flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
              <Trophy size={11} /> {match.winner_name}
            </span>
          )}
          {expanded ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 border-t border-slate-100 pt-4 space-y-4">
          {/* Athletes vs */}
          <div className="grid grid-cols-3 gap-3 items-center">
            <div className={`p-3 rounded-xl border-2 text-center cursor-pointer transition-all ${
              winner === 'athlete1' ? 'border-green-400 bg-green-50' : 'border-slate-200 bg-slate-50 hover:border-slate-300'
            }`} onClick={() => !isCompleted && setWinner(winner === 'athlete1' ? '' : 'athlete1')}>
              <p className="text-sm font-bold text-slate-800 truncate">{match.athlete1_name}</p>
              <p className="text-xs text-slate-500 truncate">{match.athlete1_club}</p>
              {winner === 'athlete1' && (
                <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-green-700">
                  <Crown size={11} /> Vainqueur
                </span>
              )}
            </div>
            <div className="text-center">
              <div className="flex items-center justify-center gap-2">
                <span className="text-2xl font-black text-red-600">{net1}</span>
                <span className="text-slate-400 font-bold">vs</span>
                <span className="text-2xl font-black text-blue-600">{net2}</span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">Score net</p>
            </div>
            <div className={`p-3 rounded-xl border-2 text-center cursor-pointer transition-all ${
              winner === 'athlete2' ? 'border-green-400 bg-green-50' : 'border-slate-200 bg-slate-50 hover:border-slate-300'
            }`} onClick={() => !isCompleted && setWinner(winner === 'athlete2' ? '' : 'athlete2')}>
              <p className="text-sm font-bold text-slate-800 truncate">{match.athlete2_name}</p>
              <p className="text-xs text-slate-500 truncate">{match.athlete2_club}</p>
              {winner === 'athlete2' && (
                <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-green-700">
                  <Crown size={11} /> Vainqueur
                </span>
              )}
            </div>
          </div>

          {/* Score inputs */}
          {!isCompleted && (
            <div className="grid grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4">
              <div className="space-y-3">
                <p className="text-xs font-semibold text-red-600 uppercase tracking-wide text-center">{match.athlete1_name}</p>
                <ScoreCounter value={pts1} onChange={v => changeCounter('points', 'red', v)} label="Points" color="red" />
                <ScoreCounter value={pen1} onChange={v => changeCounter('penalty', 'red', v)} label="Pénalités" color="amber" />
              </div>
              <div className="space-y-3">
                <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide text-center">{match.athlete2_name}</p>
                <ScoreCounter value={pts2} onChange={v => changeCounter('points', 'blue', v)} label="Points" color="blue" />
                <ScoreCounter value={pen2} onChange={v => changeCounter('penalty', 'blue', v)} label="Pénalités" color="amber" />
              </div>
            </div>
          )}

          {/* Notes */}
          {!isCompleted && (
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Notes (optionnel)..."
              rows={2}
              className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-300 resize-none"
            />
          )}

          {/* Actions */}
          {!isCompleted && (
            <div className="flex gap-2 flex-wrap">
              {match.status === 'pending' && (
                <button
                  onClick={() => handleSave('in_progress')}
                  disabled={isBusy}
                  className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
                >
                  {isBusy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                  Démarrer
                </button>
              )}
              {match.status === 'in_progress' && (
                <button
                  onClick={() => handleSave('in_progress')}
                  disabled={isBusy}
                  className="flex items-center gap-1.5 px-4 py-2 bg-slate-600 hover:bg-slate-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
                >
                  {isBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Sauvegarder
                </button>
              )}
              <button
                onClick={() => handleSave('completed')}
                disabled={isBusy || !winner}
                className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
              >
                {isBusy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Valider résultat
              </button>
            </div>
          )}

          {isCompleted && (
            <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
              <CheckCircle2 size={15} />
              <span>Résultat enregistré — Vainqueur: <strong>{match.winner_name}</strong></span>
            </div>
          )}

          <BoutJournalTimeline events={events} />
        </div>
      )}
    </div>
  );
}

// ─── Poomsae Athlete Card ─────────────────────────────────────────────────────

function PoomsaeAthleteCard({
  reg, activeRound, onSave, saving,
}: {
  reg: PoomsaeReg;
  activeRound: number;
  onSave: (regId: string, round: number, scores: { technique: number; presentation: number; accuracy: number; deductions: number; notes: string }) => Promise<void>;
  saving: boolean;
}) {
  const [technique, setTechnique] = useState(0);
  const [presentation, setPresentation] = useState(0);
  const [accuracy, setAccuracy] = useState(0);
  const [deductions, setDeductions] = useState(0);
  const [notes, setNotes] = useState('');
  const [saved, setSaved] = useState(false);
  const [localSaving, setLocalSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const total = Math.max(0, technique + presentation + accuracy - deductions);

  const handleSave = async () => {
    setLocalSaving(true);
    try {
      await onSave(reg.id, activeRound, { technique, presentation, accuracy, deductions, notes });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setLocalSaving(false);
    }
  };

  return (
    <div className={`border rounded-2xl overflow-hidden transition-all ${
      saved ? 'border-green-200 bg-green-50/30' : 'border-slate-200 bg-white'
    }`}>
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-violet-100 flex items-center justify-center">
            <Star size={14} className="text-violet-600" />
          </div>
          <div className="text-left">
            <p className="text-sm font-semibold text-slate-800">{reg.athlete_name}</p>
            <p className="text-xs text-slate-500">{reg.club_name} · {reg.age_category} · {reg.poomsae_pattern}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {saved && (
            <span className="flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
              <CheckCircle2 size={11} /> Sauvegardé
            </span>
          )}
          {total > 0 && !saved && (
            <span className="text-sm font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-full">{total.toFixed(2)}</span>
          )}
          {expanded ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 border-t border-slate-100 pt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <ScoreStepper label="Technique" value={technique} onChange={setTechnique} max={10} step={0.1} accent="purple" />
            <ScoreStepper label="Présentation" value={presentation} onChange={setPresentation} max={10} step={0.1} accent="blue" />
            <ScoreStepper label="Précision" value={accuracy} onChange={setAccuracy} max={10} step={0.1} accent="blue2" />
            <ScoreStepper label="Déductions" value={deductions} onChange={setDeductions} max={5} step={0.1} accent="red" />
          </div>

          <div className="flex items-center justify-between bg-violet-50 border border-violet-200 rounded-xl px-4 py-3">
            <span className="text-sm font-semibold text-violet-700">Score total</span>
            <span className="text-2xl font-black text-violet-700">{total.toFixed(2)}</span>
          </div>

          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Notes juge (optionnel)..."
            rows={2}
            className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-violet-300 resize-none"
          />

          <button
            onClick={handleSave}
            disabled={localSaving || saving}
            className="flex items-center gap-1.5 px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {localSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Enregistrer score
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Cassé Athlete Card ───────────────────────────────────────────────────────

function CasseAthleteCard({
  reg, activeRound, onSave, saving,
}: {
  reg: CasseReg;
  activeRound: number;
  onSave: (regId: string, round: number, scores: { power: number; precision: number; difficulty: number; deductions: number; notes: string }) => Promise<void>;
  saving: boolean;
}) {
  const [power, setPower] = useState(0);
  const [precision, setPrecision] = useState(0);
  const [difficulty, setDifficulty] = useState(0);
  const [deductions, setDeductions] = useState(0);
  const [notes, setNotes] = useState('');
  const [saved, setSaved] = useState(false);
  const [localSaving, setLocalSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const total = Math.max(0, power + precision + difficulty - deductions);

  const handleSave = async () => {
    setLocalSaving(true);
    try {
      await onSave(reg.id, activeRound, { power, precision, difficulty, deductions, notes });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setLocalSaving(false);
    }
  };

  return (
    <div className={`border rounded-2xl overflow-hidden transition-all ${
      saved ? 'border-green-200 bg-green-50/30' : 'border-slate-200 bg-white'
    }`}>
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center">
            <Zap size={14} className="text-orange-600" />
          </div>
          <div className="text-left">
            <p className="text-sm font-semibold text-slate-800">{reg.athlete_name}</p>
            <p className="text-xs text-slate-500">{reg.club_name} · {reg.weight_category} · {reg.technique_type}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {saved && (
            <span className="flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
              <CheckCircle2 size={11} /> Sauvegardé
            </span>
          )}
          {total > 0 && !saved && (
            <span className="text-sm font-bold text-orange-700 bg-orange-50 px-2 py-0.5 rounded-full">{total.toFixed(2)}</span>
          )}
          {expanded ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 border-t border-slate-100 pt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <ScoreStepper label="Puissance" value={power} onChange={setPower} max={10} step={0.1} accent="orange" />
            <ScoreStepper label="Précision" value={precision} onChange={setPrecision} max={10} step={0.1} accent="blue" />
            <ScoreStepper label="Difficulté" value={difficulty} onChange={setDifficulty} max={10} step={0.1} accent="purple" />
            <ScoreStepper label="Déductions" value={deductions} onChange={setDeductions} max={5} step={0.1} accent="red" />
          </div>

          <div className="flex items-center justify-between bg-orange-50 border border-orange-200 rounded-xl px-4 py-3">
            <span className="text-sm font-semibold text-orange-700">Score total</span>
            <span className="text-2xl font-black text-orange-700">{total.toFixed(2)}</span>
          </div>

          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Notes juge (optionnel)..."
            rows={2}
            className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-orange-300 resize-none"
          />

          <button
            onClick={handleSave}
            disabled={localSaving || saving}
            className="flex items-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {localSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Enregistrer score
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffLiveMatchResultsPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeDiscipline, setActiveDiscipline] = useState<Discipline>('Kyorugi');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<MatchStatus | 'all'>('all');

  // Kyorugi
  const [kyorugiMatches, setKyorugiMatches] = useState<KyorugiMatch[]>([]);

  // Poomsae
  const [poomsaeRegs, setPoomsaeRegs] = useState<PoomsaeReg[]>([]);
  const [poomsaeRound, setPoomsaeRound] = useState(1);

  // Cassé
  const [casseRegs, setCasseRegs] = useState<CasseReg[]>([]);
  const [casseRound, setCasseRound] = useState(1);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, status')
        .in('status', ['en cours'])
        .order('date_start', { ascending: false })
        .limit(30);
      if (data) setCompetitions(data);
    };
    load();
  }, []);

  // ── Load data when competition or discipline changes ───────────────────────
  const loadData = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    try {
      if (activeDiscipline === 'Kyorugi') {
        const { data } = await supabase
          .from('kyorugi_match_pairings')
          .select('*')
          .eq('competition_id', selectedCompId)
          .order('round_number', { ascending: true })
          .order('match_number', { ascending: true });
        setKyorugiMatches(data || []);
      } else if (activeDiscipline === 'Poomsae') {
        const { data } = await supabase
          .from('poomsae_registrations')
          .select('id, competition_id, athlete_name, club_name, age_category, poomsae_pattern, registration_status')
          .eq('competition_id', selectedCompId)
          .in('registration_status', ['approved', 'confirmed', 'active'])
          .order('athlete_name');
        setPoomsaeRegs(data || []);
      } else if (activeDiscipline === 'Casse') {
        const { data } = await supabase
          .from('casse_registrations')
          .select('id, competition_id, athlete_name, club_name, weight_category, technique_type, registration_status')
          .eq('competition_id', selectedCompId)
          .in('registration_status', ['approved', 'confirmed', 'active'])
          .order('athlete_name');
        setCasseRegs(data || []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCompId, activeDiscipline]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }
    const tableMap: Record<Discipline, string> = {
      Kyorugi: 'kyorugi_match_pairings',
      Poomsae: 'poomsae_judge_scores',
      Casse: 'casse_judge_scores',
    };
    const channel = supabase
      .channel(`live-results-${selectedCompId}-${activeDiscipline}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: tableMap[activeDiscipline],
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        loadData();
      })
      .subscribe(status => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });
    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedCompId, activeDiscipline]);

  // ── Save Kyorugi match ─────────────────────────────────────────────────────
  const saveKyorugiMatch = useCallback(async (
    id: string, pts1: number, pts2: number, pen1: number, pen2: number,
    winnerName: string, status: MatchStatus, notes: string
  ) => {
    setSaving(true);
    try {
      const current = kyorugiMatches.find(m => m.id === id);
      const nowIso = new Date().toISOString();
      const [a1, a2] = await Promise.all([
        current?.athlete1_id ? Promise.resolve(current.athlete1_id) : findAthleteIdByName(supabase, current?.athlete1_name),
        current?.athlete2_id ? Promise.resolve(current.athlete2_id) : findAthleteIdByName(supabase, current?.athlete2_name),
      ]);
      const payload: Record<string, unknown> = {
        score_athlete1: `${pts1}|${pen1}`,
        score_athlete2: `${pts2}|${pen2}`,
        winner_name: winnerName,
        status,
        notes,
        updated_at: nowIso,
      };
      if (a1) payload.athlete1_id = a1;
      if (a2) payload.athlete2_id = a2;
      if (status === 'in_progress' && !current?.started_at) payload.started_at = nowIso;
      if (status === 'completed') payload.ended_at = nowIso;
      const { error } = await supabase
        .from('kyorugi_match_pairings')
        .update(payload)
        .eq('id', id);
      if (error) throw error;
      addToast('Résultat Kyorugi enregistré', 'success');
      await loadData();
    } catch {
      addToast('Erreur lors de l\'enregistrement', 'error');
    } finally {
      setSaving(false);
    }
  }, [selectedCompId, loadData, kyorugiMatches]);

  const logKyorugiEvent = useCallback(async (match: KyorugiMatch, ev: BoutEventInput) => {
    const errMsg = await insertBoutEvent(
      supabase,
      {
        pairingId: match.id,
        competitionId: match.competition_id,
        redAthleteId: match.athlete1_id,
        redAthleteName: match.athlete1_name,
        blueAthleteId: match.athlete2_id,
        blueAthleteName: match.athlete2_name,
      },
      ev,
      { id: user?.id ?? null, name: user?.email ?? null },
    );
    if (errMsg) addToast(errMsg, 'error');
  }, [supabase, user, addToast]);

  // ── Save Poomsae score ─────────────────────────────────────────────────────
  const savePoomsaeScore = useCallback(async (
    regId: string, round: number,
    scores: { technique: number; presentation: number; accuracy: number; deductions: number; notes: string }
  ) => {
    setSaving(true);
    try {
      const payload: Omit<PoomsaeScore, 'id'> = {
        registration_id: regId,
        round_number: round,
        judge_number: 1,
        judge_name: user?.email || 'Staff',
        score_accuracy: scores.accuracy,
        score_presentation: scores.presentation,
        technique_quality: scores.technique,
        deductions: scores.deductions,
        judge_notes: scores.notes,
        is_locked: false,
      };
      const { error } = await supabase.from('poomsae_judge_scores').upsert(payload, {
        onConflict: 'registration_id,round_number,judge_number',
      });
      if (error) throw error;
      addToast('Score Poomsae enregistré', 'success');
    } catch {
      addToast('Erreur lors de l\'enregistrement', 'error');
    } finally {
      setSaving(false);
    }
  }, [user]);

  // ── Save Cassé score ───────────────────────────────────────────────────────
  const saveCasseScore = useCallback(async (
    regId: string, round: number,
    scores: { power: number; precision: number; difficulty: number; deductions: number; notes: string }
  ) => {
    setSaving(true);
    try {
      const roundLabel = ROUNDS_CASSE.find(r => r.number === round)?.label || '';
      const payload: Omit<CasseScore, 'id'> = {
        registration_id: regId,
        round_number: round,
        round_label: roundLabel,
        judge_number: 1,
        judge_name: user?.email || 'Staff',
        technique_power: scores.power,
        score_presentation: scores.precision,
        board_difficulty_score: scores.difficulty,
        deductions: scores.deductions,
        judge_notes: scores.notes,
        is_locked: false,
        score_technique: scores.power,
        technique_execution: scores.precision,
        technique_speed: scores.difficulty,
        board_feedback: scores.notes,
      };
      const { error } = await supabase.from('casse_judge_scores').upsert(payload, {
        onConflict: 'registration_id,round_number,judge_number',
      });
      if (error) throw error;
      addToast('Score Cassé enregistré', 'success');
    } catch {
      addToast('Erreur lors de l\'enregistrement', 'error');
    } finally {
      setSaving(false);
    }
  }, [user]);

  // ── Filtered data ──────────────────────────────────────────────────────────
  const filteredKyorugi = kyorugiMatches.filter(m => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q || m.athlete1_name.toLowerCase().includes(q) || m.athlete2_name.toLowerCase().includes(q) || m.weight_category.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const filteredPoomsae = poomsaeRegs.filter(r => {
    const q = searchQuery.toLowerCase();
    return !q || r.athlete_name.toLowerCase().includes(q) || r.club_name.toLowerCase().includes(q);
  });

  const filteredCasse = casseRegs.filter(r => {
    const q = searchQuery.toLowerCase();
    return !q || r.athlete_name.toLowerCase().includes(q) || r.club_name.toLowerCase().includes(q);
  });

  // ── Stats ──────────────────────────────────────────────────────────────────
  const kyorugiStats = {
    total: kyorugiMatches.length,
    pending: kyorugiMatches.filter(m => m.status === 'pending').length,
    inProgress: kyorugiMatches.filter(m => m.status === 'in_progress').length,
    completed: kyorugiMatches.filter(m => m.status === 'completed').length,
  };

  const cfg = DISCIPLINE_CONFIG[activeDiscipline];

  if (guardLoading || !isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
              <Trophy size={24} className="text-amber-500" />
              Résultats Matchs en Direct
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">Enregistrement temps réel — Kyorugi, Poomsae & Cassé</p>
          </div>
          <div className="flex items-center gap-2">
            {realtimeConnected ? (
              <span className="flex items-center gap-1.5 text-xs font-semibold text-green-700 bg-green-100 border border-green-200 px-3 py-1.5 rounded-full">
                <Wifi size={12} /> Temps réel actif
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-full">
                <WifiOff size={12} /> Hors ligne
              </span>
            )}
            <button
              onClick={loadData}
              disabled={loading || !selectedCompId}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold rounded-xl transition-colors disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* Competition selector */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            Compétition active
          </label>
          <select
            value={selectedCompId}
            onChange={e => setSelectedCompId(e.target.value)}
            className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
          >
            <option value="">— Sélectionner une compétition —</option>
            {competitions.map(c => (
              <option key={c.id} value={c.id}>
                {c.name} {c.city ? `· ${c.city}` : ''} {c.date_start ? `(${new Date(c.date_start).toLocaleDateString('fr-FR')})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Discipline tabs */}
        <div className="flex gap-2 flex-wrap">
          {(['Kyorugi', 'Poomsae', 'Casse'] as Discipline[]).map(d => {
            const dc = DISCIPLINE_CONFIG[d];
            const isActive = activeDiscipline === d;
            return (
              <button
                key={d}
                onClick={() => { setActiveDiscipline(d); setSearchQuery(''); setStatusFilter('all'); }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-all ${
                  isActive
                    ? `${dc.bg} ${dc.border} ${dc.color} shadow-sm`
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {dc.icon}
                {dc.label}
              </button>
            );
          })}
        </div>

        {/* KPI strip — Kyorugi only */}
        {activeDiscipline === 'Kyorugi' && selectedCompId && (
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: 'Total', value: kyorugiStats.total, color: 'text-slate-700', bg: 'bg-white' },
              { label: 'En attente', value: kyorugiStats.pending, color: 'text-slate-600', bg: 'bg-white' },
              { label: 'En cours', value: kyorugiStats.inProgress, color: 'text-amber-700', bg: 'bg-amber-50' },
              { label: 'Terminés', value: kyorugiStats.completed, color: 'text-green-700', bg: 'bg-green-50' },
            ].map(s => (
              <div key={s.label} className={`${s.bg} border border-slate-200 rounded-2xl p-3 text-center`}>
                <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
                <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Round selector — Poomsae / Cassé */}
        {activeDiscipline === 'Poomsae' && selectedCompId && (
          <div className="flex gap-2 flex-wrap">
            {ROUNDS_POOMSAE.map(r => (
              <button
                key={r.number}
                onClick={() => setPoomsaeRound(r.number)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${
                  poomsaeRound === r.number
                    ? 'bg-violet-600 border-violet-600 text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}

        {activeDiscipline === 'Casse' && selectedCompId && (
          <div className="flex gap-2 flex-wrap">
            {ROUNDS_CASSE.map(r => (
              <button
                key={r.number}
                onClick={() => setCasseRound(r.number)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${
                  casseRound === r.number
                    ? 'bg-orange-600 border-orange-600 text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}

        {/* Search + filter bar */}
        {selectedCompId && (
          <div className="flex gap-3 flex-wrap">
            <div className="relative flex-1 min-w-48">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Rechercher athlète, catégorie..."
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              />
            </div>
            {activeDiscipline === 'Kyorugi' && (
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as MatchStatus | 'all')}
                className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Tous statuts</option>
                <option value="pending">En attente</option>
                <option value="in_progress">En cours</option>
                <option value="completed">Terminés</option>
              </select>
            )}
          </div>
        )}

        {/* Content */}
        {!selectedCompId ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
            <Trophy size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500 font-semibold">Sélectionnez une compétition pour commencer</p>
            <p className="text-sm text-slate-400 mt-1">Les matchs et inscriptions actifs s'afficheront ici</p>
          </div>
        ) : loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 flex items-center justify-center gap-3">
            <Loader2 size={20} className="animate-spin text-primary-500" />
            <span className="text-slate-500">Chargement...</span>
          </div>
        ) : (
          <>
            {/* Kyorugi */}
            {activeDiscipline === 'Kyorugi' && (
              <div className="space-y-3">
                {filteredKyorugi.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                    <Swords size={36} className="mx-auto text-red-200 mb-3" />
                    <p className="text-slate-500 font-semibold">Aucun match Kyorugi trouvé</p>
                    <p className="text-sm text-slate-400 mt-1">Les appariements apparaîtront ici une fois générés</p>
                  </div>
                ) : (
                  filteredKyorugi.map(match => (
                    <KyorugiMatchCard
                      key={match.id}
                      match={match}
                      onSave={saveKyorugiMatch}
                      onLogEvent={logKyorugiEvent}
                      saving={saving}
                    />
                  ))
                )}
              </div>
            )}

            {/* Poomsae */}
            {activeDiscipline === 'Poomsae' && (
              <div className="space-y-3">
                {filteredPoomsae.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                    <Star size={36} className="mx-auto text-violet-200 mb-3" />
                    <p className="text-slate-500 font-semibold">Aucun athlète Poomsae trouvé</p>
                    <p className="text-sm text-slate-400 mt-1">Les inscriptions approuvées apparaîtront ici</p>
                  </div>
                ) : (
                  filteredPoomsae.map(reg => (
                    <PoomsaeAthleteCard
                      key={reg.id}
                      reg={reg}
                      activeRound={poomsaeRound}
                      onSave={savePoomsaeScore}
                      saving={saving}
                    />
                  ))
                )}
              </div>
            )}

            {/* Cassé */}
            {activeDiscipline === 'Casse' && (
              <div className="space-y-3">
                {filteredCasse.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                    <Zap size={36} className="mx-auto text-orange-200 mb-3" />
                    <p className="text-slate-500 font-semibold">Aucun athlète Cassé trouvé</p>
                    <p className="text-sm text-slate-400 mt-1">Les inscriptions approuvées apparaîtront ici</p>
                  </div>
                ) : (
                  filteredCasse.map(reg => (
                    <CasseAthleteCard
                      key={reg.id}
                      reg={reg}
                      activeRound={casseRound}
                      onSave={saveCasseScore}
                      saving={saving}
                    />
                  ))
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
