'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Plus, ChevronLeft, ChevronRight, Calendar, MapPin, Users, X, Swords, Star, Layers, Clock, CheckCircle2, AlertCircle, Flag, Edit3, Trash2, Eye, List, RefreshCw, Save, CalendarDays, Lock, Unlock, BarChart2, Filter, Globe, BookOpen, Zap,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type EventType = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Formation' | 'Démonstration' | 'Passage de Grade';
type EventStatus = 'brouillon' | 'publié' | 'en cours' | 'terminé' | 'annulé';
type ViewMode = 'calendar' | 'list';

interface TkdEvent {
  id: string;
  title: string;
  event_type: EventType;
  event_status: EventStatus;
  date_start: string;
  date_end?: string;
  registration_deadline?: string;
  venue?: string;
  city?: string;
  capacity?: number;
  registration_open?: boolean;
  registration_open_at?: string;
  registration_close_at?: string;
  description?: string;
  organizer?: string;
  organizer_level?: string;
  participant_limit?: number;
  participants_count?: number;
  categories?: string[];
  created_by?: string;
  created_at: string;
  updated_at: string;
}

interface EventFormData {
  title: string;
  event_type: EventType;
  event_status: EventStatus;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  registration_open_at: string;
  registration_close_at: string;
  venue: string;
  city: string;
  capacity: string;
  description: string;
  organizer: string;
  organizer_level: string;
  disciplines: string[];
}

const EMPTY_FORM: EventFormData = {
  title: '',
  event_type: 'Kyorugi',
  event_status: 'brouillon',
  date_start: '',
  date_end: '',
  registration_deadline: '',
  registration_open_at: '',
  registration_close_at: '',
  venue: '',
  city: '',
  capacity: '',
  description: '',
  organizer: '',
  organizer_level: 'Fédération',
  disciplines: [],
};

// ─── Config ───────────────────────────────────────────────────────────────────

const TYPE_CONFIG: Record<EventType, { icon: React.ElementType; color: string; bg: string; border: string; dot: string; label: string }> = {
  Kyorugi:           { icon: Swords,      color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    dot: 'bg-blue-500',    label: 'Kyorugi' },
  Poomsae:           { icon: Star,        color: 'text-purple-700',  bg: 'bg-purple-50',  border: 'border-purple-200',  dot: 'bg-purple-500',  label: 'Poomsae' },
  Casse:             { icon: Layers,      color: 'text-orange-700',  bg: 'bg-orange-50',  border: 'border-orange-200',  dot: 'bg-orange-500',  label: 'Casse' },
  Formation:         { icon: BookOpen,    color: 'text-teal-700',    bg: 'bg-teal-50',    border: 'border-teal-200',    dot: 'bg-teal-500',    label: 'Formation' },
  Démonstration:     { icon: Globe,       color: 'text-pink-700',    bg: 'bg-pink-50',    border: 'border-pink-200',    dot: 'bg-pink-500',    label: 'Démonstration' },
  'Passage de Grade':{ icon: Zap,         color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200',   dot: 'bg-amber-500',   label: 'Passage de Grade' },
};

const STATUS_CONFIG: Record<EventStatus, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  brouillon:  { icon: Clock,        color: 'text-slate-600',  bg: 'bg-slate-100',   label: 'Brouillon' },
  'publié':   { icon: Flag,         color: 'text-blue-700',   bg: 'bg-blue-100',    label: 'Publié' },
  'en cours': { icon: AlertCircle,  color: 'text-orange-700', bg: 'bg-orange-100',  label: 'En cours' },
  'terminé':  { icon: CheckCircle2, color: 'text-green-700',  bg: 'bg-green-100',   label: 'Terminé' },
  'annulé':   { icon: X,            color: 'text-red-700',    bg: 'bg-red-100',     label: 'Annulé' },
};

const ALL_TYPES: EventType[] = ['Kyorugi', 'Poomsae', 'Casse', 'Formation', 'Démonstration', 'Passage de Grade'];
const ALL_STATUSES: EventStatus[] = ['brouillon', 'publié', 'en cours', 'terminé', 'annulé'];
const ORGANIZER_LEVELS = ['Fédération', 'Ligue', 'Club'];
const DISCIPLINES_OPTIONS = ['Kyorugi', 'Poomsae', 'Cassé', 'Toutes disciplines'];

const DAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MONTHS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

function formatDate(d?: string) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDatetime(d?: string) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ─── Event Form Modal ─────────────────────────────────────────────────────────

interface EventFormModalProps {
  event?: TkdEvent | null;
  onClose: () => void;
  onSaved: () => void;
}

function EventFormModal({ event, onClose, onSaved }: EventFormModalProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<EventFormData>(() => {
    if (!event) return EMPTY_FORM;
    return {
      title: event.title ?? '',
      event_type: event.event_type ?? 'Kyorugi',
      event_status: event.event_status ?? 'brouillon',
      date_start: event.date_start ?? '',
      date_end: event.date_end ?? '',
      registration_deadline: event.registration_deadline ?? '',
      registration_open_at: event.registration_open_at ? event.registration_open_at.slice(0, 16) : '',
      registration_close_at: event.registration_close_at ? event.registration_close_at.slice(0, 16) : '',
      venue: event.venue ?? '',
      city: event.city ?? '',
      capacity: event.capacity ? String(event.capacity) : '',
      description: event.description ?? '',
      organizer: event.organizer ?? '',
      organizer_level: event.organizer_level ?? 'Fédération',
      disciplines: event.categories ?? [],
    };
  });

  const set = (key: keyof EventFormData, val: string | string[]) =>
    setForm(f => ({ ...f, [key]: val }));

  const toggleDiscipline = (d: string) => {
    setForm(f => ({
      ...f,
      disciplines: f.disciplines.includes(d)
        ? f.disciplines.filter(x => x !== d)
        : [...f.disciplines, d],
    }));
  };

  const handleSave = async () => {
    if (!form.title.trim()) { toastError('Le titre est requis'); return; }
    if (!form.date_start) { toastError('La date de début est requise'); return; }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        event_type: form.event_type,
        event_status: form.event_status,
        date_start: form.date_start,
        date_end: form.date_end || null,
        registration_deadline: form.registration_deadline || null,
        registration_open_at: form.registration_open_at ? new Date(form.registration_open_at).toISOString() : null,
        registration_close_at: form.registration_close_at ? new Date(form.registration_close_at).toISOString() : null,
        venue: form.venue || null,
        city: form.city || null,
        participant_limit: form.capacity ? parseInt(form.capacity) : null,
        description: form.description || null,
        organizer: form.organizer || null,
        organizer_level: form.organizer_level || null,
        categories: form.disciplines,
        updated_at: new Date().toISOString(),
      };

      if (event) {
        const { data, error } = await supabase.from('tkd_events').update(payload).eq('id', event.id).eq('updated_at', event.updated_at).select('id').maybeSingle();
        if (error || !data) throw error ?? new Error('Modification non confirmée ; rechargez les données.');
        toastSuccess('Événement mis à jour');
      } else {
        payload.created_by = user?.id ?? null;
        payload.created_at = new Date().toISOString();
        const { error } = await supabase.from('tkd_events').insert(payload);
        if (error) throw error;
        toastSuccess('Événement créé');
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const typeCfg = TYPE_CONFIG[form.event_type];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className={`px-6 py-4 border-b border-slate-100 ${typeCfg.bg} shrink-0`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-xl bg-white/70`}>
                <typeCfg.icon size={18} className={typeCfg.color} />
              </div>
              <div>
                <h2 className="text-base font-700 text-slate-800">
                  {event ? 'Modifier l\'événement' : 'Créer un événement'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Renseignez les informations de l'événement</p>
              </div>
            </div>
            <button onClick={onClose} className="p-2 rounded-xl hover:bg-white/60 text-slate-500 transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Title */}
          <div>
            <label className="block text-xs font-600 text-slate-600 mb-1.5">Titre de l'événement *</label>
            <input
              type="text"
              value={form.title}
              onChange={e => set('title', e.target.value)}
              placeholder="Ex: Championnat National Kyorugi 2026"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
            />
          </div>

          {/* Type + Status */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-slate-600 mb-1.5">Type d'événement</label>
              <select
                value={form.event_type}
                onChange={e => set('event_type', e.target.value as EventType)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 bg-white"
              >
                {ALL_TYPES.map(t => <option key={t} value={t}>{TYPE_CONFIG[t].label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-slate-600 mb-1.5">Statut</label>
              <select
                value={form.event_status}
                onChange={e => set('event_status', e.target.value as EventStatus)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 bg-white"
              >
                {ALL_STATUSES.map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
              </select>
            </div>
          </div>

          {/* Dates */}
          <div>
            <label className="block text-xs font-600 text-slate-600 mb-1.5">Dates de l'événement</label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Début *</label>
                <input
                  type="date"
                  value={form.date_start}
                  onChange={e => set('date_start', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Fin</label>
                <input
                  type="date"
                  value={form.date_end}
                  onChange={e => set('date_end', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
                />
              </div>
            </div>
          </div>

          {/* Registration Window */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
            <div className="flex items-center gap-2 mb-1">
              <CalendarDays size={14} className="text-slate-500" />
              <span className="text-xs font-600 text-slate-600">Fenêtre d'inscription</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Ouverture des inscriptions</label>
                <input
                  type="datetime-local"
                  value={form.registration_open_at}
                  onChange={e => set('registration_open_at', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Clôture des inscriptions</label>
                <input
                  type="datetime-local"
                  value={form.registration_close_at}
                  onChange={e => set('registration_close_at', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Date limite d'inscription</label>
              <input
                type="date"
                value={form.registration_deadline}
                onChange={e => set('registration_deadline', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 bg-white"
              />
            </div>
          </div>

          {/* Location */}
          <div>
            <label className="block text-xs font-600 text-slate-600 mb-1.5">Lieu</label>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={form.venue}
                onChange={e => set('venue', e.target.value)}
                placeholder="Salle / Complexe sportif"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
              />
              <input
                type="text"
                value={form.city}
                onChange={e => set('city', e.target.value)}
                placeholder="Ville"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
              />
            </div>
          </div>

          {/* Capacity + Organizer */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-slate-600 mb-1.5">Capacité max</label>
              <input
                type="number"
                value={form.capacity}
                onChange={e => set('capacity', e.target.value)}
                placeholder="Ex: 200"
                min="0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-slate-600 mb-1.5">Niveau organisateur</label>
              <select
                value={form.organizer_level}
                onChange={e => set('organizer_level', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 bg-white"
              >
                {ORGANIZER_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>

          {/* Disciplines */}
          <div>
            <label className="block text-xs font-600 text-slate-600 mb-2">Disciplines</label>
            <div className="flex flex-wrap gap-2">
              {DISCIPLINES_OPTIONS.map(d => (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDiscipline(d)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-600 border transition-colors ${
                    form.disciplines.includes(d)
                      ? 'bg-blue-600 text-white border-blue-600' :'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
                  }`}
                >
                  {d === 'Cassé' ? 'Casse' : d}
                </button>
              ))}
            </div>
          </div>

          {/* Organizer */}
          <div>
            <label className="block text-xs font-600 text-slate-600 mb-1.5">Organisateur</label>
            <input
              type="text"
              value={form.organizer}
              onChange={e => set('organizer', e.target.value)}
              placeholder="Nom de l'organisateur"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-600 text-slate-600 mb-1.5">Description</label>
            <textarea
              value={form.description}
              onChange={e => set('description', e.target.value)}
              rows={3}
              placeholder="Description de l'événement..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3 shrink-0 bg-slate-50">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-600 text-slate-600 hover:bg-slate-100 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-600 transition-colors disabled:opacity-60"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {event ? 'Enregistrer' : 'Créer l\'événement'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Event Detail Drawer ──────────────────────────────────────────────────────

