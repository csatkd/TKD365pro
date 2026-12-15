'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Search, RefreshCw, Plus, Pencil, Eye, Trash2, Link2, Copy, CheckCircle2,
  Clock, AlertCircle, Ban, DollarSign, TrendingUp, FileText, X,
  Download, CreditCard, Building2, User, ChevronLeft, ChevronRight, Smartphone
} from 'lucide-react';
import { validateInvoiceForm } from '@/lib/validation';
import { alertPaymentReceipt } from '@/lib/emailAlerts';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'annulé';
type FeeType = 'inscription_evenement' | 'licence' | 'affiliation_club' | 'autre';
type MobileMoneyOperator = 'orange_money' | 'mtn_momo' | 'wave';

interface Invoice {
  id: string;
  event_id: string | null;
  athlete_id: string | null;
  club_id: string | null;
  user_id: string | null;
  fee_type: FeeType;
  label: string;
  amount_due: number;
  amount_paid: number;
  payment_status: PaymentStatus;
  due_date: string | null;
  paid_date: string | null;
  payment_method: string | null;
  receipt_number: string | null;
  payment_link: string | null;
  notes: string | null;
  mobile_money_operator: string | null;
  mobile_money_phone: string | null;
  mobile_money_transaction_code: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // joined
  event_title?: string;
  athlete_full_name?: string;
  club_name?: string;
}

interface TkdEvent { id: string; title: string; }
interface Athlete { id: string; full_name: string; }
interface Club { id: string; name: string; }

// ─── Config ───────────────────────────────────────────────────────────────────

const statusConfig: Record<PaymentStatus, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  en_attente: { label: 'En attente',  icon: Clock,        color: 'text-amber-700',  bg: 'bg-amber-50 border border-amber-200' },
  payé:       { label: 'Payé',        icon: CheckCircle2, color: 'text-green-700',  bg: 'bg-green-50 border border-green-200' },
  exonéré:    { label: 'Exonéré',     icon: AlertCircle,  color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200' },
  annulé:     { label: 'Annulé',      icon: Ban,          color: 'text-red-700',    bg: 'bg-red-50 border border-red-200' },
};

const feeTypeLabels: Record<FeeType, string> = {
  inscription_evenement: 'Inscription événement',
  licence:               'Licence',
  affiliation_club:      'Affiliation club',
  autre:                 'Autre',
};

const ALL_STATUSES: PaymentStatus[] = ['en_attente', 'payé', 'exonéré', 'annulé'];
const ALL_FEE_TYPES: FeeType[] = ['inscription_evenement', 'licence', 'affiliation_club', 'autre'];

const MOBILE_MONEY_OPERATORS: { value: MobileMoneyOperator; label: string; color: string }[] = [
  { value: 'orange_money', label: 'Orange Money', color: 'text-orange-600 bg-orange-50 border-orange-200' },
  { value: 'mtn_momo',     label: 'MTN MoMo',     color: 'text-yellow-700 bg-yellow-50 border-yellow-200' },
  { value: 'wave',         label: 'Wave',          color: 'text-blue-600 bg-blue-50 border-blue-200' },
];

const PAYMENT_METHODS = [
  'Virement bancaire', 'Espèces', 'Chèque', 'Carte bancaire',
  'Lien de paiement', 'Orange Money', 'MTN MoMo', 'Wave',
];

const MOBILE_MONEY_METHODS = ['Orange Money', 'MTN MoMo', 'Wave'];

const PAGE_SIZE = 20;

function isMobileMoney(method: string | null): boolean {
  return MOBILE_MONEY_METHODS.includes(method ?? '');
}

