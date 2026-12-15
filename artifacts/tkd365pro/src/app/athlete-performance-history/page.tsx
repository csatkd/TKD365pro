'use client';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Trophy, Shield, TrendingUp, Calendar, CheckCircle2, XCircle, Clock, AlertCircle, Star, Target, ChevronRight, Activity, BarChart2, Medal, User, Hash, Minus, Search } from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Legend
} from 'recharts';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteInfo {
  id: string;
  name: string;
  license_no: string | null;
  club: string | null;
  belt: string | null;
  status: string | null;
  category: string | null;
  gender: string | null;
  age: number | null;
}

interface BeltHistoryEntry {
  id: string;
  belt: string;
  exam_date: string | null;
  certified_by: string | null;
  notes: string | null;
  created_at: string;
}

interface KyorugiResult {
  id: string;
  competition_id: string | null;
  competition_name: string;
  competition_date: string | null;
  category: string | null;
  rank_position: number | null;
  total_score: number | null;
  wins: number;
  losses: number;
  status: string | null;
}

interface PoomsaeResult {
  id: string;
  competition_id: string | null;
  competition_name: string;
  competition_date: string | null;
  category: string | null;
  rank_position: number | null;
  total_score: number | null;
  status: string | null;
}

interface CasseResult {
  id: string;
  competition_id: string | null;
  competition_name: string;
  competition_date: string | null;
  category: string | null;
  rank_position: number | null;
  total_score: number | null;
  status: string | null;
}

