'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { ShieldCheck, Search, RefreshCw, CheckCircle2, Clock, XCircle, AlertCircle, Upload, Eye, RotateCcw, FileText, Loader2, ChevronRight, X, Banknote, Smartphone, History, User, Phone, Paperclip, Check, Ban, CheckSquare, Square, ListFilter } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentMethod = 'cash' | 'mobile_money' | 'bank_transfer' | 'cheque' | 'other';
type VerificationStatus = 'pending' | 'verified' | 'rejected' | 'override';
type ActiveTab = 'verifications' | 'receipts' | 'overrides' | 'audit';

interface PaymentVerification {
  id: string;
  participation_fee_id: string | null;
  athlete_id: string | null;
  competition_id: string | null;
  verifier_id: string | null;
  payment_method: PaymentMethod;
  amount_declared: number;
  amount_verified: number | null;
  currency: string;
  reference_number: string | null;
  payer_name: string | null;
  payer_phone: string | null;
  verification_status: VerificationStatus;
  verification_notes: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
  // joined
  athlete_name?: string;
  competition_name?: string;
  verifier_name?: string;
}

interface PaymentReceipt {
  id: string;
  verification_id: string;
  uploader_id: string | null;
  file_name: string;
  file_path: string;
  file_size: number | null;
  mime_type: string | null;
  storage_bucket: string;
  uploaded_at: string;
  uploader_name?: string;
  verification_ref?: string;
}

interface StatusOverride {
  id: string;
  participation_fee_id: string | null;
  verification_id: string | null;
  overridden_by: string | null;
  previous_status: string;
  new_status: string;
  override_reason: string;
  override_notes: string | null;
  created_at: string;
  overrider_name?: string;
}

interface AuditEntry {
  id: string;
  actor_id: string | null;
  action_type: string;
  entity_type: string;
  entity_id: string | null;
  previous_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  notes: string | null;
  created_at: string;
  actor_name?: string;
}

interface VerifyModalState {
  open: boolean;
  verification: PaymentVerification | null;
  action: 'verify' | 'reject' | null;
}

interface OverrideModalState {
  open: boolean;
  verificationId: string | null;
  feeId: string | null;
  currentStatus: string;
}

