'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Star, Award, RefreshCw, TrendingUp, BarChart2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import AthleteDetailModal from './components/AthleteDetailModal';
import ExportShareButtons from '@/components/ExportShareButtons';
import ClubLogo from '@/components/ClubLogo';
import { findClubLogoByName, useClubLogoDirectory, useClubLogoDisplay } from '@/hooks/useClubLogoDisplay';

import { useBatchedRealtimeSync, getCachedTable, setCachedTable } from '@/hooks/useRealtimeSync';


interface LeaderboardEntry {
  id: string;
  competition_id: string;
  entity_type: string;
  entity_id?: string | null;
  entity_name: string;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_points: number;
  participants_count: number;
  rank_position: number;
  category_name: string;
  is_published: boolean;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
}

interface MatchResult {
  id: string;
  red_name: string;
  red_club: string;
  blue_name: string;
  blue_club: string;
  red_score: number;
  blue_score: number;
  winner_side: string;
  win_method: string;
  round_name: string;
  tatami: number;
  match_status: string;
  created_at: string;
}

const medalColors = {
  1: { bg: 'bg-yellow-50', border: 'border-yellow-200', text: 'text-yellow-700', icon: '🥇' },
  2: { bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-600', icon: '🥈' },
  3: { bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-700', icon: '🥉' },
};

const LB_CACHE_KEY = 'rankings_leaderboards';
const MATCHES_CACHE_KEY = 'rankings_matches';

export default function RankingsLeaderboardsPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();
  const showClubLogos = useClubLogoDisplay('rankings');
  const clubLogos = useClubLogoDirectory();

  const [leaderboards, setLeaderboards] = useState<LeaderboardEntry[]>(
    () => getCachedTable<LeaderboardEntry>(LB_CACHE_KEY) ?? []
  );
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [recentResults, setRecentResults] = useState<MatchResult[]>(
    () => getCachedTable<MatchResult>(MATCHES_CACHE_KEY) ?? []
  );
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'leaderboards' | 'results'>('leaderboards');
  const [selectedAthlete, setSelectedAthlete] = useState<{ name: string; club?: string } | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [lbRes, matchRes] = await Promise.all([
      (() => {
        const q = supabase.from('event_leaderboards').select('*').order('rank_position');
        if (selectedComp) q.eq('competition_id', selectedComp);
        return q;
      })(),
      supabase.from('kyorugi_matches').select('*').eq('match_status', 'completed').order('created_at', { ascending: false }).limit(50),
    ]);
    if (lbRes.data) {
      const typed = lbRes.data as LeaderboardEntry[];
      setLeaderboards(typed);
      setCachedTable<LeaderboardEntry>(LB_CACHE_KEY, typed);
    }
    if (matchRes.data) {
      const typed = matchRes.data as MatchResult[];
      setRecentResults(typed);
      setCachedTable<MatchResult>(MATCHES_CACHE_KEY, typed);
    }
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, comp_type, date_start').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Batched realtime: leaderboard + match results update together in one flush
  // Debounce 500 ms so a burst of match completions triggers a single re-fetch
  useBatchedRealtimeSync(
    ['event_leaderboards', 'kyorugi_matches'],
    (batch) => {
      // Optimistic in-place update for match results (INSERT/UPDATE)
      if (batch.kyorugi_matches) {
        batch.kyorugi_matches.forEach((p: unknown) => {
          const payload = p as { eventType: string; new: MatchResult };
          if (payload.eventType === 'INSERT' && payload.new?.match_status === 'completed') {
            setRecentResults(prev => {
              const next = [payload.new, ...prev].slice(0, 50);
              setCachedTable<MatchResult>(MATCHES_CACHE_KEY, next);
              return next;
            });
          } else if (payload.eventType === 'UPDATE') {
            setRecentResults(prev => {
              const next = prev.map(m => m.id === payload.new.id ? { ...m, ...payload.new } : m);
              setCachedTable<MatchResult>(MATCHES_CACHE_KEY, next);
              return next;
            });
          }
        });
      }
      // Leaderboard changes require a full re-fetch (rank positions may shift)
      if (batch.event_leaderboards) {
        fetchData();
      }
    },
    500
  );

  const filteredLB = leaderboards.filter(l => entityFilter === 'all' || l.entity_type === entityFilter);

  const athleteRankings = recentResults.reduce((acc, match) => {
    const winner = match.winner_side === 'red' ? match.red_name : match.winner_side === 'blue' ? match.blue_name : null;
    const winnerClub = match.winner_side === 'red' ? match.red_club : match.blue_club;
    if (winner) {
      if (!acc[winner]) acc[winner] = { name: winner, club: winnerClub, wins: 0, losses: 0 };
      acc[winner].wins++;
    }
    const loser = match.winner_side === 'red' ? match.blue_name : match.winner_side === 'blue' ? match.red_name : null;
    if (loser) {
      if (!acc[loser]) acc[loser] = { name: loser, club: match.winner_side === 'red' ? match.blue_club : match.red_club, wins: 0, losses: 0 };
      acc[loser].losses++;
    }
    return acc;
  }, {} as Record<string, { name: string; club: string; wins: number; losses: number }>);

  const topAthletes = Object.values(athleteRankings).sort((a, b) => b.wins - a.wins).slice(0, 20);

  const clubRankings = recentResults.reduce((acc, match) => {
    const winnerClub = match.winner_side === 'red' ? match.red_club : match.winner_side === 'blue' ? match.blue_club : null;
    if (winnerClub) {
      if (!acc[winnerClub]) acc[winnerClub] = { club: winnerClub, wins: 0 };
      acc[winnerClub].wins++;
    }
    return acc;
  }, {} as Record<string, { club: string; wins: number }>);

  const topClubs = Object.values(clubRankings).sort((a, b) => b.wins - a.wins).slice(0, 10);

  // ─── Export data ─────────────────────────────────────────────────────────────
  const leaderboardExportRows = filteredLB.map(e => ({
    rang: e.rank_position,
    nom: e.entity_name,
    type: e.entity_type,
    categorie: e.category_name || '—',
    or: e.gold_medals,
    argent: e.silver_medals,
    bronze: e.bronze_medals,
    points: e.total_points,
    participants: e.participants_count,
  }));

  const leaderboardColumns = [
    { header: 'Rang', key: 'rang', width: 14 },
    { header: 'Nom', key: 'nom', width: 36 },
    { header: 'Type', key: 'type', width: 20 },
    { header: 'Catégorie', key: 'categorie', width: 28 },
    { header: '🥇 Or', key: 'or', width: 14 },
    { header: '🥈 Argent', key: 'argent', width: 18 },
    { header: '🥉 Bronze', key: 'bronze', width: 18 },
    { header: 'Points', key: 'points', width: 16 },
    { header: 'Participants', key: 'participants', width: 20 },
  ];

  const athleteRankingExportRows = topAthletes.map((a, idx) => ({
    rang: idx + 1,
    athlete: a.name,
    club: a.club || '—',
    victoires: a.wins,
    defaites: a.losses,
  }));

  const athleteRankingColumns = [
    { header: 'Rang', key: 'rang', width: 14 },
    { header: 'Athlète', key: 'athlete', width: 40 },
    { header: 'Club', key: 'club', width: 36 },
    { header: 'Victoires', key: 'victoires', width: 20 },
    { header: 'Défaites', key: 'defaites', width: 20 },
  ];

  const recentResultsExportRows = recentResults.slice(0, 50).map(m => ({
    tatami: `T${m.tatami}`,
    round: m.round_name,
    rouge: m.red_name,
    club_rouge: m.red_club,
    score: `${m.red_score}—${m.blue_score}`,
    bleu: m.blue_name,
    club_bleu: m.blue_club,
    vainqueur: m.winner_side === 'red' ? m.red_name : m.winner_side === 'blue' ? m.blue_name : '—',
    methode: m.win_method,
  }));

  const recentResultsColumns = [
    { header: 'Tatami', key: 'tatami', width: 16 },
    { header: 'Round', key: 'round', width: 24 },
    { header: 'Athlète Rouge', key: 'rouge', width: 30 },
    { header: 'Club Rouge', key: 'club_rouge', width: 26 },
    { header: 'Score', key: 'score', width: 16 },
    { header: 'Athlète Bleu', key: 'bleu', width: 30 },
    { header: 'Club Bleu', key: 'club_bleu', width: 26 },
    { header: 'Vainqueur', key: 'vainqueur', width: 30 },
    { header: 'Méthode', key: 'methode', width: 22 },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Schema markup */}
      <script
        type="application/ld+json"
        id="rankings-schema"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: 'Classements et Leaderboards Taekwondo',
            description: 'Classements en direct des athlètes et clubs de taekwondo par catégorie et niveau',
            url: `${import.meta.env.VITE_SITE_URL || window.location.origin}/rankings-leaderboards`,
            publisher: {
              '@type': 'Organization',
              name: 'Fédération Nationale de Taekwondo',
              logo: `${import.meta.env.VITE_SITE_URL || window.location.origin}/assets/images/app_logo.png`,
            },
          }),
        }}
      />
      <script
        type="application/ld+json"
        id="breadcrumb-rankings"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'Accueil',
                item: import.meta.env.VITE_SITE_URL || window.location.origin,
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Classements',
                item: `${import.meta.env.VITE_SITE_URL || window.location.origin}/rankings-leaderboards`,
              },
            ],
          }),
        }}
      />
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/3 w-96 h-96 bg-yellow-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-yellow-500/20 border border-yellow-500/30">
                  <Trophy size={20} className="text-yellow-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Classements & Palmarès</h1>
              </div>
              <p className="text-navy-300 text-sm">Classements finaux, meilleur athlète, club, équipe — résultats post-événement</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[200px]">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={fetchData} className="p-2 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20">
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* Tabs */}
        <div className="flex gap-2 bg-white rounded-2xl border border-navy-100 p-1.5 w-fit">
          {[
            { key: 'leaderboards', label: 'Classements officiels', icon: Trophy },
            { key: 'results', label: 'Résultats & Stats', icon: BarChart2 },
          ].map(tab => {
            const TabIcon = tab.icon;
            return (
              <button key={tab.key} onClick={() => setActiveTab(tab.key as typeof activeTab)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 transition-all ${activeTab === tab.key ? 'bg-primary-500 text-white shadow-sm' : 'text-navy-600 hover:bg-navy-50'}`}>
                <TabIcon size={14} />{tab.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'leaderboards' && (
          <div className="space-y-6">
            {/* Entity filter */}
            <div className="flex items-center gap-2 flex-wrap justify-between">
              <div className="flex gap-2 flex-wrap">
                {['all', 'athlete', 'club', 'team', 'ligue'].map(type => (
                  <button key={type} onClick={() => setEntityFilter(type)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-600 transition-all ${entityFilter === type ? 'bg-primary-500 text-white' : 'bg-white border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                    {type === 'all' ? 'Tous' : type === 'athlete' ? 'Athlètes' : type === 'club' ? 'Clubs' : type === 'team' ? 'Équipes' : 'Ligues'}
                  </button>
                ))}
              </div>
              <ExportShareButtons
                title="Classements Officiels — Palmarès"
                subtitle={competitions.find(c => c.id === selectedComp)?.name}
                columns={leaderboardColumns}
                rows={leaderboardExportRows}
                filename="classements-officiels"
                size="sm"
              />
            </div>

            {filteredLB.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                <Trophy size={40} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucun classement publié</p>
                <p className="text-navy-400 text-sm mt-1">Les classements seront disponibles après la compétition</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-navy-50 border-b border-navy-100">
                      <tr>
                        {['Rang', 'Nom', 'Type', 'Catégorie', '🥇', '🥈', '🥉', 'Points', 'Participants'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredLB.map(entry => {
                        const medalCfg = medalColors[entry.rank_position as keyof typeof medalColors];
                        const isAthlete = entry.entity_type === 'athlete';
                        const isClub = entry.entity_type.toLowerCase() === 'club';
                        const clubLogo = entry.entity_id
                          ? clubLogos.byId[entry.entity_id]
                          : findClubLogoByName(clubLogos, entry.entity_name);
                        return (
                          <tr
                            key={entry.id}
                            onClick={() => isAthlete && setSelectedAthlete({ name: entry.entity_name })}
                            className={`transition-colors ${entry.rank_position <= 3 ? (medalCfg?.bg || '') : ''} ${isAthlete ? 'cursor-pointer hover:bg-primary-50' : 'hover:bg-slate-50'}`}
                          >
                            <td className="px-4 py-3">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-800 text-sm ${entry.rank_position === 1 ? 'bg-yellow-100 text-yellow-700' : entry.rank_position === 2 ? 'bg-slate-100 text-slate-600' : entry.rank_position === 3 ? 'bg-orange-100 text-orange-700' : 'bg-navy-50 text-navy-600'}`}>
                                {entry.rank_position <= 3 ? (medalCfg?.icon || entry.rank_position) : entry.rank_position}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                {showClubLogos && isClub && <ClubLogo logoUrl={clubLogo} clubName={entry.entity_name} className="h-8 w-8 text-navy-400" />}
                                <span className="font-700 text-navy-800">{entry.entity_name}</span>
                                {isAthlete && <span className="text-xs text-primary-400 opacity-0 group-hover:opacity-100">→</span>}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 capitalize">{entry.entity_type}</span>
                            </td>
                            <td className="px-4 py-3 text-navy-500 text-xs">{entry.category_name || '—'}</td>
                            <td className="px-4 py-3 text-yellow-700 font-700">{entry.gold_medals}</td>
                            <td className="px-4 py-3 text-slate-600 font-700">{entry.silver_medals}</td>
                            <td className="px-4 py-3 text-orange-700 font-700">{entry.bronze_medals}</td>
                            <td className="px-4 py-3 text-primary-700 font-800">{entry.total_points}</td>
                            <td className="px-4 py-3 text-navy-500">{entry.participants_count}</td>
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

        {activeTab === 'results' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Top Athletes */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Star size={16} className="text-yellow-500" />
                  <h3 className="font-700 text-navy-800">Meilleurs Athlètes</h3>
                </div>
                <ExportShareButtons
                  title="Classement Athlètes — Victoires"
                  subtitle={competitions.find(c => c.id === selectedComp)?.name}
                  columns={athleteRankingColumns}
                  rows={athleteRankingExportRows}
                  filename="classement-athletes"
                  size="sm"
                />
              </div>
              <div className="divide-y divide-navy-50">
                {topAthletes.slice(0, 10).map((a, idx) => (
                  <div
                    key={a.name}
                    onClick={() => setSelectedAthlete({ name: a.name, club: a.club })}
                    className="px-5 py-3 flex items-center gap-3 cursor-pointer hover:bg-primary-50 transition-colors"
                  >
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-800 ${idx === 0 ? 'bg-yellow-100 text-yellow-700' : idx === 1 ? 'bg-slate-100 text-slate-600' : idx === 2 ? 'bg-orange-100 text-orange-700' : 'bg-navy-50 text-navy-500'}`}>{idx + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="font-600 text-navy-800 text-sm truncate">{a.name}</div>
                      <div className="text-xs text-navy-400 truncate">{a.club}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-green-700 font-700 text-sm">{a.wins}V</div>
                      <div className="text-red-500 text-xs">{a.losses}D</div>
                    </div>
                  </div>
                ))}
                {topAthletes.length === 0 && <div className="px-5 py-8 text-center text-navy-400 text-sm">Aucune donnée</div>}
              </div>
            </div>

            {/* Top Clubs */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center gap-2">
                <Award size={16} className="text-primary-500" />
                <h3 className="font-700 text-navy-800">Meilleurs Clubs</h3>
              </div>
              <div className="divide-y divide-navy-50">
                {topClubs.map((c, idx) => (
                  <div key={c.club} className="px-5 py-3 flex items-center gap-3">
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-800 ${idx === 0 ? 'bg-yellow-100 text-yellow-700' : idx === 1 ? 'bg-slate-100 text-slate-600' : idx === 2 ? 'bg-orange-100 text-orange-700' : 'bg-navy-50 text-navy-500'}`}>{idx + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="font-600 text-navy-800 text-sm truncate">{c.club || 'Club inconnu'}</div>
                    </div>
                    <div className="text-primary-700 font-700 text-sm">{c.wins} victoires</div>
                  </div>
                ))}
                {topClubs.length === 0 && <div className="px-5 py-8 text-center text-navy-400 text-sm">Aucune donnée</div>}
              </div>
            </div>

            {/* Recent Results */}
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp size={16} className="text-green-500" />
                  <h3 className="font-700 text-navy-800">Résultats Récents</h3>
                </div>
                <ExportShareButtons
                  title="Résultats Récents des Matchs"
                  subtitle={competitions.find(c => c.id === selectedComp)?.name}
                  columns={recentResultsColumns}
                  rows={recentResultsExportRows}
                  filename="resultats-recents"
                  size="sm"
                />
              </div>
              <div className="divide-y divide-navy-50 max-h-[500px] overflow-y-auto">
                {recentResults.slice(0, 20).map(match => (
                  <div key={match.id} className="px-4 py-3">
                    <div className="flex items-center justify-between text-xs text-navy-400 mb-1">
                      <span>T{match.tatami} · {match.round_name}</span>
                      <span>{match.win_method}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className={`flex-1 truncate font-600 ${match.winner_side === 'red' ? 'text-yellow-600' : 'text-navy-600'}`}>
                        {match.winner_side === 'red' && '🏆 '}{match.red_name}
                      </span>
                      <span className="bg-navy-50 rounded-lg px-2 py-0.5 text-xs font-700 text-navy-700 shrink-0">{match.red_score}—{match.blue_score}</span>
                      <span className={`flex-1 truncate font-600 text-right ${match.winner_side === 'blue' ? 'text-yellow-600' : 'text-navy-600'}`}>
                        {match.winner_side === 'blue' && '🏆 '}{match.blue_name}
                      </span>
                    </div>
                  </div>
                ))}
                {recentResults.length === 0 && <div className="px-5 py-8 text-center text-navy-400 text-sm">Aucun résultat</div>}
              </div>
            </div>
          </div>
        )}
      </div>

      {selectedAthlete && (
        <AthleteDetailModal
          athleteName={selectedAthlete.name}
          athleteClub={selectedAthlete.club}
          onClose={() => setSelectedAthlete(null)}
        />
      )}
    </div>
  );
}
