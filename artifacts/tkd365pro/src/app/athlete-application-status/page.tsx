'use client';
import SecureDocumentLink from '@/components/SecureDocumentLink';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { ClipboardList, CheckCircle2, XCircle, Clock, AlertTriangle, RefreshCw, Calendar, MessageSquare, FileText, ChevronDown, ChevronUp, Trophy, ExternalLink, Info,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ApplicationEntry {
  id: string;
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
  resubmission_deadline: string | null;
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
}

// ─── Status Config ─────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, {
  label: string; color: string; bg: string; border: string;
  icon: React.ReactNode; description: string;
}> = {
  pending: {
    label: 'En attente de révision',
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    icon: <Clock size={14} />,
    description: 'Votre candidature est en cours d\'examen par le staff.',
  },
  approved: {
    label: 'Approuvée',
    color: 'text-green-700',
    bg: 'bg-green-50',
    border: 'border-green-200',
    icon: <CheckCircle2 size={14} />,
    description: 'Félicitations ! Votre inscription a été validée.',
  },
  rejected: {
    label: 'Rejetée',
    color: 'text-red-700',
    bg: 'bg-red-50',
    border: 'border-red-200',
    icon: <XCircle size={14} />,
    description: 'Votre candidature a été rejetée. Consultez les détails ci-dessous.',
  },
};

const DOC_STATUS: Record<string, { label: string; dot: string; text: string }> = {
  pending:  { label: 'En attente', dot: 'bg-amber-400', text: 'text-amber-700' },
  approved: { label: 'Validé',     dot: 'bg-green-500', text: 'text-green-700' },
  rejected: { label: 'Rejeté',     dot: 'bg-red-500',   text: 'text-red-700'  },
};

const DISCIPLINE_COLORS: Record<string, string> = {
  kyorugi: 'bg-blue-50 text-blue-700 border-blue-200',
  poomsae: 'bg-amber-50 text-amber-700 border-amber-200',
  casse:   'bg-purple-50 text-purple-700 border-purple-200',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string | null | undefined, withTime = false) {
  if (!d) return '—';
  try {
    const opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' };
    if (withTime) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return new Date(d).toLocaleDateString('fr-FR', opts);
  } catch { return d; }
}

