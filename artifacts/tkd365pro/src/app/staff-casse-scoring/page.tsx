'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { Zap, Save, Lock, Loader2, CheckCircle2, Plus, Minus, Wifi, WifiOff, Target, Flame, BarChart3, Users, ChevronDown, ChevronUp, Award, RefreshCw, Eye,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';

/* ─── Types ─────────────────────────────────────────────────────────────────── */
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

interface JudgeEntry {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judge_number: number;
  judge_name: string;
  // Power → technique_power
  technique_power: number;
  // Precision → score_presentation
  score_presentation: number;
  // Difficulty → board_difficulty_score
  board_difficulty_score: number;
  // Deductions
  deductions: number;
  judge_notes: string;
  is_locked: boolean;
  // kept for DB compat
  score_technique: number;
  technique_execution: number;
  technique_speed: number;
  board_feedback: string;
}

interface RoundSummary {
  round_number: number;
  round_label: string;
  power_avg: number;
  precision_avg: number;
  difficulty_avg: number;
  deductions_sum: number;
  round_total: number;
  judges_entered: number;
  is_finalized: boolean;
}

interface LiveRanking {
  registration_id: string;
  athlete_name: string;
  club_name: string;
  weight_category: string;
  total_score: number;
  rounds_completed: number;
}

const ROUNDS = [
  { number: 1, label: 'Qualifications' },
  { number: 2, label: 'Demi-finales' },
  { number: 3, label: 'Finale' },
];

const JUDGE_COUNTS = [3, 5];

