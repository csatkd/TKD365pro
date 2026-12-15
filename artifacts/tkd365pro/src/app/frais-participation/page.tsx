'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Plus, Pencil, Trash2, Eye, Search, X, CheckCircle2, Clock, AlertCircle, Ban, DollarSign, TrendingUp } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type FeePaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'annulé';
type FeeType = 'inscription_evenement' | 'licence' | 'affiliation_club' | 'autre';
type ModalMode = 'create' | 'edit' | 'view' | 'delete';

interface ParticipationFee {
  id: string;
  event_id: string | null;
  athlete_id: string | null;
  user_id: string | null;
  club_id: string | null;
  fee_type: FeeType;
  label: string;
  amount_due: number;
  amount_paid: number;
  payment_status: FeePaymentStatus;
  due_date: string | null;
  paid_date: string | null;
  payment_method: string | null;
  receipt_number: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  event_title?: string;
  athlete_full_name?: string;
  club_name?: string;
}

interface TkdEvent { id: string; title: string; }
interface Athlete { id: string; full_name: string; }
interface Club { id: string; name: string; }

// ─── Config ───────────────────────────────────────────────────────────────────

const statusConfig: Record<FeePaymentStatus, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  en_attente: { label: 'En attente', icon: Clock,        color: 'text-amber-700',  bg: 'bg-amber-50 border border-amber-200' },
  payé:       { label: 'Payé',       icon: CheckCircle2, color: 'text-green-700',  bg: 'bg-green-50 border border-green-200' },
  exonéré:    { label: 'Exonéré',    icon: AlertCircle,  color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200' },
  annulé:     { label: 'Annulé',     icon: Ban,          color: 'text-red-700',    bg: 'bg-red-50 border border-red-200' },
};

const feeTypeLabels: Record<FeeType, string> = {
  inscription_evenement: 'Inscription événement',
  licence:               'Licence',
  affiliation_club:      'Affiliation club',
  autre:                 'Autre',
};

const ALL_STATUSES: FeePaymentStatus[] = ['en_attente', 'payé', 'exonéré', 'annulé'];
const ALL_FEE_TYPES: FeeType[] = ['inscription_evenement', 'licence', 'affiliation_club', 'autre'];
const PAYMENT_METHODS = ['Virement bancaire', 'Espèces', 'Chèque', 'Carte bancaire'];

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function formatAmount(n: number) {
  return `${Math.round(n).toLocaleString('fr-FR')} FCFA`;
}

// ─── Fee Modal ────────────────────────────────────────────────────────────────

interface FeeModalProps {
  mode: ModalMode;
  fee?: ParticipationFee;
  events: TkdEvent[];
  athletes: Athlete[];
  clubs: Club[];
  onClose: () => void;
  onSaved: () => void;
}

