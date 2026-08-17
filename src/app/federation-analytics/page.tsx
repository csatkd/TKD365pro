'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Cell, PieChart, Pie, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Legend,
} from 'recharts';
import { Trophy, Users, Target, Activity, TrendingUp, TrendingDown, Minus, Medal, Zap, BarChart2, MapPin, ChevronUp, ChevronDown, Award, Shield, Star, Layers, Globe,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Data ─────────────────────────────────────────────────────────────────────

const kpiCards = [
  { label: 'Compétitions Actives', value: '22', sub: 'saison 2025-26', trend: 'up', delta: '+4 vs S-1', icon: Trophy, color: '#f59e0b', bg: 'from-amber-500/10 to-amber-600/5', border: 'border-amber-500/20' },
  { label: 'Athlètes Licenciés', value: '4 812', sub: 'toutes catégories', trend: 'up', delta: '+312 (+6.9%)', icon: Users, color: '#3b82f6', bg: 'from-blue-500/10 to-blue-600/5', border: 'border-blue-500/20' },
  { label: 'Bouts Disputés', value: '9 347', sub: 'cumul saison', trend: 'up', delta: '+1 204 vs S-1', icon: Zap, color: '#8b5cf6', bg: 'from-violet-500/10 to-violet-600/5', border: 'border-violet-500/20' },
  { label: 'Taux de Participation', value: '89.4%', sub: 'présents / inscrits', trend: 'up', delta: '+2.1 pts', icon: Target, color: '#10b981', bg: 'from-emerald-500/10 to-emerald-600/5', border: 'border-emerald-500/20' },
  { label: 'Clubs Actifs', value: '148', sub: 'sur 162 affiliés', trend: 'neutral', delta: '91.4% actifs', icon: Shield, color: '#f97316', bg: 'from-orange-500/10 to-orange-600/5', border: 'border-orange-500/20' },
  { label: 'Médailles Décernées', value: '2 184', sub: 'or / argent / bronze', trend: 'up', delta: '+287 vs S-1', icon: Medal, color: '#ec4899', bg: 'from-pink-500/10 to-pink-600/5', border: 'border-pink-500/20' },
];

const boutEngagementMonthly = [
  { mois: 'Oct 25', kyorugi: 842, poomsae: 312, total: 1154, avgDuration: 4.2, finishes: 68 },
  { mois: 'Nov 25', kyorugi: 1124, poomsae: 487, total: 1611, avgDuration: 4.5, finishes: 94 },
  { mois: 'Déc 25', kyorugi: 612, poomsae: 198, total: 810, avgDuration: 4.1, finishes: 41 },
  { mois: 'Jan 26', kyorugi: 1387, poomsae: 564, total: 1951, avgDuration: 4.7, finishes: 112 },
  { mois: 'Fév 26', kyorugi: 1542, poomsae: 621, total: 2163, avgDuration: 4.6, finishes: 128 },
  { mois: 'Mar 26', kyorugi: 1698, poomsae: 712, total: 2410, avgDuration: 4.8, finishes: 147 },
  { mois: 'Avr 26', kyorugi: 1143, poomsae: 505, total: 1648, avgDuration: 4.4, finishes: 98 },
];

const boutOutcomeBreakdown = [
  { name: 'Points', value: 58, color: '#3b82f6' },
  { name: 'Pénalités', value: 22, color: '#f97316' },
  { name: 'Abandon', value: 9, color: '#ef4444' },
  { name: 'Supériorité', value: 7, color: '#8b5cf6' },
  { name: 'Autre', value: 4, color: '#94a3b8' },
];

const avgScoreByCategory = [
  { cat: 'U12', kyorugi: 14.2, poomsae: 7.4 },
  { cat: 'U14', kyorugi: 18.7, poomsae: 7.8 },
  { cat: 'U16', kyorugi: 22.4, poomsae: 8.1 },
  { cat: 'U18', kyorugi: 26.1, poomsae: 8.3 },
  { cat: 'Senior', kyorugi: 31.8, poomsae: 8.6 },
  { cat: 'Vétéran', kyorugi: 19.3, poomsae: 8.0 },
];

const progressionTrends = [
  { mois: 'Oct 25', passages: 87, reçus: 78, taux: 89.7, nouveaux: 124 },
  { mois: 'Nov 25', passages: 124, reçus: 108, taux: 87.1, nouveaux: 98 },
  { mois: 'Déc 25', passages: 68, reçus: 57, taux: 83.8, nouveaux: 67 },
  { mois: 'Jan 26', passages: 143, reçus: 128, taux: 89.5, nouveaux: 142 },
  { mois: 'Fév 26', passages: 178, reçus: 156, taux: 87.6, nouveaux: 187 },
  { mois: 'Mar 26', passages: 214, reçus: 192, taux: 89.7, nouveaux: 213 },
  { mois: 'Avr 26', passages: 233, reçus: 208, taux: 89.3, nouveaux: 198 },
];

const beltDistribution = [
  { belt: 'Blanche', color: '#e2e8f0', athletes: 1840, pct: 38.2 },
  { belt: 'Jaune', color: '#fde047', athletes: 1420, pct: 29.5 },
  { belt: 'Orange', color: '#fb923c', athletes: 1180, pct: 24.5 },
  { belt: 'Verte', color: '#4ade80', athletes: 980, pct: 20.4 },
  { belt: 'Bleue', color: '#60a5fa', athletes: 760, pct: 15.8 },
  { belt: 'Rouge', color: '#f87171', athletes: 540, pct: 11.2 },
  { belt: 'Noire', color: '#1e293b', athletes: 320, pct: 6.6 },
];

const athleteRetentionData = [
  { annee: '2022', inscrits: 3240, reinscrits: 2680, taux: 82.7 },
  { annee: '2023', inscrits: 3680, reinscrits: 3124, taux: 84.9 },
  { annee: '2024', inscrits: 4180, reinscrits: 3612, taux: 86.4 },
  { annee: '2025', inscrits: 4500, reinscrits: 3960, taux: 88.0 },
  { annee: '2026', inscrits: 4812, reinscrits: 4320, taux: 89.8 },
];

const regionalData = [
  { region: 'Grand Tunis', clubs: 38, athletes: 1248, medals: 312, bouts: 2847, score: 96, color: '#f59e0b', intensity: 1.0 },
  { region: 'Sfax', clubs: 22, athletes: 724, medals: 187, bouts: 1642, score: 88, color: '#3b82f6', intensity: 0.82 },
  { region: 'Sousse', clubs: 18, athletes: 612, medals: 148, bouts: 1384, score: 84, color: '#8b5cf6', intensity: 0.74 },
  { region: 'Bizerte / Nord', clubs: 14, athletes: 487, medals: 112, bouts: 1087, score: 79, color: '#10b981', intensity: 0.65 },
  { region: 'Cap Bon / Nabeul', clubs: 12, athletes: 398, medals: 89, bouts: 876, score: 74, color: '#f97316', intensity: 0.58 },
  { region: 'Centre / Monastir', clubs: 16, athletes: 521, medals: 124, bouts: 1142, score: 81, color: '#ec4899', intensity: 0.70 },
  { region: 'Sud-Ouest / Gafsa', clubs: 10, athletes: 312, medals: 64, bouts: 687, score: 68, color: '#06b6d4', intensity: 0.50 },
  { region: 'Sud / Gabès', clubs: 8, athletes: 248, medals: 48, bouts: 542, score: 62, color: '#84cc16', intensity: 0.42 },
  { region: 'Nord-Ouest / Béja', clubs: 6, athletes: 187, medals: 34, bouts: 412, score: 56, color: '#a78bfa', intensity: 0.35 },
  { region: 'Kef / Siliana', clubs: 4, athletes: 75, medals: 14, bouts: 228, score: 44, color: '#94a3b8', intensity: 0.22 },
];

const radarMetrics = [
  { metric: 'Participation', A: 89, B: 72, fullMark: 100 },
  { metric: 'Médailles', A: 84, B: 68, fullMark: 100 },
  { metric: 'Rétention', A: 91, B: 74, fullMark: 100 },
  { metric: 'Progression', A: 87, B: 71, fullMark: 100 },
  { metric: 'Engagement', A: 93, B: 78, fullMark: 100 },
  { metric: 'Clubs Actifs', A: 88, B: 65, fullMark: 100 },
];

const topAthletes = [
  { rank: 1, name: 'Yassine Trabelsi', club: 'Étoile Tunis', cat: 'Senior -80kg', medals: 8, winRate: 91.2, trend: 'up' },
  { rank: 2, name: 'Amira Belhaj', club: 'Académie Sfax', cat: 'Senior -57kg', medals: 7, winRate: 88.4, trend: 'up' },
  { rank: 3, name: 'Karim Mansouri', club: 'Sousse Champions', cat: 'U18 -73kg', medals: 6, winRate: 85.7, trend: 'neutral' },
  { rank: 4, name: 'Sana Khelifi', club: 'Bizerte Elite', cat: 'Senior -49kg', medals: 6, winRate: 84.1, trend: 'up' },
  { rank: 5, name: 'Mehdi Chaabane', club: 'Monastir TKD', cat: 'U18 -63kg', medals: 5, winRate: 82.9, trend: 'down' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const TrendIcon = ({ trend }: { trend: string }) => {
  if (trend === 'up') return <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />;
  if (trend === 'down') return <TrendingDown className="w-3.5 h-3.5 text-red-400" />;
  return <Minus className="w-3.5 h-3.5 text-slate-400" />;
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 shadow-xl text-xs">
      <p className="text-slate-300 font-medium mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.color }} className="font-semibold">{p.name}: {p.value}</p>
      ))}
    </div>
  );
};

