'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { Trophy, AlertTriangle, CheckCircle2, Clock, XCircle, Search, RefreshCw, Download, ChevronDown, ChevronUp, BarChart3, Users, Filter, X, Loader2, Calendar, Target, Wallet, BadgeCheck, CircleDollarSign,  } from 'lucide-react';
import { openPrintWindow, PRINT_BLOCKED_MESSAGE } from '@/lib/printWindow';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CompetitionReconciliation {
  competition_id: string;
  competition_name: string;
  competition_date: string;
  location: string;
  status: string;
  // Expected
  total_registrations: number;
  expected_amount: number;
  // Received
  paid_count: number;
  paid_amount: number;
  // Pending
  pending_count: number;
  pending_amount: number;
  // Unpaid
  unpaid_count: number;
  unpaid_amount: number;
  // Waived / Refunded
  waived_count: number;
  waived_amount: number;
  refunded_count: number;
  refunded_amount: number;
  // Derived
  collection_rate: number;
  gap: number;
}

interface RegistrationDetail {
  id: string;
  athlete_name: string;
  club_name: string | null;
  category: string | null;
  entry_fee: number;
  payment_status: string;
  payment_method: string | null;
  payment_ref: string | null;
  payment_date: string | null;
  confirmation_code: string | null;
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number): string {
  return new Intl.NumberFormat('fr-FR').format(Math.round(n)) + ' FCFA';
}

function fmtDate(d: string | null): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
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

function downloadPDF(title: string, headers: string[], rows: Record<string, unknown>[]): boolean {
  const tableRows = rows
    .map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`)
    .join('');
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 10px; margin: 20px; color: #1e293b; }
    h1 { font-size: 16px; margin-bottom: 4px; color: #1e293b; }
    h2 { font-size: 12px; color: #475569; margin-bottom: 12px; font-weight: normal; }
    p.meta { font-size: 9px; color: #64748b; margin-bottom: 16px; text-align: center; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: #f1f5f9; text-align: left; padding: 6px 8px; border: 1px solid #cbd5e1; font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; }
    td { padding: 5px 8px; border: 1px solid #e2e8f0; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    .badge-paid { color: #15803d; font-weight: bold; }
    .badge-pending { color: #b45309; font-weight: bold; }
    .badge-unpaid { color: #b91c1c; font-weight: bold; }
    .badge-gap { color: #7c3aed; font-weight: bold; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <h2>Vue Admin — Réconciliation Paiements par Compétition</h2>
  <p class="meta">Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} — TKD365 pro</p>
  <table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`;
  return openPrintWindow(html);
}

// ─── Status Config ────────────────────────────────────────────────────────────

const COMPETITION_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'bg-slate-100 text-slate-600' },
  registration_open: { label: 'Inscriptions ouvertes', color: 'bg-blue-100 text-blue-700' },
  published: { label: 'Publiée', color: 'bg-violet-100 text-violet-700' },
  completed: { label: 'Terminée', color: 'bg-emerald-100 text-emerald-700' },
  cancelled: { label: 'Annulée', color: 'bg-red-100 text-red-700' },
};

