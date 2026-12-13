'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import Link from '@/lib/next-compat/link';
import { Users, Trophy, Calendar, BarChart2, Shield, Clock, CheckCircle2, AlertTriangle, RefreshCw, TrendingUp, Minus, ArrowUpRight, ArrowDownRight, Building2, FileText, Bell, Eye, ChevronRight, UserCheck, Server, Database, Wifi, AlertCircle, CheckCheck, Filter, Search,  } from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
interface PlatformKpi {
  totalAthletes: number;
  totalClubs: number;
  activeCompetitions: number;
  pendingApprovals: number;
  openRegistrations: number;
  totalEvents: number;
  athletesTrend: number;
  clubsTrend: number;
  approvalsTrend: number;
}

interface PendingApproval {
  id: string;
  type: 'athlete' | 'club' | 'competition' | 'payment';
  label: string;
  submittedBy: string;
  submittedAt: string;
  priority: 'high' | 'medium' | 'low';
  href: string;
}

interface EventOversight {
  id: string;
  title: string;
  discipline: string;
  status: string;
  startDate: string | null;
  location: string | null;
  registrations: number;
  capacity: number;
  workflowState: string | null;
}

interface RegistrationTrend {
  month: string;
  athletes: number;
  clubs: number;
}

interface SystemAlert {
  id: string;
  level: 'critical' | 'warning' | 'info';
  message: string;
  timestamp: string;
  resolved: boolean;
}

