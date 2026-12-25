'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import EventFilesSection from '@/components/EventFilesSection';
import EventSponsorsPanel from '@/components/EventSponsorsPanel';
import { createClient } from '@/lib/supabase/client';
import { useAuth, FederationRole } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Plus, Pencil, Trash2, Eye, Search, Calendar, MapPin, Users, X, Swords, Star, Layers, Clock, CheckCircle2, AlertCircle, ChevronDown, LayoutGrid, List, Mail, Phone, Flag, CalendarDays } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type EventType = 'Kyorugi' | 'Poomsae' | 'Casse';
type EventStatus = 'brouillon' | 'publié' | 'en cours' | 'terminé' | 'annulé';
type EventLevel = 'Local' | 'Régional' | 'National' | 'International';
type ViewMode = 'grid' | 'list';

interface TkdEvent {
  id: string;
  title: string;
  event_type: EventType;
  event_status: EventStatus;
  event_level: EventLevel;
  description?: string;
  date_start: string;
  date_end?: string;
  time_start?: string;
  time_end?: string;
  registration_deadline?: string;
  venue?: string;
  city?: string;
  address?: string;
  organizer?: string;
  organizer_level?: string;
  participant_limit: number;
  participants_count: number;
  categories: string[];
  contact_email?: string;
  contact_phone?: string;
  notes?: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

type ModalMode = 'create' | 'edit' | 'view' | 'delete';

// ─── Config ───────────────────────────────────────────────────────────────────

const typeConfig: Record<EventType, { icon: React.ElementType; color: string; bg: string; border: string; dot: string }> = {
  Kyorugi: { icon: Swords,  color: 'text-primary-700',   bg: 'bg-primary-50',   border: 'border-primary-200',   dot: 'bg-primary-500' },
  Poomsae: { icon: Star,    color: 'text-purple-700',    bg: 'bg-purple-50',    border: 'border-purple-200',    dot: 'bg-purple-500' },
  Casse:   { icon: Layers,  color: 'text-secondary-700', bg: 'bg-secondary-50', border: 'border-secondary-200', dot: 'bg-secondary-500' },
};

const statusConfig: Record<EventStatus, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  brouillon:  { icon: Clock,        color: 'text-navy-500',      bg: 'bg-navy-50 border border-navy-200',          label: 'Brouillon' },
  'publié':   { icon: Flag,         color: 'text-blue-700',      bg: 'bg-blue-50 border border-blue-200',          label: 'Publié' },
  'en cours': { icon: AlertCircle,  color: 'text-secondary-700', bg: 'bg-secondary-50 border border-secondary-200', label: 'En cours' },
  'terminé':  { icon: CheckCircle2, color: 'text-green-700',     bg: 'bg-green-50 border border-green-200',        label: 'Terminé' },
  'annulé':   { icon: X,            color: 'text-red-700',       bg: 'bg-red-50 border border-red-200',            label: 'Annulé' },
};

const levelColors: Record<EventLevel, string> = {
  Local:          'bg-navy-100 text-navy-700',
  Régional:       'bg-blue-100 text-blue-700',
  National:       'bg-primary-100 text-primary-700',
  International:  'bg-purple-100 text-purple-700',
};

const ALL_TYPES: EventType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const ALL_STATUSES: EventStatus[] = ['brouillon', 'publié', 'en cours', 'terminé', 'annulé'];
const ALL_LEVELS: EventLevel[] = ['Local', 'Régional', 'National', 'International'];
const ORGANIZER_LEVELS = ['Fédération', 'Ligue', 'Club'];

function mapAuthRole(role: FederationRole | null) {
  const canManage: FederationRole[] = ['federation', 'ligue', 'club'];
  return {
    canCreate: role ? canManage.includes(role) : false,
    canEdit:   role ? canManage.includes(role) : false,
    canDelete: role ? ['federation', 'ligue'].includes(role) : false,
  };
}

function formatDate(d?: string) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateRange(start: string, end?: string) {
  if (!end || end === start) return formatDate(start);
  return `${formatDate(start)} – ${formatDate(end)}`;
}

// ─── Event Form Modal ─────────────────────────────────────────────────────────

interface EventModalProps {
  mode: ModalMode;
  event?: TkdEvent;
  onClose: () => void;
  onSaved: () => void;
}

