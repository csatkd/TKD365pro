'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Swords, Trophy, ChevronRight, TrendingUp, Zap, Medal, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import Link from '@/lib/next-compat/link';

interface LiveMatchScore {
  id: string;
  competition_id: string | null;
  athlete_red_name: string | null;
  athlete_blue_name: string | null;
  score_red: number | null;
  score_blue: number | null;
  penalties_red: number | null;
  penalties_blue: number | null;
  round_number: number | null;
  match_status: string;
  winner: string | null;
  updated_at: string | null;
  competition_name?: string;
}

interface AdvancingAthlete {
  id: string;
  competition_id: string | null;
  athlete_name: string;
  athlete_club: string | null;
  category: string;
  from_stage: string;
  to_stage: string;
  is_champion: boolean;
  advanced_at: string;
  competition_name?: string;
}

interface RecentResult {
  id: string;
  competition_id: string | null;
  athlete_name: string;
  athlete_club: string | null;
  category_name: string;
  event_type: string;
  final_rank: number;
  medal: string | null;
  created_at: string;
  competition_name?: string;
}

type TabKey = 'live' | 'advancing' | 'results';

const medalConfig: Record<string, { label: string; color: string; bg: string }> = {
  gold:   { label: 'Or',     color: 'text-amber-700',  bg: 'bg-amber-100 border-amber-200' },
  silver: { label: 'Argent', color: 'text-slate-600',  bg: 'bg-slate-100 border-slate-200' },
  bronze: { label: 'Bronze', color: 'text-orange-700', bg: 'bg-orange-100 border-orange-200' },
};

const statusConfig: Record<string, { label: string; color: string; pulse: boolean }> = {
  in_progress: { label: 'En cours', color: 'text-green-600', pulse: true },
  completed:   { label: 'Terminé',  color: 'text-navy-500',  pulse: false },
  pending:     { label: 'En attente', color: 'text-amber-600', pulse: false },
  disputed:    { label: 'Contesté', color: 'text-red-600',   pulse: false },
};

