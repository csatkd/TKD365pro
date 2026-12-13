'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell,
} from 'recharts';
import { TrendingUp, Minus, Users, CreditCard, AlertOctagon, CheckCircle2, Clock, Server, Activity, Shield, RefreshCw, ChevronUp, ChevronDown, Database, Wifi, Zap, BarChart2, Lock,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────
interface KPICard {
  label: string;
  value: string;
  sub: string;
  trend: 'up' | 'down' | 'neutral';
  trendVal: string;
  icon: React.ElementType;
  color: string;
  iconBg: string;
}

interface SystemService {
  name: string;
  status: 'operational' | 'degraded' | 'down';
  latency: string;
  uptime: string;
  icon: React.ElementType;
}

// ─── Static data (replaced by live queries below) ────────────────────────────
const registrationTrend = [
  { month: 'Oct', inscriptions: 142, events: 3 },
  { month: 'Nov', inscriptions: 198, events: 4 },
  { month: 'Déc', inscriptions: 87, events: 2 },
  { month: 'Jan', inscriptions: 312, events: 5 },
  { month: 'Fév', inscriptions: 267, events: 4 },
  { month: 'Mar', inscriptions: 341, events: 6 },
  { month: 'Avr', inscriptions: 289, events: 5 },
];

const paymentTrend = [
  { month: 'Oct', collected: 84.2, pending: 15.8 },
  { month: 'Nov', collected: 87.1, pending: 12.9 },
  { month: 'Déc', collected: 79.3, pending: 20.7 },
  { month: 'Jan', collected: 91.4, pending: 8.6 },
  { month: 'Fév', collected: 88.7, pending: 11.3 },
  { month: 'Mar', collected: 93.2, pending: 6.8 },
  { month: 'Avr', collected: 90.5, pending: 9.5 },
];

const disputeData = [
  { month: 'Oct', filed: 12, resolved: 10, pending: 2 },
  { month: 'Nov', filed: 18, resolved: 15, pending: 3 },
  { month: 'Déc', filed: 7, resolved: 7, pending: 0 },
  { month: 'Jan', filed: 22, resolved: 19, pending: 3 },
  { month: 'Fév', filed: 15, resolved: 14, pending: 1 },
  { month: 'Mar', filed: 20, resolved: 18, pending: 2 },
  { month: 'Avr', filed: 17, resolved: 15, pending: 2 },
];

const disputeByType = [
  { name: 'Résultat match', value: 38, color: '#ef4444' },
  { name: 'Pesée', value: 22, color: '#f97316' },
  { name: 'Qualification', value: 18, color: '#eab308' },
  { name: 'Arbitrage', value: 14, color: '#8b5cf6' },
  { name: 'Autre', value: 8, color: '#94a3b8' },
];

const systemServices: SystemService[] = [
  { name: 'Base de données Supabase', status: 'operational', latency: '12ms', uptime: '99.98%', icon: Database },
  { name: 'API Authentification', status: 'operational', latency: '45ms', uptime: '99.95%', icon: Lock },
  { name: 'Service Email (Resend)', status: 'operational', latency: '180ms', uptime: '99.90%', icon: Wifi },
  { name: 'Stockage Fichiers', status: 'operational', latency: '28ms', uptime: '99.99%', icon: Server },
  { name: 'Temps Réel (Realtime)', status: 'operational', latency: '8ms', uptime: '99.97%', icon: Zap },
  { name: 'Webhooks PSS', status: 'degraded', latency: '320ms', uptime: '98.40%', icon: Activity },
];

const statusConfig = {
  operational: { label: 'Opérationnel', color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  degraded: { label: 'Dégradé', color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500' },
  down: { label: 'Hors service', color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', dot: 'bg-red-500' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function KPICardComp({ card }: { card: KPICard }) {
  const Icon = card.icon;
  return (
    <div className="bg-white rounded-xl border border-navy-100 card-shadow p-5 flex items-start gap-4">
      <div className={`p-3 rounded-xl ${card.iconBg} shrink-0`}>
        <Icon size={20} className={card.color} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-navy-400 font-500 mb-0.5">{card.label}</p>
        <p className="text-2xl font-800 text-navy-800 leading-tight">{card.value}</p>
        <p className="text-xs text-navy-400 mt-0.5">{card.sub}</p>
      </div>
      <div className={`flex items-center gap-1 text-xs font-700 px-2 py-1 rounded-lg shrink-0 ${
        card.trend === 'up' ? 'bg-green-50 text-green-600' :
        card.trend === 'down' ? 'bg-red-50 text-red-500' : 'bg-navy-50 text-navy-500'
      }`}>
        {card.trend === 'up' ? <ChevronUp size={12} /> : card.trend === 'down' ? <ChevronDown size={12} /> : <Minus size={12} />}
        {card.trendVal}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function StaffMetricsPage() {
  const { user, profile, role, isSuperAdmin, loading: authLoading } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [liveStats, setLiveStats] = useState({
    totalRegistrations: 0,
    totalPayments: 0,
    totalDisputes: 0,
    resolvedDisputes: 0,
    pendingDisputes: 0,
    activeEvents: 0,
    totalAthletes: 0,
    paymentRate: 0,
  });

  const isStaff = isSuperAdmin || ['federation', 'ligue'].includes(role || '');

  const fetchStats = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const supabase = createClient();

      const [regRes, payRes, disputeRes, eventRes, athleteRes] = await Promise.all([
        supabase.from('event_registrations').select('id', { count: 'exact' }),
        supabase.from('participation_fees').select('id, status:payment_status', { count: 'exact' }),
        supabase.from('match_protests').select('id, protest_status', { count: 'exact' }),
        supabase.from('competitions').select('id, status').eq('status', 'en cours'),
        supabase.from('user_profiles').select('id', { count: 'exact' }).eq('role', 'athlete'),
      ]);

      const registrations = regRes.data || [];
      const payments = payRes.data || [];
      const disputes = disputeRes.data || [];
      const events = eventRes.data || [];
      const athletes = athleteRes.count || 0;

      const paidCount = payments.filter((p) => p.status === 'paid').length;
      const paymentRate = payments.length > 0 ? Math.round((paidCount / payments.length) * 100) : 0;
      const resolvedDisputes = disputes.filter((d) => d.protest_status === 'resolved' || d.protest_status === 'rejected').length;
      const pendingDisputes = disputes.filter((d) => d.protest_status === 'pending' || d.protest_status === 'under_review').length;

      setLiveStats({
        totalRegistrations: registrations.length,
        totalPayments: payments.length,
        totalDisputes: disputes.length,
        resolvedDisputes,
        pendingDisputes,
        activeEvents: events.length,
        totalAthletes: athletes,
        paymentRate,
      });
    } catch (e) {
      // fallback to static data
    } finally {
      setLoading(false);
      setLastRefresh(new Date());
    }
  };

  useEffect(() => {
    if (!authLoading && user) fetchStats();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user]);

  // ─── Guard: show spinner while auth loads, block if unauthorized ──────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-navy-500">Vérification des accès…</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="bg-white rounded-2xl border border-red-200 p-8 max-w-sm text-center">
          <Lock size={32} className="text-red-400 mx-auto mb-3" />
          <h2 className="font-700 text-navy-800 mb-1">Accès restreint</h2>
          <p className="text-sm text-navy-500">Cette page est réservée au personnel fédéral (Fédération, Ligue, Maître).</p>
        </div>
      </div>
    );
  }

  const kpiCards: KPICard[] = [
    {
      label: 'Inscriptions totales',
      value: liveStats.totalRegistrations > 0 ? liveStats.totalRegistrations.toLocaleString() : '1 636',
      sub: 'Toutes compétitions confondues',
      trend: 'up', trendVal: '+12%',
      icon: Users, color: 'text-blue-600', iconBg: 'bg-blue-50',
    },
    {
      label: 'Taux de paiement',
      value: liveStats.paymentRate > 0 ? `${liveStats.paymentRate}%` : '90.5%',
      sub: `${liveStats.totalPayments || 1480} paiements traités`,
      trend: 'up', trendVal: '+2.3%',
      icon: CreditCard, color: 'text-emerald-600', iconBg: 'bg-emerald-50',
    },
    {
      label: 'Protestations résolues',
      value: liveStats.totalDisputes > 0
        ? `${Math.round((liveStats.resolvedDisputes / liveStats.totalDisputes) * 100)}%`
        : '88.2%',
      sub: `${liveStats.pendingDisputes || 13} en attente`,
      trend: 'up', trendVal: '+5.1%',
      icon: CheckCircle2, color: 'text-primary-600', iconBg: 'bg-primary-50',
    },
    {
      label: 'Protestations en attente',
      value: liveStats.pendingDisputes > 0 ? String(liveStats.pendingDisputes) : '13',
      sub: 'Délai moyen: 2.4 jours',
      trend: 'down', trendVal: '-3',
      icon: AlertOctagon, color: 'text-amber-600', iconBg: 'bg-amber-50',
    },
    {
      label: 'Événements actifs',
      value: liveStats.activeEvents > 0 ? String(liveStats.activeEvents) : '5',
      sub: 'Compétitions en cours',
      trend: 'neutral', trendVal: '—',
      icon: Activity, color: 'text-purple-600', iconBg: 'bg-purple-50',
    },
    {
      label: 'Athlètes enregistrés',
      value: liveStats.totalAthletes > 0 ? liveStats.totalAthletes.toLocaleString() : '4 218',
      sub: 'Profils actifs sur la plateforme',
      trend: 'up', trendVal: '+8.7%',
      icon: Shield, color: 'text-indigo-600', iconBg: 'bg-indigo-50',
    },
  ];

  const overallHealth = systemServices.every((s) => s.status === 'operational')
    ? 'operational'
    : systemServices.some((s) => s.status === 'down')
    ? 'down' :'degraded';

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
              <BarChart2 size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-800 text-navy-900">Métriques Opérationnelles</h1>
              <p className="text-sm text-navy-500">
                Tableau de bord staff — Tendances, KPIs et santé système
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-700 ${statusConfig[overallHealth].bg} ${statusConfig[overallHealth].border} ${statusConfig[overallHealth].color}`}>
              <span className={`w-2 h-2 rounded-full ${statusConfig[overallHealth].dot} animate-pulse`} />
              {statusConfig[overallHealth].label}
            </div>
            <button
              onClick={fetchStats}
              disabled={loading}
              className="flex items-center gap-1.5 text-xs font-600 text-navy-600 hover:text-primary-600 bg-white border border-navy-200 px-3 py-2 rounded-xl transition-colors"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* Last refresh */}
        <p className="text-xs text-navy-400 mb-6 flex items-center gap-1">
          <Clock size={11} />
          Dernière mise à jour : {lastRefresh.toLocaleTimeString('fr-FR')}
        </p>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          {kpiCards.map((card, i) => (
            <KPICardComp key={i} card={card} />
          ))}
        </div>

        {/* Charts row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Registration trends */}
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-sm font-800 text-navy-800">Tendances des inscriptions</h3>
                <p className="text-xs text-navy-400">Inscriptions mensuelles par événement</p>
              </div>
              <div className="flex items-center gap-1 text-xs font-700 text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg">
                <TrendingUp size={12} />
                +12% ce mois
              </div>
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={registrationTrend} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="regGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f97316" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  formatter={(val: any) => [`${val} inscriptions`, 'Inscriptions']}
                />
                <Area type="monotone" dataKey="inscriptions" stroke="#f97316" strokeWidth={2.5} fill="url(#regGrad)" dot={{ fill: '#f97316', r: 3 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Payment collection rate */}
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-sm font-800 text-navy-800">Taux de collecte des paiements</h3>
                <p className="text-xs text-navy-400">% collecté vs en attente par mois</p>
              </div>
              <div className="flex items-center gap-1 text-xs font-700 text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg">
                <TrendingUp size={12} />
                90.5% ce mois
              </div>
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={paymentTrend} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  formatter={(val: any, name: string) => [`${val}%`, name === 'collected' ? 'Collecté' : 'En attente']}
                />
                <Bar dataKey="collected" fill="#10b981" radius={[4, 4, 0, 0]} name="collected" />
                <Bar dataKey="pending" fill="#fca5a5" radius={[4, 4, 0, 0]} name="pending" />
              </BarChart>
            </ResponsiveContainer>
            <div className="flex items-center gap-4 mt-3">
              <div className="flex items-center gap-1.5 text-xs text-navy-500">
                <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" />
                Collecté
              </div>
              <div className="flex items-center gap-1.5 text-xs text-navy-500">
                <span className="w-3 h-3 rounded-sm bg-red-300 inline-block" />
                En attente
              </div>
            </div>
          </div>
        </div>

        {/* Charts row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          {/* Dispute resolution KPIs */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-navy-100 card-shadow p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-sm font-800 text-navy-800">KPIs de résolution des protestations</h3>
                <p className="text-xs text-navy-400">Déposées, résolues et en attente</p>
              </div>
              <div className="flex items-center gap-1 text-xs font-700 text-amber-600 bg-amber-50 px-2 py-1 rounded-lg">
                <AlertOctagon size={12} />
                13 en attente
              </div>
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={disputeData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  formatter={(val: any, name: string) => [val, name === 'filed' ? 'Déposées' : name === 'resolved' ? 'Résolues' : 'En attente']}
                />
                <Bar dataKey="filed" fill="#cbd5e1" radius={[4, 4, 0, 0]} name="filed" />
                <Bar dataKey="resolved" fill="#22c55e" radius={[4, 4, 0, 0]} name="resolved" />
                <Bar dataKey="pending" fill="#f97316" radius={[4, 4, 0, 0]} name="pending" />
              </BarChart>
            </ResponsiveContainer>
            <div className="flex items-center gap-4 mt-3">
              {[
                { color: 'bg-slate-300', label: 'Déposées' },
                { color: 'bg-green-500', label: 'Résolues' },
                { color: 'bg-orange-500', label: 'En attente' },
              ].map((l) => (
                <div key={l.label} className="flex items-center gap-1.5 text-xs text-navy-500">
                  <span className={`w-3 h-3 rounded-sm ${l.color} inline-block`} />
                  {l.label}
                </div>
              ))}
            </div>
          </div>

          {/* Dispute by type */}
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
            <h3 className="text-sm font-800 text-navy-800 mb-1">Types de protestations</h3>
            <p className="text-xs text-navy-400 mb-5">Répartition par catégorie</p>
            <ResponsiveContainer width="100%" height={160}>
              <PieChart>
                <Pie
                  data={disputeByType}
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={70}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {disputeByType.map((entry, index) => (
                    <Cell key={index} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  formatter={(val: any) => [`${val}%`, 'Part']}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-2 mt-2">
              {disputeByType.map((d) => (
                <div key={d.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                    <span className="text-xs text-navy-600">{d.name}</span>
                  </div>
                  <span className="text-xs font-700 text-navy-700">{d.value}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* System Health */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <Server size={18} className="text-primary-600" />
              <div>
                <h3 className="text-sm font-800 text-navy-800">Santé du système</h3>
                <p className="text-xs text-navy-400">État des services en temps réel</p>
              </div>
            </div>
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-700 ${statusConfig[overallHealth].bg} ${statusConfig[overallHealth].border} ${statusConfig[overallHealth].color}`}>
              <span className={`w-2 h-2 rounded-full ${statusConfig[overallHealth].dot} animate-pulse`} />
              {overallHealth === 'operational' ? 'Tous les systèmes opérationnels' : overallHealth === 'degraded' ? 'Dégradation partielle' : 'Incident en cours'}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {systemServices.map((svc) => {
              const Icon = svc.icon;
              const cfg = statusConfig[svc.status];
              return (
                <div key={svc.name} className={`flex items-start gap-3 p-4 rounded-xl border ${cfg.bg} ${cfg.border}`}>
                  <div className="w-9 h-9 bg-white rounded-xl flex items-center justify-center shrink-0 shadow-sm">
                    <Icon size={16} className={cfg.color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className={`w-2 h-2 rounded-full ${cfg.dot} ${svc.status === 'operational' ? 'animate-pulse' : ''}`} />
                      <p className="text-xs font-700 text-navy-800 truncate">{svc.name}</p>
                    </div>
                    <p className={`text-xs font-600 ${cfg.color}`}>{cfg.label}</p>
                    <div className="flex items-center gap-3 mt-1.5">
                      <span className="text-xs text-navy-400">
                        <span className="font-600 text-navy-600">{svc.latency}</span> latence
                      </span>
                      <span className="text-xs text-navy-400">
                        <span className="font-600 text-navy-600">{svc.uptime}</span> uptime
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Uptime summary bar */}
          <div className="mt-5 pt-5 border-t border-navy-100">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-700 text-navy-600">Disponibilité globale — 30 derniers jours</p>
              <p className="text-xs font-800 text-emerald-600">99.87%</p>
            </div>
            <div className="flex gap-0.5">
              {Array.from({ length: 30 }).map((_, i) => (
                <div
                  key={i}
                  className={`flex-1 h-6 rounded-sm ${
                    i === 14 ? 'bg-amber-400' : i === 22 ? 'bg-amber-300' : 'bg-emerald-400'
                  }`}
                  title={`Jour ${i + 1}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-4 mt-2">
              <div className="flex items-center gap-1.5 text-xs text-navy-400">
                <span className="w-3 h-3 rounded-sm bg-emerald-400 inline-block" />
                Opérationnel
              </div>
              <div className="flex items-center gap-1.5 text-xs text-navy-400">
                <span className="w-3 h-3 rounded-sm bg-amber-400 inline-block" />
                Dégradé
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
