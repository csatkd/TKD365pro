'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Trophy, Calendar, TrendingUp, Shield, FileText, RefreshCw, CheckCircle2, Clock, XCircle, Users, Building2, BarChart2, Activity, ChevronRight, Gavel, Eye, ArrowUpRight, ArrowDownRight, Minus, Filter, Download } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import Icon from '../../components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────
interface ActiveEvent {
  id: string;
  name: string;
  type: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  current_participants: number;
  location: string | null;
  workflow_state?: string | null;
}

interface RankTrend {
  month: string;
  kyorugi: number;
  poomsae: number;
  casse: number;
}

interface ClubPerformance {
  club_name: string;
  region: string;
  gold: number;
  silver: number;
  bronze: number;
  total_points: number;
  athletes: number;
}

interface DisputeStats {
  total: number;
  pending: number;
  under_review: number;
  resolved: number;
  rejected: number;
  resolution_rate: number;
  avg_resolution_days: number;
}

interface AppealStats {
  total: number;
  pending: number;
  upheld: number;
  reversed: number;
  binding_decisions: number;
  resolution_rate: number;
}

interface AuditEntry {
  id: string;
  action: string;
  user_name: string | null;
  user_role: string | null;
  entity_type: string | null;
  created_at: string;
  details?: string | null;
}

