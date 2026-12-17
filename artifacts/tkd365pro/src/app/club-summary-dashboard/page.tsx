'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Users, Wallet, Calendar, FileText, TrendingUp, AlertCircle, CheckCircle2, ArrowRight, Loader2, RefreshCw, Trophy, BookOpen, Dumbbell, Star } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface DashboardStats {
  totalMembers: number;
  activeMembers: number;
  inactiveMembers: number;
  pendingMembers: number;
  totalRevenue: number;
  cotisationsRevenue: number;
  pendingPayments: number;
  upcomingEvents: number;
  totalDocuments: number;
  activeDocuments: number;
  expiredDocuments: number;
  expiringDocuments: number;
}

interface UpcomingEvent {
  id: string;
  title: string;
  event_type: string;
  event_status: string;
  start_datetime: string;
  location: string | null;
  registered_count: number;
  max_participants: number;
}

interface RecentDocument {
  id: string;
  title: string;
  category: string;
  doc_status: string;
  expiry_date: string | null;
  created_at: string;
}

interface MonthlyData {
  month: string;
  revenus: number;
  cotisations: number;
}

interface MemberStatusRow {
  member_status: string | null;
}

interface ClubTransactionRow {
  amount: number | null;
  type: string | null;
  status: string | null;
  transaction_date?: string | null;
}

interface ClubDocumentRow {
  doc_status: string | null;
  expiry_date: string | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const eventTypeLabels: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  entrainement: { label: 'Entraînement', icon: Dumbbell, color: 'text-blue-600' },
  competition:  { label: 'Compétition',  icon: Trophy,   color: 'text-red-600' },
  reunion:      { label: 'Réunion',      icon: Users,    color: 'text-purple-600' },
  stage:        { label: 'Stage',        icon: Star,     color: 'text-amber-600' },
  examen_grade: { label: 'Examen Grade', icon: BookOpen, color: 'text-green-600' },
  autre:        { label: 'Autre',        icon: Calendar, color: 'text-gray-600' },
};

const docCategoryLabels: Record<string, string> = {
  contrat_membre: 'Contrat Membre', certificat_medical: 'Certificat Médical',
  reglement_interne: 'Règlement Interne', assurance: 'Assurance', autre: 'Autre',
};

