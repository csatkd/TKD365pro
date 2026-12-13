'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { Trophy, Calendar, Star, User, Target, BarChart2, ArrowUp, ArrowDown, Swords, Award, MapPin, CheckCircle, XCircle } from 'lucide-react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend
} from 'recharts';

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: string;
  status: string;
  age: number;
  gender: string;
  category: string;
}

interface BeltHistory {
  id: string;
  belt: string;
  exam_date: string | null;
  certified_by: string | null;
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
}

interface PerformanceMetric {
  id: string;
  period_label: string;
  period_month: number;
  period_year: number;
  wins: number;
  losses: number;
  draws: number;
  total_matches: number;
  win_rate: number;
  avg_score: number;
  poomsae_avg: number;
  attendance_rate: number;
}

interface KyorugiReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  registration_status: string;
  weight_category: string;
  age_category: string;
  created_at: string;
}

interface PoomsaeReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  registration_status: string;
  belt_grade: string;
  poomsae_pattern: string;
  created_at: string;
}

interface PoomsaeScore {
  id: string;
  registration_id: string;
  round_number: number;
  score_accuracy: number;
  score_presentation: number;
  final_score: number | null;
  rank_position: number | null;
  created_at: string;
}

interface MatchScore {
  id: string;
  athlete_red_id: string | null;
  athlete_blue_id: string | null;
  athlete_red_name: string;
  athlete_blue_name: string;
  score_red: number;
  score_blue: number;
  winner_side: string | null;
  created_at: string;
}

type TabKey = 'overview' | 'kyorugi' | 'poomsae' | 'belt' | 'rankings';

const BELT_ORDER = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'];

