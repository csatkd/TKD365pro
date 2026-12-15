'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, Search, RefreshCw, CheckCircle2, XCircle, Clock, ChevronDown, ChevronUp, User, Building2, Scale, Mail, CheckCheck, AlertTriangle, Trophy, Users, BarChart2, Layers } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';

interface KyorugiRegistration {
  id: string;
  competition_id: string;
  club_id: string | null;
  club_name: string;
  registrant_type: 'individual' | 'team';
  athlete_id: string | null;
  athlete_name: string;
  athlete_license: string | null;
  athlete_dob: string | null;
  athlete_gender: string | null;
  athlete_email: string | null;
  weight_category: string | null;
  age_category: string | null;
  belt_grade: string | null;
  coach1_name: string | null;
  coach1_license: string | null;
  registration_status: RegStatus;
  payment_status: string;
  notes: string | null;
  review_notes: string | null;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  // joined
  competition_name?: string;
}

interface Competition {
  id: string;
  name: string;
}

interface Stats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  waitlisted: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<RegStatus, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  pending:    { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200', icon: <Clock size={12} /> },
  approved:   { label: 'Approuvé',    color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200', icon: <CheckCircle2 size={12} /> },
  rejected:   { label: 'Rejeté',      color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',   icon: <XCircle size={12} /> },
  waitlisted: { label: 'Liste att.',  color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200',  icon: <Clock size={12} /> },
};

const GENDER_LABEL: Record<string, string> = {
  H: 'Homme', M: 'Homme', m: 'Homme', homme: 'Homme',
  F: 'Femme', f: 'Femme', femme: 'Femme',
};

function formatDate(d: string | null): string {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function calcAge(dob: string | null): string {
  if (!dob) return '—';
  const diff = Date.now() - new Date(dob).getTime();
  return `${Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25))} ans`;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: RegStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

function KpiCard({ label, value, icon, colorClass, bgClass }: {
  label: string; value: number | string; icon: React.ReactNode; colorClass: string; bgClass: string;
}) {
  return (
    <div className={`${bgClass} rounded-2xl border border-gray-100 p-5 flex items-center gap-4 shadow-sm`}>
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${colorClass} bg-white shadow-sm`}>
        {icon}
      </div>
      <div>
        <div className="text-2xl font-bold text-gray-900">{value}</div>
        <div className="text-xs text-gray-500 mt-0.5">{label}</div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function KyorugiRegistrationHubPage() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  // ── State ──────────────────────────────────────────────────────────────────
  const [registrations, setRegistrations] = useState<KyorugiRegistration[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RegStatus | 'all'>('pending');
  const [weightFilter, setWeightFilter] = useState('all');
  const [ageFilter, setAgeFilter] = useState('all');
  const [competitionFilter, setCompetitionFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [stats, setStats] = useState<Stats>({ total: 0, pending: 0, approved: 0, rejected: 0, waitlisted: 0 });

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      // Fetch competitions for filter
      const { data: comps } = await supabase
        .from('competitions')
        .select('id, name')
        .order('name');
      setCompetitions(comps ?? []);

      // Build registrations query
      let query = supabase
        .from('kyorugi_registrations')
        .select(`
          id, competition_id, club_id, club_name, registrant_type,
          athlete_id, athlete_name, athlete_license, athlete_dob, athlete_gender, athlete_email,
          weight_category, age_category, belt_grade,
          coach1_name, coach1_license,
          registration_status, payment_status, notes, review_notes, rejection_reason,
          reviewed_by, reviewed_at, created_at,
          competitions(name)`)
        .order('created_at', { ascending: false });

      if (statusFilter !== 'all') query = query.eq('registration_status', statusFilter);
      if (competitionFilter !== 'all') query = query.eq('competition_id', competitionFilter);
      if (weightFilter !== 'all') query = query.eq('weight_category', weightFilter);
      if (ageFilter !== 'all') query = query.eq('age_category', ageFilter);

      const { data, error } = await query;
      if (error) throw error;

      const enriched: KyorugiRegistration[] = (data ?? []).map((r: any) => ({
        ...r,
        competition_name: r.competitions?.name ?? '—',
        competitions: undefined,
      }));

      setRegistrations(enriched);
      setStats({
        total: enriched.length,
        pending: enriched.filter(r => r.registration_status === 'pending').length,
        approved: enriched.filter(r => r.registration_status === 'approved').length,
        rejected: enriched.filter(r => r.registration_status === 'rejected').length,
        waitlisted: enriched.filter(r => r.registration_status === 'waitlisted').length,
      });
    } catch (err: any) {
      addToast({ type: 'error', message: `Erreur chargement : ${err.message}` });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, competitionFilter, weightFilter, ageFilter]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Realtime ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel('kyorugi-reg-hub')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_registrations' }, () => {
        fetchData();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchData]);

  // ── Notify athlete/club ────────────────────────────────────────────────────
  const sendNotification = async (reg: KyorugiRegistration, status: 'approved' | 'rejected', reason?: string) => {
    if (!reg.athlete_email) return;
    try {
      await fetch('/api/email/kyorugi-registration-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          athleteName: reg.athlete_name,
          athleteEmail: reg.athlete_email,
          clubName: reg.club_name,
          weightCategory: reg.weight_category,
          ageCategory: reg.age_category,
          competitionName: reg.competition_name,
          status,
          rejectionReason: reason,
          reviewedBy: user?.email ?? 'Staff fédéral',
        }),
      });
    } catch {
      // Non-blocking
    }
  };

  // ── Single action ──────────────────────────────────────────────────────────
  const handleAction = async (reg: KyorugiRegistration, newStatus: 'approved' | 'rejected') => {
    setSubmitting(reg.id);
    try {
      const reason = rejectionReasons[reg.id] ?? null;
      const notes = reviewNotes[reg.id] ?? null;

      const { error } = await supabase
        .from('kyorugi_registrations')
        .update({
          registration_status: newStatus,
          rejection_reason: newStatus === 'rejected' ? reason : null,
          review_notes: notes,
          reviewed_by: user?.id ?? null,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', reg.id);

      if (error) throw error;

      await sendNotification(reg, newStatus, reason ?? undefined);

      addToast({
        type: newStatus === 'approved' ? 'success' : 'error',
        message: `${reg.athlete_name} — ${newStatus === 'approved' ? 'Approuvé ✓' : 'Rejeté ✗'}`,
      });
      setExpandedId(null);
      fetchData();
    } catch (err: any) {
      addToast({ type: 'error', message: `Erreur : ${err.message}` });
    } finally {
      setSubmitting(null);
    }
  };

  // ── Filtering & search ─────────────────────────────────────────────────────
  const filtered = registrations.filter(r => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      r.athlete_name.toLowerCase().includes(q) ||
      (r.athlete_license ?? '').toLowerCase().includes(q) ||
      r.club_name.toLowerCase().includes(q) ||
      (r.weight_category ?? '').toLowerCase().includes(q) ||
      (r.age_category ?? '').toLowerCase().includes(q)
    );
  });

  // ── Unique filter values ───────────────────────────────────────────────────
  const uniqueWeights = Array.from(new Set(registrations.map(r => r.weight_category).filter(Boolean))) as string[];
  const uniqueAges = Array.from(new Set(registrations.map(r => r.age_category).filter(Boolean))) as string[];

  // ── Select all toggle ──────────────────────────────────────────────────────
  const allPendingIds = filtered.filter(r => r.registration_status === 'pending').map(r => r.id);
  const allSelected = allPendingIds.length > 0 && allPendingIds.every(id => selectedIds.has(id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        allPendingIds.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds(prev => new Set([...prev, ...allPendingIds]));
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  // ── Bulk approve ───────────────────────────────────────────────────────────
  const handleBulkApprove = async () => {
    const targets = filtered.filter(r => selectedIds.has(r.id) && r.registration_status === 'pending');
    if (targets.length === 0) {
      addToast({ type: 'error', message: 'Aucune inscription en attente sélectionnée.' });
      return;
    }
    setBulkSubmitting(true);
    let successCount = 0;
    try {
      for (const reg of targets) {
        const { error } = await supabase
          .from('kyorugi_registrations')
          .update({
            registration_status: 'approved',
            reviewed_by: user?.id ?? null,
            reviewed_at: new Date().toISOString(),
          })
          .eq('id', reg.id);
        if (!error) {
          successCount++;
          await sendNotification(reg, 'approved');
        }
      }
      addToast({ type: 'success', message: `${successCount} inscription(s) approuvée(s) ✓` });
      setSelectedIds(new Set());
      fetchData();
    } catch (err: any) {
      addToast({ type: 'error', message: `Erreur bulk : ${err.message}` });
    } finally {
      setBulkSubmitting(false);
    }
  };

  // ── Bulk reject ────────────────────────────────────────────────────────────
  const handleBulkReject = async () => {
    const targets = filtered.filter(r => selectedIds.has(r.id) && r.registration_status === 'pending');
    if (targets.length === 0) {
      addToast({ type: 'error', message: 'Aucune inscription en attente sélectionnée.' });
      return;
    }
    setBulkSubmitting(true);
    let successCount = 0;
    try {
      for (const reg of targets) {
        const { error } = await supabase
          .from('kyorugi_registrations')
          .update({
            registration_status: 'rejected',
            rejection_reason: 'Rejet en masse par le staff fédéral.',
            reviewed_by: user?.id ?? null,
            reviewed_at: new Date().toISOString(),
          })
          .eq('id', reg.id);
        if (!error) {
          successCount++;
          await sendNotification(reg, 'rejected', 'Rejet en masse par le staff fédéral.');
        }
      }
      addToast({ type: 'error', message: `${successCount} inscription(s) rejetée(s)` });
      setSelectedIds(new Set());
      fetchData();
    } catch (err: any) {
      addToast({ type: 'error', message: `Erreur bulk : ${err.message}` });
    } finally {
      setBulkSubmitting(false);
    }
  };

  // ── Guard ──────────────────────────────────────────────────────────────────
  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600" />
      </div>
    );
  }
  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <AlertTriangle className="mx-auto text-red-500 mb-3" size={40} />
          <p className="text-gray-600 font-medium">Accès réservé au staff fédéral.</p>
        </div>
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-red-600 rounded-xl flex items-center justify-center shadow">
              <Swords size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Hub Inscriptions Kyorugi</h1>
              <p className="text-sm text-gray-500">Revue, approbation et rejet par catégorie de poids / âge</p>
            </div>
          </div>
          <button
            onClick={fetchData}
            className="flex items-center gap-2 px-4 py-2 text-sm text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors shadow-sm"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-8">
          <KpiCard label="Total" value={stats.total} icon={<Layers size={20} />} colorClass="text-gray-600" bgClass="bg-white" />
          <KpiCard label="En attente" value={stats.pending} icon={<Clock size={20} />} colorClass="text-amber-600" bgClass="bg-amber-50" />
          <KpiCard label="Approuvés" value={stats.approved} icon={<CheckCircle2 size={20} />} colorClass="text-green-600" bgClass="bg-green-50" />
          <KpiCard label="Rejetés" value={stats.rejected} icon={<XCircle size={20} />} colorClass="text-red-600" bgClass="bg-red-50" />
          <KpiCard label="Liste att." value={stats.waitlisted} icon={<BarChart2 size={20} />} colorClass="text-blue-600" bgClass="bg-blue-50" />
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-6">
          <div className="flex flex-wrap gap-3">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, licence, club…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
              />
            </div>

            {/* Status filter */}
            <div className="flex gap-1.5 flex-wrap">
              {(['all', 'pending', 'approved', 'rejected', 'waitlisted'] as const).map(s => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    statusFilter === s
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {s === 'all' ? 'Tous' : STATUS_CONFIG[s].label}
                </button>
              ))}
            </div>

            {/* Competition filter */}
            <select
              value={competitionFilter}
              onChange={e => setCompetitionFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
            >
              <option value="all">Toutes compétitions</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>

            {/* Weight filter */}
            <select
              value={weightFilter}
              onChange={e => setWeightFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
            >
              <option value="all">Toutes catégories poids</option>
              {uniqueWeights.map(w => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>

            {/* Age filter */}
            <select
              value={ageFilter}
              onChange={e => setAgeFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
            >
              <option value="all">Toutes catégories âge</option>
              {uniqueAges.map(a => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
        </div>

        {/* ── Bulk Actions Bar ── */}
        {selectedIds.size > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-2xl px-5 py-3 mb-4 flex items-center justify-between">
            <span className="text-sm font-medium text-red-700">
              {selectedIds.size} inscription(s) sélectionnée(s)
            </span>
            <div className="flex gap-3">
              <button
                onClick={handleBulkApprove}
                disabled={bulkSubmitting}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-xl hover:bg-green-700 disabled:opacity-50 transition-colors shadow-sm"
              >
                <CheckCheck size={15} />
                {bulkSubmitting ? 'Traitement…' : `Approuver (${selectedIds.size})`}
              </button>
              <button
                onClick={handleBulkReject}
                disabled={bulkSubmitting}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-xl hover:bg-red-700 disabled:opacity-50 transition-colors shadow-sm"
              >
                <XCircle size={15} />
                {bulkSubmitting ? 'Traitement…' : `Rejeter (${selectedIds.size})`}
              </button>
              <button
                onClick={() => setSelectedIds(new Set())}
                className="px-3 py-2 text-sm text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors"
              >
                Annuler
              </button>
            </div>
          </div>
        )}

        {/* ── Table ── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20">
              <Swords size={40} className="mx-auto text-gray-300 mb-3" />
              <p className="text-gray-500 font-medium">Aucune inscription trouvée</p>
              <p className="text-gray-400 text-sm mt-1">Modifiez les filtres ou attendez de nouvelles inscriptions.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="px-4 py-3 text-left">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        className="rounded border-gray-300 text-red-600 focus:ring-red-500"
                      />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Club</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Catégorie poids</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Catégorie âge</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Compétition</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Statut</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Date</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {filtered.map(reg => {
                    const isExpanded = expandedId === reg.id;
                    const isPending = reg.registration_status === 'pending';
                    return (
                      <React.Fragment key={reg.id}>
                        <tr className={`hover:bg-gray-50 transition-colors ${selectedIds.has(reg.id) ? 'bg-red-50/40' : ''}`}>
                          <td className="px-4 py-3">
                            {isPending && (
                              <input
                                type="checkbox"
                                checked={selectedIds.has(reg.id)}
                                onChange={() => toggleSelect(reg.id)}
                                className="rounded border-gray-300 text-red-600 focus:ring-red-500"
                              />
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 bg-red-100 rounded-full flex items-center justify-center flex-shrink-0">
                                <User size={13} className="text-red-600" />
                              </div>
                              <div>
                                <div className="font-medium text-gray-900">{reg.athlete_name || '—'}</div>
                                <div className="text-xs text-gray-400">{reg.athlete_license || 'Sans licence'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5 text-gray-700">
                              <Building2 size={13} className="text-gray-400 flex-shrink-0" />
                              <span className="truncate max-w-[120px]">{reg.club_name || '—'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <Scale size={13} className="text-gray-400" />
                              <span className="font-medium text-gray-800">{reg.weight_category || '—'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-gray-700">{reg.age_category || '—'}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-gray-600 text-xs truncate max-w-[120px] block">{reg.competition_name}</span>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={reg.registration_status} />
                          </td>
                          <td className="px-4 py-3 text-xs text-gray-500">
                            {formatDate(reg.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              {isPending && (
                                <>
                                  <button
                                    onClick={() => handleAction(reg, 'approved')}
                                    disabled={submitting === reg.id}
                                    className="p-1.5 bg-green-100 text-green-700 rounded-lg hover:bg-green-200 transition-colors disabled:opacity-50"
                                    title="Approuver"
                                  >
                                    <CheckCircle2 size={15} />
                                  </button>
                                  <button
                                    onClick={() => handleAction(reg, 'rejected')}
                                    disabled={submitting === reg.id}
                                    className="p-1.5 bg-red-100 text-red-700 rounded-lg hover:bg-red-200 transition-colors disabled:opacity-50"
                                    title="Rejeter"
                                  >
                                    <XCircle size={15} />
                                  </button>
                                </>
                              )}
                              <button
                                onClick={() => setExpandedId(isExpanded ? null : reg.id)}
                                className="p-1.5 bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 transition-colors"
                                title="Détails"
                              >
                                {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* ── Expanded Detail Row ── */}
                        {isExpanded && (
                          <tr>
                            <td colSpan={9} className="px-6 py-5 bg-gray-50 border-b border-gray-100">
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

                                {/* Athlete info */}
                                <div className="space-y-3">
                                  <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1.5">
                                    <User size={12} /> Informations athlète
                                  </h4>
                                  <div className="space-y-1.5 text-sm">
                                    <div className="flex justify-between">
                                      <span className="text-gray-500">Genre</span>
                                      <span className="font-medium text-gray-800">{GENDER_LABEL[reg.athlete_gender ?? ''] ?? reg.athlete_gender ?? '—'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-gray-500">Date naissance</span>
                                      <span className="font-medium text-gray-800">{formatDate(reg.athlete_dob)} ({calcAge(reg.athlete_dob)})</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-gray-500">Ceinture</span>
                                      <span className="font-medium text-gray-800">{reg.belt_grade || '—'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-gray-500">Email</span>
                                      <span className="font-medium text-gray-800 text-xs">{reg.athlete_email || '—'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-gray-500">Paiement</span>
                                      <span className={`font-medium text-xs px-2 py-0.5 rounded-full ${
                                        reg.payment_status === 'payé' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                                      }`}>{reg.payment_status}</span>
                                    </div>
                                  </div>
                                </div>

                                {/* Coach info */}
                                <div className="space-y-3">
                                  <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1.5">
                                    <Users size={12} /> Coach & Notes
                                  </h4>
                                  <div className="space-y-1.5 text-sm">
                                    <div className="flex justify-between">
                                      <span className="text-gray-500">Coach 1</span>
                                      <span className="font-medium text-gray-800">{reg.coach1_name || '—'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-gray-500">Licence coach</span>
                                      <span className="font-medium text-gray-800">{reg.coach1_license || '—'}</span>
                                    </div>
                                    {reg.notes && (
                                      <div className="mt-2 p-2 bg-white rounded-lg border border-gray-200 text-xs text-gray-600">
                                        <span className="font-medium text-gray-700">Note : </span>{reg.notes}
                                      </div>
                                    )}
                                    {reg.rejection_reason && (
                                      <div className="mt-2 p-2 bg-red-50 rounded-lg border border-red-200 text-xs text-red-700">
                                        <span className="font-medium">Motif rejet : </span>{reg.rejection_reason}
                                      </div>
                                    )}
                                    {reg.reviewed_at && (
                                      <div className="text-xs text-gray-400 mt-1">
                                        Traité le {formatDate(reg.reviewed_at)}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Review actions */}
                                {isPending && (
                                  <div className="space-y-3">
                                    <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1.5">
                                      <Trophy size={12} /> Décision staff
                                    </h4>
                                    <div className="space-y-2">
                                      <textarea
                                        placeholder="Notes de revue (optionnel)…"
                                        value={reviewNotes[reg.id] ?? ''}
                                        onChange={e => setReviewNotes(prev => ({ ...prev, [reg.id]: e.target.value }))}
                                        rows={2}
                                        className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/20 resize-none"
                                      />
                                      <textarea
                                        placeholder="Motif de rejet (si rejeté)…"
                                        value={rejectionReasons[reg.id] ?? ''}
                                        onChange={e => setRejectionReasons(prev => ({ ...prev, [reg.id]: e.target.value }))}
                                        rows={2}
                                        className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/20 resize-none"
                                      />
                                      <div className="flex gap-2">
                                        <button
                                          onClick={() => handleAction(reg, 'approved')}
                                          disabled={submitting === reg.id}
                                          className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-green-600 text-white text-xs font-semibold rounded-xl hover:bg-green-700 disabled:opacity-50 transition-colors"
                                        >
                                          <CheckCircle2 size={13} />
                                          {submitting === reg.id ? 'Traitement…' : 'Approuver'}
                                        </button>
                                        <button
                                          onClick={() => handleAction(reg, 'rejected')}
                                          disabled={submitting === reg.id}
                                          className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-red-600 text-white text-xs font-semibold rounded-xl hover:bg-red-700 disabled:opacity-50 transition-colors"
                                        >
                                          <XCircle size={13} />
                                          {submitting === reg.id ? 'Traitement…' : 'Rejeter'}
                                        </button>
                                      </div>
                                      <p className="text-xs text-gray-400 text-center">
                                        <Mail size={10} className="inline mr-1" />
                                        Notification auto envoyée à l'athlète et au club
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Footer count */}
          {!loading && filtered.length > 0 && (
            <div className="px-5 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
              <span>{filtered.length} inscription(s) affichée(s)</span>
              <span>{stats.pending} en attente de décision</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
