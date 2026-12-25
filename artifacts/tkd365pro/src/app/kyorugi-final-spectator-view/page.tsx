'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';

import { Trophy, RefreshCw, Filter, Eye, ChevronDown, Wifi, WifiOff, Clock, Award, Users, Swords, Medal, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { getStandardFooterText } from '@/lib/footerBranding';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string | null;
  location?: string;
}

interface FinalResult {
  id: string;
  competition_id: string;
  registration_id: string;
  category_name: string;
  athlete_name: string;
  athlete_club: string;
  athlete_gender: string;
  weight_category: string;
  age_category: string;
  belt_grade: string;
  round1_score: number | null;
  round2_score: number | null;
  round3_score: number | null;
  total_score: number;
  final_rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  ranking_points_awarded: number;
}

interface ClubSummary {
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes: number;
}

interface CategoryGroup {
  category_name: string;
  weight_category: string;
  age_category: string;
  gender: string;
  belt_grade: string;
  results: FinalResult[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const MEDAL_EMOJI: Record<string, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };
const MEDAL_RANK: Record<string, number> = { gold: 1, silver: 2, bronze: 3 };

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

const WEIGHT_CATEGORIES_M = [
  '-54 kg', '-58 kg', '-63 kg', '-68 kg', '-74 kg', '-80 kg', '-87 kg', '+87 kg',
];
const WEIGHT_CATEGORIES_F = [
  '-46 kg', '-49 kg', '-53 kg', '-57 kg', '-62 kg', '-67 kg', '-73 kg', '+73 kg',
];
const BELT_RANKS = [
  'Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge',
  'Noire 1er Dan', 'Noire 2e Dan', 'Noire 3e Dan', 'Noire 4e Dan', 'Noire 5e Dan', 'Noire 6e Dan+',
];

// ─── Live Ticker ──────────────────────────────────────────────────────────────

function LiveTicker({ results }: { results: FinalResult[] }) {
  const [idx, setIdx] = useState(0);
  const medalists = results.filter(r => r.medal !== null);

  useEffect(() => {
    if (medalists.length <= 1) return;
    const t = setInterval(() => setIdx(i => (i + 1) % medalists.length), 4500);
    return () => clearInterval(t);
  }, [medalists.length]);

  if (medalists.length === 0) return null;
  const item = medalists[idx % medalists.length];

  return (
    <div className="bg-gradient-to-r from-primary-700 to-primary-600 text-white px-4 py-2 flex items-center gap-3 overflow-hidden">
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
        <span className="text-xs font-bold uppercase tracking-widest">Résultats Live</span>
        {medalists.length > 1 && (
          <span className="text-xs opacity-60">{(idx % medalists.length) + 1}/{medalists.length}</span>
        )}
      </div>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="text-xs opacity-70 shrink-0">{item.category_name}</span>
        <span className="text-sm font-bold truncate">{item.athlete_name}</span>
        <span className="text-xs opacity-70 shrink-0">{item.athlete_club}</span>
        <span className="font-extrabold text-lg text-yellow-200 shrink-0">{item.total_score.toFixed(2)} pts</span>
        {item.medal && <span className="text-lg shrink-0">{MEDAL_EMOJI[item.medal]}</span>}
      </div>
    </div>
  );
}

// ─── Podium Display ───────────────────────────────────────────────────────────

function PodiumDisplay({ results }: { results: FinalResult[] }) {
  const gold = results.find(r => r.medal === 'gold');
  const silver = results.find(r => r.medal === 'silver');
  const bronze = results.find(r => r.medal === 'bronze');

  if (!gold && !silver && !bronze) return null;

  const PodiumCard = ({
    result,
    position,
  }: {
    result: FinalResult | undefined;
    position: 1 | 2 | 3;
  }) => {
    const heights: Record<number, string> = { 1: 'h-24', 2: 'h-16', 3: 'h-12' };
    const bgColors: Record<number, string> = {
      1: 'bg-gradient-to-b from-yellow-400 to-yellow-500',
      2: 'bg-gradient-to-b from-slate-300 to-slate-400',
      3: 'bg-gradient-to-b from-orange-400 to-orange-500',
    };
    const cardColors: Record<number, string> = {
      1: 'border-yellow-300 bg-yellow-50',
      2: 'border-slate-300 bg-slate-50',
      3: 'border-orange-300 bg-orange-50',
    };
    const medals: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

    if (!result) {
      return (
        <div className="flex flex-col items-center gap-2 flex-1">
          <div className={`w-full rounded-2xl border-2 p-3 text-center ${cardColors[position]} opacity-40`}>
            <div className="text-3xl mb-1">{medals[position]}</div>
            <p className="text-xs text-navy-400">—</p>
          </div>
          <div className={`w-full rounded-t-xl ${heights[position]} ${bgColors[position]} flex items-center justify-center opacity-40`}>
            <span className="text-white font-black text-2xl">{position}</span>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center gap-2 flex-1">
        <div className={`w-full rounded-2xl border-2 p-3 text-center shadow-lg ${cardColors[position]}`}>
          <div className="text-3xl mb-1">{medals[position]}</div>
          <p className="text-sm font-extrabold text-navy-800 leading-tight truncate">{result.athlete_name}</p>
          <p className="text-xs text-navy-500 truncate mt-0.5">{result.athlete_club}</p>
          <p className="text-xs text-navy-400 mt-0.5">{result.weight_category}</p>
          {result.belt_grade && (
            <div className="mt-1">
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${BELT_COLORS[result.belt_grade] ?? 'bg-slate-100 text-slate-600'}`}>
                {result.belt_grade}
              </span>
            </div>
          )}
          <div className="mt-2 pt-2 border-t border-current/10">
            <p className="text-xl font-black text-navy-800">{result.total_score.toFixed(2)}</p>
            <p className="text-xs text-navy-400">points</p>
          </div>
        </div>
        <div className={`w-full rounded-t-xl ${heights[position]} ${bgColors[position]} flex items-center justify-center`}>
          <span className="text-white font-black text-2xl">{position}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="flex items-end gap-3 px-2">
      <PodiumCard result={silver} position={2} />
      <PodiumCard result={gold} position={1} />
      <PodiumCard result={bronze} position={3} />
    </div>
  );
}

// ─── Category Card ────────────────────────────────────────────────────────────

function CategoryCard({
  group,
  isExpanded,
  onToggle,
}: {
  group: CategoryGroup;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const gold = group.results.find(r => r.medal === 'gold');
  const silver = group.results.find(r => r.medal === 'silver');
  const bronze = group.results.find(r => r.medal === 'bronze');
  const genderLabel = group.gender === 'F' ? 'Féminin' : 'Masculin';
  const genderColor = group.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-blue-100 text-blue-700';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center shrink-0">
            <Swords className="w-5 h-5 text-primary-600" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-navy-800 truncate">{group.category_name}</p>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${genderColor}`}>{genderLabel}</span>
              <span className="text-xs text-navy-400">{group.weight_category}</span>
              {group.belt_grade && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${BELT_COLORS[group.belt_grade] ?? 'bg-slate-100 text-slate-600'}`}>
                  {group.belt_grade}
                </span>
              )}
              <span className="text-xs text-navy-400">{group.results.length} athlète{group.results.length > 1 ? 's' : ''}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 ml-3">
          {gold && <span className="text-lg">🥇</span>}
          {silver && <span className="text-lg">🥈</span>}
          {bronze && <span className="text-lg">🥉</span>}
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-slate-100">
          {/* Podium */}
          {(gold || silver || bronze) && (
            <div className="px-5 py-4 bg-slate-50/50">
              <p className="text-xs font-semibold text-navy-400 uppercase tracking-wider mb-3">Podium</p>
              <PodiumDisplay results={group.results} />
            </div>
          )}

          {/* Full ranking table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-t border-slate-100">
                  <th className="px-4 py-2 text-left text-xs font-semibold text-navy-400 uppercase tracking-wider w-12">Rang</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-navy-400 uppercase tracking-wider">Athlète</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-navy-400 uppercase tracking-wider hidden sm:table-cell">Club</th>
                  <th className="px-4 py-2 text-right text-xs font-semibold text-navy-400 uppercase tracking-wider">R1</th>
                  <th className="px-4 py-2 text-right text-xs font-semibold text-navy-400 uppercase tracking-wider">R2</th>
                  <th className="px-4 py-2 text-right text-xs font-semibold text-navy-400 uppercase tracking-wider">R3</th>
                  <th className="px-4 py-2 text-right text-xs font-semibold text-navy-400 uppercase tracking-wider">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {group.results.map((r, i) => {
                  const rank = r.final_rank ?? i + 1;
                  const isTop3 = rank <= 3;
                  return (
                    <tr key={r.id} className={`${isTop3 ? 'bg-yellow-50/30' : 'hover:bg-slate-50'} transition-colors`}>
                      <td className="px-4 py-3">
                        {r.medal ? (
                          <span className="text-xl">{MEDAL_EMOJI[r.medal]}</span>
                        ) : (
                          <span className="text-sm font-bold text-navy-500 w-8 inline-block text-center">{rank}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-800 text-sm">{r.athlete_name}</p>
                        <p className="text-xs text-navy-400 sm:hidden">{r.athlete_club}</p>
                        {r.belt_grade && (
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium mt-0.5 inline-block ${BELT_COLORS[r.belt_grade] ?? 'bg-slate-100 text-slate-600'}`}>
                            {r.belt_grade}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-navy-600 hidden sm:table-cell">{r.athlete_club}</td>
                      <td className="px-4 py-3 text-right text-sm text-navy-600 tabular-nums">
                        {r.round1_score !== null ? r.round1_score.toFixed(2) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-sm text-navy-600 tabular-nums">
                        {r.round2_score !== null ? r.round2_score.toFixed(2) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-sm text-navy-600 tabular-nums">
                        {r.round3_score !== null ? r.round3_score.toFixed(2) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className={`font-extrabold text-sm tabular-nums ${isTop3 ? 'text-primary-700' : 'text-navy-800'}`}>
                          {r.total_score.toFixed(2)}
                        </span>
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
  );
}

// ─── Club Leaderboard Row ─────────────────────────────────────────────────────

function ClubLeaderboardRow({ club, rank }: { club: ClubSummary; rank: number }) {
  return (
    <tr className={`${rank <= 3 ? 'bg-yellow-50/30' : 'hover:bg-slate-50'} transition-colors`}>
      <td className="px-4 py-3">
        {rank === 1 ? <span className="text-xl">🥇</span> :
         rank === 2 ? <span className="text-xl">🥈</span> :
         rank === 3 ? <span className="text-xl">🥉</span> :
         <span className="text-sm font-bold text-navy-500 w-8 inline-block text-center">{rank}</span>}
      </td>
      <td className="px-4 py-3">
        <p className="font-bold text-navy-800">{club.club_name}</p>
        <p className="text-xs text-navy-400">{club.athletes} athlète{club.athletes > 1 ? 's' : ''}</p>
      </td>
      <td className="px-4 py-3 text-center">
        <span className="inline-flex items-center gap-1 text-sm font-bold text-yellow-700">
          🥇 {club.gold}
        </span>
      </td>
      <td className="px-4 py-3 text-center">
        <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-600">
          🥈 {club.silver}
        </span>
      </td>
      <td className="px-4 py-3 text-center">
        <span className="inline-flex items-center gap-1 text-sm font-bold text-orange-700">
          🥉 {club.bronze}
        </span>
      </td>
      <td className="px-4 py-3 text-center">
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-primary-50 text-primary-700 font-extrabold text-sm">
          {club.total_medals}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <span className="font-extrabold text-primary-700 tabular-nums">{club.total_points}</span>
        <span className="text-xs text-navy-400 ml-1">pts</span>
      </td>
    </tr>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function KyorugiFinalSpectatorViewPage() {
  const supabase = createClient();
  const mountedRef = useRef(true);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [results, setResults] = useState<FinalResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<'categories' | 'clubs'>('categories');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);

  // Filters
  const [filterGender, setFilterGender] = useState('');
  const [filterWeight, setFilterWeight] = useState('');
  const [filterBelt, setFilterBelt] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start, location')
        .order('date_start', { ascending: false });
      if (data && mountedRef.current) {
        setCompetitions(data);
        const active = data.find(c => c.status === 'active' || c.status === 'en_cours') ?? data[0];
        if (active) { setSelectedComp(active.id); setActiveComp(active); }
      }
    };
    fetchComps();
  }, []);

  const fetchResults = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    const { data } = await supabase
      .from('kyorugi_final_results')
      .select('*')
      .eq('competition_id', compId)
      .order('category_name')
      .order('final_rank');
    if (mountedRef.current) {
      if (data) {
        setResults(data as FinalResult[]);
        setLastUpdated(new Date());
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (selectedComp) {
      setActiveComp(competitions.find(c => c.id === selectedComp) || null);
      fetchResults(selectedComp);
    }
  }, [selectedComp]);

  // Real-time subscription
  useEffect(() => {
    if (!selectedComp) return;
    const channel = supabase
      .channel(`kyorugi-final-spectator-${selectedComp}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'kyorugi_final_results',
        filter: `competition_id=eq.${selectedComp}`,
      }, () => {
        if (mountedRef.current) fetchResults(selectedComp);
      })
      .subscribe(status => {
        if (mountedRef.current) setConnected(status === 'SUBSCRIBED');
      });
    return () => { supabase.removeChannel(channel); };
  }, [selectedComp]);

  // Compute category groups
  const categoryGroups = useMemo((): CategoryGroup[] => {
    const groups: Record<string, CategoryGroup> = {};
    for (const r of results) {
      const key = r.category_name;
      if (!groups[key]) {
        groups[key] = {
          category_name: r.category_name,
          weight_category: r.weight_category,
          age_category: r.age_category,
          gender: r.athlete_gender,
          belt_grade: r.belt_grade,
          results: [],
        };
      }
      groups[key].results.push(r);
    }
    return Object.values(groups).sort((a, b) => a.category_name.localeCompare(b.category_name));
  }, [results]);

  // Filtered category groups
  const filteredGroups = useMemo(() => {
    return categoryGroups.filter(g => {
      if (filterGender && g.gender !== filterGender) return false;
      if (filterWeight && g.weight_category !== filterWeight) return false;
      if (filterBelt && g.belt_grade !== filterBelt) return false;
      return true;
    });
  }, [categoryGroups, filterGender, filterWeight, filterBelt]);

  // Club leaderboard
  const clubLeaderboard = useMemo((): ClubSummary[] => {
    const clubs: Record<string, ClubSummary> = {};
    for (const r of results) {
      if (!clubs[r.athlete_club]) {
        clubs[r.athlete_club] = { club_name: r.athlete_club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0, athletes: 0 };
      }
      const c = clubs[r.athlete_club];
      c.athletes++;
      if (r.medal === 'gold') { c.gold++; c.total_medals++; }
      else if (r.medal === 'silver') { c.silver++; c.total_medals++; }
      else if (r.medal === 'bronze') { c.bronze++; c.total_medals++; }
      c.total_points += r.ranking_points_awarded ?? 0;
    }
    return Object.values(clubs).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || b.total_points - a.total_points);
  }, [results]);

  // KPI stats
  const stats = useMemo(() => ({
    categories: categoryGroups.length,
    athletes: results.length,
    medalists: results.filter(r => r.medal !== null).length,
    clubs: clubLeaderboard.length,
  }), [categoryGroups, results, clubLeaderboard]);

  const activeFiltersCount = [filterGender, filterWeight, filterBelt].filter(Boolean).length;

  const toggleCategory = (name: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const expandAll = () => setExpandedCategories(new Set(filteredGroups.map(g => g.category_name)));
  const collapseAll = () => setExpandedCategories(new Set());
  const clearFilters = () => { setFilterGender(''); setFilterWeight(''); setFilterBelt(''); };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header */}
      <header className="bg-gradient-to-r from-navy-900 via-navy-800 to-primary-900 text-white shadow-xl">
        <div className="max-w-6xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <Swords className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-black text-white leading-tight truncate">
                  Résultats Finaux Kyorugi
                </h1>
                <p className="text-xs text-white/60">Vue Spectateurs — Lecture Seule</p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${connected ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {connected ? 'En direct' : 'Hors ligne'}
              </div>
              <button
                onClick={() => selectedComp && fetchResults(selectedComp)}
                disabled={loading}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 text-white ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Competition selector */}
          <div className="mt-3 flex items-center gap-3 flex-wrap">
            <select
              value={selectedComp}
              onChange={e => setSelectedComp(e.target.value)}
              className="bg-white/10 border border-white/20 text-white text-sm rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-white/30 min-w-0 flex-1 max-w-xs"
            >
              <option value="" className="text-navy-800">— Sélectionner une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id} className="text-navy-800">{c.name}</option>
              ))}
            </select>
            {lastUpdated && (
              <span className="text-xs text-white/50 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Mis à jour {lastUpdated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Live Ticker */}
      <LiveTicker results={results} />

      {/* KPI Strip */}
      <div className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 grid grid-cols-4 gap-4">
          {[
            { icon: <Trophy className="w-4 h-4 text-yellow-600" />, label: 'Catégories', value: stats.categories, bg: 'bg-yellow-50' },
            { icon: <Users className="w-4 h-4 text-blue-600" />, label: 'Athlètes', value: stats.athletes, bg: 'bg-blue-50' },
            { icon: <Medal className="w-4 h-4 text-orange-600" />, label: 'Médaillés', value: stats.medalists, bg: 'bg-orange-50' },
            { icon: <Award className="w-4 h-4 text-primary-600" />, label: 'Clubs', value: stats.clubs, bg: 'bg-primary-50' },
          ].map((kpi, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                {kpi.icon}
              </div>
              <div>
                <p className="text-lg font-black text-navy-800 leading-none">{kpi.value}</p>
                <p className="text-xs text-navy-400">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Main content */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 py-6">
        {/* Tabs + Filters */}
        <div className="flex items-center justify-between gap-4 mb-5 flex-wrap">
          <div className="flex items-center gap-1 bg-white rounded-xl border border-slate-200 p-1 shadow-sm">
            {[
              { key: 'categories', label: 'Catégories', icon: <Swords className="w-4 h-4" /> },
              { key: 'clubs', label: 'Palmarès Clubs', icon: <Award className="w-4 h-4" /> },
            ].map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as 'categories' | 'clubs')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                  activeTab === tab.key
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'text-navy-500 hover:text-navy-700 hover:bg-slate-50'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'categories' && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowFilters(f => !f)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                  showFilters || activeFiltersCount > 0
                    ? 'bg-primary-50 border-primary-200 text-primary-700' :'bg-white border-slate-200 text-navy-600 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-4 h-4" />
                Filtres
                {activeFiltersCount > 0 && (
                  <span className="w-5 h-5 rounded-full bg-primary-600 text-white text-xs flex items-center justify-center font-bold">
                    {activeFiltersCount}
                  </span>
                )}
              </button>
              <button onClick={expandAll} className="px-3 py-2 rounded-lg text-sm font-semibold bg-white border border-slate-200 text-navy-600 hover:bg-slate-50 transition-colors">
                Tout ouvrir
              </button>
              <button onClick={collapseAll} className="px-3 py-2 rounded-lg text-sm font-semibold bg-white border border-slate-200 text-navy-600 hover:bg-slate-50 transition-colors">
                Tout fermer
              </button>
            </div>
          )}
        </div>

        {/* Filter Panel */}
        {showFilters && activeTab === 'categories' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-bold text-navy-700">Filtres</p>
              {activeFiltersCount > 0 && (
                <button onClick={clearFilters} className="text-xs text-primary-600 hover:text-primary-700 font-semibold flex items-center gap-1">
                  <X className="w-3 h-3" /> Effacer tout
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-navy-500 mb-1">Genre</label>
                <select
                  value={filterGender}
                  onChange={e => setFilterGender(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Tous</option>
                  <option value="M">Masculin</option>
                  <option value="F">Féminin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-500 mb-1">Catégorie de poids</label>
                <select
                  value={filterWeight}
                  onChange={e => setFilterWeight(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Toutes</option>
                  <optgroup label="Masculin">
                    {WEIGHT_CATEGORIES_M.map(w => <option key={w} value={w}>{w}</option>)}
                  </optgroup>
                  <optgroup label="Féminin">
                    {WEIGHT_CATEGORIES_F.map(w => <option key={w} value={w}>{w}</option>)}
                  </optgroup>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-500 mb-1">Ceinture</label>
                <select
                  value={filterBelt}
                  onChange={e => setFilterBelt(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Toutes</option>
                  {BELT_RANKS.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
            </div>
            {/* Active filter chips */}
            {activeFiltersCount > 0 && (
              <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-slate-100">
                {filterGender && (
                  <span className="flex items-center gap-1 px-2.5 py-1 bg-primary-50 text-primary-700 rounded-full text-xs font-semibold">
                    {filterGender === 'M' ? 'Masculin' : 'Féminin'}
                    <button onClick={() => setFilterGender('')}><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filterWeight && (
                  <span className="flex items-center gap-1 px-2.5 py-1 bg-primary-50 text-primary-700 rounded-full text-xs font-semibold">
                    {filterWeight}
                    <button onClick={() => setFilterWeight('')}><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filterBelt && (
                  <span className="flex items-center gap-1 px-2.5 py-1 bg-primary-50 text-primary-700 rounded-full text-xs font-semibold">
                    {filterBelt}
                    <button onClick={() => setFilterBelt('')}><X className="w-3 h-3" /></button>
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <div className="flex flex-col items-center gap-3">
              <RefreshCw className="w-8 h-8 text-primary-500 animate-spin" />
              <p className="text-sm text-navy-400">Chargement des résultats…</p>
            </div>
          </div>
        )}

        {/* No competition selected */}
        {!loading && !selectedComp && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
              <Trophy className="w-8 h-8 text-slate-400" />
            </div>
            <p className="text-navy-600 font-semibold">Sélectionnez une compétition</p>
            <p className="text-sm text-navy-400 mt-1">Les résultats s'afficheront ici en temps réel</p>
          </div>
        )}

        {/* No results */}
        {!loading && selectedComp && results.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
              <Swords className="w-8 h-8 text-slate-400" />
            </div>
            <p className="text-navy-600 font-semibold">Aucun résultat publié</p>
            <p className="text-sm text-navy-400 mt-1">Les résultats apparaîtront dès leur publication</p>
          </div>
        )}

        {/* Categories Tab */}
        {!loading && activeTab === 'categories' && filteredGroups.length > 0 && (
          <div className="space-y-3">
            {filteredGroups.length === 0 && activeFiltersCount > 0 && (
              <div className="text-center py-12">
                <p className="text-navy-500 font-semibold">Aucune catégorie ne correspond aux filtres</p>
                <button onClick={clearFilters} className="mt-2 text-sm text-primary-600 hover:underline">Effacer les filtres</button>
              </div>
            )}
            {filteredGroups.map(group => (
              <CategoryCard
                key={group.category_name}
                group={group}
                isExpanded={expandedCategories.has(group.category_name)}
                onToggle={() => toggleCategory(group.category_name)}
              />
            ))}
          </div>
        )}

        {/* Club Leaderboard Tab */}
        {!loading && activeTab === 'clubs' && clubLeaderboard.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-yellow-50 flex items-center justify-center">
                <Award className="w-5 h-5 text-yellow-600" />
              </div>
              <div>
                <p className="font-bold text-navy-800">Palmarès des Clubs</p>
                <p className="text-xs text-navy-400">{clubLeaderboard.length} club{clubLeaderboard.length > 1 ? 's' : ''} classé{clubLeaderboard.length > 1 ? 's' : ''}</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="px-4 py-2 text-left text-xs font-semibold text-navy-400 uppercase tracking-wider w-12">Rang</th>
                    <th className="px-4 py-2 text-left text-xs font-semibold text-navy-400 uppercase tracking-wider">Club</th>
                    <th className="px-4 py-2 text-center text-xs font-semibold text-navy-400 uppercase tracking-wider">Or</th>
                    <th className="px-4 py-2 text-center text-xs font-semibold text-navy-400 uppercase tracking-wider">Argent</th>
                    <th className="px-4 py-2 text-center text-xs font-semibold text-navy-400 uppercase tracking-wider">Bronze</th>
                    <th className="px-4 py-2 text-center text-xs font-semibold text-navy-400 uppercase tracking-wider">Total</th>
                    <th className="px-4 py-2 text-right text-xs font-semibold text-navy-400 uppercase tracking-wider">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clubLeaderboard.map((club, i) => (
                    <ClubLeaderboardRow key={club.club_name} club={club} rank={i + 1} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && activeTab === 'clubs' && clubLeaderboard.length === 0 && selectedComp && results.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
              <Award className="w-8 h-8 text-slate-400" />
            </div>
            <p className="text-navy-600 font-semibold">Aucun palmarès disponible</p>
            <p className="text-sm text-navy-400 mt-1">Le classement des clubs apparaîtra après publication des résultats</p>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 mt-auto">
        <div className="max-w-6xl mx-auto px-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-navy-400" />
            <span className="text-xs text-navy-400">Vue publique en lecture seule — Résultats Kyorugi · {getStandardFooterText()}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
            <span className="text-xs text-navy-400">{connected ? 'Temps réel actif' : 'Reconnexion…'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
