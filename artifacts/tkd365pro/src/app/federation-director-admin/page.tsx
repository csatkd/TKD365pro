'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Shield, Users, Calendar, Search, RefreshCw, CheckCircle2, XCircle, Clock, ChevronDown, ChevronUp, Lock, Unlock, Eye, UserCog, History, Activity, Edit2, Save, X, FileText } from 'lucide-react';
import type { FederationRole } from '@/contexts/AuthContext';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'roles' | 'events' | 'permissions';

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  tkd_code: string | null;
  role: FederationRole;
  ligue_id: string | null;
  club_id: string | null;
  is_active: boolean;
  is_super_admin: boolean;
  created_at: string;
}

interface TkdEvent {
  id: string;
  title: string;
  event_type: string | null;
  status: string | null;
  start_date: string | null;
  end_date: string | null;
  location: string | null;
  description: string | null;
  created_by: string | null;
  created_at: string;
}

interface AuditEntry {
  id: string;
  action: string;
  table_name: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_code: string | null;
  record_id: string | null;
  changes: Record<string, any> | null;
  created_at: string;
}

interface RolePermission {
  id: string;
  role: FederationRole;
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
  updated_at: string;
}

type PermissionKey = keyof Omit<RolePermission, 'id' | 'role' | 'updated_at'>;

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_OPTIONS: { value: FederationRole; label: string; color: string; bg: string }[] = [
  { value: 'federation', label: 'Fédération', color: 'text-rose-700', bg: 'bg-rose-100 border-rose-200' },
  { value: 'ligue', label: 'Ligue', color: 'text-blue-700', bg: 'bg-blue-100 border-blue-200' },
  { value: 'club', label: 'Club', color: 'text-amber-700', bg: 'bg-amber-100 border-amber-200' },
  { value: 'coach', label: 'Coach', color: 'text-purple-700', bg: 'bg-purple-100 border-purple-200' },
  { value: 'arbitre', label: 'Arbitre', color: 'text-teal-700', bg: 'bg-teal-100 border-teal-200' },
  { value: 'maitre', label: 'Maître', color: 'text-red-700', bg: 'bg-red-100 border-red-200' },
  { value: 'athlete', label: 'Athlète', color: 'text-indigo-700', bg: 'bg-indigo-100 border-indigo-200' },
];

const PERMISSION_LABELS: { key: PermissionKey; label: string; category: string }[] = [
  { key: 'can_manage_users', label: 'Gérer les utilisateurs', category: 'Administration' },
  { key: 'can_manage_clubs', label: 'Gérer les clubs & ligues', category: 'Administration' },
  { key: 'can_send_notifications', label: 'Envoyer des notifications', category: 'Administration' },
  { key: 'can_manage_events', label: 'Gérer les événements', category: 'Compétitions' },
  { key: 'can_manage_competitions', label: 'Gérer les compétitions', category: 'Compétitions' },
  { key: 'can_manage_designations', label: 'Gérer les désignations', category: 'Compétitions' },
  { key: 'can_manage_athletes', label: 'Gérer les athlètes', category: 'Athlètes & Grades' },
  { key: 'can_manage_grades', label: 'Gérer les grades', category: 'Athlètes & Grades' },
  { key: 'can_manage_formations', label: 'Gérer les formations', category: 'Athlètes & Grades' },
  { key: 'can_manage_documents', label: 'Gérer les documents', category: 'Données' },
  { key: 'can_view_reports', label: 'Voir les rapports', category: 'Données' },
  { key: 'can_export_data', label: 'Exporter les données', category: 'Données' },
];

const EVENT_STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  draft: { label: 'Brouillon', color: 'bg-gray-100 text-gray-600 border-gray-200', icon: <FileText size={11} /> },
  pending: { label: 'En attente', color: 'bg-amber-100 text-amber-700 border-amber-200', icon: <Clock size={11} /> },
  approved: { label: 'Approuvé', color: 'bg-green-100 text-green-700 border-green-200', icon: <CheckCircle2 size={11} /> },
  rejected: { label: 'Rejeté', color: 'bg-red-100 text-red-600 border-red-200', icon: <XCircle size={11} /> },
  published: { label: 'Publié', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: <Eye size={11} /> },
  cancelled: { label: 'Annulé', color: 'bg-slate-100 text-slate-600 border-slate-200', icon: <X size={11} /> },
};

