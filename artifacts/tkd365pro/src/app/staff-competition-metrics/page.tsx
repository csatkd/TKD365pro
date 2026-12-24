'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell, AreaChart, Area,  } from 'recharts';
import {
  Users,
  TrendingUp,
  CreditCard,
  Trophy,
  RefreshCw,
  ChevronDown,
  BarChart2,
  Activity,
  Repeat2,
  DollarSign,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface KPI {
  label: string;
  value: string | number;
  sub: string;
  icon: React.ReactNode;
  color: string;
}

interface DisciplineData {
  discipline: string;
  participants: number;
  competitions: number;
}

interface RevenueData {
  method: string;
  amount: number;
  count: number;
}

interface RetentionData {
  period: string;
  returning: number;
  new: number;
  total: number;
}

interface PerformanceTrend {
  month: string;
  kyorugi: number;
  poomsae: number;
  casse: number;
}

// ─── Palette ──────────────────────────────────────────────────────────────────

const DISCIPLINE_COLORS = ['#f59e0b', '#0ea5e9', '#8b5cf6', '#10b981', '#ef4444'];
const PAYMENT_COLORS = ['#0ea5e9', '#f59e0b', '#8b5cf6', '#10b981', '#ef4444'];

// ─── Custom Tooltip ───────────────────────────────────────────────────────────

const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs shadow-xl">
      {label && <p className="text-gray-400 mb-1 font-medium">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }} className="font-semibold">
          {p.name}: {typeof p.value === 'number' && p.name?.toLowerCase().includes('montant') ? formatCurrencyXOF(p.value) : p.value}
        </p>
      ))}
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffCompetitionMetrics() {
  const { isLoading: authLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<'3m' | '6m' | '12m'>('12m');
  const [periodOpen, setPeriodOpen] = useState(false);

  const [disciplineData, setDisciplineData] = useState<DisciplineData[]>([]);
  const [revenueData, setRevenueData] = useState<RevenueData[]>([]);
  const [retentionData, setRetentionData] = useState<RetentionData[]>([]);
  const [performanceData, setPerformanceData] = useState<PerformanceTrend[]>([]);

  const [entriesError, setEntriesError] = useState(false);
  const [paymentsError, setPaymentsError] = useState(false);

  const [kpis, setKpis] = useState<{
    totalParticipants: number | null;
    totalRevenue: number | null;
    retentionRate: number | null;
    avgPerEvent: number | null;
  }>({
    totalParticipants: null,
    totalRevenue: null,
    retentionRate: null,
    avgPerEvent: null,
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setEntriesError(false);
    setPaymentsError(false);
    try {
      const supabase = createClient();

      const [entriesRes, paymentsRes] = await Promise.all([
        supabase
          .from('competition_public_entries')
          .select('entry_type, competition_id, athlete_license_no, created_at')
          .order('created_at', { ascending: true }),
        supabase
          .from('competition_entry_payments')
          .select('payment_method, amount, created_at')
          .order('created_at', { ascending: false }),
      ]);

      const months = period === '3m' ? 3 : period === '6m' ? 6 : 12;

      let totalParticipants: number | null = null;
      let avgPerEvent: number | null = null;
      let retentionRate: number | null = null;

      if (entriesRes.error) {
        setEntriesError(true);
        setDisciplineData([]);
        setRetentionData([]);
        setPerformanceData([]);
      } else {
        const entries = entriesRes.data ?? [];
        const disciplineMap: Record<string, { participants: number; comps: Set<string> }> = {};
        const monthPerfMap: Record<string, PerformanceTrend> = {};
        const monthRetMap: Record<string, RetentionData> = {};
        const seenAthletes = new Set<string>();
        const compIds = new Set<string>();

        entries.forEach((e: any) => {
          const key = e.entry_type || 'Autre';
          if (!disciplineMap[key]) disciplineMap[key] = { participants: 0, comps: new Set() };
          disciplineMap[key].participants += 1;
          if (e.competition_id) {
            disciplineMap[key].comps.add(e.competition_id);
            compIds.add(e.competition_id);
          }

          if (e.created_at) {
            const d = new Date(e.created_at);
            const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const label = d.toLocaleDateString('fr-FR', { month: 'short' });
            if (!monthPerfMap[mKey]) monthPerfMap[mKey] = { month: label, kyorugi: 0, poomsae: 0, casse: 0 };
            const lower = key.toLowerCase();
            if (lower.includes('poomsae')) monthPerfMap[mKey].poomsae += 1;
            else if (lower.includes('casse')) monthPerfMap[mKey].casse += 1;
            else monthPerfMap[mKey].kyorugi += 1;

            if (!monthRetMap[mKey]) monthRetMap[mKey] = { period: label, returning: 0, new: 0, total: 0 };
            const lic = e.athlete_license_no as string | null;
            if (lic && seenAthletes.has(lic)) {
              monthRetMap[mKey].returning += 1;
            } else {
              monthRetMap[mKey].new += 1;
              if (lic) seenAthletes.add(lic);
            }
            monthRetMap[mKey].total += 1;
          }
        });

        const built = Object.entries(disciplineMap).map(([discipline, v]) => ({
          discipline,
          participants: v.participants,
          competitions: v.comps.size,
        }));
        setDisciplineData(built);

        const retArr = Object.values(monthRetMap).slice(-months);
        const perfArr = Object.values(monthPerfMap).slice(-months);
        setRetentionData(retArr);
        setPerformanceData(perfArr);

        totalParticipants = entries.length;
        avgPerEvent = compIds.size > 0 ? Math.round(entries.length / compIds.size) : 0;
        const lastRet = retArr[retArr.length - 1];
        retentionRate = lastRet && lastRet.total > 0 ? Math.round((lastRet.returning / lastRet.total) * 100) : 0;
      }

      let totalRevenue: number | null = null;
      if (paymentsRes.error) {
        setPaymentsError(true);
        setRevenueData([]);
      } else {
        const payments = paymentsRes.data ?? [];
        const revMap: Record<string, { amount: number; count: number }> = {};
        payments.forEach((p: any) => {
          const key = p.payment_method || 'Autre';
          if (!revMap[key]) revMap[key] = { amount: 0, count: 0 };
          revMap[key].amount += Number(p.amount) || 0;
          revMap[key].count += 1;
        });
        const built = Object.entries(revMap).map(([method, v]) => ({ method, ...v }));
        setRevenueData(built);
        totalRevenue = built.reduce((s, r) => s + r.amount, 0);
      }

      setKpis({ totalParticipants, totalRevenue, retentionRate, avgPerEvent });
    } catch {
      setEntriesError(true);
      setPaymentsError(true);
      setDisciplineData([]);
      setRevenueData([]);
      setRetentionData([]);
      setPerformanceData([]);
      setKpis({ totalParticipants: null, totalRevenue: null, retentionRate: null, avgPerEvent: null });
      addToast('error', 'Impossible de charger les métriques de compétition.');
    } finally {
      setLoading(false);
    }
  }, [period, addToast]);

  useEffect(() => {
    if (!authLoading) fetchData();
  }, [authLoading, fetchData]);

  const kpiCards: KPI[] = [
    {
      label: 'Total Participants',
      value: kpis.totalParticipants === null ? '—' : kpis.totalParticipants.toLocaleString('fr-FR'),
      sub: 'toutes disciplines confondues',
      icon: <Users size={20} />,
      color: 'text-amber-400',
    },
    {
      label: 'Revenus Collectés',
      value: kpis.totalRevenue === null ? '—' : formatCurrencyXOF(kpis.totalRevenue),
      sub: 'tous modes de paiement',
      icon: <DollarSign size={20} />,
      color: 'text-sky-400',
    },
    {
      label: 'Taux de Rétention',
      value: kpis.retentionRate === null ? '—' : `${kpis.retentionRate}%`,
      sub: 'athlètes récurrents',
      icon: <Repeat2 size={20} />,
      color: 'text-violet-400',
    },
    {
      label: 'Moy. par Compétition',
      value: kpis.avgPerEvent === null ? '—' : kpis.avgPerEvent.toLocaleString('fr-FR'),
      sub: 'participants / événement',
      icon: <Trophy size={20} />,
      color: 'text-emerald-400',
    },
  ];

  const periodLabel = period === '3m' ? '3 derniers mois' : period === '6m' ? '6 derniers mois' : '12 derniers mois';

  if (authLoading) return null;

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
              <BarChart2 size={24} className="text-amber-400" />
              Métriques Compétitions
            </h1>
            <p className="text-gray-400 text-sm mt-1">
              Participation, revenus, rétention et tendances de performance
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Period selector */}
            <div className="relative">
              <button
                onClick={() => setPeriodOpen((o) => !o)}
                className="flex items-center gap-2 bg-gray-800 border border-gray-700 text-gray-200 text-sm px-4 py-2 rounded-lg hover:bg-gray-700 transition-colors"
              >
                <Activity size={15} className="text-amber-400" />
                {periodLabel}
                <ChevronDown size={14} className={`transition-transform ${periodOpen ? 'rotate-180' : ''}`} />
              </button>
              {periodOpen && (
                <div className="absolute right-0 mt-1 w-44 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-20 overflow-hidden">
                  {(['3m', '6m', '12m'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => { setPeriod(p); setPeriodOpen(false); }}
                      className={`w-full text-left px-4 py-2 text-sm transition-colors ${period === p ? 'bg-amber-500/20 text-amber-300' : 'text-gray-300 hover:bg-gray-700'}`}
                    >
                      {p === '3m' ? '3 derniers mois' : p === '6m' ? '6 derniers mois' : '12 derniers mois'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-gray-900 font-semibold text-sm px-4 py-2 rounded-lg transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {kpiCards.map((k) => (
            <div key={k.label} className="bg-gray-900 border border-gray-800 rounded-xl p-5">
              <div className={`flex items-center gap-2 mb-3 ${k.color}`}>
                {k.icon}
                <span className="text-xs font-medium text-gray-400 uppercase tracking-wider">{k.label}</span>
              </div>
              <p className="text-2xl font-bold text-white">{loading ? '—' : k.value}</p>
              <p className="text-xs text-gray-500 mt-1">{k.sub}</p>
            </div>
          ))}
        </div>

        {/* ── Row 1: Discipline + Revenue ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Participation by Discipline */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-5">
              <Users size={18} className="text-amber-400" />
              <h2 className="text-base font-semibold text-white">Participation par Discipline</h2>
            </div>
            {loading ? (
              <div className="h-56 flex items-center justify-center">
                <RefreshCw size={24} className="animate-spin text-gray-600" />
              </div>
            ) : entriesError ? (
              <div className="h-56 flex items-center justify-center text-sm text-red-400">
                Impossible de charger les données de participation.
              </div>
            ) : disciplineData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-gray-500">
                Aucune participation enregistrée pour le moment.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={disciplineData} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="discipline" tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="participants" name="Participants" radius={[4, 4, 0, 0]}>
                    {disciplineData.map((_, i) => (
                      <Cell key={i} fill={DISCIPLINE_COLORS[i % DISCIPLINE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
            {!loading && (
              <div className="mt-4 flex flex-wrap gap-2">
                {disciplineData.map((d, i) => (
                  <span key={d.discipline} className="flex items-center gap-1 text-xs text-gray-400">
                    <span className="w-2 h-2 rounded-full inline-block" style={{ background: DISCIPLINE_COLORS[i % DISCIPLINE_COLORS.length] }} />
                    {d.discipline} ({d.participants})
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Revenue by Payment Method */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-5">
              <CreditCard size={18} className="text-sky-400" />
              <h2 className="text-base font-semibold text-white">Revenus par Mode de Paiement</h2>
            </div>
            {loading ? (
              <div className="h-56 flex items-center justify-center">
                <RefreshCw size={24} className="animate-spin text-gray-600" />
              </div>
            ) : paymentsError ? (
              <div className="h-56 flex items-center justify-center text-sm text-red-400">
                Impossible de charger les revenus.
              </div>
            ) : revenueData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-gray-500">
                Aucun paiement enregistré pour le moment.
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <ResponsiveContainer width="55%" height={220}>
                  <PieChart>
                    <Pie
                      data={revenueData}
                      dataKey="amount"
                      nameKey="method"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={3}
                    >
                      {revenueData.map((_, i) => (
                        <Cell key={i} fill={PAYMENT_COLORS[i % PAYMENT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number) => [formatCurrencyXOF(val), 'Montant']}
                      contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 12 }}
                      labelStyle={{ color: '#9ca3af' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex-1 space-y-2">
                  {revenueData.map((r, i) => (
                    <div key={r.method} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: PAYMENT_COLORS[i % PAYMENT_COLORS.length] }} />
                        <span className="text-xs text-gray-400 truncate max-w-[90px]">{r.method}</span>
                      </div>
                      <span className="text-xs font-semibold text-white">{formatCurrencyXOF(r.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Row 2: Retention + Performance Trends ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Athlete Retention */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <Repeat2 size={18} className="text-violet-400" />
                <h2 className="text-base font-semibold text-white">Rétention des Athlètes</h2>
              </div>
              <div className="flex items-center gap-3 text-xs text-gray-500">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-violet-500 inline-block" />Récurrents</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />Nouveaux</span>
              </div>
            </div>
            {loading ? (
              <div className="h-56 flex items-center justify-center">
                <RefreshCw size={24} className="animate-spin text-gray-600" />
              </div>
            ) : entriesError ? (
              <div className="h-56 flex items-center justify-center text-sm text-red-400">
                Impossible de charger la rétention.
              </div>
            ) : retentionData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-gray-500">
                Aucune donnée de rétention sur cette période.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={retentionData}>
                  <defs>
                    <linearGradient id="gradReturning" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradNew" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="period" tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area type="monotone" dataKey="returning" name="Récurrents" stroke="#8b5cf6" strokeWidth={2} fill="url(#gradReturning)" />
                  <Area type="monotone" dataKey="new" name="Nouveaux" stroke="#f59e0b" strokeWidth={2} fill="url(#gradNew)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Performance Trends */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <TrendingUp size={18} className="text-emerald-400" />
                <h2 className="text-base font-semibold text-white">Tendances de Performance</h2>
              </div>
              <div className="flex items-center gap-3 text-xs text-gray-500">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400 inline-block" />Kyorugi</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />Poomsae</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />Casse</span>
              </div>
            </div>
            {loading ? (
              <div className="h-56 flex items-center justify-center">
                <RefreshCw size={24} className="animate-spin text-gray-600" />
              </div>
            ) : entriesError ? (
              <div className="h-56 flex items-center justify-center text-sm text-red-400">
                Impossible de charger les tendances.
              </div>
            ) : performanceData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-gray-500">
                Aucune donnée de tendance sur cette période.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={performanceData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="month" tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Line type="monotone" dataKey="kyorugi" name="Kyorugi" stroke="#0ea5e9" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                  <Line type="monotone" dataKey="poomsae" name="Poomsae" stroke="#10b981" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                  <Line type="monotone" dataKey="casse" name="Casse" stroke="#f59e0b" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* ── Discipline Detail Table ── */}
        <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <BarChart2 size={18} className="text-amber-400" />
            <h2 className="text-base font-semibold text-white">Détail par Discipline</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-800">
                  <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wider pb-3 pr-4">Discipline</th>
                  <th className="text-right text-xs font-medium text-gray-500 uppercase tracking-wider pb-3 px-4">Participants</th>
                  <th className="text-right text-xs font-medium text-gray-500 uppercase tracking-wider pb-3 px-4">Compétitions</th>
                  <th className="text-right text-xs font-medium text-gray-500 uppercase tracking-wider pb-3 pl-4">Moy. / Compét.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {loading
                  ? Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        {Array.from({ length: 4 }).map((__, j) => (
                          <td key={j} className="py-3 px-4">
                            <div className="h-4 bg-gray-800 rounded animate-pulse" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : entriesError ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-sm text-red-400">
                          Impossible de charger le détail par discipline.
                        </td>
                      </tr>
                    )
                  : disciplineData.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-sm text-gray-500">
                          Aucune discipline enregistrée pour le moment.
                        </td>
                      </tr>
                    )
                  : disciplineData.map((d, i) => (
                      <tr key={d.discipline} className="hover:bg-gray-800/50 transition-colors">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: DISCIPLINE_COLORS[i % DISCIPLINE_COLORS.length] }} />
                            <span className="text-gray-200 font-medium">{d.discipline}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right text-gray-300 font-semibold">{d.participants.toLocaleString('fr-FR')}</td>
                        <td className="py-3 px-4 text-right text-gray-400">{d.competitions}</td>
                        <td className="py-3 pl-4 text-right text-gray-400">{Math.round(d.participants / Math.max(1, d.competitions))}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