const BELT_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  'Blanche': { bg: 'bg-gray-100', text: 'text-gray-700', dot: 'bg-gray-300' },
  'Jaune': { bg: 'bg-yellow-100', text: 'text-yellow-700', dot: 'bg-yellow-400' },
  'Orange': { bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-400' },
  'Verte': { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500' },
  'Bleue': { bg: 'bg-blue-100', text: 'text-blue-700', dot: 'bg-blue-500' },
  'Rouge': { bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-500' },
  '1er Dan': { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-900' },
  '2e Dan': { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-900' },
  '3e Dan': { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-900' },
  '4e Dan': { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-900' },
  '5e Dan': { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-900' },
  '6e Dan': { bg: 'bg-gray-900', text: 'text-white', dot: 'bg-gray-900' },
};

const EVENT_TYPE_COLORS: Record<string, string> = {
  Kyorugi: '#f97316',
  Poomsae: '#f59e0b',
  Casse: '#8b5cf6',
};

const PIE_COLORS = ['#22c55e', '#ef4444', '#94a3b8'];

export default function AthleteStatsPage() {
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'federation', 'ligue']);
  const supabase = createClient();

  const [athlete, setAthlete] = useState<AthleteProfile | null>(null);
  const [beltHistory, setBeltHistory] = useState<BeltHistory[]>([]);
  const [competitionEntries, setCompetitionEntries] = useState<CompetitionEntry[]>([]);
  const [performanceMetrics, setPerformanceMetrics] = useState<PerformanceMetric[]>([]);
  const [kyorugiRegs, setKyorugiRegs] = useState<KyorugiReg[]>([]);
  const [poomsaeRegs, setPoomsaeRegs] = useState<PoomsaeReg[]>([]);
  const [poomsaeScores, setPoomsaeScores] = useState<PoomsaeScore[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');

  useEffect(() => { fetchData(); }, [profile]);

  async function fetchData() {
    setLoading(true);
    try {
      let athleteData: AthleteProfile | null = null;
      if (profile?.tkdCode) {
        const { data } = await supabase.from('athletes').select('*').eq('license_no', profile.tkdCode).single();
        if (data) athleteData = data;
      }
      if (!athleteData && profile?.fullName) {
        const { data } = await supabase.from('athletes').select('*').ilike('name', `%${profile.fullName}%`).limit(1).single();
        if (data) athleteData = data;
      }
      if (!athleteData) {
        const { data } = await supabase.from('athletes').select('*').limit(1).single();
        if (data) athleteData = data;
      }
      setAthlete(athleteData);

      if (athleteData) {
        const [beltRes, compRes, metricsRes, matchRedRes, matchBlueRes] = await Promise.all([
          supabase.from('athlete_belt_history').select('*').eq('athlete_id', athleteData.id).order('exam_date', { ascending: true }),
          supabase.from('athlete_competition_entries').select('*').eq('athlete_id', athleteData.id).order('competition_date', { ascending: false }),
          supabase.from('athlete_performance_metrics').select('*').eq('athlete_id', athleteData.id).order('period_year').order('period_month'),
          supabase.from('match_scores').select('*').eq('athlete_red_id', athleteData.id).order('created_at', { ascending: false }).limit(30),
          supabase.from('match_scores').select('*').eq('athlete_blue_id', athleteData.id).order('created_at', { ascending: false }).limit(30),
        ]);
        setBeltHistory(beltRes.data || []);
        setCompetitionEntries(compRes.data || []);
        setPerformanceMetrics(metricsRes.data || []);
        const allMatches = [...(matchRedRes.data || []), ...(matchBlueRes.data || [])].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        setMatchHistory(allMatches.slice(0, 30));
      }

      // Fetch kyorugi & poomsae registrations by athlete name
      if (athleteData?.name) {
        const [kyoRes, pooRes] = await Promise.all([
          supabase.from('kyorugi_registrations').select('*').ilike('athlete_name', `%${athleteData.name}%`).order('created_at', { ascending: false }),
          supabase.from('poomsae_registrations').select('*').ilike('athlete_name', `%${athleteData.name}%`).order('created_at', { ascending: false }),
        ]);
        setKyorugiRegs(kyoRes.data || []);
        const pooData = pooRes.data || [];
        setPoomsaeRegs(pooData);

        if (pooData.length > 0) {
          const regIds = pooData.map((r: PoomsaeReg) => r.id);
          const { data: scoresData } = await supabase.from('poomsae_scores').select('*').in('registration_id', regIds).order('created_at', { ascending: false });
          setPoomsaeScores(scoresData || []);
        }
      }
    } catch (err) {
      // silent
    } finally {
      setLoading(false);
    }
  }

  // ── Computed stats ──────────────────────────────────────────────────────────
  const kyorugiWins = matchHistory.filter(m => (m.athlete_red_id === athlete?.id && m.winner_side === 'red') || (m.athlete_blue_id === athlete?.id && m.winner_side === 'blue')).length;
  const kyorugiLosses = matchHistory.filter(m => (m.athlete_red_id === athlete?.id && m.winner_side === 'blue') || (m.athlete_blue_id === athlete?.id && m.winner_side === 'red')).length;
  const kyorugiTotal = kyorugiWins + kyorugiLosses;
  const kyorugiWinRate = kyorugiTotal > 0 ? Math.round((kyorugiWins / kyorugiTotal) * 100) : 0;

  const poomsaeApproved = poomsaeRegs.filter(r => r.registration_status === 'approved').length;
  const bestPoomsaeScore = poomsaeScores.reduce<number | null>((max, s) => s.final_score !== null ? (max === null ? s.final_score : Math.max(max, s.final_score)) : max, null);
  const avgPoomsaeScore = poomsaeScores.length > 0 ? poomsaeScores.reduce((sum, s) => sum + (s.final_score || 0), 0) / poomsaeScores.length : null;

  const totalCompetitions = competitionEntries.length + kyorugiRegs.filter(r => r.registration_status === 'approved').length + poomsaeApproved;

  const latestMetric = performanceMetrics[performanceMetrics.length - 1];
  const prevMetric = performanceMetrics[performanceMetrics.length - 2];

  // Win/loss pie data
  const winLossPieData = [
    { name: 'Victoires', value: kyorugiWins },
    { name: 'Défaites', value: kyorugiLosses },
  ].filter(d => d.value > 0);

  // Competition history by event type
  const compByType = competitionEntries.reduce<Record<string, number>>((acc, c) => {
    acc[c.competition_type] = (acc[c.competition_type] || 0) + 1;
    return acc;
  }, {});
  const compTypeData = Object.entries(compByType).map(([type, count]) => ({ type, count }));

  // Belt progression
  const currentBeltIdx = athlete ? BELT_ORDER.indexOf(athlete.belt) : -1;

  // Rankings by event type
  const kyorugiRankings = competitionEntries.filter(e => e.competition_type === 'Kyorugi' && e.rank_position !== null).sort((a, b) => (a.rank_position || 99) - (b.rank_position || 99));
  const poomsaeRankings = competitionEntries.filter(e => e.competition_type === 'Poomsae' && e.rank_position !== null).sort((a, b) => (a.rank_position || 99) - (b.rank_position || 99));
  const casseRankings = competitionEntries.filter(e => e.competition_type === 'Casse' && e.rank_position !== null).sort((a, b) => (a.rank_position || 99) - (b.rank_position || 99));

  const tabs: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'overview', label: 'Vue d\'ensemble', icon: <BarChart2 size={15} /> },
    { key: 'kyorugi', label: 'Kyorugi', icon: <Swords size={15} /> },
    { key: 'poomsae', label: 'Poomsae', icon: <Star size={15} /> },
    { key: 'belt', label: 'Progression Ceinture', icon: <Award size={15} /> },
    { key: 'rankings', label: 'Classements', icon: <Trophy size={15} /> },
  ];

  const beltStyle = athlete ? (BELT_COLORS[athlete.belt] || { bg: 'bg-navy-100', text: 'text-navy-700', dot: 'bg-navy-400' }) : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-amber-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-10">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-16 h-16 rounded-2xl gradient-orange flex items-center justify-center shrink-0">
                <User size={28} className="text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-500/20 text-primary-300 text-xs font-600 border border-primary-500/30">
                    Statistiques Athlète
                  </span>
                  {athlete && beltStyle && (
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-600 border ${beltStyle.bg} ${beltStyle.text}`}>
                      Ceinture {athlete.belt}
                    </span>
                  )}
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">
                  {loading ? 'Chargement...' : athlete?.name || profile?.fullName || 'Statistiques Athlète'}
                </h1>
                {athlete && (
                  <p className="mt-1 text-navy-300 text-sm">{athlete.license_no} · {athlete.club} · {athlete.ligue}</p>
                )}
              </div>
            </div>
            {athlete && (
              <div className="flex flex-wrap gap-3">
                {[
                  { label: 'Compétitions', value: totalCompetitions },
                  { label: 'Victoires Kyorugi', value: kyorugiWins },
                  { label: 'Taux Victoire', value: `${kyorugiWinRate}%` },
                  { label: 'Meilleur Poomsae', value: bestPoomsaeScore !== null ? bestPoomsaeScore.toFixed(2) : '—' },
                ].map((stat, i) => (
                  <div key={i} className="px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-center min-w-[80px]">
                    <p className="text-2xl font-800 text-white">{stat.value}</p>
                    <p className="text-xs text-navy-300 mt-0.5">{stat.label}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-navy-100 sticky top-16 z-40">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16">
          <div className="flex gap-0.5 overflow-x-auto scrollbar-none">
            {tabs.map((tab) => (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-4 py-3.5 text-sm font-600 border-b-2 transition-all whitespace-nowrap ${activeTab === tab.key ? 'border-primary-500 text-primary-600' : 'border-transparent text-navy-500 hover:text-navy-700 hover:border-navy-200'}`}>
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-navy-100 p-5 animate-pulse">
                <div className="h-4 bg-navy-100 rounded w-1/3 mb-4" />
                <div className="h-3 bg-navy-50 rounded w-full mb-2" />
                <div className="h-3 bg-navy-50 rounded w-4/5" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* ── OVERVIEW ── */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* KPI row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { label: 'Taux de victoire Kyorugi', value: `${kyorugiWinRate}%`, icon: <Swords size={18} className="text-primary-500" />, bg: 'bg-primary-50', trend: latestMetric && prevMetric ? latestMetric.win_rate - prevMetric.win_rate : 0 },
                    { label: 'Score Poomsae moyen', value: avgPoomsaeScore !== null ? avgPoomsaeScore.toFixed(2) : '—', icon: <Star size={18} className="text-amber-500" />, bg: 'bg-amber-50', trend: 0 },
                    { label: 'Compétitions disputées', value: totalCompetitions, icon: <Trophy size={18} className="text-secondary-500" />, bg: 'bg-secondary-50', trend: 0 },
                    { label: 'Présence entraînement', value: latestMetric ? `${latestMetric.attendance_rate}%` : '—', icon: <Calendar size={18} className="text-blue-500" />, bg: 'bg-blue-50', trend: latestMetric && prevMetric ? latestMetric.attendance_rate - prevMetric.attendance_rate : 0 },
                  ].map((kpi, i) => (
                    <div key={i} className="bg-white rounded-xl border border-navy-100 p-4 sm:p-5">
                      <div className="flex items-center justify-between mb-3">
                        <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center`}>{kpi.icon}</div>
                        {kpi.trend !== 0 && (
                          <span className={`flex items-center gap-0.5 text-xs font-600 ${kpi.trend > 0 ? 'text-secondary-600' : 'text-red-500'}`}>
                            {kpi.trend > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                            {Math.abs(kpi.trend).toFixed(1)}
                          </span>
                        )}
                      </div>
                      <p className="text-2xl font-800 text-navy-800">{kpi.value}</p>
                      <p className="text-xs text-navy-400 mt-0.5">{kpi.label}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                  {/* Performance chart */}
                  <div className="xl:col-span-2 bg-white rounded-xl border border-navy-100 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h2 className="text-base font-700 text-navy-800">Évolution des performances</h2>
                        <p className="text-xs text-navy-400 mt-0.5">Taux de victoire & score Poomsae</p>
                      </div>
                      <BarChart2 size={18} className="text-primary-400" />
                    </div>
                    {performanceMetrics.length > 0 ? (
                      <ResponsiveContainer width="100%" height={220}>
                        <LineChart data={performanceMetrics} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f0f4f8" />
                          <XAxis dataKey="period_label" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                          <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                            formatter={(value: any, name: string) => [name === 'win_rate' ? `${value}%` : value, name === 'win_rate' ? 'Taux victoire' : 'Score Poomsae']} />
                          <Line type="monotone" dataKey="win_rate" stroke="#f97316" strokeWidth={2.5} dot={{ r: 4, fill: '#f97316' }} name="win_rate" />
                          <Line type="monotone" dataKey="poomsae_avg" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3, fill: '#f59e0b' }} strokeDasharray="4 2" name="poomsae_avg" />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-[220px] flex items-center justify-center text-sm text-navy-400">Aucune donnée de performance disponible</div>
                    )}
                  </div>

                  {/* Win/loss pie */}
                  <div className="bg-white rounded-xl border border-navy-100 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h2 className="text-base font-700 text-navy-800">Bilan Kyorugi</h2>
                        <p className="text-xs text-navy-400 mt-0.5">Victoires vs Défaites</p>
                      </div>
                      <Swords size={18} className="text-primary-400" />
                    </div>
                    {winLossPieData.length > 0 ? (
                      <ResponsiveContainer width="100%" height={220}>
                        <PieChart>
                          <Pie data={winLossPieData} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={3} dataKey="value">
                            {winLossPieData.map((_, idx) => (
                              <Cell key={idx} fill={PIE_COLORS[idx]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                          <Legend iconType="circle" iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-[220px] flex items-center justify-center text-sm text-navy-400">Aucun match enregistré</div>
                    )}
                  </div>
                </div>

                {/* Competition history by type */}
                {compTypeData.length > 0 && (
                  <div className="bg-white rounded-xl border border-navy-100 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-700 text-navy-800">Compétitions par discipline</h2>
                      <Trophy size={18} className="text-navy-400" />
                    </div>
                    <ResponsiveContainer width="100%" height={160}>
                      <BarChart data={compTypeData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f4f8" />
                        <XAxis dataKey="type" tick={{ fontSize: 12, fill: '#94a3b8' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                        <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                        <Bar dataKey="count" name="Compétitions" radius={[6, 6, 0, 0]}>
                          {compTypeData.map((entry, idx) => (
                            <Cell key={idx} fill={EVENT_TYPE_COLORS[entry.type] || '#94a3b8'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {/* Recent competition history */}
                <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-4 border-b border-navy-100">
                    <h2 className="font-700 text-navy-800">Historique des compétitions récentes</h2>
                  </div>
                  <div className="divide-y divide-navy-50">
                    {competitionEntries.slice(0, 8).map((entry) => (
                      <div key={entry.id} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-navy-50/50 transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${EVENT_TYPE_COLORS[entry.competition_type] || '#94a3b8'}20` }}>
                            {entry.competition_type === 'Kyorugi' ? <Swords size={14} style={{ color: EVENT_TYPE_COLORS[entry.competition_type] }} /> : entry.competition_type === 'Poomsae' ? <Star size={14} style={{ color: EVENT_TYPE_COLORS[entry.competition_type] }} /> : <Target size={14} style={{ color: EVENT_TYPE_COLORS[entry.competition_type] }} />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-600 text-navy-800 truncate">{entry.competition_name}</p>
                            <div className="flex items-center gap-2 text-xs text-navy-400 mt-0.5">
                              <span>{entry.competition_type}</span>
                              <span>·</span>
                              <span>{entry.category}</span>
                              {entry.location && <><span>·</span><span className="flex items-center gap-1"><MapPin size={10} />{entry.location}</span></>}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {entry.rank_position && (
                            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-800 ${entry.rank_position === 1 ? 'bg-amber-400 text-white' : entry.rank_position === 2 ? 'bg-slate-300 text-white' : entry.rank_position === 3 ? 'bg-amber-700 text-white' : 'bg-navy-100 text-navy-600'}`}>
                              {entry.rank_position}
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${entry.result === 'Victoire' || entry.result === '1er' ? 'bg-green-100 text-green-700' : entry.result === 'Défaite' ? 'bg-red-100 text-red-700' : 'bg-navy-100 text-navy-600'}`}>
                            {entry.result}
                          </span>
                          <span className="text-xs text-navy-400">{new Date(entry.competition_date).toLocaleDateString('fr-FR')}</span>
                        </div>
                      </div>
                    ))}
                    {competitionEntries.length === 0 && (
                      <div className="px-5 py-8 text-center text-sm text-navy-400">Aucune compétition enregistrée</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── KYORUGI TAB ── */}
            {activeTab === 'kyorugi' && (
              <div className="space-y-6">
                {/* Stats row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { label: 'Matchs disputés', value: kyorugiTotal, color: 'text-navy-800' },
                    { label: 'Victoires', value: kyorugiWins, color: 'text-green-600' },
                    { label: 'Défaites', value: kyorugiLosses, color: 'text-red-500' },
                    { label: 'Taux de victoire', value: `${kyorugiWinRate}%`, color: 'text-primary-600' },
                  ].map((s, i) => (
                    <div key={i} className="bg-white rounded-xl border border-navy-100 p-5 text-center">
                      <p className={`text-3xl font-800 ${s.color}`}>{s.value}</p>
                      <p className="text-xs text-navy-400 mt-1">{s.label}</p>
                    </div>
                  ))}
                </div>

                {/* Win rate over time */}
                {performanceMetrics.length > 0 && (
                  <div className="bg-white rounded-xl border border-navy-100 p-5">
                    <h2 className="text-base font-700 text-navy-800 mb-4">Taux de victoire mensuel</h2>
                    <ResponsiveContainer width="100%" height={200}>
                      <LineChart data={performanceMetrics} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f4f8" />
                        <XAxis dataKey="period_label" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} domain={[0, 100]} />
                        <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} formatter={(v: any) => [`${v}%`, 'Taux victoire']} />
                        <Line type="monotone" dataKey="win_rate" stroke="#f97316" strokeWidth={2.5} dot={{ r: 4, fill: '#f97316' }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {/* Match history */}
                <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-4 border-b border-navy-100">
                    <h2 className="font-700 text-navy-800">Historique des matchs Kyorugi</h2>
                  </div>
                  <div className="divide-y divide-navy-50">
                    {matchHistory.map((match) => {
                      const isRed = match.athlete_red_id === athlete?.id;
                      const won = (isRed && match.winner_side === 'red') || (!isRed && match.winner_side === 'blue');
                      const opponent = isRed ? match.athlete_blue_name : match.athlete_red_name;
                      const myScore = isRed ? match.score_red : match.score_blue;
                      const oppScore = isRed ? match.score_blue : match.score_red;
                      return (
                        <div key={match.id} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-navy-50/50 transition-colors">
                          <div className="flex items-center gap-3">
                            {won ? <CheckCircle size={16} className="text-green-500 shrink-0" /> : <XCircle size={16} className="text-red-400 shrink-0" />}
                            <div>
                              <p className="text-sm font-600 text-navy-800">vs {opponent}</p>
                              <p className="text-xs text-navy-400">{new Date(match.created_at).toLocaleDateString('fr-FR')}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-base font-800 text-navy-800">{myScore} — {oppScore}</span>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${won ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                              {won ? 'Victoire' : 'Défaite'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    {matchHistory.length === 0 && (
                      <div className="px-5 py-8 text-center text-sm text-navy-400">Aucun match Kyorugi enregistré</div>
                    )}
                  </div>
                </div>

                {/* Kyorugi registrations */}
                {kyorugiRegs.length > 0 && (
                  <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
                    <div className="px-5 py-4 border-b border-navy-100">
                      <h2 className="font-700 text-navy-800">Inscriptions Kyorugi</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[500px]">
                        <thead className="bg-navy-50">
                          <tr>
                            {['Catégorie poids', 'Catégorie âge', 'Statut', 'Date inscription'].map(h => (
                              <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-50">
                          {kyorugiRegs.map(r => (
                            <tr key={r.id} className="hover:bg-navy-50/50">
                              <td className="px-4 py-3 text-sm text-navy-700">{r.weight_category || '—'}</td>
                              <td className="px-4 py-3 text-sm text-navy-700">{r.age_category || '—'}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${r.registration_status === 'approved' ? 'bg-green-100 text-green-700' : r.registration_status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>
                                  {r.registration_status === 'approved' ? 'Approuvée' : r.registration_status === 'rejected' ? 'Rejetée' : 'En attente'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-xs text-navy-400">{new Date(r.created_at).toLocaleDateString('fr-FR')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── POOMSAE TAB ── */}
            {activeTab === 'poomsae' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { label: 'Inscriptions Poomsae', value: poomsaeRegs.length, color: 'text-navy-800' },
                    { label: 'Approuvées', value: poomsaeApproved, color: 'text-green-600' },
                    { label: 'Scores enregistrés', value: poomsaeScores.length, color: 'text-amber-600' },
                    { label: 'Meilleur score', value: bestPoomsaeScore !== null ? bestPoomsaeScore.toFixed(2) : '—', color: 'text-primary-600' },
                  ].map((s, i) => (
                    <div key={i} className="bg-white rounded-xl border border-navy-100 p-5 text-center">
                      <p className={`text-3xl font-800 ${s.color}`}>{s.value}</p>
                      <p className="text-xs text-navy-400 mt-1">{s.label}</p>
                    </div>
                  ))}
                </div>

                {/* Poomsae scores chart */}
                {poomsaeScores.length > 0 && (
                  <div className="bg-white rounded-xl border border-navy-100 p-5">
                    <h2 className="text-base font-700 text-navy-800 mb-4">Évolution des scores Poomsae</h2>
                    <ResponsiveContainer width="100%" height={200}>
                      <LineChart data={poomsaeScores.slice().reverse()} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f4f8" />
                        <XAxis dataKey="created_at" tickFormatter={(v) => new Date(v).toLocaleDateString('fr-FR', { month: 'short', day: 'numeric' })} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} domain={[0, 20]} />
                        <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} formatter={(v: any) => [v, 'Score final']} />
                        <Line type="monotone" dataKey="final_score" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 4, fill: '#f59e0b' }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {/* Poomsae registrations */}
                <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
                  <div className="px-5 py-4 border-b border-navy-100">
                    <h2 className="font-700 text-navy-800">Inscriptions & Scores Poomsae</h2>
                  </div>
                  <div className="divide-y divide-navy-50">
                    {poomsaeRegs.map(reg => {
                      const regScores = poomsaeScores.filter(s => s.registration_id === reg.id);
                      const best = regScores.reduce<number | null>((max, s) => s.final_score !== null ? (max === null ? s.final_score : Math.max(max, s.final_score)) : max, null);
                      return (
                        <div key={reg.id} className="px-5 py-4 hover:bg-navy-50/50 transition-colors">
                          <div className="flex items-center justify-between gap-4 flex-wrap">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-600 text-navy-800">{reg.poomsae_pattern || 'Forme non spécifiée'}</p>
                                <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${reg.registration_status === 'approved' ? 'bg-green-100 text-green-700' : reg.registration_status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>
                                  {reg.registration_status === 'approved' ? 'Approuvée' : reg.registration_status === 'rejected' ? 'Rejetée' : 'En attente'}
                                </span>
                              </div>
                              <p className="text-xs text-navy-400 mt-0.5">{reg.belt_grade} · {new Date(reg.created_at).toLocaleDateString('fr-FR')}</p>
                            </div>
                            <div className="flex items-center gap-4">
                              {regScores.map(s => (
                                <div key={s.id} className="text-center">
                                  <p className="text-xs text-navy-400">R{s.round_number}</p>
                                  <p className="text-base font-800 text-amber-600">{s.final_score?.toFixed(2)}</p>
                                </div>
                              ))}
                              {best !== null && (
                                <div className="text-center border-l border-navy-100 pl-4">
                                  <p className="text-xs text-navy-400">Meilleur</p>
                                  <p className="text-lg font-800 text-primary-600">{best.toFixed(2)}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {poomsaeRegs.length === 0 && (
                      <div className="px-5 py-8 text-center text-sm text-navy-400">Aucune inscription Poomsae enregistrée</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── BELT PROGRESSION ── */}
            {activeTab === 'belt' && (
              <div className="space-y-6">
                <div className="bg-white rounded-xl border border-navy-100 p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h2 className="text-base font-700 text-navy-800">Progression de ceinture</h2>
                      <p className="text-xs text-navy-400 mt-0.5">Parcours de {athlete?.name || 'l\'athlète'}</p>
                    </div>
                    {athlete && beltStyle && (
                      <span className={`px-3 py-1.5 rounded-xl text-sm font-700 border ${beltStyle.bg} ${beltStyle.text}`}>
                        Ceinture actuelle: {athlete.belt}
                      </span>
                    )}
                  </div>

                  {/* Belt timeline */}
                  <div className="relative">
                    <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-navy-100" />
                    <div className="space-y-4">
                      {BELT_ORDER.map((belt, idx) => {
                        const histEntry = beltHistory.find(h => h.belt === belt);
                        const isCurrent = athlete?.belt === belt;
                        const isPast = currentBeltIdx > idx;
                        const beltStyle = BELT_COLORS[belt] || { bg: 'bg-navy-100', text: 'text-navy-700', dot: 'bg-navy-400' };
                        return (
                          <div key={belt} className={`relative flex items-center gap-4 pl-10 ${!isPast && !isCurrent ? 'opacity-40' : ''}`}>
                            <div className={`absolute left-2.5 w-3 h-3 rounded-full border-2 border-white ${isCurrent ? beltStyle.dot + ' ring-2 ring-offset-1 ring-primary-400' : isPast ? beltStyle.dot : 'bg-navy-200'}`} />
                            <div className={`flex-1 p-3.5 rounded-xl border transition-all ${isCurrent ? 'border-primary-200 bg-primary-50' : isPast ? 'border-navy-100 bg-white' : 'border-navy-100 bg-navy-50/50'}`}>
                              <div className="flex items-center justify-between gap-3 flex-wrap">
                                <div className="flex items-center gap-2">
                                  <span className={`w-4 h-4 rounded-full ${beltStyle.dot}`} />
                                  <span className={`text-sm font-700 ${isCurrent ? 'text-primary-700' : 'text-navy-700'}`}>
                                    Ceinture {belt}
                                    {isCurrent && <span className="ml-2 text-xs font-600 text-primary-500">(Actuelle)</span>}
                                  </span>
                                </div>
                                {histEntry && (
                                  <div className="flex items-center gap-3 text-xs text-navy-400">
                                    {histEntry.exam_date && <span className="flex items-center gap-1"><Calendar size={11} />{new Date(histEntry.exam_date).toLocaleDateString('fr-FR')}</span>}
                                    {histEntry.certified_by && <span className="flex items-center gap-1"><User size={11} />{histEntry.certified_by}</span>}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Belt history table */}
                {beltHistory.length > 0 && (
                  <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
                    <div className="px-5 py-4 border-b border-navy-100">
                      <h2 className="font-700 text-navy-800">Historique des passages de grade</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead className="bg-navy-50">
                          <tr>
                            {['Grade obtenu', 'Date d\'examen', 'Certifié par', 'Notes'].map(h => (
                              <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-50">
                          {beltHistory.map(h => {
                            const bs = BELT_COLORS[h.belt] || { bg: 'bg-navy-100', text: 'text-navy-700', dot: 'bg-navy-400' };
                            return (
                              <tr key={h.id} className="hover:bg-navy-50/50">
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className={`w-3 h-3 rounded-full ${bs.dot}`} />
                                    <span className="text-sm font-600 text-navy-800">{h.belt}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-sm text-navy-600">{h.exam_date ? new Date(h.exam_date).toLocaleDateString('fr-FR') : '—'}</td>
                                <td className="px-4 py-3 text-sm text-navy-600">{h.certified_by || '—'}</td>
                                <td className="px-4 py-3 text-xs text-navy-400">{(h as any).notes || '—'}</td>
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

            {/* ── RANKINGS ── */}
            {activeTab === 'rankings' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {[
                    { title: 'Classements Kyorugi', data: kyorugiRankings, color: 'text-primary-600', icon: <Swords size={16} className="text-primary-500" /> },
                    { title: 'Classements Poomsae', data: poomsaeRankings, color: 'text-amber-600', icon: <Star size={16} className="text-amber-500" /> },
                    { title: 'Classements Casse', data: casseRankings, color: 'text-purple-600', icon: <Target size={16} className="text-purple-500" /> },
                  ].map((section) => (
                    <div key={section.title} className="bg-white rounded-xl border border-navy-100 overflow-hidden">
                      <div className="px-5 py-4 border-b border-navy-100 flex items-center gap-2">
                        {section.icon}
                        <h2 className="font-700 text-navy-800">{section.title}</h2>
                      </div>
                      <div className="divide-y divide-navy-50">
                        {section.data.slice(0, 8).map((entry) => (
                          <div key={entry.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-navy-50/50 transition-colors">
                            <div className="min-w-0">
                              <p className="text-sm font-600 text-navy-800 truncate">{entry.competition_name}</p>
                              <p className="text-xs text-navy-400 mt-0.5">{entry.category} · {new Date(entry.competition_date).toLocaleDateString('fr-FR')}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {entry.rank_position && (
                                <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-800 ${entry.rank_position === 1 ? 'bg-amber-400 text-white' : entry.rank_position === 2 ? 'bg-slate-300 text-white' : entry.rank_position === 3 ? 'bg-amber-700 text-white' : 'bg-navy-100 text-navy-600'}`}>
                                  {entry.rank_position}
                                </span>
                              )}
                              <span className={`text-sm font-700 ${section.color}`}>{entry.result}</span>
                            </div>
                          </div>
                        ))}
                        {section.data.length === 0 && (
                          <div className="px-5 py-8 text-center text-sm text-navy-400">Aucun classement disponible</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Personal best summary */}
                <div className="bg-white rounded-xl border border-navy-100 p-5">
                  <h2 className="font-700 text-navy-800 mb-4">Palmarès personnel</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {[
                      { medal: '🥇', label: '1ère place', count: competitionEntries.filter(e => e.rank_position === 1).length, color: 'bg-amber-50 border-amber-200' },
                      { medal: '🥈', label: '2ème place', count: competitionEntries.filter(e => e.rank_position === 2).length, color: 'bg-slate-50 border-slate-200' },
                      { medal: '🥉', label: '3ème place', count: competitionEntries.filter(e => e.rank_position === 3).length, color: 'bg-amber-50/50 border-amber-100' },
                    ].map((item) => (
                      <div key={item.label} className={`flex items-center gap-4 p-4 rounded-xl border ${item.color}`}>
                        <span className="text-3xl">{item.medal}</span>
                        <div>
                          <p className="text-2xl font-800 text-navy-800">{item.count}</p>
                          <p className="text-xs text-navy-500">{item.label}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
