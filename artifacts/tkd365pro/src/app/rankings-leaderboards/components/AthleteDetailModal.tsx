'use client';
import React, { useState, useEffect } from 'react';
import { X, Trophy, Award, Shield, Calendar, Star, ChevronRight, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface AthleteDetailModalProps {
  athleteName: string;
  athleteClub?: string;
  onClose: () => void;
}

interface BeltHistory {
  id: string;
  athlete_id: string;
  belt_color: string;
  grade_level: string | null;
  exam_date: string | null;
  passed: boolean | null;
  notes: string | null;
  created_at: string;
}

interface CompetitionResult {
  id: string;
  competition_name: string;
  category_name: string;
  rank_position: number | null;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_points: number;
  is_published: boolean;
}

interface MatchStat {
  wins: number;
  losses: number;
  total: number;
  winRate: number;
  recentMatches: Array<{
    id: string;
    opponent: string;
    opponentClub: string;
    myScore: number;
    opponentScore: number;
    won: boolean;
    method: string;
    round: string;
    date: string;
  }>;
}

interface ClubStat {
  clubName: string;
  totalAthletes: number;
  clubWins: number;
  clubLosses: number;
}

const BELT_COLORS: Record<string, { bg: string; text: string; border: string; label: string }> = {
  blanc: { bg: 'bg-white', text: 'text-gray-700', border: 'border-gray-300', label: 'Blanc' },
  jaune: { bg: 'bg-yellow-100', text: 'text-yellow-800', border: 'border-yellow-300', label: 'Jaune' },
  orange: { bg: 'bg-orange-100', text: 'text-orange-800', border: 'border-orange-300', label: 'Orange' },
  vert: { bg: 'bg-green-100', text: 'text-green-800', border: 'border-green-300', label: 'Vert' },
  bleu: { bg: 'bg-blue-100', text: 'text-blue-800', border: 'border-blue-300', label: 'Bleu' },
  rouge: { bg: 'bg-red-100', text: 'text-red-800', border: 'border-red-300', label: 'Rouge' },
  noir: { bg: 'bg-gray-900', text: 'text-white', border: 'border-gray-700', label: 'Noir' },
};

function getBeltStyle(belt: string) {
  const key = belt?.toLowerCase().trim();
  return BELT_COLORS[key] || { bg: 'bg-navy-50', text: 'text-navy-700', border: 'border-navy-200', label: belt };
}

export default function AthleteDetailModal({ athleteName, athleteClub, onClose }: AthleteDetailModalProps) {
  const supabase = createClient();
  const [activeTab, setActiveTab] = useState<'belt' | 'competitions' | 'club'>('belt');
  const [loading, setLoading] = useState(true);
  const [beltHistory, setBeltHistory] = useState<BeltHistory[]>([]);
  const [competitionResults, setCompetitionResults] = useState<CompetitionResult[]>([]);
  const [matchStats, setMatchStats] = useState<MatchStat>({ wins: 0, losses: 0, total: 0, winRate: 0, recentMatches: [] });
  const [clubStats, setClubStats] = useState<ClubStat | null>(null);

  useEffect(() => {
    const fetchAthleteData = async () => {
      setLoading(true);
      try {
        // 1. Find athlete record
        const { data: athleteData } = await supabase
          .from('athletes')
          .select('id, first_name:name, club_id, clubs(name)')
          .or(`first_name.ilike.%${athleteName.split(' ')[0]}%,last_name.ilike.%${athleteName.split(' ').slice(-1)[0]}%`)
          .limit(5);

        const athlete = athleteData?.find(a => {
          const fullName = `${a.first_name} ${a.last_name}`.toLowerCase();
          return fullName.includes(athleteName.toLowerCase()) || athleteName.toLowerCase().includes(a.first_name?.toLowerCase() || '');
        }) || athleteData?.[0];

        // 2. Belt history
        if (athlete?.id) {
          const { data: beltData } = await supabase
            .from('athlete_belt_history')
            .select('id, athlete_id, belt_color:belt, exam_date, notes, created_at')
            .eq('athlete_id', athlete.id)
            .order('exam_date', { ascending: false });
          // athlete_belt_history only records belts obtained: no separate grade label, every row is a pass
          if (beltData) setBeltHistory(beltData.map((b: Omit<BeltHistory, 'grade_level' | 'passed'>) => ({ ...b, grade_level: null, passed: true })));
        }

        // 3. Competition results from leaderboards
        const { data: lbData } = await supabase
          .from('event_leaderboards')
          .select('id, entity_name, category_name, rank_position, gold_medals, silver_medals, bronze_medals, total_points, is_published, competition_id')
          .eq('entity_type', 'athlete')
          .ilike('entity_name', `%${athleteName}%`)
          .order('rank_position');

        if (lbData && lbData.length > 0) {
          // Enrich with competition names
          const compIds = [...new Set(lbData.map((l: { competition_id: string }) => l.competition_id).filter(Boolean))];
          const { data: compsData } = await supabase
            .from('competitions')
            .select('id, name')
            .in('id', compIds);
          const compMap: Record<string, string> = {};
          compsData?.forEach((c: { id: string; name: string }) => { compMap[c.id] = c.name; });
          setCompetitionResults(lbData.map((l: { id: string; competition_id: string; category_name: string; rank_position: number | null; gold_medals: number; silver_medals: number; bronze_medals: number; total_points: number; is_published: boolean }) => ({
            ...l,
            competition_name: compMap[l.competition_id] || 'Compétition',
          })));
        }

        // 4. Match stats from kyorugi_matches
        const { data: redMatches } = await supabase
          .from('kyorugi_matches')
          .select('id, red_name, red_club, blue_name, blue_club, red_score, blue_score, winner_side, win_method, round_name, created_at')
          .ilike('red_name', `%${athleteName}%`)
          .eq('match_status', 'completed')
          .order('created_at', { ascending: false })
          .limit(30);

        const { data: blueMatches } = await supabase
          .from('kyorugi_matches')
          .select('id, red_name, red_club, blue_name, blue_club, red_score, blue_score, winner_side, win_method, round_name, created_at')
          .ilike('blue_name', `%${athleteName}%`)
          .eq('match_status', 'completed')
          .order('created_at', { ascending: false })
          .limit(30);

        const allMatches = [
          ...(redMatches || []).map(m => ({
            id: m.id,
            opponent: m.blue_name,
            opponentClub: m.blue_club,
            myScore: m.red_score,
            opponentScore: m.blue_score,
            won: m.winner_side === 'red',
            method: m.win_method,
            round: m.round_name,
            date: m.created_at,
          })),
          ...(blueMatches || []).map(m => ({
            id: m.id,
            opponent: m.red_name,
            opponentClub: m.red_club,
            myScore: m.blue_score,
            opponentScore: m.red_score,
            won: m.winner_side === 'blue',
            method: m.win_method,
            round: m.round_name,
            date: m.created_at,
          })),
        ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 20);

        const wins = allMatches.filter(m => m.won).length;
        const total = allMatches.length;
        setMatchStats({
          wins,
          losses: total - wins,
          total,
          winRate: total > 0 ? Math.round((wins / total) * 100) : 0,
          recentMatches: allMatches,
        });

        // 5. Club stats
        const clubName = athleteClub || (athlete?.clubs as { name?: string } | null)?.name;
        if (clubName) {
          const { data: clubAthletes } = await supabase
            .from('athletes')
            .select('id')
            .eq('club', clubName);

          const { data: clubRedWins } = await supabase
            .from('kyorugi_matches')
            .select('id')
            .ilike('red_club', `%${clubName}%`)
            .eq('winner_side', 'red')
            .eq('match_status', 'completed');

          const { data: clubBlueWins } = await supabase
            .from('kyorugi_matches')
            .select('id')
            .ilike('blue_club', `%${clubName}%`)
            .eq('winner_side', 'blue')
            .eq('match_status', 'completed');

          const clubWins = (clubRedWins?.length || 0) + (clubBlueWins?.length || 0);

          const { data: clubRedLosses } = await supabase
            .from('kyorugi_matches')
            .select('id')
            .ilike('red_club', `%${clubName}%`)
            .eq('winner_side', 'blue')
            .eq('match_status', 'completed');

          const { data: clubBlueLosses } = await supabase
            .from('kyorugi_matches')
            .select('id')
            .ilike('blue_club', `%${clubName}%`)
            .eq('winner_side', 'red')
            .eq('match_status', 'completed');

          const clubLosses = (clubRedLosses?.length || 0) + (clubBlueLosses?.length || 0);

          setClubStats({
            clubName,
            totalAthletes: clubAthletes?.length || 0,
            clubWins,
            clubLosses,
          });
        }
      } catch (err) {
        console.error('Error fetching athlete data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchAthleteData();
  }, [athleteName, athleteClub]);

  const tabs = [
    { key: 'belt' as const, label: 'Progression Ceintures', icon: Shield },
    { key: 'competitions' as const, label: 'Compétitions', icon: Trophy },
    { key: 'club' as const, label: 'Stats Club', icon: Award },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="gradient-navy px-6 py-5 flex items-start justify-between shrink-0">
          <div>
            <h2 className="text-xl font-800 text-white">{athleteName}</h2>
            {athleteClub && (
              <p className="text-navy-300 text-sm mt-0.5 flex items-center gap-1">
                <Award size={12} />
                {athleteClub}
              </p>
            )}
            {!loading && (
              <div className="flex items-center gap-3 mt-2">
                <span className="text-xs bg-white/10 text-white px-2 py-0.5 rounded-lg font-600">
                  {matchStats.wins}V / {matchStats.losses}D
                </span>
                <span className="text-xs bg-white/10 text-white px-2 py-0.5 rounded-lg font-600">
                  {matchStats.winRate}% victoires
                </span>
              </div>
            )}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-navy-100 bg-navy-50 shrink-0">
          {tabs.map(tab => {
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-3 text-xs font-600 transition-all border-b-2 ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-white' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-white/50'
                }`}
              >
                <TabIcon size={13} />
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={28} className="animate-spin text-primary-500" />
            </div>
          ) : (
            <>
              {/* Belt Progression Tab */}
              {activeTab === 'belt' && (
                <div className="space-y-4">
                  {beltHistory.length === 0 ? (
                    <div className="text-center py-10">
                      <Shield size={36} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-navy-500 font-600">Aucun historique de ceinture</p>
                      <p className="text-navy-400 text-sm mt-1">Les passages de grade apparaîtront ici</p>
                    </div>
                  ) : (
                    <div className="relative">
                      <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-navy-100" />
                      <div className="space-y-3">
                        {beltHistory.map((entry, idx) => {
                          const style = getBeltStyle(entry.belt_color);
                          return (
                            <div key={entry.id} className="relative flex items-start gap-4 pl-12">
                              <div className={`absolute left-3 w-5 h-5 rounded-full border-2 flex items-center justify-center ${style.bg} ${style.border}`}>
                                {idx === 0 && <div className="w-2 h-2 rounded-full bg-primary-500" />}
                              </div>
                              <div className={`flex-1 rounded-xl border p-3 ${style.bg} ${style.border}`}>
                                <div className="flex items-center justify-between">
                                  <span className={`font-700 text-sm ${style.text}`}>
                                    Ceinture {style.label}
                                    {entry.grade_level && ` — ${entry.grade_level}`}
                                  </span>
                                  <span className={`text-xs px-2 py-0.5 rounded-lg font-600 ${entry.passed ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                                    {entry.passed ? '✓ Réussi' : '✗ Échoué'}
                                  </span>
                                </div>
                                {entry.exam_date && (
                                  <div className="flex items-center gap-1 mt-1 text-xs text-navy-500">
                                    <Calendar size={11} />
                                    {new Date(entry.exam_date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                                  </div>
                                )}
                                {entry.notes && (
                                  <p className="text-xs text-navy-500 mt-1 italic">{entry.notes}</p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Competitions Tab */}
              {activeTab === 'competitions' && (
                <div className="space-y-4">
                  {/* Match Stats Summary */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-green-50 border border-green-100 rounded-xl p-3 text-center">
                      <div className="text-2xl font-800 text-green-700">{matchStats.wins}</div>
                      <div className="text-xs text-green-600 font-600">Victoires</div>
                    </div>
                    <div className="bg-red-50 border border-red-100 rounded-xl p-3 text-center">
                      <div className="text-2xl font-800 text-red-600">{matchStats.losses}</div>
                      <div className="text-xs text-red-500 font-600">Défaites</div>
                    </div>
                    <div className="bg-primary-50 border border-primary-100 rounded-xl p-3 text-center">
                      <div className="text-2xl font-800 text-primary-700">{matchStats.winRate}%</div>
                      <div className="text-xs text-primary-600 font-600">Taux victoire</div>
                    </div>
                  </div>

                  {/* Leaderboard results */}
                  {competitionResults.length > 0 && (
                    <div>
                      <h4 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">Classements officiels</h4>
                      <div className="space-y-2">
                        {competitionResults.map(r => (
                          <div key={r.id} className="flex items-center gap-3 bg-navy-50 rounded-xl p-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-800 text-sm shrink-0 ${r.rank_position === 1 ? 'bg-yellow-100 text-yellow-700' : r.rank_position === 2 ? 'bg-slate-100 text-slate-600' : r.rank_position === 3 ? 'bg-orange-100 text-orange-700' : 'bg-white text-navy-600'}`}>
                              {r.rank_position === 1 ? '🥇' : r.rank_position === 2 ? '🥈' : r.rank_position === 3 ? '🥉' : r.rank_position || '—'}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="font-600 text-navy-800 text-sm truncate">{r.competition_name}</div>
                              <div className="text-xs text-navy-400">{r.category_name}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-primary-700 font-700 text-sm">{r.total_points} pts</div>
                              <div className="text-xs text-navy-400">{r.gold_medals}🥇 {r.silver_medals}🥈 {r.bronze_medals}🥉</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recent matches */}
                  {matchStats.recentMatches.length > 0 && (
                    <div>
                      <h4 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">Matchs récents</h4>
                      <div className="space-y-2">
                        {matchStats.recentMatches.slice(0, 10).map(m => (
                          <div key={m.id} className={`flex items-center gap-3 rounded-xl p-3 border ${m.won ? 'bg-green-50 border-green-100' : 'bg-red-50 border-red-100'}`}>
                            <span className={`text-lg shrink-0`}>{m.won ? '✅' : '❌'}</span>
                            <div className="flex-1 min-w-0">
                              <div className="font-600 text-navy-800 text-sm truncate">vs {m.opponent}</div>
                              <div className="text-xs text-navy-400 truncate">{m.opponentClub} · {m.round}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className={`font-800 text-sm ${m.won ? 'text-green-700' : 'text-red-600'}`}>{m.myScore}—{m.opponentScore}</div>
                              <div className="text-xs text-navy-400">{m.method}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {competitionResults.length === 0 && matchStats.recentMatches.length === 0 && (
                    <div className="text-center py-10">
                      <Trophy size={36} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-navy-500 font-600">Aucun résultat de compétition</p>
                    </div>
                  )}
                </div>
              )}

              {/* Club Stats Tab */}
              {activeTab === 'club' && (
                <div className="space-y-4">
                  {!clubStats ? (
                    <div className="text-center py-10">
                      <Award size={36} className="text-navy-200 mx-auto mb-3" />
                      <p className="text-navy-500 font-600">Aucune information de club</p>
                    </div>
                  ) : (
                    <>
                      <div className="bg-navy-50 rounded-xl p-4 flex items-center gap-3">
                        <div className="w-12 h-12 rounded-xl bg-primary-100 flex items-center justify-center">
                          <Award size={22} className="text-primary-600" />
                        </div>
                        <div>
                          <div className="font-800 text-navy-800 text-lg">{clubStats.clubName}</div>
                          <div className="text-sm text-navy-500">{clubStats.totalAthletes} athlètes enregistrés</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-green-50 border border-green-100 rounded-xl p-4 text-center">
                          <div className="text-3xl font-800 text-green-700">{clubStats.clubWins}</div>
                          <div className="text-sm text-green-600 font-600 mt-1">Victoires du club</div>
                          <div className="text-xs text-green-500 mt-0.5">tous matchs confondus</div>
                        </div>
                        <div className="bg-red-50 border border-red-100 rounded-xl p-4 text-center">
                          <div className="text-3xl font-800 text-red-600">{clubStats.clubLosses}</div>
                          <div className="text-sm text-red-500 font-600 mt-1">Défaites du club</div>
                          <div className="text-xs text-red-400 mt-0.5">tous matchs confondus</div>
                        </div>
                      </div>

                      {(clubStats.clubWins + clubStats.clubLosses) > 0 && (
                        <div className="bg-white border border-navy-100 rounded-xl p-4">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-600 text-navy-700">Taux de victoire du club</span>
                            <span className="text-sm font-800 text-primary-700">
                              {Math.round((clubStats.clubWins / (clubStats.clubWins + clubStats.clubLosses)) * 100)}%
                            </span>
                          </div>
                          <div className="w-full bg-navy-100 rounded-full h-2">
                            <div
                              className="bg-primary-500 h-2 rounded-full transition-all"
                              style={{ width: `${Math.round((clubStats.clubWins / (clubStats.clubWins + clubStats.clubLosses)) * 100)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="bg-white border border-navy-100 rounded-xl p-4">
                        <div className="flex items-center gap-2 mb-3">
                          <Star size={14} className="text-yellow-500" />
                          <span className="text-sm font-700 text-navy-700">Performance de l&apos;athlète dans ce club</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex-1">
                            <div className="flex items-center justify-between text-xs text-navy-500 mb-1">
                              <span>Victoires personnelles</span>
                              <span className="font-700 text-green-700">{matchStats.wins}</span>
                            </div>
                            <div className="flex items-center justify-between text-xs text-navy-500">
                              <span>Défaites personnelles</span>
                              <span className="font-700 text-red-600">{matchStats.losses}</span>
                            </div>
                          </div>
                          <ChevronRight size={16} className="text-navy-300" />
                          <div className="text-center">
                            <div className="text-2xl font-800 text-primary-700">{matchStats.winRate}%</div>
                            <div className="text-xs text-navy-400">win rate</div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