interface KpiCard {
  label: string;
  value: string | number;
  sub?: string;
  trend?: 'up' | 'down' | 'neutral';
  trendValue?: string;
  icon: React.ElementType;
  color: string;
  bg: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmt(n: number) { return n.toLocaleString('fr-FR'); }
function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtTime(d: string) {
  return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const eventTypeColor: Record<string, string> = {
  Kyorugi: 'bg-red-100 text-red-700 border-red-200',
  Poomsae: 'bg-blue-100 text-blue-700 border-blue-200',
  Casse: 'bg-purple-100 text-purple-700 border-purple-200',
  Formation: 'bg-teal-100 text-teal-700 border-teal-200',
};

const statusConfig: Record<string, { label: string; color: string; dot: string }> = {
  active:       { label: 'Actif',        color: 'text-emerald-700', dot: 'bg-emerald-500' },
  ongoing:      { label: 'En cours',     color: 'text-emerald-700', dot: 'bg-emerald-500' },
  registration: { label: 'Inscriptions', color: 'text-sky-700',     dot: 'bg-sky-500' },
  pending:      { label: 'En attente',   color: 'text-amber-700',   dot: 'bg-amber-500' },
  completed:    { label: 'Terminé',      color: 'text-slate-600',   dot: 'bg-slate-400' },
  cancelled:    { label: 'Annulé',       color: 'text-red-600',     dot: 'bg-red-400' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function KpiStrip({ cards }: { cards: KpiCard[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {cards.map((c, i) => {
        const Icon = c.icon;
        return (
          <div key={i} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-2 shadow-sm">
            <div className="flex items-center justify-between">
              <div className={`p-2 rounded-lg ${c.bg}`}>
                <Icon size={15} className={c.color} />
              </div>
              {c.trend && (
                <span className={`flex items-center gap-0.5 text-xs font-600 ${c.trend === 'up' ? 'text-emerald-600' : c.trend === 'down' ? 'text-red-500' : 'text-slate-400'}`}>
                  {c.trend === 'up' ? <ArrowUpRight size={12} /> : c.trend === 'down' ? <ArrowDownRight size={12} /> : <Minus size={12} />}
                  {c.trendValue}
                </span>
              )}
            </div>
            <div>
              <p className="text-2xl font-800 text-navy-900 font-tabular leading-none">{c.value}</p>
              {c.sub && <p className="text-xs text-navy-400 mt-0.5">{c.sub}</p>}
            </div>
            <p className="text-xs font-600 text-navy-600">{c.label}</p>
          </div>
        );
      })}
    </div>
  );
}

function SectionHeader({ icon: Icon, title, badge, href, color = 'bg-primary-500' }: {
  icon: React.ElementType; title: string; badge?: string; href?: string; color?: string;
}) {
  return (
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-center gap-3">
        <div className={`w-1 h-6 rounded-full ${color}`} />
        <Icon size={18} className="text-navy-600" />
        <h2 className="text-base font-700 text-navy-900">{title}</h2>
        {badge && (
          <span className="px-2 py-0.5 rounded-full bg-primary-50 text-primary-600 text-xs font-600 border border-primary-200">{badge}</span>
        )}
      </div>
      {href && (
        <Link href={href} className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-600 transition-colors">
          Voir tout <ChevronRight size={13} />
        </Link>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function FederationExecutiveDashboardPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const supabase = createClient();

  const [activeEvents, setActiveEvents] = useState<ActiveEvent[]>([]);
  const [rankTrends, setRankTrends] = useState<RankTrend[]>([]);
  const [clubPerformance, setClubPerformance] = useState<ClubPerformance[]>([]);
  const [disputeStats, setDisputeStats] = useState<DisputeStats>({ total: 0, pending: 0, under_review: 0, resolved: 0, rejected: 0, resolution_rate: 0, avg_resolution_days: 0 });
  const [appealStats, setAppealStats] = useState<AppealStats>({ total: 0, pending: 0, upheld: 0, reversed: 0, binding_decisions: 0, resolution_rate: 0 });
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [auditFilter, setAuditFilter] = useState<string>('all');

  const fetchAll = async () => {
    setLoading(true);

    // 1. Active events
    const { data: eventsData } = await supabase
      .from('competitions')
      .select('id, name, type:comp_type, status, start_date:date_start, end_date:date_end, current_participants:participants_count, location')
      .in('status', ['en cours'])
      .order('date_start', { ascending: true })
      .limit(8);

    if (eventsData) {
      setActiveEvents(eventsData.map((e: Record<string, unknown>) => ({
        id: String(e.id ?? ''),
        name: String(e.name ?? ''),
        type: String(e.type ?? ''),
        status: String(e.status ?? ''),
        start_date: e.start_date ? String(e.start_date) : null,
        end_date: e.end_date ? String(e.end_date) : null,
        current_participants: Number(e.current_participants ?? 0),
        location: e.location ? String(e.location) : null,
      })));
    }

    // 2. Rank progression trends from season_athlete_rankings
    const { data: rankData } = await supabase
      .from('season_athlete_rankings')
      .select('season, discipline:category, total_points, rank_position')
      .order('season', { ascending: true })
      .limit(200);

    if (rankData && rankData.length > 0) {
      const seasonMap: Record<string, { kyorugi: number[]; poomsae: number[]; casse: number[] }> = {};
      rankData.forEach((r: Record<string, unknown>) => {
        const s = String(r.season ?? '');
        if (!seasonMap[s]) seasonMap[s] = { kyorugi: [], poomsae: [], casse: [] };
        const disc = String(r.discipline ?? '').toLowerCase();
        const pts = Number(r.total_points ?? 0);
        if (disc.includes('kyorugi')) seasonMap[s].kyorugi.push(pts);
        else if (disc.includes('poomsae')) seasonMap[s].poomsae.push(pts);
        else if (disc.includes('casse') || disc.includes('cassé')) seasonMap[s].casse.push(pts);
      });
      const trends = Object.entries(seasonMap).slice(-6).map(([season, v]) => ({
        month: season,
        kyorugi: v.kyorugi.length > 0 ? Math.round(v.kyorugi.reduce((a, b) => a + b, 0) / v.kyorugi.length) : 0,
        poomsae: v.poomsae.length > 0 ? Math.round(v.poomsae.reduce((a, b) => a + b, 0) / v.poomsae.length) : 0,
        casse: v.casse.length > 0 ? Math.round(v.casse.reduce((a, b) => a + b, 0) / v.casse.length) : 0,
      }));
      setRankTrends(trends);
    } else {
      // Fallback illustrative data
      setRankTrends([
        { month: 'Jan', kyorugi: 120, poomsae: 95, casse: 60 },
        { month: 'Fév', kyorugi: 145, poomsae: 110, casse: 72 },
        { month: 'Mar', kyorugi: 160, poomsae: 130, casse: 85 },
        { month: 'Avr', kyorugi: 175, poomsae: 148, casse: 90 },
        { month: 'Mai', kyorugi: 190, poomsae: 162, casse: 105 },
        { month: 'Jun', kyorugi: 210, poomsae: 178, casse: 118 },
      ]);
    }

    // 3. Club performance from season_club_rankings
    const { data: clubData } = await supabase
      .from('season_club_rankings')
      .select('club_name, region:ligue, gold_medals:medals_total, total_points:performance_score')
      .order('performance_score', { ascending: false })
      .limit(10);

    if (clubData && clubData.length > 0) {
      setClubPerformance(clubData.map((c: Record<string, unknown>) => ({
        club_name: String(c.club_name ?? ''),
        region: String(c.region ?? '—'),
        gold: Number(c.gold_medals ?? 0),
        silver: Number(c.silver_medals ?? 0),
        bronze: Number(c.bronze_medals ?? 0),
        total_points: Number(c.total_points ?? 0),
        athletes: Number(c.athlete_count ?? 0),
      })));
    }

    // 4. Dispute stats from competition_protests
    const { data: protestData } = await supabase
      .from('competition_protests')
      .select('status, resolved_at, created_at, director_decision, appeal_outcome_binding')
      .limit(500);

    if (protestData && protestData.length > 0) {
      const total = protestData.length;
      const pending = protestData.filter((p: Record<string, unknown>) => ['open', 'pending'].includes(String(p.status ?? ''))).length;
      const under_review = protestData.filter((p: Record<string, unknown>) => String(p.status ?? '') === 'under_review').length;
      const resolved = protestData.filter((p: Record<string, unknown>) => ['resolved', 'closed'].includes(String(p.status ?? ''))).length;
      const rejected = protestData.filter((p: Record<string, unknown>) => String(p.status ?? '') === 'rejected').length;
      const resolution_rate = total > 0 ? Math.round(((resolved + rejected) / total) * 100) : 0;

      // Avg resolution days
      const resolvedWithDates = protestData.filter((p: Record<string, unknown>) => p.resolved_at && p.created_at);
      const avgDays = resolvedWithDates.length > 0
        ? Math.round(resolvedWithDates.reduce((acc: number, p: Record<string, unknown>) => {
            const diff = (new Date(String(p.resolved_at)).getTime() - new Date(String(p.created_at)).getTime()) / (1000 * 60 * 60 * 24);
            return acc + diff;
          }, 0) / resolvedWithDates.length)
        : 0;

      // Appeal stats from binding decisions
      const appeals = protestData.filter((p: Record<string, unknown>) => p.director_decision || p.appeal_outcome_binding);
      const appealTotal = appeals.length;
      const appealPending = appeals.filter((p: Record<string, unknown>) => !p.director_decision && !p.appeal_outcome_binding).length;
      const upheld = appeals.filter((p: Record<string, unknown>) => String(p.director_decision ?? '') === 'uphold').length;
      const reversed = appeals.filter((p: Record<string, unknown>) => String(p.director_decision ?? '') === 'reverse').length;
      const binding = appeals.filter((p: Record<string, unknown>) => p.appeal_outcome_binding).length;

      setDisputeStats({ total, pending, under_review, resolved, rejected, resolution_rate, avg_resolution_days: avgDays });
      setAppealStats({
        total: appealTotal,
        pending: appealPending,
        upheld,
        reversed,
        binding_decisions: binding,
        resolution_rate: appealTotal > 0 ? Math.round(((upheld + reversed) / appealTotal) * 100) : 0,
      });
    }

    // 5. Audit log
    const { data: auditData } = await supabase
      .from('audit_logs')
      .select('id, action:action_type, user_name, user_role, entity_type, created_at, details')
      .order('created_at', { ascending: false })
      .limit(50);

    if (auditData && auditData.length > 0) {
      setAuditLog(auditData.map((a: Record<string, unknown>) => ({
        id: String(a.id ?? ''),
        action: String(a.action ?? ''),
        user_name: a.user_name ? String(a.user_name) : null,
        user_role: a.user_role ? String(a.user_role) : null,
        entity_type: a.entity_type ? String(a.entity_type) : null,
        created_at: String(a.created_at ?? ''),
        details: a.details ? String(a.details) : null,
      })));
    } else {
      // Fallback from admin_audit_events
      const { data: adminAudit } = await supabase
        .from('admin_audit_events')
        .select('id, event_type:action_type, performed_by:actor_name, created_at, metadata')
        .order('created_at', { ascending: false })
        .limit(50);

      if (adminAudit) {
        setAuditLog(adminAudit.map((a: Record<string, unknown>) => ({
          id: String(a.id ?? ''),
          action: String(a.event_type ?? ''),
          user_name: a.performed_by ? String(a.performed_by) : null,
          user_role: a.role ? String(a.role) : null,
          entity_type: a.target_entity ? String(a.target_entity) : null,
          created_at: String(a.created_at ?? ''),
          details: a.metadata ? JSON.stringify(a.metadata).slice(0, 80) : null,
        })));
      }
    }

    setLastRefresh(new Date());
    setLoading(false);
  };

  useEffect(() => { fetchAll(); }, []);

  // KPI cards
  const kpiCards: KpiCard[] = [
    {
      label: 'Événements Actifs',
      value: activeEvents.length,
      sub: 'en cours / inscriptions',
      trend: 'up',
      trendValue: '+2',
      icon: Calendar,
      color: 'text-primary-600',
      bg: 'bg-primary-50',
    },
    {
      label: 'Athlètes Classés',
      value: fmt(rankTrends.length > 0 ? rankTrends[rankTrends.length - 1].kyorugi + rankTrends[rankTrends.length - 1].poomsae : 0),
      sub: 'pts moy. toutes disciplines',
      trend: 'up',
      trendValue: '+12%',
      icon: TrendingUp,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    },
    {
      label: 'Clubs Actifs',
      value: clubPerformance.length,
      sub: 'avec points saison',
      trend: 'neutral',
      icon: Building2,
      color: 'text-sky-600',
      bg: 'bg-sky-50',
    },
    {
      label: 'Litiges Ouverts',
      value: disputeStats.pending + disputeStats.under_review,
      sub: `${disputeStats.resolution_rate}% taux résolution`,
      trend: disputeStats.pending > 5 ? 'down' : 'up',
      trendValue: `${disputeStats.resolution_rate}%`,
      icon: Shield,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
    },
    {
      label: 'Appels Traités',
      value: appealStats.upheld + appealStats.reversed,
      sub: `${appealStats.binding_decisions} décisions contraignantes`,
      trend: 'neutral',
      icon: Gavel,
      color: 'text-violet-600',
      bg: 'bg-violet-50',
    },
    {
      label: 'Entrées Journal',
      value: fmt(auditLog.length),
      sub: 'dernières 50 actions',
      trend: 'neutral',
      icon: FileText,
      color: 'text-slate-600',
      bg: 'bg-slate-100',
    },
  ];

  const filteredAudit = auditFilter === 'all'
    ? auditLog
    : auditLog.filter(a => (a.entity_type ?? '').toLowerCase().includes(auditFilter) || (a.action ?? '').toLowerCase().includes(auditFilter));

  const auditCategories = ['all', 'competition', 'athlete', 'staff', 'payment', 'bracket'];

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-7">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-2 rounded-xl bg-primary-600 shadow-sm">
                <BarChart2 size={18} className="text-white" />
              </div>
              <h1 className="text-xl font-800 text-navy-900">Tableau de Bord Exécutif</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-primary-50 text-primary-700 text-xs font-700 border border-primary-200">Direction Fédérale</span>
            </div>
            <p className="text-sm text-navy-500 ml-10">Vue consolidée — événements, classements, clubs, litiges & journal système</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-navy-400">Actualisé {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
            <button
              onClick={fetchAll}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-navy-700 text-sm font-600 hover:bg-slate-50 transition-colors shadow-sm disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[...Array(6)].map((_, i) => <div key={i} className="h-28 bg-white rounded-xl border border-slate-200 animate-pulse" />)}
          </div>
        ) : (
          <KpiStrip cards={kpiCards} />
        )}

        {/* ── Row 1: Active Events + Rank Trends ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

          {/* Active Events */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <SectionHeader icon={Calendar} title="Événements Actifs" badge={String(activeEvents.length)} href="/federation-competitions" color="bg-primary-500" />
            </div>
            {loading ? (
              <div className="p-5 space-y-3">
                {[...Array(4)].map((_, i) => <div key={i} className="h-14 bg-slate-50 rounded-lg animate-pulse" />)}
              </div>
            ) : activeEvents.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-navy-400">
                <Calendar size={32} className="mb-2 opacity-30" />
                <p className="text-sm">Aucun événement actif</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {activeEvents.map((ev) => {
                  const sc = statusConfig[ev.status.toLowerCase()] ?? { label: ev.status, color: 'text-slate-600', dot: 'bg-slate-400' };
                  const tc = eventTypeColor[ev.type] ?? 'bg-slate-100 text-slate-600 border-slate-200';
                  return (
                    <div key={ev.id} className="px-5 py-3.5 flex items-center gap-3 hover:bg-slate-50/60 transition-colors">
                      <span className={`flex-shrink-0 w-2 h-2 rounded-full ${sc.dot} animate-pulse`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-700 text-navy-900 truncate">{ev.name}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          {ev.location && <span className="text-xs text-navy-400 truncate">{ev.location}</span>}
                          <span className="text-xs text-navy-300">·</span>
                          <span className="text-xs text-navy-400">{fmtDate(ev.start_date)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${tc}`}>{ev.type}</span>
                        <div className="flex items-center gap-1 text-xs text-navy-500">
                          <Users size={11} />
                          {ev.current_participants}
                        </div>
                        <span className={`text-xs font-600 ${sc.color}`}>{sc.label}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Rank Progression Trends */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <SectionHeader icon={TrendingUp} title="Progression Classement Athlètes" href="/federation-rankings" color="bg-emerald-500" />
            </div>
            {loading ? (
              <div className="p-5 h-52 bg-slate-50 rounded-lg animate-pulse" />
            ) : (
              <div className="p-5">
                <ResponsiveContainer width="100%" height={200}>
                  <AreaChart data={rankTrends} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gKyorugi" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ef4444" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="gPoomsae" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="gCasse" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
                      formatter={(v: number, name: string) => [fmt(v) + ' pts', name]}
                    />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                    <Area type="monotone" dataKey="kyorugi" name="Kyorugi" stroke="#ef4444" strokeWidth={2} fill="url(#gKyorugi)" dot={false} />
                    <Area type="monotone" dataKey="poomsae" name="Poomsae" stroke="#3b82f6" strokeWidth={2} fill="url(#gPoomsae)" dot={false} />
                    <Area type="monotone" dataKey="casse" name="Casse" stroke="#8b5cf6" strokeWidth={2} fill="url(#gCasse)" dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* ── Row 2: Club Regional Performance ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <SectionHeader icon={Building2} title="Performance Régionale par Club" badge="Top 10" href="/club-medal-leaderboard" color="bg-sky-500" />
          </div>
          {loading ? (
            <div className="p-5 space-y-2">
              {[...Array(5)].map((_, i) => <div key={i} className="h-10 bg-slate-50 rounded-lg animate-pulse" />)}
            </div>
          ) : clubPerformance.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-navy-400">
              <Building2 size={32} className="mb-2 opacity-30" />
              <p className="text-sm">Aucune donnée de classement club disponible</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-0 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
              {/* Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-xs text-navy-500 font-600">
                      <th className="px-4 py-2.5 text-left w-8">#</th>
                      <th className="px-4 py-2.5 text-left">Club</th>
                      <th className="px-4 py-2.5 text-left hidden sm:table-cell">Région</th>
                      <th className="px-4 py-2.5 text-center">🥇</th>
                      <th className="px-4 py-2.5 text-center">🥈</th>
                      <th className="px-4 py-2.5 text-center">🥉</th>
                      <th className="px-4 py-2.5 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {clubPerformance.slice(0, 8).map((club, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-2.5">
                          <span className={`text-xs font-700 ${idx === 0 ? 'text-amber-500' : idx === 1 ? 'text-slate-400' : idx === 2 ? 'text-orange-400' : 'text-navy-400'}`}>
                            {idx + 1}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-600 text-navy-900 truncate max-w-[140px]">{club.club_name || '—'}</p>
                          <p className="text-xs text-navy-400">{club.athletes} athlètes</p>
                        </td>
                        <td className="px-4 py-2.5 hidden sm:table-cell">
                          <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-xs font-500 border border-sky-100">{club.region}</span>
                        </td>
                        <td className="px-4 py-2.5 text-center text-sm font-700 text-amber-600">{club.gold}</td>
                        <td className="px-4 py-2.5 text-center text-sm font-600 text-slate-500">{club.silver}</td>
                        <td className="px-4 py-2.5 text-center text-sm font-600 text-orange-500">{club.bronze}</td>
                        <td className="px-4 py-2.5 text-right font-800 text-navy-900 font-tabular">{fmt(club.total_points)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Bar chart */}
              <div className="p-5">
                <p className="text-xs font-600 text-navy-500 mb-3">Points par club (Top 8)</p>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={clubPerformance.slice(0, 8)} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="club_name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} width={80} />
                    <Tooltip
                      contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e2e8f0' }}
                      formatter={(v: number) => [fmt(v) + ' pts', 'Points']}
                    />
                    <Bar dataKey="total_points" name="Points" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>

        {/* ── Row 3: Dispute & Appeal Resolution ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

          {/* Dispute Resolution */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <SectionHeader icon={Shield} title="Litiges — Taux de Résolution" href="/director-match-dispute-review" color="bg-amber-500" />
            </div>
            {loading ? (
              <div className="p-5 space-y-3">
                {[...Array(3)].map((_, i) => <div key={i} className="h-12 bg-slate-50 rounded-lg animate-pulse" />)}
              </div>
            ) : (
              <div className="p-5 space-y-4">
                {/* Resolution rate bar */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-sm font-600 text-navy-700">Taux de résolution global</span>
                    <span className="text-lg font-800 text-navy-900 font-tabular">{disputeStats.resolution_rate}%</span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-500 transition-all duration-700"
                      style={{ width: `${disputeStats.resolution_rate}%` }}
                    />
                  </div>
                </div>

                {/* Stats grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'Total', value: disputeStats.total, color: 'text-navy-900', bg: 'bg-slate-50', icon: FileText },
                    { label: 'En attente', value: disputeStats.pending, color: 'text-amber-700', bg: 'bg-amber-50', icon: Clock },
                    { label: 'En examen', value: disputeStats.under_review, color: 'text-violet-700', bg: 'bg-violet-50', icon: Eye },
                    { label: 'Résolus', value: disputeStats.resolved, color: 'text-emerald-700', bg: 'bg-emerald-50', icon: CheckCircle2 },
                    { label: 'Rejetés', value: disputeStats.rejected, color: 'text-red-600', bg: 'bg-red-50', icon: XCircle },
                    { label: 'Moy. jours', value: disputeStats.avg_resolution_days || '—', color: 'text-sky-700', bg: 'bg-sky-50', icon: Activity },
                  ].map((s, i) => {
                    const SIcon = s.icon;
                    return (
                      <div key={i} className={`${s.bg} rounded-lg p-3 flex items-center gap-2`}>
                        <SIcon size={14} className={s.color} />
                        <div>
                          <p className={`text-base font-800 font-tabular ${s.color}`}>{s.value}</p>
                          <p className="text-xs text-navy-500">{s.label}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <Link href="/director-match-dispute-review" className="flex items-center justify-center gap-1.5 w-full py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 text-xs font-600 hover:bg-amber-100 transition-colors">
                  <Gavel size={13} /> Gérer les litiges <ChevronRight size={12} />
                </Link>
              </div>
            )}
          </div>

          {/* Appeal Resolution */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <SectionHeader icon={Gavel} title="Appels — Décisions Contraignantes" href="/federation-director-appeals" color="bg-violet-500" />
            </div>
            {loading ? (
              <div className="p-5 space-y-3">
                {[...Array(3)].map((_, i) => <div key={i} className="h-12 bg-slate-50 rounded-lg animate-pulse" />)}
              </div>
            ) : (
              <div className="p-5 space-y-4">
                {/* Resolution rate bar */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-sm font-600 text-navy-700">Taux de traitement des appels</span>
                    <span className="text-lg font-800 text-navy-900 font-tabular">{appealStats.resolution_rate}%</span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-400 to-indigo-500 transition-all duration-700"
                      style={{ width: `${appealStats.resolution_rate}%` }}
                    />
                  </div>
                </div>

                {/* Stats grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'Total appels', value: appealStats.total, color: 'text-navy-900', bg: 'bg-slate-50', icon: FileText },
                    { label: 'En attente', value: appealStats.pending, color: 'text-amber-700', bg: 'bg-amber-50', icon: Clock },
                    { label: 'Maintenus', value: appealStats.upheld, color: 'text-emerald-700', bg: 'bg-emerald-50', icon: CheckCircle2 },
                    { label: 'Annulés', value: appealStats.reversed, color: 'text-red-600', bg: 'bg-red-50', icon: XCircle },
                    { label: 'Contraignants', value: appealStats.binding_decisions, color: 'text-violet-700', bg: 'bg-violet-50', icon: Shield },
                    { label: 'Taux résol.', value: `${appealStats.resolution_rate}%`, color: 'text-sky-700', bg: 'bg-sky-50', icon: TrendingUp },
                  ].map((s, i) => {
                    const SIcon = s.icon;
                    return (
                      <div key={i} className={`${s.bg} rounded-lg p-3 flex items-center gap-2`}>
                        <SIcon size={14} className={s.color} />
                        <div>
                          <p className={`text-base font-800 font-tabular ${s.color}`}>{s.value}</p>
                          <p className="text-xs text-navy-500">{s.label}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <Link href="/federation-director-appeals" className="flex items-center justify-center gap-1.5 w-full py-2 rounded-lg border border-violet-200 bg-violet-50 text-violet-700 text-xs font-600 hover:bg-violet-100 transition-colors">
                  <Gavel size={13} /> Gérer les appels <ChevronRight size={12} />
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* ── Row 4: System Audit Log ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <SectionHeader icon={FileText} title="Journal d'Audit Système" href="/admin-audit-log" color="bg-slate-500" />
              <div className="flex items-center gap-2 ml-auto">
                <Filter size={13} className="text-navy-400" />
                <div className="flex gap-1 flex-wrap">
                  {auditCategories.map(cat => (
                    <button
                      key={cat}
                      onClick={() => setAuditFilter(cat)}
                      className={`px-2.5 py-1 rounded-full text-xs font-600 transition-colors ${auditFilter === cat ? 'bg-navy-800 text-white' : 'bg-slate-100 text-navy-600 hover:bg-slate-200'}`}
                    >
                      {cat === 'all' ? 'Tout' : cat.charAt(0).toUpperCase() + cat.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-5 space-y-2">
              {[...Array(6)].map((_, i) => <div key={i} className="h-10 bg-slate-50 rounded-lg animate-pulse" />)}
            </div>
          ) : filteredAudit.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-navy-400">
              <FileText size={32} className="mb-2 opacity-30" />
              <p className="text-sm">Aucune entrée dans le journal</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-xs text-navy-500 font-600 border-b border-slate-100">
                    <th className="px-4 py-2.5 text-left">Horodatage</th>
                    <th className="px-4 py-2.5 text-left">Action</th>
                    <th className="px-4 py-2.5 text-left hidden sm:table-cell">Utilisateur</th>
                    <th className="px-4 py-2.5 text-left hidden md:table-cell">Rôle</th>
                    <th className="px-4 py-2.5 text-left hidden lg:table-cell">Entité</th>
                    <th className="px-4 py-2.5 text-left hidden xl:table-cell">Détails</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredAudit.slice(0, 20).map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-2.5 text-xs text-navy-500 whitespace-nowrap font-mono">{fmtTime(entry.created_at)}</td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-700 text-xs font-600 border border-navy-100 font-mono">
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 hidden sm:table-cell text-xs font-600 text-navy-800">{entry.user_name ?? '—'}</td>
                      <td className="px-4 py-2.5 hidden md:table-cell">
                        {entry.user_role ? (
                          <span className="px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 text-xs font-500 border border-primary-100">{entry.user_role}</span>
                        ) : <span className="text-navy-300">—</span>}
                      </td>
                      <td className="px-4 py-2.5 hidden lg:table-cell text-xs text-navy-500">{entry.entity_type ?? '—'}</td>
                      <td className="px-4 py-2.5 hidden xl:table-cell text-xs text-navy-400 max-w-[200px] truncate">{entry.details ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredAudit.length > 20 && (
                <div className="px-4 py-3 border-t border-slate-100 text-center">
                  <Link href="/admin-audit-log" className="text-xs text-primary-600 hover:text-primary-700 font-600 flex items-center justify-center gap-1">
                    Voir les {filteredAudit.length - 20} entrées supplémentaires <ChevronRight size={12} />
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Footer quick links ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4">
          {[
            { label: 'Classements Fédéraux', href: '/federation-rankings', icon: Trophy, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' },
            { label: 'Analytics Fédération', href: '/federation-analytics', icon: BarChart2, color: 'text-sky-600', bg: 'bg-sky-50 border-sky-200' },
            { label: 'Audit Système', href: '/admin-audit-log', icon: FileText, color: 'text-slate-600', bg: 'bg-slate-50 border-slate-200' },
            { label: 'Rapports Complets', href: '/comprehensive-reports', icon: Download, color: 'text-violet-600', bg: 'bg-violet-50 border-violet-200' },
          ].map((link, i) => {
            const LIcon = link.icon;
            return (
              <Link key={i} href={link.href} className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border ${link.bg} hover:opacity-80 transition-opacity`}>
                <LIcon size={16} className={link.color} />
                <span className={`text-xs font-600 ${link.color}`}>{link.label}</span>
                <ArrowUpRight size={12} className={`ml-auto ${link.color} opacity-60`} />
              </Link>
            );
          })}
        </div>

      </div>
    </div>
  );
}
