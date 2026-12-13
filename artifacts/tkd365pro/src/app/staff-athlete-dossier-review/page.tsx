'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Shield, Search, RefreshCw, CheckCircle2, XCircle, Clock, Filter, ChevronDown, ChevronUp, User, Scale, Trophy, FileText, AlertCircle, CheckCheck, Eye, Building2, Tag } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type DisciplineType = 'kyorugi' | 'poomsae';

interface Competition {
  id: string;
  name: string;
  date_start?: string;
}

interface AthleteRegistration {
  id: string;
  discipline: DisciplineType;
  competition_id: string;
  competition_name?: string;
  club_name: string;
  athlete_name: string;
  athlete_license: string;
  athlete_dob?: string;
  athlete_gender?: string;
  belt_grade?: string;
  age_category?: string;
  weight_category?: string;
  poomsae_pattern?: string;
  id_photo_url?: string;
  coach1_name?: string;
  coach1_license?: string;
  registration_status: RegStatus;
  payment_status?: string;
  notes?: string;
  rejection_reason?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
  registrant_type?: string;
}

const STATUS_CONFIG: Record<RegStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  pending:    { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200',  icon: <Clock size={13} /> },
  approved:   { label: 'Approuvé',    color: 'text-green-700',  bg: 'bg-green-50 border-green-200',  icon: <CheckCircle2 size={13} /> },
  rejected:   { label: 'Rejeté',      color: 'text-red-700',    bg: 'bg-red-50 border-red-200',      icon: <XCircle size={13} /> },
  waitlisted: { label: 'Liste att.', color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200',    icon: <Clock size={13} /> },
};

const GENDER_LABEL: Record<string, string> = { H: 'Homme', F: 'Femme', M: 'Homme', m: 'Homme', f: 'Femme' };

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffAthleteDossierReviewPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'staff']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  // ── State ──────────────────────────────────────────────────────────────────
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<string>('all');
  const [discipline, setDiscipline] = useState<DisciplineType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<RegStatus | 'all'>('pending');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [registrations, setRegistrations] = useState<AthleteRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [stats, setStats] = useState({ total: 0, pending: 0, approved: 0, rejected: 0, waitlisted: 0 });

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    async function fetchCompetitions() {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start')
        .order('date_start', { ascending: false })
        .limit(30);
      setCompetitions(data ?? []);
    }
    fetchCompetitions();
  }, []);

  // ── Fetch registrations ────────────────────────────────────────────────────
  const fetchRegistrations = useCallback(async () => {
    setLoading(true);
    try {
      const results: AthleteRegistration[] = [];

      // Kyorugi
      if (discipline === 'all' || discipline === 'kyorugi') {
        let q = supabase
          .from('kyorugi_registrations')
          .select('id, competition_id, club_name, athlete_name, athlete_license, athlete_dob, athlete_gender, belt_grade, age_category, weight_category, id_photo_url, coach1_name, coach1_license, registration_status, payment_status, notes, rejection_reason, reviewed_by, reviewed_at, created_at, registrant_type')
          .order('created_at', { ascending: false });
        if (selectedCompetition !== 'all') q = q.eq('competition_id', selectedCompetition);
        if (statusFilter !== 'all') q = q.eq('registration_status', statusFilter);
        const { data: kd } = await q;
        (kd ?? []).forEach((r) => results.push({ ...r, discipline: 'kyorugi' }));
      }

      // Poomsae
      if (discipline === 'all' || discipline === 'poomsae') {
        let q = supabase
          .from('poomsae_registrations')
          .select('id, competition_id, club_name, athlete_name, athlete_license, athlete_dob, athlete_gender, belt_grade, age_category, poomsae_pattern, id_photo_url, coach1_name, coach1_license, registration_status, payment_status, notes, rejection_reason, reviewed_by, reviewed_at, created_at, registrant_type')
          .order('created_at', { ascending: false });
        if (selectedCompetition !== 'all') q = q.eq('competition_id', selectedCompetition);
        if (statusFilter !== 'all') q = q.eq('registration_status', statusFilter);
        const { data: pd } = await q;
        (pd ?? []).forEach((r) => results.push({ ...r, discipline: 'poomsae' }));
      }

      // Enrich with competition names
      const compMap: Record<string, string> = {};
      competitions.forEach((c) => { compMap[c.id] = c.name; });
      const enriched = results.map((r) => ({
        ...r,
        competition_name: compMap[r.competition_id] ?? '—',
      }));

      setRegistrations(enriched);
      setStats({
        total: enriched.length,
        pending: enriched.filter((r) => r.registration_status === 'pending').length,
        approved: enriched.filter((r) => r.registration_status === 'approved').length,
        rejected: enriched.filter((r) => r.registration_status === 'rejected').length,
        waitlisted: enriched.filter((r) => r.registration_status === 'waitlisted').length,
      });
    } catch {
      addToast({ type: 'error', message: 'Erreur lors du chargement des dossiers.' });
    } finally {
      setLoading(false);
    }
  }, [selectedCompetition, discipline, statusFilter, competitions]);

  useEffect(() => { fetchRegistrations(); }, [fetchRegistrations]);

  // ── Unique categories ──────────────────────────────────────────────────────
  const categories = Array.from(new Set(
    registrations.map((r) => r.age_category).filter(Boolean)
  )).sort() as string[];

  // ── Filter ─────────────────────────────────────────────────────────────────
  const filtered = registrations.filter((r) => {
    let q = searchQuery.toLowerCase();
    const matchSearch = !q ||
      r.athlete_name?.toLowerCase().includes(q) ||
      r.athlete_license?.toLowerCase().includes(q) ||
      r.club_name?.toLowerCase().includes(q);
    const matchCat = categoryFilter === 'all' || r.age_category === categoryFilter;
    return matchSearch && matchCat;
  });

  // ── Review action ──────────────────────────────────────────────────────────
  async function handleReview(reg: AthleteRegistration, action: 'approved' | 'rejected' | 'waitlisted') {
    if (action === 'rejected' && !rejectionReasons[reg.id]?.trim()) {
      addToast({ type: 'error', message: 'Veuillez saisir un motif de rejet.' });
      return;
    }
    setSubmitting(reg.id);
    try {
      const table = reg.discipline === 'kyorugi' ? 'kyorugi_registrations' : 'poomsae_registrations';
      const patch: Record<string, unknown> = {
        registration_status: action,
        reviewed_by: user?.id,
        reviewed_at: new Date().toISOString(),
      };
      if (action === 'rejected') patch.rejection_reason = rejectionReasons[reg.id];

      const { error } = await supabase.from(table).update(patch).eq('id', reg.id);
      if (error) throw error;

      addToast({ type: 'success', message: `Dossier ${action === 'approved' ? 'approuvé' : action === 'rejected' ? 'rejeté' : 'mis en liste d\'attente'}.` });
      setExpandedId(null);
      fetchRegistrations();
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour du dossier.' });
    } finally {
      setSubmitting(null);
    }
  }

  // ── Bulk approve all pending ───────────────────────────────────────────────
  async function handleBulkApprove() {
    const pendingFiltered = filtered.filter((r) => r.registration_status === 'pending');
    if (pendingFiltered.length === 0) return;
    setSubmitting('bulk');
    try {
      const kyorugiIds = pendingFiltered.filter((r) => r.discipline === 'kyorugi').map((r) => r.id);
      const poomsaeIds = pendingFiltered.filter((r) => r.discipline === 'poomsae').map((r) => r.id);
      const patch = { registration_status: 'approved', reviewed_by: user?.id, reviewed_at: new Date().toISOString() };

      if (kyorugiIds.length > 0) {
        await supabase.from('kyorugi_registrations').update(patch).in('id', kyorugiIds);
      }
      if (poomsaeIds.length > 0) {
        await supabase.from('poomsae_registrations').update(patch).in('id', poomsaeIds);
      }
      addToast({ type: 'success', message: `${pendingFiltered.length} dossier(s) approuvé(s).` });
      fetchRegistrations();
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de l\'approbation en masse.' });
    } finally {
      setSubmitting(null);
    }
  }

  // ─── Guard ─────────────────────────────────────────────────────────────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-red-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-red-600 rounded-xl flex items-center justify-center shadow">
              <Shield size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Revue des Dossiers Athlètes</h1>
              <p className="text-sm text-gray-500 mt-0.5">Examiner, approuver ou rejeter les inscriptions par catégorie</p>
            </div>
          </div>
          <button
            onClick={fetchRegistrations}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors shadow-sm"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          {[
            { label: 'Total', value: stats.total, color: 'text-gray-700', bg: 'bg-white' },
            { label: 'En attente', value: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Approuvés', value: stats.approved, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'Rejetés', value: stats.rejected, color: 'text-red-700', bg: 'bg-red-50' },
            { label: 'Liste att.', value: stats.waitlisted, color: 'text-blue-700', bg: 'bg-blue-50' },
          ].map((s) => (
            <div key={s.label} className={`${s.bg} rounded-xl border border-gray-100 p-4 shadow-sm`}>
              <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
              <div className="text-xs text-gray-500 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 mb-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Competition */}
            <div className="relative">
              <Trophy size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <select
                value={selectedCompetition}
                onChange={(e) => setSelectedCompetition(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-red-500 appearance-none"
              >
                <option value="all">Toutes compétitions</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {/* Discipline */}
            <div className="relative">
              <Tag size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <select
                value={discipline}
                onChange={(e) => setDiscipline(e.target.value as DisciplineType | 'all')}
                className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-red-500 appearance-none"
              >
                <option value="all">Toutes disciplines</option>
                <option value="kyorugi">Kyorugi</option>
                <option value="poomsae">Poomsae</option>
              </select>
            </div>

            {/* Category */}
            <div className="relative">
              <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-red-500 appearance-none"
              >
                <option value="all">Toutes catégories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Status */}
            <div className="relative">
              <Shield size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as RegStatus | 'all')}
                className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-red-500 appearance-none"
              >
                <option value="all">Tous statuts</option>
                <option value="pending">En attente</option>
                <option value="approved">Approuvés</option>
                <option value="rejected">Rejetés</option>
                <option value="waitlisted">Liste d&apos;attente</option>
              </select>
            </div>

            {/* Search */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Athlète, licence, club…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          </div>

          {/* Bulk action */}
          {statusFilter === 'pending' && filtered.filter((r) => r.registration_status === 'pending').length > 0 && (
            <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between">
              <span className="text-sm text-gray-500">
                {filtered.filter((r) => r.registration_status === 'pending').length} dossier(s) en attente dans la vue actuelle
              </span>
              <button
                onClick={handleBulkApprove}
                disabled={submitting === 'bulk'}
                className="flex items-center gap-2 px-4 py-1.5 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors"
              >
                <CheckCheck size={14} />
                {submitting === 'bulk' ? 'Approbation…' : 'Tout approuver'}
              </button>
            </div>
          )}
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-4 border-red-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-12 text-center">
            <FileText size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">Aucun dossier trouvé</p>
            <p className="text-sm text-gray-400 mt-1">Modifiez les filtres pour afficher d&apos;autres dossiers.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((reg) => {
              const sc = STATUS_CONFIG[reg.registration_status];
              const isExpanded = expandedId === reg.id;
              const isPending = reg.registration_status === 'pending';

              return (
                <div key={`${reg.discipline}-${reg.id}`} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                  {/* Row header */}
                  <div
                    className="flex items-center gap-3 p-4 cursor-pointer hover:bg-gray-50 transition-colors"
                    onClick={() => setExpandedId(isExpanded ? null : reg.id)}
                  >
                    {/* Status badge */}
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${sc.bg} ${sc.color} shrink-0`}>
                      {sc.icon}
                      {sc.label}
                    </span>

                    {/* Discipline badge */}
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold shrink-0 ${reg.discipline === 'kyorugi' ? 'bg-red-100 text-red-700' : 'bg-purple-100 text-purple-700'}`}>
                      {reg.discipline === 'kyorugi' ? 'Kyorugi' : 'Poomsae'}
                    </span>

                    {/* Athlete info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-gray-900 text-sm truncate">{reg.athlete_name || '—'}</span>
                        {reg.athlete_license && (
                          <span className="text-xs text-gray-400 font-mono">{reg.athlete_license}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                        <span className="text-xs text-gray-500 flex items-center gap-1">
                          <Building2 size={11} />
                          {reg.club_name || '—'}
                        </span>
                        {reg.age_category && (
                          <span className="text-xs text-gray-500">{reg.age_category}</span>
                        )}
                        {reg.weight_category && (
                          <span className="text-xs text-gray-500 flex items-center gap-1">
                            <Scale size={11} />
                            {reg.weight_category}
                          </span>
                        )}
                        {reg.competition_name && (
                          <span className="text-xs text-gray-400 flex items-center gap-1">
                            <Trophy size={11} />
                            {reg.competition_name}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Quick actions for pending */}
                    {isPending && (
                      <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleReview(reg, 'approved')}
                          disabled={submitting === reg.id}
                          className="flex items-center gap-1 px-3 py-1.5 bg-green-600 text-white text-xs rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors"
                        >
                          <CheckCircle2 size={13} />
                          Approuver
                        </button>
                        <button
                          onClick={() => setExpandedId(isExpanded ? null : reg.id)}
                          className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-700 border border-red-200 text-xs rounded-lg hover:bg-red-100 transition-colors"
                        >
                          <XCircle size={13} />
                          Rejeter
                        </button>
                      </div>
                    )}

                    {/* Expand toggle */}
                    <div className="shrink-0 text-gray-400">
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </div>

                  {/* Expanded detail */}
                  {isExpanded && (
                    <div className="border-t border-gray-100 bg-gray-50 p-5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Left: Athlete details */}
                        <div>
                          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                            <User size={13} />
                            Informations Athlète
                          </h3>
                          <div className="space-y-2">
                            <DetailRow label="Nom complet" value={reg.athlete_name} />
                            <DetailRow label="Licence" value={reg.athlete_license} mono />
                            <DetailRow label="Date de naissance" value={reg.athlete_dob} />
                            <DetailRow label="Genre" value={reg.athlete_gender ? (GENDER_LABEL[reg.athlete_gender] ?? reg.athlete_gender) : undefined} />
                            <DetailRow label="Ceinture" value={reg.belt_grade} />
                            <DetailRow label="Catégorie d'âge" value={reg.age_category} />
                            {reg.discipline === 'kyorugi' && (
                              <DetailRow label="Catégorie de poids" value={reg.weight_category} />
                            )}
                            {reg.discipline === 'poomsae' && (
                              <DetailRow label="Poomsae" value={reg.poomsae_pattern} />
                            )}
                            <DetailRow label="Club" value={reg.club_name} />
                            <DetailRow label="Coach 1" value={reg.coach1_name ? `${reg.coach1_name}${reg.coach1_license ? ` (${reg.coach1_license})` : ''}` : undefined} />
                          </div>
                        </div>

                        {/* Right: Dossier & review */}
                        <div>
                          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                            <FileText size={13} />
                            Dossier & Décision
                          </h3>

                          {/* Photo */}
                          {reg.id_photo_url && (
                            <div className="mb-3">
                              <a href={reg.id_photo_url} target="_blank" rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline">
                                <Eye size={13} />
                                Voir la photo d&apos;identité
                              </a>
                            </div>
                          )}

                          <div className="space-y-2 mb-4">
                            <DetailRow label="Compétition" value={reg.competition_name} />
                            <DetailRow label="Paiement" value={reg.payment_status} />
                            <DetailRow label="Notes" value={reg.notes} />
                            {reg.reviewed_at && (
                              <DetailRow label="Examiné le" value={new Date(reg.reviewed_at).toLocaleDateString('fr-FR')} />
                            )}
                            {reg.rejection_reason && (
                              <div className="flex gap-2 p-2 bg-red-50 border border-red-200 rounded-lg">
                                <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
                                <div>
                                  <div className="text-xs font-medium text-red-700">Motif de rejet</div>
                                  <div className="text-xs text-red-600 mt-0.5">{reg.rejection_reason}</div>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Review actions */}
                          {isPending && (
                            <div className="space-y-3">
                              <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">
                                  Motif de rejet <span className="text-gray-400">(requis si rejet)</span>
                                </label>
                                <textarea
                                  rows={2}
                                  value={rejectionReasons[reg.id] ?? ''}
                                  onChange={(e) => setRejectionReasons((prev) => ({ ...prev, [reg.id]: e.target.value }))}
                                  placeholder="Ex : Licence expirée, poids non conforme…"
                                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
                                />
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => handleReview(reg, 'approved')}
                                  disabled={submitting === reg.id}
                                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors font-medium"
                                >
                                  <CheckCircle2 size={15} />
                                  {submitting === reg.id ? 'En cours…' : 'Approuver'}
                                </button>
                                <button
                                  onClick={() => handleReview(reg, 'waitlisted')}
                                  disabled={submitting === reg.id}
                                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-blue-50 text-blue-700 border border-blue-200 text-sm rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors font-medium"
                                >
                                  <Clock size={15} />
                                  Liste att.
                                </button>
                                <button
                                  onClick={() => handleReview(reg, 'rejected')}
                                  disabled={submitting === reg.id}
                                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors font-medium"
                                >
                                  <XCircle size={15} />
                                  Rejeter
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Already reviewed */}
                          {!isPending && (
                            <div className={`flex items-center gap-2 p-3 rounded-lg border ${sc.bg} ${sc.color}`}>
                              {sc.icon}
                              <span className="text-sm font-medium">Dossier {sc.label.toLowerCase()}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Helper ───────────────────────────────────────────────────────────────────
function DetailRow({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2">
      <span className="text-xs text-gray-400 w-32 shrink-0 pt-0.5">{label}</span>
      <span className={`text-xs text-gray-700 font-medium ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  );
}
