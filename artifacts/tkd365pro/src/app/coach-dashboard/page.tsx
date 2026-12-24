'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Trophy, Shield, Calendar, Search, RefreshCw, Clock, CheckCircle2, XCircle, Activity, Swords, Star, Target, MapPin, UserPlus, Trash2, Edit2, Plus, BarChart2, Dumbbell, BookOpen, ArrowRight, ChevronDown, ChevronUp,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { issueNextOfficialLicenseNumber } from '@/lib/officialLicense';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type CanonicalTab = 'athletes' | 'competitions' | 'belts' | 'formations';
type SessionStatus = 'planifiée' | 'en cours' | 'terminée' | 'annulée';
type SessionType = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Physique' | 'Tactique' | 'Mixte';

interface RosterAthlete {
  rosterId: string;
  athleteId: string;
  name: string;
  licenseNo: string | null;
  club: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
  assignedAt: string;
  notes: string;
  mentorshipType: string;
  rosterStatus: string;
}

interface Competition {
  id: string;
  title: string;
  discipline: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  location: string | null;
  status: string;
  registeredCount: number;
}

interface BeltRecord {
  id: string;
  athleteId: string;
  athleteName: string;
  currentBelt: string | null;
  previousBelt: string | null;
  examDate: string | null;
  result: string | null;
  examiner: string | null;
  notes: string | null;
}

interface Formation {
  id: string;
  title: string;
  eventType: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  location: string | null;
  status: string;
  description: string | null;
  maxParticipants: number | null;
  registeredCount: number;
}

interface TrainingSession {
  id: string;
  title: string;
  sessionType: SessionType;
  sessionStatus: SessionStatus;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
  location: string;
  notes: string;
  maxParticipants: number;
}

interface SessionFormData {
  title: string;
  sessionType: SessionType;
  sessionDate: string;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
  maxParticipants: number;
}

interface AthleteFormData {
  name: string;
  licenseNo: string;
  club: string;
  belt: string;
  category: string;
  weight: string;
  age: string;
  gender: string;
  notes: string;
  mentorshipType: string;
  rosterStatus: string;
}

interface DashboardKPIs {
  rosterCount: number;
  upcomingCompetitions: number;
  pendingBeltExams: number;
  upcomingFormations: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const beltOrder = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];

const beltStyle: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700 border border-gray-300',
  jaune:   'bg-yellow-100 text-yellow-800 border border-yellow-300',
  orange:  'bg-orange-100 text-orange-800 border border-orange-300',
  verte:   'bg-green-100 text-green-800 border border-green-300',
  bleue:   'bg-blue-100 text-blue-800 border border-blue-300',
  rouge:   'bg-red-100 text-red-800 border border-red-300',
  '1dan':  'bg-gray-900 text-white border border-gray-700',
  '2dan':  'bg-gray-900 text-white border border-gray-700',
  '3dan':  'bg-gray-900 text-white border border-gray-700',
  '4dan':  'bg-gray-900 text-white border border-gray-700',
  '5dan':  'bg-gray-900 text-white border border-gray-700',
  '6dan':  'bg-gray-900 text-white border border-gray-700',
};

const sessionTypeConfig: Record<SessionType, { icon: React.ElementType; color: string; bg: string }> = {
  Kyorugi:  { icon: Swords,    color: 'text-red-600',    bg: 'bg-red-100' },
  Poomsae:  { icon: Star,      color: 'text-purple-600', bg: 'bg-purple-100' },
  Casse:    { icon: Target,    color: 'text-orange-600', bg: 'bg-orange-100' },
  Physique: { icon: Dumbbell,  color: 'text-blue-600',   bg: 'bg-blue-100' },
  Tactique: { icon: BarChart2, color: 'text-teal-600',   bg: 'bg-teal-100' },
  Mixte:    { icon: Activity,  color: 'text-indigo-600', bg: 'bg-indigo-100' },
};

const sessionStatusConfig: Record<SessionStatus, { label: string; color: string; bg: string; dot: string }> = {
  'planifiée': { label: 'Planifiée', color: 'text-blue-700',  bg: 'bg-blue-100',  dot: 'bg-blue-500' },
  'en cours':  { label: 'En cours',  color: 'text-green-700', bg: 'bg-green-100', dot: 'bg-green-500' },
  'terminée':  { label: 'Terminée',  color: 'text-slate-600', bg: 'bg-slate-100', dot: 'bg-slate-400' },
  'annulée':   { label: 'Annulée',   color: 'text-red-700',   bg: 'bg-red-100',   dot: 'bg-red-500' },
};

const compStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  brouillon: { label: 'Brouillon', color: 'text-gray-600',  bg: 'bg-gray-100',  icon: Clock },
  publié:    { label: 'Publié',    color: 'text-green-700', bg: 'bg-green-100', icon: CheckCircle2 },
  en_cours:  { label: 'En cours',  color: 'text-blue-700',  bg: 'bg-blue-100',  icon: Activity },
  terminé:   { label: 'Terminé',   color: 'text-slate-600', bg: 'bg-slate-100', icon: CheckCircle2 },
  annulé:    { label: 'Annulé',    color: 'text-red-700',   bg: 'bg-red-100',   icon: XCircle },
};

const beltResultConfig: Record<string, { label: string; color: string; bg: string }> = {
  reçu:    { label: '✅ Reçu',    color: 'text-green-700', bg: 'bg-green-100' },
  refusé:  { label: '❌ Refusé',  color: 'text-red-700',   bg: 'bg-red-100' },
  ajourné: { label: '⏳ Ajourné', color: 'text-amber-700', bg: 'bg-amber-100' },
};

const defaultSessionForm: SessionFormData = {
  title: '', sessionType: 'Mixte',
  sessionDate: new Date().toISOString().split('T')[0],
  startTime: '09:00', endTime: '11:00', location: '', notes: '', maxParticipants: 20,
};

