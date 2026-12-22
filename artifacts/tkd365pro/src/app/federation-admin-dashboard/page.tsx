'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Shield, Users, Calendar, Trophy, Settings, Search, Plus, X, RefreshCw, Edit2, Trash2, CheckCircle2, XCircle, AlertCircle, Save, BarChart2, Globe, ToggleLeft, ToggleRight, UserCog, Lock, Eye, EyeOff,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import RoleGettingStarted from '@/components/RoleGettingStarted';
import { useCurrentSeasonYear } from '@/lib/annualSeason';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'overview' | 'events' | 'competitions' | 'users' | 'roles' | 'settings';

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
  created_at: string;
}

interface Competition {
  id: string;
  name: string;
  competition_type: string | null;
  status: string | null;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  city: string | null;
  max_participants: number | null;
  registered_count: number | null;
  created_at: string;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  tkd_code: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
}

interface RolePermission {
  id: string;
  role: string;
  can_manage_users: boolean;
  can_manage_events: boolean;
  can_manage_competitions: boolean;
  can_manage_grades: boolean;
  can_manage_athletes: boolean;
  can_manage_clubs: boolean;
  can_manage_formations: boolean;
  can_manage_documents: boolean;
  can_view_reports: boolean;
  can_export_data: boolean;
  can_send_notifications: boolean;
  can_manage_designations: boolean;
  description: string | null;
  updated_at: string;
}

interface SystemSetting {
  id: string;
  setting_key: string;
  setting_value: string | null;
  setting_type: string;
  category: string;
  label: string | null;
  description: string | null;
  is_public: boolean;
  updated_at: string;
}

interface EventStatusRow {
  event_status: string | null;
}

interface BeltConfigRow {
  belt_id: string;
  label: string | null;
  hex_color: string | null;
  text_hex: string | null;
  display_order: number;
}

interface BeltPassageRow {
  target_belt: string | null;
}

interface FederationRankingRow {
  id: string;
  season: string | null;
  athlete_name: string | null;
  club_name: string | null;
  category: string | null;
  total_points: number | null;
  gold: number | null;
  silver: number | null;
  bronze: number | null;
  rank_position: number | null;
}

interface EventFormData {
  title: string;
  event_type: string;
  event_status: string;
  event_level: string;
  date_start: string;
  date_end: string;
  venue: string;
  city: string;
  organizer: string;
  participant_limit: string;
  description: string;
}

interface CompetitionFormData {
  name: string;
  competition_type: string;
  status: string;
  date_start: string;
  date_end: string;
  location: string;
  city: string;
  max_participants: string;
}

interface UserFormData {
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
}

interface BeltDistributionItem {
  belt: string;
  label: string;
  count: number;
  hexColor: string;
  textHex: string;
}

