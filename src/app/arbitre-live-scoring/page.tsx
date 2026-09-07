'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRefereeGuard } from '@/hooks/useRefereeGuard';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { Shield, Swords, Star, Zap, Plus, Minus, Save, RefreshCw, Wifi, WifiOff, AlertTriangle, CheckCircle2, Flag, X, Crown, RotateCcw, Play, Pause, Send, Layers, Activity } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type BoutWinner = 'red' | 'blue' | 'draw' | 'none';
type DecisionType = 'points' | 'gam_jeom' | 'superiority' | 'disqualification' | 'withdrawal' | 'knockout';

interface Competition { id: string; name: string; discipline?: string; }
interface MatchPairing {
  id: string;
  competition_id: string;
  category_name?: string;
  athlete_red?: string;
  athlete_blue?: string;
  athlete_name?: string;
  club?: string;
  round_name?: string;
  tatami_number?: number;
  status?: string;
}

interface KyorugiState {
  red_score: number; blue_score: number;
  red_gam_jeom: number; blue_gam_jeom: number;
  red_punch: number; red_kick_body: number; red_kick_head: number;
  blue_punch: number; blue_kick_body: number; blue_kick_head: number;
  round: number; time_remaining: number; is_running: boolean;
  winner: BoutWinner; decision: DecisionType; notes: string;
}

interface PoomsaeScore {
  athlete_name: string; club: string; poomsae_name: string;
  accuracy: number; presentation: number; deduction: number;
}

