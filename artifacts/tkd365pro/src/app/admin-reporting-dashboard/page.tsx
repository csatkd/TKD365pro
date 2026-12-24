'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { Trophy, Users, Building2, TrendingUp, Download, RefreshCw, ShieldCheck, ArrowUpRight, ArrowDownRight, Loader2, Award, DollarSign, Star, CheckCircle2 } from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend
} from 'recharts';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CompetitionRevenue {
  competition_name: string;
  total_entries: number;
  total_revenue: number;
  paid: number;
  pending: number;
  unpaid: number;
  date: string;
}

interface RegistrationTrend {
  month: string;
  kyorugi: number;
  poomsae: number;
  total: number;
}

interface BeltProgression {
  belt_level: string;
  total_passages: number;
  passed: number;
  failed: number;
  pass_rate: number;
}

interface ClubPerformance {
  club_name: string;
  athlete_count: number;
  competition_entries: number;
  medals: number;
  grade_passages: number;
  performance_score: number;
}

interface RevenueAudit {
  id: string;
  period: string;
  category: string;
  expected: number;
  collected: number;
  variance: number;
  variance_pct: number;
  status: 'balanced' | 'surplus' | 'deficit';
}

interface KPISummary {
  total_revenue: number | null;
  total_athletes: number | null;
  total_competitions: number | null;
  avg_pass_rate: number | null;
  revenue_trend: 'up' | 'down' | 'neutral';
  athlete_trend: 'up' | 'down' | 'neutral';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatFCFA(amount: number): string {
  return formatCurrencyXOF(amount);
}

function formatPct(val: number): string {
  return val.toFixed(1) + '%';
}

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function downloadCSV(filename: string, headers: string[], rows: Record<string, unknown>[]) {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + head + '\n' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const BELT_COLORS = ['#f59e0b', '#eab308', '#22c55e', '#3b82f6', '#ef4444', '#1e293b'];
const PIE_COLORS = ['#6366f1', '#f59e0b', '#ef4444', '#22c55e'];

// ─── Sub-components ───────────────────────────────────────────────────────────

function KPICard({ label, value, sub, trend, icon, accent }: {
  label: string; value: string; sub?: string; trend?: 'up' | 'down' | 'neutral';
  icon: React.ReactNode; accent: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${accent}`}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">{label}</p>
        <p className="text-xl font-bold text-slate-900 leading-tight truncate">{value}</p>
        {sub && (
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
            {trend === 'up' && <ArrowUpRight className="w-3 h-3 text-emerald-500" />}
            {trend === 'down' && <ArrowDownRight className="w-3 h-3 text-red-500" />}
            {sub}
          </p>
        )}
      </div>
    </div>
  );
}

function SectionHeader({ title, subtitle, onExport, exportLabel }: {
  title: string; subtitle?: string; onExport?: () => void; exportLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between mb-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {onExport && (
        <button
          onClick={onExport}
          className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          {exportLabel || 'Exporter CSV'}
        </button>
      )}
    </div>
  );
}

// ─── Tab: Competition Revenue ─────────────────────────────────────────────────

function CompetitionRevenueTab({ data, onEmptyExport }: { data: CompetitionRevenue[]; onEmptyExport: () => void }) {
  const handleExport = () => {
    if (data.length === 0) { onEmptyExport(); return; }
    downloadCSV('revenus_competitions.csv',
      ['competition_name', 'total_entries', 'total_revenue', 'paid', 'pending', 'unpaid', 'date'],
      data as unknown as Record<string, unknown>[]
    );
  };

  const chartData = data.map(d => ({
    name: d.competition_name.length > 20 ? d.competition_name.substring(0, 20) + '…' : d.competition_name,
    Payé: Math.round(d.paid / 1000),
    'En attente': Math.round(d.pending / 1000),
    Impayé: Math.round(d.unpaid / 1000),
  }));

  const totalRevenue = data.reduce((s, d) => s + d.total_revenue, 0);
  const totalPaid = data.reduce((s, d) => s + d.paid, 0);
  const totalPending = data.reduce((s, d) => s + d.pending, 0);
  const totalUnpaid = data.reduce((s, d) => s + d.unpaid, 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-indigo-600 font-medium uppercase tracking-wide mb-1">Total Revenus</p>
          <p className="text-base sm:text-lg font-bold text-indigo-900 truncate">{formatFCFA(totalRevenue)}</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-emerald-600 font-medium uppercase tracking-wide mb-1">Collecté</p>
          <p className="text-base sm:text-lg font-bold text-emerald-900 truncate">{formatFCFA(totalPaid)}</p>
        </div>
        <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-amber-600 font-medium uppercase tracking-wide mb-1">En attente</p>
          <p className="text-base sm:text-lg font-bold text-amber-900 truncate">{formatFCFA(totalPending)}</p>
        </div>
        <div className="bg-red-50 border border-red-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-red-600 font-medium uppercase tracking-wide mb-1">Impayé</p>
          <p className="text-base sm:text-lg font-bold text-red-900 truncate">{formatFCFA(totalUnpaid)}</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
        <SectionHeader title="Revenus par Compétition (milliers FCFA)" onExport={handleExport} />
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-20} textAnchor="end" interval={0} />
            <YAxis tick={{ fontSize: 10 }} width={40} />
            <Tooltip formatter={(v: number) => `${Math.round(v)}k FCFA`} />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar dataKey="Payé" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
            <Bar dataKey="En attente" stackId="a" fill="#f59e0b" />
            <Bar dataKey="Impayé" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-800">Détail par Compétition</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[480px]">
            <thead className="bg-slate-50">
              <tr>
                <th className="text-left px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Inscrits</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Total Dû</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Collecté</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Taux</th>
                <th className="text-left px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((row, i) => {
                const rate = row.total_revenue > 0 ? (row.paid / row.total_revenue) * 100 : 0;
                return (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 sm:px-4 py-3 font-medium text-slate-800 text-xs sm:text-sm">{row.competition_name}</td>
                    <td className="px-3 sm:px-4 py-3 text-right text-slate-600 hidden sm:table-cell">{row.total_entries}</td>
                    <td className="px-3 sm:px-4 py-3 text-right text-slate-700 font-medium text-xs sm:text-sm">{formatFCFA(row.total_revenue)}</td>
                    <td className="px-3 sm:px-4 py-3 text-right text-emerald-700 font-medium text-xs sm:text-sm">{formatFCFA(row.paid)}</td>
                    <td className="px-3 sm:px-4 py-3 text-right">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${rate >= 90 ? 'bg-emerald-50 text-emerald-700' : rate >= 70 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>
                        {formatPct(rate)}
                      </span>
                    </td>
                    <td className="px-3 sm:px-4 py-3 text-slate-500 text-xs hidden md:table-cell">{new Date(row.date).toLocaleDateString('fr-FR')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Registration Trends ─────────────────────────────────────────────────

function RegistrationTrendsTab({ data, onEmptyExport }: { data: RegistrationTrend[]; onEmptyExport: () => void }) {
  const handleExport = () => {
    if (data.length === 0) { onEmptyExport(); return; }
    downloadCSV('tendances_inscriptions.csv',
      ['month', 'kyorugi', 'poomsae', 'total'],
      data as unknown as Record<string, unknown>[]
    );
  };

  const totalKyorugi = data.reduce((s, d) => s + d.kyorugi, 0);
  const totalPoomsae = data.reduce((s, d) => s + d.poomsae, 0);
  const totalCombined = totalKyorugi + totalPoomsae;
  const lastMonth = data[data.length - 1];
  const prevMonth = data[data.length - 2];
  const growthPct = prevMonth && prevMonth.total > 0 && lastMonth ? ((lastMonth.total - prevMonth.total) / prevMonth.total) * 100 : 0;

  const pieData = [
    { name: 'Kyorugi', value: totalKyorugi },
    { name: 'Poomsae', value: totalPoomsae },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-indigo-600 font-medium uppercase tracking-wide mb-1">Total Inscriptions</p>
          <p className="text-base sm:text-lg font-bold text-indigo-900">{data.reduce((s, d) => s + d.total, 0)}</p>
          <p className="text-[10px] sm:text-xs text-indigo-500 mt-1">sur {data.length} mois</p>
        </div>
        <div className="bg-violet-50 border border-violet-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-violet-600 font-medium uppercase tracking-wide mb-1">Kyorugi</p>
          <p className="text-base sm:text-lg font-bold text-violet-900">{totalKyorugi}</p>
          <p className="text-[10px] sm:text-xs text-violet-500 mt-1">{formatPct(totalCombined > 0 ? (totalKyorugi / totalCombined) * 100 : 0)} du total</p>
        </div>
        <div className="bg-sky-50 border border-sky-100 rounded-xl p-3 sm:p-4 col-span-2 sm:col-span-1">
          <p className="text-[10px] sm:text-xs text-sky-600 font-medium uppercase tracking-wide mb-1">Croissance M/M</p>
          <p className={`text-base sm:text-lg font-bold ${growthPct >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {growthPct >= 0 ? '+' : ''}{formatPct(growthPct)}
          </p>
          <p className="text-[10px] sm:text-xs text-sky-500 mt-1">vs mois précédent</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
          <SectionHeader title="Évolution des Inscriptions" onExport={handleExport} />
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} width={30} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line type="monotone" dataKey="total" stroke="#6366f1" strokeWidth={2.5} dot={{ r: 4 }} name="Total" />
              <Line type="monotone" dataKey="kyorugi" stroke="#8b5cf6" strokeWidth={2} strokeDasharray="4 2" dot={{ r: 3 }} name="Kyorugi" />
              <Line type="monotone" dataKey="poomsae" stroke="#06b6d4" strokeWidth={2} strokeDasharray="4 2" dot={{ r: 3 }} name="Poomsae" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
          <SectionHeader title="Répartition Disciplines" />
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" innerRadius={50} outerRadius={70} paddingAngle={4} dataKey="value">
                {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={(v: number) => `${v} inscriptions`} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="mt-3 space-y-2">
            {data.slice(-3).map((d, i) => (
              <div key={i} className="flex items-center justify-between text-xs">
                <span className="text-slate-500">{d.month}</span>
                <span className="font-semibold text-slate-800">{d.total} inscrits</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Belt Progression ────────────────────────────────────────────────────

function BeltProgressionTab({ data, onEmptyExport }: { data: BeltProgression[]; onEmptyExport: () => void }) {
  const handleExport = () => {
    if (data.length === 0) { onEmptyExport(); return; }
    downloadCSV('progression_grades.csv',
      ['belt_level', 'total_passages', 'passed', 'failed', 'pass_rate'],
      data as unknown as Record<string, unknown>[]
    );
  };

  const avgPassRate = data.length > 0 ? data.reduce((s, d) => s + d.pass_rate, 0) / data.length : 0;
  const totalPassages = data.reduce((s, d) => s + d.total_passages, 0);
  const totalPassed = data.reduce((s, d) => s + d.passed, 0);

  const chartData = data.map((d, i) => ({
    name: d.belt_level.split('(')[0].trim(),
    'Reçus': d.passed,
    'Recalés': d.failed,
    color: BELT_COLORS[i % BELT_COLORS.length],
  }));

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-amber-600 font-medium uppercase tracking-wide mb-1">Total Passages</p>
          <p className="text-base sm:text-lg font-bold text-amber-900">{totalPassages}</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-emerald-600 font-medium uppercase tracking-wide mb-1">Taux Moyen Réussite</p>
          <p className="text-base sm:text-lg font-bold text-emerald-900">{formatPct(avgPassRate)}</p>
        </div>
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 sm:p-4 col-span-2 sm:col-span-1">
          <p className="text-[10px] sm:text-xs text-indigo-600 font-medium uppercase tracking-wide mb-1">Athlètes Promus</p>
          <p className="text-base sm:text-lg font-bold text-indigo-900">{totalPassed}</p>
          <p className="text-[10px] sm:text-xs text-indigo-500 mt-1">sur {totalPassages} candidats</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
        <SectionHeader title="Passages par Grade" onExport={handleExport} />
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-20} textAnchor="end" interval={0} />
            <YAxis tick={{ fontSize: 10 }} width={30} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar dataKey="Reçus" fill="#22c55e" radius={[0, 0, 0, 0]} />
            <Bar dataKey="Recalés" fill="#ef4444" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-800">Taux de Réussite par Grade</h3>
        </div>
        <div className="divide-y divide-slate-100">
          {data.map((row, i) => (
            <div key={i} className="px-4 sm:px-5 py-3 flex items-center gap-3 sm:gap-4">
              <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: BELT_COLORS[i % BELT_COLORS.length] }} />
              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-medium text-slate-800 truncate">{row.belt_level}</p>
                <p className="text-xs text-slate-500">{row.passed} reçus / {row.failed} recalés sur {row.total_passages}</p>
              </div>
              <div className="flex-shrink-0 text-right">
                <span className={`text-sm font-bold ${row.pass_rate >= 80 ? 'text-emerald-600' : row.pass_rate >= 65 ? 'text-amber-600' : 'text-red-600'}`}>
                  {formatPct(row.pass_rate)}
                </span>
              </div>
              <div className="w-16 sm:w-24 flex-shrink-0">
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${row.pass_rate >= 80 ? 'bg-emerald-500' : row.pass_rate >= 65 ? 'bg-amber-500' : 'bg-red-500'}`}
                    style={{ width: `${row.pass_rate}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Club Performance ────────────────────────────────────────────────────

function ClubPerformanceTab({ data, onEmptyExport }: { data: ClubPerformance[]; onEmptyExport: () => void }) {
  const handleExport = () => {
    if (data.length === 0) { onEmptyExport(); return; }
    downloadCSV('performance_clubs.csv',
      ['club_name', 'athlete_count', 'competition_entries', 'medals', 'grade_passages', 'performance_score'],
      data as unknown as Record<string, unknown>[]
    );
  };

  const chartData = data.map(d => ({
    name: d.club_name.length > 18 ? d.club_name.substring(0, 18) + '…' : d.club_name,
    Score: d.performance_score,
    Athlètes: d.athlete_count,
    Médailles: d.medals,
  }));

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
        <SectionHeader title="Score de Performance par Club" onExport={handleExport} />
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 30, left: 80, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 10 }} domain={[0, 100]} />
            <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={75} />
            <Tooltip />
            <Bar dataKey="Score" fill="#6366f1" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-800">Classement des Clubs</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[480px]">
            <thead className="bg-slate-50">
              <tr>
                <th className="text-left px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rang</th>
                <th className="text-left px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlètes</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Participations</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Médailles</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Passages Grade</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((row, i) => (
                <tr key={i} className="hover:bg-slate-50 transition-colors">
                  <td className="px-3 sm:px-4 py-3">
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${i === 0 ? 'bg-amber-100 text-amber-700' : i === 1 ? 'bg-slate-100 text-slate-600' : i === 2 ? 'bg-orange-100 text-orange-700' : 'bg-slate-50 text-slate-500'}`}>
                      {i + 1}
                    </span>
                  </td>
                  <td className="px-3 sm:px-4 py-3 font-medium text-slate-800 text-xs sm:text-sm">{row.club_name}</td>
                  <td className="px-3 sm:px-4 py-3 text-right text-slate-600">{row.athlete_count}</td>
                  <td className="px-3 sm:px-4 py-3 text-right text-slate-600 hidden sm:table-cell">{row.competition_entries}</td>
                  <td className="px-3 sm:px-4 py-3 text-right">
                    <span className="flex items-center justify-end gap-1 text-amber-600 font-medium">
                      <Star className="w-3.5 h-3.5" />
                      {row.medals}
                    </span>
                  </td>
                  <td className="px-3 sm:px-4 py-3 text-right text-slate-600 hidden md:table-cell">{row.grade_passages}</td>
                  <td className="px-3 sm:px-4 py-3 text-right">
                    <span className={`text-xs sm:text-sm font-bold ${row.performance_score >= 85 ? 'text-emerald-600' : row.performance_score >= 70 ? 'text-amber-600' : 'text-red-600'}`}>
                      {row.performance_score}/100
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Revenue Audit ───────────────────────────────────────────────────────

function RevenueAuditTab({ data, onEmptyExport }: { data: RevenueAudit[]; onEmptyExport: () => void }) {
  const handleExport = () => {
    if (data.length === 0) { onEmptyExport(); return; }
    downloadCSV('audit_revenus.csv',
      ['period', 'category', 'expected', 'collected', 'variance', 'variance_pct', 'status'],
      data as unknown as Record<string, unknown>[]
    );
  };

  const statusConfig = {
    balanced: { label: 'Équilibré', bg: 'bg-emerald-50', text: 'text-emerald-700', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
    surplus: { label: 'Excédent', bg: 'bg-sky-50', text: 'text-sky-700', icon: <ArrowUpRight className="w-3.5 h-3.5" /> },
    deficit: { label: 'Déficit', bg: 'bg-red-50', text: 'text-red-700', icon: <ArrowDownRight className="w-3.5 h-3.5" /> },
  };

  const totalExpected = data.reduce((s, d) => s + d.expected, 0);
  const totalCollected = data.reduce((s, d) => s + d.collected, 0);
  const totalVariance = totalCollected - totalExpected;
  const overallRate = totalExpected > 0 ? (totalCollected / totalExpected) * 100 : 0;

  const chartData = data.map(d => ({
    name: `${d.period} — ${d.category.split(' ')[0]}`,
    Prévu: Math.round(d.expected / 1000),
    Collecté: Math.round(d.collected / 1000),
  }));

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-indigo-600 font-medium uppercase tracking-wide mb-1">Total Prévu</p>
          <p className="text-base sm:text-lg font-bold text-indigo-900 truncate">{formatFCFA(totalExpected)}</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-emerald-600 font-medium uppercase tracking-wide mb-1">Total Collecté</p>
          <p className="text-base sm:text-lg font-bold text-emerald-900 truncate">{formatFCFA(totalCollected)}</p>
        </div>
        <div className={`border rounded-xl p-3 sm:p-4 ${totalVariance >= 0 ? 'bg-sky-50 border-sky-100' : 'bg-red-50 border-red-100'}`}>
          <p className={`text-[10px] sm:text-xs font-medium uppercase tracking-wide mb-1 ${totalVariance >= 0 ? 'text-sky-600' : 'text-red-600'}`}>Écart Global</p>
          <p className={`text-base sm:text-lg font-bold truncate ${totalVariance >= 0 ? 'text-sky-900' : 'text-red-900'}`}>
            {totalVariance >= 0 ? '+' : ''}{formatFCFA(totalVariance)}
          </p>
        </div>
        <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs text-amber-600 font-medium uppercase tracking-wide mb-1">Taux Collecte</p>
          <p className="text-base sm:text-lg font-bold text-amber-900">{formatPct(overallRate)}</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
        <SectionHeader title="Prévu vs Collecté par Période (milliers FCFA)" onExport={handleExport} />
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 50 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" interval={0} />
            <YAxis tick={{ fontSize: 10 }} width={35} />
            <Tooltip formatter={(v: number) => `${Math.round(v)}k FCFA`} />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar dataKey="Prévu" fill="#94a3b8" radius={[4, 4, 0, 0]} />
            <Bar dataKey="Collecté" fill="#6366f1" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-800">Détail Audit par Catégorie</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[480px]">
            <thead className="bg-slate-50">
              <tr>
                <th className="text-left px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Période</th>
                <th className="text-left px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Prévu</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Collecté</th>
                <th className="text-right px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Écart</th>
                <th className="text-center px-3 sm:px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((row) => {
                const cfg = statusConfig[row.status];
                return (
                  <tr key={row.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 sm:px-4 py-3 text-slate-600 text-xs font-medium">{row.period}</td>
                    <td className="px-3 sm:px-4 py-3 font-medium text-slate-800 text-xs sm:text-sm">{row.category}</td>
                    <td className="px-3 sm:px-4 py-3 text-right text-slate-600 text-xs hidden sm:table-cell">{formatFCFA(row.expected)}</td>
                    <td className="px-3 sm:px-4 py-3 text-right font-medium text-slate-800 text-xs sm:text-sm">{formatFCFA(row.collected)}</td>
                    <td className={`px-3 sm:px-4 py-3 text-right font-semibold text-xs sm:text-sm ${row.variance > 0 ? 'text-sky-600' : row.variance < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                      {row.variance > 0 ? '+' : ''}{formatFCFA(row.variance)}
                    </td>
                    <td className="px-3 sm:px-4 py-3 text-center">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.text}`}>
                        {cfg.icon}
                        <span className="hidden sm:inline">{cfg.label}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type TabKey = 'revenue' | 'registrations' | 'belt' | 'clubs' | 'audit';

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'revenue', label: 'Revenus Compétitions', icon: <DollarSign className="w-4 h-4" /> },
  { key: 'registrations', label: 'Tendances Inscriptions', icon: <TrendingUp className="w-4 h-4" /> },
  { key: 'belt', label: 'Progression Grades', icon: <Award className="w-4 h-4" /> },
  { key: 'clubs', label: 'Performance Clubs', icon: <Building2 className="w-4 h-4" /> },
  { key: 'audit', label: 'Audit Revenus', icon: <ShieldCheck className="w-4 h-4" /> },
];

export default function AdminReportingDashboard() {
  const { addToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabKey>('revenue');
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const [competitionRevenue, setCompetitionRevenue] = useState<CompetitionRevenue[]>([]);
  const [registrationTrends, setRegistrationTrends] = useState<RegistrationTrend[]>([]);
  const [beltProgression, setBeltProgression] = useState<BeltProgression[]>([]);
  const [clubPerformance, setClubPerformance] = useState<ClubPerformance[]>([]);
  const [revenueAudits, setRevenueAudits] = useState<RevenueAudit[]>([]);
  const [kpis, setKpis] = useState<KPISummary>({
    total_revenue: null, total_athletes: null, total_competitions: null,
    avg_pass_rate: null, revenue_trend: 'neutral', athlete_trend: 'neutral',
  });

  const warnEmptyExport = useCallback(() => {
    addToast('warning', 'Aucune donnée à exporter pour cette section. Aucun fichier généré.');
  }, [addToast]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [entriesRes, competitionsRes, athletesRes, gradeRes, clubsRes, trendRes] = await Promise.all([
        supabase.from('competition_public_entries').select('competition_id, club_name, payment_status, fee_amount:entry_fee').limit(500),
        supabase.from('competitions').select('id, name, start_date:date_start').order('date_start', { ascending: false }).limit(50),
        supabase.from('athletes').select('id, club', { count: 'exact' }).limit(500),
        supabase.from('grade_passages').select('belt_level:target_belt, result:exam_result').limit(500),
        supabase.from('clubs').select('id, name').limit(100),
        supabase.from('athlete_competition_entries').select('created_at, discipline').order('created_at', { ascending: true }).limit(500),
      ]);

      // Build competition revenue
      let totalRevenue: number | null = null;
      if (!competitionsRes.error && !entriesRes.error) {
        const revenueMap: Record<string, CompetitionRevenue> = {};
        for (const comp of competitionsRes.data ?? []) {
          revenueMap[comp.id] = {
            competition_name: comp.name || 'Compétition',
            total_entries: 0,
            total_revenue: 0,
            paid: 0,
            pending: 0,
            unpaid: 0,
            date: comp.start_date || new Date().toISOString(),
          };
        }
        for (const entry of entriesRes.data ?? []) {
          const r = revenueMap[entry.competition_id];
          if (!r) continue;
          const fee = Number(entry.fee_amount ?? 0);
          r.total_entries++;
          r.total_revenue += fee;
          if (entry.payment_status === 'paid') r.paid += fee;
          else if (entry.payment_status === 'pending_verification') r.pending += fee;
          else r.unpaid += fee;
        }
        const revArr = Object.values(revenueMap).filter(r => r.total_entries > 0);
        setCompetitionRevenue(revArr);
        totalRevenue = revArr.reduce((s, d) => s + d.paid, 0);

        // Derive revenue audits from real competition revenues
        const audits: RevenueAudit[] = revArr.map((r, idx) => {
          const variance = r.paid - r.total_revenue;
          const variancePct = r.total_revenue > 0 ? (variance / r.total_revenue) * 100 : 0;
          return {
            id: String(idx + 1),
            period: new Date(r.date).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }),
            category: r.competition_name,
            expected: r.total_revenue,
            collected: r.paid,
            variance,
            variance_pct: variancePct,
            status: variance === 0 ? 'balanced' : variance > 0 ? 'surplus' : 'deficit',
          };
        });
        setRevenueAudits(audits);
      } else {
        setCompetitionRevenue([]);
        setRevenueAudits([]);
      }

      // Registration trends from athlete_competition_entries
      if (!trendRes.error && trendRes.data) {
        const monthMap: Record<string, RegistrationTrend> = {};
        for (const entry of trendRes.data) {
          if (!entry.created_at) continue;
          const d = new Date(entry.created_at);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const label = d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
          if (!monthMap[key]) monthMap[key] = { month: label, kyorugi: 0, poomsae: 0, total: 0 };
          const disc = (entry.discipline || '').toLowerCase();
          if (disc.includes('poomsae')) monthMap[key].poomsae++;
          else monthMap[key].kyorugi++;
          monthMap[key].total++;
        }
        setRegistrationTrends(Object.values(monthMap).slice(-6));
      } else {
        setRegistrationTrends([]);
      }

      // Belt progression from grade_passages
      let avgPassRate: number | null = null;
      if (!gradeRes.error && gradeRes.data) {
        const beltMap: Record<string, { total: number; passed: number; failed: number }> = {};
        for (const gp of gradeRes.data) {
          const belt = gp.belt_level || 'Inconnu';
          if (!beltMap[belt]) beltMap[belt] = { total: 0, passed: 0, failed: 0 };
          beltMap[belt].total++;
          if (gp.result === 'passed' || gp.result === 'reçu') beltMap[belt].passed++;
          else beltMap[belt].failed++;
        }
        const beltArr: BeltProgression[] = Object.entries(beltMap).map(([belt, v]) => ({
          belt_level: belt,
          total_passages: v.total,
          passed: v.passed,
          failed: v.failed,
          pass_rate: v.total > 0 ? (v.passed / v.total) * 100 : 0,
        }));
        setBeltProgression(beltArr);
        avgPassRate = beltArr.length > 0 ? beltArr.reduce((s, b) => s + b.pass_rate, 0) / beltArr.length : 0;
      } else {
        setBeltProgression([]);
      }

      // Club performance from real clubs + athletes + entries
      if (!clubsRes.error && clubsRes.data) {
        const athByClub: Record<string, number> = {};
        for (const a of athletesRes.data ?? []) {
          if (a.club) athByClub[a.club] = (athByClub[a.club] ?? 0) + 1;
        }
        const entriesByClub: Record<string, number> = {};
        for (const e of entriesRes.data ?? []) {
          if (e.club_name) entriesByClub[e.club_name] = (entriesByClub[e.club_name] ?? 0) + 1;
        }
        const clubPerf: ClubPerformance[] = clubsRes.data.map(c => {
          const name = c.name || 'Club';
          const athCount = athByClub[name] ?? 0;
          const entryCount = entriesByClub[name] ?? 0;
          const score = Math.min(100, athCount * 2 + entryCount * 3);
          return {
            club_name: name,
            athlete_count: athCount,
            competition_entries: entryCount,
            medals: 0,
            grade_passages: 0,
            performance_score: score,
          };
        }).sort((a, b) => b.performance_score - a.performance_score);
        setClubPerformance(clubPerf);
      } else {
        setClubPerformance([]);
      }

      setKpis({
        total_revenue: totalRevenue,
        total_athletes: athletesRes.error ? null : (athletesRes.count ?? 0),
        total_competitions: competitionsRes.error ? null : (competitionsRes.data?.length ?? 0),
        avg_pass_rate: avgPassRate,
        revenue_trend: 'neutral',
        athlete_trend: 'neutral',
      });

      setLastRefresh(new Date());
    } catch {
      setCompetitionRevenue([]);
      setRegistrationTrends([]);
      setBeltProgression([]);
      setClubPerformance([]);
      setRevenueAudits([]);
      setKpis({
        total_revenue: null, total_athletes: null, total_competitions: null,
        avg_pass_rate: null, revenue_trend: 'neutral', athlete_trend: 'neutral',
      });
      addToast('error', 'Impossible de charger les données de reporting.');
    } finally {
      setLoading(false);
    }
  }, [supabase, addToast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleExportAll = () => {
    if (kpis.total_revenue === null && kpis.total_athletes === null && kpis.total_competitions === null && kpis.avg_pass_rate === null) {
      addToast('warning', 'Aucune donnée disponible à exporter. Aucun fichier généré.');
      return;
    }
    downloadCSV('rapport_admin_complet.csv',
      ['section', 'label', 'value'],
      [
        { section: 'KPI', label: 'Total Revenus', value: kpis.total_revenue === null ? '—' : formatFCFA(kpis.total_revenue) },
        { section: 'KPI', label: 'Total Athlètes', value: kpis.total_athletes === null ? '—' : kpis.total_athletes },
        { section: 'KPI', label: 'Compétitions', value: kpis.total_competitions === null ? '—' : kpis.total_competitions },
        { section: 'KPI', label: 'Taux Moyen Passages', value: kpis.avg_pass_rate === null ? '—' : formatPct(kpis.avg_pass_rate) },
      ]
    );
    addToast('success', 'Rapport exporté avec succès');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-5 sm:mb-8">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Tableau de Bord Reporting Admin</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Revenus, inscriptions, grades, clubs et audits financiers
              {lastRefresh && (
                <span className="ml-2 text-slate-400">
                  · Actualisé à {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={fetchData}
              disabled={loading}
              className="flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 px-3 sm:px-4 py-2 rounded-lg transition-all shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
            <button
              onClick={handleExportAll}
              className="flex items-center gap-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 px-3 sm:px-4 py-2 rounded-lg transition-colors shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Exporter Rapport</span>
              <span className="sm:hidden">Exporter</span>
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
            <span className="ml-3 text-slate-500 text-sm">Chargement des données...</span>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5 sm:mb-8">
              <KPICard
                label="Revenus Collectés"
                value={kpis.total_revenue === null ? '—' : formatFCFA(kpis.total_revenue)}
                sub="Toutes compétitions"
                icon={<DollarSign className="w-5 h-5 text-indigo-600" />}
                accent="bg-indigo-50"
              />
              <KPICard
                label="Athlètes Enregistrés"
                value={kpis.total_athletes === null ? '—' : String(kpis.total_athletes)}
                sub="Base fédérale"
                icon={<Users className="w-5 h-5 text-violet-600" />}
                accent="bg-violet-50"
              />
              <KPICard
                label="Compétitions"
                value={kpis.total_competitions === null ? '—' : String(kpis.total_competitions)}
                sub="Saison en cours"
                icon={<Trophy className="w-5 h-5 text-amber-600" />}
                accent="bg-amber-50"
              />
              <KPICard
                label="Taux Moyen Passages"
                value={kpis.avg_pass_rate === null ? '—' : formatPct(kpis.avg_pass_rate)}
                sub="Tous grades confondus"
                trend={kpis.avg_pass_rate === null ? 'neutral' : kpis.avg_pass_rate >= 75 ? 'up' : 'down'}
                icon={<Award className="w-5 h-5 text-emerald-600" />}
                accent="bg-emerald-50"
              />
            </div>

            {/* Tabs */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 overflow-x-auto">
                <div className="flex min-w-max">
                  {TABS.map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-3 sm:py-3.5 text-xs sm:text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                        activeTab === tab.key
                          ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50' :'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {tab.icon}
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 sm:p-5 lg:p-6">
                {activeTab === 'revenue' && <CompetitionRevenueTab data={competitionRevenue} onEmptyExport={warnEmptyExport} />}
                {activeTab === 'registrations' && <RegistrationTrendsTab data={registrationTrends} onEmptyExport={warnEmptyExport} />}
                {activeTab === 'belt' && <BeltProgressionTab data={beltProgression} onEmptyExport={warnEmptyExport} />}
                {activeTab === 'clubs' && <ClubPerformanceTab data={clubPerformance} onEmptyExport={warnEmptyExport} />}
                {activeTab === 'audit' && <RevenueAuditTab data={revenueAudits} onEmptyExport={warnEmptyExport} />}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
