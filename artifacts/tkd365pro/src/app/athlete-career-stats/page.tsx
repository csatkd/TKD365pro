'use client';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Trophy, Medal, TrendingUp, Users, Filter, ChevronDown, BarChart2, Target, Award, Shield, Search, CheckCircle, XCircle, Minus, Star, Hash, Activity,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  category: string;
}

interface MatchScore {
  id: string;
  athlete_red_id: string | null;
  athlete_blue_id: string | null;
  athlete_red_name: string;
  athlete_blue_name: string;
  athlete_red_club: string | null;
  athlete_blue_club: string | null;
  score_red: number;
  score_blue: number;
  winner_side: string | null;
  created_at: string;
  match_rounds?: {
    category: string;
    event_type: string;
    stage: string;
    competitions?: { name: string; id: string } | null;
  } | null;
}

interface CompetitionEntry {
  id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string;
  location: string;
  category: string;
  result: string;
  rank_position: number | null;
  notes: string | null;
}

interface OpponentRecord {
  name: string;
  club: string;
  wins: number;
  losses: number;
  draws: number;
  total: number;
  lastFaced: string;
}

interface CategoryRanking {
  category: string;
  discipline: string;
  competitions: number;
  bestRank: number | null;
  medals: { gold: number; silver: number; bronze: number };
  winRate: number;
  totalMatches: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  try {
    return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
  } catch {
    return d;
  }
}

function getYear(d: string | null | undefined): string {
  if (!d) return '—';
  try { return new Date(d).getFullYear().toString(); } catch { return '—'; }
}