const PAYMENT_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  paid: { label: 'Payé', color: 'bg-emerald-100 text-emerald-700', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  pending_verification: { label: 'En vérification', color: 'bg-amber-100 text-amber-700', icon: <Clock className="w-3.5 h-3.5" /> },
  unpaid: { label: 'Non payé', color: 'bg-red-100 text-red-700', icon: <XCircle className="w-3.5 h-3.5" /> },
  waived: { label: 'Dispensé', color: 'bg-slate-100 text-slate-600', icon: <BadgeCheck className="w-3.5 h-3.5" /> },
  refunded: { label: 'Remboursé', color: 'bg-sky-100 text-sky-700', icon: <CircleDollarSign className="w-3.5 h-3.5" /> },
};

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KPICard({ label, value, sub, icon, accent }: {
  label: string; value: string; sub?: string; icon: React.ReactNode; accent: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-start gap-3 shadow-sm">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${accent}`}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">{label}</p>
        <p className="text-lg font-bold text-slate-900 leading-tight truncate">{value}</p>
        {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Collection Rate Bar ──────────────────────────────────────────────────────

function CollectionBar({ rate, paid, pending, unpaid }: { rate: number; paid: number; pending: number; unpaid: number }) {
  const total = paid + pending + unpaid;
  const paidPct = total > 0 ? (paid / total) * 100 : 0;
  const pendingPct = total > 0 ? (pending / total) * 100 : 0;
  const unpaidPct = total > 0 ? (unpaid / total) * 100 : 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500">Collecte</span>
        <span className={`font-bold ${rate >= 80 ? 'text-emerald-600' : rate >= 50 ? 'text-amber-600' : 'text-red-600'}`}>
          {rate.toFixed(1)}%
        </span>
      </div>
      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden flex">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${paidPct}%` }} />
        <div className="h-full bg-amber-400 transition-all" style={{ width: `${pendingPct}%` }} />
        <div className="h-full bg-red-400 transition-all" style={{ width: `${unpaidPct}%` }} />
      </div>
    </div>
  );
}

// ─── Competition Row ──────────────────────────────────────────────────────────

function CompetitionRow({
  comp,
  expanded,
  onToggle,
  details,
  loadingDetails,
  detailsError = false,
}: {
  comp: CompetitionReconciliation;
  expanded: boolean;
  onToggle: () => void;
  details: RegistrationDetail[];
  loadingDetails: boolean;
  detailsError?: boolean;
}) {
  const statusCfg = COMPETITION_STATUS_CONFIG[comp.status] ?? { label: comp.status, color: 'bg-slate-100 text-slate-600' };
  const rateColor = comp.collection_rate >= 80 ? 'text-emerald-600' : comp.collection_rate >= 50 ? 'text-amber-600' : 'text-red-600';

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header row */}
      <button
        onClick={onToggle}
        className="w-full text-left px-4 sm:px-5 py-4 hover:bg-slate-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
      >
        <div className="flex items-start gap-3">
          {/* Trophy icon */}
          <div className="w-9 h-9 rounded-lg bg-violet-100 flex items-center justify-center flex-shrink-0 mt-0.5">
            <Trophy className="w-4.5 h-4.5 text-violet-600" />
          </div>

          {/* Main info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2 mb-1">
              <p className="text-sm font-semibold text-slate-900 leading-tight">{comp.competition_name}</p>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className={`hidden sm:inline-flex text-xs px-2 py-0.5 rounded-full font-medium ${statusCfg.color}`}>
                  {statusCfg.label}
                </span>
                {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 mb-3">
              <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{fmtDate(comp.competition_date)}</span>
              <span className="hidden sm:block truncate">{comp.location}</span>
              <span className="flex items-center gap-1"><Users className="w-3 h-3" />{comp.total_registrations} inscrits</span>
            </div>

            {/* Stats grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
              <div className="bg-slate-50 rounded-lg p-2.5">
                <p className="text-xs text-slate-500 mb-0.5">Attendu</p>
                <p className="text-sm font-bold text-slate-800 truncate">{fmt(comp.expected_amount)}</p>
              </div>
              <div className="bg-emerald-50 rounded-lg p-2.5">
                <p className="text-xs text-slate-500 mb-0.5">Reçu</p>
                <p className="text-sm font-bold text-emerald-700 truncate">{fmt(comp.paid_amount)}</p>
              </div>
              <div className="bg-amber-50 rounded-lg p-2.5">
                <p className="text-xs text-slate-500 mb-0.5">En attente</p>
                <p className="text-sm font-bold text-amber-700 truncate">{fmt(comp.pending_amount)}</p>
              </div>
              <div className={`rounded-lg p-2.5 ${comp.gap > 0 ? 'bg-red-50' : 'bg-slate-50'}`}>
                <p className="text-xs text-slate-500 mb-0.5">Écart</p>
                <p className={`text-sm font-bold truncate ${comp.gap > 0 ? 'text-red-600' : 'text-slate-600'}`}>{fmt(comp.gap)}</p>
              </div>
            </div>

            {/* Collection bar */}
            <CollectionBar
              rate={comp.collection_rate}
              paid={comp.paid_count}
              pending={comp.pending_count}
              unpaid={comp.unpaid_count}
            />
          </div>
        </div>
      </button>

      {/* Expanded detail table */}
      {expanded && (
        <div className="border-t border-slate-100 bg-slate-50/50">
          {/* Summary badges */}
          <div className="px-4 sm:px-5 py-3 flex flex-wrap gap-2 border-b border-slate-100">
            {[
              { label: `${comp.paid_count} Payés`, color: 'bg-emerald-100 text-emerald-700', amount: fmt(comp.paid_amount) },
              { label: `${comp.pending_count} En vérif.`, color: 'bg-amber-100 text-amber-700', amount: fmt(comp.pending_amount) },
              { label: `${comp.unpaid_count} Non payés`, color: 'bg-red-100 text-red-700', amount: fmt(comp.unpaid_amount) },
              ...(comp.waived_count > 0 ? [{ label: `${comp.waived_count} Dispensés`, color: 'bg-slate-100 text-slate-600', amount: fmt(comp.waived_amount) }] : []),
              ...(comp.refunded_count > 0 ? [{ label: `${comp.refunded_count} Remboursés`, color: 'bg-sky-100 text-sky-700', amount: fmt(comp.refunded_amount) }] : []),
            ].map(({ label, color, amount }) => (
              <span key={label} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${color}`}>
                {label} <span className="opacity-70">— {amount}</span>
              </span>
            ))}
          </div>

          {/* Detail table */}
          {loadingDetails ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 text-violet-500 animate-spin" />
              <span className="ml-2 text-sm text-slate-500">Chargement...</span>
            </div>
          ) : detailsError ? (
            <div className="text-center py-8 text-sm text-red-600">Impossible de charger le détail des inscriptions. Repliez puis dépliez pour réessayer.</div>
          ) : details.length === 0 ? (
            <div className="text-center py-8 text-sm text-slate-400">Aucune inscription pour cette compétition</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="text-left px-4 py-2.5 font-semibold text-slate-600 bg-slate-100/80">Athlète</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600 bg-slate-100/80 hidden sm:table-cell">Club</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600 bg-slate-100/80 hidden md:table-cell">Catégorie</th>
                    <th className="text-right px-3 py-2.5 font-semibold text-slate-600 bg-slate-100/80">Frais</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600 bg-slate-100/80">Statut</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600 bg-slate-100/80 hidden lg:table-cell">Méthode</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600 bg-slate-100/80 hidden lg:table-cell">Date paiement</th>
                  </tr>
                </thead>
                <tbody>
                  {details.map((d, i) => {
                    const psCfg = PAYMENT_STATUS_CONFIG[d.payment_status] ?? { label: d.payment_status, color: 'bg-slate-100 text-slate-600', icon: null };
                    return (
                      <tr key={d.id} className={`border-b border-slate-100 ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}`}>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-800">{d.athlete_name}</p>
                          {d.confirmation_code && <p className="text-slate-400 font-mono text-[10px]">{d.confirmation_code}</p>}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 hidden sm:table-cell">{d.club_name ?? '—'}</td>
                        <td className="px-3 py-2.5 text-slate-600 hidden md:table-cell">{d.category ?? '—'}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-800">{fmt(d.entry_fee)}</td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${psCfg.color}`}>
                            {psCfg.icon}
                            {psCfg.label}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 hidden lg:table-cell">{d.payment_method ?? '—'}</td>
                        <td className="px-3 py-2.5 text-slate-600 hidden lg:table-cell">{fmtDate(d.payment_date)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AdminPaymentReconciliationPage() {
  const { success: toastSuccess, warning: toastWarning, error: toastError, toasts, removeToast } = useToast();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detailErrors, setDetailErrors] = useState<Record<string, boolean>>({});
  const [competitions, setCompetitions] = useState<CompetitionReconciliation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'rate' | 'gap' | 'expected'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [detailsMap, setDetailsMap] = useState<Record<string, RegistrationDetail[]>>({});
  const [loadingDetails, setLoadingDetails] = useState<Record<string, boolean>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = createClient();

      // Fetch competitions
      const { data: compsData, error: compsError } = await supabase
        .from('competitions')
        .select('id, title:name, date_start, location, status')
        .order('date_start', { ascending: false })
        .limit(50);

      if (compsError) throw compsError;
      if (!compsData || compsData.length === 0) {
        setCompetitions([]);
        return;
      }

      // For each competition, fetch payment aggregates
      const results: CompetitionReconciliation[] = await Promise.all(
        compsData.map(async (c: Record<string, unknown>) => {
          const { data: entries, error: entriesError } = await supabase
            .from('competition_public_entries')
            .select('entry_fee, payment_status')
            .eq('competition_id', c.id);
          if (entriesError) throw entriesError;

          const rows = entries ?? [];
          const paid = rows.filter((r: Record<string, unknown>) => r.payment_status === 'paid');
          const pending = rows.filter((r: Record<string, unknown>) => r.payment_status === 'pending_verification');
          const unpaid = rows.filter((r: Record<string, unknown>) => r.payment_status === 'unpaid');
          const waived = rows.filter((r: Record<string, unknown>) => r.payment_status === 'waived');
          const refunded = rows.filter((r: Record<string, unknown>) => r.payment_status === 'refunded');

          const sum = (arr: Record<string, unknown>[]) => arr.reduce((s, r) => s + Number(r.entry_fee ?? 0), 0);
          const expected = sum(rows);
          const paidAmt = sum(paid);
          const pendingAmt = sum(pending);
          const unpaidAmt = sum(unpaid);
          const rate = expected > 0 ? (paidAmt / expected) * 100 : 0;

          return {
            competition_id: String(c.id),
            competition_name: String(c.title ?? ''),
            competition_date: String(c.date_start ?? ''),
            location: String(c.location ?? ''),
            status: String(c.status ?? 'draft'),
            total_registrations: rows.length,
            expected_amount: expected,
            paid_count: paid.length,
            paid_amount: paidAmt,
            pending_count: pending.length,
            pending_amount: pendingAmt,
            unpaid_count: unpaid.length,
            unpaid_amount: unpaidAmt,
            waived_count: waived.length,
            waived_amount: sum(waived),
            refunded_count: refunded.length,
            refunded_amount: sum(refunded),
            collection_rate: rate,
            gap: expected - paidAmt,
          };
        })
      );

      setCompetitions(results);
    } catch {
      setCompetitions([]);
      setLoadError('Impossible de charger les données de paiement. Les montants ne peuvent pas être affichés.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Toggle expand & load details ───────────────────────────────────────────

  const toggleExpand = useCallback(async (compId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(compId)) { next.delete(compId); return next; }
      next.add(compId);
      return next;
    });

    if (detailsMap[compId]) return;

    setLoadingDetails((prev) => ({ ...prev, [compId]: true }));
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('competition_public_entries')
        .select(`
          id, athlete_full_name, club_name, category_name, entry_fee,
          payment_status, confirmation_code, created_at,
          competition_entry_payments (payment_method, payment_ref, payment_date)`)
        .eq('competition_id', compId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      {
        const mapped: RegistrationDetail[] = (data ?? []).map((e: Record<string, unknown>) => {
          const payments = (e.competition_entry_payments as Record<string, unknown>[] | null) ?? [];
          const latest = payments[payments.length - 1] as Record<string, unknown> | undefined;
          return {
            id: String(e.id),
            athlete_name: String(e.athlete_full_name ?? ''),
            club_name: e.club_name as string | null,
            category: e.category_name as string | null,
            entry_fee: Number(e.entry_fee ?? 0),
            payment_status: String(e.payment_status ?? 'unpaid'),
            payment_method: latest ? (latest.payment_method as string | null) : null,
            payment_ref: latest ? (latest.payment_ref as string | null) : null,
            payment_date: latest ? (latest.payment_date as string | null) : null,
            confirmation_code: e.confirmation_code as string | null,
            created_at: String(e.created_at),
          };
        });
        setDetailsMap((prev) => ({ ...prev, [compId]: mapped }));
        setDetailErrors((prev) => ({ ...prev, [compId]: false }));
      }
    } catch {
      // Leave detailsMap unset so the next expand retries the fetch.
      setDetailErrors((prev) => ({ ...prev, [compId]: true }));
    } finally {
      setLoadingDetails((prev) => ({ ...prev, [compId]: false }));
    }
  }, [detailsMap]);

  // ─── Filtered & sorted ──────────────────────────────────────────────────────

  const filtered = competitions
    .filter((c) => {
      const q = search.toLowerCase();
      if (q && !c.competition_name.toLowerCase().includes(q) && !c.location.toLowerCase().includes(q)) return false;
      if (filterStatus && c.status !== filterStatus) return false;
      return true;
    })
    .sort((a, b) => {
      let diff = 0;
      if (sortBy === 'date') diff = a.competition_date.localeCompare(b.competition_date);
      else if (sortBy === 'rate') diff = a.collection_rate - b.collection_rate;
      else if (sortBy === 'gap') diff = a.gap - b.gap;
      else if (sortBy === 'expected') diff = a.expected_amount - b.expected_amount;
      return sortDir === 'desc' ? -diff : diff;
    });

  // ─── Global KPIs ────────────────────────────────────────────────────────────

  const totalExpected = filtered.reduce((s, c) => s + c.expected_amount, 0);
  const totalReceived = filtered.reduce((s, c) => s + c.paid_amount, 0);
  const totalPending = filtered.reduce((s, c) => s + c.pending_amount, 0);
  const totalGap = filtered.reduce((s, c) => s + c.gap, 0);
  const globalRate = totalExpected > 0 ? (totalReceived / totalExpected) * 100 : 0;
  const alertCount = filtered.filter((c) => c.collection_rate < 50 && c.unpaid_count > 0).length;

  // ─── Export ─────────────────────────────────────────────────────────────────

  const handleExportCSV = useCallback(() => {
    if (filtered.length === 0) {
      toastWarning('Aucune donnée à exporter — aucun fichier généré.');
      return;
    }
    const headers = ['Compétition', 'Date', 'Lieu', 'Statut', 'Inscrits', 'Attendu (FCFA)', 'Reçu (FCFA)', 'En attente (FCFA)', 'Non payé (FCFA)', 'Écart (FCFA)', 'Taux collecte (%)'];
    const rows = filtered.map((c) => ({
      'Compétition': c.competition_name,
      'Date': fmtDate(c.competition_date),
      'Lieu': c.location,
      'Statut': COMPETITION_STATUS_CONFIG[c.status]?.label ?? c.status,
      'Inscrits': c.total_registrations,
      'Attendu (FCFA)': Math.round(Number(c.expected_amount) || 0),
      'Reçu (FCFA)': Math.round(Number(c.paid_amount) || 0),
      'En attente (FCFA)': Math.round(Number(c.pending_amount) || 0),
      'Non payé (FCFA)': Math.round(Number(c.unpaid_amount) || 0),
      'Écart (FCFA)': Math.round(Number(c.gap) || 0),
      'Taux collecte (%)': c.collection_rate.toFixed(1),
    }));
    downloadCSV(`reconciliation-paiements-${new Date().toISOString().split('T')[0]}.csv`, headers, rows as Record<string, unknown>[]);
    toastSuccess('Export CSV téléchargé');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  const handleExportPDF = useCallback(() => {
    if (filtered.length === 0) {
      toastWarning('Aucune donnée à exporter — aucun fichier généré.');
      return;
    }
    setExportLoading(true);
    try {
      const headers = ['Compétition', 'Date', 'Inscrits', 'Attendu', 'Reçu', 'En attente', 'Écart', 'Taux %'];
      const rows = filtered.map((c) => ({
        'Compétition': c.competition_name,
        'Date': fmtDate(c.competition_date),
        'Inscrits': c.total_registrations,
        'Attendu': fmt(c.expected_amount),
        'Reçu': fmt(c.paid_amount),
        'En attente': fmt(c.pending_amount),
        'Écart': fmt(c.gap),
        'Taux %': `${c.collection_rate.toFixed(1)}%`,
      }));
      if (downloadPDF('Réconciliation Paiements — Vue Admin', headers, rows as Record<string, unknown>[])) {
        toastSuccess('Rapport PDF ouvert dans un nouvel onglet');
      } else {
        toastError(PRINT_BLOCKED_MESSAGE);
      }
    } finally {
      setExportLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  // ─── Sort toggle ─────────────────────────────────────────────────────────────

  function toggleSort(field: typeof sortBy) {
    if (sortBy === field) setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    else { setSortBy(field); setSortDir('desc'); }
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">

        {/* Page header */}
        <div className="mb-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Réconciliation Paiements</h1>
              <p className="text-sm text-slate-500 mt-1">Vue admin — paiements reçus vs attendus par compétition</p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                onClick={fetchData}
                disabled={loading}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors disabled:opacity-50"
                title="Actualiser"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={handleExportCSV}
                className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                CSV
              </button>
              <button
                onClick={handleExportPDF}
                disabled={exportLoading}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                {exportLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span className="hidden sm:inline">Export PDF</span>
                <span className="sm:hidden">PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* Global KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <KPICard
            label="Total attendu"
            value={fmt(totalExpected)}
            sub={`${filtered.length} compétitions`}
            icon={<Target className="w-5 h-5 text-violet-600" />}
            accent="bg-violet-100"
          />
          <KPICard
            label="Total reçu"
            value={fmt(totalReceived)}
            sub={`${globalRate.toFixed(1)}% collecté`}
            icon={<Wallet className="w-5 h-5 text-emerald-600" />}
            accent="bg-emerald-100"
          />
          <KPICard
            label="En attente"
            value={fmt(totalPending)}
            sub="À vérifier"
            icon={<Clock className="w-5 h-5 text-amber-600" />}
            accent="bg-amber-100"
          />
          <KPICard
            label="Écart total"
            value={fmt(totalGap)}
            sub={alertCount > 0 ? `${alertCount} compét. critiques` : 'Aucune alerte'}
            icon={<AlertTriangle className={`w-5 h-5 ${alertCount > 0 ? 'text-red-600' : 'text-slate-400'}`} />}
            accent={alertCount > 0 ? 'bg-red-100' : 'bg-slate-100'}
          />
        </div>

        {/* Global progress bar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-slate-700">Taux de collecte global</span>
            <span className={`text-sm font-bold ${globalRate >= 80 ? 'text-emerald-600' : globalRate >= 50 ? 'text-amber-600' : 'text-red-600'}`}>
              {globalRate.toFixed(1)}%
            </span>
          </div>
          <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
            <div className="h-full bg-emerald-500 transition-all duration-700" style={{ width: `${(totalReceived / Math.max(totalExpected, 1)) * 100}%` }} />
            <div className="h-full bg-amber-400 transition-all duration-700" style={{ width: `${(totalPending / Math.max(totalExpected, 1)) * 100}%` }} />
            <div className="h-full bg-red-400 transition-all duration-700" style={{ width: `${(filtered.reduce((s, c) => s + c.unpaid_amount, 0) / Math.max(totalExpected, 1)) * 100}%` }} />
          </div>
          <div className="flex items-center gap-4 mt-2">
            {[
              { label: 'Reçu', color: 'bg-emerald-500' },
              { label: 'En attente', color: 'bg-amber-400' },
              { label: 'Non payé', color: 'bg-red-400' },
            ].map(({ label, color }) => (
              <div key={label} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${color}`} />
                <span className="text-xs text-slate-500">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Search & filters */}
        <div className="flex items-center gap-2 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher une compétition..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2">
                <X className="w-3.5 h-3.5 text-slate-400" />
              </button>
            )}
          </div>
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm transition-colors ${showFilters ? 'border-violet-300 bg-violet-50 text-violet-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            <Filter className="w-4 h-4" />
            <span className="hidden sm:inline">Filtres</span>
          </button>
        </div>

        {/* Filter panel */}
        {showFilters && (
          <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 shadow-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Statut compétition</label>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                >
                  <option value="">Tous</option>
                  {Object.entries(COMPETITION_STATUS_CONFIG).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Trier par</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                >
                  <option value="date">Date</option>
                  <option value="rate">Taux de collecte</option>
                  <option value="gap">Écart</option>
                  <option value="expected">Montant attendu</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Ordre</label>
                <select
                  value={sortDir}
                  onChange={(e) => setSortDir(e.target.value as 'asc' | 'desc')}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                >
                  <option value="desc">Décroissant</option>
                  <option value="asc">Croissant</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => { setFilterStatus(''); setSortBy('date'); setSortDir('desc'); }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Réinitialiser
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Alert banner for critical competitions */}
        {alertCount > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 mb-4 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-700">
                {alertCount} compétition{alertCount > 1 ? 's' : ''} avec taux de collecte critique (&lt;50%)
              </p>
              <p className="text-xs text-red-600 mt-0.5">Action requise : relancer les clubs et athlètes concernés</p>
            </div>
          </div>
        )}

        {/* Results count */}
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs text-slate-500">
            {filtered.length} compétition{filtered.length !== 1 ? 's' : ''} affichée{filtered.length !== 1 ? 's' : ''}
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setExpandedIds(new Set(filtered.map((c) => c.competition_id)))}
              className="text-xs text-violet-600 hover:underline px-2 py-1"
            >
              Tout développer
            </button>
            <span className="text-slate-300">|</span>
            <button
              onClick={() => setExpandedIds(new Set())}
              className="text-xs text-slate-500 hover:underline px-2 py-1"
            >
              Tout réduire
            </button>
          </div>
        </div>

        {/* Competition list */}
        {!loading && loadError && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-6 h-6 text-violet-500 animate-spin" />
            <span className="ml-2 text-slate-500">Chargement des données...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-slate-400">
            <BarChart3 className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="text-sm">Aucune compétition trouvée</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((comp) => (
              <CompetitionRow
                key={comp.competition_id}
                comp={comp}
                expanded={expandedIds.has(comp.competition_id)}
                onToggle={() => toggleExpand(comp.competition_id)}
                details={detailsMap[comp.competition_id] ?? []}
                loadingDetails={loadingDetails[comp.competition_id] ?? false}
                detailsError={detailErrors[comp.competition_id] ?? false}
              />
            ))}
          </div>
        )}

        {/* Bottom spacer */}
        <div className="h-8" />
      </div>
    </div>
  );
}
