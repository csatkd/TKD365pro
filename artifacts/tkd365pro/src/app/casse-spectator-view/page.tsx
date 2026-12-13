'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import { Zap, Trophy, RefreshCw, Radio, Filter, Eye, ChevronDown, Award, Users, Wifi, WifiOff, Clock, CheckCircle2, Activity, Star, Layers } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string | null;
  location?: string;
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

interface RoundAggregate {
  id?: string;
  registration_id: string;
  round_number: number;
  round_label: string;
  judges_count: number;
  raw_technique_sum: number;
  raw_presentation_sum: number;
  deductions_sum: number;
  trimmed_technique: number;
  trimmed_presentation: number;
  round_total: number;
  is_finalized: boolean;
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
  deductions: number;
  is_locked: boolean;
}

interface AthleteResult {
  reg: CasseReg;
  aggregates: RoundAggregate[];
  scores: JudgeScore[];
  totalScore: number;
  rank?: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROUNDS = [
  { number: 1, label: 'Qualifications' },
  { number: 2, label: 'Demi-finales' },
  { number: 3, label: 'Finale' },
];

const MEDAL_EMOJI: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

const DIFFICULTY_COLORS: Record<string, string> = {
  'Débutant': 'bg-green-100 text-green-700',
  'Intermédiaire': 'bg-blue-100 text-blue-700',
  'Avancé': 'bg-purple-100 text-purple-700',
  'Expert': 'bg-orange-100 text-orange-700',
  'Élite': 'bg-red-100 text-red-700',
};

// ─── Live Ticker ──────────────────────────────────────────────────────────────

function LiveTicker({ results }: { results: AthleteResult[] }) {
  const [idx, setIdx] = useState(0);
  const active = results.filter(r => r.totalScore > 0);

  useEffect(() => {
    if (active.length <= 1) return;
    const t = setInterval(() => setIdx(i => (i + 1) % active.length), 4500);
    return () => clearInterval(t);
  }, [active.length]);

  if (active.length === 0) return null;
  const item = active[idx % active.length];

  return (
    <div className="bg-gradient-to-r from-primary-700 to-primary-600 text-white px-4 py-2 flex items-center gap-3 overflow-hidden">
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
        <span className="text-xs font-700 uppercase tracking-widest">Live</span>
        {active.length > 1 && <span className="text-xs opacity-60">{(idx % active.length) + 1}/{active.length}</span>}
      </div>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="text-xs opacity-70 shrink-0">{item.reg.weight_category} · {item.reg.board_difficulty}</span>
        <span className="text-sm font-700 truncate">{item.reg.athlete_name}</span>
        <span className="text-xs opacity-70 shrink-0">{item.reg.club_name}</span>
        <span className="font-800 text-lg text-yellow-200 shrink-0">{item.totalScore.toFixed(2)} pts</span>
        {item.rank && item.rank <= 3 && <span className="text-lg shrink-0">{MEDAL_EMOJI[item.rank]}</span>}
      </div>
    </div>
  );
}

// ─── Podium Card ──────────────────────────────────────────────────────────────

function PodiumCard({ result, position }: { result: AthleteResult; position: 1 | 2 | 3 }) {
  const heights: Record<number, string> = { 1: 'h-28', 2: 'h-20', 3: 'h-16' };
  const bgColors: Record<number, string> = {
    1: 'bg-gradient-to-b from-yellow-400 to-yellow-500',
    2: 'bg-gradient-to-b from-slate-300 to-slate-400',
    3: 'bg-gradient-to-b from-orange-400 to-orange-500',
  };
  const cardColors: Record<number, string> = {
    1: 'border-yellow-300 bg-yellow-50 shadow-yellow-100',
    2: 'border-slate-300 bg-slate-50 shadow-slate-100',
    3: 'border-orange-300 bg-orange-50 shadow-orange-100',
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`w-full rounded-2xl border-2 p-3 text-center shadow-lg ${cardColors[position]}`}>
        <div className="text-3xl mb-1">{MEDAL_EMOJI[position]}</div>
        <p className="text-sm font-800 text-navy-800 leading-tight truncate">{result.reg.athlete_name}</p>
        <p className="text-xs text-navy-500 truncate mt-0.5">{result.reg.club_name}</p>
        <p className="text-xs text-navy-400 mt-0.5">{result.reg.weight_category}</p>
        <div className="mt-1">
          <span className={`text-xs px-1.5 py-0.5 rounded-full font-600 ${DIFFICULTY_COLORS[result.reg.board_difficulty] ?? 'bg-slate-100 text-slate-600'}`}>
            {result.reg.board_difficulty}
          </span>
        </div>
        <div className="mt-2 pt-2 border-t border-current/10">
          <p className="text-xl font-900 text-navy-800">{result.totalScore.toFixed(2)}</p>
          <p className="text-xs text-navy-400">points</p>
        </div>
      </div>
      <div className={`w-full rounded-t-xl ${heights[position]} ${bgColors[position]} flex items-center justify-center`}>
        <span className="text-white font-900 text-2xl">{position}</span>
      </div>
    </div>
  );
}

