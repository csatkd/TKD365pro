'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  CheckCircle2,
  XCircle,
  Hourglass,
  Clock,
  Search,
  Loader2,
  RefreshCw,
  ClipboardCheck,
  ShieldAlert,
  X,
} from 'lucide-react';

type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type Decision = 'approved' | 'rejected' | 'waitlisted';

interface RegistrationRow {
  id: string;
  competitionId: string;
  competitionName: string;
  athleteName: string;
  athleteLicense: string | null;
  athleteClub: string;
  clubId: string | null;
  beltLevel: string;
  gender: string;
  discipline: string;
  ageCategory: string;
  weightCategory: string;
  categoryName: string | null;
  status: RegStatus;
  statusReason: string | null;
  selfRegistered: boolean;
  createdAt: string;
  reviewedAt: string | null;
}

interface CompetitionOption {
  id: string;
  name: string;
}

const STATUS_META: Record<RegStatus, { label: string; badge: string; Icon: React.ElementType }> = {
  pending: { label: 'En attente', badge: 'bg-amber-100 text-amber-700', Icon: Clock },
  approved: { label: 'Approuvée', badge: 'bg-green-100 text-green-700', Icon: CheckCircle2 },
  rejected: { label: 'Refusée', badge: 'bg-red-100 text-red-700', Icon: XCircle },
  waitlisted: { label: "Liste d'attente", badge: 'bg-blue-100 text-blue-700', Icon: Hourglass },
};

const STATUS_FILTERS: { value: 'all' | RegStatus; label: string }[] = [
  { value: 'pending', label: 'En attente' },
  { value: 'approved', label: 'Approuvées' },
  { value: 'rejected', label: 'Refusées' },
  { value: 'waitlisted', label: "Liste d'attente" },
  { value: 'all', label: 'Toutes' },
];

function formatDate(value: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
}