interface BulkActionModalState {
  open: boolean;
  action: 'verify' | 'reject' | null;
  ids: string[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Espèces',
  mobile_money: 'Mobile Money',
  bank_transfer: 'Virement',
  cheque: 'Chèque',
  other: 'Autre',
};

const STATUS_CONFIG: Record<VerificationStatus, { label: string; color: string; icon: React.ElementType }> = {
  pending:  { label: 'En attente',  color: 'text-amber-600 bg-amber-50 border-amber-200',  icon: Clock },
  verified: { label: 'Vérifié',     color: 'text-emerald-600 bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  rejected: { label: 'Rejeté',      color: 'text-red-600 bg-red-50 border-red-200',        icon: XCircle },
  override: { label: 'Override',    color: 'text-purple-600 bg-purple-50 border-purple-200', icon: RotateCcw },
};

function StatusBadge({ status }: { status: VerificationStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.color}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function MethodBadge({ method }: { method: PaymentMethod }) {
  const isDigital = method === 'mobile_money' || method === 'bank_transfer';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${
      isDigital ? 'text-blue-600 bg-blue-50 border-blue-200' : 'text-slate-600 bg-slate-50 border-slate-200'
    }`}>
      {isDigital ? <Smartphone className="w-3 h-3" /> : <Banknote className="w-3 h-3" />}
      {METHOD_LABELS[method] ?? method}
    </span>
  );
}

function formatDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatAmount(amount: number | null, currency = 'TND') {
  if (amount == null) return '—';
  return `${amount.toFixed(2)} ${currency}`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationPaymentAdminPage() {
  const { isAuthorized, isLoading: authLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('verifications');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<VerificationStatus | 'all'>('all');
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | 'all'>('all');
  const [loading, setLoading] = useState(false);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkModal, setBulkModal] = useState<BulkActionModalState>({ open: false, action: null, ids: [] });
  const [bulkNotes, setBulkNotes] = useState('');

  // Data
  const [verifications, setVerifications] = useState<PaymentVerification[]>([]);
  const [receipts, setReceipts] = useState<PaymentReceipt[]>([]);
  const [overrides, setOverrides] = useState<StatusOverride[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);

  // Modals
  const [verifyModal, setVerifyModal] = useState<VerifyModalState>({ open: false, verification: null, action: null });
  const [overrideModal, setOverrideModal] = useState<OverrideModalState>({ open: false, verificationId: null, feeId: null, currentStatus: '' });
  const [uploadModal, setUploadModal] = useState<{ open: boolean; verificationId: string | null }>({ open: false, verificationId: null });
  const [newVerifModal, setNewVerifModal] = useState(false);

  // Form states
  const [verifyForm, setVerifyForm] = useState({ amount_verified: '', notes: '' });
  const [overrideForm, setOverrideForm] = useState({ new_status: '', reason: '', notes: '' });
  const [newVerifForm, setNewVerifForm] = useState({
    payer_name: '', payer_phone: '', payment_method: 'cash' as PaymentMethod,
    amount_declared: '', reference_number: '', notes: '',
  });
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchVerifications = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('payment_verifications')
        .select(`
          *,
          athletes(full_name:name),
          competitions(name),
          verifier:user_profiles!payment_verifications_verifier_id_fkey(full_name)`)
        .order('created_at', { ascending: false });

      if (error) { console.error(error.message); return; }

      setVerifications((data ?? []).map((r: any) => ({
        ...r,
        athlete_name: r.athletes?.full_name ?? '—',
        competition_name: r.competitions?.name ?? '—',
        verifier_name: r.verifier?.full_name ?? '—',
      })));
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const fetchReceipts = useCallback(async () => {
    const { data, error } = await supabase
      .from('payment_receipts')
      .select(`*, uploader:user_profiles!payment_receipts_uploader_id_fkey(full_name)`)
      .order('uploaded_at', { ascending: false });

    if (error) { console.error(error.message); return; }
    setReceipts((data ?? []).map((r: any) => ({
      ...r,
      uploader_name: r.uploader?.full_name ?? '—',
    })));
  }, [supabase]);

  const fetchOverrides = useCallback(async () => {
    const { data, error } = await supabase
      .from('payment_status_overrides')
      .select(`*, overrider:user_profiles!payment_status_overrides_overridden_by_fkey(full_name)`)
      .order('created_at', { ascending: false });

    if (error) { console.error(error.message); return; }
    setOverrides((data ?? []).map((r: any) => ({
      ...r,
      overrider_name: r.overrider?.full_name ?? '—',
    })));
  }, [supabase]);

  const fetchAudit = useCallback(async () => {
    const { data, error } = await supabase
      .from('payment_admin_audit_trail')
      .select(`*, actor:user_profiles!payment_admin_audit_trail_actor_id_fkey(full_name)`)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) { console.error(error.message); return; }
    setAuditEntries((data ?? []).map((r: any) => ({
      ...r,
      actor_name: r.actor?.full_name ?? '—',
    })));
  }, [supabase]);

  const logAudit = useCallback(async (
    actionType: string,
    entityType: string,
    entityId: string | null,
    previousValue: Record<string, unknown> | null,
    newValue: Record<string, unknown> | null,
    notes?: string
  ) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from('payment_admin_audit_trail').insert({
      actor_id: user.id,
      action_type: actionType,
      entity_type: entityType,
      entity_id: entityId,
      previous_value: previousValue,
      new_value: newValue,
      notes: notes ?? null,
    });
  }, [supabase]);

  useEffect(() => {
    if (!isAuthorized) return;
    fetchVerifications();
    fetchReceipts();
    fetchOverrides();
    fetchAudit();
  }, [isAuthorized, fetchVerifications, fetchReceipts, fetchOverrides, fetchAudit]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  const handleVerifyAction = async () => {
    if (!verifyModal.verification || !verifyModal.action) return;
    setSubmitting(true);
    const { data: { user } } = await supabase.auth.getUser();
    const newStatus: VerificationStatus = verifyModal.action === 'verify' ? 'verified' : 'rejected';
    const prev = verifyModal.verification.verification_status;

    const updatePayload: Record<string, unknown> = {
      verification_status: newStatus,
      verification_notes: verifyForm.notes || null,
      verifier_id: user?.id ?? null,
    };
    if (verifyModal.action === 'verify') {
      updatePayload.amount_verified = parseFloat(verifyForm.amount_verified) || verifyModal.verification.amount_declared;
      updatePayload.verified_at = new Date().toISOString();
    }

    const { error } = await supabase
      .from('payment_verifications')
      .update(updatePayload)
      .eq('id', verifyModal.verification.id);

    if (error) {
      addToast({ type: 'error', message: `Erreur: ${error.message}` });
    } else {
      await logAudit(
        verifyModal.action === 'verify' ? 'VERIFY_PAYMENT' : 'REJECT_PAYMENT',
        'payment_verification',
        verifyModal.verification.id,
        { status: prev },
        { status: newStatus, notes: verifyForm.notes },
        verifyForm.notes
      );
      addToast({ type: 'success', message: verifyModal.action === 'verify' ? 'Paiement vérifié avec succès' : 'Paiement rejeté' });
      setVerifyModal({ open: false, verification: null, action: null });
      setVerifyForm({ amount_verified: '', notes: '' });
      fetchVerifications();
      fetchAudit();
    }
    setSubmitting(false);
  };

  const handleOverrideSubmit = async () => {
    if (!overrideForm.new_status || !overrideForm.reason) {
      addToast({ type: 'error', message: 'Nouveau statut et raison requis' });
      return;
    }
    setSubmitting(true);
    const { data: { user } } = await supabase.auth.getUser();

    const { data: inserted, error } = await supabase
      .from('payment_status_overrides')
      .insert({
        participation_fee_id: overrideModal.feeId,
        verification_id: overrideModal.verificationId,
        overridden_by: user?.id ?? null,
        previous_status: overrideModal.currentStatus,
        new_status: overrideForm.new_status,
        override_reason: overrideForm.reason,
        override_notes: overrideForm.notes || null,
      })
      .select()
      .single();

    if (error) {
      addToast({ type: 'error', message: `Erreur: ${error.message}` });
    } else {
      // Also update verification status if linked
      if (overrideModal.verificationId) {
        await supabase
          .from('payment_verifications')
          .update({ verification_status: 'override' as VerificationStatus })
          .eq('id', overrideModal.verificationId);
      }
      await logAudit(
        'STATUS_OVERRIDE',
        'payment_status_override',
        inserted?.id ?? null,
        { status: overrideModal.currentStatus },
        { status: overrideForm.new_status, reason: overrideForm.reason },
        overrideForm.reason
      );
      addToast({ type: 'success', message: 'Override de statut enregistré' });
      setOverrideModal({ open: false, verificationId: null, feeId: null, currentStatus: '' });
      setOverrideForm({ new_status: '', reason: '', notes: '' });
      fetchVerifications();
      fetchOverrides();
      fetchAudit();
    }
    setSubmitting(false);
  };

  const handleUploadReceipt = async () => {
    if (!uploadFile || !uploadModal.verificationId) {
      addToast({ type: 'error', message: 'Sélectionnez un fichier' });
      return;
    }
    setSubmitting(true);
    const { data: { user } } = await supabase.auth.getUser();
    const filePath = `payment-receipts/${uploadModal.verificationId}/${Date.now()}_${uploadFile.name}`;

    const { error: uploadError } = await supabase.storage
      .from('federation-documents')
      .upload(filePath, uploadFile, { upsert: true });

    if (uploadError) {
      addToast({ type: 'error', message: `Erreur upload: ${uploadError.message}` });
      setSubmitting(false);
      return;
    }

    const { error: dbError } = await supabase.from('payment_receipts').insert({
      verification_id: uploadModal.verificationId,
      uploader_id: user?.id ?? null,
      file_name: uploadFile.name,
      file_path: filePath,
      file_size: uploadFile.size,
      mime_type: uploadFile.type,
      storage_bucket: 'federation-documents',
    });

    if (dbError) {
      addToast({ type: 'error', message: `Erreur enregistrement: ${dbError.message}` });
    } else {
      await logAudit('UPLOAD_RECEIPT', 'payment_receipt', uploadModal.verificationId, null, { file_name: uploadFile.name }, `Reçu uploadé: ${uploadFile.name}`);
      addToast({ type: 'success', message: 'Reçu uploadé avec succès' });
      setUploadModal({ open: false, verificationId: null });
      setUploadFile(null);
      fetchReceipts();
      fetchAudit();
    }
    setSubmitting(false);
  };

  const handleCreateVerification = async () => {
    if (!newVerifForm.payer_name || !newVerifForm.amount_declared) {
      addToast({ type: 'error', message: 'Nom payeur et montant requis' });
      return;
    }
    setSubmitting(true);
    const { data: { user } } = await supabase.auth.getUser();

    const { data: inserted, error } = await supabase
      .from('payment_verifications')
      .insert({
        verifier_id: user?.id ?? null,
        payment_method: newVerifForm.payment_method,
        amount_declared: parseFloat(newVerifForm.amount_declared),
        currency: 'TND',
        reference_number: newVerifForm.reference_number || null,
        payer_name: newVerifForm.payer_name,
        payer_phone: newVerifForm.payer_phone || null,
        verification_status: 'pending',
        verification_notes: newVerifForm.notes || null,
      })
      .select()
      .single();

    if (error) {
      addToast({ type: 'error', message: `Erreur: ${error.message}` });
    } else {
      await logAudit('CREATE_VERIFICATION', 'payment_verification', inserted?.id ?? null, null, { payer: newVerifForm.payer_name, amount: newVerifForm.amount_declared }, 'Nouvelle vérification créée');
      addToast({ type: 'success', message: 'Vérification créée' });
      setNewVerifModal(false);
      setNewVerifForm({ payer_name: '', payer_phone: '', payment_method: 'cash', amount_declared: '', reference_number: '', notes: '' });
      fetchVerifications();
      fetchAudit();
    }
    setSubmitting(false);
  };

  // ─── Filtered Data ──────────────────────────────────────────────────────────

  const filteredVerifications = verifications.filter(v => {
    const q = searchQuery.toLowerCase();
    const matchSearch = !q ||
      v.payer_name?.toLowerCase().includes(q) ||
      v.reference_number?.toLowerCase().includes(q) ||
      v.athlete_name?.toLowerCase().includes(q) ||
      v.competition_name?.toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || v.verification_status === statusFilter;
    const matchMethod = methodFilter === 'all' || v.payment_method === methodFilter;
    return matchSearch && matchStatus && matchMethod;
  });

  // Pending verifications in current filtered view (for bulk actions)
  const pendingInView = filteredVerifications.filter(v => v.verification_status === 'pending');
  const allPendingSelected = pendingInView.length > 0 && pendingInView.every(v => selectedIds.has(v.id));
  const somePendingSelected = pendingInView.some(v => selectedIds.has(v.id));

  const toggleSelectAll = () => {
    if (allPendingSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        pendingInView.forEach(v => next.delete(v.id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        pendingInView.forEach(v => next.add(v.id));
        return next;
      });
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openBulkModal = (action: 'verify' | 'reject') => {
    const ids = Array.from(selectedIds).filter(id =>
      filteredVerifications.find(v => v.id === id && v.verification_status === 'pending')
    );
    if (ids.length === 0) {
      addToast({ type: 'error', message: 'Aucun paiement en attente sélectionné' });
      return;
    }
    setBulkNotes('');
    setBulkModal({ open: true, action, ids });
  };

  const handleBulkAction = async () => {
    if (!bulkModal.action || bulkModal.ids.length === 0) return;
    setSubmitting(true);
    const { data: { user } } = await supabase.auth.getUser();
    const newStatus: VerificationStatus = bulkModal.action === 'verify' ? 'verified' : 'rejected';

    const updatePayload: Record<string, unknown> = {
      verification_status: newStatus,
      verification_notes: bulkNotes || null,
      verifier_id: user?.id ?? null,
    };
    if (bulkModal.action === 'verify') {
      updatePayload.verified_at = new Date().toISOString();
    }

    const { error } = await supabase
      .from('payment_verifications')
      .update(updatePayload)
      .in('id', bulkModal.ids);

    if (error) {
      addToast({ type: 'error', message: `Erreur: ${error.message}` });
    } else {
      // Log audit for each
      await Promise.all(bulkModal.ids.map(id =>
        logAudit(
          bulkModal.action === 'verify' ? 'BULK_VERIFY_PAYMENT' : 'BULK_REJECT_PAYMENT',
          'payment_verification',
          id,
          { status: 'pending' },
          { status: newStatus, notes: bulkNotes },
          bulkNotes || `Action groupée: ${bulkModal.action}`
        )
      ));
      addToast({
        type: 'success',
        message: bulkModal.action === 'verify'
          ? `${bulkModal.ids.length} paiement(s) vérifiés avec succès`
          : `${bulkModal.ids.length} paiement(s) rejetés`,
      });
      setSelectedIds(new Set());
      setBulkModal({ open: false, action: null, ids: [] });
      fetchVerifications();
      fetchAudit();
    }
    setSubmitting(false);
  };

  const filteredAudit = auditEntries.filter(a => {
    const q = searchQuery.toLowerCase();
    return !q || a.action_type.toLowerCase().includes(q) || a.actor_name?.toLowerCase().includes(q) || a.notes?.toLowerCase().includes(q);
  });

  // ─── Stats ──────────────────────────────────────────────────────────────────

  const stats = {
    total: verifications.length,
    pending: verifications.filter(v => v.verification_status === 'pending').length,
    verified: verifications.filter(v => v.verification_status === 'verified').length,
    rejected: verifications.filter(v => v.verification_status === 'rejected').length,
    totalVerified: verifications.filter(v => v.verification_status === 'verified').reduce((s, v) => s + (v.amount_verified ?? 0), 0),
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-600" />
              <h1 className="text-lg sm:text-2xl font-bold text-slate-900">Admin Paiements — Fédération</h1>
            </div>
            <p className="text-xs sm:text-sm text-slate-500">Vérification manuelle, reçus, overrides et piste d'audit</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { fetchVerifications(); fetchReceipts(); fetchOverrides(); fetchAudit(); }}
              className="flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 active:scale-95 transition-all min-h-[44px] sm:min-h-0"
            >
              <RefreshCw className="w-4 h-4" />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
            <button
              onClick={() => setNewVerifModal(true)}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 active:scale-95 transition-all min-h-[44px] sm:min-h-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span className="hidden sm:inline">Nouvelle vérification</span>
              <span className="sm:hidden">Nouveau</span>
            </button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
          {[
            { label: 'Total', value: stats.total, color: 'text-slate-700', bg: 'bg-white', icon: FileText },
            { label: 'En attente', value: stats.pending, color: 'text-amber-600', bg: 'bg-amber-50', icon: Clock },
            { label: 'Vérifiés', value: stats.verified, color: 'text-emerald-600', bg: 'bg-emerald-50', icon: CheckCircle2 },
            { label: 'Rejetés', value: stats.rejected, color: 'text-red-600', bg: 'bg-red-50', icon: XCircle },
          ].map(s => {
            const Icon = s.icon;
            return (
              <div key={s.label} className={`${s.bg} rounded-xl border border-slate-200 p-3 sm:p-4 flex items-center gap-2 sm:gap-3`}>
                <div className="p-1.5 sm:p-2 rounded-lg bg-white/80 flex-shrink-0">
                  <Icon className={`w-4 h-4 sm:w-5 sm:h-5 ${s.color}`} />
                </div>
                <div>
                  <p className="text-xs text-slate-500">{s.label}</p>
                  <p className={`text-lg sm:text-xl font-bold ${s.color}`}>{s.value}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 overflow-x-auto">
          {([
            { key: 'verifications', label: 'Vérifications', icon: ShieldCheck },
            { key: 'receipts', label: 'Reçus', icon: Paperclip },
            { key: 'overrides', label: 'Overrides', icon: RotateCcw },
            { key: 'audit', label: 'Audit', icon: History },
          ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap min-h-[44px] sm:min-h-0 flex-1 sm:flex-none justify-center ${
                  activeTab === tab.key
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Search & Filters */}
        {(activeTab === 'verifications' || activeTab === 'audit') && (
          <div className="flex flex-col gap-3 mb-4">
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher payeur, référence, athlète..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[44px] sm:min-h-0"
                />
              </div>
              {activeTab === 'verifications' && (
                <div className="flex gap-2 overflow-x-auto">
                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value as VerificationStatus | 'all')}
                    className="px-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[44px] sm:min-h-0 whitespace-nowrap"
                  >
                    <option value="all">Tous statuts</option>
                    <option value="pending">En attente</option>
                    <option value="verified">Vérifié</option>
                    <option value="rejected">Rejeté</option>
                    <option value="override">Override</option>
                  </select>
                  <select
                    value={methodFilter}
                    onChange={e => setMethodFilter(e.target.value as PaymentMethod | 'all')}
                    className="px-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[44px] sm:min-h-0 whitespace-nowrap"
                  >
                    <option value="all">Tous modes</option>
                    <option value="cash">Espèces</option>
                    <option value="mobile_money">Mobile Money</option>
                    <option value="bank_transfer">Virement</option>
                    <option value="cheque">Chèque</option>
                  </select>
                </div>
              )}
            </div>

            {/* Filter Toggle Pills — verifications tab only */}
            {activeTab === 'verifications' && (
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap overflow-x-auto pb-1">
                <ListFilter className="w-4 h-4 text-slate-400 shrink-0" />
                {([
                  { value: 'all', label: 'Tous', count: verifications.length, activeClass: 'bg-slate-800 text-white border-slate-800' },
                  { value: 'pending', label: 'En attente', count: stats.pending, activeClass: 'bg-amber-500 text-white border-amber-500' },
                  { value: 'verified', label: 'Vérifiés', count: stats.verified, activeClass: 'bg-emerald-600 text-white border-emerald-600' },
                  { value: 'rejected', label: 'Rejetés', count: stats.rejected, activeClass: 'bg-red-600 text-white border-red-600' },
                  { value: 'override', label: 'Override', count: verifications.filter(v => v.verification_status === 'override').length, activeClass: 'bg-purple-600 text-white border-purple-600' },
                ] as { value: VerificationStatus | 'all'; label: string; count: number; activeClass: string }[]).map(pill => (
                  <button
                    key={pill.value}
                    onClick={() => setStatusFilter(pill.value)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-1 rounded-full text-xs font-medium border transition-colors whitespace-nowrap min-h-[36px] sm:min-h-0 ${
                      statusFilter === pill.value
                        ? pill.activeClass
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {pill.label}
                    <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold ${
                      statusFilter === pill.value ? 'bg-white/20' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {pill.count}
                    </span>
                  </button>
                ))}

                {/* Method filter pills */}
                <span className="w-px h-4 bg-slate-200 mx-0.5 sm:mx-1" />
                {([
                  { value: 'all', label: 'Tous modes' },
                  { value: 'cash', label: 'Espèces' },
                  { value: 'mobile_money', label: 'Mobile' },
                  { value: 'bank_transfer', label: 'Virement' },
                  { value: 'cheque', label: 'Chèque' },
                ] as { value: PaymentMethod | 'all'; label: string }[]).map(pill => (
                  <button
                    key={pill.value}
                    onClick={() => setMethodFilter(pill.value)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 sm:py-1 rounded-full text-xs font-medium border transition-colors whitespace-nowrap min-h-[36px] sm:min-h-0 ${
                      methodFilter === pill.value
                        ? 'bg-blue-600 text-white border-blue-600' :'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Bulk Action Bar ── */}
        {activeTab === 'verifications' && selectedIds.size > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 mb-4 px-3 sm:px-4 py-3 bg-indigo-50 border border-indigo-200 rounded-xl">
            <div className="flex items-center gap-2 text-sm text-indigo-700 font-medium">
              <CheckSquare className="w-4 h-4" />
              {selectedIds.size} paiement(s) sélectionné(s)
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => openBulkModal('verify')}
                className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-lg transition-all min-h-[40px] sm:min-h-0"
              >
                <Check className="w-3.5 h-3.5" />
                Vérifier tout
              </button>
              <button
                onClick={() => openBulkModal('reject')}
                className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 active:scale-95 rounded-lg transition-all min-h-[40px] sm:min-h-0"
              >
                <Ban className="w-3.5 h-3.5" />
                Rejeter tout
              </button>
              <button
                onClick={() => setSelectedIds(new Set())}
                className="flex items-center gap-1 px-3 py-2 sm:py-1.5 text-xs text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 active:scale-95 rounded-lg transition-all min-h-[40px] sm:min-h-0"
              >
                <X className="w-3 h-3" />
                Désélectionner
              </button>
            </div>
          </div>
        )}

        {/* ── TAB: Verifications ── */}
        {activeTab === 'verifications' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
              </div>
            ) : filteredVerifications.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <ShieldCheck className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Aucune vérification trouvée</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[700px]">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="px-4 py-3 w-10">
                        <button
                          onClick={toggleSelectAll}
                          className="flex items-center justify-center text-slate-400 hover:text-indigo-600 transition-colors"
                          title={allPendingSelected ? 'Tout désélectionner' : 'Sélectionner tous les paiements en attente'}
                        >
                          {allPendingSelected ? (
                            <CheckSquare className="w-4 h-4 text-indigo-600" />
                          ) : somePendingSelected ? (
                            <div className="w-4 h-4 border-2 border-indigo-400 rounded bg-indigo-100 flex items-center justify-center">
                              <div className="w-2 h-0.5 bg-indigo-600 rounded" />
                            </div>
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Payeur</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Mode</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Montant</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Référence</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Statut</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Date</th>
                      <th className="text-right px-4 py-3 font-medium text-slate-600">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredVerifications.map(v => {
                      const isPending = v.verification_status === 'pending';
                      const isSelected = selectedIds.has(v.id);
                      return (
                        <tr key={v.id} className={`hover:bg-slate-50 transition-colors ${isSelected ? 'bg-indigo-50/60' : ''}`}>
                          <td className="px-4 py-3">
                            {isPending ? (
                              <button
                                onClick={() => toggleSelectOne(v.id)}
                                className="flex items-center justify-center text-slate-400 hover:text-indigo-600 transition-colors"
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-4 h-4 text-indigo-600" />
                                ) : (
                                  <Square className="w-4 h-4" />
                                )}
                              </button>
                            ) : (
                              <div className="w-4 h-4" />
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-800">{v.payer_name ?? '—'}</div>
                            {v.payer_phone && <div className="text-xs text-slate-400 flex items-center gap-1"><Phone className="w-3 h-3" />{v.payer_phone}</div>}
                            {v.athlete_name && v.athlete_name !== '—' && <div className="text-xs text-indigo-500">{v.athlete_name}</div>}
                          </td>
                          <td className="px-4 py-3"><MethodBadge method={v.payment_method} /></td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-800">{formatAmount(v.amount_declared, v.currency)}</div>
                            {v.amount_verified != null && v.amount_verified !== v.amount_declared && (
                              <div className="text-xs text-emerald-600">Vérifié: {formatAmount(v.amount_verified, v.currency)}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-500 font-mono text-xs">{v.reference_number ?? '—'}</td>
                          <td className="px-4 py-3"><StatusBadge status={v.verification_status} /></td>
                          <td className="px-4 py-3 text-xs text-slate-400">{formatDate(v.created_at)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {v.verification_status === 'pending' && (
                                <>
                                  <button
                                    onClick={() => { setVerifyModal({ open: true, verification: v, action: 'verify' }); setVerifyForm({ amount_verified: String(v.amount_declared), notes: '' }); }}
                                    className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                                    title="Vérifier"
                                  >
                                    <Check className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => { setVerifyModal({ open: true, verification: v, action: 'reject' }); setVerifyForm({ amount_verified: '', notes: '' }); }}
                                    className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                    title="Rejeter"
                                  >
                                    <Ban className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              <button
                                onClick={() => setUploadModal({ open: true, verificationId: v.id })}
                                className="p-1.5 text-blue-500 hover:bg-blue-50 rounded-lg transition-colors"
                                title="Uploader reçu"
                              >
                                <Upload className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setOverrideModal({ open: true, verificationId: v.id, feeId: v.participation_fee_id, currentStatus: v.verification_status })}
                                className="p-1.5 text-purple-500 hover:bg-purple-50 rounded-lg transition-colors"
                                title="Override statut"
                              >
                                <RotateCcw className="w-4 h-4" />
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
          </div>
        )}

        {/* ── TAB: Receipts ── */}
        {activeTab === 'receipts' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {receipts.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Paperclip className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Aucun reçu uploadé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Fichier</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Uploadé par</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Taille</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Date</th>
                      <th className="text-right px-4 py-3 font-medium text-slate-600">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {receipts.map(r => (
                      <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                            <span className="font-medium text-slate-800 truncate max-w-xs">{r.file_name}</span>
                          </div>
                          <div className="text-xs text-slate-400 font-mono mt-0.5 truncate max-w-xs">{r.verification_id}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{r.uploader_name}</td>
                        <td className="px-4 py-3 text-slate-500 text-xs">
                          {r.file_size ? `${(r.file_size / 1024).toFixed(1)} KB` : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">{formatDate(r.uploaded_at)}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={async () => {
                              const { data } = await supabase.storage.from(r.storage_bucket).createSignedUrl(r.file_path, 3600);
                              if (data?.signedUrl) window.open(data.signedUrl, '_blank');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          >
                            <Eye className="w-3 h-3" /> Voir
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Overrides ── */}
        {activeTab === 'overrides' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {overrides.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <RotateCcw className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Aucun override enregistré</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Opérateur</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Statut précédent</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Nouveau statut</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Raison</th>
                      <th className="text-left px-4 py-3 font-medium text-slate-600">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {overrides.map(o => (
                      <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <User className="w-4 h-4 text-slate-400" />
                            <span className="font-medium text-slate-800">{o.overrider_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-600 border border-slate-200">{o.previous_status}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-xs bg-purple-50 text-purple-700 border border-purple-200">{o.new_status}</span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{o.override_reason}</td>
                        <td className="px-4 py-3 text-xs text-slate-400">{formatDate(o.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Audit Trail ── */}
        {activeTab === 'audit' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {filteredAudit.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <History className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Aucune entrée d'audit</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {filteredAudit.map(entry => (
                  <div key={entry.id} className="px-5 py-4 hover:bg-slate-50 transition-colors">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5 p-1.5 rounded-lg bg-indigo-50 shrink-0">
                          <History className="w-3.5 h-3.5 text-indigo-600" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">{entry.action_type}</span>
                            <span className="text-xs text-slate-500">{entry.entity_type}</span>
                            {entry.actor_name && (
                              <span className="text-xs text-slate-600 flex items-center gap-1">
                                <User className="w-3 h-3" />{entry.actor_name}
                              </span>
                            )}
                          </div>
                          {entry.notes && <p className="text-sm text-slate-600 mt-1">{entry.notes}</p>}
                          {(entry.previous_value || entry.new_value) && (
                            <div className="mt-1.5 flex items-center gap-2 text-xs">
                              {entry.previous_value && (
                                <span className="px-2 py-0.5 bg-red-50 text-red-600 rounded border border-red-100 font-mono">
                                  {JSON.stringify(entry.previous_value)}
                                </span>
                              )}
                              {entry.previous_value && entry.new_value && <ChevronRight className="w-3 h-3 text-slate-400" />}
                              {entry.new_value && (
                                <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded border border-emerald-100 font-mono">
                                  {JSON.stringify(entry.new_value)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="text-xs text-slate-400 shrink-0 whitespace-nowrap">{formatDate(entry.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Modal: Bulk Verify / Reject ── */}
      {bulkModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-slate-800 flex items-center gap-2">
                {bulkModal.action === 'verify' ? (
                  <><CheckSquare className="w-4 h-4 text-emerald-600" /> Vérification groupée</>
                ) : (
                  <><Ban className="w-4 h-4 text-red-600" /> Rejet groupé</>
                )}
              </h2>
              <button onClick={() => setBulkModal({ open: false, action: null, ids: [] })} className="p-1 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className={`rounded-xl p-3 text-sm flex items-start gap-2 ${
                bulkModal.action === 'verify'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' :'bg-red-50 border border-red-200 text-red-700'
              }`}>
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {bulkModal.action === 'verify'
                    ? `${bulkModal.ids.length} paiement(s) seront marqués comme vérifiés.`
                    : `${bulkModal.ids.length} paiement(s) seront rejetés.`}
                  {' '}Cette action sera enregistrée dans la piste d'audit.
                </span>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Notes {bulkModal.action === 'reject' ? '(recommandé)' : '(optionnel)'}
                </label>
                <textarea
                  value={bulkNotes}
                  onChange={e => setBulkNotes(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                  placeholder="Observations pour tous les paiements sélectionnés..."
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button
                onClick={() => setBulkModal({ open: false, action: null, ids: [] })}
                className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200"
              >
                Annuler
              </button>
              <button
                onClick={handleBulkAction}
                disabled={submitting}
                className={`px-4 py-2 text-sm font-medium text-white rounded-lg flex items-center gap-2 disabled:opacity-50 ${
                  bulkModal.action === 'verify' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {bulkModal.action === 'verify'
                  ? `Vérifier ${bulkModal.ids.length} paiement(s)`
                  : `Rejeter ${bulkModal.ids.length} paiement(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Verify / Reject ── */}
      {verifyModal.open && verifyModal.verification && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-slate-800">
                {verifyModal.action === 'verify' ? '✅ Vérifier le paiement' : '❌ Rejeter le paiement'}
              </h2>
              <button onClick={() => setVerifyModal({ open: false, verification: null, action: null })} className="p-1 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="bg-slate-50 rounded-xl p-4 text-sm space-y-1">
                <div className="flex justify-between"><span className="text-slate-500">Payeur</span><span className="font-medium">{verifyModal.verification.payer_name}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Mode</span><MethodBadge method={verifyModal.verification.payment_method} /></div>
                <div className="flex justify-between"><span className="text-slate-500">Montant déclaré</span><span className="font-medium">{formatAmount(verifyModal.verification.amount_declared, verifyModal.verification.currency)}</span></div>
              </div>
              {verifyModal.action === 'verify' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Montant vérifié (TND)</label>
                  <input
                    type="number"
                    value={verifyForm.amount_verified}
                    onChange={e => setVerifyForm(f => ({ ...f, amount_verified: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Montant réel reçu"
                  />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Notes {verifyModal.action === 'reject' ? '(obligatoire)' : '(optionnel)'}</label>
                <textarea
                  value={verifyForm.notes}
                  onChange={e => setVerifyForm(f => ({ ...f, notes: e.target.value }))}
                  rows={3}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                  placeholder="Observations..."
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setVerifyModal({ open: false, verification: null, action: null })} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
              <button
                onClick={handleVerifyAction}
                disabled={submitting}
                className={`px-4 py-2 text-sm font-medium text-white rounded-lg flex items-center gap-2 disabled:opacity-50 ${verifyModal.action === 'verify' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'}`}
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {verifyModal.action === 'verify' ? 'Confirmer vérification' : 'Confirmer rejet'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Override ── */}
      {overrideModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-slate-800 flex items-center gap-2"><RotateCcw className="w-4 h-4 text-purple-600" /> Override de statut</h2>
              <button onClick={() => setOverrideModal({ open: false, verificationId: null, feeId: null, currentStatus: '' })} className="p-1 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Cette action est irréversible et sera enregistrée dans la piste d'audit.</span>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Statut actuel</label>
                <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-600">{overrideModal.currentStatus}</div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nouveau statut *</label>
                <select
                  value={overrideForm.new_status}
                  onChange={e => setOverrideForm(f => ({ ...f, new_status: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Sélectionner...</option>
                  <option value="verified">Vérifié</option>
                  <option value="pending">En attente</option>
                  <option value="rejected">Rejeté</option>
                  <option value="paid">Payé</option>
                  <option value="waived">Exonéré</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Raison de l'override *</label>
                <input
                  type="text"
                  value={overrideForm.reason}
                  onChange={e => setOverrideForm(f => ({ ...f, reason: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Motif obligatoire..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Notes complémentaires</label>
                <textarea
                  value={overrideForm.notes}
                  onChange={e => setOverrideForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setOverrideModal({ open: false, verificationId: null, feeId: null, currentStatus: '' })} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
              <button
                onClick={handleOverrideSubmit}
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 rounded-lg flex items-center gap-2 disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Appliquer l'override
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Upload Receipt ── */}
      {uploadModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-slate-800 flex items-center gap-2"><Upload className="w-4 h-4 text-blue-600" /> Uploader un reçu</h2>
              <button onClick={() => { setUploadModal({ open: false, verificationId: null }); setUploadFile(null); }} className="p-1 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors"
              >
                <Upload className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                {uploadFile ? (
                  <div>
                    <p className="text-sm font-medium text-slate-700">{uploadFile.name}</p>
                    <p className="text-xs text-slate-400">{(uploadFile.size / 1024).toFixed(1)} KB</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm text-slate-500">Cliquer pour sélectionner</p>
                    <p className="text-xs text-slate-400 mt-1">PDF, JPG, PNG — max 50 MB</p>
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={e => setUploadFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button onClick={() => { setUploadModal({ open: false, verificationId: null }); setUploadFile(null); }} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
              <button
                onClick={handleUploadReceipt}
                disabled={submitting || !uploadFile}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-2 disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Uploader
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: New Verification ── */}
      {newVerifModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-slate-800 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-indigo-600" /> Nouvelle vérification</h2>
              <button onClick={() => setNewVerifModal(false)} className="p-1 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Nom du payeur *</label>
                  <input
                    type="text"
                    value={newVerifForm.payer_name}
                    onChange={e => setNewVerifForm(f => ({ ...f, payer_name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Prénom Nom"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Téléphone</label>
                  <input
                    type="text"
                    value={newVerifForm.payer_phone}
                    onChange={e => setNewVerifForm(f => ({ ...f, payer_phone: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="+225 XX XX XX XX XX"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Mode de paiement *</label>
                  <select
                    value={newVerifForm.payment_method}
                    onChange={e => setNewVerifForm(f => ({ ...f, payment_method: e.target.value as PaymentMethod }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="cash">Espèces</option>
                    <option value="mobile_money">Mobile Money</option>
                    <option value="bank_transfer">Virement</option>
                    <option value="cheque">Chèque</option>
                    <option value="other">Autre</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Montant (TND) *</label>
                  <input
                    type="number"
                    value={newVerifForm.amount_declared}
                    onChange={e => setNewVerifForm(f => ({ ...f, amount_declared: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Référence / N° transaction</label>
                <input
                  type="text"
                  value={newVerifForm.reference_number}
                  onChange={e => setNewVerifForm(f => ({ ...f, reference_number: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="REF-XXXX ou N° D17..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  value={newVerifForm.notes}
                  onChange={e => setNewVerifForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                  placeholder="Observations..."
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setNewVerifModal(false)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg border border-slate-200">Annuler</button>
              <button
                onClick={handleCreateVerification}
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-2 disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Créer la vérification
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
