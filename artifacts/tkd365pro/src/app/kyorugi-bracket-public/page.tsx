'use client';
import React, { useState, useEffect, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import { Swords, Trophy, RefreshCw, Filter, CheckCircle2, Play, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string;
}

interface KyorugiCategory {
  id: string;
  name: string;
  gender: string;
  age_group: string;
  weight_min: number;
  weight_max: number;
}

interface KyorugiMatch {
  id: string;
  competition_id: string;
  category_id: string | null;
  round_name: string;
  match_number: number;
  tatami: number;
  scheduled_time: string | null;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: string | null;
  win_method: string;
  match_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

// ─── Round order ──────────────────────────────────────────────────────────────

const ROUND_ORDER = ['Poules', 'Quarts de finale', 'Demi-finales', 'Petite finale', 'Finale'];

const statusConfig = {
  scheduled:   { label: 'Planifié',  color: 'bg-blue-100 text-blue-700',    dot: 'bg-blue-500' },
  in_progress: { label: 'En cours',  color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500 animate-pulse' },
  completed:   { label: 'Terminé',   color: 'bg-green-100 text-green-700',   dot: 'bg-green-500' },
  cancelled:   { label: 'Annulé',    color: 'bg-gray-100 text-gray-500',     dot: 'bg-gray-400' },
};

// ─── Match Card (read-only) ───────────────────────────────────────────────────

function PublicMatchCard({ match }: { match: KyorugiMatch }) {
  const sc = statusConfig[match.match_status] ?? statusConfig.scheduled;
  const redWon = match.winner_side === 'red';
  const blueWon = match.winner_side === 'blue';

  return (
    <div className={`bg-white rounded-xl border overflow-hidden transition-all duration-150 ${
      match.match_status === 'in_progress' ?'border-orange-300 shadow-md shadow-orange-100 ring-1 ring-orange-200'
        : match.match_status === 'completed' ?'border-green-200' :'border-navy-200'
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-navy-50 border-b border-navy-100">
        <span className="text-xs font-700 text-navy-500">#{match.match_number} · {match.round_name}</span>
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
          <span className={`text-xs font-600 ${sc.color.split(' ')[1]}`}>{sc.label}</span>
        </div>
      </div>

      {/* Red corner */}
      <div className={`flex items-center justify-between px-3 py-2.5 border-b border-navy-50 ${redWon ? 'bg-red-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
          <div className="min-w-0">
            <p className={`font-700 text-sm truncate ${redWon ? 'text-red-700' : 'text-navy-700'}`}>
              {match.red_name || <span className="text-navy-300 italic text-xs">À déterminer</span>}
            </p>
            <p className="text-xs text-navy-400 truncate">{match.red_club}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.red_penalties > 0 && (
            <span className="text-xs text-red-400 font-600">-{match.red_penalties}G</span>
          )}
          <span className={`font-800 text-xl ${redWon ? 'text-red-600' : 'text-navy-600'}`}>
            {match.red_score}
          </span>
          {redWon && <Trophy size={13} className="text-yellow-500" />}
        </div>
      </div>

      {/* Blue corner */}
      <div className={`flex items-center justify-between px-3 py-2.5 ${blueWon ? 'bg-blue-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0" />
          <div className="min-w-0">
            <p className={`font-700 text-sm truncate ${blueWon ? 'text-blue-700' : 'text-navy-700'}`}>
              {match.blue_name || <span className="text-navy-300 italic text-xs">À déterminer</span>}
            </p>
            <p className="text-xs text-navy-400 truncate">{match.blue_club}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.blue_penalties > 0 && (
            <span className="text-xs text-blue-400 font-600">-{match.blue_penalties}G</span>
          )}
          <span className={`font-800 text-xl ${blueWon ? 'text-blue-600' : 'text-navy-600'}`}>
            {match.blue_score}
          </span>
          {blueWon && <Trophy size={13} className="text-yellow-500" />}
        </div>
      </div>

      {/* Win method */}
      {match.win_method && match.match_status === 'completed' && (
        <div className="px-3 py-1.5 bg-green-50 border-t border-green-100">
          <span className="text-xs text-green-600 font-600">{match.win_method}</span>
        </div>
      )}
    </div>
  );
}

// ─── Podium Component ─────────────────────────────────────────────────────────

function Podium({
  finaleMatch,
  petiteFinaleMatch,
}: {
  finaleMatch: KyorugiMatch;
  petiteFinaleMatch: KyorugiMatch | undefined;
}) {
  const gold = finaleMatch.winner_side === 'red' ? { name: finaleMatch.red_name, club: finaleMatch.red_club } : { name: finaleMatch.blue_name, club: finaleMatch.blue_club };
  const silver = finaleMatch.winner_side === 'red' ? { name: finaleMatch.blue_name, club: finaleMatch.blue_club } : { name: finaleMatch.red_name, club: finaleMatch.red_club };
  const bronze = petiteFinaleMatch
    ? petiteFinaleMatch.winner_side === 'red'
      ? { name: petiteFinaleMatch.red_name, club: petiteFinaleMatch.red_club }
      : { name: petiteFinaleMatch.blue_name, club: petiteFinaleMatch.blue_club }
    : null;

  return (
    <div className="bg-gradient-to-br from-yellow-50 to-amber-50 rounded-2xl border border-yellow-200 p-6">
      <div className="flex items-center gap-2 mb-5">
        <Trophy size={18} className="text-yellow-500" />
        <h3 className="font-800 text-navy-800 text-base">Podium Final</h3>
      </div>
      <div className="flex items-end justify-center gap-4">
        {/* Silver */}
        <div className="flex flex-col items-center gap-2 flex-1">
          <div className="w-14 h-14 rounded-full bg-gray-100 border-2 border-gray-300 flex items-center justify-center text-2xl">🥈</div>
          <div className="text-center">
            <p className="font-700 text-navy-800 text-sm truncate max-w-[100px]">{silver.name || '—'}</p>
            <p className="text-xs text-navy-400 truncate max-w-[100px]">{silver.club}</p>
          </div>
          <div className="w-full h-16 bg-gray-200 rounded-t-xl flex items-center justify-center">
            <span className="font-800 text-gray-500 text-xl">2</span>
          </div>
        </div>
        {/* Gold */}
        <div className="flex flex-col items-center gap-2 flex-1">
          <div className="w-16 h-16 rounded-full bg-yellow-100 border-2 border-yellow-400 flex items-center justify-center text-3xl shadow-md">🥇</div>
          <div className="text-center">
            <p className="font-700 text-navy-800 text-sm truncate max-w-[100px]">{gold.name || '—'}</p>
            <p className="text-xs text-navy-400 truncate max-w-[100px]">{gold.club}</p>
          </div>
          <div className="w-full h-24 bg-yellow-300 rounded-t-xl flex items-center justify-center">
            <span className="font-800 text-yellow-700 text-2xl">1</span>
          </div>
        </div>
        {/* Bronze */}
        {bronze ? (
          <div className="flex flex-col items-center gap-2 flex-1">
            <div className="w-14 h-14 rounded-full bg-orange-100 border-2 border-orange-300 flex items-center justify-center text-2xl">🥉</div>
            <div className="text-center">
              <p className="font-700 text-navy-800 text-sm truncate max-w-[100px]">{bronze.name || '—'}</p>
              <p className="text-xs text-navy-400 truncate max-w-[100px]">{bronze.club}</p>
            </div>
            <div className="w-full h-10 bg-orange-200 rounded-t-xl flex items-center justify-center">
              <span className="font-800 text-orange-600 text-lg">3</span>
            </div>
          </div>
        ) : (
          <div className="flex-1" />
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function KyorugiBracketPublicPage() {
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [categories, setCategories] = useState<KyorugiCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<KyorugiCategory | null>(null);
  const [matches, setMatches] = useState<KyorugiMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [roundFilter, setRoundFilter] = useState<string>('all');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start')
        .eq('comp_type', 'Kyorugi')
        .order('date_start', { ascending: false });
      if (data) {
        setCompetitions(data);
        if (data.length > 0) setSelectedComp(data[0]);
      }
    };
    fetchComps();
  }, []);

  // ── Fetch categories + matches ─────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const [catRes, matchRes] = await Promise.all([
      supabase.from('kyorugi_categories').select('*').eq('competition_id', selectedComp.id).order('weight_min'),
      supabase.from('kyorugi_matches').select('*').eq('competition_id', selectedComp.id).order('match_number'),
    ]);
    if (catRes.data) {
      setCategories(catRes.data);
      if (catRes.data.length > 0 && !selectedCategory) {
        setSelectedCategory(catRes.data[0]);
      }
    }
    if (matchRes.data) setMatches(matchRes.data);
    setLastUpdated(new Date());
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Real-time subscription ─────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;
    const ch = supabase
      .channel(`public-bracket-${selectedComp.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, fetchData]);

  // ── Derived data ───────────────────────────────────────────────────────────
  const categoryMatches = matches.filter(
    (m) => !selectedCategory || m.category_id === selectedCategory.id
  );

  const filteredMatches = roundFilter === 'all'
    ? categoryMatches
    : categoryMatches.filter((m) => m.round_name === roundFilter);

  const rounds = ROUND_ORDER.filter((r) => categoryMatches.some((m) => m.round_name === r));

  const matchesByRound = rounds.reduce<Record<string, KyorugiMatch[]>>((acc, r) => {
    acc[r] = categoryMatches.filter((m) => m.round_name === r);
    return acc;
  }, {});

  const totalMatches = categoryMatches.length;
  const completedMatches = categoryMatches.filter((m) => m.match_status === 'completed').length;
  const inProgressMatches = categoryMatches.filter((m) => m.match_status === 'in_progress').length;
  const progressPct = totalMatches > 0 ? Math.round((completedMatches / totalMatches) * 100) : 0;

  const finaleMatch = categoryMatches.find((m) => m.round_name === 'Finale' && m.match_status === 'completed');
  const petiteFinaleMatch = categoryMatches.find((m) => m.round_name === 'Petite finale' && m.match_status === 'completed');

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ── Public Nav ── */}
      <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur-sm border-b border-navy-100 shadow-sm">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <img src="/assets/images/tkd365-pro_logo-1787957938428.jpg" alt="Logo TKD365 pro" className="h-8 w-auto" />
              <span className="font-700 text-navy-700 text-sm hidden sm:block">TKD365 pro</span>
            </Link>
            <span className="text-navy-200 hidden sm:block">›</span>
            <span className="text-sm font-600 text-navy-600 hidden sm:block">Tableau Kyorugi</span>
          </div>
          <Link
            href="/sign-up-login-screen"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all"
          >
            Connexion
            <ChevronRight size={14} />
          </Link>
        </div>
      </nav>

      {/* ── Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 lg:py-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Swords size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Tableau Kyorugi — En Direct</h1>
                {inProgressMatches > 0 && (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-300 text-xs font-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
                    {inProgressMatches} en cours
                  </span>
                )}
              </div>
              <p className="text-navy-300 text-sm">
                Suivez les matchs en temps réel · Vue publique en lecture seule
                {lastUpdated && (
                  <span className="ml-2 opacity-70">· Mis à jour {lastUpdated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp?.id || ''}
                onChange={(e) => {
                  const comp = competitions.find((c) => c.id === e.target.value) || null;
                  setSelectedComp(comp);
                  setSelectedCategory(null);
                }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Sélectionner une compétition...</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
              <button
                onClick={fetchData}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all"
                title="Actualiser"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 lg:py-8">
        {!selectedComp ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
            <Swords size={48} className="text-navy-200 mx-auto mb-4" />
            <p className="text-navy-500 font-600 text-lg mb-1">Sélectionnez une compétition</p>
            <p className="text-navy-400 text-sm">Choisissez une compétition Kyorugi pour afficher le tableau</p>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Left Sidebar — Categories + Podium */}
            <div className="lg:w-64 xl:w-72 shrink-0 space-y-4">
              {/* Categories */}
              <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm overflow-hidden">
                <div className="p-4 border-b border-navy-100 flex items-center gap-2">
                  <Filter size={13} className="text-navy-400" />
                  <p className="text-sm font-700 text-navy-800">Catégories</p>
                </div>
                <div className="p-2">
                  {categories.length === 0 && !loading && (
                    <p className="text-xs text-navy-400 text-center py-4">Aucune catégorie</p>
                  )}
                  {categories.map((cat) => {
                    const catMatchCount = matches.filter((m) => m.category_id === cat.id).length;
                    const catDone = matches.filter((m) => m.category_id === cat.id && m.match_status === 'completed').length;
                    const catLive = matches.filter((m) => m.category_id === cat.id && m.match_status === 'in_progress').length;
                    return (
                      <button
                        key={cat.id}
                        onClick={() => { setSelectedCategory(cat); setRoundFilter('all'); }}
                        className={`w-full text-left px-3 py-3 rounded-xl transition-all duration-150 mb-1 ${
                          selectedCategory?.id === cat.id
                            ? 'bg-primary-50 border border-primary-200' :'hover:bg-navy-50 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <p className={`text-sm font-700 truncate ${selectedCategory?.id === cat.id ? 'text-primary-700' : 'text-navy-800'}`}>
                            {cat.name}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            {catLive > 0 && (
                              <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
                            )}
                            <span className={`px-1.5 py-0.5 rounded-full text-xs font-600 ${
                              cat.gender === 'H' ? 'bg-blue-100 text-blue-700' :
                              cat.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-purple-100 text-purple-700'
                            }`}>{cat.gender}</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-xs text-navy-400">
                          <span>{cat.weight_min}–{cat.weight_max === 999 ? '+' : cat.weight_max}kg</span>
                          {catMatchCount > 0 && (
                            <span className="font-600">{catDone}/{catMatchCount}</span>
                          )}
                        </div>
                        {catMatchCount > 0 && (
                          <div className="mt-1.5 h-1 rounded-full bg-navy-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary-500 transition-all duration-500"
                              style={{ width: `${Math.round((catDone / catMatchCount) * 100)}%` }}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Podium */}
              {finaleMatch && (
                <Podium finaleMatch={finaleMatch} petiteFinaleMatch={petiteFinaleMatch} />
              )}
            </div>

            {/* Main Content */}
            <div className="flex-1 min-w-0">
              {/* KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
                {[
                  { label: 'Total matchs', value: totalMatches, icon: Swords, color: 'bg-navy-50 text-navy-700' },
                  { label: 'Terminés', value: completedMatches, icon: CheckCircle2, color: 'bg-green-50 text-green-700' },
                  { label: 'En cours', value: inProgressMatches, icon: Play, color: 'bg-orange-50 text-orange-700' },
                ].map((kpi) => {
                  const KpiIcon = kpi.icon;
                  return (
                    <div key={kpi.label} className={`rounded-2xl p-4 ${kpi.color} border border-current/10`}>
                      <div className="flex items-center gap-2 mb-1">
                        <KpiIcon size={15} />
                        <span className="text-xs font-600">{kpi.label}</span>
                      </div>
                      <p className="text-2xl font-800">{kpi.value}</p>
                    </div>
                  );
                })}
              </div>

              {/* Progress bar */}
              {totalMatches > 0 && (
                <div className="bg-white rounded-2xl border border-navy-200 p-4 mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-700 text-navy-700">Progression de la compétition</p>
                    <span className="text-sm font-800 text-primary-600">{progressPct}%</span>
                  </div>
                  <div className="h-3 rounded-full bg-navy-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-600 transition-all duration-700"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <p className="text-xs text-navy-400 mt-1.5">{completedMatches} / {totalMatches} matchs terminés</p>
                </div>
              )}

              {/* Round filter */}
              {rounds.length > 0 && (
                <div className="flex gap-1 flex-wrap mb-5">
                  <button
                    onClick={() => setRoundFilter('all')}
                    className={`px-3 py-2 rounded-lg text-xs font-600 border transition-all ${
                      roundFilter === 'all' ? 'bg-navy-700 text-white border-navy-700' : 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'
                    }`}
                  >
                    Tous les tours
                  </button>
                  {rounds.map((r) => {
                    const liveInRound = categoryMatches.filter((m) => m.round_name === r && m.match_status === 'in_progress').length;
                    return (
                      <button
                        key={r}
                        onClick={() => setRoundFilter(r)}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-600 border transition-all ${
                          roundFilter === r ? 'bg-navy-700 text-white border-navy-700' : 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'
                        }`}
                      >
                        {liveInRound > 0 && <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />}
                        {r}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Bracket content */}
              {categoryMatches.length === 0 && !loading && (
                <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
                  <Swords size={40} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-navy-500 font-600">Aucun match pour cette catégorie</p>
                  <p className="text-navy-400 text-sm mt-1">Les matchs apparaîtront ici une fois programmés</p>
                </div>
              )}

              {/* All rounds grid */}
              {roundFilter === 'all' && rounds.length > 0 && (
                <div className="overflow-x-auto pb-4">
                  <div className="flex gap-6 min-w-max">
                    {rounds.map((round) => {
                      const roundMatches = matchesByRound[round] || [];
                      const liveCount = roundMatches.filter((m) => m.match_status === 'in_progress').length;
                      return (
                        <div key={round} className="flex flex-col gap-4" style={{ minWidth: '260px' }}>
                          <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-700 text-sm ${
                            round === 'Finale' ? 'bg-yellow-100 text-yellow-800 border border-yellow-200' :
                            round === 'Demi-finales'? 'bg-primary-100 text-primary-800 border border-primary-200' : 'bg-navy-100 text-navy-700 border border-navy-200'
                          }`}>
                            {round === 'Finale' && <Trophy size={15} className="text-yellow-600" />}
                            {round}
                            {liveCount > 0 && <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse ml-1" />}
                            <span className="ml-auto text-xs font-600 opacity-70">{roundMatches.length} match{roundMatches.length > 1 ? 's' : ''}</span>
                          </div>
                          <div className="flex flex-col gap-3">
                            {roundMatches.map((match) => (
                              <PublicMatchCard key={match.id} match={match} />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Single round filtered */}
              {roundFilter !== 'all' && (
                <div className="space-y-3">
                  {filteredMatches.map((match) => (
                    <PublicMatchCard key={match.id} match={match} />
                  ))}
                  {filteredMatches.length === 0 && (
                    <div className="bg-white rounded-2xl border border-navy-100 p-8 text-center text-sm text-navy-400">
                      Aucun match pour ce tour
                    </div>
                  )}
                </div>
              )}

              {/* Live indicator */}
              {inProgressMatches > 0 && (
                <div className="mt-6 flex items-center gap-2 p-3 rounded-xl bg-orange-50 border border-orange-200">
                  <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse shrink-0" />
                  <p className="text-sm text-orange-700 font-600">
                    {inProgressMatches} match{inProgressMatches > 1 ? 's' : ''} en cours · Les scores se mettent à jour automatiquement
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
