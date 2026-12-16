'use client';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { DollarSign, Building2, Users, CheckCircle2, Clock, XCircle, AlertTriangle, Download, Search, ChevronDown, ChevronUp, BarChart3, FileText, X, RefreshCw, TrendingUp, TrendingDown, Minus, Eye, Receipt, Wallet, Shield } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type InvoiceStatus = 'en_attente' | 'payé' | 'exonéré' | 'annulé';
type FeeType = 'inscription_evenement' | 'licence' | 'affiliation_club' | 'autre';

interface Invoice {
  id: string;
  label: string;
  fee_type: FeeType;
  amount_due: number;
  amount_paid: number;
  payment_status: InvoiceStatus;
  due_date: string | null;
  paid_date: string | null;
  payment_method: string | null;
  receipt_number: string | null;
  notes: string | null;
  created_at: string;
  event_title?: string | null;
  athlete_full_name?: string | null;
  club_name?: string | null;
}

interface ClubSummary {
  club_id: string;
  club_name: string;
  total_athletes: number;
  total_due: number;
  total_paid: number;
  outstanding: number;
  paid_count: number;
  pending_count: number;
  cancelled_count: number;
}

interface AthletePaymentRow {
  athlete_id: string;
  athlete_name: string;
  club_name: string | null;
  total_due: number;
  total_paid: number;
  outstanding: number;
  invoice_count: number;
  last_payment: string | null;
  status: 'soldé' | 'partiel' | 'impayé';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR').format(Math.round(n)) + ' FCFA';
}

function fmtDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function escapeCSV(v: unknown) {
  const s = v == null ? '' : String(v);
  return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCSV(filename: string, headers: string[], rows: Record<string, unknown>[]) {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + head + '\n' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ─── Status Config ────────────────────────────────────────────────────────────

const STATUS_CFG: Record<InvoiceStatus, { label: string; bg: string; text: string; border: string; icon: React.ReactNode }> = {
  en_attente: { label: 'En attente',  bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200', icon: <Clock className="w-3.5 h-3.5" /> },
  payé:       { label: 'Payé',        bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  exonéré:    { label: 'Exonéré',     bg: 'bg-sky-50',     text: 'text-sky-700',     border: 'border-sky-200', icon: <Minus className="w-3.5 h-3.5" /> },
  annulé:     { label: 'Annulé',      bg: 'bg-slate-100',  text: 'text-slate-500',   border: 'border-slate-200', icon: <XCircle className="w-3.5 h-3.5" /> },
};

const FEE_TYPE_LABELS: Record<FeeType, string> = {
  inscription_evenement: 'Inscription événement',
  licence: 'Licence',
  affiliation_club: 'Affiliation club',
  autre: 'Autre',
};

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KPICard({ icon, label, value, sub, accent, trend }: {
  icon: React.ReactNode; label: string; value: string; sub?: string; accent: string; trend?: { dir: 'up' | 'down' | 'flat'; label: string };
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${accent}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500 font-medium mb-0.5">{label}</p>
        <p className="text-xl font-bold text-slate-800 leading-tight">{value}</p>
        {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
        {trend && (
          <div className={`flex items-center gap-1 mt-1 text-xs font-medium ${trend.dir === 'up' ? 'text-emerald-600' : trend.dir === 'down' ? 'text-red-500' : 'text-slate-400'}`}>
            {trend.dir === 'up' ? <TrendingUp className="w-3 h-3" /> : trend.dir === 'down' ? <TrendingDown className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
            {trend.label}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: InvoiceStatus }) {
  const cfg = STATUS_CFG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type TabKey = 'invoices' | 'athletes' | 'clubs' | 'history';

export default function FederationPaymentOverviewPage() {
  const { profile, role } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('invoices');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | 'all'>('all');
  const [feeTypeFilter, setFeeTypeFilter] = useState<FeeType | 'all'>('all');
  const [sortField, setSortField] = useState<'created_at' | 'amount_due' | 'due_date'>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedInvoice, setExpandedInvoice] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchInvoices = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from('participation_fees')
      .select(`
        id, label, fee_type, amount_due, amount_paid, payment_status,
        due_date, paid_date, payment_method, receipt_number, notes, created_at,
        tkd_events!participation_fees_event_id_fkey ( title ),
        athletes!participation_fees_athlete_id_fkey ( full_name:name),
        clubs!participation_fees_club_id_fkey ( name )`)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setInvoices(
        data.map((r: any) => ({
          ...r,
          event_title: r.tkd_events?.title ?? null,
          athlete_full_name: r.athletes?.full_name ?? null,
          club_name: r.clubs?.name ?? null,
        }))
      );
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => { fetchInvoices(); }, [fetchInvoices]);

  // ── Derived data ───────────────────────────────────────────────────────────

  const filtered = useMemo(() => {
    let list = [...invoices];
    if (statusFilter !== 'all') list = list.filter(i => i.payment_status === statusFilter);
    if (feeTypeFilter !== 'all') list = list.filter(i => i.fee_type === feeTypeFilter);
    if (dateFrom) list = list.filter(i => i.created_at >= dateFrom);
    if (dateTo) list = list.filter(i => i.created_at <= dateTo + 'T23:59:59');
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(i =>
        i.label.toLowerCase().includes(q) ||
        (i.athlete_full_name ?? '').toLowerCase().includes(q) ||
        (i.club_name ?? '').toLowerCase().includes(q) ||
        (i.event_title ?? '').toLowerCase().includes(q) ||
        (i.receipt_number ?? '').toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      const va = a[sortField] ?? '';
      const vb = b[sortField] ?? '';
      const cmp = typeof va === 'number' ? va - (vb as number) : String(va).localeCompare(String(vb));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [invoices, statusFilter, feeTypeFilter, search, sortField, sortDir, dateFrom, dateTo]);

  const kpis = useMemo(() => {
    const total_due = invoices.reduce((s, i) => s + i.amount_due, 0);
    const total_paid = invoices.reduce((s, i) => s + i.amount_paid, 0);
    const pending = invoices.filter(i => i.payment_status === 'en_attente');
    const paid = invoices.filter(i => i.payment_status === 'payé');
    const overdue = invoices.filter(i => i.payment_status === 'en_attente' && i.due_date && new Date(i.due_date) < new Date());
    return { total_due, total_paid, outstanding: total_due - total_paid, pending_count: pending.length, paid_count: paid.length, overdue_count: overdue.length, total_count: invoices.length };
  }, [invoices]);

  const clubSummaries = useMemo((): ClubSummary[] => {
    const map = new Map<string, ClubSummary>();
    invoices.forEach(inv => {
      if (!inv.club_name) return;
      const key = inv.club_name;
      if (!map.has(key)) {
        map.set(key, { club_id: key, club_name: key, total_athletes: 0, total_due: 0, total_paid: 0, outstanding: 0, paid_count: 0, pending_count: 0, cancelled_count: 0 });
      }
      const s = map.get(key)!;
      s.total_due += inv.amount_due;
      s.total_paid += inv.amount_paid;
      s.outstanding = s.total_due - s.total_paid;
      if (inv.payment_status === 'payé') s.paid_count++;
      else if (inv.payment_status === 'en_attente') s.pending_count++;
      else if (inv.payment_status === 'annulé') s.cancelled_count++;
      if (inv.athlete_full_name) s.total_athletes++;
    });
    return Array.from(map.values()).sort((a, b) => b.total_due - a.total_due);
  }, [invoices]);

  const athleteRows = useMemo((): AthletePaymentRow[] => {
    const map = new Map<string, AthletePaymentRow>();
    invoices.forEach(inv => {
      if (!inv.athlete_full_name) return;
      const key = inv.athlete_full_name;
      if (!map.has(key)) {
        map.set(key, { athlete_id: key, athlete_name: key, club_name: inv.club_name ?? null, total_due: 0, total_paid: 0, outstanding: 0, invoice_count: 0, last_payment: null, status: 'impayé' });
      }
      const r = map.get(key)!;
      r.total_due += inv.amount_due;
      r.total_paid += inv.amount_paid;
      r.outstanding = r.total_due - r.total_paid;
      r.invoice_count++;
      if (inv.paid_date && (!r.last_payment || inv.paid_date > r.last_payment)) r.last_payment = inv.paid_date;
    });
    map.forEach(r => {
      if (r.outstanding <= 0) r.status = 'soldé';
      else if (r.total_paid > 0) r.status = 'partiel';
      else r.status = 'impayé';
    });
    return Array.from(map.values()).sort((a, b) => b.total_due - a.total_due);
  }, [invoices]);

  // ── Sort toggle ────────────────────────────────────────────────────────────

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  };

  const SortIcon = ({ field }: { field: typeof sortField }) =>
    sortField === field
      ? (sortDir === 'asc' ? <ChevronUp className="w-3.5 h-3.5 text-blue-600" /> : <ChevronDown className="w-3.5 h-3.5 text-blue-600" />)
      : <ChevronDown className="w-3.5 h-3.5 text-slate-300" />;

  // ── Exports ────────────────────────────────────────────────────────────────

  const exportInvoicesCSV = () => {
    const headers = ['Référence', 'Libellé', 'Type', 'Athlète', 'Club', 'Événement', 'Montant dû (FCFA)', 'Montant payé (FCFA)', 'Solde (FCFA)', 'Statut', 'Échéance', 'Date paiement', 'Méthode', 'N° reçu'];
    const rows = filtered.map(i => ({
      'Référence': i.receipt_number ?? i.id.slice(0, 8).toUpperCase(),
      'Libellé': i.label,
      'Type': FEE_TYPE_LABELS[i.fee_type],
      'Athlète': i.athlete_full_name ?? '—',
      'Club': i.club_name ?? '—',
      'Événement': i.event_title ?? '—',
      'Montant dû (FCFA)': i.amount_due,
      'Montant payé (FCFA)': i.amount_paid,
      'Solde (FCFA)': i.amount_due - i.amount_paid,
      'Statut': STATUS_CFG[i.payment_status].label,
      'Échéance': i.due_date ? fmtDate(i.due_date) : '—',
      'Date paiement': i.paid_date ? fmtDate(i.paid_date) : '—',
      'Méthode': i.payment_method ?? '—',
      'N° reçu': i.receipt_number ?? '—',
    }));
    downloadCSV(`factures_federation_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const exportClubsCSV = () => {
    const headers = ['Club', 'Athlètes', 'Total dû (FCFA)', 'Total payé (FCFA)', 'Solde (FCFA)', 'Factures payées', 'En attente', 'Annulées'];
    const rows = clubSummaries.map(c => ({
      'Club': c.club_name,
      'Athlètes': c.total_athletes,
      'Total dû (FCFA)': c.total_due,
      'Total payé (FCFA)': c.total_paid,
      'Solde (FCFA)': c.outstanding,
      'Factures payées': c.paid_count,
      'En attente': c.pending_count,
      'Annulées': c.cancelled_count,
    }));
    downloadCSV(`collecte_clubs_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const exportAthletesCSV = () => {
    const headers = ['Athlète', 'Club', 'Total dû (FCFA)', 'Total payé (FCFA)', 'Solde (FCFA)', 'Factures', 'Dernier paiement', 'Statut'];
    const rows = athleteRows.map(r => ({
      'Athlète': r.athlete_name,
      'Club': r.club_name ?? '—',
      'Total dû (FCFA)': r.total_due,
      'Total payé (FCFA)': r.total_paid,
      'Solde (FCFA)': r.outstanding,
      'Factures': r.invoice_count,
      'Dernier paiement': fmtDate(r.last_payment),
      'Statut': r.status === 'soldé' ? 'Soldé' : r.status === 'partiel' ? 'Partiel' : 'Impayé',
    }));
    downloadCSV(`statut_paiements_athletes_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  // ── Access guard ───────────────────────────────────────────────────────────

  if (role && !['federation', 'ligue'].includes(role)) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Shield className="w-16 h-16 text-slate-300" />
          <h2 className="text-xl font-semibold text-slate-600">Accès réservé à la fédération</h2>
          <p className="text-slate-400 text-sm">Cette page est accessible uniquement aux administrateurs fédéraux.</p>
        </div>
      </div>
    );
  }

  const tabs: { key: TabKey; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'invoices', label: 'Factures', icon: <FileText className="w-4 h-4" />, count: filtered.length },
    { key: 'athletes', label: 'Statut Athlètes', icon: <Users className="w-4 h-4" />, count: athleteRows.length },
    { key: 'clubs', label: 'Collecte par Club', icon: <Building2 className="w-4 h-4" />, count: clubSummaries.length },
    { key: 'history', label: 'Historique & Exports', icon: <Download className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
                <DollarSign className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-slate-800">Gestion Financière Fédérale</h1>
            </div>
            <p className="text-sm text-slate-500 ml-10">Vue d'ensemble des paiements, factures et collectes de frais</p>
          </div>
          <button
            onClick={() => fetchInvoices(true)}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Row ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KPICard
            icon={<Wallet className="w-5 h-5 text-blue-600" />}
            label="Total collecté"
            value={fmt(kpis.total_paid)}
            sub={`sur ${fmt(kpis.total_due)} dus`}
            accent="bg-blue-50"
            trend={{ dir: 'up', label: `${kpis.paid_count} factures payées` }}
          />
          <KPICard
            icon={<AlertTriangle className="w-5 h-5 text-amber-600" />}
            label="Solde en attente"
            value={fmt(kpis.outstanding)}
            sub={`${kpis.pending_count} factures en attente`}
            accent="bg-amber-50"
          />
          <KPICard
            icon={<XCircle className="w-5 h-5 text-red-500" />}
            label="Factures en retard"
            value={String(kpis.overdue_count)}
            sub="Échéance dépassée"
            accent="bg-red-50"
            trend={kpis.overdue_count > 0 ? { dir: 'down', label: 'Action requise' } : { dir: 'flat', label: 'Aucun retard' }}
          />
          <KPICard
            icon={<BarChart3 className="w-5 h-5 text-violet-600" />}
            label="Total factures"
            value={String(kpis.total_count)}
            sub={`${clubSummaries.length} clubs · ${athleteRows.length} athlètes`}
            accent="bg-violet-50"
          />
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 shadow-sm overflow-x-auto">
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === t.key
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.icon}
              {t.label}
              {t.count !== undefined && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeTab === t.key ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Invoices Tab ── */}
        {activeTab === 'invoices' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm">
              <div className="flex flex-wrap gap-3 items-center">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher athlète, club, libellé…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                  />
                  {search && <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2"><X className="w-3.5 h-3.5 text-slate-400" /></button>}
                </div>
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value as InvoiceStatus | 'all')}
                  className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="en_attente">En attente</option>
                  <option value="payé">Payé</option>
                  <option value="exonéré">Exonéré</option>
                  <option value="annulé">Annulé</option>
                </select>
                <select
                  value={feeTypeFilter}
                  onChange={e => setFeeTypeFilter(e.target.value as FeeType | 'all')}
                  className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white"
                >
                  <option value="all">Tous les types</option>
                  <option value="inscription_evenement">Inscription événement</option>
                  <option value="licence">Licence</option>
                  <option value="affiliation_club">Affiliation club</option>
                  <option value="autre">Autre</option>
                </select>
                <div className="flex items-center gap-2">
                  <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white" />
                  <span className="text-slate-400 text-sm">→</span>
                  <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white" />
                </div>
                <button
                  onClick={exportInvoicesCSV}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors ml-auto"
                >
                  <Download className="w-4 h-4" />
                  Exporter CSV
                </button>
              </div>
            </div>

            {/* Table */}
            {loading ? (
              <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center shadow-sm">
                <RefreshCw className="w-8 h-8 text-slate-300 animate-spin mx-auto mb-3" />
                <p className="text-slate-400 text-sm">Chargement des factures…</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center shadow-sm">
                <FileText className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucune facture trouvée</p>
                <p className="text-slate-400 text-sm mt-1">Modifiez vos filtres ou actualisez la page.</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Libellé / Entité</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Type</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide cursor-pointer select-none" onClick={() => toggleSort('amount_due')}>
                          <span className="flex items-center justify-end gap-1">Montant dû <SortIcon field="amount_due" /></span>
                        </th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Payé</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Solde</th>
                        <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide cursor-pointer select-none" onClick={() => toggleSort('due_date')}>
                          <span className="flex items-center gap-1">Échéance <SortIcon field="due_date" /></span>
                        </th>
                        <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Détails</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {filtered.map(inv => {
                        const balance = inv.amount_due - inv.amount_paid;
                        const isExpanded = expandedInvoice === inv.id;
                        const isOverdue = inv.payment_status === 'en_attente' && inv.due_date && new Date(inv.due_date) < new Date();
                        return (
                          <React.Fragment key={inv.id}>
                            <tr className={`hover:bg-slate-50 transition-colors ${isExpanded ? 'bg-blue-50/30' : ''}`}>
                              <td className="px-4 py-3">
                                <p className="font-medium text-slate-800 truncate max-w-[200px]">{inv.label}</p>
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  {inv.athlete_full_name && <span className="text-xs text-slate-500 flex items-center gap-0.5"><Users className="w-3 h-3" />{inv.athlete_full_name}</span>}
                                  {inv.club_name && <span className="text-xs text-slate-400 flex items-center gap-0.5"><Building2 className="w-3 h-3" />{inv.club_name}</span>}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{FEE_TYPE_LABELS[inv.fee_type]}</span>
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-slate-800">{fmt(inv.amount_due)}</td>
                              <td className="px-4 py-3 text-right text-emerald-600 font-medium">{inv.amount_paid > 0 ? fmt(inv.amount_paid) : '—'}</td>
                              <td className="px-4 py-3 text-right">
                                <span className={`font-semibold ${balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>{balance > 0 ? fmt(balance) : '—'}</span>
                              </td>
                              <td className="px-4 py-3 text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <StatusBadge status={inv.payment_status} />
                                  {isOverdue && <span className="text-xs text-red-500 font-medium">En retard</span>}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`text-sm ${isOverdue ? 'text-red-600 font-medium' : 'text-slate-600'}`}>{fmtDate(inv.due_date)}</span>
                              </td>
                              <td className="px-4 py-3 text-center">
                                <button
                                  onClick={() => setExpandedInvoice(isExpanded ? null : inv.id)}
                                  className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors text-slate-400 hover:text-slate-600"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-blue-50/20">
                                <td colSpan={8} className="px-6 py-4">
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                                    <div><p className="text-xs text-slate-400 mb-0.5">Événement</p><p className="font-medium text-slate-700">{inv.event_title ?? '—'}</p></div>
                                    <div><p className="text-xs text-slate-400 mb-0.5">Méthode de paiement</p><p className="font-medium text-slate-700">{inv.payment_method ?? '—'}</p></div>
                                    <div><p className="text-xs text-slate-400 mb-0.5">Date de paiement</p><p className="font-medium text-slate-700">{fmtDate(inv.paid_date)}</p></div>
                                    <div><p className="text-xs text-slate-400 mb-0.5">N° reçu</p><p className="font-medium text-slate-700">{inv.receipt_number ?? '—'}</p></div>
                                    {inv.notes && <div className="col-span-2 sm:col-span-4"><p className="text-xs text-slate-400 mb-0.5">Notes</p><p className="text-slate-600 italic">{inv.notes}</p></div>}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
                  <span>{filtered.length} facture{filtered.length !== 1 ? 's' : ''} affichée{filtered.length !== 1 ? 's' : ''}</span>
                  <span>Total affiché : <strong className="text-slate-700">{fmt(filtered.reduce((s, i) => s + i.amount_due, 0))}</strong> dû · <strong className="text-emerald-600">{fmt(filtered.reduce((s, i) => s + i.amount_paid, 0))}</strong> payé</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Athletes Tab ── */}
        {activeTab === 'athletes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">{athleteRows.length} athlète{athleteRows.length !== 1 ? 's' : ''} avec des factures</p>
              <button
                onClick={exportAthletesCSV}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                Exporter CSV
              </button>
            </div>
            {loading ? (
              <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center shadow-sm">
                <RefreshCw className="w-8 h-8 text-slate-300 animate-spin mx-auto mb-3" />
                <p className="text-slate-400 text-sm">Chargement…</p>
              </div>
            ) : athleteRows.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center shadow-sm">
                <Users className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucun athlète trouvé</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Total dû</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Payé</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Solde</th>
                        <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Factures</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Dernier paiement</th>
                        <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {athleteRows.map(r => (
                        <tr key={r.athlete_id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-slate-800">{r.athlete_name}</td>
                          <td className="px-4 py-3 text-slate-500">{r.club_name ?? '—'}</td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-800">{fmt(r.total_due)}</td>
                          <td className="px-4 py-3 text-right text-emerald-600 font-medium">{r.total_paid > 0 ? fmt(r.total_paid) : '—'}</td>
                          <td className="px-4 py-3 text-right">
                            <span className={`font-semibold ${r.outstanding > 0 ? 'text-red-600' : 'text-slate-400'}`}>{r.outstanding > 0 ? fmt(r.outstanding) : '—'}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-medium">{r.invoice_count}</span>
                          </td>
                          <td className="px-4 py-3 text-slate-500 text-sm">{fmtDate(r.last_payment)}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${
                              r.status === 'soldé' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                              r.status === 'partiel'? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-red-50 text-red-700 border-red-200'
                            }`}>
                              {r.status === 'soldé' ? <CheckCircle2 className="w-3 h-3" /> : r.status === 'partiel' ? <Clock className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                              {r.status === 'soldé' ? 'Soldé' : r.status === 'partiel' ? 'Partiel' : 'Impayé'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 text-xs text-slate-500">
                  {athleteRows.filter(r => r.status === 'soldé').length} soldés · {athleteRows.filter(r => r.status === 'partiel').length} partiels · {athleteRows.filter(r => r.status === 'impayé').length} impayés
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Clubs Tab ── */}
        {activeTab === 'clubs' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">{clubSummaries.length} club{clubSummaries.length !== 1 ? 's' : ''} avec des factures</p>
              <button
                onClick={exportClubsCSV}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                Exporter CSV
              </button>
            </div>
            {loading ? (
              <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center shadow-sm">
                <RefreshCw className="w-8 h-8 text-slate-300 animate-spin mx-auto mb-3" />
                <p className="text-slate-400 text-sm">Chargement…</p>
              </div>
            ) : clubSummaries.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center shadow-sm">
                <Building2 className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucun club trouvé</p>
              </div>
            ) : (
              <div className="grid gap-4">
                {clubSummaries.map(c => {
                  const pct = c.total_due > 0 ? Math.round((c.total_paid / c.total_due) * 100) : 0;
                  const statusColor = c.outstanding <= 0 ? 'bg-emerald-500' : c.total_paid > 0 ? 'bg-amber-500' : 'bg-red-500';
                  return (
                    <div key={c.club_id} className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm hover:shadow-md transition-shadow">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">
                            <Building2 className="w-5 h-5 text-slate-500" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">{c.club_name}</p>
                            <p className="text-xs text-slate-400">{c.total_athletes} athlète{c.total_athletes !== 1 ? 's' : ''} · {c.paid_count + c.pending_count + c.cancelled_count} facture{c.paid_count + c.pending_count + c.cancelled_count !== 1 ? 's' : ''}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-6 flex-wrap">
                          <div className="text-right">
                            <p className="text-xs text-slate-400">Total dû</p>
                            <p className="font-bold text-slate-800">{fmt(c.total_due)}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-slate-400">Payé</p>
                            <p className="font-bold text-emerald-600">{fmt(c.total_paid)}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-slate-400">Solde</p>
                            <p className={`font-bold ${c.outstanding > 0 ? 'text-red-600' : 'text-slate-400'}`}>{c.outstanding > 0 ? fmt(c.outstanding) : '—'}</p>
                          </div>
                          <div className="flex flex-col items-end gap-1 min-w-[80px]">
                            <span className="text-xs font-semibold text-slate-600">{pct}%</span>
                            <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full transition-all ${statusColor}`} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-3 mt-3 pt-3 border-t border-slate-50">
                        <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">{c.paid_count} payée{c.paid_count !== 1 ? 's' : ''}</span>
                        {c.pending_count > 0 && <span className="text-xs text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">{c.pending_count} en attente</span>}
                        {c.cancelled_count > 0 && <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{c.cancelled_count} annulée{c.cancelled_count !== 1 ? 's' : ''}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── History & Exports Tab ── */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            {/* Export cards */}
            <div className="grid sm:grid-cols-3 gap-4">
              {[
                {
                  title: 'Historique complet des factures',
                  desc: 'Toutes les factures avec statuts, montants, méthodes de paiement et entités associées.',
                  icon: <FileText className="w-6 h-6 text-blue-600" />,
                  accent: 'bg-blue-50',
                  action: exportInvoicesCSV,
                  label: 'Exporter factures',
                  count: `${filtered.length} factures`,
                },
                {
                  title: 'Statut paiements athlètes',
                  desc: 'Récapitulatif par athlète : montants dus, payés, soldes et date du dernier paiement.',
                  icon: <Users className="w-6 h-6 text-teal-600" />,
                  accent: 'bg-teal-50',
                  action: exportAthletesCSV,
                  label: 'Exporter athlètes',
                  count: `${athleteRows.length} athlètes`,
                },
                {
                  title: 'Collecte de frais par club',
                  desc: 'Vue consolidée par club : total dû, collecté, solde et taux de recouvrement.',
                  icon: <Building2 className="w-6 h-6 text-violet-600" />,
                  accent: 'bg-violet-50',
                  action: exportClubsCSV,
                  label: 'Exporter clubs',
                  count: `${clubSummaries.length} clubs`,
                },
              ].map((card, i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm flex flex-col gap-4">
                  <div className="flex items-start gap-3">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${card.accent}`}>
                      {card.icon}
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 text-sm">{card.title}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{card.count}</p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">{card.desc}</p>
                  <button
                    onClick={card.action}
                    className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-700 transition-colors mt-auto"
                  >
                    <Download className="w-4 h-4" />
                    {card.label}
                  </button>
                </div>
              ))}
            </div>

            {/* Recent paid invoices */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-600" />
                  <h3 className="font-semibold text-slate-800 text-sm">Derniers paiements reçus</h3>
                </div>
                <span className="text-xs text-slate-400">{invoices.filter(i => i.payment_status === 'payé').length} paiements</span>
              </div>
              {loading ? (
                <div className="p-8 text-center"><RefreshCw className="w-6 h-6 text-slate-300 animate-spin mx-auto" /></div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {invoices
                    .filter(i => i.payment_status === 'payé')
                    .sort((a, b) => (b.paid_date ?? b.created_at).localeCompare(a.paid_date ?? a.created_at))
                    .slice(0, 10)
                    .map(inv => (
                      <div key={inv.id} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center flex-shrink-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-800 truncate">{inv.label}</p>
                            <p className="text-xs text-slate-400">{inv.athlete_full_name ?? inv.club_name ?? '—'} · {fmtDate(inv.paid_date)}</p>
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-sm font-bold text-emerald-600">{fmt(inv.amount_paid)}</p>
                          <p className="text-xs text-slate-400">{inv.payment_method ?? '—'}</p>
                        </div>
                      </div>
                    ))}
                  {invoices.filter(i => i.payment_status === 'payé').length === 0 && (
                    <div className="p-8 text-center text-slate-400 text-sm">Aucun paiement reçu</div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
