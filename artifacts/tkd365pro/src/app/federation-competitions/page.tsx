'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';

import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { Plus, Search, RefreshCw, Edit2, Trash2, Globe, Lock, Calendar, Users, Clock, Loader2, Trophy, Save, ArrowLeft, Swords, Star, Zap,  } from 'lucide-react';


// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';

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
  participants_count: number;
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

type ActiveTab = 'list' | 'form';
type FilterType = 'all' | CompType;

// ─── Constants ────────────────────────────────────────────────────────────────

const COMP_TYPES: CompType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const COMP_STATUSES: CompStatus[] = ['à venir', 'en cours', 'terminée'];
const LEVELS = ['Régional', 'National', 'International'];
const ORGANIZER_LEVELS = ['Fédération', 'Ligue', 'Club'];

const COMP_TYPE_CONFIG: Record<CompType, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: Swords },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200', icon: Star },
  Casse:   { label: 'Cassé',   color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200',  icon: Zap },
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
  capacity: 0,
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

// ─── Sub-components ───────────────────────────────────────────────────────────

function TypeBadge({ type }: { type: CompType }) {
  const cfg = COMP_TYPE_CONFIG[type];
  const Ic = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color}`}>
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

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

function DeleteModal({
  competition,
  onConfirm,
  onCancel,
  loading,
}: {
  competition: Competition;
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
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
          <button
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-60 transition-colors flex items-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Competition Form ─────────────────────────────────────────────────────────

function CompetitionForm({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial: CompForm;
  onSave: (form: CompForm) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [form, setForm] = useState<CompForm>(initial);

  function set<K extends keyof CompForm>(key: K, value: CompForm[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave(form);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
        <button type="button" onClick={onCancel} className="p-2 rounded-lg hover:bg-slate-100 transition-colors">
          <ArrowLeft className="w-4 h-4 text-slate-600" />
        </button>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {initial.name ? 'Modifier la compétition' : 'Nouvelle compétition'}
          </h2>
          <p className="text-sm text-slate-500">Remplissez les informations de la compétition</p>
        </div>
      </div>

      {/* Section: Informations générales */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Informations générales</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">Nom de la compétition <span className="text-red-500">*</span></label>
            <input
              required
              value={form.name}
              onChange={e => set('name', e.target.value)}
              placeholder="Ex: Championnat National Kyorugi 2026"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Type <span className="text-red-500">*</span></label>
            <select
              value={form.comp_type}
              onChange={e => set('comp_type', e.target.value as CompType)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {COMP_TYPES.map(t => (
                <option key={t} value={t}>{COMP_TYPE_CONFIG[t].label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Statut</label>
            <select
              value={form.status}
              onChange={e => set('status', e.target.value as CompStatus)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {COMP_STATUSES.map(s => (
                <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Niveau</label>
            <select
              value={form.level}
              onChange={e => set('level', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Niveau organisateur</label>
            <select
              value={form.organizer_level}
              onChange={e => set('organizer_level', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {ORGANIZER_LEVELS.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">Organisateur</label>
            <input
              value={form.organizer}
              onChange={e => set('organizer', e.target.value)}
              placeholder="Ex: Fédération Ivoirienne de Taekwondo (FITKD)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Section: Dates & Lieu */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Dates & Lieu</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Date de début <span className="text-red-500">*</span></label>
            <input
              required
              type="date"
              value={form.date_start}
              onChange={e => set('date_start', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Date de fin</label>
            <input
              type="date"
              value={form.date_end}
              onChange={e => set('date_end', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Date limite d'inscription</label>
            <input
              type="date"
              value={form.registration_deadline}
              onChange={e => set('registration_deadline', e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Ville</label>
            <input
              value={form.city}
              onChange={e => set('city', e.target.value)}
              placeholder="Ex: Casablanca"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">Lieu / Salle</label>
            <input
              value={form.location}
              onChange={e => set('location', e.target.value)}
              placeholder="Ex: Complexe Sportif Mohammed V"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Section: Inscriptions & Limites */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Inscriptions & Limites</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Capacité totale</label>
            <input
              type="number"
              min={0}
              value={form.capacity}
              onChange={e => set('capacity', parseInt(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Limite d'athlètes
              <span className="ml-1 text-xs text-slate-400">(optionnel)</span>
            </label>
            <input
              type="number"
              min={0}
              value={form.athlete_limit}
              onChange={e => set('athlete_limit', e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
              placeholder="Illimité"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Frais d'inscription (MAD)</label>
            <input
              type="number"
              min={0}
              step={0.01}
              value={form.entry_fee}
              onChange={e => set('entry_fee', parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-5 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
        >
          Annuler
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors flex items-center gap-2"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Enregistrer
        </button>
      </div>
    </form>
  );
}

// ─── Competition Card ─────────────────────────────────────────────────────────

function CompetitionCard({
  comp,
  onEdit,
  onDelete,
  onTogglePublish,
  publishLoading,
}: {
  comp: Competition;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePublish: () => void;
  publishLoading: boolean;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 hover:border-slate-300 hover:shadow-md transition-all p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap mb-1">
            <TypeBadge type={comp.comp_type} />
            <StatusBadge status={comp.status} />
            {comp.published ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Globe className="w-3 h-3" /> Publié
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200">
                <Lock className="w-3 h-3" /> Brouillon
              </span>
            )}
          </div>
          <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">{comp.name}</h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onEdit}
            className="p-2 sm:p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors min-h-[40px] sm:min-h-0 min-w-[40px] sm:min-w-0 flex items-center justify-center"
            title="Modifier"
          >
            <Edit2 className="w-4 h-4" />
          </button>
          <button
            onClick={onDelete}
            className="p-2 sm:p-1.5 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600 transition-colors min-h-[40px] sm:min-h-0 min-w-[40px] sm:min-w-0 flex items-center justify-center"
            title="Supprimer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-3 sm:gap-x-4 gap-y-2 text-xs sm:text-sm text-slate-600 mb-4">
        <div className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{formatDate(comp.date_start)}{comp.date_end && comp.date_end !== comp.date_start ? ` → ${formatDate(comp.date_end)}` : ''}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate">Limite: {comp.registration_deadline ? formatDate(comp.registration_deadline) : '—'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate">
            {comp.athlete_limit ? `Max ${comp.athlete_limit}` : 'Illimité'}
            {comp.participants_count > 0 ? ` · ${comp.participants_count} inscrits` : ''}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{comp.level} · {comp.city || '—'}</span>
        </div>
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-slate-100">
        <span className="text-xs text-slate-400">
          {comp.entry_fee > 0 ? `${comp.entry_fee} MAD` : 'Gratuit'}
        </span>
        <button
          onClick={onTogglePublish}
          disabled={publishLoading}
          className={`flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium transition-colors min-h-[40px] sm:min-h-0 active:scale-95 ${
            comp.published
              ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' :'bg-blue-600 text-white hover:bg-blue-700'
          } disabled:opacity-60`}
        >
          {publishLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : comp.published ? (
            <><Lock className="w-3.5 h-3.5" /> Dépublier</>
          ) : (
            <><Globe className="w-3.5 h-3.5" /> Publier</>
          )}
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationCompetitionsPage() {
  const { user } = useAuth();
  const { toast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishLoadingId, setPublishLoadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Competition | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('list');
  const [editingComp, setEditingComp] = useState<Competition | null>(null);
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [filterPublished, setFilterPublished] = useState<'all' | 'published' | 'draft'>('all');
  const [search, setSearch] = useState('');

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setCompetitions((data as Competition[]) ?? []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du chargement';
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  // ── Filtered list ──────────────────────────────────────────────────────────

  const filtered = competitions.filter(c => {
    if (filterType !== 'all' && c.comp_type !== filterType) return false;
    if (filterPublished === 'published' && !c.published) return false;
    if (filterPublished === 'draft' && c.published) return false;
    if (search && !c.name.toLowerCase().includes(search.toLowerCase()) && !c.city?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  // ── Save ───────────────────────────────────────────────────────────────────

  async function handleSave(form: CompForm) {
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        comp_type: form.comp_type,
        status: form.status,
        date_start: form.date_start,
        date_end: form.date_end,
        location: form.location,
        city: form.city,
        capacity: form.capacity,
        athlete_limit: form.athlete_limit === '' ? null : form.athlete_limit,
        registration_deadline: form.registration_deadline,
        organizer: form.organizer,
        organizer_level: form.organizer_level,
        level: form.level,
        entry_fee: form.entry_fee,
        updated_at: new Date().toISOString(),
      };

      if (editingComp) {
        const { error } = await supabase
          .from('competitions')
          .update(payload)
          .eq('id', editingComp.id);
        if (error) throw error;
        toast('Compétition mise à jour avec succès', 'success');
      } else {
        const { error } = await supabase
          .from('competitions')
          .insert({ ...payload, created_by: user?.id ?? null, published: false });
        if (error) throw error;
        toast('Compétition créée avec succès', 'success');
      }

      setActiveTab('list');
      setEditingComp(null);
      await fetchCompetitions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la sauvegarde';
      toast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  // ── Toggle publish ─────────────────────────────────────────────────────────

  async function handleTogglePublish(comp: Competition) {
    setPublishLoadingId(comp.id);
    try {
      const newPublished = !comp.published;
      const { error } = await supabase
        .from('competitions')
        .update({
          published: newPublished,
          published_at: newPublished ? new Date().toISOString() : null,
          published_by: newPublished ? (user?.id ?? null) : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', comp.id);
      if (error) throw error;
      toast(newPublished ? 'Compétition publiée' : 'Compétition dépubliée', 'success');
      await fetchCompetitions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la publication';
      toast(msg, 'error');
    } finally {
      setPublishLoadingId(null);
    }
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      const { error } = await supabase
        .from('competitions')
        .delete()
        .eq('id', deleteTarget.id);
      if (error) throw error;
      toast('Compétition supprimée', 'success');
      setDeleteTarget(null);
      await fetchCompetitions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la suppression';
      toast(msg, 'error');
    } finally {
      setDeleteLoading(false);
    }
  }

  // ── Open edit ──────────────────────────────────────────────────────────────

  function openEdit(comp: Competition) {
    setEditingComp(comp);
    setActiveTab('form');
  }

  function openCreate() {
    setEditingComp(null);
    setActiveTab('form');
  }

  // ── Form initial values ────────────────────────────────────────────────────

  const formInitial: CompForm = editingComp
    ? {
        name: editingComp.name,
        comp_type: editingComp.comp_type,
        status: editingComp.status,
        date_start: editingComp.date_start,
        date_end: editingComp.date_end,
        location: editingComp.location,
        city: editingComp.city,
        capacity: editingComp.capacity,
        athlete_limit: editingComp.athlete_limit ?? '',
        registration_deadline: editingComp.registration_deadline,
        organizer: editingComp.organizer,
        organizer_level: editingComp.organizer_level,
        level: editingComp.level,
        entry_fee: editingComp.entry_fee,
      }
    : EMPTY_FORM;

  // ── Stats ──────────────────────────────────────────────────────────────────

  const stats = {
    total: competitions.length,
    published: competitions.filter(c => c.published).length,
    kyorugi: competitions.filter(c => c.comp_type === 'Kyorugi').length,
    poomsae: competitions.filter(c => c.comp_type === 'Poomsae').length,
    casse: competitions.filter(c => c.comp_type === 'Casse').length,
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Gestion des Compétitions</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Créez, modifiez et publiez vos compétitions</p>
          </div>
          {activeTab === 'list' && (
            <button
              onClick={openCreate}
              className="flex items-center gap-2 px-4 py-2.5 sm:py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 active:scale-95 transition-all shadow-sm min-h-[44px] sm:min-h-0"
            >
              <Plus className="w-4 h-4" />
              Nouvelle compétition
            </button>
          )}
        </div>

        {/* Stats Row */}
        {activeTab === 'list' && (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-3 mb-5 sm:mb-6">
            {[
              { label: 'Total', value: stats.total, color: 'text-slate-700', bg: 'bg-white' },
              { label: 'Publiées', value: stats.published, color: 'text-emerald-700', bg: 'bg-emerald-50' },
              { label: 'Kyorugi', value: stats.kyorugi, color: 'text-red-700', bg: 'bg-red-50' },
              { label: 'Poomsae', value: stats.poomsae, color: 'text-violet-700', bg: 'bg-violet-50' },
              { label: 'Cassé', value: stats.casse, color: 'text-amber-700', bg: 'bg-amber-50' },
            ].map(s => (
              <div key={s.label} className={`${s.bg} rounded-xl border border-slate-200 p-3 sm:p-4 text-center`}>
                <p className={`text-xl sm:text-2xl font-bold ${s.color}`}>{s.value}</p>
                <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Form View */}
        {activeTab === 'form' && (
          <CompetitionForm
            initial={formInitial}
            onSave={handleSave}
            onCancel={() => { setActiveTab('list'); setEditingComp(null); }}
            saving={saving}
          />
        )}

        {/* List View */}
        {activeTab === 'list' && (
          <>
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 mb-4 sm:mb-5">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Rechercher par nom ou ville..."
                  className="w-full pl-9 pr-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white min-h-[44px] sm:min-h-0"
                />
              </div>
              <div className="flex gap-2 overflow-x-auto">
                <select
                  value={filterType}
                  onChange={e => setFilterType(e.target.value as FilterType)}
                  className="px-3 py-2.5 sm:py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px] sm:min-h-0 whitespace-nowrap"
                >
                  <option value="all">Tous les types</option>
                  {COMP_TYPES.map(t => <option key={t} value={t}>{COMP_TYPE_CONFIG[t].label}</option>)}
                </select>
                <select
                  value={filterPublished}
                  onChange={e => setFilterPublished(e.target.value as 'all' | 'published' | 'draft')}
                  className="px-3 py-2.5 sm:py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px] sm:min-h-0 whitespace-nowrap"
                >
                  <option value="all">Tous statuts</option>
                  <option value="published">Publiées</option>
                  <option value="draft">Brouillons</option>
                </select>
                <button
                  onClick={fetchCompetitions}
                  className="p-2.5 sm:p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors min-h-[44px] sm:min-h-0 min-w-[44px] sm:min-w-0 flex items-center justify-center"
                  title="Actualiser"
                >
                  <RefreshCw className={`w-4 h-4 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Grid */}
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-20">
                <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucune compétition trouvée</p>
                <p className="text-slate-400 text-sm mt-1">
                  {search || filterType !== 'all' || filterPublished !== 'all' ?'Modifiez vos filtres ou créez une nouvelle compétition' :'Commencez par créer votre première compétition'}
                </p>
                <button
                  onClick={openCreate}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 sm:py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 active:scale-95 transition-all min-h-[44px] sm:min-h-0"
                >
                  <Plus className="w-4 h-4" /> Nouvelle compétition
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
                {filtered.map(comp => (
                  <CompetitionCard
                    key={comp.id}
                    comp={comp}
                    onEdit={() => openEdit(comp)}
                    onDelete={() => setDeleteTarget(comp)}
                    onTogglePublish={() => handleTogglePublish(comp)}
                    publishLoading={publishLoadingId === comp.id}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {/* Delete Modal */}
      {deleteTarget && (
        <DeleteModal
          competition={deleteTarget}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
          loading={deleteLoading}
        />
      )}
    </div>
  );
}