const MONTHS_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubSummaryDashboardPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [stats, setStats] = useState<DashboardStats>({
    totalMembers: 0, activeMembers: 0, inactiveMembers: 0, pendingMembers: 0,
    totalRevenue: 0, cotisationsRevenue: 0, pendingPayments: 0,
    upcomingEvents: 0, totalDocuments: 0, activeDocuments: 0, expiredDocuments: 0, expiringDocuments: 0,
  });
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingEvent[]>([]);
  const [recentDocs, setRecentDocs] = useState<RecentDocument[]>([]);
  const [monthlyData, setMonthlyData] = useState<MonthlyData[]>([]);
  const [loading, setLoading] = useState(true);
  const [clubName, setClubName] = useState('');

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      // Club info
      const { data: clubData } = await supabase.from('clubs').select('id, name').limit(1).maybeSingle();
      if (clubData) setClubName(clubData.name);

      // Members
      const { data: membersData } = await supabase.from('club_members').select('member_status');
      const members = (membersData ?? []) as MemberStatusRow[];
      const totalMembers = members?.length || 0;
      const activeMembers = members?.filter(m => m.member_status === 'actif').length || 0;
      const inactiveMembers = members?.filter(m => m.member_status === 'inactif').length || 0;
      const pendingMembers = members?.filter(m => m.member_status === 'en_attente').length || 0;

      // Transactions
      const { data: transactionsData } = await supabase.from('club_transactions').select('amount, type, status');
      const transactions = (transactionsData ?? []) as ClubTransactionRow[];
      const totalRevenue = transactions?.filter(t => t.status === 'confirme' && ['cotisation', 'revenu', 'subvention'].includes(t.type ?? ''))
        .reduce((sum, t) => sum + (t.amount || 0), 0) || 0;
      const cotisationsRevenue = transactions?.filter(t => t.status === 'confirme' && t.type === 'cotisation')
        .reduce((sum, t) => sum + (t.amount || 0), 0) || 0;
      const pendingPayments = transactions?.filter(t => t.status === 'en_attente').length || 0;

      // Events
      const now = new Date().toISOString();
      const { data: eventsData } = await supabase.from('club_events')
        .select('id, title, event_type, event_status, start_datetime, location, registered_count, max_participants')
        .gte('start_datetime', now)
        .order('start_datetime', { ascending: true })
        .limit(5);
      setUpcomingEvents((eventsData || []) as UpcomingEvent[]);

      // Documents
      const { data: docs } = await supabase.from('club_documents').select('id, title, category, doc_status, expiry_date, created_at').order('created_at', { ascending: false }).limit(6);
      setRecentDocs((docs || []) as RecentDocument[]);
      const { data: allDocsData } = await supabase.from('club_documents').select('doc_status, expiry_date');
      const allDocs = (allDocsData ?? []) as ClubDocumentRow[];
      const totalDocuments = allDocs?.length || 0;
      const activeDocuments = allDocs?.filter(d => d.doc_status === 'actif').length || 0;
      const expiredDocuments = allDocs?.filter(d => d.doc_status === 'expire').length || 0;
      const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const expiringDocuments = allDocs?.filter(d => d.expiry_date && d.expiry_date <= thirtyDaysFromNow && d.expiry_date >= new Date().toISOString().split('T')[0]).length || 0;

      // Monthly data (last 6 months)
      const { data: allTransactionsData } = await supabase.from('club_transactions').select('amount, type, status, transaction_date');
      const allTransactions = (allTransactionsData ?? []) as ClubTransactionRow[];
      const monthly: MonthlyData[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const y = d.getFullYear();
        const m = d.getMonth();
        const monthTx = allTransactions?.filter(t => {
          if (!t.transaction_date) return false;
          const td = new Date(t.transaction_date);
          return td.getFullYear() === y && td.getMonth() === m && t.status === 'confirme';
        }) || [];
        monthly.push({
          month: MONTHS_FR[m],
          revenus: monthTx.filter(t => ['cotisation', 'revenu', 'subvention'].includes(t.type ?? '')).reduce((s, t) => s + (t.amount || 0), 0),
          cotisations: monthTx.filter(t => t.type === 'cotisation').reduce((s, t) => s + (t.amount || 0), 0),
        });
      }
      setMonthlyData(monthly);

      setStats({ totalMembers, activeMembers, inactiveMembers, pendingMembers, totalRevenue, cotisationsRevenue, pendingPayments, upcomingEvents: eventsData?.length || 0, totalDocuments, activeDocuments, expiredDocuments, expiringDocuments });
    } catch {
      toastError('Erreur lors du chargement du tableau de bord');
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const formatCurrency = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);
  const formatDate = (d: string) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const formatTime = (d: string) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Tableau de Bord Club</h1>
            <p className="text-sm text-gray-500 mt-0.5">{clubName || 'Vue synthèse pour le responsable'}</p>
          </div>
          <button onClick={fetchAll} disabled={loading} className="flex items-center gap-2 px-3 py-2 border border-gray-200 bg-white rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          </div>
        ) : (
          <>
            {/* KPI Row 1 — Members */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
              <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center">
                    <Users className="w-5 h-5 text-blue-600" />
                  </div>
                  <span className="text-xs font-medium text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                    {stats.totalMembers > 0 ? Math.round((stats.activeMembers / stats.totalMembers) * 100) : 0}% actifs
                  </span>
                </div>
                <p className="text-3xl font-bold text-gray-900">{stats.activeMembers}</p>
                <p className="text-sm text-gray-500 mt-0.5">Membres actifs</p>
                <p className="text-xs text-gray-400 mt-1">{stats.totalMembers} total · {stats.pendingMembers} en attente</p>
              </div>

              <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 bg-green-50 rounded-lg flex items-center justify-center">
                    <Wallet className="w-5 h-5 text-green-600" />
                  </div>
                  {stats.pendingPayments > 0 && (
                    <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">
                      {stats.pendingPayments} en attente
                    </span>
                  )}
                </div>
                <p className="text-3xl font-bold text-gray-900">{formatCurrency(stats.cotisationsRevenue)}</p>
                <p className="text-sm text-gray-500 mt-0.5">Cotisations encaissées</p>
                <p className="text-xs text-gray-400 mt-1">Total revenus: {formatCurrency(stats.totalRevenue)}</p>
              </div>

              <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 bg-purple-50 rounded-lg flex items-center justify-center">
                    <Calendar className="w-5 h-5 text-purple-600" />
                  </div>
                </div>
                <p className="text-3xl font-bold text-gray-900">{stats.upcomingEvents}</p>
                <p className="text-sm text-gray-500 mt-0.5">Prochains événements</p>
                <Link href="/club-agenda" className="text-xs text-blue-600 hover:underline mt-1 inline-flex items-center gap-0.5">
                  Voir l'agenda <ArrowRight className="w-3 h-3" />
                </Link>
              </div>

              <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center">
                    <FileText className="w-5 h-5 text-amber-600" />
                  </div>
                  {(stats.expiredDocuments > 0 || stats.expiringDocuments > 0) && (
                    <span className="text-xs font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
                      {stats.expiredDocuments + stats.expiringDocuments} alertes
                    </span>
                  )}
                </div>
                <p className="text-3xl font-bold text-gray-900">{stats.activeDocuments}</p>
                <p className="text-sm text-gray-500 mt-0.5">Documents actifs</p>
                <p className="text-xs text-gray-400 mt-1">{stats.expiredDocuments} expirés · {stats.expiringDocuments} expirent bientôt</p>
              </div>
            </div>

            {/* Alerts */}
            {(stats.expiredDocuments > 0 || stats.expiringDocuments > 0 || stats.pendingMembers > 0) && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-amber-800">Points d'attention</p>
                  <ul className="mt-1 space-y-0.5">
                    {stats.expiredDocuments > 0 && <li className="text-sm text-amber-700">• {stats.expiredDocuments} document(s) expiré(s) à renouveler</li>}
                    {stats.expiringDocuments > 0 && <li className="text-sm text-amber-700">• {stats.expiringDocuments} document(s) expirant dans les 30 jours</li>}
                    {stats.pendingMembers > 0 && <li className="text-sm text-amber-700">• {stats.pendingMembers} demande(s) d'adhésion en attente</li>}
                  </ul>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Chart */}
              <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-gray-900">Revenus — 6 derniers mois</h2>
                  <TrendingUp className="w-4 h-4 text-gray-400" />
                </div>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#9ca3af' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} />
                    <Tooltip formatter={(v: number) => formatCurrency(v)} />
                    <Bar dataKey="revenus" name="Revenus" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="cotisations" name="Cotisations" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
                <div className="flex items-center gap-4 mt-3 justify-center">
                  <span className="flex items-center gap-1.5 text-xs text-gray-500"><span className="w-3 h-3 rounded-sm bg-blue-500 inline-block" />Revenus totaux</span>
                  <span className="flex items-center gap-1.5 text-xs text-gray-500"><span className="w-3 h-3 rounded-sm bg-green-500 inline-block" />Cotisations</span>
                </div>
              </div>

              {/* Member breakdown */}
              <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-gray-900">Répartition Membres</h2>
                  <Link href="/club-dashboard" className="text-xs text-blue-600 hover:underline flex items-center gap-0.5">
                    Détails <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                <div className="space-y-3">
                  {[
                    { label: 'Actifs', value: stats.activeMembers, total: stats.totalMembers, color: 'bg-green-500' },
                    { label: 'Inactifs', value: stats.inactiveMembers, total: stats.totalMembers, color: 'bg-gray-300' },
                    { label: 'En attente', value: stats.pendingMembers, total: stats.totalMembers, color: 'bg-amber-400' },
                  ].map(item => (
                    <div key={item.label}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm text-gray-600">{item.label}</span>
                        <span className="text-sm font-semibold text-gray-900">{item.value}</span>
                      </div>
                      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div className={`h-full ${item.color} rounded-full transition-all`}
                          style={{ width: item.total > 0 ? `${(item.value / item.total) * 100}%` : '0%' }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <p className="text-xs text-gray-500">Total membres inscrits</p>
                  <p className="text-2xl font-bold text-gray-900 mt-0.5">{stats.totalMembers}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
              {/* Upcoming events */}
              <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-gray-900">Prochains Événements</h2>
                  <Link href="/club-agenda" className="text-xs text-blue-600 hover:underline flex items-center gap-0.5">
                    Voir tout <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                {upcomingEvents.length === 0 ? (
                  <div className="text-center py-8">
                    <Calendar className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="text-sm text-gray-400">Aucun événement à venir</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {upcomingEvents.map(ev => {
                      const cfg = eventTypeLabels[ev.event_type] || eventTypeLabels.autre;
                      const Icon = cfg.icon;
                      return (
                        <div key={ev.id} className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg">
                          <div className="w-8 h-8 bg-white rounded-lg border border-gray-200 flex items-center justify-center flex-shrink-0">
                            <Icon className={`w-4 h-4 ${cfg.color}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-900 truncate">{ev.title}</p>
                            <p className="text-xs text-gray-500 mt-0.5">{formatDate(ev.start_datetime)} · {formatTime(ev.start_datetime)}</p>
                            {ev.max_participants > 0 && (
                              <p className="text-xs text-gray-400 mt-0.5">{ev.registered_count}/{ev.max_participants} participants</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recent documents */}
              <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-gray-900">Documents Récents</h2>
                  <Link href="/club-documents" className="text-xs text-blue-600 hover:underline flex items-center gap-0.5">
                    Voir tout <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                {recentDocs.length === 0 ? (
                  <div className="text-center py-8">
                    <FileText className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="text-sm text-gray-400">Aucun document</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {recentDocs.map(doc => {
                      const isExpired = doc.doc_status === 'expire';
                      const isExpiring = doc.expiry_date && new Date(doc.expiry_date).getTime() - Date.now() < 30 * 24 * 60 * 60 * 1000 && new Date(doc.expiry_date).getTime() > Date.now();
                      return (
                        <div key={doc.id} className="flex items-center gap-3 p-2.5 hover:bg-gray-50 rounded-lg transition-colors">
                          <FileText className={`w-4 h-4 flex-shrink-0 ${isExpired ? 'text-red-400' : 'text-gray-400'}`} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-gray-800 truncate">{doc.title}</p>
                            <p className="text-xs text-gray-400">{docCategoryLabels[doc.category] || doc.category}</p>
                          </div>
                          {isExpired ? (
                            <span className="text-xs font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded-full flex-shrink-0">Expiré</span>
                          ) : isExpiring ? (
                            <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full flex-shrink-0">Bientôt</span>
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-green-500 flex-shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Quick links */}
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { href: '/club-agenda', label: 'Agenda', icon: Calendar, color: 'text-purple-600', bg: 'bg-purple-50' },
                { href: '/club-documents', label: 'Documents', icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50' },
                { href: '/club-dashboard', label: 'Membres', icon: Users, color: 'text-green-600', bg: 'bg-green-50' },
                { href: '/club-finance', label: 'Comptabilité du club', icon: Wallet, color: 'text-amber-600', bg: 'bg-amber-50' },
              ].map(link => {
                const Icon = link.icon;
                return (
                  <Link key={link.href} href={link.href} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-3 hover:shadow-md transition-shadow group">
                    <div className={`w-9 h-9 ${link.bg} rounded-lg flex items-center justify-center`}>
                      <Icon className={`w-5 h-5 ${link.color}`} />
                    </div>
                    <span className="text-sm font-medium text-gray-700 group-hover:text-gray-900">{link.label}</span>
                    <ArrowRight className="w-4 h-4 text-gray-300 ml-auto group-hover:text-gray-500 transition-colors" />
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