function EventModal({ mode, event, onClose, onSaved }: EventModalProps) {
  const supabase = createClient();
  const { user, role, isSuperAdmin } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();

  const isView   = mode === 'view';
  const isDelete = mode === 'delete';
  const isCreate = mode === 'create';
  const isEdit   = mode === 'edit';
  const canManageSponsors = isSuperAdmin || role === 'federation' || role === 'ligue' || role === 'club' || role === 'organisateur';

  const [saving, setSaving] = useState(false);
  const [catInput, setCatInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<Partial<TkdEvent>>(
    event ?? {
      event_type: 'Kyorugi',
      event_status: 'brouillon',
      event_level: 'Régional',
      organizer_level: 'Fédération',
      participant_limit: 100,
      participants_count: 0,
      categories: [],
    }
  );

  const set = (k: keyof TkdEvent, v: unknown) => {
    setForm(f => ({ ...f, [k]: v }));
    setFieldErrors(fe => ({ ...fe, [k]: '' }));
  };

  const addCategory = () => {
    const val = catInput.trim();
    if (!val) return;
    set('categories', [...(form.categories ?? []), val]);
    setCatInput('');
  };

  const removeCategory = (i: number) => {
    set('categories', (form.categories ?? []).filter((_, idx) => idx !== i));
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.title?.trim()) errs.title = 'Le titre de l\'événement est obligatoire.';
    if (!form.date_start) errs.date_start = 'La date de début est obligatoire.';
    if (form.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact_email)) {
      errs.contact_email = 'Format d\'email invalide.';
    }
    if (form.date_end && form.date_start && form.date_end < form.date_start) {
      errs.date_end = 'La date de fin ne peut pas être avant la date de début.';
    }
    if (form.registration_deadline && form.date_start && form.registration_deadline > form.date_start) {
      errs.registration_deadline = 'La clôture des inscriptions doit être avant la date de début.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) {
      toastError('Veuillez corriger les erreurs dans le formulaire');
      return;
    }

    if (!form.title?.trim()) { toastError('Le titre est requis'); return; }
    if (!form.date_start)    { toastError('La date de début est requise'); return; }

    setSaving(true);
    try {
      const payload = {
        title:                form.title?.trim(),
        event_type:           form.event_type ?? 'Kyorugi',
        event_status:         form.event_status ?? 'brouillon',
        event_level:          form.event_level ?? 'Régional',
        description:          form.description ?? null,
        date_start:           form.date_start,
        date_end:             form.date_end ?? null,
        time_start:           form.time_start ?? null,
        time_end:             form.time_end ?? null,
        registration_deadline: form.registration_deadline ?? null,
        venue:                form.venue ?? null,
        city:                 form.city ?? null,
        address:              form.address ?? null,
        organizer:            form.organizer ?? null,
        organizer_level:      form.organizer_level ?? 'Fédération',
        participant_limit:    form.participant_limit ?? 0,
        participants_count:   form.participants_count ?? 0,
        categories:           form.categories ?? [],
        contact_email:        form.contact_email ?? null,
        contact_phone:        form.contact_phone ?? null,
        notes:                form.notes ?? null,
        created_by:           user?.id ?? null,
      };

      let dbError;
      if (isCreate) {
        const { error } = await supabase.from('tkd_events').insert(payload);
        dbError = error;
      } else if (isEdit && event) {
        const { error } = await supabase.from('tkd_events').update(payload).eq('id', event.id);
        dbError = error;
      }

      if (dbError) throw dbError;
      toastSuccess(isCreate ? 'Événement créé avec succès' : 'Événement mis à jour');
      onSaved();
      onClose();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!event) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('tkd_events').delete().eq('id', event.id);
      if (error) throw error;
      toastSuccess('Événement supprimé');
      onSaved();
      onClose();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur lors de la suppression');
    } finally {
      setSaving(false);
    }
  };

  const titles: Record<ModalMode, string> = {
    create: 'Nouvel événement',
    edit:   'Modifier l\'événement',
    view:   'Détails de l\'événement',
    delete: 'Supprimer l\'événement',
  };

  const inputClass = (field: string) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 focus:outline-none focus:ring-2 transition-all ${
      fieldErrors[field]
        ? 'border-red-400 focus:border-red-400 focus:ring-red-100' :'border-navy-200 focus:ring-primary-300 focus:border-primary-400'
    }`;

  const TypeIcon = form.event_type ? typeConfig[form.event_type].icon : Swords;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${form.event_type ? typeConfig[form.event_type].bg : 'bg-primary-50'}`}>
              <TypeIcon size={18} className={form.event_type ? typeConfig[form.event_type].color : 'text-primary-600'} />
            </div>
            <div>
              <h2 className="text-base font-700 text-navy-800">{titles[mode]}</h2>
              {event && <p className="text-xs text-navy-400 mt-1.5 truncate max-w-xs">{event.title}</p>}
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5">
          {isDelete ? (
            <div className="text-center py-6">
              <div className="w-14 h-14 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
                <Trash2 size={24} className="text-red-600" />
              </div>
              <p className="text-navy-700 font-500 mb-2">Êtes-vous sûr de vouloir supprimer cet événement ?</p>
              <p className="text-sm text-navy-500 font-600">« {event?.title} »</p>
              <p className="text-xs text-navy-400 mt-3">Cette action est irréversible. Les fichiers associés seront également supprimés.</p>
            </div>
          ) : isView && event ? (
            <div className="space-y-6">
              {/* Status + type badges */}
              <div className="flex flex-wrap gap-2">
                {(() => { const sc = statusConfig[event.event_status]; const SI = sc.icon; return (
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
                    <SI size={12} />{sc.label}
                  </span>
                ); })()}
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 ${typeConfig[event.event_type].bg} ${typeConfig[event.event_type].color} border ${typeConfig[event.event_type].border}`}>
                  {event.event_type}
                </span>
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-600 ${levelColors[event.event_level]}`}>
                  {event.event_level}
                </span>
              </div>

              {event.description && (
                <p className="text-sm text-navy-600 leading-relaxed bg-navy-50 rounded-xl p-4">{event.description}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <InfoRow icon={CalendarDays} label="Dates" value={formatDateRange(event.date_start, event.date_end)} />
                {(event.time_start || event.time_end) && (
                  <InfoRow icon={Clock} label="Horaires" value={`${event.time_start ?? ''} – ${event.time_end ?? ''}`} />
                )}
                {event.registration_deadline && (
                  <InfoRow icon={Calendar} label="Clôture inscriptions" value={formatDate(event.registration_deadline)} />
                )}
                {event.city && (
                  <InfoRow icon={MapPin} label="Ville / Lieu" value={`${event.city}${event.venue ? ` — ${event.venue}` : ''}`} />
                )}
                {event.address && (
                  <InfoRow icon={MapPin} label="Adresse" value={event.address} />
                )}
                {event.organizer && (
                  <InfoRow icon={Flag} label="Organisateur" value={`${event.organizer} (${event.organizer_level ?? ''})`} />
                )}
                <InfoRow icon={Users} label="Participants" value={`${event.participants_count} / ${event.participant_limit > 0 ? event.participant_limit : '∞'}`} />
                {event.contact_email && (
                  <InfoRow icon={Mail} label="Email contact" value={event.contact_email} />
                )}
                {event.contact_phone && (
                  <InfoRow icon={Phone} label="Téléphone" value={event.contact_phone} />
                )}
              </div>

              {/* Categories */}
              {(event.categories?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-1 mb-4">
                  {event.categories?.slice(0, 3).map((c, i) => (
                    <span key={i} className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-600 text-xs font-500">{c}</span>
                  ))}
                  {(event.categories?.length ?? 0) > 3 && (
                    <span className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-400 text-xs">+{(event.categories?.length ?? 0) - 3}</span>
                  )}
                </div>
              )}

              {event.notes && (
                <div>
                  <p className="text-xs font-600 text-navy-500 uppercase tracking-wide mb-2">Notes</p>
                  <p className="text-sm text-navy-600 bg-amber-50 border border-amber-100 rounded-xl p-3">{event.notes}</p>
                </div>
              )}

              <div className="border-t border-navy-100 pt-4">
                <EventSponsorsPanel
                  eventType="activity"
                  eventId={event.id}
                  eventName={event.title}
                  canManage={canManageSponsors}
                />
              </div>

              {/* Files */}
              <div className="border-t border-navy-100 pt-4">
                <EventFilesSection eventType="competition" eventId={event.id} eventName={event.title} canUpload={true} />
              </div>
            </div>
          ) : (
            /* Create / Edit form */
            <div className="space-y-5">
              {/* Row 1: Title */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={form.title ?? ''}
                  onChange={e => set('title', e.target.value)}
                  placeholder="Nom de l'événement"
                  className={inputClass('title')}
                />
                {fieldErrors.title && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.title}</p>}
              </div>

              {/* Row 2: Type / Status / Level */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Type <span className="text-red-500">*</span></label>
                  <select
                    value={form.event_type ?? 'Kyorugi'}
                    onChange={e => set('event_type', e.target.value as EventType)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    {ALL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                  <select
                    value={form.event_status ?? 'brouillon'}
                    onChange={e => set('event_status', e.target.value as EventStatus)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    {ALL_STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau</label>
                  <select
                    value={form.event_level ?? 'Régional'}
                    onChange={e => set('event_level', e.target.value as EventLevel)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    {ALL_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>

              {/* Row 3: Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Date début <span className="text-red-500">*</span></label>
                  <input type="date" value={form.date_start ?? ''} onChange={e => set('date_start', e.target.value)}
                    className={inputClass('date_start')} />
                  {fieldErrors.date_start && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.date_start}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Date fin</label>
                  <input type="date" value={form.date_end ?? ''} onChange={e => set('date_end', e.target.value)}
                    className={inputClass('date_end')} />
                  {fieldErrors.date_end && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.date_end}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Clôture inscriptions</label>
                  <input type="date" value={form.registration_deadline ?? ''} onChange={e => set('registration_deadline', e.target.value)}
                    className={inputClass('registration_deadline')} />
                  {fieldErrors.registration_deadline && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.registration_deadline}</p>}
                </div>
              </div>

              {/* Row 4: Times */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Heure début</label>
                  <input type="time" value={form.time_start ?? ''} onChange={e => set('time_start', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Heure fin</label>
                  <input type="time" value={form.time_end ?? ''} onChange={e => set('time_end', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>

              {/* Row 5: Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Ville</label>
                  <input type="text" list="ci-municipalities" value={form.city ?? ''} onChange={e => set('city', e.target.value)} placeholder="Commune"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu / Salle</label>
                  <input type="text" value={form.venue ?? ''} onChange={e => set('venue', e.target.value)} placeholder="Ex: Salle Omnisports"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Adresse complète</label>
                <input type="text" value={form.address ?? ''} onChange={e => set('address', e.target.value)} placeholder="Adresse"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>

              {/* Row 6: Organizer */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Organisateur</label>
                  <input type="text" value={form.organizer ?? ''} onChange={e => set('organizer', e.target.value)} placeholder="Nom de l'organisateur"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau organisateur</label>
                  <select value={form.organizer_level ?? 'Fédération'} onChange={e => set('organizer_level', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                    {ORGANIZER_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>

              {/* Row 7: Participants */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Limite participants <span className="text-navy-400 font-400">(0 = illimité)</span></label>
                  <input type="number" min={0} value={form.participant_limit ?? 0} onChange={e => set('participant_limit', parseInt(e.target.value) || 0)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Participants inscrits</label>
                  <input type="number" min={0} value={form.participants_count ?? 0} onChange={e => set('participants_count', parseInt(e.target.value) || 0)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>

              {/* Row 8: Categories */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégories</label>
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    value={catInput}
                    onChange={e => setCatInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } }}
                    placeholder="Ex: U18 -55kg"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                  <button type="button" onClick={addCategory}
                    className="px-4 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 transition-colors">
                    <Plus size={15} />
                  </button>
                </div>
                {(form.categories ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {(form.categories ?? []).map((c, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-navy-100 text-navy-700 text-xs font-500">
                        {c}
                        <button onClick={() => removeCategory(i)} className="hover:text-red-500 transition-colors"><X size={11} /></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Row 9: Contact */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Email contact</label>
                  <input type="email" value={form.contact_email ?? ''} onChange={e => set('contact_email', e.target.value)} placeholder="contact@example.com"
                    className={inputClass('contact_email')} />
                  {fieldErrors.contact_email && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.contact_email}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
                  <input type="tel" value={form.contact_phone ?? ''} onChange={e => set('contact_phone', e.target.value)} placeholder="+225 XX XX XX XX XX"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>

              {/* Row 10: Description */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Description</label>
                <textarea rows={3} value={form.description ?? ''} onChange={e => set('description', e.target.value)} placeholder="Description de l'événement..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
              </div>

              {/* Row 11: Notes */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes internes</label>
                <textarea rows={2} value={form.notes ?? ''} onChange={e => set('notes', e.target.value)} placeholder="Notes réservées aux administrateurs..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none" />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 shrink-0 bg-navy-50/50">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-colors">
            {isView ? 'Fermer' : 'Annuler'}
          </button>
          {!isView && (
            <button
              onClick={isDelete ? handleDelete : handleSave}
              disabled={saving}
              className={`px-5 py-2 rounded-xl text-sm font-600 text-white transition-colors disabled:opacity-60 ${
                isDelete ? 'bg-red-600 hover:bg-red-700' : 'bg-primary-600 hover:bg-primary-700'
              }`}
            >
              {saving ? 'En cours...' : isDelete ? 'Supprimer' : isCreate ? 'Créer l\'événement' : 'Enregistrer'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-lg bg-navy-100 flex items-center justify-center shrink-0 mt-0.5">
        <Icon size={13} className="text-navy-500" />
      </div>
      <div>
        <p className="text-xs text-navy-400 font-500">{label}</p>
        <p className="text-sm text-navy-700 font-500 mt-0.5">{value}</p>
      </div>
    </div>
  );
}

// ─── Event Card ───────────────────────────────────────────────────────────────

function EventCard({ event, onView, onEdit, onDelete, canEdit, canDelete }: {
  event: TkdEvent;
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const tc = typeConfig[event.event_type];
  const sc = statusConfig[event.event_status];
  const TypeIcon = tc.icon;
  const StatusIcon = sc.icon;
  const pct = event.participant_limit > 0 ? Math.min(100, Math.round((event.participants_count / event.participant_limit) * 100)) : null;

  return (
    <div className="bg-white rounded-2xl border border-navy-100 card-shadow hover:card-shadow-md transition-all duration-200 overflow-hidden group">
      {/* Color strip */}
      <div className={`h-1 w-full ${tc.dot}`} />
      <div className="p-5">
        {/* Top row */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`p-2 rounded-xl ${tc.bg} shrink-0`}>
              <TypeIcon size={16} className={tc.color} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-700 text-navy-800 leading-tight line-clamp-2">{event.title}</h3>
              <span className={`inline-block mt-1 text-xs font-600 px-2 py-0.5 rounded-full ${levelColors[event.event_level]}`}>
                {event.event_level}
              </span>
            </div>
          </div>
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 shrink-0 ${sc.bg} ${sc.color}`}>
            <StatusIcon size={11} />
            {sc.label}
          </span>
        </div>

        {/* Meta */}
        <div className="space-y-1.5 mb-4">
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <CalendarDays size={12} className="shrink-0" />
            <span>{formatDateRange(event.date_start, event.date_end)}</span>
          </div>
          {event.city && (
            <div className="flex items-center gap-2 text-xs text-navy-500">
              <MapPin size={12} className="shrink-0" />
              <span className="truncate">{event.city}{event.venue ? ` — ${event.venue}` : ''}</span>
            </div>
          )}
          {event.registration_deadline && (
            <div className="flex items-center gap-2 text-xs text-navy-400">
              <Clock size={12} className="shrink-0" />
              <span>Clôture: {formatDate(event.registration_deadline)}</span>
            </div>
          )}
        </div>

        {/* Participant bar */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-navy-500 flex items-center gap-1"><Users size={11} /> Participants</span>
            <span className="text-xs font-600 text-navy-700">
              {event.participants_count}{event.participant_limit > 0 ? ` / ${event.participant_limit}` : ''}
            </span>
          </div>
          {pct !== null && (
            <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-primary-500'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>

        {/* Categories */}
        {(event.categories?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1 mb-4">
            {event.categories?.slice(0, 3).map((c, i) => (
              <span key={i} className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-600 text-xs font-500">{c}</span>
            ))}
            {(event.categories?.length ?? 0) > 3 && (
              <span className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-400 text-xs">+{(event.categories?.length ?? 0) - 3}</span>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2 pt-3 border-t border-navy-50">
          <button onClick={onView}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-600 text-navy-600 hover:bg-navy-50 transition-colors">
            <Eye size={13} /> Voir
          </button>
          {canEdit && (
            <button onClick={onEdit}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-600 text-primary-600 hover:bg-primary-50 transition-colors">
              <Pencil size={13} /> Modifier
            </button>
          )}
          {canDelete && (
            <button onClick={onDelete}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-600 text-red-500 hover:bg-red-50 transition-colors">
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function EventsPage() {
  const supabase = createClient();
  const { role, isSuperAdmin } = useAuth();
  const { success: toastSuccess, error: toastError, toasts, removeToast } = useToast();

  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<EventType | 'Tous'>('Tous');
  const [filterStatus, setFilterStatus] = useState<EventStatus | 'Tous'>('Tous');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [modal, setModal] = useState<{ mode: ModalMode; event?: TkdEvent } | null>(null);

  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canDelete: true }
    : mapAuthRole(role);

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

  const filtered = events.filter(e => {
    const matchSearch = !search || e.title.toLowerCase().includes(search.toLowerCase()) ||
      e.city?.toLowerCase().includes(search.toLowerCase()) ||
      e.organizer?.toLowerCase().includes(search.toLowerCase());
    const matchType   = filterType === 'Tous' || e.event_type === filterType;
    const matchStatus = filterStatus === 'Tous' || e.event_status === filterStatus;
    return matchSearch && matchType && matchStatus;
  });

  // Stats
  const stats = {
    total:    events.length,
    kyorugi:  events.filter(e => e.event_type === 'Kyorugi').length,
    poomsae:  events.filter(e => e.event_type === 'Poomsae').length,
    casse:    events.filter(e => e.event_type === 'Casse').length,
    upcoming: events.filter(e => e.event_status === 'publié' || e.event_status === 'brouillon').length,
  };

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        {/* Page header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Événements</h1>
            <p className="text-sm text-navy-500 mt-1">Gestion des événements Kyorugi, Poomsae et Casse</p>
          </div>
          {perms.canCreate && (
            <button
              onClick={() => setModal({ mode: 'create' })}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 shadow-sm"
            >
              <Plus size={16} />
              Nouvel événement
            </button>
          )}
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          {[
            { label: 'Total',    value: stats.total,    icon: CalendarDays, color: 'text-navy-600',      bg: 'bg-navy-100' },
            { label: 'Kyorugi', value: stats.kyorugi,  icon: Swords,       color: 'text-primary-600',   bg: 'bg-primary-100' },
            { label: 'Poomsae', value: stats.poomsae,  icon: Star,         color: 'text-purple-600',    bg: 'bg-purple-100' },
            { label: 'Casse',   value: stats.casse,    icon: Layers,       color: 'text-secondary-600', bg: 'bg-secondary-100' },
            { label: 'À venir', value: stats.upcoming, icon: Clock,        color: 'text-blue-600',      bg: 'bg-blue-100' },
          ].map(s => {
            const SI = s.icon;
            return (
              <div key={s.label} className="bg-white rounded-2xl border border-navy-100 card-shadow p-4 flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl ${s.bg} flex items-center justify-center shrink-0`}>
                  <SI size={16} className={s.color} />
                </div>
                <div>
                  <p className="text-xl font-800 text-navy-800 leading-none">{s.value}</p>
                  <p className="text-xs text-navy-500 mt-0.5">{s.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher un événement..."
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
              />
            </div>

            {/* Type filter */}
            <div className="relative">
              <select
                value={filterType}
                onChange={e => setFilterType(e.target.value as EventType | 'Tous')}
                className="pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white appearance-none cursor-pointer"
              >
                <option value="Tous">Tous les types</option>
                {ALL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>

            {/* Status filter */}
            <div className="relative">
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value as EventStatus | 'Tous')}
                className="pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white appearance-none cursor-pointer"
              >
                <option value="Tous">Tous les statuts</option>
                {ALL_STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>

            {/* View toggle */}
            <div className="flex items-center gap-1 bg-navy-50 rounded-xl p-1">
              <button onClick={() => setViewMode('grid')}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-white card-shadow text-primary-600' : 'text-navy-400 hover:text-navy-600'}`}>
                <LayoutGrid size={15} />
              </button>
              <button onClick={() => setViewMode('list')}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-white card-shadow text-primary-600' : 'text-navy-400 hover:text-navy-600'}`}>
                <List size={15} />
              </button>
            </div>
          </div>

          {/* Active filters */}
          {(filterType !== 'Tous' || filterStatus !== 'Tous' || search) && (
            <div className="flex items-center gap-2 mt-3 pt-3 border-t border-navy-100">
              <span className="text-xs text-navy-400">Filtres actifs:</span>
              {search && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-navy-100 text-navy-600 text-xs font-500">
                  "{search}" <button onClick={() => setSearch('')}><X size={10} /></button>
                </span>
              )}
              {filterType !== 'Tous' && (
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-500 ${typeConfig[filterType].bg} ${typeConfig[filterType].color}`}>
                  {filterType} <button onClick={() => setFilterType('Tous')}><X size={10} /></button>
                </span>
              )}
              {filterStatus !== 'Tous' && (
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-500 ${statusConfig[filterStatus].bg} ${statusConfig[filterStatus].color}`}>
                  {statusConfig[filterStatus].label} <button onClick={() => setFilterStatus('Tous')}><X size={10} /></button>
                </span>
              )}
              <button onClick={() => { setSearch(''); setFilterType('Tous'); setFilterStatus('Tous'); }}
                className="ml-auto text-xs text-navy-400 hover:text-navy-600 transition-colors">
                Effacer tout
              </button>
            </div>
          )}
        </div>

        {/* Results count */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm text-navy-500">
            {loading ? 'Chargement...' : `${filtered.length} événement${filtered.length !== 1 ? 's' : ''} trouvé${filtered.length !== 1 ? 's' : ''}`}
          </p>
        </div>

        {/* Content */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-navy-100 h-64 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20">
            <div className="w-16 h-16 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-4">
              <CalendarDays size={28} className="text-navy-400" />
            </div>
            <p className="text-navy-600 font-600 mb-1">Aucun événement trouvé</p>
            <p className="text-sm text-navy-400">
              {search || filterType !== 'Tous' || filterStatus !== 'Tous' ?'Essayez de modifier vos filtres de recherche' :'Créez votre premier événement en cliquant sur « Nouvel événement »'}
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map(e => (
              <EventCard
                key={e.id}
                event={e}
                canEdit={perms.canEdit}
                canDelete={perms.canDelete}
                onView={() => setModal({ mode: 'view', event: e })}
                onEdit={() => setModal({ mode: 'edit', event: e })}
                onDelete={() => setModal({ mode: 'delete', event: e })}
              />
            ))}
          </div>
        ) : (
          /* List view */
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-100 bg-navy-50/50">
                  <th className="text-left px-5 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Événement</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Dates</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Lieu</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Participants</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((e, idx) => {
                  const tc = typeConfig[e.event_type];
                  const sc = statusConfig[e.event_status];
                  const TypeIcon = tc.icon;
                  const StatusIcon = sc.icon;
                  return (
                    <tr key={e.id} className={`border-b border-navy-50 hover:bg-navy-50/50 transition-colors ${idx % 2 === 0 ? '' : 'bg-navy-50/20'}`}>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className={`p-1.5 rounded-lg ${tc.bg} shrink-0`}>
                            <TypeIcon size={14} className={tc.color} />
                          </div>
                          <div>
                            <p className="font-600 text-navy-800 line-clamp-1">{e.title}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-xs text-navy-400">{e.event_type}</span>
                              <span className={`text-xs font-500 px-1.5 py-0.5 rounded ${levelColors[e.event_level]}`}>{e.event_level}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-navy-600 hidden md:table-cell whitespace-nowrap">
                        {formatDateRange(e.date_start, e.date_end)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-navy-500 hidden lg:table-cell">
                        {e.city ?? '—'}{e.venue ? ` — ${e.venue}` : ''}
                      </td>
                      <td className="px-4 py-3.5 hidden sm:table-cell">
                        <span className="text-xs font-600 text-navy-700">
                          {e.participants_count}{e.participant_limit > 0 ? ` / ${e.participant_limit}` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
                          <StatusIcon size={10} />{sc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1">
                          <button onClick={() => setModal({ mode: 'view', event: e })}
                            className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors" title="Voir">
                            <Eye size={14} />
                          </button>
                          {perms.canEdit && (
                            <button onClick={() => setModal({ mode: 'edit', event: e })}
                              className="p-1.5 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors" title="Modifier">
                              <Pencil size={14} />
                            </button>
                          )}
                          {perms.canDelete && (
                            <button onClick={() => setModal({ mode: 'delete', event: e })}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors" title="Supprimer">
                              <Trash2 size={14} />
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
        )}
      </main>

      {/* Modal */}
      {modal && (
        <EventModal
          mode={modal.mode}
          event={modal.event}
          onClose={() => setModal(null)}
          onSaved={loadEvents}
        />
      )}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