function timeAgo(ts: string | null): string {
  if (!ts) return '';
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `Il y a ${diff}s`;
  if (diff < 3600) return `Il y a ${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `Il y a ${Math.floor(diff / 3600)}h`;
  return `Il y a ${Math.floor(diff / 86400)}j`;
}

export default function LiveCompetitionFeed() {
  const [activeTab, setActiveTab] = useState<TabKey>('live');
  const [liveScores, setLiveScores] = useState<LiveMatchScore[]>([]);
  const [advancing, setAdvancing] = useState<AdvancingAthlete[]>([]);
  const [results, setResults] = useState<RecentResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCompCount, setActiveCompCount] = useState(0);

  const fetchData = useCallback(async () => {
    const supabase = createClient();

    // Fetch active competitions
    const { data: activeComps } = await supabase
      .from('competitions')
      .select('id, name')
      .eq('status', 'en cours');

    const activeIds = (activeComps ?? []).map((c: { id: string }) => c.id);
    setActiveCompCount(activeIds.length);

    const compNameMap: Record<string, string> = {};
    (activeComps ?? []).forEach((c: { id: string; name: string }) => {
      compNameMap[c.id] = c.name;
    });

    // Fetch live match scores (in_progress + recently completed)
    const { data: scores } = await supabase
      .from('live_match_scores')
      .select('id, competition_id, athlete_red_name, athlete_blue_name, score_red, score_blue, penalties_red, penalties_blue, round_number, match_status, winner, updated_at')
      .in('match_status', ['in_progress', 'completed'])
      .order('updated_at', { ascending: false })
      .limit(8);

    setLiveScores(
      (scores ?? []).map((s: LiveMatchScore) => ({
        ...s,
        competition_name: s.competition_id ? (compNameMap[s.competition_id] ?? 'Compétition') : 'Compétition',
      }))
    );

    // Fetch advancing athletes (bracket progressions)
    const { data: adv } = await supabase
      .from('bracket_progressions')
      .select('id, competition_id, athlete_name, athlete_club, category, from_stage, to_stage, is_champion, advanced_at')
      .order('advanced_at', { ascending: false })
      .limit(8);

    setAdvancing(
      (adv ?? []).map((a: AdvancingAthlete) => ({
        ...a,
        competition_name: a.competition_id ? (compNameMap[a.competition_id] ?? 'Compétition') : 'Compétition',
      }))
    );

    // Fetch recent final results
    const { data: res } = await supabase
      .from('competition_final_results')
      .select('id, competition_id, athlete_name, athlete_club, category_name, event_type, final_rank, medal, created_at')
      .order('created_at', { ascending: false })
      .limit(8);

    setResults(
      (res ?? []).map((r: RecentResult) => ({
        ...r,
        competition_name: r.competition_id ? (compNameMap[r.competition_id] ?? 'Compétition') : 'Compétition',
      }))
    );

    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Real-time subscriptions
  useRealtimeSync('live_match_scores', fetchData);
  useRealtimeSync('bracket_progressions', fetchData);
  useRealtimeSync('competition_final_results', fetchData);

  const tabs: { key: TabKey; label: string; icon: React.ElementType; count: number }[] = [
    { key: 'live',      label: 'Scores live',   icon: Swords,     count: liveScores.filter(s => s.match_status === 'in_progress').length },
    { key: 'advancing', label: 'Qualifiés',      icon: TrendingUp, count: advancing.length },
    { key: 'results',   label: 'Résultats',      icon: Trophy,     count: results.length },
  ];

  return (
    <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-navy-50 flex items-center justify-between">
        <div>
          <h3 className="text-sm sm:text-base font-700 text-navy-800">Compétitions en direct</h3>
          <p className="text-xs text-navy-400 mt-0.5">
            {activeCompCount > 0
              ? `${activeCompCount} compétition${activeCompCount > 1 ? 's' : ''} active${activeCompCount > 1 ? 's' : ''}`
              : 'Aucune compétition active'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {activeCompCount > 0 && (
            <span className="flex items-center gap-1.5 text-xs text-green-600 font-600">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              Live
            </span>
          )}
          <Link
            href="/live-match-dashboard"
            className="flex items-center gap-1 text-xs font-600 text-primary-600 hover:text-primary-700 transition-colors min-h-[32px]"
          >
            Tout voir <ChevronRight size={13} />
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-navy-50 bg-navy-50/30">
        {tabs.map((tab) => {
          const TabIcon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2.5 text-xs font-600 transition-all border-b-2 ${
                isActive
                  ? 'border-primary-500 text-primary-700 bg-white' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-white/50'
              }`}
            >
              <TabIcon size={12} />
              <span className="hidden sm:inline">{tab.label}</span>
              {tab.count > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-700 ${
                  isActive ? 'bg-primary-100 text-primary-700' : 'bg-navy-200 text-navy-600'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="overflow-y-auto" style={{ maxHeight: 300 }}>
        {loading ? (
          <div className="flex flex-col gap-2 p-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-navy-50 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* Live Scores Tab */}
            {activeTab === 'live' && (
              <>
                {liveScores.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center px-4">
                    <Swords size={28} className="text-navy-200 mb-2" />
                    <p className="text-xs text-navy-400 font-500">Aucun match en cours</p>
                    <p className="text-[10px] text-navy-300 mt-0.5">Les scores apparaîtront ici en temps réel</p>
                  </div>
                ) : (
                  <div className="divide-y divide-navy-50">
                    {liveScores.map((score) => {
                      const st = statusConfig[score.match_status] ?? statusConfig.pending;
                      const isLive = score.match_status === 'in_progress';
                      return (
                        <div key={score.id} className="px-4 py-3 hover:bg-navy-50/50 transition-colors">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[10px] text-navy-400 truncate max-w-[140px]">{score.competition_name}</span>
                            <span className={`flex items-center gap-1 text-[10px] font-600 ${st.color}`}>
                              {st.pulse && <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />}
                              {st.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {/* Red athlete */}
                            <div className={`flex-1 min-w-0 text-right ${score.winner === 'red' ? 'font-700' : ''}`}>
                              <p className="text-xs text-navy-700 truncate">{score.athlete_red_name ?? '—'}</p>
                            </div>
                            {/* Score */}
                            <div className={`flex items-center gap-1.5 shrink-0 px-2.5 py-1 rounded-lg ${isLive ? 'bg-green-50 border border-green-200' : 'bg-navy-50 border border-navy-200'}`}>
                              <span className={`text-sm font-800 ${score.winner === 'red' ? 'text-primary-600' : 'text-navy-700'}`}>
                                {score.score_red ?? 0}
                              </span>
                              <span className="text-navy-300 text-xs">–</span>
                              <span className={`text-sm font-800 ${score.winner === 'blue' ? 'text-blue-600' : 'text-navy-700'}`}>
                                {score.score_blue ?? 0}
                              </span>
                            </div>
                            {/* Blue athlete */}
                            <div className={`flex-1 min-w-0 ${score.winner === 'blue' ? 'font-700' : ''}`}>
                              <p className="text-xs text-navy-700 truncate">{score.athlete_blue_name ?? '—'}</p>
                            </div>
                          </div>
                          {(score.penalties_red || score.penalties_blue) ? (
                            <div className="flex justify-center mt-1">
                              <span className="text-[10px] text-amber-600">
                                Pén: {score.penalties_red ?? 0} – {score.penalties_blue ?? 0}
                              </span>
                            </div>
                          ) : null}
                          <div className="flex justify-between items-center mt-1">
                            <span className="text-[10px] text-navy-300">Round {score.round_number ?? 1}</span>
                            <span className="text-[10px] text-navy-300">{timeAgo(score.updated_at)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* Advancing Athletes Tab */}
            {activeTab === 'advancing' && (
              <>
                {advancing.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center px-4">
                    <TrendingUp size={28} className="text-navy-200 mb-2" />
                    <p className="text-xs text-navy-400 font-500">Aucun athlète qualifié récemment</p>
                    <p className="text-[10px] text-navy-300 mt-0.5">Les qualifications apparaîtront ici</p>
                  </div>
                ) : (
                  <div className="divide-y divide-navy-50">
                    {advancing.map((adv) => (
                      <div key={adv.id} className="px-4 py-3 hover:bg-navy-50/50 transition-colors">
                        <div className="flex items-start gap-2.5">
                          <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${adv.is_champion ? 'bg-amber-100' : 'bg-secondary-100'}`}>
                            {adv.is_champion
                              ? <Medal size={13} className="text-amber-600" />
                              : <TrendingUp size={13} className="text-secondary-600" />
                            }
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-xs font-700 text-navy-800">{adv.athlete_name}</p>
                              {adv.is_champion && (
                                <span className="px-1.5 py-0.5 bg-amber-100 text-amber-700 text-[10px] font-700 rounded-md border border-amber-200">
                                  Champion
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                              <span className="text-[10px] text-navy-500">{adv.category}</span>
                              <span className="text-navy-200">·</span>
                              <span className="flex items-center gap-0.5 text-[10px] text-navy-500">
                                <span className="text-navy-400">{adv.from_stage}</span>
                                <ArrowRight size={9} className="text-secondary-500" />
                                <span className="text-secondary-600 font-600">{adv.to_stage}</span>
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {adv.athlete_club && (
                                <span className="text-[10px] text-navy-400 truncate max-w-[120px]">{adv.athlete_club}</span>
                              )}
                              <span className="text-navy-200">·</span>
                              <span className="text-[10px] text-navy-300">{timeAgo(adv.advanced_at)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Results Tab */}
            {activeTab === 'results' && (
              <>
                {results.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center px-4">
                    <Trophy size={28} className="text-navy-200 mb-2" />
                    <p className="text-xs text-navy-400 font-500">Aucun résultat récent</p>
                    <p className="text-[10px] text-navy-300 mt-0.5">Les résultats finaux apparaîtront ici</p>
                  </div>
                ) : (
                  <div className="divide-y divide-navy-50">
                    {results.map((res) => {
                      const med = res.medal ? medalConfig[res.medal] : null;
                      return (
                        <div key={res.id} className="px-4 py-3 hover:bg-navy-50/50 transition-colors">
                          <div className="flex items-start gap-2.5">
                            <div className={`w-7 h-7 rounded-lg shrink-0 flex items-center justify-center text-xs font-800 border ${
                              med ? `${med.bg} ${med.color}` : 'bg-navy-50 text-navy-500 border-navy-200'
                            }`}>
                              {med ? med.label.charAt(0) : `#${res.final_rank}`}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-xs font-700 text-navy-800">{res.athlete_name}</p>
                                {med && (
                                  <span className={`px-1.5 py-0.5 text-[10px] font-700 rounded-md border ${med.bg} ${med.color}`}>
                                    {med.label}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                <span className="text-[10px] text-navy-500">{res.category_name}</span>
                                <span className="text-navy-200">·</span>
                                <span className="text-[10px] text-primary-600 font-500">{res.event_type}</span>
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                {res.athlete_club && (
                                  <span className="text-[10px] text-navy-400 truncate max-w-[120px]">{res.athlete_club}</span>
                                )}
                                <span className="text-navy-200">·</span>
                                <span className="text-[10px] text-navy-300">{timeAgo(res.created_at)}</span>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="text-xs font-800 text-navy-600">#{res.final_rank}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-navy-50 bg-navy-50/20">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-[10px] text-navy-400">
            <Zap size={10} className="text-primary-400" />
            Synchronisation Supabase temps réel
          </span>
          <Link
            href="/competition-results"
            className="text-[10px] font-600 text-primary-600 hover:text-primary-700 transition-colors flex items-center gap-0.5"
          >
            Tous les résultats <ChevronRight size={11} />
          </Link>
        </div>
      </div>
    </div>
  );
}
