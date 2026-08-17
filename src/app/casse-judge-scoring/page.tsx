'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { Zap, Save, Lock, Unlock, Loader2, CheckCircle2, Plus, Minus, Users, Wifi, WifiOff, ChevronDown, ChevronUp, Target, BarChart3, Flame,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useWorkflowGuard } from '@/hooks/useWorkflowGuard';
import WorkflowBlockedBanner from '@/components/WorkflowBlockedBanner';
import { useArbiterScope } from '@/hooks/useArbiterScope';
import { arbiterCanScoreTatami } from '@/lib/rolePermissions';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
}

interface CasseReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  weight_category: string;
  board_difficulty: string;
  board_count: number;
  technique_type: string;
  registration_status: string;
}

interface JudgeScore {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judge_number: number;
  judge_name: string;
  score_technique: number;
  score_presentation: number;
  technique_execution: number;
  technique_power: number;
  technique_speed: number;
  board_difficulty_score: number;
  board_feedback: string;
  deductions: number;
  judge_notes: string;
  is_locked: boolean;
}

interface RoundAggregate {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judges_count: number;
  raw_technique_sum: number;
  raw_presentation_sum: number;
  raw_execution_sum: number;
  raw_board_difficulty_sum: number;
  deductions_sum: number;
  trimmed_technique: number;
  trimmed_presentation: number;
  trimmed_execution: number;
  trimmed_board_difficulty: number;
  round_total: number;
  is_finalized: boolean;
}

const ROUNDS = [
  { number: 1, label: 'Qualifications' },
  { number: 2, label: 'Demi-finales' },
  { number: 3, label: 'Finale' },
];

// Board difficulty levels for Cassé
const BOARD_DIFFICULTY_LEVELS = [
  { value: 0, label: 'Aucune', desc: 'Pas de difficulté planche' },
  { value: 1, label: 'Niveau 1', desc: 'Planche simple' },
  { value: 2, label: 'Niveau 2', desc: 'Planche intermédiaire' },
  { value: 3, label: 'Niveau 3', desc: 'Planche avancée' },
  { value: 4, label: 'Niveau 4', desc: 'Planche difficile' },
  { value: 5, label: 'Niveau 5', desc: 'Planche maximale' },
];

