'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE, formatDateCI } from '@/lib/countryProfile';
import { Calendar, ChevronLeft, ChevronRight, Plus, X, Save, Clock, MapPin, Users, Loader2, BookOpen, Trophy, Star, Dumbbell } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type EventType = 'entrainement' | 'competition' | 'reunion' | 'stage' | 'examen_grade' | 'autre';
type EventStatus = 'planifie' | 'confirme' | 'annule' | 'termine';

interface ClubEvent {
  id: string;
  club_id: string | null;
  created_by: string | null;
  title: string;
  description: string | null;
  event_type: EventType;
  event_status: EventStatus;
  start_datetime: string;
  end_datetime: string;
  location: string | null;
  room: string | null;
  max_participants: number;
  registered_count: number;
  notes: string | null;
  created_at: string;
}

interface EventFormData {
  title: string;
  description: string;
  event_type: EventType;
  event_status: EventStatus;
  start_datetime: string;
  end_datetime: string;
  location: string;
  room: string;
  max_participants: string;
  notes: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const eventTypeConfig: Record<EventType, { label: string; color: string; bg: string; border: string; icon: React.ElementType }> = {
  entrainement:  { label: 'Entraînement',   color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-300',  icon: Dumbbell },
  competition:   { label: 'Compétition',    color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-300',   icon: Trophy },
  reunion:       { label: 'Réunion',        color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-300',icon: Users },
  stage:         { label: 'Stage',          color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-300', icon: Star },
  examen_grade:  { label: 'Examen Grade',   color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-300', icon: BookOpen },
  autre:         { label: 'Autre',          color: 'text-gray-700',   bg: 'bg-gray-50',   border: 'border-gray-300',  icon: Calendar },
};

const eventStatusConfig: Record<EventStatus, { label: string; color: string; bg: string }> = {
  planifie:  { label: 'Planifié',  color: 'text-amber-700',  bg: 'bg-amber-100' },
  confirme:  { label: 'Confirmé',  color: 'text-green-700',  bg: 'bg-green-100' },
  annule:    { label: 'Annulé',    color: 'text-red-700',    bg: 'bg-red-100' },
  termine:   { label: 'Terminé',   color: 'text-gray-600',   bg: 'bg-gray-100' },
};

const DAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MONTHS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

const defaultForm: EventFormData = {
  title: '', description: '', event_type: 'entrainement', event_status: 'planifie',
  start_datetime: '', end_datetime: '', location: '', room: '', max_participants: '20', notes: '',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubAgendaPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [viewMode, setViewMode] = useState<'month' | 'list'>('month');
  const [typeFilter, setTypeFilter] = useState<EventType | 'all'>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ClubEvent | null>(null);
  const [form, setForm] = useState<EventFormData>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<ClubEvent | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ['club', 'federation', 'ligue'].includes(profile.role)));

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('club_events')
      .select('*')
      .order('start_datetime', { ascending: true });
    if (error) { toastError('Erreur lors du chargement des événements'); }
    else setEvents((data || []) as ClubEvent[]);
    setLoading(false);
  }, []);

  useEffect(() => { fetchEvents(); }, [fetchEvents]);

  // ─── Calendar helpers ────────────────────────────────────────────────────────

  const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const getFirstDayOfMonth = (year: number, month: number) => {
    const d = new Date(year, month, 1).getDay();
    return d === 0 ? 6 : d - 1; // Monday-first
  };

  const eventsForDay = (day: number) => {
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    return events.filter(e => {
      const d = new Date(e.start_datetime);
      return d.getFullYear() === y && d.getMonth() === m && d.getDate() === day;
    });
  };

  const filteredEvents = events.filter(e => typeFilter === 'all' || e.event_type === typeFilter);

  // ─── CRUD ────────────────────────────────────────────────────────────────────

  const openCreate = (date?: Date) => {
    setEditingEvent(null);
    const base = date ? date.toISOString().slice(0, 16) : new Date().toISOString().slice(0, 16);
    setForm({ ...defaultForm, start_datetime: base, end_datetime: base });
    setShowForm(true);
  };

  const openEdit = (ev: ClubEvent) => {
    setEditingEvent(ev);
    setForm({
      title: ev.title, description: ev.description || '', event_type: ev.event_type,
      event_status: ev.event_status, start_datetime: ev.start_datetime.slice(0, 16),
      end_datetime: ev.end_datetime.slice(0, 16), location: ev.location || '',
      room: ev.room || '', max_participants: String(ev.max_participants), notes: ev.notes || '',
    });
    setShowForm(true);
    setSelectedEvent(null);
  };

  const handleSave = async () => {
    if (!form.title.trim() || !form.start_datetime || !form.end_datetime) {
      toastError('Titre, date de début et de fin sont requis');
      return;
    }
    setSaving(true);
    const payload = {
      title: form.title.trim(), description: form.description || null,
      event_type: form.event_type, event_status: form.event_status,
      start_datetime: form.start_datetime, end_datetime: form.end_datetime,
      location: form.location || null, room: form.room || null,
      max_participants: parseInt(form.max_participants) || 0,
      notes: form.notes || null, created_by: user?.id,
    };
    if (editingEvent) {
      const { error } = await supabase.from('club_events').update(payload).eq('id', editingEvent.id);
      if (error) toastError('Erreur lors de la mise à jour');
      else { toastSuccess('Événement mis à jour'); setShowForm(false); fetchEvents(); }
    } else {
      const { error } = await supabase.from('club_events').insert(payload);
      if (error) toastError('Erreur lors de la création');
      else { toastSuccess('Événement créé'); setShowForm(false); fetchEvents(); }
    }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('club_events').delete().eq('id', id);
    if (error) toastError('Erreur lors de la suppression');
    else { toastSuccess('Événement supprimé'); setSelectedEvent(null); fetchEvents(); }
  };

  const formatTime = (dt: string) => new Date(dt).toLocaleTimeString(COUNTRY_PROFILE.locale, { timeZone: COUNTRY_PROFILE.timeZone, hour: '2-digit', minute: '2-digit' });
  const formatDate = (dt: string) => formatDateCI(dt, { weekday: 'long', day: 'numeric', month: 'long' });

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
    );
  }

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfMonth(year, month);
  const today = new Date();

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Agenda du Club</h1>
            <p className="text-sm text-gray-500 mt-0.5">Planning entraînements, réservations et événements</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex bg-white border border-gray-200 rounded-lg overflow-hidden">
              <button onClick={() => setViewMode('month')} className={`px-3 py-1.5 text-sm font-medium transition-colors ${viewMode === 'month' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
                Calendrier
              </button>
              <button onClick={() => setViewMode('list')} className={`px-3 py-1.5 text-sm font-medium transition-colors ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
                Liste
              </button>
            </div>
            {isAllowed && (
              <button onClick={() => openCreate()} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
                <Plus className="w-4 h-4" />
                Nouvel événement
              </button>
            )}
          </div>
        </div>

        {/* Type filter */}
        <div className="flex flex-wrap gap-2 mb-5">
          <button onClick={() => setTypeFilter('all')} className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${typeFilter === 'all' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
            Tous
          </button>
          {(Object.keys(eventTypeConfig) as EventType[]).map(t => {
            const cfg = eventTypeConfig[t];
            const Icon = cfg.icon;
            return (
              <button key={t} onClick={() => setTypeFilter(t)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${typeFilter === t ? `${cfg.bg} ${cfg.color} ${cfg.border}` : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
                <Icon className="w-3 h-3" />
                {cfg.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          </div>
        ) : viewMode === 'month' ? (
          /* ── Calendar View ── */
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            {/* Month navigation */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <button onClick={() => setCurrentDate(new Date(year, month - 1, 1))} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
                <ChevronLeft className="w-5 h-5 text-gray-600" />
              </button>
              <h2 className="text-lg font-semibold text-gray-900">{MONTHS_FR[month]} {year}</h2>
              <button onClick={() => setCurrentDate(new Date(year, month + 1, 1))} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
                <ChevronRight className="w-5 h-5 text-gray-600" />
              </button>
            </div>
            {/* Day headers */}
            <div className="grid grid-cols-7 border-b border-gray-100">
              {DAYS_FR.map(d => (
                <div key={d} className="py-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">{d}</div>
              ))}
            </div>
            {/* Calendar grid */}
            <div className="grid grid-cols-7">
              {Array.from({ length: firstDay }).map((_, i) => (
                <div key={`empty-${i}`} className="min-h-[100px] border-b border-r border-gray-50 bg-gray-50/50" />
              ))}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const dayEvents = eventsForDay(day).filter(e => typeFilter === 'all' || e.event_type === typeFilter);
                const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;
                return (
                  <div key={day} className={`min-h-[100px] border-b border-r border-gray-100 p-1.5 cursor-pointer hover:bg-blue-50/30 transition-colors ${isToday ? 'bg-blue-50/50' : ''}`}
                    onClick={() => isAllowed && openCreate(new Date(year, month, day))}>
                    <div className={`w-7 h-7 flex items-center justify-center rounded-full text-sm font-medium mb-1 ${isToday ? 'bg-blue-600 text-white' : 'text-gray-700'}`}>
                      {day}
                    </div>
                    <div className="space-y-0.5">
                      {dayEvents.slice(0, 3).map(ev => {
                        const cfg = eventTypeConfig[ev.event_type];
                        return (
                          <div key={ev.id} onClick={e => { e.stopPropagation(); setSelectedEvent(ev); }}
                            className={`text-xs px-1.5 py-0.5 rounded truncate cursor-pointer ${cfg.bg} ${cfg.color} border ${cfg.border} hover:opacity-80`}>
                            {formatTime(ev.start_datetime)} {ev.title}
                          </div>
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <div className="text-xs text-gray-500 px-1">+{dayEvents.length - 3} autres</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* ── List View ── */
          <div className="space-y-3">
            {filteredEvents.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                <Calendar className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 font-medium">Aucun événement trouvé</p>
                <p className="text-sm text-gray-400 mt-1">Créez votre premier événement</p>
              </div>
            ) : filteredEvents.map(ev => {
              const cfg = eventTypeConfig[ev.event_type];
              const stCfg = eventStatusConfig[ev.event_status];
              const Icon = cfg.icon;
              return (
                <div key={ev.id} className={`bg-white rounded-xl border ${cfg.border} shadow-sm p-4 flex items-start gap-4 hover:shadow-md transition-shadow cursor-pointer`}
                  onClick={() => setSelectedEvent(ev)}>
                  <div className={`w-10 h-10 rounded-lg ${cfg.bg} flex items-center justify-center flex-shrink-0`}>
                    <Icon className={`w-5 h-5 ${cfg.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-gray-900 truncate">{ev.title}</p>
                        <p className="text-sm text-gray-500 mt-0.5">{formatDate(ev.start_datetime)} · {formatTime(ev.start_datetime)} – {formatTime(ev.end_datetime)}</p>
                      </div>
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full flex-shrink-0 ${stCfg.bg} ${stCfg.color}`}>{stCfg.label}</span>
                    </div>
                    <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                      {ev.location && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{ev.location}{ev.room ? ` — ${ev.room}` : ''}</span>}
                      {ev.max_participants > 0 && <span className="flex items-center gap-1"><Users className="w-3 h-3" />{ev.registered_count}/{ev.max_participants}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Event Detail Modal ── */}
      {selectedEvent && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setSelectedEvent(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className={`p-5 rounded-t-2xl ${eventTypeConfig[selectedEvent.event_type].bg} border-b ${eventTypeConfig[selectedEvent.event_type].border}`}>
              <div className="flex items-start justify-between">
                <div>
                  <span className={`text-xs font-semibold uppercase tracking-wide ${eventTypeConfig[selectedEvent.event_type].color}`}>
                    {eventTypeConfig[selectedEvent.event_type].label}
                  </span>
                  <h3 className="text-lg font-bold text-gray-900 mt-1">{selectedEvent.title}</h3>
                </div>
                <button onClick={() => setSelectedEvent(null)} className="p-1 hover:bg-black/10 rounded-lg"><X className="w-5 h-5 text-gray-600" /></button>
              </div>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm text-gray-700">
                <Clock className="w-4 h-4 text-gray-400" />
                <span>{formatDate(selectedEvent.start_datetime)}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-700">
                <Clock className="w-4 h-4 text-gray-400" />
                <span>{formatTime(selectedEvent.start_datetime)} – {formatTime(selectedEvent.end_datetime)}</span>
              </div>
              {selectedEvent.location && (
                <div className="flex items-center gap-2 text-sm text-gray-700">
                  <MapPin className="w-4 h-4 text-gray-400" />
                  <span>{selectedEvent.location}{selectedEvent.room ? ` — ${selectedEvent.room}` : ''}</span>
                </div>
              )}
              {selectedEvent.max_participants > 0 && (
                <div className="flex items-center gap-2 text-sm text-gray-700">
                  <Users className="w-4 h-4 text-gray-400" />
                  <span>{selectedEvent.registered_count} / {selectedEvent.max_participants} participants</span>
                </div>
              )}
              {selectedEvent.description && <p className="text-sm text-gray-600 bg-gray-50 rounded-lg p-3">{selectedEvent.description}</p>}
              <div className="flex items-center gap-2">
                <span className={`text-xs font-medium px-2 py-1 rounded-full ${eventStatusConfig[selectedEvent.event_status].bg} ${eventStatusConfig[selectedEvent.event_status].color}`}>
                  {eventStatusConfig[selectedEvent.event_status].label}
                </span>
              </div>
            </div>
            {isAllowed && (
              <div className="px-5 pb-5 flex gap-2">
                <button onClick={() => openEdit(selectedEvent)} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
                  Modifier
                </button>
                <button onClick={() => handleDelete(selectedEvent.id)} className="flex-1 py-2 bg-red-50 border border-red-200 rounded-lg text-sm font-medium text-red-600 hover:bg-red-100 transition-colors">
                  Supprimer
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Create/Edit Form Modal ── */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">{editingEvent ? 'Modifier l\'événement' : 'Nouvel événement'}</h3>
              <button onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Titre *</label>
                <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Titre de l'événement" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                  <select value={form.event_type} onChange={e => setForm(f => ({ ...f, event_type: e.target.value as EventType }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                    {(Object.keys(eventTypeConfig) as EventType[]).map(t => (
                      <option key={t} value={t}>{eventTypeConfig[t].label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Statut</label>
                  <select value={form.event_status} onChange={e => setForm(f => ({ ...f, event_status: e.target.value as EventStatus }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                    {(Object.keys(eventStatusConfig) as EventStatus[]).map(s => (
                      <option key={s} value={s}>{eventStatusConfig[s].label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Début *</label>
                  <input type="datetime-local" value={form.start_datetime} onChange={e => setForm(f => ({ ...f, start_datetime: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fin *</label>
                  <input type="datetime-local" value={form.end_datetime} onChange={e => setForm(f => ({ ...f, end_datetime: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Lieu</label>
                  <input value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Ex: Dojo Principal" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Salle</label>
                  <input value={form.room} onChange={e => setForm(f => ({ ...f, room: e.target.value }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Ex: Salle A" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Participants max</label>
                <input type="number" value={form.max_participants} onChange={e => setForm(f => ({ ...f, max_participants: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={3}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  placeholder="Description optionnelle..." />
              </div>
            </div>
            <div className="px-5 pb-5 flex gap-3">
              <button onClick={() => setShowForm(false)} className="flex-1 py-2.5 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
                Annuler
              </button>
              <button onClick={handleSave} disabled={saving} className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {editingEvent ? 'Mettre à jour' : 'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
