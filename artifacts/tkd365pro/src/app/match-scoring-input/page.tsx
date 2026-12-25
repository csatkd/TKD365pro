'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { Swords, Star, Play, Pause, RotateCcw, Plus, Minus, ChevronLeft, Wifi, WifiOff, RefreshCw, Trophy, AlertTriangle, Clock, Shield, Flag, X, Save, Zap, CheckCircle2 } from 'lucide-react';
import CompetitionSelectorModal from '@/components/CompetitionSelectorModal';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { useWorkflowGuard } from '@/hooks/useWorkflowGuard';
import WorkflowBlockedBanner from '@/components/WorkflowBlockedBanner';
import { useCompetitionRealtime } from '@/hooks/useCompetitionRealtime';
import { effectiveKyorugiScore, kyorugiPointGapApplies, kyorugiRuleSet } from '@/lib/competitionRuleProfiles';
import { useCompetitionRuleSnapshot } from '@/hooks/useCompetitionRuleSnapshot';

// ─── Types ────────────────────────────────────────────────────────────────────
type BoutType = 'kyorugi' | 'poomsae';
type BoutStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
type BoutWinner = 'red' | 'blue' | 'draw' | 'none';

interface RefereeBout {
  id: string;
  competition_id: string | null;
  bout_type: BoutType;
  bout_status: BoutStatus;
  tatami_number: number;
  tatami_name: string | null;
  category_name: string | null;
  round_name: string | null;
  red_athlete_name: string | null;
  red_club: string | null;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete_name: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_gam_jeom: number;
  winner: BoutWinner;
  duration_secs: number;
  time_remaining_secs: number;
  is_running: boolean;
  referee_name: string | null;
  notes: string | null;
}

interface PoomsaeScore {
  id: string;
  bout_id: string;
  athlete_name: string;
  athlete_club: string | null;
  poomsae_name: string | null;
  accuracy_score: number;
  presentation_score: number;
  deduction: number;
  final_score: number;
  judge_name: string | null;
}

interface Competition {
  id: string;
  name: string;
}

// ─── Business Rules Constants ─────────────────────────────────────────────────
const GAM_JEOM_DISQUALIFICATION = 10;
const RSC_KNOCKDOWN_THRESHOLD = 3; // 3 knockdowns = RSC

type VictoryType = 'points' | 'superiority' | 'disqualification' | 'rsc' | 'draw' | null;

