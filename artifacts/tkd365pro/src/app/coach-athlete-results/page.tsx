'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Medal, Search, Filter, RefreshCw, ChevronDown, Swords, ArrowUp, ArrowDown, Minus, Calendar, MapPin, User, BarChart2, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'results' | 'rankings' | 'history';

interface AthleteOption {
  id: string;
  name: string;
  club: string | null;
  category: string | null;
}

interface MatchResult {
  id: string;
  athleteName: string;
  athleteId: string | null;
  competitionTitle: string;
  competitionDate: string | null;
  category: string;
  eventType: string;
  opponentName: string | null;
  scoreAthlete: number | null;
  scoreOpponent: number | null;
  result: 'win' | 'loss' | 'draw' | null;
  stage: string | null;
  medal: string | null;
  rankPosition: number | null;
}

interface RankingEntry {
  id: string;
  athleteName: string;
  athleteId: string | null;
  competitionTitle: string;
  competitionDate: string | null;
  category: string;
  eventType: string;
  finalRank: number;
  medal: string | null;
  totalScore: number | null;
  rankingPointsAwarded: number;
  rankingDelta: number;
  previousRank: number | null;
  newRank: number | null;
}

interface CompetitionHistory {
  competitionId: string;
  competitionTitle: string;
  dateStart: string | null;
  location: string | null;
  discipline: string | null;
  athleteCount: number;
  medalCount: number;
  winCount: number;
  lossCount: number;
  topRank: number | null;
}

interface KPIs {
  totalMatches: number;
  wins: number;
  losses: number;
  medals: number;
  avgRank: number | null;
  competitions: number;
}

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const medalConfig: Record<string, { label: string; color: string; bg: string; icon: string }> = {
  gold:   { label: 'Or',     color: 'text-yellow-700', bg: 'bg-yellow-100', icon: '🥇' },
  silver: { label: 'Argent', color: 'text-gray-600',   bg: 'bg-gray-100',   icon: '🥈' },
  bronze: { label: 'Bronze', color: 'text-orange-700', bg: 'bg-orange-100', icon: '🥉' },
};

