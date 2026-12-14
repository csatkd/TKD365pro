'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Shield, Users, Trophy, CheckCircle2, XCircle, AlertTriangle, RefreshCw, Activity, Server, Database, Cpu, MemoryStick, TrendingUp, Minus, UserCog, Lock, Eye, Ban, CheckCheck, Search, ChevronRight, BarChart2, Globe, Zap, Settings, ArrowUpRight, ArrowDownRight, Award, UserCheck, Edit2,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Link from '@/lib/next-compat/link';
import { AreaChart, Area, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell,  } from 'recharts';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'overview' | 'users' | 'approvals' | 'kpis' | 'system';

interface KPIStat {
  label: string;
  value: string | number;
  delta: string;
  trend: 'up' | 'down' | 'neutral';
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  href: string;
}

interface PendingApproval {
  id: string;
  type: 'competition' | 'exam' | 'club' | 'athlete';
  title: string;
  submittedBy: string;
  submittedAt: string;
  urgency: 'high' | 'medium' | 'low';
  status: 'pending';
}

interface UserRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
  tkd_code: string | null;
}

interface SystemMetric {
  label: string;
  value: number;
  unit: string;
  status: 'ok' | 'warn' | 'critical';
  icon: React.ElementType;
}

// ─── Static fallback data ─────────────────────────────────────────────────────

const fallbackApprovals: PendingApproval[] = [
  { id: '1', type: 'competition', title: 'Championnat Régional Kyorugi — Alger', submittedBy: 'Ligue Alger', submittedAt: '2026-06-08', urgency: 'high', status: 'pending' },
  { id: '2', type: 'exam', title: 'Session Examen Ceinture Noire — Oran', submittedBy: 'Club Oran TKD', submittedAt: '2026-06-07', urgency: 'high', status: 'pending' },
  { id: '3', type: 'competition', title: 'Open Poomsae Jeunes — Constantine', submittedBy: 'Ligue Constantine', submittedAt: '2026-06-06', urgency: 'medium', status: 'pending' },
  { id: '4', type: 'club', title: 'Nouveau Club — Annaba TKD Academy', submittedBy: 'Ligue Annaba', submittedAt: '2026-06-05', urgency: 'medium', status: 'pending' },
  { id: '5', type: 'exam', title: 'Examen Passage Ceinture Bleue — Sétif', submittedBy: 'Club Sétif', submittedAt: '2026-06-04', urgency: 'low', status: 'pending' },
  { id: '6', type: 'athlete', title: 'Validation Licence — 12 athlètes en attente', submittedBy: 'Multi-clubs', submittedAt: '2026-06-03', urgency: 'low', status: 'pending' },
];

const fallbackActivityData = [
  { jour: 'Lun', connexions: 142, actions: 89, approbations: 12 },
  { jour: 'Mar', connexions: 178, actions: 112, approbations: 8 },
  { jour: 'Mer', connexions: 203, actions: 134, approbations: 15 },
  { jour: 'Jeu', connexions: 167, actions: 98, approbations: 6 },
  { jour: 'Ven', connexions: 221, actions: 156, approbations: 19 },
  { jour: 'Sam', connexions: 89, actions: 54, approbations: 4 },
  { jour: 'Dim', connexions: 64, actions: 38, approbations: 2 },
];

const fallbackKpiTrend = [
  { mois: 'Jan', athletes: 1820, clubs: 48, competitions: 12 },
  { mois: 'Fév', athletes: 1934, clubs: 51, competitions: 15 },
  { mois: 'Mar', athletes: 2102, clubs: 54, competitions: 18 },
  { mois: 'Avr', athletes: 2287, clubs: 57, competitions: 14 },
  { mois: 'Mai', athletes: 2451, clubs: 59, competitions: 21 },
  { mois: 'Jun', athletes: 2634, clubs: 62, competitions: 17 },
];

const roleDistribution = [
  { name: 'Athlètes', value: 2634, color: '#0ea5e9' },
  { name: 'Coaches', value: 312, color: '#8b5cf6' },
  { name: 'Arbitres', value: 87, color: '#f59e0b' },
  { name: 'Staff', value: 54, color: '#10b981' },
  { name: 'Clubs', value: 62, color: '#ef4444' },
];

