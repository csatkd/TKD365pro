'use client';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import CompetitionWorkflowBanner from '@/components/CompetitionWorkflowBanner';
import CompetitionSelectorModal from '@/components/CompetitionSelectorModal';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Shield, Swords, ChevronDown, Wifi, WifiOff, Plus, Minus, Save, Lock, Unlock, Trophy, AlertTriangle, CheckCircle2, Clock, Play, Flag, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useWorkflowGuard } from '@/hooks/useWorkflowGuard';
import WorkflowBlockedBanner from '@/components/WorkflowBlockedBanner';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
}

interface MatchSlot {
  id: string;
  competition_id: string;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  slot_status: string;
}

interface RoundScore {
  round_number: number;
  round_label: string;
  red_body_points: number;
  red_head_points: number;
  red_penalties: number;
  blue_body_points: number;
  blue_head_points: number;
  blue_penalties: number;
  is_locked: boolean;
  id?: string;
}

interface MatchSummary {
  red_total_score: number;
  blue_total_score: number;
  red_total_penalties: number;
  blue_total_penalties: number;
  rounds_completed: number;
  match_status: string;
  winner: string | null;
  decision_type: string | null;
}

const ROUNDS_CONFIG = [
  { number: 1, label: 'Round 1' },
  { number: 2, label: 'Round 2' },
  { number: 3, label: 'Round 3' },
  { number: 4, label: 'Prolongation' },
];

const DEFAULT_ROUND = (): RoundScore => ({
  round_number: 1,
  round_label: 'Round 1',
  red_body_points: 0,
  red_head_points: 0,
  red_penalties: 0,
  blue_body_points: 0,
  blue_head_points: 0,
  blue_penalties: 0,
  is_locked: false,
});

function calcTotal(r: RoundScore, side: 'red' | 'blue') {
  return side === 'red'
    ? r.red_body_points + r.red_head_points
    : r.blue_body_points + r.blue_head_points;
}

// ─── Counter Button ───────────────────────────────────────────────────────────

interface CounterProps {
  value: number;
  onIncrement: () => void;
  onDecrement: () => void;
  disabled?: boolean;
  color?: 'red' | 'blue';
  label: string;
  points?: number;
}

