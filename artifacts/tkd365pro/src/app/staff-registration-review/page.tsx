'use client';
import SecureDocumentLink from '@/components/SecureDocumentLink';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Shield, Search, RefreshCw, CheckCircle2, XCircle, Clock, ChevronDown, ChevronUp, FileText, User, Loader2, CheckCheck, ExternalLink, Mail, Eye, Scale, AlertTriangle, Info } from 'lucide-react';
import DocumentPreviewModal from '@/components/DocumentPreviewModal';

// ─── Types ────────────────────────────────────────────────────────────────────

type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type DocStatus = 'pending' | 'approved' | 'rejected';
type WeighInStatus = 'not_required' | 'pending' | 'passed' | 'failed' | 'absent';

interface RegistrationEntry {
  id: string;
  athlete_id: string;
  competition_id: string | null;
  competition_name: string;
  competition_date: string | null;
  discipline: string | null;
  category: string | null;
  category_name: string | null;
  weight_category: string | null;
  belt_category: string | null;
  entry_status: string;
  admin_approval_status: string;
  admin_notes: string | null;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  submitted_at: string;
  created_at: string;
  // Documents
  licence_url: string | null;
  licence_status: string | null;
  medical_cert_url: string | null;
  medical_cert_status: string | null;
  payment_proof_url: string | null;
  payment_proof_status: string | null;
  // Weigh-in integration
  weigh_in_status: WeighInStatus | null;
  weigh_in_id: string | null;
  weigh_in_measured_weight: number | null;
  weigh_in_declared_weight: number | null;
  weigh_in_category_confirmed: string | null;
  weigh_in_at: string | null;
  // Athlete info (joined)
  athlete_name?: string;
  athlete_license?: string;
  athlete_belt?: string;
  athlete_club?: string;
}

