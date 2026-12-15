'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Plus, Pencil, Trash2, Eye, Search, Calendar, MapPin, Users, X,
  Swords, Star, Layers, Clock, CheckCircle2, AlertCircle, ChevronDown,
  Mail, Phone, Flag, CalendarDays, Shield, Filter, RefreshCw,
  UserPlus, UserMinus, UserCheck, ChevronLeft, Archive, ArchiveRestore,
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type EventType = 'Kyorugi' | 'Poomsae' | 'Casse';
type EventStatus = 'brouillon' | 'publié' | 'en cours' | 'terminé' | 'annulé' | 'archivé';
type EventLevel = 'Local' | 'Régional' | 'National' | 'International';
type ModalMode = 'create' | 'edit' | 'view' | 'delete' | 'archive' | 'unarchive';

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

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  age: number;
  gender: string;
  status: string;
  email?: string;
}

interface EventAthleteAssignment {
  id: string;
  event_id: string;
  athlete_id: string;
  category?: string;
  notes?: string;
  assigned_at: string;
  athlete?: Athlete;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const TYPE_CONFIG: Record<EventType, { icon: React.ElementType; color: string; bg: string; border: string; dot: string; label: string }> = {
  Kyorugi: { icon: Swords,  color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    dot: 'bg-blue-500',    label: 'Kyorugi' },
  Poomsae: { icon: Star,    color: 'text-purple-700',  bg: 'bg-purple-50',  border: 'border-purple-200',  dot: 'bg-purple-500',  label: 'Poomsae' },
  Casse:   { icon: Layers,  color: 'text-orange-700',  bg: 'bg-orange-50',  border: 'border-orange-200',  dot: 'bg-orange-500',  label: 'Casse' },
};

const STATUS_CONFIG: Record<EventStatus, { icon: React.ElementType; color: string; bg: string; label: string }> = {
  brouillon:  { icon: Clock,          color: 'text-slate-600',  bg: 'bg-slate-100',  label: 'Brouillon' },
  'publié':   { icon: Flag,           color: 'text-blue-700',   bg: 'bg-blue-100',   label: 'Publié' },
  'en cours': { icon: AlertCircle,    color: 'text-orange-700', bg: 'bg-orange-100', label: 'En cours' },
  'terminé':  { icon: CheckCircle2,   color: 'text-green-700',  bg: 'bg-green-100',  label: 'Terminé' },
  'annulé':   { icon: X,              color: 'text-red-700',    bg: 'bg-red-100',    label: 'Annulé' },
  'archivé':  { icon: Archive,        color: 'text-slate-500',  bg: 'bg-slate-100',  label: 'Archivé' },
};

const LEVEL_COLORS: Record<EventLevel, string> = {
  Local:         'bg-slate-100 text-slate-700',
  Régional:      'bg-blue-100 text-blue-700',
  National:      'bg-indigo-100 text-indigo-700',
  International: 'bg-purple-100 text-purple-700',
};

const ALL_TYPES: EventType[] = ['Kyorugi', 'Poomsae', 'Casse'];
const ALL_STATUSES: EventStatus[] = ['brouillon', 'publié', 'en cours', 'terminé', 'annulé', 'archivé'];
const ALL_LEVELS: EventLevel[] = ['Local', 'Régional', 'National', 'International'];
const ORGANIZER_LEVELS = ['Fédération', 'Ligue', 'Club'];

function formatDate(d?: string) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function formatDateRange(start: string, end?: string) {
  if (!end || end === start) return formatDate(start);
  return `${formatDate(start)} – ${formatDate(end)}`;
}

// ─── Athlete Assignment Panel ─────────────────────────────────────────────────

interface AthleteAssignmentPanelProps {
  event: TkdEvent;
  onClose: () => void;
}

function AthleteAssignmentPanel({ event, onClose }: AthleteAssignmentPanelProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();

  const [assignments, setAssignments] = useState<EventAthleteAssignment[]>([]);
  const [allAthletes, setAllAthletes] = useState<Athlete[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [loadingAthletes, setLoadingAthletes] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'assigned' | 'add'>('assigned');

  const typeCfg = TYPE_CONFIG[event.event_type];
  const TypeIcon = typeCfg.icon;

  const loadAssignments = useCallback(async () => {
    setLoadingAssignments(true);
    try {
      const { data, error } = await supabase
        .from('event_athlete_assignments')
        .select('*, athlete:athletes(id, name, license_no, club, belt, age, gender, status)')
        .eq('event_id', event.id)
        .order('assigned_at', { ascending: false });
      if (error) throw error;
      setAssignments((data ?? []) as EventAthleteAssignment[]);
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur de chargement');
    } finally {
      setLoadingAssignments(false);
    }
  }, [supabase, event.id, toastError]);

  const searchAthletes = useCallback(async (q: string) => {
    if (!q.trim()) { setAllAthletes([]); return; }
    setLoadingAthletes(true);
    try {
      const { data, error } = await supabase
        .from('athletes')
        .select('id, name, license_no, club, belt, age, gender, status, email')
        .or(`name.ilike.%${q}%,license_no.ilike.%${q}%,club.ilike.%${q}%`)
        .eq('status', 'actif')
        .limit(30);
      if (error) throw error;
      setAllAthletes((data ?? []) as Athlete[]);
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur de recherche');
    } finally {
      setLoadingAthletes(false);
    }
  }, [supabase, toastError]);

  useEffect(() => { loadAssignments(); }, [loadAssignments]);

  useEffect(() => {
    const timer = setTimeout(() => { searchAthletes(searchQuery); }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, searchAthletes]);

  const assignedIds = new Set(assignments.map(a => a.athlete_id));

  const handleAdd = async (athlete: Athlete) => {
    setAddingId(athlete.id);
    try {
      const { error } = await supabase.from('event_athlete_assignments').insert({
        event_id: event.id,
        athlete_id: athlete.id,
        assigned_by: user?.id ?? null,
      });
      if (error) throw error;
      toastSuccess(`${athlete.name} ajouté à l'événement`);
      await loadAssignments();
      fetch('/api/email/event-assignment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'assigned',
          athleteName: athlete.name,
          athleteEmail: athlete.email ?? undefined,
          eventTitle: event.title,
          eventType: event.event_type,
          eventDate: event.date_start,
          eventVenue: event.venue ?? undefined,
          eventCity: event.city ?? undefined,
        }),
      }).catch(() => {/* silent */});
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur lors de l\'ajout');
    } finally {
      setAddingId(null);
    }
  };

  const handleRemove = async (assignment: EventAthleteAssignment) => {
    setRemovingId(assignment.id);
    try {
      const { error } = await supabase
        .from('event_athlete_assignments')
        .delete()
        .eq('id', assignment.id);
      if (error) throw error;
      toastSuccess(`Athlète retiré de l'événement`);
      if (assignment.athlete) {
        fetch('/api/email/event-assignment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'removed',
            athleteName: assignment.athlete.name,
            athleteEmail: (assignment.athlete as Athlete).email ?? undefined,
            eventTitle: event.title,
            eventType: event.event_type,
            eventDate: event.date_start,
            eventVenue: event.venue ?? undefined,
            eventCity: event.city ?? undefined,
          }),
        }).catch(() => {/* silent */});
      }
      await loadAssignments();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur lors du retrait');
    } finally {
      setRemovingId(null);
    }
  };

  const beltColors: Record<string, string> = {
    blanche: 'bg-gray-100 text-gray-700',
    jaune:   'bg-yellow-100 text-yellow-700',
    orange:  'bg-orange-100 text-orange-700',
    verte:   'bg-green-100 text-green-700',
    bleue:   'bg-blue-100 text-blue-700',
    rouge:   'bg-red-100 text-red-700',
    '1dan':  'bg-slate-800 text-white',
    '2dan':  'bg-slate-800 text-white',
    '3dan':  'bg-slate-800 text-white',
    '4dan':  'bg-slate-800 text-white',
    '5dan':  'bg-slate-800 text-white',
    '6dan':  'bg-slate-800 text-white',
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="w-full max-w-xl bg-white shadow-2xl flex flex-col h-full overflow-hidden">
        <div className={`px-5 py-4 border-b border-navy-100 shrink-0 ${typeCfg.bg}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/60 text-navy-500 transition-colors">
                <ChevronLeft size={18} />
              </button>
              <div className={`p-2 rounded-xl bg-white/70`}>
                <TypeIcon size={16} className={typeCfg.color} />
              </div>
              <div>
                <h2 className="text-sm font-700 text-navy-800 line-clamp-1">{event.title}</h2>
                <p className="text-xs text-navy-500 mt-0.5">Gestion des athlètes</p>
              </div>
            </div>
            <div className={`px-2.5 py-1 rounded-full text-xs font-700 ${typeCfg.bg} ${typeCfg.color} border ${typeCfg.border}`}>
              {assignments.length} athlète{assignments.length !== 1 ? 's' : ''}
            </div>
          </div>
          <div className="flex gap-1 mt-3">
            <button
              onClick={() => setActiveTab('assigned')}
              className={`flex-1 py-2 rounded-xl text-xs font-600 transition-colors ${
                activeTab === 'assigned' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'
              }`}
            >
              <UserCheck size={13} className="inline mr-1.5" />
              Athlètes assignés ({assignments.length})
            </button>
            <button
              onClick={() => setActiveTab('add')}
              className={`flex-1 py-2 rounded-xl text-xs font-600 transition-colors ${
                activeTab === 'add' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'
              }`}
            >
              <UserPlus size={13} className="inline mr-1.5" />
              Ajouter des athlètes
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'assigned' ? (
            <div className="p-4">
              {loadingAssignments ? (
                <div className="space-y-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-16 rounded-xl bg-navy-50 animate-pulse" />
                  ))}
                </div>
              ) : assignments.length === 0 ? (
                <div className="text-center py-16">
                  <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-3">
                    <Users size={24} className="text-navy-400" />
                  </div>
                  <p className="text-navy-600 font-600 text-sm mb-1">Aucun athlète assigné</p>
                  <p className="text-xs text-navy-400 mb-4">Utilisez l'onglet « Ajouter » pour assigner des athlètes</p>
                  <button
                    onClick={() => setActiveTab('add')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-600 transition-colors"
                  >
                    <UserPlus size={13} />
                    Ajouter des athlètes
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {assignments.map(a => {
                    const ath = a.athlete;
                    if (!ath) return null;
                    return (
                      <div key={a.id} className="flex items-center gap-3 p-3 rounded-xl border border-navy-100 bg-white hover:border-navy-200 transition-colors group">
                        <div className="w-9 h-9 rounded-xl bg-navy-100 flex items-center justify-center shrink-0 text-xs font-700 text-navy-600">
                          {ath.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{ath.name}</p>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className="text-xs text-navy-400">{ath.license_no}</span>
                            {ath.club && <span className="text-xs text-navy-500 truncate max-w-[120px]">{ath.club}</span>}
                            <span className={`text-xs px-1.5 py-0.5 rounded font-500 ${beltColors[ath.belt] ?? 'bg-navy-100 text-navy-600'}`}>
                              {ath.belt}
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => handleRemove(a)}
                          disabled={removingId === a.id}
                          title="Retirer de l'événement"
                          className="p-2 rounded-lg hover:bg-red-50 text-navy-300 hover:text-red-500 transition-colors disabled:opacity-50 opacity-0 group-hover:opacity-100"
                        >
                          {removingId === a.id ? (
                            <RefreshCw size={14} className="animate-spin" />
                          ) : (
                            <UserMinus size={14} />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="p-4">
              <div className="relative mb-4">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Rechercher par nom, licence ou club..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400"
                  autoFocus
                />
                {loadingAthletes && (
                  <RefreshCw size={13} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-navy-400 animate-spin" />
                )}
              </div>
              {!searchQuery.trim() ? (
                <div className="text-center py-12">
                  <div className="w-12 h-12 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-3">
                    <Search size={20} className="text-navy-400" />
                  </div>
                  <p className="text-sm text-navy-500">Tapez un nom, numéro de licence ou club</p>
                </div>
              ) : allAthletes.length === 0 && !loadingAthletes ? (
                <div className="text-center py-12">
                  <p className="text-sm text-navy-500">Aucun athlète trouvé pour « {searchQuery} »</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {allAthletes.map(ath => {
                    const isAssigned = assignedIds.has(ath.id);
                    return (
                      <div key={ath.id} className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                        isAssigned ? 'border-green-200 bg-green-50' : 'border-navy-100 bg-white hover:border-navy-200'
                      }`}>
                        <div className="w-9 h-9 rounded-xl bg-navy-100 flex items-center justify-center shrink-0 text-xs font-700 text-navy-600">
                          {ath.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{ath.name}</p>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className="text-xs text-navy-400">{ath.license_no}</span>
                            {ath.club && <span className="text-xs text-navy-500 truncate max-w-[120px]">{ath.club}</span>}
                            <span className={`text-xs px-1.5 py-0.5 rounded font-500 ${beltColors[ath.belt] ?? 'bg-navy-100 text-navy-600'}`}>
                              {ath.belt}
                            </span>
                          </div>
                        </div>
                        {isAssigned ? (
                          <span className="flex items-center gap-1 text-xs font-600 text-green-600 shrink-0">
                            <UserCheck size={13} />
                            Assigné
                          </span>
                        ) : (
                          <button
                            onClick={() => handleAdd(ath)}
                            disabled={addingId === ath.id}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-600 transition-colors disabled:opacity-60 shrink-0"
                          >
                            {addingId === ath.id ? (
                              <RefreshCw size={12} className="animate-spin" />
                            ) : (
                              <UserPlus size={12} />
                            )}
                            Ajouter
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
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
  const { user } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();

  const isView      = mode === 'view';
  const isDelete    = mode === 'delete';
  const isArchive   = mode === 'archive';
  const isUnarchive = mode === 'unarchive';
  const isCreate    = mode === 'create';
  const isConfirmOnly = isDelete || isArchive || isUnarchive;

  const [saving, setSaving] = useState(false);
  const [catInput, setCatInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<Partial<TkdEvent>>(
    event ?? {
      event_type: 'Kyorugi',
      event_status: 'brouillon',
      event_level: 'National',
      organizer_level: 'Fédération',
      participant_limit: 0,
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
    if (!form.title?.trim()) errs.title = 'Le titre est obligatoire.';
    if (!form.date_start) errs.date_start = 'La date de début est obligatoire.';
    if (form.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact_email)) {
      errs.contact_email = 'Format d\'email invalide.';
    }
    if (form.date_end && form.date_start && form.date_end < form.date_start) {
      errs.date_end = 'La date de fin ne peut pas précéder la date de début.';
    }
    if (form.registration_deadline && form.date_start && form.registration_deadline > form.date_start) {
      errs.registration_deadline = 'La clôture des inscriptions doit être avant la date de début.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = {
        title:                 form.title?.trim(),
        event_type:            form.event_type ?? 'Kyorugi',
        event_status:          form.event_status ?? 'brouillon',
        event_level:           form.event_level ?? 'National',
        description:           form.description ?? null,
        date_start:            form.date_start,
        date_end:              form.date_end ?? null,
        time_start:            form.time_start ?? null,
        time_end:              form.time_end ?? null,
        registration_deadline: form.registration_deadline ?? null,
        venue:                 form.venue ?? null,
        city:                  form.city ?? null,
        address:               form.address ?? null,
        organizer:             form.organizer ?? null,
        organizer_level:       form.organizer_level ?? 'Fédération',
        participant_limit:     form.participant_limit ?? 0,
        participants_count:    form.participants_count ?? 0,
        categories:            form.categories ?? [],
        contact_email:         form.contact_email ?? null,
        contact_phone:         form.contact_phone ?? null,
        notes:                 form.notes ?? null,
        created_by:            user?.id ?? null,
      };

      let dbError;
      if (isCreate) {
        const { error } = await supabase.from('tkd_events').insert(payload);
        dbError = error;
      } else if (mode === 'edit' && event) {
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

  const handleArchive = async () => {
    if (!event) return;
    setSaving(true);
    try {
      const newStatus: EventStatus = isArchive ? 'archivé' : 'brouillon';
      const { error } = await supabase
        .from('tkd_events')
        .update({ event_status: newStatus })
        .eq('id', event.id);
      if (error) throw error;
      toastSuccess(isArchive ? 'Événement archivé' : 'Événement restauré');
      onSaved();
      onClose();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur lors de l\'opération');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = (field: string) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 focus:outline-none focus:ring-2 transition-all ${
      fieldErrors[field]
        ? 'border-red-400 focus:ring-red-100' : 'border-navy-200 focus:ring-blue-200 focus:border-blue-400'
    }`;

  const TypeIcon = form.event_type ? TYPE_CONFIG[form.event_type].icon : Swords;
  const typeCfg  = form.event_type ? TYPE_CONFIG[form.event_type] : TYPE_CONFIG.Kyorugi;

  const modalTitles: Record<ModalMode, string> = {
    create:    'Nouvel événement',
    edit:      'Modifier l\'événement',
    view:      'Détails de l\'événement',
    delete:    'Supprimer l\'événement',
    archive:   'Archiver l\'événement',
    unarchive: 'Restaurer l\'événement',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${isArchive ? 'bg-amber-50' : isUnarchive ? 'bg-green-50' : typeCfg.bg}`}>
              {isArchive ? <Archive size={18} className="text-amber-600" /> :
               isUnarchive ? <ArchiveRestore size={18} className="text-green-600" /> :
               <TypeIcon size={18} className={typeCfg.color} />}
            </div>
            <div>
              <h2 className="text-base font-700 text-navy-800">{modalTitles[mode]}</h2>
              {event && <p className="text-xs text-navy-400 mt-0.5 truncate max-w-xs">{event.title}</p>}
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5">
          {isDelete ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
                <Trash2 size={26} className="text-red-600" />
              </div>
              <p className="text-navy-700 font-600 mb-2">Confirmer la suppression ?</p>
              <p className="text-sm font-600 text-navy-800">« {event?.title} »</p>
              <p className="text-xs text-navy-400 mt-3">Cette action est irréversible. L'événement sera définitivement supprimé.</p>
            </div>
          ) : isArchive ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-4">
                <Archive size={26} className="text-amber-600" />
              </div>
              <p className="text-navy-700 font-600 mb-2">Archiver cet événement ?</p>
              <p className="text-sm font-600 text-navy-800">« {event?.title} »</p>
              <p className="text-xs text-navy-400 mt-3">L'événement sera marqué comme archivé et masqué des vues actives. Vous pourrez le restaurer à tout moment.</p>
            </div>
          ) : isUnarchive ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                <ArchiveRestore size={26} className="text-green-600" />
              </div>
              <p className="text-navy-700 font-600 mb-2">Restaurer cet événement ?</p>
              <p className="text-sm font-600 text-navy-800">« {event?.title} »</p>
              <p className="text-xs text-navy-400 mt-3">L'événement sera remis en statut « Brouillon » et redeviendra visible dans les vues actives.</p>
            </div>
          ) : isView && event ? (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-2">
                {(() => { const sc = STATUS_CONFIG[event.event_status]; const SI = sc.icon; return (
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
                    <SI size={12} />{sc.label}
                  </span>
                ); })()}
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 ${typeCfg.bg} ${typeCfg.color} border ${typeCfg.border}`}>
                  {event.event_type}
                </span>
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-600 ${LEVEL_COLORS[event.event_level]}`}>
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
                {event.organizer && (
                  <InfoRow icon={Flag} label="Organisateur" value={`${event.organizer} (${event.organizer_level ?? ''})`} />
                )}
                <InfoRow icon={Users} label="Participants" value={`${event.participants_count} / ${event.participant_limit > 0 ? event.participant_limit : '∞'}`} />
                {event.contact_email && <InfoRow icon={Mail} label="Email" value={event.contact_email} />}
                {event.contact_phone && <InfoRow icon={Phone} label="Téléphone" value={event.contact_phone} />}
              </div>
              {(event.categories?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {event.categories?.map((c, i) => (
                    <span key={i} className="px-2.5 py-1 rounded-lg bg-navy-100 text-navy-700 text-xs font-500">{c}</span>
                  ))}
                </div>
              )}
              {event.notes && (
                <div className="bg-amber-50 border border-amber-100 rounded-xl p-3">
                  <p className="text-xs font-600 text-amber-700 mb-1">Notes internes</p>
                  <p className="text-sm text-navy-700">{event.notes}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Title */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre <span className="text-red-500">*</span></label>
                <input type="text" value={form.title ?? ''} onChange={e => set('title', e.target.value)}
                  placeholder="Nom de l'événement" className={inputCls('title')} />
                {fieldErrors.title && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.title}</p>}
              </div>

              {/* Type / Status / Level */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Discipline <span className="text-red-500">*</span></label>
                  <select value={form.event_type ?? 'Kyorugi'} onChange={e => set('event_type', e.target.value as EventType)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200 bg-white">
                    {ALL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                  <select value={form.event_status ?? 'brouillon'} onChange={e => set('event_status', e.target.value as EventStatus)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200 bg-white">
                    {ALL_STATUSES.map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau</label>
                  <select value={form.event_level ?? 'National'} onChange={e => set('event_level', e.target.value as EventLevel)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200 bg-white">
                    {ALL_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Date début <span className="text-red-500">*</span></label>
                  <input type="date" value={form.date_start ?? ''} onChange={e => set('date_start', e.target.value)} className={inputCls('date_start')} />
                  {fieldErrors.date_start && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.date_start}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Date fin</label>
                  <input type="date" value={form.date_end ?? ''} onChange={e => set('date_end', e.target.value)} className={inputCls('date_end')} />
                  {fieldErrors.date_end && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.date_end}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Clôture inscriptions</label>
                  <input type="date" value={form.registration_deadline ?? ''} onChange={e => set('registration_deadline', e.target.value)} className={inputCls('registration_deadline')} />
                  {fieldErrors.registration_deadline && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.registration_deadline}</p>}
                </div>
              </div>

              {/* Times */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Heure début</label>
                  <input type="time" value={form.time_start ?? ''} onChange={e => set('time_start', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Heure fin</label>
                  <input type="time" value={form.time_end ?? ''} onChange={e => set('time_end', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
              </div>

              {/* Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Ville</label>
                  <input type="text" list="ci-municipalities" value={form.city ?? ''} onChange={e => set('city', e.target.value)} placeholder="Commune"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Lieu / Salle</label>
                  <input type="text" value={form.venue ?? ''} onChange={e => set('venue', e.target.value)} placeholder="Ex: Salle Omnisports"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Adresse complète</label>
                <input type="text" value={form.address ?? ''} onChange={e => set('address', e.target.value)} placeholder="Adresse"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
              </div>

              {/* Organizer */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Organisateur</label>
                  <input type="text" value={form.organizer ?? ''} onChange={e => set('organizer', e.target.value)} placeholder="Nom de l'organisateur"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Niveau organisateur</label>
                  <select value={form.organizer_level ?? 'Fédération'} onChange={e => set('organizer_level', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200 bg-white">
                    {ORGANIZER_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>

              {/* Participants */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Limite participants <span className="text-navy-400 font-400">(0 = illimité)</span></label>
                  <input type="number" min={0} value={form.participant_limit ?? 0} onChange={e => set('participant_limit', parseInt(e.target.value) || 0)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Participants inscrits</label>
                  <input type="number" min={0} value={form.participants_count ?? 0} onChange={e => set('participants_count', parseInt(e.target.value) || 0)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
              </div>

              {/* Categories */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégories</label>
                <div className="flex gap-2 mb-2">
                  <input type="text" value={catInput} onChange={e => setCatInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } }}
                    placeholder="Ex: U18 -55kg"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                  <button type="button" onClick={addCategory}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-600 transition-colors">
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

              {/* Contact */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Email contact</label>
                  <input type="email" value={form.contact_email ?? ''} onChange={e => set('contact_email', e.target.value)} placeholder="contact@example.com"
                    className={inputCls('contact_email')} />
                  {fieldErrors.contact_email && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{fieldErrors.contact_email}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
                  <input type="tel" value={form.contact_phone ?? ''} onChange={e => set('contact_phone', e.target.value)} placeholder="+225 XX XX XX XX XX"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Description</label>
                <textarea rows={3} value={form.description ?? ''} onChange={e => set('description', e.target.value)}
                  placeholder="Description de l'événement..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200 resize-none" />
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes internes <span className="text-navy-400 font-400">(staff uniquement)</span></label>
                <textarea rows={2} value={form.notes ?? ''} onChange={e => set('notes', e.target.value)}
                  placeholder="Notes réservées au staff fédéral..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200 resize-none" />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 shrink-0 bg-slate-50">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-100 transition-colors">
            {isView ? 'Fermer' : 'Annuler'}
          </button>
          {!isView && (
            <button
              onClick={isDelete ? handleDelete : isConfirmOnly ? handleArchive : handleSave}
              disabled={saving}
              className={`px-5 py-2 rounded-xl text-sm font-600 text-white transition-colors disabled:opacity-60 ${
                isDelete    ? 'bg-red-600 hover:bg-red-700' : isArchive   ?'bg-amber-600 hover:bg-amber-700': isUnarchive ?'bg-green-600 hover:bg-green-700': 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {saving ? 'En cours...' :
               isDelete    ? 'Supprimer définitivement': isArchive   ?'Archiver': isUnarchive ?'Restaurer': isCreate    ?'Créer l\'événement' : 'Enregistrer'}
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

// ─── Event Row ────────────────────────────────────────────────────────────────

function EventRow({ event, onView, onEdit, onDelete, onArchive, onUnarchive, onManageAthletes }: {
  event: TkdEvent;
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onArchive: () => void;
  onUnarchive: () => void;
  onManageAthletes: () => void;
}) {
  const tc = TYPE_CONFIG[event.event_type];
  const sc = STATUS_CONFIG[event.event_status];
  const TypeIcon = tc.icon;
  const StatusIcon = sc.icon;
  const isArchived = event.event_status === 'archivé';

  return (
    <tr className={`border-b border-navy-50 hover:bg-blue-50/30 transition-colors group ${isArchived ? 'opacity-60' : ''}`}>
      <td className="px-5 py-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl ${tc.bg} shrink-0`}>
            <TypeIcon size={15} className={tc.color} />
          </div>
          <div className="min-w-0">
            <p className="font-600 text-navy-800 text-sm line-clamp-1">{event.title}</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${tc.bg} ${tc.color}`}>{event.event_type}</span>
              <span className={`text-xs font-500 px-1.5 py-0.5 rounded ${LEVEL_COLORS[event.event_level]}`}>{event.event_level}</span>
            </div>
          </div>
        </div>
      </td>
      <td className="px-4 py-4 text-xs text-navy-600 hidden md:table-cell whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <CalendarDays size={12} className="text-navy-400 shrink-0" />
          {formatDateRange(event.date_start, event.date_end)}
        </div>
        {event.registration_deadline && (
          <div className="flex items-center gap-1.5 mt-1 text-navy-400">
            <Clock size={11} className="shrink-0" />
            <span>Clôture: {formatDate(event.registration_deadline)}</span>
          </div>
        )}
      </td>
      <td className="px-4 py-4 text-xs text-navy-500 hidden lg:table-cell">
        {event.city ? (
          <div className="flex items-center gap-1.5">
            <MapPin size={12} className="text-navy-400 shrink-0" />
            <span>{event.city}{event.venue ? ` — ${event.venue}` : ''}</span>
          </div>
        ) : '—'}
      </td>
      <td className="px-4 py-4 hidden sm:table-cell">
        <div className="flex items-center gap-1.5 text-xs">
          <Users size={12} className="text-navy-400" />
          <span className="font-600 text-navy-700">
            {event.participants_count}
            {event.participant_limit > 0 ? ` / ${event.participant_limit}` : ''}
          </span>
        </div>
        {event.participant_limit > 0 && (
          <div className="mt-1.5 h-1 bg-navy-100 rounded-full w-20 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                (event.participants_count / event.participant_limit) >= 0.9 ? 'bg-red-500' :
                (event.participants_count / event.participant_limit) >= 0.7 ? 'bg-amber-500' : 'bg-blue-500'
              }`}
              style={{ width: `${Math.min(100, Math.round((event.participants_count / event.participant_limit) * 100))}%` }}
            />
          </div>
        )}
      </td>
      <td className="px-4 py-4">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${sc.bg} ${sc.color}`}>
          <StatusIcon size={11} />{sc.label}
        </span>
      </td>
      <td className="px-4 py-4">
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {!isArchived && (
            <button onClick={onManageAthletes} title="Gérer les athlètes"
              className="p-1.5 rounded-lg hover:bg-green-50 text-navy-400 hover:text-green-600 transition-colors">
              <UserPlus size={14} />
            </button>
          )}
          <button onClick={onView} title="Voir"
            className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
            <Eye size={14} />
          </button>
          {!isArchived && (
            <button onClick={onEdit} title="Modifier"
              className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors">
              <Pencil size={14} />
            </button>
          )}
          {isArchived ? (
            <button onClick={onUnarchive} title="Restaurer"
              className="p-1.5 rounded-lg hover:bg-green-50 text-navy-400 hover:text-green-600 transition-colors">
              <ArchiveRestore size={14} />
            </button>
          ) : (
            <button onClick={onArchive} title="Archiver"
              className="p-1.5 rounded-lg hover:bg-amber-50 text-navy-400 hover:text-amber-600 transition-colors">
              <Archive size={14} />
            </button>
          )}
          <button onClick={onDelete} title="Supprimer définitivement"
            className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors">
            <Trash2 size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationEventsManagementPage() {
  const supabase = createClient();
  const { role, isSuperAdmin, user } = useAuth();
  const { success: toastSuccess, error: toastError, toasts, removeToast } = useToast();

  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<EventType | 'Tous'>('Tous');
  const [filterStatus, setFilterStatus] = useState<EventStatus | 'Tous'>('Tous');
  const [showArchived, setShowArchived] = useState(false);
  const [modal, setModal] = useState<{ mode: ModalMode; event?: TkdEvent } | null>(null);
  const [athletePanel, setAthletePanel] = useState<TkdEvent | null>(null);

  const canManage = isSuperAdmin || ['federation', 'ligue'].includes(role ?? '');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase.from('tkd_events').select('*').order('date_start', { ascending: true });
      if (filterType !== 'Tous') query = query.eq('event_type', filterType);
      if (filterStatus !== 'Tous') {
        query = query.eq('event_status', filterStatus);
      } else if (!showArchived) {
        query = query.neq('event_status', 'archivé');
      }
      const { data, error } = await query;
      if (error) throw error;
      setEvents((data ?? []) as TkdEvent[]);
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [supabase, filterType, filterStatus, showArchived, toastError]);

  useEffect(() => { loadEvents(); }, [loadEvents]);

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel('fed-events-mgmt-realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tkd_events' }, () => loadEvents())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tkd_events' }, () => loadEvents())
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'tkd_events' }, () => loadEvents())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [supabase, loadEvents]);

  const filtered = events.filter(e =>
    !search ||
    e.title.toLowerCase().includes(search.toLowerCase()) ||
    e.city?.toLowerCase().includes(search.toLowerCase()) ||
    e.organizer?.toLowerCase().includes(search.toLowerCase())
  );

  const stats = {
    total:    events.length,
    kyorugi:  events.filter(e => e.event_type === 'Kyorugi').length,
    poomsae:  events.filter(e => e.event_type === 'Poomsae').length,
    casse:    events.filter(e => e.event_type === 'Casse').length,
    published: events.filter(e => e.event_status === 'publié').length,
    archived:  events.filter(e => e.event_status === 'archivé').length,
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 py-8">

        {/* Page header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-1.5 rounded-lg bg-blue-100">
                <Shield size={16} className="text-blue-700" />
              </div>
              <span className="text-xs font-600 text-blue-700 uppercase tracking-wide">Staff Fédéral</span>
            </div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Gestion des Événements</h1>
            <p className="text-sm text-navy-500 mt-1">Créez, modifiez et archivez les événements Kyorugi, Poomsae et Casse — synchronisés en temps réel</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={loadEvents} disabled={loading}
              className="p-2.5 rounded-xl border border-navy-200 text-navy-500 hover:bg-white hover:text-navy-700 transition-colors disabled:opacity-50">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            {canManage && (
              <button onClick={() => setModal({ mode: 'create' })}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-600 transition-all active:scale-95 shadow-sm">
                <Plus size={16} />
                Nouvel événement
              </button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {[
            { label: 'Total',    value: stats.total,     icon: CalendarDays, color: 'text-navy-600',   bg: 'bg-navy-100' },
            { label: 'Kyorugi', value: stats.kyorugi,   icon: Swords,       color: 'text-blue-600',   bg: 'bg-blue-100' },
            { label: 'Poomsae', value: stats.poomsae,   icon: Star,         color: 'text-purple-600', bg: 'bg-purple-100' },
            { label: 'Casse',   value: stats.casse,     icon: Layers,       color: 'text-orange-600', bg: 'bg-orange-100' },
            { label: 'Publiés', value: stats.published, icon: Flag,         color: 'text-green-600',  bg: 'bg-green-100' },
            { label: 'Archivés',value: stats.archived,  icon: Archive,      color: 'text-slate-500',  bg: 'bg-slate-100' },
          ].map(s => {
            const SI = s.icon;
            return (
              <div key={s.label} className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4 flex items-center gap-3">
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
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4 mb-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
              <input type="text" value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher par titre, ville ou organisateur..."
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Filter size={14} className="text-navy-400 shrink-0" />
              <div className="relative">
                <select value={filterType} onChange={e => setFilterType(e.target.value as EventType | 'Tous')}
                  className="pl-3 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-blue-200 bg-white appearance-none cursor-pointer">
                  <option value="Tous">Toutes disciplines</option>
                  {ALL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
              <div className="relative">
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as EventStatus | 'Tous')}
                  className="pl-3 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-blue-200 bg-white appearance-none cursor-pointer">
                  <option value="Tous">Tous statuts</option>
                  {ALL_STATUSES.map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
              {/* Archive toggle */}
              <button
                onClick={() => { setShowArchived(v => !v); setFilterStatus('Tous'); }}
                className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-600 transition-colors ${
                  showArchived
                    ? 'bg-slate-700 border-slate-700 text-white' :'border-navy-200 text-navy-500 hover:bg-navy-50'
                }`}
              >
                <Archive size={13} />
                {showArchived ? 'Masquer archivés' : 'Voir archivés'}
              </button>
              {(filterType !== 'Tous' || filterStatus !== 'Tous' || search) && (
                <button onClick={() => { setSearch(''); setFilterType('Tous'); setFilterStatus('Tous'); }}
                  className="px-3 py-2.5 rounded-xl text-xs font-600 text-navy-500 hover:text-navy-700 hover:bg-navy-50 transition-colors whitespace-nowrap">
                  Effacer
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Results count */}
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm text-navy-500">
            {loading ? 'Chargement...' : `${filtered.length} événement${filtered.length !== 1 ? 's' : ''}${showArchived ? ' (archivés inclus)' : ''}`}
          </p>
          {canManage && (
            <p className="text-xs text-navy-400 flex items-center gap-1">
              <Archive size={12} />
              Survolez une ligne pour archiver ou modifier
            </p>
          )}
        </div>

        {/* Table */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-16 border-b border-navy-50 animate-pulse bg-navy-50/30" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm text-center py-20">
            <div className="w-16 h-16 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-4">
              <CalendarDays size={28} className="text-navy-400" />
            </div>
            <p className="text-navy-600 font-600 mb-1">Aucun événement trouvé</p>
            <p className="text-sm text-navy-400">
              {search || filterType !== 'Tous' || filterStatus !== 'Tous' ?'Essayez de modifier vos filtres'
                : canManage
                  ? 'Créez votre premier événement en cliquant sur « Nouvel événement »' :'Aucun événement disponible pour le moment'}
            </p>
            {canManage && !search && filterType === 'Tous' && filterStatus === 'Tous' && (
              <button onClick={() => setModal({ mode: 'create' })}
                className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-600 transition-colors">
                <Plus size={15} />
                Créer un événement
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-100 bg-slate-50">
                  <th className="text-left px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Événement</th>
                  <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Dates</th>
                  <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Lieu</th>
                  <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Participants</th>
                  <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                  <th className="px-4 py-3.5 w-36" />
                </tr>
              </thead>
              <tbody>
                {filtered.map(e => (
                  <EventRow
                    key={e.id}
                    event={e}
                    onView={() => setModal({ mode: 'view', event: e })}
                    onEdit={() => canManage ? setModal({ mode: 'edit', event: e }) : toastError('Accès non autorisé')}
                    onDelete={() => canManage ? setModal({ mode: 'delete', event: e }) : toastError('Accès non autorisé')}
                    onArchive={() => canManage ? setModal({ mode: 'archive', event: e }) : toastError('Accès non autorisé')}
                    onUnarchive={() => canManage ? setModal({ mode: 'unarchive', event: e }) : toastError('Accès non autorisé')}
                    onManageAthletes={() => canManage ? setAthletePanel(e) : toastError('Accès non autorisé')}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {modal && (
        <EventModal
          mode={modal.mode}
          event={modal.event}
          onClose={() => setModal(null)}
          onSaved={loadEvents}
        />
      )}

      {athletePanel && (
        <AthleteAssignmentPanel
          event={athletePanel}
          onClose={() => setAthletePanel(null)}
        />
      )}
    </div>
  );
}
