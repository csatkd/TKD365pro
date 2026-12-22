'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from '@/lib/next-compat/link';
import { Swords, Trophy, RefreshCw, Radio, Filter, Eye, ChevronDown, Wifi, WifiOff, Clock, CheckCircle2, Star, ChevronRight, Zap, BarChart2, Users, Target } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string | null;
  location?: string;
}

interface KyorugiReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  weight_category: string;
  age_category: string;
  gender: string;
  belt_rank?: string;
  registration_status: string;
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
  is_locked: boolean;
}

interface AthleteResult {
  reg: KyorugiReg;
  aggregates: RoundAggregate[];
  scores: JudgeScore[];
  totalScore: number;
  rank?: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROUNDS = [
  { number: 1, label: 'Round 1' },
  { number: 2, label: 'Round 2' },
  { number: 3, label: 'Round 3 / Finale' },
];

const MEDAL_EMOJI: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

const BELT_COLORS: Record<string, string> = {
  'Blanche': 'bg-slate-100 text-slate-700',
  'Jaune': 'bg-yellow-100 text-yellow-700',
  'Orange': 'bg-orange-100 text-orange-700',
  'Verte': 'bg-green-100 text-green-700',
  'Bleue': 'bg-blue-100 text-blue-700',
  'Rouge': 'bg-red-100 text-red-700',
  'Noire 1er Dan': 'bg-slate-800 text-white',
  'Noire 2e Dan': 'bg-slate-800 text-white',
  'Noire 3e Dan': 'bg-slate-800 text-white',
  'Noire 4e Dan': 'bg-slate-800 text-white',
  'Noire 5e Dan': 'bg-slate-800 text-white',
  'Noire 6e Dan+': 'bg-slate-900 text-yellow-300',
};

const GENDER_COLORS: Record<string, string> = {
  'H': 'bg-blue-100 text-blue-700',
  'F': 'bg-pink-100 text-pink-700',
  'M': 'bg-blue-100 text-blue-700',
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
        <span className="text-xs opacity-70 shrink-0">{item.reg.weight_category} · {item.reg.gender}</span>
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
        {result.reg.belt_rank && (
          <div className="mt-1">
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-600 ${BELT_COLORS[result.reg.belt_rank] ?? 'bg-slate-100 text-slate-600'}`}>
              {result.reg.belt_rank}
            </span>
          </div>
        )}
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

// ─── Athlete Score Row ────────────────────────────────────────────────────────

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
  const r1Agg = result.aggregates.find(a => a.round_number === 1);
  const r2Agg = result.aggregates.find(a => a.round_number === 2);
  const r3Agg = result.aggregates.find(a => a.round_number === 3);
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
          {result.reg.belt_rank ? (
            <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${BELT_COLORS[result.reg.belt_rank] ?? 'bg-slate-100 text-slate-600'}`}>
              {result.reg.belt_rank}
            </span>
          ) : (
            <span className="text-xs text-navy-300">—</span>
          )}
        </td>
        <td className="px-4 py-3 text-center hidden lg:table-cell">
          <span className="text-sm text-navy-600">{r1Agg ? r1Agg.round_total.toFixed(2) : '—'}</span>
        </td>
        <td className="px-4 py-3 text-center hidden lg:table-cell">
          <span className="text-sm text-navy-600">{r2Agg ? r2Agg.round_total.toFixed(2) : '—'}</span>
        </td>
        <td className="px-4 py-3 text-center hidden lg:table-cell">
          <span className="text-sm text-navy-600">{r3Agg ? r3Agg.round_total.toFixed(2) : '—'}</span>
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
                          <p className="text-xs font-600 text-blue-700">{agg.trimmed_points.toFixed(2)}</p>
                          <p className="text-xs text-navy-400">Points</p>
                        </div>
                        <div>
                          <p className="text-xs font-600 text-purple-700">{agg.trimmed_ripostes.toFixed(2)}</p>
                          <p className="text-xs text-navy-400">Ripostes</p>
                        </div>
                        <div>
                          <p className="text-xs font-600 text-red-600">-{agg.deductions_sum.toFixed(2)}</p>
                          <p className="text-xs text-navy-400">Déductions</p>
                        </div>
                      </div>
                    )}
                    {roundScores.length > 0 && (
                      <div className="space-y-1 mt-2 border-t border-navy-100 pt-2">
                        <p className="text-xs font-600 text-navy-400 mb-1">Détail juges</p>
                        {roundScores.map(s => (
                          <div key={s.judge_number} className="flex items-center justify-between text-xs">
                            <span className="text-navy-500 font-600">{s.judge_name || `Juge ${s.judge_number}`}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-blue-600 font-600">{s.score_points}pts</span>
                              <span className="text-purple-600 font-600">{s.score_ripostes}rip</span>
                              {s.deductions > 0 && <span className="text-red-500 font-600">-{s.deductions}</span>}
                              {s.is_locked && <CheckCircle2 size={10} className="text-green-500" />}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {roundScores.length === 0 && !agg && (
                      <p className="text-xs text-navy-300 text-center py-2">Pas encore de scores</p>
                    )}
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

export default function KyorugiJudgeSpectatorViewPage() {
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [registrations, setRegistrations] = useState<KyorugiReg[]>([]);
  const [allScores, setAllScores] = useState<JudgeScore[]>([]);
  const [allAggregates, setAllAggregates] = useState<RoundAggregate[]>([]);
  const [loading, setLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [lastUpdated, setLastUpdated] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Filters
  const [weightFilter, setWeightFilter] = useState('all');
  const [beltFilter, setBeltFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState('all');
  const [roundFilter, setRoundFilter] = useState<number | 'all'>('all');

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start, location')
        .eq('comp_type', 'Kyorugi')
        .order('date_start', { ascending: false });
      if (data && data.length > 0) {
        setCompetitions(data);
        setSelectedCompId(data[0].id);
      } else {
        const { data: all } = await supabase
          .from('competitions')
          .select('id, name, status, date_start, location')
          .order('date_start', { ascending: false })
          .limit(20);
        if (all) {
          setCompetitions(all);
          if (all.length > 0) setSelectedCompId(all[0].id);
        }
      }
    };
    fetchComps();
  }, []);

  // ── Fetch registrations + scores + aggregates ──────────────────────────────
  const fetchData = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);
    try {
      const [regRes, scoreRes, aggRes] = await Promise.all([
        supabase
          .from('kyorugi_registrations')
          .select('id, competition_id, athlete_name, club_name, weight_category, age_category, gender:athlete_gender, belt_rank:belt_grade, registration_status')
          .eq('competition_id', selectedCompId)
          .order('athlete_name'),
        supabase
          .from('kyorugi_judge_scores')
          .select('*')
          .eq('competition_id', selectedCompId)
          .order('round_number')
          .order('judge_number'),
        supabase
          .from('kyorugi_round_aggregates')
          .select('*')
          .eq('competition_id', selectedCompId)
          .order('round_number'),
      ]);
      if (regRes.data) setRegistrations(regRes.data);
      if (scoreRes.data) setAllScores(scoreRes.data);
      if (aggRes.data) setAllAggregates(aggRes.data);
      setLastUpdated(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } finally {
      setLoading(false);
    }
  }, [selectedCompId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Real-time subscription ─────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedCompId) return;
    const ch = supabase
      .channel(`kyorugi-judge-spectator-${selectedCompId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_judge_scores', filter: `competition_id=eq.${selectedCompId}` }, () => {
        setRealtimePulse(true);
        fetchData();
        setTimeout(() => setRealtimePulse(false), 2000);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_round_aggregates', filter: `competition_id=eq.${selectedCompId}` }, () => {
        setRealtimePulse(true);
        fetchData();
        setTimeout(() => setRealtimePulse(false), 2000);
      })
      .on('system', {}, (status: any) => setRealtimeConnected(status === 'SUBSCRIBED'))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedCompId, fetchData]);

  // ── Build athlete results ──────────────────────────────────────────────────
  const athleteResults = useMemo<AthleteResult[]>(() => {
    return registrations.map(reg => {
      const regAggs = allAggregates.filter(a => a.registration_id === reg.id);
      const regScores = allScores.filter(s => s.registration_id === reg.id);
      const totalScore = regAggs.reduce((sum, a) => sum + a.round_total, 0);
      return { reg, aggregates: regAggs, scores: regScores, totalScore };
    });
  }, [registrations, allAggregates, allScores]);

  // ── Derived filter options ─────────────────────────────────────────────────
  const weightOptions = useMemo(() => {
    const vals = [...new Set(registrations.map(r => r.weight_category).filter(Boolean))].sort();
    return vals;
  }, [registrations]);

  const beltOptions = useMemo(() => {
    const vals = [...new Set(registrations.map(r => r.belt_rank).filter(Boolean))] as string[];
    return vals;
  }, [registrations]);

  const genderOptions = useMemo(() => {
    const vals = [...new Set(registrations.map(r => r.gender).filter(Boolean))].sort();
    return vals;
  }, [registrations]);

  // ── Filtered + ranked results ──────────────────────────────────────────────
  const filteredResults = useMemo(() => {
    let res = athleteResults;
    if (weightFilter !== 'all') res = res.filter(r => r.reg.weight_category === weightFilter);
    if (beltFilter !== 'all') res = res.filter(r => r.reg.belt_rank === beltFilter);
    if (genderFilter !== 'all') res = res.filter(r => r.reg.gender === genderFilter);
    if (roundFilter !== 'all') {
      res = res.filter(r => r.aggregates.some(a => a.round_number === roundFilter));
    }
    const sorted = [...res].sort((a, b) => b.totalScore - a.totalScore);
    return sorted.map((r, i) => ({ ...r, rank: i + 1 }));
  }, [athleteResults, weightFilter, beltFilter, genderFilter, roundFilter]);

  // ── KPI stats ─────────────────────────────────────────────────────────────
  const totalAthletes = filteredResults.length;
  const scoredAthletes = filteredResults.filter(r => r.totalScore > 0).length;
  const liveAthletes = filteredResults.filter(r => r.aggregates.some(a => !a.is_finalized && a.round_total > 0)).length;
  const finalizedAthletes = filteredResults.filter(r => r.aggregates.some(a => a.is_finalized)).length;

  const podiumResults = filteredResults.filter(r => r.totalScore > 0).slice(0, 3);

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ── Live Ticker ── */}
      <LiveTicker results={filteredResults} />

      {/* ── Public Nav ── */}
      <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur-sm border-b border-slate-200 shadow-sm">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <img src="/assets/images/tkd365-pro_logo-1787957938428.jpg" alt="Logo TKD365 pro" className="h-8 w-auto" />
              <span className="font-700 text-slate-700 text-sm hidden sm:block">TKD365 pro</span>
            </Link>
            <ChevronRight size={14} className="text-slate-300 hidden sm:block shrink-0" />
            <span className="text-sm font-600 text-slate-600 hidden sm:block truncate">Vue Spectateurs — Scoring Juges Kyorugi</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {realtimePulse && (
              <span className="flex items-center gap-1 px-2 py-1 rounded-full bg-orange-100 text-orange-600 text-xs font-700">
                <Zap size={10} />
                Mise à jour
              </span>
            )}
            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-600 ${
              realtimeConnected ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
            }`}>
              {realtimeConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
              <span className="hidden sm:inline">{realtimeConnected ? 'Connecté' : 'Hors ligne'}</span>
            </div>
            <Link
              href="/kyorugi-spectator-view"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-600 hover:bg-slate-50 transition-all"
            >
              <Swords size={12} />
              Vue Matchs
            </Link>
            <Link
              href="/sign-up-login-screen"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-600 hover:bg-primary-700 transition-all"
            >
              Connexion
              <ChevronRight size={12} />
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/3 w-80 h-80 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-64 h-64 bg-orange-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 py-8 lg:py-10">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Eye size={20} className="text-primary-300" />
                </div>
                <div>
                  <h1 className="text-2xl lg:text-3xl font-800 text-white">Scoring Juges Kyorugi — Vue Spectateurs</h1>
                  <p className="text-slate-400 text-sm mt-0.5">
                    Scores juges temps réel · Points, Ripostes & Déductions · Lecture seule
                    {lastUpdated && <span className="ml-2 opacity-70">· {lastUpdated}</span>}
                  </p>
                </div>
              </div>
              {selectedComp && (
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-sm text-slate-300 font-600">{selectedComp.name}</span>
                  {selectedComp.location && <span className="text-xs text-slate-400">· {selectedComp.location}</span>}
                </div>
              )}
              {liveAthletes > 0 && (
                <div className="flex items-center gap-2 mt-3">
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-300 text-xs font-700">
                    <span className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
                    {liveAthletes} athlète{liveAthletes > 1 ? 's' : ''} en cours de notation
                  </span>
                </div>
              )}
            </div>

            {/* Competition selector + refresh */}
            <div className="flex flex-col gap-2 sm:items-end">
              <select
                value={selectedCompId}
                onChange={e => { setSelectedCompId(e.target.value); setExpandedId(null); }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30 min-w-[220px]"
              >
                <option value="">Sélectionner une compétition…</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-slate-800 bg-white">{c.name}</option>
                ))}
              </select>
              <button
                onClick={fetchData}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all self-end"
                title="Actualiser"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                <span className="hidden sm:inline">Actualiser</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── Main Content ── */}
      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-6 lg:py-8">
        {!selectedCompId ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-sm">
            <Swords size={48} className="text-slate-200 mx-auto mb-4" />
            <p className="text-slate-500 font-700 text-lg mb-1">Sélectionnez une compétition</p>
            <p className="text-slate-400 text-sm">Choisissez une compétition Kyorugi pour suivre les scores des juges en direct</p>
          </div>
        ) : (
          <>
            {/* ── KPI Strip ── */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              {[
                { label: 'Athlètes', value: totalAthletes, icon: Users, color: 'bg-slate-50 text-slate-700 border-slate-200' },
                { label: 'En notation', value: liveAthletes, icon: Radio, color: liveAthletes > 0 ? 'bg-orange-50 text-orange-700 border-orange-200' : 'bg-slate-50 text-slate-500 border-slate-200' },
                { label: 'Notés', value: scoredAthletes, icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                { label: 'Finalisés', value: finalizedAthletes, icon: Trophy, color: 'bg-primary-50 text-primary-700 border-primary-200' },
              ].map(kpi => {
                const KpiIcon = kpi.icon;
                return (
                  <div key={kpi.label} className={`rounded-2xl p-4 border ${kpi.color}`}>
                    <div className="flex items-center gap-2 mb-1">
                      <KpiIcon size={14} />
                      <span className="text-xs font-600">{kpi.label}</span>
                    </div>
                    <p className="text-2xl font-800">{kpi.value}</p>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col lg:flex-row gap-6">
              {/* ── Left Sidebar ── */}
              <div className="lg:w-64 xl:w-72 shrink-0 space-y-4">
                {/* Filters */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 flex items-center gap-2">
                    <Filter size={13} className="text-slate-400" />
                    <p className="text-sm font-700 text-slate-800">Filtres</p>
                  </div>
                  <div className="p-4 space-y-4">
                    {/* Gender */}
                    {genderOptions.length > 0 && (
                      <div>
                        <p className="text-xs font-700 text-slate-500 uppercase tracking-wide mb-2">Genre</p>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            onClick={() => setGenderFilter('all')}
                            className={`px-2.5 py-1 rounded-lg text-xs font-700 border transition-all ${genderFilter === 'all' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                          >
                            Tous
                          </button>
                          {genderOptions.map(g => (
                            <button
                              key={g}
                              onClick={() => setGenderFilter(g)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-700 border transition-all ${genderFilter === g ? 'bg-slate-800 text-white border-slate-800' : `${GENDER_COLORS[g] ?? 'bg-white text-slate-600'} border-slate-200 hover:opacity-80`}`}
                            >
                              {g === 'H' || g === 'M' ? '♂ Hommes' : g === 'F' ? '♀ Femmes' : g}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Weight category */}
                    {weightOptions.length > 0 && (
                      <div>
                        <p className="text-xs font-700 text-slate-500 uppercase tracking-wide mb-2">Catégorie de poids</p>
                        <div className="flex flex-col gap-1">
                          <button
                            onClick={() => setWeightFilter('all')}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-700 border transition-all ${weightFilter === 'all' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                          >
                            Toutes catégories
                          </button>
                          {weightOptions.map(w => (
                            <button
                              key={w}
                              onClick={() => setWeightFilter(w)}
                              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-700 border transition-all ${weightFilter === w ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                            >
                              {w}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Belt rank */}
                    {beltOptions.length > 0 && (
                      <div>
                        <p className="text-xs font-700 text-slate-500 uppercase tracking-wide mb-2">Ceinture</p>
                        <div className="flex flex-col gap-1">
                          <button
                            onClick={() => setBeltFilter('all')}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-700 border transition-all ${beltFilter === 'all' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                          >
                            Toutes ceintures
                          </button>
                          {beltOptions.map(b => (
                            <button
                              key={b}
                              onClick={() => setBeltFilter(b)}
                              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-700 border transition-all ${beltFilter === b ? 'ring-2 ring-offset-1 ring-primary-400' : 'hover:opacity-80'} ${BELT_COLORS[b] ?? 'bg-white text-slate-600 border-slate-200'}`}
                            >
                              {b}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Round filter */}
                    <div>
                      <p className="text-xs font-700 text-slate-500 uppercase tracking-wide mb-2">Round</p>
                      <div className="flex flex-col gap-1">
                        <button
                          onClick={() => setRoundFilter('all')}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-700 border transition-all ${roundFilter === 'all' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                        >
                          Tous les rounds
                        </button>
                        {ROUNDS.map(r => (
                          <button
                            key={r.number}
                            onClick={() => setRoundFilter(r.number)}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-700 border transition-all ${roundFilter === r.number ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Reset */}
                    {(weightFilter !== 'all' || beltFilter !== 'all' || genderFilter !== 'all' || roundFilter !== 'all') && (
                      <button
                        onClick={() => { setWeightFilter('all'); setBeltFilter('all'); setGenderFilter('all'); setRoundFilter('all'); }}
                        className="w-full px-3 py-2 rounded-lg text-xs font-700 border border-red-200 text-red-600 bg-red-50 hover:bg-red-100 transition-all"
                      >
                        Réinitialiser les filtres
                      </button>
                    )}
                  </div>
                </div>

                {/* Podium */}
                {podiumResults.length >= 2 && (
                  <div className="bg-gradient-to-br from-amber-50 via-yellow-50 to-orange-50 rounded-2xl border border-yellow-200 p-4">
                    <div className="flex items-center gap-2 mb-4">
                      <Star size={16} className="text-yellow-500 fill-yellow-500" />
                      <h3 className="font-800 text-slate-800 text-sm">Podium</h3>
                      {weightFilter !== 'all' && <span className="text-xs text-slate-500 font-600">· {weightFilter}</span>}
                    </div>
                    <div className="flex items-end justify-center gap-2">
                      {/* Silver */}
                      {podiumResults[1] && (
                        <div className="flex flex-col items-center gap-1.5 flex-1">
                          <span className="text-xl">🥈</span>
                          <div className="text-center">
                            <p className="font-700 text-slate-800 text-xs truncate max-w-[80px]">{podiumResults[1].reg.athlete_name}</p>
                            <p className="text-xs text-slate-400 truncate max-w-[80px]">{podiumResults[1].reg.club_name}</p>
                            <p className="text-xs font-800 text-slate-600">{podiumResults[1].totalScore.toFixed(2)}</p>
                          </div>
                          <div className="w-full h-12 bg-slate-200 rounded-t-xl flex items-center justify-center">
                            <span className="font-800 text-slate-500 text-base">2</span>
                          </div>
                        </div>
                      )}
                      {/* Gold */}
                      {podiumResults[0] && (
                        <div className="flex flex-col items-center gap-1.5 flex-1">
                          <span className="text-2xl">🥇</span>
                          <div className="text-center">
                            <p className="font-700 text-slate-800 text-xs truncate max-w-[80px]">{podiumResults[0].reg.athlete_name}</p>
                            <p className="text-xs text-slate-400 truncate max-w-[80px]">{podiumResults[0].reg.club_name}</p>
                            <p className="text-xs font-800 text-yellow-600">{podiumResults[0].totalScore.toFixed(2)}</p>
                          </div>
                          <div className="w-full h-16 bg-yellow-300 rounded-t-xl flex items-center justify-center">
                            <span className="font-800 text-yellow-700 text-lg">1</span>
                          </div>
                        </div>
                      )}
                      {/* Bronze */}
                      {podiumResults[2] && (
                        <div className="flex flex-col items-center gap-1.5 flex-1">
                          <span className="text-xl">🥉</span>
                          <div className="text-center">
                            <p className="font-700 text-slate-800 text-xs truncate max-w-[80px]">{podiumResults[2].reg.athlete_name}</p>
                            <p className="text-xs text-slate-400 truncate max-w-[80px]">{podiumResults[2].reg.club_name}</p>
                            <p className="text-xs font-800 text-orange-600">{podiumResults[2].totalScore.toFixed(2)}</p>
                          </div>
                          <div className="w-full h-8 bg-orange-200 rounded-t-xl flex items-center justify-center">
                            <span className="font-800 text-orange-600 text-sm">3</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Realtime info */}
                <div className={`rounded-2xl border p-4 ${realtimeConnected ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex items-center gap-2 mb-1">
                    {realtimeConnected ? <Wifi size={14} className="text-emerald-600" /> : <WifiOff size={14} className="text-slate-400" />}
                    <p className={`text-sm font-700 ${realtimeConnected ? 'text-emerald-800' : 'text-slate-600'}`}>
                      {realtimeConnected ? 'Temps réel actif' : 'Connexion…'}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500">
                    {realtimeConnected
                      ? 'Les scores se mettent à jour automatiquement dès qu\'un juge saisit des données.'
                      : 'Connexion au flux temps réel en cours…'}
                  </p>
                  {lastUpdated && (
                    <p className="text-xs text-slate-400 mt-1.5 flex items-center gap-1">
                      <Clock size={10} />
                      Dernière mise à jour : {lastUpdated}
                    </p>
                  )}
                </div>
              </div>

              {/* ── Main Panel ── */}
              <div className="flex-1 min-w-0">
                {/* Active filters summary */}
                {(weightFilter !== 'all' || beltFilter !== 'all' || genderFilter !== 'all' || roundFilter !== 'all') && (
                  <div className="flex flex-wrap gap-2 mb-4">
                    {genderFilter !== 'all' && (
                      <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-100 text-blue-700 text-xs font-700">
                        Genre : {genderFilter}
                        <button onClick={() => setGenderFilter('all')} className="ml-1 hover:text-blue-900">×</button>
                      </span>
                    )}
                    {weightFilter !== 'all' && (
                      <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-100 text-primary-700 text-xs font-700">
                        Poids : {weightFilter}
                        <button onClick={() => setWeightFilter('all')} className="ml-1 hover:text-primary-900">×</button>
                      </span>
                    )}
                    {beltFilter !== 'all' && (
                      <span className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-700 ${BELT_COLORS[beltFilter] ?? 'bg-slate-100 text-slate-700'}`}>
                        Ceinture : {beltFilter}
                        <button onClick={() => setBeltFilter('all')} className="ml-1 opacity-70 hover:opacity-100">×</button>
                      </span>
                    )}
                    {roundFilter !== 'all' && (
                      <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-100 text-orange-700 text-xs font-700">
                        {ROUNDS.find(r => r.number === roundFilter)?.label}
                        <button onClick={() => setRoundFilter('all')} className="ml-1 hover:text-orange-900">×</button>
                      </span>
                    )}
                    <span className="text-xs text-slate-400 self-center">{filteredResults.length} athlète{filteredResults.length > 1 ? 's' : ''}</span>
                  </div>
                )}

                {/* Rankings table */}
                {loading ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-sm">
                    <RefreshCw size={28} className="text-slate-300 mx-auto mb-3 animate-spin" />
                    <p className="text-slate-400 font-600">Chargement des scores…</p>
                  </div>
                ) : filteredResults.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-sm">
                    <Target size={40} className="text-slate-200 mx-auto mb-3" />
                    <p className="text-slate-500 font-700 text-lg mb-1">Aucun résultat</p>
                    <p className="text-slate-400 text-sm">
                      {registrations.length === 0
                        ? 'Aucun athlète inscrit pour cette compétition' :'Aucun athlète ne correspond aux filtres sélectionnés'}
                    </p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <BarChart2 size={16} className="text-primary-500" />
                        <h2 className="text-base font-700 text-slate-800">Classement en direct</h2>
                        <span className="text-xs text-slate-400 font-500">{filteredResults.length} athlète{filteredResults.length > 1 ? 's' : ''}</span>
                      </div>
                      <p className="text-xs text-slate-400 hidden sm:block">Cliquez sur une ligne pour voir le détail par juge</p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-slate-100 bg-slate-50">
                            <th className="px-4 py-3 text-left text-xs font-700 text-slate-500 w-12">#</th>
                            <th className="px-4 py-3 text-left text-xs font-700 text-slate-500">Athlète</th>
                            <th className="px-4 py-3 text-center text-xs font-700 text-slate-500 hidden sm:table-cell">Poids</th>
                            <th className="px-4 py-3 text-center text-xs font-700 text-slate-500 hidden md:table-cell">Ceinture</th>
                            <th className="px-4 py-3 text-center text-xs font-700 text-slate-500 hidden lg:table-cell">R1</th>
                            <th className="px-4 py-3 text-center text-xs font-700 text-slate-500 hidden lg:table-cell">R2</th>
                            <th className="px-4 py-3 text-center text-xs font-700 text-slate-500 hidden lg:table-cell">R3</th>
                            <th className="px-4 py-3 text-right text-xs font-700 text-slate-500">Total</th>
                            <th className="px-4 py-3 w-8" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {filteredResults.map(result => (
                            <AthleteScoreRow
                              key={result.reg.id}
                              result={result}
                              rank={result.rank ?? 0}
                              isExpanded={expandedId === result.reg.id}
                              onToggle={() => setExpandedId(expandedId === result.reg.id ? null : result.reg.id)}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Legend */}
                <div className="mt-4 flex flex-wrap items-center gap-4 p-3 rounded-xl bg-slate-100 border border-slate-200">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-blue-500" />
                    <span className="text-xs text-slate-500 font-600">Points</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-purple-500" />
                    <span className="text-xs text-slate-500 font-600">Ripostes</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-red-500" />
                    <span className="text-xs text-slate-500 font-600">Déductions</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 size={12} className="text-green-500" />
                    <span className="text-xs text-slate-500 font-600">Round finalisé</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Radio size={12} className="text-orange-500" />
                    <span className="text-xs text-slate-500 font-600">Notation en cours</span>
                  </div>
                  <div className="ml-auto flex items-center gap-1.5">
                    <Zap size={12} className="text-slate-400" />
                    <span className="text-xs text-slate-400">Mise à jour automatique via Supabase Realtime</span>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
