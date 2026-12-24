'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE, formatDateCI } from '@/lib/countryProfile';
import { Calendar, ChevronLeft, ChevronRight, Plus, X, Save, Clock, MapPin, Users, Loader2, BookOpen, Trophy, Star, Dumbbell, Heart, Bus, UserCheck, UserX, CheckCircle2, Ban, DoorOpen, DoorClosed } from 'lucide-react';


// ─── Types ────────────────────────────────────────────────────────────────────

type EventType =
  | 'entrainement' | 'competition' | 'reunion' | 'stage' | 'examen_grade' | 'autre'
  | 'sortie_educative' | 'benevolat' | 'demonstration' | 'activite_communautaire' | 'culturelle';
type EventStatus = 'planifie' | 'confirme' | 'annule' | 'termine';
type RegistrationStatus = 'inscrit' | 'liste_attente' | 'annule';
type AttendanceStatus = 'present' | 'absent' | null;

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
  registration_open: boolean;
  registration_deadline: string | null;
  registration_visibility: 'club' | 'public';
  target_audience: string;
  registration_instructions: string | null;
  notes: string | null;
  created_at: string;
}

interface ActivityRegistration {
  id: string;
  event_id: string;
  member_id: string | null;
  user_id: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  club_name: string | null;
  status: RegistrationStatus;
  attendance_status: AttendanceStatus;
  created_at: string;
  member: { full_name: string; email: string | null } | null;
}

interface ActivityLifecycleEntry {
  id: string;
  action: 'confirmed' | 'registration_opened' | 'registration_closed' | 'cancelled' | 'completed';
  old_event_status: string | null;
  new_event_status: string | null;
  old_registration_open: boolean | null;
  new_registration_open: boolean | null;
  created_at: string;
}

