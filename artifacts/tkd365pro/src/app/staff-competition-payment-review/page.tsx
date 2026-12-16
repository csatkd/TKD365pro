'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import CompetitionWorkflowBanner from '@/components/CompetitionWorkflowBanner';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { CheckCircle2, XCircle, Clock, Search, RefreshCw, Loader2, CreditCard, Hash, User, Calendar, ChevronDown, ChevronUp, Shield, FileText, Eye, History, Trophy, Building2, Banknote, Tag, CheckCheck, BarChart2,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type ReviewStatus = 'pending' | 'approved' | 'rejected';
type FilterStatus = 'all' | 'pending_verification' | 'paid' | 'unpaid' | 'approved' | 'rejected';
type FilterTab = 'queue' | 'history';

interface PaymentEntry {
  id: string;
  competition_id: string | null;
  competition_name: string | null;
  competition_date: string | null;
  venue: string | null;
  entry_type: string;
  athlete_full_name: string;
  athlete_license_no: string | null;
  athlete_birth_date: string | null;
  athlete_gender: string | null;
  athlete_belt_grade: string | null;
  athlete_weight: number | null;
  club_name: string | null;
  club_contact_name: string | null;
  club_contact_email: string | null;
  club_contact_phone: string | null;
  category_name: string | null;
  entry_status: string;
  payment_status: string;
  entry_fee: number | null;
  medical_cert_valid: boolean | null;
  licence_valid: boolean | null;
  notes: string | null;
  entry_rejection_reason: string | null;
  payment_reviewed_by: string | null;
  payment_reviewed_at: string | null;
  payment_rejection_reason: string | null;
  submitter_email: string;
  created_at: string;
  updated_at: string;
  // Payment details
  payment_id: string | null;
  payment_amount: number | null;
  payment_method: string | null;
  payment_ref: string | null;
  payment_date: string | null;
  receipt_url: string | null;
  payment_notes: string | null;
  payment_submitted_at: string | null;
  payment_reviewed_by_name: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const PAYMENT_METHOD_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  'Orange Money': { label: 'Orange Money', color: 'text-orange-700', bg: 'bg-orange-100' },
  'MTN MoMo': { label: 'MTN MoMo', color: 'text-yellow-700', bg: 'bg-yellow-100' },
  'Wave': { label: 'Wave', color: 'text-blue-700', bg: 'bg-blue-100' },
  'Virement bancaire': { label: 'Virement', color: 'text-indigo-700', bg: 'bg-indigo-100' },
  'Espèces': { label: 'Espèces', color: 'text-green-700', bg: 'bg-green-100' },
};

function getMethodInfo(method: string | null) {
  if (!method) return { label: '—', color: 'text-gray-600', bg: 'bg-gray-100' };
  return PAYMENT_METHOD_LABELS[method] || { label: method, color: 'text-gray-700', bg: 'bg-gray-100' };
}

function getReviewStatus(entry: PaymentEntry): ReviewStatus {
  if (entry.payment_reviewed_at && entry.payment_rejection_reason === null && entry.payment_reviewed_by) return 'approved';
  if (entry.payment_reviewed_at && entry.payment_rejection_reason !== null) return 'rejected';
  return 'pending';
}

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

const PAYMENT_STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  unpaid: { label: 'Non payé', bg: 'bg-gray-100', text: 'text-gray-600' },
  pending_verification: { label: 'En attente vérification', bg: 'bg-amber-100', text: 'text-amber-700' },
  paid: { label: 'Payé', bg: 'bg-green-100', text: 'text-green-700' },
  refunded: { label: 'Remboursé', bg: 'bg-blue-100', text: 'text-blue-700' },
  waived: { label: 'Exonéré', bg: 'bg-purple-100', text: 'text-purple-700' },
};

const ENTRY_STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  pending: { label: 'En attente', bg: 'bg-amber-100', text: 'text-amber-700' },
  confirmed: { label: 'Confirmé', bg: 'bg-blue-100', text: 'text-blue-700' },
  approved: { label: 'Approuvé', bg: 'bg-green-100', text: 'text-green-700' },
  rejected: { label: 'Rejeté', bg: 'bg-red-100', text: 'text-red-700' },
  cancelled: { label: 'Annulé', bg: 'bg-gray-100', text: 'text-gray-500' },
};