interface EventDetailDrawerProps {
  event: TkdEvent;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleRegistration: () => void;
  toggling: boolean;
}

function EventDetailDrawer({ event, onClose, onEdit, onDelete, onToggleRegistration, toggling }: EventDetailDrawerProps) {
  const typeCfg = TYPE_CONFIG[event.event_type] ?? TYPE_CONFIG.Kyorugi;
  const statusCfg = STATUS_CONFIG[event.event_status] ?? STATUS_CONFIG.brouillon;
  const StatusIcon = statusCfg.icon;
  const TypeIcon = typeCfg.icon;

  const regOpen = event.registration_open ?? false;
  const now = new Date();
  const regOpenAt = event.registration_open_at ? new Date(event.registration_open_at) : null;
  const regCloseAt = event.registration_close_at ? new Date(event.registration_close_at) : null;
  const regDeadline = event.registration_deadline ? new Date(event.registration_deadline) : null;

  const regStatus = regOpen
    ? 'Inscriptions ouvertes'
    : regOpenAt && regOpenAt > now
    ? `Ouverture le ${formatDatetime(event.registration_open_at)}`
    : 'Inscriptions fermées';

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="w-full max-w-md bg-white shadow-2xl flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className={`px-5 py-4 border-b border-slate-100 ${typeCfg.bg} shrink-0`}>
          <div className="flex items-center justify-between mb-3">
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/60 text-slate-500 transition-colors">
              <ChevronLeft size={18} />
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={onEdit}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/70 hover:bg-white text-slate-700 text-xs font-600 transition-colors"
              >
                <Edit3 size={12} />
                Modifier
              </button>
              <button
                onClick={onDelete}
                className="p-1.5 rounded-xl bg-white/70 hover:bg-red-50 text-slate-500 hover:text-red-500 transition-colors"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-white/70 shrink-0">
              <TypeIcon size={20} className={typeCfg.color} />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-700 text-slate-800 leading-tight">{event.title}</h2>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${typeCfg.bg} ${typeCfg.color} border ${typeCfg.border}`}>
                  {typeCfg.label}
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${statusCfg.bg} ${statusCfg.color}`}>
                  <StatusIcon size={10} />
                  {statusCfg.label}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Dates */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50 space-y-2">
            <div className="flex items-center gap-2 mb-2">
              <Calendar size={14} className="text-slate-500" />
              <span className="text-xs font-600 text-slate-600">Dates de l'événement</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500 text-xs">Début</span>
              <span className="font-600 text-slate-800 text-xs">{formatDate(event.date_start)}</span>
            </div>
            {event.date_end && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 text-xs">Fin</span>
                <span className="font-600 text-slate-800 text-xs">{formatDate(event.date_end)}</span>
              </div>
            )}
          </div>

          {/* Registration Window */}
          <div className={`p-4 rounded-xl border ${regOpen ? 'border-green-200 bg-green-50' : 'border-slate-200 bg-slate-50'} space-y-2`}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <CalendarDays size={14} className={regOpen ? 'text-green-600' : 'text-slate-500'} />
                <span className="text-xs font-600 text-slate-600">Fenêtre d'inscription</span>
              </div>
              <button
                onClick={onToggleRegistration}
                disabled={toggling}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-600 transition-colors ${
                  regOpen
                    ? 'bg-red-100 text-red-700 hover:bg-red-200' :'bg-green-100 text-green-700 hover:bg-green-200'
                } disabled:opacity-50`}
              >
                {toggling ? (
                  <RefreshCw size={11} className="animate-spin" />
                ) : regOpen ? (
                  <><Lock size={11} />Fermer</>
                ) : (
                  <><Unlock size={11} />Ouvrir</>
                )}
              </button>
            </div>
            <div className={`text-xs font-600 ${regOpen ? 'text-green-700' : 'text-slate-500'}`}>
              {regStatus}
            </div>
            {regOpenAt && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-xs">Ouverture</span>
                <span className="text-xs font-500 text-slate-700">{formatDatetime(event.registration_open_at)}</span>
              </div>
            )}
            {regCloseAt && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-xs">Clôture</span>
                <span className="text-xs font-500 text-slate-700">{formatDatetime(event.registration_close_at)}</span>
              </div>
            )}
            {regDeadline && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-xs">Date limite</span>
                <span className="text-xs font-500 text-slate-700">{formatDate(event.registration_deadline)}</span>
              </div>
            )}
          </div>

          {/* Location */}
          {(event.venue || event.city) && (
            <div className="p-4 rounded-xl border border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2 mb-2">
                <MapPin size={14} className="text-slate-500" />
                <span className="text-xs font-600 text-slate-600">Lieu</span>
              </div>
              {event.venue && <p className="text-sm font-600 text-slate-800">{event.venue}</p>}
              {event.city && <p className="text-xs text-slate-500 mt-0.5">{event.city}</p>}
            </div>
          )}

          {/* Capacity */}
          {event.capacity && (
            <div className="p-4 rounded-xl border border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2 mb-2">
                <Users size={14} className="text-slate-500" />
                <span className="text-xs font-600 text-slate-600">Capacité</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-700 text-slate-800">{event.capacity} participants max</span>
                {event.participants_count !== undefined && (
                  <span className="text-xs text-slate-500">{event.participants_count} inscrits</span>
                )}
              </div>
              {event.participants_count !== undefined && event.capacity > 0 && (
                <div className="mt-2 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-500 transition-all"
                    style={{ width: `${Math.min(100, (event.participants_count / event.capacity) * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Disciplines */}
          {event.categories && event.categories.length > 0 && (
            <div className="p-4 rounded-xl border border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2 mb-2">
                <BarChart2 size={14} className="text-slate-500" />
                <span className="text-xs font-600 text-slate-600">Disciplines</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {event.categories.map(c => (
                  <span key={c} className="px-2 py-1 rounded-lg bg-blue-100 text-blue-700 text-xs font-600">{c}</span>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          {event.description && (
            <div className="p-4 rounded-xl border border-slate-100 bg-slate-50">
              <p className="text-xs font-600 text-slate-600 mb-1.5">Description</p>
              <p className="text-sm text-slate-700 leading-relaxed">{event.description}</p>
            </div>
          )}

          {/* Organizer */}
          {(event.organizer || event.organizer_level) && (
            <div className="p-4 rounded-xl border border-slate-100 bg-slate-50">
              <p className="text-xs font-600 text-slate-600 mb-1.5">Organisateur</p>
              {event.organizer && <p className="text-sm font-600 text-slate-800">{event.organizer}</p>}
              {event.organizer_level && <p className="text-xs text-slate-500 mt-0.5">Niveau: {event.organizer_level}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Calendar View ────────────────────────────────────────────────────────────

interface CalendarViewProps {
  events: TkdEvent[];
  currentDate: Date;
  onEventClick: (event: TkdEvent) => void;
}

function CalendarView({ events, currentDate, onEventClick }: CalendarViewProps) {
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDow = (firstDay.getDay() + 6) % 7; // Mon=0
  const daysInMonth = lastDay.getDate();

  const cells: (number | null)[] = [
    ...Array(startDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const eventsByDay = useMemo(() => {
    const map: Record<number, TkdEvent[]> = {};
    events.forEach(ev => {
      if (!ev.date_start) return;
      const d = new Date(ev.date_start);
      if (d.getFullYear() === year && d.getMonth() === month) {
        const day = d.getDate();
        if (!map[day]) map[day] = [];
        map[day].push(ev);
      }
    });
    return map;
  }, [events, year, month]);

  const today = new Date();
  const isToday = (day: number) =>
    today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      {/* Day headers */}
      <div className="grid grid-cols-7 border-b border-slate-100">
        {DAYS_FR.map(d => (
          <div key={d} className="py-3 text-center text-xs font-600 text-slate-500">
            {d}
          </div>
        ))}
      </div>

      {/* Cells */}
      <div className="grid grid-cols-7">
        {cells.map((day, idx) => {
          const dayEvents = day ? (eventsByDay[day] ?? []) : [];
          const todayCell = day ? isToday(day) : false;
          return (
            <div
              key={idx}
              className={`min-h-[100px] p-2 border-b border-r border-slate-100 last:border-r-0 ${
                !day ? 'bg-slate-50/50' : 'bg-white hover:bg-slate-50/50'
              } ${idx % 7 === 6 ? 'border-r-0' : ''}`}
            >
              {day && (
                <>
                  <div className={`w-7 h-7 flex items-center justify-center rounded-full text-xs font-600 mb-1 ${
                    todayCell ? 'bg-blue-600 text-white' : 'text-slate-600'
                  }`}>
                    {day}
                  </div>
                  <div className="space-y-0.5">
                    {dayEvents.slice(0, 3).map(ev => {
                      const cfg = TYPE_CONFIG[ev.event_type] ?? TYPE_CONFIG.Kyorugi;
                      return (
                        <button
                          key={ev.id}
                          onClick={() => onEventClick(ev)}
                          className={`w-full text-left px-1.5 py-0.5 rounded text-xs font-500 truncate ${cfg.bg} ${cfg.color} hover:opacity-80 transition-opacity`}
                        >
                          {ev.title}
                        </button>
                      );
                    })}
                    {dayEvents.length > 3 && (
                      <p className="text-xs text-slate-400 pl-1">+{dayEvents.length - 3} autres</p>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationEventSchedulerPage() {
  const supabase = createClient();
  const { success: toastSuccess, error: toastError, toasts, removeToast } = useToast();

  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [filterType, setFilterType] = useState<EventType | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<EventStatus | 'all'>('all');
  const [showFilters, setShowFilters] = useState(false);

  // Modals
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<TkdEvent | null>(null);
  const [viewingEvent, setViewingEvent] = useState<TkdEvent | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('tkd_events')
        .select('*')
        .order('date_start', { ascending: true });
      if (error) throw error;
      setEvents((data ?? []) as TkdEvent[]);
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [supabase, toastError]);

  useEffect(() => { loadEvents(); }, [loadEvents]);

  const filteredEvents = useMemo(() => {
    return events.filter(ev => {
      if (filterType !== 'all' && ev.event_type !== filterType) return false;
      if (filterStatus !== 'all' && ev.event_status !== filterStatus) return false;
      return true;
    });
  }, [events, filterType, filterStatus]);

  const calendarEvents = useMemo(() => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    return filteredEvents.filter(ev => {
      if (!ev.date_start) return false;
      const d = new Date(ev.date_start);
      return d.getFullYear() === y && d.getMonth() === m;
    });
  }, [filteredEvents, currentDate]);

  const upcomingEvents = useMemo(() => {
    const now = new Date();
    return filteredEvents
      .filter(ev => ev.date_start && new Date(ev.date_start) >= now)
      .slice(0, 5);
  }, [filteredEvents]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const { error } = await supabase.from('tkd_events').delete().eq('id', id);
      if (error) throw error;
      toastSuccess('Événement supprimé');
      setViewingEvent(null);
      await loadEvents();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur lors de la suppression');
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleRegistration = async (event: TkdEvent) => {
    setTogglingId(event.id);
    try {
      const newOpen = !event.registration_open;
      const { data, error } = await supabase
        .from('tkd_events')
        .update({
          registration_open: newOpen,
          updated_at: new Date().toISOString(),
        })
        .eq('id', event.id).eq('updated_at', event.updated_at).select('id,registration_open,updated_at').maybeSingle();
      if (error || !data || data.registration_open !== newOpen) throw error ?? new Error('Ouverture non confirmée ; rechargez les données.');
      toastSuccess(newOpen ? 'Inscriptions ouvertes' : 'Inscriptions fermées');
      setViewingEvent(prev => prev ? { ...prev, registration_open: newOpen, updated_at: data.updated_at } : null);
      await loadEvents();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setTogglingId(null);
    }
  };

  const prevMonth = () => setCurrentDate(d => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  const nextMonth = () => setCurrentDate(d => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  const goToday = () => setCurrentDate(new Date());

  // Stats
  const stats = useMemo(() => ({
    total: events.length,
    upcoming: events.filter(e => e.date_start && new Date(e.date_start) >= new Date()).length,
    open: events.filter(e => e.registration_open).length,
    thisMonth: calendarEvents.length,
  }), [events, calendarEvents]);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Page Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-700 text-slate-900">Planification des Événements</h1>
            <p className="text-sm text-slate-500 mt-1">Créez, planifiez et gérez les événements taekwondo de la fédération</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowFilters(f => !f)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-600 transition-colors ${
                showFilters ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              <Filter size={14} />
              Filtres
              {(filterType !== 'all' || filterStatus !== 'all') && (
                <span className="w-2 h-2 rounded-full bg-blue-500" />
              )}
            </button>
            <button
              onClick={() => { setEditingEvent(null); setShowForm(true); }}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-600 transition-colors shadow-sm"
            >
              <Plus size={16} />
              Nouvel événement
            </button>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Total événements', value: stats.total, icon: Calendar, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'À venir', value: stats.upcoming, icon: CalendarDays, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Inscriptions ouvertes', value: stats.open, icon: Unlock, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Ce mois-ci', value: stats.thisMonth, icon: BarChart2, color: 'text-orange-600', bg: 'bg-orange-50' },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
              <div className={`p-2.5 rounded-xl ${s.bg} shrink-0`}>
                <s.icon size={18} className={s.color} />
              </div>
              <div>
                <p className="text-2xl font-700 text-slate-900">{s.value}</p>
                <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        {showFilters && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 flex flex-wrap gap-4 items-center">
            <div className="flex items-center gap-2">
              <span className="text-xs font-600 text-slate-500">Type:</span>
              <div className="flex gap-1.5 flex-wrap">
                <button
                  onClick={() => setFilterType('all')}
                  className={`px-3 py-1 rounded-xl text-xs font-600 transition-colors ${filterType === 'all' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  Tous
                </button>
                {ALL_TYPES.map(t => (
                  <button
                    key={t}
                    onClick={() => setFilterType(t)}
                    className={`px-3 py-1 rounded-xl text-xs font-600 transition-colors ${filterType === t ? `${TYPE_CONFIG[t].bg} ${TYPE_CONFIG[t].color} border ${TYPE_CONFIG[t].border}` : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                  >
                    {TYPE_CONFIG[t].label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-600 text-slate-500">Statut:</span>
              <div className="flex gap-1.5 flex-wrap">
                <button
                  onClick={() => setFilterStatus('all')}
                  className={`px-3 py-1 rounded-xl text-xs font-600 transition-colors ${filterStatus === 'all' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  Tous
                </button>
                {ALL_STATUSES.map(s => (
                  <button
                    key={s}
                    onClick={() => setFilterStatus(s)}
                    className={`px-3 py-1 rounded-xl text-xs font-600 transition-colors ${filterStatus === s ? `${STATUS_CONFIG[s].bg} ${STATUS_CONFIG[s].color}` : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                  >
                    {STATUS_CONFIG[s].label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* View Toggle + Calendar Nav */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setViewMode('calendar')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-600 transition-colors ${viewMode === 'calendar' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}
            >
              <Calendar size={14} />
              Calendrier
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-600 transition-colors ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}
            >
              <List size={14} />
              Liste
            </button>
          </div>

          {viewMode === 'calendar' && (
            <div className="flex items-center gap-2">
              <button onClick={prevMonth} className="p-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-slate-600 transition-colors">
                <ChevronLeft size={16} />
              </button>
              <button onClick={goToday} className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-sm font-600 transition-colors">
                Aujourd'hui
              </button>
              <span className="text-base font-700 text-slate-800 min-w-[160px] text-center">
                {MONTHS_FR[currentDate.getMonth()]} {currentDate.getFullYear()}
              </span>
              <button onClick={nextMonth} className="p-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-slate-600 transition-colors">
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Main Content */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center">
            <RefreshCw size={24} className="animate-spin text-blue-500" />
          </div>
        ) : viewMode === 'calendar' ? (
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
            {/* Calendar */}
            <div className="xl:col-span-3">
              <CalendarView
                events={filteredEvents}
                currentDate={currentDate}
                onEventClick={setViewingEvent}
              />
            </div>

            {/* Sidebar: Upcoming Events */}
            <div className="space-y-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <h3 className="text-sm font-700 text-slate-800 mb-3 flex items-center gap-2">
                  <CalendarDays size={14} className="text-blue-500" />
                  Prochains événements
                </h3>
                {upcomingEvents.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">Aucun événement à venir</p>
                ) : (
                  <div className="space-y-2">
                    {upcomingEvents.map(ev => {
                      const cfg = TYPE_CONFIG[ev.event_type] ?? TYPE_CONFIG.Kyorugi;
                      const TypeIcon = cfg.icon;
                      return (
                        <button
                          key={ev.id}
                          onClick={() => setViewingEvent(ev)}
                          className="w-full text-left p-3 rounded-xl border border-slate-100 hover:border-slate-200 bg-slate-50 hover:bg-white transition-all group"
                        >
                          <div className="flex items-start gap-2">
                            <div className={`p-1.5 rounded-lg ${cfg.bg} shrink-0 mt-0.5`}>
                              <TypeIcon size={12} className={cfg.color} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-600 text-slate-800 truncate">{ev.title}</p>
                              <p className="text-xs text-slate-400 mt-0.5">{formatDate(ev.date_start)}</p>
                              {ev.city && <p className="text-xs text-slate-400 truncate">{ev.city}</p>}
                            </div>
                          </div>
                          {ev.registration_open && (
                            <div className="mt-1.5 flex items-center gap-1">
                              <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                              <span className="text-xs text-green-600 font-500">Inscriptions ouvertes</span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Legend */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <h3 className="text-xs font-700 text-slate-600 mb-3">Légende</h3>
                <div className="space-y-1.5">
                  {ALL_TYPES.map(t => {
                    const cfg = TYPE_CONFIG[t];
                    const Icon = cfg.icon;
                    return (
                      <div key={t} className="flex items-center gap-2">
                        <div className={`p-1 rounded ${cfg.bg}`}>
                          <Icon size={10} className={cfg.color} />
                        </div>
                        <span className="text-xs text-slate-600">{cfg.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* List View */
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            {filteredEvents.length === 0 ? (
              <div className="p-16 text-center">
                <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-4">
                  <Calendar size={28} className="text-slate-400" />
                </div>
                <p className="text-slate-600 font-600 mb-1">Aucun événement trouvé</p>
                <p className="text-sm text-slate-400 mb-5">Créez votre premier événement pour commencer</p>
                <button
                  onClick={() => { setEditingEvent(null); setShowForm(true); }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-600 transition-colors"
                >
                  <Plus size={16} />
                  Créer un événement
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredEvents.map(ev => {
                  const cfg = TYPE_CONFIG[ev.event_type] ?? TYPE_CONFIG.Kyorugi;
                  const statusCfg = STATUS_CONFIG[ev.event_status] ?? STATUS_CONFIG.brouillon;
                  const TypeIcon = cfg.icon;
                  const StatusIcon = statusCfg.icon;
                  return (
                    <div key={ev.id} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50 transition-colors group">
                      <div className={`p-2.5 rounded-xl ${cfg.bg} shrink-0`}>
                        <TypeIcon size={16} className={cfg.color} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-600 text-slate-800">{ev.title}</p>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${statusCfg.bg} ${statusCfg.color}`}>
                            <StatusIcon size={10} />
                            {statusCfg.label}
                          </span>
                          {ev.registration_open && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-green-100 text-green-700">
                              <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                              Inscriptions ouvertes
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          <span className="flex items-center gap-1 text-xs text-slate-400">
                            <Calendar size={11} />
                            {formatDate(ev.date_start)}
                            {ev.date_end && ev.date_end !== ev.date_start && ` – ${formatDate(ev.date_end)}`}
                          </span>
                          {(ev.venue || ev.city) && (
                            <span className="flex items-center gap-1 text-xs text-slate-400">
                              <MapPin size={11} />
                              {[ev.venue, ev.city].filter(Boolean).join(', ')}
                            </span>
                          )}
                          {ev.capacity && (
                            <span className="flex items-center gap-1 text-xs text-slate-400">
                              <Users size={11} />
                              {ev.capacity} max
                            </span>
                          )}
                          {ev.registration_deadline && (
                            <span className="flex items-center gap-1 text-xs text-slate-400">
                              <Clock size={11} />
                              Limite: {formatDate(ev.registration_deadline)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          onClick={() => setViewingEvent(ev)}
                          className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                          title="Voir les détails"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          onClick={() => { setEditingEvent(ev); setShowForm(true); }}
                          className="p-2 rounded-xl hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors"
                          title="Modifier"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          onClick={() => handleDelete(ev.id)}
                          disabled={deletingId === ev.id}
                          className="p-2 rounded-xl hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors disabled:opacity-50"
                          title="Supprimer"
                        >
                          {deletingId === ev.id ? <RefreshCw size={15} className="animate-spin" /> : <Trash2 size={15} />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Event Form Modal */}
      {showForm && (
        <EventFormModal
          event={editingEvent}
          onClose={() => { setShowForm(false); setEditingEvent(null); }}
          onSaved={loadEvents}
        />
      )}

      {/* Event Detail Drawer */}
      {viewingEvent && (
        <EventDetailDrawer
          event={viewingEvent}
          onClose={() => setViewingEvent(null)}
          onEdit={() => { setEditingEvent(viewingEvent); setViewingEvent(null); setShowForm(true); }}
          onDelete={() => handleDelete(viewingEvent.id)}
          onToggleRegistration={() => handleToggleRegistration(viewingEvent)}
          toggling={togglingId === viewingEvent.id}
        />
      )}
    </div>
  );
}