interface FederationRankingItem {
  id: string;
  athleteName: string;
  clubName: string;
  category: string;
  totalPoints: number;
  gold: number;
  silver: number;
  bronze: number;
  rankPosition: number;
  season: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const EVENT_TYPES = ['Kyorugi', 'Poomsae', 'Casse'];
const EVENT_STATUSES = ['brouillon', 'publié', 'en cours', 'terminé', 'annulé'];
const EVENT_LEVELS = ['Local', 'Régional', 'National', 'International'];
const COMP_TYPES = ['Kyorugi', 'Poomsae', 'Mixte'];
const COMP_STATUSES = ['brouillon', 'ouvert', 'en cours', 'terminé', 'annulé'];
const ROLES = ['federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre', 'athlete'];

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

const PERMISSION_KEYS: { key: keyof Omit<RolePermission, 'id' | 'role' | 'description' | 'updated_at'>; label: string }[] = [
  { key: 'can_manage_users', label: 'Gérer utilisateurs' },
  { key: 'can_manage_events', label: 'Gérer événements' },
  { key: 'can_manage_competitions', label: 'Gérer compétitions' },
  { key: 'can_manage_grades', label: 'Gérer grades' },
  { key: 'can_manage_athletes', label: 'Gérer athlètes' },
  { key: 'can_manage_clubs', label: 'Gérer clubs' },
  { key: 'can_manage_formations', label: 'Gérer formations' },
  { key: 'can_manage_documents', label: 'Gérer documents' },
  { key: 'can_view_reports', label: 'Voir rapports' },
  { key: 'can_export_data', label: 'Exporter données' },
  { key: 'can_send_notifications', label: 'Envoyer notifications' },
  { key: 'can_manage_designations', label: 'Gérer désignations' },
];

const SETTING_CATEGORIES = ['general', 'season', 'limits', 'fees', 'notifications'];
const CATEGORY_LABELS: Record<string, string> = {
  general: 'Général', season: 'Saison', limits: 'Limites', fees: 'Tarifs', notifications: 'Notifications',
};

// ─── Default Form Data ────────────────────────────────────────────────────────

const defaultEventForm: EventFormData = {
  title: '', event_type: 'Kyorugi', event_status: 'brouillon', event_level: 'National',
  date_start: '', date_end: '', venue: '', city: '', organizer: 'Fédération', participant_limit: '0', description: '',
};

const defaultCompForm: CompetitionFormData = {
  name: '', competition_type: 'Kyorugi', status: 'brouillon',
  date_start: '', date_end: '', location: '', city: '', max_participants: '0',
};

const defaultUserForm: UserFormData = { full_name: '', email: '', role: 'athlete', is_active: true };

// ─── Component ────────────────────────────────────────────────────────────────

export default function FederationAdminDashboard() {
  const currentSeasonYear = useCurrentSeasonYear();
  const { role, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [loading, setLoading] = useState(false);

  // Data
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [rolePermissions, setRolePermissions] = useState<RolePermission[]>([]);
  const [settings, setSettings] = useState<SystemSetting[]>([]);

  // Overview stats
  const [stats, setStats] = useState({ events: 0, competitions: 0, users: 0, clubs: 0, athletes: 0, activeEvents: 0, completedCompetitions: 0 });
  const [beltDistribution, setBeltDistribution] = useState<BeltDistributionItem[]>([]);
  const [federationRankings, setFederationRankings] = useState<FederationRankingItem[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(false);

  // Search/filter
  const [eventSearch, setEventSearch] = useState('');
  const [compSearch, setCompSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [settingCategory, setSettingCategory] = useState('');

  // Modals
  const [eventModal, setEventModal] = useState<{ open: boolean; editing: TkdEvent | null }>({ open: false, editing: null });
  const [compModal, setCompModal] = useState<{ open: boolean; editing: Competition | null }>({ open: false, editing: null });
  const [userModal, setUserModal] = useState<{ open: boolean; editing: UserProfile | null }>({ open: false, editing: null });
  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; type: string; id: string; name: string }>({ open: false, type: '', id: '', name: '' });

  // Forms
  const [eventForm, setEventForm] = useState<EventFormData>(defaultEventForm);
  const [compForm, setCompForm] = useState<CompetitionFormData>(defaultCompForm);
  const [userForm, setUserForm] = useState<UserFormData>(defaultUserForm);
  const [editingSettings, setEditingSettings] = useState<Record<string, string>>({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [permissionEdits, setPermissionEdits] = useState<Record<string, Partial<RolePermission>>>({});

  // ─── Access Guard ──────────────────────────────────────────────────────────

  const isFedAdmin = isSuperAdmin || role === 'federation';

  // ─── Data Fetching ─────────────────────────────────────────────────────────

  const fetchStats = useCallback(async () => {
    const [evRes, compRes, userRes, clubRes, athRes, compDoneRes] = await Promise.all([
      supabase.from('tkd_events').select('id, event_status', { count: 'exact' }),
      supabase.from('competitions').select('id', { count: 'exact' }),
      supabase.from('user_profiles').select('id', { count: 'exact' }),
      supabase.from('clubs').select('id', { count: 'exact' }),
      supabase.from('user_profiles').select('id', { count: 'exact' }).eq('role', 'athlete'),
      supabase.from('competitions').select('id', { count: 'exact' }).eq('status', 'terminée'),
    ]);
    const activeEvCount = ((evRes.data ?? []) as EventStatusRow[])
      .filter(e => e.event_status === 'en cours' || e.event_status === 'publié').length;
    setStats({
      events: evRes.count ?? 0,
      competitions: compRes.count ?? 0,
      users: userRes.count ?? 0,
      clubs: clubRes.count ?? 0,
      athletes: athRes.count ?? 0,
      activeEvents: activeEvCount,
      completedCompetitions: compDoneRes.count ?? 0,
    });
  }, [supabase]);

  const fetchBeltDistribution = useCallback(async () => {
    // Fetch belt config for labels/colors
    const { data: beltConfigs } = await supabase
      .from('belt_config')
      .select('belt_id, label, hex_color, text_hex, display_order')
      .order('display_order', { ascending: true });

    // Fetch grade passages with result 'reçu' to count athletes per belt
    const { data: passages } = await supabase
      .from('grade_passages')
      .select('target_belt')
      .eq('exam_result', 'reçu');

    if (!beltConfigs) return;
    const beltConfigRows = beltConfigs as BeltConfigRow[];
    const passageRows = (passages ?? []) as BeltPassageRow[];

    const countMap: Record<string, number> = {};
    passageRows.forEach(p => {
      if (p.target_belt) {
        countMap[p.target_belt] = (countMap[p.target_belt] ?? 0) + 1;
      }
    });

    const distribution: BeltDistributionItem[] = beltConfigRows.map(bc => ({
      belt: bc.belt_id,
      label: bc.label ?? bc.belt_id,
      count: countMap[bc.belt_id] ?? 0,
      hexColor: bc.hex_color ?? '#e2e8f0',
      textHex: bc.text_hex ?? '#1e293b',
    })).filter(item => item.count > 0 || true); // show all belts

    setBeltDistribution(distribution);
  }, [supabase]);

  const fetchFederationRankings = useCallback(async () => {
    const { data, error } = await supabase
      .from('season_athlete_rankings')
      .select('id, season, athlete_name, club_name, category, total_points, gold, silver, bronze, rank_position')
      .eq('season', String(currentSeasonYear))
      .order('rank_position', { ascending: true })
      .limit(10);

    if (error) {
      // Try without season filter if no data for current year
      const { data: fallback } = await supabase
        .from('season_athlete_rankings')
        .select('id, season, athlete_name, club_name, category, total_points, gold, silver, bronze, rank_position')
        .order('total_points', { ascending: false })
        .limit(10);
      setFederationRankings(
        ((fallback ?? []) as FederationRankingRow[]).map(r => ({
          id: r.id,
          athleteName: r.athlete_name ?? '',
          clubName: r.club_name ?? '',
          category: r.category ?? '',
          totalPoints: r.total_points ?? 0,
          gold: r.gold ?? 0,
          silver: r.silver ?? 0,
          bronze: r.bronze ?? 0,
          rankPosition: r.rank_position ?? 0,
          season: r.season ?? '',
        }))
      );
      return;
    }
    setFederationRankings(
      ((data ?? []) as FederationRankingRow[]).map(r => ({
        id: r.id,
        athleteName: r.athlete_name ?? '',
        clubName: r.club_name ?? '',
        category: r.category ?? '',
        totalPoints: r.total_points ?? 0,
        gold: r.gold ?? 0,
        silver: r.silver ?? 0,
        bronze: r.bronze ?? 0,
        rankPosition: r.rank_position ?? 0,
        season: r.season ?? '',
      }))
    );
  }, [supabase, currentSeasonYear]);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('tkd_events')
      .select('*')
      .order('date_start', { ascending: false })
      .limit(100);
    if (error) showToast('Erreur chargement événements', 'error');
    else setEvents(data ?? []);
    setLoading(false);
  }, [supabase, showToast]);

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('*')
      .order('date_start', { ascending: false })
      .limit(100);
    if (error) showToast('Erreur chargement compétitions', 'error');
    else setCompetitions(data ?? []);
    setLoading(false);
  }, [supabase, showToast]);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, email, full_name, tkd_code, role, is_active, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) showToast('Erreur chargement utilisateurs', 'error');
    else setUsers(data ?? []);
    setLoading(false);
  }, [supabase, showToast]);

  const fetchRolePermissions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('role_permissions')
      .select('*')
      .order('role');
    if (error) showToast('Erreur chargement permissions', 'error');
    else setRolePermissions(data ?? []);
    setLoading(false);
  }, [supabase, showToast]);

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('system_settings')
      .select('*')
      .order('category')
      .order('setting_key');
    if (error) showToast('Erreur chargement paramètres', 'error');
    else {
      setSettings(data ?? []);
      const initial: Record<string, string> = {};
      ((data ?? []) as SystemSetting[]).forEach(s => { initial[s.setting_key] = s.setting_value ?? ''; });
      setEditingSettings(initial);
    }
    setLoading(false);
  }, [supabase, showToast]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    if (activeTab === 'overview') {
      setOverviewLoading(true);
      Promise.all([fetchBeltDistribution(), fetchFederationRankings()]).finally(() => setOverviewLoading(false));
    } else if (activeTab === 'events') fetchEvents();
    else if (activeTab === 'competitions') fetchCompetitions();
    else if (activeTab === 'users') fetchUsers();
    else if (activeTab === 'roles') fetchRolePermissions();
    else if (activeTab === 'settings') fetchSettings();
  }, [activeTab, fetchEvents, fetchCompetitions, fetchUsers, fetchRolePermissions, fetchSettings, fetchBeltDistribution, fetchFederationRankings]);

  // ─── Events CRUD ───────────────────────────────────────────────────────────

  const openEventModal = (ev?: TkdEvent) => {
    if (ev) {
      setEventForm({
        title: ev.title, event_type: ev.event_type, event_status: ev.event_status,
        event_level: ev.event_level, date_start: ev.date_start ?? '',
        date_end: ev.date_end ?? '', venue: ev.venue ?? '', city: ev.city ?? '',
        organizer: ev.organizer ?? '', participant_limit: String(ev.participant_limit ?? 0),
        description: '',
      });
      setEventModal({ open: true, editing: ev });
    } else {
      setEventForm(defaultEventForm);
      setEventModal({ open: true, editing: null });
    }
  };

  const saveEvent = async () => {
    if (!eventForm.title.trim() || !eventForm.date_start) {
      showToast('Titre et date de début requis', 'error'); return;
    }
    const payload = {
      title: eventForm.title.trim(),
      event_type: eventForm.event_type,
      event_status: eventForm.event_status,
      event_level: eventForm.event_level,
      date_start: eventForm.date_start,
      date_end: eventForm.date_end || null,
      venue: eventForm.venue || null,
      city: eventForm.city || null,
      organizer: eventForm.organizer || null,
      participant_limit: parseInt(eventForm.participant_limit) || 0,
    };
    setLoading(true);
    if (eventModal.editing) {
      const { error } = await supabase.from('tkd_events').update(payload).eq('id', eventModal.editing.id);
      if (error) showToast('Erreur mise à jour', 'error');
      else { showToast('Événement mis à jour', 'success'); setEventModal({ open: false, editing: null }); fetchEvents(); fetchStats(); }
    } else {
      const { error } = await supabase.from('tkd_events').insert(payload);
      if (error) showToast('Erreur création', 'error');
      else { showToast('Événement créé', 'success'); setEventModal({ open: false, editing: null }); fetchEvents(); fetchStats(); }
    }
    setLoading(false);
  };

  const deleteEvent = async (id: string) => {
    const { error } = await supabase.from('tkd_events').delete().eq('id', id);
    if (error) showToast('Erreur suppression', 'error');
    else { showToast('Événement supprimé', 'success'); fetchEvents(); fetchStats(); }
    setDeleteConfirm({ open: false, type: '', id: '', name: '' });
  };

  // ─── Competitions CRUD ─────────────────────────────────────────────────────

  const openCompModal = (comp?: Competition) => {
    if (comp) {
      setCompForm({
        name: comp.name, competition_type: comp.competition_type ?? 'Kyorugi',
        status: comp.status ?? 'brouillon', date_start: comp.date_start ?? '',
        date_end: comp.date_end ?? '', location: comp.location ?? '',
        city: comp.city ?? '', max_participants: String(comp.max_participants ?? 0),
      });
      setCompModal({ open: true, editing: comp });
    } else {
      setCompForm(defaultCompForm);
      setCompModal({ open: true, editing: null });
    }
  };

  const saveCompetition = async () => {
    if (!compForm.name.trim()) { showToast('Nom requis', 'error'); return; }
    const payload = {
      name: compForm.name.trim(),
      comp_type: compForm.competition_type,
      status: compForm.status,
      date_start: compForm.date_start || null,
      date_end: compForm.date_end || null,
      location: compForm.location || null,
      city: compForm.city || null,
      capacity: parseInt(compForm.max_participants) || 0,
    };
    setLoading(true);
    if (compModal.editing) {
      const { error } = await supabase.from('competitions').update(payload).eq('id', compModal.editing.id);
      if (error) showToast('Erreur mise à jour', 'error');
      else { showToast('Compétition mise à jour', 'success'); setCompModal({ open: false, editing: null }); fetchCompetitions(); fetchStats(); }
    } else {
      const { error } = await supabase.from('competitions').insert(payload);
      if (error) showToast('Erreur création', 'error');
      else { showToast('Compétition créée', 'success'); setCompModal({ open: false, editing: null }); fetchCompetitions(); fetchStats(); }
    }
    setLoading(false);
  };

  const deleteCompetition = async (id: string) => {
    const { error } = await supabase.from('competitions').delete().eq('id', id);
    if (error) showToast('Erreur suppression', 'error');
    else { showToast('Compétition supprimée', 'success'); fetchCompetitions(); fetchStats(); }
    setDeleteConfirm({ open: false, type: '', id: '', name: '' });
  };

  // ─── Users CRUD ────────────────────────────────────────────────────────────

  const openUserModal = (u?: UserProfile) => {
    if (u) {
      setUserForm({ full_name: u.full_name ?? '', email: u.email, role: u.role, is_active: u.is_active });
      setUserModal({ open: true, editing: u });
    } else {
      setUserForm(defaultUserForm);
      setUserModal({ open: true, editing: null });
    }
  };

  const saveUser = async () => {
    if (!userForm.email.trim()) { showToast('Email requis', 'error'); return; }
    setLoading(true);
    if (userModal.editing) {
      const { error } = await supabase.from('user_profiles').update({
        full_name: userForm.full_name || null,
        role: userForm.role,
        is_active: userForm.is_active,
      }).eq('id', userModal.editing.id);
      if (error) showToast('Erreur mise à jour', 'error');
      else { showToast('Utilisateur mis à jour', 'success'); setUserModal({ open: false, editing: null }); fetchUsers(); }
    }
    setLoading(false);
  };

  const toggleUserActive = async (u: UserProfile) => {
    const { error } = await supabase.from('user_profiles').update({ is_active: !u.is_active }).eq('id', u.id);
    if (error) showToast('Erreur mise à jour', 'error');
    else { showToast(u.is_active ? 'Utilisateur désactivé' : 'Utilisateur activé', 'success'); fetchUsers(); }
  };

  const deleteUser = async (id: string) => {
    const { error } = await supabase.from('user_profiles').delete().eq('id', id);
    if (error) showToast('Erreur suppression', 'error');
    else { showToast('Utilisateur supprimé', 'success'); fetchUsers(); fetchStats(); }
    setDeleteConfirm({ open: false, type: '', id: '', name: '' });
  };

  // ─── Role Permissions ──────────────────────────────────────────────────────

  const togglePermission = (role: string, key: keyof Omit<RolePermission, 'id' | 'role' | 'description' | 'updated_at'>) => {
    const current = permissionEdits[role] ?? {};
    const base = rolePermissions.find(r => r.role === role);
    const currentVal = key in current ? current[key] : base?.[key];
    setPermissionEdits(prev => ({
      ...prev,
      [role]: { ...prev[role], [key]: !currentVal },
    }));
  };

  const savePermissions = async () => {
    setSavingPermissions(true);
    const updates = Object.entries(permissionEdits);
    let hasError = false;
    for (const [roleKey, changes] of updates) {
      const rp = rolePermissions.find(r => r.role === roleKey);
      if (!rp) continue;
      const { error } = await supabase.from('role_permissions').update(changes).eq('id', rp.id);
      if (error) hasError = true;
    }
    if (hasError) showToast('Erreur lors de la sauvegarde', 'error');
    else { showToast('Permissions sauvegardées', 'success'); setPermissionEdits({}); fetchRolePermissions(); }
    setSavingPermissions(false);
  };

  // ─── Settings ──────────────────────────────────────────────────────────────

  const saveSettings = async () => {
    setSavingSettings(true);
    let hasError = false;
    for (const setting of settings) {
      const newVal = editingSettings[setting.setting_key];
      if (newVal !== (setting.setting_value ?? '')) {
        const { error } = await supabase.from('system_settings')
          .update({ setting_value: newVal })
          .eq('id', setting.id);
        if (error) hasError = true;
      }
    }
    if (hasError) showToast('Erreur lors de la sauvegarde', 'error');
    else { showToast('Paramètres sauvegardés', 'success'); fetchSettings(); }
    setSavingSettings(false);
  };

  // ─── Filtered Data ─────────────────────────────────────────────────────────

  const filteredEvents = events.filter(e =>
    e.title.toLowerCase().includes(eventSearch.toLowerCase()) ||
    e.city?.toLowerCase().includes(eventSearch.toLowerCase()) ||
    e.event_type.toLowerCase().includes(eventSearch.toLowerCase())
  );

  const filteredComps = competitions.filter(c =>
    c.name.toLowerCase().includes(compSearch.toLowerCase()) ||
    c.city?.toLowerCase().includes(compSearch.toLowerCase())
  );

  const filteredUsers = users.filter(u => {
    const matchSearch = !userSearch ||
      u.full_name?.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.tkd_code?.toLowerCase().includes(userSearch.toLowerCase());
    const matchRole = !userRoleFilter || u.role === userRoleFilter;
    return matchSearch && matchRole;
  });

  const filteredSettings = settingCategory
    ? settings.filter(s => s.category === settingCategory)
    : settings;

  // ─── Access Guard UI ───────────────────────────────────────────────────────

  if (!isFedAdmin) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center shrink-0">
            <Lock size={28} className="text-red-500" />
          </div>
          <h2 className="text-xl font-700 text-navy-800">Accès restreint</h2>
          <p className="text-navy-500 text-sm">Ce tableau de bord est réservé aux administrateurs fédéraux.</p>
        </div>
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { key: 'overview', label: 'Vue d\'ensemble', icon: <BarChart2 size={16} /> },
    { key: 'events', label: 'Événements', icon: <Calendar size={16} /> },
    { key: 'competitions', label: 'Compétitions', icon: <Trophy size={16} /> },
    { key: 'users', label: 'Utilisateurs', icon: <Users size={16} /> },
    { key: 'roles', label: 'Rôles & Permissions', icon: <UserCog size={16} /> },
    { key: 'settings', label: 'Paramètres système', icon: <Settings size={16} /> },
  ];

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <RoleGettingStarted />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-6">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center shrink-0">
            <Shield size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Administration Fédérale</h1>
            <p className="text-sm text-navy-500">Gestion centralisée — événements, compétitions, utilisateurs, rôles et paramètres</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white rounded-xl border border-navy-200 p-1 mb-6 overflow-x-auto">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-600 whitespace-nowrap transition-all duration-150 ${
                activeTab === tab.key
                  ? 'gradient-orange text-white shadow-sm'
                  : 'text-navy-600 hover:bg-navy-50'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Overview Tab ── */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
              {[
                { label: 'Total Athlètes', value: stats.athletes, icon: <Shield size={20} />, color: 'text-purple-600 bg-purple-50', sub: 'inscrits' },
                { label: 'Événements Actifs', value: stats.activeEvents, icon: <CheckCircle2 size={20} />, color: 'text-green-600 bg-green-50', sub: 'en cours / publiés' },
                { label: 'Compétitions Terminées', value: stats.completedCompetitions, icon: <Trophy size={20} />, color: 'text-amber-600 bg-amber-50', sub: `sur ${stats.competitions} total` },
                { label: 'Clubs', value: stats.clubs, icon: <Globe size={20} />, color: 'text-secondary-600 bg-secondary-50', sub: 'affiliés' },
              ].map((kpi, i) => (
                <div key={i} className="bg-white rounded-xl border border-navy-200 p-4 card-shadow-sm">
                  <div className={`w-9 h-9 rounded-lg ${kpi.color} flex items-center justify-center mb-3`}>
                    {kpi.icon}
                  </div>
                  <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
                  <p className="text-xs font-600 text-navy-700 mt-0.5">{kpi.label}</p>
                  <p className="text-xs text-navy-400 mt-0.5">{kpi.sub}</p>
                </div>
              ))}
            </div>

            {/* Secondary KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {[
                { label: 'Total Utilisateurs', value: stats.users, icon: <Users size={18} />, color: 'text-blue-600 bg-blue-50' },
                { label: 'Total Événements', value: stats.events, icon: <Calendar size={18} />, color: 'text-primary-600 bg-primary-50' },
                { label: 'Total Compétitions', value: stats.competitions, icon: <BarChart2 size={18} />, color: 'text-navy-600 bg-navy-50' },
              ].map((kpi, i) => (
                <div key={i} className="bg-white rounded-xl border border-navy-200 p-3 card-shadow-sm flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg ${kpi.color} flex items-center justify-center flex-shrink-0`}>
                    {kpi.icon}
                  </div>
                  <div>
                    <p className="text-xl font-800 text-navy-900">{kpi.value}</p>
                    <p className="text-xs text-navy-500">{kpi.label}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Belt Distribution */}
            <div className="bg-white rounded-xl border border-navy-200 p-5 card-shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-700 text-navy-800">Distribution des ceintures</h3>
                {overviewLoading && <RefreshCw size={14} className="animate-spin text-navy-400" />}
              </div>
              {beltDistribution.length === 0 ? (
                <p className="text-sm text-navy-400 text-center py-4">Aucune donnée de passage de grade disponible</p>
              ) : (
                <div className="space-y-2">
                  {(() => {
                    const total = beltDistribution.reduce((sum, b) => sum + b.count, 0);
                    return beltDistribution.map(belt => (
                      <div key={belt.belt} className="flex items-center gap-3">
                        <div
                          className="w-20 text-xs font-600 text-right flex-shrink-0 truncate"
                          style={{ color: belt.textHex }}
                        >
                          {belt.label}
                        </div>
                        <div className="flex-1 h-5 bg-navy-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: total > 0 ? `${Math.max((belt.count / total) * 100, belt.count > 0 ? 2 : 0)}%` : '0%',
                              backgroundColor: belt.hexColor,
                            }}
                          />
                        </div>
                        <span className="text-xs font-600 text-navy-600 w-8 text-right flex-shrink-0">{belt.count}</span>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </div>

            {/* Federation Rankings */}
            <div className="bg-white rounded-xl border border-navy-200 p-5 card-shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-700 text-navy-800">Classements fédéraux — Top 10</h3>
                {overviewLoading && <RefreshCw size={14} className="animate-spin text-navy-400" />}
              </div>
              {federationRankings.length === 0 ? (
                <p className="text-sm text-navy-400 text-center py-4">Aucun classement disponible pour cette saison</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-navy-100">
                        <th className="pb-2 text-left text-xs font-700 text-navy-500 uppercase tracking-wide w-8">#</th>
                        <th className="pb-2 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète</th>
                        <th className="pb-2 text-left text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Club</th>
                        <th className="pb-2 text-left text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Catégorie</th>
                        <th className="pb-2 text-center text-xs font-700 text-amber-500 uppercase tracking-wide">🥇</th>
                        <th className="pb-2 text-center text-xs font-700 text-gray-400 uppercase tracking-wide">🥈</th>
                        <th className="pb-2 text-center text-xs font-700 text-amber-700 uppercase tracking-wide">🥉</th>
                        <th className="pb-2 text-right text-xs font-700 text-navy-500 uppercase tracking-wide">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {federationRankings.map((r, idx) => (
                        <tr key={r.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="py-2 text-xs font-700 text-navy-400">{r.rankPosition > 0 ? r.rankPosition : idx + 1}</td>
                          <td className="py-2 font-600 text-navy-800 max-w-[140px] truncate">{r.athleteName}</td>
                          <td className="py-2 text-navy-500 hidden md:table-cell max-w-[120px] truncate">{r.clubName || '—'}</td>
                          <td className="py-2 text-navy-500 hidden md:table-cell">{r.category || '—'}</td>
                          <td className="py-2 text-center text-xs font-600 text-navy-700">{r.gold}</td>
                          <td className="py-2 text-center text-xs font-600 text-navy-700">{r.silver}</td>
                          <td className="py-2 text-center text-xs font-600 text-navy-700">{r.bronze}</td>
                          <td className="py-2 text-right text-xs font-700 text-primary-600">{r.totalPoints}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Quick Actions */}
            <div className="bg-white rounded-xl border border-navy-200 p-5 card-shadow-sm">
              <h3 className="text-sm font-700 text-navy-800 mb-4">Actions rapides</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Nouvel événement', icon: <Calendar size={16} />, tab: 'events' as ActiveTab },
                  { label: 'Nouvelle compétition', icon: <Trophy size={16} />, tab: 'competitions' as ActiveTab },
                  { label: 'Gérer utilisateurs', icon: <Users size={16} />, tab: 'users' as ActiveTab },
                  { label: 'Paramètres', icon: <Settings size={16} />, tab: 'settings' as ActiveTab },
                ].map((action, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveTab(action.tab)}
                    className="flex items-center gap-2 px-4 py-3 rounded-lg border border-navy-200 text-sm font-600 text-navy-700 hover:bg-primary-50 hover:border-primary-200 hover:text-primary-700 transition-all duration-150"
                  >
                    {action.icon}
                    {action.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Role Distribution */}
            <div className="bg-white rounded-xl border border-navy-200 p-5 card-shadow-sm">
              <h3 className="text-sm font-700 text-navy-800 mb-4">Répartition des rôles</h3>
              <div className="flex flex-wrap gap-2">
                {ROLES.map(r => {
                  const count = users.filter(u => u.role === r).length;
                  return (
                    <div key={r} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-600 ${ROLE_COLORS[r]}`}>
                      <span>{ROLE_LABELS[r]}</span>
                      <span className="opacity-70">({count})</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── Events Tab ── */}
        {activeTab === 'events' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  value={eventSearch}
                  onChange={e => setEventSearch(e.target.value)}
                  placeholder="Rechercher événements..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={fetchEvents} className="p-2.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 transition-colors">
                  <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </button>
                <button
                  onClick={() => openEventModal()}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                >
                  <Plus size={15} /> Nouvel événement
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-navy-200 overflow-hidden card-shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-navy-50 border-b border-navy-200">
                    <tr>
                      {['Titre', 'Type', 'Niveau', 'Statut', 'Date début', 'Ville', 'Participants', 'Actions'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-100">
                    {filteredEvents.length === 0 ? (
                      <tr><td colSpan={8} className="px-4 py-8 text-center text-navy-400 text-sm">Aucun événement trouvé</td></tr>
                    ) : filteredEvents.map(ev => (
                      <tr key={ev.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3 font-600 text-navy-800 max-w-[200px] truncate">{ev.title}</td>
                        <td className="px-4 py-3 text-navy-600">{ev.event_type}</td>
                        <td className="px-4 py-3 text-navy-600">{ev.event_level}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${STATUS_COLORS[ev.event_status] ?? 'bg-gray-100 text-gray-600'}`}>
                            {ev.event_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-navy-600">{ev.date_start ? new Date(ev.date_start).toLocaleDateString('fr-FR') : '—'}</td>
                        <td className="px-4 py-3 text-navy-600">{ev.city ?? '—'}</td>
                        <td className="px-4 py-3 text-navy-600">{ev.participants_count}/{ev.participant_limit || '∞'}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button onClick={() => openEventModal(ev)} className="p-1.5 rounded-lg text-navy-500 hover:bg-blue-50 hover:text-blue-600 transition-colors">
                              <Edit2 size={14} />
                            </button>
                            <button
                              onClick={() => setDeleteConfirm({ open: true, type: 'event', id: ev.id, name: ev.title })}
                              className="p-1.5 rounded-lg text-navy-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Competitions Tab ── */}
        {activeTab === 'competitions' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  value={compSearch}
                  onChange={e => setCompSearch(e.target.value)}
                  placeholder="Rechercher compétitions..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={fetchCompetitions} className="p-2.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 transition-colors">
                  <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </button>
                <button
                  onClick={() => openCompModal()}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                >
                  <Plus size={15} /> Nouvelle compétition
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-navy-200 overflow-hidden card-shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-navy-50 border-b border-navy-200">
                    <tr>
                      {['Nom', 'Type', 'Statut', 'Date début', 'Lieu', 'Participants', 'Actions'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-100">
                    {filteredComps.length === 0 ? (
                      <tr><td colSpan={7} className="px-4 py-8 text-center text-navy-400 text-sm">Aucune compétition trouvée</td></tr>
                    ) : filteredComps.map(comp => (
                      <tr key={comp.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3 font-600 text-navy-800 max-w-[200px] truncate">{comp.name}</td>
                        <td className="px-4 py-3 text-navy-600">{comp.competition_type ?? '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${STATUS_COLORS[comp.status ?? ''] ?? 'bg-gray-100 text-gray-600'}`}>
                            {comp.status ?? '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-navy-600">{comp.date_start ? new Date(comp.date_start).toLocaleDateString('fr-FR') : '—'}</td>
                        <td className="px-4 py-3 text-navy-600">{comp.city ?? comp.location ?? '—'}</td>
                        <td className="px-4 py-3 text-navy-600">{comp.registered_count ?? 0}/{comp.max_participants || '∞'}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button onClick={() => openCompModal(comp)} className="p-1.5 rounded-lg text-navy-500 hover:bg-blue-50 hover:text-blue-600 transition-colors">
                              <Edit2 size={14} />
                            </button>
                            <button
                              onClick={() => setDeleteConfirm({ open: true, type: 'competition', id: comp.id, name: comp.name })}
                              className="p-1.5 rounded-lg text-navy-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Users Tab ── */}
        {activeTab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div className="flex gap-2 flex-1">
                <div className="relative flex-1 max-w-sm">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={userSearch}
                    onChange={e => setUserSearch(e.target.value)}
                    placeholder="Rechercher utilisateurs..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select
                  value={userRoleFilter}
                  onChange={e => setUserRoleFilter(e.target.value)}
                  className="px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Tous les rôles</option>
                  {ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
              </div>
              <button onClick={fetchUsers} className="p-2.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 transition-colors">
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>

            <div className="bg-white rounded-xl border border-navy-200 overflow-hidden card-shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-navy-50 border-b border-navy-200">
                    <tr>
                      {['Nom', 'Email', 'Code TKD', 'Rôle', 'Statut', 'Inscrit le', 'Actions'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-100">
                    {filteredUsers.length === 0 ? (
                      <tr><td colSpan={7} className="px-4 py-8 text-center text-navy-400 text-sm">Aucun utilisateur trouvé</td></tr>
                    ) : filteredUsers.map(u => (
                      <tr key={u.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3 font-600 text-navy-800">{u.full_name ?? '—'}</td>
                        <td className="px-4 py-3 text-navy-600 max-w-[180px] truncate">{u.email}</td>
                        <td className="px-4 py-3 font-mono text-xs text-navy-500">{u.tkd_code ?? '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${ROLE_COLORS[u.role] ?? 'bg-gray-100 text-gray-600'}`}>
                            {ROLE_LABELS[u.role] ?? u.role}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${u.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                            {u.is_active ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-navy-500 text-xs">{new Date(u.created_at).toLocaleDateString('fr-FR')}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button onClick={() => openUserModal(u)} className="p-1.5 rounded-lg text-navy-500 hover:bg-blue-50 hover:text-blue-600 transition-colors">
                              <Edit2 size={14} />
                            </button>
                            <button onClick={() => toggleUserActive(u)} className={`p-1.5 rounded-lg transition-colors ${u.is_active ? 'text-navy-500 hover:bg-amber-50 hover:text-amber-600' : 'text-navy-500 hover:bg-green-50 hover:text-green-600'}`}>
                              {u.is_active ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                            <button
                              onClick={() => setDeleteConfirm({ open: true, type: 'user', id: u.id, name: u.full_name ?? u.email })}
                              className="p-1.5 rounded-lg text-navy-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Roles Tab ── */}
        {activeTab === 'roles' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-navy-500">Configurez les permissions par rôle. Les modifications sont appliquées immédiatement après sauvegarde.</p>
              <div className="flex gap-2">
                <button onClick={fetchRolePermissions} className="p-2.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 transition-colors">
                  <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </button>
                {Object.keys(permissionEdits).length > 0 && (
                  <button
                    onClick={savePermissions}
                    disabled={savingPermissions}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                  >
                    <Save size={15} />
                    {savingPermissions ? 'Sauvegarde...' : `Sauvegarder (${Object.keys(permissionEdits).length})`}
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-navy-200 overflow-hidden card-shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-navy-50 border-b border-navy-200">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide sticky left-0 bg-navy-50">Permission</th>
                      {ROLES.map(r => (
                        <th key={r} className="px-3 py-3 text-center text-xs font-700 text-navy-600 uppercase tracking-wide">
                          <span className={`px-2 py-0.5 rounded-full ${ROLE_COLORS[r]}`}>{ROLE_LABELS[r]}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-100">
                    {PERMISSION_KEYS.map(({ key, label }) => (
                      <tr key={key} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3 font-500 text-navy-700 sticky left-0 bg-white">{label}</td>
                        {ROLES.map(r => {
                          const rp = rolePermissions.find(p => p.role === r);
                          const edited = permissionEdits[r];
                          const val = edited && key in edited ? edited[key] : rp?.[key];
                          const isChanged = edited && key in edited;
                          return (
                            <td key={r} className="px-3 py-3 text-center">
                              <button
                                onClick={() => togglePermission(r, key)}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center mx-auto transition-all ${
                                  val
                                    ? `bg-green-100 text-green-600 hover:bg-green-200 ${isChanged ? 'ring-2 ring-amber-400' : ''}`
                                    : `bg-navy-100 text-navy-400 hover:bg-navy-200 ${isChanged ? 'ring-2 ring-amber-400' : ''}`
                                }`}
                              >
                                {val ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Settings Tab ── */}
        {activeTab === 'settings' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div className="flex gap-2">
                <select
                  value={settingCategory}
                  onChange={e => setSettingCategory(e.target.value)}
                  className="px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Toutes les catégories</option>
                  {SETTING_CATEGORIES.map(c => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
                </select>
              </div>
              <div className="flex gap-2">
                <button onClick={fetchSettings} className="p-2.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 transition-colors">
                  <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </button>
                <button
                  onClick={saveSettings}
                  disabled={savingSettings}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                >
                  <Save size={15} />
                  {savingSettings ? 'Sauvegarde...' : 'Sauvegarder'}
                </button>
              </div>
            </div>

            <div className="grid gap-4">
              {SETTING_CATEGORIES.filter(cat => !settingCategory || cat === settingCategory).map(cat => {
                const catSettings = filteredSettings.filter(s => s.category === cat);
                if (catSettings.length === 0) return null;
                return (
                  <div key={cat} className="bg-white rounded-xl border border-navy-200 p-5 card-shadow-sm">
                    <h3 className="text-sm font-700 text-navy-800 mb-4 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full gradient-orange inline-block" />
                      {CATEGORY_LABELS[cat]}
                    </h3>
                    <div className="grid gap-3">
                      {catSettings.map(setting => (
                        <div key={setting.id} className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-600 text-navy-800">{setting.label ?? setting.setting_key}</p>
                            {setting.description && <p className="text-xs text-navy-400 mt-0.5">{setting.description}</p>}
                          </div>
                          <div className="sm:w-64">
                            {setting.setting_type === 'boolean' ? (
                              <button
                                onClick={() => setEditingSettings(prev => ({
                                  ...prev,
                                  [setting.setting_key]: prev[setting.setting_key] === 'true' ? 'false' : 'true',
                                }))}
                                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-600 transition-all ${
                                  editingSettings[setting.setting_key] === 'true' ?'bg-green-100 text-green-700' :'bg-navy-100 text-navy-500'
                                }`}
                              >
                                {editingSettings[setting.setting_key] === 'true'
                                  ? <><ToggleRight size={16} /> Activé</>
                                  : <><ToggleLeft size={16} /> Désactivé</>
                                }
                              </button>
                            ) : (
                              <input
                                type={setting.setting_type === 'number' ? 'number' : 'text'}
                                value={editingSettings[setting.setting_key] ?? ''}
                                onChange={e => setEditingSettings(prev => ({ ...prev, [setting.setting_key]: e.target.value }))}
                                className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                              />
                            )}
                          </div>
                          <div className="sm:w-16 text-right">
                            {setting.is_public ? (
                              <span className="text-xs text-green-600 font-600">Public</span>
                            ) : (
                              <span className="text-xs text-navy-400">Privé</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Event Modal ── */}
      {eventModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-navy-200 w-full max-w-lg card-shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-900">
                {eventModal.editing ? 'Modifier l\'événement' : 'Nouvel événement'}
              </h3>
              <button onClick={() => setEventModal({ open: false, editing: null })} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Titre *</label>
                <input value={eventForm.title} onChange={e => setEventForm(p => ({ ...p, title: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Titre de l'événement" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Type</label>
                  <select value={eventForm.event_type} onChange={e => setEventForm(p => ({ ...p, event_type: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
                    {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Niveau</label>
                  <select value={eventForm.event_level} onChange={e => setEventForm(p => ({ ...p, event_level: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
                    {EVENT_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Statut</label>
                  <select value={eventForm.event_status} onChange={e => setEventForm(p => ({ ...p, event_status: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
                    {EVENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Limite participants</label>
                  <input type="number" value={eventForm.participant_limit} onChange={e => setEventForm(p => ({ ...p, participant_limit: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Date début *</label>
                  <input type="date" value={eventForm.date_start} onChange={e => setEventForm(p => ({ ...p, date_start: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Date fin</label>
                  <input type="date" value={eventForm.date_end} onChange={e => setEventForm(p => ({ ...p, date_end: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Lieu</label>
                  <input value={eventForm.venue} onChange={e => setEventForm(p => ({ ...p, venue: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Salle / stade" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Ville</label>
                  <input value={eventForm.city} onChange={e => setEventForm(p => ({ ...p, city: e.target.value }))}
                    list="ci-municipalities"
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Commune" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Organisateur</label>
                <input value={eventForm.organizer} onChange={e => setEventForm(p => ({ ...p, organizer: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Fédération, Ligue..." />
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-navy-100">
              <button onClick={() => setEventModal({ open: false, editing: null })} className="flex-1 px-4 py-2.5 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button onClick={saveEvent} disabled={loading} className="flex-1 px-4 py-2.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
                {loading ? 'Sauvegarde...' : eventModal.editing ? 'Mettre à jour' : 'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Competition Modal ── */}
      {compModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-navy-200 w-full max-w-lg card-shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-900">
                {compModal.editing ? 'Modifier la compétition' : 'Nouvelle compétition'}
              </h3>
              <button onClick={() => setCompModal({ open: false, editing: null })} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom *</label>
                <input value={compForm.name} onChange={e => setCompForm(p => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Nom de la compétition" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Type</label>
                  <select value={compForm.competition_type} onChange={e => setCompForm(p => ({ ...p, competition_type: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
                    {COMP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Statut</label>
                  <select value={compForm.status} onChange={e => setCompForm(p => ({ ...p, status: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
                    {COMP_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Date début</label>
                  <input type="date" value={compForm.date_start} onChange={e => setCompForm(p => ({ ...p, date_start: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Date fin</label>
                  <input type="date" value={compForm.date_end} onChange={e => setCompForm(p => ({ ...p, date_end: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Lieu</label>
                  <input value={compForm.location} onChange={e => setCompForm(p => ({ ...p, location: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Salle / complexe" />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-700 mb-1.5">Ville</label>
                  <input value={compForm.city} onChange={e => setCompForm(p => ({ ...p, city: e.target.value }))}
                    list="ci-municipalities"
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" placeholder="Commune" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Max participants</label>
                <input type="number" value={compForm.max_participants} onChange={e => setCompForm(p => ({ ...p, max_participants: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-navy-100">
              <button onClick={() => setCompModal({ open: false, editing: null })} className="flex-1 px-4 py-2.5 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button onClick={saveCompetition} disabled={loading} className="flex-1 px-4 py-2.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
                {loading ? 'Sauvegarde...' : compModal.editing ? 'Mettre à jour' : 'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── User Edit Modal ── */}
      {userModal.open && userModal.editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-navy-200 w-full max-w-md card-shadow-lg">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-900">Modifier l'utilisateur</h3>
              <button onClick={() => setUserModal({ open: false, editing: null })} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom complet</label>
                <input value={userForm.full_name} onChange={e => setUserForm(p => ({ ...p, full_name: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Email</label>
                <input value={userForm.email} disabled
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm bg-navy-50 text-navy-400 cursor-not-allowed" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Rôle</label>
                <select value={userForm.role} onChange={e => setUserForm(p => ({ ...p, role: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
                  {ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-3">
                <label className="text-xs font-600 text-navy-700">Statut actif</label>
                <button
                  onClick={() => setUserForm(p => ({ ...p, is_active: !p.is_active }))}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-600 transition-all ${userForm.is_active ? 'bg-green-100 text-green-700' : 'bg-navy-100 text-navy-500'}`}
                >
                  {userForm.is_active ? <><ToggleRight size={16} /> Actif</> : <><ToggleLeft size={16} /> Inactif</>}
                </button>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-navy-100">
              <button onClick={() => setUserModal({ open: false, editing: null })} className="flex-1 px-4 py-2.5 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button onClick={saveUser} disabled={loading} className="flex-1 px-4 py-2.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
                {loading ? 'Sauvegarde...' : 'Mettre à jour'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete Confirm Modal ── */}
      {deleteConfirm.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-navy-200 w-full max-w-sm card-shadow-lg p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <AlertCircle size={20} className="text-red-500" />
              </div>
              <div>
                <h3 className="text-base font-700 text-navy-900">Confirmer la suppression</h3>
                <p className="text-sm text-navy-500 mt-0.5">Cette action est irréversible.</p>
              </div>
            </div>
            <p className="text-sm text-navy-700 mb-5">
              Supprimer <span className="font-600">"{deleteConfirm.name}"</span> ?
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirm({ open: false, type: '', id: '', name: '' })}
                className="flex-1 px-4 py-2.5 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button
                onClick={() => {
                  if (deleteConfirm.type === 'event') deleteEvent(deleteConfirm.id);
                  else if (deleteConfirm.type === 'competition') deleteCompetition(deleteConfirm.id);
                  else if (deleteConfirm.type === 'user') deleteUser(deleteConfirm.id);
                }}
                className="flex-1 px-4 py-2.5 rounded-lg bg-red-500 text-white text-sm font-600 hover:bg-red-600 transition-colors"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
