'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import CompetitionWorkflowBanner from '@/components/CompetitionWorkflowBanner';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  RefreshCw,
  Loader2,
  Smartphone,
  Hash,
  Phone,
  Banknote,
  User,
  Calendar,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Shield,
  FileText,
  Filter,
  Eye,
  History,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type ValidationStatus = 'pending' | 'approved' | 'rejected';
type FilterStatus = 'all' | 'pending' | 'approved' | 'rejected';

interface PendingPayment {
  id: string;
  source_table: string;
  athlete_name: string | null;
  license_no: string | null;
  renewal_type: string | null;
  label: string | null;
  amount_due: number;
  amount_paid: number;
  payment_status: string;
  operator: string | null;
  phone_number: string | null;
  transaction_code: string | null;
  paid_date: string | null;
  created_at: string;
  validated_by: string | null;
  validated_at: string | null;
  rejection_reason: string | null;
  validated_by_name: string | null;
}

interface AuditEntry {
  id: string;
  payment_id: string;
  source_table: string;
  operator: string;
  phone_number: string;
  transaction_code: string;
  amount: number;
  currency: string;
  decision: 'approved' | 'rejected';
  rejection_reason: string | null;
  notes: string | null;
  decided_at: string;
  decided_by_name?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const OPERATOR_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  orange_money: { label: 'Orange Money', color: 'text-orange-700', bg: 'bg-orange-100' },
  mtn_momo: { label: 'MTN MoMo', color: 'text-yellow-700', bg: 'bg-yellow-100' },
  wave: { label: 'Wave', color: 'text-blue-700', bg: 'bg-blue-100' },
};

const RENEWAL_LABELS: Record<string, string> = {
  licence: 'Licence',
  assurance: 'Assurance',
  licence_assurance: 'Licence + Assurance',
};

function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  try {
    return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
  } catch {
    return d;
  }
}

function formatDateTime(d: string | null | undefined) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('fr-FR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return d;
  }
}

function getPaymentStatus(p: PendingPayment): ValidationStatus {
  if (p.validated_at && p.rejection_reason === null && p.validated_by) return 'approved';
  if (p.validated_at && p.rejection_reason !== null) return 'rejected';
  return 'pending';
}

// ─── Reject Modal ─────────────────────────────────────────────────────────────

interface RejectModalProps {
  payment: PendingPayment;
  onConfirm: (reason: string, notes: string) => void;
  onCancel: () => void;
  loading: boolean;
}