interface CasseAttempt {
  athlete_name: string; club: string; technique: string;
  board_thickness: string; boards_broken: number; boards_attempted: number;
  power_score: number; technique_score: number; success: boolean; notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const GAM_JEOM_DISQ = 10;
const PUNCH_PTS = 1;
const KICK_BODY_PTS = 2;
const KICK_HEAD_PTS = 3;

const DECISION_LABELS: Record<DecisionType, string> = {
  points: 'Points', gam_jeom: 'Gam-Jeom',
  superiority: 'Supériorité technique', disqualification: 'Disqualification',
  withdrawal: 'Abandon', knockout: 'KO / Blessure',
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

function defaultKyorugi(): KyorugiState {
  return {
    red_score: 0, blue_score: 0, red_gam_jeom: 0, blue_gam_jeom: 0,
    red_punch: 0, red_kick_body: 0, red_kick_head: 0,
    blue_punch: 0, blue_kick_body: 0, blue_kick_head: 0,
    round: 1, time_remaining: 120, is_running: false,
    winner: 'none', decision: 'points', notes: '',
  };
}

function defaultPoomsae(): PoomsaeScore {
  return { athlete_name: '', club: '', poomsae_name: '', accuracy: 0, presentation: 0, deduction: 0 };
}

function defaultCasse(): CasseAttempt {
  return {
    athlete_name: '', club: '', technique: TECHNIQUES_CASSE[0],
    board_thickness: BOARD_THICKNESSES[0], boards_broken: 0, boards_attempted: 1,
    power_score: 0, technique_score: 0, success: false, notes: '',
  };
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function NumInput({ label, value, onChange, min = 0, max, step = 1, disabled }: {
  label: string; value: number; onChange: (v: number) => void;
  min?: number; max?: number; step?: number; disabled?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide text-center leading-tight">{label}</span>
      <div className="flex items-center gap-1.5">
        <button onClick={() => onChange(Math.max(min, value - step))} disabled={disabled || value <= min}
          className="w-8 h-8 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center font-bold disabled:opacity-40 touch-manipulation transition-colors">
          <Minus size={12} />
        </button>
        <span className="w-10 text-center text-xl font-black text-slate-800">{value}</span>
        <button onClick={() => onChange(max !== undefined ? Math.min(max, value + step) : value + step)} disabled={disabled}
          className="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-800 text-white flex items-center justify-center font-bold disabled:opacity-40 touch-manipulation transition-colors">
          <Plus size={12} />
        </button>
      </div>
    </div>
  );
}

// ─── Kyorugi Panel ────────────────────────────────────────────────────────────
function KyorugiPanel({ pairing, onSubmit, saving }: {
  pairing: MatchPairing | null; onSubmit: (data: KyorugiState) => void; saving: boolean;
}) {
  const [state, setState] = useState<KyorugiState>(defaultKyorugi());
  const [showConfirm, setShowConfirm] = useState(false);
  const [autoAlert, setAutoAlert] = useState<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const syncScore = useCallback((s: KyorugiState): KyorugiState => ({
    ...s,
    red_score: s.red_punch * PUNCH_PTS + s.red_kick_body * KICK_BODY_PTS + s.red_kick_head * KICK_HEAD_PTS,
    blue_score: s.blue_punch * PUNCH_PTS + s.blue_kick_body * KICK_BODY_PTS + s.blue_kick_head * KICK_HEAD_PTS,
  }), []);

  const update = useCallback((patch: Partial<KyorugiState>) => {
    setState(prev => {
      const next = syncScore({ ...prev, ...patch });
      // Auto disqualification
      if (next.red_gam_jeom >= GAM_JEOM_DISQ) {
        setAutoAlert(`🔴 Rouge disqualifié — ${GAM_JEOM_DISQ} Gam-Jeom atteints`);
        return { ...next, winner: 'blue', decision: 'disqualification' };
      }
      if (next.blue_gam_jeom >= GAM_JEOM_DISQ) {
        setAutoAlert(`🔵 Bleu disqualifié — ${GAM_JEOM_DISQ} Gam-Jeom atteints`);
        return { ...next, winner: 'red', decision: 'disqualification' };
      }
      // Technical superiority
      const gap = Math.abs(next.red_score - next.blue_score);
      if (gap >= 12) {
        const w: BoutWinner = next.red_score > next.blue_score ? 'red' : 'blue';
        setAutoAlert(`Supériorité technique — écart de ${gap} points`);
        return { ...next, winner: w, decision: 'superiority' };
      }
      return next;
    });
  }, [syncScore]);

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

  const redName = pairing?.athlete_red || 'Rouge';
  const blueName = pairing?.athlete_blue || 'Bleu';
  const timerColor = state.time_remaining <= 30 ? 'text-red-500' : state.time_remaining <= 60 ? 'text-amber-500' : 'text-white';

  return (
    <div className="space-y-4">
      {autoAlert && (
        <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-300 rounded-xl">
          <AlertTriangle size={16} className="text-amber-600 flex-shrink-0" />
          <span className="text-sm font-bold text-amber-800 flex-1">{autoAlert}</span>
          <button onClick={() => setAutoAlert(null)} className="p-1 rounded-lg hover:bg-amber-100 text-amber-500 touch-manipulation"><X size={14} /></button>
        </div>
      )}

      {/* Timer */}
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-4 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-4">
          <div className="bg-slate-700/60 rounded-xl px-3 py-2">
            <div className="text-xs font-semibold text-slate-400 mb-0.5">Round</div>
            <div className="flex items-center gap-1.5">
              <button onClick={() => update({ round: Math.max(1, state.round - 1) })} className="text-slate-400 hover:text-white touch-manipulation"><Minus size={12} /></button>
              <span className="text-white font-black text-lg w-5 text-center">{state.round}</span>
              <button onClick={() => update({ round: Math.min(4, state.round + 1) })} className="text-slate-400 hover:text-white touch-manipulation"><Plus size={12} /></button>
            </div>
          </div>
          <div>
            <div className={`text-5xl font-black tabular-nums tracking-tight ${timerColor}`}>{formatTime(state.time_remaining)}</div>
            <div className="text-xs text-slate-500 mt-0.5">Temps restant</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => update({ is_running: !state.is_running })}
            className={`h-14 w-14 rounded-2xl flex items-center justify-center font-bold transition-all touch-manipulation shadow-md ${state.is_running ? 'bg-amber-500 hover:bg-amber-400 text-white' : 'bg-emerald-500 hover:bg-emerald-400 text-white'}`}>
            {state.is_running ? <Pause size={22} /> : <Play size={22} />}
          </button>
          <button onClick={() => update({ time_remaining: 120, is_running: false })}
            className="h-14 w-14 rounded-2xl bg-slate-700 hover:bg-slate-600 text-slate-300 flex items-center justify-center touch-manipulation transition-colors">
            <RotateCcw size={18} />
          </button>
        </div>
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-3 gap-3">
        {/* Red */}
        <div className="bg-gradient-to-b from-red-50 to-red-100/50 border border-red-200 rounded-2xl p-4 space-y-3">
          <div className="text-center">
            <div className="text-xs font-bold text-red-500 uppercase tracking-wide mb-1 truncate">🔴 {redName}</div>
            <div className="text-5xl font-black text-red-600 tabular-nums">{state.red_score}</div>
            <div className="text-xs text-red-400 mt-1 font-semibold">GJ: {state.red_gam_jeom}</div>
          </div>
          <div className="space-y-2 pt-2 border-t border-red-200">
            <div className="text-xs font-bold text-red-500 text-center">Frappes</div>
            <NumInput label={`Poing +${PUNCH_PTS}pt`} value={state.red_punch} onChange={v => update({ red_punch: v })} />
            <NumInput label={`Corps +${KICK_BODY_PTS}pts`} value={state.red_kick_body} onChange={v => update({ red_kick_body: v })} />
            <NumInput label={`Tête +${KICK_HEAD_PTS}pts`} value={state.red_kick_head} onChange={v => update({ red_kick_head: v })} />
          </div>
          <div className="pt-2 border-t border-red-200">
            <div className="text-xs font-bold text-red-500 text-center mb-1">Gam-Jeom</div>
            <NumInput label="Pénalités" value={state.red_gam_jeom} onChange={v => update({ red_gam_jeom: v })} max={GAM_JEOM_DISQ} />
          </div>
        </div>

        {/* Center */}
        <div className="flex flex-col items-center justify-center gap-3">
          <div className="text-xl font-black text-slate-300">VS</div>
          <div className="w-full space-y-1.5">
            <div className="text-xs font-semibold text-slate-500 text-center">Vainqueur</div>
            {(['red', 'blue', 'draw'] as BoutWinner[]).map(w => (
              <button key={w} onClick={() => update({ winner: w })}
                className={`w-full py-2 rounded-xl text-xs font-bold border transition-all touch-manipulation ${state.winner === w
                  ? w === 'red' ? 'bg-red-500 text-white border-red-500 shadow-md' : w === 'blue' ? 'bg-blue-500 text-white border-blue-500 shadow-md' : 'bg-slate-600 text-white border-slate-600 shadow-md'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                {w === 'red' ? '🔴 Rouge' : w === 'blue' ? '🔵 Bleu' : '🤝 Nul'}
              </button>
            ))}
          </div>
          <div className="w-full">
            <div className="text-xs font-semibold text-slate-500 text-center mb-1">Décision</div>
            <select value={state.decision} onChange={e => update({ decision: e.target.value as DecisionType })}
              className="w-full px-2 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300">
              {Object.entries(DECISION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        </div>

        {/* Blue */}
        <div className="bg-gradient-to-b from-blue-50 to-blue-100/50 border border-blue-200 rounded-2xl p-4 space-y-3">
          <div className="text-center">
            <div className="text-xs font-bold text-blue-500 uppercase tracking-wide mb-1 truncate">🔵 {blueName}</div>
            <div className="text-5xl font-black text-blue-600 tabular-nums">{state.blue_score}</div>
            <div className="text-xs text-blue-400 mt-1 font-semibold">GJ: {state.blue_gam_jeom}</div>
          </div>
          <div className="space-y-2 pt-2 border-t border-blue-200">
            <div className="text-xs font-bold text-blue-500 text-center">Frappes</div>
            <NumInput label={`Poing +${PUNCH_PTS}pt`} value={state.blue_punch} onChange={v => update({ blue_punch: v })} />
            <NumInput label={`Corps +${KICK_BODY_PTS}pts`} value={state.blue_kick_body} onChange={v => update({ blue_kick_body: v })} />
            <NumInput label={`Tête +${KICK_HEAD_PTS}pts`} value={state.blue_kick_head} onChange={v => update({ blue_kick_head: v })} />
          </div>
          <div className="pt-2 border-t border-blue-200">
            <div className="text-xs font-bold text-blue-500 text-center mb-1">Gam-Jeom</div>
            <NumInput label="Pénalités" value={state.blue_gam_jeom} onChange={v => update({ blue_gam_jeom: v })} max={GAM_JEOM_DISQ} />
          </div>
        </div>
      </div>

      {/* Notes */}
      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Notes arbitre</label>
        <textarea rows={2} value={state.notes} onChange={e => setState(s => ({ ...s, notes: e.target.value }))}
          placeholder="Observations, incidents, protestations..."
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none bg-white" />
      </div>

      <button onClick={() => setShowConfirm(true)} disabled={saving || state.winner === 'none'}
        className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg hover:shadow-xl transition-all touch-manipulation">
        {saving ? <RefreshCw size={18} className="animate-spin" /> : <Send size={18} />}
        Soumettre le résultat Kyorugi
      </button>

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
                  <div className="text-xs font-semibold text-red-600 mb-1 truncate">🔴 {redName}</div>
                  <div className="text-3xl font-black text-red-600">{state.red_score}</div>
                  {state.red_gam_jeom > 0 && <div className="text-xs text-red-400">GJ: {state.red_gam_jeom}</div>}
                </div>
                <div className="flex items-center justify-center"><span className="text-2xl font-black text-slate-300">—</span></div>
                <div className="text-center">
                  <div className="text-xs font-semibold text-blue-600 mb-1 truncate">🔵 {blueName}</div>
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
              <button onClick={() => { setShowConfirm(false); onSubmit(state); }} disabled={saving}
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
function PoomsaePanel({ pairing, onSubmit, saving }: {
  pairing: MatchPairing | null; onSubmit: (scores: PoomsaeScore[]) => void; saving: boolean;
}) {
  const [athletes, setAthletes] = useState<PoomsaeScore[]>([defaultPoomsae()]);
  const [errors, setErrors] = useState<string[]>([]);

  const updateAthlete = (idx: number, patch: Partial<PoomsaeScore>) =>
    setAthletes(prev => prev.map((a, i) => i === idx ? { ...a, ...patch } : a));

  const handleSubmit = () => {
    const allErrors: string[] = [];
    athletes.forEach((a, i) => {
      if (!a.athlete_name.trim()) allErrors.push(`Athlète ${i + 1}: Nom requis`);
      if (a.accuracy < 0 || a.accuracy > 10) allErrors.push(`Athlète ${i + 1}: Précision entre 0 et 10`);
      if (a.presentation < 0 || a.presentation > 10) allErrors.push(`Athlète ${i + 1}: Présentation entre 0 et 10`);
    });
    if (allErrors.length > 0) { setErrors(allErrors); return; }
    setErrors([]);
    onSubmit(athletes);
  };

  const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-300 bg-white';

  return (
    <div className="space-y-4">
      {athletes.map((a, idx) => {
        const finalScore = a.accuracy + a.presentation - a.deduction;
        return (
          <div key={idx} className="bg-gradient-to-b from-purple-50 to-purple-100/30 border border-purple-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-purple-600 text-white text-xs font-black flex items-center justify-center">{idx + 1}</div>
                <span className="text-sm font-bold text-purple-800">Athlète {idx + 1}</span>
              </div>
              {athletes.length > 1 && (
                <button onClick={() => setAthletes(prev => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 rounded-lg hover:bg-purple-200 text-purple-500 touch-manipulation"><X size={14} /></button>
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
              <span className={`text-2xl font-black ${finalScore >= 0 ? 'text-purple-700' : 'text-red-600'}`}>{finalScore.toFixed(2)}</span>
            </div>
          </div>
        );
      })}

      <button onClick={() => setAthletes(prev => [...prev, defaultPoomsae()])}
        className="w-full py-3 rounded-xl border-2 border-dashed border-purple-300 text-purple-600 text-sm font-semibold hover:bg-purple-50 flex items-center justify-center gap-2 touch-manipulation transition-colors">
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

// ─── Cassé Panel ──────────────────────────────────────────────────────────────
function CassePanel({ pairing, onSubmit, saving }: {
  pairing: MatchPairing | null; onSubmit: (attempts: CasseAttempt[]) => void; saving: boolean;
}) {
  const [attempts, setAttempts] = useState<CasseAttempt[]>([defaultCasse()]);
  const [errors, setErrors] = useState<string[]>([]);

  const updateAttempt = (idx: number, patch: Partial<CasseAttempt>) =>
    setAttempts(prev => prev.map((a, i) => i === idx ? { ...a, ...patch } : a));

  const handleSubmit = () => {
    const allErrors: string[] = [];
    attempts.forEach((a, i) => {
      if (!a.athlete_name.trim()) allErrors.push(`Tentative ${i + 1}: Nom requis`);
      if (a.boards_broken > a.boards_attempted) allErrors.push(`Tentative ${i + 1}: Planches cassées > tentées`);
      if (a.power_score < 0 || a.power_score > 10) allErrors.push(`Tentative ${i + 1}: Score puissance entre 0 et 10`);
      if (a.technique_score < 0 || a.technique_score > 10) allErrors.push(`Tentative ${i + 1}: Score technique entre 0 et 10`);
    });
    if (allErrors.length > 0) { setErrors(allErrors); return; }
    setErrors([]);
    onSubmit(attempts);
  };

  const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-orange-300 bg-white';
  const selectCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-orange-300';

  return (
    <div className="space-y-4">
      {attempts.map((a, idx) => {
        const totalScore = a.power_score + a.technique_score;
        const breakRate = a.boards_attempted > 0 ? Math.round((a.boards_broken / a.boards_attempted) * 100) : 0;
        return (
          <div key={idx} className="bg-gradient-to-b from-orange-50 to-orange-100/30 border border-orange-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-orange-600 text-white text-xs font-black flex items-center justify-center">{idx + 1}</div>
                <span className="text-sm font-bold text-orange-800">Tentative {idx + 1}</span>
              </div>
              {attempts.length > 1 && (
                <button onClick={() => setAttempts(prev => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 rounded-lg hover:bg-orange-200 text-orange-500 touch-manipulation"><X size={14} /></button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nom *</label>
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
                <select className={selectCls} value={a.technique} onChange={e => updateAttempt(idx, { technique: e.target.value })}>
                  {TECHNIQUES_CASSE.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Épaisseur planches</label>
                <select className={selectCls} value={a.board_thickness} onChange={e => updateAttempt(idx, { board_thickness: e.target.value })}>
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
                <label className="block text-xs font-semibold text-slate-600 mb-1">Score Puissance (0–10)</label>
                <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                  value={a.power_score || ''} onChange={e => updateAttempt(idx, { power_score: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Score Technique (0–10)</label>
                <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                  value={a.technique_score || ''} onChange={e => updateAttempt(idx, { technique_score: parseFloat(e.target.value) || 0 })} />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={a.success} onChange={e => updateAttempt(idx, { success: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-300" />
                <span className="text-sm font-semibold text-slate-700">Tentative réussie</span>
              </label>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
              <input className={inputCls} placeholder="Observations..." value={a.notes}
                onChange={e => updateAttempt(idx, { notes: e.target.value })} />
            </div>
            <div className="bg-white rounded-xl p-3 grid grid-cols-2 gap-3 border border-orange-200">
              <div className="text-center">
                <div className="text-xs font-semibold text-orange-600">Score total</div>
                <div className="text-2xl font-black text-orange-700">{totalScore.toFixed(1)}</div>
              </div>
              <div className="text-center">
                <div className="text-xs font-semibold text-orange-600">Taux de casse</div>
                <div className={`text-2xl font-black ${breakRate === 100 ? 'text-emerald-600' : breakRate >= 50 ? 'text-amber-600' : 'text-red-600'}`}>{breakRate}%</div>
              </div>
            </div>
          </div>
        );
      })}

      <button onClick={() => setAttempts(prev => [...prev, defaultCasse()])}
        className="w-full py-3 rounded-xl border-2 border-dashed border-orange-300 text-orange-600 text-sm font-semibold hover:bg-orange-50 flex items-center justify-center gap-2 touch-manipulation transition-colors">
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
        Soumettre les scores Cassé
      </button>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ArbitreLiveScoringPage() {
  const { isAuthorized, isLoading: guardLoading } = useRefereeGuard();
  const { user, profile } = useAuth();
  const { activeCompetition } = useActiveCompetition();
  const { showToast } = useToast();
  const supabase = createClient();

  const [discipline, setDiscipline] = useState<Discipline>('kyorugi');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [pairings, setPairings] = useState<MatchPairing[]>([]);
  const [selectedPairing, setSelectedPairing] = useState<MatchPairing | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingPairings, setLoadingPairings] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [submittedCount, setSubmittedCount] = useState(0);
  const [showSuccess, setShowSuccess] = useState(false);

  // Online status
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); };
  }, []);

  // Load competitions
  useEffect(() => {
    const load = async () => {
      setLoadingComps(true);
      try {
        const { data } = await supabase
          .from('competitions')
          .select('id, name')
          .order('created_at', { ascending: false })
          .limit(20);
        if (data) {
          setCompetitions(data);
          if (activeCompetition?.id) {
            setSelectedCompId(activeCompetition.id);
          } else if (data.length > 0) {
            setSelectedCompId(data[0].id);
          }
        }
      } catch {
        // silent
      } finally {
        setLoadingComps(false);
      }
    };
    load();
  }, [activeCompetition]);

  // Load pairings based on discipline + competition
  useEffect(() => {
    if (!selectedCompId) { setPairings([]); return; }
    const load = async () => {
      setLoadingPairings(true);
      setPairings([]);
      setSelectedPairing(null);
      try {
        let data: MatchPairing[] | null = null;
        if (discipline === 'kyorugi') {
          const { data: d } = await supabase
            .from('kyorugi_match_pairings')
            .select('id, competition_id, category_name, athlete_red, athlete_blue, round_name, tatami_number, status')
            .eq('competition_id', selectedCompId)
            .order('created_at', { ascending: true })
            .limit(50);
          data = d as MatchPairing[] | null;
        } else if (discipline === 'poomsae') {
          const { data: d } = await supabase
            .from('poomsae_match_pairings')
            .select('id, competition_id, category_name, athlete_red, athlete_blue, round_name, tatami_number, status')
            .eq('competition_id', selectedCompId)
            .order('created_at', { ascending: true })
            .limit(50);
          data = d as MatchPairing[] | null;
        } else {
          const { data: d } = await supabase
            .from('casse_match_pairings')
            .select('id, competition_id, category_name, athlete_red, athlete_blue, round_name, tatami_number, status')
            .eq('competition_id', selectedCompId)
            .order('created_at', { ascending: true })
            .limit(50);
          data = d as MatchPairing[] | null;
        }
        setPairings(data || []);
      } catch {
        // silent
      } finally {
        setLoadingPairings(false);
      }
    };
    load();
  }, [discipline, selectedCompId]);

  // Submit Kyorugi
  const handleKyorugiSubmit = async (state: KyorugiState) => {
    setSaving(true);
    try {
      const payload = {
        competition_id: selectedCompId || null,
        pairing_id: selectedPairing?.id || null,
        category_name: selectedPairing?.category_name || null,
        red_athlete: selectedPairing?.athlete_red || null,
        blue_athlete: selectedPairing?.athlete_blue || null,
        red_score: state.red_score,
        blue_score: state.blue_score,
        red_gam_jeom: state.red_gam_jeom,
        blue_gam_jeom: state.blue_gam_jeom,
        round_number: state.round,
        winner: state.winner === 'none' ? null : state.winner,
        decision_type: state.decision,
        notes: state.notes || null,
        submitted_by: user?.id || null,
        submitted_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('referee_bouts').insert(payload);
      if (error) throw error;
      setSubmittedCount(c => c + 1);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      showToast('Résultat Kyorugi soumis avec succès', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la soumission';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Submit Poomsae
  const handlePoomsaeSubmit = async (scores: PoomsaeScore[]) => {
    setSaving(true);
    try {
      const rows = scores.map(s => ({
        competition_id: selectedCompId || null,
        pairing_id: selectedPairing?.id || null,
        category_name: selectedPairing?.category_name || null,
        athlete_name: s.athlete_name,
        club: s.club || null,
        poomsae_name: s.poomsae_name || null,
        accuracy_score: s.accuracy,
        presentation_score: s.presentation,
        deduction: s.deduction,
        final_score: s.accuracy + s.presentation - s.deduction,
        submitted_by: user?.id || null,
        submitted_at: new Date().toISOString(),
      }));
      const { error } = await supabase.from('referee_poomsae_scores').insert(rows);
      if (error) throw error;
      setSubmittedCount(c => c + scores.length);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      showToast(`${scores.length} score(s) Poomsae soumis`, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la soumission';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Submit Cassé
  const handleCasseSubmit = async (attempts: CasseAttempt[]) => {
    setSaving(true);
    try {
      const rows = attempts.map(a => ({
        competition_id: selectedCompId || null,
        pairing_id: selectedPairing?.id || null,
        category_name: selectedPairing?.category_name || null,
        athlete_name: a.athlete_name,
        club: a.club || null,
        technique: a.technique,
        board_thickness: a.board_thickness,
        boards_broken: a.boards_broken,
        boards_attempted: a.boards_attempted,
        power_score: a.power_score,
        technique_score: a.technique_score,
        total_score: a.power_score + a.technique_score,
        success: a.success,
        notes: a.notes || null,
        submitted_by: user?.id || null,
        submitted_at: new Date().toISOString(),
      }));
      const { error } = await supabase.from('referee_casse_scores').insert(rows);
      if (error) throw error;
      setSubmittedCount(c => c + attempts.length);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      showToast(`${attempts.length} tentative(s) Cassé soumise(s)`, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la soumission';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw size={28} className="animate-spin text-[#1e3a5f]" />
          <span className="text-sm font-semibold text-slate-500">Vérification des accès...</span>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  const disciplineTabs: { key: Discipline; label: string; icon: React.ReactNode; color: string; activeColor: string }[] = [
    { key: 'kyorugi', label: 'Kyorugi', icon: <Swords size={16} />, color: 'text-blue-600', activeColor: 'bg-blue-600 text-white' },
    { key: 'poomsae', label: 'Poomsae', icon: <Star size={16} />, color: 'text-purple-600', activeColor: 'bg-purple-600 text-white' },
    { key: 'casse', label: 'Cassé', icon: <Zap size={16} />, color: 'text-orange-600', activeColor: 'bg-orange-600 text-white' },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center shadow-md">
                <Shield size={18} className="text-white" />
              </div>
              <div>
                <h1 className="text-xl font-black text-slate-900 leading-tight">Saisie Scores — Arbitre</h1>
                <p className="text-xs text-slate-500">Kyorugi · Poomsae · Cassé en temps réel</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold ${isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
              {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isOnline ? 'En ligne' : 'Hors ligne'}
            </div>
            {submittedCount > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700">
                <CheckCircle2 size={12} className="text-emerald-500" />
                {submittedCount} soumis
              </div>
            )}
          </div>
        </div>

        <ActiveCompetitionBadge />

        {/* Success banner */}
        {showSuccess && (
          <div className="flex items-center gap-3 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl">
            <CheckCircle2 size={20} className="text-emerald-500 flex-shrink-0" />
            <span className="text-sm font-bold text-emerald-800">Score soumis avec succès !</span>
          </div>
        )}

        {/* Competition selector */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <label className="block text-xs font-bold text-slate-600 uppercase tracking-wide mb-2">Compétition</label>
          {loadingComps ? (
            <div className="h-10 bg-slate-100 rounded-xl animate-pulse" />
          ) : (
            <select value={selectedCompId} onChange={e => setSelectedCompId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 font-medium">
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </div>

        {/* Discipline tabs */}
        <div className="bg-white rounded-2xl border border-slate-200 p-1.5 shadow-sm flex gap-1">
          {disciplineTabs.map(tab => (
            <button key={tab.key} onClick={() => setDiscipline(tab.key)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-bold transition-all touch-manipulation ${discipline === tab.key ? tab.activeColor + ' shadow-md' : 'text-slate-500 hover:bg-slate-50'}`}>
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.label.slice(0, 3)}</span>
            </button>
          ))}
        </div>

        {/* Pairing selector */}
        {selectedCompId && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Match / Passage</label>
              {loadingPairings && <RefreshCw size={14} className="animate-spin text-slate-400" />}
            </div>
            {pairings.length === 0 && !loadingPairings ? (
              <div className="text-center py-4">
                <Layers size={24} className="text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-400 font-medium">Aucun appariement disponible</p>
                <p className="text-xs text-slate-300 mt-1">Saisie libre possible ci-dessous</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                <button onClick={() => setSelectedPairing(null)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border text-sm transition-all touch-manipulation ${!selectedPairing ? 'border-blue-300 bg-blue-50 text-blue-700 font-semibold' : 'border-slate-200 hover:bg-slate-50 text-slate-600'}`}>
                  <span className="font-medium">Saisie libre (sans appariement)</span>
                </button>
                {pairings.map(p => (
                  <button key={p.id} onClick={() => setSelectedPairing(p)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border text-sm transition-all touch-manipulation ${selectedPairing?.id === p.id ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 hover:bg-slate-50 text-slate-600'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          {p.athlete_red && p.athlete_blue ? `${p.athlete_red} vs ${p.athlete_blue}` : p.athlete_name || `Match #${p.id.slice(0, 8)}`}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                          {p.category_name && <span>{p.category_name}</span>}
                          {p.round_name && <span>· {p.round_name}</span>}
                          {p.tatami_number && <span>· Tatami {p.tatami_number}</span>}
                        </div>
                      </div>
                      {p.status && (
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${p.status === 'completed' ? 'bg-emerald-100 text-emerald-700' : p.status === 'in_progress' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                          {p.status === 'completed' ? 'Terminé' : p.status === 'in_progress' ? 'En cours' : 'En attente'}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Scoring panel */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
            {discipline === 'kyorugi' && <><Swords size={18} className="text-blue-600" /><h2 className="text-base font-black text-slate-800">Saisie Kyorugi</h2></>}
            {discipline === 'poomsae' && <><Star size={18} className="text-purple-600" /><h2 className="text-base font-black text-slate-800">Saisie Poomsae</h2></>}
            {discipline === 'casse' && <><Zap size={18} className="text-orange-600" /><h2 className="text-base font-black text-slate-800">Saisie Cassé</h2></>}
            {selectedPairing && (
              <span className="ml-auto text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-1 rounded-lg truncate max-w-[140px]">
                {selectedPairing.category_name || selectedPairing.round_name || 'Match sélectionné'}
              </span>
            )}
          </div>

          {discipline === 'kyorugi' && (
            <KyorugiPanel pairing={selectedPairing} onSubmit={handleKyorugiSubmit} saving={saving} />
          )}
          {discipline === 'poomsae' && (
            <PoomsaePanel pairing={selectedPairing} onSubmit={handlePoomsaeSubmit} saving={saving} />
          )}
          {discipline === 'casse' && (
            <CassePanel pairing={selectedPairing} onSubmit={handleCasseSubmit} saving={saving} />
          )}
        </div>

        {/* Info footer */}
        <div className="bg-slate-100 rounded-2xl p-4 flex items-start gap-3">
          <Activity size={16} className="text-slate-400 flex-shrink-0 mt-0.5" />
          <div className="text-xs text-slate-500 space-y-1">
            <p className="font-semibold text-slate-600">Arbitre : {profile?.full_name || user?.email || '—'}</p>
            <p>Les scores soumis sont enregistrés en temps réel et visibles immédiatement par le staff et les coachs.</p>
            <p>En cas de litige, contactez le directeur de compétition.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
