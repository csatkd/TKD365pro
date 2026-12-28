'use client';
import SecureDocumentLink from '@/components/SecureDocumentLink';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import {
  Users, Trophy, Clock, CheckCircle2, XCircle, AlertTriangle,
  RefreshCw, Search, Filter, ChevronDown, ChevronUp, Calendar,
  FileText, ExternalLink, Info, BarChart2, Loader2, User, Shield,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AthleteRegistration {
  id: string;
  athlete_id: string;
  athlete_name: string;
  athlete_belt: string | null;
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
  licence_url: string | null;
  licence_status: string | null;
  medical_cert_url: string | null;
  medical_cert_status: string | null;
  payment_proof_url: string | null;
  payment_proof_status: string | null;
}

interface DashboardStats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  urgentDeadlines: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, {
  label: string; color: string; bg: string; border: string; icon: React.ReactNode;
}> = {
  pending:  { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Clock size={12} /> },
  approved: { label: 'Approuvée',   color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200',  icon: <CheckCircle2 size={12} /> },
  rejected: { label: 'Rejetée',     color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <XCircle size={12} /> },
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

function formatDate(d: string | null | undefined, withTime = false): string {
  if (!d) return '—';
  try {
    const opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' };
    if (withTime) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return new Date(d).toLocaleDateString('fr-FR', opts);
  } catch { return d; }
}

function getDeadlineInfo(deadline: string | null): { urgent: boolean; passed: boolean; daysLeft: number } {
  if (!deadline) return { urgent: false, passed: false, daysLeft: 999 };
  const diff = Math.ceil((new Date(deadline).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  return { urgent: diff <= 3 && diff >= 0, passed: diff < 0, daysLeft: diff };
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ label, value, icon, colorClass }: {
  label: string; value: number; icon: React.ReactNode; colorClass: string;
}) {
  return (
    <div className={`rounded-xl border p-4 flex items-center gap-3 ${colorClass}`}>
      <div className="flex-shrink-0">{icon}</div>
      <div>
        <p className="text-2xl font-bold leading-none">{value}</p>
        <p className="text-xs mt-0.5 opacity-75">{label}</p>
      </div>
    </div>
  );
}

// ─── Doc Badge ────────────────────────────────────────────────────────────────

function DocBadge({ label, status, url }: { label: string; status: string | null; url: string | null }) {
  const cfg = DOC_STATUS[status ?? 'pending'] ?? DOC_STATUS.pending;
  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${cfg.dot}`} />
      <span className="text-gray-500">{label}:</span>
      <span className={`font-medium ${cfg.text}`}>{cfg.label}</span>
      {url && (
        <SecureDocumentLink reference={url} className="text-primary-600 hover:text-primary-700 ml-0.5">
          <ExternalLink size={10} />
        </SecureDocumentLink>
      )}
    </div>
  );
}

// ─── Registration Row ─────────────────────────────────────────────────────────

function RegistrationRow({ entry }: { entry: AthleteRegistration }) {
  const [expanded, setExpanded] = useState(false);
  const status = STATUS_CONFIG[entry.admin_approval_status] ?? STATUS_CONFIG.pending;
  const deadline = getDeadlineInfo(entry.resubmission_deadline);
  const isRejected = entry.admin_approval_status === 'rejected';
  const disciplineKey = (entry.discipline ?? '').toLowerCase();
  const disciplineColor = DISCIPLINE_COLORS[disciplineKey] ?? 'bg-gray-50 text-gray-700 border-gray-200';

  return (
    <div className={`bg-white rounded-xl border shadow-sm overflow-hidden transition-all ${isRejected ? 'border-red-200' : 'border-gray-200'}`}>
      {/* Main row */}
      <div className="p-4">
        <div className="flex items-start gap-3">
          {/* Athlete avatar */}
          <div className="flex-shrink-0 w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center">
            <User size={16} className="text-primary-600" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                {/* Athlete name + belt */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-gray-900 text-sm">{entry.athlete_name || 'Athlète inconnu'}</span>
                  {entry.athlete_belt && (
                    <span className="text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">{entry.athlete_belt}</span>
                  )}
                </div>
                {/* Competition info */}
                <div className="flex items-center gap-2 flex-wrap mt-1">
                  {entry.discipline && (
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full border capitalize ${disciplineColor}`}>
                      {entry.discipline}
                    </span>
                  )}
                  <span className="text-xs text-gray-700 font-medium truncate max-w-[200px]">
                    {entry.competition_name || 'Compétition sans nom'}
                  </span>
                </div>
                {/* Meta */}
                <div className="flex items-center gap-3 mt-1 text-xs text-gray-400 flex-wrap">
                  {entry.competition_date && (
                    <span className="flex items-center gap-1">
                      <Calendar size={10} />
                      {formatDate(entry.competition_date)}
                    </span>
                  )}
                  {(entry.category_name || entry.category) && (
                    <span className="flex items-center gap-1">
                      <Trophy size={10} />
                      {entry.category_name ?? entry.category}
                    </span>
                  )}
                  {entry.weight_category && <span>· {entry.weight_category}</span>}
                </div>
              </div>

              {/* Status + expand */}
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border ${status.bg} ${status.color} ${status.border}`}>
                  {status.icon}
                  {status.label}
                </span>
                <button
                  onClick={() => setExpanded(v => !v)}
                  className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors"
                  aria-label={expanded ? 'Réduire' : 'Voir détails'}
                >
                  {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
              </div>
            </div>

            {/* Rejection alert (always visible) */}
            {isRejected && (
              <div className="mt-3 rounded-lg bg-red-50 border border-red-200 p-2.5 flex items-start gap-2">
                <XCircle size={13} className="text-red-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-red-700">Motif de rejet</p>
                  <p className="text-xs text-red-600 mt-0.5 leading-relaxed">
                    {entry.rejection_reason || 'Aucun motif précisé.'}
                  </p>
                </div>
              </div>
            )}

            {/* Resubmission deadline */}
            {isRejected && entry.resubmission_deadline && (
              <div className={`mt-2 rounded-lg border p-2.5 flex items-start gap-2 ${
                deadline.passed ? 'bg-gray-50 border-gray-200' : deadline.urgent ?'bg-orange-50 border-orange-200' :'bg-blue-50 border-blue-200'
              }`}>
                <AlertTriangle size={13} className={`flex-shrink-0 mt-0.5 ${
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
        </div>
      </div>

      {/* Expanded details */}
      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50 px-4 py-3 space-y-3">
          {/* Documents */}
          <div>
            <p className="text-xs font-semibold text-gray-600 flex items-center gap-1.5 mb-2">
              <FileText size={11} className="text-primary-500" />
              Documents soumis
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <DocBadge label="Licence" status={entry.licence_status} url={entry.licence_url} />
              <DocBadge label="Cert. médical" status={entry.medical_cert_status} url={entry.medical_cert_url} />
              <DocBadge label="Paiement" status={entry.payment_proof_status} url={entry.payment_proof_url} />
            </div>
          </div>

          {/* Staff notes */}
          {entry.admin_notes && (
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-1.5">Retour du staff</p>
              <div className="bg-white rounded-lg border border-gray-200 p-2.5">
                <p className="text-xs text-gray-600 leading-relaxed">{entry.admin_notes}</p>
              </div>
            </div>
          )}

          {/* Timestamps */}
          <div className="flex items-center gap-4 text-xs text-gray-400 pt-1 border-t border-gray-200">
            <span>Soumis le {formatDate(entry.submitted_at, true)}</span>
            {entry.reviewed_at && (
              <span>Révisé le {formatDate(entry.reviewed_at, true)}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CoachClubRegistrationsPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();

  const [entries, setEntries] = useState<AthleteRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [stats, setStats] = useState<DashboardStats>({ total: 0, pending: 0, approved: 0, rejected: 0, urgentDeadlines: 0 });

  const fetchRegistrations = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Get athletes on this coach's roster
      const { data: rosterData } = await supabase
        .from('coach_athlete_roster')
        .select('athlete_id')
        .eq('coach_id', user.id)
        .eq('is_active', true);

      const athleteIds = (rosterData ?? []).map((r: { athlete_id: string }) => r.athlete_id);

      let query = supabase
        .from('athlete_competition_entries')
        .select(`
          id, athlete_id, competition_id, competition_name, competition_date,
          discipline, category, category_name, weight_category, belt_category,
          entry_status, admin_approval_status, admin_notes, rejection_reason,
          resubmission_deadline, reviewed_at, submitted_at, created_at,
          licence_url, licence_status, medical_cert_url, medical_cert_status,
          payment_proof_url, payment_proof_status,
          athletes!athlete_competition_entries_athlete_id_fkey(
            full_name:name, belt_id,
            belt_config(name:label))`)
        .order('submitted_at', { ascending: false });

      // If coach has roster athletes, filter by them; otherwise show entries submitted by this coach
      if (athleteIds.length > 0) {
        query = query.in('athlete_id', athleteIds);
      } else {
        // Fallback: show entries submitted by this user (as coach)
        query = query.eq('submitted_by_user_id', user.id);
      }

      const { data, error } = await query;
      if (error) throw error;

      const mapped: AthleteRegistration[] = (data ?? []).map((row: Record<string, unknown>) => {
        const athleteRaw = row.athletes as Record<string, unknown> | null;
        const beltRaw = athleteRaw?.belt_config as Record<string, unknown> | null;
        return {
          id: row.id as string,
          athlete_id: row.athlete_id as string,
          athlete_name: (athleteRaw?.full_name as string) ?? 'Athlète',
          athlete_belt: (beltRaw?.name as string) ?? null,
          competition_name: (row.competition_name as string) ?? '',
          competition_date: row.competition_date as string | null,
          discipline: row.discipline as string | null,
          category: row.category as string | null,
          category_name: row.category_name as string | null,
          weight_category: row.weight_category as string | null,
          belt_category: row.belt_category as string | null,
          entry_status: (row.entry_status as string) ?? 'pending',
          admin_approval_status: (row.admin_approval_status as string) ?? 'pending',
          admin_notes: row.admin_notes as string | null,
          rejection_reason: row.rejection_reason as string | null,
          resubmission_deadline: row.resubmission_deadline as string | null,
          reviewed_at: row.reviewed_at as string | null,
          submitted_at: (row.submitted_at as string) ?? (row.created_at as string),
          created_at: (row.created_at as string) ?? '',
          licence_url: row.licence_url as string | null,
          licence_status: row.licence_status as string | null,
          medical_cert_url: row.medical_cert_url as string | null,
          medical_cert_status: row.medical_cert_status as string | null,
          payment_proof_url: row.payment_proof_url as string | null,
          payment_proof_status: row.payment_proof_status as string | null,
        };
      });

      setEntries(mapped);

      // Compute stats
      const urgentDeadlines = mapped.filter(e => {
        if (e.admin_approval_status !== 'rejected' || !e.resubmission_deadline) return false;
        const info = getDeadlineInfo(e.resubmission_deadline);
        return info.urgent && !info.passed;
      }).length;

      setStats({
        total: mapped.length,
        pending: mapped.filter(e => e.admin_approval_status === 'pending').length,
        approved: mapped.filter(e => e.admin_approval_status === 'approved').length,
        rejected: mapped.filter(e => e.admin_approval_status === 'rejected').length,
        urgentDeadlines,
      });
    } catch (err) {
      console.error('Error fetching registrations:', err);
    } finally {
      setLoading(false);
    }
  }, [user, supabase]);

  useEffect(() => {
    if (isAuthorized) fetchRegistrations();
  }, [isAuthorized, fetchRegistrations]);

  // Filter entries
  const filtered = entries.filter(e => {
    const matchSearch = !searchQuery ||
      e.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.competition_name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || e.admin_approval_status === statusFilter;
    const matchDiscipline = disciplineFilter === 'all'|| (e.discipline ??'').toLowerCase() === disciplineFilter;
    return matchSearch && matchStatus && matchDiscipline;
  });

  // Loading / auth guard
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 size={32} className="animate-spin text-primary-500" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <TopBar />

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 py-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Shield size={20} className="text-primary-600" />
              <h1 className="text-xl font-bold text-gray-900">Inscriptions Compétition — Club</h1>
            </div>
            <p className="text-sm text-gray-500">
              Suivez les inscriptions aux compétitions de vos athlètes, leurs statuts et les délais de resoumission.
            </p>
          </div>
          <button
            onClick={fetchRegistrations}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard
            label="Total inscriptions"
            value={stats.total}
            icon={<BarChart2 size={20} className="text-gray-500" />}
            colorClass="bg-white border-gray-200 text-gray-700"
          />
          <StatCard
            label="En attente"
            value={stats.pending}
            icon={<Clock size={20} className="text-amber-500" />}
            colorClass="bg-amber-50 border-amber-200 text-amber-800"
          />
          <StatCard
            label="Approuvées"
            value={stats.approved}
            icon={<CheckCircle2 size={20} className="text-green-500" />}
            colorClass="bg-green-50 border-green-200 text-green-800"
          />
          <StatCard
            label="Rejetées"
            value={stats.rejected}
            icon={<XCircle size={20} className="text-red-500" />}
            colorClass="bg-red-50 border-red-200 text-red-800"
          />
        </div>

        {/* Urgent deadline alert */}
        {stats.urgentDeadlines > 0 && (
          <div className="rounded-xl bg-orange-50 border border-orange-200 p-4 flex items-start gap-3">
            <AlertTriangle size={18} className="text-orange-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-orange-800">
                {stats.urgentDeadlines} délai{stats.urgentDeadlines > 1 ? 's' : ''} de resoumission urgent{stats.urgentDeadlines > 1 ? 's' : ''}
              </p>
              <p className="text-xs text-orange-600 mt-0.5">
                Certains athlètes ont moins de 3 jours pour resoummettre leurs dossiers rejetés.
              </p>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher un athlète ou une compétition…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
            />
          </div>

          {/* Status filter */}
          <div className="relative">
            <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
              className="pl-8 pr-8 py-2.5 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none cursor-pointer"
            >
              <option value="all">Tous les statuts</option>
              <option value="pending">En attente</option>
              <option value="approved">Approuvées</option>
              <option value="rejected">Rejetées</option>
            </select>
          </div>

          {/* Discipline filter */}
          <div className="relative">
            <Trophy size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <select
              value={disciplineFilter}
              onChange={e => setDisciplineFilter(e.target.value)}
              className="pl-8 pr-8 py-2.5 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none cursor-pointer"
            >
              <option value="all">Toutes disciplines</option>
              <option value="kyorugi">Kyorugi</option>
              <option value="poomsae">Poomsae</option>
              <option value="casse">Casse</option>
            </select>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="text-center">
              <Loader2 size={28} className="animate-spin text-primary-500 mx-auto mb-3" />
              <p className="text-sm text-gray-500">Chargement des inscriptions…</p>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-4">
              <Users size={24} className="text-gray-400" />
            </div>
            <h3 className="text-base font-semibold text-gray-700 mb-1">
              {entries.length === 0 ? 'Aucune inscription trouvée' : 'Aucun résultat'}
            </h3>
            <p className="text-sm text-gray-400 max-w-xs">
              {entries.length === 0
                ? 'Vos athlètes n\'ont pas encore soumis d\'inscriptions aux compétitions.' :'Modifiez vos filtres pour voir plus de résultats.'}
            </p>
            {entries.length === 0 && (
              <div className="mt-4 rounded-lg bg-blue-50 border border-blue-200 p-3 flex items-start gap-2 max-w-sm text-left">
                <Info size={14} className="text-blue-500 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-blue-700">
                  Les inscriptions apparaissent ici lorsque vos athlètes (roster actif) soumettent des dossiers de compétition.
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-gray-400 font-medium">
              {filtered.length} inscription{filtered.length > 1 ? 's' : ''} affichée{filtered.length > 1 ? 's' : ''}
              {filtered.length !== entries.length && ` sur ${entries.length}`}
            </p>
            {filtered.map(entry => (
              <RegistrationRow key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