interface Stats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  weighInPassed: number;
  weighInFailed: number;
  weighInPending: number;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  pending:  { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200', icon: <Clock size={12} /> },
  approved: { label: 'Approuvé',   color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200', icon: <CheckCircle2 size={12} /> },
  rejected: { label: 'Rejeté',     color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',   icon: <XCircle size={12} /> },
};

const WEIGH_IN_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  not_required: { label: 'Pesée N/A',        color: 'text-gray-500',   bg: 'bg-gray-50',    border: 'border-gray-200',   icon: <Scale size={11} /> },
  pending:      { label: 'Pesée en attente', color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200',  icon: <Clock size={11} /> },
  passed:       { label: 'Pesée ✓',          color: 'text-green-700',  bg: 'bg-green-50',   border: 'border-green-200',  icon: <CheckCircle2 size={11} /> },
  failed:       { label: 'Hors catégorie',   color: 'text-red-700',    bg: 'bg-red-50',     border: 'border-red-200',    icon: <XCircle size={11} /> },
  absent:       { label: 'Absent pesée',     color: 'text-orange-700', bg: 'bg-orange-50',  border: 'border-orange-200', icon: <AlertTriangle size={11} /> },
};

const DOC_STATUS_CONFIG: Record<string, { label: string; color: string; dot: string }> = {
  pending:  { label: 'En attente', color: 'text-amber-600', dot: 'bg-amber-400' },
  approved: { label: 'Validé',     color: 'text-green-600', dot: 'bg-green-500' },
  rejected: { label: 'Rejeté',     color: 'text-red-600',   dot: 'bg-red-500'   },
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffRegistrationReviewPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'staff', 'club']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [entries, setEntries] = useState<RegistrationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ApprovalStatus | 'all'>('pending');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [competitionFilter, setCompetitionFilter] = useState<string>('all');
  const [weighInFilter, setWeighInFilter] = useState<string>('all');
  const [competitions, setCompetitions] = useState<{ id: string; name: string }[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [emailSending, setEmailSending] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<Stats>({ total: 0, pending: 0, approved: 0, rejected: 0, weighInPassed: 0, weighInFailed: 0, weighInPending: 0 });

  // ── Document preview modal state ───────────────────────────────────────────
  const [previewModal, setPreviewModal] = useState<{ url: string; label: string } | null>(null);

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    async function fetchCompetitions() {
      const { data } = await supabase
        .from('competitions')
        .select('id, name')
        .order('name');
      setCompetitions(data ?? []);
    }
    fetchCompetitions();
  }, []);

  // ── Fetch entries ──────────────────────────────────────────────────────────
  const fetchEntries = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('athlete_competition_entries')
        .select(`
          id, athlete_id, competition_id, competition_name, competition_date,
          discipline, category, category_name, weight_category, belt_category,
          entry_status, admin_approval_status, admin_notes, rejection_reason,
          reviewed_by, reviewed_at, submitted_at, created_at,
          licence_url, licence_status, medical_cert_url, medical_cert_status,
          payment_proof_url, payment_proof_status,
          weigh_in_status, weigh_in_id, weigh_in_measured_weight, weigh_in_declared_weight,
          weigh_in_category_confirmed, weigh_in_at,
          athletes!athlete_competition_entries_athlete_id_fkey (
            id,
            user_id,
            user_profiles!athletes_created_by_fkey (full_name, role),
            belt_config (name:label),
            clubs (name))`)
        .order('submitted_at', { ascending: false })
        .limit(200);

      if (statusFilter !== 'all') {
        query = query.eq('admin_approval_status', statusFilter);
      }
      if (disciplineFilter !== 'all') {
        query = query.eq('discipline', disciplineFilter);
      }
      if (competitionFilter !== 'all') {
        query = query.eq('competition_id', competitionFilter);
      }
      if (weighInFilter !== 'all') {
        query = query.eq('weigh_in_status', weighInFilter);
      }

      const { data, error } = await query;
      if (error) throw error;

      const mapped: RegistrationEntry[] = (data ?? []).map((row: any) => ({
        ...row,
        athlete_name: row.athletes?.user_profiles?.full_name ?? 'Athlète inconnu',
        athlete_belt: row.athletes?.belt_config?.name ?? null,
        athlete_club: row.athletes?.clubs?.name ?? null,
      }));

      setEntries(mapped);

      const all = data ?? [];
      setStats({
        total: all.length,
        pending: all.filter((r: any) => r.admin_approval_status === 'pending').length,
        approved: all.filter((r: any) => r.admin_approval_status === 'approved').length,
        rejected: all.filter((r: any) => r.admin_approval_status === 'rejected').length,
        weighInPassed: all.filter((r: any) => r.weigh_in_status === 'passed').length,
        weighInFailed: all.filter((r: any) => r.weigh_in_status === 'failed').length,
        weighInPending: all.filter((r: any) => r.weigh_in_status === 'pending').length,
      });
    } catch (err: any) {
      addToast(err.message ?? 'Erreur lors du chargement', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, disciplineFilter, competitionFilter, weighInFilter]);

  useEffect(() => {
    if (isAuthorized) fetchEntries();
  }, [isAuthorized, fetchEntries]);

  // Check if weigh-in blocks approval (Kyorugi only: failed/absent blocks approval)
  const isWeighInBlocking = (entry: RegistrationEntry): boolean => {
    if (entry.discipline !== 'Kyorugi') return false;
    return entry.weigh_in_status === 'failed' || entry.weigh_in_status === 'absent';
  };

  // Check if weigh-in is required but not yet done
  const isWeighInPending = (entry: RegistrationEntry): boolean => {
    if (entry.discipline !== 'Kyorugi') return false;
    return entry.weigh_in_status === 'pending' || entry.weigh_in_status === 'not_required' || !entry.weigh_in_status;
  };

  // ── Approve / Reject ───────────────────────────────────────────────────────
  const handleDecision = async (entryId: string, decision: 'approved' | 'rejected') => {
    const entry = entries.find(e => e.id === entryId);
    const reason = rejectionReasons[entryId] ?? '';

    if (decision === 'rejected' && !reason.trim()) {
      addToast('Veuillez indiquer un motif de rejet', 'error');
      return;
    }

    // Block approval if weigh-in failed or athlete was absent
    if (decision === 'approved' && entry && isWeighInBlocking(entry)) {
      addToast('Impossible d\'approuver : la pesée est hors catégorie ou l\'athlète était absent.', 'error');
      return;
    }

    setSubmitting(entryId);
    try {
      const { error } = await supabase
        .from('athlete_competition_entries')
        .update({
          admin_approval_status: decision,
          entry_status: decision,
          rejection_reason: decision === 'rejected' ? reason : null,
          admin_notes: adminNotes[entryId] ?? null,
          reviewed_by: user?.id ?? null,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', entryId);

      if (error) throw error;

      addToast(
        decision === 'approved' ? 'Inscription approuvée ✓' : 'Inscription rejetée',
        decision === 'approved' ? 'success' : 'error'
      );

      if (entry) {
        setEmailSending(entryId);
        try {
          // Fetch athlete email from user_profiles via athletes table
          const { data: athleteData } = await supabase
            .from('athletes')
            .select('user_profiles!athletes_created_by_fkey(email, full_name)')
            .eq('id', entry.athlete_id)
            .single();

          const athleteEmail = (athleteData as any)?.user_profiles?.email;

          if (athleteEmail) {
            // Determine which docs are missing/rejected for rejection emails
            const missingDocs: string[] = [];
            if (decision === 'rejected') {
              if (!entry.licence_url || entry.licence_status === 'rejected') missingDocs.push('Licence fédérale');
              if (!entry.medical_cert_url || entry.medical_cert_status === 'rejected') missingDocs.push('Certificat médical');
              if (!entry.payment_proof_url || entry.payment_proof_status === 'rejected') missingDocs.push('Preuve de paiement');
            }

            await fetch('/api/email/athlete-approval', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                athleteName: entry.athlete_name ?? 'Athlète',
                athleteEmail,
                status: decision,
                discipline: entry.discipline ?? '—',
                category: entry.category_name ?? entry.category ?? undefined,
                competitionName: entry.competition_name ?? undefined,
                clubName: entry.athlete_club ?? undefined,
                rejectionReason: decision === 'rejected' ? reason : undefined,
                adminNotes: adminNotes[entryId] ?? entry.admin_notes ?? undefined,
                missingDocs: missingDocs.length > 0 ? missingDocs : undefined,
                reviewedBy: user?.email ?? 'Administration fédérale',
              }),
            });

            addToast(
              `Email ${decision === 'approved' ? 'd\'approbation' : 'de rejet'} envoyé à l'athlète ✉️`,
              'success'
            );
          }
        } catch {
          // Email failure is non-blocking — decision was already saved
          addToast('Décision enregistrée. Échec de l\'envoi email.', 'error');
        } finally {
          setEmailSending(null);
        }
      }

      setExpandedId(null);
      fetchEntries();
    } catch (err: any) {
      addToast(err.message ?? 'Erreur lors de la décision', 'error');
    } finally {
      setSubmitting(null);
    }
  };

  // ── Update individual doc status ───────────────────────────────────────────
  const handleDocStatus = async (entryId: string, field: string, status: DocStatus) => {
    setSubmitting(entryId + field);
    try {
      const { error } = await supabase
        .from('athlete_competition_entries')
        .update({ [field]: status })
        .eq('id', entryId);
      if (error) throw error;
      addToast('Statut document mis à jour', 'success');
      fetchEntries();
    } catch (err: any) {
      addToast(err.message ?? 'Erreur', 'error');
    } finally {
      setSubmitting(null);
    }
  };

  // ── Filter ─────────────────────────────────────────────────────────────────
  const filtered = entries.filter(e => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (e.athlete_name ?? '').toLowerCase().includes(q) ||
      (e.competition_name ?? '').toLowerCase().includes(q) ||
      (e.discipline ?? '').toLowerCase().includes(q) ||
      (e.category_name ?? '').toLowerCase().includes(q)
    );
  });

  // ── Guard ──────────────────────────────────────────────────────────────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <Shield className="w-12 h-12 text-red-400 mx-auto mb-3" />
            <p className="text-gray-600 font-medium">Accès réservé au personnel fédéral</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-8">

        {/* ── Header ── */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Revue des Inscriptions — Personnel
              </h1>
              <p className="text-sm text-gray-500">Vérification des documents, pesée, éligibilité et approbation des inscriptions</p>
            </div>
          </div>
        </div>

        {/* ── Weigh-in integration notice ── */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-5 flex items-start gap-3">
          <Info className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-blue-800">
            <span className="font-semibold">Pesée intégrée (Kyorugi) :</span>{' '}
            Le résultat de la pesée est automatiquement synchronisé avec l&apos;inscription.
            Une pesée <strong>hors catégorie</strong> ou une <strong>absence</strong> rejette automatiquement l&apos;inscription.
            Une pesée <strong>validée</strong> maintient l&apos;inscription en attente de validation finale par le staff.
          </div>
        </div>

        {/* ── Stats ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 mb-6">
          {[
            { label: 'Total', value: stats.total, color: 'text-gray-700', bg: 'bg-white', border: 'border-gray-200' },
            { label: 'En attente', value: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
            { label: 'Approuvées', value: stats.approved, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
            { label: 'Rejetées', value: stats.rejected, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
            { label: 'Pesée ✓', value: stats.weighInPassed, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
            { label: 'Hors cat.', value: stats.weighInFailed, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
            { label: 'Pesée att.', value: stats.weighInPending, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} border ${s.border} rounded-xl p-3 text-center`}>
              <p className="text-xs text-gray-500 mb-1">{s.label}</p>
              <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 mb-5 flex flex-wrap gap-3 items-center">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher athlète, compétition…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Status filter */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="all">Tous les statuts</option>
            <option value="pending">En attente</option>
            <option value="approved">Approuvées</option>
            <option value="rejected">Rejetées</option>
          </select>

          {/* Discipline filter */}
          <select
            value={disciplineFilter}
            onChange={e => setDisciplineFilter(e.target.value)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="all">Toutes disciplines</option>
            <option value="Kyorugi">Kyorugi</option>
            <option value="Poomsae">Poomsae</option>
            <option value="Cassage">Cassage</option>
          </select>

          {/* Weigh-in filter */}
          <select
            value={weighInFilter}
            onChange={e => setWeighInFilter(e.target.value)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="all">Toutes pesées</option>
            <option value="passed">Pesée validée</option>
            <option value="pending">Pesée en attente</option>
            <option value="failed">Hors catégorie</option>
            <option value="absent">Absent pesée</option>
            <option value="not_required">Pesée N/A</option>
          </select>

          {/* Competition filter */}
          <select
            value={competitionFilter}
            onChange={e => setCompetitionFilter(e.target.value)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="all">Toutes compétitions</option>
            {competitions.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <button
            onClick={fetchEntries}
            className="flex items-center gap-2 text-sm text-gray-600 border border-gray-200 rounded-lg px-3 py-2 hover:bg-gray-50 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* ── Table ── */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-xl p-12 text-center">
            <CheckCheck className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">Aucune inscription trouvée</p>
            <p className="text-sm text-gray-400 mt-1">Modifiez les filtres ou actualisez la liste</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(entry => {
              const isExpanded = expandedId === entry.id;
              const statusCfg = STATUS_CONFIG[entry.admin_approval_status] ?? STATUS_CONFIG.pending;
              const isPending = entry.admin_approval_status === 'pending';
              const weighInCfg = WEIGH_IN_CONFIG[entry.weigh_in_status ?? 'not_required'] ?? WEIGH_IN_CONFIG.not_required;
              const weighInBlocking = isWeighInBlocking(entry);
              const weighInAwaitingForKyorugi = entry.discipline === 'Kyorugi' && isWeighInPending(entry);

              const docCount = [
                entry.licence_url,
                entry.medical_cert_url,
                entry.payment_proof_url,
              ].filter(Boolean).length;

              const docApproved = [
                entry.licence_status === 'approved',
                entry.medical_cert_status === 'approved',
                entry.payment_proof_status === 'approved',
              ].filter(Boolean).length;

              return (
                <div key={entry.id} className={`bg-white border rounded-xl overflow-hidden ${weighInBlocking ? 'border-red-300' : 'border-gray-200'}`}>
                  {/* ── Row header ── */}
                  <div
                    className="flex items-center gap-4 px-5 py-4 cursor-pointer hover:bg-gray-50 transition-colors"
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                  >
                    {/* Status badge */}
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${statusCfg.bg} ${statusCfg.color} ${statusCfg.border}`}>
                      {statusCfg.icon}
                      {statusCfg.label}
                    </span>

                    {/* Weigh-in badge (only for Kyorugi or when weigh-in exists) */}
                    {(entry.discipline === 'Kyorugi' || (entry.weigh_in_status && entry.weigh_in_status !== 'not_required')) && (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${weighInCfg.bg} ${weighInCfg.color} ${weighInCfg.border}`}>
                        {weighInCfg.icon}
                        {weighInCfg.label}
                        {entry.weigh_in_measured_weight && (
                          <span className="ml-1 font-bold">{entry.weigh_in_measured_weight} kg</span>
                        )}
                      </span>
                    )}

                    {/* Athlete */}
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                        <User className="w-4 h-4 text-blue-600" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">{entry.athlete_name}</p>
                        <p className="text-xs text-gray-400 truncate">{entry.athlete_club ?? '—'}</p>
                      </div>
                    </div>

                    {/* Competition */}
                    <div className="hidden md:block min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-700 truncate">{entry.competition_name}</p>
                      <p className="text-xs text-gray-400">{entry.competition_date ?? '—'}</p>
                    </div>

                    {/* Discipline + Category */}
                    <div className="hidden lg:flex items-center gap-2">
                      {entry.discipline && (
                        <span className="text-xs bg-indigo-50 text-indigo-700 border border-indigo-100 px-2 py-0.5 rounded-full font-medium">
                          {entry.discipline}
                        </span>
                      )}
                      {(entry.category_name ?? entry.category) && (
                        <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                          {entry.category_name ?? entry.category}
                        </span>
                      )}
                    </div>

                    {/* Docs progress */}
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-gray-500">
                      <FileText className="w-3.5 h-3.5" />
                      <span>{docApproved}/{docCount} docs</span>
                    </div>

                    {/* Date */}
                    <p className="hidden xl:block text-xs text-gray-400 whitespace-nowrap">
                      {entry.submitted_at ? new Date(entry.submitted_at).toLocaleDateString('fr-FR') : '—'}
                    </p>

                    {/* Expand icon */}
                    <div className="text-gray-400 flex-shrink-0">
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </div>

                  {/* ── Expanded detail ── */}
                  {isExpanded && (
                    <div className="border-t border-gray-100 px-5 py-5 bg-gray-50 space-y-5">

                      {/* Weigh-in blocking alert */}
                      {weighInBlocking && (
                        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-start gap-3">
                          <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-red-700">
                              {entry.weigh_in_status === 'failed' ? 'Pesée hors catégorie — approbation bloquée' : 'Athlète absent à la pesée — approbation bloquée'}
                            </p>
                            <p className="text-xs text-red-600 mt-0.5">
                              {entry.weigh_in_status === 'failed'
                                ? `Poids mesuré : ${entry.weigh_in_measured_weight ?? '?'} kg · Catégorie déclarée : ${entry.weight_category ?? '—'}`
                                : 'L\'athlète ne s\'est pas présenté à la pesée.'}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Weigh-in pending for Kyorugi */}
                      {weighInAwaitingForKyorugi && isPending && (
                        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-start gap-3">
                          <Scale className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-amber-700">Pesée non encore effectuée</p>
                            <p className="text-xs text-amber-600 mt-0.5">
                              Pour les inscriptions Kyorugi, la pesée doit être réalisée avant l&apos;approbation finale. Rendez-vous dans le <strong>Module de Pesée</strong> pour enregistrer le résultat.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Weigh-in details section */}
                      {(entry.weigh_in_status && entry.weigh_in_status !== 'not_required') && (
                        <div>
                          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                            <Scale className="w-3.5 h-3.5" /> Résultat de la pesée
                          </h3>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <WeighInItem label="Statut" value={weighInCfg.label} valueClass={weighInCfg.color} />
                            <WeighInItem label="Poids déclaré" value={entry.weigh_in_declared_weight ? `${entry.weigh_in_declared_weight} kg` : '—'} />
                            <WeighInItem label="Poids mesuré" value={entry.weigh_in_measured_weight ? `${entry.weigh_in_measured_weight} kg` : '—'} />
                            <WeighInItem
                              label="Catégorie confirmée"
                              value={entry.weigh_in_category_confirmed ?? (entry.weigh_in_status === 'passed' ? 'Oui' : '—')}
                            />
                          </div>
                          {entry.weigh_in_at && (
                            <p className="text-xs text-gray-400 mt-2">
                              Pesée effectuée le {new Date(entry.weigh_in_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Documents section */}
                      <div>
                        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Documents uploadés</h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {/* Licence */}
                          <DocCard
                            label="Licence fédérale"
                            url={entry.licence_url}
                            status={entry.licence_status ?? 'pending'}
                            field="licence_status"
                            entryId={entry.id}
                            submitting={submitting}
                            onStatusChange={handleDocStatus}
                            onPreview={(url, label) => setPreviewModal({ url, label })}
                          />
                          {/* Medical cert */}
                          <DocCard
                            label="Certificat médical"
                            url={entry.medical_cert_url}
                            status={entry.medical_cert_status ?? 'pending'}
                            field="medical_cert_status"
                            entryId={entry.id}
                            submitting={submitting}
                            onStatusChange={handleDocStatus}
                            onPreview={(url, label) => setPreviewModal({ url, label })}
                          />
                          {/* Payment proof */}
                          <DocCard
                            label="Preuve de paiement"
                            url={entry.payment_proof_url}
                            status={entry.payment_proof_status ?? 'pending'}
                            field="payment_proof_status"
                            entryId={entry.id}
                            submitting={submitting}
                            onStatusChange={handleDocStatus}
                            onPreview={(url, label) => setPreviewModal({ url, label })}
                          />
                        </div>
                      </div>

                      {/* Eligibility summary */}
                      <div>
                        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Éligibilité</h3>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                          <EligibilityItem label="Discipline" value={entry.discipline ?? '—'} />
                          <EligibilityItem label="Catégorie" value={entry.category_name ?? entry.category ?? '—'} />
                          <EligibilityItem label="Poids" value={entry.weight_category ?? '—'} />
                          <EligibilityItem label="Ceinture" value={entry.belt_category ?? entry.athlete_belt ?? '—'} />
                        </div>
                      </div>

                      {/* Admin notes */}
                      <div>
                        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Notes internes (staff)</h3>
                        <textarea
                          rows={2}
                          placeholder="Ajouter des notes internes…"
                          value={adminNotes[entry.id] ?? entry.admin_notes ?? ''}
                          onChange={e => setAdminNotes(prev => ({ ...prev, [entry.id]: e.target.value }))}
                          className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white resize-none"
                        />
                      </div>

                      {/* Rejection reason (only for pending) */}
                      {isPending && (
                        <div>
                          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                            Motif de rejet <span className="text-red-400">(requis si rejet)</span>
                          </h3>
                          <textarea
                            rows={2}
                            placeholder="Expliquer le motif de rejet à l'athlète…"
                            value={rejectionReasons[entry.id] ?? ''}
                            onChange={e => setRejectionReasons(prev => ({ ...prev, [entry.id]: e.target.value }))}
                            className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-400 bg-white resize-none"
                          />
                        </div>
                      )}

                      {/* Existing rejection reason (read-only) */}
                      {!isPending && entry.rejection_reason && (
                        <div className="bg-red-50 border border-red-100 rounded-lg px-4 py-3">
                          <p className="text-xs font-semibold text-red-600 mb-1">Motif de rejet</p>
                          <p className="text-sm text-red-700">{entry.rejection_reason}</p>
                        </div>
                      )}

                      {/* Action buttons */}
                      {isPending && (
                        <div className="flex items-center gap-3 pt-1 flex-wrap">
                          <button
                            onClick={() => handleDecision(entry.id, 'approved')}
                            disabled={submitting === entry.id || emailSending === entry.id || weighInBlocking}
                            title={weighInBlocking ? 'Approbation bloquée : pesée hors catégorie ou absence' : undefined}
                            className="flex items-center gap-2 px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {submitting === entry.id || emailSending === entry.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4" />
                            )}
                            {emailSending === entry.id ? 'Envoi email…' : 'Approuver l\'inscription'}
                          </button>
                          <button
                            onClick={() => handleDecision(entry.id, 'rejected')}
                            disabled={submitting === entry.id || emailSending === entry.id}
                            className="flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                          >
                            {submitting === entry.id || emailSending === entry.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <XCircle className="w-4 h-4" />
                            )}
                            {emailSending === entry.id ? 'Envoi email…' : 'Rejeter'}
                          </button>
                          <div className="flex items-center gap-1.5 text-xs text-gray-400">
                            <Mail className="w-3.5 h-3.5" />
                            <span>Email automatique envoyé à l&apos;athlète</span>
                          </div>
                        </div>
                      )}

                      {/* Already reviewed info */}
                      {!isPending && entry.reviewed_at && (
                        <p className="text-xs text-gray-400">
                          Décision prise le {new Date(entry.reviewed_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Document Preview Modal ── */}
      {previewModal && (
        <DocumentPreviewModal
          isOpen={true}
          onClose={() => setPreviewModal(null)}
          url={previewModal.url}
          label={previewModal.label}
        />
      )}
    </div>
  );
}

// ─── WeighInItem ──────────────────────────────────────────────────────────────

function WeighInItem({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg px-3 py-2">
      <p className="text-xs text-gray-400 mb-0.5">{label}</p>
      <p className={`text-sm font-semibold ${valueClass ?? 'text-gray-800'}`}>{value}</p>
    </div>
  );
}

// ─── DocCard ──────────────────────────────────────────────────────────────────

interface DocCardProps {
  label: string;
  url: string | null;
  status: string;
  field: string;
  entryId: string;
  submitting: string | null;
  onStatusChange: (entryId: string, field: string, status: DocStatus) => void;
  onPreview: (url: string, label: string) => void;
}

function DocCard({ label, url, status, field, entryId, submitting, onStatusChange, onPreview }: DocCardProps) {
  const cfg = DOC_STATUS_CONFIG[status] ?? DOC_STATUS_CONFIG.pending;
  const isLoading = submitting === entryId + field;

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-3">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-gray-700">{label}</p>
        <span className={`flex items-center gap-1 text-xs font-medium ${cfg.color}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
          {cfg.label}
        </span>
      </div>

      {url ? (
        <div className="space-y-2">
          {/* Preview button */}
          <button
            onClick={() => onPreview(url, label)}
            className="w-full flex items-center justify-center gap-1.5 text-xs text-white bg-blue-600 hover:bg-blue-700 transition-colors rounded-md py-1.5 font-medium"
          >
            <Eye className="w-3.5 h-3.5" />
            Prévisualiser
          </button>
          <SecureDocumentLink reference={url}
            className="flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Voir le document
          </SecureDocumentLink>
          <div className="flex gap-1.5">
            <button
              onClick={() => onStatusChange(entryId, field, 'approved')}
              disabled={isLoading || status === 'approved'}
              className="flex-1 text-xs py-1 rounded bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 disabled:opacity-50 transition-colors font-medium"
            >
              {isLoading ? '…' : '✓ Valider'}
            </button>
            <button
              onClick={() => onStatusChange(entryId, field, 'rejected')}
              disabled={isLoading || status === 'rejected'}
              className="flex-1 text-xs py-1 rounded bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 disabled:opacity-50 transition-colors font-medium"
            >
              {isLoading ? '…' : '✗ Rejeter'}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-gray-400 italic">Aucun document uploadé</p>
      )}
    </div>
  );
}

// ─── EligibilityItem ──────────────────────────────────────────────────────────

function EligibilityItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg px-3 py-2">
      <p className="text-xs text-gray-400 mb-0.5">{label}</p>
      <p className="text-sm font-semibold text-gray-800">{value}</p>
    </div>
  );
}
