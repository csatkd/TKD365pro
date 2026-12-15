'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Plus, Search, RefreshCw, Edit2, Trash2, Calendar, Users, MapPin, Loader2, Trophy, Save, ArrowLeft, Swords, Star, Zap, CheckCircle2, Clock, Globe, Send, BarChart2, TrendingUp,  } from 'lucide-react';
import Link from '@/lib/next-compat/link';

// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';
type ActiveTab = 'list' | 'form' | 'schedule';

interface Competition {
  id: string;
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string;
  date_end: string;
  location: string;
  city: string;
  capacity: number;
  athlete_limit: number | null;
  registration_deadline: string;
  organizer: string;
  organizer_level: string;
  level: string;
  published: boolean;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  entry_fee: number;
}

interface CompForm {
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string;
  date_end: string;
  location: string;
  city: string;
  capacity: number;
  athlete_limit: number | '';
  registration_deadline: string;
  organizer: string;
  organizer_level: string;
  level: string;
  entry_fee: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const COMP_TYPES: CompType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const COMP_STATUSES: CompStatus[] = ['à venir', 'en cours', 'terminée'];
const LEVELS = ['Régional', 'National', 'International'];
const ORGANIZER_LEVELS = ['Fédération', 'Ligue', 'Club'];

const COMP_TYPE_CONFIG: Record<CompType, { label: string; color: string; bg: string; border: string; icon: React.ElementType; accent: string }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: Swords, accent: 'bg-red-600' },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: Star, accent: 'bg-violet-600' },
  Casse:   { label: 'Casse',   color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: Zap, accent: 'bg-amber-500' },
};

