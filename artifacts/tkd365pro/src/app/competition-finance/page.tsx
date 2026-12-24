'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { DollarSign, Building2, Trophy, FileText, TrendingUp, Search, RefreshCw, Download, Plus, Pencil, CheckCircle2, Clock, AlertCircle, Ban, X, Loader2, BarChart3, CreditCard, Send, Wallet, CircleDollarSign, CheckCheck,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'frais' | 'paiements' | 'factures' | 'rapports';
type InvoiceStatus = 'brouillon' | 'envoyée' | 'payée' | 'en_retard' | 'annulée';
type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'annulé';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  location: string;
  status: string;
}

interface Club {
  id: string;
  name: string;
  code: string;
}

interface ParticipationFee {
  id: string;
  event_id: string | null;
  athlete_id: string | null;
  club_id: string | null;
  fee_type: string;
  label: string;
  amount_due: number;
  amount_paid: number;
  payment_status: PaymentStatus;
  due_date: string | null;
  paid_date: string | null;
  payment_method: string | null;
  receipt_number: string | null;
  notes: string | null;
  created_at: string;
  // joined
  athlete_full_name?: string;
  club_name?: string;
  event_title?: string;
}

interface Invoice {
  id: string;
  invoice_number: string;
  competition_id: string | null;
  club_id: string | null;
  issue_date: string;
  due_date: string | null;
  athlete_count: number;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  amount_paid: number;
  invoice_status: InvoiceStatus;
  payment_method: string | null;
  payment_date: string | null;
  payment_ref: string | null;
  notes: string | null;
  created_at: string;
  // joined
  competition_name?: string;
  club_name?: string;
}

interface CompetitionSummary {
  competition_id: string;
  competition_name: string;
  competition_date: string;
  total_fees: number;
  collected: number;
  pending: number;
  overdue: number;
  athlete_count: number;
  club_count: number;
  collection_rate: number;
}

