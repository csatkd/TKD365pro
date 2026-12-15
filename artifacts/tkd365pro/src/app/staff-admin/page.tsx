'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Shield, Calendar, DollarSign, Users, BarChart2, RefreshCw, Search, Plus, Edit2, Trash2, X, Save, CheckCircle2, Clock, AlertCircle, Ban, Building2, UserCog, ToggleLeft, ToggleRight, FileText } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { useStaffGuard } from '@/hooks/useStaffGuard';


// ─── Types ────────────────────────────────────────────────────────────────────

type AdminTab = 'overview' | 'events' | 'fees' | 'roles' | 'reports';

interface TkdEvent {
  id: string;
  title: string;
  event_type: string;
  event_status: string;
  event_level: string;
  date_start: string;
  date_end: string | null;
  venue: string | null;
  city: string | null;
  organizer: string | null;
  participant_limit: number;
  participants_count: number;
}

interface ParticipationFee {
  id: string;
  label: string;
  fee_type: string;
  amount_due: number;
  amount_paid: number;
  payment_status: string;
  due_date: string | null;
  paid_date: string | null;
  payment_method: string | null;
  receipt_number: string | null;
  notes: string | null;
  event_id: string | null;
  athlete_id: string | null;
  club_id: string | null;
  created_at: string;
  // joined
  event_title?: string;
  athlete_full_name?: string;
  club_name?: string;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  tkd_code: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
  club_id: string | null;
  ligue_id: string | null;
}

interface Club {
  id: string;
  name: string;
  city: string | null;
  status: string | null;
  athletes_count?: number;
}

interface OverviewStats {
  totalEvents: number;
  activeEvents: number;
  totalFeesDue: number;
  totalFeesPaid: number;
  pendingFees: number;
  totalUsers: number;
  activeUsers: number;
  totalClubs: number;
  totalAthletes: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const EVENT_STATUSES = ['brouillon', 'publié', 'en cours', 'terminé', 'annulé'];
const EVENT_TYPES = ['Kyorugi', 'Poomsae', 'Casse'];
const EVENT_LEVELS = ['Local', 'Régional', 'National', 'International'];
const FEE_STATUSES = ['en_attente', 'payé', 'exonéré', 'annulé'];
const FEE_TYPES = ['inscription_evenement', 'licence', 'affiliation_club', 'autre'];
const ROLES = ['federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre', 'athlete'];

const FEE_TYPE_LABELS: Record<string, string> = {
  inscription_evenement: 'Inscription événement',
  licence: 'Licence',
  affiliation_club: 'Affiliation club',
  autre: 'Autre',
};

const ROLE_LABELS: Record<string, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
};

const ROLE_COLORS: Record<string, string> = {
  federation: 'bg-primary-100 text-primary-700',
  ligue: 'bg-blue-100 text-blue-700',
  club: 'bg-secondary-100 text-secondary-700',
  coach: 'bg-purple-100 text-purple-700',
  arbitre: 'bg-amber-100 text-amber-700',
  maitre: 'bg-red-100 text-red-700',
  athlete: 'bg-navy-100 text-navy-700',
};

const STATUS_COLORS: Record<string, string> = {
  brouillon: 'bg-gray-100 text-gray-600',
  publié: 'bg-green-100 text-green-700',
  'en cours': 'bg-blue-100 text-blue-700',
  terminé: 'bg-navy-100 text-navy-600',
  annulé: 'bg-red-100 text-red-600',
  ouvert: 'bg-green-100 text-green-700',
};