export default function RegistrationReviewAdminPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { toasts, removeToast, success, error: toastError } = useToast();
  const supabase = useMemo(() => createClient(), []);

  const [rows, setRows] = useState<RegistrationRow[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | RegStatus>('pending');
  const [competitionFilter, setCompetitionFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteTarget, setNoteTarget] = useState<{ row: RegistrationRow; decision: 'rejected' | 'waitlisted' } | null>(null);
  const [noteText, setNoteText] = useState('');

  const role = profile?.role ?? null;
  const isFederationAdmin = role === 'federation' || isSuperAdmin;
  const isClubAdmin = role === 'club' && !!profile?.clubId;
  const canReview = isFederationAdmin || isClubAdmin;

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/sign-up-login-screen');
    }
  }, [authLoading, user, router]);

  const loadData = useCallback(async () => {
    if (!user || !canReview) return;
    setLoading(true);
    try {
      let query = supabase
        .from('competition_athlete_registrations')
        .select(
          'id, competition_id, athlete_name, athlete_license, athlete_club, club_id, belt_level, gender, discipline, age_category, weight_category, category_name, registration_status, status_reason, self_registered, created_at, reviewed_at, competitions(name)'
        )
        .order('created_at', { ascending: false })
        .limit(500);

      if (!isFederationAdmin && profile?.clubId) {
        query = query.eq('club_id', profile.clubId);
      }

      const { data, error } = await query;
      if (error) {
        toastError(error.message || 'Erreur lors du chargement des inscriptions');
        setRows([]);
        return;
      }

      const mapped: RegistrationRow[] = (data ?? []).map((r: any) => ({
        id: r.id,
        competitionId: r.competition_id,
        competitionName: r?.competitions?.name ?? 'Compétition',
        athleteName: r.athlete_name ?? '',
        athleteLicense: r.athlete_license ?? null,
        athleteClub: r.athlete_club ?? '',
        clubId: r.club_id ?? null,
        beltLevel: r.belt_level ?? '',
        gender: r.gender ?? '',
        discipline: r.discipline ?? '',
        ageCategory: r.age_category ?? '',
        weightCategory: r.weight_category ?? '',
        categoryName: r.category_name ?? null,
        status: (r.registration_status ?? 'pending') as RegStatus,
        statusReason: r.status_reason ?? null,
        selfRegistered: !!r.self_registered,
        createdAt: r.created_at,
        reviewedAt: r.reviewed_at ?? null,
      }));
      setRows(mapped);

      const seen = new Map<string, string>();
      mapped.forEach((m) => {
        if (!seen.has(m.competitionId)) seen.set(m.competitionId, m.competitionName);
      });
      setCompetitions(Array.from(seen.entries()).map(([id, name]) => ({ id, name })));
    } finally {
      setLoading(false);
    }
  }, [user, canReview, isFederationAdmin, profile?.clubId, supabase, toastError]);

  useEffect(() => {
    if (!authLoading && user) {
      loadData();
    }
  }, [authLoading, user, loadData]);

  const applyDecision = async (row: RegistrationRow, decision: Decision, reason: string) => {
    setBusyId(row.id);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth?.user) {
        toastError('Session expirée, veuillez vous reconnecter');
        return;
      }

      const cleanReason = reason.trim();
      const nextReason =
        decision === 'approved' ?'Approuvée par un administrateur'
          : cleanReason || (decision === 'rejected' ? 'Refusée par un administrateur' : "Mise en liste d'attente par un administrateur");

      let update = supabase
        .from('competition_athlete_registrations')
        .update({ registration_status: decision, status_reason: nextReason })
        .eq('id', row.id);

      if (!isFederationAdmin && profile?.clubId) {
        update = update.eq('club_id', profile.clubId);
      }

      const { data, error } = await update.select('id, registration_status, status_reason, reviewed_at');
      if (error) {
        toastError(error.message || 'Impossible d’enregistrer la décision');
        return;
      }
      if (!data || data.length === 0) {
        toastError('Aucune modification appliquée : vous n’avez pas les droits sur cette inscription');
        return;
      }

      const saved = data[0] as any;
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id
            ? {
                ...r,
                status: saved.registration_status as RegStatus,
                statusReason: saved.status_reason ?? null,
                reviewedAt: saved.reviewed_at ?? null,
              }
            : r
        )
      );
      success(
        decision === 'approved' ?'Inscription approuvée'
          : decision === 'rejected' ?'Inscription refusée' :"Inscription mise en liste d'attente"
      );
    } finally {
      setBusyId(null);
    }
  };

  const openNoteDialog = (row: RegistrationRow, decision: 'rejected' | 'waitlisted') => {
    setNoteTarget({ row, decision });
    setNoteText('');
  };

  const confirmNoteDialog = async () => {
    if (!noteTarget) return;
    const { row, decision } = noteTarget;
    setNoteTarget(null);
    await applyDecision(row, decision, noteText);
    setNoteText('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (competitionFilter !== 'all' && r.competitionId !== competitionFilter) return false;
      if (q) {
        const hay = `${r.athleteName} ${r.athleteLicense ?? ''} ${r.athleteClub}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, statusFilter, competitionFilter, search]);

  const counts = useMemo(() => {
    const base = { pending: 0, approved: 0, rejected: 0, waitlisted: 0 } as Record<RegStatus, number>;
    rows.forEach((r) => {
      if (competitionFilter === 'all' || r.competitionId === competitionFilter) base[r.status] += 1;
    });
    return base;
  }, [rows, competitionFilter]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center py-24 text-slate-500">
          <Loader2 className="animate-spin mr-2" size={18} /> Chargement…
        </div>
      </div>
    );
  }

  if (user && !canReview) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="max-w-xl mx-auto px-4 py-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-red-50 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="text-red-500" size={26} />
          </div>
          <h1 className="text-xl font-bold text-slate-800 mb-2">Accès restreint</h1>
          <p className="text-sm text-slate-500">
            Cet écran est réservé aux administrateurs de la fédération et aux administrateurs de club.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-6xl mx-auto px-4 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <ClipboardCheck size={20} className="text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-800">Validation des inscriptions athlètes</h1>
              <p className="text-sm text-slate-500">
                {isFederationAdmin
                  ? 'Tous les clubs — approuvez, refusez ou mettez en liste d’attente.' :'Inscriptions des athlètes de votre club uniquement.'}
              </p>
            </div>
          </div>
          <button
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {(Object.keys(STATUS_META) as RegStatus[]).map((s) => {
            const meta = STATUS_META[s];
            return (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`text-left rounded-xl border p-4 bg-white transition-colors ${
                  statusFilter === s ? 'border-primary ring-1 ring-primary' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <meta.Icon size={14} /> {meta.label}
                </div>
                <div className="text-2xl font-bold text-slate-800 mt-1">{counts[s]}</div>
              </button>
            );
          })}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 flex flex-col lg:flex-row gap-3 lg:items-center">
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setStatusFilter(f.value)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  statusFilter === f.value
                    ? 'bg-primary text-white border-primary' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-3 lg:ml-auto">
            <select
              value={competitionFilter}
              onChange={(e) => setCompetitionFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 min-w-[220px]"
              aria-label="Filtrer par compétition"
            >
              <option value="all">Toutes les compétitions</option>
              {competitions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Athlète, licence, club…"
                className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-white w-full sm:w-64"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-slate-500">
            <Loader2 className="animate-spin mr-2" size={18} /> Chargement des inscriptions…
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 py-16 text-center text-slate-500 text-sm">
            Aucune inscription ne correspond à ces filtres.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((r) => {
              const meta = STATUS_META[r.status];
              const busy = busyId === r.id;
              return (
                <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-slate-800 truncate">{r.athleteName}</h2>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${meta.badge}`}>
                          <meta.Icon size={12} /> {meta.label}
                        </span>
                        {r.selfRegistered && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                            Auto-inscription
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-500 mt-0.5">
                        {r.competitionName}
                        {r.athleteClub ? ` · ${r.athleteClub}` : ''}
                        {r.athleteLicense ? ` · Licence ${r.athleteLicense}` : ''}
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-2 text-xs text-slate-600">
                        {r.discipline && <span className="px-2 py-0.5 rounded bg-slate-100 capitalize">{r.discipline}</span>}
                        {r.categoryName && <span className="px-2 py-0.5 rounded bg-slate-100">{r.categoryName}</span>}
                        {r.ageCategory && <span className="px-2 py-0.5 rounded bg-slate-100">{r.ageCategory}</span>}
                        {r.weightCategory && <span className="px-2 py-0.5 rounded bg-slate-100">{r.weightCategory}</span>}
                        {r.gender && <span className="px-2 py-0.5 rounded bg-slate-100">{r.gender}</span>}
                        {r.beltLevel && <span className="px-2 py-0.5 rounded bg-slate-100 capitalize">Ceinture {r.beltLevel}</span>}
                      </div>
                      {r.statusReason && (
                        <p className="text-xs text-slate-500 mt-2">
                          <span className="font-semibold text-slate-600">Note :</span> {r.statusReason}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-400 mt-1">
                        Inscrite le {formatDate(r.createdAt)}
                        {r.reviewedAt ? ` · Décision le ${formatDate(r.reviewedAt)}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 lg:justify-end">
                      <button
                        disabled={busy || r.status === 'approved'}
                        onClick={() => applyDecision(r, 'approved', '')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Approuver
                      </button>
                      <button
                        disabled={busy || r.status === 'waitlisted'}
                        onClick={() => openNoteDialog(r, 'waitlisted')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Hourglass size={14} /> Liste d’attente
                      </button>
                      <button
                        disabled={busy || r.status === 'rejected'}
                        onClick={() => openNoteDialog(r, 'rejected')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <XCircle size={14} /> Refuser
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {noteTarget && (
        <div className="fixed inset-0 z-[90] bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5">
            <div className="flex items-start justify-between mb-3">
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  {noteTarget.decision === 'rejected' ? 'Refuser l’inscription' : 'Mettre en liste d’attente'}
                </h3>
                <p className="text-sm text-slate-500">{noteTarget.row.athleteName}</p>
              </div>
              <button
                onClick={() => setNoteTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
                aria-label="Fermer"
              >
                <X size={16} />
              </button>
            </div>
            <label htmlFor="decision-note" className="block text-sm font-medium text-slate-700 mb-1">
              Motif (optionnel)
            </label>
            <textarea
              id="decision-note"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={4}
              maxLength={500}
              placeholder="Ex. : certificat médical manquant, catégorie complète…"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setNoteTarget(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                onClick={confirmNoteDialog}
                className={`px-4 py-2 text-sm font-semibold rounded-lg text-white ${
                  noteTarget.decision === 'rejected' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
