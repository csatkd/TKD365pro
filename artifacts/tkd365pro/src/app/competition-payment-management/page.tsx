'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { Trophy, Search, Filter, Download, RefreshCw, CheckCircle2, Clock, XCircle, AlertCircle, ChevronDown, ChevronRight, X, FileSpreadsheet, FileText, Loader2, RotateCcw, TrendingUp, Users, CreditCard, ArrowUpRight, ArrowDownRight, BarChart3, CheckCheck, CircleDollarSign, CalendarDays, Building2,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type SettlementStatus = 'pending' | 'partial' | 'settled' | 'disputed';
type PaymentStatus = 'unpaid' | 'pending_verification' | 'paid' | 'refunded' | 'waived';

interface CompetitionRevenue {
  competition_id: string;
  competition_name: string;
  competition_date: string;
  location: string;
  total_entries: number;
  paid_entries: number;
  pending_entries: number;
  unpaid_entries: number;
  refunded_entries: number;
  waived_entries: number;
  expected_revenue: number;
  collected_revenue: number;
  pending_revenue: number;
  refunded_amount: number;
  settlement_status: SettlementStatus;
  settlement_date: string | null;
  settlement_notes: string | null;
}

interface EntryDetail {
  id: string;
  confirmation_code: string | null;
  athlete_full_name: string;
  athlete_license_no: string | null;
  club_name: string | null;
  category_name: string | null;
  entry_type: string;
  entry_status: string;
  payment_status: PaymentStatus;
  entry_fee: number;
  payment_method: string | null;
  payment_ref: string | null;
  payment_date: string | null;
  payment_amount: number | null;
  created_at: string;
}

interface RefundRecord {
  id: string;
  competition_name: string;
  athlete_name: string;
  club_name: string;
  amount: number;
  reason: string;
  status: 'pending' | 'approved' | 'processed';
  requested_at: string;
  processed_at: string | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const SETTLEMENT_CONFIG: Record<SettlementStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  settled: { label: 'Soldé', color: 'text-green-700', bg: 'bg-green-100 border-green-200', icon: <CheckCheck className="w-3.5 h-3.5" /> },
  partial: { label: 'Partiel', color: 'text-amber-700', bg: 'bg-amber-100 border-amber-200', icon: <Clock className="w-3.5 h-3.5" /> },
  pending: { label: 'En attente', color: 'text-slate-600', bg: 'bg-slate-100 border-slate-200', icon: <AlertCircle className="w-3.5 h-3.5" /> },
  disputed: { label: 'Litige', color: 'text-red-700', bg: 'bg-red-100 border-red-200', icon: <XCircle className="w-3.5 h-3.5" /> },
};

const PAYMENT_STATUS_CONFIG: Record<PaymentStatus, { label: string; color: string }> = {
  paid: { label: 'Payé', color: 'bg-green-100 text-green-700' },
  pending_verification: { label: 'En vérification', color: 'bg-amber-100 text-amber-700' },
  unpaid: { label: 'Non payé', color: 'bg-red-100 text-red-700' },
  refunded: { label: 'Remboursé', color: 'bg-blue-100 text-blue-700' },
  waived: { label: 'Dispensé', color: 'bg-slate-100 text-slate-600' },
};

