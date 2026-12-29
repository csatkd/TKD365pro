'use client';
import SecureDocumentLink from '@/components/SecureDocumentLink';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import Link from '@/lib/next-compat/link';
import {
  Trophy, Clock, CheckCircle2, XCircle, FileText, AlertTriangle,
  RefreshCw, Calendar, ChevronDown, ChevronUp, ExternalLink,
  Shield, Stethoscope, CreditCard, MapPin, Tag, Filter,
  ArrowRight, Info, Layers, Activity,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface RegistrationEntry {
  id: string;
  competition_name: string;
  competition_date: string | null;
  competition_location: string | null;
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
  licence_url: string | null;
  licence_status: string | null;
  medical_cert_url: string | null;
  medical_cert_status: string | null;
  payment_proof_url: string | null;
  payment_proof_status: string | null;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINE_META: Record<string, { label: string; color: string; bg: string; border: string }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  poomsae: { label: 'Poomsae', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  casse:   { label: 'Casse',   color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
};

const STATUS_META: Record<string, {
  label: string; shortLabel: string; color: string; bg: string; border: string;
  icon: React.ReactNode; step: number;
}> = {
  pending: {
    label: 'En attente de révision', shortLabel: 'En attente',
    color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-300',
    icon: <Clock size={13} />, step: 1,
  },
  approved: {
    label: 'Inscription approuvée', shortLabel: 'Approuvée',
    color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-300',
    icon: <CheckCircle2 size={13} />, step: 3,
  },
  rejected: {
    label: 'Inscription rejetée', shortLabel: 'Rejetée',
    color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-300',
    icon: <XCircle size={13} />, step: 2,
  },
};

const DOC_META: Record<string, { label: string; dot: string; text: string; bg: string }> = {
  pending:  { label: 'En attente', dot: 'bg-amber-400', text: 'text-amber-700', bg: 'bg-amber-50' },
  approved: { label: 'Validé',     dot: 'bg-green-500', text: 'text-green-700', bg: 'bg-green-50' },
  rejected: { label: 'Rejeté',     dot: 'bg-red-500',   text: 'text-red-700',  bg: 'bg-red-50'   },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(d: string | null | undefined, withTime = false): string {
  if (!d) return '—';
  try {
    const opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' };
    if (withTime) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return new Date(d).toLocaleDateString('fr-FR', opts);
  } catch { return d; }
}

function deadlineInfo(dl: string | null): { urgent: boolean; passed: boolean; daysLeft: number } {
  if (!dl) return { urgent: false, passed: false, daysLeft: 999 };
  const diff = Math.ceil((new Date(dl).getTime() - Date.now()) / 86400000);
  return { urgent: diff <= 3 && diff >= 0, passed: diff < 0, daysLeft: diff };
}

function docScore(entry: RegistrationEntry): { approved: number; total: number } {
  const docs = [
    entry.licence_status,
    entry.medical_cert_status,
    entry.payment_proof_status,
  ];
  const total = docs.filter(Boolean).length || 3;
  const approved = docs.filter(s => s === 'approved').length;
  return { approved, total };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ label, value, icon, accent }: {
  label: string; value: number; icon: React.ReactNode; accent: string;
}) {
  return (
    <div className={`rounded-2xl border p-4 flex items-center gap-3 bg-white ${accent}`}>
      <div className="flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center bg-current/5">
        {icon}
      </div>
      <div>
        <p className="text-2xl font-bold leading-none tabular-nums">{value}</p>
        <p className="text-xs mt-0.5 opacity-70 font-medium">{label}</p>
      </div>
    </div>
  );
}

function DocRow({ icon, label, status, url }: {
  icon: React.ReactNode; label: string; status: string | null; url: string | null;
}) {
  const cfg = DOC_META[status ?? 'pending'] ?? DOC_META.pending;
  return (
    <div className={`flex items-center gap-2.5 rounded-lg px-3 py-2 ${cfg.bg}`}>
      <span className="text-gray-400 flex-shrink-0">{icon}</span>
      <span className="text-xs text-gray-600 flex-1">{label}</span>
      <span className={`flex items-center gap-1.5 text-xs font-semibold ${cfg.text}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
        {cfg.label}
      </span>
      {url && (
        <SecureDocumentLink reference={url}
          className="text-gray-400 hover:text-gray-600 transition-colors">
          <ExternalLink size={11} />
        </SecureDocumentLink>
      )}
    </div>
  );
}

function RegistrationTimeline({ status, submittedAt, reviewedAt }: {
  status: string; submittedAt: string; reviewedAt: string | null;
}) {
  const isApproved = status === 'approved';
  const isRejected = status === 'rejected';

  const steps = [
    {
      key: 'submitted',
      label: 'Dossier soumis',
      sub: fmt(submittedAt, true),
      done: true,
      active: status === 'pending',
    },
    {
      key: 'review',
      label: 'Révision en cours',
      sub: status === 'pending' ? 'En attente du staff' : (reviewedAt ? fmt(reviewedAt, true) : '—'),
      done: status !== 'pending',
      active: status === 'pending',
    },
    {
      key: 'decision',
      label: isRejected ? 'Dossier rejeté' : isApproved ? 'Inscription validée' : 'Décision finale',
      sub: isRejected ? 'Voir le motif ci-dessous' : isApproved ? 'Vous êtes inscrit(e)' : 'En attente',
      done: isApproved || isRejected,
      active: isApproved || isRejected,
      rejected: isRejected,
    },
  ];

  return (
    <div className="relative">
      {/* Connector line */}
      <div className="absolute left-[15px] top-5 bottom-5 w-px bg-gray-200" />
      <div className="space-y-4">
        {steps.map((step, i) => (
          <div key={step.key} className="flex items-start gap-3 relative">
            {/* Node */}
            <div className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center border-2 z-10 transition-all ${
              step.rejected
                ? 'bg-red-50 border-red-400'
                : step.done && step.active
                ? 'bg-green-50 border-green-400'
                : step.done
                ? 'bg-green-50 border-green-300'
                : step.active
                ? 'bg-amber-50 border-amber-400 animate-pulse' :'bg-gray-50 border-gray-200'
            }`}>
              {step.rejected ? (
                <XCircle size={14} className="text-red-500" />
              ) : step.done ? (
                <CheckCircle2 size={14} className="text-green-500" />
              ) : step.active ? (
                <Clock size={14} className="text-amber-500" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-gray-300" />
              )}
            </div>
            {/* Content */}
            <div className="pt-1 pb-1">
              <p className={`text-xs font-semibold leading-tight ${
                step.rejected ? 'text-red-700' : step.done ? 'text-gray-800' : 'text-gray-400'
              }`}>
                {step.label}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">{step.sub}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function RegistrationCard({ entry }: { entry: RegistrationEntry }) {
  const [expanded, setExpanded] = useState(false);
  const status = STATUS_META[entry.admin_approval_status] ?? STATUS_META.pending;
  const disc = DISCIPLINE_META[(entry.discipline ?? '').toLowerCase()] ?? null;
  const dl = deadlineInfo(entry.resubmission_deadline);
  const isRejected = entry.admin_approval_status === 'rejected';
  const isApproved = entry.admin_approval_status === 'approved';
  const docs = docScore(entry);

  return (
    <div className={`rounded-2xl border bg-white shadow-sm overflow-hidden transition-shadow hover:shadow-md ${
      isRejected ? 'border-red-200' : isApproved ? 'border-green-200' : 'border-gray-200'
    }`}>
      {/* Status stripe */}
      <div className={`h-1 w-full ${
        isRejected ? 'bg-red-400' : isApproved ? 'bg-green-400' : 'bg-amber-400'
      }`} />

      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            {/* Badges */}
            <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
              {disc && (
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border capitalize ${disc.bg} ${disc.color} ${disc.border}`}>
                  {disc.label}
                </span>
              )}
              <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border ${status.bg} ${status.color} ${status.border}`}>
                {status.icon}
                {status.shortLabel}
              </span>
            </div>

            {/* Competition name */}
            <h3 className="font-bold text-gray-900 text-sm leading-snug">
              {entry.competition_name || 'Compétition'}
            </h3>

            {/* Meta row */}
            <div className="flex items-center gap-3 mt-1.5 flex-wrap">
              {entry.competition_date && (
                <span className="flex items-center gap-1 text-xs text-gray-500">
                  <Calendar size={11} className="text-gray-400" />
                  {fmt(entry.competition_date)}
                </span>
              )}
              {entry.competition_location && (
                <span className="flex items-center gap-1 text-xs text-gray-500">
                  <MapPin size={11} className="text-gray-400" />
                  {entry.competition_location}
                </span>
              )}
              {(entry.category_name || entry.category) && (
                <span className="flex items-center gap-1 text-xs text-gray-500">
                  <Tag size={11} className="text-gray-400" />
                  {entry.category_name ?? entry.category}
                  {entry.weight_category && ` · ${entry.weight_category}`}
                </span>
              )}
            </div>
          </div>

          {/* Doc score pill */}
          <div className="flex-shrink-0 flex flex-col items-end gap-2">
            <div className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
              docs.approved === docs.total ? 'bg-green-50 text-green-700' :
              docs.approved === 0 ? 'bg-gray-100 text-gray-500' : 'bg-amber-50 text-amber-700'
            }`}>
              <FileText size={11} />
              {docs.approved}/{docs.total} docs
            </div>
            <button
              onClick={() => setExpanded(v => !v)}
              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors"
              aria-label={expanded ? 'Réduire' : 'Voir détails'}
            >
              {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          </div>
        </div>

        {/* Rejection alert */}
        {isRejected && (
          <div className="mt-3 rounded-xl bg-red-50 border border-red-200 p-3 flex items-start gap-2">
            <XCircle size={14} className="text-red-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-red-700 mb-0.5">Motif de rejet</p>
              <p className="text-xs text-red-600 leading-relaxed">
                {entry.rejection_reason || 'Aucun motif précisé par le staff.'}
              </p>
            </div>
          </div>
        )}

        {/* Resubmission deadline */}
        {isRejected && entry.resubmission_deadline && (
          <div className={`mt-2 rounded-xl border p-3 flex items-start gap-2 ${
            dl.passed ? 'bg-gray-50 border-gray-200' : dl.urgent ?'bg-orange-50 border-orange-200' : 'bg-blue-50 border-blue-200'
          }`}>
            <AlertTriangle size={13} className={`flex-shrink-0 mt-0.5 ${
              dl.passed ? 'text-gray-400' : dl.urgent ? 'text-orange-500' : 'text-blue-500'
            }`} />
            <div>
              <p className={`text-xs font-bold ${
                dl.passed ? 'text-gray-500' : dl.urgent ? 'text-orange-700' : 'text-blue-700'
              }`}>
                {dl.passed ? 'Délai expiré' :
                 dl.urgent ? `Urgent — ${dl.daysLeft}j restant${dl.daysLeft !== 1 ? 's' : ''}` :
                 `${dl.daysLeft} jour${dl.daysLeft !== 1 ? 's' : ''} pour resoumission`}
              </p>
              <p className={`text-xs mt-0.5 ${
                dl.passed ? 'text-gray-400' : dl.urgent ? 'text-orange-600' : 'text-blue-600'
              }`}>
                Limite : {fmt(entry.resubmission_deadline, true)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Expanded panel */}
      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50/60 px-4 py-4 space-y-5">

          {/* Timeline */}
          <div>
            <p className="text-xs font-bold text-gray-700 flex items-center gap-1.5 mb-3">
              <Activity size={12} className="text-primary-500" />
              Progression de la demande
            </p>
            <RegistrationTimeline
              status={entry.admin_approval_status}
              submittedAt={entry.submitted_at}
              reviewedAt={entry.reviewed_at}
            />
          </div>

          {/* Documents */}
          <div>
            <p className="text-xs font-bold text-gray-700 flex items-center gap-1.5 mb-2">
              <FileText size={12} className="text-primary-500" />
              Vérification des documents
            </p>
            <div className="space-y-1.5">
              <DocRow
                icon={<Shield size={12} />}
                label="Licence fédérale"
                status={entry.licence_status}
                url={entry.licence_url}
              />
              <DocRow
                icon={<Stethoscope size={12} />}
                label="Certificat médical"
                status={entry.medical_cert_status}
                url={entry.medical_cert_url}
              />
              <DocRow
                icon={<CreditCard size={12} />}
                label="Preuve de paiement"
                status={entry.payment_proof_status}
                url={entry.payment_proof_url}
              />
            </div>
          </div>

          {/* Staff notes */}
          {entry.admin_notes && (
            <div>
              <p className="text-xs font-bold text-gray-700 flex items-center gap-1.5 mb-2">
                <Info size={12} className="text-primary-500" />
                Note du staff
              </p>
              <div className="bg-white rounded-xl border border-gray-200 p-3">
                <p className="text-xs text-gray-600 leading-relaxed">{entry.admin_notes}</p>
              </div>
            </div>
          )}

          {/* Timestamps */}
          <div className="flex items-center gap-4 text-xs text-gray-400 pt-1 border-t border-gray-200">
            <span>Soumis le {fmt(entry.submitted_at, true)}</span>
            {entry.reviewed_at && (
              <span>· Révisé le {fmt(entry.reviewed_at, true)}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type FilterTab = 'all' | 'pending' | 'approved' | 'rejected';
type DisciplineFilter = 'all' | 'kyorugi' | 'poomsae' | 'casse';

export default function AthleteRegistrationTrackerPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach']);
  const supabase = createClient();

  const [entries, setEntries] = useState<RegistrationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<FilterTab>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<DisciplineFilter>('all');
  const [showFilters, setShowFilters] = useState(false);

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
        setEntries(data as RegistrationEntry[]);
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

  const filtered = entries.filter(e => {
    const statusOk = statusFilter === 'all' || e.admin_approval_status === statusFilter;
    const discOk = disciplineFilter === 'all' || (e.discipline ?? '').toLowerCase() === disciplineFilter;
    return statusOk && discOk;
  });

  const counts = {
    total: entries.length,
    pending: entries.filter(e => e.admin_approval_status === 'pending').length,
    approved: entries.filter(e => e.admin_approval_status === 'approved').length,
    rejected: entries.filter(e => e.admin_approval_status === 'rejected').length,
  };

  const urgentCount = entries.filter(e => {
    if (e.admin_approval_status !== 'rejected' || !e.resubmission_deadline) return false;
    const { urgent, passed } = deadlineInfo(e.resubmission_deadline);
    return urgent && !passed;
  }).length;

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
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl bg-primary-600 flex items-center justify-center shadow-sm">
                <Layers size={17} className="text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900 leading-tight">Suivi Inscriptions</h1>
                <p className="text-xs text-gray-400 font-medium">Compétitions · Timeline · Documents</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowFilters(v => !v)}
              className={`flex items-center gap-1.5 text-xs font-medium border rounded-xl px-3 py-2 transition-colors ${
                showFilters || disciplineFilter !== 'all' ?'bg-primary-50 border-primary-200 text-primary-700' :'bg-white border-gray-200 text-gray-500 hover:text-gray-700'
              }`}
            >
              <Filter size={13} />
              Filtres
              {disciplineFilter !== 'all' && (
                <span className="w-1.5 h-1.5 rounded-full bg-primary-500" />
              )}
            </button>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 bg-white border border-gray-200 rounded-xl px-3 py-2 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* Urgent banner */}
        {urgentCount > 0 && (
          <div className="rounded-2xl bg-orange-50 border border-orange-200 p-4 flex items-start gap-3">
            <AlertTriangle size={17} className="text-orange-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-bold text-orange-800">
                {urgentCount === 1 ? '1 délai urgent' : `${urgentCount} délais urgents`}
              </p>
              <p className="text-xs text-orange-600 mt-0.5">
                Des candidatures rejetées ont un délai de resoumission qui expire bientôt.
              </p>
            </div>
            <Link
              href="/athlete-competition-search-register"
              className="flex-shrink-0 flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-900 transition-colors"
            >
              S'inscrire <ArrowRight size={12} />
            </Link>
          </div>
        )}

        {/* KPI row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KpiCard
            label="Total"
            value={counts.total}
            icon={<Layers size={18} className="text-gray-500" />}
            accent="border-gray-200 text-gray-700"
          />
          <KpiCard
            label="En attente"
            value={counts.pending}
            icon={<Clock size={18} className="text-amber-500" />}
            accent="border-amber-200 text-amber-700"
          />
          <KpiCard
            label="Approuvées"
            value={counts.approved}
            icon={<CheckCircle2 size={18} className="text-green-500" />}
            accent="border-green-200 text-green-700"
          />
          <KpiCard
            label="Rejetées"
            value={counts.rejected}
            icon={<XCircle size={18} className="text-red-500" />}
            accent="border-red-200 text-red-700"
          />
        </div>

        {/* Discipline filter (collapsible) */}
        {showFilters && (
          <div className="bg-white border border-gray-200 rounded-2xl p-3">
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2 px-1">Discipline</p>
            <div className="flex gap-1.5 flex-wrap">
              {(['all', 'kyorugi', 'poomsae', 'casse'] as DisciplineFilter[]).map(d => {
                const meta = d !== 'all' ? DISCIPLINE_META[d] : null;
                const active = disciplineFilter === d;
                return (
                  <button
                    key={d}
                    onClick={() => setDisciplineFilter(d)}
                    className={`text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
                      active
                        ? meta
                          ? `${meta.bg} ${meta.color} ${meta.border}`
                          : 'bg-primary-600 text-white border-primary-600' :'bg-gray-50 text-gray-500 border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    {d === 'all' ? 'Toutes disciplines' : meta?.label ?? d}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Status tabs */}
        <div className="flex gap-1 bg-white border border-gray-200 rounded-2xl p-1">
          {(['all', 'pending', 'approved', 'rejected'] as FilterTab[]).map(f => {
            const labels: Record<FilterTab, string> = {
              all: 'Toutes', pending: 'En attente', approved: 'Approuvées', rejected: 'Rejetées',
            };
            const active = statusFilter === f;
            return (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`flex-1 text-xs font-semibold py-2 px-1.5 rounded-xl transition-all ${
                  active
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
              >
                {labels[f]}
                {f !== 'all' && counts[f] > 0 && (
                  <span className={`ml-1 ${active ? 'opacity-75' : 'text-gray-400'}`}>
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
            <p className="text-sm text-gray-400">Chargement de vos inscriptions…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-4 bg-white rounded-2xl border border-gray-200">
            <div className="w-14 h-14 rounded-2xl bg-gray-100 flex items-center justify-center">
              <Trophy size={24} className="text-gray-300" />
            </div>
            <div className="text-center">
              <p className="text-sm font-bold text-gray-700">
                {statusFilter === 'all' && disciplineFilter === 'all' ?'Aucune inscription trouvée' :'Aucun résultat pour ces filtres'}
              </p>
              <p className="text-xs text-gray-400 mt-1 max-w-xs">
                {statusFilter === 'all' && disciplineFilter === 'all' ?'Vos inscriptions aux compétitions apparaîtront ici dès que vous en soumettrez une.' :'Modifiez les filtres pour voir d\'autres inscriptions.'}
              </p>
            </div>
            {statusFilter === 'all' && disciplineFilter === 'all' && (
              <Link
                href="/athlete-competition-search-register"
                className="flex items-center gap-1.5 text-xs font-semibold text-primary-600 hover:text-primary-700 bg-primary-50 border border-primary-200 rounded-xl px-4 py-2 transition-colors"
              >
                Rechercher une compétition <ArrowRight size={12} />
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(entry => (
              <RegistrationCard key={entry.id} entry={entry} />
            ))}
          </div>
        )}

        {/* Footer note */}
        {!loading && entries.length > 0 && (
          <div className="flex items-start gap-2 text-xs text-gray-400 bg-white border border-gray-100 rounded-2xl p-3">
            <Info size={13} className="flex-shrink-0 mt-0.5 text-gray-300" />
            <p>
              Les statuts sont mis à jour par le staff fédéral ou de ligue.
              En cas de rejet, consultez le motif et resoumettez votre dossier avant la date limite.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