// ─── Business Rules Engine ────────────────────────────────────────────────────
function evaluateBoutRules(bout: RefereeBout, kyorugiRules = kyorugiRuleSet(null)): {
  winner: BoutWinner;
  victoryType: VictoryType;
  autoEnd: boolean;
  message: string;
} {
  const redEffective = effectiveKyorugiScore(bout.red_score, bout.blue_gam_jeom * kyorugiRules.penalties.standardGamJeomPoints);
  const blueEffective = effectiveKyorugiScore(bout.blue_score, bout.red_gam_jeom * kyorugiRules.penalties.standardGamJeomPoints);

  // Disqualification: 10 Gam-Jeom
  if (bout.red_gam_jeom >= GAM_JEOM_DISQUALIFICATION) {
    return { winner: 'blue', victoryType: 'disqualification', autoEnd: true, message: `Rouge disqualifié — ${GAM_JEOM_DISQUALIFICATION} Gam-Jeom atteints` };
  }
  if (bout.blue_gam_jeom >= GAM_JEOM_DISQUALIFICATION) {
    return { winner: 'red', victoryType: 'disqualification', autoEnd: true, message: `Bleu disqualifié — ${GAM_JEOM_DISQUALIFICATION} Gam-Jeom atteints` };
  }

  // Technical superiority: 12-point gap
  const gap = Math.abs(redEffective - blueEffective);
  if (kyorugiPointGapApplies(gap, bout.category_name, bout.round_name, kyorugiRules)) {
    const winner: BoutWinner = redEffective > blueEffective ? 'red' : 'blue';
    return { winner, victoryType: 'superiority', autoEnd: true, message: `Supériorité technique — écart de ${gap} points` };
  }

  return { winner: 'none', victoryType: null, autoEnd: false, message: '' };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(secs: number): string {
  const m = Math.floor(Math.abs(secs) / 60);
  const s = Math.abs(secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const STATUS_LABELS: Record<BoutStatus, string> = {
  pending: 'En attente',
  in_progress: 'En cours',
  paused: 'Pause',
  completed: 'Terminé',
  cancelled: 'Annulé',
};

const STATUS_COLORS: Record<BoutStatus, string> = {
  pending: 'bg-slate-100 text-slate-600',
  in_progress: 'bg-green-100 text-green-700',
  paused: 'bg-amber-100 text-amber-700',
  completed: 'bg-blue-100 text-blue-700',
  cancelled: 'bg-red-100 text-red-600',
};

// ─── Score Button ─────────────────────────────────────────────────────────────
function ScoreBtn({
  label, onClick, color, disabled = false, size = 'md'
}: {
  label: React.ReactNode; onClick: () => void; color: string; disabled?: boolean; size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = { sm: 'h-10 w-10 text-base', md: 'h-14 w-14 text-xl', lg: 'h-20 w-20 text-3xl' };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${sizes[size]} rounded-2xl font-800 flex items-center justify-center transition-all active:scale-95 shadow-md disabled:opacity-40 disabled:cursor-not-allowed select-none ${color}`}
    >
      {label}
    </button>
  );
}

// ─── Poomsae Score Entry Modal ────────────────────────────────────────────────
function PoomsaeScoreModal({
  boutId,
  onClose,
  onSaved,
  addToast,
}: {
  boutId: string;
  onClose: () => void;
  onSaved: () => void;
  addToast: (t: { type: string; message: string }) => void;
}) {
  const supabase = createClient();
  const [form, setForm] = useState({
    athlete_name: '', athlete_club: '', poomsae_name: '',
    accuracy_score: '', presentation_score: '', deduction: '', judge_name: '',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!form.athlete_name.trim()) {
      addToast({ type: 'error', message: 'Nom de l\'athlète requis' });
      return;
    }
    setSaving(true);
    const { error } = await supabase.from('referee_poomsae_scores').insert({
      bout_id: boutId,
      athlete_name: form.athlete_name,
      athlete_club: form.athlete_club || null,
      poomsae_name: form.poomsae_name || null,
      accuracy_score: parseFloat(form.accuracy_score) || 0,
      presentation_score: parseFloat(form.presentation_score) || 0,
      deduction: parseFloat(form.deduction) || 0,
      judge_name: form.judge_name || null,
    });
    setSaving(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }
    addToast({ type: 'success', message: 'Score Poomsae enregistré' });
    onSaved();
    onClose();
  };

  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-navy-100">
          <h3 className="text-base font-700 text-navy-800 flex items-center gap-2">
            <Star size={16} className="text-purple-500" /> Saisie Score Poomsae
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400"><X size={16} /></button>
        </div>
        <div className="p-5 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Athlète *</label>
              <input className={inputCls} placeholder="Nom complet" value={form.athlete_name}
                onChange={e => setForm(f => ({ ...f, athlete_name: e.target.value }))} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Club</label>
              <input className={inputCls} placeholder="Club" value={form.athlete_club}
                onChange={e => setForm(f => ({ ...f, athlete_club: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Poomsae</label>
              <input className={inputCls} placeholder="ex: Taegeuk 5" value={form.poomsae_name}
                onChange={e => setForm(f => ({ ...f, poomsae_name: e.target.value }))} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Juge</label>
              <input className={inputCls} placeholder="Nom du juge" value={form.judge_name}
                onChange={e => setForm(f => ({ ...f, judge_name: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Précision</label>
              <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                value={form.accuracy_score} onChange={e => setForm(f => ({ ...f, accuracy_score: e.target.value }))} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Présentation</label>
              <input type="number" step="0.1" min="0" max="10" className={inputCls} placeholder="0.0"
                value={form.presentation_score} onChange={e => setForm(f => ({ ...f, presentation_score: e.target.value }))} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Déduction</label>
              <input type="number" step="0.1" min="0" className={inputCls} placeholder="0.0"
                value={form.deduction} onChange={e => setForm(f => ({ ...f, deduction: e.target.value }))} />
            </div>
          </div>
          <div className="bg-purple-50 rounded-xl p-3 text-center">
            <span className="text-xs text-purple-600 font-600">Score final estimé: </span>
            <span className="text-lg font-800 text-purple-700">
              {((parseFloat(form.accuracy_score) || 0) + (parseFloat(form.presentation_score) || 0) - (parseFloat(form.deduction) || 0)).toFixed(2)}
            </span>
          </div>
        </div>
        <div className="flex gap-3 p-5 pt-0">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-purple-600 text-white text-sm font-700 hover:bg-purple-700 disabled:opacity-50 flex items-center justify-center gap-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />} Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function MatchScoringInputPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { toasts, addToast, removeToast } = useToast();
  const { activeCompetition, showSelectorModal } = useActiveCompetition();

  // ─── State ──────────────────────────────────────────────────────────────────
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [bouts, setBouts] = useState<RefereeBout[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [filterType, setFilterType] = useState<BoutType | 'all'>('all');
  const [activeBout, setActiveBout] = useState<RefereeBout | null>(null);
  const [poomsaeScores, setPoomsaeScores] = useState<PoomsaeScore[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [showPoomsaeModal, setShowPoomsaeModal] = useState(false);
  const [showNewBoutModal, setShowNewBoutModal] = useState(false);
  const [showWinnerModal, setShowWinnerModal] = useState(false);
  const [showRulesAlert, setShowRulesAlert] = useState<{ message: string; type: 'disqualification' | 'superiority' | 'rsc' } | null>(null);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [newBout, setNewBout] = useState<Partial<RefereeBout>>({
    bout_type: 'kyorugi', duration_secs: 120, time_remaining_secs: 120, tatami_number: 1,
  });
  const { snapshot: ruleSnapshot, kyorugiRules, error: ruleProfileError } = useCompetitionRuleSnapshot(activeBout?.competition_id ?? selectedComp);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const realtimeRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const workflowGuard = useWorkflowGuard(selectedComp, ['enrollment', 'validation', 'draws', 'tatami']);

  // ─── Online detection ────────────────────────────────────────────────────────
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    setIsOnline(navigator.onLine);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  // ─── Fetch competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    supabase.from('competitions').select('id, name').order('date_start', { ascending: false })
      .then(({ data }) => { if (data) setCompetitions(data as Competition[]); });
  }, []);

  // ── Sync active competition from context ────────────────────────────────────
  useEffect(() => {
    if (activeCompetition?.id && activeCompetition.id !== selectedComp) {
      setSelectedComp(activeCompetition.id);
    }
  }, [activeCompetition]);

  // ─── Fetch bouts ─────────────────────────────────────────────────────────────
  const fetchBouts = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('referee_bouts').select('*')
      .in('bout_type', ['kyorugi', 'poomsae'])
      .order('tatami_number').order('created_at', { ascending: false });
    if (selectedComp) q = q.eq('competition_id', selectedComp);
    if (filterType !== 'all') q = q.eq('bout_type', filterType);
    const { data, error } = await q;
    if (error) addToast({ type: 'error', message: error.message });
    else setBouts((data as RefereeBout[]) || []);
    setLoading(false);
  }, [selectedComp, filterType]);

  useEffect(() => { fetchBouts(); }, [fetchBouts]);

  // ─── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    if (realtimeRef.current) supabase.removeChannel(realtimeRef.current);
    const ch = supabase.channel('match-scoring-input-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_bouts' }, () => {
        fetchBouts();
        if (activeBout) {
          supabase.from('referee_bouts').select('*').eq('id', activeBout.id).single()
            .then(({ data }) => { if (data) setActiveBout(data as RefereeBout); });
        }
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_poomsae_scores' }, () => {
        if (activeBout?.bout_type === 'poomsae') fetchPoomsaeScores(activeBout.id);
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();
    realtimeRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [activeBout?.id, selectedComp, filterType]);

  // ─── Realtime: tatami assignment changes via shared hook ─────────────────────
  useCompetitionRealtime(selectedComp || null, {
    onTatamiChange: () => {
      // Refresh bouts list when tatami assignments change so tatami_name/number updates
      fetchBouts();
      setRealtimePulse(true);
      setTimeout(() => setRealtimePulse(false), 1200);
    },
    onMatchStatusChange: () => {
      fetchBouts();
      setRealtimePulse(true);
      setTimeout(() => setRealtimePulse(false), 1200);
    },
  });

  // ─── Poomsae scores ──────────────────────────────────────────────────────────
  const fetchPoomsaeScores = async (boutId: string) => {
    const { data } = await supabase.from('referee_poomsae_scores').select('*')
      .eq('bout_id', boutId).order('final_score', { ascending: false });
    if (data) setPoomsaeScores(data as PoomsaeScore[]);
  };

  const openBout = async (bout: RefereeBout) => {
    setActiveBout(bout);
    if (bout.bout_type === 'poomsae') await fetchPoomsaeScores(bout.id);
  };

  // ─── Timer ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (activeBout?.is_running) {
      timerRef.current = setInterval(() => {
        setActiveBout(prev => {
          if (!prev) return null;
          if (prev.time_remaining_secs <= 0) {
            if (timerRef.current) clearInterval(timerRef.current);
            return { ...prev, is_running: false, bout_status: 'paused' };
          }
          return { ...prev, time_remaining_secs: prev.time_remaining_secs - 1 };
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [activeBout?.is_running]);

  // ─── Score actions ───────────────────────────────────────────────────────────
  const updateField = async (field: keyof RefereeBout, delta: number) => {
    if (!activeBout) return;
    const current = (activeBout[field] as number) ?? 0;
    const newVal = Math.max(0, current + delta);
    const updatedBout = { ...activeBout, [field]: newVal };
    setActiveBout(updatedBout);

    const { error } = await supabase.from('referee_bouts').update({ [field]: newVal }).eq('id', activeBout.id);
    if (error) { addToast({ type: 'error', message: error.message }); return; }

    // ── Apply business rules after score update ──────────────────────────────
    const rules = evaluateBoutRules(updatedBout, kyorugiRules);
    if (rules.autoEnd && updatedBout.bout_status !== 'completed') {
      setShowRulesAlert({
        message: rules.message,
        type: rules.victoryType as 'disqualification' | 'superiority' | 'rsc',
      });
      await declareWinnerWithType(rules.winner, rules.victoryType, updatedBout);
    }
  };

  // ─── Toggle timer ────────────────────────────────────────────────────────────
  const toggleTimer = async () => {
    if (!activeBout) return;
    const newRunning = !activeBout.is_running;
    const newStatus: BoutStatus = newRunning ? 'in_progress' : 'paused';
    setActiveBout(prev => prev ? { ...prev, is_running: newRunning, bout_status: newStatus } : null);
    await supabase.from('referee_bouts').update({ is_running: newRunning, bout_status: newStatus }).eq('id', activeBout.id);
  };

  // ─── Declare winner with victory type ────────────────────────────────────────
  const declareWinnerWithType = async (winner: BoutWinner, victoryType: VictoryType, boutOverride?: RefereeBout) => {
    const bout = boutOverride || activeBout;
    if (!bout) return;
    const update = {
      winner,
      bout_status: 'completed' as BoutStatus,
      is_running: false,
      ended_at: new Date().toISOString(),
      notes: victoryType ? `Victoire par ${victoryType === 'superiority' ? 'supériorité technique' : victoryType === 'disqualification' ? 'disqualification' : victoryType === 'rsc' ? 'RSC' : 'points'}` : bout.notes,
    };
    setActiveBout(prev => prev ? { ...prev, ...update } : null);
    const { error } = await supabase.from('referee_bouts').update(update).eq('id', bout.id);
    setShowWinnerModal(false);
    if (error) { addToast({ type: 'error', message: error.message }); return; }

    const label = winner === 'red' ? (bout.red_athlete_name || 'Rouge') : winner === 'blue' ? (bout.blue_athlete_name || 'Bleu') : 'Match nul';
    addToast({ type: 'success', message: `Vainqueur: ${label}` });
    fetchBouts();

    // ── Auto-advance in bracket ──────────────────────────────────────────────
    if (winner !== 'none' && winner !== 'draw' && bout.competition_id) {
      await advanceInBracket(bout, winner);
    }

    // ── Send match result email alert ────────────────────────────────────────
    if (winner !== 'none') {
      const activeComp = competitions.find(c => c.id === bout.competition_id);
      fetch('/api/email/match-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competitionName: activeComp?.name ?? 'Compétition',
          categoryName: bout.category_name ?? undefined,
          roundName: bout.round_name ?? undefined,
          redAthleteName: bout.red_athlete_name ?? 'Rouge',
          redScore: bout.red_score,
          redGamJeom: bout.red_gam_jeom,
          blueAthleteName: bout.blue_athlete_name ?? 'Bleu',
          blueScore: bout.blue_score,
          blueGamJeom: bout.blue_gam_jeom,
          winner,
          victoryType: victoryType ?? undefined,
          recordedBy: user?.email ?? 'Arbitre',
        }),
      }).catch(() => {}); // non-blocking
    }
  };

  // ─── Auto-advance in bracket ──────────────────────────────────────────────
  const advanceInBracket = async (bout: RefereeBout, winner: BoutWinner) => {
    if (!bout.competition_id || winner === 'none' || winner === 'draw') return;
    try {
      await fetch('/api/competition/auto-advance-bracket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: bout.competition_id,
          bout_id: bout.id,
          winner,
          red_athlete_name: bout.red_athlete_name,
          blue_athlete_name: bout.blue_athlete_name,
          category_name: bout.category_name,
          round_name: bout.round_name,
        }),
      });
    } catch {
      // Bracket advancement is best-effort — do not block scoring
    }
  };

  // ─── RSC declaration ─────────────────────────────────────────────────────────
  const declareRSC = async (winner: BoutWinner) => {
    if (!activeBout) return;
    setShowRulesAlert({ message: `RSC — Arrêt du combat par l'arbitre`, type: 'rsc' });
    await declareWinnerWithType(winner, 'rsc');
  };

  const resetBout = async () => {
    if (!activeBout) return;
    const update = {
      red_score: 0, red_gam_jeom: 0, blue_score: 0, blue_gam_jeom: 0,
      time_remaining_secs: activeBout.duration_secs,
      is_running: false, bout_status: 'pending' as BoutStatus, winner: 'none' as BoutWinner,
    };
    setActiveBout(prev => prev ? { ...prev, ...update } : null);
    const { error } = await supabase.from('referee_bouts').update(update).eq('id', activeBout.id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Combat réinitialisé' }); fetchBouts(); }
  };

  const declareWinner = async (winner: BoutWinner) => {
    await declareWinnerWithType(winner, 'points');
  };

  const createBout = async () => {
    if (!newBout.bout_type) return;
    setSaving(true);
    const payload = {
      competition_id: newBout.competition_id || selectedComp || null,
      bout_type: newBout.bout_type,
      bout_status: 'pending' as BoutStatus,
      tatami_number: newBout.tatami_number || 1,
      tatami_name: newBout.tatami_name || `Tatami ${newBout.tatami_number || 1}`,
      category_name: newBout.category_name || null,
      round_name: newBout.round_name || null,
      red_athlete_name: newBout.red_athlete_name || null,
      red_club: newBout.red_club || null,
      red_score: 0, red_gam_jeom: 0,
      blue_athlete_name: newBout.blue_athlete_name || null,
      blue_club: newBout.blue_club || null,
      blue_score: 0, blue_gam_jeom: 0,
      winner: 'none' as BoutWinner,
      duration_secs: newBout.duration_secs || 120,
      time_remaining_secs: newBout.duration_secs || 120,
      is_running: false,
      referee_name: newBout.referee_name || null,
    };
    const { error } = await supabase.from('referee_bouts').insert(payload);
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Combat créé' });
      setShowNewBoutModal(false);
      setNewBout({ bout_type: 'kyorugi', duration_secs: 120, time_remaining_secs: 120, tatami_number: 1 });
      fetchBouts();
    }
  };

  // ─── Derived ─────────────────────────────────────────────────────────────────
  const activeBouts = bouts.filter(b => b.bout_status === 'in_progress').length;
  const pendingBouts = bouts.filter(b => b.bout_status === 'pending').length;
  const completedBouts = bouts.filter(b => b.bout_status === 'completed').length;

  const timerPct = activeBout
    ? Math.max(0, (activeBout.time_remaining_secs / activeBout.duration_secs) * 100)
    : 100;
  const timerColor = timerPct > 50 ? '#22c55e' : timerPct > 20 ? '#f59e0b' : '#ef4444';

  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';

  // ─── Render ───────────────────────────────────────────────────────────────────
  if (guardLoading || !isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <div className="absolute top-0 right-1/3 w-80 h-80 bg-red-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-1/4 w-64 h-64 bg-blue-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-1.5">
                <div className="p-2 rounded-xl bg-red-500/20 border border-red-500/30">
                  <Shield size={20} className="text-red-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Saisie Scores — Arbitre</h1>
                {selectedComp && (
                  <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border transition-all duration-300 ${realtimePulse ? 'bg-orange-400/30 text-orange-200 border-orange-400/50 scale-110' : 'bg-white/10 text-white/60 border-white/20'}`}>
                    <Zap size={10} />
                    Temps réel
                  </span>
                )}
              </div>
              <p className="text-navy-300 text-sm">Kyorugi · Poomsae — Enregistrement en temps réel</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 border ${isOnline ? 'bg-green-500/20 text-green-300 border-green-500/30' : 'bg-red-500/20 text-red-300 border-red-500/30'}`}>
                {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
                {isOnline ? 'En ligne' : 'Hors-ligne'}
              </span>
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[180px]">
                <option value="">Toutes compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <ActiveCompetitionBadge className="hidden sm:flex" />
              <div className="flex rounded-xl overflow-hidden border border-white/20">
                {(['all', 'kyorugi', 'poomsae'] as const).map(t => (
                  <button key={t} onClick={() => setFilterType(t)}
                    className={`px-3 py-2 text-xs font-600 transition-all ${filterType === t ? 'bg-white text-navy-800' : 'bg-white/10 text-white hover:bg-white/20'}`}>
                    {t === 'all' ? 'Tous' : t === 'kyorugi' ? 'Kyorugi' : 'Poomsae'}
                  </button>
                ))}
              </div>
              <button onClick={() => setShowNewBoutModal(true)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-700 hover:bg-amber-600 transition-all">
                <Plus size={15} /> Nouveau combat
              </button>
              <button onClick={fetchBouts} className="p-2.5 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20">
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-3 gap-3 mt-5">
            {[
              { label: 'En cours', value: activeBouts, color: 'text-green-300', bg: 'bg-green-500/10 border-green-500/20' },
              { label: 'En attente', value: pendingBouts, color: 'text-amber-300', bg: 'bg-amber-500/10 border-amber-500/20' },
              { label: 'Terminés', value: completedBouts, color: 'text-blue-300', bg: 'bg-blue-500/10 border-blue-500/20' },
            ].map(kpi => (
              <div key={kpi.label} className={`rounded-xl border p-3 text-center ${kpi.bg}`}>
                <div className={`text-2xl font-800 ${kpi.color}`}>{kpi.value}</div>
                <div className="text-xs text-navy-400 mt-0.5">{kpi.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Main layout ── */}
      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-6">

        {/* ── Workflow guard ── */}
        {selectedComp && workflowGuard.loading && (
          <div className="flex items-center justify-center py-12">
            <RefreshCw size={24} className="animate-spin text-slate-400" />
          </div>
        )}

        {selectedComp && !workflowGuard.loading && !workflowGuard.isUnlocked && (
          <WorkflowBlockedBanner
            missingSteps={workflowGuard.missingSteps}
            missingStepLabels={workflowGuard.missingStepLabels}
            onRefresh={workflowGuard.refresh}
            refreshing={workflowGuard.loading}
          />
        )}

        {(!selectedComp || workflowGuard.isUnlocked) && (
          <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-6">

            {/* ── Bout list ── */}
            <div className="space-y-3">
              <h2 className="text-sm font-700 text-navy-700 uppercase tracking-wide">Combats</h2>
              {loading && (
                <div className="flex items-center justify-center py-12">
                  <RefreshCw size={20} className="animate-spin text-navy-400" />
                </div>
              )}
              {!loading && bouts.length === 0 && (
                <div className="text-center py-12 bg-white rounded-2xl border border-navy-100">
                  <Swords size={32} className="mx-auto text-navy-300 mb-3" />
                  <p className="text-navy-500 text-sm font-600">Aucun combat trouvé</p>
                  <p className="text-navy-400 text-xs mt-1">Créez un nouveau combat pour commencer</p>
                </div>
              )}
              {bouts.map(bout => (
                <button key={bout.id} onClick={() => openBout(bout)}
                  className={`w-full text-left rounded-2xl border p-4 transition-all hover:shadow-md ${activeBout?.id === bout.id ? 'border-primary-400 bg-primary-50 shadow-md' : 'border-navy-100 bg-white hover:border-navy-200'}`}>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-600 border ${bout.bout_type === 'kyorugi' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-purple-50 text-purple-700 border-purple-200'}`}>
                        {bout.bout_type === 'kyorugi' ? <Swords size={10} /> : <Star size={10} />}
                        {bout.bout_type === 'kyorugi' ? 'Kyorugi' : 'Poomsae'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${STATUS_COLORS[bout.bout_status]}`}>
                        {STATUS_LABELS[bout.bout_status]}
                      </span>
                    </div>
                    <span className="text-xs text-navy-400 font-500">T{bout.tatami_number}</span>
                  </div>

                  {bout.bout_type === 'kyorugi' ? (
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-700 text-red-700 truncate">{bout.red_athlete_name || 'Rouge'}</p>
                        <p className="text-xs text-navy-400 truncate">{bout.red_club || '—'}</p>
                      </div>
                      <div className="flex items-center gap-2 mx-3">
                        <span className="text-xl font-800 text-red-600">{bout.red_score}</span>
                        <span className="text-navy-300 font-400">—</span>
                        <span className="text-xl font-800 text-blue-600">{bout.blue_score}</span>
                      </div>
                      <div className="flex-1 min-w-0 text-right">
                        <p className="text-sm font-700 text-blue-700 truncate">{bout.blue_athlete_name || 'Bleu'}</p>
                        <p className="text-xs text-navy-400 truncate">{bout.blue_club || '—'}</p>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-600 text-navy-700">{bout.category_name || 'Poomsae'}</p>
                      <p className="text-xs text-navy-400">{bout.round_name || '—'}</p>
                    </div>
                  )}

                  {bout.bout_type === 'kyorugi' && (
                    <div className="flex items-center gap-3 mt-2 pt-2 border-t border-navy-50">
                      <div className="flex items-center gap-1 text-xs text-navy-500">
                        <Clock size={10} />
                        <span>{formatTime(bout.time_remaining_secs)}</span>
                      </div>
                      {(bout.red_gam_jeom > 0 || bout.blue_gam_jeom > 0) && (
                        <div className="flex items-center gap-2 text-xs">
                          {bout.red_gam_jeom > 0 && <span className="text-red-500 font-600">R: {bout.red_gam_jeom}⚠</span>}
                          {bout.blue_gam_jeom > 0 && <span className="text-blue-500 font-600">B: {bout.blue_gam_jeom}⚠</span>}
                        </div>
                      )}
                      {bout.winner !== 'none' && (
                        <span className="ml-auto flex items-center gap-1 text-xs font-700 text-amber-600">
                          <Trophy size={10} />
                          {bout.winner === 'red' ? (bout.red_athlete_name || 'Rouge') : bout.winner === 'blue' ? (bout.blue_athlete_name || 'Bleu') : 'Nul'}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              ))}
            </div>

            {/* ── Active scoring panel ── */}
            <div>
              {!activeBout ? (
                <div className="flex flex-col items-center justify-center py-24 bg-white rounded-2xl border border-navy-100">
                  <div className="p-5 rounded-2xl bg-navy-50 mb-4">
                    <Swords size={40} className="text-navy-300" />
                  </div>
                  <p className="text-navy-600 font-700 text-lg">Sélectionnez un combat</p>
                  <p className="text-navy-400 text-sm mt-1">Cliquez sur un combat dans la liste pour commencer la saisie</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Bout header */}
                  <div className="bg-white rounded-2xl border border-navy-100 p-4">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => setActiveBout(null)} className="p-2 rounded-xl hover:bg-navy-50 text-navy-400">
                          <ChevronLeft size={18} />
                        </button>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-700 border ${activeBout.bout_type === 'kyorugi' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-purple-50 text-purple-700 border-purple-200'}`}>
                              {activeBout.bout_type === 'kyorugi' ? <Swords size={11} /> : <Star size={11} />}
                              {activeBout.bout_type === 'kyorugi' ? 'Kyorugi' : 'Poomsae'}
                            </span>
                            <span className={`px-2.5 py-1 rounded-lg text-xs font-700 ${STATUS_COLORS[activeBout.bout_status]}`}>
                              {STATUS_LABELS[activeBout.bout_status]}
                            </span>
                            {activeBout.category_name && (
                              <span className="text-xs text-navy-500 font-500">{activeBout.category_name}</span>
                            )}
                          </div>
                          <p className="text-xs text-navy-400 mt-0.5">
                            {activeBout.tatami_name || `Tatami ${activeBout.tatami_number}`}
                            {activeBout.round_name && ` · ${activeBout.round_name}`}
                            {activeBout.referee_name && ` · Arbitre: ${activeBout.referee_name}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={resetBout}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 text-xs font-600 text-navy-600 hover:bg-navy-50">
                          <RotateCcw size={13} /> Réinitialiser
                        </button>
                        {activeBout.bout_type === 'poomsae' && (
                          <button onClick={() => setShowPoomsaeModal(true)}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600 text-white text-xs font-700 hover:bg-purple-700">
                            <Plus size={13} /> Score Poomsae
                          </button>
                        )}
                        {activeBout.bout_status !== 'completed' && activeBout.bout_type === 'kyorugi' && (
                          <button onClick={() => setShowWinnerModal(true)}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 text-white text-xs font-700 hover:bg-amber-600">
                            <Trophy size={13} /> Déclarer vainqueur
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {activeBout.bout_type === 'kyorugi' && (
                    <p className={`mb-3 rounded-lg px-3 py-2 text-xs ${ruleProfileError ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-900'}`} data-testid="status-match-kyorugi-rules">
                      {ruleProfileError
                        ? `Profil de cette compétition non chargé : ${ruleProfileError}. Les paramètres WT par défaut sont affichés.`
                        : ruleSnapshot?.discipline === 'Kyorugi'
                          ? `Profil ${ruleSnapshot.version} · effet ${ruleSnapshot.effectiveOn}`
                          : 'Aucun profil WT versionné sur cette compétition; paramètres WT actuels utilisés.'}
                    </p>
                  )}

                  {/* ── Kyorugi scoring ── */}
                  {activeBout.bout_type === 'kyorugi' && (
                    <>
                      {/* Timer */}
                      <div className="bg-white rounded-2xl border border-navy-100 p-5">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-700 text-navy-500 uppercase tracking-wide flex items-center gap-1.5">
                            <Clock size={13} /> Chronomètre
                          </span>
                          <div className="flex items-center gap-2">
                            <button onClick={toggleTimer}
                              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-700 transition-all ${activeBout.is_running ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-green-500 text-white hover:bg-green-600'}`}>
                              {activeBout.is_running ? <><Pause size={15} /> Pause</> : <><Play size={15} /> Démarrer</>}
                            </button>
                          </div>
                        </div>
                        <div className="text-center mb-3">
                          <span className="text-6xl font-800 tabular-nums" style={{ color: timerColor }}>
                            {formatTime(activeBout.time_remaining_secs)}
                          </span>
                        </div>
                        {/* Progress bar */}
                        <div className="h-2.5 bg-navy-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full transition-all duration-1000"
                            style={{ width: `${timerPct}%`, backgroundColor: timerColor }} />
                        </div>
                      </div>

                      {/* Score board */}
                      <div className="grid grid-cols-2 gap-4">
                        {/* Red corner */}
                        <div className="bg-red-50 border border-red-200 rounded-2xl p-5">
                          <div className="text-center mb-4">
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-red-600 text-white text-xs font-700 mb-2">
                              <Flag size={11} /> ROUGE
                            </div>
                            <p className="text-sm font-700 text-red-800 truncate">{activeBout.red_athlete_name || 'Athlète Rouge'}</p>
                            <p className="text-xs text-red-500">{activeBout.red_club || '—'}</p>
                          </div>

                          {/* Score */}
                          <div className="text-center mb-4">
                            <div className="text-7xl font-800 text-red-600 tabular-nums leading-none">{activeBout.red_score}</div>
                            <div className="text-xs text-red-400 mt-1 font-600">POINTS</div>
                            {/* Effective score with Gam-Jeom bonus */}
                            {activeBout.blue_gam_jeom > 0 && (
                              <div className="text-xs text-orange-500 font-600 mt-0.5">
                                Effectif: {effectiveKyorugiScore(activeBout.red_score, activeBout.blue_gam_jeom * kyorugiRules.penalties.standardGamJeomPoints)}
                              </div>
                            )}
                          </div>

                          {/* Score buttons */}
                          <div className="grid grid-cols-5 justify-center gap-2 mb-4">
                            {[
                              kyorugiRules.points.punch,
                              kyorugiRules.points.bodyKick,
                              kyorugiRules.points.headKick,
                              kyorugiRules.points.turningBodyKick,
                              kyorugiRules.points.turningHeadKick,
                            ].map((points, index) => (
                              <ScoreBtn key={`red-${index}`} label={<span>+{points}</span>} onClick={() => updateField('red_score', points)} color={index < 2 ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-red-800 text-white hover:bg-red-900'} size="lg" />
                            ))}
                          </div>
                          <div className="flex justify-center">
                            <ScoreBtn label={<Minus size={16} />} onClick={() => updateField('red_score', -1)} color="bg-red-100 text-red-600 hover:bg-red-200 border border-red-300" size="sm" />
                          </div>

                          {/* Gam-jeom (warnings) */}
                          <div className="mt-4 pt-4 border-t border-red-200">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-700 text-red-700 flex items-center gap-1">
                                <AlertTriangle size={11} /> Gam-jeom
                              </span>
                              <span className={`text-lg font-800 ${activeBout.red_gam_jeom >= 8 ? 'text-red-700' : 'text-red-600'}`}>{activeBout.red_gam_jeom}</span>
                            </div>
                            {/* Gam-jeom progress bar */}
                            <div className="h-1.5 bg-red-100 rounded-full mb-2 overflow-hidden">
                              <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, (activeBout.red_gam_jeom / GAM_JEOM_DISQUALIFICATION) * 100)}%`, backgroundColor: activeBout.red_gam_jeom >= 8 ? '#dc2626' : '#f97316' }} />
                            </div>
                            <div className="flex gap-2 justify-center">
                              <ScoreBtn label={<Plus size={14} />} onClick={() => updateField('red_gam_jeom', 1)} color="bg-orange-500 text-white hover:bg-orange-600" size="sm" />
                              <ScoreBtn label={<Minus size={14} />} onClick={() => updateField('red_gam_jeom', -1)} color="bg-orange-100 text-orange-600 hover:bg-orange-200 border border-orange-300" size="sm" />
                            </div>
                            {activeBout.red_gam_jeom >= 8 && activeBout.red_gam_jeom < GAM_JEOM_DISQUALIFICATION && (
                              <p className="text-xs text-orange-600 font-700 text-center mt-1.5">⚠ {GAM_JEOM_DISQUALIFICATION - activeBout.red_gam_jeom} avant DQ</p>
                            )}
                            {activeBout.red_gam_jeom >= GAM_JEOM_DISQUALIFICATION && (
                              <p className="text-xs text-red-700 font-800 text-center mt-1.5 animate-pulse">🚫 DISQUALIFICATION</p>
                            )}
                          </div>

                          {/* RSC button */}
                          <div className="mt-3 pt-3 border-t border-red-200">
                            <button onClick={() => declareRSC('blue')}
                              className="w-full py-2 rounded-xl bg-red-700 text-white text-xs font-700 hover:bg-red-800 flex items-center justify-center gap-1.5">
                              <Shield size={12} /> RSC — Victoire Bleu
                            </button>
                          </div>
                        </div>

                        {/* Blue corner */}
                        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5">
                          <div className="text-center mb-4">
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-blue-600 text-white text-xs font-700 mb-2">
                              <Flag size={11} /> BLEU
                            </div>
                            <p className="text-sm font-700 text-blue-800 truncate">{activeBout.blue_athlete_name || 'Athlète Bleu'}</p>
                            <p className="text-xs text-blue-500">{activeBout.blue_club || '—'}</p>
                          </div>

                          {/* Score */}
                          <div className="text-center mb-4">
                            <div className="text-7xl font-800 text-blue-600 tabular-nums leading-none">{activeBout.blue_score}</div>
                            <div className="text-xs text-blue-400 mt-1 font-600">POINTS</div>
                            {/* Effective score with Gam-Jeom bonus */}
                            {activeBout.red_gam_jeom > 0 && (
                              <div className="text-xs text-orange-500 font-600 mt-0.5">
                                Effectif: {effectiveKyorugiScore(activeBout.blue_score, activeBout.red_gam_jeom * kyorugiRules.penalties.standardGamJeomPoints)}
                              </div>
                            )}
                          </div>

                          {/* Score buttons */}
                          <div className="grid grid-cols-5 justify-center gap-2 mb-4">
                            {[
                              kyorugiRules.points.punch,
                              kyorugiRules.points.bodyKick,
                              kyorugiRules.points.headKick,
                              kyorugiRules.points.turningBodyKick,
                              kyorugiRules.points.turningHeadKick,
                            ].map((points, index) => (
                              <ScoreBtn key={`blue-${index}`} label={<span>+{points}</span>} onClick={() => updateField('blue_score', points)} color={index < 2 ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-blue-800 text-white hover:bg-blue-900'} size="lg" />
                            ))}
                          </div>
                          <div className="flex justify-center">
                            <ScoreBtn label={<Minus size={16} />} onClick={() => updateField('blue_score', -1)} color="bg-blue-100 text-blue-600 hover:bg-blue-200 border border-blue-300" size="sm" />
                          </div>

                          {/* Gam-jeom (warnings) */}
                          <div className="mt-4 pt-4 border-t border-blue-200">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-700 text-blue-700 flex items-center gap-1">
                                <AlertTriangle size={11} /> Gam-jeom
                              </span>
                              <span className={`text-lg font-800 ${activeBout.blue_gam_jeom >= 8 ? 'text-blue-700' : 'text-blue-600'}`}>{activeBout.blue_gam_jeom}</span>
                            </div>
                            {/* Gam-jeom progress bar */}
                            <div className="h-1.5 bg-blue-100 rounded-full mb-2 overflow-hidden">
                              <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, (activeBout.blue_gam_jeom / GAM_JEOM_DISQUALIFICATION) * 100)}%`, backgroundColor: activeBout.blue_gam_jeom >= 8 ? '#1d4ed8' : '#3b82f6' }} />
                            </div>
                            <div className="flex gap-2 justify-center">
                              <ScoreBtn label={<Plus size={14} />} onClick={() => updateField('blue_gam_jeom', 1)} color="bg-cyan-500 text-white hover:bg-cyan-600" size="sm" />
                              <ScoreBtn label={<Minus size={14} />} onClick={() => updateField('blue_gam_jeom', -1)} color="bg-cyan-100 text-cyan-600 hover:bg-cyan-200 border border-cyan-300" size="sm" />
                            </div>
                            {activeBout.blue_gam_jeom >= 8 && activeBout.blue_gam_jeom < GAM_JEOM_DISQUALIFICATION && (
                              <p className="text-xs text-cyan-600 font-700 text-center mt-1.5">⚠ {GAM_JEOM_DISQUALIFICATION - activeBout.blue_gam_jeom} avant DQ</p>
                            )}
                            {activeBout.blue_gam_jeom >= GAM_JEOM_DISQUALIFICATION && (
                              <p className="text-xs text-blue-700 font-800 text-center mt-1.5 animate-pulse">🚫 DISQUALIFICATION</p>
                            )}
                          </div>

                          {/* RSC button */}
                          <div className="mt-3 pt-3 border-t border-blue-200">
                            <button onClick={() => declareRSC('red')}
                              className="w-full py-2 rounded-xl bg-blue-700 text-white text-xs font-700 hover:bg-blue-800 flex items-center justify-center gap-1.5">
                              <Shield size={12} /> RSC — Victoire Rouge
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* ── Live rules status bar ── */}
                      {activeBout.bout_status !== 'completed' && (
                        <div className="bg-white rounded-xl border border-navy-100 p-3">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-4">
                              <span className="text-navy-500 font-600">Écart effectif:</span>
                              <span className={`font-800 text-base ${Math.abs(effectiveKyorugiScore(activeBout.red_score, activeBout.blue_gam_jeom * kyorugiRules.penalties.standardGamJeomPoints) - effectiveKyorugiScore(activeBout.blue_score, activeBout.red_gam_jeom * kyorugiRules.penalties.standardGamJeomPoints)) >= kyorugiRules.penalties.pointGap ? 'text-amber-600' : 'text-navy-700'}`}>
                                {Math.abs(effectiveKyorugiScore(activeBout.red_score, activeBout.blue_gam_jeom * kyorugiRules.penalties.standardGamJeomPoints) - effectiveKyorugiScore(activeBout.blue_score, activeBout.red_gam_jeom * kyorugiRules.penalties.standardGamJeomPoints))} pts
                              </span>
                              <span className="text-navy-400">/ {kyorugiRules.penalties.pointGap} pour supériorité</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-navy-400">Gam-Jeom:</span>
                              <span className="text-red-600 font-700">R:{activeBout.red_gam_jeom}</span>
                              <span className="text-blue-600 font-700">B:{activeBout.blue_gam_jeom}</span>
                              <span className="text-navy-400">/ {GAM_JEOM_DISQUALIFICATION} DQ</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Bout status / winner banner */}
                      {activeBout.bout_status === 'completed' && activeBout.winner !== 'none' && (
                        <div className={`rounded-2xl p-5 text-center border-2 ${activeBout.winner === 'red' ? 'bg-red-50 border-red-300' : activeBout.winner === 'blue' ? 'bg-blue-50 border-blue-300' : 'bg-slate-50 border-slate-300'}`}>
                          <Trophy size={28} className={`mx-auto mb-2 ${activeBout.winner === 'red' ? 'text-red-500' : activeBout.winner === 'blue' ? 'text-blue-500' : 'text-slate-500'}`} />
                          <p className="text-lg font-800 text-navy-800">
                            {activeBout.winner === 'draw' ? 'Match nul' : `Vainqueur: ${activeBout.winner === 'red' ? (activeBout.red_athlete_name || 'Rouge') : (activeBout.blue_athlete_name || 'Bleu')}`}
                          </p>
                          {activeBout.notes && (
                            <p className="text-xs text-navy-500 mt-1">{activeBout.notes}</p>
                          )}
                          <div className="flex items-center justify-center gap-2 mt-3">
                            <CheckCircle2 size={14} className="text-green-500" />
                            <span className="text-xs text-green-600 font-600">Combat terminé — avancement bracket en cours</span>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* ── Poomsae scoring ── */}
                  {activeBout.bout_type === 'poomsae' && (
                    <div className="bg-white rounded-2xl border border-navy-100 p-5">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                          <Star size={15} className="text-purple-500" /> Scores Poomsae
                        </h3>
                        <button onClick={() => setShowPoomsaeModal(true)}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600 text-white text-xs font-700 hover:bg-purple-700">
                          <Plus size={13} /> Ajouter score
                        </button>
                      </div>

                      {poomsaeScores.length === 0 ? (
                        <div className="text-center py-8">
                          <Star size={28} className="mx-auto text-navy-300 mb-2" />
                          <p className="text-navy-500 text-sm">Aucun score enregistré</p>
                          <p className="text-navy-400 text-xs mt-1">Cliquez sur "Ajouter score" pour saisir les notes</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {poomsaeScores.map((ps, idx) => (
                            <div key={ps.id} className="flex items-center gap-4 p-3 rounded-xl bg-purple-50 border border-purple-100">
                              <div className="w-7 h-7 rounded-full bg-purple-600 text-white text-xs font-800 flex items-center justify-center flex-shrink-0">
                                {idx + 1}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-700 text-navy-800 truncate">{ps.athlete_name}</p>
                                <p className="text-xs text-navy-400">{ps.athlete_club || '—'} {ps.poomsae_name ? `· ${ps.poomsae_name}` : ''}</p>
                              </div>
                              <div className="flex items-center gap-3 text-xs text-navy-500 flex-shrink-0">
                                <span title="Précision">P: <strong className="text-navy-700">{ps.accuracy_score}</strong></span>
                                <span title="Présentation">Pr: <strong className="text-navy-700">{ps.presentation_score}</strong></span>
                                {ps.deduction > 0 && <span title="Déduction" className="text-red-500">-{ps.deduction}</span>}
                              </div>
                              <div className="text-right flex-shrink-0">
                                <div className="text-lg font-800 text-purple-700">{Number(ps.final_score).toFixed(2)}</div>
                                <div className="text-xs text-purple-400">Score final</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Rules Alert Modal ── */}
      {showRulesAlert && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className={`bg-white rounded-2xl shadow-2xl w-full max-w-sm border-2 ${showRulesAlert.type === 'disqualification' ? 'border-red-400' : showRulesAlert.type === 'superiority' ? 'border-amber-400' : 'border-orange-400'}`}>
            <div className={`p-5 rounded-t-2xl text-center ${showRulesAlert.type === 'disqualification' ? 'bg-red-50' : showRulesAlert.type === 'superiority' ? 'bg-amber-50' : 'bg-orange-50'}`}>
              <div className="text-4xl mb-2">
                {showRulesAlert.type === 'disqualification' ? '🚫' : showRulesAlert.type === 'superiority' ? '🏆' : '🛑'}
              </div>
              <h3 className={`text-base font-800 ${showRulesAlert.type === 'disqualification' ? 'text-red-800' : showRulesAlert.type === 'superiority' ? 'text-amber-800' : 'text-orange-800'}`}>
                {showRulesAlert.type === 'disqualification' ? 'Disqualification' : showRulesAlert.type === 'superiority' ? 'Supériorité Technique' : 'RSC — Arrêt du Combat'}
              </h3>
              <p className="text-sm text-navy-600 mt-1">{showRulesAlert.message}</p>
            </div>
            <div className="p-4 text-center">
              <button onClick={() => setShowRulesAlert(null)}
                className="px-6 py-2.5 rounded-xl bg-navy-800 text-white text-sm font-700 hover:bg-navy-900">
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Winner declaration modal ── */}
      {showWinnerModal && activeBout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-800 flex items-center gap-2">
                <Trophy size={16} className="text-amber-500" /> Déclarer le vainqueur
              </h3>
              <button onClick={() => setShowWinnerModal(false)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400"><X size={16} /></button>
            </div>
            <div className="p-5 space-y-3">
              <button onClick={() => declareWinner('red')}
                className="w-full py-4 rounded-2xl bg-red-600 text-white font-800 text-base hover:bg-red-700 transition-all flex items-center justify-center gap-3">
                <Flag size={18} /> {activeBout.red_athlete_name || 'Rouge'} — ROUGE
              </button>
              <button onClick={() => declareWinner('blue')}
                className="w-full py-4 rounded-2xl bg-blue-600 text-white font-800 text-base hover:bg-blue-700 transition-all flex items-center justify-center gap-3">
                <Flag size={18} /> {activeBout.blue_athlete_name || 'Bleu'} — BLEU
              </button>
              <button onClick={() => declareWinner('draw')}
                className="w-full py-3 rounded-2xl border-2 border-navy-200 text-navy-600 font-700 text-sm hover:bg-navy-50 transition-all">
                Match nul
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── New bout modal ── */}
      {showNewBoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-4">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-800 flex items-center gap-2">
                <Plus size={16} className="text-primary-500" /> Nouveau combat
              </h3>
              <button onClick={() => setShowNewBoutModal(false)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400"><X size={16} /></button>
            </div>
            <div className="p-5 space-y-4">
              {/* Type */}
              <div>
                <label className="block text-xs font-700 text-navy-600 mb-2">Type de combat</label>
                <div className="flex gap-2">
                  {(['kyorugi', 'poomsae'] as const).map(t => (
                    <button key={t} onClick={() => setNewBout(b => ({ ...b, bout_type: t }))}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-700 border-2 transition-all ${newBout.bout_type === t ? (t === 'kyorugi' ? 'border-red-500 bg-red-50 text-red-700' : 'border-purple-500 bg-purple-50 text-purple-700') : 'border-navy-200 text-navy-500 hover:border-navy-300'}`}>
                      {t === 'kyorugi' ? '⚔ Kyorugi' : '⭐ Poomsae'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Compétition</label>
                  <select value={newBout.competition_id || ''} onChange={e => setNewBout(b => ({ ...b, competition_id: e.target.value }))}
                    className={inputCls}>
                    <option value="">— Sélectionner —</option>
                    {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">N° Tatami</label>
                  <input type="number" min="1" className={inputCls} value={newBout.tatami_number || ''}
                    onChange={e => setNewBout(b => ({ ...b, tatami_number: parseInt(e.target.value) || 1 }))} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Catégorie</label>
                  <input className={inputCls} placeholder="ex: Senior H -80kg" value={newBout.category_name || ''}
                    onChange={e => setNewBout(b => ({ ...b, category_name: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">Tour</label>
                  <input className={inputCls} placeholder="ex: Quart de finale" value={newBout.round_name || ''}
                    onChange={e => setNewBout(b => ({ ...b, round_name: e.target.value }))} />
                </div>
              </div>

              {newBout.bout_type === 'kyorugi' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-red-600 mb-1">Athlète Rouge</label>
                      <input className={inputCls} placeholder="Nom" value={newBout.red_athlete_name || ''}
                        onChange={e => setNewBout(b => ({ ...b, red_athlete_name: e.target.value }))} />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-red-600 mb-1">Club Rouge</label>
                      <input className={inputCls} placeholder="Club" value={newBout.red_club || ''}
                        onChange={e => setNewBout(b => ({ ...b, red_club: e.target.value }))} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-blue-600 mb-1">Athlète Bleu</label>
                      <input className={inputCls} placeholder="Nom" value={newBout.blue_athlete_name || ''}
                        onChange={e => setNewBout(b => ({ ...b, blue_athlete_name: e.target.value }))} />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-blue-600 mb-1">Club Bleu</label>
                      <input className={inputCls} placeholder="Club" value={newBout.blue_club || ''}
                        onChange={e => setNewBout(b => ({ ...b, blue_club: e.target.value }))} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1">Durée (secondes)</label>
                      <input type="number" min="30" className={inputCls} value={newBout.duration_secs || 120}
                        onChange={e => setNewBout(b => ({ ...b, duration_secs: parseInt(e.target.value) || 120, time_remaining_secs: parseInt(e.target.value) || 120 }))} />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-600 mb-1">Arbitre</label>
                      <input className={inputCls} placeholder="Nom de l'arbitre" value={newBout.referee_name || ''}
                        onChange={e => setNewBout(b => ({ ...b, referee_name: e.target.value }))} />
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="flex gap-3 p-5 pt-0">
              <button onClick={() => setShowNewBoutModal(false)} className="flex-1 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={createBout} disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center gap-2">
                {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />} Créer
              </button>
            </div>
          </div>
        </div>
      )}

      {showSelectorModal && <CompetitionSelectorModal onSelect={comp => setSelectedComp(comp.id)} />}

      {/* ── Poomsae score modal ── */}
      {showPoomsaeModal && activeBout && (
        <PoomsaeScoreModal
          boutId={activeBout.id}
          onClose={() => setShowPoomsaeModal(false)}
          onSaved={() => fetchPoomsaeScores(activeBout.id)}
          addToast={addToast as (t: { type: string; message: string }) => void}
        />
      )}
    </div>
  );
}