const DISCIPLINE_COLORS: Record<string, { pill: string; dot: string }> = {
  Kyorugi: { pill: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-red-500' },
  Poomsae: { pill: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  Casse:   { pill: 'bg-purple-50 text-purple-700 border-purple-200', dot: 'bg-purple-500' },
  Cassé:   { pill: 'bg-purple-50 text-purple-700 border-purple-200', dot: 'bg-purple-500' },
};

function getDisciplineStyle(d: string) {
  return DISCIPLINE_COLORS[d] ?? { pill: 'bg-navy-50 text-navy-600 border-navy-200', dot: 'bg-navy-400' };
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AthleteCareerStatsPage() {
  const { profile } = useAuth();
  const supabase = createClient();

  const [athlete, setAthlete] = useState<AthleteProfile | null>(null);
  const [matchHistory, setMatchHistory] = useState<MatchScore[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filterYear, setFilterYear] = useState<string>('all');
  const [filterDiscipline, setFilterDiscipline] = useState<string>('all');
  const [filterCompetition, setFilterCompetition] = useState<string>('all');
  const [opponentSearch, setOpponentSearch] = useState('');
  const [activeSection, setActiveSection] = useState<'overview' | 'opponents' | 'categories' | 'medals'>('overview');

  // ─── Fetch ────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      let athleteData: AthleteProfile | null = null;

      if (profile?.tkdCode) {
        const { data } = await supabase.from('athletes').select('id,name,license_no,club,belt,category').eq('license_no', profile.tkdCode).maybeSingle();
        if (data) athleteData = data;
      }
      if (!athleteData && profile?.fullName) {
        const { data } = await supabase.from('athletes').select('id,name,license_no,club,belt,category').ilike('name', `%${profile.fullName}%`).limit(1).maybeSingle();
        if (data) athleteData = data;
      }
      if (!athleteData) {
        const { data } = await supabase.from('athletes').select('id,name,license_no,club,belt,category').limit(1).maybeSingle();
        if (data) athleteData = data;
      }

      setAthlete(athleteData);

      if (athleteData) {
        const [redRes, blueRes, compRes] = await Promise.all([
          supabase
            .from('match_scores')
            .select('*, match_rounds(category, event_type, stage, competitions(name, id))')
            .eq('athlete_red_id', athleteData.id)
            .order('created_at', { ascending: false })
            .limit(200),
          supabase
            .from('match_scores')
            .select('*, match_rounds(category, event_type, stage, competitions(name, id))')
            .eq('athlete_blue_id', athleteData.id)
            .order('created_at', { ascending: false })
            .limit(200),
          supabase
            .from('athlete_competition_entries')
            .select('*')
            .eq('athlete_id', athleteData.id)
            .order('competition_date', { ascending: false }),
        ]);

        const allMatches = [
          ...(redRes.data || []),
          ...(blueRes.data || []),
        ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

        setMatchHistory(allMatches as MatchScore[]);
        setCompetitions((compRes.data as CompetitionEntry[]) || []);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [profile, supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Filter Options ───────────────────────────────────────────────────────

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    matchHistory.forEach(m => { const y = getYear(m.created_at); if (y !== '—') years.add(y); });
    competitions.forEach(c => { const y = getYear(c.competition_date); if (y !== '—') years.add(y); });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [matchHistory, competitions]);

  const availableDisciplines = useMemo(() => {
    const discs = new Set<string>();
    matchHistory.forEach(m => { if (m.match_rounds?.event_type) discs.add(m.match_rounds.event_type); });
    competitions.forEach(c => { if (c.competition_type) discs.add(c.competition_type); });
    return Array.from(discs).filter(Boolean);
  }, [matchHistory, competitions]);

  const availableCompetitions = useMemo(() => {
    const comps = new Map<string, string>();
    matchHistory.forEach(m => {
      if (m.match_rounds?.competitions?.id && m.match_rounds?.competitions?.name) {
        comps.set(m.match_rounds.competitions.id, m.match_rounds.competitions.name);
      }
    });
    competitions.forEach(c => { if (c.competition_name) comps.set(c.competition_name, c.competition_name); });
    return Array.from(comps.entries()).map(([id, name]) => ({ id, name }));
  }, [matchHistory, competitions]);

  // ─── Filtered Matches ─────────────────────────────────────────────────────

  const filteredMatches = useMemo(() => {
    return matchHistory.filter(m => {
      const yearOk = filterYear === 'all' || getYear(m.created_at) === filterYear;
      const discOk = filterDiscipline === 'all' || m.match_rounds?.event_type === filterDiscipline;
      const compOk = filterCompetition === 'all' ||
        m.match_rounds?.competitions?.id === filterCompetition ||
        m.match_rounds?.competitions?.name === filterCompetition;
      return yearOk && discOk && compOk;
    });
  }, [matchHistory, filterYear, filterDiscipline, filterCompetition]);

  const filteredCompetitions = useMemo(() => {
    return competitions.filter(c => {
      const yearOk = filterYear === 'all' || getYear(c.competition_date) === filterYear;
      const discOk = filterDiscipline === 'all' || c.competition_type === filterDiscipline;
      const compOk = filterCompetition === 'all' || c.competition_name === filterCompetition;
      return yearOk && discOk && compOk;
    });
  }, [competitions, filterYear, filterDiscipline, filterCompetition]);

  // ─── Derived Stats ────────────────────────────────────────────────────────

  const careerStats = useMemo(() => {
    const wins = filteredMatches.filter(m => {
      const isRed = m.athlete_red_id === athlete?.id;
      return (isRed && m.winner_side === 'red') || (!isRed && m.winner_side === 'blue');
    }).length;
    const losses = filteredMatches.filter(m => {
      const isRed = m.athlete_red_id === athlete?.id;
      return (isRed && m.winner_side === 'blue') || (!isRed && m.winner_side === 'red');
    }).length;
    const draws = filteredMatches.filter(m => m.winner_side === null).length;
    const total = filteredMatches.length;
    const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;

    const gold = filteredCompetitions.filter(c => c.rank_position === 1).length;
    const silver = filteredCompetitions.filter(c => c.rank_position === 2).length;
    const bronze = filteredCompetitions.filter(c => c.rank_position === 3).length;

    return { wins, losses, draws, total, winRate, gold, silver, bronze, totalMedals: gold + silver + bronze };
  }, [filteredMatches, filteredCompetitions, athlete]);

  // ─── Opponent History ─────────────────────────────────────────────────────

  const opponentRecords = useMemo((): OpponentRecord[] => {
    const map = new Map<string, OpponentRecord>();

    filteredMatches.forEach(m => {
      const isRed = m.athlete_red_id === athlete?.id;
      const oppName = isRed ? m.athlete_blue_name : m.athlete_red_name;
      const oppClub = (isRed ? m.athlete_blue_club : m.athlete_red_club) || '';
      if (!oppName) return;

      const isWin = (isRed && m.winner_side === 'red') || (!isRed && m.winner_side === 'blue');
      const isLoss = (isRed && m.winner_side === 'blue') || (!isRed && m.winner_side === 'red');

      const existing = map.get(oppName) ?? { name: oppName, club: oppClub, wins: 0, losses: 0, draws: 0, total: 0, lastFaced: m.created_at };
      existing.wins += isWin ? 1 : 0;
      existing.losses += isLoss ? 1 : 0;
      existing.draws += (!isWin && !isLoss) ? 1 : 0;
      existing.total += 1;
      if (new Date(m.created_at) > new Date(existing.lastFaced)) existing.lastFaced = m.created_at;
      map.set(oppName, existing);
    });

    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .filter(o => !opponentSearch || o.name.toLowerCase().includes(opponentSearch.toLowerCase()) || o.club.toLowerCase().includes(opponentSearch.toLowerCase()));
  }, [filteredMatches, athlete, opponentSearch]);

  // ─── Category Rankings ────────────────────────────────────────────────────

  const categoryRankings = useMemo((): CategoryRanking[] => {
    const map = new Map<string, CategoryRanking>();

    filteredMatches.forEach(m => {
      const cat = m.match_rounds?.category || 'Non défini';
      const disc = m.match_rounds?.event_type || 'Non défini';
      const key = `${disc}::${cat}`;
      const isRed = m.athlete_red_id === athlete?.id;
      const isWin = (isRed && m.winner_side === 'red') || (!isRed && m.winner_side === 'blue');

      const existing = map.get(key) ?? {
        category: cat, discipline: disc, competitions: 0,
        bestRank: null, medals: { gold: 0, silver: 0, bronze: 0 },
        winRate: 0, totalMatches: 0,
      };
      existing.totalMatches += 1;
      if (isWin) existing.winRate += 1;
      map.set(key, existing);
    });

    filteredCompetitions.forEach(c => {
      const cat = c.category || 'Non défini';
      const disc = c.competition_type || 'Non défini';
      const key = `${disc}::${cat}`;

      const existing = map.get(key) ?? {
        category: cat, discipline: disc, competitions: 0,
        bestRank: null, medals: { gold: 0, silver: 0, bronze: 0 },
        winRate: 0, totalMatches: 0,
      };
      existing.competitions += 1;
      if (c.rank_position === 1) existing.medals.gold += 1;
      if (c.rank_position === 2) existing.medals.silver += 1;
      if (c.rank_position === 3) existing.medals.bronze += 1;
      if (c.rank_position && (existing.bestRank === null || c.rank_position < existing.bestRank)) {
        existing.bestRank = c.rank_position;
      }
      map.set(key, existing);
    });

    return Array.from(map.values()).map(r => ({
      ...r,
      winRate: r.totalMatches > 0 ? Math.round((r.winRate / r.totalMatches) * 100) : 0,
    })).sort((a, b) => (b.medals.gold + b.medals.silver + b.medals.bronze) - (a.medals.gold + a.medals.silver + a.medals.bronze));
  }, [filteredMatches, filteredCompetitions, athlete]);

  // ─── Medal Timeline ───────────────────────────────────────────────────────

  const medalTimeline = useMemo(() => {
    return filteredCompetitions
      .filter(c => c.rank_position && c.rank_position <= 3)
      .sort((a, b) => new Date(b.competition_date).getTime() - new Date(a.competition_date).getTime());
  }, [filteredCompetitions]);

  // ─── Render ───────────────────────────────────────────────────────────────

  const SECTIONS = [
    { key: 'overview' as const, label: 'Vue d\'ensemble', icon: <BarChart2 size={14} /> },
    { key: 'opponents' as const, label: 'Adversaires', icon: <Users size={14} /> },
    { key: 'categories' as const, label: 'Catégories', icon: <Target size={14} /> },
    { key: 'medals' as const, label: 'Médailles', icon: <Medal size={14} /> },
  ];

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none" aria-hidden="true">
          <div className="absolute top-0 right-1/3 w-96 h-96 bg-secondary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-1/4 w-72 h-72 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-10 lg:py-12">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-16 h-16 rounded-2xl gradient-orange flex items-center justify-center shrink-0 card-shadow-md">
                <Trophy size={28} className="text-white" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-500/20 text-primary-300 text-xs font-600 border border-primary-500/30">
                    Statistiques de Carrière
                  </span>
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white leading-tight">
                  {athlete?.name || profile?.fullName || 'Tableau de Bord Athlète'}
                </h1>
                {athlete && (
                  <p className="mt-1 text-navy-300 text-sm">
                    {athlete.license_no} · {athlete.club} · Ceinture {athlete.belt}
                  </p>
                )}
              </div>
            </div>

            {/* KPI Strip */}
            <div className="flex flex-wrap gap-3">
              {[
                { label: 'Taux Victoire', value: `${careerStats.winRate}%`, sub: `${careerStats.wins}V / ${careerStats.losses}D` },
                { label: 'Matchs', value: careerStats.total, sub: `${careerStats.draws} nul(s)` },
                { label: 'Médailles', value: careerStats.totalMedals, sub: `🥇${careerStats.gold} 🥈${careerStats.silver} 🥉${careerStats.bronze}` },
                { label: 'Compétitions', value: filteredCompetitions.length, sub: `${availableDisciplines.join(' · ') || '—'}` },
              ].map((s) => (
                <div key={s.label} className="px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-center min-w-[80px]">
                  <p className="text-2xl font-800 text-white">{s.value}</p>
                  <p className="text-xs text-navy-300 mt-0.5">{s.label}</p>
                  <p className="text-xs text-navy-400 mt-0.5">{s.sub}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border-b border-navy-100 sticky top-16 z-40">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-sm font-600 text-navy-600 shrink-0">
              <Filter size={14} />
              Filtres:
            </div>

            {/* Year */}
            <div className="relative">
              <select
                value={filterYear}
                onChange={e => setFilterYear(e.target.value)}
                className="appearance-none pl-3 pr-8 py-1.5 rounded-lg border border-navy-200 text-xs font-600 text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 cursor-pointer"
                aria-label="Filtrer par année"
              >
                <option value="all">Toutes les années</option>
                {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>

            {/* Discipline */}
            <div className="relative">
              <select
                value={filterDiscipline}
                onChange={e => setFilterDiscipline(e.target.value)}
                className="appearance-none pl-3 pr-8 py-1.5 rounded-lg border border-navy-200 text-xs font-600 text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 cursor-pointer"
                aria-label="Filtrer par discipline"
              >
                <option value="all">Toutes disciplines</option>
                {availableDisciplines.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>

            {/* Competition */}
            <div className="relative">
              <select
                value={filterCompetition}
                onChange={e => setFilterCompetition(e.target.value)}
                className="appearance-none pl-3 pr-8 py-1.5 rounded-lg border border-navy-200 text-xs font-600 text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-400 cursor-pointer max-w-[200px]"
                aria-label="Filtrer par compétition"
              >
                <option value="all">Toutes compétitions</option>
                {availableCompetitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>

            {(filterYear !== 'all' || filterDiscipline !== 'all' || filterCompetition !== 'all') && (
              <button
                onClick={() => { setFilterYear('all'); setFilterDiscipline('all'); setFilterCompetition('all'); }}
                className="px-3 py-1.5 rounded-lg text-xs font-600 text-red-600 border border-red-200 bg-red-50 hover:bg-red-100 transition-colors"
              >
                Réinitialiser
              </button>
            )}

            <span className="ml-auto text-xs text-navy-400 hidden sm:block">
              {filteredMatches.length} match(s) · {filteredCompetitions.length} compétition(s)
            </span>
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="bg-white border-b border-navy-100">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16">
          <div className="flex gap-0.5 overflow-x-auto scrollbar-none" role="tablist">
            {SECTIONS.map(s => (
              <button
                key={s.key}
                role="tab"
                aria-selected={activeSection === s.key}
                onClick={() => setActiveSection(s.key)}
                className={`flex items-center gap-1.5 px-4 sm:px-5 py-3.5 text-xs sm:text-sm font-600 border-b-2 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                  activeSection === s.key
                    ? 'border-primary-500 text-primary-600' :'border-transparent text-navy-500 hover:text-navy-700 hover:border-navy-200'
                }`}
              >
                {s.icon}
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 sm:py-8">

        {/* ── OVERVIEW ── */}
        {activeSection === 'overview' && (
          <div className="space-y-6">
            {/* Win Rate Bento */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Win Rate — large card */}
              <div className="col-span-2 bg-white rounded-2xl border border-navy-100 card-shadow p-6 flex flex-col sm:flex-row sm:items-center gap-6">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-3">
                    <TrendingUp size={16} className="text-secondary-500" />
                    <span className="text-sm font-700 text-navy-700">Taux de Victoire</span>
                  </div>
                  <p className="text-5xl font-800 text-navy-900">{careerStats.winRate}<span className="text-2xl text-navy-400">%</span></p>
                  <p className="text-xs text-navy-400 mt-2">{careerStats.wins} victoires · {careerStats.losses} défaites · {careerStats.draws} nuls</p>
                </div>
                {/* Mini bar chart */}
                <div className="flex items-end gap-1.5 h-16 shrink-0">
                  {[
                    { h: careerStats.wins, color: 'bg-green-500', label: 'V' },
                    { h: careerStats.draws, color: 'bg-amber-400', label: 'N' },
                    { h: careerStats.losses, color: 'bg-red-400', label: 'D' },
                  ].map((bar) => {
                    const maxVal = Math.max(careerStats.wins, careerStats.losses, careerStats.draws, 1);
                    const heightPct = Math.round((bar.h / maxVal) * 100);
                    return (
                      <div key={bar.label} className="flex flex-col items-center gap-1">
                        <span className="text-xs font-700 text-navy-600">{bar.h}</span>
                        <div className="w-8 rounded-t-md transition-all" style={{ height: `${Math.max(heightPct * 0.4, 4)}px`, background: '' }}>
                          <div className={`w-full h-full rounded-t-md ${bar.color}`} style={{ minHeight: '4px' }} />
                        </div>
                        <span className="text-xs text-navy-400">{bar.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Medals */}
              <div className="bg-white rounded-2xl border border-amber-100 card-shadow p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Medal size={16} className="text-amber-500" />
                  <span className="text-sm font-700 text-navy-700">Médailles</span>
                </div>
                <div className="flex items-end gap-3">
                  <div className="text-center">
                    <p className="text-2xl">🥇</p>
                    <p className="text-xl font-800 text-amber-600">{careerStats.gold}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl">🥈</p>
                    <p className="text-xl font-800 text-slate-500">{careerStats.silver}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl">🥉</p>
                    <p className="text-xl font-800 text-orange-500">{careerStats.bronze}</p>
                  </div>
                  <div className="ml-auto text-right">
                    <p className="text-3xl font-800 text-navy-800">{careerStats.totalMedals}</p>
                    <p className="text-xs text-navy-400">total</p>
                  </div>
                </div>
              </div>

              {/* Matches */}
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Activity size={16} className="text-primary-500" />
                  <span className="text-sm font-700 text-navy-700">Activité</span>
                </div>
                <dl className="space-y-2.5">
                  {[
                    { label: 'Matchs disputés', value: careerStats.total, icon: <Hash size={12} className="text-blue-500" /> },
                    { label: 'Compétitions', value: filteredCompetitions.length, icon: <Trophy size={12} className="text-primary-500" /> },
                    { label: 'Adversaires uniques', value: opponentRecords.length, icon: <Users size={12} className="text-purple-500" /> },
                    { label: 'Catégories', value: categoryRankings.length, icon: <Target size={12} className="text-secondary-500" /> },
                  ].map(s => (
                    <div key={s.label} className="flex items-center justify-between">
                      <dt className="flex items-center gap-1.5 text-xs text-navy-500">{s.icon}{s.label}</dt>
                      <dd className="text-sm font-700 text-navy-800">{s.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            {/* Discipline Breakdown */}
            {availableDisciplines.length > 0 && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
                <div className="flex items-center gap-2 mb-5">
                  <Shield size={16} className="text-primary-500" />
                  <h2 className="text-base font-700 text-navy-800">Répartition par Discipline</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {availableDisciplines.map(disc => {
                    const discMatches = filteredMatches.filter(m => m.match_rounds?.event_type === disc);
                    const discComps = filteredCompetitions.filter(c => c.competition_type === disc);
                    const discWins = discMatches.filter(m => {
                      const isRed = m.athlete_red_id === athlete?.id;
                      return (isRed && m.winner_side === 'red') || (!isRed && m.winner_side === 'blue');
                    }).length;
                    const discWinRate = discMatches.length > 0 ? Math.round((discWins / discMatches.length) * 100) : 0;
                    const style = getDisciplineStyle(disc);

                    return (
                      <div key={disc} className={`p-4 rounded-xl border ${style.pill.includes('red') ? 'border-red-100 bg-red-50/40' : style.pill.includes('amber') ? 'border-amber-100 bg-amber-50/40' : 'border-purple-100 bg-purple-50/40'}`}>
                        <div className="flex items-center gap-2 mb-3">
                          <span className={`w-3 h-3 rounded-full ${style.dot}`} />
                          <span className="text-sm font-700 text-navy-800">{disc}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div>
                            <p className="text-lg font-800 text-navy-800">{discMatches.length}</p>
                            <p className="text-xs text-navy-400">matchs</p>
                          </div>
                          <div>
                            <p className="text-lg font-800 text-navy-800">{discWinRate}%</p>
                            <p className="text-xs text-navy-400">victoires</p>
                          </div>
                          <div>
                            <p className="text-lg font-800 text-navy-800">{discComps.length}</p>
                            <p className="text-xs text-navy-400">compétitions</p>
                          </div>
                        </div>
                        <div className="mt-3">
                          <div className="h-1.5 bg-white/60 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${style.dot}`}
                              style={{ width: `${discWinRate}%` }}
                              role="progressbar"
                              aria-valuenow={discWinRate}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Empty state */}
            {careerStats.total === 0 && filteredCompetitions.length === 0 && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-12 text-center">
                <BarChart2 size={40} className="text-navy-200 mx-auto mb-4" />
                <p className="text-base font-600 text-navy-600 mb-1">Aucune donnée disponible</p>
                <p className="text-sm text-navy-400">Modifiez les filtres ou participez à des compétitions pour voir vos statistiques.</p>
              </div>
            )}
          </div>
        )}

        {/* ── OPPONENTS ── */}
        {activeSection === 'opponents' && (
          <div className="space-y-5">
            {/* Search */}
            <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-4">
              <div className="flex items-center gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher un adversaire..."
                    value={opponentSearch}
                    onChange={e => setOpponentSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-400"
                  />
                </div>
                <span className="text-xs text-navy-400">{opponentRecords.length} adversaire(s)</span>
              </div>
            </div>

            {opponentRecords.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-12 text-center">
                <Users size={40} className="text-navy-200 mx-auto mb-4" />
                <p className="text-sm text-navy-400">Aucun historique d'adversaires trouvé.</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50/50">
                        <th className="text-left px-5 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Adversaire</th>
                        <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Matchs</th>
                        <th className="text-center px-4 py-3 text-xs font-700 text-green-600 uppercase tracking-wide">V</th>
                        <th className="text-center px-4 py-3 text-xs font-700 text-red-500 uppercase tracking-wide">D</th>
                        <th className="text-center px-4 py-3 text-xs font-700 text-amber-500 uppercase tracking-wide">N</th>
                        <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Bilan</th>
                        <th className="text-right px-5 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Dernier affrontement</th>
                      </tr>
                    </thead>
                    <tbody>
                      {opponentRecords.map((opp, idx) => {
                        const winRate = opp.total > 0 ? Math.round((opp.wins / opp.total) * 100) : 0;
                        const dominant = opp.wins > opp.losses;
                        const even = opp.wins === opp.losses;
                        return (
                          <tr key={`${opp.name}-${idx}`} className="border-b border-navy-50 last:border-0 hover:bg-navy-50/30 transition-colors">
                            <td className="px-5 py-3.5">
                              <p className="font-700 text-navy-800">{opp.name}</p>
                              {opp.club && <p className="text-xs text-navy-400 mt-0.5">{opp.club}</p>}
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span className="text-sm font-700 text-navy-700">{opp.total}</span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span className="text-sm font-700 text-green-600">{opp.wins}</span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span className="text-sm font-700 text-red-500">{opp.losses}</span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span className="text-sm font-700 text-amber-500">{opp.draws}</span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                {dominant ? (
                                  <CheckCircle size={14} className="text-green-500" />
                                ) : even ? (
                                  <Minus size={14} className="text-amber-500" />
                                ) : (
                                  <XCircle size={14} className="text-red-400" />
                                )}
                                <span className={`text-xs font-700 ${dominant ? 'text-green-600' : even ? 'text-amber-600' : 'text-red-500'}`}>
                                  {winRate}%
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-3.5 text-right text-xs text-navy-400">
                              {formatDate(opp.lastFaced)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── CATEGORIES ── */}
        {activeSection === 'categories' && (
          <div className="space-y-5">
            {categoryRankings.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-12 text-center">
                <Target size={40} className="text-navy-200 mx-auto mb-4" />
                <p className="text-sm text-navy-400">Aucun classement par catégorie disponible.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {categoryRankings.map((cat, idx) => {
                  const style = getDisciplineStyle(cat.discipline);
                  const totalMedals = cat.medals.gold + cat.medals.silver + cat.medals.bronze;
                  return (
                    <div key={`${cat.discipline}-${cat.category}-${idx}`} className="bg-white rounded-2xl border border-navy-100 card-shadow p-5">
                      <div className="flex items-start justify-between gap-3 mb-4">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`px-2 py-0.5 rounded-md text-xs font-600 border ${style.pill}`}>{cat.discipline}</span>
                          </div>
                          <h3 className="text-base font-700 text-navy-800">{cat.category}</h3>
                        </div>
                        {cat.bestRank && (
                          <div className="text-right shrink-0">
                            <p className="text-xs text-navy-400">Meilleur rang</p>
                            <p className="text-lg font-800 text-amber-600">#{cat.bestRank}</p>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-3 mb-4">
                        {[
                          { label: 'Compétitions', value: cat.competitions, color: 'text-primary-600' },
                          { label: 'Matchs', value: cat.totalMatches, color: 'text-navy-700' },
                          { label: 'Taux V.', value: `${cat.winRate}%`, color: cat.winRate >= 50 ? 'text-green-600' : 'text-red-500' },
                          { label: 'Médailles', value: totalMedals, color: 'text-amber-600' },
                        ].map(s => (
                          <div key={s.label} className="text-center">
                            <p className={`text-xl font-800 ${s.color}`}>{s.value}</p>
                            <p className="text-xs text-navy-400 mt-0.5">{s.label}</p>
                          </div>
                        ))}
                      </div>

                      {totalMedals > 0 && (
                        <div className="flex items-center gap-3 pt-3 border-t border-navy-50">
                          <span className="text-xs text-navy-400 font-500">Médailles:</span>
                          {cat.medals.gold > 0 && <span className="text-sm">🥇 <span className="font-700 text-amber-600">{cat.medals.gold}</span></span>}
                          {cat.medals.silver > 0 && <span className="text-sm">🥈 <span className="font-700 text-slate-500">{cat.medals.silver}</span></span>}
                          {cat.medals.bronze > 0 && <span className="text-sm">🥉 <span className="font-700 text-orange-500">{cat.medals.bronze}</span></span>}
                        </div>
                      )}

                      {/* Win rate bar */}
                      <div className="mt-3">
                        <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${cat.winRate >= 50 ? 'bg-green-500' : 'bg-red-400'}`}
                            style={{ width: `${cat.winRate}%` }}
                            role="progressbar"
                            aria-valuenow={cat.winRate}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── MEDALS ── */}
        {activeSection === 'medals' && (
          <div className="space-y-6">
            {/* Medal Summary */}
            <div className="grid grid-cols-3 gap-4">
              {[
                { emoji: '🥇', label: 'Or', count: careerStats.gold, bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700' },
                { emoji: '🥈', label: 'Argent', count: careerStats.silver, bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-600' },
                { emoji: '🥉', label: 'Bronze', count: careerStats.bronze, bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-600' },
              ].map(m => (
                <div key={m.label} className={`${m.bg} border ${m.border} rounded-2xl p-5 text-center card-shadow`}>
                  <p className="text-4xl mb-2">{m.emoji}</p>
                  <p className={`text-4xl font-800 ${m.text}`}>{m.count}</p>
                  <p className="text-sm text-navy-500 mt-1">{m.label}</p>
                </div>
              ))}
            </div>

            {/* Medal Timeline */}
            {medalTimeline.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-12 text-center">
                <Award size={40} className="text-navy-200 mx-auto mb-4" />
                <p className="text-sm text-navy-400">Aucune médaille dans la période sélectionnée.</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
                <div className="flex items-center gap-2 mb-5">
                  <Star size={16} className="text-amber-500" />
                  <h2 className="text-base font-700 text-navy-800">Palmarès ({medalTimeline.length} médaille(s))</h2>
                </div>
                <div className="space-y-3">
                  {medalTimeline.map((entry) => {
                    const medal = entry.rank_position === 1 ? { emoji: '🥇', bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700' }
                      : entry.rank_position === 2 ? { emoji: '🥈', bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-600' }
                      : { emoji: '🥉', bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-600' };
                    const style = getDisciplineStyle(entry.competition_type);

                    return (
                      <div key={entry.id} className={`flex items-center gap-4 p-4 rounded-xl border ${medal.border} ${medal.bg}`}>
                        <span className="text-2xl shrink-0">{medal.emoji}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-700 text-navy-800 truncate">{entry.competition_name}</p>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <span className={`px-2 py-0.5 rounded-md text-xs font-500 border ${style.pill}`}>{entry.competition_type}</span>
                            <span className="text-xs text-navy-400">{entry.category}</span>
                            {entry.location && <span className="text-xs text-navy-400">· {entry.location}</span>}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`text-sm font-800 ${medal.text}`}>#{entry.rank_position}</p>
                          <p className="text-xs text-navy-400 mt-0.5">{formatDate(entry.competition_date)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
