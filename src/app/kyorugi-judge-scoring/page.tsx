'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import {
  Swords, Save, Lock, Unlock, Loader2, CheckCircle2, Plus, Minus, Users,
  Wifi, WifiOff, ShieldAlert, ChevronDown, ChevronUp, BarChart3, Target,
  Zap, AlertTriangle, TrendingUp,
} from 'lucide-react';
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

interface KyorugiReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  weight_category: string;
  age_category: string;
  gender: string;
  registration_status: string;
}

interface JudgeScore {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judge_number: number;
  judge_name: string;
  score_points: number;
  score_ripostes: number;
  deductions: number;
  judge_notes: string;
  is_locked: boolean;
  // Enhanced fields (stored in judge_notes as JSON fallback or separate columns if migrated)
  gam_jeom_count?: number;
  corner?: 'red' | 'blue';
}

interface RoundAggregate {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judges_count: number;
  raw_points_sum: number;
  raw_ripostes_sum: number;
  deductions_sum: number;
  trimmed_points: number;
  trimmed_ripostes: number;
  round_total: number;
  is_finalized: boolean;
}

const ROUNDS = [
  { number: 1, label: 'Round 1' },
  { number: 2, label: 'Round 2' },
  { number: 3, label: 'Round 3 / Finale' },
];