const defaultAthleteForm: AthleteFormData = {
  name: '', licenseNo: '', club: '', belt: 'blanche', category: '', weight: '', age: '',
  gender: 'H', notes: '', mentorshipType: 'entrainement', rosterStatus: 'actif',
};

const mentorshipOptions = ['entrainement', 'competition', 'technique', 'mentorat'];
const rosterStatusOptions = ['actif', 'inactif', 'suspendu'];

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ElementType; label: string; value: number | string; sub?: string; color: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value}</p>
        <p className="text-sm font-medium text-gray-700 mt-0.5">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function BeltProgressBar({ belt }: { belt: string | null }) {
  const idx = belt ? beltOrder.indexOf(belt.toLowerCase()) : -1;
  const progress = idx >= 0 ? Math.round(((idx + 1) / beltOrder.length) * 100) : 0;
  return (
    <div className="flex items-center gap-2 mt-1">
      <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-yellow-400 via-red-500 to-gray-900 transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>
      <span className="text-xs text-gray-400 w-8 text-right">{progress}%</span>
    </div>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function CoachDashboardPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const canCreateOfficialAthlete = isSuperAdmin || profile?.role === 'federation';
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<CanonicalTab>('athletes');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Data
  const [roster, setRoster] = useState<RosterAthlete[]>([]);
  const [allAthletes, setAllAthletes] = useState<{ id: string; name: string; club: string | null; belt: string | null; category: string | null }[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [beltRecords, setBeltRecords] = useState<BeltRecord[]>([]);
  const [formations, setFormations] = useState<Formation[]>([]);
  const [kpis, setKpis] = useState<DashboardKPIs>({ rosterCount: 0, upcomingCompetitions: 0, pendingBeltExams: 0, upcomingFormations: 0 });

  // Filters
  const [rosterSearch, setRosterSearch] = useState('');
  const [compSearch, setCompSearch] = useState('');
  const [beltSearch, setBeltSearch] = useState('');
  const [formationSearch, setFormationSearch] = useState('');
  const [beltFilter, setBeltFilter] = useState<string>('all');
  const [compStatusFilter, setCompStatusFilter] = useState<string>('all');
  const [sessionStatusFilter, setSessionStatusFilter] = useState<SessionStatus | 'all'>('all');

  // Modals
  const [showAddAthleteModal, setShowAddAthleteModal] = useState(false);
  const [athleteSearch, setAthleteSearch] = useState('');
  const [showAthleteFormModal, setShowAthleteFormModal] = useState(false);
  const [athleteForm, setAthleteForm] = useState<AthleteFormData>(defaultAthleteForm);
  const [editingAthlete, setEditingAthlete] = useState<RosterAthlete | null>(null);
  const [removeTarget, setRemoveTarget] = useState<RosterAthlete | null>(null);
  const [showSessionModal, setShowSessionModal] = useState(false);
  const [sessionForm, setSessionForm] = useState<SessionFormData>(defaultSessionForm);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expandedAthleteId, setExpandedAthleteId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetchers ────────────────────────────────────────────────────────────────

  const fetchRoster = useCallback(async () => {
    let query = supabase
      .from('coach_athlete_roster')
      .select(`id, athlete_id, assigned_at, is_active, notes, mentorship_type, status,
        athlete:athletes(id, name, license_no, club, belt, status, age, gender, category, weight)`)
      .eq('is_active', true)
      .order('assigned_at', { ascending: false });

    if (!isSuperAdmin && profile?.role === 'coach' && user) {
      query = query.eq('coach_id', user.id);
    }

    const { data, error } = await query;
    if (error) { toastError('Erreur chargement roster'); return []; }
    const mapped: RosterAthlete[] = (data || []).map((r: any) => ({
      rosterId: r.id,
      athleteId: r.athlete_id,
      name: r.athlete?.name ?? '—',
      licenseNo: r.athlete?.license_no ?? null,
      club: r.athlete?.club ?? null,
      belt: r.athlete?.belt ?? null,
      status: r.athlete?.status ?? null,
      age: r.athlete?.age ?? null,
      gender: r.athlete?.gender ?? null,
      category: r.athlete?.category ?? null,
      weight: r.athlete?.weight ?? null,
      assignedAt: r.assigned_at,
      notes: r.notes ?? '',
      mentorshipType: r.mentorship_type ?? 'entrainement',
      rosterStatus: r.status ?? 'actif',
    }));
    setRoster(mapped);
    return mapped;
  }, [user, isSuperAdmin, profile?.role]);

  const fetchAllAthletes = useCallback(async () => {
    const { data } = await supabase
      .from('athletes')
      .select('id, name, club, belt, category')
      .eq('status', 'actif')
      .order('name');
    setAllAthletes((data || []).map((a: any) => ({
      id: a.id, name: a.name, club: a.club, belt: a.belt, category: a.category,
    })));
  }, []);

  const fetchCompetitions = useCallback(async () => {
    const { data, error } = await supabase
      .from('competitions')
      .select('id, title:name, discipline:comp_type, date_start, date_end, location, status')
      .order('date_start', { ascending: true })
      .limit(30);
    if (error) { toastError('Erreur chargement compétitions'); return; }
    setCompetitions((data || []).map((c: any) => ({
      id: c.id, title: c.title, discipline: c.discipline,
      dateStart: c.date_start, dateEnd: c.date_end, location: c.location,
      status: c.status, registeredCount: 0,
    })));
  }, []);

  const fetchSessions = useCallback(async () => {
    if (!user) return;
    let query = supabase
      .from('training_sessions')
      .select('*')
      .order('session_date', { ascending: false });
    if (!isSuperAdmin && profile?.role === 'coach') {
      query = query.eq('coach_id', user.id);
    }
    const { data, error } = await query;
    if (error) { toastError('Erreur chargement séances'); return; }
    setSessions((data || []).map((s: any) => ({
      id: s.id, title: s.title,
      sessionType: s.session_type as SessionType,
      sessionStatus: s.session_status as SessionStatus,
      sessionDate: s.session_date,
      startTime: s.start_time, endTime: s.end_time,
      location: s.location ?? '', notes: s.notes ?? '',
      maxParticipants: s.max_participants ?? 20,
    })));
  }, [user, isSuperAdmin, profile?.role]);

  const fetchBeltRecords = useCallback(async (rosterData?: RosterAthlete[]) => {
    const athletes = rosterData || roster;
    if (athletes.length === 0) { setBeltRecords([]); return; }
    const athleteIds = athletes.map((a) => a.athleteId);
    const { data, error } = await supabase
      .from('athlete_belt_history')
      .select('id, athlete_id, belt_level:belt, exam_date, notes, athlete:athletes(name)')
      .in('athlete_id', athleteIds)
      .order('exam_date', { ascending: false });
    if (error) { toastError('Erreur chargement ceintures'); return; }
    setBeltRecords((data || []).map((b: any) => ({
      id: b.id,
      athleteId: b.athlete_id,
      athleteName: b.athlete?.name ?? '—',
      currentBelt: b.belt_level,
      previousBelt: b.previous_belt,
      examDate: b.exam_date,
      result: b.result,
      examiner: b.examiner_name,
      notes: b.notes,
    })));
  }, [roster]);

  const fetchFormations = useCallback(async () => {
    const { data, error } = await supabase
      .from('tkd_events')
      .select('id, title, event_type, date_start, date_end, location:city, status, description, max_participants')
      .in('event_type', ['Formation'])
      .order('date_start', { ascending: true })
      .limit(30);
    if (error) { toastError('Erreur chargement formations'); return; }
    setFormations((data || []).map((f: any) => ({
      id: f.id, title: f.title, eventType: f.event_type,
      dateStart: f.date_start, dateEnd: f.date_end, location: f.location,
      status: f.status, description: f.description,
      maxParticipants: f.max_participants, registeredCount: 0,
    })));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const rosterData = await fetchRoster();
    await Promise.all([
      fetchAllAthletes(),
      fetchCompetitions(),
      fetchSessions(),
      fetchBeltRecords(rosterData as RosterAthlete[]),
      fetchFormations(),
    ]);
    setLoading(false);
  }, [fetchRoster, fetchAllAthletes, fetchCompetitions, fetchSessions, fetchBeltRecords, fetchFormations]);

  useEffect(() => {
    if (!user || authLoading) return;
    loadAll();
  }, [user, authLoading]);

  // Update KPIs
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    setKpis({
      rosterCount: roster.length,
      upcomingCompetitions: competitions.filter(c => c.dateStart && c.dateStart >= today && ['publié', 'en_cours'].includes(c.status)).length,
      pendingBeltExams: beltRecords.filter(b => !b.result).length,
      upcomingFormations: formations.filter(f => f.dateStart && f.dateStart >= today).length,
    });
  }, [roster, competitions, beltRecords, formations]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
    toastSuccess('Données actualisées');
  };

  // ─── Roster Management ────────────────────────────────────────────────────────

  const addToRoster = async (athleteId: string) => {
    if (!user) return;
    const { error } = await supabase
      .from('coach_athlete_roster')
      .upsert({ coach_id: user.id, athlete_id: athleteId, is_active: true }, { onConflict: 'coach_id,athlete_id' });
    if (error) { toastError('Erreur ajout athlète'); return; }
    toastSuccess('Athlète ajouté au roster');
    setShowAddAthleteModal(false);
    const rosterData = await fetchRoster();
    await fetchBeltRecords(rosterData as RosterAthlete[]);
  };

  const removeFromRoster = async (rosterId: string) => {
    const { error } = await supabase
      .from('coach_athlete_roster')
      .update({ is_active: false })
      .eq('id', rosterId);
    if (error) { toastError(`Erreur suppression : ${error.message}`); return; }
    toastSuccess('Athlète retiré du roster');
    setRemoveTarget(null);
    const rosterData = await fetchRoster();
    await fetchBeltRecords(rosterData as RosterAthlete[]);
  };

  const openCreateAthlete = () => {
    if (!canCreateOfficialAthlete) {
      toastError('La création de profils athlètes est réservée à la Fédération.');
      return;
    }
    setEditingAthlete(null);
    setAthleteForm({ ...defaultAthleteForm });
    setShowAddAthleteModal(false);
    setShowAthleteFormModal(true);
  };

  const openEditAthlete = (a: RosterAthlete) => {
    setEditingAthlete(a);
    setAthleteForm({
      name: a.name === '—' ? '' : a.name,
      licenseNo: a.licenseNo ?? '',
      club: a.club ?? '',
      belt: a.belt ?? 'blanche',
      category: a.category ?? '',
      weight: a.weight ?? '',
      age: a.age != null ? String(a.age) : '',
      gender: a.gender ?? 'H',
      notes: a.notes,
      mentorshipType: a.mentorshipType,
      rosterStatus: a.rosterStatus,
    });
    setShowAthleteFormModal(true);
  };

  const saveAthlete = async () => {
    if (!user) return;
    if (!athleteForm.name.trim()) { toastError('Le nom est obligatoire'); return; }
    setSaving(true);
    const athleteFields = {
      name: athleteForm.name.trim(),
      club: athleteForm.club.trim(),
      belt: athleteForm.belt,
      category: athleteForm.category.trim(),
      weight: athleteForm.weight.trim(),
      age: athleteForm.age ? parseInt(athleteForm.age, 10) : 0,
      gender: athleteForm.gender,
    };
    const rosterFields = {
      notes: athleteForm.notes.trim(),
      mentorship_type: athleteForm.mentorshipType,
      status: athleteForm.rosterStatus,
    };

    if (editingAthlete) {
      const { error: aErr } = await supabase
        .from('athletes')
        .update(athleteFields)
        .eq('id', editingAthlete.athleteId);
      if (aErr) { setSaving(false); toastError(`Erreur modification athlète : ${aErr.message}`); return; }
      const { error: rErr } = await supabase
        .from('coach_athlete_roster')
        .update(rosterFields)
        .eq('id', editingAthlete.rosterId);
      setSaving(false);
      if (rErr) { toastError(`Erreur modification roster : ${rErr.message}`); return; }
      toastSuccess('Athlète modifié');
    } else {
      if (!canCreateOfficialAthlete) {
        setSaving(false);
        toastError('La création de profils athlètes est réservée à la Fédération.');
        return;
      }
      let licenseNo: string;
      try {
        licenseNo = await issueNextOfficialLicenseNumber();
      } catch (issueError) {
        setSaving(false);
        toastError(issueError instanceof Error ? issueError.message : 'Attribution automatique de la licence impossible.');
        return;
      }
      const { data: created, error: cErr } = await supabase
        .from('athletes')
        .insert({
          ...athleteFields,
          license_no: licenseNo,
          license_status: 'active',
          coach: profile?.fullName ?? '',
          created_by: user.id,
        })
        .select('id')
        .single();
      if (cErr || !created) { setSaving(false); toastError(`Erreur création athlète : ${cErr?.message ?? 'inconnue'}`); return; }
      const { error: rErr } = await supabase
        .from('coach_athlete_roster')
        .upsert(
          { coach_id: user.id, athlete_id: created.id, is_active: true, ...rosterFields },
          { onConflict: 'coach_id,athlete_id' }
        );
      setSaving(false);
      if (rErr) { toastError(`Erreur ajout au roster : ${rErr.message}`); return; }
      toastSuccess(`Athlète créé. Licence ${licenseNo} attribuée automatiquement et ajoutée au roster.`);
    }
    setShowAthleteFormModal(false);
    setEditingAthlete(null);
    const rosterData = await fetchRoster();
    await Promise.all([fetchAllAthletes(), fetchBeltRecords(rosterData as RosterAthlete[])]);
  };

  // ─── Session CRUD ─────────────────────────────────────────────────────────────

  const saveSession = async () => {
    if (!user || !sessionForm.title.trim() || !sessionForm.sessionDate) {
      toastError('Titre et date sont obligatoires');
      return;
    }
    setSaving(true);
    const payload = {
      coach_id: user.id,
      title: sessionForm.title.trim(),
      session_type: sessionForm.sessionType,
      session_date: sessionForm.sessionDate,
      start_time: sessionForm.startTime || null,
      end_time: sessionForm.endTime || null,
      location: sessionForm.location,
      notes: sessionForm.notes,
      max_participants: sessionForm.maxParticipants,
    };
    if (editingSessionId) {
      const { error } = await supabase.from('training_sessions').update(payload).eq('id', editingSessionId);
      if (error) toastError('Erreur mise à jour'); else toastSuccess('Séance mise à jour');
    } else {
      const { error } = await supabase.from('training_sessions').insert({ ...payload, session_status: 'planifiée' });
      if (error) toastError('Erreur création'); else toastSuccess('Séance créée');
    }
    setSaving(false);
    setShowSessionModal(false);
    fetchSessions();
  };

  const deleteSession = async (id: string) => {
    const { error } = await supabase.from('training_sessions').delete().eq('id', id);
    if (error) toastError('Erreur suppression'); else { toastSuccess('Séance supprimée'); fetchSessions(); }
  };

  // ─── Filtered Data ────────────────────────────────────────────────────────────

  const filteredRoster = roster.filter(a =>
    a.name.toLowerCase().includes(rosterSearch.toLowerCase()) ||
    (a.club ?? '').toLowerCase().includes(rosterSearch.toLowerCase()) ||
    (a.category ?? '').toLowerCase().includes(rosterSearch.toLowerCase())
  ).filter(a => beltFilter === 'all' || a.belt?.toLowerCase() === beltFilter);

  const filteredCompetitions = competitions.filter(c =>
    c.title.toLowerCase().includes(compSearch.toLowerCase()) ||
    (c.location ?? '').toLowerCase().includes(compSearch.toLowerCase())
  ).filter(c => compStatusFilter === 'all' || c.status === compStatusFilter);

  const filteredBeltRecords = beltRecords.filter(b =>
    b.athleteName.toLowerCase().includes(beltSearch.toLowerCase()) ||
    (b.currentBelt ?? '').toLowerCase().includes(beltSearch.toLowerCase())
  );

  const filteredFormations = formations.filter(f =>
    f.title.toLowerCase().includes(formationSearch.toLowerCase()) ||
    (f.location ?? '').toLowerCase().includes(formationSearch.toLowerCase())
  );

  const filteredSessions = sessions.filter(s =>
    sessionStatusFilter === 'all' || s.sessionStatus === sessionStatusFilter
  );

  // ─── Guard ────────────────────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600" />
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center h-96 gap-4">
          <Shield className="w-16 h-16 text-gray-300" />
          <p className="text-lg font-semibold text-gray-600">Accès réservé aux coachs</p>
        </div>
      </div>
    );
  }

  // ─── Tabs ─────────────────────────────────────────────────────────────────────

  const tabs: { id: CanonicalTab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'athletes',     label: 'Mes Athlètes',       icon: Users,    count: kpis.rosterCount },
    { id: 'competitions', label: 'Compétitions Gérées', icon: Trophy,   count: kpis.upcomingCompetitions },
    { id: 'belts',        label: 'Progression Ceintures', icon: Shield, count: kpis.pendingBeltExams },
    { id: 'formations',   label: 'Formations Planifiées', icon: BookOpen, count: kpis.upcomingFormations },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Dashboard Coach</h1>
            <p className="text-sm text-gray-500 mt-1">
              Gérez vos athlètes, compétitions, progressions et formations
            </p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard icon={Users}    label="Athlètes dans le roster"    value={kpis.rosterCount}           color="bg-blue-100 text-blue-600" />
          <KpiCard icon={Trophy}   label="Compétitions à venir"       value={kpis.upcomingCompetitions}  color="bg-amber-100 text-amber-600" />
          <KpiCard icon={Shield}   label="Examens ceintures en attente" value={kpis.pendingBeltExams}    color="bg-red-100 text-red-600" />
          <KpiCard icon={BookOpen} label="Formations planifiées"       value={kpis.upcomingFormations}   color="bg-green-100 text-green-600" />
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="border-b border-gray-100">
            <div className="flex overflow-x-auto">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-5 py-4 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                      isActive
                        ? 'border-primary-600 text-primary-700 bg-primary-50' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                    {tab.count !== undefined && tab.count > 0 && (
                      <span className={`ml-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        isActive ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-6">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
              </div>
            ) : (
              <>
                {/* ── TAB: MES ATHLÈTES ── */}
                {activeTab === 'athletes' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher un athlète..."
                            value={rosterSearch}
                            onChange={(e) => setRosterSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-56"
                          />
                        </div>
                        <select
                          value={beltFilter}
                          onChange={(e) => setBeltFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Toutes ceintures</option>
                          {beltOrder.map(b => <option key={b} value={b}>{b}</option>)}
                        </select>
                      </div>
                      <button
                        onClick={() => setShowAddAthleteModal(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 transition-colors"
                      >
                        <UserPlus className="w-4 h-4" />
                        Ajouter un athlète
                      </button>
                    </div>

                    {filteredRoster.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <Users className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucun athlète dans le roster</p>
                        <p className="text-sm mt-1">Ajoutez des athlètes pour commencer</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredRoster.map((athlete) => {
                          const isExpanded = expandedAthleteId === athlete.athleteId;
                          const athleteBeltRecords = beltRecords.filter(b => b.athleteId === athlete.athleteId);
                          return (
                            <div key={athlete.rosterId} className="border border-gray-100 rounded-xl overflow-hidden">
                              <div
                                className="flex items-center gap-4 p-4 hover:bg-gray-50 cursor-pointer"
                                onClick={() => setExpandedAthleteId(isExpanded ? null : athlete.athleteId)}
                              >
                                <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                                  <span className="text-sm font-bold text-primary-700">
                                    {athlete.name.charAt(0).toUpperCase()}
                                  </span>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <p className="font-semibold text-gray-900 text-sm">{athlete.name}</p>
                                    {athlete.belt && (
                                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${beltStyle[athlete.belt.toLowerCase()] ?? 'bg-gray-100 text-gray-700'}`}>
                                        {athlete.belt}
                                      </span>
                                    )}
                                    {athlete.category && (
                                      <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-full text-xs">{athlete.category}</span>
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-500 mt-0.5">
                                    {athlete.club ?? '—'} {athlete.age ? `· ${athlete.age} ans` : ''} {athlete.gender ? `· ${athlete.gender}` : ''}
                                  </p>
                                  <BeltProgressBar belt={athlete.belt} />
                                </div>
                                <div className="flex items-center gap-2">
                                  {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                                  <button
                                    onClick={(e) => { e.stopPropagation(); openEditAthlete(athlete); }}
                                    className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                                    title="Modifier l'athlète"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); setRemoveTarget(athlete); }}
                                    className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                    title="Retirer du roster"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                              {isExpanded && (
                                <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
                                  {athlete.notes && (
                                    <div className="mb-3">
                                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Notes</p>
                                      <p className="text-xs text-gray-700 whitespace-pre-line">{athlete.notes}</p>
                                    </div>
                                  )}
                                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Historique ceintures</p>
                                  {athleteBeltRecords.length === 0 ? (
                                    <p className="text-xs text-gray-400">Aucun historique disponible</p>
                                  ) : (
                                    <div className="space-y-1">
                                      {athleteBeltRecords.slice(0, 3).map(b => (
                                        <div key={b.id} className="flex items-center gap-3 text-xs">
                                          <span className={`px-2 py-0.5 rounded-full font-medium ${beltStyle[b.currentBelt?.toLowerCase() ?? ''] ?? 'bg-gray-100 text-gray-700'}`}>
                                            {b.currentBelt ?? '—'}
                                          </span>
                                          <span className="text-gray-500">{formatDate(b.examDate)}</span>
                                          {b.result && (
                                            <span className={`px-2 py-0.5 rounded-full font-medium ${beltResultConfig[b.result]?.bg ?? 'bg-gray-100'} ${beltResultConfig[b.result]?.color ?? 'text-gray-700'}`}>
                                              {beltResultConfig[b.result]?.label ?? b.result}
                                            </span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: COMPÉTITIONS GÉRÉES ── */}
                {activeTab === 'competitions' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher une compétition..."
                            value={compSearch}
                            onChange={(e) => setCompSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-64"
                          />
                        </div>
                        <select
                          value={compStatusFilter}
                          onChange={(e) => setCompStatusFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Tous statuts</option>
                          <option value="publié">Publié</option>
                          <option value="en_cours">En cours</option>
                          <option value="terminé">Terminé</option>
                          <option value="brouillon">Brouillon</option>
                        </select>
                      </div>
                    </div>

                    {/* Competitions list */}
                    {filteredCompetitions.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <Trophy className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune compétition trouvée</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredCompetitions.map((comp) => {
                          const statusCfg = compStatusConfig[comp.status] ?? compStatusConfig['brouillon'];
                          const StatusIcon = statusCfg.icon;
                          return (
                            <div key={comp.id} className="flex items-center gap-4 p-4 border border-gray-100 rounded-xl hover:bg-gray-50 transition-colors">
                              <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center flex-shrink-0">
                                <Trophy className="w-5 h-5 text-amber-600" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="font-semibold text-gray-900 text-sm truncate">{comp.title}</p>
                                  <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusCfg.bg} ${statusCfg.color}`}>
                                    <StatusIcon className="w-3 h-3" />
                                    {statusCfg.label}
                                  </span>
                                  {comp.discipline && (
                                    <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-full text-xs">{comp.discipline}</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                                  {comp.dateStart && (
                                    <span className="flex items-center gap-1">
                                      <Calendar className="w-3 h-3" />
                                      {formatDate(comp.dateStart)}
                                      {comp.dateEnd && comp.dateEnd !== comp.dateStart && ` → ${formatDate(comp.dateEnd)}`}
                                    </span>
                                  )}
                                  {comp.location && (
                                    <span className="flex items-center gap-1">
                                      <MapPin className="w-3 h-3" />
                                      {comp.location}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Training Sessions section */}
                    <div className="mt-8">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-primary-600" />
                          Séances d'entraînement
                        </h3>
                        <div className="flex items-center gap-2">
                          <select
                            value={sessionStatusFilter}
                            onChange={(e) => setSessionStatusFilter(e.target.value as SessionStatus | 'all')}
                            className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary-500"
                          >
                            <option value="all">Tous statuts</option>
                            <option value="planifiée">Planifiée</option>
                            <option value="en cours">En cours</option>
                            <option value="terminée">Terminée</option>
                            <option value="annulée">Annulée</option>
                          </select>
                          <button
                            onClick={() => { setEditingSessionId(null); setSessionForm(defaultSessionForm); setShowSessionModal(true); }}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg text-xs font-medium hover:bg-primary-700 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Nouvelle séance
                          </button>
                        </div>
                      </div>

                      {filteredSessions.length === 0 ? (
                        <div className="text-center py-8 text-gray-400 border border-dashed border-gray-200 rounded-xl">
                          <Calendar className="w-10 h-10 mx-auto mb-2 opacity-40" />
                          <p className="text-sm font-medium">Aucune séance planifiée</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredSessions.map((session) => {
                            const typeCfg = sessionTypeConfig[session.sessionType];
                            const statusCfg = sessionStatusConfig[session.sessionStatus];
                            const TypeIcon = typeCfg.icon;
                            return (
                              <div key={session.id} className="flex items-center gap-3 p-3 border border-gray-100 rounded-xl hover:bg-gray-50 transition-colors">
                                <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${typeCfg.bg}`}>
                                  <TypeIcon className={`w-4 h-4 ${typeCfg.color}`} />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2">
                                    <p className="font-medium text-gray-900 text-sm truncate">{session.title}</p>
                                    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusCfg.bg} ${statusCfg.color}`}>
                                      <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
                                      {statusCfg.label}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-500">
                                    <span className="flex items-center gap-1">
                                      <Calendar className="w-3 h-3" />
                                      {formatDate(session.sessionDate)}
                                    </span>
                                    {session.startTime && (
                                      <span className="flex items-center gap-1">
                                        <Clock className="w-3 h-3" />
                                        {session.startTime}{session.endTime ? ` – ${session.endTime}` : ''}
                                      </span>
                                    )}
                                    {session.location && (
                                      <span className="flex items-center gap-1">
                                        <MapPin className="w-3 h-3" />
                                        {session.location}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => { setEditingSessionId(session.id); setSessionForm({ title: session.title, sessionType: session.sessionType, sessionDate: session.sessionDate, startTime: session.startTime ?? '09:00', endTime: session.endTime ?? '11:00', location: session.location, notes: session.notes, maxParticipants: session.maxParticipants }); setShowSessionModal(true); }}
                                    className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => deleteSession(session.id)}
                                    className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ── TAB: SUIVI PROGRESSION CEINTURES ── */}
                {activeTab === 'belts' && (
                  <div>
                    <div className="flex items-center gap-3 mb-5">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          type="text"
                          placeholder="Rechercher un athlète ou ceinture..."
                          value={beltSearch}
                          onChange={(e) => setBeltSearch(e.target.value)}
                          className="pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-72"
                        />
                      </div>
                    </div>

                    {/* Belt distribution summary */}
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-6">
                      {beltOrder.map(belt => {
                        const count = roster.filter(a => a.belt?.toLowerCase() === belt).length;
                        if (count === 0) return null;
                        return (
                          <div key={belt} className={`p-3 rounded-xl text-center border ${beltStyle[belt] ?? 'bg-gray-100 text-gray-700'}`}>
                            <p className="text-lg font-bold">{count}</p>
                            <p className="text-xs capitalize mt-0.5">{belt}</p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Athlete belt progression cards */}
                    {roster.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <Shield className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucun athlète dans le roster</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {roster
                          .filter(a => a.name.toLowerCase().includes(beltSearch.toLowerCase()) || (a.belt ?? '').toLowerCase().includes(beltSearch.toLowerCase()))
                          .map((athlete) => {
                            const athleteBeltHistory = beltRecords.filter(b => b.athleteId === athlete.athleteId);
                            const beltIdx = athlete.belt ? beltOrder.indexOf(athlete.belt.toLowerCase()) : -1;
                            const nextBelt = beltIdx >= 0 && beltIdx < beltOrder.length - 1 ? beltOrder[beltIdx + 1] : null;
                            return (
                              <div key={athlete.athleteId} className="border border-gray-100 rounded-xl p-4 hover:bg-gray-50 transition-colors">
                                <div className="flex items-start justify-between gap-4">
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                                      <span className="text-sm font-bold text-primary-700">{athlete.name.charAt(0)}</span>
                                    </div>
                                    <div>
                                      <p className="font-semibold text-gray-900 text-sm">{athlete.name}</p>
                                      <p className="text-xs text-gray-500">{athlete.club ?? '—'}</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 flex-shrink-0">
                                    {athlete.belt && (
                                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${beltStyle[athlete.belt.toLowerCase()] ?? 'bg-gray-100 text-gray-700'}`}>
                                        {athlete.belt}
                                      </span>
                                    )}
                                    {nextBelt && (
                                      <>
                                        <ArrowRight className="w-3 h-3 text-gray-400" />
                                        <span className={`px-2.5 py-1 rounded-full text-xs font-medium opacity-60 ${beltStyle[nextBelt] ?? 'bg-gray-100 text-gray-700'}`}>
                                          {nextBelt}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <div className="mt-3">
                                  <BeltProgressBar belt={athlete.belt} />
                                </div>
                                {athleteBeltHistory.length > 0 && (
                                  <div className="mt-3 pt-3 border-t border-gray-100">
                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Derniers examens</p>
                                    <div className="space-y-1">
                                      {athleteBeltHistory.slice(0, 3).map(b => (
                                        <div key={b.id} className="flex items-center gap-3 text-xs">
                                          <span className={`px-2 py-0.5 rounded-full font-medium ${beltStyle[b.currentBelt?.toLowerCase() ?? ''] ?? 'bg-gray-100 text-gray-700'}`}>
                                            {b.currentBelt ?? '—'}
                                          </span>
                                          <span className="text-gray-500">{formatDate(b.examDate)}</span>
                                          {b.result && (
                                            <span className={`px-2 py-0.5 rounded-full font-medium ${beltResultConfig[b.result]?.bg ?? 'bg-gray-100'} ${beltResultConfig[b.result]?.color ?? 'text-gray-700'}`}>
                                              {beltResultConfig[b.result]?.label ?? b.result}
                                            </span>
                                          )}
                                          {b.examiner && <span className="text-gray-400">par {b.examiner}</span>}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: FORMATIONS PLANIFIÉES ── */}
                {activeTab === 'formations' && (
                  <div>
                    <div className="flex items-center gap-3 mb-5">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          type="text"
                          placeholder="Rechercher une formation..."
                          value={formationSearch}
                          onChange={(e) => setFormationSearch(e.target.value)}
                          className="pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-72"
                        />
                      </div>
                    </div>

                    {filteredFormations.length === 0 ? (
                      <div className="text-center py-12 text-gray-400">
                        <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune formation planifiée</p>
                        <p className="text-sm mt-1">Les formations et stages apparaîtront ici</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {filteredFormations.map((formation) => {
                          const today = new Date().toISOString().split('T')[0];
                          const isUpcoming = formation.dateStart && formation.dateStart >= today;
                          const isPast = formation.dateStart && formation.dateStart < today;
                          return (
                            <div key={formation.id} className="border border-gray-100 rounded-xl p-4 hover:shadow-md transition-shadow">
                              <div className="flex items-start justify-between gap-3">
                                <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
                                  <BookOpen className="w-5 h-5 text-green-600" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="font-semibold text-gray-900 text-sm leading-tight">{formation.title}</p>
                                  {formation.eventType && (
                                    <span className="inline-block mt-1 px-2 py-0.5 bg-green-50 text-green-700 rounded-full text-xs font-medium capitalize">
                                      {formation.eventType}
                                    </span>
                                  )}
                                </div>
                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium flex-shrink-0 ${
                                  isUpcoming ? 'bg-blue-100 text-blue-700' : isPast ? 'bg-gray-100 text-gray-500' : 'bg-amber-100 text-amber-700'
                                }`}>
                                  {isUpcoming ? 'À venir' : isPast ? 'Passée' : 'En cours'}
                                </span>
                              </div>
                              <div className="mt-3 space-y-1.5 text-xs text-gray-500">
                                {formation.dateStart && (
                                  <div className="flex items-center gap-2">
                                    <Calendar className="w-3.5 h-3.5 text-gray-400" />
                                    <span>
                                      {formatDate(formation.dateStart)}
                                      {formation.dateEnd && formation.dateEnd !== formation.dateStart && ` → ${formatDate(formation.dateEnd)}`}
                                    </span>
                                  </div>
                                )}
                                {formation.location && (
                                  <div className="flex items-center gap-2">
                                    <MapPin className="w-3.5 h-3.5 text-gray-400" />
                                    <span>{formation.location}</span>
                                  </div>
                                )}
                                {formation.maxParticipants && (
                                  <div className="flex items-center gap-2">
                                    <Users className="w-3.5 h-3.5 text-gray-400" />
                                    <span>Max {formation.maxParticipants} participants</span>
                                  </div>
                                )}
                              </div>
                              {formation.description && (
                                <p className="mt-3 text-xs text-gray-500 line-clamp-2 border-t border-gray-100 pt-2">
                                  {formation.description}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Add Athlete Modal ── */}
      {showAddAthleteModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-900">Ajouter un athlète au roster</h3>
              <button onClick={() => setShowAddAthleteModal(false)} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
                <XCircle className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <div className="p-5">
              <div className="relative mb-4">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher un athlète..."
                  value={athleteSearch}
                  onChange={(e) => setAthleteSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  autoFocus
                />
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1">
                {allAthletes
                  .filter(a =>
                    a.name.toLowerCase().includes(athleteSearch.toLowerCase()) &&
                    !roster.some(r => r.athleteId === a.id)
                  )
                  .slice(0, 20)
                  .map(a => (
                    <button
                      key={a.id}
                      onClick={() => addToRoster(a.id)}
                      className="w-full flex items-center gap-3 p-3 hover:bg-primary-50 rounded-lg transition-colors text-left"
                    >
                      <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                        <span className="text-xs font-bold text-gray-600">{a.name.charAt(0)}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{a.name}</p>
                        <p className="text-xs text-gray-500">{a.club ?? '—'} {a.belt ? `· ${a.belt}` : ''}</p>
                      </div>
                      <UserPlus className="w-4 h-4 text-primary-500 flex-shrink-0" />
                    </button>
                  ))}
                {allAthletes.filter(a => a.name.toLowerCase().includes(athleteSearch.toLowerCase()) && !roster.some(r => r.athleteId === a.id)).length === 0 && (
                  <p className="text-center text-sm text-gray-400 py-6">Aucun athlète disponible</p>
                )}
              </div>
                      {canCreateOfficialAthlete ? (
                        <button
                          onClick={openCreateAthlete}
                          className="mt-4 w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-dashed border-primary-300 text-primary-700 rounded-lg text-sm font-medium hover:bg-primary-50 transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          Créer un nouvel athlète
                        </button>
                      ) : (
                        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                          Les nouveaux profils sont créés par la Fédération après validation. Ajoutez ici un athlète déjà enregistré.
                        </p>
                      )}
            </div>
          </div>
        </div>
      )}

      {/* ── Athlete Create / Edit Modal ── */}
      {showAthleteFormModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-900">
                {editingAthlete ? 'Modifier l\'athlète' : 'Nouvel athlète'}
              </h3>
              <button onClick={() => setShowAthleteFormModal(false)} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
                <XCircle className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-gray-600 mb-1">Nom complet *</label>
                <input
                  type="text"
                  value={athleteForm.name}
                  onChange={(e) => setAthleteForm({ ...athleteForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">N° licence</label>
                {editingAthlete ? (
                  <input
                    type="text"
                    value={athleteForm.licenseNo}
                    readOnly
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50"
                  />
                ) : (
                  <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                    Le numéro officiel sera attribué automatiquement par la Fédération.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Club</label>
                <input
                  type="text"
                  value={athleteForm.club}
                  onChange={(e) => setAthleteForm({ ...athleteForm, club: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Ceinture</label>
                <select
                  value={athleteForm.belt}
                  onChange={(e) => setAthleteForm({ ...athleteForm, belt: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {beltOrder.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Catégorie</label>
                <input
                  type="text"
                  value={athleteForm.category}
                  onChange={(e) => setAthleteForm({ ...athleteForm, category: e.target.value })}
                  placeholder="ex. Senior -68kg"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Poids</label>
                <input
                  type="text"
                  value={athleteForm.weight}
                  onChange={(e) => setAthleteForm({ ...athleteForm, weight: e.target.value })}
                  placeholder="ex. 67 kg"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Âge</label>
                <input
                  type="number"
                  min={0}
                  value={athleteForm.age}
                  onChange={(e) => setAthleteForm({ ...athleteForm, age: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Genre</label>
                <select
                  value={athleteForm.gender}
                  onChange={(e) => setAthleteForm({ ...athleteForm, gender: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="H">Homme</option>
                  <option value="F">Femme</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Type d&apos;encadrement</label>
                <select
                  value={athleteForm.mentorshipType}
                  onChange={(e) => setAthleteForm({ ...athleteForm, mentorshipType: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {mentorshipOptions.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Statut dans le roster</label>
                <select
                  value={athleteForm.rosterStatus}
                  onChange={(e) => setAthleteForm({ ...athleteForm, rosterStatus: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {rosterStatusOptions.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-gray-600 mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={athleteForm.notes}
                  onChange={(e) => setAthleteForm({ ...athleteForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-gray-100">
              <button
                onClick={() => setShowAthleteFormModal(false)}
                className="px-4 py-2 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Annuler
              </button>
              <button
                onClick={saveAthlete}
                disabled={saving}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
              >
                {saving ? 'Enregistrement...' : editingAthlete ? 'Enregistrer' : 'Créer et ajouter'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Remove Confirmation Modal ── */}
      {removeTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-base font-semibold text-gray-900">Retirer du roster ?</h3>
            <p className="text-sm text-gray-600 mt-2">
              {removeTarget.name} sera retiré de votre roster. Son profil d&apos;athlète est conservé.
            </p>
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setRemoveTarget(null)}
                className="px-4 py-2 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Annuler
              </button>
              <button
                onClick={() => removeFromRoster(removeTarget.rosterId)}
                className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
              >
                Retirer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Session Modal ── */}
      {showSessionModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-900">
                {editingSessionId ? 'Modifier la séance' : 'Nouvelle séance d\'entraînement'}
              </h3>
              <button onClick={() => setShowSessionModal(false)} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
                <XCircle className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Titre *</label>
                <input
                  type="text"
                  value={sessionForm.title}
                  onChange={(e) => setSessionForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="Ex: Entraînement Kyorugi avancé"
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Type</label>
                  <select
                    value={sessionForm.sessionType}
                    onChange={(e) => setSessionForm(f => ({ ...f, sessionType: e.target.value as SessionType }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    {(['Kyorugi', 'Poomsae', 'Casse', 'Physique', 'Tactique', 'Mixte'] as SessionType[]).map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Date *</label>
                  <input
                    type="date"
                    value={sessionForm.sessionDate}
                    onChange={(e) => setSessionForm(f => ({ ...f, sessionDate: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Heure début</label>
                  <input
                    type="time"
                    value={sessionForm.startTime}
                    onChange={(e) => setSessionForm(f => ({ ...f, startTime: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Heure fin</label>
                  <input
                    type="time"
                    value={sessionForm.endTime}
                    onChange={(e) => setSessionForm(f => ({ ...f, endTime: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Lieu</label>
                <input
                  type="text"
                  value={sessionForm.location}
                  onChange={(e) => setSessionForm(f => ({ ...f, location: e.target.value }))}
                  placeholder="Salle d'entraînement..."
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Notes</label>
                <textarea
                  value={sessionForm.notes}
                  onChange={(e) => setSessionForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  placeholder="Objectifs, consignes..."
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-5 border-t border-gray-100">
              <button
                onClick={() => setShowSessionModal(false)}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={saveSession}
                disabled={saving}
                className="px-5 py-2 bg-primary-600 text-white text-sm font-medium rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-50"
              >
                {saving ? 'Enregistrement...' : editingSessionId ? 'Mettre à jour' : 'Créer la séance'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