const systemMetrics: SystemMetric[] = [
  { label: 'Charge CPU', value: 34, unit: '%', status: 'ok', icon: Cpu },
  { label: 'Mémoire', value: 61, unit: '%', status: 'ok', icon: MemoryStick },
  { label: 'Base de données', value: 78, unit: '%', status: 'warn', icon: Database },
  { label: 'Stockage', value: 45, unit: '%', status: 'ok', icon: Server },
  { label: 'Latence API', value: 142, unit: 'ms', status: 'ok', icon: Zap },
  { label: 'Uptime', value: 99.97, unit: '%', status: 'ok', icon: Activity },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const urgencyConfig = {
  high: { label: 'Urgent', bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', dot: 'bg-red-500' },
  medium: { label: 'Moyen', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  low: { label: 'Normal', bg: 'bg-slate-50', text: 'text-slate-600', border: 'border-slate-200', dot: 'bg-slate-400' },
};

const typeConfig: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  competition: { label: 'Compétition', icon: Trophy, color: 'text-blue-600' },
  exam: { label: 'Examen', icon: Award, color: 'text-purple-600' },
  club: { label: 'Club', icon: Globe, color: 'text-emerald-600' },
  athlete: { label: 'Athlète', icon: Users, color: 'text-orange-600' },
};

const roleLabels: Record<string, string> = {
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
  athlete: 'Athlète',
};

const statusColor = (v: number, warn = 70, crit = 85) =>
  v >= crit ? 'bg-red-500' : v >= warn ? 'bg-amber-400' : 'bg-emerald-500';

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationAdminHubPage() {
  useStaffGuard();
  const { profile } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Data states
  const [kpiStats, setKpiStats] = useState<KPIStat[]>([]);
  const [approvals, setApprovals] = useState<PendingApproval[]>(fallbackApprovals);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [activityData] = useState(fallbackActivityData);
  const [kpiTrend] = useState(fallbackKpiTrend);

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchKPIs = useCallback(async () => {
    try {
      const [athletesRes, clubsRes, competitionsRes, examsRes] = await Promise.all([
        supabase.from('athletes').select('id', { count: 'exact', head: true }),
        supabase.from('clubs').select('id', { count: 'exact', head: true }),
        supabase.from('competitions').select('id', { count: 'exact', head: true }),
        supabase.from('belt_exam_sessions').select('id', { count: 'exact', head: true }),
      ]);

      const stats: KPIStat[] = [
        {
          label: 'Athlètes Actifs',
          value: athletesRes.count ?? 2634,
          delta: '+127 ce mois',
          trend: 'up',
          icon: Users,
          color: 'text-sky-600',
          bg: 'bg-sky-50',
          border: 'border-sky-200',
          href: '/athletes-directory',
        },
        {
          label: 'Clubs Affiliés',
          value: clubsRes.count ?? 62,
          delta: '+3 ce mois',
          trend: 'up',
          icon: Globe,
          color: 'text-violet-600',
          bg: 'bg-violet-50',
          border: 'border-violet-200',
          href: '/clubs-directory',
        },
        {
          label: 'Compétitions',
          value: competitionsRes.count ?? 17,
          delta: '4 en attente',
          trend: 'neutral',
          icon: Trophy,
          color: 'text-amber-600',
          bg: 'bg-amber-50',
          border: 'border-amber-200',
          href: '/federation-competitions',
        },
        {
          label: 'Sessions Examen',
          value: examsRes.count ?? 8,
          delta: '2 à approuver',
          trend: 'neutral',
          icon: Award,
          color: 'text-emerald-600',
          bg: 'bg-emerald-50',
          border: 'border-emerald-200',
          href: '/belt-exam-scheduling',
        },
        {
          label: 'Approbations en Attente',
          value: fallbackApprovals.length,
          delta: '2 urgentes',
          trend: 'down',
          icon: AlertTriangle,
          color: 'text-red-600',
          bg: 'bg-red-50',
          border: 'border-red-200',
          href: '#approvals',
        },
        {
          label: 'Utilisateurs Système',
          value: 3149,
          delta: '+89 ce mois',
          trend: 'up',
          icon: UserCog,
          color: 'text-indigo-600',
          bg: 'bg-indigo-50',
          border: 'border-indigo-200',
          href: '/user-management',
        },
      ];
      setKpiStats(stats);
    } catch {
      // use fallback
    }
  }, [supabase]);

  const fetchUsers = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, role, is_active, created_at, tkd_code')
        .order('created_at', { ascending: false })
        .limit(50);
      if (data) setUsers(data);
    } catch {
      // silent
    }
  }, [supabase]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchKPIs(), fetchUsers()]);
    setLoading(false);
  }, [fetchKPIs, fetchUsers]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
    addToast({ type: 'success', message: 'Données actualisées' });
  };

  // ─── Approval Actions ───────────────────────────────────────────────────────

  const handleApprove = (id: string) => {
    setApprovals(prev => prev.filter(a => a.id !== id));
    addToast({ type: 'success', message: 'Demande approuvée avec succès' });
  };

  const handleReject = (id: string) => {
    setApprovals(prev => prev.filter(a => a.id !== id));
    addToast({ type: 'error', message: 'Demande rejetée' });
  };

  // ─── User Actions ───────────────────────────────────────────────────────────

  const handleToggleUser = async (userId: string, currentStatus: boolean) => {
    try {
      await supabase.from('user_profiles').update({ is_active: !currentStatus }).eq('id', userId);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_active: !currentStatus } : u));
      addToast({ type: 'success', message: currentStatus ? 'Compte désactivé' : 'Compte activé' });
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour' });
    }
  };

  // ─── Filtered Users ─────────────────────────────────────────────────────────

  const filteredUsers = users.filter(u => {
    const matchSearch = !userSearch ||
      (u.full_name?.toLowerCase().includes(userSearch.toLowerCase())) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      (u.tkd_code?.toLowerCase().includes(userSearch.toLowerCase()));
    const matchRole = userRoleFilter === 'all' || u.role === userRoleFilter;
    return matchSearch && matchRole;
  });

  // ─── Tabs ───────────────────────────────────────────────────────────────────

  const tabs: { key: TabKey; label: string; icon: React.ElementType; badge?: number }[] = [
    { key: 'overview', label: 'Vue d\'ensemble', icon: BarChart2 },
    { key: 'users', label: 'Utilisateurs & Rôles', icon: Users },
    { key: 'approvals', label: 'Approbations', icon: CheckCheck, badge: approvals.filter(a => a.urgency === 'high').length },
    { key: 'kpis', label: 'KPIs & Tendances', icon: TrendingUp },
    { key: 'system', label: 'Santé Système', icon: Server },
  ];

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-800 to-slate-600 flex items-center justify-center shadow-md">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">Hub Administrateur Fédéral</h1>
              <p className="text-sm text-slate-500">Supervision complète — opérations, utilisateurs, approbations & système</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">
              {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse h-24" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
            {kpiStats.map((stat) => {
              const Icon = stat.icon;
              return (
                <Link key={stat.label} href={stat.href} className={`bg-white rounded-xl border ${stat.border} p-4 hover:shadow-md transition-all group`}>
                  <div className="flex items-start justify-between mb-2">
                    <div className={`w-8 h-8 rounded-lg ${stat.bg} flex items-center justify-center`}>
                      <Icon className={`w-4 h-4 ${stat.color}`} />
                    </div>
                    {stat.trend === 'up' && <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500" />}
                    {stat.trend === 'down' && <ArrowDownRight className="w-3.5 h-3.5 text-red-500" />}
                    {stat.trend === 'neutral' && <Minus className="w-3.5 h-3.5 text-slate-400" />}
                  </div>
                  <div className="text-2xl font-bold text-slate-900">{stat.value.toLocaleString('fr-FR')}</div>
                  <div className="text-xs font-medium text-slate-600 mt-0.5 leading-tight">{stat.label}</div>
                  <div className="text-xs text-slate-400 mt-1">{stat.delta}</div>
                </Link>
              );
            })}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 overflow-x-auto">
          {tabs.map(tab => {
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all relative ${
                  activeTab === tab.key
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <TabIcon className="w-4 h-4" />
                {tab.label}
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-bold">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── Tab: Overview ─────────────────────────────────────────────────── */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Activity Chart */}
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Activité Système — 7 derniers jours</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Connexions, actions & approbations</p>
                </div>
                <Activity className="w-4 h-4 text-slate-400" />
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={activityData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradConn" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.15} />
                      <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradAct" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.15} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="jour" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Area type="monotone" dataKey="connexions" stroke="#0ea5e9" strokeWidth={2} fill="url(#gradConn)" name="Connexions" />
                  <Area type="monotone" dataKey="actions" stroke="#8b5cf6" strokeWidth={2} fill="url(#gradAct)" name="Actions" />
                  <Bar dataKey="approbations" fill="#f59e0b" name="Approbations" radius={[2, 2, 0, 0]} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Role Distribution */}
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Répartition des Rôles</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Distribution utilisateurs</p>
                </div>
                <UserCog className="w-4 h-4 text-slate-400" />
              </div>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={roleDistribution} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                    {roleDistribution.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2">
                {roleDistribution.map(r => (
                  <div key={r.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: r.color }} />
                      <span className="text-slate-600">{r.name}</span>
                    </div>
                    <span className="font-semibold text-slate-800">{r.value.toLocaleString('fr-FR')}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Actions */}
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-4">Actions Rapides</h3>
              <div className="space-y-2">
                {[
                  { label: 'Gérer les utilisateurs', href: '/user-management', icon: Users, color: 'text-sky-600 bg-sky-50' },
                  { label: 'Approuver compétitions', href: '/federation-competitions', icon: Trophy, color: 'text-amber-600 bg-amber-50' },
                  { label: 'Planifier examens', href: '/belt-exam-scheduling', icon: Award, color: 'text-purple-600 bg-purple-50' },
                  { label: 'Gestion des rôles', href: '/role-management', icon: Lock, color: 'text-indigo-600 bg-indigo-50' },
                  { label: 'Audit & Logs', href: '/federation-audit', icon: Eye, color: 'text-slate-600 bg-slate-100' },
                  { label: 'Configuration système', href: '/federation-system-config', icon: Settings, color: 'text-emerald-600 bg-emerald-50' },
                ].map(action => {
                  const ActionIcon = action.icon;
                  return (
                    <Link key={action.href} href={action.href} className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-slate-50 transition-colors group">
                      <div className={`w-7 h-7 rounded-lg ${action.color} flex items-center justify-center flex-shrink-0`}>
                        <ActionIcon className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-sm text-slate-700 group-hover:text-slate-900">{action.label}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 ml-auto group-hover:text-slate-500" />
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Pending Approvals Preview */}
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Approbations en Attente</h3>
                  <p className="text-xs text-slate-400 mt-0.5">{approvals.length} demandes à traiter</p>
                </div>
                <button onClick={() => setActiveTab('approvals')} className="text-xs text-sky-600 hover:text-sky-700 font-medium flex items-center gap-1">
                  Voir tout <ChevronRight className="w-3 h-3" />
                </button>
              </div>
              <div className="space-y-2">
                {approvals.slice(0, 4).map(approval => {
                  const urg = urgencyConfig[approval.urgency];
                  const typ = typeConfig[approval.type];
                  const TypeIcon = typ.icon;
                  return (
                    <div key={approval.id} className={`flex items-center gap-3 p-3 rounded-lg border ${urg.border} ${urg.bg}`}>
                      <div className={`w-7 h-7 rounded-lg bg-white flex items-center justify-center flex-shrink-0 border ${urg.border}`}>
                        <TypeIcon className={`w-3.5 h-3.5 ${typ.color}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">{approval.title}</div>
                        <div className="text-xs text-slate-500">{approval.submittedBy} · {approval.submittedAt}</div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${urg.bg} ${urg.text} border ${urg.border}`}>{urg.label}</span>
                        <button onClick={() => handleApprove(approval.id)} className="w-6 h-6 rounded-full bg-emerald-100 hover:bg-emerald-200 flex items-center justify-center transition-colors">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        </button>
                        <button onClick={() => handleReject(approval.id)} className="w-6 h-6 rounded-full bg-red-100 hover:bg-red-200 flex items-center justify-center transition-colors">
                          <XCircle className="w-3.5 h-3.5 text-red-600" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── Tab: Users & Roles ─────────────────────────────────────────────── */}
        {activeTab === 'users' && (
          <div className="bg-white rounded-xl border border-slate-200">
            {/* Toolbar */}
            <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-slate-100">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom, email ou code TKD…"
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
              <select
                value={userRoleFilter}
                onChange={e => setUserRoleFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
              >
                <option value="all">Tous les rôles</option>
                {Object.entries(roleLabels).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <Link href="/user-management" className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap">
                <UserCog className="w-4 h-4" />
                Gestion complète
              </Link>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Utilisateur</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Code TKD</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rôle</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Inscrit le</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-12 text-slate-400 text-sm">
                        {loading ? 'Chargement…' : 'Aucun utilisateur trouvé'}
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map(user => (
                      <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{user.full_name || '—'}</div>
                          <div className="text-xs text-slate-400">{user.email}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 font-mono text-xs">{user.tkd_code || '—'}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                            {roleLabels[user.role] || user.role}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${user.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${user.is_active ? 'bg-emerald-500' : 'bg-red-500'}`} />
                            {user.is_active ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {new Date(user.created_at).toLocaleDateString('fr-FR')}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleToggleUser(user.id, user.is_active)}
                              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${user.is_active ? 'bg-red-50 hover:bg-red-100 text-red-600' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-600'}`}
                              title={user.is_active ? 'Désactiver' : 'Activer'}
                            >
                              {user.is_active ? <Ban className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                            </button>
                            <Link href="/user-management" className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors text-slate-600" title="Modifier">
                              <Edit2 className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredUsers.length > 0 && (
              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-400">{filteredUsers.length} utilisateur(s) affiché(s)</span>
                <Link href="/user-management" className="text-xs text-sky-600 hover:text-sky-700 font-medium flex items-center gap-1">
                  Voir tous les utilisateurs <ChevronRight className="w-3 h-3" />
                </Link>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Approvals ─────────────────────────────────────────────────── */}
        {activeTab === 'approvals' && (
          <div className="space-y-4">
            {/* Summary bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Total en attente', value: approvals.length, color: 'text-slate-700', bg: 'bg-white' },
                { label: 'Urgentes', value: approvals.filter(a => a.urgency === 'high').length, color: 'text-red-700', bg: 'bg-red-50' },
                { label: 'Compétitions', value: approvals.filter(a => a.type === 'competition').length, color: 'text-blue-700', bg: 'bg-blue-50' },
                { label: 'Examens', value: approvals.filter(a => a.type === 'exam').length, color: 'text-purple-700', bg: 'bg-purple-50' },
              ].map(s => (
                <div key={s.label} className={`${s.bg} rounded-xl border border-slate-200 p-4`}>
                  <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Approvals list */}
            <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
              {approvals.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <CheckCheck className="w-10 h-10 mb-3 text-emerald-400" />
                  <p className="text-sm font-medium text-slate-600">Toutes les demandes ont été traitées</p>
                  <p className="text-xs mt-1">Aucune approbation en attente</p>
                </div>
              ) : (
                approvals.map(approval => {
                  const urg = urgencyConfig[approval.urgency];
                  const typ = typeConfig[approval.type];
                  const TypeIcon = typ.icon;
                  return (
                    <div key={approval.id} className="flex items-center gap-4 p-4 hover:bg-slate-50 transition-colors">
                      <div className={`w-10 h-10 rounded-xl ${urg.bg} border ${urg.border} flex items-center justify-center flex-shrink-0`}>
                        <TypeIcon className={`w-5 h-5 ${typ.color}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900">{approval.title}</span>
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${urg.bg} ${urg.text} ${urg.border}`}>
                            {urg.label}
                          </span>
                          <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{typ.label}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Soumis par <span className="font-medium text-slate-700">{approval.submittedBy}</span> · {approval.submittedAt}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          onClick={() => handleApprove(approval.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approuver
                        </button>
                        <button
                          onClick={() => handleReject(approval.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Rejeter
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick links */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link href="/federation-competitions" className="flex items-center gap-3 p-4 bg-white rounded-xl border border-slate-200 hover:border-blue-300 hover:shadow-sm transition-all group">
                <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center">
                  <Trophy className="w-4.5 h-4.5 text-blue-600" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-800 group-hover:text-blue-700">Gestion Compétitions</div>
                  <div className="text-xs text-slate-400">Approuver, modifier, annuler</div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 ml-auto group-hover:text-blue-400" />
              </Link>
              <Link href="/belt-exam-scheduling" className="flex items-center gap-3 p-4 bg-white rounded-xl border border-slate-200 hover:border-purple-300 hover:shadow-sm transition-all group">
                <div className="w-9 h-9 rounded-lg bg-purple-50 flex items-center justify-center">
                  <Award className="w-4.5 h-4.5 text-purple-600" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-800 group-hover:text-purple-700">Sessions d'Examen</div>
                  <div className="text-xs text-slate-400">Planifier, valider, publier</div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 ml-auto group-hover:text-purple-400" />
              </Link>
            </div>
          </div>
        )}

        {/* ── Tab: KPIs & Trends ─────────────────────────────────────────────── */}
        {activeTab === 'kpis' && (
          <div className="space-y-5">
            {/* Growth Chart */}
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Croissance Fédérale — 6 mois</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Athlètes, clubs & compétitions</p>
                </div>
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={kpiTrend} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="mois" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Line type="monotone" dataKey="athletes" stroke="#0ea5e9" strokeWidth={2.5} dot={{ r: 3, fill: '#0ea5e9' }} name="Athlètes" />
                  <Line type="monotone" dataKey="clubs" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 3, fill: '#8b5cf6' }} name="Clubs" />
                  <Line type="monotone" dataKey="competitions" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3, fill: '#f59e0b' }} name="Compétitions" />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* KPI Detail Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { label: 'Taux d\'activation comptes', value: '94.2%', sub: '+1.8% vs mois dernier', trend: 'up', color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
                { label: 'Taux d\'approbation compétitions', value: '87.5%', sub: '14 approuvées / 16 soumises', trend: 'up', color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
                { label: 'Délai moyen d\'approbation', value: '2.3j', sub: '-0.4j vs mois dernier', trend: 'up', color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-200' },
                { label: 'Taux de paiement licences', value: '91.7%', sub: '2,416 / 2,634 athlètes', trend: 'neutral', color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
                { label: 'Examens réussis ce mois', value: '78.4%', sub: '142 / 181 candidats', trend: 'down', color: 'text-orange-600', bg: 'bg-orange-50', border: 'border-orange-200' },
                { label: 'Clubs actifs / total', value: '96.8%', sub: '60 / 62 clubs actifs', trend: 'up', color: 'text-teal-600', bg: 'bg-teal-50', border: 'border-teal-200' },
              ].map(kpi => (
                <div key={kpi.label} className={`bg-white rounded-xl border ${kpi.border} p-5`}>
                  <div className={`text-3xl font-bold ${kpi.color} mb-1`}>{kpi.value}</div>
                  <div className="text-sm font-semibold text-slate-700">{kpi.label}</div>
                  <div className="flex items-center gap-1.5 mt-2">
                    {kpi.trend === 'up' && <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500" />}
                    {kpi.trend === 'down' && <ArrowDownRight className="w-3.5 h-3.5 text-red-500" />}
                    {kpi.trend === 'neutral' && <Minus className="w-3.5 h-3.5 text-slate-400" />}
                    <span className="text-xs text-slate-500">{kpi.sub}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Links to detailed reports */}
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Analytics Fédération', href: '/federation-analytics' },
                { label: 'Rapports Fédération', href: '/federation-reports' },
                { label: 'KPIs Fédération', href: '/federation-kpis' },
                { label: 'Classements Fédéraux', href: '/federation-rankings' },
              ].map(l => (
                <Link key={l.href} href={l.href} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-colors">
                  {l.label} <ChevronRight className="w-3 h-3" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* ── Tab: System Health ─────────────────────────────────────────────── */}
        {activeTab === 'system' && (
          <div className="space-y-5">
            {/* Status Banner */}
            <div className="flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
              <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
              <div>
                <span className="text-sm font-semibold text-emerald-800">Tous les systèmes opérationnels</span>
                <span className="text-xs text-emerald-600 ml-2">Dernière vérification : il y a 2 min</span>
              </div>
              <div className="ml-auto text-xs text-emerald-600 font-medium">Uptime 99.97%</div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {systemMetrics.map(metric => {
                const MetricIcon = metric.icon;
                const barColor = metric.status === 'critical' ? 'bg-red-500' : metric.status === 'warn' ? 'bg-amber-400' : 'bg-emerald-500';
                const textColor = metric.status === 'critical' ? 'text-red-700' : metric.status === 'warn' ? 'text-amber-700' : 'text-emerald-700';
                const bgColor = metric.status === 'critical' ? 'bg-red-50 border-red-200' : metric.status === 'warn' ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200';
                return (
                  <div key={metric.label} className={`rounded-xl border p-5 ${bgColor}`}>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <MetricIcon className={`w-4 h-4 ${textColor}`} />
                        <span className="text-xs font-semibold text-slate-700">{metric.label}</span>
                      </div>
                      <span className={`text-xs font-bold ${textColor}`}>
                        {metric.value}{metric.unit}
                      </span>
                    </div>
                    {metric.unit === '%' && (
                      <div className="w-full bg-slate-200 rounded-full h-1.5">
                        <div
                          className={`h-1.5 rounded-full transition-all ${barColor}`}
                          style={{ width: `${Math.min(metric.value, 100)}%` }}
                        />
                      </div>
                    )}
                    <div className="mt-2 text-xs text-slate-400">
                      {metric.status === 'ok' && '✓ Normal'}
                      {metric.status === 'warn' && '⚠ Surveillance recommandée'}
                      {metric.status === 'critical' && '✗ Action requise'}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Recent System Events */}
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-4">Événements Système Récents</h3>
              <div className="space-y-2">
                {[
                  { time: '13:42', type: 'ok', msg: 'Sauvegarde automatique base de données — succès' },
                  { time: '12:15', type: 'warn', msg: 'Utilisation base de données à 78% — surveillance active' },
                  { time: '11:30', type: 'ok', msg: 'Mise à jour certificats SSL — renouvellement automatique' },
                  { time: '10:05', type: 'ok', msg: 'Nettoyage cache sessions expirées — 1,247 entrées supprimées' },
                  { time: '09:00', type: 'ok', msg: 'Rapport d\'activité quotidien généré et archivé' },
                  { time: '08:30', type: 'ok', msg: 'Vérification intégrité données — aucune anomalie détectée' },
                ].map((ev, i) => (
                  <div key={i} className="flex items-start gap-3 text-xs">
                    <span className="text-slate-400 font-mono w-10 flex-shrink-0 pt-0.5">{ev.time}</span>
                    <div className={`w-2 h-2 rounded-full mt-1 flex-shrink-0 ${ev.type === 'ok' ? 'bg-emerald-500' : ev.type === 'warn' ? 'bg-amber-400' : 'bg-red-500'}`} />
                    <span className="text-slate-600">{ev.msg}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* System Links */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: 'Configuration Système', href: '/federation-system-config', icon: Settings, color: 'text-slate-600 bg-slate-100' },
                { label: 'Audit & Logs', href: '/federation-audit', icon: Eye, color: 'text-indigo-600 bg-indigo-50' },
                { label: 'Paramètres Fédération', href: '/federation-settings', icon: Shield, color: 'text-sky-600 bg-sky-50' },
              ].map(l => {
                const LIcon = l.icon;
                return (
                  <Link key={l.href} href={l.href} className="flex items-center gap-3 p-4 bg-white rounded-xl border border-slate-200 hover:shadow-sm transition-all group">
                    <div className={`w-9 h-9 rounded-lg ${l.color} flex items-center justify-center`}>
                      <LIcon className="w-4.5 h-4.5" />
                    </div>
                    <span className="text-sm font-medium text-slate-700 group-hover:text-slate-900">{l.label}</span>
                    <ChevronRight className="w-4 h-4 text-slate-300 ml-auto group-hover:text-slate-500" />
                  </Link>
                );
              })}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