/* ─── Score stepper ─────────────────────────────────────────────────────────── */
function ScoreStepper({
  label, value, onChange, disabled, max = 10, step = 0.1, accent,
}: {
  label: string; value: number; onChange: (v: number) => void;
  disabled?: boolean; max?: number; step?: number; accent: string;
}) {
  const accentMap: Record<string, string> = {
    red: 'bg-red-500 hover:bg-red-600 text-white',
    blue: 'bg-blue-500 hover:bg-blue-600 text-white',
    orange: 'bg-orange-500 hover:bg-orange-600 text-white',
  };
  const barMap: Record<string, string> = {
    red: 'bg-red-500',
    blue: 'bg-blue-500',
    orange: 'bg-orange-500',
  };
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-700 text-navy-500 uppercase tracking-wider">{label}</span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(Math.max(0, parseFloat((value - step).toFixed(2))))}
          disabled={disabled || value <= 0}
          className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>
        <div className="flex-1 flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <input
              type="number" min={0} max={max} step={step} value={value}
              onChange={e => onChange(Math.min(max, Math.max(0, parseFloat(e.target.value) || 0)))}
              disabled={disabled}
              className="w-16 text-center text-xl font-800 text-navy-800 border border-navy-200 rounded-xl py-1 focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-slate-50 disabled:text-navy-400"
            />
            <span className="text-xs text-navy-400 font-500">/ {max}</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barMap[accent]}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <button
          onClick={() => onChange(Math.min(max, parseFloat((value + step).toFixed(2))))}
          disabled={disabled || value >= max}
          className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${accentMap[accent]}`}
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}

/* ─── Helpers ────────────────────────────────────────────────────────────────── */
function judgeTotal(e: JudgeEntry) {
  return parseFloat((e.technique_power + e.score_presentation + e.board_difficulty_score - e.deductions).toFixed(2));
}

function computeRoundSummary(entries: JudgeEntry[], roundNumber: number, roundLabel: string): RoundSummary {
  const rs = entries.filter(e => e.round_number === roundNumber);
  const n = rs.length;
  if (n === 0) return { round_number: roundNumber, round_label: roundLabel, power_avg: 0, precision_avg: 0, difficulty_avg: 0, deductions_sum: 0, round_total: 0, judges_entered: 0, is_finalized: false };
  const avg = (arr: number[]) => {
    if (n >= 5) { const s = [...arr].sort((a, b) => a - b); return s.slice(1, -1).reduce((x, v) => x + v, 0) / (n - 2); }
    return arr.reduce((x, v) => x + v, 0) / n;
  };
  const pa = avg(rs.map(e => e.technique_power));
  const pra = avg(rs.map(e => e.score_presentation));
  const da = avg(rs.map(e => e.board_difficulty_score));
  const ded = rs.reduce((x, e) => x + e.deductions, 0) / n;
  return {
    round_number: roundNumber, round_label: roundLabel,
    power_avg: parseFloat(pa.toFixed(2)),
    precision_avg: parseFloat(pra.toFixed(2)),
    difficulty_avg: parseFloat(da.toFixed(2)),
    deductions_sum: parseFloat(ded.toFixed(2)),
    round_total: parseFloat(Math.max(0, pa + pra + da - ded).toFixed(2)),
    judges_entered: n,
    is_finalized: rs.every(e => e.is_locked),
  };
}

/* ─── Page ───────────────────────────────────────────────────────────────────── */
export default function StaffCasseScoringPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'arbitre', 'staff', 'admin']);
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [registrations, setRegistrations] = useState<CasseReg[]>([]);
  const [selectedRegId, setSelectedRegId] = useState('');
  const [selectedReg, setSelectedReg] = useState<CasseReg | null>(null);
  const [activeRound, setActiveRound] = useState(1);
  const [judgeCount, setJudgeCount] = useState(3);
  const [entries, setEntries] = useState<JudgeEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [expandedJudge, setExpandedJudge] = useState<number | null>(0);
  const [liveRankings, setLiveRankings] = useState<LiveRanking[]>([]);
  const [showRankings, setShowRankings] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  /* default entry factory */
  const defaultEntry = useCallback((i: number): JudgeEntry => ({
    registration_id: selectedRegId,
    round_number: activeRound,
    round_label: ROUNDS.find(r => r.number === activeRound)?.label || '',
    judge_number: i + 1,
    judge_name: `Juge ${i + 1}`,
    technique_power: 0,
    score_presentation: 0,
    board_difficulty_score: 0,
    deductions: 0,
    judge_notes: '',
    is_locked: false,
    score_technique: 0,
    technique_execution: 0,
    technique_speed: 0,
    board_feedback: '',
  }), [selectedRegId, activeRound]);

  /* current round entries (merged with saved) */
  const currentRoundEntries = useMemo(
    () => Array.from({ length: judgeCount }, (_, i) => {
      const saved = entries.find(e => e.round_number === activeRound && e.judge_number === i + 1);
      return saved || defaultEntry(i);
    }),
    [entries, activeRound, judgeCount, defaultEntry]
  );

  /* round summaries for all rounds */
  const roundSummaries = useMemo(
    () => ROUNDS.map(r => computeRoundSummary(
      [...entries.filter(e => e.round_number !== activeRound), ...currentRoundEntries],
      r.number, r.label
    )),
    [entries, currentRoundEntries, activeRound]
  );

  const activeSummary = useMemo(
    () => roundSummaries.find(s => s.round_number === activeRound)!,
    [roundSummaries, activeRound]
  );

  const totalScore = useMemo(
    () => parseFloat(roundSummaries.reduce((s, r) => s + r.round_total, 0).toFixed(2)),
    [roundSummaries]
  );

  const isRoundLocked = currentRoundEntries.every(e => e.is_locked);

  /* ── Fetch competitions ── */
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .eq('comp_type', 'Casse')
        .order('date_start', { ascending: false });
      const list = data && data.length > 0 ? data : (await supabase.from('competitions').select('id, name, date_start').order('date_start', { ascending: false }).limit(20)).data || [];
      setCompetitions(list);
      if (list.length > 0) setSelectedCompId(list[0].id);
    };
    fetchComps();
  }, []);

  /* ── Fetch registrations ── */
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
      if (data.length > 0) { setSelectedRegId(data[0].id); setSelectedReg(data[0]); }
    }
    setLoading(false);
  }, []);

  useEffect(() => { if (selectedCompId) fetchRegistrations(selectedCompId); }, [selectedCompId]);

  /* ── Fetch scores for selected competitor ── */
  const fetchScores = useCallback(async (regId: string) => {
    if (!regId) return;
    const { data } = await supabase
      .from('casse_judge_scores')
      .select('*')
      .eq('registration_id', regId)
      .order('round_number')
      .order('judge_number');
    if (data) {
      setEntries(data.map(s => ({
        ...s,
        technique_power: s.technique_power ?? 0,
        score_presentation: s.score_presentation ?? 0,
        board_difficulty_score: s.board_difficulty_score ?? 0,
        deductions: s.deductions ?? 0,
        judge_notes: s.judge_notes ?? '',
        score_technique: s.score_technique ?? 0,
        technique_execution: s.technique_execution ?? 0,
        technique_speed: s.technique_speed ?? 0,
        board_feedback: s.board_feedback ?? '',
      })));
    }
  }, []);

  useEffect(() => { if (selectedRegId) fetchScores(selectedRegId); }, [selectedRegId]);

  /* ── Fetch live rankings ── */
  const fetchRankings = useCallback(async (compId: string) => {
    if (!compId) return;
    const { data: aggs } = await supabase
      .from('casse_round_aggregates')
      .select('registration_id, round_total')
      .eq('competition_id', compId);
    if (!aggs) return;
    const totals: Record<string, number> = {};
    const rounds: Record<string, number> = {};
    aggs.forEach(a => {
      totals[a.registration_id] = (totals[a.registration_id] || 0) + (a.round_total || 0);
      rounds[a.registration_id] = (rounds[a.registration_id] || 0) + 1;
    });
    const ranked: LiveRanking[] = registrations
      .map(r => ({
        registration_id: r.id,
        athlete_name: r.athlete_name,
        club_name: r.club_name,
        weight_category: r.weight_category,
        total_score: parseFloat((totals[r.id] || 0).toFixed(2)),
        rounds_completed: rounds[r.id] || 0,
      }))
      .sort((a, b) => b.total_score - a.total_score);
    setLiveRankings(ranked);
  }, [registrations]);

  useEffect(() => { if (selectedCompId && registrations.length > 0) fetchRankings(selectedCompId); }, [selectedCompId, registrations]);

  /* ── Realtime subscription ── */
  useEffect(() => {
    if (!selectedRegId) return;
    const ch = supabase
      .channel(`staff-casse-${selectedRegId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_judge_scores', filter: `registration_id=eq.${selectedRegId}` }, () => fetchScores(selectedRegId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_round_aggregates', filter: `competition_id=eq.${selectedCompId}` }, () => { fetchScores(selectedRegId); fetchRankings(selectedCompId); })
      .on('system', {}, (status: string) => setRealtimeConnected(status === 'SUBSCRIBED'))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedRegId, selectedCompId]);

  /* ── Update local entry ── */
  const updateEntry = (judgeIndex: number, field: keyof JudgeEntry, value: number | string | boolean) => {
    setEntries(prev => {
      const idx = prev.findIndex(e => e.round_number === activeRound && e.judge_number === judgeIndex + 1);
      const updated = { ...currentRoundEntries[judgeIndex], [field]: value };
      if (idx >= 0) return prev.map((e, i) => i === idx ? updated : e);
      return [...prev, updated];
    });
  };

  /* ── Build DB payload ── */
  const buildPayload = (entry: JudgeEntry) => ({
    competition_id: selectedCompId,
    registration_id: selectedRegId,
    round_number: entry.round_number,
    round_label: entry.round_label,
    judge_number: entry.judge_number,
    judge_name: entry.judge_name,
    score_technique: entry.score_technique,
    score_presentation: entry.score_presentation,
    technique_execution: entry.technique_execution,
    technique_power: entry.technique_power,
    technique_speed: entry.technique_speed,
    board_difficulty_score: entry.board_difficulty_score,
    board_feedback: entry.board_feedback,
    deductions: entry.deductions,
    judge_notes: entry.judge_notes,
    is_locked: entry.is_locked,
    entered_by: user?.id || null,
  });

  /* ── Save scores ── */
  const saveScores = async () => {
    if (!selectedRegId) return;
    setSaving(true);
    try {
      for (const entry of currentRoundEntries) {
        const { error } = await supabase
          .from('casse_judge_scores')
          .upsert(buildPayload(entry), { onConflict: 'registration_id,round_number,judge_number' });
        if (error) throw error;
      }
      const allForReg = [...entries.filter(e => e.round_number !== activeRound), ...currentRoundEntries];
      const summary = computeRoundSummary(allForReg, activeRound, ROUNDS.find(r => r.number === activeRound)?.label || '');
      const { error: aggregateError } = await supabase.from('casse_round_aggregates').upsert({
        competition_id: selectedCompId,
        registration_id: selectedRegId,
        round_number: summary.round_number,
        round_label: summary.round_label,
        judges_count: summary.judges_entered,
        raw_technique_sum: summary.power_avg * summary.judges_entered,
        raw_presentation_sum: summary.precision_avg * summary.judges_entered,
        deductions_sum: summary.deductions_sum * summary.judges_entered,
        trimmed_technique: summary.power_avg,
        trimmed_presentation: summary.precision_avg,
        raw_board_difficulty_sum: summary.difficulty_avg * summary.judges_entered,
        trimmed_board_difficulty: summary.difficulty_avg,
        round_total: summary.round_total,
        is_finalized: false,
      }, { onConflict: 'registration_id,round_number' });
      if (aggregateError) throw aggregateError;
      addToast({ type: 'success', message: `Scores sauvegardés — Round ${activeRound}` });
      fetchScores(selectedRegId);
      fetchRankings(selectedCompId);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  /* ── Lock round ── */
  const lockRound = async () => {
    if (!selectedRegId) return;
    setSaving(true);
    try {
      const locked = currentRoundEntries.map(e => ({ ...e, is_locked: true }));
      for (const entry of locked) {
        const { error } = await supabase
          .from('casse_judge_scores')
          .upsert({ ...buildPayload(entry), is_locked: true }, { onConflict: 'registration_id,round_number,judge_number' });
        if (error) throw error;
      }
      const allForReg = [...entries.filter(e => e.round_number !== activeRound), ...locked];
      const summary = computeRoundSummary(allForReg, activeRound, ROUNDS.find(r => r.number === activeRound)?.label || '');
      const { error: aggregateError } = await supabase.from('casse_round_aggregates').upsert({
        competition_id: selectedCompId,
        registration_id: selectedRegId,
        round_number: summary.round_number,
        round_label: summary.round_label,
        judges_count: summary.judges_entered,
        raw_technique_sum: summary.power_avg * summary.judges_entered,
        raw_presentation_sum: summary.precision_avg * summary.judges_entered,
        deductions_sum: summary.deductions_sum * summary.judges_entered,
        trimmed_technique: summary.power_avg,
        trimmed_presentation: summary.precision_avg,
        raw_board_difficulty_sum: summary.difficulty_avg * summary.judges_entered,
        trimmed_board_difficulty: summary.difficulty_avg,
        round_total: summary.round_total,
        is_finalized: true,
      }, { onConflict: 'registration_id,round_number' });
      if (aggregateError) throw aggregateError;
      addToast({ type: 'success', message: `Round ${activeRound} verrouillé — Tableau mis à jour` });
      fetchScores(selectedRegId);
      fetchRankings(selectedCompId);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const filteredRegs = useMemo(
    () => registrations.filter(r =>
      r.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.club_name.toLowerCase().includes(searchQuery.toLowerCase())
    ),
    [registrations, searchQuery]
  );

  /* ─────────────────────────────────────────────────────────────────────────── */
  if (guardLoading || !isAuthorized) {
    return <div className="min-h-screen grid place-items-center bg-slate-50 text-sm text-navy-500">Vérification des accès…</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-orange-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-orange-500/20 border border-orange-500/30">
                  <Zap size={20} className="text-orange-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Saisie Scores Casse — Staff</h1>
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${realtimeConnected ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
                  {realtimeConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
                  {realtimeConnected ? 'Temps réel' : 'Hors ligne'}
                </div>
              </div>
              <p className="text-navy-300 text-sm">
                Puissance · Précision · Difficulté — Synchronisation instantanée vers le tableau de scores en direct
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedCompId}
                onChange={e => { setSelectedCompId(e.target.value); setSelectedRegId(''); setSelectedReg(null); setEntries([]); setRegistrations([]); }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Sélectionner compétition...</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
              <div className="flex items-center gap-1.5 bg-white/10 border border-white/20 rounded-xl px-3 py-2">
                <Users size={14} className="text-white/70" />
                <span className="text-white/70 text-xs">Juges:</span>
                {JUDGE_COUNTS.map(n => (
                  <button
                    key={n}
                    onClick={() => setJudgeCount(n)}
                    className={`w-7 h-7 rounded-lg text-xs font-700 transition-colors ${judgeCount === n ? 'bg-white text-navy-800' : 'text-white/70 hover:text-white'}`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {!selectedCompId ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Zap size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Sélectionnez une compétition Casse pour commencer</p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={32} className="animate-spin text-primary-500" />
          </div>
        ) : registrations.length === 0 ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Users size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Aucun compétiteur approuvé pour cette compétition</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr_300px] gap-6">

            {/* ── Left: Competitor list ── */}
            <div className="flex flex-col gap-4">
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="px-4 py-3 border-b border-navy-50 flex items-center justify-between">
                  <span className="text-sm font-700 text-navy-700">Compétiteurs ({registrations.length})</span>
                  <RefreshCw
                    size={14}
                    className="text-navy-400 cursor-pointer hover:text-primary-500 transition-colors"
                    onClick={() => fetchRegistrations(selectedCompId)}
                  />
                </div>
                <div className="p-3">
                  <input
                    type="text"
                    placeholder="Rechercher..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 mb-3"
                  />
                  <div className="flex flex-col gap-1.5 max-h-[calc(100vh-380px)] overflow-y-auto">
                    {filteredRegs.map(reg => {
                      const rank = liveRankings.findIndex(r => r.registration_id === reg.id);
                      const rankScore = liveRankings.find(r => r.registration_id === reg.id)?.total_score || 0;
                      return (
                        <button
                          key={reg.id}
                          onClick={() => { setSelectedRegId(reg.id); setSelectedReg(reg); setEntries([]); setActiveRound(1); setExpandedJudge(0); }}
                          className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all ${selectedRegId === reg.id ? 'bg-primary-50 border-primary-200' : 'bg-white border-navy-100 hover:border-primary-200 hover:bg-slate-50'}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-700 text-navy-800 truncate">{reg.athlete_name}</p>
                              <p className="text-xs text-navy-400 truncate">{reg.club_name}</p>
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className="text-xs bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded-md font-600">{reg.weight_category}</span>
                                <span className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-md font-500">{reg.board_difficulty}</span>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              {rank >= 0 && (
                                <span className={`text-xs font-800 px-1.5 py-0.5 rounded-lg ${rank === 0 ? 'bg-yellow-100 text-yellow-700' : rank === 1 ? 'bg-slate-100 text-slate-600' : rank === 2 ? 'bg-orange-100 text-orange-700' : 'bg-navy-50 text-navy-500'}`}>
                                  #{rank + 1}
                                </span>
                              )}
                              {rankScore > 0 && <span className="text-xs font-700 text-primary-600">{rankScore.toFixed(2)}</span>}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* ── Center: Score entry ── */}
            <div className="flex flex-col gap-4">
              {selectedReg && (
                <>
                  {/* Competitor header */}
                  <div className="bg-white rounded-2xl border border-navy-100 px-5 py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 className="text-xl font-800 text-navy-800">{selectedReg.athlete_name}</h2>
                        <p className="text-sm text-navy-500">{selectedReg.club_name}</p>
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          <span className="text-xs bg-orange-100 text-orange-700 px-2 py-1 rounded-lg font-600">{selectedReg.weight_category}</span>
                          <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-lg font-600">{selectedReg.technique_type || 'Technique libre'}</span>
                          <span className="text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded-lg font-600">Diff. {selectedReg.board_difficulty}</span>
                          <span className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded-lg font-600">{selectedReg.board_count} planches</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-navy-400 font-500">Score total</p>
                        <p className="text-3xl font-800 text-primary-600">{totalScore.toFixed(2)}</p>
                      </div>
                    </div>
                  </div>

                  {/* Round tabs */}
                  <div className="flex gap-2">
                    {ROUNDS.map(r => {
                      const summary = roundSummaries.find(s => s.round_number === r.number)!;
                      return (
                        <button
                          key={r.number}
                          onClick={() => setActiveRound(r.number)}
                          className={`flex-1 px-3 py-2.5 rounded-xl border text-sm font-700 transition-all ${activeRound === r.number ? 'bg-primary-500 text-white border-primary-500 shadow-sm' : 'bg-white text-navy-600 border-navy-200 hover:border-primary-300'}`}
                        >
                          <div className="flex flex-col items-center gap-0.5">
                            <span>{r.label}</span>
                            {summary.judges_entered > 0 && (
                              <span className={`text-xs font-600 ${activeRound === r.number ? 'text-white/80' : summary.is_finalized ? 'text-green-600' : 'text-primary-500'}`}>
                                {summary.is_finalized ? '✓ ' : ''}{summary.round_total.toFixed(2)} pts
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live aggregate bar */}
                  <div className="bg-white rounded-2xl border border-navy-100 px-5 py-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-700 text-navy-700">Agrégat en direct — {ROUNDS.find(r => r.number === activeRound)?.label}</span>
                      <span className={`text-xs px-2 py-1 rounded-lg font-600 ${isRoundLocked ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                        {isRoundLocked ? '🔒 Verrouillé' : '✏️ En saisie'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 mb-3">
                      {[
                        { label: 'Puissance', value: activeSummary.power_avg, color: 'red', icon: <Flame size={14} /> },
                        { label: 'Précision', value: activeSummary.precision_avg, color: 'blue', icon: <Target size={14} /> },
                        { label: 'Difficulté', value: activeSummary.difficulty_avg, color: 'orange', icon: <BarChart3 size={14} /> },
                      ].map(({ label, value, color, icon }) => (
                        <div key={label} className={`rounded-xl p-3 ${color === 'red' ? 'bg-red-50 border border-red-100' : color === 'blue' ? 'bg-blue-50 border border-blue-100' : 'bg-orange-50 border border-orange-100'}`}>
                          <div className={`flex items-center gap-1.5 mb-1 ${color === 'red' ? 'text-red-600' : color === 'blue' ? 'text-blue-600' : 'text-orange-600'}`}>
                            {icon}
                            <span className="text-xs font-600">{label}</span>
                          </div>
                          <p className={`text-2xl font-800 ${color === 'red' ? 'text-red-700' : color === 'blue' ? 'text-blue-700' : 'text-orange-700'}`}>{value.toFixed(2)}</p>
                          <p className="text-xs text-navy-400">moy. / 10</p>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-navy-50">
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-navy-400">{activeSummary.judges_entered}/{judgeCount} juges</span>
                        {activeSummary.deductions_sum > 0 && (
                          <span className="text-xs text-red-500 font-600">-{activeSummary.deductions_sum.toFixed(2)} déductions</span>
                        )}
                      </div>
                      <span className="text-xl font-800 text-primary-600">{activeSummary.round_total.toFixed(2)} pts</span>
                    </div>
                  </div>

                  {/* Judge entries */}
                  <div className="flex flex-col gap-3">
                    {currentRoundEntries.map((entry, i) => (
                      <div
                        key={i}
                        className={`bg-white rounded-2xl border transition-all ${entry.is_locked ? 'border-green-200 bg-green-50/30' : 'border-navy-100'}`}
                      >
                        <button
                          onClick={() => setExpandedJudge(expandedJudge === i ? null : i)}
                          className="w-full flex items-center justify-between px-5 py-3.5"
                        >
                          <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-800 ${entry.is_locked ? 'bg-green-500 text-white' : 'bg-primary-100 text-primary-700'}`}>
                              {i + 1}
                            </div>
                            <div className="text-left">
                              <p className="text-sm font-700 text-navy-800">{entry.judge_name}</p>
                              <p className="text-xs text-navy-400">
                                P: {entry.technique_power.toFixed(1)} · Pr: {entry.score_presentation.toFixed(1)} · D: {entry.board_difficulty_score.toFixed(1)}
                                {entry.deductions > 0 && <span className="text-red-500"> · -{entry.deductions.toFixed(1)}</span>}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-lg font-800 text-primary-600">{judgeTotal(entry).toFixed(2)}</span>
                            {entry.is_locked ? <Lock size={14} className="text-green-500" /> : expandedJudge === i ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                          </div>
                        </button>

                        {expandedJudge === i && !entry.is_locked && (
                          <div className="px-5 pb-5 border-t border-navy-50">
                            <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-5">
                              <ScoreStepper
                                label="💥 Puissance"
                                value={entry.technique_power}
                                onChange={v => updateEntry(i, 'technique_power', v)}
                                disabled={entry.is_locked}
                                accent="red"
                              />
                              <ScoreStepper
                                label="🎯 Précision"
                                value={entry.score_presentation}
                                onChange={v => updateEntry(i, 'score_presentation', v)}
                                disabled={entry.is_locked}
                                accent="blue"
                              />
                              <ScoreStepper
                                label="⚡ Difficulté"
                                value={entry.board_difficulty_score}
                                onChange={v => updateEntry(i, 'board_difficulty_score', v)}
                                disabled={entry.is_locked}
                                max={5}
                                accent="orange"
                              />
                            </div>
                            <div className="mt-4 flex items-center gap-4">
                              <div className="flex-1">
                                <ScoreStepper
                                  label="Déductions"
                                  value={entry.deductions}
                                  onChange={v => updateEntry(i, 'deductions', v)}
                                  disabled={entry.is_locked}
                                  max={5}
                                  accent="red"
                                />
                              </div>
                              <div className="flex-1">
                                <label className="text-xs font-700 text-navy-500 uppercase tracking-wider block mb-1.5">Notes juge</label>
                                <input
                                  type="text"
                                  value={entry.judge_notes}
                                  onChange={e => updateEntry(i, 'judge_notes', e.target.value)}
                                  disabled={entry.is_locked}
                                  placeholder="Observations..."
                                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-slate-50"
                                />
                              </div>
                            </div>
                            <div className="mt-3 pt-3 border-t border-navy-50 flex items-center justify-between">
                              <span className="text-xs text-navy-400">Total juge: <strong className="text-navy-700">{judgeTotal(entry).toFixed(2)} pts</strong></span>
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={entry.judge_name}
                                  onChange={e => updateEntry(i, 'judge_name', e.target.value)}
                                  className="px-2 py-1 text-xs border border-navy-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary-300 w-24"
                                  placeholder="Nom juge"
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-3">
                    <button
                      onClick={saveScores}
                      disabled={saving || isRoundLocked}
                      className="flex-1 flex items-center justify-center gap-2 px-5 py-3 bg-primary-500 hover:bg-primary-600 text-white rounded-xl font-700 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                      Sauvegarder & Synchroniser
                    </button>
                    <button
                      onClick={isRoundLocked ? undefined : lockRound}
                      disabled={saving || isRoundLocked || activeSummary.judges_entered === 0}
                      className={`flex items-center gap-2 px-5 py-3 rounded-xl font-700 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${isRoundLocked ? 'bg-green-100 text-green-700 cursor-default' : 'bg-amber-500 hover:bg-amber-600 text-white'}`}
                    >
                      {isRoundLocked ? <><CheckCircle2 size={16} />Verrouillé</> : <><Lock size={16} />Verrouiller</>}
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* ── Right: Live scoreboard ── */}
            <div className="flex flex-col gap-4">
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden sticky top-4">
                <div className="px-4 py-3 border-b border-navy-50 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Award size={15} className="text-yellow-500" />
                    <span className="text-sm font-700 text-navy-700">Tableau en direct</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${realtimeConnected ? 'bg-green-400 animate-pulse' : 'bg-red-400'}`} />
                    <button onClick={() => setShowRankings(!showRankings)}>
                      {showRankings ? <ChevronUp size={14} className="text-navy-400" /> : <ChevronDown size={14} className="text-navy-400" />}
                    </button>
                  </div>
                </div>
                {showRankings && (
                  <div className="divide-y divide-navy-50 max-h-[calc(100vh-300px)] overflow-y-auto">
                    {liveRankings.length === 0 ? (
                      <div className="px-4 py-8 text-center">
                        <Eye size={24} className="text-navy-200 mx-auto mb-2" />
                        <p className="text-xs text-navy-400">Aucun score enregistré</p>
                        <p className="text-xs text-navy-300 mt-1">Visible par les athlètes & coaches</p>
                      </div>
                    ) : (
                      liveRankings.map((r, idx) => (
                        <div
                          key={r.registration_id}
                          className={`px-4 py-3 flex items-center gap-3 transition-colors ${r.registration_id === selectedRegId ? 'bg-primary-50' : 'hover:bg-slate-50'}`}
                        >
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-800 shrink-0 ${idx === 0 ? 'bg-yellow-400 text-white' : idx === 1 ? 'bg-slate-300 text-white' : idx === 2 ? 'bg-orange-400 text-white' : 'bg-navy-100 text-navy-500'}`}>
                            {idx + 1}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-700 text-navy-800 truncate">{r.athlete_name}</p>
                            <p className="text-xs text-navy-400 truncate">{r.club_name}</p>
                            <div className="flex items-center gap-1 mt-0.5">
                              <span className="text-xs text-navy-300">{r.rounds_completed} round{r.rounds_completed !== 1 ? 's' : ''}</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className={`text-sm font-800 ${r.total_score > 0 ? 'text-primary-600' : 'text-navy-300'}`}>
                              {r.total_score > 0 ? r.total_score.toFixed(2) : '—'}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
                <div className="px-4 py-2.5 bg-slate-50 border-t border-navy-50">
                  <p className="text-xs text-navy-400 text-center">
                    <Eye size={10} className="inline mr-1" />
                    Visible athlètes & coaches en temps réel
                  </p>
                </div>
              </div>
            </div>

          </div>
        )}
      </div>
    </div>
  );
}
