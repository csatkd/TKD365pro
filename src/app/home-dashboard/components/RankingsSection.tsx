'use client';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Trophy, Medal, TrendingUp, TrendingDown, Minus, ChevronLeft, ChevronRight, Zap } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useLeaderboardRealtime, FederalRankingEntry, LeaderboardPublishEvent } from '@/hooks/useLeaderboardRealtime';

interface ClubRanking {
  id: string; rank: number; name: string; ligue: string; athletes: number;
  gold: number; silver: number; bronze: number; points: number; trend: string; delta: number;
}

interface AthleteRanking {
  id: string; rank: number; name: string; club: string; country: string;
  points: number; gold: number; silver: number; bronze: number; trend: string;
}

const rankColors: Record<number, string> = {
  1: 'text-amber-500',
  2: 'text-slate-400',
  3: 'text-amber-700',
};

function formatPoints(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
}

const TrendIcon = ({ trend }: { trend: string }) => {
  if (trend === 'up') return <TrendingUp size={13} className="text-secondary-600" />;
  if (trend === 'down') return <TrendingDown size={13} className="text-red-500" />;
  return <Minus size={13} className="text-navy-300" />;
};

const ROW_HEIGHT = 57;
const VISIBLE_ROWS = 5;

interface VirtualClubTableProps {
  data: ClubRanking[];
}