// ─── Reject Modal ─────────────────────────────────────────────────────────────

interface RejectModalProps {
  entry: PaymentEntry;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  loading: boolean;
}

function RejectModal({ entry, onConfirm, onCancel, loading }: RejectModalProps) {
  const [reason, setReason] = useState('');
  const [customReason, setCustomReason] = useState('');

  const PRESET_REASONS = [
    'Référence de paiement introuvable',
    'Montant incorrect',
    'Preuve de paiement manquante',
    'Paiement déjà utilisé pour une autre inscription',
    'Méthode de paiement non acceptée',
    'Documents requis manquants (licence / certificat médical)',
    'Autre',
  ];

  const finalReason = reason === 'Autre' ? customReason : reason;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-6 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
              <XCircle className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900">Rejeter la soumission</h3>
              <p className="text-sm text-gray-500">{entry.athlete_full_name} — {entry.competition_name || 'Compétition'}</p>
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
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            )}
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
            onClick={() => onConfirm(finalReason)}
            disabled={loading || !finalReason.trim()}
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

// ─── Entry Card ───────────────────────────────────────────────────────────────

interface EntryCardProps {
  entry: PaymentEntry;
  onApprove: (e: PaymentEntry) => void;
  onReject: (e: PaymentEntry) => void;
  actionLoading: string | null;
}

