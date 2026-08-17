'use client';
import React, { useState, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts';
import { TrendingUp, TrendingDown, Users, Trophy, Target, Medal, Download, FileText, BarChart3, Activity, RefreshCw, Printer, Shield, Star, Award, ArrowUpRight, ArrowDownRight,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'performance' | 'competitions' | 'engagement' | 'exports';
type Period = '3m' | '6m' | '12m' | 'all';

// ─── Mock Data ────────────────────────────────────────────────────────────────

const ATHLETE_PERFORMANCE_MONTHLY = [
  { mois: 'Oct 25', inscrits: 4320, actifs: 3840, medailles: 187, taux_victoire: 52.4, passages_grade: 87 },
  { mois: 'Nov 25', inscrits: 4450, actifs: 3960, medailles: 214, taux_victoire: 54.1, passages_grade: 124 },
  { mois: 'Déc 25', inscrits: 4380, actifs: 3720, medailles: 142, taux_victoire: 51.8, passages_grade: 68 },
  { mois: 'Jan 26', inscrits: 4580, actifs: 4120, medailles: 268, taux_victoire: 55.3, passages_grade: 143 },
  { mois: 'Fév 26', inscrits: 4680, actifs: 4240, medailles: 312, taux_victoire: 57.2, passages_grade: 178 },
  { mois: 'Mar 26', inscrits: 4750, actifs: 4380, medailles: 347, taux_victoire: 58.6, passages_grade: 214 },
  { mois: 'Avr 26', inscrits: 4812, actifs: 4420, medailles: 298, taux_victoire: 56.9, passages_grade: 233 },
];

const COMPETITION_ANALYTICS = [
  { mois: 'Oct 25', competitions: 3, participants: 1240, bouts: 842, finishes: 68, taux_participation: 87.4 },
  { mois: 'Nov 25', competitions: 5, participants: 1680, bouts: 1124, finishes: 94, taux_participation: 89.1 },
  { mois: 'Déc 25', competitions: 2, participants: 820, bouts: 612, finishes: 41, taux_participation: 85.6 },
  { mois: 'Jan 26', competitions: 6, participants: 2140, bouts: 1387, finishes: 112, taux_participation: 90.2 },
  { mois: 'Fév 26', competitions: 7, participants: 2380, bouts: 1542, finishes: 128, taux_participation: 91.4 },
  { mois: 'Mar 26', competitions: 8, participants: 2640, bouts: 1698, finishes: 147, taux_participation: 92.1 },
  { mois: 'Avr 26', competitions: 5, participants: 1820, bouts: 1143, finishes: 98, taux_participation: 89.4 },
];

const DISCIPLINE_BREAKDOWN = [
  { name: 'Kyorugi', value: 58, color: '#f59e0b', athletes: 2790 },
  { name: 'Poomsae', value: 31, color: '#3b82f6', athletes: 1492 },
  { name: 'Cassé', value: 11, color: '#8b5cf6', athletes: 530 },
];

const ENGAGEMENT_METRICS = [
  { mois: 'Oct 25', nouveaux: 124, renouvellements: 3196, abandons: 48, retention: 82.7 },
  { mois: 'Nov 25', nouveaux: 98, renouvellements: 3352, abandons: 66, retention: 84.9 },
  { mois: 'Déc 25', nouveaux: 67, renouvellements: 3313, abandons: 134, retention: 83.2 },
  { mois: 'Jan 26', nouveaux: 142, renouvellements: 3438, abandons: 84, retention: 86.4 },
  { mois: 'Fév 26', nouveaux: 187, renouvellements: 3493, abandons: 75, retention: 87.8 },
  { mois: 'Mar 26', nouveaux: 213, renouvellements: 3567, abandons: 56, retention: 88.9 },
  { mois: 'Avr 26', nouveaux: 198, renouvellements: 3622, abandons: 48, retention: 89.8 },
];

const CLUB_PERFORMANCE = [
  { club: 'Club Étoile Tunis', athletes: 148, medailles: 42, competitions: 18, score: 96 },
  { club: 'Club Sfax TKD', athletes: 112, medailles: 31, competitions: 15, score: 88 },
  { club: 'Club Monastir Champ.', athletes: 98, medailles: 28, competitions: 14, score: 84 },
  { club: 'Club Sousse Elite', athletes: 87, medailles: 24, competitions: 12, score: 79 },
  { club: 'Club Bizerte TKD', athletes: 76, medailles: 19, competitions: 11, score: 74 },
  { club: 'Club Nabeul TKD', athletes: 64, medailles: 15, competitions: 9, score: 68 },
  { club: 'Club Gafsa TKD', athletes: 52, medailles: 11, competitions: 8, score: 61 },
  { club: 'Club Kairouan', athletes: 44, medailles: 8, competitions: 7, score: 55 },
];

const TOP_ATHLETES = [
  { name: 'Ahmed Ben Ali', club: 'Club Étoile Tunis', category: 'Senior -80kg', medailles: 8, victoires: 24, taux: 88.9, trend: 'up' },
  { name: 'Fatma Trabelsi', club: 'Club Sfax TKD', category: 'Senior -67kg', medailles: 7, victoires: 21, taux: 84.0, trend: 'up' },
  { name: 'Youssef Mansouri', club: 'Club Monastir', category: 'U21 -68kg', medailles: 6, victoires: 18, taux: 81.8, trend: 'neutral' },
  { name: 'Sarra Khelifi', club: 'Club Sousse Elite', category: 'U18 -49kg', medailles: 6, victoires: 17, taux: 80.9, trend: 'up' },
  { name: 'Karim Bouazizi', club: 'Club Bizerte TKD', category: 'U21 -74kg', medailles: 5, victoires: 15, taux: 78.9, trend: 'down' },
];

const REPORT_TEMPLATES = [
  { id: 'perf_annual', label: 'Rapport Annuel Performance', desc: 'Tendances athlètes, médailles, grades — saison complète', icon: TrendingUp, color: 'text-amber-500' },
  { id: 'comp_summary', label: 'Synthèse Compétitions', desc: 'Toutes compétitions, participants, résultats, bouts', icon: Trophy, color: 'text-blue-500' },
  { id: 'engagement_report', label: 'Rapport Engagement Membres', desc: 'Rétention, nouveaux membres, abandons, tendances', icon: Users, color: 'text-violet-500' },
  { id: 'club_rankings', label: 'Classement des Clubs', desc: 'Performance par club, médailles, participation', icon: Award, color: 'text-emerald-500' },
  { id: 'financial_overview', label: 'Vue Financière Fédération', desc: 'Frais collectés, règlements clubs, taux recouvrement', icon: BarChart3, color: 'text-rose-500' },
  { id: 'discipline_breakdown', label: 'Répartition par Discipline', desc: 'Kyorugi, Poomsae, Cassé — athlètes et résultats', icon: Target, color: 'text-orange-500' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtNum(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n);
}

function escapeCSV(v: unknown) {
  const s = v == null ? '' : String(v);
  return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCSV(rows: Record<string, unknown>[], filename: string) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(','), ...rows.map(r => headers.map(h => escapeCSV(r[h])).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function triggerPrint() {
  window.print();
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface KPICardProps {
  label: string;
  value: string;
  sub: string;
  delta: string;
  trend: 'up' | 'down' | 'neutral';
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
}

function KPICard({ label, value, sub, delta, trend, icon: Icon, color, bg, border }: KPICardProps) {
  return (
    <div className={`rounded-xl border ${border} bg-gradient-to-br ${bg} p-4 flex flex-col gap-2`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">{label}</span>
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `${color}18` }}>
          <Icon size={16} style={{ color }} />
        </div>
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-400">{sub}</span>
        <span className={`flex items-center gap-1 text-xs font-medium ${trend === 'up' ? 'text-emerald-400' : trend === 'down' ? 'text-red-400' : 'text-slate-400'}`}>
          {trend === 'up' ? <ArrowUpRight size={12} /> : trend === 'down' ? <ArrowDownRight size={12} /> : null}
          {delta}
        </span>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationReportingPage() {
  const [activeTab, setActiveTab] = useState<TabKey>('performance');
  const [period, setPeriod] = useState<Period>('6m');
  const [selectedReports, setSelectedReports] = useState<string[]>([]);

  const periodSlice = useMemo(() => {
    const map: Record<Period, number> = { '3m': 3, '6m': 6, '12m': 7, 'all': 7 };
    return map[period];
  }, [period]);

  const perfData = ATHLETE_PERFORMANCE_MONTHLY.slice(-periodSlice);
  const compData = COMPETITION_ANALYTICS.slice(-periodSlice);
  const engData = ENGAGEMENT_METRICS.slice(-periodSlice);

  const toggleReport = (id: string) => {
    setSelectedReports(prev => prev.includes(id) ? prev.filter(r => r !== id) : [...prev, id]);
  };

  const handleExportCSV = (type: string) => {
    if (type === 'performance') {
      downloadCSV(perfData as unknown as Record<string, unknown>[], 'rapport_performance.csv');
    } else if (type === 'competitions') {
      downloadCSV(compData as unknown as Record<string, unknown>[], 'rapport_competitions.csv');
    } else if (type === 'engagement') {
      downloadCSV(engData as unknown as Record<string, unknown>[], 'rapport_engagement.csv');
    } else if (type === 'clubs') {
      downloadCSV(CLUB_PERFORMANCE as unknown as Record<string, unknown>[], 'classement_clubs.csv');
    } else if (type === 'athletes') {
      downloadCSV(TOP_ATHLETES as unknown as Record<string, unknown>[], 'top_athletes.csv');
    }
  };

  const TABS: { key: TabKey; label: string; icon: React.ElementType }[] = [
    { key: 'performance', label: 'Performance Athlètes', icon: TrendingUp },
    { key: 'competitions', label: 'Analytics Compétitions', icon: Trophy },
    { key: 'engagement', label: 'Métriques Engagement', icon: Activity },
    { key: 'exports', label: 'Exports & Rapports', icon: Download },
  ];

  const kpis: KPICardProps[] = [
    { label: 'Athlètes Licenciés', value: '4 812', sub: 'toutes catégories', delta: '+312 (+6.9%)', trend: 'up', icon: Users, color: '#3b82f6', bg: 'from-blue-500/10 to-blue-600/5', border: 'border-blue-500/20' },
    { label: 'Compétitions Saison', value: '36', sub: 'oct 25 — avr 26', delta: '+4 vs S-1', trend: 'up', icon: Trophy, color: '#f59e0b', bg: 'from-amber-500/10 to-amber-600/5', border: 'border-amber-500/20' },
    { label: 'Médailles Décernées', value: '1 768', sub: 'cumul saison', delta: '+287 vs S-1', trend: 'up', icon: Medal, color: '#ec4899', bg: 'from-pink-500/10 to-pink-600/5', border: 'border-pink-500/20' },
    { label: 'Taux de Rétention', value: '89.8%', sub: 'membres actifs', delta: '+2.1 pts', trend: 'up', icon: Target, color: '#10b981', bg: 'from-emerald-500/10 to-emerald-600/5', border: 'border-emerald-500/20' },
    { label: 'Clubs Actifs', value: '148', sub: 'sur 162 affiliés', delta: '91.4% actifs', trend: 'neutral', icon: Shield, color: '#f97316', bg: 'from-orange-500/10 to-orange-600/5', border: 'border-orange-500/20' },
    { label: 'Passages de Grade', value: '1 047', sub: 'réussis cette saison', delta: '+18.4%', trend: 'up', icon: Star, color: '#8b5cf6', bg: 'from-violet-500/10 to-violet-600/5', border: 'border-violet-500/20' },
  ];

  return (
    <div className="min-h-screen bg-navy-950">
      <TopBar />

      {/* Header */}
      <div className="bg-gradient-to-br from-navy-900 via-navy-800 to-navy-900 border-b border-navy-700">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {/* Title + KPIs */}
          <div className="flex flex-col gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-800 text-white">Rapports Fédération</h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">Performance athlètes · Analytics compétitions · Engagement membres</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <KPICard label="Athlètes licenciés" value="4 812" sub="Saison 2025–2026" delta="+12.4%" trend="up" icon={Users} color="#10b981" bg="from-emerald-900/40 to-emerald-800/20" border="border-emerald-700/30" />
              <KPICard label="Compétitions" value="36" sub="Cette saison" delta="+8" trend="up" icon={Trophy} color="#f59e0b" bg="from-amber-900/40 to-amber-800/20" border="border-amber-700/30" />
              <KPICard label="Médailles décernées" value="1 247" sub="Toutes disciplines" delta="+18%" trend="up" icon={Medal} color="#3b82f6" bg="from-blue-900/40 to-blue-800/20" border="border-blue-700/30" />
              <KPICard label="Taux de rétention" value="86.7%" sub="Moyenne saison" delta="+4.1pt" trend="up" icon={Target} color="#8b5cf6" bg="from-violet-900/40 to-violet-800/20" border="border-violet-700/30" />
            </div>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="sticky top-0 z-30 bg-navy-900 border-b border-navy-700">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex gap-1 overflow-x-auto scrollbar-hide py-2">
            {TABS.map(t => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-600 whitespace-nowrap flex-shrink-0 transition-all ${activeTab === t.key ? 'bg-primary-600 text-white' : 'text-slate-400 hover:text-white hover:bg-navy-800'}`}
              >
                <t.icon size={14} />
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Rapports Fédération</h1>
            <p className="text-sm text-slate-400 mt-1">Tableau de bord analytique pour la direction fédérale — saison 2025-26</p>
          </div>
          <div className="flex items-center gap-3">
            {/* Period selector */}
            <div className="flex items-center gap-1 bg-navy-800 border border-navy-700 rounded-lg p-1">
              {(['3m', '6m', '12m', 'all'] as Period[]).map(p => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${period === p ? 'bg-primary-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  {p === 'all' ? 'Tout' : p}
                </button>
              ))}
            </div>
            <button
              onClick={triggerPrint}
              className="flex items-center gap-2 px-3 py-2 bg-navy-800 border border-navy-700 rounded-lg text-sm text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            >
              <Printer size={15} />
              <span className="hidden sm:inline">Imprimer</span>
            </button>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
          {kpis.map(k => <KPICard key={k.label} {...k} />)}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-navy-900 border border-navy-700 rounded-xl p-1 mb-6 overflow-x-auto">
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${activeTab === t.key ? 'bg-primary-600 text-white shadow-lg' : 'text-slate-400 hover:text-white hover:bg-navy-800'}`}
            >
              <t.icon size={15} />
              {t.label}
            </button>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════════════
            TAB: PERFORMANCE ATHLÈTES
        ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'performance' && (
          <div className="space-y-6">
            {/* Charts row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Athlete growth */}
              <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Évolution des Licenciés</h3>
                    <p className="text-xs text-slate-400">Actifs vs inscrits</p>
                  </div>
                  <button onClick={() => handleExportCSV('performance')} className="flex items-center gap-1.5 px-2.5 py-1.5 bg-navy-800 border border-navy-700 rounded-lg text-xs text-slate-300 hover:text-white transition-colors">
                    <Download size={12} /> CSV
                  </button>
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={perfData}>
                    <defs>
                      <linearGradient id="gradInscrits" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="gradActifs" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} />
                    <Area type="monotone" dataKey="inscrits" name="Inscrits" stroke="#3b82f6" fill="url(#gradInscrits)" strokeWidth={2} dot={false} />
                    <Area type="monotone" dataKey="actifs" name="Actifs" stroke="#10b981" fill="url(#gradActifs)" strokeWidth={2} dot={false} />
                    <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Win rate & medals */}
              <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Taux de Victoire & Médailles</h3>
                    <p className="text-xs text-slate-400">Tendances mensuelles</p>
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={perfData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="left" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} />
                    <Line yAxisId="left" type="monotone" dataKey="taux_victoire" name="Taux victoire (%)" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3, fill: '#f59e0b' }} />
                    <Line yAxisId="right" type="monotone" dataKey="medailles" name="Médailles" stroke="#ec4899" strokeWidth={2} dot={{ r: 3, fill: '#ec4899' }} />
                    <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Grade passages + discipline breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-navy-900 border border-navy-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Passages de Grade Mensuels</h3>
                    <p className="text-xs text-slate-400">Nombre de passages réussis</p>
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={perfData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} />
                    <Bar dataKey="passages_grade" name="Passages grade" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-1">Répartition Disciplines</h3>
                <p className="text-xs text-slate-400 mb-4">Part des athlètes par discipline</p>
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie data={DISCIPLINE_BREAKDOWN} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                      {DISCIPLINE_BREAKDOWN.map((d, i) => <Cell key={i} fill={d.color} />)}
                    </Pie>
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} formatter={(v) => [`${v}%`]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-2 mt-2">
                  {DISCIPLINE_BREAKDOWN.map(d => (
                    <div key={d.name} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full" style={{ background: d.color }} />
                        <span className="text-slate-300">{d.name}</span>
                      </div>
                      <span className="text-slate-400">{fmtNum(d.athletes)} ({d.value}%)</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Top athletes table */}
            <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Top Athlètes — Saison</h3>
                  <p className="text-xs text-slate-400">Classés par médailles et taux de victoire</p>
                </div>
                <button onClick={() => handleExportCSV('athletes')} className="flex items-center gap-1.5 px-2.5 py-1.5 bg-navy-800 border border-navy-700 rounded-lg text-xs text-slate-300 hover:text-white transition-colors">
                  <Download size={12} /> CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-700">
                      <th className="text-left py-2 px-3 text-xs font-medium text-slate-400">#</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-slate-400">Athlète</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-slate-400">Club</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-slate-400">Catégorie</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-slate-400">Médailles</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-slate-400">Victoires</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-slate-400">Taux</th>
                      <th className="text-center py-2 px-3 text-xs font-medium text-slate-400">Tendance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {TOP_ATHLETES.map((a, i) => (
                      <tr key={a.name} className="border-b border-navy-800 hover:bg-navy-800/50 transition-colors">
                        <td className="py-3 px-3 text-slate-400 font-mono text-xs">{i + 1}</td>
                        <td className="py-3 px-3 font-medium text-white">{a.name}</td>
                        <td className="py-3 px-3 text-slate-400 text-xs">{a.club}</td>
                        <td className="py-3 px-3 text-slate-400 text-xs">{a.category}</td>
                        <td className="py-3 px-3 text-right">
                          <span className="inline-flex items-center gap-1 text-amber-400 font-semibold text-xs">
                            <Medal size={11} /> {a.medailles}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right text-slate-300 text-xs">{a.victoires}</td>
                        <td className="py-3 px-3 text-right text-emerald-400 font-medium text-xs">{a.taux}%</td>
                        <td className="py-3 px-3 text-center">
                          {a.trend === 'up' ? <TrendingUp size={14} className="text-emerald-400 mx-auto" /> : a.trend === 'down' ? <TrendingDown size={14} className="text-red-400 mx-auto" /> : <span className="text-slate-500 text-xs">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            TAB: ANALYTICS COMPÉTITIONS
        ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'competitions' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Competitions & participants */}
              <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Compétitions & Participants</h3>
                    <p className="text-xs text-slate-400">Évolution mensuelle</p>
                  </div>
                  <button onClick={() => handleExportCSV('competitions')} className="flex items-center gap-1.5 px-2.5 py-1.5 bg-navy-800 border border-navy-700 rounded-lg text-xs text-slate-300 hover:text-white transition-colors">
                    <Download size={12} /> CSV
                  </button>
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={compData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="left" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} />
                    <Bar yAxisId="left" dataKey="participants" name="Participants" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="right" dataKey="competitions" name="Compétitions" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Bouts & finishes */}
              <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Bouts Disputés & Finishes</h3>
                    <p className="text-xs text-slate-400">Volume et qualité des matchs</p>
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={compData}>
                    <defs>
                      <linearGradient id="gradBouts" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} />
                    <Area type="monotone" dataKey="bouts" name="Bouts" stroke="#8b5cf6" fill="url(#gradBouts)" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="finishes" name="Finishes" stroke="#ec4899" strokeWidth={2} dot={{ r: 3, fill: '#ec4899' }} />
                    <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Participation rate */}
            <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Taux de Participation aux Compétitions</h3>
                  <p className="text-xs text-slate-400">Présents / Inscrits (%)</p>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={compData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[80, 95]} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} formatter={(v) => [`${v}%`]} />
                  <Line type="monotone" dataKey="taux_participation" name="Taux participation" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4, fill: '#10b981' }} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Club rankings table */}
            <div className="bg-navy-900 border border-navy-700 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between p-4 sm:p-5 border-b border-navy-700">
                <div>
                  <h3 className="text-sm font-semibold text-white">Classement des Clubs</h3>
                  <p className="text-xs text-slate-400">Performance composite — saison 2025–2026</p>
                </div>
                <button onClick={() => handleExportCSV('clubs')} className="flex items-center gap-1.5 px-2.5 py-1.5 bg-navy-800 border border-navy-700 rounded-lg text-xs text-slate-300 hover:text-white transition-colors">
                  <Download size={12} /> CSV
                </button>
              </div>
              {/* Mobile card view */}
              <div className="sm:hidden divide-y divide-navy-800">
                {CLUB_PERFORMANCE.map((c, i) => (
                  <div key={c.club} className="p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${i === 0 ? 'bg-amber-500/20 text-amber-400' : i === 1 ? 'bg-slate-500/20 text-slate-300' : i === 2 ? 'bg-orange-500/20 text-orange-400' : 'bg-navy-800 text-slate-500'}`}>{i + 1}</span>
                        <span className="text-sm font-medium text-white">{c.club}</span>
                      </div>
                      <span className="text-xs font-semibold text-primary-400">{c.score}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div><p className="text-xs text-slate-400">Athlètes</p><p className="text-sm font-600 text-slate-300">{c.athletes}</p></div>
                      <div><p className="text-xs text-amber-400">Médailles</p><p className="text-sm font-600 text-amber-400">{c.medailles}</p></div>
                      <div><p className="text-xs text-slate-400">Compétitions</p><p className="text-sm font-600 text-slate-300">{c.competitions}</p></div>
                    </div>
                  </div>
                ))}
              </div>
              {/* Desktop table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm min-w-[500px]">
                  <thead>
                    <tr className="border-b border-navy-700">
                      <th className="text-left py-2 px-3 text-xs font-medium text-slate-400">Rang</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-slate-400">Club</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-slate-400">Athlètes</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-slate-400">Médailles</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-slate-400">Compétitions</th>
                      <th className="text-right py-2 px-3 text-xs font-medium text-slate-400">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CLUB_PERFORMANCE.map((c, i) => (
                      <tr key={c.club} className="border-b border-navy-800 hover:bg-navy-800/50 transition-colors">
                        <td className="py-3 px-3"><span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${i === 0 ? 'bg-amber-500/20 text-amber-400' : i === 1 ? 'bg-slate-500/20 text-slate-300' : i === 2 ? 'bg-orange-500/20 text-orange-400' : 'bg-navy-800 text-slate-500'}`}>{i + 1}</span></td>
                        <td className="py-3 px-3 font-medium text-white">{c.club}</td>
                        <td className="py-3 px-3 text-right text-slate-300 text-xs">{c.athletes}</td>
                        <td className="py-3 px-3 text-right text-amber-400 font-semibold text-xs">{c.medailles}</td>
                        <td className="py-3 px-3 text-right text-slate-400 text-xs">{c.competitions}</td>
                        <td className="py-3 px-3 text-right"><div className="flex items-center justify-end gap-2"><div className="w-16 h-1.5 bg-navy-700 rounded-full overflow-hidden"><div className="h-full bg-primary-500 rounded-full" style={{ width: `${c.score}%` }} /></div><span className="text-xs font-semibold text-primary-400">{c.score}</span></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            TAB: MÉTRIQUES ENGAGEMENT
        ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'engagement' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* New members vs renewals */}
              <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Nouveaux Membres & Renouvellements</h3>
                    <p className="text-xs text-slate-400">Flux d'adhésion mensuel</p>
                  </div>
                  <button onClick={() => handleExportCSV('engagement')} className="flex items-center gap-1.5 px-2.5 py-1.5 bg-navy-800 border border-navy-700 rounded-lg text-xs text-slate-300 hover:text-white transition-colors">
                    <Download size={12} /> CSV
                  </button>
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={engData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} />
                    <Bar dataKey="nouveaux" name="Nouveaux" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="abandons" name="Abandons" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Retention rate */}
              <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Taux de Rétention</h3>
                    <p className="text-xs text-slate-400">% membres renouvelant leur licence</p>
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={engData}>
                    <defs>
                      <linearGradient id="gradRetention" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[78, 93]} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} formatter={(v) => [`${v}%`]} />
                    <Area type="monotone" dataKey="retention" name="Rétention" stroke="#10b981" fill="url(#gradRetention)" strokeWidth={2.5} dot={{ r: 4, fill: '#10b981' }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Engagement summary cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Nouveaux membres (saison)', value: '1 049', color: 'text-emerald-400', icon: Users },
                { label: 'Renouvellements', value: '25 941', color: 'text-blue-400', icon: RefreshCw },
                { label: 'Abandons', value: '511', color: 'text-red-400', icon: TrendingDown },
                { label: 'Taux rétention moyen', value: '86.7%', color: 'text-amber-400', icon: Target },
              ].map(m => (
                <div key={m.label} className="bg-navy-900 border border-navy-700 rounded-xl p-4 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <m.icon size={14} className={m.color} />
                    <span className="text-sm font-medium text-white truncate">{m.label}</span>
                  </div>
                  <div className={`text-xl font-bold ${m.color}`}>{m.value}</div>
                </div>
              ))}
            </div>

            {/* Renewals trend */}
            <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
              <div className="mb-4">
                <h3 className="text-sm font-semibold text-white">Renouvellements Mensuels</h3>
                <p className="text-xs text-slate-400">Volume de renouvellements de licences</p>
              </div>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={engData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, color: '#fff', fontSize: 12 }} />
                  <Line type="monotone" dataKey="renouvellements" name="Renouvellements" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 4, fill: '#3b82f6' }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            TAB: EXPORTS & RAPPORTS
        ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'exports' && (
          <div className="space-y-6">
            <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-1">Modèles de Rapports</h3>
              <p className="text-xs text-slate-400 mb-5">Sélectionnez les rapports à exporter en CSV ou PDF</p>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {REPORT_TEMPLATES.map(r => (
                  <button
                    key={r.id}
                    onClick={() => toggleReport(r.id)}
                    className={`text-left p-4 rounded-xl border transition-all ${selectedReports.includes(r.id) ? 'border-primary-500 bg-primary-500/10' : 'border-navy-700 bg-navy-800 hover:border-navy-500'}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center bg-navy-700 flex-shrink-0`}>
                        <r.icon size={16} className={r.color} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-white truncate">{r.label}</span>
                          {selectedReports.includes(r.id) && (
                            <div className="w-4 h-4 rounded-full bg-primary-500 flex items-center justify-center flex-shrink-0">
                              <svg width="8" height="8" viewBox="0 0 8 8" fill="none"><path d="M1 4l2 2 4-4" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </div>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{r.desc}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Export actions */}
            <div className="bg-navy-900 border border-navy-700 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4">Actions d'Export</h3>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => {
                    handleExportCSV('performance');
                    handleExportCSV('competitions');
                    handleExportCSV('engagement');
                  }}
                  className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  <Download size={15} />
                  Exporter tout en CSV
                </button>
                <button
                  onClick={triggerPrint}
                  className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  <Printer size={15} />
                  Imprimer / Exporter PDF
                </button>
                <button
                  onClick={() => handleExportCSV('clubs')}
                  className="flex items-center gap-2 px-4 py-2.5 bg-navy-800 border border-navy-600 hover:border-slate-500 text-slate-300 hover:text-white rounded-lg text-sm font-medium transition-colors"
                >
                  <FileText size={15} />
                  Classement Clubs CSV
                </button>
                <button
                  onClick={() => handleExportCSV('athletes')}
                  className="flex items-center gap-2 px-4 py-2.5 bg-navy-800 border border-navy-600 hover:border-slate-500 text-slate-300 hover:text-white rounded-lg text-sm font-medium transition-colors"
                >
                  <FileText size={15} />
                  Top Athlètes CSV
                </button>
              </div>
            </div>

            {/* Quick export per section */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { label: 'Performance Athlètes', desc: '7 mois de données — licenciés, médailles, grades', type: 'performance', color: 'border-amber-500/30 bg-amber-500/5', icon: TrendingUp, iconColor: 'text-amber-400' },
                { label: 'Analytics Compétitions', desc: '7 mois — compétitions, participants, bouts', type: 'competitions', color: 'border-blue-500/30 bg-blue-500/5', icon: Trophy, iconColor: 'text-blue-400' },
                { label: 'Métriques Engagement', desc: '7 mois — nouveaux membres, rétention, abandons', type: 'engagement', color: 'border-violet-500/30 bg-violet-500/5', icon: Activity, iconColor: 'text-violet-400' },
              ].map(s => (
                <div key={s.type} className={`rounded-xl border p-4 ${s.color}`}>
                  <div className="flex items-center gap-2 mb-2">
                    <s.icon size={16} className={s.iconColor} />
                    <span className="text-sm font-semibold text-white">{s.label}</span>
                  </div>
                  <p className="text-xs text-slate-400 mb-4">{s.desc}</p>
                  <button
                    onClick={() => handleExportCSV(s.type)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-navy-800 border border-navy-700 rounded-lg text-xs text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
                  >
                    <Download size={12} /> Télécharger CSV
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