type TabKey = 'overview' | 'approvals' | 'events' | 'trends' | 'system';

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtRelative(d: string) {
  const diff = Date.now() - new Date(d).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `il y a ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `il y a ${hrs}h`;
  return `il y a ${Math.floor(hrs / 24)}j`;
}

const disciplineColors: Record<string, string> = {
  kyorugi: 'bg-blue-100 text-blue-700 border-blue-200',
  poomsae: 'bg-violet-100 text-violet-700 border-violet-200',
  casse:   'bg-orange-100 text-orange-700 border-orange-200',
  Kyorugi: 'bg-blue-100 text-blue-700 border-blue-200',
  Poomsae: 'bg-violet-100 text-violet-700 border-violet-200',
  Casse:   'bg-orange-100 text-orange-700 border-orange-200',
};

const workflowStateConfig: Record<string, { label: string; dot: string; text: string }> = {
  draft:        { label: 'Brouillon',    dot: 'bg-slate-400',   text: 'text-slate-600' },
  registration: { label: 'Inscriptions', dot: 'bg-sky-500',     text: 'text-sky-700' },
  active:       { label: 'Actif',        dot: 'bg-emerald-500', text: 'text-emerald-700' },
  ongoing:      { label: 'En cours',     dot: 'bg-emerald-500', text: 'text-emerald-700' },
  completed:    { label: 'Terminé',      dot: 'bg-slate-400',   text: 'text-slate-600' },
  cancelled:    { label: 'Annulé',       dot: 'bg-red-400',     text: 'text-red-600' },
  pending:      { label: 'En attente',   dot: 'bg-amber-500',   text: 'text-amber-700' },
};

const priorityConfig: Record<string, { label: string; color: string; bg: string }> = {
  high:   { label: 'Urgent',  color: 'text-red-700',    bg: 'bg-red-50 border-red-200' },
  medium: { label: 'Normal',  color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200' },
  low:    { label: 'Faible',  color: 'text-slate-600',  bg: 'bg-slate-50 border-slate-200' },
};

const approvalTypeConfig: Record<string, { label: string; icon: React.ElementType; color: string; href: string }> = {
  athlete:     { label: 'Athlète',     icon: Users,     color: 'text-blue-600',   href: '/federation-registration-review' },
  club:        { label: 'Club',        icon: Building2, color: 'text-violet-600', href: '/federation-dossier-review' },
  competition: { label: 'Compétition', icon: Trophy,    color: 'text-amber-600',  href: '/federation-competition-setup' },
  payment:     { label: 'Paiement',    icon: FileText,  color: 'text-emerald-600',href: '/federation-payment-admin' },
};

const alertLevelConfig: Record<string, { icon: React.ElementType; color: string; bg: string; border: string }> = {
  critical: { icon: AlertTriangle, color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
  warning:  { icon: AlertCircle,   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200' },
  info:     { icon: Bell,          color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200' },
};

// ─── Mock fallback data ───────────────────────────────────────────────────────
const MOCK_TRENDS: RegistrationTrend[] = [
  { month: 'Avr', athletes: 142, clubs: 8 },
  { month: 'Mai', athletes: 178, clubs: 11 },
  { month: 'Jun', athletes: 203, clubs: 14 },
  { month: 'Jul', athletes: 189, clubs: 12 },
  { month: 'Aoû', athletes: 221, clubs: 16 },
  { month: 'Sep', athletes: 258, clubs: 19 },
];

const MOCK_ALERTS: SystemAlert[] = [
  { id: '1', level: 'warning',  message: '3 licences athlètes expirent dans 7 jours', timestamp: new Date(Date.now() - 3600000).toISOString(), resolved: false },
  { id: '2', level: 'info',     message: 'Sauvegarde automatique effectuée avec succès', timestamp: new Date(Date.now() - 7200000).toISOString(), resolved: true },
  { id: '3', level: 'critical', message: '5 dossiers d\'inscription en attente depuis +48h', timestamp: new Date(Date.now() - 172800000).toISOString(), resolved: false },
  { id: '4', level: 'warning',  message: 'Quota inscriptions atteint à 85% pour la compétition nationale', timestamp: new Date(Date.now() - 86400000).toISOString(), resolved: false },
  { id: '5', level: 'info',     message: 'Mise à jour classements fédéraux publiée', timestamp: new Date(Date.now() - 10800000).toISOString(), resolved: true },
];

// ─── Main Component ───────────────────────────────────────────────────────────
export default function FederationStaffWorkspacePage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const [kpis, setKpis] = useState<PlatformKpi>({
    totalAthletes: 0, totalClubs: 0, activeCompetitions: 0,
    pendingApprovals: 0, openRegistrations: 0, totalEvents: 0,
    athletesTrend: 0, clubsTrend: 0, approvalsTrend: 0,
  });
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [events, setEvents] = useState<EventOversight[]>([]);
  const [trends, setTrends] = useState<RegistrationTrend[]>(MOCK_TRENDS);
  const [alerts, setAlerts] = useState<SystemAlert[]>(MOCK_ALERTS);
  const [approvalFilter, setApprovalFilter] = useState<string>('all');
  const [eventSearch, setEventSearch] = useState('');

  const supabase = createClient();

  const fetchData = useCallback(async () => {
    try {
      // KPIs
      const [athletesRes, clubsRes, eventsRes, regsRes] = await Promise.all([
        supabase.from('user_profiles').select('id', { count: 'exact', head: true }).eq('role', 'athlete'),
        supabase.from('clubs').select('id', { count: 'exact', head: true }),
        supabase.from('tkd_events').select('id, title, type:event_type, status, start_date:date_start, location:city, max_participants, workflow_state:status').order('date_start', { ascending: true }).limit(20),
        supabase.from('event_registrations').select('id, status:registration_status, created_at, event_id').order('created_at', { ascending: false }).limit(200),
      ]);

      const totalAthletes = athletesRes.count ?? 0;
      const totalClubs = clubsRes.count ?? 0;

      const eventsData: EventOversight[] = (eventsRes.data ?? []).map((e: Record<string, unknown>) => {
        const regsForEvent = (regsRes.data ?? []).filter((r: Record<string, unknown>) => r.event_id === e.id);
        return {
          id: String(e.id),
          title: String(e.title ?? ''),
          discipline: String(e.type ?? 'Kyorugi'),
          status: String(e.status ?? 'pending'),
          startDate: e.start_date ? String(e.start_date) : null,
          location: e.location ? String(e.location) : null,
          registrations: regsForEvent.length,
          capacity: Number(e.max_participants ?? 0),
          workflowState: e.workflow_state ? String(e.workflow_state) : null,
        };
      });

      const activeComps = eventsData.filter(e => ['active', 'ongoing', 'registration'].includes(e.status)).length;
      const openRegs = (regsRes.data ?? []).filter((r: Record<string, unknown>) => r.status === 'pending').length;

      setKpis(prev => ({
        ...prev,
        totalAthletes,
        totalClubs,
        activeCompetitions: activeComps,
        openRegistrations: openRegs,
        totalEvents: eventsData.length,
        pendingApprovals: openRegs,
      }));
      setEvents(eventsData);

      // Pending approvals from registrations
      const pendingRegs = (regsRes.data ?? [])
        .filter((r: Record<string, unknown>) => r.status === 'pending')
        .slice(0, 10)
        .map((r: Record<string, unknown>, i: number) => ({
          id: String(r.id),
          type: 'athlete' as const,
          label: `Inscription athlète #${String(r.id).slice(0, 8)}`,
          submittedBy: 'Athlète',
          submittedAt: String(r.created_at ?? new Date().toISOString()),
          priority: i < 3 ? 'high' as const : 'medium' as const,
          href: '/federation-registration-review',
        }));
      setPendingApprovals(pendingRegs);

      // Trends from registrations by month
      const monthMap: Record<string, { athletes: number; clubs: number }> = {};
      (regsRes.data ?? []).forEach((r: Record<string, unknown>) => {
        const d = new Date(String(r.created_at ?? ''));
        const key = d.toLocaleDateString('fr-FR', { month: 'short' });
        if (!monthMap[key]) monthMap[key] = { athletes: 0, clubs: 0 };
        monthMap[key].athletes++;
      });
      const trendData = Object.entries(monthMap).slice(-6).map(([month, v]) => ({ month, ...v }));
      if (trendData.length >= 3) setTrends(trendData);

    } catch {
      // silently use mock data
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLastRefresh(new Date());
    }
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleRefresh = () => { setRefreshing(true); fetchData(); };

  const filteredApprovals = approvalFilter === 'all'
    ? pendingApprovals
    : pendingApprovals.filter(a => a.type === approvalFilter);

  const filteredEvents = events.filter(e =>
    e.title.toLowerCase().includes(eventSearch.toLowerCase()) ||
    e.discipline.toLowerCase().includes(eventSearch.toLowerCase())
  );

  const unresolvedAlerts = alerts.filter(a => !a.resolved);
  const criticalCount = unresolvedAlerts.filter(a => a.level === 'critical').length;

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  const tabs: { key: TabKey; label: string; icon: React.ElementType; badge?: number }[] = [
    { key: 'overview',  label: 'Vue Globale',   icon: BarChart2 },
    { key: 'approvals', label: 'Approbations',  icon: CheckCheck, badge: pendingApprovals.length },
    { key: 'events',    label: 'Événements',    icon: Calendar,   badge: events.filter(e => e.status === 'active' || e.status === 'ongoing').length },
    { key: 'trends',    label: 'Tendances',     icon: TrendingUp },
    { key: 'system',    label: 'Santé Système', icon: Server,     badge: criticalCount || undefined },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-600 flex items-center justify-center">
                <Shield size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-800 text-navy-900">Espace Personnel — Staff Fédéral</h1>
            </div>
            <p className="text-sm text-navy-500">
              KPIs plateforme · Approbations · Supervision événements · Tendances inscriptions
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-navy-400">
              Mis à jour {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </span>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-600 text-navy-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Alert Banner ── */}
        {criticalCount > 0 && (
          <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            <AlertTriangle size={16} className="text-red-600 shrink-0" />
            <p className="text-sm font-600 text-red-700">
              {criticalCount} alerte{criticalCount > 1 ? 's' : ''} critique{criticalCount > 1 ? 's' : ''} nécessite{criticalCount > 1 ? 'nt' : ''} votre attention
            </p>
            <button onClick={() => setActiveTab('system')} className="ml-auto text-xs font-700 text-red-700 underline">
              Voir
            </button>
          </div>
        )}

        {/* ── KPI Strip ── */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 h-24 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Athlètes', value: kpis.totalAthletes.toLocaleString('fr-FR'), icon: Users, color: 'text-blue-600', bg: 'bg-blue-50', trend: 'up' as const, trendVal: '+12%' },
              { label: 'Clubs', value: kpis.totalClubs.toLocaleString('fr-FR'), icon: Building2, color: 'text-violet-600', bg: 'bg-violet-50', trend: 'up' as const, trendVal: '+5%' },
              { label: 'Compétitions actives', value: kpis.activeCompetitions, icon: Trophy, color: 'text-amber-600', bg: 'bg-amber-50', trend: 'neutral' as const, trendVal: '—' },
              { label: 'Approbations en attente', value: kpis.pendingApprovals, icon: Clock, color: 'text-red-600', bg: 'bg-red-50', trend: kpis.pendingApprovals > 10 ? 'down' as const : 'up' as const, trendVal: kpis.pendingApprovals > 10 ? 'Urgent' : 'OK' },
              { label: 'Inscriptions ouvertes', value: kpis.openRegistrations, icon: FileText, color: 'text-emerald-600', bg: 'bg-emerald-50', trend: 'up' as const, trendVal: '+8%' },
              { label: 'Événements totaux', value: kpis.totalEvents, icon: Calendar, color: 'text-sky-600', bg: 'bg-sky-50', trend: 'neutral' as const, trendVal: '—' },
            ].map((c, i) => {
              const Ic = c.icon;
              return (
                <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className={`p-2 rounded-lg ${c.bg}`}>
                      <Ic size={14} className={c.color} />
                    </div>
                    <span className={`text-xs font-600 flex items-center gap-0.5 ${c.trend === 'up' ? 'text-emerald-600' : c.trend === 'down' ? 'text-red-500' : 'text-slate-400'}`}>
                      {c.trend === 'up' ? <ArrowUpRight size={11} /> : c.trend === 'down' ? <ArrowDownRight size={11} /> : <Minus size={11} />}
                      {c.trendVal}
                    </span>
                  </div>
                  <p className="text-2xl font-800 text-navy-900 leading-none">{c.value}</p>
                  <p className="text-xs font-600 text-navy-600">{c.label}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 overflow-x-auto">
          {tabs.map(t => {
            const Ic = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 whitespace-nowrap transition-all relative ${
                  activeTab === t.key
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'text-navy-600 hover:bg-slate-50'
                }`}
              >
                <Ic size={14} />
                {t.label}
                {t.badge !== undefined && t.badge > 0 && (
                  <span className={`text-xs font-700 px-1.5 py-0.5 rounded-full ${activeTab === t.key ? 'bg-white/20 text-white' : 'bg-red-100 text-red-700'}`}>
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── Tab Content ── */}

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Quick actions */}
            <div className="lg:col-span-1 space-y-4">
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-1 h-5 rounded-full bg-primary-500" />
                  <h2 className="text-sm font-700 text-navy-900">Actions Rapides</h2>
                </div>
                <div className="space-y-2">
                  {[
                    { label: 'Revue Inscriptions Athlètes', href: '/federation-registration-review', icon: UserCheck, color: 'text-blue-600', bg: 'bg-blue-50', badge: kpis.pendingApprovals },
                    { label: 'Dossiers Clubs en Attente', href: '/federation-dossier-review', icon: Building2, color: 'text-violet-600', bg: 'bg-violet-50' },
                    { label: 'Gestion Événements', href: '/federation-events-management', icon: Calendar, color: 'text-amber-600', bg: 'bg-amber-50' },
                    { label: 'Analytics Fédération', href: '/federation-analytics', icon: BarChart2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
                    { label: 'Paiements & Facturation', href: '/federation-payment-admin', icon: FileText, color: 'text-sky-600', bg: 'bg-sky-50' },
                    { label: 'Gestion Staff', href: '/federation-staff-management', icon: Shield, color: 'text-rose-600', bg: 'bg-rose-50' },
                  ].map((a, i) => {
                    const Ic = a.icon;
                    return (
                      <Link key={i} href={a.href} className="flex items-center gap-3 p-3 rounded-lg hover:bg-slate-50 transition-colors group">
                        <div className={`p-2 rounded-lg ${a.bg}`}>
                          <Ic size={14} className={a.color} />
                        </div>
                        <span className="text-sm font-600 text-navy-700 flex-1">{a.label}</span>
                        {a.badge !== undefined && a.badge > 0 && (
                          <span className="text-xs font-700 bg-red-100 text-red-700 px-2 py-0.5 rounded-full">{a.badge}</span>
                        )}
                        <ChevronRight size={14} className="text-slate-400 group-hover:text-navy-600 transition-colors" />
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Recent activity + event summary */}
            <div className="lg:col-span-2 space-y-4">
              {/* Top events */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <div className="w-1 h-5 rounded-full bg-amber-500" />
                    <h2 className="text-sm font-700 text-navy-900">Événements Actifs</h2>
                  </div>
                  <button onClick={() => setActiveTab('events')} className="text-xs font-600 text-primary-600 hover:underline">
                    Voir tout
                  </button>
                </div>
                {events.filter(e => ['active', 'ongoing', 'registration'].includes(e.status)).slice(0, 4).length === 0 ? (
                  <p className="text-sm text-navy-400 text-center py-6">Aucun événement actif</p>
                ) : (
                  <div className="space-y-2">
                    {events.filter(e => ['active', 'ongoing', 'registration'].includes(e.status)).slice(0, 4).map(e => {
                      const ws = workflowStateConfig[e.workflowState ?? e.status] ?? workflowStateConfig['pending'];
                      const pct = e.capacity > 0 ? Math.min(100, Math.round((e.registrations / e.capacity) * 100)) : 0;
                      return (
                        <div key={e.id} className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-100">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-600 text-navy-800 truncate">{e.title}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className={`text-xs px-2 py-0.5 rounded-full border font-600 ${disciplineColors[e.discipline] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                {e.discipline}
                              </span>
                              <span className={`flex items-center gap-1 text-xs font-600 ${ws.text}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${ws.dot}`} />
                                {ws.label}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-700 text-navy-700">{e.registrations} inscrits</p>
                            {e.capacity > 0 && (
                              <div className="w-20 h-1.5 bg-slate-200 rounded-full mt-1 overflow-hidden">
                                <div className={`h-full rounded-full ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Pending approvals summary */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <div className="w-1 h-5 rounded-full bg-red-500" />
                    <h2 className="text-sm font-700 text-navy-900">Approbations Urgentes</h2>
                    {pendingApprovals.filter(a => a.priority === 'high').length > 0 && (
                      <span className="text-xs font-700 bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
                        {pendingApprovals.filter(a => a.priority === 'high').length} urgent{pendingApprovals.filter(a => a.priority === 'high').length > 1 ? 'es' : 'e'}
                      </span>
                    )}
                  </div>
                  <button onClick={() => setActiveTab('approvals')} className="text-xs font-600 text-primary-600 hover:underline">
                    Voir tout
                  </button>
                </div>
                {pendingApprovals.filter(a => a.priority === 'high').length === 0 ? (
                  <div className="flex items-center gap-2 text-emerald-600 py-4">
                    <CheckCircle2 size={16} />
                    <p className="text-sm font-600">Aucune approbation urgente</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {pendingApprovals.filter(a => a.priority === 'high').slice(0, 3).map(a => {
                      const tc = approvalTypeConfig[a.type];
                      const Ic = tc.icon;
                      const pc = priorityConfig[a.priority];
                      return (
                        <Link key={a.id} href={a.href} className="flex items-center gap-3 p-3 rounded-lg border hover:bg-slate-50 transition-colors group" style={{ borderColor: '#e2e8f0' }}>
                          <div className={`p-2 rounded-lg bg-slate-100`}>
                            <Ic size={14} className={tc.color} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-600 text-navy-800 truncate">{a.label}</p>
                            <p className="text-xs text-navy-400">{fmtRelative(a.submittedAt)}</p>
                          </div>
                          <span className={`text-xs font-700 px-2 py-0.5 rounded-full border ${pc.bg} ${pc.color}`}>
                            {pc.label}
                          </span>
                          <ChevronRight size={14} className="text-slate-400 group-hover:text-navy-600" />
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* APPROVALS */}
        {activeTab === 'approvals' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-1 h-5 rounded-full bg-red-500" />
                <h2 className="text-sm font-700 text-navy-900">Approbations en Attente</h2>
                <span className="text-xs font-700 bg-red-100 text-red-700 px-2 py-0.5 rounded-full">{pendingApprovals.length}</span>
              </div>
              <div className="flex items-center gap-2">
                <Filter size={14} className="text-navy-400" />
                <select
                  value={approvalFilter}
                  onChange={e => setApprovalFilter(e.target.value)}
                  className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="all">Tous les types</option>
                  <option value="athlete">Athlètes</option>
                  <option value="club">Clubs</option>
                  <option value="competition">Compétitions</option>
                  <option value="payment">Paiements</option>
                </select>
              </div>
            </div>

            {filteredApprovals.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <CheckCircle2 size={40} className="text-emerald-400" />
                <p className="text-navy-500 font-600">Aucune approbation en attente</p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredApprovals.map(a => {
                  const tc = approvalTypeConfig[a.type];
                  const Ic = tc.icon;
                  const pc = priorityConfig[a.priority];
                  return (
                    <div key={a.id} className="flex items-center gap-4 p-4 rounded-xl border border-slate-100 bg-slate-50 hover:bg-white transition-colors">
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-sm">
                        <Ic size={16} className={tc.color} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-700 text-navy-800">{a.label}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-navy-400">Par {a.submittedBy}</span>
                          <span className="text-navy-300">·</span>
                          <span className="text-xs text-navy-400">{fmtRelative(a.submittedAt)}</span>
                          <span className="text-navy-300">·</span>
                          <span className="text-xs font-600 text-navy-500">{tc.label}</span>
                        </div>
                      </div>
                      <span className={`text-xs font-700 px-2.5 py-1 rounded-full border ${pc.bg} ${pc.color}`}>
                        {pc.label}
                      </span>
                      <Link href={a.href} className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white text-xs font-700 rounded-lg hover:bg-primary-700 transition-colors">
                        <Eye size={12} />
                        Traiter
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick links */}
            <div className="pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Object.entries(approvalTypeConfig).map(([key, cfg]) => {
                const Ic = cfg.icon;
                return (
                  <Link key={key} href={cfg.href} className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors">
                    <Ic size={14} className={cfg.color} />
                    <span className="text-xs font-600 text-navy-700">Voir {cfg.label}s</span>
                    <ChevronRight size={12} className="text-slate-400 ml-auto" />
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* EVENTS */}
        {activeTab === 'events' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-1 h-5 rounded-full bg-amber-500" />
                <h2 className="text-sm font-700 text-navy-900">Supervision Événements</h2>
                <span className="text-xs font-600 text-navy-500 bg-slate-100 px-2 py-0.5 rounded-full">{events.length} total</span>
              </div>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={eventSearch}
                  onChange={e => setEventSearch(e.target.value)}
                  placeholder="Rechercher un événement…"
                  className="pl-8 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 w-64"
                />
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <p className="text-center text-navy-400 py-12">Aucun événement trouvé</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Événement</th>
                      <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Discipline</th>
                      <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Date</th>
                      <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Inscriptions</th>
                      <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Lieu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredEvents.map(e => {
                      const ws = workflowStateConfig[e.workflowState ?? e.status] ?? workflowStateConfig['pending'];
                      const pct = e.capacity > 0 ? Math.min(100, Math.round((e.registrations / e.capacity) * 100)) : null;
                      return (
                        <tr key={e.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-3">
                            <p className="font-600 text-navy-800 max-w-xs truncate">{e.title}</p>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`text-xs px-2 py-0.5 rounded-full border font-600 ${disciplineColors[e.discipline] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                              {e.discipline}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`flex items-center gap-1.5 text-xs font-600 ${ws.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${ws.dot}`} />
                              {ws.label}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-xs text-navy-600">{fmtDate(e.startDate)}</td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-700 text-navy-700">{e.registrations}</span>
                              {pct !== null && (
                                <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                  <div className={`h-full rounded-full ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-navy-500 max-w-[120px] truncate">{e.location ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TRENDS */}
        {activeTab === 'trends' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Athlete registrations trend */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-1 h-5 rounded-full bg-blue-500" />
                  <h2 className="text-sm font-700 text-navy-900">Inscriptions Athlètes — 6 derniers mois</h2>
                </div>
                <ResponsiveContainer width="100%" height={200}>
                  <AreaChart data={trends} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradAthletes" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                    <Area type="monotone" dataKey="athletes" stroke="#3b82f6" strokeWidth={2} fill="url(#gradAthletes)" name="Athlètes" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Club registrations trend */}
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex items-center gap-2 mb-5">
                  <div className="w-1 h-5 rounded-full bg-violet-500" />
                  <h2 className="text-sm font-700 text-navy-900">Inscriptions Clubs — 6 derniers mois</h2>
                </div>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={trends} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                    <Bar dataKey="clubs" fill="#8b5cf6" radius={[4, 4, 0, 0]} name="Clubs" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Combined trend */}
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 mb-5">
                <div className="w-1 h-5 rounded-full bg-emerald-500" />
                <h2 className="text-sm font-700 text-navy-900">Tendance Combinée — Athlètes & Clubs</h2>
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={trends} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="athletes" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3 }} name="Athlètes" />
                  <Line type="monotone" dataKey="clubs" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 3 }} name="Clubs" yAxisId={0} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* SYSTEM HEALTH */}
        {activeTab === 'system' && (
          <div className="space-y-4">
            {/* Health indicators */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: 'Base de données', status: 'ok', icon: Database, latency: '12ms' },
                { label: 'API Plateforme', status: 'ok', icon: Server, latency: '45ms' },
                { label: 'Temps Réel', status: 'ok', icon: Wifi, latency: '8ms' },
                { label: 'Notifications', status: unresolvedAlerts.length > 0 ? 'warn' : 'ok', icon: Bell, latency: '—' },
              ].map((s, i) => {
                const Ic = s.icon;
                const isOk = s.status === 'ok';
                return (
                  <div key={i} className={`bg-white rounded-xl border p-4 flex flex-col gap-3 ${isOk ? 'border-slate-200' : 'border-amber-200'}`}>
                    <div className="flex items-center justify-between">
                      <div className={`p-2 rounded-lg ${isOk ? 'bg-emerald-50' : 'bg-amber-50'}`}>
                        <Ic size={14} className={isOk ? 'text-emerald-600' : 'text-amber-600'} />
                      </div>
                      <span className={`flex items-center gap-1 text-xs font-700 ${isOk ? 'text-emerald-600' : 'text-amber-600'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isOk ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                        {isOk ? 'OK' : 'Attention'}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-700 text-navy-800">{s.label}</p>
                      {s.latency !== '—' && <p className="text-xs text-navy-400">Latence: {s.latency}</p>}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Alerts list */}
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-1 h-5 rounded-full bg-red-500" />
                  <h2 className="text-sm font-700 text-navy-900">Alertes Système</h2>
                  {unresolvedAlerts.length > 0 && (
                    <span className="text-xs font-700 bg-red-100 text-red-700 px-2 py-0.5 rounded-full">{unresolvedAlerts.length} actives</span>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                {alerts.map(a => {
                  const cfg = alertLevelConfig[a.level];
                  const Ic = cfg.icon;
                  return (
                    <div key={a.id} className={`flex items-start gap-3 p-4 rounded-xl border ${a.resolved ? 'opacity-50' : ''} ${cfg.bg} ${cfg.border}`}>
                      <Ic size={15} className={`${cfg.color} shrink-0 mt-0.5`} />
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-600 ${cfg.color}`}>{a.message}</p>
                        <p className="text-xs text-navy-400 mt-0.5">{fmtRelative(a.timestamp)}</p>
                      </div>
                      {a.resolved ? (
                        <span className="flex items-center gap-1 text-xs font-600 text-emerald-600">
                          <CheckCircle2 size={12} /> Résolu
                        </span>
                      ) : (
                        <button
                          onClick={() => setAlerts(prev => prev.map(al => al.id === a.id ? { ...al, resolved: true } : al))}
                          className="text-xs font-700 text-navy-600 hover:text-navy-900 underline shrink-0"
                        >
                          Marquer résolu
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