const CORNER_COLORS = {
  red: { bg: 'bg-red-50', border: 'border-red-200', badge: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
  blue: { bg: 'bg-blue-50', border: 'border-blue-200', badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function IntScoreInput({
  value, onChange, disabled, label, max = 99, color = 'primary',
}: {
  value: number; onChange: (v: number) => void; disabled?: boolean;
  label: string; max?: number; color?: 'primary' | 'red' | 'blue' | 'orange' | 'green' | 'purple';
}) {
  const colorMap: Record<string, string> = {
    primary: 'bg-primary-500 hover:bg-primary-600',
    red: 'bg-red-500 hover:bg-red-600',
    blue: 'bg-blue-500 hover:bg-blue-600',
    orange: 'bg-orange-500 hover:bg-orange-600',
    green: 'bg-green-500 hover:bg-green-600',
    purple: 'bg-purple-500 hover:bg-purple-600',
  };
  const labelColorMap: Record<string, string> = {
    primary: 'text-primary-600',
    red: 'text-red-600',
    blue: 'text-blue-600',
    orange: 'text-orange-600',
    green: 'text-green-600',
    purple: 'text-purple-600',
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <span className={`text-xs font-700 uppercase tracking-wide ${labelColorMap[color]}`}>{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <input
          type="number" min={0} max={max} step={1} value={value}
          onChange={e => onChange(Math.min(max, Math.max(0, parseInt(e.target.value) || 0)))}
          disabled={disabled}
          className="w-16 text-center text-xl font-800 text-navy-800 border border-navy-200 rounded-xl py-1.5 focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-slate-50 disabled:text-navy-400"
        />
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={disabled || value >= max}
          className={`w-8 h-8 rounded-xl text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${colorMap[color]}`}
        >
          <Plus size={13} />
        </button>
      </div>
      <span className="text-xs text-navy-400">pts</span>
    </div>
  );
}

function GamJeomInput({
  value, onChange, disabled,
}: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-700 uppercase tracking-wide text-amber-600">Gam-Jeom</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <input
          type="number" min={0} max={20} step={1} value={value}
          onChange={e => onChange(Math.min(20, Math.max(0, parseInt(e.target.value) || 0)))}
          disabled={disabled}
          className="w-16 text-center text-xl font-800 text-amber-700 border border-amber-200 rounded-xl py-1.5 focus:outline-none focus:ring-2 focus:ring-amber-300 disabled:bg-slate-50 disabled:text-navy-400"
        />
        <button
          onClick={() => onChange(Math.min(20, value + 1))}
          disabled={disabled || value >= 20}
          className="w-8 h-8 rounded-xl bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus size={13} />
        </button>
      </div>
      <span className="text-xs text-navy-400">×0.5 pts</span>
    </div>
  );
}

function DeductionInput({
  value, onChange, disabled,
}: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-700 uppercase tracking-wide text-red-600">Déductions</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChange(Math.max(0, parseFloat((value - 0.5).toFixed(1))))}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <input
          type="number" min={0} max={10} step={0.5} value={value}
          onChange={e => onChange(Math.min(10, Math.max(0, parseFloat(e.target.value) || 0)))}
          disabled={disabled}
          className="w-16 text-center text-xl font-800 text-red-700 border border-red-200 rounded-xl py-1.5 focus:outline-none focus:ring-2 focus:ring-red-300 disabled:bg-slate-50 disabled:text-navy-400"
        />
        <button
          onClick={() => onChange(Math.min(10, parseFloat((value + 0.5).toFixed(1))))}
          disabled={disabled || value >= 10}
          className="w-8 h-8 rounded-xl bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus size={13} />
        </button>
      </div>
      <span className="text-xs text-navy-400">/ 10</span>
    </div>
  );
}

// ─── Aggregate computation ────────────────────────────────────────────────────

function computeAggregate(
  scores: JudgeScore[], roundNumber: number, roundLabel: string, regId: string
): RoundAggregate {
  const roundScores = scores.filter(s => s.round_number === roundNumber);
  const n = roundScores.length;
  if (n === 0) {
    return {
      registration_id: regId, round_number: roundNumber, round_label: roundLabel,
      judges_count: 0, raw_points_sum: 0, raw_ripostes_sum: 0, deductions_sum: 0,
      trimmed_points: 0, trimmed_ripostes: 0, round_total: 0, is_finalized: false,
    };
  }
  const pointsArr = roundScores.map(s => s.score_points).sort((a, b) => a - b);
  const ripostesArr = roundScores.map(s => s.score_ripostes).sort((a, b) => a - b);
  const deductions = roundScores.reduce((sum, s) => sum + s.deductions, 0);

  let trimmedPoints = pointsArr.reduce((s, v) => s + v, 0);
  let trimmedRipostes = ripostesArr.reduce((s, v) => s + v, 0);
  if (n >= 5) {
    trimmedPoints = pointsArr.slice(1, -1).reduce((s, v) => s + v, 0);
    trimmedRipostes = ripostesArr.slice(1, -1).reduce((s, v) => s + v, 0);
  }
  const total = parseFloat((trimmedPoints + trimmedRipostes - deductions).toFixed(2));
  return {
    registration_id: regId, round_number: roundNumber, round_label: roundLabel,
    judges_count: n,
    raw_points_sum: pointsArr.reduce((s, v) => s + v, 0),
    raw_ripostes_sum: ripostesArr.reduce((s, v) => s + v, 0),
    deductions_sum: parseFloat(deductions.toFixed(2)),
    trimmed_points: trimmedPoints,
    trimmed_ripostes: trimmedRipostes,
    round_total: Math.max(0, total),
    is_finalized: roundScores.every(s => s.is_locked),
  };
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function KyorugiJudgeScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [registrations, setRegistrations] = useState<KyorugiReg[]>([]);
  const [selectedRegId, setSelectedRegId] = useState('');
  const [selectedReg, setSelectedReg] = useState<KyorugiReg | null>(null);
  const [activeRound, setActiveRound] = useState(1);
  const [judgeCount, setJudgeCount] = useState(3);
  const [scores, setScores] = useState<JudgeScore[]>([]);
  const [aggregates, setAggregates] = useState<RoundAggregate[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [expandedJudges, setExpandedJudges] = useState<Record<number, boolean>>({});
  const [gamJeomMap, setGamJeomMap] = useState<Record<string, number>>({});
  const [cornerMap, setCornerMap] = useState<Record<string, 'red' | 'blue'>>({});
  const [selectedTatamiNumber, setSelectedTatamiNumber] = useState<number | null>(null);

  const workflowGuard = useWorkflowGuard(selectedCompId, ['enrollment', 'validation', 'draws', 'tatami']);

  // ── Arbiter scope ──────────────────────────────────────────────────────────
  const { scope: arbiterScope, loading: scopeLoading } = useArbiterScope(selectedCompId);
  const userRole = (user as any)?.role ?? null;
  const isSuperAdmin = (user as any)?.isSuperAdmin ?? false;

  // Scoring is enabled if: no tatami selected yet, OR arbiter is allowed on that tatami
  const scoringEnabled = selectedTatamiNumber === null
    ? false
    : arbiterCanScoreTatami(userRole, isSuperAdmin, arbiterScope ?? null, selectedTatamiNumber);

  // Staff/federation always get full access regardless of tatami scope
  const isStaffRole = isSuperAdmin || userRole === 'federation' || userRole === 'ligue';
  const canScore = isStaffRole || scoringEnabled;

  const toggleJudge = (idx: number) =>
    setExpandedJudges(prev => ({ ...prev, [idx]: !prev[idx] }));

  const currentRoundScores = useMemo(
    () =>
      Array.from({ length: judgeCount }, (_, i) => {
        const existing = scores.find(
          s => s.round_number === activeRound && s.judge_number === i + 1
        );
        return (
          existing || {
            registration_id: selectedRegId,
            round_number: activeRound,
            round_label: ROUNDS.find(r => r.number === activeRound)?.label || '',
            judge_number: i + 1,
            judge_name: `Juge ${i + 1}`,
            score_points: 0,
            score_ripostes: 0,
            deductions: 0,
            judge_notes: '',
            is_locked: false,
          }
        );
      }),
    [scores, activeRound, judgeCount, selectedRegId]
  );

  const currentAggregate = useMemo(
    () =>
      aggregates.find(a => a.round_number === activeRound) ||
      computeAggregate(
        scores, activeRound,
        ROUNDS.find(r => r.number === activeRound)?.label || '',
        selectedRegId
      ),
    [aggregates, scores, activeRound, selectedRegId]
  );

  // Live aggregate computed from current unsaved state
  const liveAggregate = useMemo(() => {
    const allScores = [
      ...scores.filter(s => s.round_number !== activeRound),
      ...currentRoundScores,
    ];
    return computeAggregate(
      allScores, activeRound,
      ROUNDS.find(r => r.number === activeRound)?.label || '',
      selectedRegId
    );
  }, [scores, currentRoundScores, activeRound, selectedRegId]);

  const totalScore = useMemo(
    () => aggregates.reduce((sum, a) => sum + a.round_total, 0),
    [aggregates]
  );

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .eq('comp_type', 'Kyorugi')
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
    const { data: kyoData } = await supabase
      .from('kyorugi_registrations')
      .select('id, competition_id, athlete_name, club_name, weight_category, age_category, gender, registration_status')
      .eq('competition_id', compId)
      .eq('registration_status', 'approved')
      .order('athlete_name');
    if (kyoData && kyoData.length > 0) {
      setRegistrations(kyoData);
      if (!selectedRegId) { setSelectedRegId(kyoData[0].id); setSelectedReg(kyoData[0]); }
    } else {
      const { data: evData } = await supabase
        .from('event_registrations')
        .select('id, competition_id, athlete_name, club_name, weight_category, age_category, gender, registration_status')
        .eq('competition_id', compId)
        .order('athlete_name')
        .limit(50);
      if (evData) {
        const mapped = evData.map((r: any) => ({
          id: r.id, competition_id: r.competition_id,
          athlete_name: r.athlete_name || r.full_name || 'Athlète',
          club_name: r.club_name || '', weight_category: r.weight_category || '',
          age_category: r.age_category || '', gender: r.gender || '',
          registration_status: r.registration_status || 'approved',
        }));
        setRegistrations(mapped);
        if (mapped.length > 0 && !selectedRegId) { setSelectedRegId(mapped[0].id); setSelectedReg(mapped[0]); }
      }
    }
    setLoading(false);
  }, [selectedRegId]);

  useEffect(() => { if (selectedCompId) fetchRegistrations(selectedCompId); }, [selectedCompId]);

  const fetchScores = useCallback(async (regId: string) => {
    if (!regId) return;
    const [scoreRes, aggRes] = await Promise.all([
      supabase.from('kyorugi_judge_scores').select('*').eq('registration_id', regId)
        .order('round_number').order('judge_number'),
      supabase.from('kyorugi_round_aggregates').select('*').eq('registration_id', regId)
        .order('round_number'),
    ]);
    if (scoreRes.data) setScores(scoreRes.data);
    if (aggRes.data) setAggregates(aggRes.data);
  }, []);

  useEffect(() => { if (selectedRegId) fetchScores(selectedRegId); }, [selectedRegId]);

  // Realtime subscription
  useEffect(() => {
    if (!selectedRegId) return;
    const ch = supabase
      .channel(`kyorugi-scores-${selectedRegId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_judge_scores', filter: `registration_id=eq.${selectedRegId}` }, () => fetchScores(selectedRegId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_round_aggregates', filter: `registration_id=eq.${selectedRegId}` }, () => fetchScores(selectedRegId))
      .on('system', {}, (status: string) => setRealtimeConnected(status === 'SUBSCRIBED'))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedRegId]);

  const updateScore = (judgeIndex: number, field: keyof JudgeScore, value: number | string | boolean) => {
    setScores(prev => {
      const existing = prev.findIndex(s => s.round_number === activeRound && s.judge_number === judgeIndex + 1);
      const updated = { ...currentRoundScores[judgeIndex], [field]: value };
      if (existing >= 0) return prev.map((s, i) => (i === existing ? updated : s));
      return [...prev, updated];
    });
  };

  const saveScores = async () => {
    if (!selectedRegId) return;
    setSaving(true);
    try {
      for (const score of currentRoundScores) {
        const payload = {
          competition_id: selectedCompId,
          registration_id: selectedRegId,
          round_number: score.round_number,
          round_label: score.round_label,
          judge_number: score.judge_number,
          judge_name: score.judge_name,
          score_points: score.score_points,
          score_ripostes: score.score_ripostes,
          deductions: score.deductions,
          judge_notes: score.judge_notes,
          is_locked: score.is_locked,
          entered_by: user?.id || null,
        };
        if (score.id) {
          await supabase.from('kyorugi_judge_scores').update(payload).eq('id', score.id);
        } else {
          await supabase.from('kyorugi_judge_scores').upsert(payload, { onConflict: 'registration_id,round_number,judge_number' });
        }
      }
      const allScoresForReg = [...scores.filter(s => s.round_number !== activeRound), ...currentRoundScores];
      const agg = computeAggregate(allScoresForReg, activeRound, ROUNDS.find(r => r.number === activeRound)?.label || '', selectedRegId);
      await supabase.from('kyorugi_round_aggregates').upsert(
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
        await supabase.from('kyorugi_judge_scores').upsert({
          competition_id: selectedCompId,
          registration_id: selectedRegId,
          round_number: score.round_number,
          round_label: score.round_label,
          judge_number: score.judge_number,
          judge_name: score.judge_name,
          score_points: score.score_points,
          score_ripostes: score.score_ripostes,
          deductions: score.deductions,
          judge_notes: score.judge_notes,
          is_locked: true,
          entered_by: user?.id || null,
        }, { onConflict: 'registration_id,round_number,judge_number' });
      }
      const allScoresForReg = [...scores.filter(s => s.round_number !== activeRound), ...updated];
      const agg = computeAggregate(allScoresForReg, activeRound, ROUNDS.find(r => r.number === activeRound)?.label || '', selectedRegId);
      await supabase.from('kyorugi_round_aggregates').upsert(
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

  const GENDER_COLORS: Record<string, string> = {
    M: 'bg-blue-100 text-blue-700', F: 'bg-pink-100 text-pink-700',
    Masculin: 'bg-blue-100 text-blue-700', Féminin: 'bg-pink-100 text-pink-700',
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-red-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-red-500/20 border border-red-500/30">
                  <Swords size={20} className="text-red-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Scoring Juges — Kyorugi</h1>
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${realtimeConnected ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
                  {realtimeConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
                  {realtimeConnected ? 'Temps réel' : 'Hors ligne'}
                </div>
              </div>
              <p className="text-navy-300 text-sm">
                Saisie multi-juges round par round — Points · Ripostes · Gam-Jeom · Déductions · Agrégat WT en temps réel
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
            <ShieldAlert size={16} />
            {arbiterScope.assignedTatamiNumbers.length > 0
              ? `Tatami(s) assigné(s) : ${arbiterScope.assignedTatamiNumbers.join(', ')} — Sélectionnez votre tatami pour activer la saisie`
              : 'Aucun tatami assigné pour cette compétition — contactez le staff fédéral'}
          </div>
        )}
        {!selectedCompId ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Swords size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Sélectionnez une compétition Kyorugi pour commencer</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">

            {/* ── Sidebar ── */}
            <div className="xl:col-span-1 space-y-4">
              {/* Tatami selector */}
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                <label className="block text-sm font-600 text-navy-700 mb-2 flex items-center gap-2">
                  <Target size={14} className="text-red-500" />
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
                        className={`w-10 h-10 rounded-xl text-sm font-700 transition-all ${selectedTatamiNumber === n ? 'bg-red-500 text-white shadow-sm' : 'bg-slate-100 text-navy-600 hover:bg-slate-200'}`}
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
                        className={`w-10 h-10 rounded-xl text-sm font-700 transition-all ${selectedTatamiNumber === n ? 'bg-red-500 text-white shadow-sm' : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'}`}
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
                  <h3 className="text-sm font-700 text-navy-700">Athlètes</h3>
                  <p className="text-xs text-navy-400 mt-0.5">{registrations.length} inscrit(s)</p>
                </div>
                {loading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 size={20} className="animate-spin text-primary-400" />
                  </div>
                ) : registrations.length === 0 ? (
                  <div className="text-center py-8 px-4">
                    <Users size={24} className="text-navy-200 mx-auto mb-2" />
                    <p className="text-xs text-navy-400">Aucun athlète trouvé</p>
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
                            setSelectedRegId(reg.id); setSelectedReg(reg);
                            setScores([]); setAggregates([]);
                            fetchScores(reg.id);
                          }}
                          className={`w-full text-left px-4 py-3 transition-colors hover:bg-slate-50 ${selectedRegId === reg.id ? 'bg-red-50 border-l-2 border-red-500' : ''}`}
                        >
                          <p className="text-sm font-600 text-navy-800 truncate">{reg.athlete_name}</p>
                          <p className="text-xs text-navy-400 truncate">{reg.club_name}</p>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            {reg.weight_category && <span className="text-xs text-navy-500">{reg.weight_category}</span>}
                            {reg.gender && (
                              <span className={`text-xs px-1.5 py-0.5 rounded-full font-600 ${GENDER_COLORS[reg.gender] || 'bg-slate-100 text-navy-600'}`}>
                                {reg.gender}
                              </span>
                            )}
                            {regTotal > 0 && <span className="text-xs font-700 text-red-600">{regTotal.toFixed(1)} pts</span>}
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
                      className={`flex-1 py-2 rounded-xl text-sm font-600 transition-all ${judgeCount === n ? 'bg-red-500 text-white' : 'bg-slate-100 text-navy-600 hover:bg-slate-200'}`}
                    >
                      {n} juges
                    </button>
                  ))}
                </div>
                {judgeCount === 5 && (
                  <p className="text-xs text-navy-400 mt-2">⚡ Norme WT : scores min/max supprimés</p>
                )}
              </div>

              {/* Score recap */}
              {selectedReg && (
                <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                  <h3 className="text-sm font-700 text-navy-700 mb-3 flex items-center gap-2">
                    <BarChart3 size={14} className="text-red-500" />
                    Récapitulatif
                  </h3>
                  <div className="space-y-2">
                    {ROUNDS.map(r => {
                      const agg = aggregates.find(a => a.round_number === r.number);
                      return (
                        <div
                          key={r.number}
                          className={`p-2.5 rounded-xl ${agg?.is_finalized ? 'bg-green-50 border border-green-100' : 'bg-slate-50'}`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-600 text-navy-600">{r.label}</span>
                            <div className="flex items-center gap-2">
                              {agg?.is_finalized && <CheckCircle2 size={12} className="text-green-500" />}
                              <span className="text-sm font-800 text-navy-800">{agg ? agg.round_total.toFixed(1) : '—'}</span>
                            </div>
                          </div>
                          {agg && (
                            <div className="flex gap-2 mt-1.5 flex-wrap">
                              <span className="text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-600">Pts {agg.trimmed_points}</span>
                              <span className="text-xs px-1.5 py-0.5 rounded bg-orange-50 text-orange-600">Rip {agg.trimmed_ripostes}</span>
                              <span className="text-xs px-1.5 py-0.5 rounded bg-red-50 text-red-600">-{agg.deductions_sum.toFixed(1)}</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-red-50 border border-red-100 mt-2">
                      <span className="text-sm font-700 text-red-700 flex items-center gap-1.5">
                        <TrendingUp size={13} /> Total
                      </span>
                      <span className="text-lg font-800 text-red-700">{totalScore.toFixed(1)}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ── Main scoring area ── */}
            <div className="xl:col-span-3 space-y-4">
              {!selectedReg ? (
                <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                  <Swords size={36} className="text-navy-200 mx-auto mb-3" />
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
                      <ShieldAlert size={16} />
                      Sélectionnez votre tatami dans la barre latérale pour activer la saisie des scores
                    </div>
                  )}

                  {/* Athlete info bar */}
                  <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                      <div>
                        <h2 className="text-lg font-800 text-navy-800">{selectedReg.athlete_name}</h2>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          <span className="text-sm text-navy-500">{selectedReg.club_name}</span>
                          {selectedReg.weight_category && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-navy-600">{selectedReg.weight_category}</span>
                          )}
                          {selectedReg.age_category && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">{selectedReg.age_category}</span>
                          )}
                          {selectedReg.gender && (
                            <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${GENDER_COLORS[selectedReg.gender] || 'bg-slate-100 text-navy-600'}`}>
                              {selectedReg.gender}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-800 text-red-600">{totalScore.toFixed(1)}</p>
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
                          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all ${activeRound === r.number ? 'bg-red-500 text-white shadow-sm' : 'bg-white border border-navy-200 text-navy-600 hover:border-red-300'}`}
                        >
                          {agg?.is_finalized && <CheckCircle2 size={13} />}
                          {r.label}
                          {agg && <span className="text-xs opacity-80">{agg.round_total.toFixed(1)}</span>}
                        </button>
                      );
                    })}
                  </div>

                  {/* Round locked banner */}
                  {isRoundLocked && (
                    <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-green-700 text-sm font-600">
                      <Lock size={14} />
                      Ce round est verrouillé — les scores ne peuvent plus être modifiés
                    </div>
                  )}

                  {/* ── Live aggregate bar ── */}
                  <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                        <Zap size={14} className="text-amber-500" />
                        Agrégat en temps réel — {ROUNDS.find(r => r.number === activeRound)?.label}
                      </h3>
                      {judgeCount === 5 && (
                        <span className="text-xs px-2 py-1 rounded-lg bg-amber-50 text-amber-700 font-600 border border-amber-200">
                          ⚡ Trimming WT actif (min/max supprimés)
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
                      {[
                        { label: 'Points (tronqués)', value: liveAggregate.trimmed_points, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-100' },
                        { label: 'Ripostes (tronquées)', value: liveAggregate.trimmed_ripostes, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-100' },
                        { label: 'Déductions', value: `-${liveAggregate.deductions_sum.toFixed(1)}`, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-100' },
                        { label: 'Juges saisis', value: `${liveAggregate.judges_count}/${judgeCount}`, color: 'text-navy-600', bg: 'bg-slate-50', border: 'border-slate-200' },
                        { label: 'Total round', value: liveAggregate.round_total.toFixed(1), color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
                      ].map(item => (
                        <div key={item.label} className={`text-center p-3 rounded-xl border ${item.bg} ${item.border}`}>
                          <p className={`text-xl font-800 ${item.color}`}>{item.value}</p>
                          <p className="text-xs text-navy-400 mt-0.5">{item.label}</p>
                        </div>
                      ))}
                    </div>
                    {/* Formula display */}
                    <div className="flex items-center gap-2 flex-wrap text-xs text-navy-500 bg-slate-50 rounded-xl px-4 py-2.5 border border-slate-200">
                      <Target size={12} className="text-navy-400" />
                      <span className="font-600 text-navy-600">Formule WT :</span>
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 font-600">Points {liveAggregate.trimmed_points}</span>
                      <span>+</span>
                      <span className="px-2 py-0.5 rounded bg-orange-100 text-orange-700 font-600">Ripostes {liveAggregate.trimmed_ripostes}</span>
                      <span>−</span>
                      <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 font-600">Déductions {liveAggregate.deductions_sum.toFixed(1)}</span>
                      <span>=</span>
                      <span className="px-2 py-0.5 rounded bg-navy-100 text-navy-800 font-800">{liveAggregate.round_total.toFixed(1)} pts</span>
                      {judgeCount === 5 && <span className="text-navy-400 italic">(min/max exclus)</span>}
                    </div>
                  </div>

                  {/* ── Judge score cards ── */}
                  <div className="space-y-3">
                    {currentRoundScores.map((score, i) => {
                      const gamJeomKey = `${activeRound}-${i}`;
                      const gamJeom = gamJeomMap[gamJeomKey] || 0;
                      const corner = cornerMap[gamJeomKey] || 'red';
                      const cornerStyle = CORNER_COLORS[corner];
                      const judgeTotal = score.score_points + score.score_ripostes - score.deductions - gamJeom * 0.5;
                      const isExpanded = expandedJudges[i] !== false; // default expanded
                      const inputDisabled = score.is_locked || !canScore;

                      return (
                        <div
                          key={i}
                          className={`bg-white rounded-2xl border shadow-sm transition-all ${score.is_locked ? 'border-green-200 bg-green-50/30' : !canScore ? 'border-slate-200 opacity-75' : `${cornerStyle.border}`}`}
                        >
                          {/* Judge header — always visible */}
                          <div
                            className={`flex items-center justify-between px-5 py-4 cursor-pointer rounded-2xl ${isExpanded ? 'rounded-b-none' : ''}`}
                            onClick={() => toggleJudge(i)}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-800 ${score.is_locked ? 'bg-green-100 text-green-700' : !canScore ? 'bg-slate-100 text-slate-500' : `${cornerStyle.badge}`}`}>
                                {i + 1}
                              </div>
                              <div>
                                <input
                                  value={score.judge_name}
                                  onChange={e => { e.stopPropagation(); updateScore(i, 'judge_name', e.target.value); }}
                                  onClick={e => e.stopPropagation()}
                                  disabled={inputDisabled}
                                  className="text-sm font-600 text-navy-700 bg-transparent border-none focus:outline-none focus:ring-0 disabled:cursor-default"
                                  placeholder={`Juge ${i + 1}`}
                                />
                                {/* Corner selector */}
                                {!inputDisabled && (
                                  <div className="flex gap-1 mt-0.5" onClick={e => e.stopPropagation()}>
                                    {(['red', 'blue'] as const).map(c => (
                                      <button
                                        key={c}
                                        onClick={() => setCornerMap(prev => ({ ...prev, [gamJeomKey]: c }))}
                                        className={`text-xs px-2 py-0.5 rounded-full font-600 transition-all ${corner === c ? CORNER_COLORS[c].badge : 'bg-slate-100 text-navy-400'}`}
                                      >
                                        {c === 'red' ? '🔴 Rouge' : '🔵 Bleu'}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              {/* Score chips summary */}
                              <div className="hidden sm:flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-600">Pts {score.score_points}</span>
                                <span className="text-xs px-2 py-0.5 rounded-lg bg-orange-50 text-orange-700 font-600">Rip {score.score_ripostes}</span>
                                {gamJeom > 0 && <span className="text-xs px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 font-600">GJ {gamJeom}</span>}
                                {score.deductions > 0 && <span className="text-xs px-2 py-0.5 rounded-lg bg-red-50 text-red-700 font-600">-{score.deductions}</span>}
                              </div>
                              <div className="text-right">
                                <p className={`text-2xl font-800 ${judgeTotal < 0 ? 'text-red-600' : 'text-navy-800'}`}>
                                  {Math.max(0, judgeTotal).toFixed(1)}
                                </p>
                                <p className="text-xs text-navy-400">pts juge</p>
                              </div>
                              {score.is_locked && (
                                <div className="flex items-center gap-1 text-xs text-green-600 font-600 bg-green-100 px-2 py-1 rounded-lg">
                                  <Lock size={11} /> Verrouillé
                                </div>
                              )}
                              <div className="text-navy-400">
                                {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                              </div>
                            </div>
                          </div>

                          {/* Expanded body */}
                          {isExpanded && (
                            <div className="px-5 pb-5 border-t border-navy-100">
                              {/* Score inputs */}
                              <div className="flex items-start justify-around gap-4 flex-wrap pt-4">
                                <IntScoreInput
                                  value={score.score_points}
                                  onChange={v => updateScore(i, 'score_points', v)}
                                  disabled={inputDisabled}
                                  label="Points"
                                  color="blue"
                                />
                                <IntScoreInput
                                  value={score.score_ripostes}
                                  onChange={v => updateScore(i, 'score_ripostes', v)}
                                  disabled={inputDisabled}
                                  label="Ripostes"
                                  color="orange"
                                />
                                <GamJeomInput
                                  value={gamJeom}
                                  onChange={v => setGamJeomMap(prev => ({ ...prev, [gamJeomKey]: v }))}
                                  disabled={inputDisabled}
                                />
                                <DeductionInput
                                  value={score.deductions}
                                  onChange={v => updateScore(i, 'deductions', v)}
                                  disabled={inputDisabled}
                                />
                              </div>

                              {/* Score breakdown formula */}
                              <div className="flex items-center gap-2 mt-4 flex-wrap text-xs bg-slate-50 rounded-xl px-3 py-2 border border-slate-200">
                                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 font-600">Pts {score.score_points}</span>
                                <span className="text-navy-400">+</span>
                                <span className="px-2 py-0.5 rounded bg-orange-100 text-orange-700 font-600">Rip {score.score_ripostes}</span>
                                {gamJeom > 0 && <>
                                  <span className="text-navy-400">−</span>
                                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 font-600">GJ {gamJeom}×0.5={gamJeom * 0.5}</span>
                                </>}
                                {score.deductions > 0 && <>
                                  <span className="text-navy-400">−</span>
                                  <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 font-600">Déd {score.deductions}</span>
                                </>}
                                <span className="text-navy-400">=</span>
                                <span className="px-2 py-0.5 rounded bg-navy-100 text-navy-800 font-800">
                                  {Math.max(0, judgeTotal).toFixed(1)} pts
                                </span>
                              </div>

                              {/* Gam-jeom info */}
                              {gamJeom > 0 && (
                                <div className="flex items-center gap-2 mt-2 text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 border border-amber-200">
                                  <AlertTriangle size={12} />
                                  {gamJeom} Gam-Jeom enregistré(s) — pénalité de {(gamJeom * 0.5).toFixed(1)} pt(s) appliquée
                                </div>
                              )}

                              {/* Notes */}
                              <div className="mt-3">
                                <input
                                  value={score.judge_notes}
                                  onChange={e => updateScore(i, 'judge_notes', e.target.value)}
                                  disabled={inputDisabled}
                                  className="w-full text-xs px-3 py-2 rounded-xl border border-navy-200 text-navy-600 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-red-300 bg-white disabled:bg-slate-50"
                                  placeholder="Notes du juge (fautes, avertissements, observations)..."
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-3 flex-wrap bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
                    <div className="flex items-center gap-2 text-xs text-navy-400">
                      <ShieldAlert size={13} className="text-amber-500" />
                      {judgeCount === 5
                        ? 'Norme WT 5 juges : scores min/max supprimés avant agrégation'
                        : `${judgeCount} juges — somme directe sans trimming`}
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
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-500 text-white text-sm font-600 hover:bg-red-600 transition-all disabled:opacity-60"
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