function VirtualClubTable({ data }: VirtualClubTableProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const totalHeight = data.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 1);
  const endIndex = Math.min(data.length - 1, startIndex + VISIBLE_ROWS + 2);
  const visibleRows = data.slice(startIndex, endIndex + 1);
  const offsetY = startIndex * ROW_HEIGHT;

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center py-12 text-navy-400 text-sm">
        Aucun classement disponible
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="overflow-y-auto"
      style={{ height: VISIBLE_ROWS * ROW_HEIGHT }}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <table className="w-full text-sm min-w-[480px]" style={{ position: 'absolute', top: offsetY, left: 0, right: 0 }}>
          <tbody>
            {visibleRows.map((club) => (
              <tr
                key={club.id}
                className="border-t border-navy-50 hover:bg-primary-50/30 active:bg-primary-50/50 transition-colors duration-150 cursor-pointer"
                style={{ height: ROW_HEIGHT }}
              >
                <td className="px-4 py-3.5 w-10">
                  <span className={`text-sm font-800 font-tabular ${rankColors[club.rank] || 'text-navy-500'}`}>
                    {club.rank <= 3 ? (
                      <Medal size={16} className={`inline ${rankColors[club.rank]}`} />
                    ) : (
                      club.rank
                    )}
                  </span>
                </td>
                <td className="px-4 py-3.5">
                  <p className="font-600 text-navy-800 text-sm">{club.name}</p>
                  <p className="text-xs text-navy-400">{club.ligue} · {club.athletes} athlètes</p>
                </td>
                <td className="px-3 py-3.5 text-center font-700 text-amber-500 font-tabular text-sm w-10">{club.gold}</td>
                <td className="px-3 py-3.5 text-center font-700 text-slate-400 font-tabular text-sm w-10">{club.silver}</td>
                <td className="px-3 py-3.5 text-center font-700 text-amber-700 font-tabular text-sm w-10">{club.bronze}</td>
                <td className="px-4 py-3.5 text-right font-800 text-navy-800 font-tabular text-sm w-20">{formatPoints(club.points)}</td>
                <td className="px-3 py-3.5 hidden sm:table-cell w-14">
                  <div className="flex items-center justify-center gap-1">
                    <TrendIcon trend={club.trend} />
                    {club.delta > 0 && (
                      <span className={`text-xs font-600 ${club.trend === 'up' ? 'text-secondary-600' : 'text-red-500'}`}>
                        {club.delta}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const ATHLETES_PER_PAGE = 4;

export default function RankingsSection() {
  const [compType, setCompType] = useState<'Kyorugi' | 'Poomsae'>('Kyorugi');
  const [clubs, setClubs] = useState<ClubRanking[]>([]);
  const [athleteRankings, setAthleteRankings] = useState<Record<string, Record<string, AthleteRanking[]>>>({ Kyorugi: {}, Poomsae: {} });
  const [loading, setLoading] = useState(true);
  const [liveFlash, setLiveFlash] = useState(false);
  const [lastPublishEvent, setLastPublishEvent] = useState<LeaderboardPublishEvent | null>(null);

  const categories = Object.keys(athleteRankings[compType] || {});
  const [activeCategory, setActiveCategory] = useState('');
  const [athletePage, setAthletePage] = useState(0);

  const buildAthleteRankings = useCallback((entries: FederalRankingEntry[]) => {
    const grouped: Record<string, Record<string, AthleteRanking[]>> = { Kyorugi: {}, Poomsae: {} };
    entries.forEach((r) => {
      const type = r.competition_type === 'kyorugi' ? 'Kyorugi' : r.competition_type === 'poomsae' ? 'Poomsae' : r.competition_type;
      const normalizedType = type === 'Kyorugi' || type === 'Poomsae' ? type : 'Kyorugi';
      const cat = r.category_name || 'Général';
      if (!grouped[normalizedType]) grouped[normalizedType] = {};
      if (!grouped[normalizedType][cat]) grouped[normalizedType][cat] = [];
      grouped[normalizedType][cat].push({
        id: r.id,
        rank: r.rank_position,
        name: r.athlete_name,
        club: r.club_name || '',
        country: 'CIV',
        points: r.total_points,
        gold: 0,
        silver: 0,
        bronze: 0,
        trend: r.rank_delta > 0 ? 'up' : r.rank_delta < 0 ? 'down' : 'neutral',
      });
    });
    return grouped;
  }, []);

  // Realtime leaderboard hook
  useLeaderboardRealtime(
    useCallback((entries: FederalRankingEntry[]) => {
      if (entries.length > 0) {
        const grouped = buildAthleteRankings(entries);
        setAthleteRankings(grouped);
        setLiveFlash(true);
        setTimeout(() => setLiveFlash(false), 3000);
      }
    }, [buildAthleteRankings]),
    useCallback((event: LeaderboardPublishEvent) => {
      setLastPublishEvent(event);
    }, [])
  );

  useEffect(() => {
    const fetchRankings = async () => {
      const supabase = createClient();
      setLoading(true);

      // Fetch club rankings
      const { data: clubData } = await supabase
        .from('clubs')
        .select('id, name, ligue_name, total_athletes:athletes(count)')
        .limit(20);

      if (clubData && clubData.length > 0) {
        const mapped: ClubRanking[] = clubData.map((c: Record<string, unknown>, i: number) => ({
          id: String(c.id),
          rank: i + 1,
          name: String(c.name ?? ''),
          ligue: String(c.ligue_name ?? ''),
          athletes: Array.isArray(c.total_athletes) ? (c.total_athletes[0] as Record<string, number>)?.count ?? 0 : 0,
          gold: 0,
          silver: 0,
          bronze: 0,
          points: 0,
          trend: 'neutral',
          delta: 0,
        }));
        setClubs(mapped);
      } else {
        setClubs([]);
      }

      // Fetch athlete federal rankings (primary source)
      const { data: federalData } = await supabase
        .from('athlete_federal_rankings')
        .select('id, athlete_name, club_name, competition_type, category_name, rank_position, previous_rank, rank_delta, total_points, points_earned_last, last_competition_id, last_published_at, updated_at')
        .order('competition_type')
        .order('category_name')
        .order('rank_position')
        .limit(500);

      if (federalData && federalData.length > 0) {
        const grouped = buildAthleteRankings(federalData as FederalRankingEntry[]);
        setAthleteRankings(grouped);
        const firstCat = Object.keys(grouped[compType] || {})[0] ?? '';
        setActiveCategory(firstCat);
      } else {
        // Fallback: legacy federation_rankings table
        const { data: rankData } = await supabase
          .from('federation_rankings')
          .select('id, athlete_name, club_name, competition_type, category_name, total_points, gold_medals, silver_medals, bronze_medals, rank_position, rank_delta')
          .order('rank_position', { ascending: true })
          .limit(100);

        if (rankData && rankData.length > 0) {
          const grouped: Record<string, Record<string, AthleteRanking[]>> = { Kyorugi: {}, Poomsae: {} };
          rankData.forEach((r: Record<string, unknown>) => {
            const type = String(r.competition_type ?? 'Kyorugi');
            const cat = String(r.category_name ?? 'Général');
            if (!grouped[type]) grouped[type] = {};
            if (!grouped[type][cat]) grouped[type][cat] = [];
            grouped[type][cat].push({
              id: String(r.id),
              rank: Number(r.rank_position ?? 0),
              name: String(r.athlete_name ?? ''),
              club: String(r.club_name ?? ''),
              country: 'CIV',
              points: Number(r.total_points ?? 0),
              gold: Number(r.gold_medals ?? 0),
              silver: Number(r.silver_medals ?? 0),
              bronze: Number(r.bronze_medals ?? 0),
              trend: Number(r.rank_delta ?? 0) > 0 ? 'up' : Number(r.rank_delta ?? 0) < 0 ? 'down' : 'neutral',
            });
          });
          setAthleteRankings(grouped);
          const firstCat = Object.keys(grouped[compType] || {})[0] ?? '';
          setActiveCategory(firstCat);
        } else {
          setAthleteRankings({ Kyorugi: {}, Poomsae: {} });
        }
      }

      setLoading(false);
    };

    fetchRankings();
  }, []);

  useEffect(() => {
    const cats = Object.keys(athleteRankings[compType] || {});
    setActiveCategory(cats[0] ?? '');
    setAthletePage(0);
  }, [compType, athleteRankings]);

  const handleCompType = (t: 'Kyorugi' | 'Poomsae') => {
    setCompType(t);
    setAthletePage(0);
  };

  const handleCategory = (cat: string) => {
    setActiveCategory(cat);
    setAthletePage(0);
  };

  const allAthletes = (athleteRankings[compType] ?? {})[activeCategory] ?? [];
  const totalPages = Math.ceil(allAthletes.length / ATHLETES_PER_PAGE);
  const pagedAthletes = allAthletes.slice(
    athletePage * ATHLETES_PER_PAGE,
    (athletePage + 1) * ATHLETES_PER_PAGE
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
      {/* Club Ranking */}
      <div className="xl:col-span-3 bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-navy-50">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-700 text-navy-800">Classement des clubs</h3>
              <p className="text-xs text-navy-400 mt-0.5">Saison en cours · Toutes compétitions</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-navy-400">{clubs.length} clubs</span>
              <Trophy size={20} className="text-amber-400" />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-navy-400 text-sm">Chargement…</div>
        ) : (
          <div className="overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
            <table className="w-full text-sm min-w-[480px]">
              <thead>
                <tr className="bg-navy-50/60">
                  <th className="text-left px-3 sm:px-4 py-3 text-xs font-600 text-navy-400 uppercase tracking-wide w-10">#</th>
                  <th className="text-left px-3 sm:px-4 py-3 text-xs font-600 text-navy-400 uppercase tracking-wide">Club</th>
                  <th className="text-center px-2 sm:px-3 py-3 text-xs font-600 text-amber-500 uppercase tracking-wide w-10">Or</th>
                  <th className="text-center px-2 sm:px-3 py-3 text-xs font-600 text-slate-400 uppercase tracking-wide w-10">Ag</th>
                  <th className="text-center px-2 sm:px-3 py-3 text-xs font-600 text-amber-700 uppercase tracking-wide w-10">Br</th>
                  <th className="text-right px-3 sm:px-4 py-3 text-xs font-600 text-navy-400 uppercase tracking-wide w-20">Pts</th>
                  <th className="text-center px-2 sm:px-3 py-3 text-xs font-600 text-navy-400 uppercase tracking-wide hidden sm:table-cell w-14">Mvt</th>
                </tr>
              </thead>
            </table>
            <VirtualClubTable data={clubs} />
          </div>
        )}

        <div className="px-4 py-2.5 border-t border-navy-50 bg-navy-50/30 flex items-center justify-between text-xs text-navy-400">
          <span>Défilez pour voir tous les clubs</span>
          <span className="font-600 text-navy-600">{clubs.length} clubs au total</span>
        </div>
      </div>

      {/* Athlete Ranking */}
      <div className={`xl:col-span-2 bg-white rounded-xl border card-shadow overflow-hidden transition-all duration-500 ${liveFlash ? 'border-emerald-400 shadow-emerald-100' : 'border-navy-100'}`}>
        <div className="p-4 sm:p-5 border-b border-navy-50">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-700 text-navy-800">Ranking athlètes</h3>
                {liveFlash && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-emerald-100 text-emerald-700 border border-emerald-200 animate-pulse">
                    <Zap size={10} /> LIVE
                  </span>
                )}
              </div>
              <p className="text-xs text-navy-400 mt-0.5">
                {lastPublishEvent
                  ? `Mis à jour · ${new Date(lastPublishEvent.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                  : 'Par type et catégorie'}
              </p>
            </div>
          </div>
          <div className="flex gap-2 mb-3">
            {(['Kyorugi', 'Poomsae'] as const).map((t) => (
              <button
                key={`rtype-${t}`}
                onClick={() => handleCompType(t)}
                className={`flex-1 px-4 py-2 rounded-lg text-xs font-600 border transition-all duration-150 min-h-[40px] ${
                  compType === t
                    ? 'gradient-orange text-white border-primary-500' : 'bg-white text-navy-500 border-navy-200 hover:border-primary-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          {categories.length > 0 && (
            <select
              value={activeCategory}
              onChange={(e) => handleCategory(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm font-500 text-navy-700 bg-navy-50 focus:outline-none focus:border-primary-400 transition-colors min-h-[44px]"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-navy-400 text-sm">Chargement…</div>
        ) : pagedAthletes.length === 0 ? (
          <div className="flex items-center justify-center py-12 text-navy-400 text-sm">
            Aucun classement disponible
          </div>
        ) : (
          <div className="divide-y divide-navy-50">
            {pagedAthletes.map((athlete) => (
              <div key={athlete.id} className="flex items-center gap-3 px-4 py-3.5 hover:bg-navy-50/50 transition-colors">
                <span className={`text-sm font-800 w-6 text-center font-tabular ${rankColors[athlete.rank] || 'text-navy-500'}`}>
                  {athlete.rank <= 3 ? <Medal size={14} className={`inline ${rankColors[athlete.rank]}`} /> : athlete.rank}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-600 text-navy-800 truncate">{athlete.name}</p>
                  <p className="text-xs text-navy-400 truncate">{athlete.club}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-700 text-navy-800 font-tabular">{formatPoints(athlete.points)}</p>
                  <div className="flex items-center justify-end gap-1 text-xs text-navy-400">
                    <span className="text-amber-500">{athlete.gold}🥇</span>
                    <TrendIcon trend={athlete.trend} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-navy-50 flex items-center justify-between">
            <button
              onClick={() => setAthletePage((p) => Math.max(0, p - 1))}
              disabled={athletePage === 0}
              className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40 transition-colors"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="text-xs text-navy-400">{athletePage + 1} / {totalPages}</span>
            <button
              onClick={() => setAthletePage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={athletePage === totalPages - 1}
              className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40 transition-colors"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}