const eventTypeConfig: Record<string, { label: string; color: string; bg: string }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-100'    },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-100' },
  casse:   { label: 'Casse',   color: 'text-orange-700', bg: 'bg-orange-100' },
  mixte:   { label: 'Mixte',   color: 'text-blue-700',   bg: 'bg-blue-100'   },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function CoachAthleteResultsPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('results');
  const [athletes, setAthletes] = useState<AthleteOption[]>([]);
  const [competitions, setCompetitions] = useState<{ id: string; title: string }[]>([]);
  const [matchResults, setMatchResults] = useState<MatchResult[]>([]);
  const [rankings, setRankings] = useState<RankingEntry[]>([]);
  const [history, setHistory] = useState<CompetitionHistory[]>([]);
  const [kpis, setKpis] = useState<KPIs>({ totalMatches: 0, wins: 0, losses: 0, medals: 0, avgRank: null, competitions: 0 });

  const [loading, setLoading] = useState(true);
  const [athleteFilter, setAthleteFilter] = useState<string>('all');
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetch Athletes ─────────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async () => {
    const { data, error } = await supabase
      .from('coach_athlete_roster')
      .select('athlete_id, athlete:athletes(id, name, club, category)')
      .eq('is_active', true)
      .order('assigned_at', { ascending: false });
    if (error) return;
    const list: AthleteOption[] = (data || []).map((r: any) => ({
      id: r.athlete?.id ?? r.athlete_id,
      name: r.athlete?.name ?? '—',
      club: r.athlete?.club ?? null,
      category: r.athlete?.category ?? null,
    }));
    setAthletes(list);
    return list;
  }, []);

  // ─── Fetch Match Results ────────────────────────────────────────────────────

  const fetchMatchResults = useCallback(async (athleteList: AthleteOption[]) => {
    if (!athleteList.length) { setMatchResults([]); return; }
    const athleteIds = athleteList.map((a) => a.id);

    // Kyorugi results (match_scores)
    const { data: kyorugiData } = await supabase
      .from('match_scores')
      .select(`
        id, athlete_red_id, athlete_blue_id, athlete_red_name, athlete_blue_name,
        score_red, score_blue, winner_side, winner_athlete_id,
        round:match_rounds(competition_id, category, stage, event_type,
          competition:competitions(id, title:name, date_start, location))`)
      .or(`athlete_red_id.in.(${athleteIds.join(',')}),athlete_blue_id.in.(${athleteIds.join(',')})`)
      .order('created_at', { ascending: false })
      .limit(200);

    const kyorugiResults: MatchResult[] = (kyorugiData || []).map((m: any) => {
      const isRed = athleteIds.includes(m.athlete_red_id);
      const athleteId = isRed ? m.athlete_red_id : m.athlete_blue_id;
      const athleteName = isRed ? m.athlete_red_name : m.athlete_blue_name;
      const opponentName = isRed ? m.athlete_blue_name : m.athlete_red_name;
      const scoreAthlete = isRed ? m.score_red : m.score_blue;
      const scoreOpponent = isRed ? m.score_blue : m.score_red;
      let result: 'win' | 'loss' | 'draw' | null = null;
      if (m.winner_side === 'draw') result = 'draw';
      else if (m.winner_athlete_id === athleteId) result = 'win';
      else if (m.winner_side) result = 'loss';

      return {
        id: m.id,
        athleteName,
        athleteId,
        competitionTitle: m.round?.competition?.title ?? '—',
        competitionDate: m.round?.competition?.date_start ?? null,
        category: m.round?.category ?? '—',
        eventType: m.round?.event_type ?? 'kyorugi',
        opponentName,
        scoreAthlete,
        scoreOpponent,
        result,
        stage: m.round?.stage ?? null,
        medal: null,
        rankPosition: null,
      };
    });

    // Poomsae results
    const { data: poomsaeData } = await supabase
      .from('poomsae_rankings')
      .select(`
        id, athlete_id, athlete_name, rank_position, final_score,
        round:match_rounds(competition_id, category, stage,
          competition:competitions(id, title:name, date_start))`)
      .in('athlete_id', athleteIds)
      .order('created_at', { ascending: false })
      .limit(100);

    const poomsaeResults: MatchResult[] = (poomsaeData || []).map((p: any) => ({
      id: p.id,
      athleteName: p.athlete_name,
      athleteId: p.athlete_id,
      competitionTitle: p.round?.competition?.title ?? '—',
      competitionDate: p.round?.competition?.date_start ?? null,
      category: p.round?.category ?? '—',
      eventType: 'poomsae',
      opponentName: null,
      scoreAthlete: p.final_score,
      scoreOpponent: null,
      result: null,
      stage: p.round?.stage ?? null,
      medal: null,
      rankPosition: p.rank_position,
    }));

    setMatchResults([...kyorugiResults, ...poomsaeResults]);
  }, []);

  // ─── Fetch Rankings ─────────────────────────────────────────────────────────

  const fetchRankings = useCallback(async (athleteList: AthleteOption[]) => {
    if (!athleteList.length) { setRankings([]); return; }
    const athleteIds = athleteList.map((a) => a.id);

    const { data, error } = await supabase
      .from('competition_final_results')
      .select(`
        id, athlete_id, athlete_name, athlete_club, final_rank, medal,
        total_score, ranking_points_awarded, ranking_delta, previous_rank, new_rank,
        category_name, event_type, created_at,
        competition:competitions(id, title:name, date_start)`)
      .in('athlete_id', athleteIds)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) { toastError('Erreur chargement classements'); return; }

    setRankings((data || []).map((r: any) => ({
      id: r.id,
      athleteName: r.athlete_name,
      athleteId: r.athlete_id,
      competitionTitle: r.competition?.title ?? '—',
      competitionDate: r.competition?.date_start ?? null,
      category: r.category_name,
      eventType: r.event_type?.toLowerCase() ?? 'kyorugi',
      finalRank: r.final_rank,
      medal: r.medal,
      totalScore: r.total_score,
      rankingPointsAwarded: r.ranking_points_awarded ?? 0,
      rankingDelta: r.ranking_delta ?? 0,
      previousRank: r.previous_rank,
      newRank: r.new_rank,
    })));
  }, []);

  // ─── Fetch Competition History ──────────────────────────────────────────────

  const fetchHistory = useCallback(async (athleteList: AthleteOption[]) => {
    if (!athleteList.length) { setHistory([]); return; }
    const athleteIds = athleteList.map((a) => a.id);

    const { data: finalResults } = await supabase
      .from('competition_final_results')
      .select('competition_id, athlete_id, medal, final_rank, competition:competitions(id, title:name, date_start, location, discipline:comp_type)')
      .in('athlete_id', athleteIds);

    if (!finalResults) { setHistory([]); return; }

    const compMap: Record<string, CompetitionHistory> = {};
    finalResults.forEach((r: any) => {
      const cid = r.competition_id;
      if (!compMap[cid]) {
        compMap[cid] = {
          competitionId: cid,
          competitionTitle: r.competition?.title ?? '—',
          dateStart: r.competition?.date_start ?? null,
          location: r.competition?.location ?? null,
          discipline: r.competition?.discipline ?? null,
          athleteCount: 0,
          medalCount: 0,
          winCount: 0,
          lossCount: 0,
          topRank: null,
        };
      }
      compMap[cid].athleteCount += 1;
      if (r.medal) compMap[cid].medalCount += 1;
      if (r.final_rank === 1) compMap[cid].winCount += 1;
      if (r.final_rank && (!compMap[cid].topRank || r.final_rank < compMap[cid].topRank!)) {
        compMap[cid].topRank = r.final_rank;
      }
    });

    setHistory(Object.values(compMap).sort((a, b) => {
      if (!a.dateStart) return 1;
      if (!b.dateStart) return -1;
      return new Date(b.dateStart).getTime() - new Date(a.dateStart).getTime();
    }));
  }, []);

  // ─── Compute KPIs ──────────────────────────────────────────────────────────

  const computeKPIs = useCallback((results: MatchResult[], rankList: RankingEntry[], hist: CompetitionHistory[]) => {
    const wins = results.filter((r) => r.result === 'win').length;
    const losses = results.filter((r) => r.result === 'loss').length;
    const medals = rankList.filter((r) => r.medal).length;
    const ranksWithPos = rankList.filter((r) => r.finalRank > 0);
    const avgRank = ranksWithPos.length ? Math.round(ranksWithPos.reduce((s, r) => s + r.finalRank, 0) / ranksWithPos.length) : null;
    setKpis({ totalMatches: results.length, wins, losses, medals, avgRank, competitions: hist.length });
  }, []);

  // ─── Load All ──────────────────────────────────────────────────────────────

  const loadAll = useCallback(async () => {
    setLoading(true);
    const list = await fetchAthletes() ?? [];
    await Promise.all([fetchMatchResults(list), fetchRankings(list), fetchHistory(list)]);
    setLoading(false);
  }, [fetchAthletes, fetchMatchResults, fetchRankings, fetchHistory]);

  useEffect(() => {
    if (isAllowed) loadAll();
  }, [isAllowed]);

  useEffect(() => {
    computeKPIs(matchResults, rankings, history);
  }, [matchResults, rankings, history, computeKPIs]);

  // ─── Filtered Data ─────────────────────────────────────────────────────────

  const filteredResults = matchResults.filter((r) => {
    const matchAthlete = athleteFilter === 'all' || r.athleteId === athleteFilter;
    const matchEvent = eventFilter === 'all' || r.eventType.toLowerCase() === eventFilter;
    const matchSearch = !searchQuery || r.athleteName.toLowerCase().includes(searchQuery.toLowerCase()) || r.competitionTitle.toLowerCase().includes(searchQuery.toLowerCase());
    return matchAthlete && matchEvent && matchSearch;
  });

  const filteredRankings = rankings.filter((r) => {
    const matchAthlete = athleteFilter === 'all' || r.athleteId === athleteFilter;
    const matchEvent = eventFilter === 'all' || r.eventType.toLowerCase() === eventFilter;
    const matchSearch = !searchQuery || r.athleteName.toLowerCase().includes(searchQuery.toLowerCase()) || r.competitionTitle.toLowerCase().includes(searchQuery.toLowerCase());
    return matchAthlete && matchEvent && matchSearch;
  });

  const filteredHistory = history.filter((h) => {
    const matchEvent = eventFilter === 'all' || (h.discipline ?? '').toLowerCase() === eventFilter;
    const matchSearch = !searchQuery || h.competitionTitle.toLowerCase().includes(searchQuery.toLowerCase());
    return matchEvent && matchSearch;
  });

  // ─── Helpers ───────────────────────────────────────────────────────────────

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const resultBadge = (result: 'win' | 'loss' | 'draw' | null) => {
    if (result === 'win')  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-green-100 text-green-700"><CheckCircle2 size={11} />Victoire</span>;
    if (result === 'loss') return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-red-100 text-red-700"><XCircle size={11} />Défaite</span>;
    if (result === 'draw') return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-gray-100 text-gray-600"><Minus size={11} />Nul</span>;
    return <span className="text-xs text-navy-400">—</span>;
  };

  const rankDeltaBadge = (delta: number) => {
    if (delta > 0) return <span className="inline-flex items-center gap-0.5 text-xs text-green-600 font-600"><ArrowUp size={11} />+{delta}</span>;
    if (delta < 0) return <span className="inline-flex items-center gap-0.5 text-xs text-red-600 font-600"><ArrowDown size={11} />{delta}</span>;
    return <span className="inline-flex items-center gap-0.5 text-xs text-gray-400"><Minus size={11} />0</span>;
  };

  // ─── Guard ─────────────────────────────────────────────────────────────────

  if (guardLoading || authLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-navy-500 text-sm">Chargement…</p>
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="text-center">
          <AlertCircle size={48} className="text-red-400 mx-auto mb-3" />
          <p className="text-navy-700 font-600">Accès réservé aux coachs</p>
        </div>
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-700 text-navy-900 flex items-center gap-2">
              <Trophy size={24} className="text-primary-600" />
              Résultats de mes Athlètes
            </h1>
            <p className="text-navy-500 text-sm mt-1">Matchs, scores, classements et historique de compétitions</p>
          </div>
          <button
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-navy-200 rounded-lg text-sm font-500 text-navy-700 hover:bg-navy-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
          {[
            { label: 'Matchs joués', value: kpis.totalMatches, icon: Swords, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Victoires', value: kpis.wins, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Défaites', value: kpis.losses, icon: XCircle, color: 'text-red-600', bg: 'bg-red-50' },
            { label: 'Médailles', value: kpis.medals, icon: Medal, color: 'text-yellow-600', bg: 'bg-yellow-50' },
            { label: 'Rang moyen', value: kpis.avgRank ?? '—', icon: BarChart2, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Compétitions', value: kpis.competitions, icon: Calendar, color: 'text-orange-600', bg: 'bg-orange-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 p-4 flex flex-col gap-2">
              <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center`}>
                <kpi.icon size={16} className={kpi.color} />
              </div>
              <p className="text-2xl font-700 text-navy-900">{kpi.value}</p>
              <p className="text-xs text-navy-500">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-navy-100 p-4 mb-6 flex flex-col sm:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              type="text"
              placeholder="Rechercher athlète ou compétition…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-navy-50"
            />
          </div>

          {/* Athlete Filter */}
          <div className="relative">
            <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <select
              value={athleteFilter}
              onChange={(e) => setAthleteFilter(e.target.value)}
              className="pl-8 pr-8 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-navy-50 appearance-none cursor-pointer min-w-[180px]"
            >
              <option value="all">Tous les athlètes</option>
              {athletes.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
            <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
          </div>

          {/* Event Filter */}
          <div className="relative">
            <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="pl-8 pr-8 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-navy-50 appearance-none cursor-pointer min-w-[160px]"
            >
              <option value="all">Tous les événements</option>
              <option value="kyorugi">Kyorugi</option>
              <option value="poomsae">Poomsae</option>
              <option value="casse">Casse</option>
              <option value="mixte">Mixte</option>
            </select>
            <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-navy-100 rounded-xl p-1 mb-6 w-fit">
          {([
            { key: 'results',  label: 'Résultats Matchs', icon: Swords },
            { key: 'rankings', label: 'Classements',       icon: Trophy },
            { key: 'history',  label: 'Historique',        icon: Calendar },
          ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-500 transition-all ${
                activeTab === tab.key
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-navy-600 hover:bg-navy-50'
              }`}
            >
              <tab.icon size={15} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-navy-500 text-sm">Chargement des données…</p>
            </div>
          </div>
        )}

        {/* ── Tab: Match Results ── */}
        {!loading && activeTab === 'results' && (
          <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
              <h2 className="font-600 text-navy-800 flex items-center gap-2">
                <Swords size={16} className="text-primary-600" />
                Résultats des Matchs
                <span className="ml-1 px-2 py-0.5 bg-navy-100 text-navy-600 text-xs rounded-full">{filteredResults.length}</span>
              </h2>
            </div>
            {filteredResults.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                <Swords size={40} className="mb-3 opacity-30" />
                <p className="text-sm">Aucun résultat trouvé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 border-b border-navy-100">
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Compétition</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Catégorie</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Discipline</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Adversaire</th>
                      <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Score</th>
                      <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Résultat</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredResults.map((r) => {
                      const evCfg = eventTypeConfig[r.eventType.toLowerCase()] ?? eventTypeConfig.kyorugi;
                      return (
                        <tr key={r.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-xs font-700">
                                {r.athleteName.charAt(0).toUpperCase()}
                              </div>
                              <span className="font-500 text-navy-800">{r.athleteName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-navy-700 max-w-[180px] truncate">{r.competitionTitle}</td>
                          <td className="px-4 py-3 text-navy-600">{r.category}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-500 ${evCfg.bg} ${evCfg.color}`}>{evCfg.label}</span>
                          </td>
                          <td className="px-4 py-3 text-navy-600">{r.opponentName ?? (r.rankPosition ? `Rang #${r.rankPosition}` : '—')}</td>
                          <td className="px-4 py-3 text-center">
                            {r.scoreAthlete !== null ? (
                              <span className="font-700 text-navy-800">
                                {r.scoreAthlete}{r.scoreOpponent !== null ? ` – ${r.scoreOpponent}` : ''}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-3 text-center">{resultBadge(r.result)}</td>
                          <td className="px-4 py-3 text-navy-500 text-xs whitespace-nowrap">{formatDate(r.competitionDate)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Rankings ── */}
        {!loading && activeTab === 'rankings' && (
          <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
              <h2 className="font-600 text-navy-800 flex items-center gap-2">
                <Trophy size={16} className="text-primary-600" />
                Classements & Médailles
                <span className="ml-1 px-2 py-0.5 bg-navy-100 text-navy-600 text-xs rounded-full">{filteredRankings.length}</span>
              </h2>
            </div>
            {filteredRankings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                <Trophy size={40} className="mb-3 opacity-30" />
                <p className="text-sm">Aucun classement trouvé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 border-b border-navy-100">
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Compétition</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Catégorie</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Discipline</th>
                      <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Rang</th>
                      <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Médaille</th>
                      <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Score</th>
                      <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Points</th>
                      <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Évolution</th>
                      <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredRankings.map((r) => {
                      const evCfg = eventTypeConfig[r.eventType.toLowerCase()] ?? eventTypeConfig.kyorugi;
                      const medalCfg = r.medal ? medalConfig[r.medal] : null;
                      return (
                        <tr key={r.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-xs font-700">
                                {r.athleteName.charAt(0).toUpperCase()}
                              </div>
                              <span className="font-500 text-navy-800">{r.athleteName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-navy-700 max-w-[160px] truncate">{r.competitionTitle}</td>
                          <td className="px-4 py-3 text-navy-600">{r.category}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-500 ${evCfg.bg} ${evCfg.color}`}>{evCfg.label}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-700 ${r.finalRank <= 3 ? 'bg-yellow-100 text-yellow-700' : 'bg-navy-100 text-navy-700'}`}>
                              {r.finalRank}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {medalCfg ? (
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${medalCfg.bg} ${medalCfg.color}`}>
                                {medalCfg.icon} {medalCfg.label}
                              </span>
                            ) : <span className="text-navy-300">—</span>}
                          </td>
                          <td className="px-4 py-3 text-center font-600 text-navy-800">
                            {r.totalScore !== null ? r.totalScore : '—'}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="font-600 text-primary-700">+{r.rankingPointsAwarded}</span>
                          </td>
                          <td className="px-4 py-3 text-center">{rankDeltaBadge(r.rankingDelta)}</td>
                          <td className="px-4 py-3 text-navy-500 text-xs whitespace-nowrap">{formatDate(r.competitionDate)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Competition History ── */}
        {!loading && activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-600 text-navy-800 flex items-center gap-2">
                <Calendar size={16} className="text-primary-600" />
                Historique des Compétitions
                <span className="ml-1 px-2 py-0.5 bg-navy-100 text-navy-600 text-xs rounded-full">{filteredHistory.length}</span>
              </h2>
            </div>
            {filteredHistory.length === 0 ? (
              <div className="bg-white rounded-xl border border-navy-100 flex flex-col items-center justify-center py-16 text-navy-400">
                <Calendar size={40} className="mb-3 opacity-30" />
                <p className="text-sm">Aucune compétition trouvée</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredHistory.map((h) => {
                  const evCfg = h.discipline ? (eventTypeConfig[h.discipline.toLowerCase()] ?? null) : null;
                  return (
                    <div key={h.competitionId} className="bg-white rounded-xl border border-navy-100 p-5 hover:border-primary-200 hover:shadow-sm transition-all">
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex-1 min-w-0">
                          <h3 className="font-600 text-navy-800 text-sm leading-tight truncate">{h.competitionTitle}</h3>
                          <div className="flex items-center gap-3 mt-1">
                            {h.dateStart && (
                              <span className="flex items-center gap-1 text-xs text-navy-500">
                                <Calendar size={11} />{formatDate(h.dateStart)}
                              </span>
                            )}
                            {h.location && (
                              <span className="flex items-center gap-1 text-xs text-navy-500">
                                <MapPin size={11} />{h.location}
                              </span>
                            )}
                          </div>
                        </div>
                        {evCfg && (
                          <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-500 ${evCfg.bg} ${evCfg.color}`}>{evCfg.label}</span>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-2 pt-3 border-t border-navy-50">
                        <div className="text-center">
                          <p className="text-lg font-700 text-navy-900">{h.athleteCount}</p>
                          <p className="text-xs text-navy-400">Athlètes</p>
                        </div>
                        <div className="text-center">
                          <p className="text-lg font-700 text-green-700">{h.winCount}</p>
                          <p className="text-xs text-navy-400">1ers</p>
                        </div>
                        <div className="text-center">
                          <p className="text-lg font-700 text-yellow-700">{h.medalCount}</p>
                          <p className="text-xs text-navy-400">Médailles</p>
                        </div>
                        <div className="text-center">
                          <p className="text-lg font-700 text-primary-700">{h.topRank ?? '—'}</p>
                          <p className="text-xs text-navy-400">Meilleur rang</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      </main>
    </div>
  );
}