// ─── Score Row ────────────────────────────────────────────────────────────────

function AthleteScoreRow({
  result,
  rank,
  isExpanded,
  onToggle,
}: {
  result: AthleteResult;
  rank: number;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const qualAgg = result.aggregates.find(a => a.round_number === 1);
  const semiAgg = result.aggregates.find(a => a.round_number === 2);
  const finalAgg = result.aggregates.find(a => a.round_number === 3);
  const isLive = result.aggregates.some(a => !a.is_finalized && a.round_total > 0);

  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition-colors hover:bg-slate-50 ${rank <= 3 ? 'bg-yellow-50/40' : ''}`}
      >
        <td className="px-4 py-3 w-12">
          {rank <= 3 ? (
            <span className="text-xl">{MEDAL_EMOJI[rank]}</span>
          ) : (
            <span className="text-sm font-700 text-navy-500 w-8 inline-block text-center">{rank}</span>
          )}
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <div>
              <p className="text-sm font-700 text-navy-800">{result.reg.athlete_name}</p>
              <p className="text-xs text-navy-400">{result.reg.club_name}</p>
            </div>
            {isLive && (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-600 text-xs font-600">
                <Radio size={9} />En cours
              </span>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-center hidden sm:table-cell">
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-navy-600">{result.reg.weight_category}</span>
        </td>
        <td className="px-4 py-3 text-center hidden md:table-cell">
          <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${DIFFICULTY_COLORS[result.reg.board_difficulty] ?? 'bg-slate-100 text-slate-600'}`}>
            {result.reg.board_difficulty}
          </span>
        </td>
        <td className="px-4 py-3 text-center hidden lg:table-cell">
          <span className="text-sm text-navy-600">{qualAgg ? qualAgg.round_total.toFixed(2) : '—'}</span>
        </td>
        <td className="px-4 py-3 text-center hidden lg:table-cell">
          <span className="text-sm text-navy-600">{semiAgg ? semiAgg.round_total.toFixed(2) : '—'}</span>
        </td>
        <td className="px-4 py-3 text-center hidden lg:table-cell">
          <span className="text-sm text-navy-600">{finalAgg ? finalAgg.round_total.toFixed(2) : '—'}</span>
        </td>
        <td className="px-4 py-3 text-right">
          <span className={`text-lg font-900 ${rank === 1 ? 'text-yellow-600' : rank === 2 ? 'text-slate-500' : rank === 3 ? 'text-orange-600' : 'text-navy-800'}`}>
            {result.totalScore.toFixed(2)}
          </span>
        </td>
        <td className="px-4 py-3 w-8">
          <ChevronDown size={14} className={`text-navy-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-slate-50">
          <td colSpan={9} className="px-6 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {ROUNDS.map(r => {
                const agg = result.aggregates.find(a => a.round_number === r.number);
                const roundScores = result.scores.filter(s => s.round_number === r.number);
                return (
                  <div key={r.number} className={`rounded-xl border p-3 ${agg?.is_finalized ? 'border-green-200 bg-green-50' : 'border-navy-100 bg-white'}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-700 text-navy-600">{r.label}</span>
                      <div className="flex items-center gap-1">
                        {agg?.is_finalized && <CheckCircle2 size={11} className="text-green-500" />}
                        <span className="text-sm font-800 text-navy-800">{agg ? agg.round_total.toFixed(2) : '—'}</span>
                      </div>
                    </div>
                    {agg && (
                      <div className="grid grid-cols-3 gap-1 text-center mb-2">
                        <div>
                          <p className="text-xs font-600 text-blue-700">{agg.trimmed_technique.toFixed(2)}</p>
                          <p className="text-xs text-navy-400">Technique</p>
                        </div>
                        <div>
                          <p className="text-xs font-600 text-purple-700">{agg.trimmed_presentation.toFixed(2)}</p>
                          <p className="text-xs text-navy-400">Présentation</p>
                        </div>
                        <div>
                          <p className="text-xs font-600 text-red-600">-{agg.deductions_sum.toFixed(2)}</p>
                          <p className="text-xs text-navy-400">Déductions</p>
                        </div>
                      </div>
                    )}
                    {roundScores.length > 0 && (
                      <div className="space-y-1 border-t border-navy-100 pt-2">
                        {roundScores.map(s => (
                          <div key={s.judge_number} className="flex items-center justify-between text-xs">
                            <span className="text-navy-500 truncate">{s.judge_name}</span>
                            <span className="font-600 text-navy-700 shrink-0">
                              {(s.score_technique + s.score_presentation - s.deductions).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {!agg && <p className="text-xs text-navy-400 text-center py-1">Pas encore scoré</p>}
                  </div>
                );
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CasseSpectatorViewPage() {
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [registrations, setRegistrations] = useState<CasseReg[]>([]);
  const [allAggregates, setAllAggregates] = useState<RoundAggregate[]>([]);
  const [allScores, setAllScores] = useState<JudgeScore[]>([]);
  const [loading, setLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Filters
  const [filterWeight, setFilterWeight] = useState('all');
  const [filterDifficulty, setFilterDifficulty] = useState('all');
  const [filterRound, setFilterRound] = useState<number>(0);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [activeView, setActiveView] = useState<'ranking' | 'podium'>('ranking');

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Fetch competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start, location')
        .eq('comp_type', 'Casse')
        .order('date_start', { ascending: false });
      if (data && data.length > 0) {
        setCompetitions(data);
        const active = data.find(c => c.status === 'active' || c.status === 'en_cours') ?? data[0];
        if (active) { setSelectedCompId(active.id); setActiveComp(active); }
      } else {
        const { data: allData } = await supabase
          .from('competitions')
          .select('id, name, status, date_start, location')
          .order('date_start', { ascending: false })
          .limit(20);
        if (allData) {
          setCompetitions(allData);
          const active = allData.find(c => c.status === 'active' || c.status === 'en_cours') ?? allData[0];
          if (active) { setSelectedCompId(active.id); setActiveComp(active); }
        }
      }
    };
    fetchComps();
  }, []);

  // ── Fetch all data for competition ──────────────────────────────────────────
  const fetchData = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);

    const regRes = await supabase
      .from('casse_registrations')
      .select('id, competition_id, athlete_name, club_name, weight_category, board_difficulty, board_count, technique_type, registration_status')
      .eq('competition_id', compId)
      .eq('registration_status', 'approved')
      .order('athlete_name');

    const regIds = regRes.data?.map(r => r.id) ?? [];

    const [aggRes, scoreRes] = await Promise.all([
      regIds.length > 0
        ? supabase.from('casse_round_aggregates').select('*').in('registration_id', regIds).order('round_number')
        : Promise.resolve({ data: [] }),
      regIds.length > 0
        ? supabase.from('casse_judge_scores').select('id, registration_id, round_number, round_label, judge_number, judge_name, score_technique, score_presentation, deductions, is_locked').in('registration_id', regIds).order('round_number').order('judge_number')
        : Promise.resolve({ data: [] }),
    ]);

    if (regRes.data) setRegistrations(regRes.data);
    if (aggRes.data) setAllAggregates(aggRes.data);
    if (scoreRes.data) setAllScores(scoreRes.data);
    setLastUpdated(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    if (selectedCompId) {
      const comp = competitions.find(c => c.id === selectedCompId);
      if (comp) setActiveComp(comp);
      fetchData(selectedCompId);
    }
  }, [selectedCompId]);

  // ── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const ch = supabase.channel(`casse-spectator-${selectedCompId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_round_aggregates' }, () => {
        fetchData(selectedCompId);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_judge_scores' }, () => {
        fetchData(selectedCompId);
      })
      .on('system', {}, (status: string) => setRealtimeConnected(status === 'SUBSCRIBED'))
      .subscribe();

    channelRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [selectedCompId]);

  // ── Derived data ────────────────────────────────────────────────────────────
  const athleteResults: AthleteResult[] = useMemo(() => {
    return registrations.map(reg => {
      const aggs = allAggregates.filter(a => a.registration_id === reg.id);
      const scores = allScores.filter(s => s.registration_id === reg.id);
      const totalScore = aggs.reduce((sum, a) => sum + a.round_total, 0);
      return { reg, aggregates: aggs, scores, totalScore };
    });
  }, [registrations, allAggregates, allScores]);

  const weightCategories = useMemo(() => {
    const cats = new Set(registrations.map(r => r.weight_category).filter(Boolean));
    return ['all', ...Array.from(cats).sort()];
  }, [registrations]);

  const difficulties = useMemo(() => {
    const diffs = new Set(registrations.map(r => r.board_difficulty).filter(Boolean));
    return ['all', ...Array.from(diffs)];
  }, [registrations]);

  const filteredResults = useMemo(() => {
    let res = [...athleteResults];
    if (filterWeight !== 'all') res = res.filter(r => r.reg.weight_category === filterWeight);
    if (filterDifficulty !== 'all') res = res.filter(r => r.reg.board_difficulty === filterDifficulty);
    if (filterRound > 0) res = res.filter(r => r.aggregates.some(a => a.round_number === filterRound && a.round_total > 0));
    return res.sort((a, b) => b.totalScore - a.totalScore).map((r, i) => ({ ...r, rank: i + 1 }));
  }, [athleteResults, filterWeight, filterDifficulty, filterRound]);

  const podiumResults = useMemo(() => filteredResults.slice(0, 3), [filteredResults]);

  const toggleRow = (id: string) => {
    setExpandedRows(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  // ── KPI stats ───────────────────────────────────────────────────────────────
  const kpiStats = useMemo(() => {
    const scored = filteredResults.filter(r => r.totalScore > 0);
    const finalized = filteredResults.filter(r => r.aggregates.some(a => a.is_finalized));
    const topScore = scored[0]?.totalScore ?? 0;
    return { total: filteredResults.length, scored: scored.length, finalized: finalized.length, topScore };
  }, [filteredResults]);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Live ticker */}
      <LiveTicker results={filteredResults} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-yellow-400 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-yellow-400/20 border border-yellow-400/30">
                  <Eye size={20} className="text-yellow-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Vue Spectateurs — Cassé</h1>
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${realtimeConnected ? 'bg-green-500/20 text-green-300' : 'bg-slate-500/20 text-slate-300'}`}>
                  {realtimeConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
                  {realtimeConnected ? 'Temps réel' : 'Hors ligne'}
                </div>
              </div>
              <p className="text-navy-300 text-sm">Scores des juges, niveaux de difficulté, progression des rounds et résultats en direct</p>
              {lastUpdated && (
                <p className="text-navy-400 text-xs mt-1 flex items-center gap-1">
                  <Clock size={10} />
                  Mis à jour {lastUpdated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedCompId}
                onChange={e => setSelectedCompId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Sélectionner compétition...</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
              <button
                onClick={() => selectedCompId && fetchData(selectedCompId)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
                title="Actualiser"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* KPI strip */}
          {selectedCompId && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
              {[
                { label: 'Participants', value: kpiStats.total, icon: <Users size={14} />, color: 'text-blue-300' },
                { label: 'Scorés', value: kpiStats.scored, icon: <Activity size={14} />, color: 'text-orange-300' },
                { label: 'Finalisés', value: kpiStats.finalized, icon: <CheckCircle2 size={14} />, color: 'text-green-300' },
                { label: 'Meilleur score', value: kpiStats.topScore > 0 ? kpiStats.topScore.toFixed(2) : '—', icon: <Zap size={14} />, color: 'text-yellow-300' },
              ].map(kpi => (
                <div key={kpi.label} className="bg-white/10 rounded-xl px-4 py-3 flex items-center gap-3">
                  <span className={kpi.color}>{kpi.icon}</span>
                  <div>
                    <p className="text-white font-800 text-lg leading-none">{kpi.value}</p>
                    <p className="text-navy-300 text-xs mt-0.5">{kpi.label}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {!selectedCompId ? (
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-16 text-center">
          <Layers size={48} className="text-navy-200 mx-auto mb-4" />
          <p className="text-navy-500 font-600 text-lg">Sélectionnez une compétition Cassé pour afficher les résultats en direct</p>
        </div>
      ) : (
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">

          {/* Filters + View toggle */}
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-600 text-navy-600">
                <Filter size={14} />
                Filtres
              </div>

              {/* Weight filter */}
              <select
                value={filterWeight}
                onChange={e => setFilterWeight(e.target.value)}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Toutes catégories de poids</option>
                {weightCategories.filter(c => c !== 'all').map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              {/* Difficulty filter */}
              <select
                value={filterDifficulty}
                onChange={e => setFilterDifficulty(e.target.value)}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Tous niveaux de difficulté</option>
                {difficulties.filter(d => d !== 'all').map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>

              {/* Round filter */}
              <select
                value={filterRound}
                onChange={e => setFilterRound(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value={0}>Tous les rounds</option>
                {ROUNDS.map(r => (
                  <option key={r.number} value={r.number}>{r.label}</option>
                ))}
              </select>

              <div className="sm:ml-auto flex items-center gap-2">
                <div className="flex rounded-xl border border-navy-200 overflow-hidden">
                  <button
                    onClick={() => setActiveView('ranking')}
                    className={`px-4 py-2 text-sm font-600 transition-colors ${activeView === 'ranking' ? 'bg-primary-500 text-white' : 'bg-white text-navy-600 hover:bg-slate-50'}`}
                  >
                    Classement
                  </button>
                  <button
                    onClick={() => setActiveView('podium')}
                    className={`px-4 py-2 text-sm font-600 transition-colors ${activeView === 'podium' ? 'bg-primary-500 text-white' : 'bg-white text-navy-600 hover:bg-slate-50'}`}
                  >
                    🏆 Podium
                  </button>
                </div>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
              <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-navy-400 text-sm">Chargement des scores...</p>
            </div>
          ) : filteredResults.length === 0 ? (
            <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
              <Layers size={40} className="text-navy-200 mx-auto mb-3" />
              <p className="text-navy-500 font-600">Aucun résultat pour les filtres sélectionnés</p>
              <p className="text-navy-400 text-sm mt-1">Les scores apparaîtront ici dès que les juges commenceront la saisie</p>
            </div>
          ) : activeView === 'podium' ? (
            /* ── Podium View ── */
            <div className="space-y-6">
              {podiumResults.length >= 1 && (
                <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6">
                  <div className="flex items-center gap-2 mb-6">
                    <Trophy size={18} className="text-yellow-500" />
                    <h2 className="text-lg font-800 text-navy-800">Podium</h2>
                    {filterWeight !== 'all' && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 font-600">{filterWeight}</span>
                    )}
                    {filterDifficulty !== 'all' && (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${DIFFICULTY_COLORS[filterDifficulty] ?? 'bg-slate-100 text-slate-600'}`}>{filterDifficulty}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-4 items-end max-w-2xl mx-auto">
                    {/* 2nd place */}
                    <div>
                      {podiumResults[1] ? <PodiumCard result={podiumResults[1]} position={2} /> : (
                        <div className="flex flex-col items-center gap-2">
                          <div className="w-full rounded-2xl border-2 border-dashed border-slate-200 p-3 text-center h-32 flex items-center justify-center">
                            <p className="text-xs text-navy-300">En attente</p>
                          </div>
                          <div className="w-full rounded-t-xl h-20 bg-slate-200 flex items-center justify-center">
                            <span className="text-slate-400 font-900 text-2xl">2</span>
                          </div>
                        </div>
                      )}
                    </div>
                    {/* 1st place */}
                    <div>
                      {podiumResults[0] ? <PodiumCard result={podiumResults[0]} position={1} /> : (
                        <div className="flex flex-col items-center gap-2">
                          <div className="w-full rounded-2xl border-2 border-dashed border-yellow-200 p-3 text-center h-32 flex items-center justify-center">
                            <p className="text-xs text-yellow-400">En attente</p>
                          </div>
                          <div className="w-full rounded-t-xl h-28 bg-yellow-200 flex items-center justify-center">
                            <span className="text-yellow-400 font-900 text-2xl">1</span>
                          </div>
                        </div>
                      )}
                    </div>
                    {/* 3rd place */}
                    <div>
                      {podiumResults[2] ? <PodiumCard result={podiumResults[2]} position={3} /> : (
                        <div className="flex flex-col items-center gap-2">
                          <div className="w-full rounded-2xl border-2 border-dashed border-orange-200 p-3 text-center h-32 flex items-center justify-center">
                            <p className="text-xs text-orange-300">En attente</p>
                          </div>
                          <div className="w-full rounded-t-xl h-16 bg-orange-200 flex items-center justify-center">
                            <span className="text-orange-400 font-900 text-2xl">3</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Full ranking below podium */}
              {filteredResults.length > 3 && (
                <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-navy-100 bg-slate-50 flex items-center gap-2">
                    <Award size={14} className="text-navy-500" />
                    <h3 className="text-sm font-700 text-navy-700">Classement complet</h3>
                    <span className="text-xs text-navy-400">({filteredResults.length} participants)</span>
                  </div>
                  <div className="divide-y divide-navy-50">
                    {filteredResults.slice(3).map(result => (
                      <div key={result.reg.id} className="px-4 py-3 flex items-center gap-3">
                        <span className="text-sm font-700 text-navy-500 w-8 text-center shrink-0">{result.rank}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-700 text-navy-800 truncate">{result.reg.athlete_name}</p>
                          <p className="text-xs text-navy-400 truncate">{result.reg.club_name} · {result.reg.weight_category}</p>
                        </div>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-600 shrink-0 ${DIFFICULTY_COLORS[result.reg.board_difficulty] ?? 'bg-slate-100 text-slate-600'}`}>
                          {result.reg.board_difficulty}
                        </span>
                        <span className="text-base font-800 text-navy-700 shrink-0">{result.totalScore.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ── Ranking Table View ── */
            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-navy-100 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Star size={14} className="text-primary-500" />
                  <h3 className="text-sm font-700 text-navy-700">Classement en direct</h3>
                  <span className="text-xs text-navy-400">({filteredResults.length} participants)</span>
                </div>
                <span className="text-xs text-navy-400 flex items-center gap-1">
                  <Radio size={10} className="text-orange-500" />
                  Cliquez sur une ligne pour voir le détail
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-navy-100 bg-slate-50/50">
                      <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500 uppercase tracking-wide w-12">#</th>
                      <th className="px-4 py-2.5 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète</th>
                      <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Poids</th>
                      <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Difficulté</th>
                      <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Qualif.</th>
                      <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Demi</th>
                      <th className="px-4 py-2.5 text-center text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Finale</th>
                      <th className="px-4 py-2.5 text-right text-xs font-700 text-navy-500 uppercase tracking-wide">Total</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredResults.map(result => (
                      <AthleteScoreRow
                        key={result.reg.id}
                        result={result}
                        rank={result.rank!}
                        isExpanded={expandedRows.has(result.reg.id)}
                        onToggle={() => toggleRow(result.reg.id)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Round progression overview */}
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
            <div className="flex items-center gap-2 mb-4">
              <Activity size={14} className="text-navy-500" />
              <h3 className="text-sm font-700 text-navy-700">Progression des rounds</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {ROUNDS.map(r => {
                const roundAggs = allAggregates.filter(a => a.round_number === r.number);
                const finalized = roundAggs.filter(a => a.is_finalized).length;
                const total = registrations.length;
                const pct = total > 0 ? Math.round((finalized / total) * 100) : 0;
                const avgScore = roundAggs.length > 0
                  ? roundAggs.reduce((s, a) => s + a.round_total, 0) / roundAggs.length
                  : 0;

                return (
                  <div key={r.number} className="rounded-xl border border-navy-100 p-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-700 text-navy-700">{r.label}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${
                        pct === 100 ? 'bg-green-100 text-green-700' :
                        pct > 0 ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-500'
                      }`}>
                        {pct === 100 ? 'Terminé' : pct > 0 ? 'En cours' : 'En attente'}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-navy-500">
                        <span>{finalized}/{total} finalisés</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ${
                            pct === 100 ? 'bg-green-500' : 'bg-primary-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      {avgScore > 0 && (
                        <p className="text-xs text-navy-400">Score moyen: <span className="font-700 text-navy-600">{avgScore.toFixed(2)}</span></p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer note */}
          <div className="text-center py-4">
            <p className="text-xs text-navy-400">
              Vue publique en lecture seule · Mise à jour automatique en temps réel ·{' '}
              <Link href="/casse-judge-scoring" className="text-primary-500 hover:underline">Saisie des scores →</Link>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