const STATUS_CONFIG: Record<CompStatus, { label: string; color: string }> = {
  'à venir':  { label: 'À venir',   color: 'text-blue-700 bg-blue-50 border-blue-200' },
  'en cours': { label: 'En cours',  color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  'terminée': { label: 'Terminée',  color: 'text-slate-600 bg-slate-100 border-slate-200' },
};

const EMPTY_FORM: CompForm = {
  name: '',
  comp_type: 'Kyorugi',
  status: 'à venir',
  date_start: '',
  date_end: '',
  location: '',
  city: '',
  capacity: 100,
  athlete_limit: '',
  registration_deadline: '',
  organizer: '',
  organizer_level: 'Fédération',
  level: 'National',
  entry_fee: 0,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d: string) {
  if (!d) return '—';
  const parts = d.split('-');
  if (parts.length !== 3) return d;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function daysUntil(d: string): number {
  if (!d) return 0;
  const diff = new Date(d).getTime() - Date.now();
  return Math.ceil(diff / 86400000);
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function TypeBadge({ type }: { type: CompType }) {
  const cfg = COMP_TYPE_CONFIG[type];
  const Ic = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      <Ic className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function StatusBadge({ status }: { status: CompStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG['à venir'];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

// ─── Delete Modal ─────────────────────────────────────────────────────────────

function DeleteModal({ competition, onConfirm, onCancel, loading }: {
  competition: Competition; onConfirm: () => void; onCancel: () => void; loading: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
            <Trash2 className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">Supprimer la compétition</h3>
            <p className="text-sm text-slate-500">Cette action est irréversible.</p>
          </div>
        </div>
        <p className="text-sm text-slate-700 mb-6">
          Voulez-vous vraiment supprimer <span className="font-semibold">«&nbsp;{competition.name}&nbsp;»</span> ?
        </p>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 transition-colors">
            Annuler
          </button>
          <button onClick={onConfirm} disabled={loading}
            className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-60 transition-colors flex items-center gap-2">
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Sync Confirm Modal ───────────────────────────────────────────────────────

function SyncModal({ competition, onConfirm, onCancel, loading }: {
  competition: Competition; onConfirm: () => void; onCancel: () => void; loading: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
            <Send className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">Synchroniser vers le tableau de bord fédéral</h3>
            <p className="text-sm text-slate-500">Publication de la compétition.</p>
          </div>
        </div>
        <p className="text-sm text-slate-700 mb-2">
          Publier <span className="font-semibold">«&nbsp;{competition.name}&nbsp;»</span> sur le tableau de bord fédéral ?
        </p>
        <p className="text-xs text-slate-500 mb-6">
          La compétition sera visible par tous les clubs et athlètes affiliés.
        </p>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 transition-colors">
            Annuler
          </button>
          <button onClick={onConfirm} disabled={loading}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors flex items-center gap-2">
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <Send className="w-4 h-4" />
            Publier & Synchroniser
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Competition Form ─────────────────────────────────────────────────────────

function CompetitionForm({ initial, onSave, onCancel, saving }: {
  initial: CompForm; onSave: (form: CompForm) => void; onCancel: () => void; saving: boolean;
}) {
  const [form, setForm] = useState<CompForm>(initial);

  function set<K extends keyof CompForm>(key: K, value: CompForm[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave(form);
  }

  const isEdit = !!initial.name;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
        <button type="button" onClick={onCancel} className="p-2 rounded-lg hover:bg-slate-100 transition-colors">
          <ArrowLeft className="w-4 h-4 text-slate-600" />
        </button>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {isEdit ? 'Modifier la compétition' : 'Nouvelle compétition'}
          </h2>
          <p className="text-sm text-slate-500">Remplissez les informations de la compétition</p>
        </div>
      </div>

      {/* Type selector — visual cards */}
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-2">Type de compétition <span className="text-red-500">*</span></label>
        <div className="grid grid-cols-3 gap-3">
          {COMP_TYPES.map(t => {
            const cfg = COMP_TYPE_CONFIG[t];
            const Ic = cfg.icon;
            const selected = form.comp_type === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => set('comp_type', t)}
                className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
                  selected ? `${cfg.bg} ${cfg.border} ${cfg.color} shadow-sm` : 'border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Ic className="w-6 h-6" />
                <span className="text-sm font-semibold">{cfg.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Informations générales */}
      <div className="bg-slate-50 rounded-xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Informations générales</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">Nom de la compétition <span className="text-red-500">*</span></label>
            <input
              required
              value={form.name}
              onChange={e => set('name', e.target.value)}
              placeholder="Ex: Championnat National Kyorugi 2026"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Statut</label>
            <select value={form.status} onChange={e => set('status', e.target.value as CompStatus)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              {COMP_STATUSES.map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Niveau</label>
            <select value={form.level} onChange={e => set('level', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Niveau organisateur</label>
            <select value={form.organizer_level} onChange={e => set('organizer_level', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              {ORGANIZER_LEVELS.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Organisateur</label>
            <input value={form.organizer} onChange={e => set('organizer', e.target.value)}
              placeholder="Ex: Fédération Ivoirienne de Taekwondo (FITKD)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
        </div>
      </div>

      {/* Dates & Lieu */}
      <div className="bg-slate-50 rounded-xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Dates & Lieu</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Date de début <span className="text-red-500">*</span></label>
            <input required type="date" value={form.date_start} onChange={e => set('date_start', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Date de fin</label>
            <input type="date" value={form.date_end} onChange={e => set('date_end', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Clôture inscriptions</label>
            <input type="date" value={form.registration_deadline} onChange={e => set('registration_deadline', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">Lieu / Salle <span className="text-red-500">*</span></label>
            <input required value={form.location} onChange={e => set('location', e.target.value)}
              placeholder="Ex: Salle Omnisports de Casablanca"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Ville</label>
            <input value={form.city} onChange={e => set('city', e.target.value)}
              placeholder="Ex: Casablanca"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
        </div>
      </div>

      {/* Participants & Frais */}
      <div className="bg-slate-50 rounded-xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Participants & Frais</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Capacité totale</label>
            <input type="number" min={0} value={form.capacity} onChange={e => set('capacity', Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Max participants</label>
            <input type="number" min={0} value={form.athlete_limit === '' ? '' : form.athlete_limit}
              onChange={e => set('athlete_limit', e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="Illimité"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Frais d'inscription (MAD)</label>
            <input type="number" min={0} value={form.entry_fee} onChange={e => set('entry_fee', Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-3 justify-end pt-2">
        <button type="button" onClick={onCancel}
          className="px-5 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 transition-colors">
          Annuler
        </button>
        <button type="submit" disabled={saving}
          className="px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors flex items-center gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {isEdit ? 'Enregistrer les modifications' : 'Créer la compétition'}
        </button>
      </div>
    </form>
  );
}

// ─── Schedule View ────────────────────────────────────────────────────────────

function ScheduleView({ competitions }: { competitions: Competition[] }) {
  const upcoming = competitions
    .filter(c => c.status === 'à venir' || c.status === 'en cours')
    .sort((a, b) => new Date(a.date_start).getTime() - new Date(b.date_start).getTime());

  const byMonth: Record<string, Competition[]> = {};
  upcoming.forEach(c => {
    const key = c.date_start ? c.date_start.slice(0, 7) : 'Sans date';
    if (!byMonth[key]) byMonth[key] = [];
    byMonth[key].push(c);
  });

  const monthLabels: Record<string, string> = {
    '2026-01': 'Janvier 2026', '2026-02': 'Février 2026', '2026-03': 'Mars 2026',
    '2026-04': 'Avril 2026', '2026-05': 'Mai 2026', '2026-06': 'Juin 2026',
    '2026-07': 'Juillet 2026', '2026-08': 'Août 2026', '2026-09': 'Septembre 2026',
    '2026-10': 'Octobre 2026', '2026-11': 'Novembre 2026', '2026-12': 'Décembre 2026',
  };

  if (upcoming.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-400">
        <Calendar className="w-12 h-12 mb-3 opacity-40" />
        <p className="text-sm font-medium">Aucune compétition planifiée</p>
        <p className="text-xs mt-1">Créez une compétition pour la voir apparaître ici</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {Object.entries(byMonth).map(([month, comps]) => (
        <div key={month}>
          <div className="flex items-center gap-3 mb-4">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-1 bg-slate-100 rounded-full">
              {monthLabels[month] ?? month}
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          <div className="space-y-3">
            {comps.map(c => {
              const cfg = COMP_TYPE_CONFIG[c.comp_type];
              const Ic = cfg.icon;
              const days = daysUntil(c.date_start);
              return (
                <div key={c.id} className={`flex items-start gap-4 p-4 rounded-xl border ${cfg.bg} ${cfg.border}`}>
                  <div className={`w-10 h-10 rounded-xl ${cfg.accent} flex items-center justify-center flex-shrink-0`}>
                    <Ic className="w-5 h-5 text-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div>
                        <p className={`text-sm font-semibold ${cfg.color}`}>{c.name}</p>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Calendar className="w-3 h-3" />
                            {formatDate(c.date_start)}{c.date_end && c.date_end !== c.date_start ? ` → ${formatDate(c.date_end)}` : ''}
                          </span>
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="w-3 h-3" />
                            {c.location}{c.city ? `, ${c.city}` : ''}
                          </span>
                          {c.athlete_limit && (
                            <span className="flex items-center gap-1 text-xs text-slate-500">
                              <Users className="w-3 h-3" />
                              Max {c.athlete_limit} participants
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <StatusBadge status={c.status} />
                        {days > 0 && (
                          <span className="text-xs font-medium text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                            J-{days}
                          </span>
                        )}
                        {c.published && (
                          <span className="flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            Publié
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffCompetitionSchedulerPage() {
  useStaffGuard();
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [tab, setTab] = useState<ActiveTab>('list');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | CompType>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | CompStatus>('all');
  const [editingComp, setEditingComp] = useState<Competition | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Competition | null>(null);
  const [syncTarget, setSyncTarget] = useState<Competition | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);

  // ─── Fetch ────────────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('*')
        .order('date_start', { ascending: true });
      if (error) throw error;
      setCompetitions(data ?? []);
    } catch (err: any) {
      showToast(err.message ?? 'Erreur lors du chargement', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  // ─── Save ─────────────────────────────────────────────────────────────────

  async function handleSave(form: CompForm) {
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        comp_type: form.comp_type,
        status: form.status,
        date_start: form.date_start,
        date_end: form.date_end || form.date_start,
        location: form.location,
        city: form.city,
        capacity: form.capacity,
        athlete_limit: form.athlete_limit === '' ? null : form.athlete_limit,
        registration_deadline: form.registration_deadline || null,
        organizer: form.organizer,
        organizer_level: form.organizer_level,
        level: form.level,
        entry_fee: form.entry_fee,
        updated_at: new Date().toISOString(),
      };

      if (editingComp) {
        const { error } = await supabase.from('competitions').update(payload).eq('id', editingComp.id);
        if (error) throw error;
        showToast('Compétition mise à jour avec succès', 'success');
      } else {
        const { error } = await supabase.from('competitions').insert({
          ...payload,
          published: false,
          created_by: user?.id ?? null,
          created_at: new Date().toISOString(),
        });
        if (error) throw error;
        showToast('Compétition créée avec succès', 'success');
      }

      setEditingComp(null);
      setTab('list');
      await fetchCompetitions();
    } catch (err: any) {
      showToast(err.message ?? 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  }

  // ─── Delete ───────────────────────────────────────────────────────────────

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      const { error } = await supabase.from('competitions').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      showToast('Compétition supprimée', 'success');
      setDeleteTarget(null);
      await fetchCompetitions();
    } catch (err: any) {
      showToast(err.message ?? 'Erreur lors de la suppression', 'error');
    } finally {
      setDeleteLoading(false);
    }
  }

  // ─── Sync to federation dashboard ────────────────────────────────────────

  async function handleSync() {
    if (!syncTarget) return;
    setSyncLoading(true);
    try {
      const { error } = await supabase
        .from('competitions')
        .update({ published: true, published_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', syncTarget.id);
      if (error) throw error;
      showToast(`«${syncTarget.name}» synchronisé vers le tableau de bord fédéral`, 'success');
      setSyncTarget(null);
      await fetchCompetitions();
    } catch (err: any) {
      showToast(err.message ?? 'Erreur lors de la synchronisation', 'error');
    } finally {
      setSyncLoading(false);
    }
  }

  // ─── Filtered list ────────────────────────────────────────────────────────

  const filtered = competitions.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.location?.toLowerCase().includes(search.toLowerCase()) ||
      c.city?.toLowerCase().includes(search.toLowerCase());
    const matchType = filterType === 'all' || c.comp_type === filterType;
    const matchStatus = filterStatus === 'all' || c.status === filterStatus;
    return matchSearch && matchType && matchStatus;
  });

  // ─── KPIs ─────────────────────────────────────────────────────────────────

  const kpis = [
    { label: 'Total', value: competitions.length, icon: Trophy, color: 'text-slate-700', bg: 'bg-slate-100' },
    { label: 'À venir', value: competitions.filter(c => c.status === 'à venir').length, icon: Clock, color: 'text-blue-700', bg: 'bg-blue-50' },
    { label: 'En cours', value: competitions.filter(c => c.status === 'en cours').length, icon: TrendingUp, color: 'text-emerald-700', bg: 'bg-emerald-50' },
    { label: 'Publiées', value: competitions.filter(c => c.published).length, icon: Globe, color: 'text-violet-700', bg: 'bg-violet-50' },
  ];

  // ─── Form initial ─────────────────────────────────────────────────────────

  function getFormInitial(): CompForm {
    if (!editingComp) return EMPTY_FORM;
    return {
      name: editingComp.name,
      comp_type: editingComp.comp_type,
      status: editingComp.status,
      date_start: editingComp.date_start ?? '',
      date_end: editingComp.date_end ?? '',
      location: editingComp.location ?? '',
      city: editingComp.city ?? '',
      capacity: editingComp.capacity ?? 0,
      athlete_limit: editingComp.athlete_limit ?? '',
      registration_deadline: editingComp.registration_deadline ?? '',
      organizer: editingComp.organizer ?? '',
      organizer_level: editingComp.organizer_level ?? 'Fédération',
      level: editingComp.level ?? 'National',
      entry_fee: editingComp.entry_fee ?? 0,
    };
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {deleteTarget && (
        <DeleteModal
          competition={deleteTarget}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
          loading={deleteLoading}
        />
      )}
      {syncTarget && (
        <SyncModal
          competition={syncTarget}
          onConfirm={handleSync}
          onCancel={() => setSyncTarget(null)}
          loading={syncLoading}
        />
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Page header */}
        <div className="flex items-start justify-between gap-4 mb-8 flex-wrap">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-sm">
                <Trophy className="w-5 h-5 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Planificateur de Compétitions</h1>
            </div>
            <p className="text-sm text-slate-500 ml-13">Créez, modifiez et planifiez les compétitions Kyorugi, Poomsae et Casse</p>
          </div>
          {tab === 'list' && (
            <button
              onClick={() => { setEditingComp(null); setTab('form'); }}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Nouvelle compétition
            </button>
          )}
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          {kpis.map(k => {
            const Ic = k.icon;
            return (
              <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg ${k.bg} flex items-center justify-center flex-shrink-0`}>
                  <Ic className={`w-4 h-4 ${k.color}`} />
                </div>
                <div>
                  <p className="text-xl font-bold text-slate-900">{k.value}</p>
                  <p className="text-xs text-slate-500">{k.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tabs */}
        {tab !== 'form' && (
          <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 w-fit">
            {([
              { key: 'list', label: 'Liste', icon: BarChart2 },
              { key: 'schedule', label: 'Calendrier', icon: Calendar },
            ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map(t => {
              const Ic = t.icon;
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    tab === t.key ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Ic className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Content */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          {tab === 'form' ? (
            <div className="p-6">
              <CompetitionForm
                initial={getFormInitial()}
                onSave={handleSave}
                onCancel={() => { setEditingComp(null); setTab('list'); }}
                saving={saving}
              />
            </div>
          ) : tab === 'schedule' ? (
            <div className="p-6">
              <ScheduleView competitions={competitions} />
            </div>
          ) : (
            <>
              {/* Filters */}
              <div className="p-4 border-b border-slate-100 flex flex-wrap gap-3 items-center">
                <div className="relative flex-1 min-w-48">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Rechercher une compétition..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <select value={filterType} onChange={e => setFilterType(e.target.value as any)}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="all">Tous les types</option>
                  {COMP_TYPES.map(t => <option key={t} value={t}>{COMP_TYPE_CONFIG[t].label}</option>)}
                </select>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as any)}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="all">Tous les statuts</option>
                  {COMP_STATUSES.map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
                </select>
                <button onClick={fetchCompetitions} className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors">
                  <RefreshCw className="w-4 h-4 text-slate-500" />
                </button>
              </div>

              {/* Table */}
              {loading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
                </div>
              ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                  <Trophy className="w-12 h-12 mb-3 opacity-40" />
                  <p className="text-sm font-medium">Aucune compétition trouvée</p>
                  <p className="text-xs mt-1">Créez votre première compétition</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/50">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Compétition</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Dates</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Lieu</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Max participants</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Statut</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Sync</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filtered.map(c => (
                        <tr key={c.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900 truncate max-w-48">{c.name}</p>
                            <p className="text-xs text-slate-400">{c.level} · {c.organizer_level}</p>
                          </td>
                          <td className="px-4 py-3"><TypeBadge type={c.comp_type} /></td>
                          <td className="px-4 py-3">
                            <p className="text-slate-700">{formatDate(c.date_start)}</p>
                            {c.date_end && c.date_end !== c.date_start && (
                              <p className="text-xs text-slate-400">→ {formatDate(c.date_end)}</p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-700 truncate max-w-36">{c.location || '—'}</p>
                            {c.city && <p className="text-xs text-slate-400">{c.city}</p>}
                          </td>
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-1 text-slate-700">
                              <Users className="w-3.5 h-3.5 text-slate-400" />
                              {c.athlete_limit ?? <span className="text-slate-400 text-xs">Illimité</span>}
                            </span>
                          </td>
                          <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                          <td className="px-4 py-3">
                            {c.published ? (
                              <span className="flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full w-fit">
                                <CheckCircle2 className="w-3 h-3" />
                                Publié
                              </span>
                            ) : (
                              <button
                                onClick={() => setSyncTarget(c)}
                                className="flex items-center gap-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full hover:bg-blue-100 transition-colors"
                              >
                                <Send className="w-3 h-3" />
                                Synchroniser
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1 justify-end">
                              <button
                                onClick={() => { setEditingComp(c); setTab('form'); }}
                                className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors"
                                title="Modifier"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setDeleteTarget(c)}
                                className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"
                                title="Supprimer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Footer count */}
              {!loading && filtered.length > 0 && (
                <div className="px-4 py-3 border-t border-slate-100 text-xs text-slate-400">
                  {filtered.length} compétition{filtered.length > 1 ? 's' : ''} affichée{filtered.length > 1 ? 's' : ''}
                  {competitions.length !== filtered.length && ` sur ${competitions.length}`}
                </div>
              )}
            </>
          )}
        </div>

        {/* Link to federation dashboard */}
        <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
          <Globe className="w-3.5 h-3.5" />
          <span>Les compétitions synchronisées apparaissent sur le</span>
          <Link href="/federation-overview-dashboard" className="text-blue-600 hover:underline font-medium">
            Tableau de bord fédéral
          </Link>
          <span>et le</span>
          <Link href="/federation-competitions" className="text-blue-600 hover:underline font-medium">
            Module compétitions fédéral
          </Link>
        </div>
      </div>
    </div>
  );
}