function RejectModal({ payment, onConfirm, onCancel, loading }: RejectModalProps) {
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');

  const PRESET_REASONS = [
    'Code de transaction introuvable',
    'Montant incorrect',
    'Numéro de téléphone non correspondant',
    'Transaction déjà utilisée',
    'Opérateur non reconnu',
    'Autre',
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-6 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
              <XCircle className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900">Rejeter le paiement</h3>
              <p className="text-sm text-gray-500">{payment.athlete_name || 'Athlète'} — {payment.transaction_code}</p>
            </div>
          </div>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Motif de rejet *</label>
            <div className="grid grid-cols-1 gap-2 mb-3">
              {PRESET_REASONS.map((r) => (
                <button
                  key={r}
                  onClick={() => setReason(r)}
                  className={`text-left px-3 py-2 rounded-lg text-sm border transition-colors ${
                    reason === r
                      ? 'border-red-500 bg-red-50 text-red-700 font-medium' :'border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            {reason === 'Autre' && (
              <input
                type="text"
                placeholder="Précisez le motif..."
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes internes (optionnel)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observations complémentaires..."
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
            />
          </div>
        </div>
        <div className="p-6 pt-0 flex gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            onClick={() => onConfirm(reason, notes)}
            disabled={loading || !reason.trim()}
            className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-xl text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
            Confirmer le rejet
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Payment Card ─────────────────────────────────────────────────────────────

interface PaymentCardProps {
  payment: PendingPayment;
  onApprove: (p: PendingPayment) => void;
  onReject: (p: PendingPayment) => void;
  actionLoading: string | null;
}

function PaymentCard({ payment, onApprove, onReject, actionLoading }: PaymentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const status = getPaymentStatus(payment);
  const opInfo = OPERATOR_LABELS[payment.operator || ''] || { label: payment.operator || '—', color: 'text-gray-700', bg: 'bg-gray-100' };
  const isLoading = actionLoading === payment.id;

  return (
    <div className={`bg-white rounded-2xl border transition-all ${
      status === 'pending' ? 'border-amber-200 shadow-sm' :
      status === 'approved' ? 'border-green-200' : 'border-red-200'
    }`}>
      {/* Header */}
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
              status === 'pending' ? 'bg-amber-100' :
              status === 'approved' ? 'bg-green-100' : 'bg-red-100'
            }`}>
              {status === 'pending' && <Clock className="w-5 h-5 text-amber-600" />}
              {status === 'approved' && <CheckCircle2 className="w-5 h-5 text-green-600" />}
              {status === 'rejected' && <XCircle className="w-5 h-5 text-red-600" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-gray-900 text-sm">{payment.athlete_name || 'Athlète inconnu'}</span>
                {payment.license_no && (
                  <span className="text-xs text-gray-400 font-mono">{payment.license_no}</span>
                )}
              </div>
              {payment.renewal_type && (
                <span className="text-xs text-gray-500">{RENEWAL_LABELS[payment.renewal_type] || payment.renewal_type}</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${opInfo.bg} ${opInfo.color}`}>
              <Smartphone className="w-3 h-3" />
              {opInfo.label}
            </span>
          </div>
        </div>

        {/* Key details row */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
              <Hash className="w-3 h-3" /> Référence
            </div>
            <p className="text-sm font-mono font-semibold text-gray-900 truncate">{payment.transaction_code || '—'}</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
              <Phone className="w-3 h-3" /> Téléphone
            </div>
            <p className="text-sm font-semibold text-gray-900">{payment.phone_number || '—'}</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
              <Banknote className="w-3 h-3" /> Montant
            </div>
            <p className="text-sm font-bold text-gray-900">{(payment.amount_due || 0).toLocaleString('fr-FR')} FCFA</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
              <Calendar className="w-3 h-3" /> Date
            </div>
            <p className="text-sm text-gray-900">{formatDate(payment.paid_date || payment.created_at)}</p>
          </div>
        </div>

        {/* Status info */}
        {status === 'approved' && (
          <div className="mt-3 flex items-center gap-2 text-xs text-green-700 bg-green-50 rounded-xl px-3 py-2">
            <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
            <span>Approuvé par <strong>{payment.validated_by_name || 'Staff'}</strong> le {formatDateTime(payment.validated_at)}</span>
          </div>
        )}
        {status === 'rejected' && (
          <div className="mt-3 flex items-center gap-2 text-xs text-red-700 bg-red-50 rounded-xl px-3 py-2">
            <XCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>Rejeté — <strong>{payment.rejection_reason}</strong></span>
          </div>
        )}

        {/* Actions */}
        <div className="mt-4 flex items-center gap-2">
          {status === 'pending' && (
            <>
              <button
                onClick={() => onApprove(payment)}
                disabled={isLoading}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 text-white rounded-xl text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Approuver
              </button>
              <button
                onClick={() => onReject(payment)}
                disabled={isLoading}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-xl text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                Rejeter
              </button>
            </>
          )}
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1.5 px-3 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <Eye className="w-4 h-4" />
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Expanded details */}
        {expanded && (
          <div className="mt-4 pt-4 border-t border-gray-100 space-y-2 text-sm text-gray-600">
            <div className="flex justify-between">
              <span className="text-gray-400">Label</span>
              <span className="font-medium text-gray-800">{payment.label || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Montant payé</span>
              <span className="font-medium text-gray-800">{(payment.amount_paid || 0).toLocaleString('fr-FR')} FCFA</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Statut paiement</span>
              <span className="font-medium text-gray-800">{payment.payment_status}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Soumis le</span>
              <span className="font-medium text-gray-800">{formatDateTime(payment.created_at)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Audit Trail ──────────────────────────────────────────────────────────────

interface AuditTrailProps {
  entries: AuditEntry[];
  loading: boolean;
}

function AuditTrail({ entries, loading }: AuditTrailProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }
  if (entries.length === 0) {
    return (
      <div className="text-center py-12 text-gray-400">
        <History className="w-10 h-10 mx-auto mb-3 opacity-40" />
        <p className="text-sm">Aucune décision enregistrée</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {entries.map((entry) => {
        const opInfo = OPERATOR_LABELS[entry.operator] || { label: entry.operator, color: 'text-gray-700', bg: 'bg-gray-100' };
        return (
          <div key={entry.id} className={`flex gap-4 p-4 rounded-xl border ${
            entry.decision === 'approved' ? 'border-green-100 bg-green-50/50' : 'border-red-100 bg-red-50/50'
          }`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
              entry.decision === 'approved' ? 'bg-green-100' : 'bg-red-100'
            }`}>
              {entry.decision === 'approved'
                ? <CheckCircle2 className="w-4 h-4 text-green-600" />
                : <XCircle className="w-4 h-4 text-red-600" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${opInfo.bg} ${opInfo.color}`}>{opInfo.label}</span>
                <span className="text-xs font-mono text-gray-600">{entry.transaction_code}</span>
                <span className="text-xs text-gray-400">{entry.phone_number}</span>
              </div>
              <div className="mt-1 flex items-center gap-3 flex-wrap">
                <span className="text-sm font-bold text-gray-900">{entry.amount.toLocaleString('fr-FR')} {entry.currency}</span>
                {entry.rejection_reason && (
                  <span className="text-xs text-red-600">— {entry.rejection_reason}</span>
                )}
              </div>
              {entry.notes && (
                <p className="text-xs text-gray-500 mt-1 italic">{entry.notes}</p>
              )}
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-400">
                <User className="w-3 h-3" />
                <span>{entry.decided_by_name || 'Staff'}</span>
                <span>·</span>
                <span>{formatDateTime(entry.decided_at)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffMobileMoneyValidationPage() {
  const { user } = useAuth();
  const { isLoading: guardLoading } = useStaffGuard();
  const { showToast, toasts, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();
  const supabase = createClient();

  const [payments, setPayments] = useState<PendingPayment[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [auditLoading, setAuditLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PendingPayment | null>(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('pending');
  const [activeTab, setActiveTab] = useState<'payments' | 'audit'>('payments');

  // ── Fetch payments ──────────────────────────────────────────────────────────
  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('staff_pending_mobile_money')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setPayments((data as PendingPayment[]) || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de chargement';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  // ── Fetch audit trail ───────────────────────────────────────────────────────
  const fetchAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const { data, error } = await supabase
        .from('payment_validation_decisions')
        .select(`
          id, payment_id, source_table, operator, phone_number, transaction_code,
          amount, currency, decision, rejection_reason, notes, decided_at,
          decided_by, user_profiles!payment_validation_decisions_decided_by_fkey(full_name)`)
        .order('decided_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      const mapped: AuditEntry[] = (data || []).map((d: Record<string, unknown>) => ({
        id: d.id as string,
        payment_id: d.payment_id as string,
        source_table: d.source_table as string,
        operator: d.operator as string,
        phone_number: d.phone_number as string,
        transaction_code: d.transaction_code as string,
        amount: d.amount as number,
        currency: d.currency as string,
        decision: d.decision as 'approved' | 'rejected',
        rejection_reason: d.rejection_reason as string | null,
        notes: d.notes as string | null,
        decided_at: d.decided_at as string,
        decided_by_name: (d.user_profiles as { full_name?: string } | null)?.full_name || undefined,
      }));
      setAuditEntries(mapped);
    } catch {
      // silent
    } finally {
      setAuditLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    fetchPayments();
    fetchAudit();
  }, [fetchPayments, fetchAudit]);

  // ── Approve ─────────────────────────────────────────────────────────────────
  const handleApprove = async (payment: PendingPayment) => {
    if (!user?.id) return;
    setActionLoading(payment.id);
    try {
      // 1. Update participation_fees
      const { error: updateErr } = await supabase
        .from('participation_fees')
        .update({
          payment_status: 'payé',
          validated_by: user.id,
          validated_at: new Date().toISOString(),
          rejection_reason: null,
          renewal_triggered: true,
          renewal_triggered_at: new Date().toISOString(),
        })
        .eq('id', payment.id);
      if (updateErr) throw updateErr;

      // 2. Insert audit decision
      const { error: auditErr } = await supabase
        .from('payment_validation_decisions')
        .insert({
          source_table: payment.source_table,
          payment_id: payment.id,
          operator: payment.operator || '',
          phone_number: payment.phone_number || '',
          transaction_code: payment.transaction_code || '',
          amount: payment.amount_due,
          currency: 'FCFA',
          decision: 'approved',
          decided_by: user.id,
          decided_at: new Date().toISOString(),
        });
      if (auditErr) throw auditErr;

      // 3. Trigger workflow-step-notify for the validation step (fire-and-forget)
      if (activeCompetition?.id) {
        fetch('/api/competition/workflow-step-notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            competition_id: activeCompetition.id,
            competition_name: activeCompetition.name,
            step: 'validation',
            triggered_by: user.id,
          }),
        }).catch((err) => {
          console.warn('[workflow-step-notify] validation trigger failed:', err);
        });
      }

      showToast('Paiement approuvé avec succès', 'success');
      await fetchPayments();
      await fetchAudit();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l\'approbation';
      showToast(msg, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Reject ──────────────────────────────────────────────────────────────────
  const handleRejectConfirm = async (reason: string, notes: string) => {
    if (!rejectTarget || !user?.id) return;
    const payment = rejectTarget;
    setActionLoading(payment.id);
    try {
      // 1. Update participation_fees
      const { error: updateErr } = await supabase
        .from('participation_fees')
        .update({
          payment_status: 'annulé',
          validated_by: user.id,
          validated_at: new Date().toISOString(),
          rejection_reason: reason,
        })
        .eq('id', payment.id);
      if (updateErr) throw updateErr;

      // 2. Insert audit decision
      const { error: auditErr } = await supabase
        .from('payment_validation_decisions')
        .insert({
          source_table: payment.source_table,
          payment_id: payment.id,
          operator: payment.operator || '',
          phone_number: payment.phone_number || '',
          transaction_code: payment.transaction_code || '',
          amount: payment.amount_due,
          currency: 'FCFA',
          decision: 'rejected',
          rejection_reason: reason,
          notes: notes || null,
          decided_by: user.id,
          decided_at: new Date().toISOString(),
        });
      if (auditErr) throw auditErr;

      showToast('Paiement rejeté', 'info');
      setRejectTarget(null);
      await fetchPayments();
      await fetchAudit();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du rejet';
      showToast(msg, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Filter ──────────────────────────────────────────────────────────────────
  const filteredPayments = payments.filter((p) => {
    const status = getPaymentStatus(p);
    if (filterStatus !== 'all' && status !== filterStatus) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        (p.athlete_name || '').toLowerCase().includes(q) ||
        (p.license_no || '').toLowerCase().includes(q) ||
        (p.transaction_code || '').toLowerCase().includes(q) ||
        (p.phone_number || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const counts = {
    pending: payments.filter((p) => getPaymentStatus(p) === 'pending').length,
    approved: payments.filter((p) => getPaymentStatus(p) === 'approved').length,
    rejected: payments.filter((p) => getPaymentStatus(p) === 'rejected').length,
  };

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <CompetitionWorkflowBanner
        currentStep="validation"
        completedSteps={['enrollment']}
        showNextStep={true}
        nextStepHref="/tirages-au-sort"
        nextStepLabel="Étape suivante : Tirages au Sort"
      />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      {rejectTarget && (
        <RejectModal
          payment={rejectTarget}
          onConfirm={handleRejectConfirm}
          onCancel={() => setRejectTarget(null)}
          loading={actionLoading === rejectTarget.id}
        />
      )}

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Page Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Validation Paiements Mobile Money</h1>
              <p className="text-sm text-gray-500">Approuver ou rejeter les paiements en attente — renouvellements licences & assurances</p>
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-2xl border border-amber-200 p-4">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="w-4 h-4 text-amber-500" />
              <span className="text-xs font-medium text-amber-600">En attente</span>
            </div>
            <p className="text-3xl font-bold text-gray-900">{counts.pending}</p>
          </div>
          <div className="bg-white rounded-2xl border border-green-200 p-4">
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle2 className="w-4 h-4 text-green-500" />
              <span className="text-xs font-medium text-green-600">Approuvés</span>
            </div>
            <p className="text-3xl font-bold text-gray-900">{counts.approved}</p>
          </div>
          <div className="bg-white rounded-2xl border border-red-200 p-4">
            <div className="flex items-center gap-2 mb-1">
              <XCircle className="w-4 h-4 text-red-500" />
              <span className="text-xs font-medium text-red-600">Rejetés</span>
            </div>
            <p className="text-3xl font-bold text-gray-900">{counts.rejected}</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-6 w-fit">
          <button
            onClick={() => setActiveTab('payments')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeTab === 'payments' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            Paiements
            {counts.pending > 0 && (
              <span className="bg-amber-500 text-white text-xs rounded-full px-1.5 py-0.5 min-w-[20px] text-center">
                {counts.pending}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeTab === 'audit' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <History className="w-4 h-4" />
            Journal d&apos;audit
            <span className="bg-gray-200 text-gray-600 text-xs rounded-full px-1.5 py-0.5 min-w-[20px] text-center">
              {auditEntries.length}
            </span>
          </button>
        </div>

        {activeTab === 'payments' && (
          <>
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3 mb-6">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher par athlète, licence, référence..."
                  className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                />
              </div>
              <div className="flex gap-2">
                {(['all', 'pending', 'approved', 'rejected'] as FilterStatus[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => setFilterStatus(s)}
                    className={`px-3 py-2.5 rounded-xl text-sm font-medium transition-colors border ${
                      filterStatus === s
                        ? 'bg-blue-600 text-white border-blue-600' :'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    {s === 'all' ? 'Tous' : s === 'pending' ? 'En attente' : s === 'approved' ? 'Approuvés' : 'Rejetés'}
                  </button>
                ))}
                <button
                  onClick={() => { fetchPayments(); fetchAudit(); }}
                  className="p-2.5 border border-gray-200 rounded-xl text-gray-500 hover:bg-gray-50 transition-colors bg-white"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Payment list */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
              </div>
            ) : filteredPayments.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
                {filterStatus === 'pending' ? (
                  <>
                    <CheckCircle2 className="w-12 h-12 mx-auto mb-3 text-green-400" />
                    <p className="font-medium text-gray-700">Aucun paiement en attente</p>
                    <p className="text-sm text-gray-400 mt-1">Tous les paiements ont été traités</p>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                    <p className="font-medium text-gray-700">Aucun résultat</p>
                    <p className="text-sm text-gray-400 mt-1">Modifiez vos filtres de recherche</p>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {filteredPayments.map((payment) => (
                  <PaymentCard
                    key={payment.id}
                    payment={payment}
                    onApprove={handleApprove}
                    onReject={setRejectTarget}
                    actionLoading={actionLoading}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === 'audit' && (
          <div className="bg-white rounded-2xl border border-gray-100 p-6">
            <div className="flex items-center gap-2 mb-6">
              <FileText className="w-5 h-5 text-gray-500" />
              <h2 className="font-semibold text-gray-900">Journal des décisions</h2>
              <span className="text-xs text-gray-400 ml-auto">100 dernières entrées</span>
            </div>
            <AuditTrail entries={auditEntries} loading={auditLoading} />
          </div>
        )}
      </div>
    </div>
  );
}
