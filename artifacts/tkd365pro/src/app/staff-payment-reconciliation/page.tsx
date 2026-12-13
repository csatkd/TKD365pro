'use client';
import React, { useState, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import {
  CreditCard,
  Search,
  Filter,
  Download,
  RefreshCw,
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
  ChevronDown,
  X,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  BadgeCheck,
  Banknote,
  RotateCcw,
  Minus,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentStatus = 'unpaid' | 'pending_verification' | 'paid' | 'refunded' | 'waived';
type EntryStatus = 'pending' | 'confirmed' | 'approved' | 'rejected' | 'cancelled';

interface PaymentRow {
  id: string;
  confirmation_code: string | null;
  athlete_full_name: string;
  athlete_license_no: string | null;
  club_name: string | null;
  category_name: string | null;
  entry_type: string;
  entry_status: EntryStatus;
  payment_status: PaymentStatus;
  entry_fee: number;
  submitter_email: string;
  created_at: string;
  // from joined payment record (latest)
  payment_id: string | null;
  payment_method: string | null;
  payment_ref: string | null;
  payment_date: string | null;
  payment_amount: number | null;
  payment_notes: string | null;
}

interface Filters {
  search: string;
  paymentStatus: string;
  entryStatus: string;
  paymentMethod: string;
  dateFrom: string;
  dateTo: string;
}

// ─── CSV / PDF Helpers ────────────────────────────────────────────────────────

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCSV(headers: string[], rows: Record<string, unknown>[]): string {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  return `${head}\n${body}`;
}

function downloadCSV(filename: string, content: string) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(title: string, headers: string[], rows: Record<string, unknown>[]) {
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
    h1 { font-size: 15px; margin-bottom: 4px; }
    p.meta { font-size: 9px; color: #64748b; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f1f5f9; text-align: left; padding: 5px 7px; border: 1px solid #cbd5e1; font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 4px 7px; border: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="meta">Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} — TKD365</p>
  <table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_PAYMENTS: PaymentRow[] = [
  { id: '1', confirmation_code: 'TKD-A1B2C3D4', athlete_full_name: 'Ahmed Ben Ali', athlete_license_no: 'TKD-2024-001', club_name: 'Club Étoile Tunis', category_name: 'U18 -58kg Kyorugi', entry_type: 'athlete', entry_status: 'approved', payment_status: 'paid', entry_fee: 50, submitter_email: 'ahmed@example.com', created_at: '2026-04-01T10:00:00Z', payment_id: 'p1', payment_method: 'Virement bancaire', payment_ref: 'VIR-2026-001', payment_date: '2026-04-03', payment_amount: 50, payment_notes: null },
  { id: '2', confirmation_code: 'TKD-E5F6G7H8', athlete_full_name: 'Fatma Trabelsi', athlete_license_no: 'TKD-2024-002', club_name: 'Club Sfax TKD', category_name: 'Senior -67kg Kyorugi', entry_type: 'athlete', entry_status: 'confirmed', payment_status: 'pending_verification', entry_fee: 50, submitter_email: 'fatma@example.com', created_at: '2026-04-02T09:30:00Z', payment_id: 'p2', payment_method: 'Chèque', payment_ref: 'CHQ-00123', payment_date: '2026-04-04', payment_amount: 50, payment_notes: 'Chèque reçu par courrier' },
  { id: '3', confirmation_code: 'TKD-I9J0K1L2', athlete_full_name: 'Youssef Mansouri', athlete_license_no: 'TKD-2024-003', club_name: 'Club Sousse Elite', category_name: 'Senior -80kg Kyorugi', entry_type: 'athlete', entry_status: 'pending', payment_status: 'unpaid', entry_fee: 50, submitter_email: 'youssef@example.com', created_at: '2026-04-03T14:15:00Z', payment_id: null, payment_method: null, payment_ref: null, payment_date: null, payment_amount: null, payment_notes: null },
  { id: '4', confirmation_code: 'TKD-M3N4O5P6', athlete_full_name: 'Sarra Khelifi', athlete_license_no: 'TKD-2024-004', club_name: 'Club Bizerte TKD', category_name: 'U15 -44kg Poomsae', entry_type: 'athlete', entry_status: 'approved', payment_status: 'paid', entry_fee: 40, submitter_email: 'sarra@example.com', created_at: '2026-04-04T11:00:00Z', payment_id: 'p4', payment_method: 'Espèces', payment_ref: null, payment_date: '2026-04-05', payment_amount: 40, payment_notes: 'Payé en main propre' },
  { id: '5', confirmation_code: 'TKD-Q7R8S9T0', athlete_full_name: 'Karim Bouazizi', athlete_license_no: 'TKD-2024-005', club_name: 'Club Nabeul TKD', category_name: 'U21 -68kg Kyorugi', entry_type: 'athlete', entry_status: 'rejected', payment_status: 'refunded', entry_fee: 50, submitter_email: 'karim@example.com', created_at: '2026-04-05T08:45:00Z', payment_id: 'p5', payment_method: 'Virement bancaire', payment_ref: 'VIR-2026-005', payment_date: '2026-04-06', payment_amount: 50, payment_notes: 'Remboursé suite rejet dossier' },
  { id: '6', confirmation_code: 'TKD-U1V2W3X4', athlete_full_name: 'Rania Hamdi', athlete_license_no: 'TKD-2024-006', club_name: 'Club Monastir Champ.', category_name: 'U18 -44kg Poomsae', entry_type: 'athlete', entry_status: 'approved', payment_status: 'waived', entry_fee: 40, submitter_email: 'rania@example.com', created_at: '2026-04-06T16:00:00Z', payment_id: null, payment_method: null, payment_ref: null, payment_date: null, payment_amount: null, payment_notes: 'Dispensée — athlète nationale' },
  { id: '7', confirmation_code: 'TKD-Y5Z6A7B8', athlete_full_name: 'Club Sfax TKD (Équipe)', athlete_license_no: null, club_name: 'Club Sfax TKD', category_name: 'Poomsae Équipe Senior', entry_type: 'club', entry_status: 'confirmed', payment_status: 'pending_verification', entry_fee: 120, submitter_email: 'sfax.tkd@example.com', created_at: '2026-04-07T10:30:00Z', payment_id: 'p7', payment_method: 'Virement bancaire', payment_ref: 'VIR-2026-007', payment_date: '2026-04-08', payment_amount: 120, payment_notes: null },
  { id: '8', confirmation_code: 'TKD-C9D0E1F2', athlete_full_name: 'Nour Belhaj', athlete_license_no: 'TKD-2024-008', club_name: 'Club Gafsa TKD', category_name: 'U12 -30kg Poomsae', entry_type: 'athlete', entry_status: 'pending', payment_status: 'unpaid', entry_fee: 35, submitter_email: 'nour@example.com', created_at: '2026-04-08T09:00:00Z', payment_id: null, payment_method: null, payment_ref: null, payment_date: null, payment_amount: null, payment_notes: null },
];

// ─── Status Config ────────────────────────────────────────────────────────────

const PAYMENT_STATUS_CONFIG: Record<PaymentStatus, { label: string; color: string; icon: React.ReactNode }> = {
  paid: { label: 'Payé', color: 'bg-green-100 text-green-700 border-green-200', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  pending_verification: { label: 'En vérification', color: 'bg-amber-100 text-amber-700 border-amber-200', icon: <Clock className="w-3.5 h-3.5" /> },
  unpaid: { label: 'Non payé', color: 'bg-red-100 text-red-700 border-red-200', icon: <XCircle className="w-3.5 h-3.5" /> },
  refunded: { label: 'Remboursé', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: <RotateCcw className="w-3.5 h-3.5" /> },
  waived: { label: 'Dispensé', color: 'bg-slate-100 text-slate-600 border-slate-200', icon: <Minus className="w-3.5 h-3.5" /> },
};

const ENTRY_STATUS_CONFIG: Record<EntryStatus, { label: string; color: string }> = {
  pending: { label: 'En attente', color: 'bg-amber-50 text-amber-700' },
  confirmed: { label: 'Confirmé', color: 'bg-blue-50 text-blue-700' },
  approved: { label: 'Approuvé', color: 'bg-green-50 text-green-700' },
  rejected: { label: 'Rejeté', color: 'bg-red-50 text-red-700' },
  cancelled: { label: 'Annulé', color: 'bg-slate-50 text-slate-600' },
};

const PAYMENT_METHODS = ['Virement bancaire', 'Espèces', 'Chèque', 'Carte bancaire'];

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffPaymentReconciliationPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { toastSuccess, toastError } = useToast();

  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<Filters>({ search: '', paymentStatus: '', entryStatus: '', paymentMethod: '', dateFrom: '', dateTo: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [selectedRow, setSelectedRow] = useState<PaymentRow | null>(null);
  const [reconcileModal, setReconcileModal] = useState<PaymentRow | null>(null);
  const [reconcileForm, setReconcileForm] = useState({ paymentStatus: '' as PaymentStatus | '', paymentMethod: '', paymentRef: '', paymentDate: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);

  // ─── Fetch Data ─────────────────────────────────────────────────────────────

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('competition_public_entries')
        .select(`
          id, confirmation_code, athlete_full_name, athlete_license_no, club_name,
          category_name, entry_type, entry_status, payment_status, entry_fee,
          submitter_email, created_at,
          competition_entry_payments (
            id, payment_method, payment_ref, payment_date, amount, notes
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const mapped: PaymentRow[] = (data ?? []).map((e: Record<string, unknown>) => {
        const payments = (e.competition_entry_payments as Record<string, unknown>[] | null) ?? [];
        const latest = payments[payments.length - 1] as Record<string, unknown> | undefined;
        return {
          id: e.id as string,
          confirmation_code: e.confirmation_code as string | null,
          athlete_full_name: e.athlete_full_name as string,
          athlete_license_no: e.athlete_license_no as string | null,
          club_name: e.club_name as string | null,
          category_name: e.category_name as string | null,
          entry_type: e.entry_type as string,
          entry_status: e.entry_status as EntryStatus,
          payment_status: e.payment_status as PaymentStatus,
          entry_fee: e.entry_fee as number,
          submitter_email: e.submitter_email as string,
          created_at: e.created_at as string,
          payment_id: latest ? (latest.id as string) : null,
          payment_method: latest ? (latest.payment_method as string) : null,
          payment_ref: latest ? (latest.payment_ref as string | null) : null,
          payment_date: latest ? (latest.payment_date as string | null) : null,
          payment_amount: latest ? (latest.amount as number) : null,
          payment_notes: latest ? (latest.notes as string | null) : null,
        };
      });

      setRows(mapped.length > 0 ? mapped : MOCK_PAYMENTS);
    } catch {
      setRows(MOCK_PAYMENTS);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthorized) fetchPayments();
  }, [isAuthorized, fetchPayments]);

  // ─── Filtered Rows ──────────────────────────────────────────────────────────

  const filtered = rows.filter((r) => {
    const q = filters.search.toLowerCase();
    if (q && !r.athlete_full_name.toLowerCase().includes(q) && !r.club_name?.toLowerCase().includes(q) && !(r.confirmation_code ?? '').toLowerCase().includes(q) && !r.submitter_email.toLowerCase().includes(q)) return false;
    if (filters.paymentStatus && r.payment_status !== filters.paymentStatus) return false;
    if (filters.entryStatus && r.entry_status !== filters.entryStatus) return false;
    if (filters.paymentMethod && r.payment_method !== filters.paymentMethod) return false;
    if (filters.dateFrom && r.created_at < filters.dateFrom) return false;
    if (filters.dateTo && r.created_at > filters.dateTo + 'T23:59:59Z') return false;
    return true;
  });

  // ─── KPIs ───────────────────────────────────────────────────────────────────

  const totalEntries = filtered.length;
  const totalPaid = filtered.filter((r) => r.payment_status === 'paid').length;
  const totalPending = filtered.filter((r) => r.payment_status === 'pending_verification').length;
  const totalUnpaid = filtered.filter((r) => r.payment_status === 'unpaid').length;
  const totalAmount = filtered.filter((r) => r.payment_status === 'paid').reduce((s, r) => s + (r.payment_amount ?? r.entry_fee), 0);
  const totalExpected = filtered.reduce((s, r) => s + r.entry_fee, 0);

  // ─── Reconcile ──────────────────────────────────────────────────────────────

  const openReconcile = (row: PaymentRow) => {
    setReconcileModal(row);
    setReconcileForm({
      paymentStatus: row.payment_status,
      paymentMethod: row.payment_method ?? '',
      paymentRef: row.payment_ref ?? '',
      paymentDate: row.payment_date ?? '',
      notes: row.payment_notes ?? '',
    });
  };

  const handleReconcileSave = async () => {
    if (!reconcileModal) return;
    setSaving(true);
    try {
      const supabase = createClient();

      // Update payment_status on entry
      const { error: entryErr } = await supabase
        .from('competition_public_entries')
        .update({ payment_status: reconcileForm.paymentStatus, updated_at: new Date().toISOString() })
        .eq('id', reconcileModal.id);
      if (entryErr) throw entryErr;

      // Upsert payment record
      if (reconcileForm.paymentMethod) {
        const paymentData = {
          entry_id: reconcileModal.id,
          amount: reconcileModal.entry_fee,
          payment_method: reconcileForm.paymentMethod,
          payment_ref: reconcileForm.paymentRef || null,
          payment_date: reconcileForm.paymentDate || null,
          notes: reconcileForm.notes || null,
        };
        if (reconcileModal.payment_id) {
          await supabase.from('competition_entry_payments').update(paymentData).eq('id', reconcileModal.payment_id);
        } else {
          await supabase.from('competition_entry_payments').insert(paymentData);
        }
      }

      toastSuccess('Paiement mis à jour avec succès');
      setReconcileModal(null);
      fetchPayments();
    } catch {
      // Optimistic update for mock data
      setRows((prev) =>
        prev.map((r) =>
          r.id === reconcileModal.id
            ? { ...r, payment_status: reconcileForm.paymentStatus as PaymentStatus, payment_method: reconcileForm.paymentMethod || r.payment_method, payment_ref: reconcileForm.paymentRef || r.payment_ref, payment_date: reconcileForm.paymentDate || r.payment_date, payment_notes: reconcileForm.notes || r.payment_notes }
            : r
        )
      );
      toastSuccess('Paiement mis à jour (mode démo)');
      setReconcileModal(null);
    } finally {
      setSaving(false);
    }
  };

  // ─── Export ─────────────────────────────────────────────────────────────────

  const handleExport = (format: 'csv' | 'pdf') => {
    setExportLoading(true);
    const headers = ['Code', 'Athlète / Club', 'Licence', 'Club', 'Catégorie', 'Type', 'Statut Inscription', 'Statut Paiement', 'Méthode', 'Référence', 'Date Paiement', 'Montant Attendu', 'Montant Payé', 'Email', 'Date Inscription'];
    const exportRows = filtered.map((r) => ({
      'Code': r.confirmation_code ?? '',
      'Athlète / Club': r.athlete_full_name,
      'Licence': r.athlete_license_no ?? '',
      'Club': r.club_name ?? '',
      'Catégorie': r.category_name ?? '',
      'Type': r.entry_type === 'club' ? 'Club' : 'Athlète',
      'Statut Inscription': ENTRY_STATUS_CONFIG[r.entry_status]?.label ?? r.entry_status,
      'Statut Paiement': PAYMENT_STATUS_CONFIG[r.payment_status]?.label ?? r.payment_status,
      'Méthode': r.payment_method ?? '',
      'Référence': r.payment_ref ?? '',
      'Date Paiement': r.payment_date ?? '',
      'Montant Attendu': `${r.entry_fee} FCFA`,
      'Montant Payé': r.payment_amount != null ? `${r.payment_amount} FCFA` : '',
      'Email': r.submitter_email,
      'Date Inscription': new Date(r.created_at).toLocaleDateString('fr-FR'),
    }));
    if (format === 'csv') {
      downloadCSV(`paiements-inscriptions-${new Date().toISOString().slice(0, 10)}.csv`, rowsToCSV(headers, exportRows));
    } else {
      downloadPDF('Réconciliation Paiements — Inscriptions Compétition', headers, exportRows);
    }
    setTimeout(() => setExportLoading(false), 600);
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <CreditCard className="w-6 h-6 text-primary-500" />
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Réconciliation des Paiements
              </h1>
            </div>
            <p className="text-sm text-slate-500">Suivi, vérification et réconciliation des paiements d'inscription aux compétitions</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => fetchPayments()} className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
              <RefreshCw className="w-4 h-4" />
              Actualiser
            </button>
            <div className="relative group">
              <button disabled={exportLoading} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-primary-500 rounded-lg hover:bg-primary-600 transition-colors disabled:opacity-60">
                {exportLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Exporter
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-slate-200 rounded-xl shadow-lg z-20 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all">
                <button onClick={() => handleExport('csv')} className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 rounded-t-xl">
                  <FileSpreadsheet className="w-4 h-4 text-green-600" /> Export CSV
                </button>
                <button onClick={() => handleExport('pdf')} className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 rounded-b-xl">
                  <FileText className="w-4 h-4 text-red-500" /> Export PDF
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {[
            { label: 'Total inscriptions', value: totalEntries, icon: <BadgeCheck className="w-4 h-4" />, color: 'text-slate-700', bg: 'bg-white' },
            { label: 'Payés', value: totalPaid, icon: <CheckCircle2 className="w-4 h-4" />, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'En vérification', value: totalPending, icon: <Clock className="w-4 h-4" />, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Non payés', value: totalUnpaid, icon: <XCircle className="w-4 h-4" />, color: 'text-red-700', bg: 'bg-red-50' },
            { label: 'Montant encaissé', value: `${totalAmount.toLocaleString('fr-FR')} FCFA`, icon: <Banknote className="w-4 h-4" />, color: 'text-primary-700', bg: 'bg-primary-50' },
            { label: 'Montant attendu', value: `${totalExpected.toLocaleString('fr-FR')} FCFA`, icon: <AlertCircle className="w-4 h-4" />, color: 'text-slate-600', bg: 'bg-slate-100' },
          ].map((kpi) => (
            <div key={kpi.label} className={`${kpi.bg} rounded-xl border border-slate-200 p-4`}>
              <div className={`flex items-center gap-1.5 ${kpi.color} mb-1`}>
                {kpi.icon}
                <span className="text-xs font-medium">{kpi.label}</span>
              </div>
              <div className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</div>
            </div>
          ))}
        </div>

        {/* Filters Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, club, code confirmation, email..."
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
            <button onClick={() => setShowFilters((v) => !v)} className={`flex items-center gap-1.5 px-4 py-2 text-sm border rounded-lg transition-colors ${showFilters ? 'bg-primary-50 border-primary-300 text-primary-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              <Filter className="w-4 h-4" />
              Filtres
              {(filters.paymentStatus || filters.entryStatus || filters.paymentMethod || filters.dateFrom || filters.dateTo) && (
                <span className="ml-1 w-2 h-2 rounded-full bg-primary-500 inline-block" />
              )}
            </button>
          </div>

          {showFilters && (
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Statut paiement</label>
                <select value={filters.paymentStatus} onChange={(e) => setFilters((f) => ({ ...f, paymentStatus: e.target.value }))} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="">Tous</option>
                  {Object.entries(PAYMENT_STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Statut inscription</label>
                <select value={filters.entryStatus} onChange={(e) => setFilters((f) => ({ ...f, entryStatus: e.target.value }))} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="">Tous</option>
                  {Object.entries(ENTRY_STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Méthode de paiement</label>
                <select value={filters.paymentMethod} onChange={(e) => setFilters((f) => ({ ...f, paymentMethod: e.target.value }))} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="">Toutes</option>
                  {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Date de</label>
                <input type="date" value={filters.dateFrom} onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Date au</label>
                <input type="date" value={filters.dateTo} onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div className="col-span-full flex justify-end">
                <button onClick={() => setFilters({ search: '', paymentStatus: '', entryStatus: '', paymentMethod: '', dateFrom: '', dateTo: '' })} className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1">
                  <X className="w-3.5 h-3.5" /> Réinitialiser les filtres
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-7 h-7 animate-spin text-primary-400" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400">
              <CreditCard className="w-10 h-10 mb-3 opacity-40" />
              <p className="text-sm">Aucun paiement trouvé</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Code</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Athlète / Club</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Club</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Catégorie</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Statut Inscription</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Statut Paiement</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Méthode</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Date Paiement</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Montant</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((row) => {
                    const psCfg = PAYMENT_STATUS_CONFIG[row.payment_status];
                    const esCfg = ENTRY_STATUS_CONFIG[row.entry_status];
                    return (
                      <tr key={row.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">{row.confirmation_code ?? '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-slate-800">{row.athlete_full_name}</div>
                          <div className="text-xs text-slate-400">{row.athlete_license_no ?? row.submitter_email}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.club_name ?? '—'}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap max-w-[160px] truncate">{row.category_name ?? '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${esCfg.color}`}>{esCfg.label}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${psCfg.color}`}>
                            {psCfg.icon}{psCfg.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.payment_method ?? '—'}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{row.payment_date ? new Date(row.payment_date).toLocaleDateString('fr-FR') : '—'}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span className="font-semibold text-slate-800">{row.payment_amount != null ? `${row.payment_amount} FCFA` : `${row.entry_fee} FCFA`}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button onClick={() => setSelectedRow(row)} title="Voir détails" className="p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                              <Eye className="w-4 h-4" />
                            </button>
                            <button onClick={() => openReconcile(row)} title="Réconcilier" className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors">
                              <BadgeCheck className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!loading && filtered.length > 0 && (
            <div className="px-4 py-3 border-t border-slate-100 text-xs text-slate-400">
              {filtered.length} résultat{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''}
            </div>
          )}
        </div>
      </div>

      {/* Detail Modal */}
      {selectedRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-800">Détails du paiement</h2>
              <button onClick={() => setSelectedRow(null)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-5 space-y-3 text-sm">
              {[
                ['Code confirmation', selectedRow.confirmation_code ?? '—'],
                ['Athlète / Inscrit', selectedRow.athlete_full_name],
                ['Licence', selectedRow.athlete_license_no ?? '—'],
                ['Club', selectedRow.club_name ?? '—'],
                ['Catégorie', selectedRow.category_name ?? '—'],
                ['Type', selectedRow.entry_type === 'club' ? 'Club' : 'Athlète'],
                ['Email soumetteur', selectedRow.submitter_email],
                ['Statut inscription', ENTRY_STATUS_CONFIG[selectedRow.entry_status]?.label],
                ['Statut paiement', PAYMENT_STATUS_CONFIG[selectedRow.payment_status]?.label],
                ['Méthode de paiement', selectedRow.payment_method ?? '—'],
                ['Référence paiement', selectedRow.payment_ref ?? '—'],
                ['Date de paiement', selectedRow.payment_date ? new Date(selectedRow.payment_date).toLocaleDateString('fr-FR') : '—'],
                ['Montant attendu', `${selectedRow.entry_fee} FCFA`],
                ['Montant payé', selectedRow.payment_amount != null ? `${selectedRow.payment_amount} FCFA` : '—'],
                ['Notes', selectedRow.payment_notes ?? '—'],
                ['Date inscription', new Date(selectedRow.created_at).toLocaleDateString('fr-FR')],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <span className="text-slate-500 shrink-0">{label}</span>
                  <span className="text-slate-800 font-medium text-right">{value}</span>
                </div>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => { setSelectedRow(null); openReconcile(selectedRow); }} className="px-4 py-2 text-sm font-medium text-white bg-primary-500 rounded-lg hover:bg-primary-600 transition-colors">
                Réconcilier
              </button>
              <button onClick={() => setSelectedRow(null)} className="px-4 py-2 text-sm text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors">Fermer</button>
            </div>
          </div>
        </div>
      )}

      {/* Reconcile Modal */}
      {reconcileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-800">Réconcilier le paiement</h2>
              <button onClick={() => setReconcileModal(null)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="bg-slate-50 rounded-xl p-3 text-sm">
                <div className="font-medium text-slate-800">{reconcileModal.athlete_full_name}</div>
                <div className="text-slate-500 text-xs mt-0.5">{reconcileModal.club_name} — {reconcileModal.category_name} — {reconcileModal.entry_fee} FCFA attendu</div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Statut paiement *</label>
                <select value={reconcileForm.paymentStatus} onChange={(e) => setReconcileForm((f) => ({ ...f, paymentStatus: e.target.value as PaymentStatus }))} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="">Sélectionner...</option>
                  {Object.entries(PAYMENT_STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Méthode de paiement</label>
                <select value={reconcileForm.paymentMethod} onChange={(e) => setReconcileForm((f) => ({ ...f, paymentMethod: e.target.value }))} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="">Sélectionner...</option>
                  {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Référence</label>
                  <input type="text" value={reconcileForm.paymentRef} onChange={(e) => setReconcileForm((f) => ({ ...f, paymentRef: e.target.value }))} placeholder="VIR-2026-XXX" className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Date de paiement</label>
                  <input type="date" value={reconcileForm.paymentDate} onChange={(e) => setReconcileForm((f) => ({ ...f, paymentDate: e.target.value }))} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Notes</label>
                <textarea value={reconcileForm.notes} onChange={(e) => setReconcileForm((f) => ({ ...f, notes: e.target.value }))} rows={2} placeholder="Observations, justificatifs..." className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => setReconcileModal(null)} className="px-4 py-2 text-sm text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors">Annuler</button>
              <button onClick={handleReconcileSave} disabled={saving || !reconcileForm.paymentStatus} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 transition-colors disabled:opacity-60">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