function Counter({ value, onIncrement, onDecrement, disabled, color = 'red', label, points }: CounterProps) {
  const base = color === 'red' ?'border-red-300 bg-red-50' :'border-blue-300 bg-blue-50';
  const btnInc = color === 'red' ?'bg-red-600 hover:bg-red-700 text-white' :'bg-blue-600 hover:bg-blue-700 text-white';
  const btnDec = 'bg-slate-200 hover:bg-slate-300 text-slate-700';

  return (
    <div className={`flex flex-col items-center gap-1 border rounded-xl p-3 ${base}`}>
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</span>
      {points !== undefined && (
        <span className="text-xs text-slate-400">{points > 0 ? `+${points} pt${points > 1 ? 's' : ''}` : 'Pénalité'}</span>
      )}
      <div className="flex items-center gap-2 mt-1">
        <button
          onClick={onDecrement}
          disabled={disabled || value <= 0}
          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-lg transition-colors ${btnDec} disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Minus size={14} />
        </button>
        <span className="w-10 text-center text-2xl font-bold text-slate-800">{value}</span>
        <button
          onClick={onIncrement}
          disabled={disabled}
          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-lg transition-colors ${btnInc} disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function JudgeScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const { activeCompetition, showSelectorModal } = useActiveCompetition();

  // Selection state
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [matchSlots, setMatchSlots] = useState<MatchSlot[]>([]);
  const [selectedTatami, setSelectedTatami] = useState<number | ''>('');
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [selectedMatch, setSelectedMatch] = useState<MatchSlot | null>(null);

  // Scoring state
  const [activeRound, setActiveRound] = useState(1);
  const [rounds, setRounds] = useState<RoundScore[]>(
    ROUNDS_CONFIG.map(r => ({ ...DEFAULT_ROUND(), round_number: r.number, round_label: r.label }))
  );
  const [summary, setSummary] = useState<MatchSummary>({
    red_total_score: 0, blue_total_score: 0,
    red_total_penalties: 0, blue_total_penalties: 0,
    rounds_completed: 0, match_status: 'pending',
    winner: null, decision_type: null,
  });
  const [matchStatus, setMatchStatus] = useState<'pending' | 'in_progress' | 'completed'>('pending');
  const [winner, setWinner] = useState<'red' | 'blue' | null>(null);
  const [decisionType, setDecisionType] = useState('points');

  // UI state
  const [loadingComps, setLoadingComps] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [saving, setSaving] = useState(false);
  const [synced, setSynced] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const workflowGuard = useWorkflowGuard(selectedCompId, ['enrollment', 'validation', 'draws', 'tatami']);

  // ── Fetch competitions ──────────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    setLoadingComps(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, date_start, city')
      .eq('comp_type', 'Kyorugi')
      .order('date_start', { ascending: false });
    if (!error) setCompetitions((data as Competition[]) || []);
    setLoadingComps(false);
  }, []);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  // ── Sync active competition from context ────────────────────────────────────
  useEffect(() => {
    if (activeCompetition?.id && activeCompetition.id !== selectedCompId) {
      setSelectedCompId(activeCompetition.id);
    }
  }, [activeCompetition]);

  // ── Fetch match slots for selected competition ──────────────────────────────
  const fetchMatchSlots = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoadingSlots(true);
    const { data, error } = await supabase
      .from('tatami_match_slots')
      .select('id, competition_id, category_name, match_id, red_athlete, blue_athlete, round_name, tatami_number, scheduled_time, slot_status')
      .eq('competition_id', compId)
      .in('slot_status', ['scheduled', 'in_progress'])
      .order('tatami_number', { ascending: true })
      .order('scheduled_time', { ascending: true });
    if (!error) setMatchSlots((data as MatchSlot[]) || []);
    setLoadingSlots(false);
  }, []);

  useEffect(() => {
    if (selectedCompId) {
      fetchMatchSlots(selectedCompId);
      setSelectedTatami('');
      setSelectedMatchId('');
      setSelectedMatch(null);
    }
  }, [selectedCompId, fetchMatchSlots]);

  // ── Filtered matches by tatami ──────────────────────────────────────────────
  const tatamiNumbers = [...new Set(matchSlots.map(m => m.tatami_number))].sort((a, b) => a - b);
  const filteredMatches = selectedTatami !== ''
    ? matchSlots.filter(m => m.tatami_number === selectedTatami)
    : matchSlots;

  // ── Load existing scores when match selected ────────────────────────────────
  const loadExistingScores = useCallback(async (matchSlotId: string) => {
    const { data, error } = await supabase
      .from('match_round_scores')
      .select('*')
      .eq('match_slot_id', matchSlotId)
      .order('round_number');
    if (error) return;

    if (data && data.length > 0) {
      const updated = ROUNDS_CONFIG.map(r => {
        const existing = data.find((d: any) => d.round_number === r.number);
        if (existing) {
          return {
            round_number: r.number,
            round_label: r.label,
            red_body_points: existing.red_body_points,
            red_head_points: existing.red_head_points,
            red_penalties: existing.red_penalties,
            blue_body_points: existing.blue_body_points,
            blue_head_points: existing.blue_head_points,
            blue_penalties: existing.blue_penalties,
            is_locked: existing.is_locked,
            id: existing.id,
          };
        }
        return { ...DEFAULT_ROUND(), round_number: r.number, round_label: r.label };
      });
      setRounds(updated);
    } else {
      setRounds(ROUNDS_CONFIG.map(r => ({ ...DEFAULT_ROUND(), round_number: r.number, round_label: r.label })));
    }

    // Load summary
    const { data: sumData } = await supabase
      .from('match_score_summary')
      .select('*')
      .eq('match_slot_id', matchSlotId)
      .maybeSingle();
    if (sumData) {
      setSummary(sumData as MatchSummary);
      setMatchStatus(sumData.match_status as any);
      setWinner(sumData.winner as any);
      setDecisionType(sumData.decision_type || 'points');
    } else {
      setSummary({ red_total_score: 0, blue_total_score: 0, red_total_penalties: 0, blue_total_penalties: 0, rounds_completed: 0, match_status: 'pending', winner: null, decision_type: null });
      setMatchStatus('pending');
      setWinner(null);
    }
  }, []);

  useEffect(() => {
    if (selectedMatchId) {
      const match = matchSlots.find(m => m.id === selectedMatchId) || null;
      setSelectedMatch(match);
      setActiveRound(1);
      loadExistingScores(selectedMatchId);
    }
  }, [selectedMatchId, matchSlots, loadExistingScores]);

  // ── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedMatchId) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const channel = supabase
      .channel(`judge_scoring_${selectedMatchId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_round_scores', filter: `match_slot_id=eq.${selectedMatchId}` },
        () => { loadExistingScores(selectedMatchId); setSynced(true); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_score_summary', filter: `match_slot_id=eq.${selectedMatchId}` },
        (payload: any) => { if (payload.new) setSummary(payload.new as MatchSummary); })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedMatchId, loadExistingScores]);

  // ── Compute totals ──────────────────────────────────────────────────────────
  const computedSummary = React.useMemo(() => {
    const redTotal = rounds.reduce((s, r) => s + r.red_body_points + r.red_head_points, 0);
    const blueTotal = rounds.reduce((s, r) => s + r.blue_body_points + r.blue_head_points, 0);
    const redPen = rounds.reduce((s, r) => s + r.red_penalties, 0);
    const bluePen = rounds.reduce((s, r) => s + r.blue_penalties, 0);
    return { redTotal, blueTotal, redPen, bluePen };
  }, [rounds]);

  // ── Update round field ──────────────────────────────────────────────────────
  const updateRound = (roundNum: number, field: keyof RoundScore, delta: number) => {
    setRounds(prev => prev.map(r => {
      if (r.round_number !== roundNum || r.is_locked) return r;
      const cur = r[field] as number;
      const next = Math.max(0, cur + delta);
      return { ...r, [field]: next };
    }));
    setSynced(false);
  };

  // ── Save round scores ───────────────────────────────────────────────────────
  const saveRound = async (roundNum: number) => {
    if (!selectedMatchId || !selectedMatch) return;
    setSaving(true);
    const r = rounds.find(x => x.round_number === roundNum);
    if (!r) { setSaving(false); return; }

    const payload = {
      competition_id: selectedMatch.competition_id,
      match_slot_id: selectedMatchId,
      tatami_number: selectedMatch.tatami_number,
      category_name: selectedMatch.category_name,
      red_athlete: selectedMatch.red_athlete,
      blue_athlete: selectedMatch.blue_athlete,
      round_number: r.round_number,
      round_label: r.round_label,
      red_body_points: r.red_body_points,
      red_head_points: r.red_head_points,
      red_penalties: r.red_penalties,
      blue_body_points: r.blue_body_points,
      blue_head_points: r.blue_head_points,
      blue_penalties: r.blue_penalties,
      is_locked: r.is_locked,
      entered_by: user?.id,
    };

    const { error } = r.id
      ? await supabase.from('match_round_scores').update(payload).eq('id', r.id)
      : await supabase.from('match_round_scores').upsert(payload, { onConflict: 'match_slot_id,round_number' });

    if (error) {
      addToast({ type: 'error', message: `Erreur sauvegarde round ${roundNum}: ${error.message}` });
    } else {
      addToast({ type: 'success', message: `Round ${roundNum} sauvegardé` });
      setSynced(true);
      await syncSummary();
    }
    setSaving(false);
  };

  // ── Lock round ──────────────────────────────────────────────────────────────
  const toggleLockRound = async (roundNum: number) => {
    setRounds(prev => prev.map(r =>
      r.round_number === roundNum ? { ...r, is_locked: !r.is_locked } : r
    ));
    await saveRound(roundNum);
  };

  // ── Sync summary to staff dashboard ────────────────────────────────────────
  const syncSummary = async () => {
    if (!selectedMatchId || !selectedMatch) return;
    const redTotal = rounds.reduce((s, r) => s + r.red_body_points + r.red_head_points, 0);
    const blueTotal = rounds.reduce((s, r) => s + r.blue_body_points + r.blue_head_points, 0);
    const redPen = rounds.reduce((s, r) => s + r.red_penalties, 0);
    const bluePen = rounds.reduce((s, r) => s + r.blue_penalties, 0);
    const completed = rounds.filter(r => r.red_body_points + r.red_head_points + r.blue_body_points + r.blue_head_points + r.red_penalties + r.blue_penalties > 0).length;

    const summaryPayload = {
      competition_id: selectedMatch.competition_id,
      match_slot_id: selectedMatchId,
      tatami_number: selectedMatch.tatami_number,
      category_name: selectedMatch.category_name,
      red_athlete: selectedMatch.red_athlete,
      blue_athlete: selectedMatch.blue_athlete,
      red_total_score: redTotal,
      blue_total_score: blueTotal,
      red_total_penalties: redPen,
      blue_total_penalties: bluePen,
      rounds_completed: completed,
      match_status: matchStatus,
      winner,
      decision_type: winner ? decisionType : null,
      last_updated: new Date().toISOString(),
      entered_by: user?.id,
    };

    await supabase.from('match_score_summary').upsert(summaryPayload, { onConflict: 'match_slot_id' });
  };

  // ── Finalize match ──────────────────────────────────────────────────────────
  const finalizeMatch = async () => {
    if (!selectedMatchId || !winner) {
      addToast({ type: 'error', message: 'Sélectionnez un vainqueur avant de finaliser' });
      return;
    }
    setSaving(true);
    setMatchStatus('completed');

    // Update slot status
    await supabase.from('tatami_match_slots').update({ slot_status: 'completed' }).eq('id', selectedMatchId);

    // Sync final summary
    await syncSummary();

    addToast({ type: 'success', message: 'Match finalisé et synchronisé avec le tableau de bord staff ✓' });
    setSaving(false);
  };

  // ── Start match ─────────────────────────────────────────────────────────────
  const startMatch = async () => {
    if (!selectedMatchId) return;
    setMatchStatus('in_progress');
    await supabase.from('tatami_match_slots').update({ slot_status: 'in_progress' }).eq('id', selectedMatchId);
    await syncSummary();
    addToast({ type: 'success', message: 'Match démarré' });
  };

  const currentRound = rounds.find(r => r.round_number === activeRound) || rounds[0];
  const isMatchActive = matchStatus === 'in_progress';
  const isMatchDone = matchStatus === 'completed';

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <CompetitionWorkflowBanner
        currentStep="scoring"
        completedSteps={['enrollment', 'validation', 'draws', 'tatami']}
        showNextStep={isMatchDone}
        nextStepHref="/competition-results"
        nextStepLabel="Étape suivante : Résultats Finaux"
      />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-6">

        {/* ── Header ── */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center">
              <Shield size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-800">Saisie Scores — Arbitre</h1>
              <p className="text-sm text-slate-500">Saisie round par round · Sync temps réel staff</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <ActiveCompetitionBadge />
            {realtimeConnected
              ? <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full"><Wifi size={12} /> Connecté</span>
              : <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-full"><WifiOff size={12} /> Hors ligne</span>
            }
            {!synced && (
              <span className="flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full">
                <AlertTriangle size={12} /> Non sauvegardé
              </span>
            )}
            {isMatchDone && (
              <Link
                href="/competition-results"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors"
              >
                <Trophy size={12} /> Voir les résultats →
              </Link>
            )}
          </div>
        </div>

        {/* ── Selection Panel ── */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-5">
          <h2 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
            <Swords size={15} className="text-slate-400" /> Sélection du combat
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Competition */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Compétition</label>
              {loadingComps ? (
                <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
              ) : (
                <div className="relative">
                  <select
                    value={selectedCompId}
                    onChange={e => setSelectedCompId(e.target.value)}
                    className="w-full appearance-none border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-red-500 pr-8"
                  >
                    <option value="">— Choisir —</option>
                    {competitions.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
                </div>
              )}
            </div>

            {/* Tatami */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Tatami</label>
              <div className="relative">
                <select
                  value={selectedTatami}
                  onChange={e => { setSelectedTatami(e.target.value === '' ? '' : Number(e.target.value)); setSelectedMatchId(''); }}
                  disabled={!selectedCompId || loadingSlots}
                  className="w-full appearance-none border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-red-500 pr-8 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="">— Tous les tatamis —</option>
                  {tatamiNumbers.map(n => (
                    <option key={n} value={n}>Tatami {n}</option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Match */}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Combat</label>
              <div className="relative">
                <select
                  value={selectedMatchId}
                  onChange={e => setSelectedMatchId(e.target.value)}
                  disabled={!selectedCompId || loadingSlots || filteredMatches.length === 0}
                  className="w-full appearance-none border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-red-500 pr-8 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="">— Choisir un combat —</option>
                  {filteredMatches.map(m => (
                    <option key={m.id} value={m.id}>
                      T{m.tatami_number} · {m.category_name} · {m.red_athlete} vs {m.blue_athlete}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
              </div>
              {loadingSlots && <p className="text-xs text-slate-400 mt-1 flex items-center gap-1"><Loader2 size={10} className="animate-spin" /> Chargement…</p>}
            </div>
          </div>
        </div>

        {/* ── Workflow guard: block if prior steps not done ── */}
        {selectedCompId && workflowGuard.loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 size={24} className="animate-spin text-slate-400" />
          </div>
        )}

        {selectedCompId && !workflowGuard.loading && !workflowGuard.isUnlocked && (
          <WorkflowBlockedBanner
            missingSteps={workflowGuard.missingSteps}
            missingStepLabels={workflowGuard.missingStepLabels}
            onRefresh={workflowGuard.refresh}
            refreshing={workflowGuard.loading}
          />
        )}

        {/* ── Match Info Banner ── */}
        {selectedMatch && workflowGuard.isUnlocked && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-4">
                {/* Red corner */}
                <div className="text-center">
                  <div className="w-3 h-3 rounded-full bg-red-500 mx-auto mb-1" />
                  <p className="text-xs text-slate-500">Coin Rouge</p>
                  <p className="font-bold text-slate-800 text-sm">{selectedMatch.red_athlete}</p>
                </div>
                <div className="text-slate-300 font-bold text-lg">VS</div>
                {/* Blue corner */}
                <div className="text-center">
                  <div className="w-3 h-3 rounded-full bg-blue-500 mx-auto mb-1" />
                  <p className="text-xs text-slate-500">Coin Bleu</p>
                  <p className="font-bold text-slate-800 text-sm">{selectedMatch.blue_athlete}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="bg-slate-100 px-2 py-1 rounded-lg font-medium">{selectedMatch.category_name}</span>
                <span className="bg-slate-100 px-2 py-1 rounded-lg font-medium">Tatami {selectedMatch.tatami_number}</span>
                <span className="bg-slate-100 px-2 py-1 rounded-lg font-medium">{selectedMatch.round_name}</span>
              </div>
              {/* Status + actions */}
              <div className="flex items-center gap-2">
                {matchStatus === 'pending' && (
                  <button onClick={startMatch} className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition-colors">
                    <Play size={13} /> Démarrer
                  </button>
                )}
                {isMatchDone && (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full">
                    <CheckCircle2 size={13} /> Terminé
                  </span>
                )}
                {isMatchActive && (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full animate-pulse">
                    <Clock size={13} /> En cours
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Scoring Panel ── */}
        {selectedMatch && workflowGuard.isUnlocked && (
          <>
            {/* Round tabs */}
            <div className="flex gap-2 mb-4">
              {ROUNDS_CONFIG.map(r => {
                const rd = rounds.find(x => x.round_number === r.number)!;
                const hasData = rd && (rd.red_body_points + rd.red_head_points + rd.blue_body_points + rd.blue_head_points + rd.red_penalties + rd.blue_penalties) > 0;
                return (
                  <button
                    key={r.number}
                    onClick={() => setActiveRound(r.number)}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                      activeRound === r.number
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-600 hover:border-red-300'
                    }`}
                  >
                    {r.label}
                    {rd?.is_locked && <Lock size={11} className={activeRound === r.number ? 'text-red-200' : 'text-slate-400'} />}
                    {hasData && !rd?.is_locked && <span className={`w-1.5 h-1.5 rounded-full ${activeRound === r.number ? 'bg-red-200' : 'bg-emerald-400'}`} />}
                  </button>
                );
              })}
            </div>

            {/* Score entry grid */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-700">{currentRound?.round_label}</h3>
                <div className="flex items-center gap-2">
                  {currentRound?.is_locked ? (
                    <button onClick={() => toggleLockRound(activeRound)} className="flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg hover:bg-amber-100 transition-colors">
                      <Unlock size={12} /> Déverrouiller
                    </button>
                  ) : (
                    <button onClick={() => toggleLockRound(activeRound)} disabled={saving || !isMatchActive} className="flex items-center gap-1.5 text-xs text-slate-600 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-200 transition-colors disabled:opacity-40">
                      <Lock size={12} /> Verrouiller
                    </button>
                  )}
                  <button
                    onClick={() => saveRound(activeRound)}
                    disabled={saving || currentRound?.is_locked || !isMatchActive}
                    className="flex items-center gap-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 px-4 py-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                    Sauvegarder
                  </button>
                </div>
              </div>

              {currentRound?.is_locked && (
                <div className="mb-4 flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <Lock size={12} /> Ce round est verrouillé. Déverrouillez pour modifier.
                </div>
              )}

              <div className="grid grid-cols-2 gap-6">
                {/* Red side */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-3 h-3 rounded-full bg-red-500" />
                    <span className="font-semibold text-red-700 text-sm">{selectedMatch.red_athlete}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Counter
                      value={currentRound?.red_body_points || 0}
                      onIncrement={() => updateRound(activeRound, 'red_body_points', 1)}
                      onDecrement={() => updateRound(activeRound, 'red_body_points', -1)}
                      disabled={currentRound?.is_locked || !isMatchActive}
                      color="red"
                      label="Corps"
                      points={1}
                    />
                    <Counter
                      value={currentRound?.red_head_points || 0}
                      onIncrement={() => updateRound(activeRound, 'red_head_points', 1)}
                      onDecrement={() => updateRound(activeRound, 'red_head_points', -1)}
                      disabled={currentRound?.is_locked || !isMatchActive}
                      color="red"
                      label="Tête"
                      points={3}
                    />
                    <Counter
                      value={currentRound?.red_penalties || 0}
                      onIncrement={() => updateRound(activeRound, 'red_penalties', 1)}
                      onDecrement={() => updateRound(activeRound, 'red_penalties', -1)}
                      disabled={currentRound?.is_locked || !isMatchActive}
                      color="red"
                      label="Gam-jeom"
                      points={0}
                    />
                  </div>
                  <div className="mt-3 text-center bg-red-50 border border-red-200 rounded-xl py-2">
                    <span className="text-xs text-red-500 font-medium">Total Round</span>
                    <p className="text-3xl font-black text-red-700">{calcTotal(currentRound, 'red')}</p>
                  </div>
                </div>

                {/* Blue side */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-3 h-3 rounded-full bg-blue-500" />
                    <span className="font-semibold text-blue-700 text-sm">{selectedMatch.blue_athlete}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Counter
                      value={currentRound?.blue_body_points || 0}
                      onIncrement={() => updateRound(activeRound, 'blue_body_points', 1)}
                      onDecrement={() => updateRound(activeRound, 'blue_body_points', -1)}
                      disabled={currentRound?.is_locked || !isMatchActive}
                      color="blue"
                      label="Corps"
                      points={1}
                    />
                    <Counter
                      value={currentRound?.blue_head_points || 0}
                      onIncrement={() => updateRound(activeRound, 'blue_head_points', 1)}
                      onDecrement={() => updateRound(activeRound, 'blue_head_points', -1)}
                      disabled={currentRound?.is_locked || !isMatchActive}
                      color="blue"
                      label="Tête"
                      points={3}
                    />
                    <Counter
                      value={currentRound?.blue_penalties || 0}
                      onIncrement={() => updateRound(activeRound, 'blue_penalties', 1)}
                      onDecrement={() => updateRound(activeRound, 'blue_penalties', -1)}
                      disabled={currentRound?.is_locked || !isMatchActive}
                      color="blue"
                      label="Gam-jeom"
                      points={0}
                    />
                  </div>
                  <div className="mt-3 text-center bg-blue-50 border border-blue-200 rounded-xl py-2">
                    <span className="text-xs text-blue-500 font-medium">Total Round</span>
                    <p className="text-3xl font-black text-blue-700">{calcTotal(currentRound, 'blue')}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Score Summary ── */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mb-5">
              <h3 className="font-semibold text-slate-700 mb-4 flex items-center gap-2">
                <Trophy size={15} className="text-amber-500" /> Récapitulatif du match
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-2 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Round</th>
                      <th className="text-center py-2 px-3 text-xs font-semibold text-red-600 uppercase tracking-wide">Rouge</th>
                      <th className="text-center py-2 px-3 text-xs font-semibold text-red-400 uppercase tracking-wide">Gam-j.</th>
                      <th className="text-center py-2 px-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">—</th>
                      <th className="text-center py-2 px-3 text-xs font-semibold text-blue-400 uppercase tracking-wide">Gam-j.</th>
                      <th className="text-center py-2 px-3 text-xs font-semibold text-blue-600 uppercase tracking-wide">Bleu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rounds.map(r => {
                      const redT = calcTotal(r, 'red');
                      const blueT = calcTotal(r, 'blue');
                      const hasData = redT + blueT + r.red_penalties + r.blue_penalties > 0;
                      return (
                        <tr key={r.round_number} className={`border-b border-slate-50 ${activeRound === r.round_number ? 'bg-slate-50' : ''}`}>
                          <td className="py-2 px-3 font-medium text-slate-700 flex items-center gap-1.5">
                            {r.round_label}
                            {r.is_locked && <Lock size={10} className="text-slate-400" />}
                          </td>
                          <td className={`py-2 px-3 text-center font-bold ${redT > blueT && hasData ? 'text-red-700' : 'text-slate-600'}`}>{redT}</td>
                          <td className="py-2 px-3 text-center text-red-400 text-xs">{r.red_penalties > 0 ? `-${r.red_penalties}` : '—'}</td>
                          <td className="py-2 px-3 text-center text-slate-300">|</td>
                          <td className="py-2 px-3 text-center text-blue-400 text-xs">{r.blue_penalties > 0 ? `-${r.blue_penalties}` : '—'}</td>
                          <td className={`py-2 px-3 text-center font-bold ${blueT > redT && hasData ? 'text-blue-700' : 'text-slate-600'}`}>{blueT}</td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-50 font-bold border-t-2 border-slate-200">
                      <td className="py-3 px-3 text-slate-700">TOTAL</td>
                      <td className={`py-3 px-3 text-center text-lg ${computedSummary.redTotal > computedSummary.blueTotal ? 'text-red-700' : 'text-slate-600'}`}>{computedSummary.redTotal}</td>
                      <td className="py-3 px-3 text-center text-red-400 text-xs">{computedSummary.redPen > 0 ? `-${computedSummary.redPen}` : '—'}</td>
                      <td className="py-3 px-3 text-center text-slate-300">|</td>
                      <td className="py-3 px-3 text-center text-blue-400 text-xs">{computedSummary.bluePen > 0 ? `-${computedSummary.bluePen}` : '—'}</td>
                      <td className={`py-3 px-3 text-center text-lg ${computedSummary.blueTotal > computedSummary.redTotal ? 'text-blue-700' : 'text-slate-600'}`}>{computedSummary.blueTotal}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* ── Decision & Finalize ── */}
            {!isMatchDone && isMatchActive && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                <h3 className="font-semibold text-slate-700 mb-4 flex items-center gap-2">
                  <Flag size={15} className="text-slate-400" /> Décision finale
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  {/* Winner */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-2">Vainqueur</label>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setWinner('red')}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-bold border-2 transition-all ${winner === 'red' ? 'bg-red-600 text-white border-red-600' : 'bg-red-50 text-red-700 border-red-200 hover:border-red-400'}`}
                      >
                        Rouge
                      </button>
                      <button
                        onClick={() => setWinner('blue')}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-bold border-2 transition-all ${winner === 'blue' ? 'bg-blue-600 text-white border-blue-600' : 'bg-blue-50 text-blue-700 border-blue-200 hover:border-blue-400'}`}
                      >
                        Bleu
                      </button>
                    </div>
                  </div>

                  {/* Decision type */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-2">Type de décision</label>
                    <div className="relative">
                      <select
                        value={decisionType}
                        onChange={e => setDecisionType(e.target.value)}
                        className="w-full appearance-none border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-red-500 pr-8"
                      >
                        <option value="points">Points</option>
                        <option value="gam_jeom">Gam-jeom</option>
                        <option value="golden_point">Point d'or</option>
                        <option value="referee_decision">Décision arbitre</option>
                        <option value="disqualification">Disqualification</option>
                        <option value="withdrawal">Abandon</option>
                      </select>
                      <ChevronDown size={14} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
                    </div>
                  </div>

                  {/* Finalize button */}
                  <div className="flex items-end">
                    <button
                      onClick={finalizeMatch}
                      disabled={saving || !winner}
                      className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {saving ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                      Finaliser & Synchroniser
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-400 flex items-center gap-1.5">
                  <Wifi size={11} /> La finalisation synchronise automatiquement les scores vers le tableau de bord staff en temps réel.
                </p>
              </div>
            )}

            {/* Match completed banner */}
            {isMatchDone && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex items-center gap-3">
                <CheckCircle2 size={24} className="text-emerald-600 flex-shrink-0" />
                <div>
                  <p className="font-semibold text-emerald-800">Match finalisé</p>
                  <p className="text-sm text-emerald-600">
                    Vainqueur : <strong>{winner === 'red' ? selectedMatch.red_athlete : selectedMatch.blue_athlete}</strong> · Scores synchronisés avec le tableau de bord staff
                  </p>
                </div>
              </div>
            )}
          </>
        )}

        {/* Empty state */}
        {!selectedMatch && !loadingComps && workflowGuard.isUnlocked && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-12 text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-4">
              <Swords size={28} className="text-slate-400" />
            </div>
            <h3 className="font-semibold text-slate-700 mb-2">Aucun combat sélectionné</h3>
            <p className="text-sm text-slate-400 max-w-sm mx-auto">
              Sélectionnez une compétition, un tatami et un combat pour commencer la saisie des scores.
            </p>
          </div>
        )}
      </div>
      {showSelectorModal && <CompetitionSelectorModal onSelect={comp => setSelectedCompId(comp.id)} />}
    </div>
  );
}