function EntryCard({ entry, onApprove, onReject, actionLoading }: EntryCardProps) {
  const [expanded, setExpanded] = useState(false);
  const status = getReviewStatus(entry);
  const methodInfo = getMethodInfo(entry.payment_method);
  const isLoading = actionLoading === entry.id;
  const paymentStatusCfg = PAYMENT_STATUS_CONFIG[entry.payment_status] || { label: entry.payment_status, bg: 'bg-gray-100', text: 'text-gray-600' };
  const entryStatusCfg = ENTRY_STATUS_CONFIG[entry.entry_status] || { label: entry.entry_status, bg: 'bg-gray-100', text: 'text-gray-600' };

  return (
    <div className={`bg-white rounded-2xl border transition-all ${
      status === 'pending' ? 'border-amber-200 shadow-sm' :
      status === 'approved' ? 'border-green-200' : 'border-red-200'
    }`}>
      <div className="p-5">
        {/* Header row */}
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
                <span className="font-semibold text-gray-900 text-sm">{entry.athlete_full_name}</span>
                {entry.athlete_license_no && (
                  <span className="text-xs text-gray-400 font-mono">{entry.athlete_license_no}</span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                {entry.competition_name && (
                  <span className="text-xs text-gray-500 flex items-center gap-1">
                    <Trophy className="w-3 h-3" />
                    {entry.competition_name}
                  </span>
                )}
                {entry.category_name && (
                  <span className="text-xs text-gray-400">· {entry.category_name}</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${methodInfo.bg} ${methodInfo.color}`}>
              <CreditCard className="w-3 h-3" />
              {methodInfo.label}
            </span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${paymentStatusCfg.bg} ${paymentStatusCfg.text}`}>
              {paymentStatusCfg.label}
            </span>
          </div>
        </div>

        {/* Key details */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
              <Hash className="w-3 h-3" /> Référence
            </div>
            <p className="text-sm font-mono font-semibold text-gray-900 truncate">{entry.payment_ref || '—'}</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
              <Banknote className="w-3 h-3" /> Montant
            </div>
            <p className="text-sm font-bold text-gray-900">
              {entry.payment_amount != null
                ? entry.payment_amount.toLocaleString('fr-FR') + ' FCFA'
                : entry.entry_fee != null
                ? entry.entry_fee.toLocaleString('fr-FR') + ' FCFA'
                : '—'}
            </p>
          </div>
          <div className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
              <Calendar className="w-3 h-3" /> Date paiement
            </div>
            <p className="text-sm text-gray-900">{formatDate(entry.payment_date || entry.payment_submitted_at)}</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
              <Tag className="w-3 h-3" /> Statut dossier
            </div>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${entryStatusCfg.bg} ${entryStatusCfg.text}`}>
              {entryStatusCfg.label}
            </span>
          </div>
        </div>

        {/* Document checks */}
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg ${
            entry.licence_valid ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'
          }`}>
            <Shield className="w-3 h-3" />
            Licence {entry.licence_valid ? 'valide' : 'invalide'}
          </div>
          <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg ${
            entry.medical_cert_valid ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-600'
          }`}>
            <FileText className="w-3 h-3" />
            Cert. médical {entry.medical_cert_valid ? 'valide' : 'manquant'}
          </div>
          {entry.club_name && (
            <div className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-gray-50 text-gray-600">
              <Building2 className="w-3 h-3" />
              {entry.club_name}
            </div>
          )}
        </div>

        {/* Status feedback */}
        {status === 'approved' && (
          <div className="mt-3 flex items-center gap-2 text-xs text-green-700 bg-green-50 rounded-xl px-3 py-2">
            <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
            <span>Approuvé par <strong>{entry.payment_reviewed_by_name || 'Staff'}</strong> le {formatDateTime(entry.payment_reviewed_at)}</span>
          </div>
        )}
        {status === 'rejected' && (
          <div className="mt-3 flex items-center gap-2 text-xs text-red-700 bg-red-50 rounded-xl px-3 py-2">
            <XCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>Rejeté — <strong>{entry.payment_rejection_reason}</strong></span>
          </div>
        )}

        {/* Actions */}
        <div className="mt-4 flex items-center gap-2">
          {status === 'pending' && (
            <>
              <button
                onClick={() => onApprove(entry)}
                disabled={isLoading}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 text-white rounded-xl text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Approuver
              </button>
              <button
                onClick={() => onReject(entry)}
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
            {entry.athlete_gender && (
              <div className="flex justify-between">
                <span className="text-gray-400">Genre</span>
                <span className="font-medium text-gray-800">{entry.athlete_gender === 'M' ? 'Masculin' : 'Féminin'}</span>
              </div>
            )}
            {entry.athlete_belt_grade && (
              <div className="flex justify-between">
                <span className="text-gray-400">Ceinture</span>
                <span className="font-medium text-gray-800">{entry.athlete_belt_grade}</span>
              </div>
            )}
            {entry.athlete_weight != null && (
              <div className="flex justify-between">
                <span className="text-gray-400">Poids</span>
                <span className="font-medium text-gray-800">{entry.athlete_weight} kg</span>
              </div>
            )}
            {entry.submitter_email && (
              <div className="flex justify-between">
                <span className="text-gray-400">Email soumetteur</span>
                <span className="font-medium text-gray-800">{entry.submitter_email}</span>
              </div>
            )}
            {entry.club_contact_email && (
              <div className="flex justify-between">
                <span className="text-gray-400">Contact club</span>
                <span className="font-medium text-gray-800">{entry.club_contact_email}</span>
              </div>
            )}
            {entry.payment_notes && (
              <div className="flex justify-between">
                <span className="text-gray-400">Notes paiement</span>
                <span className="font-medium text-gray-800 text-right max-w-xs">{entry.payment_notes}</span>
              </div>
            )}
            {entry.notes && (
              <div className="flex justify-between">
                <span className="text-gray-400">Notes dossier</span>
                <span className="font-medium text-gray-800 text-right max-w-xs">{entry.notes}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-gray-400">Soumis le</span>
              <span className="font-medium text-gray-800">{formatDateTime(entry.created_at)}</span>
            </div>
            {entry.competition_date && (
              <div className="flex justify-between">
                <span className="text-gray-400">Date compétition</span>
                <span className="font-medium text-gray-800">{formatDate(entry.competition_date)}</span>
              </div>
            )}
            {entry.venue && (
              <div className="flex justify-between">
                <span className="text-gray-400">Lieu</span>
                <span className="font-medium text-gray-800">{entry.venue}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── History Panel ─────────────────────────────────────────────────────────────

interface HistoryPanelProps {
  entries: PaymentEntry[];
  loading: boolean;
}

function HistoryPanel({ entries, loading }: HistoryPanelProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }
  const reviewed = entries.filter(e => e.payment_reviewed_at !== null);
  if (reviewed.length === 0) {
    return (
      <div className="text-center py-12 text-gray-400">
        <History className="w-10 h-10 mx-auto mb-3 opacity-40" />
        <p className="text-sm">Aucune décision enregistrée</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {reviewed.map((entry) => {
        const isApproved = entry.payment_rejection_reason === null && entry.payment_reviewed_by !== null;
        const methodInfo = getMethodInfo(entry.payment_method);
        return (
          <div key={entry.id} className={`flex gap-4 p-4 rounded-xl border ${
            isApproved ? 'border-green-100 bg-green-50/50' : 'border-red-100 bg-red-50/50'
          }`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
              isApproved ? 'bg-green-100' : 'bg-red-100'
            }`}>
              {isApproved
                ? <CheckCircle2 className="w-4 h-4 text-green-600" />
                : <XCircle className="w-4 h-4 text-red-600" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-gray-900">{entry.athlete_full_name}</span>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${methodInfo.bg} ${methodInfo.color}`}>{methodInfo.label}</span>
                {entry.payment_ref && (
                  <span className="text-xs font-mono text-gray-500">{entry.payment_ref}</span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-3 flex-wrap">
                {entry.competition_name && (
                  <span className="text-xs text-gray-500 flex items-center gap-1">
                    <Trophy className="w-3 h-3" />{entry.competition_name}
                  </span>
                )}
                {entry.payment_amount != null && (
                  <span className="text-sm font-bold text-gray-900">{entry.payment_amount.toLocaleString('fr-FR')} FCFA</span>
                )}
                {!isApproved && entry.payment_rejection_reason && (
                  <span className="text-xs text-red-600">— {entry.payment_rejection_reason}</span>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-400">
                <User className="w-3 h-3" />
                <span>{entry.payment_reviewed_by_name || 'Staff'}</span>
                <span>·</span>
                <span>{formatDateTime(entry.payment_reviewed_at)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffCompetitionPaymentReviewPage() {
  const { user } = useAuth();
  const { isLoading: guardLoading } = useStaffGuard();
  const { showToast, toasts, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();
  const supabase = createClient();

  const [entries, setEntries] = useState<PaymentEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentEntry | null>(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('pending_verification');
  const [activeTab, setActiveTab] = useState<FilterTab>('queue');
  const [competitionFilter, setCompetitionFilter] = useState<string>('all');
  const [competitions, setCompetitions] = useState<{ id: string; name: string }[]>([]);

  // ── Fetch entries ───────────────────────────────────────────────────────────
  const fetchEntries = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('staff_competition_payment_review')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      const rows = (data as PaymentEntry[]) || [];
      setEntries(rows);

      // Extract unique competitions for filter
      const compMap = new Map<string, string>();
      rows.forEach((r) => {
        if (r.competition_id && r.competition_name) {
          compMap.set(r.competition_id, r.competition_name);
        }
      });
      setCompetitions(Array.from(compMap.entries()).map(([id, name]) => ({ id, name })));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de chargement';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  useEffect(() => {
    if (!guardLoading) fetchEntries();
  }, [guardLoading, fetchEntries]);

  // ── Approve ─────────────────────────────────────────────────────────────────
  const handleApprove = useCallback(async (entry: PaymentEntry) => {
    if (!user?.id) return;
    setActionLoading(entry.id);
    try {
      const { error } = await supabase
        .from('competition_public_entries')
        .update({
          payment_status: 'paid',
          entry_status: 'approved',
          payment_reviewed_by: user.id,
          payment_reviewed_at: new Date().toISOString(),
          payment_rejection_reason: null,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', entry.id);
      if (error) throw error;

      // Send payment approval + enrollment confirmation emails
      const emailRecipient = entry.submitter_email || entry.club_contact_email;
      if (emailRecipient) {
        // Payment approved notification
        fetch('/api/email/payment-approved', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            athleteName: entry.athlete_full_name,
            athleteEmail: emailRecipient,
            status: 'approved',
            competitionName: entry.competition_name || 'Compétition',
            competitionDate: entry.competition_date ? formatDate(entry.competition_date) : undefined,
            venue: entry.venue || undefined,
            categoryName: entry.category_name || undefined,
            paymentRef: entry.payment_ref || undefined,
            paymentAmount: entry.payment_amount ?? entry.entry_fee ?? undefined,
            paymentMethod: entry.payment_method || undefined,
            reviewedBy: 'Administration fédérale',
          }),
        }).catch(() => {/* silent — email is best-effort */});

        // Enrollment confirmation notification
        fetch('/api/email/enrollment-confirmed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            athleteName: entry.athlete_full_name,
            athleteEmail: emailRecipient,
            competitionName: entry.competition_name || 'Compétition',
            competitionDate: entry.competition_date ? formatDate(entry.competition_date) : undefined,
            venue: entry.venue || undefined,
            categoryName: entry.category_name || undefined,
            entryFee: entry.payment_amount ?? entry.entry_fee ?? undefined,
            paymentRef: entry.payment_ref || undefined,
            clubName: entry.club_name || undefined,
          }),
        }).catch(() => {/* silent — email is best-effort */});
      }

      showToast(`Paiement de ${entry.athlete_full_name} approuvé — inscription finalisée`, 'success');
      await fetchEntries();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l\'approbation';
      showToast(msg, 'error');
    } finally {
      setActionLoading(null);
    }
  }, [user, supabase, showToast, fetchEntries]);

  // ── Reject ──────────────────────────────────────────────────────────────────
  const handleRejectConfirm = useCallback(async (reason: string) => {
    if (!rejectTarget || !user?.id) return;
    setActionLoading(rejectTarget.id);
    try {
      const { error } = await supabase
        .from('competition_public_entries')
        .update({
          payment_status: 'unpaid',
          entry_status: 'rejected',
          payment_reviewed_by: user.id,
          payment_reviewed_at: new Date().toISOString(),
          payment_rejection_reason: reason,
          rejection_reason: reason,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', rejectTarget.id);
      if (error) throw error;

      // Send payment rejection email
      const emailRecipient = rejectTarget.submitter_email || rejectTarget.club_contact_email;
      if (emailRecipient) {
        fetch('/api/email/payment-approved', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            athleteName: rejectTarget.athlete_full_name,
            athleteEmail: emailRecipient,
            status: 'rejected',
            competitionName: rejectTarget.competition_name || 'Compétition',
            competitionDate: rejectTarget.competition_date ? formatDate(rejectTarget.competition_date) : undefined,
            venue: rejectTarget.venue || undefined,
            categoryName: rejectTarget.category_name || undefined,
            paymentRef: rejectTarget.payment_ref || undefined,
            paymentAmount: rejectTarget.payment_amount ?? rejectTarget.entry_fee ?? undefined,
            paymentMethod: rejectTarget.payment_method || undefined,
            rejectionReason: reason,
            reviewedBy: 'Administration fédérale',
          }),
        }).catch(() => {/* silent — email is best-effort */});
      }

      showToast(`Soumission de ${rejectTarget.athlete_full_name} rejetée`, 'error');
      setRejectTarget(null);
      await fetchEntries();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du rejet';
      showToast(msg, 'error');
    } finally {
      setActionLoading(null);
    }
  }, [rejectTarget, user, supabase, showToast, fetchEntries]);

  // ── Filtered entries ────────────────────────────────────────────────────────
  const filteredEntries = entries.filter((e) => {
    const matchSearch =
      !search ||
      e.athlete_full_name.toLowerCase().includes(search.toLowerCase()) ||
      (e.athlete_license_no || '').toLowerCase().includes(search.toLowerCase()) ||
      (e.competition_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (e.payment_ref || '').toLowerCase().includes(search.toLowerCase()) ||
      (e.club_name || '').toLowerCase().includes(search.toLowerCase());

    const matchComp = competitionFilter === 'all' || e.competition_id === competitionFilter;

    if (activeTab === 'history') {
      return matchSearch && matchComp && e.payment_reviewed_at !== null;
    }

    // Queue tab
    if (filterStatus === 'all') return matchSearch && matchComp;
    if (filterStatus === 'pending_verification') return matchSearch && matchComp && e.payment_status === 'pending_verification';
    if (filterStatus === 'paid') return matchSearch && matchComp && e.payment_status === 'paid' && e.payment_reviewed_at === null;
    if (filterStatus === 'unpaid') return matchSearch && matchComp && e.payment_status === 'unpaid';
    if (filterStatus === 'approved') return matchSearch && matchComp && e.entry_status === 'approved';
    if (filterStatus === 'rejected') return matchSearch && matchComp && e.entry_status === 'rejected';
    return matchSearch && matchComp;
  });

  // ── Stats ───────────────────────────────────────────────────────────────────
  const stats = {
    pending: entries.filter(e => e.payment_status === 'pending_verification').length,
    approved: entries.filter(e => e.entry_status === 'approved').length,
    rejected: entries.filter(e => e.entry_status === 'rejected').length,
    total: entries.length,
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
      <CompetitionWorkflowBanner currentStep="validation" />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {rejectTarget && (
        <RejectModal
          entry={rejectTarget}
          onConfirm={handleRejectConfirm}
          onCancel={() => setRejectTarget(null)}
          loading={actionLoading === rejectTarget.id}
        />
      )}

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Page header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center">
              <CreditCard className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Validation des Paiements — Inscriptions Compétition</h1>
              <p className="text-sm text-gray-500">Examinez, approuvez ou rejetez les soumissions de paiement avant finalisation des inscriptions</p>
            </div>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'En attente', value: stats.pending, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Approuvés', value: stats.approved, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Rejetés', value: stats.rejected, icon: XCircle, color: 'text-red-600', bg: 'bg-red-50' },
            { label: 'Total dossiers', value: stats.total, icon: BarChart2, color: 'text-indigo-600', bg: 'bg-indigo-50' },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <div key={label} className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center flex-shrink-0`}>
                <Icon className={`w-5 h-5 ${color}`} />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-900">{value}</p>
                <p className="text-xs text-gray-500">{label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-5 w-fit">
          {([
            { key: 'queue', label: 'File de validation', icon: Shield },
            { key: 'history', label: 'Historique', icon: History },
          ] as const).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === key
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {key === 'queue' && stats.pending > 0 && (
                <span className="ml-1 px-1.5 py-0.5 bg-amber-500 text-white text-xs rounded-full font-bold">
                  {stats.pending}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher athlète, licence, compétition, référence..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            />
          </div>
          {competitions.length > 0 && (
            <select
              value={competitionFilter}
              onChange={(e) => setCompetitionFilter(e.target.value)}
              className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700"
            >
              <option value="all">Toutes les compétitions</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}
          {activeTab === 'queue' && (
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as FilterStatus)}
              className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700"
            >
              <option value="all">Tous les statuts</option>
              <option value="pending_verification">En attente vérification</option>
              <option value="paid">Payé (non examiné)</option>
              <option value="unpaid">Non payé</option>
              <option value="approved">Approuvés</option>
              <option value="rejected">Rejetés</option>
            </select>
          )}
          <button
            onClick={fetchEntries}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50 bg-white"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
          </div>
        ) : activeTab === 'history' ? (
          <HistoryPanel entries={filteredEntries} loading={loading} />
        ) : filteredEntries.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-2xl border border-gray-100">
            <CheckCheck className="w-12 h-12 mx-auto mb-4 text-gray-300" />
            <p className="text-gray-500 font-medium">Aucune soumission à examiner</p>
            <p className="text-sm text-gray-400 mt-1">
              {filterStatus === 'pending_verification'
                ? 'Toutes les soumissions en attente ont été traitées' :'Aucun dossier ne correspond aux filtres sélectionnés'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredEntries.map((entry) => (
              <EntryCard
                key={entry.id}
                entry={entry}
                onApprove={handleApprove}
                onReject={(e) => setRejectTarget(e)}
                actionLoading={actionLoading}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