function ScoreInput({
  value, onChange, disabled, label, max = 10, step = 0.1, color = 'primary',
}: {
  value: number; onChange: (v: number) => void; disabled?: boolean;
  label: string; max?: number; step?: number; color?: string;
}) {
  const btnClass =
    color === 'blue' ? 'bg-blue-500 hover:bg-blue-600' :
    color === 'purple' ? 'bg-purple-500 hover:bg-purple-600' :
    color === 'amber' ? 'bg-amber-500 hover:bg-amber-600' :
    color === 'green' ? 'bg-green-500 hover:bg-green-600' :
    color === 'orange' ? 'bg-orange-500 hover:bg-orange-600' :
    color === 'red'? 'bg-red-400 hover:bg-red-500' : 'bg-primary-500 hover:bg-primary-600';
  return (
    <div className="flex flex-col items-center gap-1">
      {label && <span className="text-xs font-600 text-navy-500 uppercase tracking-wide text-center">{label}</span>}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChange(Math.max(0, parseFloat((value - step).toFixed(2))))}
          disabled={disabled || value <= 0}
          className="w-7 h-7 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={12} />
        </button>
        <input
          type="number" min={0} max={max} step={step} value={value}
          onChange={e => onChange(Math.min(max, Math.max(0, parseFloat(e.target.value) || 0)))}
          disabled={disabled}
          className="w-16 text-center text-lg font-800 text-navy-800 border border-navy-200 rounded-xl py-1 focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-slate-50 disabled:text-navy-400"
        />
        <button
          onClick={() => onChange(Math.min(max, parseFloat((value + step).toFixed(2))))}
          disabled={disabled || value >= max}
          className={`w-7 h-7 rounded-xl ${btnClass} text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Plus size={12} />
        </button>
      </div>
      <span className="text-xs text-navy-400">/ {max}</span>
    </div>
  );
}

function BoardDifficultySelector({
  value, onChange, disabled,
}: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        {BOARD_DIFFICULTY_LEVELS.map(dl => (
          <button
            key={dl.value}
            onClick={() => !disabled && onChange(dl.value)}
            disabled={disabled}
            title={dl.desc}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-700 transition-all border ${
              value === dl.value
                ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                : 'bg-white text-navy-600 border-navy-200 hover:border-orange-300 hover:bg-orange-50'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {dl.label}
          </button>
        ))}
      </div>
      <span className="text-xs text-orange-600 font-600">Score difficulté: {value.toFixed(1)} pts</span>
    </div>
  );
}

function computeAggregate(
  scores: JudgeScore[], roundNumber: number, roundLabel: string, regId: string
): RoundAggregate {
  const roundScores = scores.filter(s => s.round_number === roundNumber);
  const n = roundScores.length;
  if (n === 0) {
    return {
      registration_id: regId, round_number: roundNumber, round_label: roundLabel,
      judges_count: 0, raw_technique_sum: 0, raw_presentation_sum: 0,
      raw_execution_sum: 0, raw_board_difficulty_sum: 0,
      deductions_sum: 0, trimmed_technique: 0, trimmed_presentation: 0,
      trimmed_execution: 0, trimmed_board_difficulty: 0,
      round_total: 0, is_finalized: false,
    };
  }

  const techScores = roundScores.map(s => s.score_technique).sort((a, b) => a - b);
  const presScores = roundScores.map(s => s.score_presentation).sort((a, b) => a - b);
  const execScores = roundScores.map(s => s.technique_execution).sort((a, b) => a - b);
  const boardScores = roundScores.map(s => s.board_difficulty_score).sort((a, b) => a - b);
  const deductions = roundScores.reduce((sum, s) => sum + s.deductions, 0);

  // WT standard: drop highest + lowest if 5 judges
  const trim = (arr: number[]) =>
    n >= 5 ? arr.slice(1, -1).reduce((s, v) => s + v, 0) : arr.reduce((s, v) => s + v, 0);

  const trimmedTech = trim(techScores);
  const trimmedPres = trim(presScores);
  const trimmedExec = trim(execScores);
  const trimmedBoard = trim(boardScores);

  const total = parseFloat((trimmedTech + trimmedPres + trimmedExec + trimmedBoard - deductions).toFixed(2));

  return {
    registration_id: regId, round_number: roundNumber, round_label: roundLabel,
    judges_count: n,
    raw_technique_sum: parseFloat(techScores.reduce((s, v) => s + v, 0).toFixed(2)),
    raw_presentation_sum: parseFloat(presScores.reduce((s, v) => s + v, 0).toFixed(2)),
    raw_execution_sum: parseFloat(execScores.reduce((s, v) => s + v, 0).toFixed(2)),
    raw_board_difficulty_sum: parseFloat(boardScores.reduce((s, v) => s + v, 0).toFixed(2)),
    deductions_sum: parseFloat(deductions.toFixed(2)),
    trimmed_technique: parseFloat(trimmedTech.toFixed(2)),
    trimmed_presentation: parseFloat(trimmedPres.toFixed(2)),
    trimmed_execution: parseFloat(trimmedExec.toFixed(2)),
    trimmed_board_difficulty: parseFloat(trimmedBoard.toFixed(2)),
    round_total: Math.max(0, total),
    is_finalized: roundScores.every(s => s.is_locked),
  };
}

export default function CasseJudgeScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [registrations, setRegistrations] = useState<CasseReg[]>([]);
  const [selectedRegId, setSelectedRegId] = useState('');
  const [selectedReg, setSelectedReg] = useState<CasseReg | null>(null);
  const [activeRound, setActiveRound] = useState(1);
  const [judgeCount, setJudgeCount] = useState(3);
  const [scores, setScores] = useState<JudgeScore[]>([]);
  const [aggregates, setAggregates] = useState<RoundAggregate[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [expandedJudge, setExpandedJudge] = useState<number | null>(null);
  const [selectedTatamiNumber, setSelectedTatamiNumber] = useState<number | null>(null);

  const workflowGuard = useWorkflowGuard(selectedCompId, ['enrollment', 'validation', 'draws', 'tatami']);

  // ── Arbiter scope ──────────────────────────────────────────────────────────
  const { scope: arbiterScope, loading: scopeLoading } = useArbiterScope(selectedCompId);
  const userRole = (user as any)?.role ?? null;
  const isSuperAdmin = (user as any)?.isSuperAdmin ?? false;
  const isStaffRole = isSuperAdmin || userRole === 'federation' || userRole === 'ligue';

  const scoringEnabled = selectedTatamiNumber === null
    ? false
    : arbiterCanScoreTatami(userRole, isSuperAdmin, arbiterScope ?? null, selectedTatamiNumber);
  const canScore = isStaffRole || scoringEnabled;

  const defaultScore = useCallback((i: number): JudgeScore => ({
    registration_id: selectedRegId,
    round_number: activeRound,
    round_label: ROUNDS.find(r => r.number === activeRound)?.label || '',
    judge_number: i + 1,
    judge_name: `Juge ${i + 1}`,
    score_technique: 0,
    score_presentation: 0,
    technique_execution: 0,
    technique_power: 0,
    technique_speed: 0,
    board_difficulty_score: 0,
    board_feedback: '',
    deductions: 0,
    judge_notes: '',
    is_locked: false,
  }), [selectedRegId, activeRound]);

  const currentRoundScores = useMemo(
    () => Array.from({ length: judgeCount }, (_, i) => {
      const existing = scores.find(s => s.round_number === activeRound && s.judge_number === i + 1);
      return existing || defaultScore(i);
    }),
    [scores, activeRound, judgeCount, defaultScore]
  );

  const liveAggregate = useMemo(
    () => computeAggregate(
      [...scores.filter(s => s.round_number !== activeRound), ...currentRoundScores],
      activeRound,
      ROUNDS.find(r => r.number === activeRound)?.label || '',
      selectedRegId
    ),
    [scores, currentRoundScores, activeRound, selectedRegId]
  );

  const currentAggregate = useMemo(
    () => aggregates.find(a => a.round_number === activeRound) || liveAggregate,
    [aggregates, liveAggregate, activeRound]
  );

  const totalScore = useMemo(
    () => aggregates.reduce((sum, a) => sum + a.round_total, 0),
    [aggregates]
  );

  const judgeTotal = (score: JudgeScore) =>
    parseFloat((
      score.score_technique + score.score_presentation +
      score.technique_execution + score.board_difficulty_score - score.deductions
    ).toFixed(2));

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .eq('comp_type', 'Cassé')
        .order('date_start', { ascending: false });
      if (data && data.length > 0) {
        setCompetitions(data);
        setSelectedCompId(data[0].id);
      } else {
        const { data: allData } = await supabase
          .from('competitions')
          .select('id, name, date_start')
          .order('date_start', { ascending: false })
          .limit(20);
        if (allData) {
          setCompetitions(allData);
          if (allData.length > 0) setSelectedCompId(allData[0].id);
        }
      }
    };
    fetchComps();
  }, []);

  const fetchRegistrations = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    const { data } = await supabase
      .from('casse_registrations')
      .select('id, competition_id, athlete_name, club_name, weight_category, board_difficulty, board_count, technique_type, registration_status')
      .eq('competition_id', compId)
      .eq('registration_status', 'approved')
      .order('athlete_name');
    if (data) {
      setRegistrations(data);
      if (data.length > 0 && !selectedRegId) {
        setSelectedRegId(data[0].id);
        setSelectedReg(data[0]);
      }
    }
    setLoading(false);
  }, [selectedRegId]);

  useEffect(() => {
    if (selectedCompId) fetchRegistrations(selectedCompId);
  }, [selectedCompId]);

  const fetchScores = useCallback(async (regId: string) => {
    if (!regId) return;
    const [scoreRes, aggRes] = await Promise.all([
      supabase.from('casse_judge_scores').select('*').eq('registration_id', regId).order('round_number').order('judge_number'),
      supabase.from('casse_round_aggregates').select('*').eq('registration_id', regId).order('round_number'),
    ]);
    if (scoreRes.data) setScores(scoreRes.data.map(s => ({
      ...s,
      technique_execution: s.technique_execution ?? 0,
      technique_power: s.technique_power ?? 0,
      technique_speed: s.technique_speed ?? 0,
      board_difficulty_score: s.board_difficulty_score ?? 0,
      board_feedback: s.board_feedback ?? '',
    })));
    if (aggRes.data) setAggregates(aggRes.data.map(a => ({
      ...a,
      raw_execution_sum: a.raw_execution_sum ?? 0,
      raw_board_difficulty_sum: a.raw_board_difficulty_sum ?? 0,
      trimmed_execution: a.trimmed_execution ?? 0,
      trimmed_board_difficulty: a.trimmed_board_difficulty ?? 0,
    })));
  }, []);

  useEffect(() => {
    if (selectedRegId) fetchScores(selectedRegId);
  }, [selectedRegId]);

  // Realtime subscription
  useEffect(() => {
    if (!selectedRegId) return;
    const ch = supabase
      .channel(`casse-scores-${selectedRegId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_judge_scores', filter: `registration_id=eq.${selectedRegId}` }, () => fetchScores(selectedRegId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_round_aggregates', filter: `registration_id=eq.${selectedRegId}` }, () => fetchScores(selectedRegId))
      .on('system', {}, (status: string) => setRealtimeConnected(status === 'SUBSCRIBED'))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedRegId]);

  const updateScore = (judgeIndex: number, field: keyof JudgeScore, value: number | string | boolean) => {
    setScores(prev => {
      const existing = prev.findIndex(s => s.round_number === activeRound && s.judge_number === judgeIndex + 1);
      const updated = { ...currentRoundScores[judgeIndex], [field]: value };
      if (existing >= 0) return prev.map((s, i) => i === existing ? updated : s);
      return [...prev, updated];
    });
  };

  const buildPayload = (score: JudgeScore) => ({
    competition_id: selectedCompId,
    registration_id: selectedRegId,
    round_number: score.round_number,
    round_label: score.round_label,
    judge_number: score.judge_number,
    judge_name: score.judge_name,
    score_technique: score.score_technique,
    score_presentation: score.score_presentation,
    technique_execution: score.technique_execution,
    technique_power: score.technique_power,
    technique_speed: score.technique_speed,
    board_difficulty_score: score.board_difficulty_score,
    board_feedback: score.board_feedback,
    deductions: score.deductions,
    judge_notes: score.judge_notes,
    is_locked: score.is_locked,
    entered_by: user?.id || null,
  });

  const saveScores = async () => {
    if (!selectedRegId) return;
    setSaving(true);
    try {
      for (const score of currentRoundScores) {
        const payload = buildPayload(score);
        if (score.id) {
          await supabase.from('casse_judge_scores').update(payload).eq('id', score.id);
        } else {
          await supabase.from('casse_judge_scores').upsert(payload, { onConflict: 'registration_id,round_number,judge_number' });
        }
      }
      const allScoresForReg = [...scores.filter(s => s.round_number !== activeRound), ...currentRoundScores];
      const agg = computeAggregate(allScoresForReg, activeRound, ROUNDS.find(r => r.number === activeRound)?.label || '', selectedRegId);
      await supabase.from('casse_round_aggregates').upsert(
        { competition_id: selectedCompId, ...agg },
        { onConflict: 'registration_id,round_number' }
      );
      addToast({ type: 'success', message: 'Scores sauvegardés et agrégés' });
      fetchScores(selectedRegId);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const lockRound = async () => {
    if (!selectedRegId) return;
    setSaving(true);
    try {
      const updated = currentRoundScores.map(s => ({ ...s, is_locked: true }));
      for (const score of updated) {
        await supabase.from('casse_judge_scores').upsert(
          { ...buildPayload(score), is_locked: true },
          { onConflict: 'registration_id,round_number,judge_number' }
        );
      }
      const allScoresForReg = [...scores.filter(s => s.round_number !== activeRound), ...updated];
      const agg = computeAggregate(allScoresForReg, activeRound, ROUNDS.find(r => r.number === activeRound)?.label || '', selectedRegId);
      await supabase.from('casse_round_aggregates').upsert(
        { competition_id: selectedCompId, ...agg, is_finalized: true },
        { onConflict: 'registration_id,round_number' }
      );
      addToast({ type: 'success', message: `Round ${activeRound} verrouillé` });
      fetchScores(selectedRegId);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const isRoundLocked = currentRoundScores.every(s => s.is_locked);

  const DIFFICULTY_COLORS: Record<string, string> = {
    Débutant: 'bg-green-100 text-green-700',
    Intermédiaire: 'bg-blue-100 text-blue-700',
    Avancé: 'bg-orange-100 text-orange-700',
    Expert: 'bg-red-100 text-red-700',
    Élite: 'bg-purple-100 text-purple-700',
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Zap size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Scoring Juges — Cassé</h1>
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${realtimeConnected ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
                  {realtimeConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
                  {realtimeConnected ? 'Temps réel' : 'Hors ligne'}
                </div>
              </div>
              <p className="text-navy-300 text-sm">
                Saisie multi-juges round par round — Technique · Exécution · Difficulté Planches · Présentation (norme WT)
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedCompId}
                onChange={e => {
                  setSelectedCompId(e.target.value);
                  setSelectedRegId(''); setSelectedReg(null);
                  setScores([]); setAggregates([]);
                  setSelectedTatamiNumber(null);
                }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Sélectionner compétition...</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {/* Workflow guard — scoring requires draws + tatami phases completed */}
        {selectedCompId && !workflowGuard.loading && !workflowGuard.isUnlocked && (
          <WorkflowBlockedBanner
            missingSteps={workflowGuard.missingSteps}
            missingStepLabels={workflowGuard.missingStepLabels}
            onRefresh={workflowGuard.refresh}
            refreshing={workflowGuard.loading}
          />
        )}

        {/* Arbiter scope banner */}
        {selectedCompId && !scopeLoading && !isStaffRole && arbiterScope && (
          <div className={`mb-4 flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-600 ${
            arbiterScope.assignedTatamiNumbers.length > 0
              ? 'bg-blue-50 border-blue-200 text-blue-700' :'bg-amber-50 border-amber-200 text-amber-700'
          }`}>
            <Zap size={16} />
            {arbiterScope.assignedTatamiNumbers.length > 0
              ? `Tatami(s) assigné(s) : ${arbiterScope.assignedTatamiNumbers.join(', ')} — Sélectionnez votre tatami pour activer la saisie`
              : 'Aucun tatami assigné pour cette compétition — contactez le staff fédéral'}
          </div>
        )}
        {!selectedCompId ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Zap size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Sélectionnez une compétition Cassé pour commencer</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
            {/* Sidebar */}
            <div className="xl:col-span-1 space-y-4">
              {/* Tatami selector */}
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                <label className="block text-sm font-600 text-navy-700 mb-2 flex items-center gap-2">
                  <Target size={14} className="text-primary-500" />
                  Tatami actif
                </label>
                {scopeLoading ? (
                  <div className="flex items-center gap-2 text-xs text-navy-400">
                    <Loader2 size={12} className="animate-spin" /> Chargement...
                  </div>
                ) : isStaffRole ? (
                  <div className="flex flex-wrap gap-2">
                    {[1, 2, 3, 4, 5, 6, 7, 8].map(n => (
                      <button
                        key={n}
                        onClick={() => setSelectedTatamiNumber(n)}
                        className={`w-10 h-10 rounded-xl text-sm font-700 transition-all ${selectedTatamiNumber === n ? 'bg-primary-500 text-white shadow-sm' : 'bg-slate-100 text-navy-600 hover:bg-slate-200'}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                ) : arbiterScope && arbiterScope.assignedTatamiNumbers.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {arbiterScope.assignedTatamiNumbers.map(n => (
                      <button
                        key={n}
                        onClick={() => setSelectedTatamiNumber(n)}
                        className={`w-10 h-10 rounded-xl text-sm font-700 transition-all ${selectedTatamiNumber === n ? 'bg-primary-500 text-white shadow-sm' : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2 border border-amber-200">
                    Aucun tatami assigné
                  </p>
                )}
                {selectedTatamiNumber && (
                  <p className="text-xs text-navy-400 mt-2">
                    {canScore ? `✅ Saisie active — Tatami ${selectedTatamiNumber}` : `🔒 Accès refusé — Tatami ${selectedTatamiNumber} non assigné`}
                  </p>
                )}
              </div>

              {/* Athlete list */}
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-navy-100 bg-slate-50">
                  <h3 className="text-sm font-700 text-navy-700">Athlètes approuvés</h3>
                  <p className="text-xs text-navy-400 mt-0.5">{registrations.length} inscrit(s)</p>
                </div>
                {loading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 size={20} className="animate-spin text-primary-400" />
                  </div>
                ) : registrations.length === 0 ? (
                  <div className="text-center py-8 px-4">
                    <Users size={24} className="text-navy-200 mx-auto mb-2" />
                    <p className="text-xs text-navy-400">Aucun athlète approuvé</p>
                  </div>
                ) : (
                  <div className="divide-y divide-navy-50 max-h-96 overflow-y-auto">
                    {registrations.map(reg => {
                      const regAggs = aggregates.filter(a => a.registration_id === reg.id);
                      const regTotal = regAggs.reduce((s, a) => s + a.round_total, 0);
                      return (
                        <button
                          key={reg.id}
                          onClick={() => {
                            setSelectedRegId(reg.id);
                            setSelectedReg(reg);
                            setScores([]);
                            setAggregates([]);
                            fetchScores(reg.id);
                          }}
                          className={`w-full text-left px-4 py-3 transition-colors hover:bg-slate-50 ${selectedRegId === reg.id ? 'bg-primary-50 border-l-2 border-primary-500' : ''}`}
                        >
                          <p className="text-sm font-600 text-navy-800 truncate">{reg.athlete_name}</p>
                          <p className="text-xs text-navy-400 truncate">{reg.club_name}</p>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="text-xs text-navy-500">{reg.weight_category}</span>
                            <span className={`text-xs px-1.5 py-0.5 rounded-full font-600 ${DIFFICULTY_COLORS[reg.board_difficulty] || 'bg-slate-100 text-navy-600'}`}>
                              {reg.board_difficulty}
                            </span>
                            {regTotal > 0 && (
                              <span className="text-xs font-700 text-primary-600">{regTotal.toFixed(2)} pts</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Judge count */}
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                <label className="block text-sm font-600 text-navy-700 mb-2">Nombre de juges</label>
                <div className="flex gap-2">
                  {[3, 5].map(n => (
                    <button
                      key={n}
                      onClick={() => setJudgeCount(n)}
                      className={`flex-1 py-2 rounded-xl text-sm font-600 transition-all ${judgeCount === n ? 'bg-primary-500 text-white' : 'bg-slate-100 text-navy-600 hover:bg-slate-200'}`}
                    >
                      {n} juges
                    </button>
                  ))}
                </div>
                {judgeCount === 5 && <p className="text-xs text-navy-400 mt-2">⚡ Norme WT : scores min/max supprimés</p>}
              </div>

              {/* Score legend */}
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                <h3 className="text-xs font-700 text-navy-600 uppercase tracking-wide mb-3">Composantes du score</h3>
                <div className="space-y-2">
                  {[
                    { icon: <Zap size={12} />, label: 'Technique', color: 'text-blue-600', bg: 'bg-blue-50', max: '10' },
                    { icon: <Target size={12} />, label: 'Exécution', color: 'text-green-600', bg: 'bg-green-50', max: '10' },
                    { icon: <Flame size={12} />, label: 'Difficulté Planches', color: 'text-orange-600', bg: 'bg-orange-50', max: '5' },
                    { icon: <BarChart3 size={12} />, label: 'Présentation', color: 'text-purple-600', bg: 'bg-purple-50', max: '10' },
                  ].map(item => (
                    <div key={item.label} className={`flex items-center justify-between px-3 py-1.5 rounded-lg ${item.bg}`}>
                      <div className={`flex items-center gap-1.5 ${item.color}`}>
                        {item.icon}
                        <span className="text-xs font-600">{item.label}</span>
                      </div>
                      <span className="text-xs text-navy-500">/ {item.max}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Total summary */}
              {selectedReg && (
                <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                  <h3 className="text-sm font-700 text-navy-700 mb-3">Récapitulatif</h3>
                  <div className="space-y-2">
                    {ROUNDS.map(r => {
                      const agg = aggregates.find(a => a.round_number === r.number);
                      return (
                        <div key={r.number} className={`flex items-center justify-between p-2 rounded-xl ${agg?.is_finalized ? 'bg-green-50 border border-green-100' : 'bg-slate-50'}`}>
                          <span className="text-xs font-600 text-navy-600">{r.label}</span>
                          <div className="flex items-center gap-2">
                            {agg?.is_finalized && <CheckCircle2 size={12} className="text-green-500" />}
                            <span className="text-sm font-800 text-navy-800">{agg ? agg.round_total.toFixed(2) : '—'}</span>
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex items-center justify-between p-2 rounded-xl bg-primary-50 border border-primary-100 mt-2">
                      <span className="text-sm font-700 text-primary-700">Total</span>
                      <span className="text-lg font-800 text-primary-700">{totalScore.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Main scoring area */}
            <div className="xl:col-span-3 space-y-4">
              {!selectedReg ? (
                <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                  <Zap size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-navy-500 font-600">Sélectionnez un athlète pour saisir les scores</p>
                </div>
              ) : (
                <>
                  {/* Tatami access warning */}
                  {!canScore && selectedTatamiNumber && (
                    <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-600">
                      <Lock size={16} />
                      Saisie désactivée — Tatami {selectedTatamiNumber} non assigné à votre compte. Contactez le staff fédéral.
                    </div>
                  )}
                  {!selectedTatamiNumber && (
                    <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-sm font-600">
                      <Zap size={16} />
                      Sélectionnez votre tatami dans la barre latérale pour activer la saisie des scores
                    </div>
                  )}

                  {/* Athlete info */}
                  <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                      <div>
                        <h2 className="text-lg font-800 text-navy-800">{selectedReg.athlete_name}</h2>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          <span className="text-sm text-navy-500">{selectedReg.club_name}</span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-navy-600">{selectedReg.weight_category}</span>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${DIFFICULTY_COLORS[selectedReg.board_difficulty] || 'bg-slate-100 text-navy-600'}`}>
                            {selectedReg.board_difficulty}
                          </span>
                          {selectedReg.technique_type && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                              🥋 {selectedReg.technique_type}
                            </span>
                          )}
                          {selectedReg.board_count > 0 && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                              {selectedReg.board_count} planche(s)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-800 text-primary-600">{totalScore.toFixed(2)}</p>
                        <p className="text-xs text-navy-400">Score total</p>
                      </div>
                    </div>
                  </div>

                  {/* Round tabs */}
                  <div className="flex gap-2 flex-wrap">
                    {ROUNDS.map(r => {
                      const agg = aggregates.find(a => a.round_number === r.number);
                      return (
                        <button
                          key={r.number}
                          onClick={() => setActiveRound(r.number)}
                          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all ${activeRound === r.number ? 'bg-primary-500 text-white shadow-sm' : 'bg-white border border-navy-200 text-navy-600 hover:border-primary-300'}`}
                        >
                          {agg?.is_finalized && <CheckCircle2 size={13} />}
                          {r.label}
                          {agg && <span className="text-xs opacity-80">{agg.round_total.toFixed(1)}</span>}
                        </button>
                      );
                    })}
                  </div>

                  {/* Live aggregate bar */}
                  <div className="bg-gradient-to-r from-navy-800 to-navy-700 rounded-2xl p-4 text-white">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-700 text-white/90">
                        Agrégat temps réel — {ROUNDS.find(r => r.number === activeRound)?.label}
                      </span>
                      <div className="flex items-center gap-1.5 text-xs text-white/60">
                        <Wifi size={11} className={realtimeConnected ? 'text-green-400' : 'text-red-400'} />
                        {liveAggregate.judges_count} juge(s) saisi(s)
                      </div>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                      {[
                        { label: 'Technique', value: liveAggregate.trimmed_technique.toFixed(2), color: 'text-blue-300' },
                        { label: 'Exécution', value: liveAggregate.trimmed_execution.toFixed(2), color: 'text-green-300' },
                        { label: 'Difficulté', value: liveAggregate.trimmed_board_difficulty.toFixed(2), color: 'text-orange-300' },
                        { label: 'Présentation', value: liveAggregate.trimmed_presentation.toFixed(2), color: 'text-purple-300' },
                        { label: 'Total round', value: liveAggregate.round_total.toFixed(2), color: 'text-white' },
                      ].map(item => (
                        <div key={item.label} className="text-center bg-white/10 rounded-xl p-2.5">
                          <p className={`text-xl font-800 ${item.color}`}>{item.value}</p>
                          <p className="text-xs text-white/50 mt-0.5">{item.label}</p>
                        </div>
                      ))}
                    </div>
                    {liveAggregate.deductions_sum > 0 && (
                      <p className="text-xs text-red-300 mt-2 text-right">— Déductions: {liveAggregate.deductions_sum.toFixed(2)}</p>
                    )}
                  </div>

                  {/* Judge score cards */}
                  <div className="space-y-3">
                    {currentRoundScores.map((score, i) => {
                      const isExpanded = expandedJudge === i;
                      const jTotal = judgeTotal(score);
                      const inputDisabled = score.is_locked || !canScore;
                      return (
                        <div
                          key={i}
                          className={`bg-white rounded-2xl border shadow-sm transition-all ${score.is_locked ? 'border-green-200 bg-green-50/30' : !canScore ? 'border-slate-200 opacity-75' : 'border-navy-100'}`}
                        >
                          {/* Judge header */}
                          <div
                            className="flex items-center justify-between p-4 cursor-pointer"
                            onClick={() => !inputDisabled && setExpandedJudge(isExpanded ? null : i)}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-800 ${score.is_locked ? 'bg-green-100 text-green-700' : !canScore ? 'bg-slate-100 text-slate-500' : 'bg-primary-100 text-primary-700'}`}>
                                {i + 1}
                              </div>
                              <div>
                                <input
                                  value={score.judge_name}
                                  onChange={e => { e.stopPropagation(); updateScore(i, 'judge_name', e.target.value); }}
                                  onClick={e => e.stopPropagation()}
                                  disabled={inputDisabled}
                                  className="text-sm font-700 text-navy-700 bg-transparent border-none focus:outline-none focus:ring-0 disabled:cursor-default"
                                  placeholder={`Juge ${i + 1}`}
                                />
                                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                  <span className="text-xs text-blue-500">T: {score.score_technique.toFixed(1)}</span>
                                  <span className="text-xs text-green-500">Ex: {score.technique_execution.toFixed(1)}</span>
                                  <span className="text-xs text-orange-500">D: {score.board_difficulty_score.toFixed(1)}</span>
                                  <span className="text-xs text-purple-500">Pr: {score.score_presentation.toFixed(1)}</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <span className="text-xl font-800 text-navy-800">{jTotal.toFixed(2)}</span>
                                {score.deductions > 0 && <p className="text-xs text-red-500">-{score.deductions.toFixed(1)} déd.</p>}
                              </div>
                              {score.is_locked ? (
                                <div className="flex items-center gap-1 text-xs text-green-600 font-600 bg-green-100 px-2 py-1 rounded-lg">
                                  <Lock size={11} /> Verrouillé
                                </div>
                              ) : (
                                <div className="text-navy-400">
                                  {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Expanded scoring inputs */}
                          {(isExpanded || score.is_locked) && (
                            <div className="px-4 pb-4 border-t border-navy-50 pt-4 space-y-5">
                              {/* Row 1: Technique + Présentation */}
                              <div className="grid grid-cols-2 gap-4">
                                <div className="bg-blue-50 rounded-xl p-3 flex flex-col items-center gap-2">
                                  <div className="flex items-center gap-1.5 text-blue-700">
                                    <Zap size={13} />
                                    <span className="text-xs font-700 uppercase tracking-wide">Technique</span>
                                  </div>
                                  <ScoreInput
                                    value={score.score_technique}
                                    onChange={v => updateScore(i, 'score_technique', v)}
                                    disabled={inputDisabled}
                                    label=""
                                    color="blue"
                                  />
                                </div>
                                <div className="bg-purple-50 rounded-xl p-3 flex flex-col items-center gap-2">
                                  <div className="flex items-center gap-1.5 text-purple-700">
                                    <BarChart3 size={13} />
                                    <span className="text-xs font-700 uppercase tracking-wide">Présentation</span>
                                  </div>
                                  <ScoreInput
                                    value={score.score_presentation}
                                    onChange={v => updateScore(i, 'score_presentation', v)}
                                    disabled={inputDisabled}
                                    label=""
                                    color="purple"
                                  />
                                </div>
                              </div>

                              {/* Row 2: Technique Execution sub-scores */}
                              <div className="bg-green-50 rounded-xl p-3">
                                <div className="flex items-center gap-1.5 text-green-700 mb-3">
                                  <Target size={13} />
                                  <span className="text-xs font-700 uppercase tracking-wide">Exécution de Technique</span>
                                </div>
                                <div className="grid grid-cols-3 gap-3">
                                  <div className="flex flex-col items-center gap-1">
                                    <span className="text-xs font-600 text-green-700">Exécution</span>
                                    <ScoreInput
                                      value={score.technique_execution}
                                      onChange={v => updateScore(i, 'technique_execution', v)}
                                      disabled={inputDisabled}
                                      label=""
                                      color="green"
                                    />
                                  </div>
                                  <div className="flex flex-col items-center gap-1">
                                    <span className="text-xs font-600 text-green-700">Puissance</span>
                                    <ScoreInput
                                      value={score.technique_power}
                                      onChange={v => updateScore(i, 'technique_power', v)}
                                      disabled={inputDisabled}
                                      label=""
                                      color="green"
                                    />
                                  </div>
                                  <div className="flex flex-col items-center gap-1">
                                    <span className="text-xs font-600 text-green-700">Vitesse</span>
                                    <ScoreInput
                                      value={score.technique_speed}
                                      onChange={v => updateScore(i, 'technique_speed', v)}
                                      disabled={inputDisabled}
                                      label=""
                                      color="green"
                                    />
                                  </div>
                                </div>
                                <p className="text-xs text-green-600 mt-2 text-center">
                                  Score exécution agrégé: {score.technique_execution.toFixed(1)} pts
                                </p>
                              </div>

                              {/* Row 3: Board difficulty selector */}
                              <div className="bg-orange-50 rounded-xl p-3">
                                <div className="flex items-center gap-1.5 text-orange-700 mb-2">
                                  <Flame size={13} />
                                  <span className="text-xs font-700 uppercase tracking-wide">Difficulté des Planches</span>
                                </div>
                                <BoardDifficultySelector
                                  value={score.board_difficulty_score}
                                  onChange={v => updateScore(i, 'board_difficulty_score', v)}
                                  disabled={inputDisabled}
                                />
                                <div className="mt-3">
                                  <textarea
                                    value={score.board_feedback}
                                    onChange={e => updateScore(i, 'board_feedback', e.target.value)}
                                    disabled={inputDisabled}
                                    rows={2}
                                    className="w-full text-xs px-3 py-2 rounded-xl border border-orange-200 text-navy-600 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-orange-300 bg-white disabled:bg-slate-50 resize-none"
                                    placeholder="Feedback sur la difficulté des planches (type, épaisseur, disposition)..."
                                  />
                                </div>
                              </div>

                              {/* Row 4: Deductions + Notes */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div className="bg-red-50 rounded-xl p-3 flex flex-col items-center gap-2">
                                  <span className="text-xs font-700 text-red-600 uppercase tracking-wide">Déductions</span>
                                  <ScoreInput
                                    value={score.deductions}
                                    onChange={v => updateScore(i, 'deductions', v)}
                                    disabled={inputDisabled}
                                    label=""
                                    max={5}
                                    color="red"
                                  />
                                </div>
                                <div className="flex flex-col gap-1.5">
                                  <span className="text-xs font-600 text-navy-500">Notes du juge</span>
                                  <textarea
                                    value={score.judge_notes}
                                    onChange={e => updateScore(i, 'judge_notes', e.target.value)}
                                    disabled={inputDisabled}
                                    rows={3}
                                    className="w-full text-xs px-3 py-2 rounded-xl border border-navy-200 text-navy-600 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white disabled:bg-slate-50 resize-none"
                                    placeholder="Observations générales du juge..."
                                  />
                                </div>
                              </div>

                              {/* Judge subtotal formula */}
                              <div className="flex items-center justify-between bg-navy-50 rounded-xl px-4 py-2.5">
                                <span className="text-xs text-navy-500">
                                  T:{score.score_technique.toFixed(1)} + Ex:{score.technique_execution.toFixed(1)} + D:{score.board_difficulty_score.toFixed(1)} + Pr:{score.score_presentation.toFixed(1)} − {score.deductions.toFixed(1)}
                                </span>
                                <span className="text-lg font-800 text-navy-800">= {jTotal.toFixed(2)}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-3 flex-wrap bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                    <div className="text-xs text-navy-400">
                      {judgeCount === 5 ? '⚡ Scores min/max supprimés (norme WT 5 juges)' : `${judgeCount} juges — somme directe`}
                      {' · '}4 composantes: Technique + Exécution + Difficulté + Présentation
                    </div>
                    <div className="flex gap-3">
                      <button
                        onClick={saveScores}
                        disabled={saving || isRoundLocked || !canScore}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white border border-navy-200 text-navy-700 text-sm font-600 hover:bg-slate-50 transition-all disabled:opacity-60"
                      >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        Sauvegarder
                      </button>
                      <button
                        onClick={lockRound}
                        disabled={saving || isRoundLocked || !canScore}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-60"
                      >
                        {isRoundLocked ? <><Lock size={14} /> Verrouillé</> : <><Unlock size={14} /> Valider & Verrouiller</>}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