const FEE_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  en_attente: { label: 'En attente', color: 'bg-amber-50 text-amber-700 border border-amber-200', icon: Clock },
  payé: { label: 'Payé', color: 'bg-green-50 text-green-700 border border-green-200', icon: CheckCircle2 },
  exonéré: { label: 'Exonéré', color: 'bg-blue-50 text-blue-700 border border-blue-200', icon: AlertCircle },
  annulé: { label: 'Annulé', color: 'bg-red-50 text-red-600 border border-red-200', icon: Ban },
};

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function formatAmount(n: number) {
  return `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
}

// ─── Event Form Modal ─────────────────────────────────────────────────────────

interface EventModalProps {
  event: TkdEvent | null;
  onClose: () => void;
  onSaved: () => void;
}

function EventModal({ event, onClose, onSaved }: EventModalProps) {
  const supabase = createClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: event?.title ?? '',
    event_type: event?.event_type ?? 'Kyorugi',
    event_status: event?.event_status ?? 'brouillon',
    event_level: event?.event_level ?? 'National',
    date_start: event?.date_start ?? '',
    date_end: event?.date_end ?? '',
    venue: event?.venue ?? '',
    city: event?.city ?? '',
    organizer: event?.organizer ?? '',
    participant_limit: String(event?.participant_limit ?? 0),
  });

  const handleSave = async () => {
    if (!form.title.trim() || !form.date_start) {
      toastError('Titre et date de début requis'); return;
    }
    setSaving(true);
    const payload = {
      title: form.title.trim(),
      event_type: form.event_type,
      event_status: form.event_status,
      event_level: form.event_level,
      date_start: form.date_start,
      date_end: form.date_end || null,
      venue: form.venue || null,
      city: form.city || null,
      organizer: form.organizer || null,
      participant_limit: parseInt(form.participant_limit) || 0,
    };
    const { error } = event
      ? await supabase.from('tkd_events').update(payload).eq('id', event.id)
      : await supabase.from('tkd_events').insert(payload);
    if (error) toastError('Erreur lors de la sauvegarde');
    else { toastSuccess(event ? 'Événement mis à jour' : 'Événement créé'); onSaved(); onClose(); }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 sm:p-6 border-b border-navy-100">
          <h3 className="text-lg font-700 text-navy-900">{event ? 'Modifier l\'événement' : 'Nouvel événement'}</h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"><X size={18} /></button>
        </div>
        <div className="p-5 sm:p-6 space-y-4">
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre *</label>
            <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" placeholder="Titre de l'événement" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Type</label>
              <select value={form.event_type} onChange={e => setForm(f => ({ ...f, event_type: e.target.value }))}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px] bg-white">
                {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
              <select value={form.event_status} onChange={e => setForm(f => ({ ...f, event_status: e.target.value }))}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px] bg-white">
                {EVENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau</label>
              <select value={form.event_level} onChange={e => setForm(f => ({ ...f, event_level: e.target.value }))}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px] bg-white">
                {EVENT_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Limite participants</label>
              <input type="number" value={form.participant_limit} onChange={e => setForm(f => ({ ...f, participant_limit: e.target.value }))}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date début *</label>
              <input type="date" value={form.date_start} onChange={e => setForm(f => ({ ...f, date_start: e.target.value }))}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date fin</label>
              <input type="date" value={form.date_end} onChange={e => setForm(f => ({ ...f, date_end: e.target.value }))}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu</label>
              <input value={form.venue} onChange={e => setForm(f => ({ ...f, venue: e.target.value }))}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" placeholder="Salle / complexe" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ville</label>
              <input value={form.city} onChange={e => setForm(f => ({ ...f, city: e.target.value }))}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" placeholder="Ville" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Organisateur</label>
            <input value={form.organizer} onChange={e => setForm(f => ({ ...f, organizer: e.target.value }))}
              className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" placeholder="Fédération / Ligue / Club" />
          </div>
        </div>
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 p-5 sm:p-6 border-t border-navy-100">
          <button onClick={onClose} className="w-full sm:w-auto px-4 py-3 rounded-lg border border-navy-200 text-sm font-500 text-navy-600 hover:bg-navy-50 transition-colors min-h-[48px]">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60 min-h-[48px]">
            <Save size={14} />{saving ? 'Sauvegarde...' : 'Sauvegarder'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Fee Status Modal ─────────────────────────────────────────────────────────

interface FeeStatusModalProps {
  fee: ParticipationFee;
  onClose: () => void;
  onSaved: () => void;
}

function FeeStatusModal({ fee, onClose, onSaved }: FeeStatusModalProps) {
  const supabase = createClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(fee.payment_status);
  const [amountPaid, setAmountPaid] = useState(String(fee.amount_paid));
  const [paymentMethod, setPaymentMethod] = useState(fee.payment_method ?? '');
  const [receiptNumber, setReceiptNumber] = useState(fee.receipt_number ?? '');
  const [notes, setNotes] = useState(fee.notes ?? '');

  const handleSave = async () => {
    setSaving(true);
    const { error } = await supabase.from('participation_fees').update({
      payment_status: status,
      amount_paid: parseFloat(amountPaid) || 0,
      payment_method: paymentMethod || null,
      receipt_number: receiptNumber || null,
      notes: notes || null,
      paid_date: status === 'payé' ? new Date().toISOString().split('T')[0] : fee.paid_date,
    }).eq('id', fee.id);
    if (error) toastError('Erreur lors de la mise à jour');
    else { toastSuccess('Frais mis à jour'); onSaved(); onClose(); }
    setSaving(false);
  };

  const cfg = FEE_STATUS_CONFIG[status] ?? FEE_STATUS_CONFIG['en_attente'];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 sm:p-6 border-b border-navy-100">
          <h3 className="text-lg font-700 text-navy-900">Modifier le statut du frais</h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"><X size={18} /></button>
        </div>
        <div className="p-5 sm:p-6 space-y-4">
          <div className="p-3 rounded-xl bg-navy-50 border border-navy-100">
            <p className="text-sm font-600 text-navy-800">{fee.label}</p>
            <p className="text-xs text-navy-500 mt-0.5">{FEE_TYPE_LABELS[fee.fee_type] ?? fee.fee_type} — Dû: {formatAmount(fee.amount_due)}</p>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut de paiement</label>
            <div className="grid grid-cols-2 gap-2">
              {FEE_STATUSES.map(s => {
                const c = FEE_STATUS_CONFIG[s];
                const Icon = c.icon;
                return (
                  <button key={s} onClick={() => setStatus(s)}
                    className={`flex items-center gap-2 px-3 py-3 rounded-lg border text-sm font-500 transition-all min-h-[48px] ${status === s ? c.color + ' ring-2 ring-offset-1 ring-primary-400' : 'border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                    <Icon size={14} />{c.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Montant payé (FCFA)</label>
            <input type="number" step="0.01" value={amountPaid} onChange={e => setAmountPaid(e.target.value)}
              className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Mode de paiement</label>
              <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px] bg-white">
                <option value="">—</option>
                {['Virement bancaire', 'Espèces', 'Chèque', 'Carte bancaire'].map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">N° reçu</label>
              <input value={receiptNumber} onChange={e => setReceiptNumber(e.target.value)}
                className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" placeholder="REF-0001" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
              className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
          </div>
        </div>
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 p-5 sm:p-6 border-t border-navy-100">
          <button onClick={onClose} className="w-full sm:w-auto px-4 py-3 rounded-lg border border-navy-200 text-sm font-500 text-navy-600 hover:bg-navy-50 transition-colors min-h-[48px]">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60 min-h-[48px]">
            <Save size={14} />{saving ? 'Sauvegarde...' : 'Mettre à jour'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffAdminPage() {
  const { role, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'maitre']);
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);

  // Data
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [fees, setFees] = useState<ParticipationFee[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [stats, setStats] = useState<OverviewStats>({
    totalEvents: 0, activeEvents: 0, totalFeesDue: 0, totalFeesPaid: 0,
    pendingFees: 0, totalUsers: 0, activeUsers: 0, totalClubs: 0, totalAthletes: 0,
  });

  // Filters
  const [eventSearch, setEventSearch] = useState('');
  const [eventStatusFilter, setEventStatusFilter] = useState('');
  const [feeSearch, setFeeSearch] = useState('');
  const [feeStatusFilter, setFeeStatusFilter] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');

  // Modals
  const [eventModal, setEventModal] = useState<{ open: boolean; editing: TkdEvent | null }>({ open: false, editing: null });
  const [feeModal, setFeeModal] = useState<{ open: boolean; fee: ParticipationFee | null }>({ open: false, fee: null });
  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; type: string; id: string; name: string }>({ open: false, type: '', id: '', name: '' });

  const isFedStaff = isSuperAdmin || role === 'federation' || role === 'ligue';

  // ─── Fetch Overview Stats ────────────────────────────────────────────────

  const fetchStats = useCallback(async () => {
    const [evRes, feesRes, usersRes, clubsRes, athRes] = await Promise.all([
      supabase.from('tkd_events').select('id, event_status'),
      supabase.from('participation_fees').select('amount_due, amount_paid, payment_status'),
      supabase.from('user_profiles').select('id, is_active'),
      supabase.from('clubs').select('id'),
      supabase.from('user_profiles').select('id').eq('role', 'athlete'),
    ]);
    const evData = (evRes.data ?? []) as Pick<TkdEvent, 'event_status'>[];
    const feesData = (feesRes.data ?? []) as Pick<ParticipationFee, 'amount_due' | 'amount_paid' | 'payment_status'>[];
    const usersData = (usersRes.data ?? []) as Pick<UserProfile, 'is_active'>[];
    setStats({
      totalEvents: evData.length,
      activeEvents: evData.filter(e => e.event_status === 'en cours' || e.event_status === 'publié').length,
      totalFeesDue: feesData.reduce((s, f) => s + (f.amount_due ?? 0), 0),
      totalFeesPaid: feesData.reduce((s, f) => s + (f.amount_paid ?? 0), 0),
      pendingFees: feesData.filter(f => f.payment_status === 'en_attente').length,
      totalUsers: usersData.length,
      activeUsers: usersData.filter(u => u.is_active).length,
      totalClubs: clubsRes.data?.length ?? 0,
      totalAthletes: athRes.data?.length ?? 0,
    });
  }, [supabase]);

  // ─── Fetch Events ────────────────────────────────────────────────────────

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('tkd_events').select('*').order('date_start', { ascending: false }).limit(100);
    if (error) toastError('Erreur chargement événements');
    else setEvents(data ?? []);
    setLoading(false);
  }, [supabase, toastError]);

  // ─── Fetch Fees ──────────────────────────────────────────────────────────

  const fetchFees = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('participation_fees')
      .select(`*, tkd_events!participation_fees_event_id_fkey(title), athletes!participation_fees_athlete_id_fkey(full_name:name), clubs!participation_fees_club_id_fkey(name)`)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) toastError('Erreur chargement frais');
    else {
      setFees((data ?? []).map((f: any) => ({
        ...f,
        event_title: f.tkd_events?.title ?? null,
        athlete_full_name: f.athletes?.full_name ?? null,
        club_name: f.clubs?.name ?? null,
      })));
    }
    setLoading(false);
  }, [supabase, toastError]);

  // ─── Fetch Users ─────────────────────────────────────────────────────────

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, email, full_name, tkd_code, role, is_active, created_at, club_id, ligue_id')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) toastError('Erreur chargement utilisateurs');
    else setUsers(data ?? []);
    setLoading(false);
  }, [supabase, toastError]);

  // ─── Fetch Clubs ─────────────────────────────────────────────────────────

  const fetchClubs = useCallback(async () => {
    const { data } = await supabase.from('clubs').select('id, name, city, status').order('name').limit(100);
    setClubs(data ?? []);
  }, [supabase]);

  useEffect(() => { fetchStats(); fetchClubs(); }, [fetchStats, fetchClubs]);

  useEffect(() => {
    if (activeTab === 'events') fetchEvents();
    else if (activeTab === 'fees') fetchFees();
    else if (activeTab === 'roles') fetchUsers();
    else if (activeTab === 'reports') { fetchEvents(); fetchFees(); fetchUsers(); }
  }, [activeTab, fetchEvents, fetchFees, fetchUsers]);

  // ─── Delete Handlers ─────────────────────────────────────────────────────

  const handleDelete = async () => {
    const { type, id } = deleteConfirm;
    let error = null;
    if (type === 'event') ({ error } = await supabase.from('tkd_events').delete().eq('id', id));
    else if (type === 'fee') ({ error } = await supabase.from('participation_fees').delete().eq('id', id));
    if (error) toastError('Erreur suppression');
    else {
      toastSuccess('Supprimé avec succès');
      if (type === 'event') { fetchEvents(); fetchStats(); }
      else if (type === 'fee') { fetchFees(); fetchStats(); }
    }
    setDeleteConfirm({ open: false, type: '', id: '', name: '' });
  };

  // ─── Toggle User Active ───────────────────────────────────────────────────

  const toggleUserActive = async (u: UserProfile) => {
    const { error } = await supabase.from('user_profiles').update({ is_active: !u.is_active }).eq('id', u.id);
    if (error) toastError('Erreur mise à jour');
    else { toastSuccess(u.is_active ? 'Utilisateur désactivé' : 'Utilisateur activé'); fetchUsers(); fetchStats(); }
  };

  // ─── Update User Role ─────────────────────────────────────────────────────

  const updateUserRole = async (userId: string, newRole: string) => {
    const { error } = await supabase.from('user_profiles').update({ role: newRole }).eq('id', userId);
    if (error) toastError('Erreur mise à jour du rôle');
    else { toastSuccess('Rôle mis à jour'); fetchUsers(); }
  };

  // ─── Filtered Data ────────────────────────────────────────────────────────

  const filteredEvents = events.filter(e => {
    const matchSearch = !eventSearch || e.title.toLowerCase().includes(eventSearch.toLowerCase()) || (e.city ?? '').toLowerCase().includes(eventSearch.toLowerCase());
    const matchStatus = !eventStatusFilter || e.event_status === eventStatusFilter;
    return matchSearch && matchStatus;
  });

  const filteredFees = fees.filter(f => {
    const matchSearch = !feeSearch || f.label.toLowerCase().includes(feeSearch.toLowerCase()) || (f.event_title ?? '').toLowerCase().includes(feeSearch.toLowerCase()) || (f.club_name ?? '').toLowerCase().includes(feeSearch.toLowerCase());
    const matchStatus = !feeStatusFilter || f.payment_status === feeStatusFilter;
    return matchSearch && matchStatus;
  });

  const filteredUsers = users.filter(u => {
    const matchSearch = !userSearch || (u.full_name ?? '').toLowerCase().includes(userSearch.toLowerCase()) || u.email.toLowerCase().includes(userSearch.toLowerCase()) || (u.tkd_code ?? '').toLowerCase().includes(userSearch.toLowerCase());
    const matchRole = !userRoleFilter || u.role === userRoleFilter;
    return matchSearch && matchRole;
  });

  // ─── Report Aggregates ────────────────────────────────────────────────────

  const feesByStatus = FEE_STATUSES.map(s => ({
    status: s,
    label: FEE_STATUS_CONFIG[s]?.label ?? s,
    count: fees.filter(f => f.payment_status === s).length,
    amount: fees.filter(f => f.payment_status === s).reduce((sum, f) => sum + f.amount_due, 0),
  }));

  const usersByRole = ROLES.map(r => ({
    role: r,
    label: ROLE_LABELS[r] ?? r,
    count: users.filter(u => u.role === r).length,
    active: users.filter(u => u.role === r && u.is_active).length,
  }));

  const eventsByStatus = EVENT_STATUSES.map(s => ({
    status: s,
    count: events.filter(e => e.event_status === s).length,
  }));

  const tabs: { key: AdminTab; label: string; icon: React.ElementType }[] = [
    { key: 'overview', label: 'Vue d\'ensemble', icon: BarChart2 },
    { key: 'events', label: 'Événements', icon: Calendar },
    { key: 'fees', label: 'Frais', icon: DollarSign },
    { key: 'roles', label: 'Rôles & Utilisateurs', icon: UserCog },
    { key: 'reports', label: 'Rapports de surveillance', icon: FileText },
  ];

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-navy-500">Vérification des accès…</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="bg-white rounded-2xl border border-red-200 p-8 max-w-sm text-center">
          <Shield size={32} className="text-red-400 mx-auto mb-3" />
          <h2 className="font-700 text-navy-800 mb-1">Accès restreint</h2>
          <p className="text-sm text-navy-500">Cette page est réservée au personnel fédéral (Fédération, Ligue, Maître).</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-navy-50 via-white to-primary-50/20">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
                <Shield size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-800 text-navy-900">Administration Staff Fédération</h1>
                <p className="text-sm text-navy-500">Gestion centralisée — événements, frais, rôles et surveillance</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => { fetchStats(); if (activeTab === 'events') fetchEvents(); else if (activeTab === 'fees') fetchFees(); else if (activeTab === 'roles') fetchUsers(); }}
              className="flex items-center gap-2 px-4 py-2 rounded-lg border border-navy-200 text-sm font-500 text-navy-600 hover:bg-navy-50 transition-colors">
              <RefreshCw size={14} />Actualiser
            </button>
            {!isFedStaff && (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-600 text-amber-700">
                <AlertCircle size={13} />Accès limité
              </span>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 p-1 bg-navy-100/60 rounded-xl mb-8 overflow-x-auto scrollbar-none">
          {tabs.map(tab => {
            const Icon = tab.icon;
            return (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 rounded-lg text-sm font-600 whitespace-nowrap transition-all min-h-[44px] ${activeTab === tab.key ? 'bg-white text-primary-700 shadow-sm' : 'text-navy-600 hover:text-navy-900 hover:bg-white/50'}`}>
                <Icon size={15} /><span className="hidden sm:inline">{tab.label}</span><span className="sm:hidden">{tab.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>

        {/* ── OVERVIEW TAB ── */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* KPI Grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              {[
                { label: 'Événements actifs', value: stats.activeEvents, total: stats.totalEvents, icon: Calendar, color: 'text-primary-600', bg: 'bg-primary-50', border: 'border-primary-100' },
                { label: 'Frais encaissés', value: formatAmount(stats.totalFeesPaid), total: `/ ${formatAmount(stats.totalFeesDue)}`, icon: DollarSign, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-100' },
                { label: 'Frais en attente', value: stats.pendingFees, total: 'dossiers', icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-100' },
                { label: 'Utilisateurs actifs', value: stats.activeUsers, total: `/ ${stats.totalUsers}`, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-100' },
                { label: 'Clubs & Athlètes', value: stats.totalClubs, total: `clubs · ${stats.totalAthletes} athlètes`, icon: Building2, color: 'text-secondary-600', bg: 'bg-secondary-50', border: 'border-secondary-100' },
              ].map((kpi, i) => {
                const Icon = kpi.icon;
                return (
                  <div key={i} className={`p-5 rounded-2xl border ${kpi.border} ${kpi.bg}`}>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 bg-white/70`}>
                      <Icon size={18} className={kpi.color} />
                    </div>
                    <p className={`text-2xl font-800 ${kpi.color}`}>{kpi.value}</p>
                    <p className="text-xs text-navy-500 mt-0.5">{kpi.total}</p>
                    <p className="text-xs font-600 text-navy-700 mt-1">{kpi.label}</p>
                  </div>
                );
              })}
            </div>

            {/* Quick summaries */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Events by status */}
              <div className="bg-white rounded-2xl border border-navy-100 p-5 card-shadow">
                <h3 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2"><Calendar size={15} className="text-primary-500" />Événements par statut</h3>
                <div className="space-y-2">
                  {eventsByStatus.filter(e => e.count > 0).map(e => (
                    <div key={e.status} className="flex items-center justify-between">
                      <span className={`text-xs font-600 px-2.5 py-1 rounded-full ${STATUS_COLORS[e.status] ?? 'bg-gray-100 text-gray-600'}`}>{e.status}</span>
                      <span className="text-sm font-700 text-navy-800">{e.count}</span>
                    </div>
                  ))}
                  {eventsByStatus.every(e => e.count === 0) && <p className="text-xs text-navy-400 text-center py-4">Aucun événement</p>}
                </div>
              </div>

              {/* Fees by status */}
              <div className="bg-white rounded-2xl border border-navy-100 p-5 card-shadow">
                <h3 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2"><DollarSign size={15} className="text-green-500" />Frais par statut</h3>
                <div className="space-y-2">
                  {feesByStatus.map(f => {
                    const cfg = FEE_STATUS_CONFIG[f.status];
                    const Icon = cfg?.icon ?? Clock;
                    return (
                      <div key={f.status} className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Icon size={13} className={cfg?.color?.split(' ')[0] ?? 'text-navy-500'} />
                          <span className="text-xs font-500 text-navy-700">{f.label}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-700 text-navy-800">{f.count}</span>
                          <span className="text-xs text-navy-400 ml-1">({formatAmount(f.amount)})</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Users by role */}
              <div className="bg-white rounded-2xl border border-navy-100 p-5 card-shadow">
                <h3 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2"><Users size={15} className="text-blue-500" />Utilisateurs par rôle</h3>
                <div className="space-y-2">
                  {usersByRole.filter(r => r.count > 0).map(r => (
                    <div key={r.role} className="flex items-center justify-between">
                      <span className={`text-xs font-600 px-2.5 py-1 rounded-full ${ROLE_COLORS[r.role] ?? 'bg-gray-100 text-gray-600'}`}>{r.label}</span>
                      <span className="text-xs text-navy-500">{r.active}/{r.count} actifs</span>
                    </div>
                  ))}
                  {usersByRole.every(r => r.count === 0) && <p className="text-xs text-navy-400 text-center py-4">Aucun utilisateur</p>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── EVENTS TAB ── */}
        {activeTab === 'events' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input value={eventSearch} onChange={e => setEventSearch(e.target.value)}
                  placeholder="Rechercher un événement..." className="w-full pl-9 pr-4 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" />
              </div>
              <select value={eventStatusFilter} onChange={e => setEventStatusFilter(e.target.value)}
                className="px-3 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[48px]">
                <option value="">Tous les statuts</option>
                {EVENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              {isFedStaff && (
                <button onClick={() => setEventModal({ open: true, editing: null })}
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all shrink-0 min-h-[48px]">
                  <Plus size={15} />Nouvel événement
                </button>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow">
              {loading ? (
                <div className="flex items-center justify-center py-16"><RefreshCw size={20} className="animate-spin text-primary-500" /></div>
              ) : filteredEvents.length === 0 ? (
                <div className="text-center py-16 text-navy-400"><Calendar size={32} className="mx-auto mb-3 opacity-40" /><p className="text-sm">Aucun événement trouvé</p></div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px]">
                    <thead className="bg-navy-50 border-b border-navy-100">
                      <tr>
                        {['Titre', 'Type', 'Niveau', 'Statut', 'Date début', 'Ville', 'Participants', 'Actions'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredEvents.map(ev => (
                        <tr key={ev.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <p className="text-sm font-600 text-navy-800 max-w-[200px] truncate">{ev.title}</p>
                            {ev.organizer && <p className="text-xs text-navy-400">{ev.organizer}</p>}
                          </td>
                          <td className="px-4 py-3 text-xs text-navy-600">{ev.event_type}</td>
                          <td className="px-4 py-3 text-xs text-navy-600">{ev.event_level}</td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-600 px-2.5 py-1 rounded-full ${STATUS_COLORS[ev.event_status] ?? 'bg-gray-100 text-gray-600'}`}>{ev.event_status}</span>
                          </td>
                          <td className="px-4 py-3 text-xs text-navy-600">{formatDate(ev.date_start)}</td>
                          <td className="px-4 py-3 text-xs text-navy-600">{ev.city ?? '—'}</td>
                          <td className="px-4 py-3 text-xs text-navy-600">{ev.participants_count ?? 0} / {ev.participant_limit}</td>
                          <td className="px-4 py-3">
                            {isFedStaff && (
                              <div className="flex items-center gap-1">
                                <button onClick={() => setEventModal({ open: true, editing: ev })}
                                  className="p-2 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"><Edit2 size={14} /></button>
                                <button onClick={() => setDeleteConfirm({ open: true, type: 'event', id: ev.id, name: ev.title })}
                                  className="p-2 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"><Trash2 size={14} /></button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── FEES TAB ── */}
        {activeTab === 'fees' && (
          <div className="space-y-5">
            {/* KPI row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {feesByStatus.map(f => {
                const cfg = FEE_STATUS_CONFIG[f.status];
                const Icon = cfg?.icon ?? Clock;
                return (
                  <div key={f.status} className={`p-4 rounded-xl border ${cfg?.color ?? ''}`}>
                    <div className="flex items-center gap-2 mb-2">
                      <Icon size={15} />
                      <span className="text-xs font-600">{cfg?.label ?? f.status}</span>
                    </div>
                    <p className="text-xl font-800">{f.count}</p>
                    <p className="text-xs opacity-80">{formatAmount(f.amount)}</p>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input value={feeSearch} onChange={e => setFeeSearch(e.target.value)}
                  placeholder="Rechercher un frais..." className="w-full pl-9 pr-4 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" />
              </div>
              <select value={feeStatusFilter} onChange={e => setFeeStatusFilter(e.target.value)}
                className="px-3 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[48px]">
                <option value="">Tous les statuts</option>
                {FEE_STATUSES.map(s => <option key={s} value={s}>{FEE_STATUS_CONFIG[s]?.label ?? s}</option>)}
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow">
              {loading ? (
                <div className="flex items-center justify-center py-16"><RefreshCw size={20} className="animate-spin text-primary-500" /></div>
              ) : filteredFees.length === 0 ? (
                <div className="text-center py-16 text-navy-400"><DollarSign size={32} className="mx-auto mb-3 opacity-40" /><p className="text-sm">Aucun frais trouvé</p></div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px]">
                    <thead className="bg-navy-50 border-b border-navy-100">
                      <tr>
                        {['Libellé', 'Type', 'Événement', 'Club', 'Dû', 'Payé', 'Statut', 'Échéance', 'Actions'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredFees.map(fee => {
                        const cfg = FEE_STATUS_CONFIG[fee.payment_status];
                        const Icon = cfg?.icon ?? Clock;
                        return (
                          <tr key={fee.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-4 py-3">
                              <p className="text-sm font-600 text-navy-800 max-w-[160px] truncate">{fee.label}</p>
                            </td>
                            <td className="px-4 py-3 text-xs text-navy-600">{FEE_TYPE_LABELS[fee.fee_type] ?? fee.fee_type}</td>
                            <td className="px-4 py-3 text-xs text-navy-600 max-w-[140px] truncate">{fee.event_title ?? '—'}</td>
                            <td className="px-4 py-3 text-xs text-navy-600">{fee.club_name ?? '—'}</td>
                            <td className="px-4 py-3 text-xs font-600 text-navy-800">{formatAmount(fee.amount_due)}</td>
                            <td className="px-4 py-3 text-xs font-600 text-green-700">{formatAmount(fee.amount_paid)}</td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1 text-xs font-600 px-2.5 py-1 rounded-full ${cfg?.color ?? 'bg-gray-100 text-gray-600'}`}>
                                <Icon size={11} />{cfg?.label ?? fee.payment_status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs text-navy-600">{formatDate(fee.due_date)}</td>
                            <td className="px-4 py-3">
                              {isFedStaff && (
                                <div className="flex items-center gap-1">
                                  <button onClick={() => setFeeModal({ open: true, fee })}
                                    className="p-2 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"><Edit2 size={14} /></button>
                                  <button onClick={() => setDeleteConfirm({ open: true, type: 'fee', id: fee.id, name: fee.label })}
                                    className="p-2 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"><Trash2 size={14} /></button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── ROLES TAB ── */}
        {activeTab === 'roles' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input value={userSearch} onChange={e => setUserSearch(e.target.value)}
                  placeholder="Rechercher un utilisateur..." className="w-full pl-9 pr-4 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]" />
              </div>
              <select value={userRoleFilter} onChange={e => setUserRoleFilter(e.target.value)}
                className="px-3 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[48px]">
                <option value="">Tous les rôles</option>
                {ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow">
              {loading ? (
                <div className="flex items-center justify-center py-16"><RefreshCw size={20} className="animate-spin text-primary-500" /></div>
              ) : filteredUsers.length === 0 ? (
                <div className="text-center py-16 text-navy-400"><Users size={32} className="mx-auto mb-3 opacity-40" /><p className="text-sm">Aucun utilisateur trouvé</p></div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-navy-50 border-b border-navy-100">
                      <tr>
                        {['Utilisateur', 'Code TKD', 'Rôle actuel', 'Modifier le rôle', 'Statut', 'Inscrit le', 'Actions'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredUsers.map(u => (
                        <tr key={u.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <p className="text-sm font-600 text-navy-800">{u.full_name ?? '—'}</p>
                            <p className="text-xs text-navy-400">{u.email}</p>
                          </td>
                          <td className="px-4 py-3 text-xs font-mono text-navy-600">{u.tkd_code ?? '—'}</td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-600 px-2.5 py-1 rounded-full ${ROLE_COLORS[u.role] ?? 'bg-gray-100 text-gray-600'}`}>{ROLE_LABELS[u.role] ?? u.role}</span>
                          </td>
                          <td className="px-4 py-3">
                            {isFedStaff ? (
                              <select value={u.role} onChange={e => updateUserRole(u.id, e.target.value)}
                                className="px-2.5 py-1.5 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[48px]">
                                {ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                              </select>
                            ) : (
                              <span className="text-xs text-navy-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-600 px-2.5 py-1 rounded-full ${u.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                              {u.is_active ? 'Actif' : 'Inactif'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-navy-500">{formatDate(u.created_at)}</td>
                          <td className="px-4 py-3">
                            {isFedStaff && (
                              <button onClick={() => toggleUserActive(u)}
                                className={`p-2 rounded-lg transition-colors ${u.is_active ? 'hover:bg-red-50 text-navy-400 hover:text-red-600' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}
                                title={u.is_active ? 'Désactiver' : 'Activer'}>
                                {u.is_active ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── REPORTS TAB ── */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Events oversight */}
              <div className="bg-white rounded-2xl border border-navy-100 p-6 card-shadow">
                <h3 className="text-base font-700 text-navy-900 mb-4 flex items-center gap-2">
                  <Calendar size={16} className="text-primary-500" />Surveillance des événements
                </h3>
                <div className="space-y-3">
                  {EVENT_STATUSES.map(s => {
                    const count = events.filter(e => e.event_status === s).length;
                    const pct = events.length > 0 ? Math.round((count / events.length) * 100) : 0;
                    return (
                      <div key={s}>
                        <div className="flex items-center justify-between mb-1">
                          <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${STATUS_COLORS[s] ?? 'bg-gray-100 text-gray-600'}`}>{s}</span>
                          <span className="text-xs font-700 text-navy-700">{count} ({pct}%)</span>
                        </div>
                        <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                          <div className="h-full bg-primary-400 rounded-full transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  {events.length === 0 && <p className="text-xs text-navy-400 text-center py-4">Aucune donnée disponible</p>}
                </div>
              </div>

              {/* Fees oversight */}
              <div className="bg-white rounded-2xl border border-navy-100 p-6 card-shadow">
                <h3 className="text-base font-700 text-navy-900 mb-4 flex items-center gap-2">
                  <DollarSign size={16} className="text-green-500" />Recouvrement des frais
                </h3>
                <div className="space-y-3">
                  {feesByStatus.map(f => {
                    const cfg = FEE_STATUS_CONFIG[f.status];
                    const Icon = cfg?.icon ?? Clock;
                    const pct = fees.length > 0 ? Math.round((f.count / fees.length) * 100) : 0;
                    return (
                      <div key={f.status}>
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1.5">
                            <Icon size={12} className="text-navy-500" />
                            <span className="text-xs font-600 text-navy-700">{f.label}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-xs font-700 text-navy-800">{f.count}</span>
                            <span className="text-xs text-navy-400 ml-1">{formatAmount(f.amount)}</span>
                          </div>
                        </div>
                        <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                          <div className="h-full bg-green-400 rounded-full transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  {fees.length === 0 && <p className="text-xs text-navy-400 text-center py-4">Aucune donnée disponible</p>}
                </div>
                <div className="mt-4 pt-4 border-t border-navy-100">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-600 text-navy-600">Taux de recouvrement</span>
                    <span className="text-sm font-800 text-green-700">
                      {stats.totalFeesDue > 0 ? Math.round((stats.totalFeesPaid / stats.totalFeesDue) * 100) : 0}%
                    </span>
                  </div>
                  <div className="h-2 bg-navy-100 rounded-full overflow-hidden mt-1.5">
                    <div className="h-full bg-green-500 rounded-full transition-all"
                      style={{ width: `${stats.totalFeesDue > 0 ? Math.round((stats.totalFeesPaid / stats.totalFeesDue) * 100) : 0}%` }} />
                  </div>
                </div>
              </div>

              {/* Users by role */}
              <div className="bg-white rounded-2xl border border-navy-100 p-6 card-shadow">
                <h3 className="text-base font-700 text-navy-900 mb-4 flex items-center gap-2">
                  <Users size={16} className="text-blue-500" />Répartition des utilisateurs
                </h3>
                <div className="space-y-3">
                  {usersByRole.filter(r => r.count > 0).map(r => {
                    const pct = users.length > 0 ? Math.round((r.count / users.length) * 100) : 0;
                    return (
                      <div key={r.role}>
                        <div className="flex items-center justify-between mb-1">
                          <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${ROLE_COLORS[r.role] ?? 'bg-gray-100 text-gray-600'}`}>{r.label}</span>
                          <span className="text-xs font-700 text-navy-800">{r.count} <span className="text-navy-400 font-400">({r.active} actifs)</span></span>
                        </div>
                        <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-400 rounded-full transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  {usersByRole.every(r => r.count === 0) && <p className="text-xs text-navy-400 text-center py-4">Aucune donnée disponible</p>}
                </div>
              </div>

              {/* Clubs overview */}
              <div className="bg-white rounded-2xl border border-navy-100 p-6 card-shadow">
                <h3 className="text-base font-700 text-navy-900 mb-4 flex items-center gap-2">
                  <Building2 size={16} className="text-secondary-500" />Clubs enregistrés
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {clubs.length === 0 ? (
                    <p className="text-xs text-navy-400 text-center py-4">Aucun club disponible</p>
                  ) : clubs.map(c => (
                    <div key={c.id} className="flex items-center justify-between py-2 border-b border-navy-50 last:border-0">
                      <div>
                        <p className="text-sm font-600 text-navy-800">{c.name}</p>
                        {c.city && <p className="text-xs text-navy-400">{c.city}</p>}
                      </div>
                      <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${c.status === 'actif' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                        {c.status ?? 'N/A'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ── Event Modal ── */}
      {eventModal.open && (
        <EventModal event={eventModal.editing} onClose={() => setEventModal({ open: false, editing: null })} onSaved={() => { fetchEvents(); fetchStats(); }} />
      )}

      {/* ── Fee Status Modal ── */}
      {feeModal.open && feeModal.fee && (
        <FeeStatusModal fee={feeModal.fee} onClose={() => setFeeModal({ open: false, fee: null })} onSaved={() => { fetchFees(); fetchStats(); }} />
      )}

      {/* ── Delete Confirm ── */}
      {deleteConfirm.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
                <AlertCircle size={20} className="text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-700 text-navy-900">Confirmer la suppression</h3>
                <p className="text-xs text-navy-500">Cette action est irréversible</p>
              </div>
            </div>
            <p className="text-sm text-navy-700 mb-6">Supprimer <span className="font-600">"{deleteConfirm.name}"</span> ?</p>
            <div className="flex items-center justify-end gap-3">
              <button onClick={() => setDeleteConfirm({ open: false, type: '', id: '', name: '' })}
                className="px-4 py-2 rounded-lg border border-navy-200 text-sm font-500 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
              <button onClick={handleDelete}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-600 hover:bg-red-700 transition-colors">Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