interface RegistrationEntry {
  id: string;
  competition_name: string;
  discipline: string;
  status: string;
  registration_date: string | null;
  competition_date: string | null;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_ORDER = [
  'Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge',
  '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'
];

const BELT_STYLES: Record<string, { bg: string; text: string; border: string; bar: string }> = {
  'Blanche':  { bg: 'bg-slate-100',  text: 'text-slate-700',  border: 'border-slate-300',  bar: 'bg-slate-400' },
  'Jaune':    { bg: 'bg-yellow-100', text: 'text-yellow-700', border: 'border-yellow-300', bar: 'bg-yellow-400' },
  'Orange':   { bg: 'bg-orange-100', text: 'text-orange-700', border: 'border-orange-300', bar: 'bg-orange-500' },
  'Verte':    { bg: 'bg-green-100',  text: 'text-green-700',  border: 'border-green-300',  bar: 'bg-green-500' },
  'Bleue':    { bg: 'bg-blue-100',   text: 'text-blue-700',   border: 'border-blue-300',   bar: 'bg-blue-500' },
  'Rouge':    { bg: 'bg-red-100',    text: 'text-red-700',    border: 'border-red-300',    bar: 'bg-red-500' },
  '1er Dan':  { bg: 'bg-zinc-900',   text: 'text-zinc-100',   border: 'border-zinc-700',   bar: 'bg-zinc-800' },
  '2e Dan':   { bg: 'bg-zinc-900',   text: 'text-zinc-100',   border: 'border-zinc-700',   bar: 'bg-zinc-800' },
  '3e Dan':   { bg: 'bg-zinc-900',   text: 'text-zinc-100',   border: 'border-zinc-700',   bar: 'bg-zinc-800' },
  '4e Dan':   { bg: 'bg-zinc-900',   text: 'text-zinc-100',   border: 'border-zinc-700',   bar: 'bg-zinc-800' },
  '5e Dan':   { bg: 'bg-zinc-900',   text: 'text-zinc-100',   border: 'border-zinc-700',   bar: 'bg-zinc-800' },
  '6e Dan':   { bg: 'bg-zinc-900',   text: 'text-zinc-100',   border: 'border-zinc-700',   bar: 'bg-zinc-800' },
};

const DISCIPLINE_COLORS = {
  Kyorugi: { pill: 'bg-red-50 text-red-700 border border-red-200',   dot: 'bg-red-500',    chart: '#ef4444' },
  Poomsae: { pill: 'bg-amber-50 text-amber-700 border border-amber-200', dot: 'bg-amber-500', chart: '#f59e0b' },
  Casse:   { pill: 'bg-purple-50 text-purple-700 border border-purple-200', dot: 'bg-purple-500', chart: '#8b5cf6' },
};

const STATUS_CONFIG: Record<string, { label: string; icon: React.ReactNode; cls: string }> = {
  approved:   { label: 'Approuvé',   icon: <CheckCircle2 size={13} />, cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  pending:    { label: 'En attente', icon: <Clock size={13} />,        cls: 'bg-amber-50 text-amber-700 border border-amber-200' },
  rejected:   { label: 'Refusé',     icon: <XCircle size={13} />,      cls: 'bg-red-50 text-red-700 border border-red-200' },
  active:     { label: 'Actif',      icon: <CheckCircle2 size={13} />, cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  inactive:   { label: 'Inactif',    icon: <Minus size={13} />,        cls: 'bg-slate-100 text-slate-600 border border-slate-200' },
  suspended:  { label: 'Suspendu',   icon: <AlertCircle size={13} />,  cls: 'bg-orange-50 text-orange-700 border border-orange-200' },
  confirmed:  { label: 'Confirmé',   icon: <CheckCircle2 size={13} />, cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  cancelled:  { label: 'Annulé',     icon: <XCircle size={13} />,      cls: 'bg-red-50 text-red-700 border border-red-200' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(d: string | null | undefined) {
  if (!d) return '—';
  try { return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d)); }
  catch { return d; }
}

function getBeltProgress(belt: string | null): number {
  if (!belt) return 0;
  const idx = BELT_ORDER.indexOf(belt);
  return idx < 0 ? 0 : Math.round(((idx + 1) / BELT_ORDER.length) * 100);
}

function getBeltStyle(belt: string | null) {
  if (!belt) return { bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-200', bar: 'bg-slate-400' };
  return BELT_STYLES[belt] ?? { bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-200', bar: 'bg-slate-400' };
}

function getRankBadge(rank: number | null) {
  if (!rank) return null;
  if (rank === 1) return { icon: '🥇', cls: 'bg-yellow-50 text-yellow-700 border border-yellow-200' };
  if (rank === 2) return { icon: '🥈', cls: 'bg-slate-100 text-slate-700 border border-slate-200' };
  if (rank === 3) return { icon: '🥉', cls: 'bg-orange-50 text-orange-700 border border-orange-200' };
  return { icon: `#${rank}`, cls: 'bg-slate-50 text-slate-600 border border-slate-200' };
}

function StatusBadge({ status }: { status: string | null }) {
  const key = (status ?? '').toLowerCase();
  const cfg = STATUS_CONFIG[key] ?? { label: status ?? '—', icon: <Minus size={13} />, cls: 'bg-slate-100 text-slate-600 border border-slate-200' };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.cls}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthletePerformanceHistoryPage() {
  const { profile } = useAuth();
  const supabase = createClient();

  const [athlete, setAthlete] = useState<AthleteInfo | null>(null);
  const [beltHistory, setBeltHistory] = useState<BeltHistoryEntry[]>([]);
  const [kyorugiResults, setKyorugiResults] = useState<KyorugiResult[]>([]);
  const [poomsaeResults, setPoomsaeResults] = useState<PoomsaeResult[]>([]);
  const [casseResults, setCasseResults] = useState<CasseResult[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<'overview' | 'kyorugi' | 'poomsae' | 'casse' | 'registrations' | 'belt'>('overview');
  const [filterDiscipline, setFilterDiscipline] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      // Resolve athlete
      let athleteData: AthleteInfo | null = null;
      if (profile?.tkdCode) {
        const { data } = await supabase.from('athletes').select('id,name,license_no,club,belt,status,category,gender,age').eq('license_no', profile.tkdCode).maybeSingle();
        if (data) athleteData = data;
      }
      if (!athleteData && profile?.fullName) {
        const { data } = await supabase.from('athletes').select('id,name,license_no,club,belt,status,category,gender,age').ilike('name', `%${profile.fullName}%`).limit(1).maybeSingle();
        if (data) athleteData = data;
      }
      if (!athleteData) {
        const { data } = await supabase.from('athletes').select('id,name,license_no,club,belt,status,category,gender,age').limit(1).maybeSingle();
        if (data) athleteData = data;
      }
      setAthlete(athleteData);

      if (!athleteData) { setLoading(false); return; }

      const aid = athleteData.id;

      // Belt history
      const { data: beltData } = await supabase
        .from('athlete_belt_history')
        .select('id,belt,exam_date,certified_by,notes,created_at')
        .eq('athlete_id', aid)
        .order('exam_date', { ascending: true });
      setBeltHistory(beltData ?? []);

      // Kyorugi final results
      const { data: kyoData } = await supabase
        .from('kyorugi_final_results')
        .select('id,competition_id,category:category_name,rank_position:final_rank,total_score,competitions(name,start_date:date_start)')
        .eq('athlete_name', athleteData.name ?? '')
        .order('created_at', { ascending: false })
        .limit(50);

      setKyorugiResults(
        (kyoData ?? []).map((r: any) => ({
          id: r.id,
          competition_id: r.competition_id,
          competition_name: r.competitions?.name ?? 'Compétition',
          competition_date: r.competitions?.start_date ?? null,
          category: r.category,
          rank_position: r.rank_position,
          total_score: r.total_score,
          wins: r.wins ?? 0,
          losses: r.losses ?? 0,
          status: r.status,
        }))
      );

      // Poomsae final results
      const { data: pooData } = await supabase
        .from('poomsae_final_results')
        .select('id,competition_id,category:category_name,rank_position:final_rank,total_score,competitions(name,start_date:date_start)')
        .eq('athlete_name', athleteData.name ?? '')
        .order('created_at', { ascending: false })
        .limit(50);

      setPoomsaeResults(
        (pooData ?? []).map((r: any) => ({
          id: r.id,
          competition_id: r.competition_id,
          competition_name: r.competitions?.name ?? 'Compétition',
          competition_date: r.competitions?.start_date ?? null,
          category: r.category,
          rank_position: r.rank_position,
          total_score: r.total_score,
          status: r.status,
        }))
      );

      // Casse final results
      const { data: casData } = await supabase
        .from('casse_final_results')
        .select('id,competition_id,category:category_name,rank_position:final_rank,total_score,competitions(name,start_date:date_start)')
        .eq('athlete_name', athleteData.name ?? '')
        .order('created_at', { ascending: false })
        .limit(50);

      setCasseResults(
        (casData ?? []).map((r: any) => ({
          id: r.id,
          competition_id: r.competition_id,
          competition_name: r.competitions?.name ?? 'Compétition',
          competition_date: r.competitions?.start_date ?? null,
          category: r.category,
          rank_position: r.rank_position,
          total_score: r.total_score,
          status: r.status,
        }))
      );

      // Registrations: kyorugi
      const [kyoReg, pooReg, casReg] = await Promise.all([
        supabase.from('kyorugi_registrations').select('id,status:registration_status,created_at,competition_id,competitions(name,start_date:date_start)').eq('athlete_id', aid).order('created_at', { ascending: false }).limit(30),
        supabase.from('poomsae_registrations').select('id,status:registration_status,created_at,competition_id,competitions(name,start_date:date_start)').eq('athlete_license', athleteData.license_no ?? '').order('created_at', { ascending: false }).limit(30),
        supabase.from('casse_registrations').select('id,status:registration_status,created_at,competition_id,competitions(name,start_date:date_start)').eq('athlete_license', athleteData.license_no ?? '').order('created_at', { ascending: false }).limit(30),
      ]);

      const allRegs: RegistrationEntry[] = [
        ...(kyoReg.data ?? []).map((r: any) => ({
          id: r.id, competition_name: r.competitions?.name ?? 'Compétition', discipline: 'Kyorugi',
          status: r.status ?? 'pending', registration_date: r.created_at, competition_date: r.competitions?.start_date ?? null,
        })),
        ...(pooReg.data ?? []).map((r: any) => ({
          id: r.id, competition_name: r.competitions?.name ?? 'Compétition', discipline: 'Poomsae',
          status: r.status ?? 'pending', registration_date: r.created_at, competition_date: r.competitions?.start_date ?? null,
        })),
        ...(casReg.data ?? []).map((r: any) => ({
          id: r.id, competition_name: r.competitions?.name ?? 'Compétition', discipline: 'Cassé',
          status: r.status ?? 'pending', registration_date: r.created_at, competition_date: r.competitions?.start_date ?? null,
        })),
      ].sort((a, b) => new Date(b.registration_date ?? 0).getTime() - new Date(a.registration_date ?? 0).getTime());

      setRegistrations(allRegs);
    } catch (err) {
      console.error('Error fetching athlete performance history:', err);
    } finally {
      setLoading(false);
    }
  }, [profile, supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Derived stats ──────────────────────────────────────────────────────────

  const totalCompetitions = new Set([
    ...kyorugiResults.map(r => r.competition_id),
    ...poomsaeResults.map(r => r.competition_id),
    ...casseResults.map(r => r.competition_id),
  ]).size;

  const medals = {
    gold:   [...kyorugiResults, ...poomsaeResults, ...casseResults].filter(r => r.rank_position === 1).length,
    silver: [...kyorugiResults, ...poomsaeResults, ...casseResults].filter(r => r.rank_position === 2).length,
    bronze: [...kyorugiResults, ...poomsaeResults, ...casseResults].filter(r => r.rank_position === 3).length,
  };

  const kyoWinRate = kyorugiResults.length > 0
    ? Math.round((kyorugiResults.reduce((s, r) => s + r.wins, 0) / (kyorugiResults.reduce((s, r) => s + r.wins + r.losses, 0) || 1)) * 100)
    : 0;

  const beltProgress = getBeltProgress(athlete?.belt ?? null);
  const beltStyle = getBeltStyle(athlete?.belt ?? null);
  const currentBeltIdx = BELT_ORDER.indexOf(athlete?.belt ?? '');

  // Progression chart data (score over time per discipline)
  const progressionData = (() => {
    const map: Record<string, { date: string; Kyorugi?: number; Poomsae?: number; Casse?: number }> = {};
    kyorugiResults.forEach(r => {
      if (!r.competition_date) return;
      const key = r.competition_date.slice(0, 7);
      if (!map[key]) map[key] = { date: key };
      map[key].Kyorugi = r.total_score ?? 0;
    });
    poomsaeResults.forEach(r => {
      if (!r.competition_date) return;
      const key = r.competition_date.slice(0, 7);
      if (!map[key]) map[key] = { date: key };
      map[key].Poomsae = r.total_score ?? 0;
    });
    casseResults.forEach(r => {
      if (!r.competition_date) return;
      const key = r.competition_date.slice(0, 7);
      if (!map[key]) map[key] = { date: key };
      map[key].Casse = r.total_score ?? 0;
    });
    return Object.values(map).sort((a, b) => a.date.localeCompare(b.date));
  })();

  // Medals chart data
  const medalsChartData = [
    { discipline: 'Kyorugi', Or: kyorugiResults.filter(r => r.rank_position === 1).length, Argent: kyorugiResults.filter(r => r.rank_position === 2).length, Bronze: kyorugiResults.filter(r => r.rank_position === 3).length },
    { discipline: 'Poomsae', Or: poomsaeResults.filter(r => r.rank_position === 1).length, Argent: poomsaeResults.filter(r => r.rank_position === 2).length, Bronze: poomsaeResults.filter(r => r.rank_position === 3).length },
    { discipline: 'Casse',   Or: casseResults.filter(r => r.rank_position === 1).length,   Argent: casseResults.filter(r => r.rank_position === 2).length,   Bronze: casseResults.filter(r => r.rank_position === 3).length },
  ];

  // Filtered registrations
  const filteredRegs = registrations.filter(r => {
    const matchDiscipline = filterDiscipline === 'all' || r.discipline === filterDiscipline;
    const matchSearch = !searchQuery || r.competition_name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchDiscipline && matchSearch;
  });

  const TABS = [
    { key: 'overview',       label: 'Vue d\'ensemble', icon: <BarChart2 size={15} /> },
    { key: 'kyorugi',        label: 'Kyorugi',         icon: <Trophy size={15} /> },
    { key: 'poomsae',        label: 'Poomsae',         icon: <Star size={15} /> },
    { key: 'casse',          label: 'Casse',           icon: <Target size={15} /> },
    { key: 'registrations',  label: 'Inscriptions',    icon: <Calendar size={15} /> },
    { key: 'belt',           label: 'Progression Ceinture', icon: <Shield size={15} /> },
  ] as const;

  // ─── Render ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-slate-200 border-t-slate-700 rounded-full animate-spin" />
            <p className="text-sm text-slate-500 font-medium">Chargement de l'historique…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">

        {/* ── Header ── */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="h-2 bg-gradient-to-r from-slate-700 via-slate-600 to-slate-500" />
          <div className="p-6 flex flex-col sm:flex-row gap-5 items-start sm:items-center">
            {/* Avatar */}
            <div className="w-16 h-16 rounded-2xl bg-slate-100 border-2 border-slate-200 flex items-center justify-center flex-shrink-0">
              <User size={28} className="text-slate-400" />
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h1 className="text-xl font-bold text-slate-900 truncate">{athlete?.name ?? 'Athlète'}</h1>
                <StatusBadge status={athlete?.status ?? 'active'} />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
                {athlete?.license_no && <span className="flex items-center gap-1"><Hash size={12} />{athlete.license_no}</span>}
                {athlete?.club && <span className="flex items-center gap-1"><User size={12} />{athlete.club}</span>}
                {athlete?.category && <span className="flex items-center gap-1"><Target size={12} />{athlete.category}</span>}
              </div>
            </div>

            {/* Belt badge */}
            {athlete?.belt && (
              <div className={`flex-shrink-0 px-4 py-2 rounded-xl border-2 ${beltStyle.bg} ${beltStyle.text} ${beltStyle.border}`}>
                <div className="text-xs font-medium opacity-70 mb-0.5">Ceinture actuelle</div>
                <div className="text-base font-bold">{athlete.belt}</div>
                <div className="mt-1.5 h-1.5 bg-white/40 rounded-full overflow-hidden w-24">
                  <div className={`h-full rounded-full ${beltStyle.bar}`} style={{ width: `${beltProgress}%` }} />
                </div>
                <div className="text-xs opacity-60 mt-0.5">{beltProgress}% progression</div>
              </div>
            )}
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-100 border-t border-slate-100">
            {[
              { label: 'Compétitions', value: totalCompetitions, icon: <Trophy size={16} className="text-slate-500" /> },
              { label: 'Médailles Or', value: medals.gold, icon: <span className="text-base">🥇</span> },
              { label: 'Médailles Argent', value: medals.silver, icon: <span className="text-base">🥈</span> },
              { label: 'Taux Victoire Kyorugi', value: `${kyoWinRate}%`, icon: <TrendingUp size={16} className="text-slate-500" /> },
            ].map(kpi => (
              <div key={kpi.label} className="flex items-center gap-3 px-5 py-4">
                <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center flex-shrink-0">{kpi.icon}</div>
                <div>
                  <div className="text-xl font-bold text-slate-900">{kpi.value}</div>
                  <div className="text-xs text-slate-500">{kpi.label}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 overflow-x-auto shadow-sm">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === tab.key
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.icon}{tab.label}
            </button>
          ))}
        </div>

        {/* ── Overview ── */}
        {activeTab === 'overview' && (
          <div className="space-y-5">
            {/* Medals summary */}
            <div className="grid grid-cols-3 gap-4">
              {[
                { label: 'Or', count: medals.gold, emoji: '🥇', cls: 'bg-yellow-50 border-yellow-200' },
                { label: 'Argent', count: medals.silver, emoji: '🥈', cls: 'bg-slate-50 border-slate-200' },
                { label: 'Bronze', count: medals.bronze, emoji: '🥉', cls: 'bg-orange-50 border-orange-200' },
              ].map(m => (
                <div key={m.label} className={`rounded-xl border p-4 text-center ${m.cls}`}>
                  <div className="text-3xl mb-1">{m.emoji}</div>
                  <div className="text-2xl font-bold text-slate-900">{m.count}</div>
                  <div className="text-xs text-slate-500 font-medium">{m.label}</div>
                </div>
              ))}
            </div>

            {/* Discipline summary cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { label: 'Kyorugi', results: kyorugiResults, color: DISCIPLINE_COLORS.Kyorugi },
                { label: 'Poomsae', results: poomsaeResults, color: DISCIPLINE_COLORS.Poomsae },
                { label: 'Casse',   results: casseResults,   color: DISCIPLINE_COLORS.Casse },
              ].map(disc => {
                const best = disc.results.reduce((b, r) => (!b || (r.rank_position ?? 99) < (b.rank_position ?? 99)) ? r : b, null as any);
                const podiums = disc.results.filter(r => r.rank_position && r.rank_position <= 3).length;
                return (
                  <div key={disc.label} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${disc.color.pill}`}>{disc.label}</span>
                      <span className="text-xs text-slate-400">{disc.results.length} résultat{disc.results.length !== 1 ? 's' : ''}</span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-500">Meilleur classement</span>
                        <span className="font-semibold text-slate-800">{best?.rank_position ? `#${best.rank_position}` : '—'}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-500">Podiums</span>
                        <span className="font-semibold text-slate-800">{podiums}</span>
                      </div>
                      {disc.label === 'Kyorugi' && (
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Taux victoire</span>
                          <span className="font-semibold text-slate-800">{kyoWinRate}%</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Progression chart */}
            {progressionData.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
                  <Activity size={15} className="text-slate-400" />Progression des scores par discipline
                </h3>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={progressionData} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="Kyorugi" stroke={DISCIPLINE_COLORS.Kyorugi.chart} strokeWidth={2} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="Poomsae" stroke={DISCIPLINE_COLORS.Poomsae.chart} strokeWidth={2} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="Casse"   stroke={DISCIPLINE_COLORS.Casse.chart}   strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Medals chart */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center gap-2">
                <Medal size={15} className="text-slate-400" />Médailles par discipline
              </h3>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={medalsChartData} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="discipline" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} allowDecimals={false} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Or"     fill="#f59e0b" radius={[3,3,0,0]} />
                  <Bar dataKey="Argent" fill="#94a3b8" radius={[3,3,0,0]} />
                  <Bar dataKey="Bronze" fill="#f97316" radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* ── Kyorugi Results ── */}
        {activeTab === 'kyorugi' && (
          <ResultsTable
            title="Résultats Kyorugi"
            results={kyorugiResults}
            discipline="Kyorugi"
            showWinsLosses
          />
        )}

        {/* ── Poomsae Results ── */}
        {activeTab === 'poomsae' && (
          <ResultsTable
            title="Résultats Poomsae"
            results={poomsaeResults}
            discipline="Poomsae"
          />
        )}

        {/* ── Casse Results ── */}
        {activeTab === 'casse' && (
          <ResultsTable
            title="Résultats Casse"
            results={casseResults}
            discipline="Cassé"
          />
        )}

        {/* ── Registrations ── */}
        {activeTab === 'registrations' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Calendar size={16} className="text-slate-400" />
                Historique des Inscriptions
                <span className="text-xs font-normal text-slate-400 ml-1">({registrations.length})</span>
              </h2>
              <div className="flex gap-2 flex-wrap">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher…"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="pl-7 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 w-40"
                  />
                </div>
                <select
                  value={filterDiscipline}
                  onChange={e => setFilterDiscipline(e.target.value)}
                  className="text-sm border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-300"
                >
                  <option value="all">Toutes disciplines</option>
                  <option value="Kyorugi">Kyorugi</option>
                  <option value="Poomsae">Poomsae</option>
                  <option value="Cassé">Casse</option>
                </select>
              </div>
            </div>

            {filteredRegs.length === 0 ? (
              <div className="py-16 text-center">
                <Calendar size={32} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 text-sm">Aucune inscription trouvée</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {filteredRegs.map(reg => {
                  const disc = reg.discipline as keyof typeof DISCIPLINE_COLORS;
                  const discStyle = DISCIPLINE_COLORS[disc] ?? DISCIPLINE_COLORS.Kyorugi;
                  return (
                    <div key={reg.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors">
                      <div className={`w-2 h-2 rounded-full flex-shrink-0 ${discStyle.dot}`} />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-slate-800 truncate">{reg.competition_name}</div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${discStyle.pill}`}>{reg.discipline === 'Cassé' ? 'Casse' : reg.discipline}</span>
                          {reg.competition_date && <span className="text-xs text-slate-400">{fmt(reg.competition_date)}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        <span className="text-xs text-slate-400 hidden sm:block">{fmt(reg.registration_date)}</span>
                        <StatusBadge status={reg.status} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Belt Progression ── */}
        {activeTab === 'belt' && (
          <div className="space-y-5">
            {/* Current belt */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-800 mb-5 flex items-center gap-2">
                <Shield size={16} className="text-slate-400" />Progression de Ceinture
              </h2>

              {/* Belt ladder */}
              <div className="space-y-2">
                {BELT_ORDER.map((belt, idx) => {
                  const style = getBeltStyle(belt);
                  const isCurrent = belt === athlete?.belt;
                  const isPast = currentBeltIdx >= 0 && idx < currentBeltIdx;
                  return (
                    <div
                      key={belt}
                      className={`flex items-center gap-3 px-4 py-2.5 rounded-lg border transition-all ${
                        isCurrent
                          ? `${style.bg} ${style.border} shadow-sm ring-2 ring-offset-1 ring-slate-300`
                          : isPast
                          ? 'bg-slate-50 border-slate-100 opacity-70' :'bg-white border-slate-100 opacity-40'
                      }`}
                    >
                      <div className={`w-3 h-3 rounded-full flex-shrink-0 ${style.bar}`} />
                      <span className={`text-sm font-medium flex-1 ${isCurrent ? style.text : 'text-slate-600'}`}>{belt}</span>
                      {isCurrent && (
                        <span className="text-xs font-semibold bg-slate-900 text-white px-2 py-0.5 rounded-full">Actuel</span>
                      )}
                      {isPast && !isCurrent && (
                        <CheckCircle2 size={14} className="text-emerald-500" />
                      )}
                      {!isCurrent && !isPast && (
                        <ChevronRight size={14} className="text-slate-300" />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Progress bar */}
              <div className="mt-5">
                <div className="flex justify-between text-xs text-slate-500 mb-1.5">
                  <span>Progression globale</span>
                  <span className="font-semibold">{beltProgress}%</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ${beltStyle.bar}`}
                    style={{ width: `${beltProgress}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Belt history */}
            {beltHistory.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100">
                  <h3 className="text-sm font-semibold text-slate-700">Historique des passages de grade</h3>
                </div>
                <div className="divide-y divide-slate-50">
                  {beltHistory.map((entry, i) => {
                    const s = getBeltStyle(entry.belt);
                    return (
                      <div key={entry.id} className="flex items-center gap-4 px-5 py-3.5">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${s.bg} ${s.border} border`}>
                          <div className={`w-3 h-3 rounded-full ${s.bar}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className={`text-sm font-semibold ${s.text}`}>{entry.belt}</div>
                          {entry.certified_by && <div className="text-xs text-slate-400">Certifié par {entry.certified_by}</div>}
                          {entry.notes && <div className="text-xs text-slate-400 truncate">{entry.notes}</div>}
                        </div>
                        <div className="text-xs text-slate-400 flex-shrink-0">{fmt(entry.exam_date ?? entry.created_at)}</div>
                        {i === beltHistory.length - 1 && (
                          <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">Dernier</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {beltHistory.length === 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center shadow-sm">
                <Shield size={32} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 text-sm">Aucun historique de ceinture enregistré</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── ResultsTable sub-component ───────────────────────────────────────────────

interface ResultsTableProps {
  title: string;
  results: Array<{
    id: string;
    competition_name: string;
    competition_date: string | null;
    category: string | null;
    rank_position: number | null;
    total_score: number | null;
    wins?: number;
    losses?: number;
    status: string | null;
  }>;
  discipline: string;
  showWinsLosses?: boolean;
}

function ResultsTable({ title, results, discipline, showWinsLosses }: ResultsTableProps) {
  const discKey = discipline as keyof typeof DISCIPLINE_COLORS;
  const discStyle = DISCIPLINE_COLORS[discKey] ?? DISCIPLINE_COLORS.Kyorugi;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
          <Trophy size={16} className="text-slate-400" />{title}
        </h2>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${discStyle.pill}`}>
          {results.length} résultat{results.length !== 1 ? 's' : ''}
        </span>
      </div>

      {results.length === 0 ? (
        <div className="py-16 text-center">
          <Trophy size={32} className="mx-auto text-slate-300 mb-3" />
          <p className="text-slate-500 text-sm">Aucun résultat enregistré</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Classement</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Score</th>
                {showWinsLosses && <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">V/D</th>}
                <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {results.map(r => {
                const badge = getRankBadge(r.rank_position);
                return (
                  <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-slate-800">{r.competition_name}</td>
                    <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">{fmt(r.competition_date)}</td>
                    <td className="px-4 py-3.5 text-slate-600">{r.category ?? '—'}</td>
                    <td className="px-4 py-3.5 text-center">
                      {badge ? (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${badge.cls}`}>
                          {badge.icon}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono text-slate-700">
                      {r.total_score != null ? r.total_score.toFixed(2) : '—'}
                    </td>
                    {showWinsLosses && (
                      <td className="px-4 py-3.5 text-center">
                        <span className="text-emerald-600 font-semibold">{(r as any).wins ?? 0}</span>
                        <span className="text-slate-300 mx-1">/</span>
                        <span className="text-red-500 font-semibold">{(r as any).losses ?? 0}</span>
                      </td>
                    )}
                    <td className="px-4 py-3.5 text-center"><StatusBadge status={r.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
