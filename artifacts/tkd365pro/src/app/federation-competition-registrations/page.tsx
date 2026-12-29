'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { getPermissions } from '@/lib/rolePermissions';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import { Users, Search, CheckCircle2, Clock, XCircle, CreditCard, Tag, Swords, Star, Zap, RefreshCw, Download, CheckSquare, Square, Shield, Trophy, Building2, CalendarDays, UserCheck, DollarSign, X, ChevronRight, FileText, Ban, Send } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'annulé' | 'remboursé';
type RegistrationStatus = 'pending' | 'confirmed' | 'cancelled' | 'waitlisted';
type Discipline = 'kyorugi' | 'poomsae' | 'casse';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city?: string;
  venue?: string;
  status: string;
  total_registered: number;
}

interface AthleteRegistration {
  id: string;
  competition_id: string;
  athlete_name: string;
  athlete_code: string;
  club_name: string;
  ligue_name?: string;
  discipline: Discipline;
  category: string;
  weight_class?: string;
  gender: 'H' | 'F';
  age_category: string;
  registration_status: RegistrationStatus;
  payment_status: PaymentStatus;
  payment_amount: number;
  payment_date?: string;
  registered_at: string;
  belt_grade: string;
  license_no: string;
  notes?: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const paymentStatusConfig: Record<PaymentStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  payé:       { label: 'Payé',       color: 'text-green-700',  bg: 'bg-green-100',  icon: <CheckCircle2 size={12} /> },
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100',  icon: <Clock size={12} /> },
  exonéré:    { label: 'Exonéré',    color: 'text-blue-700',   bg: 'bg-blue-100',   icon: <Shield size={12} /> },
  annulé:     { label: 'Annulé',     color: 'text-red-700',    bg: 'bg-red-100',    icon: <XCircle size={12} /> },
  remboursé:  { label: 'Remboursé',  color: 'text-purple-700', bg: 'bg-purple-100', icon: <RefreshCw size={12} /> },
};

const registrationStatusConfig: Record<RegistrationStatus, { label: string; color: string; bg: string }> = {
  confirmed:  { label: 'Confirmé',    color: 'text-green-700',  bg: 'bg-green-100' },
  pending:    { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-100' },
  cancelled:  { label: 'Annulé',      color: 'text-red-700',    bg: 'bg-red-100' },
  waitlisted: { label: 'Liste d\'att.', color: 'text-violet-700', bg: 'bg-violet-100' },
};

function normalizePaymentStatus(value: unknown): PaymentStatus {
  const status = String(value ?? '').trim().toLowerCase();
  if (status === 'paid' || status === 'payé' || status === 'paye') return 'payé';
  if (status === 'waived' || status === 'exonéré' || status === 'exonere') return 'exonéré';
  if (status === 'cancelled' || status === 'canceled' || status === 'annulé' || status === 'annule') return 'annulé';
  if (status === 'refunded' || status === 'remboursé' || status === 'rembourse') return 'remboursé';
  return 'en_attente';
}

function downloadRegistrationsCsv(rows: AthleteRegistration[], competitionName: string): void {
  const headers = ['Athlète', 'Licence', 'Club', 'Ligue', 'Discipline', 'Catégorie', 'Poids', 'Genre', 'Statut inscription', 'Statut paiement', 'Montant', 'Date inscription'];
  const dataRows = rows.map(registration => [
    registration.athlete_name, registration.license_no, registration.club_name,
    registration.ligue_name ?? '', registration.discipline, registration.category,
    registration.weight_class ?? '', registration.gender, registration.registration_status,
    registration.payment_status, registration.payment_amount, registration.registered_at,
  ]);
  const csv = [headers, ...dataRows]
    .map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(','))
    .join('\r\n');
  const safeName = competitionName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'competition';
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `inscriptions-${safeName}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const disciplineConfig: Record<Discipline, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: <Swords size={13} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={13} /> },
  casse:   { label: 'Casse',   color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200',  icon: <Zap size={13} /> },
};

// ─── Bulk Action Modal ────────────────────────────────────────────────────────

interface BulkActionModalProps {
  action: 'confirm' | 'cancel' | 'payment' | 'export' | 'notify' | null;
  selectedCount: number;
  onConfirm: () => void;
  onClose: () => void;
  submitting?: boolean;
}

function BulkActionModal({ action, selectedCount, onConfirm, onClose, submitting = false }: BulkActionModalProps) {
  if (!action) return null;

  const config = {
    confirm:  { title: 'Confirmer les inscriptions',       desc: `Confirmer les ${selectedCount} inscription(s) sélectionnée(s) ?`,          icon: <CheckCircle2 size={22} className="text-green-600" />,  btn: 'Confirmer', btnClass: 'bg-green-600 hover:bg-green-700' },
    cancel:   { title: 'Annuler les inscriptions',         desc: `Annuler les ${selectedCount} inscription(s) sélectionnée(s) ? Cette action est irréversible.`, icon: <XCircle size={22} className="text-red-600" />, btn: 'Annuler les inscriptions', btnClass: 'bg-red-600 hover:bg-red-700' },
    payment:  { title: 'Marquer comme payé',               desc: `Marquer ${selectedCount} inscription(s) comme payées ?`,                    icon: <CreditCard size={22} className="text-blue-600" />,     btn: 'Marquer payé', btnClass: 'bg-blue-600 hover:bg-blue-700' },
    export:   { title: 'Exporter la sélection',            desc: `Exporter les données de ${selectedCount} inscription(s) sélectionnée(s) ?`, icon: <Download size={22} className="text-violet-600" />,     btn: 'Exporter CSV', btnClass: 'bg-violet-600 hover:bg-violet-700' },
    notify:   { title: 'Envoyer une notification',         desc: `Envoyer une notification aux ${selectedCount} athlète(s) sélectionné(s) ?`, icon: <Send size={22} className="text-teal-600" />,           btn: 'Envoyer', btnClass: 'bg-teal-600 hover:bg-teal-700' },
  };

  const c = config[action];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6">
        <div className="flex items-start gap-4 mb-5">
          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-100">{c.icon}</div>
          <div className="flex-1">
            <h3 className="font-semibold text-gray-900 text-base">{c.title}</h3>
            <p className="text-sm text-gray-500 mt-1">{c.desc}</p>
          </div>
          <button onClick={onClose} disabled={submitting} className="text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            <X size={18} />
          </button>
        </div>
        <div className="flex gap-3 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">
            Annuler
          </button>
          <button onClick={onConfirm} disabled={submitting} className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${c.btnClass}`}>
            {submitting ? "Enregistrement…" : c.btn}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Category Assignment Modal ────────────────────────────────────────────────