// ─── Tabs ─────────────────────────────────────────────────────────────────────

type Tab = 'kpis' | 'bouts' | 'progression' | 'regions';

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'kpis', label: 'KPIs Compétition', icon: Trophy },
  { id: 'bouts', label: 'Engagement Bouts', icon: Zap },
  { id: 'progression', label: 'Progression Athlètes', icon: TrendingUp },
  { id: 'regions', label: 'Heatmap Régionale', icon: MapPin },
];

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FederationAnalyticsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('kpis');
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  if (!mounted) return null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <TopBar />

      {/* Header */}
      <div className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/20">
                <BarChart2 className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white tracking-tight">Analytics Fédération</h1>
                <p className="text-xs text-slate-400">Tableau de bord analytique — Saison 2025-26</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Données en direct
              </span>
              <span className="text-xs text-slate-500">Mis à jour: Avr 2026</span>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-4">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    activeTab === tab.id
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30' :'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── TAB: KPIs ── */}
        {activeTab === 'kpis' && (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              {kpiCards.map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div key={kpi.label} className={`bg-gradient-to-br ${kpi.bg} border ${kpi.border} rounded-xl p-4 flex flex-col gap-2`}>
                    <div className="flex items-center justify-between">
                      <Icon className="w-4 h-4" style={{ color: kpi.color }} />
                      <span className={`text-xs font-medium flex items-center gap-0.5 ${
                        kpi.trend === 'up' ? 'text-emerald-400' : kpi.trend === 'down' ? 'text-red-400' : 'text-slate-400'
                      }`}>
                        {kpi.trend === 'up' ? <ChevronUp className="w-3 h-3" /> : kpi.trend === 'down' ? <ChevronDown className="w-3 h-3" /> : null}
                        {kpi.delta}
                      </span>
                    </div>
                    <div>
                      <p className="text-xl font-bold text-white leading-none">{kpi.value}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{kpi.label}</p>
                      <p className="text-xs text-slate-500">{kpi.sub}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Charts row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Competitions par mois */}
              <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-400" />
                  Bouts disputés par mois
                </h3>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={boutEngagementMonthly} barGap={2}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="kyorugi" name="Kyorugi" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="poomsae" name="Poomsae" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Outcome breakdown */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Target className="w-4 h-4 text-violet-400" />
                  Résultats des bouts
                </h3>
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie data={boutOutcomeBreakdown} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                      {boutOutcomeBreakdown.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: any) => `${v}%`} contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="grid grid-cols-2 gap-1 mt-2">
                  {boutOutcomeBreakdown.map((item) => (
                    <div key={item.name} className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: item.color }} />
                      <span className="text-xs text-slate-400">{item.name}</span>
                      <span className="text-xs font-semibold text-white ml-auto">{item.value}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Score moyen + Radar */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-400" />
                  Score moyen par catégorie d'âge
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={avgScoreByCategory} layout="vertical" barGap={3}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="cat" type="category" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} width={50} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="kyorugi" name="Kyorugi" fill="#3b82f6" radius={[0, 3, 3, 0]} />
                    <Bar dataKey="poomsae" name="Poomsae" fill="#8b5cf6" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-400" />
                  Radar de performance fédérale
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <RadarChart data={radarMetrics}>
                    <PolarGrid stroke="#1e293b" />
                    <PolarAngleAxis dataKey="metric" tick={{ fill: '#64748b', fontSize: 10 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: '#475569', fontSize: 9 }} />
                    <Radar name="2025-26" dataKey="A" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.2} />
                    <Radar name="2024-25" dataKey="B" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.15} />
                    <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top Athletes */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400" />
                Top 5 Athlètes — Saison en cours
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800">
                      {['#', 'Athlète', 'Club', 'Catégorie', 'Médailles', 'Win Rate', 'Tendance'].map((h) => (
                        <th key={h} className="text-left text-slate-500 font-medium py-2 px-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {topAthletes.map((a) => (
                      <tr key={a.rank} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                        <td className="py-2.5 px-3">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${
                            a.rank === 1 ? 'bg-amber-500/20 text-amber-400' :
                            a.rank === 2 ? 'bg-slate-400/20 text-slate-300' :
                            a.rank === 3 ? 'bg-orange-700/20 text-orange-400' : 'bg-slate-800 text-slate-400'
                          }`}>{a.rank}</span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-white">{a.name}</td>
                        <td className="py-2.5 px-3 text-slate-400">{a.club}</td>
                        <td className="py-2.5 px-3 text-slate-400">{a.cat}</td>
                        <td className="py-2.5 px-3">
                          <span className="flex items-center gap-1 text-amber-400 font-semibold">
                            <Medal className="w-3 h-3" />{a.medals}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-emerald-400 font-semibold">{a.winRate}%</span>
                        </td>
                        <td className="py-2.5 px-3"><TrendIcon trend={a.trend} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* ── TAB: BOUTS ── */}
        {activeTab === 'bouts' && (
          <>
            {/* Engagement summary cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Total Bouts', value: '9 347', icon: Zap, color: '#8b5cf6', delta: '+14.8%' },
                { label: 'Durée Moy. Bout', value: '4.5 min', icon: Activity, color: '#3b82f6', delta: '+0.3 min' },
                { label: 'Finishes Directes', value: '688', icon: Target, color: '#f59e0b', delta: '7.4% des bouts' },
                { label: 'Taux Complétion', value: '96.2%', icon: Trophy, color: '#10b981', delta: '+1.1 pts' },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Icon className="w-4 h-4" style={{ color: c.color }} />
                      <span className="text-xs text-slate-400">{c.label}</span>
                    </div>
                    <p className="text-2xl font-bold text-white">{c.value}</p>
                    <p className="text-xs text-emerald-400 mt-0.5">{c.delta}</p>
                  </div>
                );
              })}
            </div>

            {/* Monthly trend */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Activity className="w-4 h-4 text-violet-400" />
                Évolution mensuelle des bouts — Kyorugi vs Poomsae
              </h3>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={boutEngagementMonthly}>
                  <defs>
                    <linearGradient id="kyorugiGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="poomsaeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area type="monotone" dataKey="kyorugi" name="Kyorugi" stroke="#3b82f6" fill="url(#kyorugiGrad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="poomsae" name="Poomsae" stroke="#8b5cf6" fill="url(#poomsaeGrad)" strokeWidth={2} />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Finishes + Avg Duration */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  Finishes directes par mois
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={boutEngagementMonthly}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="finishes" name="Finishes" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-blue-400" />
                  Durée moyenne des bouts (min)
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={boutEngagementMonthly}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[3.5, 5.5]} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Line type="monotone" dataKey="avgDuration" name="Durée moy." stroke="#3b82f6" strokeWidth={2.5} dot={{ fill: '#3b82f6', r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Outcome breakdown detail */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-400" />
                Répartition des issues de bouts
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {boutOutcomeBreakdown.map((item) => (
                  <div key={item.name} className="bg-slate-800/50 rounded-xl p-4 text-center border border-slate-700/50">
                    <div className="w-10 h-10 rounded-full mx-auto mb-2 flex items-center justify-center" style={{ background: `${item.color}20`, border: `2px solid ${item.color}40` }}>
                      <span className="text-sm font-bold" style={{ color: item.color }}>{item.value}%</span>
                    </div>
                    <p className="text-xs text-slate-300 font-medium">{item.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{Math.round(9347 * item.value / 100)} bouts</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ── TAB: PROGRESSION ── */}
        {activeTab === 'progression' && (
          <>
            {/* Progression summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Passages de Grade', value: '1 047', icon: Star, color: '#f59e0b', delta: 'Saison 2025-26' },
                { label: 'Taux de Réussite', value: '88.6%', icon: Trophy, color: '#10b981', delta: '+1.2 pts vs S-1' },
                { label: 'Nouveaux Licenciés', value: '1 029', icon: Users, color: '#3b82f6', delta: '+21.4% vs S-1' },
                { label: 'Rétention Globale', value: '89.8%', icon: TrendingUp, color: '#8b5cf6', delta: '+1.8 pts vs S-1' },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Icon className="w-4 h-4" style={{ color: c.color }} />
                      <span className="text-xs text-slate-400">{c.label}</span>
                    </div>
                    <p className="text-2xl font-bold text-white">{c.value}</p>
                    <p className="text-xs text-emerald-400 mt-0.5">{c.delta}</p>
                  </div>
                );
              })}
            </div>

            {/* Progression timeline */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                Passages de grade — Tendance mensuelle
              </h3>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={progressionTrends}>
                  <defs>
                    <linearGradient id="passGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="recuGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area type="monotone" dataKey="passages" name="Passages" stroke="#f59e0b" fill="url(#passGrad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="reçus" name="Reçus" stroke="#10b981" fill="url(#recuGrad)" strokeWidth={2} />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Belt distribution */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-400" />
                  Distribution par ceinture
                </h3>
                <div className="space-y-2.5">
                  {beltDistribution.map((b) => (
                    <div key={b.belt} className="flex items-center gap-3">
                      <span className="w-14 text-xs text-slate-400 text-right">{b.belt}</span>
                      <div className="flex-1 h-5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full flex items-center justify-end pr-2 transition-all duration-700"
                          style={{ width: `${b.pct}%`, background: b.color === '#e2e8f0' ? '#94a3b8' : b.color }}
                        >
                          <span className="text-xs font-bold text-slate-900">{b.pct}%</span>
                        </div>
                      </div>
                      <span className="w-12 text-xs text-slate-400 text-right">{b.athletes.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Retention */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-400" />
                  Rétention des athlètes — Évolution annuelle
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={athleteRetentionData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="annee" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[75, 95]} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Line type="monotone" dataKey="taux" name="Taux rétention %" stroke="#3b82f6" strokeWidth={2.5} dot={{ fill: '#3b82f6', r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {athleteRetentionData.slice(-3).map((d) => (
                    <div key={d.annee} className="bg-slate-800/50 rounded-lg p-2 text-center">
                      <p className="text-xs text-slate-500">{d.annee}</p>
                      <p className="text-sm font-bold text-blue-400">{d.taux}%</p>
                      <p className="text-xs text-slate-500">{d.inscrits.toLocaleString()} licenciés</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Nouveaux licenciés */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Users className="w-4 h-4 text-violet-400" />
                Nouveaux licenciés par mois
              </h3>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={progressionTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="nouveaux" name="Nouveaux licenciés" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}

        {/* ── TAB: REGIONS ── */}
        {activeTab === 'regions' && (
          <>
            {/* Region summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Régions Actives', value: '10 / 10', icon: Globe, color: '#f59e0b', delta: '100% couverture' },
                { label: 'Clubs par Région', value: '14.8 moy.', icon: Shield, color: '#3b82f6', delta: 'min 4 — max 38' },
                { label: 'Athlètes / Région', value: '481 moy.', icon: Users, color: '#10b981', delta: 'Grand Tunis: 1 248' },
                { label: 'Score Régional Moy.', value: '73.2 / 100', icon: BarChart2, color: '#8b5cf6', delta: '+4.1 pts vs S-1' },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Icon className="w-4 h-4" style={{ color: c.color }} />
                      <span className="text-xs text-slate-400">{c.label}</span>
                    </div>
                    <p className="text-xl font-bold text-white">{c.value}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{c.delta}</p>
                  </div>
                );
              })}
            </div>

            {/* Heatmap grid */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-amber-400" />
                Heatmap de performance régionale
              </h3>
              <p className="text-xs text-slate-500 mb-4">Score composite: clubs actifs, athlètes, médailles, bouts disputés</p>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
                {regionalData.map((r) => (
                  <div
                    key={r.region}
                    className="relative rounded-xl p-4 border overflow-hidden cursor-pointer hover:scale-[1.02] transition-transform"
                    style={{
                      background: `linear-gradient(135deg, ${r.color}${Math.round(r.intensity * 25).toString(16).padStart(2, '0')} 0%, ${r.color}08 100%)`,
                      borderColor: `${r.color}30`,
                    }}
                  >
                    {/* Intensity indicator */}
                    <div className="absolute top-2 right-2 w-2 h-2 rounded-full" style={{ background: r.color, opacity: r.intensity }} />
                    <div className="mb-2">
                      <p className="text-xs font-semibold text-white leading-tight">{r.region}</p>
                    </div>
                    <div className="text-2xl font-black mb-1" style={{ color: r.color }}>{r.score}</div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full mb-2">
                      <div className="h-full rounded-full" style={{ width: `${r.score}%`, background: r.color }} />
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
                      <span className="text-slate-500">Clubs</span>
                      <span className="text-slate-300 font-medium text-right">{r.clubs}</span>
                      <span className="text-slate-500">Athlètes</span>
                      <span className="text-slate-300 font-medium text-right">{r.athletes}</span>
                      <span className="text-slate-500">Médailles</span>
                      <span className="text-slate-300 font-medium text-right">{r.medals}</span>
                      <span className="text-slate-500">Bouts</span>
                      <span className="text-slate-300 font-medium text-right">{r.bouts}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Regional bar comparison */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-400" />
                  Athlètes par région
                </h3>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={regionalData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="region" type="category" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} width={110} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="athletes" name="Athlètes" radius={[0, 4, 4, 0]}>
                      {regionalData.map((r, i) => <Cell key={i} fill={r.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Medal className="w-4 h-4 text-amber-400" />
                  Médailles par région
                </h3>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={regionalData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="region" type="category" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} width={110} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="medals" name="Médailles" radius={[0, 4, 4, 0]}>
                      {regionalData.map((r, i) => <Cell key={i} fill={r.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Regional table */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-slate-400" />
                Classement régional détaillé
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800">
                      {['Rang', 'Région', 'Clubs', 'Athlètes', 'Médailles', 'Bouts', 'Score', 'Intensité'].map((h) => (
                        <th key={h} className="text-left text-slate-500 font-medium py-2 px-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...regionalData].sort((a, b) => b.score - a.score).map((r, idx) => (
                      <tr key={r.region} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                        <td className="py-2.5 px-3">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${
                            idx === 0 ? 'bg-amber-500/20 text-amber-400' :
                            idx === 1 ? 'bg-slate-400/20 text-slate-300' :
                            idx === 2 ? 'bg-orange-700/20 text-orange-400' : 'bg-slate-800 text-slate-400'
                          }`}>{idx + 1}</span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-white">{r.region}</td>
                        <td className="py-2.5 px-3 text-slate-300">{r.clubs}</td>
                        <td className="py-2.5 px-3 text-slate-300">{r.athletes.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-amber-400 font-semibold">{r.medals}</td>
                        <td className="py-2.5 px-3 text-slate-300">{r.bouts.toLocaleString()}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold" style={{ color: r.color }}>{r.score}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="w-20 h-2 bg-slate-800 rounded-full">
                            <div className="h-full rounded-full" style={{ width: `${r.intensity * 100}%`, background: r.color }} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