function getRoleConfig(role: string) {
  return ROLE_OPTIONS.find((r) => r.value === role) ?? { label: role, color: 'text-gray-700', bg: 'bg-gray-100 border-gray-200' };
}

// ─── Role Management Tab ──────────────────────────────────────────────────────

function RoleManagementTab() {
  const supabase = createClient();
  const { toastSuccess, toastError } = useToast();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [pendingRole, setPendingRole] = useState<FederationRole | null>(null);
  const [saving, setSaving] = useState(false);
  const [expandedUser, setExpandedUser] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, ligue_id, club_id, is_active, is_super_admin, created_at')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      setUsers((data as UserProfile[]) ?? []);
    } catch {
      toastError('Erreur lors du chargement des utilisateurs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const handleSaveRole = async (userId: string) => {
    if (!pendingRole) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ role: pendingRole, updated_at: new Date().toISOString() })
        .eq('id', userId);
      if (error) throw error;
      toastSuccess('Rôle mis à jour avec succès');
      setEditingUser(null);
      setPendingRole(null);
      await fetchUsers();
    } catch {
      toastError('Erreur lors de la mise à jour du rôle');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (user: UserProfile) => {
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ is_active: !user.is_active, updated_at: new Date().toISOString() })
        .eq('id', user.id);
      if (error) throw error;
      toastSuccess(user.is_active ? 'Compte désactivé' : 'Compte activé');
      await fetchUsers();
    } catch {
      toastError('Erreur lors de la mise à jour du statut');
    }
  };

  const filtered = users.filter((u) => {
    const matchSearch =
      !search ||
      (u.full_name ?? '').toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      (u.tkd_code ?? '').toLowerCase().includes(search.toLowerCase());
    const matchRole = filterRole === 'all' || u.role === filterRole;
    return matchSearch && matchRole;
  });

  const roleCounts = ROLE_OPTIONS.reduce<Record<string, number>>((acc, r) => {
    acc[r.value] = users.filter((u) => u.role === r.value).length;
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {ROLE_OPTIONS.slice(0, 4).map((r) => (
          <div key={r.value} className={`rounded-xl border p-3 ${r.bg}`}>
            <p className={`text-xs font-600 ${r.color}`}>{r.label}</p>
            <p className={`text-2xl font-700 mt-0.5 ${r.color}`}>{roleCounts[r.value] ?? 0}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Rechercher par nom, email ou code TKD…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
          />
        </div>
        <select
          value={filterRole}
          onChange={(e) => setFilterRole(e.target.value)}
          className="px-3 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
        >
          <option value="all">Tous les rôles</option>
          {ROLE_OPTIONS.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
        <button
          onClick={fetchUsers}
          className="flex items-center gap-2 px-4 py-2.5 text-sm font-500 text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Actualiser
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <RefreshCw size={20} className="animate-spin text-primary-500" />
          <span className="ml-2 text-sm text-gray-500">Chargement…</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Users size={32} className="mx-auto mb-2 opacity-40" />
          <p className="text-sm">Aucun utilisateur trouvé</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((user) => {
            const rc = getRoleConfig(user.role);
            const isEditing = editingUser === user.id;
            const isExpanded = expandedUser === user.id;
            return (
              <div key={user.id} className="bg-white border border-gray-100 rounded-xl shadow-sm overflow-hidden">
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center shrink-0">
                    <span className="text-xs font-700 text-primary-700">
                      {(user.full_name ?? user.email).charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-600 text-gray-800 truncate">{user.full_name ?? '—'}</p>
                      {user.is_super_admin && (
                        <span className="text-[10px] font-700 px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                          Super Admin
                        </span>
                      )}
                      <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded-full border ${rc.bg} ${rc.color}`}>
                        {rc.label}
                      </span>
                      <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded-full border ${user.is_active ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>
                        {user.is_active ? 'Actif' : 'Inactif'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 truncate">{user.email}{user.tkd_code ? ` · ${user.tkd_code}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleToggleActive(user)}
                      title={user.is_active ? 'Désactiver' : 'Activer'}
                      className={`p-1.5 rounded-lg transition-colors ${user.is_active ? 'text-green-600 hover:bg-green-50' : 'text-gray-400 hover:bg-gray-50'}`}
                    >
                      {user.is_active ? <Unlock size={14} /> : <Lock size={14} />}
                    </button>
                    <button
                      onClick={() => {
                        setEditingUser(isEditing ? null : user.id);
                        setPendingRole(user.role);
                      }}
                      className="p-1.5 rounded-lg text-primary-600 hover:bg-primary-50 transition-colors"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      onClick={() => setExpandedUser(isExpanded ? null : user.id)}
                      className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 transition-colors"
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                </div>

                {/* Role edit panel */}
                {isEditing && (
                  <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
                    <p className="text-xs font-600 text-gray-600 mb-2">Modifier le rôle</p>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {ROLE_OPTIONS.map((r) => (
                        <button
                          key={r.value}
                          onClick={() => setPendingRole(r.value)}
                          className={`text-xs font-600 px-2.5 py-1 rounded-lg border transition-all ${pendingRole === r.value ? `${r.bg} ${r.color} ring-2 ring-offset-1 ring-primary-300` : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'}`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleSaveRole(user.id)}
                        disabled={saving || pendingRole === user.role}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors"
                      >
                        <Save size={12} />
                        {saving ? 'Enregistrement…' : 'Enregistrer'}
                      </button>
                      <button
                        onClick={() => { setEditingUser(null); setPendingRole(null); }}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors"
                      >
                        <X size={12} />
                        Annuler
                      </button>
                    </div>
                  </div>
                )}

                {/* Expanded details */}
                {isExpanded && (
                  <div className="border-t border-gray-100 bg-gray-50 px-4 py-3 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="text-gray-400 font-500">ID</p>
                      <p className="text-gray-700 font-600 font-mono text-[10px] truncate">{user.id}</p>
                    </div>
                    <div>
                      <p className="text-gray-400 font-500">Ligue ID</p>
                      <p className="text-gray-700 font-600">{user.ligue_id ?? '—'}</p>
                    </div>
                    <div>
                      <p className="text-gray-400 font-500">Club ID</p>
                      <p className="text-gray-700 font-600">{user.club_id ?? '—'}</p>
                    </div>
                    <div>
                      <p className="text-gray-400 font-500">Créé le</p>
                      <p className="text-gray-700 font-600">{new Date(user.created_at).toLocaleDateString('fr-FR')}</p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Event Approval Tab ───────────────────────────────────────────────────────

function EventApprovalTab() {
  const supabase = createClient();
  const { toastSuccess, toastError } = useToast();
  const [events, setEvents] = useState<TkdEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('pending');
  const [search, setSearch] = useState('');
  const [expandedEvent, setExpandedEvent] = useState<string | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('tkd_events')
        .select('id, title, event_type, status, start_date:date_start, end_date:date_end, location:city, description, created_by, created_at')
        .order('created_at', { ascending: false })
        .limit(150);
      if (error) throw error;
      setEvents((data as TkdEvent[]) ?? []);
    } catch {
      toastError('Erreur lors du chargement des événements');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchEvents(); }, [fetchEvents]);

  const handleUpdateStatus = async (eventId: string, newStatus: string) => {
    setProcessing(eventId);
    try {
      const { error } = await supabase
        .from('tkd_events')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', eventId);
      if (error) throw error;
      toastSuccess(newStatus === 'approved' ? 'Événement approuvé' : newStatus === 'rejected' ? 'Événement rejeté' : 'Statut mis à jour');
      await fetchEvents();
    } catch {
      toastError('Erreur lors de la mise à jour du statut');
    } finally {
      setProcessing(null);
    }
  };

  const filtered = events.filter((e) => {
    const matchStatus = filterStatus === 'all' || e.status === filterStatus;
    const matchSearch = !search || (e.title ?? '').toLowerCase().includes(search.toLowerCase()) || (e.location ?? '').toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  const statusCounts = Object.keys(EVENT_STATUS_CONFIG).reduce<Record<string, number>>((acc, s) => {
    acc[s] = events.filter((e) => e.status === s).length;
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      {/* Status summary */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {Object.entries(EVENT_STATUS_CONFIG).map(([key, cfg]) => (
          <button
            key={key}
            onClick={() => setFilterStatus(key)}
            className={`rounded-xl border p-2.5 text-left transition-all ${filterStatus === key ? `${cfg.color} ring-2 ring-offset-1 ring-primary-300` : 'bg-white border-gray-100 hover:border-gray-200'}`}
          >
            <p className="text-[10px] font-600 text-gray-500">{cfg.label}</p>
            <p className="text-xl font-700 text-gray-800 mt-0.5">{statusCounts[key] ?? 0}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Rechercher un événement…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
          />
        </div>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2.5 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
        >
          <option value="all">Tous les statuts</option>
          {Object.entries(EVENT_STATUS_CONFIG).map(([key, cfg]) => (
            <option key={key} value={key}>{cfg.label}</option>
          ))}
        </select>
        <button
          onClick={fetchEvents}
          className="flex items-center gap-2 px-4 py-2.5 text-sm font-500 text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Actualiser
        </button>
      </div>

      {/* Events list */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <RefreshCw size={20} className="animate-spin text-primary-500" />
          <span className="ml-2 text-sm text-gray-500">Chargement…</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Calendar size={32} className="mx-auto mb-2 opacity-40" />
          <p className="text-sm">Aucun événement trouvé</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((event) => {
            const statusCfg = EVENT_STATUS_CONFIG[event.status ?? 'draft'] ?? EVENT_STATUS_CONFIG.draft;
            const isExpanded = expandedEvent === event.id;
            const isProcessing = processing === event.id;
            return (
              <div key={event.id} className="bg-white border border-gray-100 rounded-xl shadow-sm overflow-hidden">
                <div className="flex items-start gap-3 px-4 py-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-100 to-amber-200 flex items-center justify-center shrink-0 mt-0.5">
                    <Calendar size={16} className="text-amber-700" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-600 text-gray-800">{event.title}</p>
                      <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded-full border flex items-center gap-1 ${statusCfg.color}`}>
                        {statusCfg.icon}
                        {statusCfg.label}
                      </span>
                      {event.event_type && (
                        <span className="text-[10px] font-500 px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">
                          {event.event_type}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {event.location ?? 'Lieu non défini'}
                      {event.start_date ? ` · ${new Date(event.start_date).toLocaleDateString('fr-FR')}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(event.status === 'pending' || event.status === 'draft') && (
                      <>
                        <button
                          onClick={() => handleUpdateStatus(event.id, 'approved')}
                          disabled={isProcessing}
                          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-600 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors"
                        >
                          <CheckCircle2 size={12} />
                          Approuver
                        </button>
                        <button
                          onClick={() => handleUpdateStatus(event.id, 'rejected')}
                          disabled={isProcessing}
                          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-600 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
                        >
                          <XCircle size={12} />
                          Rejeter
                        </button>
                      </>
                    )}
                    {event.status === 'approved' && (
                      <button
                        onClick={() => handleUpdateStatus(event.id, 'published')}
                        disabled={isProcessing}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-600 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
                      >
                        <Eye size={12} />
                        Publier
                      </button>
                    )}
                    <button
                      onClick={() => setExpandedEvent(isExpanded ? null : event.id)}
                      className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 transition-colors"
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-gray-100 bg-gray-50 px-4 py-3 space-y-2">
                    {event.description && (
                      <p className="text-xs text-gray-600">{event.description}</p>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <p className="text-gray-400 font-500">Date début</p>
                        <p className="text-gray-700 font-600">{event.start_date ? new Date(event.start_date).toLocaleDateString('fr-FR') : '—'}</p>
                      </div>
                      <div>
                        <p className="text-gray-400 font-500">Date fin</p>
                        <p className="text-gray-700 font-600">{event.end_date ? new Date(event.end_date).toLocaleDateString('fr-FR') : '—'}</p>
                      </div>
                      <div>
                        <p className="text-gray-400 font-500">Créé le</p>
                        <p className="text-gray-700 font-600">{new Date(event.created_at).toLocaleDateString('fr-FR')}</p>
                      </div>
                    </div>
                    {/* Status change buttons for all states */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {Object.keys(EVENT_STATUS_CONFIG).filter((s) => s !== event.status).map((s) => (
                        <button
                          key={s}
                          onClick={() => handleUpdateStatus(event.id, s)}
                          disabled={isProcessing}
                          className={`text-[10px] font-600 px-2 py-1 rounded-lg border transition-colors disabled:opacity-50 ${EVENT_STATUS_CONFIG[s].color} hover:opacity-80`}
                        >
                          → {EVENT_STATUS_CONFIG[s].label}
                        </button>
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
  );
}

// ─── Permission Audit Tab ─────────────────────────────────────────────────────

function PermissionAuditTab() {
  const supabase = createClient();
  const { toastSuccess, toastError } = useToast();
  const [permissions, setPermissions] = useState<RolePermission[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [loadingPerms, setLoadingPerms] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [editingRole, setEditingRole] = useState<FederationRole | null>(null);
  const [pendingPerms, setPendingPerms] = useState<Partial<RolePermission>>({});
  const [saving, setSaving] = useState(false);
  const [activeSection, setActiveSection] = useState<'matrix' | 'audit'>('matrix');

  const fetchPermissions = useCallback(async () => {
    setLoadingPerms(true);
    try {
      const { data, error } = await supabase.from('role_permissions').select('*').order('role');
      if (error) throw error;
      setPermissions((data as RolePermission[]) ?? []);
    } catch {
      toastError('Erreur lors du chargement des permissions');
    } finally {
      setLoadingPerms(false);
    }
  }, []);

  const fetchAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('id, action:action_type, table_name:entity_type, actor_id:user_id, actor_name:user_name, record_id:entity_id, changes, created_at')
        .in('entity_type', ['user', 'setting', 'competition'])
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      setAuditLogs((data as AuditEntry[]) ?? []);
    } catch {
      // audit_logs may not have all columns — silently ignore
      setAuditLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    fetchPermissions();
    fetchAuditLogs();
  }, [fetchPermissions, fetchAuditLogs]);

  const startEditing = (perm: RolePermission) => {
    setEditingRole(perm.role);
    setPendingPerms({ ...perm });
  };

  const handleSavePermissions = async () => {
    if (!editingRole || !pendingPerms.id) return;
    setSaving(true);
    try {
      const { id, role, updated_at, ...updates } = pendingPerms as RolePermission;
      const { error } = await supabase
        .from('role_permissions')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
      toastSuccess('Permissions mises à jour');
      setEditingRole(null);
      setPendingPerms({});
      await fetchPermissions();
    } catch {
      toastError('Erreur lors de la mise à jour des permissions');
    } finally {
      setSaving(false);
    }
  };

  const togglePerm = (key: PermissionKey) => {
    setPendingPerms((prev) => ({ ...prev, [key]: !prev[key as keyof typeof prev] }));
  };

  const categories = [...new Set(PERMISSION_LABELS.map((p) => p.category))];

  return (
    <div className="space-y-5">
      {/* Section toggle */}
      <div className="flex gap-2 bg-gray-100 p-1 rounded-xl w-fit">
        <button
          onClick={() => setActiveSection('matrix')}
          className={`px-4 py-2 text-sm font-600 rounded-lg transition-all ${activeSection === 'matrix' ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
        >
          Matrice des permissions
        </button>
        <button
          onClick={() => setActiveSection('audit')}
          className={`px-4 py-2 text-sm font-600 rounded-lg transition-all ${activeSection === 'audit' ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
        >
          Journal d'audit
        </button>
      </div>

      {activeSection === 'matrix' ? (
        loadingPerms ? (
          <div className="flex items-center justify-center py-16">
            <RefreshCw size={20} className="animate-spin text-primary-500" />
            <span className="ml-2 text-sm text-gray-500">Chargement…</span>
          </div>
        ) : permissions.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <Shield size={32} className="mx-auto mb-2 opacity-40" />
            <p className="text-sm">Aucune permission configurée</p>
          </div>
        ) : (
          <div className="space-y-3">
            {permissions.map((perm) => {
              const rc = getRoleConfig(perm.role);
              const isEditing = editingRole === perm.role;
              const displayPerm = isEditing ? (pendingPerms as RolePermission) : perm;
              return (
                <div key={perm.id} className="bg-white border border-gray-100 rounded-xl shadow-sm overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-gray-50">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-700 px-2.5 py-1 rounded-lg border ${rc.bg} ${rc.color}`}>
                        {rc.label}
                      </span>
                      <span className="text-xs text-gray-400">
                        Mis à jour le {new Date(perm.updated_at).toLocaleDateString('fr-FR')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {isEditing ? (
                        <>
                          <button
                            onClick={handleSavePermissions}
                            disabled={saving}
                            className="flex items-center gap-1 px-3 py-1.5 text-xs font-600 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors"
                          >
                            <Save size={12} />
                            {saving ? 'Enregistrement…' : 'Sauvegarder'}
                          </button>
                          <button
                            onClick={() => { setEditingRole(null); setPendingPerms({}); }}
                            className="flex items-center gap-1 px-3 py-1.5 text-xs font-600 text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                          >
                            <X size={12} />
                            Annuler
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => startEditing(perm)}
                          className="flex items-center gap-1 px-3 py-1.5 text-xs font-600 text-primary-600 border border-primary-200 rounded-lg hover:bg-primary-50 transition-colors"
                        >
                          <Edit2 size={12} />
                          Modifier
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    {categories.map((cat) => (
                      <div key={cat} className="mb-3 last:mb-0">
                        <p className="text-[10px] font-700 text-gray-400 uppercase tracking-wider mb-2">{cat}</p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {PERMISSION_LABELS.filter((p) => p.category === cat).map((pl) => {
                            const val = displayPerm[pl.key as keyof RolePermission] as boolean;
                            return (
                              <button
                                key={pl.key}
                                onClick={() => isEditing && togglePerm(pl.key)}
                                disabled={!isEditing}
                                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-500 transition-all ${val ? 'bg-green-50 border-green-200 text-green-700' : 'bg-gray-50 border-gray-200 text-gray-400'} ${isEditing ? 'cursor-pointer hover:opacity-80' : 'cursor-default'}`}
                              >
                                {val ? <CheckCircle2 size={12} className="text-green-600 shrink-0" /> : <XCircle size={12} className="text-gray-300 shrink-0" />}
                                <span className="truncate">{pl.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Audit log section */
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-600 text-gray-700">Dernières actions sur les rôles, permissions et événements</p>
            <button
              onClick={fetchAuditLogs}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-500 text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <RefreshCw size={12} className={loadingLogs ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
          {loadingLogs ? (
            <div className="flex items-center justify-center py-16">
              <RefreshCw size={20} className="animate-spin text-primary-500" />
              <span className="ml-2 text-sm text-gray-500">Chargement…</span>
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <History size={32} className="mx-auto mb-2 opacity-40" />
              <p className="text-sm">Aucune entrée d'audit disponible</p>
            </div>
          ) : (
            <div className="space-y-2">
              {auditLogs.map((log) => (
                <div key={log.id} className="bg-white border border-gray-100 rounded-xl px-4 py-3 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center shrink-0 mt-0.5">
                    <Activity size={13} className="text-gray-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-700 text-gray-800">{log.action}</span>
                      {log.table_name && (
                        <span className="text-[10px] font-500 px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-100">
                          {log.table_name}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {log.actor_name ?? 'Système'}{log.actor_code ? ` (${log.actor_code})` : ''}
                      {' · '}
                      {new Date(log.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationDirectorAdminPage() {
  const { profile, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('roles');
  const { toasts, removeToast } = useToast();

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode; description: string }[] = [
    { key: 'roles', label: 'Gestion des rôles', icon: <UserCog size={16} />, description: 'Attribuer et modifier les rôles utilisateurs' },
    { key: 'events', label: 'Approbation événements', icon: <Calendar size={16} />, description: 'Approuver, rejeter et publier les événements' },
    { key: 'permissions', label: 'Audit des permissions', icon: <Shield size={16} />, description: 'Matrice des permissions et journal d\'audit' },
  ];

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <RefreshCw size={24} className="animate-spin text-primary-500" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-primary-600 to-primary-800 flex items-center justify-center shadow-md shrink-0">
              <Shield size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-700 text-gray-900">Administration — Directeur Fédéral</h1>
              <p className="text-sm text-gray-500 mt-0.5">
                Gestion des rôles, approbation des événements et audit des permissions
                {profile && (
                  <span className="ml-2 text-xs font-600 px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 border border-primary-200">
                    {profile.fullName}
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Tab navigation */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-start gap-3 p-4 rounded-2xl border text-left transition-all ${
                activeTab === tab.key
                  ? 'bg-white border-primary-200 shadow-md ring-2 ring-primary-100'
                  : 'bg-white border-gray-100 hover:border-gray-200 hover:shadow-sm'
              }`}
            >
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-500'}`}>
                {tab.icon}
              </div>
              <div>
                <p className={`text-sm font-700 ${activeTab === tab.key ? 'text-primary-700' : 'text-gray-700'}`}>
                  {tab.label}
                </p>
                <p className="text-xs text-gray-400 mt-0.5 leading-snug">{tab.description}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          {activeTab === 'roles' && <RoleManagementTab />}
          {activeTab === 'events' && <EventApprovalTab />}
          {activeTab === 'permissions' && <PermissionAuditTab />}
        </div>
      </div>

      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </div>
  );
}