function getDeadlineStatus(deadline: string | null): { urgent: boolean; passed: boolean; daysLeft: number } {
  if (!deadline) return { urgent: false, passed: false, daysLeft: 999 };
  const now = new Date();
  const dl = new Date(deadline);
  const diff = Math.ceil((dl.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  return { urgent: diff <= 3 && diff >= 0, passed: diff < 0, daysLeft: diff };
}

// ─── Summary Card ─────────────────────────────────────────────────────────────

function SummaryCard({ label, count, color, icon }: {
  label: string; count: number; color: string; icon: React.ReactNode;
}) {
  return (
    <div className={`rounded-xl border p-4 flex items-center gap-3 ${color}`}>
      <div className="flex-shrink-0">{icon}</div>
      <div>
        <p className="text-2xl font-bold leading-none">{count}</p>
        <p className="text-xs mt-0.5 opacity-80">{label}</p>
      </div>
    </div>
  );
}

// ─── Document Badge ────────────────────────────────────────────────────────────

function DocBadge({ label, status, url }: { label: string; status: string | null; url: string | null }) {
  const cfg = DOC_STATUS[status ?? 'pending'] ?? DOC_STATUS.pending;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${cfg.dot}`} />
      <span className="text-gray-600">{label}:</span>
      <span className={`font-medium ${cfg.text}`}>{cfg.label}</span>
      {url && (
        <SecureDocumentLink reference={url}
          className="text-primary-600 hover:text-primary-700 ml-1">
          <ExternalLink size={11} />
        </SecureDocumentLink>
      )}
    </div>
  );
}

// ─── Application Card ─────────────────────────────────────────────────────────

function ApplicationCard({ entry }: { entry: ApplicationEntry }) {
  const [expanded, setExpanded] = useState(false);
  const status = STATUS_CONFIG[entry.admin_approval_status] ?? STATUS_CONFIG.pending;
  const deadline = getDeadlineStatus(entry.resubmission_deadline);
  const isRejected = entry.admin_approval_status === 'rejected';
  const disciplineKey = (entry.discipline ?? '').toLowerCase();
  const disciplineColor = DISCIPLINE_COLORS[disciplineKey] ?? 'bg-gray-50 text-gray-700 border-gray-200';

  return (
    <div className={`rounded-xl border bg-white shadow-sm overflow-hidden transition-all ${isRejected ? 'border-red-200' : 'border-gray-200'}`}>
      {/* Header */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              {entry.discipline && (
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full border capitalize ${disciplineColor}`}>
                  {entry.discipline}
                </span>
              )}
              <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border ${status.bg} ${status.color} ${status.border}`}>
                {status.icon}
                {status.label}
              </span>
            </div>
            <h3 className="font-semibold text-gray-900 text-sm leading-snug truncate">
              {entry.competition_name || 'Compétition sans nom'}
            </h3>
            <div className="flex items-center gap-3 mt-1 text-xs text-gray-500 flex-wrap">
              {entry.competition_date && (
                <span className="flex items-center gap-1">
                  <Calendar size={11} />
                  {formatDate(entry.competition_date)}
                </span>
              )}
              {(entry.category_name || entry.category) && (
                <span className="flex items-center gap-1">
                  <Trophy size={11} />
                  {entry.category_name ?? entry.category}
                </span>
              )}
              {entry.weight_category && (
                <span className="text-gray-400">· {entry.weight_category}</span>
              )}
            </div>
          </div>
          <button
            onClick={() => setExpanded(v => !v)}
            className="flex-shrink-0 p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors"
            aria-label={expanded ? 'Réduire' : 'Voir détails'}
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

        {/* Rejection alert (always visible when rejected) */}
        {isRejected && (
          <div className="mt-3 rounded-lg bg-red-50 border border-red-200 p-3">
            <div className="flex items-start gap-2">
              <XCircle size={15} className="text-red-500 flex-shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-red-700 mb-0.5">Motif de rejet</p>
                <p className="text-xs text-red-600 leading-relaxed">
                  {entry.rejection_reason || 'Aucun motif précisé par le staff.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Resubmission deadline */}
        {isRejected && entry.resubmission_deadline && (
          <div className={`mt-2 rounded-lg border p-3 flex items-start gap-2 ${
            deadline.passed
              ? 'bg-gray-50 border-gray-200'
              : deadline.urgent
              ? 'bg-orange-50 border-orange-200' :'bg-blue-50 border-blue-200'
          }`}>
            <AlertTriangle size={14} className={`flex-shrink-0 mt-0.5 ${
              deadline.passed ? 'text-gray-400' : deadline.urgent ? 'text-orange-500' : 'text-blue-500'
            }`} />
            <div>
              <p className={`text-xs font-semibold ${
                deadline.passed ? 'text-gray-500' : deadline.urgent ? 'text-orange-700' : 'text-blue-700'
              }`}>
                {deadline.passed
                  ? 'Délai de resoumission expiré'
                  : deadline.urgent
                  ? `Délai urgent — ${deadline.daysLeft} jour${deadline.daysLeft !== 1 ? 's' : ''} restant${deadline.daysLeft !== 1 ? 's' : ''}`
                  : `Délai de resoumission — ${deadline.daysLeft} jour${deadline.daysLeft !== 1 ? 's' : ''} restant${deadline.daysLeft !== 1 ? 's' : ''}`}
              </p>
              <p className={`text-xs mt-0.5 ${
                deadline.passed ? 'text-gray-400' : deadline.urgent ? 'text-orange-600' : 'text-blue-600'
              }`}>
                Date limite : {formatDate(entry.resubmission_deadline, true)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Expanded details */}
      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50 px-4 py-3 space-y-3">
          {/* Staff feedback */}
          {entry.admin_notes && (
            <div>
              <p className="text-xs font-semibold text-gray-700 flex items-center gap-1.5 mb-1.5">
                <MessageSquare size={12} className="text-primary-500" />
                Retour du staff
              </p>
              <div className="bg-white rounded-lg border border-gray-200 p-3">
                <p className="text-xs text-gray-600 leading-relaxed">{entry.admin_notes}</p>
              </div>
            </div>
          )}

          {/* Documents */}
          <div>
            <p className="text-xs font-semibold text-gray-700 flex items-center gap-1.5 mb-1.5">
              <FileText size={12} className="text-primary-500" />
              Statut des documents
            </p>
            <div className="bg-white rounded-lg border border-gray-200 p-3 space-y-1.5">
              <DocBadge label="Licence" status={entry.licence_status} url={entry.licence_url} />
              <DocBadge label="Certificat médical" status={entry.medical_cert_status} url={entry.medical_cert_url} />
              <DocBadge label="Preuve de paiement" status={entry.payment_proof_status} url={entry.payment_proof_url} />
            </div>
          </div>

          {/* Timeline */}
          <div className="flex items-center gap-4 text-xs text-gray-400 pt-1">
            <span>Soumis le {formatDate(entry.submitted_at, true)}</span>
            {entry.reviewed_at && (
              <span>· Révisé le {formatDate(entry.reviewed_at, true)}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteApplicationStatusPage() {
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach']);
  const supabase = createClient();

  const [entries, setEntries] = useState<ApplicationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [refreshing, setRefreshing] = useState(false);

  const fetchEntries = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .select('*')
        .eq('submitted_by_user_id', user.id)
        .order('submitted_at', { ascending: false });

      if (!error && data) {
        setEntries(data as ApplicationEntry[]);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [user, supabase]);

  useEffect(() => {
    if (!guardLoading && isAuthorized) {
      fetchEntries();
    }
  }, [guardLoading, isAuthorized, fetchEntries]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchEntries();
    setRefreshing(false);
  };

  const filtered = filter === 'all'
    ? entries
    : entries.filter(e => e.admin_approval_status === filter);

  const counts = {
    total: entries.length,
    pending: entries.filter(e => e.admin_approval_status === 'pending').length,
    approved: entries.filter(e => e.admin_approval_status === 'approved').length,
    rejected: entries.filter(e => e.admin_approval_status === 'rejected').length,
  };

  const urgentDeadlines = entries.filter(e => {
    if (e.admin_approval_status !== 'rejected' || !e.resubmission_deadline) return false;
    const { urgent, passed } = getDeadlineStatus(e.resubmission_deadline);
    return urgent && !passed;
  });

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">

        {/* Page header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-600 flex items-center justify-center">
                <ClipboardList size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-bold text-gray-900">Mes Candidatures</h1>
            </div>
            <p className="text-sm text-gray-500">
              Suivez le statut de vos inscriptions aux compétitions
            </p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 bg-white border border-gray-200 rounded-lg px-3 py-2 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* Urgent deadline banner */}
        {urgentDeadlines.length > 0 && (
          <div className="rounded-xl bg-orange-50 border border-orange-200 p-4 flex items-start gap-3">
            <AlertTriangle size={18} className="text-orange-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-orange-800">
                {urgentDeadlines.length === 1
                  ? '1 délai de resoumission urgent'
                  : `${urgentDeadlines.length} délais de resoumission urgents`}
              </p>
              <p className="text-xs text-orange-600 mt-0.5">
                Vous avez des candidatures rejetées dont le délai de resoumission expire bientôt.
              </p>
            </div>
          </div>
        )}

        {/* Summary cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryCard
            label="Total"
            count={counts.total}
            color="bg-white border-gray-200 text-gray-700"
            icon={<ClipboardList size={20} className="text-gray-400" />}
          />
          <SummaryCard
            label="En attente"
            count={counts.pending}
            color="bg-amber-50 border-amber-200 text-amber-700"
            icon={<Clock size={20} className="text-amber-500" />}
          />
          <SummaryCard
            label="Approuvées"
            count={counts.approved}
            color="bg-green-50 border-green-200 text-green-700"
            icon={<CheckCircle2 size={20} className="text-green-500" />}
          />
          <SummaryCard
            label="Rejetées"
            count={counts.rejected}
            color="bg-red-50 border-red-200 text-red-700"
            icon={<XCircle size={20} className="text-red-500" />}
          />
        </div>

        {/* Filter tabs */}
        <div className="flex gap-1 bg-white border border-gray-200 rounded-xl p-1">
          {(['all', 'pending', 'approved', 'rejected'] as const).map(f => {
            const labels: Record<string, string> = {
              all: 'Toutes', pending: 'En attente', approved: 'Approuvées', rejected: 'Rejetées',
            };
            const active = filter === f;
            return (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`flex-1 text-xs font-medium py-2 px-2 rounded-lg transition-all ${
                  active
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
              >
                {labels[f]}
                {f !== 'all' && counts[f] > 0 && (
                  <span className={`ml-1 text-xs ${active ? 'opacity-80' : 'text-gray-400'}`}>
                    ({counts[f]})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-gray-400">Chargement de vos candidatures…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 bg-white rounded-xl border border-gray-200">
            <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center">
              <ClipboardList size={22} className="text-gray-400" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-gray-700">
                {filter === 'all' ? 'Aucune candidature soumise' : `Aucune candidature ${
                  filter === 'pending' ? 'en attente' : filter === 'approved' ? 'approuvée' : 'rejetée'
                }`}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {filter === 'all' ?'Vos inscriptions aux compétitions apparaîtront ici.' :'Changez le filtre pour voir d\'autres candidatures.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(entry => (
              <ApplicationCard key={entry.id} entry={entry} />
            ))}
          </div>
        )}

        {/* Info note */}
        {!loading && entries.length > 0 && (
          <div className="flex items-start gap-2 text-xs text-gray-400 bg-white border border-gray-100 rounded-xl p-3">
            <Info size={13} className="flex-shrink-0 mt-0.5 text-gray-300" />
            <p>
              Les statuts sont mis à jour par le staff de votre fédération ou ligue.
              En cas de rejet, consultez le motif et soumettez à nouveau avant la date limite.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