function methodToOperator(method: string): MobileMoneyOperator | '' {
  if (method === 'Orange Money') return 'orange_money';
  if (method === 'MTN MoMo') return 'mtn_momo';
  if (method === 'Wave') return 'wave';
  return '';
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function formatAmount(n: number) {
  return `${Math.round(n).toLocaleString('fr-FR')} FCFA`;
}

function generatePaymentLink(invoiceId: string): string {
  const base = typeof window !== 'undefined' ? window.location.origin : 'https://tkdplatfor6426.builtwithrocket.new';
  return `${base}/event-checkout?invoice=${invoiceId}&ref=${Date.now().toString(36)}`;
}

// ─── Mobile Money Badge ────────────────────────────────────────────────────────

function MobileMoneyBadge({ operator }: { operator: string }) {
  const cfg = MOBILE_MONEY_OPERATORS.find(o => o.value === operator);
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.color}`}>
      <Smartphone size={10} />
      {cfg.label}
    </span>
  );
}

// ─── Invoice Modal ─────────────────────────────────────────────────────────────

interface InvoiceModalProps {
  mode: 'create' | 'edit' | 'view';
  invoice?: Invoice;
  events: TkdEvent[];
  athletes: Athlete[];
  clubs: Club[];
  onClose: () => void;
  onSave: () => void;
}

function InvoiceModal({ mode, invoice, events, athletes, clubs, onClose, onSave }: InvoiceModalProps) {
  const { addToast } = useToast();
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    event_id: invoice?.event_id ?? '',
    athlete_id: invoice?.athlete_id ?? '',
    club_id: invoice?.club_id ?? '',
    fee_type: (invoice?.fee_type ?? 'inscription_evenement') as FeeType,
    label: invoice?.label ?? '',
    amount_due: invoice?.amount_due?.toString() ?? '0',
    amount_paid: invoice?.amount_paid?.toString() ?? '0',
    payment_status: (invoice?.payment_status ?? 'en_attente') as PaymentStatus,
    due_date: invoice?.due_date?.slice(0, 10) ?? '',
    paid_date: invoice?.paid_date?.slice(0, 10) ?? '',
    payment_method: invoice?.payment_method ?? '',
    receipt_number: invoice?.receipt_number ?? '',
    payment_link: invoice?.payment_link ?? '',
    notes: invoice?.notes ?? '',
    mobile_money_operator: invoice?.mobile_money_operator ?? '',
    mobile_money_phone: invoice?.mobile_money_phone ?? '',
    mobile_money_transaction_code: invoice?.mobile_money_transaction_code ?? '',
  });

  const set = (k: string, v: string) => {
    setForm(f => {
      const updated = { ...f, [k]: v };
      // Auto-set mobile money operator when method changes
      if (k === 'payment_method') {
        const op = methodToOperator(v);
        updated.mobile_money_operator = op;
      }
      return updated;
    });
    setFormErrors(e => ({ ...e, [k]: '' }));
  };
  const isView = mode === 'view';
  const showMobileMoneyFields = isMobileMoney(form.payment_method);

  const handleSave = async () => {
    const { valid, errors } = validateInvoiceForm({
      label: form.label,
      amount_due: parseInt(form.amount_due) || 0,
      fee_type: form.fee_type,
      due_date: form.due_date || undefined,
    });

    // Validate mobile money fields
    const mobileErrors: Record<string, string> = {};
    if (showMobileMoneyFields) {
      if (!form.mobile_money_phone.trim()) mobileErrors.mobile_money_phone = 'Le numéro de téléphone est requis.';
      if (!form.mobile_money_transaction_code.trim()) mobileErrors.mobile_money_transaction_code = 'Le code de transaction est requis.';
    }

    if (!valid || Object.keys(mobileErrors).length > 0) {
      setFormErrors({ ...errors, ...mobileErrors });
      addToast('error', 'Veuillez corriger les erreurs dans le formulaire');
      return;
    }
    setFormErrors({});

    setSaving(true);
    const supabase = createClient();
    const payload: Record<string, any> = {
      event_id: form.event_id || null,
      athlete_id: form.athlete_id || null,
      club_id: form.club_id || null,
      fee_type: form.fee_type,
      label: form.label.trim(),
      amount_due: parseInt(form.amount_due) || 0,
      amount_paid: parseInt(form.amount_paid) || 0,
      payment_status: form.payment_status,
      due_date: form.due_date || null,
      paid_date: form.paid_date || null,
      payment_method: form.payment_method || null,
      receipt_number: form.receipt_number || null,
      payment_link: form.payment_link || null,
      notes: form.notes || null,
      mobile_money_operator: showMobileMoneyFields ? (form.mobile_money_operator || null) : null,
      mobile_money_phone: showMobileMoneyFields ? (form.mobile_money_phone.trim() || null) : null,
      mobile_money_transaction_code: showMobileMoneyFields ? (form.mobile_money_transaction_code.trim() || null) : null,
      updated_at: new Date().toISOString(),
    };
    const wasUnpaid = invoice?.payment_status !== 'payé';
    const isNowPaid = form.payment_status === 'payé';
    let error: any = null;
    let savedId = invoice?.id;

    if (mode === 'create') {
      const { data, error: insertError } = await supabase.from('participation_fees').insert(payload).select('id').single();
      error = insertError;
      if (data) savedId = data.id;
    } else {
      ({ error } = await supabase.from('participation_fees').update(payload).eq('id', invoice!.id));
    }

    // Write mobile money audit trail
    if (!error && showMobileMoneyFields && savedId) {
      await supabase.from('mobile_money_audit_trail').insert({
        payment_type: 'participation_fee',
        payment_id: savedId,
        operator: form.mobile_money_operator || methodToOperator(form.payment_method),
        phone_number: form.mobile_money_phone.trim(),
        transaction_code: form.mobile_money_transaction_code.trim(),
        amount: parseInt(form.amount_paid) || parseInt(form.amount_due) || 0,
        currency: 'FCFA',
        validation_status: form.payment_status === 'payé' ? 'validated' : 'pending',
        validated_by: form.payment_status === 'payé' ? (user?.id ?? null) : null,
        validated_at: form.payment_status === 'payé' ? new Date().toISOString() : null,
        created_by: user?.id ?? null,
      });
    }

    setSaving(false);
    if (error) { addToast('error', error.message); return; }
    addToast('success', mode === 'create' ? 'Facture créée.' : 'Facture mise à jour.');

    if (isNowPaid && wasUnpaid && form.receipt_number) {
      const athleteName = athletes.find(a => a.id === form.athlete_id)?.full_name;
      const clubName = clubs.find(c => c.id === form.club_id)?.name;
      const eventTitle = events.find(e => e.id === form.event_id)?.title;
      if (athleteName || clubName) {
        alertPaymentReceipt({
          recipientName: athleteName || clubName || 'Bénéficiaire',
          recipientEmail: `${(athleteName || clubName || 'contact').toLowerCase().replace(/\s+/g, '.')}@exemple.ci`,
          receiptNumber: form.receipt_number,
          label: form.label,
          amount: parseInt(form.amount_paid) || 0,
          paymentMethod: form.payment_method || 'Non précisé',
          paidDate: form.paid_date ? new Date(form.paid_date).toLocaleDateString('fr-CI') : new Date().toLocaleDateString('fr-CI'),
          eventName: eventTitle,
          clubName: clubName,
        });
      }
    }
    onSave();
  };

  const handleGenerateLink = () => {
    if (!invoice?.id && mode === 'create') {
      addToast('warning', 'Sauvegardez d\'abord la facture pour générer un lien.');
      return;
    }
    const link = generatePaymentLink(invoice?.id ?? 'new');
    set('payment_link', link);
  };

  const handleCopyLink = () => {
    if (!form.payment_link) return;
    navigator.clipboard.writeText(form.payment_link).then(() => addToast('success', 'Lien copié !'));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">
            {mode === 'create' ? 'Nouvelle Facture' : mode === 'edit' ? 'Modifier la Facture' : 'Détail Facture'}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 min-w-[40px] min-h-[40px] flex items-center justify-center"><X size={18} /></button>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-4 space-y-4">
          {/* Libellé */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Libellé <span className="text-red-500">*</span></label>
            {isView ? (
              <p className="text-gray-900">{form.label || '—'}</p>
            ) : (
              <>
                <input value={form.label} onChange={e => set('label', e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 min-h-[44px] ${formErrors.label ? 'border-red-400 focus:ring-red-300' : 'border-gray-300 focus:ring-primary-500'}`}
                  placeholder="Ex: Inscription Championnat National 2025" />
                {formErrors.label && <p className="text-xs text-red-600 mt-1">{formErrors.label}</p>}
              </>
            )}
          </div>

          {/* Type + Statut */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Type de frais <span className="text-red-500">*</span></label>
              {isView ? (
                <p className="text-gray-900">{feeTypeLabels[form.fee_type]}</p>
              ) : (
                <select value={form.fee_type} onChange={e => set('fee_type', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-[44px]">
                  {ALL_FEE_TYPES.map(t => <option key={t} value={t}>{feeTypeLabels[t]}</option>)}
                </select>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Statut</label>
              {isView ? (
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${statusConfig[form.payment_status].bg} ${statusConfig[form.payment_status].color}`}>
                  {React.createElement(statusConfig[form.payment_status].icon, { size: 12 })}
                  {statusConfig[form.payment_status].label}
                </span>
              ) : (
                <select value={form.payment_status} onChange={e => set('payment_status', e.target.value as PaymentStatus)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-[44px]">
                  {ALL_STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
                </select>
              )}
            </div>
          </div>

          {/* Athlète + Club */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Athlète</label>
              {isView ? (
                <p className="text-gray-900">{invoice?.athlete_full_name || '—'}</p>
              ) : (
                <select value={form.athlete_id} onChange={e => set('athlete_id', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-[44px]">
                  <option value="">— Aucun —</option>
                  {athletes.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                </select>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Club</label>
              {isView ? (
                <p className="text-gray-900">{invoice?.club_name || '—'}</p>
              ) : (
                <select value={form.club_id} onChange={e => set('club_id', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-[44px]">
                  <option value="">— Aucun —</option>
                  {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </div>
          </div>

          {/* Événement */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Événement</label>
            {isView ? (
              <p className="text-gray-900">{invoice?.event_title || '—'}</p>
            ) : (
              <select value={form.event_id} onChange={e => set('event_id', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-[44px]">
                <option value="">— Aucun —</option>
                {events.map(ev => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
              </select>
            )}
          </div>

          {/* Montants */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Montant dû (FCFA) <span className="text-red-500">*</span></label>
              {isView ? (
                <p className="text-gray-900 font-semibold">{formatAmount(parseInt(form.amount_due) || 0)}</p>
              ) : (
                <>
                  <input type="number" min="0" step="1" value={form.amount_due} onChange={e => set('amount_due', e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 min-h-[44px] ${formErrors.amount_due ? 'border-red-400 focus:ring-red-300' : 'border-gray-300 focus:ring-primary-500'}`} />
                  {formErrors.amount_due && <p className="text-xs text-red-600 mt-1">{formErrors.amount_due}</p>}
                </>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Montant payé (FCFA)</label>
              {isView ? (
                <p className="text-gray-900 font-semibold">{formatAmount(parseInt(form.amount_paid) || 0)}</p>
              ) : (
                <input type="number" min="0" step="1" value={form.amount_paid} onChange={e => set('amount_paid', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-[44px]" />
              )}
            </div>
          </div>

          {/* Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Date d'échéance</label>
              {isView ? (
                <p className="text-gray-900">{formatDate(form.due_date)}</p>
              ) : (
                <>
                  <input type="date" value={form.due_date} onChange={e => set('due_date', e.target.value)}
                    className={`w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 min-h-[44px] ${formErrors.due_date ? 'border-red-400 focus:ring-red-300' : 'border-gray-300 focus:ring-primary-500'}`} />
                  {formErrors.due_date && <p className="text-xs text-red-600 mt-1">{formErrors.due_date}</p>}
                </>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Date de paiement</label>
              {isView ? (
                <p className="text-gray-900">{formatDate(form.paid_date)}</p>
              ) : (
                <input type="date" value={form.paid_date} onChange={e => set('paid_date', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-[44px]" />
              )}
            </div>
          </div>

          {/* Méthode + Reçu */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Méthode de paiement</label>
              {isView ? (
                <div className="flex items-center gap-2">
                  <p className="text-gray-900">{form.payment_method || '—'}</p>
                  {form.mobile_money_operator && <MobileMoneyBadge operator={form.mobile_money_operator} />}
                </div>
              ) : (
                <select value={form.payment_method} onChange={e => set('payment_method', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
                  <option value="">— Sélectionner —</option>
                  {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">N° de reçu</label>
              {isView ? (
                <p className="text-gray-900">{form.receipt_number || '—'}</p>
              ) : (
                <input value={form.receipt_number} onChange={e => set('receipt_number', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="REC-2025-001" />
              )}
            </div>
          </div>

          {/* ─── Mobile Money Fields ─────────────────────────────────────────── */}
          {(showMobileMoneyFields || (isView && form.mobile_money_phone)) && (
            <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <Smartphone size={16} className="text-orange-600" />
                <h4 className="text-sm font-semibold text-orange-800">Informations Mobile Money</h4>
                {form.mobile_money_operator && <MobileMoneyBadge operator={form.mobile_money_operator} />}
              </div>

              {/* Opérateur */}
              {!isView && (
                <div>
                  <label className="block text-xs font-medium text-orange-700 mb-1">Opérateur</label>
                  <select value={form.mobile_money_operator} onChange={e => set('mobile_money_operator', e.target.value)}
                    className="w-full border border-orange-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white">
                    <option value="">— Sélectionner l'opérateur —</option>
                    {MOBILE_MONEY_OPERATORS.map(op => <option key={op.value} value={op.value}>{op.label}</option>)}
                  </select>
                </div>
              )}

              {/* Numéro de téléphone */}
              <div>
                <label className="block text-xs font-medium text-orange-700 mb-1">
                  Numéro de téléphone {!isView && <span className="text-red-500">*</span>}
                </label>
                {isView ? (
                  <p className="text-gray-900 text-sm font-mono">{form.mobile_money_phone || '—'}</p>
                ) : (
                  <>
                    <input
                      value={form.mobile_money_phone}
                      onChange={e => set('mobile_money_phone', e.target.value)}
                      placeholder="+225 07 XX XX XX XX"
                      className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 font-mono ${formErrors.mobile_money_phone ? 'border-red-400 focus:ring-red-300' : 'border-orange-300 focus:ring-orange-400'}`}
                    />
                    {formErrors.mobile_money_phone && <p className="text-xs text-red-600 mt-1">{formErrors.mobile_money_phone}</p>}
                  </>
                )}
              </div>

              {/* Code de transaction */}
              <div>
                <label className="block text-xs font-medium text-orange-700 mb-1">
                  Code de transaction {!isView && <span className="text-red-500">*</span>}
                </label>
                {isView ? (
                  <p className="text-gray-900 text-sm font-mono">{form.mobile_money_transaction_code || '—'}</p>
                ) : (
                  <>
                    <input
                      value={form.mobile_money_transaction_code}
                      onChange={e => set('mobile_money_transaction_code', e.target.value)}
                      placeholder="Ex: CI240620XXXXXXXX"
                      className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 font-mono ${formErrors.mobile_money_transaction_code ? 'border-red-400 focus:ring-red-300' : 'border-orange-300 focus:ring-orange-400'}`}
                    />
                    {formErrors.mobile_money_transaction_code && <p className="text-xs text-red-600 mt-1">{formErrors.mobile_money_transaction_code}</p>}
                  </>
                )}
              </div>

              {!isView && (
                <p className="text-xs text-orange-600 flex items-center gap-1">
                  <AlertCircle size={12} />
                  Le code de transaction sera enregistré dans l'audit trail pour validation staff.
                </p>
              )}
            </div>
          )}

          {/* Lien de paiement */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Lien de paiement</label>
            <div className="flex gap-2">
              {isView ? (
                form.payment_link ? (
                  <div className="flex-1 flex items-center gap-2">
                    <span className="flex-1 text-xs text-blue-600 truncate bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">{form.payment_link}</span>
                    <button onClick={handleCopyLink} className="p-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200">
                      <Copy size={14} />
                    </button>
                  </div>
                ) : <p className="text-gray-400 text-sm">Aucun lien généré</p>
              ) : (
                <>
                  <input value={form.payment_link} onChange={e => set('payment_link', e.target.value)}
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    placeholder="https://..." />
                  <button onClick={handleGenerateLink}
                    className="flex items-center gap-1.5 px-3 py-2 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700 whitespace-nowrap">
                    <Link2 size={14} /> Générer
                  </button>
                  {form.payment_link && (
                    <button onClick={handleCopyLink} className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-600">
                      <Copy size={14} />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            {isView ? (
              <p className="text-gray-900 text-sm">{form.notes || '—'}</p>
            ) : (
              <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                placeholder="Remarques..." />
            )}
          </div>
        </div>

        <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-200">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 text-gray-700">
            {isView ? 'Fermer' : 'Annuler'}
          </button>
          {!isView && (
            <button onClick={handleSave} disabled={saving}
              className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2">
              {saving && <RefreshCw size={14} className="animate-spin" />}
              {mode === 'create' ? 'Créer la facture' : 'Enregistrer'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Pagination Component ──────────────────────────────────────────────────────

function Pagination({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return null;
  const pages = Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
    if (totalPages <= 7) return i + 1;
    if (page <= 4) return i + 1;
    if (page >= totalPages - 3) return totalPages - 6 + i;
    return page - 3 + i;
  });
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
      <p className="text-xs text-gray-500">Page {page} sur {totalPages}</p>
      <div className="flex items-center gap-1">
        <button onClick={() => onPage(page - 1)} disabled={page === 1}
          className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
          <ChevronLeft size={14} />
        </button>
        {pages.map(p => (
          <button key={p} onClick={() => onPage(p)}
            className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${p === page ? 'bg-primary-600 text-white' : 'border border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
            {p}
          </button>
        ))}
        <button onClick={() => onPage(page + 1)} disabled={page === totalPages}
          className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function PaymentInvoicesPage() {
  const { user } = useAuth();
  const { addToast, toasts, removeToast } = useToast();

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<PaymentStatus | ''>('');
  const [filterType, setFilterType] = useState<FeeType | ''>('');
  const [filterClub, setFilterClub] = useState('');
  const [filterMethod, setFilterMethod] = useState('');

  const [modal, setModal] = useState<{ mode: 'create' | 'edit' | 'view'; invoice?: Invoice } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  // ── KPI state (from all invoices, not just current page) ──────────────────
  const [kpiData, setKpiData] = useState({ totalDue: 0, totalPaid: 0, pending: 0, overdue: 0 });

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchAll = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();

    // Build query with filters
    let query = supabase
      .from('participation_fees')
      .select(`
        id, event_id, athlete_id, club_id, user_id, fee_type, label,
        amount_due, amount_paid, payment_status, due_date, paid_date,
        payment_method, receipt_number, payment_link, notes, created_by, created_at, updated_at,
        mobile_money_operator, mobile_money_phone, mobile_money_transaction_code,
        tkd_events!participation_fees_event_id_fkey(title),
        athletes!participation_fees_athlete_id_fkey(full_name:name),
        clubs!participation_fees_club_id_fkey(name)`, { count: 'exact' })
      .order('created_at', { ascending: false });

    if (search) {
      query = query.or(`label.ilike.%${search}%,receipt_number.ilike.%${search}%,mobile_money_transaction_code.ilike.%${search}%`);
    }
    if (filterStatus) query = query.eq('payment_status', filterStatus);
    if (filterType) query = query.eq('fee_type', filterType);
    if (filterClub) query = query.eq('club_id', filterClub);
    if (filterMethod) query = query.eq('payment_method', filterMethod);

    query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

    const [feesRes, eventsRes, athletesRes, clubsRes] = await Promise.all([
      query,
      supabase.from('tkd_events').select('id, title').order('title'),
      supabase.from('athletes').select('id, full_name:name').order('name'),
      supabase.from('clubs').select('id, name').order('name'),
    ]);

    if (feesRes.error) { addToast('error', feesRes.error.message); }
    else {
      const mapped = (feesRes.data ?? []).map((r: any) => ({
        ...r,
        event_title: r.tkd_events?.title ?? null,
        athlete_full_name: r.athletes?.full_name ?? null,
        club_name: r.clubs?.name ?? null,
      }));
      setInvoices(mapped);
      setTotalCount(feesRes.count ?? 0);
    }

    setEvents(eventsRes.data ?? []);
    setAthletes(athletesRes.data ?? []);
    setClubs(clubsRes.data ?? []);
    setLoading(false);
  }, [addToast, search, filterStatus, filterType, filterClub, filterMethod, page]);

  // Fetch KPIs separately (no pagination)
  const fetchKpis = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.from('participation_fees').select('amount_due, amount_paid, payment_status, due_date');
    if (data) {
      const now = new Date();
      setKpiData({
        totalDue: data.reduce((s: number, i: any) => s + (i.amount_due ?? 0), 0),
        totalPaid: data.reduce((s: number, i: any) => s + (i.amount_paid ?? 0), 0),
        pending: data.filter((i: any) => i.payment_status === 'en_attente').length,
        overdue: data.filter((i: any) => i.payment_status === 'en_attente' && i.due_date && new Date(i.due_date) < now).length,
      });
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  useEffect(() => { fetchKpis(); }, [fetchKpis]);
  // Reset to page 1 on filter change
  useEffect(() => { setPage(1); }, [search, filterStatus, filterType, filterClub, filterMethod]);

  // ── Delete ─────────────────────────────────────────────────────────────────
  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const supabase = createClient();
    const { error } = await supabase.from('participation_fees').delete().eq('id', deleteTarget.id);
    setDeleting(false);
    if (error) { addToast('error', error.message); return; }
    addToast('success', 'Facture supprimée.');
    setDeleteTarget(null);
    fetchAll();
    fetchKpis();
  };

  const handleCopyLink = (link: string) => {
    navigator.clipboard.writeText(link).then(() => addToast('success', 'Lien copié !'));
  };

  const handleMarkPaid = async (inv: Invoice) => {
    const supabase = createClient();
    const { error } = await supabase.from('participation_fees').update({
      payment_status: 'payé',
      amount_paid: inv.amount_due,
      paid_date: new Date().toISOString().slice(0, 10),
      updated_at: new Date().toISOString(),
    }).eq('id', inv.id);
    if (error) { addToast('error', error.message); return; }
    addToast('success', 'Marqué comme payé.');
    fetchAll();
    fetchKpis();
  };

  const handleExportCSV = () => {
    const headers = ['Libellé', 'Type', 'Athlète', 'Club', 'Événement', 'Montant dû', 'Montant payé', 'Statut', 'Méthode', 'Opérateur MM', 'Téléphone MM', 'Code Transaction', 'N° Reçu'];
    const rows = invoices.map(i => [
      i.label, feeTypeLabels[i.fee_type], i.athlete_full_name ?? '', i.club_name ?? '',
      i.event_title ?? '', i.amount_due, i.amount_paid, statusConfig[i.payment_status].label,
      i.payment_method ?? '', i.mobile_money_operator ?? '', i.mobile_money_phone ?? '',
      i.mobile_money_transaction_code ?? '', i.receipt_number ?? '',
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'factures-paiements.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <CreditCard className="text-primary-600" size={26} />
              Factures & Paiements
            </h1>
            <p className="text-sm text-gray-500 mt-1">Espèces, Mobile Money (Orange Money, MTN MoMo, Wave) et liens de paiement</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleExportCSV} className="flex items-center gap-2 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50">
              <Download size={15} /> Exporter CSV
            </button>
            <button onClick={() => setModal({ mode: 'create' })}
              className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700">
              <Plus size={15} /> Nouvelle Facture
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total dû', value: formatAmount(kpiData.totalDue), icon: DollarSign, color: 'text-gray-700', bg: 'bg-white' },
            { label: 'Total encaissé', value: formatAmount(kpiData.totalPaid), icon: TrendingUp, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'En attente', value: kpiData.pending, icon: Clock, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'En retard', value: kpiData.overdue, icon: AlertCircle, color: 'text-red-700', bg: 'bg-red-50' },
          ].map(kpi => (
            <div key={kpi.label} className={`${kpi.bg} rounded-xl border border-gray-200 p-4 flex items-center gap-3`}>
              <div className={`p-2 rounded-lg bg-white border border-gray-100 ${kpi.color}`}>
                <kpi.icon size={18} />
              </div>
              <div>
                <p className="text-xs text-gray-500">{kpi.label}</p>
                <p className={`text-lg font-bold ${kpi.color}`}>{kpi.value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Libellé, reçu, code transaction..."
              className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
          </div>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as PaymentStatus | '')}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
            <option value="">Tous les statuts</option>
            {ALL_STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
          </select>
          <select value={filterType} onChange={e => setFilterType(e.target.value as FeeType | '')}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
            <option value="">Tous les types</option>
            {ALL_FEE_TYPES.map(t => <option key={t} value={t}>{feeTypeLabels[t]}</option>)}
          </select>
          <select value={filterMethod} onChange={e => setFilterMethod(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
            <option value="">Toutes méthodes</option>
            {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <select value={filterClub} onChange={e => setFilterClub(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500">
            <option value="">Tous les clubs</option>
            {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {(search || filterStatus || filterType || filterClub || filterMethod) && (
            <button onClick={() => { setSearch(''); setFilterStatus(''); setFilterType(''); setFilterClub(''); setFilterMethod(''); }}
              className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
              <X size={14} /> Réinitialiser
            </button>
          )}
          <button onClick={() => { fetchAll(); fetchKpis(); }} className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-600">
            <RefreshCw size={15} />
          </button>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-20 text-gray-400">
              <RefreshCw size={24} className="animate-spin mr-2" /> Chargement...
            </div>
          ) : invoices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <FileText size={40} className="mb-3 opacity-40" />
              <p className="font-medium">Aucune facture trouvée</p>
              <p className="text-sm mt-1">Créez votre première facture ou ajustez les filtres.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Libellé / Type</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Athlète / Club</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Montant dû</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Montant payé</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Statut</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Méthode</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Échéance</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invoices.map(inv => {
                    const sc = statusConfig[inv.payment_status] ?? statusConfig['en_attente'];
                    const isOverdue = inv.payment_status === 'en_attente' && inv.due_date && new Date(inv.due_date) < new Date();
                    const hasMobileMoney = isMobileMoney(inv.payment_method);
                    return (
                      <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900 truncate max-w-[200px]">{inv.label}</p>
                          <p className="text-xs text-gray-500">{feeTypeLabels[inv.fee_type]}</p>
                        </td>
                        <td className="px-4 py-3">
                          {inv.athlete_full_name && (
                            <div className="flex items-center gap-1 text-gray-700">
                              <User size={12} className="text-gray-400" />
                              <span className="text-xs">{inv.athlete_full_name}</span>
                            </div>
                          )}
                          {inv.club_name && (
                            <div className="flex items-center gap-1 text-gray-500">
                              <Building2 size={12} className="text-gray-400" />
                              <span className="text-xs">{inv.club_name}</span>
                            </div>
                          )}
                          {!inv.athlete_full_name && !inv.club_name && <span className="text-gray-400 text-xs">—</span>}
                        </td>
                        <td className="px-4 py-3 font-semibold text-gray-900">{formatAmount(inv.amount_due)}</td>
                        <td className="px-4 py-3">
                          <span className={inv.amount_paid >= inv.amount_due ? 'text-green-700 font-semibold' : 'text-gray-700'}>
                            {formatAmount(inv.amount_paid)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                            {React.createElement(sc.icon, { size: 11 })}
                            {sc.label}
                          </span>
                          {isOverdue && (
                            <span className="ml-1 text-xs text-red-600 font-medium">En retard</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {hasMobileMoney && inv.mobile_money_operator ? (
                            <MobileMoneyBadge operator={inv.mobile_money_operator} />
                          ) : (
                            <span className="text-xs text-gray-600">{inv.payment_method || '—'}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-gray-600 text-xs">{formatDate(inv.due_date)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {inv.payment_status === 'en_attente' && (
                              <button onClick={() => handleMarkPaid(inv)}
                                title="Marquer comme payé"
                                className="p-1.5 rounded-lg hover:bg-green-50 text-green-600">
                                <CheckCircle2 size={15} />
                              </button>
                            )}
                            <button onClick={() => setModal({ mode: 'view', invoice: inv })}
                              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
                              <Eye size={15} />
                            </button>
                            <button onClick={() => setModal({ mode: 'edit', invoice: inv })}
                              className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => setDeleteTarget(inv)}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-red-500">
                              <Trash2 size={15} />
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
          {/* Pagination */}
          {!loading && totalCount > 0 && (
            <div className="border-t border-gray-100">
              <div className="px-4 py-2 text-xs text-gray-500">
                {totalCount} facture{totalCount > 1 ? 's' : ''} au total
              </div>
              <Pagination page={page} totalPages={totalPages} onPage={setPage} />
            </div>
          )}
        </div>
      </main>

      {/* Invoice Modal */}
      {modal && (
        <InvoiceModal
          mode={modal.mode}
          invoice={modal.invoice}
          events={events}
          athletes={athletes}
          clubs={clubs}
          onClose={() => setModal(null)}
          onSave={() => { setModal(null); fetchAll(); fetchKpis(); }}
        />
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Supprimer la facture</h3>
            <p className="text-sm text-gray-600 mb-6">
              Êtes-vous sûr de vouloir supprimer <strong>«{deleteTarget.label}»</strong> ? Cette action est irréversible.
            </p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Annuler</button>
              <button onClick={handleDelete} disabled={deleting}
                className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 flex items-center gap-2">
                {deleting && <RefreshCw size={13} className="animate-spin" />}
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
