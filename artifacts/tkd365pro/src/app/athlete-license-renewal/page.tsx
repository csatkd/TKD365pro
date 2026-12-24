'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import {
  Shield, Clock, CheckCircle, XCircle, AlertTriangle, CreditCard,
  RefreshCw, ChevronRight, FileText, Phone, Hash, Calendar,
  ArrowRight, Loader2, Info, Banknote, Smartphone,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type RenewalStatus = 'expiring' | 'pending_validation' | 'approved' | 'expired';

interface LicenseInfo {
  id: string;
  name: string;
  license_no: string;
  license_status: string;
  license_expiry_date: string | null;
  insurance_valid: boolean;
  insurance_expiry_date: string | null;
  insurance_provider: string | null;
  club: string;
  belt: string;
}

interface RenewalPayment {
  id: string;
  renewal_type: string;
  label: string;
  amount_due: number;
  amount_paid: number;
  payment_status: string;
  payment_method: string | null;
  mobile_money_operator: string | null;
  mobile_money_phone: string | null;
  mobile_money_transaction_code: string | null;
  renewal_triggered: boolean;
  renewal_triggered_at: string | null;
  paid_date: string | null;
  rejection_reason: string | null;
  created_at: string;
}

interface PaymentFormData {
  operator: string;
  phone: string;
  transaction_code: string;
  renewal_type: 'licence' | 'assurance' | 'licence_assurance';
}

// ─── Operator config — keys must match DB values used in staff_pending_mobile_money ──

const OPERATORS: { value: string; label: string }[] = [
  { value: 'orange_money', label: 'Orange Money' },
  { value: 'mtn_momo',     label: 'MTN MoMo' },
  { value: 'wave',         label: 'Wave' },
  { value: 'moov_money',   label: 'Moov Money' },
  { value: 'virement',     label: 'Virement Bancaire' },
];

function operatorLabel(value: string | null): string {
  if (!value) return '—';
  return OPERATORS.find(o => o.value === value)?.label ?? value;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch {
    return d;
  }
}

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function getRenewalStatus(license: LicenseInfo): RenewalStatus {
  const days = daysUntil(license.license_expiry_date);
  if (license.license_status === 'expired' || (days !== null && days < 0)) return 'expired';
  if (days !== null && days <= 60) return 'expiring';
  return 'approved';
}

const STATUS_CONFIG: Record<RenewalStatus, {
  label: string;
  sublabel: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  ring: string;
}> = {
  expiring: {
    label: 'Expiration Imminente',
    sublabel: 'Votre licence expire bientôt — renouvelez maintenant',
    icon: AlertTriangle,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    ring: 'ring-amber-400',
  },
  pending_validation: {
    label: 'En Attente de Validation',
    sublabel: 'Paiement reçu — en cours de traitement par la fédération',
    icon: Clock,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    ring: 'ring-blue-400',
  },
  approved: {
    label: 'Licence Active',
    sublabel: 'Votre licence est valide et à jour',
    icon: CheckCircle,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    ring: 'ring-emerald-400',
  },
  expired: {
    label: 'Licence Expirée',
    sublabel: 'Votre licence a expiré — renouvellement requis',
    icon: XCircle,
    color: 'text-red-600',
    bg: 'bg-red-50',
    border: 'border-red-200',
    ring: 'ring-red-400',
  },
};

const TIMELINE_STEPS: { key: RenewalStatus; label: string; desc: string }[] = [
  { key: 'expiring',           label: 'Avis de Renouvellement', desc: 'Notification envoyée 60 jours avant expiration' },
  { key: 'pending_validation', label: 'Paiement Soumis',        desc: 'Preuve de paiement transmise à la fédération' },
  { key: 'approved',           label: 'Licence Renouvelée',     desc: 'Validation confirmée, licence active' },
];

// ─── Timeline Component ───────────────────────────────────────────────────────