interface ClubSummary {
  club_id: string;
  club_name: string;
  total_due: number;
  total_paid: number;
  outstanding: number;
  invoice_count: number;
  last_payment: string | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const invoiceStatusConfig: Record<InvoiceStatus, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  brouillon:  { label: 'Brouillon',  icon: FileText,     color: 'text-slate-600',  bg: 'bg-slate-50 border border-slate-200' },
  envoyée:    { label: 'Envoyée',    icon: Send,         color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200' },
  payée:      { label: 'Payée',      icon: CheckCircle2, color: 'text-green-700',  bg: 'bg-green-50 border border-green-200' },
  en_retard:  { label: 'En retard',  icon: AlertCircle,  color: 'text-red-700',    bg: 'bg-red-50 border border-red-200' },
  annulée:    { label: 'Annulée',    icon: Ban,          color: 'text-slate-500',  bg: 'bg-slate-50 border border-slate-200' },
};

const paymentStatusConfig: Record<PaymentStatus, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  en_attente: { label: 'En attente', icon: Clock,        color: 'text-amber-700',  bg: 'bg-amber-50 border border-amber-200' },
  payé:       { label: 'Payé',       icon: CheckCircle2, color: 'text-green-700',  bg: 'bg-green-50 border border-green-200' },
  exonéré:    { label: 'Exonéré',    icon: AlertCircle,  color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200' },
  annulé:     { label: 'Annulé',     icon: Ban,          color: 'text-red-700',    bg: 'bg-red-50 border border-red-200' },
};

const PAYMENT_METHODS = ['Virement bancaire', 'Espèces', 'Chèque', 'Carte bancaire'];

function fmt(n: number) {
  return formatCurrencyXOF(n);
}
function fmtDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── Invoice Modal ────────────────────────────────────────────────────────────

interface InvoiceModalProps {
  invoice: Invoice | null;
  competitions: Competition[];
  clubs: Club[];
  onClose: () => void;
  onSave: (data: Partial<Invoice>) => Promise<void>;
  saving: boolean;
}

function InvoiceModal({ invoice, competitions, clubs, onClose, onSave, saving }: InvoiceModalProps) {
  const [form, setForm] = useState<Partial<Invoice>>(
    invoice ?? {
      invoice_number: `INV-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
      issue_date: new Date().toISOString().split('T')[0],
      due_date: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      athlete_count: 0,
      subtotal: 0,
      tax_rate: 0,
      tax_amount: 0,
      total_amount: 0,
      amount_paid: 0,
      invoice_status: 'brouillon',
    }
  );

  const handleChange = (field: keyof Invoice, value: unknown) => {
    setForm(prev => {
      const updated = { ...prev, [field]: value };
      if (['subtotal', 'tax_rate'].includes(field)) {
        const sub = Number(updated.subtotal ?? 0);
        const rate = Number(updated.tax_rate ?? 0);
        updated.tax_amount = sub * rate / 100;
        updated.total_amount = sub + updated.tax_amount;
      }
      return updated;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800">
            {invoice ? 'Modifier la facture' : 'Nouvelle facture'}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={18} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">N° Facture</label>
              <input
                value={form.invoice_number ?? ''}
                onChange={e => handleChange('invoice_number', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Statut</label>
              <select
                value={form.invoice_status ?? 'brouillon'}
                onChange={e => handleChange('invoice_status', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {(Object.keys(invoiceStatusConfig) as InvoiceStatus[]).map(s => (
                  <option key={s} value={s}>{invoiceStatusConfig[s].label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Compétition</label>
              <select
                value={form.competition_id ?? ''}
                onChange={e => handleChange('competition_id', e.target.value || null)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Sélectionner —</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Club</label>
              <select
                value={form.club_id ?? ''}
                onChange={e => handleChange('club_id', e.target.value || null)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Sélectionner —</option>
                {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Date émission</label>
              <input
                type="date"
                value={form.issue_date ?? ''}
                onChange={e => handleChange('issue_date', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Date échéance</label>
              <input
                type="date"
                value={form.due_date ?? ''}
                onChange={e => handleChange('due_date', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nb athlètes</label>
              <input
                type="number"
                min={0}
                value={form.athlete_count ?? 0}
                onChange={e => handleChange('athlete_count', Number(e.target.value))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Sous-total (FCFA)</label>
              <input
                type="number"
                min={0}
                value={form.subtotal ?? 0}
                onChange={e => handleChange('subtotal', Number(e.target.value))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">TVA (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.tax_rate ?? 0}
                onChange={e => handleChange('tax_rate', Number(e.target.value))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Total (FCFA)</label>
              <input
                readOnly
                value={form.total_amount ?? 0}
                className="w-full border border-slate-100 bg-slate-50 rounded-lg px-3 py-2 text-sm text-slate-600"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Montant payé (FCFA)</label>
              <input
                type="number"
                min={0}
                value={form.amount_paid ?? 0}
                onChange={e => handleChange('amount_paid', Number(e.target.value))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mode de paiement</label>
              <select
                value={form.payment_method ?? ''}
                onChange={e => handleChange('payment_method', e.target.value || null)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Sélectionner —</option>
                {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes ?? ''}
              onChange={e => handleChange('notes', e.target.value || null)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>
        </div>
        <div className="flex justify-end gap-3 px-6 pb-6">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
            Annuler
          </button>
          <button
            onClick={() => onSave(form)}
            disabled={saving}
            className="px-5 py-2 text-sm rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {invoice ? 'Enregistrer' : 'Créer la facture'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionFinancePage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<Tab>('frais');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [fees, setFees] = useState<ParticipationFee[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  // Filters
  const [searchFees, setSearchFees] = useState('');
  const [filterCompetition, setFilterCompetition] = useState('');
  const [filterClub, setFilterClub] = useState('');
  const [filterPayStatus, setFilterPayStatus] = useState('');
  const [searchInvoice, setSearchInvoice] = useState('');
  const [filterInvStatus, setFilterInvStatus] = useState('');

  // Modal
  const [invoiceModal, setInvoiceModal] = useState<Invoice | null | 'new'>(null);

  // ─── Load ──────────────────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, date_start, location, status')
      .order('date_start', { ascending: false });
    setCompetitions(data ?? []);
  }, [supabase]);

  const loadClubs = useCallback(async () => {
    const { data } = await supabase
      .from('clubs')
      .select('id, name, code')
      .order('name');
    setClubs(data ?? []);
  }, [supabase]);

  const loadFees = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('participation_fees')
        .select(`
          id, event_id, athlete_id, club_id, fee_type, label,
          amount_due, amount_paid, payment_status, due_date, paid_date,
          payment_method, receipt_number, notes, created_at,
          athletes!participation_fees_athlete_id_fkey(full_name:name),
          clubs!participation_fees_club_id_fkey(name),
          tkd_events!participation_fees_event_id_fkey(title)`)
        .order('created_at', { ascending: false });

      if (filterClub) query = query.eq('club_id', filterClub);
      if (filterPayStatus) query = query.eq('payment_status', filterPayStatus);

      const { data, error } = await query;
      if (error) throw error;

      const mapped = (data ?? []).map((r: Record<string, unknown>) => ({
        ...(r as unknown as ParticipationFee),
        athlete_full_name: (r.athletes as { full_name?: string } | null)?.full_name ?? '—',
        club_name: (r.clubs as { name?: string } | null)?.name ?? '—',
        event_title: (r.tkd_events as { title?: string } | null)?.title ?? '—',
      }));
      setFees(mapped);
    } catch (err: unknown) {
      showToast((err as Error).message ?? 'Erreur chargement frais', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, filterClub, filterPayStatus, showToast]);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('competition_invoices')
        .select(`
          id, invoice_number, competition_id, club_id, issue_date, due_date,
          athlete_count, subtotal, tax_rate, tax_amount, total_amount, amount_paid,
          invoice_status, payment_method, payment_date, payment_ref, notes, created_at,
          competitions(name),
          clubs(name)`)
        .order('created_at', { ascending: false });

      if (filterCompetition) query = query.eq('competition_id', filterCompetition);
      if (filterClub) query = query.eq('club_id', filterClub);
      if (filterInvStatus) query = query.eq('invoice_status', filterInvStatus);

      const { data, error } = await query;
      if (error) throw error;

      const mapped = (data ?? []).map((r: Record<string, unknown>) => ({
        ...(r as unknown as Invoice),
        competition_name: (r.competitions as { name?: string } | null)?.name ?? '—',
        club_name: (r.clubs as { name?: string } | null)?.name ?? '—',
      }));
      setInvoices(mapped);
    } catch (err: unknown) {
      showToast((err as Error).message ?? 'Erreur chargement factures', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, filterCompetition, filterClub, filterInvStatus, showToast]);

  useEffect(() => {
    if (!isAuthorized) return;
    loadCompetitions();
    loadClubs();
  }, [isAuthorized, loadCompetitions, loadClubs]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (activeTab === 'paiements' || activeTab === 'frais' || activeTab === 'rapports') loadFees();
  }, [isAuthorized, activeTab, loadFees]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (activeTab === 'factures' || activeTab === 'rapports') loadInvoices();
  }, [isAuthorized, activeTab, loadInvoices]);

  // ─── Save Invoice ──────────────────────────────────────────────────────────

  const handleSaveInvoice = async (data: Partial<Invoice>) => {
    setSaving(true);
    try {
      const payload = {
        invoice_number: data.invoice_number,
        competition_id: data.competition_id ?? null,
        club_id: data.club_id ?? null,
        issue_date: data.issue_date,
        due_date: data.due_date ?? null,
        athlete_count: data.athlete_count ?? 0,
        subtotal: data.subtotal ?? 0,
        tax_rate: data.tax_rate ?? 0,
        tax_amount: data.tax_amount ?? 0,
        total_amount: data.total_amount ?? 0,
        amount_paid: data.amount_paid ?? 0,
        invoice_status: data.invoice_status ?? 'brouillon',
        payment_method: data.payment_method ?? null,
        payment_date: data.payment_date ?? null,
        payment_ref: data.payment_ref ?? null,
        notes: data.notes ?? null,
      };

      if (invoiceModal && invoiceModal !== 'new' && (invoiceModal as Invoice).id) {
        const { error } = await supabase
          .from('competition_invoices')
          .update(payload)
          .eq('id', (invoiceModal as Invoice).id);
        if (error) throw error;
        showToast('Facture mise à jour', 'success');
      } else {
        const { error } = await supabase
          .from('competition_invoices')
          .insert(payload);
        if (error) throw error;
        showToast('Facture créée', 'success');
      }
      setInvoiceModal(null);
      loadInvoices();
    } catch (err: unknown) {
      showToast((err as Error).message ?? 'Erreur sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ─── Update Payment Status ─────────────────────────────────────────────────

  const handleMarkPaid = async (feeId: string) => {
    const { error } = await supabase
      .from('participation_fees')
      .update({ payment_status: 'payé', paid_date: new Date().toISOString().split('T')[0] })
      .eq('id', feeId);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Paiement confirmé', 'success');
    loadFees();
  };

  // ─── Derived Data ──────────────────────────────────────────────────────────

  const filteredFees = fees.filter(f => {
    if (!searchFees) return true;
    const q = searchFees.toLowerCase();
    return (
      f.label?.toLowerCase().includes(q) ||
      f.athlete_full_name?.toLowerCase().includes(q) ||
      f.club_name?.toLowerCase().includes(q) ||
      f.event_title?.toLowerCase().includes(q)
    );
  });

  const filteredInvoices = invoices.filter(inv => {
    if (!searchInvoice) return true;
    const q = searchInvoice.toLowerCase();
    return (
      inv.invoice_number?.toLowerCase().includes(q) ||
      inv.competition_name?.toLowerCase().includes(q) ||
      inv.club_name?.toLowerCase().includes(q)
    );
  });

  // KPIs
  const totalDue = fees.reduce((s, f) => s + Number(f.amount_due), 0);
  const totalPaid = fees.reduce((s, f) => s + Number(f.amount_paid), 0);
  const totalPending = fees.filter(f => f.payment_status === 'en_attente').reduce((s, f) => s + Number(f.amount_due - f.amount_paid), 0);
  const collectionRate = totalDue > 0 ? Math.round((totalPaid / totalDue) * 100) : 0;

  const totalInvoiced = invoices.reduce((s, i) => s + Number(i.total_amount), 0);
  const totalInvPaid = invoices.reduce((s, i) => s + Number(i.amount_paid), 0);
  const overdueCount = invoices.filter(i => i.invoice_status === 'en_retard').length;

  // Competition summaries for reports
  const compSummaries: CompetitionSummary[] = competitions.map(comp => {
    const compFees = fees.filter(f => f.event_id === comp.id);
    const collected = compFees.filter(f => f.payment_status === 'payé').reduce((s, f) => s + Number(f.amount_paid), 0);
    const pending = compFees.filter(f => f.payment_status === 'en_attente').reduce((s, f) => s + Number(f.amount_due - f.amount_paid), 0);
    const total = compFees.reduce((s, f) => s + Number(f.amount_due), 0);
    const clubIds = new Set(compFees.map(f => f.club_id).filter(Boolean));
    return {
      competition_id: comp.id,
      competition_name: comp.name,
      competition_date: comp.date_start,
      total_fees: total,
      collected,
      pending,
      overdue: 0,
      athlete_count: compFees.length,
      club_count: clubIds.size,
      collection_rate: total > 0 ? Math.round((collected / total) * 100) : 0,
    };
  }).filter(s => s.athlete_count > 0);

  // Club summaries for reports
  const clubSummaryMap: Record<string, ClubSummary> = {};
  invoices.forEach(inv => {
    if (!inv.club_id) return;
    if (!clubSummaryMap[inv.club_id]) {
      clubSummaryMap[inv.club_id] = {
        club_id: inv.club_id,
        club_name: inv.club_name ?? '—',
        total_due: 0,
        total_paid: 0,
        outstanding: 0,
        invoice_count: 0,
        last_payment: null,
      };
    }
    clubSummaryMap[inv.club_id].total_due += Number(inv.total_amount);
    clubSummaryMap[inv.club_id].total_paid += Number(inv.amount_paid);
    clubSummaryMap[inv.club_id].outstanding += Number(inv.total_amount) - Number(inv.amount_paid);
    clubSummaryMap[inv.club_id].invoice_count += 1;
    if (inv.payment_date) {
      const prev = clubSummaryMap[inv.club_id].last_payment;
      if (!prev || inv.payment_date > prev) clubSummaryMap[inv.club_id].last_payment = inv.payment_date;
    }
  });
  const clubSummaries = Object.values(clubSummaryMap);

  // ─── Export CSV ────────────────────────────────────────────────────────────

  const exportFeesCSV = () => {
    const rows = filteredFees.map(f => [
      f.label, f.athlete_full_name, f.club_name, f.event_title,
      f.amount_due, f.amount_paid, f.payment_status, f.due_date ?? '', f.paid_date ?? '',
    ]);
    const header = 'Libellé,Athlète,Club,Événement,Montant dû,Montant payé,Statut,Échéance,Date paiement\n';
    const csv = header + rows.map(r => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'frais_participation.csv';
    a.click();
  };

  const exportInvoicesCSV = () => {
    const rows = filteredInvoices.map(i => [
      i.invoice_number, i.competition_name, i.club_name,
      i.issue_date, i.due_date ?? '', i.athlete_count,
      i.total_amount, i.amount_paid, i.invoice_status,
    ]);
    const header = 'N° Facture,Compétition,Club,Émission,Échéance,Athlètes,Total,Payé,Statut\n';
    const csv = header + rows.map(r => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'factures_competition.csv';
    a.click();
  };

  // ─── Guard ─────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="animate-spin text-blue-600" size={32} />
      </div>
    );
  }
  if (!isAuthorized) return null;

  // ─── Render ────────────────────────────────────────────────────────────────

  const tabs: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: 'frais',     label: 'Frais de participation', icon: DollarSign },
    { key: 'paiements', label: 'Suivi des paiements',    icon: CreditCard },
    { key: 'factures',  label: 'Facturation',            icon: FileText },
    { key: 'rapports',  label: 'Rapports financiers',    icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Invoice Modal */}
      {invoiceModal !== null && (
        <InvoiceModal
          invoice={invoiceModal === 'new' ? null : invoiceModal as Invoice}
          competitions={competitions}
          clubs={clubs}
          onClose={() => setInvoiceModal(null)}
          onSave={handleSaveInvoice}
          saving={saving}
        />
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
              <CircleDollarSign size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Gestion Financière — Compétitions</h1>
              <p className="text-sm text-slate-500">Frais, paiements, facturation et rapports par compétition et club</p>
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total dû', value: fmt(totalDue), icon: Wallet, color: 'text-slate-700', bg: 'bg-white', sub: `${fees.length} frais` },
            { label: 'Collecté', value: fmt(totalPaid), icon: CheckCheck, color: 'text-green-700', bg: 'bg-green-50', sub: `Taux ${collectionRate}%` },
            { label: 'En attente', value: fmt(totalPending), icon: Clock, color: 'text-amber-700', bg: 'bg-amber-50', sub: `${fees.filter(f => f.payment_status === 'en_attente').length} dossiers` },
            { label: 'Factures en retard', value: String(overdueCount), icon: AlertCircle, color: 'text-red-700', bg: 'bg-red-50', sub: `${fmt(totalInvoiced - totalInvPaid)} impayé` },
          ].map(kpi => (
            <div key={kpi.label} className={`${kpi.bg} rounded-2xl border border-slate-100 p-5 shadow-sm`}>
              <div className="flex items-start justify-between mb-3">
                <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">{kpi.label}</span>
                <kpi.icon size={16} className={kpi.color} />
              </div>
              <div className={`text-xl font-bold ${kpi.color} mb-1`}>{kpi.value}</div>
              <div className="text-xs text-slate-400">{kpi.sub}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white rounded-xl border border-slate-100 p-1 mb-6 shadow-sm overflow-x-auto">
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === t.key
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <t.icon size={15} />
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Tab: Frais de participation ─────────────────────────────────── */}
        {(activeTab === 'frais' || activeTab === 'paiements') && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex flex-wrap items-center gap-3 p-5 border-b border-slate-100">
              <div className="relative flex-1 min-w-48">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchFees}
                  onChange={e => setSearchFees(e.target.value)}
                  placeholder="Rechercher athlète, club, événement…"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={filterClub}
                onChange={e => setFilterClub(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Tous les clubs</option>
                {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select
                value={filterPayStatus}
                onChange={e => setFilterPayStatus(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Tous statuts</option>
                {(Object.keys(paymentStatusConfig) as PaymentStatus[]).map(s => (
                  <option key={s} value={s}>{paymentStatusConfig[s].label}</option>
                ))}
              </select>
              <button
                onClick={loadFees}
                className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
              >
                <RefreshCw size={15} />
              </button>
              <button
                onClick={exportFeesCSV}
                className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <Download size={14} /> Export CSV
              </button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="animate-spin text-blue-600" size={24} />
              </div>
            ) : filteredFees.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <DollarSign size={32} className="mx-auto mb-3 opacity-30" />
                <p className="text-sm">Aucun frais trouvé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      {['Libellé', 'Athlète', 'Club', 'Événement', 'Dû', 'Payé', 'Statut', 'Échéance', 'Actions'].map(h => (
                        <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredFees.map(fee => {
                      const sc = paymentStatusConfig[fee.payment_status] ?? paymentStatusConfig['en_attente'];
                      const Icon = sc.icon;
                      return (
                        <tr key={fee.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-4 py-3 font-medium text-slate-800">{fee.label}</td>
                          <td className="px-4 py-3 text-slate-600">{fee.athlete_full_name}</td>
                          <td className="px-4 py-3 text-slate-600">{fee.club_name}</td>
                          <td className="px-4 py-3 text-slate-500 max-w-32 truncate">{fee.event_title}</td>
                          <td className="px-4 py-3 font-medium text-slate-800">{fmt(fee.amount_due)}</td>
                          <td className="px-4 py-3 text-green-700 font-medium">{fmt(fee.amount_paid)}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                              <Icon size={11} />
                              {sc.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500">{fmtDate(fee.due_date)}</td>
                          <td className="px-4 py-3">
                            {fee.payment_status === 'en_attente' && (
                              <button
                                onClick={() => handleMarkPaid(fee.id)}
                                className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 font-medium"
                              >
                                <CheckCircle2 size={11} /> Marquer payé
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Facturation ────────────────────────────────────────────── */}
        {activeTab === 'factures' && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex flex-wrap items-center gap-3 p-5 border-b border-slate-100">
              <div className="relative flex-1 min-w-48">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchInvoice}
                  onChange={e => setSearchInvoice(e.target.value)}
                  placeholder="N° facture, compétition, club…"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={filterCompetition}
                onChange={e => setFilterCompetition(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Toutes compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select
                value={filterInvStatus}
                onChange={e => setFilterInvStatus(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Tous statuts</option>
                {(Object.keys(invoiceStatusConfig) as InvoiceStatus[]).map(s => (
                  <option key={s} value={s}>{invoiceStatusConfig[s].label}</option>
                ))}
              </select>
              <button onClick={loadInvoices} className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">
                <RefreshCw size={15} />
              </button>
              <button
                onClick={exportInvoicesCSV}
                className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <Download size={14} /> Export CSV
              </button>
              <button
                onClick={() => setInvoiceModal('new')}
                className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700"
              >
                <Plus size={14} /> Nouvelle facture
              </button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="animate-spin text-blue-600" size={24} />
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <FileText size={32} className="mx-auto mb-3 opacity-30" />
                <p className="text-sm">Aucune facture trouvée</p>
                <button
                  onClick={() => setInvoiceModal('new')}
                  className="mt-4 px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700"
                >
                  Créer la première facture
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      {['N° Facture', 'Compétition', 'Club', 'Athlètes', 'Total', 'Payé', 'Solde', 'Statut', 'Échéance', 'Actions'].map(h => (
                        <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredInvoices.map(inv => {
                      const sc = invoiceStatusConfig[inv.invoice_status] ?? invoiceStatusConfig['brouillon'];
                      const Icon = sc.icon;
                      const balance = Number(inv.total_amount) - Number(inv.amount_paid);
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-700">{inv.invoice_number}</td>
                          <td className="px-4 py-3 text-slate-700 max-w-36 truncate">{inv.competition_name}</td>
                          <td className="px-4 py-3 text-slate-600">{inv.club_name}</td>
                          <td className="px-4 py-3 text-center text-slate-600">{inv.athlete_count}</td>
                          <td className="px-4 py-3 font-medium text-slate-800">{fmt(inv.total_amount)}</td>
                          <td className="px-4 py-3 text-green-700 font-medium">{fmt(inv.amount_paid)}</td>
                          <td className={`px-4 py-3 font-medium ${balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>{fmt(balance)}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                              <Icon size={11} />
                              {sc.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500">{fmtDate(inv.due_date)}</td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => setInvoiceModal(inv)}
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                              title="Modifier"
                            >
                              <Pencil size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Rapports financiers ─────────────────────────────────────── */}
        {activeTab === 'rapports' && (
          <div className="space-y-6">
            {/* Per Competition */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between p-5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Trophy size={16} className="text-amber-600" />
                  <h2 className="font-semibold text-slate-800">Rapport par compétition</h2>
                </div>
                <span className="text-xs text-slate-400">{compSummaries.length} compétitions avec frais</span>
              </div>
              {compSummaries.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <Trophy size={28} className="mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucune donnée disponible</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        {['Compétition', 'Date', 'Athlètes', 'Clubs', 'Total attendu', 'Collecté', 'En attente', 'Taux'].map(h => (
                          <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {compSummaries.map(cs => (
                        <tr key={cs.competition_id} className="hover:bg-slate-50/50">
                          <td className="px-4 py-3 font-medium text-slate-800">{cs.competition_name}</td>
                          <td className="px-4 py-3 text-slate-500">{fmtDate(cs.competition_date)}</td>
                          <td className="px-4 py-3 text-center text-slate-600">{cs.athlete_count}</td>
                          <td className="px-4 py-3 text-center text-slate-600">{cs.club_count}</td>
                          <td className="px-4 py-3 font-medium text-slate-800">{fmt(cs.total_fees)}</td>
                          <td className="px-4 py-3 text-green-700 font-medium">{fmt(cs.collected)}</td>
                          <td className="px-4 py-3 text-amber-700 font-medium">{fmt(cs.pending)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden w-16">
                                <div
                                  className="h-full bg-green-500 rounded-full"
                                  style={{ width: `${cs.collection_rate}%` }}
                                />
                              </div>
                              <span className={`text-xs font-semibold ${cs.collection_rate >= 80 ? 'text-green-700' : cs.collection_rate >= 50 ? 'text-amber-700' : 'text-red-600'}`}>
                                {cs.collection_rate}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Per Club */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between p-5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Building2 size={16} className="text-blue-600" />
                  <h2 className="font-semibold text-slate-800">Rapport par club</h2>
                </div>
                <span className="text-xs text-slate-400">{clubSummaries.length} clubs avec factures</span>
              </div>
              {clubSummaries.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <Building2 size={28} className="mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucune donnée disponible</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50">
                        {['Club', 'Factures', 'Total facturé', 'Total payé', 'Solde', 'Dernier paiement'].map(h => (
                          <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {clubSummaries.map(cs => (
                        <tr key={cs.club_id} className="hover:bg-slate-50/50">
                          <td className="px-4 py-3 font-medium text-slate-800">{cs.club_name}</td>
                          <td className="px-4 py-3 text-center text-slate-600">{cs.invoice_count}</td>
                          <td className="px-4 py-3 font-medium text-slate-800">{fmt(cs.total_due)}</td>
                          <td className="px-4 py-3 text-green-700 font-medium">{fmt(cs.total_paid)}</td>
                          <td className={`px-4 py-3 font-semibold ${cs.outstanding > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                            {fmt(cs.outstanding)}
                          </td>
                          <td className="px-4 py-3 text-slate-500">{fmtDate(cs.last_payment)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <TrendingUp size={16} className="text-green-600" />
                  <span className="text-sm font-semibold text-slate-700">Revenus totaux facturés</span>
                </div>
                <div className="text-2xl font-bold text-slate-900">{fmt(totalInvoiced)}</div>
                <div className="text-xs text-slate-400 mt-1">{invoices.length} factures émises</div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <CheckCircle2 size={16} className="text-blue-600" />
                  <span className="text-sm font-semibold text-slate-700">Encaissements</span>
                </div>
                <div className="text-2xl font-bold text-green-700">{fmt(totalInvPaid)}</div>
                <div className="text-xs text-slate-400 mt-1">
                  {totalInvoiced > 0 ? Math.round((totalInvPaid / totalInvoiced) * 100) : 0}% du total facturé
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <AlertCircle size={16} className="text-red-500" />
                  <span className="text-sm font-semibold text-slate-700">Impayés</span>
                </div>
                <div className="text-2xl font-bold text-red-600">{fmt(totalInvoiced - totalInvPaid)}</div>
                <div className="text-xs text-slate-400 mt-1">{overdueCount} factures en retard</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