function FeeModal({ mode, fee, events, athletes, clubs, onClose, onSaved }: FeeModalProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);

  const isView   = mode === 'view';
  const isDelete = mode === 'delete';

  const [form, setForm] = useState<Partial<ParticipationFee>>(
    fee ?? {
      fee_type: 'inscription_evenement',
      payment_status: 'en_attente',
      amount_due: 0,
      amount_paid: 0,
      label: '',
    }
  );

  const set = (k: keyof ParticipationFee, v: unknown) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.label?.trim()) { toastError('Le libellé est requis'); return; }
    if ((form.amount_due ?? 0) < 0) { toastError('Le montant dû doit être positif'); return; }

    setSaving(true);
    try {
      const payload = {
        event_id:       form.event_id || null,
        athlete_id:     form.athlete_id || null,
        club_id:        form.club_id || null,
        fee_type:       form.fee_type ?? 'inscription_evenement',
        label:          form.label?.trim(),
        amount_due:     Number(form.amount_due ?? 0),
        amount_paid:    Number(form.amount_paid ?? 0),
        payment_status: form.payment_status ?? 'en_attente',
        due_date:       form.due_date || null,
        paid_date:      form.paid_date || null,
        payment_method: form.payment_method || null,
        receipt_number: form.receipt_number || null,
        notes:          form.notes || null,
        created_by:     user?.id ?? null,
      };

      if (mode === 'create') {
        const { error } = await supabase.from('participation_fees').insert(payload);
        if (error) throw error;
        toastSuccess('Frais créé avec succès');
      } else if (mode === 'edit' && fee?.id) {
        const { error } = await supabase.from('participation_fees').update(payload).eq('id', fee.id);
        if (error) throw error;
        toastSuccess('Frais mis à jour');
      }
      onSaved();
      onClose();
    } catch (err: any) {
      toastError(err.message ?? 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!fee?.id) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('participation_fees').delete().eq('id', fee.id);
      if (error) throw error;
      toastSuccess('Frais supprimé');
      onSaved();
      onClose();
    } catch (err: any) {
      toastError(err.message ?? 'Erreur lors de la suppression');
    } finally {
      setSaving(false);
    }
  };

  const titleMap: Record<ModalMode, string> = {
    create: 'Nouveau frais',
    edit:   'Modifier le frais',
    view:   'Détail du frais',
    delete: 'Supprimer le frais',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <h2 className="text-lg font-semibold text-navy-900">{titleMap[mode]}</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Delete Confirm */}
        {isDelete ? (
          <div className="p-5">
            <p className="text-navy-700 mb-2">Voulez-vous supprimer ce frais ?</p>
            <p className="text-sm text-navy-500 mb-6 font-medium">{fee?.label}</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-end">
              <button onClick={onClose} className="w-full sm:w-auto px-4 py-3 rounded-lg border border-navy-200 text-navy-700 hover:bg-navy-50 transition-colors text-sm min-h-[48px]">Annuler</button>
              <button onClick={handleDelete} disabled={saving} className="w-full sm:w-auto px-4 py-3 rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors text-sm disabled:opacity-50 min-h-[48px]">
                {saving ? 'Suppression…' : 'Supprimer'}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Label */}
            <div>
              <label className="block text-sm font-medium text-navy-700 mb-2">Libellé <span className="text-red-500">*</span></label>
              <input
                type="text"
                value={form.label ?? ''}
                onChange={e => set('label', e.target.value)}
                disabled={isView}
                placeholder="Ex: Frais inscription Championnat National"
                className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 disabled:text-navy-500 min-h-[48px]"
              />
            </div>

            {/* Type + Status — stacked on mobile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Type de frais</label>
                <select
                  value={form.fee_type ?? 'inscription_evenement'}
                  onChange={e => set('fee_type', e.target.value as FeeType)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                >
                  {ALL_FEE_TYPES.map(t => <option key={t} value={t}>{feeTypeLabels[t]}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Statut</label>
                <select
                  value={form.payment_status ?? 'en_attente'}
                  onChange={e => set('payment_status', e.target.value as FeePaymentStatus)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                >
                  {ALL_STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
                </select>
              </div>
            </div>

            {/* Amounts — stacked on mobile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Montant dû (FCFA)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.amount_due ?? 0}
                  onChange={e => set('amount_due', parseInt(e.target.value) || 0)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Montant payé (FCFA)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.amount_paid ?? 0}
                  onChange={e => set('amount_paid', parseInt(e.target.value) || 0)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                />
              </div>
            </div>

            {/* Event + Athlete — stacked on mobile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Événement</label>
                <select
                  value={form.event_id ?? ''}
                  onChange={e => set('event_id', e.target.value || null)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                >
                  <option value="">— Aucun —</option>
                  {events.map(ev => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Athlète</label>
                <select
                  value={form.athlete_id ?? ''}
                  onChange={e => set('athlete_id', e.target.value || null)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                >
                  <option value="">— Aucun —</option>
                  {athletes.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                </select>
              </div>
            </div>

            {/* Club */}
            <div>
              <label className="block text-sm font-medium text-navy-700 mb-2">Club</label>
              <select
                value={form.club_id ?? ''}
                onChange={e => set('club_id', e.target.value || null)}
                disabled={isView}
                className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
              >
                <option value="">— Aucun —</option>
                {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            {/* Dates — stacked on mobile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Date d&apos;échéance</label>
                <input
                  type="date"
                  value={form.due_date ?? ''}
                  onChange={e => set('due_date', e.target.value || null)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Date de paiement</label>
                <input
                  type="date"
                  value={form.paid_date ?? ''}
                  onChange={e => set('paid_date', e.target.value || null)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                />
              </div>
            </div>

            {/* Payment method + receipt — stacked on mobile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">Mode de paiement</label>
                <select
                  value={form.payment_method ?? ''}
                  onChange={e => set('payment_method', e.target.value || null)}
                  disabled={isView}
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                >
                  <option value="">— Aucun —</option>
                  {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-navy-700 mb-2">N° reçu</label>
                <input
                  type="text"
                  value={form.receipt_number ?? ''}
                  onChange={e => set('receipt_number', e.target.value || null)}
                  disabled={isView}
                  placeholder="REC-2026-XXX"
                  className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 min-h-[48px]"
                />
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-sm font-medium text-navy-700 mb-2">Notes</label>
              <textarea
                value={form.notes ?? ''}
                onChange={e => set('notes', e.target.value || null)}
                disabled={isView}
                rows={3}
                className="w-full px-4 py-3 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 resize-none"
              />
            </div>

            {/* Actions — stacked on mobile */}
            {!isView && (
              <div className="flex flex-col sm:flex-row gap-3 justify-end pt-2">
                <button onClick={onClose} className="w-full sm:w-auto px-5 py-3 rounded-xl border border-navy-200 text-navy-700 hover:bg-navy-50 transition-colors text-sm min-h-[48px]">Annuler</button>
                <button onClick={handleSave} disabled={saving} className="w-full sm:w-auto px-5 py-3 rounded-xl bg-primary-600 text-white hover:bg-primary-700 transition-colors text-sm disabled:opacity-50 min-h-[48px]">
                  {saving ? 'Enregistrement…' : mode === 'create' ? 'Créer' : 'Enregistrer'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FraisParticipationPage() {
  const supabase = createClient();
  const { role, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [fees, setFees] = useState<ParticipationFee[]>([]);
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<FeePaymentStatus | ''>('');
  const [filterEvent, setFilterEvent] = useState('');
  const [filterClub, setFilterClub] = useState('');

  const [modal, setModal] = useState<{ mode: ModalMode; fee?: ParticipationFee } | null>(null);

  const canManage = isSuperAdmin || (role ? ['federation', 'ligue', 'club'].includes(role) : false);

  // ── Load reference data ──
  const loadRefs = useCallback(async () => {
    const [evRes, athRes, clubRes] = await Promise.all([
      supabase.from('tkd_events').select('id, title').order('title'),
      supabase.from('athletes').select('id, full_name:name').order('name'),
      supabase.from('clubs').select('id, name').order('name'),
    ]);
    if (evRes.data)   setEvents(evRes.data);
    if (athRes.data)  setAthletes(athRes.data);
    if (clubRes.data) setClubs(clubRes.data);
  }, []);

  // ── Load fees ──
  const loadFees = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('participation_fees')
        .select(`
          *,
          tkd_events!participation_fees_event_id_fkey(title),
          athletes!participation_fees_athlete_id_fkey(full_name:name),
          clubs!participation_fees_club_id_fkey(name)`)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const mapped: ParticipationFee[] = (data ?? []).map((r: any) => ({
        ...r,
        event_title:       r.tkd_events?.title ?? null,
        athlete_full_name: r.athletes?.full_name ?? null,
        club_name:         r.clubs?.name ?? null,
      }));
      setFees(mapped);
    } catch (err: any) {
      toastError(err.message ?? 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRefs();
    loadFees();
  }, [loadRefs, loadFees]);

  // ── Filtered fees ──
  const filtered = fees.filter(f => {
    const q = search.toLowerCase();
    const matchSearch = !q || f.label.toLowerCase().includes(q)
      || (f.athlete_full_name ?? '').toLowerCase().includes(q)
      || (f.event_title ?? '').toLowerCase().includes(q)
      || (f.club_name ?? '').toLowerCase().includes(q);
    const matchStatus = !filterStatus || f.payment_status === filterStatus;
    const matchEvent  = !filterEvent  || f.event_id === filterEvent;
    const matchClub   = !filterClub   || f.club_id === filterClub;
    return matchSearch && matchStatus && matchEvent && matchClub;
  });

  // ── KPI Stats ──
  const totalDue    = filtered.reduce((s, f) => s + f.amount_due, 0);
  const totalPaid   = filtered.reduce((s, f) => s + f.amount_paid, 0);
  const totalPending = filtered.filter(f => f.payment_status === 'en_attente').length;
  const totalExempt  = filtered.filter(f => f.payment_status === 'exonéré').length;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-navy-900">Gestion des frais de participation</h1>
            <p className="text-sm text-navy-500 mt-1">Suivi des frais, statuts de paiement et rapports de recouvrement</p>
          </div>
          {canManage && (
            <button
              onClick={() => setModal({ mode: 'create' })}
              className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-xl hover:bg-primary-700 transition-colors text-sm font-medium shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Nouveau frais
            </button>
          )}
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-navy-100">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center">
                <DollarSign className="w-5 h-5 text-primary-600" />
              </div>
              <span className="text-sm text-navy-500 font-medium">Total dû</span>
            </div>
            <p className="text-xl font-bold text-navy-900">{formatAmount(totalDue)}</p>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-navy-100">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-green-600" />
              </div>
              <span className="text-sm text-navy-500 font-medium">Total encaissé</span>
            </div>
            <p className="text-xl font-bold text-navy-900">{formatAmount(totalPaid)}</p>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-navy-100">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-600" />
              </div>
              <span className="text-sm text-navy-500 font-medium">En attente</span>
            </div>
            <p className="text-xl font-bold text-navy-900">{totalPending}</p>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-navy-100">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-blue-600" />
              </div>
              <span className="text-sm text-navy-500 font-medium">Exonérés</span>
            </div>
            <p className="text-xl font-bold text-navy-900">{totalExempt}</p>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl shadow-sm border border-navy-100 p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
              <input
                type="text"
                placeholder="Rechercher par libellé, athlète, événement…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
            {/* Status filter */}
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value as FeePaymentStatus | '')}
              className="px-3 py-2 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 text-navy-700"
            >
              <option value="">Tous les statuts</option>
              {ALL_STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
            </select>
            {/* Event filter */}
            <select
              value={filterEvent}
              onChange={e => setFilterEvent(e.target.value)}
              className="px-3 py-2 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 text-navy-700"
            >
              <option value="">Tous les événements</option>
              {events.map(ev => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
            </select>
            {/* Club filter */}
            <select
              value={filterClub}
              onChange={e => setFilterClub(e.target.value)}
              className="px-3 py-2 border border-navy-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 text-navy-700"
            >
              <option value="">Tous les clubs</option>
              {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl shadow-sm border border-navy-100 overflow-hidden">
          <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy-700">
              {filtered.length} frais{filtered.length !== 1 ? '' : ''}
            </h2>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-navy-400">
              <DollarSign className="w-12 h-12 mb-3 opacity-30" />
              <p className="text-sm">Aucun frais trouvé</p>
              {canManage && (
                <button
                  onClick={() => setModal({ mode: 'create' })}
                  className="mt-4 text-sm text-primary-600 hover:underline"
                >
                  Créer le premier frais
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wide">
                    <th className="px-4 py-3 text-left font-medium">Libellé</th>
                    <th className="px-4 py-3 text-left font-medium">Athlète</th>
                    <th className="px-4 py-3 text-left font-medium">Club</th>
                    <th className="px-4 py-3 text-left font-medium">Événement</th>
                    <th className="px-4 py-3 text-right font-medium">Montant dû</th>
                    <th className="px-4 py-3 text-right font-medium">Montant payé</th>
                    <th className="px-4 py-3 text-center font-medium">Statut</th>
                    <th className="px-4 py-3 text-left font-medium">Échéance</th>
                    <th className="px-4 py-3 text-center font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {filtered.map(fee => {
                    const sc = statusConfig[fee.payment_status];
                    const StatusIcon = sc.icon;
                    const balance = fee.amount_due - fee.amount_paid;
                    return (
                      <tr key={fee.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-medium text-navy-800 max-w-[200px] truncate">{fee.label}</div>
                          <div className="text-xs text-navy-400 mt-0.5">{feeTypeLabels[fee.fee_type]}</div>
                        </td>
                        <td className="px-4 py-3 text-navy-700">{fee.athlete_full_name ?? <span className="text-navy-300">—</span>}</td>
                        <td className="px-4 py-3 text-navy-700">{fee.club_name ?? <span className="text-navy-300">—</span>}</td>
                        <td className="px-4 py-3 text-navy-600 max-w-[160px] truncate">{fee.event_title ?? <span className="text-navy-300">—</span>}</td>
                        <td className="px-4 py-3 text-right font-medium text-navy-800">{formatAmount(fee.amount_due)}</td>
                        <td className="px-4 py-3 text-right">
                          <span className={`font-medium ${fee.amount_paid >= fee.amount_due ? 'text-green-700' : 'text-amber-700'}`}>
                            {formatAmount(fee.amount_paid)}
                          </span>
                          {balance > 0 && fee.payment_status !== 'exonéré' && (
                            <div className="text-xs text-red-500 mt-0.5">Reste: {formatAmount(balance)}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                            <StatusIcon className="w-3 h-3" />
                            {sc.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-navy-600 text-xs">{formatDate(fee.due_date)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => setModal({ mode: 'view', fee })}
                              className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors"
                              title="Voir"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {canManage && (
                              <>
                                <button
                                  onClick={() => setModal({ mode: 'edit', fee })}
                                  className="p-1.5 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-700 transition-colors"
                                  title="Modifier"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => setModal({ mode: 'delete', fee })}
                                  className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors"
                                  title="Supprimer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Summary by status */}
        {!loading && fees.length > 0 && (
          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
            {ALL_STATUSES.map(s => {
              const sc = statusConfig[s];
              const StatusIcon = sc.icon;
              const count = fees.filter(f => f.payment_status === s).length;
              const amount = fees.filter(f => f.payment_status === s).reduce((sum, f) => sum + f.amount_due, 0);
              return (
                <div key={s} className="bg-white rounded-2xl p-4 shadow-sm border border-navy-100">
                  <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium mb-3 ${sc.bg} ${sc.color}`}>
                    <StatusIcon className="w-3 h-3" />
                    {sc.label}
                  </div>
                  <p className="text-2xl font-bold text-navy-900">{count}</p>
                  <p className="text-xs text-navy-400 mt-1">{formatAmount(amount)}</p>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal */}
      {modal && (
        <FeeModal
          mode={modal.mode}
          fee={modal.fee}
          events={events}
          athletes={athletes}
          clubs={clubs}
          onClose={() => setModal(null)}
          onSaved={loadFees}
        />
      )}
    </div>
  );
}
