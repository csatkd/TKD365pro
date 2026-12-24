'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { Shield, Search, RefreshCw, CheckCircle2, XCircle, Clock, ChevronDown, ChevronUp, Filter, Star, MessageSquare, BarChart2, Check, X, Send, Building2, Trophy, Calendar, Layers, ClipboardList, ThumbsUp, ThumbsDown, Minus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { alertDossierApproved, alertDossierRejected } from '@/lib/emailAlerts';

// ─── Types ────────────────────────────────────────────────────────────────────

type DossierStatus = 'brouillon' | 'soumis' | 'validé' | 'rejeté' | 'annulé';

interface ComplianceBreakdown {
  documents: number;
  participants: number;
  fees: number;
  contacts: number;
}

interface DossierRow {
  id: string;
  club_id: string | null;
  competition_id: string | null;
  club_name: string | null;
  club_city: string | null;
  contact_name: string | null;
  contact_email: string | null;
  dossier_status: DossierStatus;
  payment_status: string;
  total_fee: number;
  amount_paid: number;
  notes: string | null;
  admin_notes: string | null;
  submitted_at: string | null;
  created_at: string;
  compliance_score: number | null;
  review_feedback: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  compliance_breakdown: ComplianceBreakdown | null;
  // joined
  competition_name?: string;
  registrant_count?: number;
  doc_count?: number;
  doc_validated?: number;
}

interface BulkAction {
  dossierId: string;
  action: 'approve' | 'reject' | 'pending';
  feedback: string;
  complianceScore: number;
  rejectionReason: string;
  breakdown: ComplianceBreakdown;
}

const STATUS_CONFIG: Record<DossierStatus, { label: string; color: string; icon: React.ReactNode }> = {
  brouillon: { label: 'Brouillon', color: 'bg-gray-100 text-gray-600', icon: <Minus size={12} /> },
  soumis: { label: 'Soumis', color: 'bg-amber-100 text-amber-700', icon: <Clock size={12} /> },
  validé: { label: 'Validé', color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={12} /> },
  rejeté: { label: 'Rejeté', color: 'bg-red-100 text-red-700', icon: <XCircle size={12} /> },
  annulé: { label: 'Annulé', color: 'bg-gray-100 text-gray-500', icon: <X size={12} /> },
};

const COMPLIANCE_CRITERIA = [
  { key: 'documents' as keyof ComplianceBreakdown, label: 'Documents', weight: 30 },
  { key: 'participants' as keyof ComplianceBreakdown, label: 'Participants', weight: 30 },
  { key: 'fees' as keyof ComplianceBreakdown, label: 'Frais', weight: 25 },
  { key: 'contacts' as keyof ComplianceBreakdown, label: 'Contacts', weight: 15 },
];

function computeScore(bd: ComplianceBreakdown): number {
  return COMPLIANCE_CRITERIA.reduce((sum, c) => sum + (bd[c.key] / 100) * c.weight, 0);
}

function scoreColor(score: number): string {
  if (score >= 80) return 'text-green-600';
  if (score >= 60) return 'text-amber-600';
  return 'text-red-600';
}

