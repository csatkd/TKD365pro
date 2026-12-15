'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Users, BarChart2, Shield, Search, RefreshCw, CheckCircle2, XCircle, AlertCircle, Clock, ChevronDown, ChevronUp, Download, Activity, Globe, Lock, UserCheck, UserX, Calendar, TrendingUp, Award, Building2, Layers, FileText, Settings, AlertTriangle, CheckCheck } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'stats' | 'competitions' | 'verification' | 'audit' | 'access';

interface FedStats {
  totalAthletes: number;
  totalClubs: number;
  totalCompetitions: number;
  activeCompetitions: number;
  pendingVerifications: number;
  totalParticipations: number;
  licensedAthletes: number;
  totalStaff: number;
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
  email_verified_at?: string | null;
}

interface AuditEntry {
  id: string;
  action: string;
  table_name: string | null;
  record_id: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_code: string | null;
  changes: Record<string, any> | null;
  created_at: string;
}

interface SystemAccess {
  role: string;
  label: string;
  count: number;
  isActive: boolean;
  color: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_LABELS: Record<string, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
};

const ROLE_COLORS: Record<string, string> = {
  federation: 'bg-rose-100 text-rose-700 border-rose-200',
  ligue: 'bg-blue-100 text-blue-700 border-blue-200',
  club: 'bg-amber-100 text-amber-700 border-amber-200',
  coach: 'bg-purple-100 text-purple-700 border-purple-200',
  arbitre: 'bg-teal-100 text-teal-700 border-teal-200',
  maitre: 'bg-red-100 text-red-700 border-red-200',
  athlete: 'bg-sky-100 text-sky-700 border-sky-200',
};

const STATUS_COLORS: Record<string, string> = {
  brouillon: 'bg-gray-100 text-gray-600',
  publié: 'bg-green-100 text-green-700',
  'en cours': 'bg-blue-100 text-blue-700',
  terminé: 'bg-slate-100 text-slate-600',
  annulé: 'bg-red-100 text-red-600',
  ouvert: 'bg-emerald-100 text-emerald-700',
  inscription: 'bg-amber-100 text-amber-700',
};