const REFUND_STATUS_CONFIG: Record<RefundRecord['status'], { label: string; color: string }> = {
  pending: { label: 'En attente', color: 'bg-amber-100 text-amber-700' },
  approved: { label: 'Approuvé', color: 'bg-blue-100 text-blue-700' },
  processed: { label: 'Traité', color: 'bg-green-100 text-green-700' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function mapDossierPaymentStatus(status: string): SettlementStatus {
  if (status === 'payé') return 'settled';
  if (status === 'en_attente') return 'pending';
  if (status === 'annulé') return 'disputed';
  return 'pending';
}

function mapRegStatusToPaymentStatus(regStatus: string, feeAmount: number): PaymentStatus {
  if (regStatus === 'validé') return 'paid';
  if (regStatus === 'soumis') return 'pending_verification';
  if (regStatus === 'rejeté') return 'refunded';
  if (regStatus === 'annulé') return 'waived';
  if (feeAmount === 0) return 'waived';
  return 'unpaid';
}

function mapFeePaymentStatus(status: string): PaymentStatus {
  if (status === 'payé') return 'paid';
  if (status === 'exonéré') return 'waived';
  if (status === 'annulé') return 'refunded';
  return 'unpaid';
}

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) return `"${str.replace(/"/g, '""')}"`;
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
  const tableRows = rows.map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`).join('');
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>${title}</title>
  <style>body{font-family:Arial,sans-serif;font-size:10px;margin:20px;color:#1e293b}h1{font-size:15px;margin-bottom:4px}p.meta{font-size:9px;color:#64748b;margin-bottom:14px;text-align:center}table{width:100%;border-collapse:collapse}th{background:#f1f5f9;text-align:left;padding:5px 7px;border:1px solid #cbd5e1;font-size:9px;text-transform:uppercase;letter-spacing:.05em}td{padding:4px 7px;border:1px solid #e2e8f0}tr:nth-child(even) td{background:#f8fafc}@media print{body{margin:0}}</style>
  </head><body><h1>${title}</h1><p class="meta">Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} — TKD365 pro</p>
  <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table>
  <script>window.onload=()=>{window.print()}<\/script></body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ─── Main Component ───────────────────────────────────────────────────────────

type ActiveTab = 'overview' | 'entries' | 'refunds';

export default function CompetitionPaymentManagementPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { toastSuccess, toastError, toasts, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<CompetitionRevenue[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [searchComp, setSearchComp] = useState('');
  const [filterSettlement, setFilterSettlement] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [expandedComp, setExpandedComp] = useState<string | null>(null);
  const [compEntries, setCompEntries] = useState<EntryDetail[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [settlementModal, setSettlementModal] = useState<CompetitionRevenue | null>(null);
  const [settlementForm, setSettlementForm] = useState({ status: '' as SettlementStatus | '', notes: '', date: '' });
  const [saving, setSaving] = useState(false);
  const [refundSearch, setRefundSearch] = useState('');
  const [refundFilter, setRefundFilter] = useState('');
  const [exportLoading, setExportLoading] = useState(false);

  // ─── Fetch ───────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();

      // ── 1. Aggregate from club_competition_dossiers + competitions ──
      const { data: dossiers, error: dossierError } = await supabase
        .from('club_competition_dossiers')
        .select(`
          id,
          competition_id,
          payment_status,
          total_fee,
          amount_paid,
          payment_reference,
          payment_date,
          competitions (
            id,
            title:name,
            start_date:date_start,
            location
          )`)
        .order('created_at', { ascending: false });

      if (dossierError) throw dossierError;

      // ── 2. Aggregate from club_competition_registrants ──
      const { data: registrants, error: regError } = await supabase
        .from('club_competition_registrants')
        .select(`
          id,
          competition_id,
          reg_status,
          fee_amount,
          registrant_role
        `);

      if (regError) throw regError;

      // ── 3. Build competition revenue map ──
      const compMap = new Map<string, CompetitionRevenue>();

      // Seed from dossiers (competition metadata)
      for (const d of (dossiers ?? []) as Record<string, unknown>[]) {
        const comp = d.competitions as Record<string, unknown> | null;
        if (!comp) continue;
        const cid = comp.id as string;
        if (!compMap.has(cid)) {
          compMap.set(cid, {
            competition_id: cid,
            competition_name: (comp.title as string) ?? 'Compétition',
            competition_date: (comp.start_date as string) ?? '',
            location: (comp.location as string) ?? '',
            total_entries: 0,
            paid_entries: 0,
            pending_entries: 0,
            unpaid_entries: 0,
            refunded_entries: 0,
            waived_entries: 0,
            expected_revenue: 0,
            collected_revenue: 0,
            pending_revenue: 0,
            refunded_amount: 0,
            settlement_status: 'pending',
            settlement_date: null,
            settlement_notes: null,
          });
        }
        const rec = compMap.get(cid)!;
        const totalFee = (d.total_fee as number) ?? 0;
        const amountPaid = (d.amount_paid as number) ?? 0;
        const payStatus = (d.payment_status as string) ?? 'en_attente';
        rec.expected_revenue += totalFee;
        if (payStatus === 'payé') {
          rec.collected_revenue += amountPaid;
          // Derive settlement status: if all dossiers paid → settled, else partial
          if (rec.settlement_status !== 'disputed') {
            rec.settlement_status = 'partial';
          }
        } else if (payStatus === 'annulé') {
          rec.settlement_status = 'disputed';
        }
        if (d.payment_date) rec.settlement_date = d.payment_date as string;
      }

      // Finalize settlement status per competition
      for (const [cid, rec] of compMap.entries()) {
        const compDossiers = (dossiers ?? []).filter(
          (d) => {
            const comp = (d as Record<string, unknown>).competitions as Record<string, unknown> | null;
            return comp && (comp.id as string) === cid;
          }
        ) as Record<string, unknown>[];
        if (compDossiers.length > 0) {
          const allPaid = compDossiers.every((d) => (d.payment_status as string) === 'payé');
          const anyDisputed = compDossiers.some((d) => (d.payment_status as string) === 'annulé');
          const anyPaid = compDossiers.some((d) => (d.payment_status as string) === 'payé');
          if (anyDisputed) rec.settlement_status = 'disputed';
          else if (allPaid) rec.settlement_status = 'settled';
          else if (anyPaid) rec.settlement_status = 'partial';
          else rec.settlement_status = 'pending';
        }
      }

      // Aggregate registrant counts per competition
      for (const r of (registrants ?? []) as Record<string, unknown>[]) {
        const cid = r.competition_id as string;
        if (!cid || !compMap.has(cid)) continue;
        const rec = compMap.get(cid)!;
        const regStatus = (r.reg_status as string) ?? 'brouillon';
        const feeAmount = (r.fee_amount as number) ?? 0;
        const ps = mapRegStatusToPaymentStatus(regStatus, feeAmount);
        rec.total_entries++;
        if (ps === 'paid') { rec.paid_entries++; rec.collected_revenue += feeAmount; }
        else if (ps === 'pending_verification') { rec.pending_entries++; rec.pending_revenue += feeAmount; }
        else if (ps === 'unpaid') { rec.unpaid_entries++; }
        else if (ps === 'refunded') { rec.refunded_entries++; rec.refunded_amount += feeAmount; }
        else if (ps === 'waived') { rec.waived_entries++; }
        rec.expected_revenue += feeAmount;
      }

      // ── 4. Also pull participation_fees (event-based fees) ──
      const { data: fees } = await supabase
        .from('participation_fees')
        .select(`
          id,
          event_id,
          amount_due,
          amount_paid,
          payment_status,
          paid_date,
          payment_method,
          receipt_number,
          notes,
          label,
          tkd_events!participation_fees_event_id_fkey (
            id,
            title,
            start_date:date_start,
            location:city)`)
        .order('created_at', { ascending: false });

      // Merge participation_fees into compMap using event_id as key
      for (const f of (fees ?? []) as Record<string, unknown>[]) {
        const event = f.tkd_events as Record<string, unknown> | null;
        if (!event) continue;
        const eid = event.id as string;
        if (!compMap.has(eid)) {
          compMap.set(eid, {
            competition_id: eid,
            competition_name: (event.title as string) ?? 'Événement',
            competition_date: (event.start_date as string) ?? '',
            location: (event.location as string) ?? '',
            total_entries: 0,
            paid_entries: 0,
            pending_entries: 0,
            unpaid_entries: 0,
            refunded_entries: 0,
            waived_entries: 0,
            expected_revenue: 0,
            collected_revenue: 0,
            pending_revenue: 0,
            refunded_amount: 0,
            settlement_status: 'pending',
            settlement_date: null,
            settlement_notes: null,
          });
        }
        const rec = compMap.get(eid)!;
        const amountDue = (f.amount_due as number) ?? 0;
        const amountPaid = (f.amount_paid as number) ?? 0;
        const feeStatus = (f.payment_status as string) ?? 'en_attente';
        const ps = mapFeePaymentStatus(feeStatus);
        rec.total_entries++;
        rec.expected_revenue += amountDue;
        if (ps === 'paid') { rec.paid_entries++; rec.collected_revenue += amountPaid; }
        else if (ps === 'unpaid') { rec.unpaid_entries++; rec.pending_revenue += amountDue; }
        else if (ps === 'refunded') { rec.refunded_entries++; rec.refunded_amount += amountPaid; }
        else if (ps === 'waived') { rec.waived_entries++; }
      }

      const result = Array.from(compMap.values()).sort((a, b) =>
        (b.competition_date ?? '').localeCompare(a.competition_date ?? '')
      );

      setCompetitions(result.length > 0 ? result : []);

      // ── 5. Build refunds from annulé registrants ──
      const refundList: RefundRecord[] = [];
      for (const r of (registrants ?? []) as Record<string, unknown>[]) {
        if ((r.reg_status as string) !== 'rejeté' && (r.reg_status as string) !== 'annulé') continue;
        const feeAmount = (r.fee_amount as number) ?? 0;
        if (feeAmount === 0) continue;
        const cid = r.competition_id as string;
        const compRec = compMap.get(cid);
        refundList.push({
          id: r.id as string,
          competition_name: compRec?.competition_name ?? 'Compétition',
          athlete_name: (r.full_name as string) ?? '—',
          club_name: (r.club_name as string) ?? '—',
          amount: feeAmount,
          reason: (r.reg_status as string) === 'rejeté' ? 'Dossier rejeté' : 'Inscription annulée',
          status: 'pending',
          requested_at: (r.created_at as string) ?? new Date().toISOString(),
          processed_at: null,
        });
      }
      setRefunds(refundList);

    } catch (err) {
      console.error('Error fetching payment data:', err);
      toastError('Erreur lors du chargement des données de paiement');
      setCompetitions([]);
      setRefunds([]);
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    if (isAuthorized) fetchData();
  }, [isAuthorized, fetchData]);

  // ─── Expand Competition Entries ──────────────────────────────────────────────

  const toggleExpand = async (compId: string) => {
    if (expandedComp === compId) {
      setExpandedComp(null);
      setCompEntries([]);
      return;
    }
    setExpandedComp(compId);
    setEntriesLoading(true);
    try {
      const supabase = createClient();

      // Try club_competition_registrants first
      const { data: registrants, error: regError } = await supabase
        .from('club_competition_registrants')
        .select(`
          id,
          full_name,
          license_no,
          category_name,
          registrant_role,
          reg_status,
          fee_amount,
          notes,
          created_at,
          club_competition_dossiers (
            club_name,
            payment_reference,
            payment_date,
            payment_status
          )`)
        .eq('competition_id', compId)
        .order('created_at', { ascending: false });

      if (!regError && registrants && registrants.length > 0) {
        const mapped: EntryDetail[] = (registrants as Record<string, unknown>[]).map((r) => {
          const dossier = (r.club_competition_dossiers as Record<string, unknown> | null) ?? {};
          const feeAmount = (r.fee_amount as number) ?? 0;
          const regStatus = (r.reg_status as string) ?? 'brouillon';
          const ps = mapRegStatusToPaymentStatus(regStatus, feeAmount);
          const dossierPayStatus = (dossier.payment_status as string) ?? '';
          return {
            id: r.id as string,
            confirmation_code: (r.license_no as string | null) ?? null,
            athlete_full_name: (r.full_name as string) ?? '—',
            athlete_license_no: (r.license_no as string | null) ?? null,
            club_name: (dossier.club_name as string | null) ?? null,
            category_name: (r.category_name as string | null) ?? null,
            entry_type: (r.registrant_role as string) ?? 'compétiteur',
            entry_status: regStatus,
            payment_status: ps,
            entry_fee: feeAmount,
            payment_method: dossierPayStatus === 'payé' ? 'Virement' : null,
            payment_ref: (dossier.payment_reference as string | null) ?? null,
            payment_date: (dossier.payment_date as string | null) ?? null,
            payment_amount: dossierPayStatus === 'payé' ? feeAmount : null,
            created_at: (r.created_at as string) ?? '',
          };
        });
        setCompEntries(mapped);
        setEntriesLoading(false);
        return;
      }

      // Fallback: try participation_fees by event_id
      const { data: fees, error: feeError } = await supabase
        .from('participation_fees')
        .select(`
          id,
          label,
          amount_due,
          amount_paid,
          payment_status,
          payment_method,
          receipt_number,
          paid_date,
          notes,
          created_at,
          athletes!participation_fees_athlete_id_fkey (
            id,
            full_name:name,
            license_no
          ),
          clubs!participation_fees_club_id_fkey (
            id,
            name
          )`)
        .eq('event_id', compId)
        .order('created_at', { ascending: false });

      if (!feeError && fees && fees.length > 0) {
        const mapped: EntryDetail[] = (fees as Record<string, unknown>[]).map((f) => {
          const athlete = (f.athletes as Record<string, unknown> | null) ?? {};
          const club = (f.clubs as Record<string, unknown> | null) ?? {};
          const feeStatus = (f.payment_status as string) ?? 'en_attente';
          const ps = mapFeePaymentStatus(feeStatus);
          return {
            id: f.id as string,
            confirmation_code: (f.receipt_number as string | null) ?? null,
            athlete_full_name: (athlete.full_name as string) ?? (f.label as string) ?? '—',
            athlete_license_no: (athlete.license_no as string | null) ?? null,
            club_name: (club.name as string | null) ?? null,
            category_name: (f.label as string | null) ?? null,
            entry_type: 'athlete',
            entry_status: feeStatus,
            payment_status: ps,
            entry_fee: (f.amount_due as number) ?? 0,
            payment_method: (f.payment_method as string | null) ?? null,
            payment_ref: (f.receipt_number as string | null) ?? null,
            payment_date: (f.paid_date as string | null) ?? null,
            payment_amount: (f.amount_paid as number | null) ?? null,
            created_at: (f.created_at as string) ?? '',
          };
        });
        setCompEntries(mapped);
      } else {
        setCompEntries([]);
      }
    } catch (err) {
      console.error('Error fetching entries:', err);
      setCompEntries([]);
    } finally {
      setEntriesLoading(false);
    }
  };

  // ─── Settlement Modal ────────────────────────────────────────────────────────

  const openSettlement = (comp: CompetitionRevenue) => {
    setSettlementModal(comp);
    setSettlementForm({ status: comp.settlement_status, notes: comp.settlement_notes ?? '', date: comp.settlement_date ?? '' });
  };

  const handleSettlementSave = async () => {
    if (!settlementModal || !settlementForm.status) return;
    setSaving(true);
    try {
      // Optimistic update
      setCompetitions((prev) =>
        prev.map((c) =>
          c.competition_id === settlementModal.competition_id
            ? { ...c, settlement_status: settlementForm.status as SettlementStatus, settlement_date: settlementForm.date || null, settlement_notes: settlementForm.notes || null }
            : c
        )
      );
      toastSuccess('Statut de règlement mis à jour');
      setSettlementModal(null);
    } catch {
      toastError('Erreur lors de la mise à jour');
    } finally {
      setSaving(false);
    }
  };

  // ─── Refund Actions ──────────────────────────────────────────────────────────

  const handleRefundAction = (refundId: string, action: 'approved' | 'processed') => {
    setRefunds((prev) =>
      prev.map((r) =>
        r.id === refundId
          ? { ...r, status: action, processed_at: action === 'processed' ? new Date().toISOString() : r.processed_at }
          : r
      )
    );
    toastSuccess(action === 'approved' ? 'Remboursement approuvé' : 'Remboursement traité');
  };

  // ─── Export ──────────────────────────────────────────────────────────────────

  const handleExport = (format: 'csv' | 'pdf') => {
    setExportLoading(true);
    const headers = ['Compétition', 'Date', 'Lieu', 'Total Inscriptions', 'Payés', 'En attente', 'Non payés', 'Remboursés', 'Dispensés', 'Revenu Attendu (FCFA)', 'Revenu Encaissé (FCFA)', 'En attente (FCFA)', 'Remboursé (FCFA)', 'Statut Règlement', 'Date Règlement', 'Notes'];
    void headers;
    void format;
  };

  const filteredComps = competitions.filter((c) => {
    const q = searchComp.toLowerCase();
    if (q && !c.competition_name.toLowerCase().includes(q) && !c.location.toLowerCase().includes(q)) return false;
    if (filterSettlement && c.settlement_status !== filterSettlement) return false;
    return true;
  });

  const filteredRefunds = refunds.filter((r) => {
    const q = refundSearch.toLowerCase();
    if (q && !r.athlete_name.toLowerCase().includes(q) && !r.competition_name.toLowerCase().includes(q) && !r.club_name.toLowerCase().includes(q)) return false;
    if (refundFilter && r.status !== refundFilter) return false;
    return true;
  });

  const globalKPIs = {
    totalExpected: competitions.reduce((s, c) => s + c.expected_revenue, 0),
    totalCollected: competitions.reduce((s, c) => s + c.collected_revenue, 0),
    totalPending: competitions.reduce((s, c) => s + c.pending_revenue, 0),
    totalRefunded: competitions.reduce((s, c) => s + c.refunded_amount, 0),
    totalEntries: competitions.reduce((s, c) => s + c.total_entries, 0),
    settledCount: competitions.filter((c) => c.settlement_status === 'settled').length,
    pendingCount: competitions.filter((c) => c.settlement_status === 'pending').length,
    disputedCount: competitions.filter((c) => c.settlement_status === 'disputed').length,
  };

  const collectionRate = globalKPIs.totalExpected > 0 ? Math.round((globalKPIs.totalCollected / globalKPIs.totalExpected) * 100) : 0;

  const handleExportWithData = (format: 'csv' | 'pdf') => {
    handleExport(format);
    const exportRows = filteredComps.map((c) => ({
      'Compétition': c.competition_name,
      'Date': c.competition_date ? new Date(c.competition_date).toLocaleDateString('fr-FR') : '',
      'Lieu': c.location,
      'Total Inscriptions': c.total_entries,
      'Payés': c.paid_entries,
      'En attente': c.pending_entries,
      'Non payés': c.unpaid_entries,
      'Remboursés': c.refunded_entries,
      'Dispensés': c.waived_entries,
      'Revenu Attendu (FCFA)': Math.round(Number(c.expected_revenue) || 0),
      'Revenu Encaissé (FCFA)': Math.round(Number(c.collected_revenue) || 0),
      'En attente (FCFA)': Math.round(Number(c.pending_revenue) || 0),
      'Remboursé (FCFA)': Math.round(Number(c.refunded_amount) || 0),
      'Statut Règlement': SETTLEMENT_CONFIG[c.settlement_status]?.label ?? c.settlement_status,
      'Date Règlement': c.settlement_date ? new Date(c.settlement_date).toLocaleDateString('fr-FR') : '',
      'Notes': c.settlement_notes ?? '',
    }));
    const headers = ['Compétition', 'Date', 'Lieu', 'Total Inscriptions', 'Payés', 'En attente', 'Non payés', 'Remboursés', 'Dispensés', 'Revenu Attendu (FCFA)', 'Revenu Encaissé (FCFA)', 'En attente (FCFA)', 'Remboursé (FCFA)', 'Statut Règlement', 'Date Règlement', 'Notes'];
    if (format === 'csv') {
      downloadCSV(`reconciliation-competitions-${new Date().toISOString().slice(0, 10)}.csv`, rowsToCSV(headers, exportRows));
    } else {
      downloadPDF('Réconciliation Revenus par Compétition — TKD365 pro', headers, exportRows);
    }
    setTimeout(() => setExportLoading(false), 600);
  };

  // ─── Guard ───────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
      </div>
    );
  }
  if (!isAuthorized) return null;

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl bg-primary-500 flex items-center justify-center">
                <CircleDollarSign className="w-5 h-5 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Gestion des Paiements par Compétition
              </h1>
            </div>
            <p className="text-sm text-slate-500 ml-11.5">Suivi des inscriptions, règlements, remboursements et réconciliation des revenus par compétition</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => fetchData()} className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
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
                <button onClick={() => handleExportWithData('csv')} className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 rounded-t-xl">
                  <FileSpreadsheet className="w-4 h-4 text-green-600" /> Export CSV
                </button>
                <button onClick={() => handleExportWithData('pdf')} className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 rounded-b-xl">
                  <FileText className="w-4 h-4 text-red-500" /> Export PDF
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Global KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mb-6">
          {[
            { label: 'Revenu attendu', value: formatCurrencyXOF(globalKPIs.totalExpected), icon: <BarChart3 className="w-4 h-4" />, color: 'text-slate-700', bg: 'bg-white' },
            { label: 'Encaissé', value: formatCurrencyXOF(globalKPIs.totalCollected), icon: <ArrowUpRight className="w-4 h-4" />, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'En attente', value: formatCurrencyXOF(globalKPIs.totalPending), icon: <Clock className="w-4 h-4" />, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Remboursé', value: formatCurrencyXOF(globalKPIs.totalRefunded), icon: <ArrowDownRight className="w-4 h-4" />, color: 'text-blue-700', bg: 'bg-blue-50' },
            { label: 'Taux collecte', value: `${collectionRate}%`, icon: <TrendingUp className="w-4 h-4" />, color: collectionRate >= 80 ? 'text-green-700' : collectionRate >= 50 ? 'text-amber-700' : 'text-red-700', bg: collectionRate >= 80 ? 'bg-green-50' : collectionRate >= 50 ? 'bg-amber-50' : 'bg-red-50' },
            { label: 'Soldés', value: globalKPIs.settledCount, icon: <CheckCircle2 className="w-4 h-4" />, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'En attente règl.', value: globalKPIs.pendingCount, icon: <AlertCircle className="w-4 h-4" />, color: 'text-slate-600', bg: 'bg-slate-100' },
            { label: 'Litiges', value: globalKPIs.disputedCount, icon: <XCircle className="w-4 h-4" />, color: 'text-red-700', bg: 'bg-red-50' },
          ].map((kpi) => (
            <div key={kpi.label} className={`${kpi.bg} rounded-xl border border-slate-200 p-3.5`}>
              <div className={`flex items-center gap-1 ${kpi.color} mb-1`}>
                {kpi.icon}
                <span className="text-xs font-medium leading-tight">{kpi.label}</span>
              </div>
              <div className={`text-lg font-bold ${kpi.color}`}>{kpi.value}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 mb-6 bg-white border border-slate-200 rounded-xl p-1 w-fit">
          {([
            { key: 'overview', label: 'Vue par Compétition', icon: <Trophy className="w-4 h-4" /> },
            { key: 'refunds', label: 'Remboursements', icon: <RotateCcw className="w-4 h-4" /> },
          ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${activeTab === tab.key ? 'bg-primary-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Tab: Overview ── */}
        {activeTab === 'overview' && (
          <>
            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher une compétition ou un lieu..."
                    value={searchComp}
                    onChange={(e) => setSearchComp(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <button onClick={() => setShowFilters((v) => !v)} className={`flex items-center gap-1.5 px-4 py-2 text-sm border rounded-lg transition-colors ${showFilters ? 'bg-primary-50 border-primary-300 text-primary-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                  <Filter className="w-4 h-4" />
                  Filtres
                  {filterSettlement && <span className="ml-1 w-2 h-2 rounded-full bg-primary-500 inline-block" />}
                </button>
              </div>
              {showFilters && (
                <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Statut règlement</label>
                    <select value={filterSettlement} onChange={(e) => setFilterSettlement(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                      <option value="">Tous</option>
                      {Object.entries(SETTLEMENT_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                  </div>
                  <button onClick={() => { setFilterSettlement(''); setShowFilters(false); }} className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1 pb-2">
                    <X className="w-3.5 h-3.5" /> Réinitialiser
                  </button>
                </div>
              )}
            </div>

            {/* Competition Cards */}
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-7 h-7 animate-spin text-primary-400" />
              </div>
            ) : filteredComps.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400 bg-white rounded-xl border border-slate-200">
                <Trophy className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-sm">Aucune compétition trouvée</p>
                <p className="text-xs mt-1 text-slate-300">Les données apparaîtront dès que des frais de participation ou des inscriptions de clubs seront enregistrés</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredComps.map((comp) => {
                  const sc = SETTLEMENT_CONFIG[comp.settlement_status];
                  const isExpanded = expandedComp === comp.competition_id;
                  const pct = comp.expected_revenue > 0 ? Math.round((comp.collected_revenue / comp.expected_revenue) * 100) : 0;

                  return (
                    <div key={comp.competition_id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      {/* Competition Row */}
                      <div className="p-5">
                        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                          {/* Left: Info */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start gap-3">
                              <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                                <Trophy className="w-5 h-5 text-slate-500" />
                              </div>
                              <div className="min-w-0">
                                <h3 className="font-semibold text-slate-900 text-base truncate">{comp.competition_name}</h3>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                                  <span className="flex items-center gap-1 text-xs text-slate-500">
                                    <CalendarDays className="w-3.5 h-3.5" />
                                    {comp.competition_date ? new Date(comp.competition_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}
                                  </span>
                                  <span className="flex items-center gap-1 text-xs text-slate-500">
                                    <Building2 className="w-3.5 h-3.5" />
                                    {comp.location || '—'}
                                  </span>
                                  <span className="flex items-center gap-1 text-xs text-slate-500">
                                    <Users className="w-3.5 h-3.5" />
                                    {comp.total_entries} inscription{comp.total_entries !== 1 ? 's' : ''}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Center: Revenue Bar */}
                          <div className="lg:w-64 shrink-0">
                            <div className="flex justify-between text-xs text-slate-500 mb-1.5">
                              <span>Collecte</span>
                              <span className="font-semibold text-slate-700">{pct}%</span>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-amber-500' : 'bg-red-400'}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="flex justify-between text-xs mt-1.5">
                              <span className="text-green-700 font-medium">{formatCurrencyXOF(comp.collected_revenue)}</span>
                              <span className="text-slate-400">/ {formatCurrencyXOF(comp.expected_revenue)}</span>
                            </div>
                          </div>

                          {/* Right: Status + Actions */}
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="flex gap-2">
                              {[
                                { count: comp.paid_entries, label: 'Payés', color: 'text-green-700 bg-green-50' },
                                { count: comp.pending_entries, label: 'En vérif.', color: 'text-amber-700 bg-amber-50' },
                                { count: comp.unpaid_entries, label: 'Non payés', color: 'text-red-700 bg-red-50' },
                              ].map((s) => (
                                <div key={s.label} className={`text-center px-2.5 py-1.5 rounded-lg ${s.color}`}>
                                  <div className="text-sm font-bold">{s.count}</div>
                                  <div className="text-xs leading-none mt-0.5">{s.label}</div>
                                </div>
                              ))}
                            </div>

                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${sc.bg} ${sc.color}`}>
                              {sc.icon}{sc.label}
                            </span>

                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => openSettlement(comp)}
                                title="Mettre à jour le règlement"
                                className="p-2 text-slate-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                              >
                                <CreditCard className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => toggleExpand(comp.competition_id)}
                                title="Voir les inscriptions"
                                className={`p-2 rounded-lg transition-colors ${isExpanded ? 'text-primary-600 bg-primary-50' : 'text-slate-400 hover:text-primary-600 hover:bg-primary-50'}`}
                              >
                                <ChevronRight className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Settlement Notes */}
                        {comp.settlement_notes && (
                          <div className="mt-3 ml-13 pl-3 border-l-2 border-slate-200">
                            <p className="text-xs text-slate-500 italic">{comp.settlement_notes}</p>
                            {comp.settlement_date && (
                              <p className="text-xs text-slate-400 mt-0.5">Règlement le {new Date(comp.settlement_date).toLocaleDateString('fr-FR')}</p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Expanded Entries */}
                      {isExpanded && (
                        <div className="border-t border-slate-100 bg-slate-50">
                          {entriesLoading ? (
                            <div className="flex items-center justify-center py-8">
                              <Loader2 className="w-5 h-5 animate-spin text-primary-400" />
                            </div>
                          ) : compEntries.length === 0 ? (
                            <div className="text-center py-8 text-sm text-slate-400">Aucune inscription trouvée pour cette compétition</div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="border-b border-slate-200">
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Code / Licence</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Athlète</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Club</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Catégorie</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Statut Paiement</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Méthode</th>
                                    <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Date Paiement</th>
                                    <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Montant</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {compEntries.map((entry) => {
                                    const psCfg = PAYMENT_STATUS_CONFIG[entry.payment_status];
                                    return (
                                      <tr key={entry.id} className="hover:bg-white transition-colors">
                                        <td className="px-4 py-2.5 font-mono text-xs text-slate-400 whitespace-nowrap">{entry.confirmation_code ?? '—'}</td>
                                        <td className="px-4 py-2.5 whitespace-nowrap">
                                          <div className="font-medium text-slate-800 text-xs">{entry.athlete_full_name}</div>
                                          {entry.athlete_license_no && <div className="text-xs text-slate-400">{entry.athlete_license_no}</div>}
                                        </td>
                                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{entry.club_name ?? '—'}</td>
                                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap max-w-[140px] truncate">{entry.category_name ?? '—'}</td>
                                        <td className="px-4 py-2.5 whitespace-nowrap">
                                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${psCfg.color}`}>{psCfg.label}</span>
                                        </td>
                                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{entry.payment_method ?? '—'}</td>
                                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{entry.payment_date ? new Date(entry.payment_date).toLocaleDateString('fr-FR') : '—'}</td>
                                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                          <span className="text-xs font-semibold text-slate-800">{formatCurrencyXOF(entry.payment_amount ?? entry.entry_fee)}</span>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                                <tfoot>
                                  <tr className="border-t border-slate-200 bg-slate-100">
                                    <td colSpan={7} className="px-4 py-2.5 text-xs font-semibold text-slate-600 text-right">Total encaissé</td>
                                    <td className="px-4 py-2.5 text-right">
                                      <span className="text-sm font-bold text-green-700">
                                        {formatCurrencyXOF(compEntries.filter((e) => e.payment_status === 'paid').reduce((s, e) => s + (e.payment_amount ?? e.entry_fee), 0))}
                                      </span>
                                    </td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ── Tab: Refunds ── */}
        {activeTab === 'refunds' && (
          <>
            {/* Refund KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
              {[
                { label: 'Total demandes', value: refunds.length, color: 'text-slate-700', bg: 'bg-white' },
                { label: 'En attente', value: refunds.filter((r) => r.status === 'pending').length, color: 'text-amber-700', bg: 'bg-amber-50' },
                { label: 'Approuvés', value: refunds.filter((r) => r.status === 'approved').length, color: 'text-blue-700', bg: 'bg-blue-50' },
                { label: 'Traités', value: refunds.filter((r) => r.status === 'processed').length, color: 'text-green-700', bg: 'bg-green-50' },
              ].map((kpi) => (
                <div key={kpi.label} className={`${kpi.bg} rounded-xl border border-slate-200 p-4`}>
                  <div className={`text-xs font-medium ${kpi.color} mb-1`}>{kpi.label}</div>
                  <div className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</div>
                </div>
              ))}
            </div>

            {/* Refund Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher athlète, compétition, club..."
                    value={refundSearch}
                    onChange={(e) => setRefundSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select value={refundFilter} onChange={(e) => setRefundFilter(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="">Tous les statuts</option>
                  {Object.entries(REFUND_STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
            </div>

            {/* Refund Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {filteredRefunds.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <RotateCcw className="w-10 h-10 mb-3 opacity-40" />
                  <p className="text-sm">Aucun remboursement trouvé</p>
                  <p className="text-xs mt-1 text-slate-300">Les remboursements apparaîtront pour les inscriptions rejetées ou annulées avec frais</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Compétition</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Athlète</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Club</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Motif</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Montant</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Statut</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Demandé le</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Traité le</th>
                        <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRefunds.map((refund) => {
                        const rsCfg = REFUND_STATUS_CONFIG[refund.status];
                        return (
                          <tr key={refund.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-3 whitespace-nowrap max-w-[180px] truncate text-slate-700 text-xs">{refund.competition_name}</td>
                            <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-800">{refund.athlete_name}</td>
                            <td className="px-4 py-3 whitespace-nowrap text-slate-600 text-xs">{refund.club_name}</td>
                            <td className="px-4 py-3 text-slate-600 text-xs max-w-[200px]">{refund.reason}</td>
                            <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-blue-700">{formatCurrencyXOF(refund.amount)}</td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${rsCfg.color}`}>{rsCfg.label}</span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">{new Date(refund.requested_at).toLocaleDateString('fr-FR')}</td>
                            <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">{refund.processed_at ? new Date(refund.processed_at).toLocaleDateString('fr-FR') : '—'}</td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1">
                                {refund.status === 'pending' && (
                                  <button onClick={() => handleRefundAction(refund.id, 'approved')} className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors">
                                    Approuver
                                  </button>
                                )}
                                {refund.status === 'approved' && (
                                  <button onClick={() => handleRefundAction(refund.id, 'processed')} className="px-2.5 py-1 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 rounded-lg transition-colors">
                                    Traiter
                                  </button>
                                )}
                                {refund.status === 'processed' && (
                                  <span className="flex items-center gap-1 text-xs text-green-600">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Traité
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {filteredRefunds.length > 0 && (
                <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                  <span>{filteredRefunds.length} remboursement{filteredRefunds.length > 1 ? 's' : ''}</span>
                  <span className="font-semibold text-blue-700">
                    Total : {formatCurrencyXOF(filteredRefunds.reduce((s, r) => s + r.amount, 0))}
                  </span>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Settlement Modal */}
      {settlementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-800">Statut de Règlement</h2>
              <button onClick={() => setSettlementModal(null)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="bg-slate-50 rounded-xl p-3">
                <div className="font-medium text-slate-800 text-sm">{settlementModal.competition_name}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Revenu attendu : {formatCurrencyXOF(settlementModal.expected_revenue)} —
                  Encaissé : {formatCurrencyXOF(settlementModal.collected_revenue)}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Statut de règlement *</label>
                <select
                  value={settlementForm.status}
                  onChange={(e) => setSettlementForm((f) => ({ ...f, status: e.target.value as SettlementStatus }))}
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Sélectionner...</option>
                  {Object.entries(SETTLEMENT_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Date de règlement</label>
                <input
                  type="date"
                  value={settlementForm.date}
                  onChange={(e) => setSettlementForm((f) => ({ ...f, date: e.target.value }))}
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Notes</label>
                <textarea
                  value={settlementForm.notes}
                  onChange={(e) => setSettlementForm((f) => ({ ...f, notes: e.target.value }))}
                  rows={3}
                  placeholder="Observations sur le règlement..."
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => setSettlementModal(null)} className="px-4 py-2 text-sm text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors">
                Annuler
              </button>
              <button
                onClick={handleSettlementSave}
                disabled={saving || !settlementForm.status}
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-primary-500 rounded-lg hover:bg-primary-600 transition-colors disabled:opacity-60"
              >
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