function scoreBg(score: number): string {
  if (score >= 80) return 'bg-green-50 border-green-200';
  if (score >= 60) return 'bg-amber-50 border-amber-200';
  return 'bg-red-50 border-red-200';
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationDossierReviewPage() {
  const { user, role } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [dossiers, setDossiers] = useState<DossierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<DossierStatus | 'all'>('soumis');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [bulkActions, setBulkActions] = useState<Record<string, BulkAction>>({});
  const [submitting, setSubmitting] = useState(false);
  const [stats, setStats] = useState({ total: 0, soumis: 0, validé: 0, rejeté: 0, avgScore: 0 });

  // ── Fetch dossiers ──────────────────────────────────────────────────────────
  const fetchDossiers = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('club_competition_dossiers')
        .select(`
          id, club_id, competition_id, club_name, club_city, contact_name, contact_email,
          dossier_status, payment_status, total_fee, amount_paid, notes, admin_notes,
          submitted_at, created_at, compliance_score, review_feedback, reviewed_by,
          reviewed_at, rejection_reason, compliance_breakdown
        `)
        .order('submitted_at', { ascending: false });

      if (statusFilter !== 'all') {
        query = query.eq('dossier_status', statusFilter);
      }

      const { data: dossierData, error } = await query;
      if (error) throw error;

      // Enrich with competition names and counts
      const enriched: DossierRow[] = await Promise.all(
        (dossierData || []).map(async (d) => {
          let competition_name = '—';
          let registrant_count = 0;
          let doc_count = 0;
          let doc_validated = 0;

          if (d.competition_id) {
            const { data: comp } = await supabase
              .from('competitions')
              .select('name')
              .eq('id', d.competition_id)
              .single();
            competition_name = comp?.name ?? '—';
          }

          const { count: rc } = await supabase
            .from('club_competition_registrants')
            .select('id', { count: 'exact', head: true })
            .eq('dossier_id', d.id);
          registrant_count = rc ?? 0;

          const { data: docs } = await supabase
            .from('club_registration_documents')
            .select('is_validated')
            .eq('dossier_id', d.id);
          doc_count = docs?.length ?? 0;
          doc_validated = docs?.filter((doc) => doc.is_validated).length ?? 0;

          return {
            ...d,
            competition_name,
            registrant_count,
            doc_count,
            doc_validated,
            compliance_breakdown: d.compliance_breakdown as ComplianceBreakdown | null,
          };
        })
      );

      setDossiers(enriched);

      // Stats
      const all = enriched;
      const scored = all.filter((d) => d.compliance_score !== null);
      setStats({
        total: all.length,
        soumis: all.filter((d) => d.dossier_status === 'soumis').length,
        validé: all.filter((d) => d.dossier_status === 'validé').length,
        rejeté: all.filter((d) => d.dossier_status === 'rejeté').length,
        avgScore: scored.length > 0
          ? scored.reduce((s, d) => s + (d.compliance_score ?? 0), 0) / scored.length
          : 0,
      });
    } catch (err: unknown) {
      addToast({ type: 'error', message: 'Erreur lors du chargement des dossiers.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => { fetchDossiers(); }, [fetchDossiers]);

  // ── Bulk action helpers ─────────────────────────────────────────────────────
  function initBulkAction(id: string, dossier: DossierRow): BulkAction {
    const bd: ComplianceBreakdown = dossier.compliance_breakdown ?? {
      documents: dossier.doc_count && dossier.doc_validated
        ? Math.round((dossier.doc_validated / Math.max(dossier.doc_count, 1)) * 100)
        : 0,
      participants: dossier.registrant_count && dossier.registrant_count > 0 ? 80 : 0,
      fees: dossier.total_fee > 0 && dossier.amount_paid >= dossier.total_fee ? 100
        : dossier.total_fee > 0 ? Math.round((dossier.amount_paid / dossier.total_fee) * 100)
        : 0,
      contacts: dossier.contact_name && dossier.contact_email ? 100 : 50,
    };
    return {
      dossierId: id,
      action: 'pending',
      feedback: dossier.review_feedback ?? '',
      complianceScore: dossier.compliance_score ?? Math.round(computeScore(bd)),
      rejectionReason: dossier.rejection_reason ?? '',
      breakdown: bd,
    };
  }

  function getBulkAction(id: string, dossier: DossierRow): BulkAction {
    if (!bulkActions[id]) {
      const init = initBulkAction(id, dossier);
      setBulkActions((prev) => ({ ...prev, [id]: init }));
      return init;
    }
    return bulkActions[id];
  }

  function updateBulkAction(id: string, patch: Partial<BulkAction>) {
    setBulkActions((prev) => {
      const current = prev[id];
      if (!current) return prev;
      const updated = { ...current, ...patch };
      // Recompute score when breakdown changes
      if (patch.breakdown) {
        updated.complianceScore = Math.round(computeScore(patch.breakdown));
      }
      return { ...prev, [id]: updated };
    });
  }

  // ── Filter ──────────────────────────────────────────────────────────────────
  const filtered = dossiers.filter((d) => {
    const q = searchQuery.toLowerCase();
    return (
      !q ||
      d.club_name?.toLowerCase().includes(q) ||
      d.competition_name?.toLowerCase().includes(q) ||
      d.contact_name?.toLowerCase().includes(q) ||
      d.contact_email?.toLowerCase().includes(q)
    );
  });

  // ── Toggle selection ────────────────────────────────────────────────────────
  function toggleSelect(id: string, dossier: DossierRow) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        getBulkAction(id, dossier);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      const next = new Set<string>();
      filtered.forEach((d) => {
        next.add(d.id);
        getBulkAction(d.id, d);
      });
      setSelectedIds(next);
    }
  }

  // ── Submit reviews ──────────────────────────────────────────────────────────
  async function submitReviews() {
    if (selectedIds.size === 0) return;
    setSubmitting(true);
    let successCount = 0;
    let errorCount = 0;

    for (const id of Array.from(selectedIds)) {
      const action = bulkActions[id];
      if (!action || action.action === 'pending') continue;

      const dossier = dossiers.find((d) => d.id === id);
      const newStatus: DossierStatus = action.action === 'approve' ? 'validé' : 'rejeté';
      const { error } = await supabase
        .from('club_competition_dossiers')
        .update({
          dossier_status: newStatus,
          compliance_score: action.complianceScore,
          review_feedback: action.feedback || null,
          rejection_reason: action.action === 'reject' ? action.rejectionReason || null : null,
          compliance_breakdown: action.breakdown,
          reviewed_by: user?.id ?? null,
          reviewed_at: new Date().toISOString(),
          validated_at: action.action === 'approve' ? new Date().toISOString() : null,
        })
        .eq('id', id);

      if (error) {
        errorCount++;
      } else {
        successCount++;
        // Send email notification to club contact
        if (dossier?.contact_email) {
          const emailParams = {
            contactName: dossier.contact_name ?? 'Responsable club',
            contactEmail: dossier.contact_email,
            clubName: dossier.club_name ?? '—',
            competitionName: dossier.competition_name ?? '—',
            complianceScore: action.complianceScore,
            feedback: action.feedback || undefined,
            complianceBreakdown: action.breakdown as unknown as Record<string, number>,
            reviewedBy: user?.email ?? undefined,
          };
          if (action.action === 'approve') {
            alertDossierApproved(emailParams).catch(() => {});
          } else {
            alertDossierRejected({
              ...emailParams,
              rejectionReason: action.rejectionReason || undefined,
            }).catch(() => {});
          }
        }
      }
    }

    if (successCount > 0) {
      addToast({ type: 'success', message: `${successCount} dossier(s) traité(s) avec succès. Emails envoyés aux clubs.` });
    }
    if (errorCount > 0) {
      addToast({ type: 'error', message: `${errorCount} dossier(s) n'ont pas pu être traités.` });
    }

    setSelectedIds(new Set());
    setBulkActions({});
    fetchDossiers();
    setSubmitting(false);
  }

  // ── Quick single action ─────────────────────────────────────────────────────
  async function quickAction(id: string, action: 'approve' | 'reject', dossier: DossierRow) {
    const ba = getBulkAction(id, dossier);
    const newStatus: DossierStatus = action === 'approve' ? 'validé' : 'rejeté';
    const { error } = await supabase
      .from('club_competition_dossiers')
      .update({
        dossier_status: newStatus,
        compliance_score: ba.complianceScore,
        review_feedback: ba.feedback || null,
        rejection_reason: action === 'reject' ? ba.rejectionReason || null : null,
        compliance_breakdown: ba.breakdown,
        reviewed_by: user?.id ?? null,
        reviewed_at: new Date().toISOString(),
        validated_at: action === 'approve' ? new Date().toISOString() : null,
      })
      .eq('id', id);

    if (error) {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour.' });
    } else {
      addToast({ type: 'success', message: `Dossier ${action === 'approve' ? 'validé' : 'rejeté'}. Email envoyé au club.` });
      // Send email notification to club contact
      if (dossier.contact_email) {
        const emailParams = {
          contactName: dossier.contact_name ?? 'Responsable club',
          contactEmail: dossier.contact_email,
          clubName: dossier.club_name ?? '—',
          competitionName: dossier.competition_name ?? '—',
          complianceScore: ba.complianceScore,
          feedback: ba.feedback || undefined,
          complianceBreakdown: ba.breakdown as unknown as Record<string, number>,
          reviewedBy: user?.email ?? undefined,
        };
        if (action === 'approve') {
          alertDossierApproved(emailParams).catch(() => {});
        } else {
          alertDossierRejected({
            ...emailParams,
            rejectionReason: ba.rejectionReason || undefined,
          }).catch(() => {});
        }
      }
      fetchDossiers();
    }
  }

  const allSelected = filtered.length > 0 && selectedIds.size === filtered.length;
  const someSelected = selectedIds.size > 0 && !allSelected;
  const pendingActionsCount = Array.from(selectedIds).filter(
    (id) => bulkActions[id]?.action !== 'pending'
  ).length;

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Shield size={24} className="text-primary-600" />
              Revue des Dossiers — Fédération
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Examen, notation de conformité et validation en masse des dossiers clubs
            </p>
          </div>
          <button
            onClick={fetchDossiers}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total dossiers', value: stats.total, icon: <Layers size={18} />, color: 'text-gray-700', bg: 'bg-white' },
            { label: 'En attente', value: stats.soumis, icon: <Clock size={18} />, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Validés', value: stats.validé, icon: <CheckCircle2 size={18} />, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Score moyen', value: stats.avgScore > 0 ? `${stats.avgScore.toFixed(0)}%` : '—', icon: <Star size={18} />, color: scoreColor(stats.avgScore), bg: 'bg-white' },
          ].map((kpi) => (
            <div key={kpi.label} className={`${kpi.bg} rounded-xl border border-gray-200 p-4 flex items-center gap-3`}>
              <div className={`${kpi.color}`}>{kpi.icon}</div>
              <div>
                <div className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</div>
                <div className="text-xs text-gray-500">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Filters & Bulk Actions Bar */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex flex-wrap gap-3 items-center">
            {/* Search */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher club, compétition…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm w-64 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
            {/* Status filter */}
            <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
              {(['all', 'soumis', 'validé', 'rejeté', 'brouillon'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    statusFilter === s
                      ? 'bg-white shadow text-gray-800'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {s === 'all' ? 'Tous' : STATUS_CONFIG[s as DossierStatus]?.label ?? s}
                </button>
              ))}
            </div>
          </div>

          {/* Bulk submit */}
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-sm text-gray-600">
                <strong>{selectedIds.size}</strong> sélectionné(s) · <strong>{pendingActionsCount}</strong> décision(s)
              </span>
              <button
                onClick={submitReviews}
                disabled={submitting || pendingActionsCount === 0}
                className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50 transition-colors"
              >
                <Send size={14} />
                {submitting ? 'Envoi…' : 'Soumettre les décisions'}
              </button>
            </div>
          )}
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {/* Table header */}
          <div className="grid grid-cols-[40px_1fr_1fr_120px_100px_120px_160px] gap-2 px-4 py-3 bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wide">
            <div className="flex items-center justify-center">
              <input
                type="checkbox"
                checked={allSelected}
                ref={(el) => { if (el) el.indeterminate = someSelected; }}
                onChange={toggleSelectAll}
                className="rounded border-gray-300 text-primary-600 focus:ring-primary-300"
              />
            </div>
            <div>Club / Compétition</div>
            <div>Contact</div>
            <div>Participants</div>
            <div>Score</div>
            <div>Statut</div>
            <div>Actions</div>
          </div>

          {loading ? (
            <div className="py-16 text-center text-gray-400">
              <RefreshCw size={24} className="animate-spin mx-auto mb-2" />
              Chargement…
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-gray-400">
              <ClipboardList size={32} className="mx-auto mb-2 opacity-40" />
              <p className="text-sm">Aucun dossier trouvé</p>
            </div>
          ) : (
            filtered.map((dossier) => {
              const isSelected = selectedIds.has(dossier.id);
              const isExpanded = expandedId === dossier.id;
              const ba = bulkActions[dossier.id];
              const score = ba?.complianceScore ?? dossier.compliance_score;
              const statusCfg = STATUS_CONFIG[dossier.dossier_status];

              return (
                <div key={dossier.id} className={`border-b border-gray-100 last:border-0 transition-colors ${isSelected ? 'bg-primary-50/40' : 'hover:bg-gray-50/60'}`}>
                  {/* Row */}
                  <div className="grid grid-cols-[40px_1fr_1fr_120px_100px_120px_160px] gap-2 px-4 py-3 items-center">
                    {/* Checkbox */}
                    <div className="flex items-center justify-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(dossier.id, dossier)}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-300"
                      />
                    </div>

                    {/* Club / Competition */}
                    <div>
                      <div className="font-medium text-gray-900 text-sm flex items-center gap-1.5">
                        <Building2 size={13} className="text-gray-400 flex-shrink-0" />
                        {dossier.club_name ?? '—'}
                      </div>
                      <div className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                        <Trophy size={11} className="text-gray-400" />
                        {dossier.competition_name}
                      </div>
                      {dossier.submitted_at && (
                        <div className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                          <Calendar size={11} />
                          {new Date(dossier.submitted_at).toLocaleDateString('fr-FR')}
                        </div>
                      )}
                    </div>

                    {/* Contact */}
                    <div>
                      <div className="text-sm text-gray-700">{dossier.contact_name ?? '—'}</div>
                      <div className="text-xs text-gray-400">{dossier.contact_email ?? ''}</div>
                    </div>

                    {/* Participants */}
                    <div className="text-center">
                      <div className="text-sm font-semibold text-gray-800">{dossier.registrant_count ?? 0}</div>
                      <div className="text-xs text-gray-400">
                        {dossier.doc_validated}/{dossier.doc_count} docs
                      </div>
                    </div>

                    {/* Compliance Score */}
                    <div className="text-center">
                      {score !== null && score !== undefined ? (
                        <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border ${scoreBg(score)}`}>
                          <Star size={10} />
                          <span className={scoreColor(score)}>{score.toFixed(0)}%</span>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </div>

                    {/* Status */}
                    <div>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusCfg.color}`}>
                        {statusCfg.icon}
                        {statusCfg.label}
                      </span>
                      {ba?.action && ba.action !== 'pending' && (
                        <div className={`mt-1 text-xs font-medium ${ba.action === 'approve' ? 'text-green-600' : 'text-red-600'}`}>
                          → {ba.action === 'approve' ? '✓ Approuver' : '✗ Rejeter'}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => quickAction(dossier.id, 'approve', dossier)}
                        title="Valider"
                        className="p-1.5 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition-colors"
                      >
                        <ThumbsUp size={14} />
                      </button>
                      <button
                        onClick={() => quickAction(dossier.id, 'reject', dossier)}
                        title="Rejeter"
                        className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                      >
                        <ThumbsDown size={14} />
                      </button>
                      <button
                        onClick={() => {
                          setExpandedId(isExpanded ? null : dossier.id);
                          if (!isExpanded) getBulkAction(dossier.id, dossier);
                        }}
                        title="Détails & notation"
                        className="p-1.5 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors"
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </div>
                  </div>

                  {/* Expanded inline review panel */}
                  {isExpanded && (
                    <div className="px-4 pb-5 pt-1 bg-gray-50/80 border-t border-gray-100">
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

                        {/* Left: Compliance Scoring */}
                        <div>
                          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                            <BarChart2 size={13} />
                            Notation de Conformité
                          </h3>
                          <div className="space-y-3">
                            {COMPLIANCE_CRITERIA.map((c) => {
                              const val = ba?.breakdown?.[c.key] ?? 0;
                              return (
                                <div key={c.key}>
                                  <div className="flex justify-between text-xs mb-1">
                                    <span className="text-gray-600 font-medium">{c.label}</span>
                                    <span className={`font-bold ${scoreColor(val)}`}>{val}%</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={val}
                                    onChange={(e) => {
                                      if (!ba) return;
                                      const newBd = { ...ba.breakdown, [c.key]: Number(e.target.value) };
                                      updateBulkAction(dossier.id, { breakdown: newBd });
                                    }}
                                    className="w-full h-1.5 rounded-full accent-primary-600"
                                  />
                                  <div className="flex justify-between text-[10px] text-gray-400 mt-0.5">
                                    <span>0%</span>
                                    <span className="text-gray-400">Poids: {c.weight}%</span>
                                    <span>100%</span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {/* Computed score */}
                          <div className={`mt-4 p-3 rounded-lg border ${scoreBg(ba?.complianceScore ?? 0)} flex items-center justify-between`}>
                            <span className="text-sm font-semibold text-gray-700">Score global calculé</span>
                            <span className={`text-2xl font-bold ${scoreColor(ba?.complianceScore ?? 0)}`}>
                              {ba?.complianceScore ?? 0}%
                            </span>
                          </div>
                        </div>

                        {/* Right: Feedback & Decision */}
                        <div className="space-y-4">
                          <div>
                            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                              <MessageSquare size={13} />
                              Commentaire / Retour
                            </h3>
                            <textarea
                              rows={3}
                              placeholder="Observations, points à corriger, recommandations…"
                              value={ba?.feedback ?? ''}
                              onChange={(e) => updateBulkAction(dossier.id, { feedback: e.target.value })}
                              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                            />
                          </div>

                          {ba?.action === 'reject' && (
                            <div>
                              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1 block">
                                Motif de rejet *
                              </label>
                              <textarea
                                rows={2}
                                placeholder="Raison officielle du rejet…"
                                value={ba?.rejectionReason ?? ''}
                                onChange={(e) => updateBulkAction(dossier.id, { rejectionReason: e.target.value })}
                                className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-red-300"
                              />
                            </div>
                          )}

                          {/* Decision buttons */}
                          <div>
                            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                              Décision
                            </h3>
                            <div className="flex gap-2">
                              <button
                                onClick={() => {
                                  updateBulkAction(dossier.id, { action: 'approve' });
                                  if (!isSelected) toggleSelect(dossier.id, dossier);
                                }}
                                className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium border transition-colors ${
                                  ba?.action === 'approve' ?'bg-green-600 text-white border-green-600' :'bg-white text-green-700 border-green-300 hover:bg-green-50'
                                }`}
                              >
                                <Check size={14} />
                                Approuver
                              </button>
                              <button
                                onClick={() => {
                                  updateBulkAction(dossier.id, { action: 'reject' });
                                  if (!isSelected) toggleSelect(dossier.id, dossier);
                                }}
                                className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium border transition-colors ${
                                  ba?.action === 'reject' ?'bg-red-600 text-white border-red-600' :'bg-white text-red-700 border-red-300 hover:bg-red-50'
                                }`}
                              >
                                <X size={14} />
                                Rejeter
                              </button>
                            </div>
                            {ba?.action && ba.action !== 'pending' && (
                              <button
                                onClick={() => quickAction(dossier.id, ba.action as 'approve' | 'reject', dossier)}
                                className="mt-2 w-full flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium bg-primary-600 text-white hover:bg-primary-700 transition-colors"
                              >
                                <Send size={13} />
                                Confirmer cette décision
                              </button>
                            )}
                          </div>

                          {/* Dossier info summary */}
                          <div className="bg-white rounded-lg border border-gray-200 p-3 text-xs text-gray-600 space-y-1">
                            <div className="flex justify-between">
                              <span className="text-gray-400">Frais total</span>
                              <span className="font-medium">{formatCurrencyXOF(dossier.total_fee)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Montant payé</span>
                              <span className={`font-medium ${dossier.amount_paid >= dossier.total_fee ? 'text-green-600' : 'text-amber-600'}`}>
                                {formatCurrencyXOF(dossier.amount_paid)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-400">Documents validés</span>
                              <span className="font-medium">{dossier.doc_validated}/{dossier.doc_count}</span>
                            </div>
                            {dossier.notes && (
                              <div className="pt-1 border-t border-gray-100">
                                <span className="text-gray-400">Note club: </span>
                                <span>{dossier.notes}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Floating bulk action bar */}
        {selectedIds.size > 0 && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-gray-900 text-white rounded-2xl shadow-2xl px-6 py-3 flex items-center gap-4">
            <span className="text-sm">
              <strong>{selectedIds.size}</strong> dossier(s) sélectionné(s)
            </span>
            <div className="w-px h-5 bg-gray-600" />
            <button
              onClick={() => {
                Array.from(selectedIds).forEach((id) => {
                  updateBulkAction(id, { action: 'approve' });
                });
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 rounded-lg text-sm font-medium hover:bg-green-700 transition-colors"
            >
              <ThumbsUp size={13} />
              Tout approuver
            </button>
            <button
              onClick={() => {
                Array.from(selectedIds).forEach((id) => {
                  updateBulkAction(id, { action: 'reject' });
                });
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 rounded-lg text-sm font-medium hover:bg-red-700 transition-colors"
            >
              <ThumbsDown size={13} />
              Tout rejeter
            </button>
            <button
              onClick={submitReviews}
              disabled={submitting || pendingActionsCount === 0}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-primary-500 rounded-lg text-sm font-medium hover:bg-primary-400 disabled:opacity-50 transition-colors"
            >
              <Send size={13} />
              {submitting ? 'Envoi…' : `Soumettre (${pendingActionsCount})`}
            </button>
            <button
              onClick={() => { setSelectedIds(new Set()); setBulkActions({}); }}
              className="p-1.5 rounded-lg hover:bg-gray-700 transition-colors"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
