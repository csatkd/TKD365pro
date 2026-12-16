'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { Trophy, RefreshCw, Filter, Zap, Users, Award } from 'lucide-react';
import ClubLogo from '@/components/ClubLogo';
import { findClubLogoByName, useClubLogoDirectory, useClubLogoDisplay } from '@/hooks/useClubLogoDisplay';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  status: string;
}

interface ClubMedalEntry {
  id: string;
  competition_id: string;
  club_name: string;
  club_id: string | null;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_medals: number;
  total_points: number;
  athletes_count: number;
  rank_position: number;
  last_updated_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="w-10 h-10 rounded-full flex items-center justify-center text-xl bg-yellow-50 border-2 border-yellow-300">🥇</div>;
  if (rank === 2) return <div className="w-10 h-10 rounded-full flex items-center justify-center text-xl bg-slate-50 border-2 border-slate-300">🥈</div>;
  if (rank === 3) return <div className="w-10 h-10 rounded-full flex items-center justify-center text-xl bg-orange-50 border-2 border-orange-300">🥉</div>;
  return (
    <div className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold bg-gray-100 text-gray-600 border border-gray-200">
      {rank}
    </div>
  );
}

function MedalPill({ count, type }: { count: number; type: 'gold' | 'silver' | 'bronze' }) {
  const styles = {
    gold:   { bg: 'bg-yellow-100', text: 'text-yellow-800', border: 'border-yellow-300', icon: '🥇' },
    silver: { bg: 'bg-gray-100',   text: 'text-gray-700',   border: 'border-gray-300',   icon: '🥈' },
    bronze: { bg: 'bg-orange-100', text: 'text-orange-800', border: 'border-orange-300', icon: '🥉' },
  };
  const s = styles[type];
  return (
    <div className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-sm font-semibold ${s.bg} ${s.text} ${s.border}`}>
      <span>{s.icon}</span>
      <span>{count}</span>
    </div>
  );
}

function LiveDot({ active }: { active: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`w-2.5 h-2.5 rounded-full ${active ? 'bg-green-500 animate-pulse' : 'bg-gray-400'}`} />
      <span className={`text-xs font-semibold ${active ? 'text-green-600' : 'text-gray-500'}`}>
        {active ? 'EN DIRECT' : 'HORS LIGNE'}
      </span>
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ClubMedalLeaderboardPage() {
  const supabase = createClient();
  const showClubLogos = useClubLogoDisplay('palmares');
  const clubLogos = useClubLogoDirectory();
  const mountedRef = useRef(true);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [entries, setEntries] = useState<ClubMedalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'rank' | 'gold' | 'total'>('rank');

  // ─── Cleanup ──────────────────────────────────────────────────────────────
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, []);

  // ─── Fetch competitions ──────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, status')
        .order('date_start', { ascending: false })
        .limit(20);
      if (data && mountedRef.current) {
        setCompetitions(data as Competition[]);
        const active = data.find((c) => c.status === 'active' || c.status === 'en_cours' || c.status === 'ongoing');
        if (active) setSelectedComp(active.id);
        else if (data.length > 0) setSelectedComp(data[0].id);
      }
    };
    fetchComps();
  }, []);

  // ─── Fetch leaderboard data ───────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!mountedRef.current || !selectedComp) return;
    setLoading(true);
    try {
      // Primary: club_medal_leaderboard (auto-refreshed by trigger)
      const { data: lbData } = await supabase
        .from('club_medal_leaderboard')
        .select('*')
        .eq('competition_id', selectedComp)
        .order('rank_position');

      if (!mountedRef.current) return;

      if (lbData && lbData.length > 0) {
        setEntries(lbData as ClubMedalEntry[]);
      } else {
        // Fallback: aggregate from competition_final_results directly
        const { data: rawResults } = await supabase
          .from('competition_final_results')
          .select('athlete_club, medal, ranking_points_awarded, athlete_id')
          .eq('competition_id', selectedComp)
          .not('medal', 'is', null)
          .not('athlete_club', 'is', null);

        if (!mountedRef.current) return;

        if (rawResults && rawResults.length > 0) {
          // Aggregate by club
          const clubMap: Record<string, { gold: number; silver: number; bronze: number; points: number; athletes: Set<string> }> = {};
          for (const r of rawResults) {
            const club = r.athlete_club || 'Club Inconnu';
            if (!clubMap[club]) clubMap[club] = { gold: 0, silver: 0, bronze: 0, points: 0, athletes: new Set() };
            if (r.medal === 'gold') clubMap[club].gold++;
            else if (r.medal === 'silver') clubMap[club].silver++;
            else if (r.medal === 'bronze') clubMap[club].bronze++;
            clubMap[club].points += r.ranking_points_awarded || 0;
            if (r.athlete_id) clubMap[club].athletes.add(r.athlete_id);
          }

          const aggregated: ClubMedalEntry[] = Object.entries(clubMap)
            .map(([club_name, v], idx) => ({
              id: `fallback-${idx}`,
              competition_id: selectedComp,
              club_name,
              club_id: null,
              gold_medals: v.gold,
              silver_medals: v.silver,
              bronze_medals: v.bronze,
              total_medals: v.gold + v.silver + v.bronze,
              total_points: v.points,
              athletes_count: v.athletes.size,
              rank_position: 0,
              last_updated_at: new Date().toISOString(),
            }))
            .sort((a, b) => b.gold_medals - a.gold_medals || b.silver_medals - a.silver_medals || b.bronze_medals - a.bronze_medals)
            .map((e, idx) => ({ ...e, rank_position: idx + 1 }));

          setEntries(aggregated);
        } else {
          // Fallback 2: event_leaderboards with entity_type='club'
          const { data: elData } = await supabase
            .from('event_leaderboards')
            .select('*')
            .eq('competition_id', selectedComp)
            .eq('entity_type', 'club')
            .eq('is_published', true)
            .order('rank_position');

          if (!mountedRef.current) return;

          if (elData && elData.length > 0) {
            const mapped: ClubMedalEntry[] = elData.map((e: any) => ({
              id: e.id,
              competition_id: e.competition_id,
              club_name: e.entity_name,
              club_id: e.entity_id || null,
              gold_medals: e.gold_medals || 0,
              silver_medals: e.silver_medals || 0,
              bronze_medals: e.bronze_medals || 0,
              total_medals: (e.gold_medals || 0) + (e.silver_medals || 0) + (e.bronze_medals || 0),
              total_points: e.total_points || 0,
              athletes_count: e.participants_count || 0,
              rank_position: e.rank_position || 1,
              last_updated_at: e.updated_at || new Date().toISOString(),
            }));
            setEntries(mapped);
          } else {
            setEntries([]);
          }
        }
      }
      setLastUpdate(new Date());
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Real-time subscription ───────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const channelName = `club-medal-lb-${selectedComp}-${Date.now()}`;

    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'club_medal_leaderboard',
        filter: `competition_id=eq.${selectedComp}`,
      }, () => {
        if (mountedRef.current) fetchData();
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'competition_final_results',
        filter: `competition_id=eq.${selectedComp}`,
      }, () => {
        if (mountedRef.current) fetchData();
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'event_leaderboards',
        filter: `competition_id=eq.${selectedComp}`,
      }, () => {
        if (mountedRef.current) fetchData();
      })
      .subscribe((status) => {
        if (mountedRef.current) setRealtimeConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [selectedComp]);

  // ─── Derived data ─────────────────────────────────────────────────────────
  const filtered = entries
    .filter((e) => !searchQuery || e.club_name.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => {
      if (sortBy === 'gold') return b.gold_medals - a.gold_medals || b.silver_medals - a.silver_medals || b.bronze_medals - a.bronze_medals;
      if (sortBy === 'total') return b.total_medals - a.total_medals;
      return a.rank_position - b.rank_position;
    });

  const totalGold   = entries.reduce((s, e) => s + e.gold_medals, 0);
  const totalSilver = entries.reduce((s, e) => s + e.silver_medals, 0);
  const totalBronze = entries.reduce((s, e) => s + e.bronze_medals, 0);
  const totalMedals = totalGold + totalSilver + totalBronze;

  const selectedCompName = competitions.find((c) => c.id === selectedComp)?.name || '';

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      <div className="max-w-6xl mx-auto px-4 py-8">

        {/* ─── Header ─────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-yellow-100 flex items-center justify-center">
                <Trophy className="w-5 h-5 text-yellow-600" />
              </div>
              <h1 className="text-2xl font-bold text-gray-900">Classement Clubs — Médailles</h1>
            </div>
            <p className="text-sm text-gray-500 ml-13">Décompte des médailles par club, mis à jour en temps réel</p>
          </div>
          <div className="flex items-center gap-3">
            <LiveDot active={realtimeConnected} />
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ─── Competition selector ────────────────────────────────────────── */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
              <Filter className="w-4 h-4" />
              Compétition :
            </div>
            <select
              value={selectedComp}
              onChange={(e) => setSelectedComp(e.target.value)}
              className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.status === 'active' || c.status === 'en_cours' ? '🔴 EN COURS' : ''}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
              Tri :
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'rank' | 'gold' | 'total')}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="rank">Classement officiel</option>
              <option value="gold">Médailles d&apos;or</option>
              <option value="total">Total médailles</option>
            </select>
          </div>
        </div>

        {/* ─── KPI Summary ─────────────────────────────────────────────────── */}
        {entries.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
            {[
              { label: 'Clubs classés', value: entries.length, icon: <Users className="w-5 h-5 text-blue-500" />, bg: 'bg-blue-50' },
              { label: 'Médailles d\'or', value: totalGold, icon: <span className="text-xl">🥇</span>, bg: 'bg-yellow-50' },
              { label: 'Médailles d\'argent', value: totalSilver, icon: <span className="text-xl">🥈</span>, bg: 'bg-gray-50' },
              { label: 'Médailles de bronze', value: totalBronze, icon: <span className="text-xl">🥉</span>, bg: 'bg-orange-50' },
            ].map((kpi) => (
              <div key={kpi.label} className={`${kpi.bg} rounded-xl border border-gray-200 p-4 flex items-center gap-3`}>
                <div className="flex-shrink-0">{kpi.icon}</div>
                <div>
                  <div className="text-2xl font-bold text-gray-900">{kpi.value}</div>
                  <div className="text-xs text-gray-500">{kpi.label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ─── Search ──────────────────────────────────────────────────────── */}
        {entries.length > 0 && (
          <div className="mb-4">
            <input
              type="text"
              placeholder="Rechercher un club..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-72 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )}

        {/* ─── Last update ─────────────────────────────────────────────────── */}
        {lastUpdate && (
          <div className="flex items-center gap-1.5 text-xs text-gray-400 mb-4">
            <Zap className="w-3.5 h-3.5" />
            Dernière mise à jour : {lastUpdate.toLocaleTimeString('fr-FR')}
          </div>
        )}

        {/* ─── Leaderboard Table ───────────────────────────────────────────── */}
        {!selectedComp ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <Trophy className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">Sélectionnez une compétition pour afficher le classement</p>
          </div>
        ) : loading ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <RefreshCw className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-3" />
            <p className="text-gray-500">Chargement du classement...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <Award className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">Aucun résultat publié pour cette compétition</p>
            <p className="text-sm text-gray-400 mt-1">Les médailles apparaîtront automatiquement dès la publication des résultats</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            {/* Table header */}
            <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
              <span className="text-sm font-semibold text-gray-700">
                {selectedCompName && <span className="text-blue-600">{selectedCompName} — </span>}
                {filtered.length} club{filtered.length > 1 ? 's' : ''} · {totalMedals} médaille{totalMedals > 1 ? 's' : ''}
              </span>
              {realtimeConnected && (
                <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  Temps réel actif
                </span>
              )}
            </div>

            {/* Desktop table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-4 py-3 w-16">Rang</th>
                    <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-4 py-3">Club</th>
                    <th className="text-center text-xs font-semibold text-yellow-600 uppercase tracking-wide px-3 py-3">🥇 Or</th>
                    <th className="text-center text-xs font-semibold text-gray-500 uppercase tracking-wide px-3 py-3">🥈 Argent</th>
                    <th className="text-center text-xs font-semibold text-orange-600 uppercase tracking-wide px-3 py-3">🥉 Bronze</th>
                    <th className="text-center text-xs font-semibold text-gray-500 uppercase tracking-wide px-3 py-3">Total</th>
                    <th className="text-center text-xs font-semibold text-gray-500 uppercase tracking-wide px-3 py-3">Athlètes</th>
                    <th className="text-center text-xs font-semibold text-gray-500 uppercase tracking-wide px-3 py-3">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      className={`border-b border-gray-50 transition-colors hover:bg-gray-50 ${
                        entry.rank_position === 1 ? 'bg-yellow-50/40' :
                        entry.rank_position === 2 ? 'bg-gray-50/60' :
                        entry.rank_position === 3 ? 'bg-orange-50/40' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <RankBadge rank={entry.rank_position} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {showClubLogos && <ClubLogo logoUrl={(entry.club_id && clubLogos.byId[entry.club_id]) || findClubLogoByName(clubLogos, entry.club_name)} clubName={entry.club_name} className="h-8 w-8 text-gray-400" />}
                          <div className="font-semibold text-gray-900">{entry.club_name}</div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className={`text-lg font-bold ${entry.gold_medals > 0 ? 'text-yellow-600' : 'text-gray-300'}`}>
                          {entry.gold_medals}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className={`text-lg font-bold ${entry.silver_medals > 0 ? 'text-gray-600' : 'text-gray-300'}`}>
                          {entry.silver_medals}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className={`text-lg font-bold ${entry.bronze_medals > 0 ? 'text-orange-600' : 'text-gray-300'}`}>
                          {entry.bronze_medals}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="text-sm font-bold text-gray-700 bg-gray-100 px-2 py-0.5 rounded-full">
                          {entry.total_medals}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center text-sm text-gray-500">{entry.athletes_count}</td>
                      <td className="px-3 py-3 text-center text-sm font-medium text-blue-600">{entry.total_points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="sm:hidden divide-y divide-gray-100">
              {filtered.map((entry) => (
                <div
                  key={entry.id}
                  className={`p-4 ${
                    entry.rank_position === 1 ? 'bg-yellow-50/40' :
                    entry.rank_position === 2 ? 'bg-gray-50/60' :
                    entry.rank_position === 3 ? 'bg-orange-50/40' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 mb-3">
                    <RankBadge rank={entry.rank_position} />
                    {showClubLogos && <ClubLogo logoUrl={(entry.club_id && clubLogos.byId[entry.club_id]) || findClubLogoByName(clubLogos, entry.club_name)} clubName={entry.club_name} className="h-10 w-10 text-gray-400" />}
                    <div className="min-w-0">
                      <div className="font-semibold text-gray-900">{entry.club_name}</div>
                      <div className="text-xs text-gray-500">{entry.athletes_count} athlète{entry.athletes_count > 1 ? 's' : ''} · {entry.total_points} pts</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <MedalPill count={entry.gold_medals} type="gold" />
                    <MedalPill count={entry.silver_medals} type="silver" />
                    <MedalPill count={entry.bronze_medals} type="bronze" />
                    <span className="text-xs text-gray-500 ml-1">= {entry.total_medals} médaille{entry.total_medals > 1 ? 's' : ''}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