function RenewalTimeline({ currentStatus, pendingPayment }: { currentStatus: RenewalStatus; pendingPayment: boolean }) {
  const stepOrder: RenewalStatus[] = ['expiring', 'pending_validation', 'approved'];

  const getStepState = (stepKey: RenewalStatus): 'done' | 'active' | 'upcoming' => {
    if (currentStatus === 'expired') {
      return stepKey === 'expiring' ? 'done' : 'upcoming';
    }
    const currentIdx = stepOrder.indexOf(currentStatus);
    const stepIdx = stepOrder.indexOf(stepKey);
    if (pendingPayment && stepKey === 'pending_validation') return 'active';
    if (stepIdx < currentIdx) return 'done';
    if (stepIdx === currentIdx) return 'active';
    return 'upcoming';
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
      <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-6">Parcours de Renouvellement</h2>
      <div className="relative">
        {/* Connector line */}
        <div className="absolute left-5 top-5 bottom-5 w-0.5 bg-gray-100" />

        <div className="space-y-6">
          {TIMELINE_STEPS.map((step) => {
            const state = getStepState(step.key);
            return (
              <div key={step.key} className="relative flex items-start gap-4 pl-1">
                {/* Node */}
                <div className={`relative z-10 flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all ${
                  state === 'done'    ? 'bg-emerald-500 border-emerald-500 shadow-sm shadow-emerald-200' :
                  state === 'active'? 'bg-white border-orange-400 ring-4 ring-orange-100' : 'bg-white border-gray-200'
                }`}>
                  {state === 'done' ? (
                    <CheckCircle className="w-4 h-4 text-white" />
                  ) : state === 'active' ? (
                    <div className="w-2.5 h-2.5 rounded-full bg-orange-400" />
                  ) : (
                    <div className="w-2 h-2 rounded-full bg-gray-300" />
                  )}
                </div>

                {/* Content */}
                <div className={`flex-1 pb-1 ${state === 'upcoming' ? 'opacity-40' : ''}`}>
                  <p className={`text-sm font-semibold ${
                    state === 'done'   ? 'text-emerald-700' :
                    state === 'active'? 'text-gray-900' : 'text-gray-400'
                  }`}>{step.label}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{step.desc}</p>
                  {state === 'active' && (
                    <span className="inline-flex items-center gap-1 mt-1.5 text-xs font-medium text-orange-600 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
                      En cours
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Payment Form ─────────────────────────────────────────────────────────────

function PaymentSubmitForm({
  athleteId,
  onSuccess,
}: {
  athleteId: string;
  onSuccess: () => void;
}) {
  const supabase = createClient();
  const { profile } = useAuth();
  const [form, setForm] = useState<PaymentFormData>({
    operator: '',
    phone: '',
    transaction_code: '',
    renewal_type: 'licence',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const AMOUNTS: Record<string, number> = {
    licence: 15000,
    assurance: 8000,
    licence_assurance: 22000,
  };

  const RENEWAL_LABELS: Record<string, string> = {
    licence: 'Renouvellement Licence',
    assurance: 'Renouvellement Assurance',
    licence_assurance: 'Renouvellement Licence + Assurance',
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.operator || !form.phone || !form.transaction_code) {
      setError('Veuillez remplir tous les champs obligatoires.');
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      const amount = AMOUNTS[form.renewal_type];
      const label = RENEWAL_LABELS[form.renewal_type];

      // 1. Insert into participation_fees (the source of truth for staff validation)
      const { data: inserted, error: insertError } = await supabase
        .from('participation_fees')
        .insert({
          label,
          amount_due: amount,
          amount_paid: amount,
          payment_status: 'en_attente',
          payment_method: 'mobile_money',
          mobile_money_operator: form.operator,
          mobile_money_phone: form.phone,
          mobile_money_transaction_code: form.transaction_code,
          renewal_type: form.renewal_type,
          renewal_athlete_id: athleteId,
          renewal_triggered: false,
          paid_date: new Date().toISOString(),
        })
        .select('id')
        .single();

      if (insertError) throw insertError;

      // 2. Insert into mobile_money_audit_trail for full traceability
      const auditOperator = ['orange_money', 'mtn_momo', 'wave'].includes(form.operator)
        ? form.operator
        : 'orange_money'; // fallback for operators not in the strict CHECK constraint

      const { error: auditError } = await supabase
        .from('mobile_money_audit_trail')
        .insert({
          payment_type: 'athlete_renewal',
          payment_id: inserted.id,
          operator: auditOperator,
          phone_number: form.phone,
          transaction_code: form.transaction_code,
          amount,
          currency: 'FCFA',
          validation_status: 'pending',
          created_by: profile?.id ?? null,
        });

      // Audit trail failure is non-blocking — log but don't fail the submission
      if (auditError) {
        console.warn('Audit trail insert failed (non-blocking):', auditError.message);
      }

      setOpen(false);
      onSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la soumission.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3 px-6 rounded-xl transition-colors shadow-sm shadow-orange-200"
      >
        <CreditCard className="w-4 h-4" />
        Soumettre un Paiement Mobile Money
        <ArrowRight className="w-4 h-4" />
      </button>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-orange-200 shadow-sm p-6 space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-gray-900 flex items-center gap-2">
          <Banknote className="w-4 h-4 text-orange-500" />
          Soumettre un Paiement Mobile Money
        </h3>
        <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-600 text-sm">Annuler</button>
      </div>

      {/* Instructions */}
      <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl p-3 text-sm text-blue-800">
        <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-blue-500" />
        <span>
          Effectuez d&apos;abord votre paiement via votre application Mobile Money, puis saisissez le code de transaction reçu par SMS pour validation par la fédération.
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Renewal type */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1.5">Type de Renouvellement</label>
          <div className="grid grid-cols-1 gap-2">
            {([
              { value: 'licence', label: 'Licence uniquement', amount: '15 000 FCFA' },
              { value: 'assurance', label: 'Assurance uniquement', amount: '8 000 FCFA' },
              { value: 'licence_assurance', label: 'Licence + Assurance', amount: '22 000 FCFA' },
            ] as const).map((opt) => (
              <label key={opt.value} className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                form.renewal_type === opt.value
                  ? 'border-orange-400 bg-orange-50' : 'border-gray-200 hover:border-gray-300'
              }`}>
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="renewal_type"
                    value={opt.value}
                    checked={form.renewal_type === opt.value}
                    onChange={() => setForm(f => ({ ...f, renewal_type: opt.value }))}
                    className="accent-orange-500"
                  />
                  <span className="text-sm font-medium text-gray-800">{opt.label}</span>
                </div>
                <span className="text-sm font-bold text-orange-600">{opt.amount}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Operator */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1.5">
            <Smartphone className="inline w-3.5 h-3.5 mr-1" />
            Opérateur Mobile Money
          </label>
          <select
            value={form.operator}
            onChange={e => setForm(f => ({ ...f, operator: e.target.value }))}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 bg-white"
            required
          >
            <option value="">Sélectionner un opérateur</option>
            {OPERATORS.map(op => (
              <option key={op.value} value={op.value}>{op.label}</option>
            ))}
          </select>
        </div>

        {/* Phone */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1.5">
            <Phone className="inline w-3.5 h-3.5 mr-1" />
            Numéro de Téléphone utilisé pour le paiement
          </label>
          <input
            type="tel"
            value={form.phone}
            onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
            placeholder="ex: 07 00 00 00 00"
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            required
          />
        </div>

        {/* Transaction code */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1.5">
            <Hash className="inline w-3.5 h-3.5 mr-1" />
            Code de Transaction (reçu par SMS)
          </label>
          <input
            type="text"
            value={form.transaction_code}
            onChange={e => setForm(f => ({ ...f, transaction_code: e.target.value.toUpperCase() }))}
            placeholder="ex: TXN-2026-XXXXXX"
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 font-mono"
            required
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-semibold py-3 rounded-xl transition-colors"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
          {submitting ? 'Envoi en cours…' : 'Confirmer le Paiement'}
        </button>
      </form>
    </div>
  );
}

// ─── Payment History Card ─────────────────────────────────────────────────────

function PaymentHistoryCard({ payment }: { payment: RenewalPayment }) {
  const statusMap: Record<string, { label: string; color: string; bg: string }> = {
    pending:              { label: 'En attente de validation', color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200' },
    pending_verification: { label: 'Vérification requise',     color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' },
    paid:                 { label: 'Validé',                   color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
    cancelled:            { label: 'Annulé',                   color: 'text-red-700',    bg: 'bg-red-50 border-red-200' },
    refunded:             { label: 'Remboursé',                color: 'text-gray-600',   bg: 'bg-gray-50 border-gray-200' },
  };
  const s = statusMap[payment.payment_status] ?? statusMap.pending;

  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center flex-shrink-0">
            <FileText className="w-4 h-4 text-gray-500" />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-900">{payment.label}</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {payment.mobile_money_operator && (
                <span>{operatorLabel(payment.mobile_money_operator)} · </span>
              )}
              {payment.mobile_money_phone && (
                <span>{payment.mobile_money_phone} · </span>
              )}
              {payment.mobile_money_transaction_code && (
                <span className="font-mono">{payment.mobile_money_transaction_code}</span>
              )}
            </p>
            <p className="text-xs text-gray-400 mt-1 flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {formatDate(payment.created_at)}
            </p>
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <p className="text-sm font-bold text-gray-900">
            {formatCurrencyXOF(payment.amount_paid)}
          </p>
          <span className={`inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full border ${s.bg} ${s.color}`}>
            {s.label}
          </span>
        </div>
      </div>

      {/* Rejection reason */}
      {payment.rejection_reason && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg p-2.5 text-xs text-red-700">
          <XCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
          <span><strong>Motif de rejet :</strong> {payment.rejection_reason}</span>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteLicenseRenewalPage() {
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete']);
  const supabase = createClient();

  const [license, setLicense] = useState<LicenseInfo | null>(null);
  const [payments, setPayments] = useState<RenewalPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      const { data: athleteData } = await supabase
        .from('athletes').select('id, name, license_no, license_status, license_expiry_date, insurance_valid, insurance_expiry_date, insurance_provider, club, belt').eq('user_id', profile.id)
        .maybeSingle();

      if (athleteData) {
        setLicense(athleteData as LicenseInfo);

        const { data: paymentData } = await supabase
          .from('participation_fees').select('id, renewal_type, label, amount_due, amount_paid, payment_status, payment_method, mobile_money_operator, mobile_money_phone, mobile_money_transaction_code, renewal_triggered, renewal_triggered_at, paid_date, rejection_reason, created_at').eq('renewal_athlete_id', athleteData.id).not('renewal_type', 'is', null).order('created_at', { ascending: false });

        setPayments((paymentData as RenewalPayment[]) ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [profile?.id, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchData(); }, [fetchData]);

  if (guardLoading || loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
            <p className="text-sm text-gray-500">Chargement de votre licence…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // Determine status — a rejected payment allows resubmission
  const hasPendingPayment = payments.some(p => p.payment_status === 'pending');
  const hasRejectedPayment = payments.some(p => p.rejection_reason !== null && p.payment_status !== 'paid');
  const hasValidatedPayment = payments.some(p => p.payment_status === 'paid' && p.renewal_triggered);

  const renewalStatus: RenewalStatus = hasValidatedPayment
    ? 'approved': hasPendingPayment? 'pending_validation': license? getRenewalStatus(license): 'expired';

  const statusCfg = STATUS_CONFIG[renewalStatus];
  const StatusIcon = statusCfg.icon;
  const daysLeft = license ? daysUntil(license.license_expiry_date) : null;
  const insExpDays = license ? daysUntil(license.insurance_expiry_date) : null;

  // Allow payment submission when: expiring, expired, or after a rejection
  const canSubmitPayment = renewalStatus === 'expiring' || renewalStatus === 'expired' || hasRejectedPayment;

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">

        {/* Header */}
        <div>
          <div className="flex items-center gap-2 text-xs text-gray-400 mb-3">
            <Shield className="w-3.5 h-3.5" />
            <span>Espace Athlète</span>
            <ChevronRight className="w-3 h-3" />
            <span className="text-gray-600 font-medium">Renouvellement Licence</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Renouvellement de Licence</h1>
          <p className="text-sm text-gray-500 mt-1">Suivez le statut de votre licence et soumettez vos paiements Mobile Money</p>
        </div>

        {/* Status Banner */}
        <div className={`rounded-2xl border-2 ${statusCfg.border} ${statusCfg.bg} p-5`}>
          <div className="flex items-start gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${statusCfg.bg} border ${statusCfg.border}`}>
              <StatusIcon className={`w-6 h-6 ${statusCfg.color}`} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className={`text-base font-bold ${statusCfg.color}`}>{statusCfg.label}</h2>
                {daysLeft !== null && renewalStatus !== 'approved' && (
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${statusCfg.border} ${statusCfg.color} ${statusCfg.bg}`}>
                    {daysLeft > 0 ? `${daysLeft}j restants` : `Expiré il y a ${Math.abs(daysLeft)}j`}
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-600 mt-0.5">{statusCfg.sublabel}</p>
            </div>
          </div>

          {/* License details */}
          {license && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="bg-white/70 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-0.5">N° Licence</p>
                <p className="text-sm font-mono font-bold text-gray-900">{license.license_no || '—'}</p>
              </div>
              <div className="bg-white/70 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-0.5">Expiration Licence</p>
                <p className="text-sm font-semibold text-gray-900">{formatDate(license.license_expiry_date)}</p>
              </div>
              <div className="bg-white/70 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-0.5">Assurance</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  {license.insurance_valid ? (
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-500" />
                  )}
                  <span className="text-sm font-semibold text-gray-900">
                    {license.insurance_valid ? 'Valide' : 'Expirée'}
                  </span>
                </div>
              </div>
              <div className="bg-white/70 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-0.5">Expiration Assurance</p>
                <p className="text-sm font-semibold text-gray-900">
                  {formatDate(license.insurance_expiry_date)}
                  {insExpDays !== null && insExpDays <= 30 && insExpDays > 0 && (
                    <span className="ml-1 text-xs text-amber-600">({insExpDays}j)</span>
                  )}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Timeline */}
        <RenewalTimeline currentStatus={renewalStatus} pendingPayment={hasPendingPayment} />

        {/* Rejection notice — allow resubmission */}
        {hasRejectedPayment && !hasPendingPayment && (
          <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-800">
            <XCircle className="w-5 h-5 flex-shrink-0 text-red-500 mt-0.5" />
            <div>
              <p className="font-semibold">Paiement rejeté par la fédération</p>
              <p className="mt-0.5 text-red-700">
                Votre dernier paiement a été rejeté. Vérifiez le motif ci-dessous et soumettez un nouveau paiement avec les informations correctes.
              </p>
            </div>
          </div>
        )}

        {/* Action Section */}
        {canSubmitPayment && license && (
          <div className="space-y-3">
            {!hasRejectedPayment && (
              <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-800">
                <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-500" />
                <span>
                  Effectuez votre paiement via Mobile Money, puis soumettez le code de transaction ci-dessous pour validation par la fédération.
                </span>
              </div>
            )}
            <PaymentSubmitForm
              athleteId={license.id}
              onSuccess={() => setRefreshKey(k => k + 1)}
            />
          </div>
        )}

        {renewalStatus === 'pending_validation' && (
          <div className="flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-2xl p-4 text-sm text-blue-800">
            <Clock className="w-5 h-5 flex-shrink-0 text-blue-500 mt-0.5" />
            <div>
              <p className="font-semibold">Paiement en cours de vérification</p>
              <p className="mt-0.5 text-blue-700">La fédération traite votre demande sous 24–48h ouvrées. Vous recevrez une notification dès validation.</p>
            </div>
          </div>
        )}

        {renewalStatus === 'approved' && (
          <div className="flex items-start gap-3 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-sm text-emerald-800">
            <CheckCircle className="w-5 h-5 flex-shrink-0 text-emerald-500 mt-0.5" />
            <div>
              <p className="font-semibold">Licence en règle</p>
              <p className="mt-0.5 text-emerald-700">Votre licence est active. Aucune action requise pour le moment.</p>
            </div>
          </div>
        )}

        {/* Payment History */}
        {payments.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-700">Historique des Paiements</h2>
              <button
                onClick={() => setRefreshKey(k => k + 1)}
                className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Actualiser
              </button>
            </div>
            <div className="space-y-2">
              {payments.map(p => (
                <PaymentHistoryCard key={p.id} payment={p} />
              ))}
            </div>
          </div>
        )}

        {/* No athlete profile */}
        {!license && !loading && (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
            <Shield className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-600">Aucun profil athlète trouvé</p>
            <p className="text-xs text-gray-400 mt-1">Votre compte n&apos;est pas encore associé à un profil athlète.</p>
          </div>
        )}
      </div>
    </div>
  );
}
