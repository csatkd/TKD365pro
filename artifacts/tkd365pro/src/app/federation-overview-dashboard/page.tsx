'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { AreaChart, Area, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,  } from 'recharts';
import { Users, Trophy, CreditCard, AlertTriangle, Clock, RefreshCw, Bell, ChevronRight, Activity, Target, Shield, ArrowUpRight, ArrowDownRight, Minus, Eye,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import Link from '@/lib/next-compat/link';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface KPICard {
  label: string;
  value: string;
  sub: string;
  trend: 'up' | 'down' | 'neutral';
  delta: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
}

interface PendingAlert {
  id: string;
  type: 'payment' | 'registration' | 'approval' | 'capacity';
  title: string;
  description: string;
  count: number;
  urgency: 'high' | 'medium' | 'low';
  href: string;
  created_at: string;
}

interface RegistrationTrend {
  mois: string;
  inscriptions: number;
  validees: number;
  annulees: number;
}

interface PaymentRate {
  mois: string;
  total: number;
  completes: number;
  en_attente: number;
  taux: number;
}

interface CapacityData {
  competition: string;
  type: string;
  capacity: number;
  registered: number;
  utilization: number;
  status: 'critical' | 'high' | 'medium' | 'low';
}

// ─── Static fallback data (empty — data comes from Supabase) ─────────────────

const fallbackRegistrationTrends: RegistrationTrend[] = [];

const fallbackPaymentRates: PaymentRate[] = [];

const fallbackCapacity: CapacityData[] = [];

const fallbackAlerts: PendingAlert[] = [];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const urgencyConfig = {
  high: { bg: 'bg-red-50', border: 'border-red-200', badge: 'bg-red-100 text-red-700', dot: 'bg-red-500', label: 'Urgent' },
  medium: { bg: 'bg-amber-50', border: 'border-amber-200', badge: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500', label: 'Moyen' },
  low: { bg: 'bg-blue-50', border: 'border-blue-200', badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-400', label: 'Faible' },
};

const typeIcon: Record<PendingAlert['type'], React.ElementType> = {
  payment: CreditCard,
  registration: Users,
  approval: Shield,
  capacity: Target,
};

const capacityColor = (status: CapacityData['status']) => {
  if (status === 'critical') return '#ef4444';
  if (status === 'high') return '#f97316';
  if (status === 'medium') return '#f59e0b';
  return '#22c55e';
};

const capacityBg = (status: CapacityData['status']) => {
  if (status === 'critical') return 'bg-red-100 text-red-700';
  if (status === 'high') return 'bg-orange-100 text-orange-700';
  if (status === 'medium') return 'bg-amber-100 text-amber-700';
  return 'bg-green-100 text-green-700';
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function KPITile({ card }: { card: KPICard }) {
  const TrendIcon = card.trend === 'up' ? ArrowUpRight : card.trend === 'down' ? ArrowDownRight : Minus;
  const trendColor = card.trend === 'up' ? 'text-emerald-600' : card.trend === 'down' ? 'text-red-500' : 'text-slate-400';
  return (
    <div className={`relative rounded-2xl border ${card.border} bg-gradient-to-br ${card.bg} p-4 sm:p-5 overflow-hidden`}>
      <div className="flex items-start justify-between mb-3">
        <div className="p-2 sm:p-2.5 rounded-xl" style={{ backgroundColor: card.color + '18' }}>
          <card.icon size={18} style={{ color: card.color }} />
        </div>
        {card.delta && (
          <span className={`flex items-center gap-0.5 text-xs font-semibold ${trendColor}`}>
            <TrendIcon size={13} />
            {card.delta}
          </span>
        )}
      </div>
      <div className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight">{card.value}</div>
      <div className="text-xs sm:text-sm font-medium text-slate-600 mt-0.5">{card.label}</div>
      <div className="text-xs text-slate-400 mt-0.5 hidden sm:block">{card.sub}</div>
    </div>
  );
}

function AlertCard({ alert }: { alert: PendingAlert }) {
  const cfg = urgencyConfig[alert.urgency];
  const Icon = typeIcon[alert.type];
  return (
    <Link href={alert.href} className={`flex items-start gap-3 p-3 sm:p-4 rounded-xl border ${cfg.bg} ${cfg.border} hover:shadow-sm active:scale-[0.99] transition-all group`}>
      <div className={`mt-0.5 p-2 rounded-lg ${cfg.badge.replace('text-', 'text-').split(' ')[0]} bg-white/70 flex-shrink-0`}>
        <Icon size={16} className={cfg.badge.split(' ')[1]} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5 flex-wrap">
          <span className="text-sm font-semibold text-slate-800 truncate">{alert.title}</span>
          <span className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${cfg.badge}`}>{cfg.label}</span>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">{alert.description}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <span className="text-lg font-bold text-slate-700">{alert.count}</span>
        <ChevronRight size={14} className="text-slate-400 group-hover:translate-x-0.5 transition-transform" />
      </div>
    </Link>
  );
}

// ─── Collapsible Section ──────────────────────────────────────────────────────
function CollapsibleSection({ title, subtitle, defaultOpen = true, children }: { title: string; subtitle?: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 sm:px-6 py-4 text-left hover:bg-slate-50 transition-colors"
      >
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-800">{title}</h2>
          {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <ChevronRight size={16} className={`text-slate-400 transition-transform flex-shrink-0 ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && <div className="border-t border-slate-100">{children}</div>}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationOverviewDashboard() {
  useStaffGuard();
  const { user } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const showToast = (message: string, type: 'success' | 'error' | 'warning') => addToast(type, message);

  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  // Data state
  const [registrationTrends, setRegistrationTrends] = useState<RegistrationTrend[]>(fallbackRegistrationTrends);
  const [paymentRates, setPaymentRates] = useState<PaymentRate[]>(fallbackPaymentRates);
  const [capacityData, setCapacityData] = useState<CapacityData[]>(fallbackCapacity);
  const [alerts, setAlerts] = useState<PendingAlert[]>(fallbackAlerts);
  const [kpis, setKpis] = useState<{
    totalRegistrations: number;
    pendingApprovals: number;
    /** null when there is no payment to compute a rate from */
    paymentCompletionRate: number | null;
    /** null when no active competition has a configured capacity */
    avgCapacityUtilization: number | null;
    activeCompetitions: number;
    pendingPayments: number;
  }>({
    totalRegistrations: 0,
    pendingApprovals: 0,
    paymentCompletionRate: null,
    avgCapacityUtilization: null,
    activeCompetitions: 0,
    pendingPayments: 0,
  });
  const [loadError, setLoadError] = useState<string | null>(null);

  const supabase = createClient();

  const fetchDashboardData = useCallback(async () => {
    const failures: string[] = [];
    try {
      // Fetch competitions with capacity data
      const { data: competitions, error: compError } = await supabase
        .from('competitions')
        .select('id, name, comp_type, status, capacity, athlete_limit, participants_count, published')
        .in('status', ['à venir', 'en cours'])
        .order('created_at', { ascending: false })
        .limit(10);
      if (compError) failures.push('compétitions');

      const comps = competitions ?? [];
      // Only competitions with a configured capacity can report a utilisation rate.
      const mapped: CapacityData[] = comps
        .filter((c) => (c.athlete_limit || c.capacity || 0) > 0)
        .map((c) => {
          const cap = (c.athlete_limit || c.capacity) as number;
          const reg = c.participants_count || 0;
          const util = Math.round((reg / cap) * 1000) / 10;
          const status: CapacityData['status'] =
            util >= 90 ? 'critical' : util >= 75 ? 'high' : util >= 50 ? 'medium' : 'low';
          return {
            competition: c.name,
            type: c.comp_type || '—',
            capacity: cap,
            registered: reg,
            utilization: util,
            status,
          };
        });
      setCapacityData(mapped);
      const avgUtil = mapped.length > 0 ? mapped.reduce((s, d) => s + d.utilization, 0) / mapped.length : null;
      const activeCount = comps.filter((c) => c.status === 'en cours').length;

      // Fetch pending payment verifications
      const { count: pendingPayCount, error: payCountError } = await supabase
        .from('payment_verifications')
        .select('id', { count: 'exact', head: true })
        .eq('verification_status', 'pending');
      if (payCountError) failures.push('paiements en attente');

      // Fetch pending registrations
      const { count: pendingRegCount, error: regCountError } = await supabase
        .from('athlete_competition_entries')
        .select('id', { count: 'exact', head: true })
        .eq('admin_approval_status', 'pending');
      if (regCountError) failures.push('inscriptions en attente');

      const pendingPay = pendingPayCount ?? 0;
      const pendingReg = pendingRegCount ?? 0;

      // Alerts are derived from the real pending counts only.
      const nextAlerts: PendingAlert[] = [];
      const nowIso = new Date().toISOString();
      if (pendingPay > 0) {
        nextAlerts.push({
          id: 'pending-payments',
          type: 'payment',
          title: 'Paiements à vérifier',
          description: `${pendingPay} paiement${pendingPay > 1 ? 's' : ''} en attente de vérification manuelle`,
          count: pendingPay,
          urgency: pendingPay >= 20 ? 'high' : 'medium',
          href: '/federation-payment-admin',
          created_at: nowIso,
        });
      }
      if (pendingReg > 0) {
        nextAlerts.push({
          id: 'pending-registrations',
          type: 'registration',
          title: 'Inscriptions en attente',
          description: `${pendingReg} dossier${pendingReg > 1 ? 's' : ''} d'inscription en attente de validation fédérale`,
          count: pendingReg,
          urgency: pendingReg >= 20 ? 'high' : 'medium',
          href: '/federation-competition-registrations',
          created_at: nowIso,
        });
      }
      const nearFull = mapped.filter((c) => c.status === 'critical');
      if (nearFull.length > 0) {
        nextAlerts.push({
          id: 'capacity-critical',
          type: 'capacity',
          title: 'Capacité presque atteinte',
          description: nearFull.map((c) => c.competition).join(', '),
          count: nearFull.length,
          urgency: 'low',
          href: '/federation-competitions',
          created_at: nowIso,
        });
      }
      setAlerts(nextAlerts);

      // Monthly trends over the last 6 months (including the current one)
      const months: { key: string; label: string }[] = [];
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({
          key: `${d.getFullYear()}-${d.getMonth()}`,
          label: d.toLocaleDateString('fr-FR', { month: 'short' }),
        });
      }
      const since = new Date(now.getFullYear(), now.getMonth() - 5, 1).toISOString();
      const monthKey = (iso: string) => {
        const d = new Date(iso);
        return `${d.getFullYear()}-${d.getMonth()}`;
      };
      const currentKey = months[months.length - 1].key;

      const { data: entries, error: entriesError } = await supabase
        .from('athlete_competition_entries')
        .select('id, created_at, admin_approval_status')
        .gte('created_at', since);
      if (entriesError) failures.push('tendances des inscriptions');

      const regBuckets = new Map(months.map((m) => [m.key, { inscriptions: 0, validees: 0, annulees: 0 }]));
      for (const e of entries ?? []) {
        if (!e.created_at) continue;
        const b = regBuckets.get(monthKey(e.created_at));
        if (!b) continue;
        b.inscriptions += 1;
        if (e.admin_approval_status === 'approved') b.validees += 1;
        if (e.admin_approval_status === 'rejected' || e.admin_approval_status === 'cancelled') b.annulees += 1;
      }
      const trends: RegistrationTrend[] = months.map((m) => ({ mois: m.label, ...regBuckets.get(m.key)! }));
      setRegistrationTrends((entries ?? []).length > 0 ? trends : []);

      const { data: payments, error: paymentsError } = await supabase
        .from('payment_verifications')
        .select('id, created_at, verification_status')
        .gte('created_at', since);
      if (paymentsError) failures.push('taux de paiement');

      const payBuckets = new Map(months.map((m) => [m.key, { total: 0, completes: 0, en_attente: 0 }]));
      for (const p of payments ?? []) {
        if (!p.created_at) continue;
        const b = payBuckets.get(monthKey(p.created_at));
        if (!b) continue;
        b.total += 1;
        if (p.verification_status === 'verified' || p.verification_status === 'override') b.completes += 1;
        if (p.verification_status === 'pending') b.en_attente += 1;
      }
      const rates: PaymentRate[] = months
        .map((m) => {
          const b = payBuckets.get(m.key)!;
          return { mois: m.label, ...b, taux: b.total > 0 ? Math.round((b.completes / b.total) * 1000) / 10 : 0 };
        });
      setPaymentRates((payments ?? []).length > 0 ? rates : []);

      const payTotals = (payments ?? []).length;
      const payDone = rates.reduce((s, r) => s + r.completes, 0);

      setKpis({
        totalRegistrations: regBuckets.get(currentKey)!.inscriptions,
        pendingApprovals: pendingReg,
        pendingPayments: pendingPay,
        paymentCompletionRate: payTotals > 0 ? Math.round((payDone / payTotals) * 1000) / 10 : null,
        avgCapacityUtilization: avgUtil === null ? null : Math.round(avgUtil * 10) / 10,
        activeCompetitions: activeCount,
      });
      setLoadError(failures.length > 0 ? `Certaines données n'ont pas pu être chargées : ${failures.join(', ')}.` : null);
    } catch {
      setLoadError('Impossible de charger les données du tableau de bord.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLastRefresh(new Date());
    }
  }, [supabase]);

  useEffect(() => {
    fetchDashboardData();
    // Auto-refresh every 2 minutes
    const interval = setInterval(fetchDashboardData, 120000);
    return () => clearInterval(interval);
  }, [fetchDashboardData]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
    showToast('Données actualisées', 'success');
  };

  const kpiCards: KPICard[] = [
    {
      label: 'Inscriptions ce mois',
      value: kpis.totalRegistrations.toLocaleString('fr-FR'),
      sub: 'toutes compétitions',
      trend: 'neutral',
      delta: '',
      icon: Users,
      color: '#3b82f6',
      bg: 'from-blue-500/8 to-blue-600/4',
      border: 'border-blue-200/60',
    },
    {
      label: 'Taux de paiement',
      value: kpis.paymentCompletionRate === null ? '—' : `${kpis.paymentCompletionRate}%`,
      sub: kpis.paymentCompletionRate === null ? 'aucun paiement sur 6 mois' : 'paiements vérifiés (6 mois)',
      trend: 'neutral',
      delta: '',
      icon: CreditCard,
      color: '#10b981',
      bg: 'from-emerald-500/8 to-emerald-600/4',
      border: 'border-emerald-200/60',
    },
    {
      label: 'Utilisation capacité',
      value: kpis.avgCapacityUtilization === null ? '—' : `${kpis.avgCapacityUtilization}%`,
      sub: kpis.avgCapacityUtilization === null ? 'aucune capacité définie' : 'moy. compétitions à venir / en cours',
      trend: 'neutral',
      delta: '',
      icon: Target,
      color: '#f59e0b',
      bg: 'from-amber-500/8 to-amber-600/4',
      border: 'border-amber-200/60',
    },
    {
      label: 'Approbations en attente',
      value: (kpis.pendingApprovals + kpis.pendingPayments).toString(),
      sub: 'inscriptions + paiements',
      trend: 'neutral',
      delta: '',
      icon: Clock,
      color: '#ef4444',
      bg: 'from-red-500/8 to-red-600/4',
      border: 'border-red-200/60',
    },
    {
      label: 'Compétitions actives',
      value: kpis.activeCompetitions.toString(),
      sub: 'en cours actuellement',
      trend: 'neutral',
      delta: '',
      icon: Trophy,
      color: '#8b5cf6',
      bg: 'from-violet-500/8 to-violet-600/4',
      border: 'border-violet-200/60',
    },
    {
      label: 'Paiements à vérifier',
      value: kpis.pendingPayments.toString(),
      sub: 'cash / mobile money',
      trend: 'neutral',
      delta: '',
      icon: AlertTriangle,
      color: '#f97316',
      bg: 'from-orange-500/8 to-orange-600/4',
      border: 'border-orange-200/60',
    },
  ];

  const highAlerts = alerts.filter((a) => a.urgency === 'high');
  const otherAlerts = alerts.filter((a) => a.urgency !== 'high');

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-1.5 bg-red-100 rounded-lg">
                <Shield size={16} className="text-red-600" />
              </div>
              <span className="text-xs font-semibold text-red-600 uppercase tracking-wider">Fédération — Accès Restreint</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Tableau de Bord Fédéral</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Vue d'ensemble opérationnelle en temps réel</p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400">
              <Activity size={12} className={refreshing ? 'animate-pulse text-emerald-500' : 'text-slate-400'} />
              <span>Actualisé à {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 active:scale-95 transition-all disabled:opacity-50 min-h-[44px] sm:min-h-0"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mb-6 sm:mb-8">
          {kpiCards.map((card) => (
            <KPITile key={card.label} card={card} />
          ))}
        </div>

        {/* Main content grid */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6 mb-4 sm:mb-6">
          {/* Registration Trends — 2 cols */}
          <CollapsibleSection
            title="Tendances des Inscriptions"
            subtitle="Inscriptions, validées et annulées par mois"
            defaultOpen={true}
          >
            <div className="p-4 sm:p-6">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-slate-500 mb-4">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />Inscriptions</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />Validées</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-400 inline-block" />Annulées</span>
              </div>
              {registrationTrends.length === 0 ? (
                <div className="flex items-center justify-center h-[220px] text-xs text-slate-400 text-center px-4">Aucune inscription sur les 6 derniers mois</div>
              ) : (
              <div className="overflow-x-auto -mx-4 sm:mx-0">
                <div className="min-w-[320px] px-4 sm:px-0">
                  <ResponsiveContainer width="100%" height={220}>
                    <AreaChart data={registrationTrends} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gradBlue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="gradGreen" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.15} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="mois" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                        formatter={(v: number, name: string) => [v, name === 'inscriptions' ? 'Inscriptions' : name === 'validees' ? 'Validées' : 'Annulées']}
                      />
                      <Area type="monotone" dataKey="inscriptions" stroke="#3b82f6" strokeWidth={2} fill="url(#gradBlue)" dot={false} />
                      <Area type="monotone" dataKey="validees" stroke="#10b981" strokeWidth={2} fill="url(#gradGreen)" dot={false} />
                      <Line type="monotone" dataKey="annulees" stroke="#f87171" strokeWidth={1.5} dot={false} strokeDasharray="4 3" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
              )}
            </div>
          </CollapsibleSection>

          {/* Payment Completion Rate — 1 col */}
          <CollapsibleSection
            title="Taux de Paiement"
            subtitle="Complétés vs en attente par mois"
            defaultOpen={true}
          >
            <div className="p-4 sm:p-6">
              {paymentRates.length === 0 ? (
                <div className="flex items-center justify-center h-[220px] text-xs text-slate-400 text-center px-4">Aucun paiement enregistré sur les 6 derniers mois</div>
              ) : (
              <>
              <div className="overflow-x-auto -mx-4 sm:mx-0">
                <div className="min-w-[280px] px-4 sm:px-0">
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={paymentRates} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                      <XAxis dataKey="mois" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                        formatter={(v: number, name: string) => [v, name === 'completes' ? 'Complétés' : 'En attente']}
                      />
                      <Bar dataKey="completes" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="en_attente" stackId="a" fill="#fde68a" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">Taux global (6 mois)</span>
                  <span className="text-sm font-bold text-emerald-600">
                    {kpis.paymentCompletionRate === null ? '—' : `${kpis.paymentCompletionRate.toFixed(1)}%`}
                  </span>
                </div>
                <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${kpis.paymentCompletionRate ?? 0}%` }}
                  />
                </div>
              </div>
              </>
              )}
            </div>
          </CollapsibleSection>
        </div>

        {/* Bottom grid */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
          {/* Capacity Utilization — 2 cols */}
          <div className="xl:col-span-2">
            <CollapsibleSection
              title="Utilisation des Capacités"
              subtitle="Taux de remplissage par compétition active"
              defaultOpen={true}
            >
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-end mb-4">
                  <Link href="/federation-competitions" className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 min-h-[36px] px-2">
                    Gérer <ChevronRight size={12} />
                  </Link>
                </div>
                {capacityData.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">Aucune compétition à venir ou en cours avec une capacité définie</p>
                ) : (
                <>
                <div className="space-y-3">
                  {capacityData.map((c) => (
                    <div key={c.competition} className="flex items-center gap-3 sm:gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1 gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-medium text-slate-700 truncate">{c.competition}</span>
                            <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 hidden sm:inline">{c.type}</span>
                          </div>
                          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-1">
                            <span className="text-xs text-slate-400 hidden sm:inline">{c.registered}/{c.capacity}</span>
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${capacityBg(c.status)}`}>
                              {c.utilization}%
                            </span>
                          </div>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(c.utilization, 100)}%`, backgroundColor: capacityColor(c.status) }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Capacity chart */}
                <div className="mt-6 pt-4 border-t border-slate-100">
                  <div className="overflow-x-auto -mx-4 sm:mx-0">
                    <div className="min-w-[280px] px-4 sm:px-0">
                      <ResponsiveContainer width="100%" height={120}>
                        <BarChart data={capacityData} margin={{ top: 0, right: 4, left: -24, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                          <XAxis dataKey="type" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '11px' }}
                            formatter={(v: number) => [`${v}%`, 'Utilisation']}
                          />
                          <Bar dataKey="utilization" radius={[4, 4, 0, 0]}>
                            {capacityData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={capacityColor(entry.status)} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
                </>
                )}
              </div>
            </CollapsibleSection>
          </div>

          {/* Alerts Panel — 1 col */}
          <CollapsibleSection
            title="Alertes en Attente"
            subtitle={`${alerts.length} alertes actives`}
            defaultOpen={true}
          >
            <div className="p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Bell size={16} className="text-slate-700" />
                    {highAlerts.length > 0 && (
                      <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 rounded-full flex items-center justify-center text-[8px] font-bold text-white">
                        {highAlerts.length}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-xs font-medium text-slate-400">{alerts.length} alertes</span>
              </div>

              {/* High urgency */}
              {highAlerts.length > 0 && (
                <div className="mb-3">
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                    <span className="text-[10px] font-bold text-red-600 uppercase tracking-wider">Action requise</span>
                  </div>
                  <div className="space-y-2">
                    {highAlerts.map((a) => <AlertCard key={a.id} alert={a} />)}
                  </div>
                </div>
              )}

              {/* Other alerts */}
              {otherAlerts.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 mb-2 mt-4">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block" />
                    <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">À surveiller</span>
                  </div>
                  <div className="space-y-2">
                    {otherAlerts.map((a) => <AlertCard key={a.id} alert={a} />)}
                  </div>
                </div>
              )}

              {alerts.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-400">Aucune alerte en attente</p>
              )}

              {/* Quick actions */}
              <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 gap-2">
                <Link href="/federation-payment-admin" className="flex items-center justify-center gap-1.5 py-3 sm:py-2 px-3 bg-slate-50 hover:bg-slate-100 active:scale-95 rounded-xl text-xs font-medium text-slate-700 transition-all min-h-[44px] sm:min-h-0">
                  <CreditCard size={12} />
                  Paiements
                </Link>
                <Link href="/federation-competition-registrations" className="flex items-center justify-center gap-1.5 py-3 sm:py-2 px-3 bg-slate-50 hover:bg-slate-100 active:scale-95 rounded-xl text-xs font-medium text-slate-700 transition-all min-h-[44px] sm:min-h-0">
                  <Users size={12} />
                  Inscriptions
                </Link>
                <Link href="/federation-competitions" className="flex items-center justify-center gap-1.5 py-3 sm:py-2 px-3 bg-slate-50 hover:bg-slate-100 active:scale-95 rounded-xl text-xs font-medium text-slate-700 transition-all min-h-[44px] sm:min-h-0">
                  <Trophy size={12} />
                  Compétitions
                </Link>
                <Link href="/federation-dossier-review" className="flex items-center justify-center gap-1.5 py-3 sm:py-2 px-3 bg-slate-50 hover:bg-slate-100 active:scale-95 rounded-xl text-xs font-medium text-slate-700 transition-all min-h-[44px] sm:min-h-0">
                  <Eye size={12} />
                  Dossiers
                </Link>
              </div>
            </div>
          </CollapsibleSection>
        </div>
      </div>
    </div>
  );
}