interface CategoryModalProps {
  registration: AthleteRegistration | null;
  onClose: () => void;
  onSave: (id: string, category: string, weightClass: string) => void;
  submitting?: boolean;
}

function CategoryModal({ registration, onClose, onSave, submitting = false }: CategoryModalProps) {
  const [category, setCategory] = useState(registration?.category || '');
  const [weightClass, setWeightClass] = useState(registration?.weight_class || '');

  if (!registration) return null;

  const kyorugiWeights = registration.gender === 'H'
    ? ['-54kg', '-58kg', '-63kg', '-68kg', '-74kg', '-80kg', '-87kg', '+87kg']
    : ['-46kg', '-49kg', '-53kg', '-57kg', '-62kg', '-67kg', '-73kg', '+73kg'];

  const poomsaeCategories = ['Individuel H Senior', 'Individuel F Senior', 'Individuel H Junior', 'Individuel F Junior', 'Paire Mixte', 'Équipe H', 'Équipe F'];
  const casseCategories = ['Cassé H Senior', 'Cassé F Senior', 'Cassé H Junior', 'Cassé F Junior'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="font-semibold text-gray-900 text-base">Modifier la catégorie</h3>
            <p className="text-sm text-gray-500 mt-0.5">{registration.athlete_name} — {registration.club_name}</p>
          </div>
          <button onClick={onClose} disabled={submitting} className="text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">Discipline</label>
            <div className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium ${disciplineConfig[registration.discipline].bg} ${disciplineConfig[registration.discipline].border} ${disciplineConfig[registration.discipline].color}`}>
              {disciplineConfig[registration.discipline].icon}
              {disciplineConfig[registration.discipline].label}
            </div>
          </div>

          {registration.discipline === 'kyorugi' && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">Catégorie de poids</label>
              <div className="grid grid-cols-4 gap-2">
                {kyorugiWeights.map(w => (
                  <button key={w} onClick={() => setWeightClass(w)}
                    className={`py-2 rounded-lg text-sm font-medium border transition-all ${weightClass === w ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-700 border-gray-200 hover:border-red-300 hover:bg-red-50'}`}>
                    {w}
                  </button>
                ))}
              </div>
            </div>
          )}

          {registration.discipline === 'poomsae' && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">Catégorie Poomsae</label>
              <div className="space-y-1.5">
                {poomsaeCategories.map(c => (
                  <button key={c} onClick={() => setCategory(c)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium border transition-all ${category === c ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-gray-700 border-gray-200 hover:border-purple-300 hover:bg-purple-50'}`}>
                    {c.replace('Cassé', 'Casse')}
                  </button>
                ))}
              </div>
            </div>
          )}

          {registration.discipline === 'casse' && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">Catégorie Casse</label>
              <div className="space-y-1.5">
                {casseCategories.map(c => (
                  <button key={c} onClick={() => setCategory(c)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium border transition-all ${category === c ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-gray-700 border-gray-200 hover:border-amber-300 hover:bg-amber-50'}`}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1.5">Notes internes</label>
            <textarea rows={2} placeholder="Remarques sur cette inscription..." className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" />
          </div>
        </div>

        <div className="flex gap-3 justify-end mt-5">
          <button onClick={onClose} disabled={submitting} className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            Annuler
          </button>
          <button onClick={() => onSave(registration.id, category, weightClass)} disabled={submitting} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-60 disabled:cursor-not-allowed">
            {submitting ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationCompetitionRegistrationsPage() {
  const { profile } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const [supabase] = useState(() => createClient());

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [registrations, setRegistrations] = useState<AthleteRegistration[]>([]);
  const [selectedCompetition, setSelectedCompetition] = useState<Competition | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | Discipline>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentStatus>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | RegistrationStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<'confirm' | 'cancel' | 'payment' | 'export' | 'notify' | null>(null);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [categorySubmitting, setCategorySubmitting] = useState(false);
  const [rowSubmittingIds, setRowSubmittingIds] = useState<Set<string>>(new Set());

  // Modals
  const [editingRegistration, setEditingRegistration] = useState<AthleteRegistration | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const permissions = getPermissions(profile?.role, profile?.isSuperAdmin === true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [{ data: compData, error: compError }, { data: entryData, error: entryError }] = await Promise.all([
        supabase.from('competitions').select('id, name, date_start, city, location, status'),
        supabase.from('athlete_competition_entries').select('*, athlete:athletes!athlete_competition_entries_athlete_id_fkey(name, belt, license_no, club, gender)'),
      ]);
      if (cancelled) return;
      if (compError || entryError) {
        setLoadError(true);
        setCompetitions([]);
        setRegistrations([]);
        setSelectedCompetition(null);
        setLoading(false);
        return;
      }
      const entries = (entryData ?? []) as any[];
      const mappedCompetitions: Competition[] = (compData ?? []).map((row: any) => ({
        id: String(row.id),
        name: String(row.name ?? ''),
        date_start: String(row.date_start ?? ''),
        city: row.city ?? undefined,
        venue: row.location ?? undefined,
        status: String(row.status ?? ''),
        total_registered: entries.filter(entry => entry.competition_id === row.id).length,
      }));
      const mappedRegistrations: AthleteRegistration[] = entries.map((row: any) => {
        const athlete = Array.isArray(row.athlete) ? row.athlete[0] : row.athlete;
        const rawStatus = String(row.entry_status ?? row.admin_approval_status ?? 'pending').toLowerCase();
        return {
          id: String(row.id),
          competition_id: String(row.competition_id ?? ''),
          athlete_name: String(athlete?.name ?? ''),
          athlete_code: String(athlete?.license_no ?? ''),
          club_name: String(athlete?.club ?? ''),
          discipline: String(row.competition_type ?? '').toLowerCase().includes('poomsae') ? 'poomsae' : String(row.competition_type ?? '').toLowerCase().includes('cass') ? 'casse' : 'kyorugi',
          category: String(row.category_name ?? ''),
          weight_class: row.weight_category ?? undefined,
          gender: athlete?.gender === 'F' ? 'F' : 'H',
          age_category: '',
          registration_status: rawStatus === 'confirmed' || rawStatus === 'approved' ? 'confirmed' : rawStatus === 'cancelled' || rawStatus === 'rejected' ? 'cancelled' : rawStatus === 'waitlisted' ? 'waitlisted' : 'pending',
          payment_status: normalizePaymentStatus(row.payment_status),
          payment_amount: Number(row.entry_fee ?? 0),
          registered_at: String(row.created_at ?? ''),
          belt_grade: String(athlete?.belt ?? ''),
          license_no: String(athlete?.license_no ?? ''),
          notes: row.notes ?? undefined,
        };
      });
      setLoadError(false);
      setCompetitions(mappedCompetitions);
      setRegistrations(mappedRegistrations);
      setSelectedCompetition(current => current ?? mappedCompetitions[0] ?? null);
      setLoading(false);
    })().catch(() => {
      if (cancelled) return;
      setLoadError(true);
      setCompetitions([]);
      setRegistrations([]);
      setSelectedCompetition(null);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [supabase]);

  // ─── Explicit Refresh ──────────────────────────────────────────────────────

  const handleRefresh = async () => {
    if (refreshing || loading) return;
    setRefreshing(true);
    try {
      const [{ data: compData, error: compError }, { data: entryData, error: entryError }] = await Promise.all([
        supabase.from('competitions').select('id, name, date_start, city, location, status'),
        supabase.from('athlete_competition_entries').select('*, athlete:athletes!athlete_competition_entries_athlete_id_fkey(name, belt, license_no, club, gender)'),
      ]);

      if (compError) throw compError;
      if (entryError) throw entryError;

      const entries = (entryData ?? []) as any[];
      const mappedCompetitions: Competition[] = (compData ?? []).map((row: any) => ({
        id: String(row.id),
        name: String(row.name ?? ''),
        date_start: String(row.date_start ?? ''),
        city: row.city ?? undefined,
        venue: row.location ?? undefined,
        status: String(row.status ?? ''),
        total_registered: entries.filter(entry => entry.competition_id === row.id).length,
      }));
      const mappedRegistrations: AthleteRegistration[] = entries.map((row: any) => {
        const athlete = Array.isArray(row.athlete) ? row.athlete[0] : row.athlete;
        const rawStatus = String(row.entry_status ?? row.admin_approval_status ?? 'pending').toLowerCase();
        return {
          id: String(row.id),
          competition_id: String(row.competition_id ?? ''),
          athlete_name: String(athlete?.name ?? ''),
          athlete_code: String(athlete?.license_no ?? ''),
          club_name: String(athlete?.club ?? ''),
          discipline: String(row.competition_type ?? '').toLowerCase().includes('poomsae') ? 'poomsae' : String(row.competition_type ?? '').toLowerCase().includes('cass') ? 'casse' : 'kyorugi',
          category: String(row.category_name ?? ''),
          weight_class: row.weight_category ?? undefined,
          gender: athlete?.gender === 'F' ? 'F' : 'H',
          age_category: '',
          registration_status: rawStatus === 'confirmed' || rawStatus === 'approved' ? 'confirmed' : rawStatus === 'cancelled' || rawStatus === 'rejected' ? 'cancelled' : rawStatus === 'waitlisted' ? 'waitlisted' : 'pending',
          payment_status: normalizePaymentStatus(row.payment_status),
          payment_amount: Number(row.entry_fee ?? 0),
          registered_at: String(row.created_at ?? ''),
          belt_grade: String(athlete?.belt ?? ''),
          license_no: String(athlete?.license_no ?? ''),
          notes: row.notes ?? undefined,
        };
      });

      setCompetitions(mappedCompetitions);
      setRegistrations(mappedRegistrations);
      setSelectedCompetition(current => mappedCompetitions.find(item => item.id === current?.id) ?? mappedCompetitions[0] ?? null);
      setSelectedIds(new Set());
      setLoadError(false);
      addToast('Données rechargées depuis Supabase.', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur inconnue lors du rechargement.";
      setLoadError(true);
      addToast(`Actualisation impossible : ${message}`, 'error');
    } finally {
      setRefreshing(false);
    }
  };

  // Access guard
  // Least-privilege UI gate: only active competition administrators may use this screen.
  // This is not a substitute for the Supabase RLS policies protecting the underlying tables.
  const canAccess = profile?.isActive === true && permissions.canAccessCompetitionAdmin;

  // ─── Derived Data ─────────────────────────────────────────────────────────

  const competitionRegistrations = selectedCompetition
    ? registrations.filter(r => r.competition_id === selectedCompetition.id)
    : [];

  const filtered = competitionRegistrations.filter(r => {
    const belongsToSelectedCompetition = Boolean(selectedCompetition?.id) && r.competition_id === selectedCompetition.id;
    const matchSearch = !search ||
      r.athlete_name.toLowerCase().includes(search.toLowerCase()) ||
      r.club_name.toLowerCase().includes(search.toLowerCase()) ||
      r.license_no.toLowerCase().includes(search.toLowerCase()) ||
      r.athlete_code.toLowerCase().includes(search.toLowerCase());
    const matchDisc = disciplineFilter === 'all' || r.discipline === disciplineFilter;
    const matchPay = paymentFilter === 'all' || r.payment_status === paymentFilter;
    const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;
    const matchCat = categoryFilter === 'all' || r.category === categoryFilter;
    return belongsToSelectedCompetition && matchSearch && matchDisc && matchPay && matchStatus && matchCat;
  });

  const categories = Array.from(new Set(competitionRegistrations.map(r => r.category))).sort();

  const stats = {
    total: competitionRegistrations.length,
    confirmed: competitionRegistrations.filter(r => r.registration_status === 'confirmed').length,
    pending: competitionRegistrations.filter(r => r.registration_status === 'pending').length,
    cancelled: competitionRegistrations.filter(r => r.registration_status === 'cancelled').length,
    paid: competitionRegistrations.filter(r => r.payment_status === 'payé').length,
    unpaid: competitionRegistrations.filter(r => r.payment_status === 'en_attente').length,
    totalRevenue: competitionRegistrations.filter(r => r.payment_status === 'payé').reduce((s, r) => s + r.payment_amount, 0),
    pendingRevenue: competitionRegistrations.filter(r => r.payment_status === 'en_attente').reduce((s, r) => s + r.payment_amount, 0),
  };

  // ─── Selection Handlers ───────────────────────────────────────────────────

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const allVisibleSelected = filtered.length > 0 && filtered.every(r => selectedIds.has(r.id));
    if (allVisibleSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        filtered.forEach(r => next.delete(r.id));
        return next;
      });
    } else {
      setSelectedIds(prev => new Set([...prev, ...filtered.map(r => r.id)]));
    }
  };

  // ─── Bulk Action Handler ──────────────────────────────────────────────────

  const handleBulkConfirm = async () => {
    if (bulkSubmitting || !bulkAction) return;
    const selected = competitionRegistrations.filter(r => selectedIds.has(r.id));
    const ids = selected.map(r => r.id);
    if (ids.length === 0) {
      addToast('Sélectionnez au moins une inscription.', 'warning');
      setBulkAction(null);
      return;
    }

    if (bulkAction === 'export') {
      if (loadError || selected.length === 0) {
        addToast('Export impossible : aucune inscription disponible.', 'error');
      } else {
        downloadRegistrationsCsv(selected, selectedCompetition?.name ?? 'competition');
        addToast(`Export CSV téléchargé (${selected.length} inscriptions).`, 'success');
      }
      setBulkAction(null);
      setSelectedIds(new Set());
      return;
    }

    if (bulkAction === 'notify') {
      addToast("Aucun service de notification n'est raccordé à cette action : aucun message n'a été envoyé.", 'warning');
      setBulkAction(null);
      return;
    }

    if (!selectedCompetition?.id) {
      addToast('Sélectionnez une compétition avant de modifier les inscriptions.', 'error');
      return;
    }
    setBulkSubmitting(true);
    try {
      const update = bulkAction === 'confirm'
        ? { entry_status: 'approved', admin_approval_status: 'approved' }
        : bulkAction === 'cancel'
          ? { entry_status: 'rejected', admin_approval_status: 'rejected' }
          : { payment_status: 'paid' };

      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .update(update)
        .in('id', ids)
        .eq('competition_id', selectedCompetition.id)
        .select('id');

      if (error) throw error;
      const updatedIds = new Set((data ?? []).map((row: { id: string }) => String(row.id)));
      if (updatedIds.size !== ids.length) {
        await supabase
          .from('athlete_competition_entries')
          .select('id, entry_status, admin_approval_status, payment_status')
          .eq('competition_id', selectedCompetition.id)
          .in('id', ids)
          .then(({ data: refreshed, error: refreshError }) => {
            if (!refreshError && refreshed) {
              setRegistrations(prev => prev.map(reg => {
                const row = refreshed.find((item: any) => String(item.id) === reg.id);
                if (!row) return reg;
                const rawStatus = String(row.entry_status ?? row.admin_approval_status ?? 'pending').toLowerCase();
                return {
                  ...reg,
                  registration_status: rawStatus === 'approved' || rawStatus === 'confirmed' ? 'confirmed' : rawStatus === 'rejected' || rawStatus === 'cancelled' ? 'cancelled' : rawStatus === 'waitlisted' ? 'waitlisted' : 'pending',
                  payment_status: normalizePaymentStatus(row.payment_status),
                };
              }));
            }
          });
        addToast(`${updatedIds.size}/${ids.length} inscription(s) modifiée(s). Certaines lignes n'ont pas été accessibles ou mises à jour.`, 'warning');
      } else {
        setRegistrations(prev => prev.map(reg => {
          if (!updatedIds.has(reg.id)) return reg;
          if (bulkAction === 'confirm') return { ...reg, registration_status: 'confirmed' };
          if (bulkAction === 'cancel') return { ...reg, registration_status: 'cancelled' };
          return { ...reg, payment_status: 'payé' };
        }));
        const label = bulkAction === 'confirm' ? 'inscription(s) approuvée(s)' : bulkAction === 'cancel' ? 'inscription(s) rejetée(s)' : 'paiement(s) marqué(s) payé(s)';
        addToast(`${updatedIds.size} ${label} et enregistré(s).`, 'success');
      }
      setSelectedIds(new Set());
      setBulkAction(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur inconnue lors de l'enregistrement.";
      addToast(`Échec de l'enregistrement : ${message}`, 'error');
    } finally {
      setBulkSubmitting(false);
    }
  };

  // ─── Single-row Actions ───────────────────────────────────────────────────

  const handleSingleRowAction = async (id: string, action: 'confirm' | 'payment') => {
    if (rowSubmittingIds.has(id)) return;
    if (!selectedCompetition?.id) {
      addToast('Sélectionnez une compétition avant de modifier les inscriptions.', 'error');
      return;
    }
    const registration = registrations.find(item => item.id === id);
    if (!registration) {
      addToast("Cette inscription n'est plus disponible. Actualisez la liste.", 'error');
      return;
    }

    setRowSubmittingIds(prev => new Set(prev).add(id));
    try {
      const update = action === 'confirm'
        ? { entry_status: 'approved', admin_approval_status: 'approved' }
        : { payment_status: 'paid' };
      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .update(update)
        .eq('id', id)
        .eq('competition_id', selectedCompetition.id)
        .select('id');

      if (error) throw error;
      if (!data?.some(row => String(row.id) === id)) {
        throw new Error("Aucune ligne n'a été modifiée. Vérifiez les droits d'accès et actualisez la liste.");
      }

      setRegistrations(prev => prev.map(item => item.id !== id ? item : action === 'confirm'
        ? { ...item, registration_status: 'confirmed' }
        : { ...item, payment_status: 'payé' }));
      addToast(action === 'confirm' ? 'Inscription confirmée et enregistrée.' : 'Paiement confirmé et enregistré.', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur inconnue lors de l'enregistrement.";
      addToast(`Échec de l'enregistrement : ${message}`, 'error');
    } finally {
      setRowSubmittingIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // ─── Category Save ────────────────────────────────────────────────────────

  const handleCategorySave = async (id: string, category: string, weightClass: string) => {
    if (categorySubmitting) return;
    const registration = registrations.find(item => item.id === id);
    if (!registration) {
      addToast("Cette inscription n'est plus disponible. Actualisez la liste.", 'error');
      return;
    }

    if (!selectedCompetition?.id || registration.competition_id !== selectedCompetition.id) {
      addToast("Cette inscription n'appartient plus à la compétition sélectionnée. Actualisez la liste.", 'error');
      return;
    }
    const nextCategory = category || registration.category;
    const nextWeightClass = weightClass || registration.weight_class || '';
    setCategorySubmitting(true);
    try {
      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .update({ category_name: nextCategory, weight_category: nextWeightClass || null })
        .eq('id', id)
        .eq('competition_id', selectedCompetition.id)
        .select('id');

      if (error) throw error;
      if (!data?.some(row => String(row.id) === id)) {
        throw new Error("Aucune ligne n'a été modifiée. Vérifiez les droits d'accès et actualisez la liste.");
      }

      setRegistrations(prev => prev.map(item => item.id === id
        ? { ...item, category: nextCategory, weight_class: nextWeightClass || undefined }
        : item));
      setEditingRegistration(null);
      addToast('Catégorie et poids enregistrés.', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur inconnue lors de l'enregistrement.";
      addToast(`Échec de la mise à jour : ${message}`, 'error');
    } finally {
      setCategorySubmitting(false);
    }
  };

  const handleExportAll = () => {
    if (loading || refreshing) return;
    if (loadError || !selectedCompetition || competitionRegistrations.length === 0) {
      addToast('Aucune inscription disponible pour cette compétition.', 'warning');
      return;
    }
    downloadRegistrationsCsv(competitionRegistrations, selectedCompetition.name);
    addToast(`Export CSV téléchargé (${competitionRegistrations.length} inscriptions).`, 'success');
  };

  if (!canAccess) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center">
            <Shield size={48} className="text-gray-300 mx-auto mb-4" />
            <h2 className="text-lg font-semibold text-gray-700">Accès réservé à la fédération</h2>
            <p className="text-sm text-gray-500 mt-1">Vous n'avez pas les droits pour accéder à cette page.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <BulkActionModal
        action={bulkAction}
        selectedCount={selectedIds.size}
        onConfirm={handleBulkConfirm}
        onClose={() => !bulkSubmitting && setBulkAction(null)}
        submitting={bulkSubmitting}
      />

      <CategoryModal
        key={editingRegistration?.id ?? 'no-registration'}
        registration={editingRegistration}
        onClose={() => setEditingRegistration(null)}
        onSave={handleCategorySave}
        submitting={categorySubmitting}
      />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-5">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-gray-400 mb-1">
              <Shield size={13} />
              <span>Fédération</span>
              <ChevronRight size={12} />
              <span>Compétitions</span>
              <ChevronRight size={12} />
              <span className="text-gray-600 font-medium">Inscriptions Athlètes</span>
            </div>
            <h1 className="text-xl font-bold text-gray-900">Inscriptions par Compétition</h1>
            <p className="text-sm text-gray-500 mt-0.5">Gestion des athlètes inscrits, statuts de paiement et affectations de catégories</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleRefresh} disabled={refreshing || loading} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              {refreshing ? 'Actualisation…' : 'Actualiser'}
            </button>
            <button onClick={handleExportAll} disabled={loading || refreshing || !selectedCompetition || competitionRegistrations.length === 0} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
              <Download size={14} />
              Exporter tout
            </button>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div className="flex items-center gap-2 mb-3">
            <Trophy size={15} className="text-orange-500" />
            <span className="text-sm font-semibold text-gray-700">Sélectionner une compétition</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {competitions.map(comp => (
              <button key={comp.id} onClick={() => { setSelectedCompetition(comp); setSelectedIds(new Set()); }}
                className={`text-left p-3 rounded-xl border-2 transition-all ${selectedCompetition?.id === comp.id ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-gray-50 hover:border-blue-300 hover:bg-blue-50/50'}`}>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <span className="text-sm font-semibold text-gray-900 leading-tight">{comp.name}</span>
                  <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded-full font-medium ${comp.status === 'open' ? 'bg-green-100 text-green-700' : comp.status === 'upcoming' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'}`}>
                    {comp.status === 'open' ? 'Ouvert' : comp.status === 'upcoming' ? 'À venir' : 'Clôturé'}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-xs text-gray-500">
                  <CalendarDays size={11} />
                  <span>{new Date(comp.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                  <span className="mx-1">·</span>
                  <Building2 size={11} />
                  <span>{comp.city}</span>
                </div>
                <div className="mt-2 flex items-center gap-1 text-xs font-medium text-blue-600">
                  <Users size={11} />
                  <span>{comp.total_registered} inscrits</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* ── KPI Stats ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {[
            { label: 'Total inscrits',   value: stats.total,          icon: <Users size={14} />,        color: 'text-gray-700',   bg: 'bg-gray-100' },
            { label: 'Confirmés',        value: stats.confirmed,      icon: <CheckCircle2 size={14} />, color: 'text-green-700',  bg: 'bg-green-100' },
            { label: 'En attente',       value: stats.pending,        icon: <Clock size={14} />,        color: 'text-amber-700',  bg: 'bg-amber-100' },
            { label: 'Annulés',          value: stats.cancelled,      icon: <XCircle size={14} />,      color: 'text-red-700',    bg: 'bg-red-100' },
            { label: 'Paiements reçus',  value: stats.paid,           icon: <CheckCircle2 size={14} />, color: 'text-green-700',  bg: 'bg-green-100' },
            { label: 'Paiements att.',   value: stats.unpaid,         icon: <CreditCard size={14} />,   color: 'text-amber-700',  bg: 'bg-amber-100' },
            { label: 'Revenus perçus',   value: formatCurrencyXOF(stats.totalRevenue),   icon: <DollarSign size={14} />, color: 'text-blue-700',   bg: 'bg-blue-100' },
            { label: 'Revenus att.',     value: formatCurrencyXOF(stats.pendingRevenue), icon: <DollarSign size={14} />, color: 'text-violet-700', bg: 'bg-violet-100' },
          ].map((kpi, i) => (
            <div key={i} className="bg-white rounded-xl border border-gray-200 p-3">
              <div className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${kpi.bg} ${kpi.color} mb-2`}>
                {kpi.icon}
              </div>
              <div className={`text-base font-bold ${kpi.color}`}>{kpi.value}</div>
              <div className="text-xs text-gray-500 mt-0.5 leading-tight">{kpi.label}</div>
            </div>
          ))}
        </div>

        {/* ── Toolbar ── */}
        <div className="bg-white rounded-xl border border-gray-200 p-3">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher par nom, club, licence..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Quick Filters */}
            <div className="flex items-center gap-2 flex-wrap">
              <select value={disciplineFilter} onChange={e => setDisciplineFilter(e.target.value as any)}
                className="text-sm border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                <option value="all">Toutes disciplines</option>
                <option value="kyorugi">Kyorugi</option>
                <option value="poomsae">Poomsae</option>
                <option value="casse">Casse</option>
              </select>

              <select value={paymentFilter} onChange={e => setPaymentFilter(e.target.value as any)}
                className="text-sm border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                <option value="all">Tous paiements</option>
                <option value="payé">Payé</option>
                <option value="en_attente">En attente</option>
                <option value="exonéré">Exonéré</option>
                <option value="annulé">Annulé</option>
                <option value="remboursé">Remboursé</option>
              </select>

              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as any)}
                className="text-sm border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                <option value="all">Tous statuts</option>
                <option value="confirmed">Confirmé</option>
                <option value="pending">En attente</option>
                <option value="cancelled">Annulé</option>
                <option value="waitlisted">Liste d'att.</option>
              </select>

              <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
                className="text-sm border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                <option value="all">Toutes catégories</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          {/* Bulk Actions Bar */}
          {selectedIds.size > 0 && (
            <div className="mt-3 flex items-center gap-2 flex-wrap p-2.5 bg-blue-50 rounded-lg border border-blue-200">
              <span className="text-sm font-semibold text-blue-700">{selectedIds.size} sélectionné(s)</span>
              <div className="flex items-center gap-2 flex-wrap ml-2">
                <button onClick={() => setBulkAction('confirm')} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-green-600 hover:bg-green-700 rounded-lg transition-colors">
                  <CheckCircle2 size={12} /> Confirmer
                </button>
                <button onClick={() => setBulkAction('payment')} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors">
                  <CreditCard size={12} /> Marquer payé
                </button>
                <button onClick={() => setBulkAction('notify')} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors">
                  <Send size={12} /> Notifier
                </button>
                <button onClick={() => setBulkAction('export')} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors">
                  <Download size={12} /> Exporter
                </button>
                <button onClick={() => setBulkAction('cancel')} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors">
                  <Ban size={12} /> Annuler
                </button>
                <button onClick={() => setSelectedIds(new Set())} className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-gray-500 hover:text-gray-700 transition-colors">
                  <X size={12} /> Désélectionner
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Results Count ── */}
        <div className="flex items-center justify-between px-1">
          <span className="text-sm text-gray-500">
            <span className="font-semibold text-gray-700">{filtered.length}</span> inscription(s) affichée(s)
            {filtered.length !== competitionRegistrations.length && <span className="text-gray-400"> sur {competitionRegistrations.length}</span>}
          </span>
          <span className="text-xs text-gray-400">{loadError ? '—' : selectedCompetition?.name ?? 'Aucune compétition sélectionnée'}</span>
        </div>

        {/* ── Table ── */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="w-10 px-3 py-3">
                    <button onClick={toggleSelectAll} className="text-gray-400 hover:text-gray-600 transition-colors">
                      {filtered.length > 0 && filtered.every(r => selectedIds.has(r.id))
                        ? <CheckSquare size={16} className="text-blue-600" />
                        : <Square size={16} />}
                    </button>
                  </th>
                  <th className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                  <th className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Club / Ligue</th>
                  <th className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Discipline</th>
                  <th className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Catégorie</th>
                  <th className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Statut inscription</th>
                  <th className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Paiement</th>
                  <th className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Montant</th>
                  <th className="text-left px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Date inscription</th>
                  <th className="w-20 px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center">
                      <Users size={32} className="text-gray-300 mx-auto mb-3" />
                      <p className="text-sm font-medium text-gray-500">Aucune inscription trouvée</p>
                      <p className="text-xs text-gray-400 mt-1">Modifiez vos filtres pour afficher des résultats</p>
                    </td>
                  </tr>
                ) : filtered.map(reg => {
                  const disc = disciplineConfig[reg.discipline];
                  const pay = paymentStatusConfig[reg.payment_status];
                  const regStatus = registrationStatusConfig[reg.registration_status];
                  const isSelected = selectedIds.has(reg.id);

                  return (
                    <tr key={reg.id} className={`hover:bg-gray-50 transition-colors ${isSelected ? 'bg-blue-50/60' : ''}`}>
                      <td className="px-3 py-3">
                        <button onClick={() => toggleSelect(reg.id)} className="text-gray-400 hover:text-blue-600 transition-colors">
                          {isSelected ? <CheckSquare size={16} className="text-blue-600" /> : <Square size={16} />}
                        </button>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-gray-900 text-sm">{reg.athlete_name}</div>
                        <div className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                          <span>{reg.license_no}</span>
                          <span className="text-gray-300">·</span>
                          <span>{reg.belt_grade}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="text-sm text-gray-700 font-medium">{reg.club_name}</div>
                        {reg.ligue_name && <div className="text-xs text-gray-400 mt-0.5">{reg.ligue_name}</div>}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold border ${disc.bg} ${disc.color} ${disc.border}`}>
                          {disc.icon}
                          {disc.label}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="text-sm text-gray-700">{reg.category}</div>
                        {reg.weight_class && <div className="text-xs text-gray-400 mt-0.5">{reg.weight_class}</div>}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${regStatus.bg} ${regStatus.color}`}>
                          {regStatus.label}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${pay.bg} ${pay.color}`}>
                          {pay.icon}
                          {pay.label}
                        </span>
                        {reg.payment_date && <div className="text-xs text-gray-400 mt-0.5">{new Date(reg.payment_date).toLocaleDateString('fr-FR')}</div>}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`text-sm font-semibold ${reg.payment_status === 'payé' ? 'text-green-700' : reg.payment_status === 'exonéré' ? 'text-blue-600' : 'text-gray-700'}`}>
                          {reg.payment_status === 'exonéré' ? 'Exonéré' : formatCurrencyXOF(reg.payment_amount)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="text-xs text-gray-500">{new Date(reg.registered_at).toLocaleDateString('fr-FR')}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => setEditingRegistration(reg)} title="Modifier catégorie"
                            className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors">
                            <Tag size={14} />
                          </button>
                          {reg.payment_status === 'en_attente' && (
                            <button onClick={() => handleSingleRowAction(reg.id, 'payment')} disabled={rowSubmittingIds.has(reg.id)}
                              title="Confirmer paiement" aria-label={`Confirmer le paiement de ${reg.athlete_name}`}
                              className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                              <CreditCard size={14} />
                            </button>
                          )}
                          {reg.registration_status === 'pending' && (
                            <button onClick={() => handleSingleRowAction(reg.id, 'confirm')} disabled={rowSubmittingIds.has(reg.id)}
                              title="Confirmer inscription" aria-label={`Confirmer l'inscription de ${reg.athlete_name}`}
                              className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                              <UserCheck size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Table Footer */}
          {filtered.length > 0 && (
            <div className="px-4 py-3 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
              <span className="text-xs text-gray-500">
                Total paiements confirmés : <span className="font-semibold text-green-700">{formatCurrencyXOF(stats.totalRevenue)}</span>
                <span className="mx-2 text-gray-300">|</span>
                En attente : <span className="font-semibold text-amber-700">{formatCurrencyXOF(stats.pendingRevenue)}</span>
              </span>
              <button onClick={handleExportAll} disabled={loading || refreshing || competitionRegistrations.length === 0} className="flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                <Download size={12} />
                Exporter le rapport CSV
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