interface EventFormData {
  title: string;
  description: string;
  event_type: EventType;
  start_datetime: string;
  end_datetime: string;
  location: string;
  room: string;
  max_participants: string;
  registration_deadline: string;
  registration_visibility: 'club' | 'public';
  target_audience: string;
  registration_instructions: string;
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
  sortie_educative: { label: 'Sortie éducative', color: 'text-cyan-700', bg: 'bg-cyan-50', border: 'border-cyan-300', icon: Bus },
  benevolat: { label: 'Bénévolat', color: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-300', icon: Heart },
  demonstration: { label: 'Démonstration', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300', icon: Star },
  activite_communautaire: { label: 'Activité communautaire', color: 'text-indigo-700', bg: 'bg-indigo-50', border: 'border-indigo-300', icon: Users },
  culturelle: { label: 'Activité culturelle', color: 'text-fuchsia-700', bg: 'bg-fuchsia-50', border: 'border-fuchsia-300', icon: BookOpen },
};

const eventStatusConfig: Record<EventStatus, { label: string; color: string; bg: string }> = {
  planifie:  { label: 'Planifié',  color: 'text-amber-700',  bg: 'bg-amber-100' },
  confirme:  { label: 'Confirmé',  color: 'text-green-700',  bg: 'bg-green-100' },
  annule:    { label: 'Annulé',    color: 'text-red-700',    bg: 'bg-red-100' },
  termine:   { label: 'Terminé',   color: 'text-gray-600',   bg: 'bg-gray-100' },
};

const lifecycleActionLabels: Record<ActivityLifecycleEntry['action'], string> = {
  confirmed: 'Activité confirmée',
  registration_opened: 'Inscriptions ouvertes',
  registration_closed: 'Inscriptions fermées',
  cancelled: 'Activité annulée',
  completed: 'Activité clôturée',
};

const DAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MONTHS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

const defaultForm: EventFormData = {
  title: '', description: '', event_type: 'activite_communautaire',
  start_datetime: '', end_datetime: '', location: '', room: '', max_participants: '20',
  registration_deadline: '', target_audience: 'Membres actifs du club',
  registration_visibility: 'club',
  registration_instructions: '', notes: '',
};

const ACTIVITY_TYPES = new Set<EventType>([
  'entrainement', 'reunion', 'stage', 'autre', 'sortie_educative', 'benevolat',
  'demonstration', 'activite_communautaire', 'culturelle',
]);

const getEventTypeConfig = (type: EventType) => eventTypeConfig[type] || eventTypeConfig.autre;
const toLocalDateTimeInput = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubAgendaPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard(['club', 'coach', 'federation', 'ligue', 'athlete']);
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [clubId, setClubId] = useState<string | null>(null);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [registrations, setRegistrations] = useState<ActivityRegistration[]>([]);
  const [registrationsLoading, setRegistrationsLoading] = useState(false);
  const [lifecycleEntries, setLifecycleEntries] = useState<ActivityLifecycleEntry[]>([]);
  const [lifecycleLoading, setLifecycleLoading] = useState(false);
  const [registrationBusy, setRegistrationBusy] = useState(false);
  const [attendanceBusyId, setAttendanceBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'month' | 'list'>('month');
  const [typeFilter, setTypeFilter] = useState<EventType | 'all'>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ClubEvent | null>(null);
  const [form, setForm] = useState<EventFormData>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [transitionAction, setTransitionAction] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<ClubEvent | null>(null);
  const loadedUserId = useRef<string | null>(user?.id || null);
  const selectedEventIdRef = useRef<string | null>(null);

  const canManage = !authLoading && !!clubId && (isSuperAdmin || profile?.role === 'club');
  const canRegister = !authLoading && !!user && !!activeMemberId;

  useEffect(() => {
    loadedUserId.current = user?.id || null;
    setEvents([]);
    setClubId(null);
    setActiveMemberId(null);
    setSelectedEvent(null);
    setRegistrations([]);
    setRegistrationsLoading(false);
    setLifecycleEntries([]);
    setLifecycleLoading(false);
  }, [user?.id]);

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchEvents = useCallback(async (quiet = false) => {
    if (!user) {
      setEvents([]);
      setClubId(null);
      setActiveMemberId(null);
      if (!quiet) setLoading(false);
      return;
    }
    const requestUserId = user.id;
    if (!quiet) setLoading(true);
    try {
      let resolvedClubId = profile?.clubId || null;
      if (!resolvedClubId && profile?.role === 'club') {
        const { data: ownedClubs, error: clubError } = await supabase
          .from('clubs').select('id').eq('created_by', user.id).limit(2);
        if (clubError) throw clubError;
        if (ownedClubs?.length === 1) resolvedClubId = ownedClubs[0].id;
        if ((ownedClubs?.length || 0) > 1) throw new Error('Plusieurs clubs sont associés à ce compte.');
      }
      if (!resolvedClubId) {
        const { data: memberships, error: memberError } = await supabase
          .from('club_members').select('club_id,id')
          .eq('user_id', user.id).eq('member_status', 'actif').limit(2);
        if (memberError) throw memberError;
        if (memberships?.length === 1) resolvedClubId = memberships[0].club_id;
        if ((memberships?.length || 0) > 1) throw new Error('Plusieurs adhésions actives sont associées à ce compte. Contactez votre club.');
      }
      if (loadedUserId.current !== requestUserId) return;
      if (!resolvedClubId) {
        setClubId(null);
        setActiveMemberId(null);
        setEvents([]);
        return;
      }
      setClubId(resolvedClubId);

      const [eventsResult, membershipResult] = await Promise.all([
        supabase.from('club_events').select('*').eq('club_id', resolvedClubId).order('start_datetime', { ascending: true }),
        supabase.from('club_members').select('id')
          .eq('club_id', resolvedClubId).eq('user_id', user.id).eq('member_status', 'actif').maybeSingle(),
      ]);
      if (eventsResult.error) throw eventsResult.error;
      if (membershipResult.error) throw membershipResult.error;
      if (loadedUserId.current !== requestUserId) return;
      setActiveMemberId(membershipResult.data?.id || null);
      const loadedEvents = (eventsResult.data || []) as ClubEvent[];
      setEvents(loadedEvents);
      setSelectedEvent(current => current ? loadedEvents.find(event => event.id === current.id) || null : null);
    } catch (error) {
      if (loadedUserId.current !== requestUserId) return;
      if (!quiet) {
        toastError(error instanceof Error ? error.message : 'Erreur lors du chargement des activités');
        setClubId(null);
        setActiveMemberId(null);
        setEvents([]);
      }
    } finally {
      if (!quiet && loadedUserId.current === requestUserId) setLoading(false);
    }
  }, [profile?.clubId, profile?.role, supabase, toastError, user]);

  useEffect(() => { fetchEvents(); }, [fetchEvents]);

  const fetchRegistrations = useCallback(async (eventId: string, quiet = false) => {
    const requestUserId = user?.id || null;
    if (!quiet) {
      setRegistrationsLoading(true);
      setRegistrations([]);
    }
    const { data, error } = await supabase
      .from('club_event_registrations')
      .select('id,event_id,member_id,user_id,full_name,email,phone,club_name,status,attendance_status,created_at,member:club_members(full_name,email)')
      .eq('event_id', eventId)
      .order('created_at', { ascending: true });
    if (selectedEventIdRef.current !== eventId || loadedUserId.current !== requestUserId) return;
    if (error) {
      if (!quiet) {
        toastError('Impossible de charger le registre de cette activité. Vérifiez que le correctif SQL Supabase est appliqué.');
        setRegistrations([]);
      }
    } else {
      setRegistrations((data || []).map((registration) => ({
        ...registration,
        member: Array.isArray(registration.member)
          ? registration.member[0] ?? null
          : registration.member ?? null,
      })));
    }
    if (!quiet) setRegistrationsLoading(false);
  }, [supabase, toastError, user?.id]);

  const fetchLifecycleEntries = useCallback(async (eventId: string, quiet = false) => {
    const requestUserId = user?.id || null;
    if (!quiet) {
      setLifecycleLoading(true);
      setLifecycleEntries([]);
    }
    const { data, error } = await supabase
      .from('club_event_lifecycle_audit')
      .select('id,action,old_event_status,new_event_status,old_registration_open,new_registration_open,created_at')
      .eq('event_id', eventId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (selectedEventIdRef.current !== eventId || loadedUserId.current !== requestUserId) return;
    if (error) {
      if (!quiet) {
        toastError('Impossible de charger l’historique. Vérifiez que la migration du cycle des activités est appliquée.');
        setLifecycleEntries([]);
      }
    } else {
      setLifecycleEntries((data || []) as ActivityLifecycleEntry[]);
    }
    if (!quiet) setLifecycleLoading(false);
  }, [supabase, toastError, user?.id]);

  useEffect(() => {
    selectedEventIdRef.current = selectedEvent?.id || null;
    if (selectedEvent && ACTIVITY_TYPES.has(selectedEvent.event_type)) void fetchRegistrations(selectedEvent.id);
    else {
      setRegistrations([]);
      setRegistrationsLoading(false);
    }
    if (selectedEvent && canManage && ACTIVITY_TYPES.has(selectedEvent.event_type)) void fetchLifecycleEntries(selectedEvent.id);
    else {
      setLifecycleEntries([]);
      setLifecycleLoading(false);
    }
  }, [canManage, fetchLifecycleEntries, fetchRegistrations, selectedEvent]);

  useEffect(() => {
    if (!user || !clubId) return;
    const refreshVisibleData = () => {
      if (document.visibilityState !== 'visible') return;
      void fetchEvents(true);
      if (selectedEvent) void fetchRegistrations(selectedEvent.id, true);
    };
    const timer = window.setInterval(refreshVisibleData, 30_000);
    return () => window.clearInterval(timer);
  }, [clubId, fetchEvents, fetchRegistrations, selectedEvent, user]);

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
    if (!canManage) return;
    setEditingEvent(null);
    const localInput = (value: Date) => {
      const offset = value.getTimezoneOffset() * 60000;
      return new Date(value.getTime() - offset).toISOString().slice(0, 16);
    };
    const start = date || new Date();
    const base = localInput(start);
    const end = localInput(new Date(start.getTime() + 60 * 60 * 1000));
    setForm({ ...defaultForm, start_datetime: base, end_datetime: end });
    setShowForm(true);
  };

  const openEdit = (ev: ClubEvent) => {
    if (!canManage) return;
    setEditingEvent(ev);
    setForm({
      title: ev.title, description: ev.description || '', event_type: ev.event_type,
      start_datetime: toLocalDateTimeInput(ev.start_datetime),
      end_datetime: toLocalDateTimeInput(ev.end_datetime), location: ev.location || '',
      room: ev.room || '', max_participants: String(ev.max_participants),
      registration_deadline: ev.registration_deadline ? toLocalDateTimeInput(ev.registration_deadline) : '',
      registration_visibility: ev.registration_visibility === 'public' ? 'public' : 'club',
      target_audience: ev.target_audience || 'Membres actifs du club',
      registration_instructions: ev.registration_instructions || '',
      notes: ev.notes || '',
    });
    setShowForm(true);
    setSelectedEvent(null);
  };

  const handleSave = async () => {
    if (!canManage || !clubId) return;
    if (!form.title.trim() || !form.start_datetime || !form.end_datetime) {
      toastError('Titre, date de début et de fin sont requis');
      return;
    }
    if (new Date(form.end_datetime) <= new Date(form.start_datetime)) {
      toastError('La date de fin doit être postérieure à la date de début.');
      return;
    }
    const capacity = Number(form.max_participants);
    if (!Number.isInteger(capacity) || capacity < 0) {
      toastError('La capacité doit être un nombre entier positif ou zéro pour une capacité illimitée.');
      return;
    }
    if (form.registration_deadline && new Date(form.registration_deadline) > new Date(form.start_datetime)) {
      toastError('La clôture des inscriptions doit précéder le début de l’activité.');
      return;
    }
    setSaving(true);
    const payload = {
      title: form.title.trim(), description: form.description || null,
      event_type: form.event_type,
      start_datetime: new Date(form.start_datetime).toISOString(),
      end_datetime: new Date(form.end_datetime).toISOString(),
      location: form.location || null, room: form.room || null,
      max_participants: capacity,
      registration_deadline: form.registration_deadline ? new Date(form.registration_deadline).toISOString() : null,
      registration_visibility: form.registration_visibility,
      target_audience: form.target_audience.trim() || 'Membres actifs du club',
      registration_instructions: form.registration_instructions.trim() || null,
      notes: form.notes || null,
    };
    try {
      if (editingEvent) {
        const { data, error } = await supabase.from('club_events').update(payload)
          .eq('id', editingEvent.id).eq('club_id', clubId).select('id').maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('Activité introuvable ou accès refusé.');
        toastSuccess('Activité mise à jour');
      } else {
        const { error } = await supabase.from('club_events')
          .insert({
            ...payload,
            event_status: 'planifie',
            registration_open: false,
            club_id: clubId,
            created_by: user?.id,
          });
        if (error) throw error;
        toastSuccess('Activité créée');
      }
      setShowForm(false);
      await fetchEvents();
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Erreur lors de l’enregistrement');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canManage || !clubId) return;
    if (registrations.length > 0) {
      toastError('Cette activité a un historique d’inscriptions. Annulez-la pour le conserver.');
      return;
    }
    if (!window.confirm('Supprimer cette activité planifiée ? Cette action est définitive.')) return;
    const { data, error } = await supabase.from('club_events').delete()
      .eq('id', id).eq('club_id', clubId).select('id').maybeSingle();
    if (error) toastError(error.message || 'Erreur lors de la suppression');
    else if (!data) toastError('Activité introuvable ou accès refusé.');
    else { toastSuccess('Activité supprimée'); setSelectedEvent(null); await fetchEvents(); }
  };

  const handleLifecycleAction = async (
    event: ClubEvent,
    action: 'confirm' | 'open_registrations' | 'close_registrations' | 'cancel' | 'complete',
  ) => {
    if (!canManage || transitionAction) return;
    const confirmation = action === 'cancel'
      ? 'Annuler cette activité et fermer les inscriptions ? Les inscriptions actives seront conservées dans l’historique comme annulées.'
      : action === 'complete'
        ? 'Clôturer cette activité ? Le pointage sera alors disponible.'
        : null;
    if (confirmation && !window.confirm(confirmation)) return;

    setTransitionAction(action);
    try {
      const { data, error } = await supabase.rpc('transition_club_activity_event', {
        p_event_id: event.id,
        p_action: action,
      });
      if (error) throw error;
      if (!data?.event_status) throw new Error('Le serveur n’a pas confirmé le changement d’état.');
      toastSuccess(action === 'confirm' ? 'Activité confirmée.'
        : action === 'open_registrations' ? 'Inscriptions ouvertes.'
          : action === 'close_registrations' ? 'Inscriptions fermées.'
            : action === 'cancel' ? 'Activité annulée.'
              : 'Activité clôturée.');
      await Promise.all([
        fetchEvents(true),
        fetchRegistrations(event.id, true),
        fetchLifecycleEntries(event.id, true),
      ]);
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Impossible de modifier le cycle de l’activité.');
    } finally {
      setTransitionAction(null);
    }
  };

  const handleRegistration = async () => {
    if (!selectedEvent || !activeMemberId || registrationBusy) return;
    const existing = registrations.find(item => item.member_id === activeMemberId && item.status !== 'annule');
    setRegistrationBusy(true);
    try {
      const { data, error } = existing
        ? await supabase.rpc('cancel_club_event_registration', { p_event_id: selectedEvent.id })
        : await supabase.rpc('register_club_event_participant', { p_event_id: selectedEvent.id });
      if (error) throw error;
      const status = data?.status as RegistrationStatus | undefined;
      if (!status) throw new Error('Le serveur n’a pas confirmé le résultat de cette opération.');
      toastSuccess(status === 'inscrit'
        ? (existing ? 'Votre place est confirmée après une promotion de la liste d’attente.' : 'Votre inscription est confirmée.')
        : status === 'liste_attente'
          ? 'Activité complète : vous êtes sur la liste d’attente.'
          : 'Votre participation a été annulée.');
      await Promise.all([fetchEvents(), fetchRegistrations(selectedEvent.id)]);
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'Impossible de modifier votre inscription.');
    } finally {
      setRegistrationBusy(false);
    }
  };

  const handleAttendance = async (registration: ActivityRegistration, attendance: Exclude<AttendanceStatus, null>) => {
    if (!canManage) return;
    setAttendanceBusyId(registration.id);
    const { error } = await supabase.rpc('mark_club_event_attendance', {
      p_registration_id: registration.id,
      p_attendance_status: attendance,
    });
    setAttendanceBusyId(null);
    if (error) toastError(error.message || 'Impossible d’enregistrer la présence.');
    else {
      toastSuccess(attendance === 'present' ? 'Présence confirmée.' : 'Absence enregistrée.');
      if (selectedEvent) await fetchRegistrations(selectedEvent.id);
    }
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
            {canManage && (
              <button data-testid="button-create-club-activity" onClick={() => openCreate()} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
                <Plus className="w-4 h-4" />
                Nouvelle activité
              </button>
            )}
          </div>
        </div>

        {!loading && !clubId && (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="status-no-linked-club">
            Aucun club n’est associé à ce compte. Demandez au responsable du club de vérifier votre rattachement avant d’accéder aux activités.
          </div>
        )}

        {/* Type filter */}
        <div className="flex flex-wrap gap-2 mb-5">
          <button onClick={() => setTypeFilter('all')} className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${typeFilter === 'all' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
            Tous
          </button>
          {(Object.keys(eventTypeConfig) as EventType[]).map(t => {
                const cfg = getEventTypeConfig(t);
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
                    onClick={() => canManage && openCreate(new Date(year, month, day))}>
                    <div className={`w-7 h-7 flex items-center justify-center rounded-full text-sm font-medium mb-1 ${isToday ? 'bg-blue-600 text-white' : 'text-gray-700'}`}>
                      {day}
                    </div>
                    <div className="space-y-0.5">
                      {dayEvents.slice(0, 3).map(ev => {
                        const cfg = getEventTypeConfig(ev.event_type);
                        return (
                          <div key={ev.id} onClick={e => { e.stopPropagation(); setSelectedEvent(ev); }}
                            className={`text-xs px-1.5 py-0.5 rounded truncate cursor-pointer ${cfg.bg} ${cfg.color} border ${cfg.border} hover:opacity-80`}>
                            {formatTime(ev.start_datetime)} {ev.title}
                            {ACTIVITY_TYPES.has(ev.event_type) && <span className="ml-1 font-semibold">· {ev.registered_count}</span>}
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
              const cfg = getEventTypeConfig(ev.event_type);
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
                      {ACTIVITY_TYPES.has(ev.event_type) && <span className="flex items-center gap-1"><Users className="w-3 h-3" />{ev.registered_count}{ev.max_participants > 0 ? `/${ev.max_participants}` : ' inscrit(s)'}</span>}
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
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            {(() => {
              const cfg = getEventTypeConfig(selectedEvent.event_type);
              const statusConfig = eventStatusConfig[selectedEvent.event_status] || eventStatusConfig.planifie;
              const existingRegistration = registrations.find(item => item.member_id === activeMemberId && item.status !== 'annule');
              const registrationOpen = ACTIVITY_TYPES.has(selectedEvent.event_type)
                && selectedEvent.event_status === 'confirme'
                && selectedEvent.registration_open
                && new Date(selectedEvent.start_datetime).getTime() > Date.now()
                && (!selectedEvent.registration_deadline || new Date(selectedEvent.registration_deadline).getTime() >= Date.now());
              const cancellationOpen = new Date(selectedEvent.start_datetime).getTime() > Date.now();
              const attendanceCanBeMarked = selectedEvent.event_status === 'termine';
              const plannedEventCanBeDeleted = selectedEvent.event_status === 'planifie'
                && !registrationsLoading
                && registrations.length === 0;
              const canEditSelectedEvent = canManage && selectedEvent.event_status === 'planifie';
              const visibleRegistrations = selectedEvent.event_status === 'annule'
                ? registrations
                : registrations.filter(item => item.status !== 'annule');
              return (
                <>
            <div className={`p-5 rounded-t-2xl ${cfg.bg} border-b ${cfg.border}`}>
              <div className="flex items-start justify-between">
                <div>
                  <span className={`text-xs font-semibold uppercase tracking-wide ${cfg.color}`}>
                    {cfg.label}
                  </span>
                  <h3 className="text-lg font-bold text-gray-900 mt-1">{selectedEvent.title}</h3>
                </div>
                <button data-testid="button-close-activity-detail" onClick={() => setSelectedEvent(null)} className="p-1 hover:bg-black/10 rounded-lg"><X className="w-5 h-5 text-gray-600" /></button>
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
              {selectedEvent.max_participants === 0 && (
                <div className="flex items-center gap-2 text-sm text-gray-700">
                  <Users className="w-4 h-4 text-gray-400" />
                  <span>{selectedEvent.registered_count} participant(s) · capacité illimitée</span>
                </div>
              )}
              {selectedEvent.description && <p className="text-sm text-gray-600 bg-gray-50 rounded-lg p-3">{selectedEvent.description}</p>}
              {ACTIVITY_TYPES.has(selectedEvent.event_type) && (
                <section className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 space-y-2" data-testid={`section-activity-registration-${selectedEvent.id}`}>
                  <div className="flex items-center justify-between gap-3">
                    <h4 className="font-semibold text-gray-900">Inscriptions des participants</h4>
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${registrationOpen ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                      {registrationOpen ? 'Ouvertes' : 'Fermées'}
                    </span>
                  </div>
                  <p className="text-sm text-gray-700">
                    {selectedEvent.registration_visibility === 'public' ? 'Activité ouverte au public.' : 'Activité réservée aux membres actifs du club.'}
                    {' '}Public concerné : {selectedEvent.target_audience || 'Membres actifs du club'}
                  </p>
                  {selectedEvent.registration_deadline && <p className="text-xs text-gray-600">Clôture : {formatDate(selectedEvent.registration_deadline)} à {formatTime(selectedEvent.registration_deadline)}</p>}
                  {selectedEvent.registration_instructions && <p className="text-sm text-gray-600">{selectedEvent.registration_instructions}</p>}
                  {(registrationOpen || existingRegistration) && canRegister && (
                    <button data-testid={`button-register-activity-${selectedEvent.id}`} onClick={handleRegistration} disabled={registrationBusy || (!existingRegistration && !registrationOpen) || (!!existingRegistration && !cancellationOpen)}
                      className={`mt-1 w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${existingRegistration ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'}`}>
                      {registrationBusy ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : existingRegistration
                        ? cancellationOpen
                          ? `Annuler ma participation${existingRegistration.status === 'liste_attente' ? ' (liste d’attente)' : ''}`
                          : 'Annulation clôturée'
                        : registrationOpen ? 'M’inscrire' : 'Inscriptions clôturées'}
                    </button>
                  )}
                  {registrationOpen && !canRegister && !canManage && (
                    <p className="text-xs text-amber-800">Cette inscription est réservée aux membres actifs liés à leur compte.</p>
                  )}
                  {canManage && (
                    <p className="text-xs text-gray-600">
                      {registrations.filter(item => item.status === 'inscrit').length} inscrit(s)
                      {' · '}{registrations.filter(item => item.status === 'liste_attente').length} en attente
                    </p>
                  )}
                  {canManage && (
                    <div className="border-t border-blue-100 pt-3" data-testid={`section-activity-lifecycle-${selectedEvent.id}`}>
                      <h5 className="mb-2 text-sm font-semibold text-gray-900">Cycle de l’activité</h5>
                      <div className="flex flex-wrap gap-2">
                        {selectedEvent.event_status === 'planifie' && (
                          <>
                            <button type="button" data-testid={`button-confirm-activity-${selectedEvent.id}`}
                              disabled={!!transitionAction} onClick={() => handleLifecycleAction(selectedEvent, 'confirm')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                              {transitionAction === 'confirm' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                              Confirmer
                            </button>
                            <button type="button" data-testid={`button-cancel-activity-${selectedEvent.id}`}
                              disabled={!!transitionAction} onClick={() => handleLifecycleAction(selectedEvent, 'cancel')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                              <Ban className="h-3.5 w-3.5" /> Annuler l’activité
                            </button>
                          </>
                        )}
                        {selectedEvent.event_status === 'confirme' && (
                          <>
                            <button type="button" data-testid={`button-toggle-activity-registration-${selectedEvent.id}`}
                              disabled={!!transitionAction || new Date(selectedEvent.start_datetime).getTime() <= Date.now()
                                || (!selectedEvent.registration_open && !!selectedEvent.registration_deadline && new Date(selectedEvent.registration_deadline).getTime() < Date.now())}
                              onClick={() => handleLifecycleAction(selectedEvent, selectedEvent.registration_open ? 'close_registrations' : 'open_registrations')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                              {transitionAction === 'open_registrations' || transitionAction === 'close_registrations'
                                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                : selectedEvent.registration_open ? <DoorClosed className="h-3.5 w-3.5" /> : <DoorOpen className="h-3.5 w-3.5" />}
                              {selectedEvent.registration_open ? 'Fermer les inscriptions' : 'Ouvrir les inscriptions'}
                            </button>
                            <button type="button" data-testid={`button-cancel-activity-${selectedEvent.id}`}
                              disabled={!!transitionAction || new Date(selectedEvent.start_datetime).getTime() <= Date.now()}
                              onClick={() => handleLifecycleAction(selectedEvent, 'cancel')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                              <Ban className="h-3.5 w-3.5" /> Annuler l’activité
                            </button>
                            {new Date(selectedEvent.end_datetime).getTime() <= Date.now() && (
                              <button type="button" data-testid={`button-complete-activity-${selectedEvent.id}`}
                                disabled={!!transitionAction} onClick={() => handleLifecycleAction(selectedEvent, 'complete')}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50">
                                {transitionAction === 'complete' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                                Clôturer l’activité
                              </button>
                            )}
                          </>
                        )}
                        {selectedEvent.event_status === 'termine' && (
                          <p className="text-xs font-medium text-gray-600">Activité clôturée · le pointage est disponible.</p>
                        )}
                        {selectedEvent.event_status === 'annule' && (
                          <p className="text-xs font-medium text-rose-700">Activité annulée · les inscriptions restent conservées dans l’historique.</p>
                        )}
                      </div>
                      {selectedEvent.event_status === 'planifie' && <p className="mt-2 text-xs text-gray-500">Confirmez d’abord l’activité pour pouvoir ensuite ouvrir les inscriptions.</p>}
                    </div>
                  )}
                </section>
              )}
              <div className="flex items-center gap-2">
                <span className={`text-xs font-medium px-2 py-1 rounded-full ${statusConfig.bg} ${statusConfig.color}`}>
                  {statusConfig.label}
                </span>
              </div>
              {registrationsLoading ? (
                <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-blue-600" /></div>
              ) : canManage && ACTIVITY_TYPES.has(selectedEvent.event_type) ? (
                <section className="border-t border-gray-100 pt-4" data-testid={`section-activity-roster-${selectedEvent.id}`}>
                  <h4 className="mb-2 font-semibold text-gray-900">Registre des participants</h4>
                  {visibleRegistrations.length === 0 ? (
                    <p className="text-sm text-gray-500">Aucune inscription pour le moment.</p>
                  ) : (
                    <ul className="max-h-60 space-y-2 overflow-y-auto">
                      {visibleRegistrations.map(registration => (
                        <li key={registration.id} data-testid={`row-activity-registration-${registration.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-100 p-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-gray-900">
                              {registration.full_name || registration.member?.full_name || 'Membre du club'}
                              {!registration.member_id && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">Invité</span>}
                            </p>
                            <p className="text-xs text-gray-500">
                              {[registration.email || registration.member?.email, registration.phone, registration.club_name].filter(Boolean).join(' · ')}
                            </p>
                            <p className="text-xs text-gray-500">
                              {registration.status === 'liste_attente' ? 'Liste d’attente'
                                : registration.status === 'annule' ? 'Inscription annulée'
                                  : 'Inscrit'}
                              {registration.attendance_status ? ` · ${registration.attendance_status === 'present' ? 'Présent' : 'Absent'}` : ''}
                            </p>
                          </div>
                          {attendanceCanBeMarked && registration.status === 'inscrit' && (
                            <div className="flex gap-1">
                              <button data-testid={`button-mark-present-${registration.id}`} disabled={attendanceBusyId === registration.id} onClick={() => handleAttendance(registration, 'present')}
                                aria-label={`Marquer ${registration.member?.full_name || 'le membre'} présent`} className="rounded-lg border border-green-200 p-2 text-green-700 hover:bg-green-50 disabled:opacity-50">
                                {attendanceBusyId === registration.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="h-4 w-4" />}
                              </button>
                              <button data-testid={`button-mark-absent-${registration.id}`} disabled={attendanceBusyId === registration.id} onClick={() => handleAttendance(registration, 'absent')}
                                aria-label={`Marquer ${registration.member?.full_name || 'le membre'} absent`} className="rounded-lg border border-rose-200 p-2 text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                                <UserX className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!attendanceCanBeMarked && <p className="mt-2 text-xs text-gray-500">Clôturez l’activité après sa fin pour activer le pointage.</p>}
                </section>
              ) : null}
              {canManage && ACTIVITY_TYPES.has(selectedEvent.event_type) && (
                <section className="border-t border-gray-100 pt-4" data-testid={`section-activity-history-${selectedEvent.id}`}>
                  <h4 className="mb-2 font-semibold text-gray-900">Historique du cycle</h4>
                  {lifecycleLoading ? (
                    <div className="flex justify-center py-3"><Loader2 className="h-4 w-4 animate-spin text-blue-600" /></div>
                  ) : lifecycleEntries.length === 0 ? (
                    <p className="text-sm text-gray-500">Aucun changement de cycle enregistré.</p>
                  ) : (
                    <ol className="space-y-2">
                      {lifecycleEntries.map(entry => (
                        <li key={entry.id} data-testid={`row-activity-history-${entry.id}`} className="flex items-start justify-between gap-3 text-xs">
                          <span className="font-medium text-gray-700">{lifecycleActionLabels[entry.action] || 'Mise à jour'}</span>
                          <time className="shrink-0 text-gray-500">{formatDate(entry.created_at)} · {formatTime(entry.created_at)}</time>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              )}
            </div>
            {canEditSelectedEvent && (
              <div className="px-5 pb-5 flex gap-2">
                <button data-testid={`button-edit-activity-${selectedEvent.id}`} onClick={() => openEdit(selectedEvent)} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
                  Modifier
                </button>
                <button data-testid={`button-delete-activity-${selectedEvent.id}`} onClick={() => handleDelete(selectedEvent.id)}
                  disabled={!plannedEventCanBeDeleted} className="flex-1 py-2 bg-red-50 border border-red-200 rounded-lg text-sm font-medium text-red-600 hover:bg-red-100 transition-colors disabled:cursor-not-allowed disabled:opacity-50">
                  {plannedEventCanBeDeleted ? 'Supprimer' : 'Inscriptions à conserver'}
                </button>
              </div>
            )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ── Create/Edit Form Modal ── */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">{editingEvent ? 'Modifier l’activité' : 'Nouvelle activité'}</h3>
              <button onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Titre *</label>
                <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                    data-testid="input-activity-title"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Titre de l’activité" />
              </div>
              <div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                  <select value={form.event_type} onChange={e => setForm(f => ({ ...f, event_type: e.target.value as EventType }))}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                    {(Object.keys(eventTypeConfig) as EventType[]).filter(type => type !== 'competition' && type !== 'examen_grade').map(t => (
                      <option key={t} value={t}>{eventTypeConfig[t].label}</option>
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
                    min="0" step="1" data-testid="input-activity-capacity"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <p className="mt-1 text-xs text-gray-500">Zéro signifie capacité illimitée. La capacité est appliquée lors de chaque inscription.</p>
              </div>
              <div className="rounded-xl border border-gray-200 p-4 space-y-3">
                <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                  L’activité est créée comme planifiée et les inscriptions restent fermées. Confirmez-la depuis sa fiche, puis ouvrez les inscriptions.
                </p>
                <fieldset>
                  <legend className="mb-2 text-sm font-medium text-gray-700">Qui peut s’inscrire ?</legend>
                  <div className="space-y-2">
                    <label className="flex items-start gap-3 rounded-lg border border-gray-100 p-3 text-sm text-gray-700">
                      <input type="radio" name="activity-registration-visibility" value="club"
                        checked={form.registration_visibility === 'club'}
                        onChange={() => setForm(f => ({ ...f, registration_visibility: 'club' }))}
                        data-testid="radio-activity-registration-club" className="mt-0.5 text-blue-600" />
                      <span><strong className="block text-gray-900">Membres actifs du club</strong>Les inscriptions restent privées dans l’agenda du club.</span>
                    </label>
                    <label className="flex items-start gap-3 rounded-lg border border-gray-100 p-3 text-sm text-gray-700">
                      <input type="radio" name="activity-registration-visibility" value="public"
                        checked={form.registration_visibility === 'public'}
                        onChange={() => setForm(f => ({ ...f, registration_visibility: 'public' }))}
                        data-testid="radio-activity-registration-public" className="mt-0.5 text-blue-600" />
                      <span><strong className="block text-gray-900">Ouvert au public</strong>Les personnes sans compte ni club peuvent s’inscrire.</span>
                    </label>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">Les activités publiques confirmées apparaissent sur la page publique lorsque les inscriptions sont ouvertes.</p>
                </fieldset>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Public concerné</label>
                  <input value={form.target_audience} onChange={e => setForm(f => ({ ...f, target_audience: e.target.value }))}
                    data-testid="input-activity-audience" maxLength={120}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Ex. Athlètes et familles du club" />
                  <p className="mt-1 text-xs text-gray-500">Indiquez à qui l’activité s’adresse; ce texte ne modifie pas les autorisations d’inscription.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Clôture des inscriptions</label>
                  <input type="datetime-local" value={form.registration_deadline}
                    onChange={e => setForm(f => ({ ...f, registration_deadline: e.target.value }))}
                    data-testid="input-activity-registration-deadline"
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Modalités d’inscription</label>
                  <textarea value={form.registration_instructions}
                    onChange={e => setForm(f => ({ ...f, registration_instructions: e.target.value }))}
                    rows={2} maxLength={500} data-testid="input-activity-registration-instructions"
                    className="w-full resize-none border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Informations utiles pour les membres..." />
                </div>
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
              <button data-testid="button-save-club-activity" onClick={handleSave} disabled={saving} className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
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