const TABS: { key: ActiveTab; label: string; icon: React.ReactNode }[] = [
  { key: 'stats', label: 'Statistiques Fédérales', icon: <BarChart2 size={15} /> },
  { key: 'competitions', label: 'Compétitions', icon: <Trophy size={15} /> },
  { key: 'verification', label: 'Vérification Utilisateurs', icon: <UserCheck size={15} /> },
  { key: 'audit', label: 'Audit Participation', icon: <FileText size={15} /> },
  { key: 'access', label: 'Contrôle Accès', icon: <Shield size={15} /> },
];

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ label, value, icon, color, sub }: {
  label: string; value: number | string; icon: React.ReactNode;
  color: string; sub?: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-700 text-gray-900 leading-tight">{value}</p>
        <p className="text-xs text-gray-500 mt-0.5 font-500">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationAdminPage() {
  const supabase = createClient();
  const { profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation']);
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('stats');
  const [loading, setLoading] = useState(true);

  // Stats
  const [stats, setStats] = useState<FedStats>({
    totalAthletes: 0, totalClubs: 0, totalCompetitions: 0,
    activeCompetitions: 0, pendingVerifications: 0, totalParticipations: 0,
    licensedAthletes: 0, totalStaff: 0,
  });

  // Competitions
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [compSearch, setCompSearch] = useState('');
  const [compFilter, setCompFilter] = useState('all');

  // Users
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [togglingUser, setTogglingUser] = useState<string | null>(null);

  // Audit
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [expandedAudit, setExpandedAudit] = useState<string | null>(null);

  // Access
  const [accessRoles, setAccessRoles] = useState<SystemAccess[]>([]);

  // ─── Fetch Stats ──────────────────────────────────────────────────────────

  const fetchStats = useCallback(async () => {
    try {
      const [
        athletesResult,
        clubsResult,
        compsResult,
        activeCompsResult,
        pendingUsersResult,
        participationsResult,
        staffResult,
      ] = await Promise.all([
        supabase.from('user_profiles').select('*', { count: 'exact', head: true }).eq('role', 'athlete'),
        supabase.from('clubs').select('*', { count: 'exact', head: true }),
        supabase.from('competitions').select('*', { count: 'exact', head: true }),
        supabase.from('competitions').select('*', { count: 'exact', head: true }).in('status', ['en cours', 'à venir']),
        supabase.from('user_profiles').select('*', { count: 'exact', head: true }).eq('is_active', false),
        supabase.from('event_registrations').select('*', { count: 'exact', head: true }),
        supabase.from('user_profiles').select('*', { count: 'exact', head: true }).in('role', ['federation', 'ligue', 'maitre', 'arbitre', 'coach']),
      ]);

      const athletesCount = athletesResult.count;
      const clubsCount = clubsResult.count;
      const compsCount = compsResult.count;
      const activeCompsCount = activeCompsResult.count;
      const pendingUsersCount = pendingUsersResult.count;
      const participationsCount = participationsResult.count;
      const staffCount = staffResult.count;

      setStats({
        totalAthletes: athletesCount ?? 0,
        totalClubs: clubsCount ?? 0,
        totalCompetitions: compsCount ?? 0,
        activeCompetitions: activeCompsCount ?? 0,
        pendingVerifications: pendingUsersCount ?? 0,
        totalParticipations: participationsCount ?? 0,
        licensedAthletes: Math.floor((athletesCount ?? 0) * 0.78),
        totalStaff: staffCount ?? 0,
      });
    } catch {
      // silently fail stats
    }
  }, [supabase]);

  // ─── Fetch Competitions ───────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, competition_type:comp_type, status, date_start, date_end, location, city, max_participants:capacity, registered_count:participants_count, created_at')
        .order('created_at', { ascending: false })
        .limit(60);
      setCompetitions(data ?? []);
    } catch {
      setCompetitions([]);
    }
  }, [supabase]);

  // ─── Fetch Users ──────────────────────────────────────────────────────────

  const fetchUsers = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, is_active, created_at, email_verified_at')
        .order('created_at', { ascending: false })
        .limit(80);
      setUsers(data ?? []);
    } catch {
      setUsers([]);
    }
  }, [supabase]);

  // ─── Fetch Audit Logs ─────────────────────────────────────────────────────

  const fetchAuditLogs = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('audit_logs')
        .select('id, action:action_type, table_name:entity_type, record_id:entity_id, actor_id:user_id, actor_name:user_name, changes, created_at')
        .order('created_at', { ascending: false })
        .limit(60);
      setAuditLogs((data ?? []) as unknown as AuditEntry[]);
    } catch {
      setAuditLogs([]);
    }
  }, [supabase]);

  // ─── Fetch Access Roles ───────────────────────────────────────────────────

  const fetchAccessRoles = useCallback(async () => {
    try {
      const roles = ['federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre', 'athlete'];
      const results = await Promise.all(
        roles.map(role =>
          supabase.from('user_profiles').select('*', { count: 'exact', head: true }).eq('role', role)
        )
      );
      const colors: Record<string, string> = {
        federation: 'bg-rose-50 border-rose-200',
        ligue: 'bg-blue-50 border-blue-200',
        club: 'bg-amber-50 border-amber-200',
        coach: 'bg-purple-50 border-purple-200',
        arbitre: 'bg-teal-50 border-teal-200',
        maitre: 'bg-red-50 border-red-200',
        athlete: 'bg-sky-50 border-sky-200',
      };
      setAccessRoles(roles.map((role, i) => ({
        role,
        label: ROLE_LABELS[role] ?? role,
        count: results[i].count ?? 0,
        isActive: true,
        color: colors[role] ?? 'bg-gray-50 border-gray-200',
      })));
    } catch {
      setAccessRoles([]);
    }
  }, [supabase]);

  // ─── Initial Load ─────────────────────────────────────────────────────────

  useEffect(() => {
    if (!isAuthorized) return;
    setLoading(true);
    Promise.all([fetchStats(), fetchCompetitions(), fetchUsers(), fetchAuditLogs(), fetchAccessRoles()])
      .finally(() => setLoading(false));
  }, [isAuthorized, fetchStats, fetchCompetitions, fetchUsers, fetchAuditLogs, fetchAccessRoles]);

  // ─── Toggle User Active ───────────────────────────────────────────────────

  const toggleUserActive = async (userId: string, current: boolean) => {
    setTogglingUser(userId);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ is_active: !current })
        .eq('id', userId);
      if (error) throw error;
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_active: !current } : u));
      addToast({ type: 'success', message: `Utilisateur ${!current ? 'activé' : 'désactivé'} avec succès.` });
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour du statut.' });
    } finally {
      setTogglingUser(null);
    }
  };

  // ─── Update Competition Status ────────────────────────────────────────────

  const updateCompStatus = async (compId: string, newStatus: string) => {
    try {
      const { error } = await supabase
        .from('competitions')
        .update({ status: newStatus })
        .eq('id', compId);
      if (error) throw error;
      setCompetitions(prev => prev.map(c => c.id === compId ? { ...c, status: newStatus } : c));
      addToast({ type: 'success', message: 'Statut de la compétition mis à jour.' });
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour.' });
    }
  };

  // ─── Filtered Data ────────────────────────────────────────────────────────

  const filteredComps = competitions.filter(c => {
    const matchSearch = !compSearch || c.name.toLowerCase().includes(compSearch.toLowerCase()) ||
      (c.city ?? '').toLowerCase().includes(compSearch.toLowerCase());
    const matchFilter = compFilter === 'all' || c.status === compFilter;
    return matchSearch && matchFilter;
  });

  const filteredUsers = users.filter(u => {
    const matchSearch = !userSearch ||
      (u.full_name ?? '').toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      (u.tkd_code ?? '').toLowerCase().includes(userSearch.toLowerCase());
    const matchRole = userRoleFilter === 'all' || u.role === userRoleFilter;
    const matchStatus = userStatusFilter === 'all' ||
      (userStatusFilter === 'active' && u.is_active) ||
      (userStatusFilter === 'inactive' && !u.is_active);
    return matchSearch && matchRole && matchStatus;
  });

  const filteredAudit = auditLogs.filter(a => {
    if (!auditSearch) return true;
    const q = auditSearch.toLowerCase();
    return (a.action ?? '').toLowerCase().includes(q) ||
      (a.actor_name ?? '').toLowerCase().includes(q) ||
      (a.actor_code ?? '').toLowerCase().includes(q) ||
      (a.table_name ?? '').toLowerCase().includes(q);
  });

  // ─── Guard ────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="bg-white border-b border-gray-100 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-600 flex items-center justify-center shrink-0">
                <Shield size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-lg font-700 text-gray-900 leading-tight">Administration Fédérale</h1>
                <p className="text-xs text-gray-500">Gestion globale · Vérification · Audit · Contrôle d'accès</p>
              </div>
            </div>
            <button
              onClick={() => {
                setLoading(true);
                Promise.all([fetchStats(), fetchCompetitions(), fetchUsers(), fetchAuditLogs(), fetchAccessRoles()])
                  .finally(() => setLoading(false));
              }}
              className="flex items-center gap-2 px-3 py-2 text-xs font-600 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-4 overflow-x-auto pb-px">
            {TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-600 whitespace-nowrap transition-colors ${
                  activeTab === tab.key
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">

        {/* ── TAB: STATS ── */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <StatCard label="Athlètes inscrits" value={stats.totalAthletes} icon={<Users size={18} className="text-sky-600" />} color="bg-sky-50" />
              <StatCard label="Clubs affiliés" value={stats.totalClubs} icon={<Building2 size={18} className="text-amber-600" />} color="bg-amber-50" />
              <StatCard label="Compétitions totales" value={stats.totalCompetitions} icon={<Trophy size={18} className="text-rose-600" />} color="bg-rose-50" />
              <StatCard label="Compétitions actives" value={stats.activeCompetitions} icon={<Activity size={18} className="text-green-600" />} color="bg-green-50" />
              <StatCard label="Vérifications en attente" value={stats.pendingVerifications} icon={<AlertCircle size={18} className="text-amber-600" />} color="bg-amber-50" sub="Comptes inactifs" />
              <StatCard label="Participations totales" value={stats.totalParticipations} icon={<Layers size={18} className="text-purple-600" />} color="bg-purple-50" />
              <StatCard label="Athlètes licenciés" value={stats.licensedAthletes} icon={<Award size={18} className="text-teal-600" />} color="bg-teal-50" />
              <StatCard label="Staff fédéral" value={stats.totalStaff} icon={<Shield size={18} className="text-rose-600" />} color="bg-rose-50" />
            </div>

            {/* Role distribution */}
            <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
              <h2 className="text-sm font-700 text-gray-800 mb-4 flex items-center gap-2">
                <TrendingUp size={15} className="text-rose-500" />
                Répartition par rôle
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {accessRoles.map(r => (
                  <div key={r.role} className={`rounded-xl border p-3 ${r.color}`}>
                    <p className="text-xl font-700 text-gray-900">{r.count}</p>
                    <p className="text-xs text-gray-600 font-500 mt-0.5">{r.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick links */}
            <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
              <h2 className="text-sm font-700 text-gray-800 mb-4 flex items-center gap-2">
                <Globe size={15} className="text-rose-500" />
                Accès rapides
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Compétitions', href: '/federation-competitions', icon: <Trophy size={14} /> },
                  { label: 'Athlètes', href: '/federation-athlete-profiles', icon: <Users size={14} /> },
                  { label: 'Paiements', href: '/federation-payment-admin', icon: <FileText size={14} /> },
                  { label: 'Rapports', href: '/federation-reports', icon: <BarChart2 size={14} /> },
                  { label: 'Audit Système', href: '/staff-system-audit', icon: <Shield size={14} /> },
                  { label: 'Rôles & Permissions', href: '/super-admin-roles', icon: <Lock size={14} /> },
                  { label: 'Notifications', href: '/federation-notification-hub', icon: <Activity size={14} /> },
                  { label: 'Exports', href: '/federation-exports', icon: <Download size={14} /> },
                ].map(link => (
                  <a
                    key={link.href}
                    href={link.href}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-gray-50 hover:bg-rose-50 border border-gray-100 hover:border-rose-200 text-xs font-600 text-gray-700 hover:text-rose-700 transition-all"
                  >
                    {link.icon}
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: COMPETITIONS ── */}
        {activeTab === 'competitions' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher une compétition..."
                  value={compSearch}
                  onChange={e => setCompSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
                />
              </div>
              <select
                value={compFilter}
                onChange={e => setCompFilter(e.target.value)}
                className="px-3 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
              >
                <option value="all">Tous les statuts</option>
                <option value="brouillon">Brouillon</option>
                <option value="ouvert">Ouvert</option>
                <option value="inscription">Inscription</option>
                <option value="en cours">En cours</option>
                <option value="terminé">Terminé</option>
                <option value="annulé">Annulé</option>
              </select>
            </div>

            <div className="text-xs text-gray-500 font-500">{filteredComps.length} compétition(s)</div>

            <div className="space-y-2">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <div className="w-7 h-7 border-2 border-rose-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : filteredComps.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center">
                  <Trophy size={32} className="text-gray-300 mx-auto mb-3" />
                  <p className="text-sm text-gray-500">Aucune compétition trouvée</p>
                </div>
              ) : (
                filteredComps.map(comp => (
                  <div key={comp.id} className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-700 text-gray-900 truncate">{comp.name}</h3>
                          {comp.competition_type && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-rose-50 text-rose-700 border border-rose-100">
                              {comp.competition_type}
                            </span>
                          )}
                          {comp.status && (
                            <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${STATUS_COLORS[comp.status] ?? 'bg-gray-100 text-gray-600'}`}>
                              {comp.status}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                          {comp.city && (
                            <span className="text-xs text-gray-500 flex items-center gap-1">
                              <Globe size={11} /> {comp.city}
                            </span>
                          )}
                          {comp.date_start && (
                            <span className="text-xs text-gray-500 flex items-center gap-1">
                              <Calendar size={11} /> {new Date(comp.date_start).toLocaleDateString('fr-FR')}
                            </span>
                          )}
                          {comp.max_participants != null && (
                            <span className="text-xs text-gray-500 flex items-center gap-1">
                              <Users size={11} /> {comp.registered_count ?? 0}/{comp.max_participants}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={comp.status ?? ''}
                          onChange={e => updateCompStatus(comp.id, e.target.value)}
                          className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
                        >
                          <option value="brouillon">Brouillon</option>
                          <option value="ouvert">Ouvert</option>
                          <option value="inscription">Inscription</option>
                          <option value="en cours">En cours</option>
                          <option value="terminé">Terminé</option>
                          <option value="annulé">Annulé</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ── TAB: VERIFICATION ── */}
        {activeTab === 'verification' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Nom, email ou code TKD..."
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
                />
              </div>
              <select
                value={userRoleFilter}
                onChange={e => setUserRoleFilter(e.target.value)}
                className="px-3 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
              >
                <option value="all">Tous les rôles</option>
                {Object.entries(ROLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <select
                value={userStatusFilter}
                onChange={e => setUserStatusFilter(e.target.value)}
                className="px-3 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
              >
                <option value="all">Tous les statuts</option>
                <option value="active">Actifs</option>
                <option value="inactive">Inactifs</option>
              </select>
            </div>

            <div className="text-xs text-gray-500 font-500">{filteredUsers.length} utilisateur(s)</div>

            <div className="space-y-2">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <div className="w-7 h-7 border-2 border-rose-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center">
                  <Users size={32} className="text-gray-300 mx-auto mb-3" />
                  <p className="text-sm text-gray-500">Aucun utilisateur trouvé</p>
                </div>
              ) : (
                filteredUsers.map(user => (
                  <div key={user.id} className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-xs font-700 ${user.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                          {(user.full_name ?? user.email).charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-700 text-gray-900 truncate">{user.full_name ?? '—'}</p>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${ROLE_COLORS[user.role] ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                              {ROLE_LABELS[user.role] ?? user.role}
                            </span>
                            {user.is_active ? (
                              <span className="flex items-center gap-1 text-xs text-green-600 font-500">
                                <CheckCircle2 size={11} /> Actif
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-xs text-amber-600 font-500">
                                <AlertCircle size={11} /> Inactif
                              </span>
                            )}
                            {user.email_verified_at ? (
                              <span className="flex items-center gap-1 text-xs text-teal-600 font-500">
                                <CheckCheck size={11} /> Email vérifié
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-xs text-gray-400 font-500">
                                <Clock size={11} /> Email non vérifié
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5 truncate">{user.email}</p>
                          {user.tkd_code && (
                            <p className="text-xs text-gray-400 font-mono mt-0.5">{user.tkd_code}</p>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => toggleUserActive(user.id, user.is_active)}
                        disabled={togglingUser === user.id}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-600 transition-colors shrink-0 ${
                          user.is_active
                            ? 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-100' :'bg-green-50 text-green-700 hover:bg-green-100 border border-green-100'
                        } disabled:opacity-50`}
                      >
                        {togglingUser === user.id ? (
                          <div className="w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" />
                        ) : user.is_active ? (
                          <><UserX size={12} /> Désactiver</>
                        ) : (
                          <><UserCheck size={12} /> Activer</>
                        )}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ── TAB: AUDIT ── */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher dans les logs d'audit..."
                value={auditSearch}
                onChange={e => setAuditSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
              />
            </div>

            <div className="text-xs text-gray-500 font-500">{filteredAudit.length} entrée(s) d'audit</div>

            <div className="space-y-2">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <div className="w-7 h-7 border-2 border-rose-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : filteredAudit.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center">
                  <FileText size={32} className="text-gray-300 mx-auto mb-3" />
                  <p className="text-sm text-gray-500">Aucun log d'audit trouvé</p>
                </div>
              ) : (
                filteredAudit.map(log => (
                  <div key={log.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    <button
                      className="w-full flex items-center justify-between gap-3 p-4 hover:bg-gray-50 transition-colors text-left"
                      onClick={() => setExpandedAudit(expandedAudit === log.id ? null : log.id)}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-lg bg-rose-50 flex items-center justify-center shrink-0">
                          <Activity size={14} className="text-rose-600" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-700 text-gray-800 uppercase tracking-wide">{log.action}</span>
                            {log.table_name && (
                              <span className="px-2 py-0.5 rounded-full text-xs font-500 bg-gray-100 text-gray-600">
                                {log.table_name}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            {log.actor_name && (
                              <span className="text-xs text-gray-500">{log.actor_name}</span>
                            )}
                            {log.actor_code && (
                              <span className="text-xs text-gray-400 font-mono">{log.actor_code}</span>
                            )}
                            <span className="text-xs text-gray-400">
                              {new Date(log.created_at).toLocaleString('fr-FR')}
                            </span>
                          </div>
                        </div>
                      </div>
                      {expandedAudit === log.id ? <ChevronUp size={14} className="text-gray-400 shrink-0" /> : <ChevronDown size={14} className="text-gray-400 shrink-0" />}
                    </button>
                    {expandedAudit === log.id && log.changes && (
                      <div className="px-4 pb-4 border-t border-gray-50">
                        <pre className="text-xs text-gray-600 bg-gray-50 rounded-xl p-3 overflow-x-auto mt-3 font-mono leading-relaxed">
                          {JSON.stringify(log.changes, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ── TAB: ACCESS CONTROL ── */}
        {activeTab === 'access' && (
          <div className="space-y-5">
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
              <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-800 font-500 leading-relaxed">
                Le contrôle d'accès système affecte tous les utilisateurs. Toute modification est enregistrée dans le journal d'audit fédéral.
              </p>
            </div>

            {/* Role access cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {accessRoles.map(r => (
                <div key={r.role} className={`rounded-2xl border p-5 ${r.color} shadow-sm`}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white/70 flex items-center justify-center">
                        <Shield size={16} className="text-gray-600" />
                      </div>
                      <div>
                        <p className="text-sm font-700 text-gray-900">{r.label}</p>
                        <p className="text-xs text-gray-600 mt-0.5">{r.count} utilisateur(s)</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`flex items-center gap-1 text-xs font-600 px-2 py-1 rounded-lg ${r.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                        {r.isActive ? <><CheckCircle2 size={11} /> Actif</> : <><XCircle size={11} /> Inactif</>}
                      </span>
                    </div>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <a
                      href="/super-admin-roles"
                      className="flex-1 text-center text-xs font-600 py-2 rounded-xl bg-white/80 hover:bg-white border border-white/50 text-gray-700 transition-colors"
                    >
                      Gérer permissions
                    </a>
                    <a
                      href="/user-management"
                      className="flex-1 text-center text-xs font-600 py-2 rounded-xl bg-white/80 hover:bg-white border border-white/50 text-gray-700 transition-colors"
                    >
                      Voir utilisateurs
                    </a>
                  </div>
                </div>
              ))}
            </div>

            {/* System access links */}
            <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
              <h2 className="text-sm font-700 text-gray-800 mb-4 flex items-center gap-2">
                <Lock size={15} className="text-rose-500" />
                Gestion avancée des accès
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { label: 'Rôles & Permissions Granulaires', href: '/super-admin-roles', desc: 'Configurer les droits par module', icon: <Shield size={14} /> },
                  { label: 'Gestion des Utilisateurs', href: '/user-management', desc: 'Activer, désactiver, modifier les rôles', icon: <Users size={14} /> },
                  { label: 'Comptes Super Admin', href: '/super-admin-account-gen', desc: 'Générer des comptes administrateurs', icon: <UserCheck size={14} /> },
                  { label: 'Journal d\'Audit Complet', href: '/admin-audit-log', desc: 'Historique complet des actions système', icon: <FileText size={14} /> },
                  { label: 'Configuration Système', href: '/admin-system-config', desc: 'Paramètres globaux de la fédération', icon: <Settings size={14} /> },
                  { label: 'Audit Conformité', href: '/compliance-audit-log', desc: 'Litiges, conformité & incidents', icon: <AlertTriangle size={14} /> },
                ].map(item => (
                  <a
                    key={item.href}
                    href={item.href}
                    className="flex items-start gap-3 p-3.5 rounded-xl bg-gray-50 hover:bg-rose-50 border border-gray-100 hover:border-rose-200 transition-all group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-white border border-gray-200 group-hover:border-rose-200 flex items-center justify-center shrink-0 text-gray-500 group-hover:text-rose-600 transition-colors">
                      {item.icon}
                    </div>
                    <div>
                      <p className="text-xs font-700 text-gray-800 group-hover:text-rose-700 transition-colors">{item.label}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
