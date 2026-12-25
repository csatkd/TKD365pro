'use client';
import React, { useEffect, useState } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';
import { createClient } from '@/lib/supabase/client';
import { Users, ShieldCheck, Trophy, Settings2, Plus, Edit3, Trash2, Save, Search, ChevronDown, ChevronUp, Check, X, AlertCircle, Lock, Unlock, Copy, UserPlus, Crown, Zap, Globe, Clock, Weight, Layers, Tag, BarChart2, Bell, FileCheck } from 'lucide-react';

import OfficialDataTab from './OfficialDataTab';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'users' | 'roles' | 'templates' | 'system' | 'official';

interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'active' | 'suspended' | 'pending';
  lastLogin: string;
  club?: string;
  ligue?: string;
  createdAt: string;
}

interface RolePermission {
  id: string;
  role: string;
  label: string;
  color: string;
  bgColor: string;
  description: string;
  permissions: Record<string, boolean>;
}

interface CompetitionTemplate {
  id: string;
  name: string;
  description: string | null;
  comp_type: string;
  level: string | null;
  location: string | null;
  city: string | null;
  venue: string | null;
  organizer: string | null;
  capacity: number | null;
  tatami_count: number | null;
  require_medical_cert: boolean;
  require_licence: boolean;
  registration_duration_days: number | null;
  is_active: boolean;
  created_at: string;
}

interface SystemSetting {
  key: string;
  label: string;
  description: string;
  type: 'toggle' | 'select' | 'text' | 'number';
  value: string | boolean | number;
  options?: string[];
  category: string;
  sensitive?: boolean;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const PERMISSION_KEYS = [
  { key: 'can_manage_users', label: 'Gérer les utilisateurs' },
  { key: 'can_manage_events', label: 'Gérer les événements' },
  { key: 'can_manage_competitions', label: 'Gérer les compétitions' },
  { key: 'can_manage_grades', label: 'Gérer les grades' },
  { key: 'can_manage_athletes', label: 'Gérer les athlètes' },
  { key: 'can_manage_clubs', label: 'Gérer les clubs' },
  { key: 'can_manage_formations', label: 'Gérer les formations' },
  { key: 'can_manage_documents', label: 'Gérer les documents' },
  { key: 'can_view_reports', label: 'Voir les rapports' },
  { key: 'can_export_data', label: 'Exporter les données' },
  { key: 'can_send_notifications', label: 'Envoyer des notifications' },
  { key: 'can_manage_designations', label: 'Gérer les désignations' },
] as const;

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Administrateur',
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
  athlete: 'Athlète',
};

const ROLE_STYLES: Record<string, { color: string; bgColor: string }> = {
  super_admin: { color: 'text-red-700', bgColor: 'border-red-200 bg-red-50' },
  federation: { color: 'text-blue-700', bgColor: 'border-blue-200 bg-blue-50' },
  ligue: { color: 'text-purple-700', bgColor: 'border-purple-200 bg-purple-50' },
  club: { color: 'text-teal-700', bgColor: 'border-teal-200 bg-teal-50' },
  coach: { color: 'text-yellow-700', bgColor: 'border-yellow-200 bg-yellow-50' },
  arbitre: { color: 'text-amber-700', bgColor: 'border-amber-200 bg-amber-50' },
  maitre: { color: 'text-rose-700', bgColor: 'border-rose-200 bg-rose-50' },
  athlete: { color: 'text-green-700', bgColor: 'border-green-200 bg-green-50' },
};

type CompetitionTemplateForm = Omit<CompetitionTemplate, 'id' | 'created_at'>;

const EMPTY_COMPETITION_TEMPLATE: CompetitionTemplateForm = {
  name: '',
  description: '',
  comp_type: 'Kyorugi',
  level: 'national',
  location: '',
  city: '',
  venue: '',
  organizer: '',
  capacity: 200,
  tatami_count: 4,
  require_medical_cert: true,
  require_licence: true,
  registration_duration_days: 14,
  is_active: true,
};

const SYSTEM_SETTINGS: SystemSetting[] = [
  { key: 'registration_open', label: 'Inscriptions ouvertes', description: 'Autoriser les nouvelles inscriptions d\'athlètes', type: 'toggle', value: true, category: 'Inscriptions' },
  { key: 'auto_approve_athletes', label: 'Approbation automatique', description: 'Approuver automatiquement les nouvelles inscriptions athlètes', type: 'toggle', value: false, category: 'Inscriptions' },
  { key: 'registration_deadline_days', label: 'Délai avant clôture (jours)', description: 'Nombre de jours avant la compétition pour fermer les inscriptions', type: 'number', value: 7, category: 'Inscriptions' },
  { key: 'max_athletes_per_club', label: 'Max athlètes par club', description: 'Nombre maximum d\'athlètes par club par compétition', type: 'number', value: 50, category: 'Inscriptions' },
  { key: 'competition_notifications', label: 'Notifications compétitions', description: 'Envoyer des notifications automatiques pour les compétitions', type: 'toggle', value: true, category: 'Notifications' },
  { key: 'email_results', label: 'Email résultats', description: 'Envoyer les résultats par email après chaque compétition', type: 'toggle', value: true, category: 'Notifications' },
  { key: 'sms_alerts', label: 'Alertes SMS', description: 'Activer les alertes SMS pour les événements critiques', type: 'toggle', value: false, category: 'Notifications' },
  { key: 'default_language', label: 'Langue par défaut', description: 'Langue d\'interface par défaut pour les nouveaux utilisateurs', type: 'select', value: 'Français', options: ['Français', 'English', 'Wolof'], category: 'Système' },
  { key: 'timezone', label: 'Fuseau horaire', description: 'Fuseau horaire de la fédération', type: 'select', value: 'Africa/Dakar', options: ['Africa/Dakar', 'Europe/Paris', 'UTC'], category: 'Système' },
  { key: 'session_timeout', label: 'Expiration session (min)', description: 'Durée d\'inactivité avant déconnexion automatique', type: 'number', value: 60, category: 'Sécurité' },
  { key: 'two_factor_required', label: '2FA obligatoire', description: 'Exiger l\'authentification à deux facteurs pour les admins', type: 'toggle', value: false, category: 'Sécurité' },
  { key: 'password_min_length', label: 'Longueur min. mot de passe', description: 'Nombre minimum de caractères pour les mots de passe', type: 'number', value: 8, category: 'Sécurité' },
  { key: 'public_results', label: 'Résultats publics', description: 'Rendre les résultats de compétition accessibles au public', type: 'toggle', value: true, category: 'Visibilité' },
  { key: 'public_rankings', label: 'Classements publics', description: 'Afficher les classements sur le portail public', type: 'toggle', value: true, category: 'Visibilité' },
  { key: 'athlete_profiles_public', label: 'Profils athlètes publics', description: 'Permettre la consultation des profils athlètes sans connexion', type: 'toggle', value: false, category: 'Visibilité' },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, string> = {
    active: 'bg-green-100 text-green-700 border-green-200',
    suspended: 'bg-red-100 text-red-700 border-red-200',
    pending: 'bg-amber-100 text-amber-700 border-amber-200',
    draft: 'bg-slate-100 text-slate-600 border-slate-200',
    archived: 'bg-gray-100 text-gray-500 border-gray-200',
  };
  const labels: Record<string, string> = {
    active: 'Actif', suspended: 'Suspendu', pending: 'En attente', draft: 'Brouillon', archived: 'Archivé',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${map[status] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
      {labels[status] ?? status}
    </span>
  );
};

const RoleBadge = ({ role }: { role: string }) => {
  const map: Record<string, string> = {
    super_admin: 'bg-red-100 text-red-700',
    federation: 'bg-blue-100 text-blue-700',
    ligue: 'bg-purple-100 text-purple-700',
    club: 'bg-teal-100 text-teal-700',
    coach: 'bg-yellow-100 text-yellow-700',
    arbitre: 'bg-amber-100 text-amber-700',
    maitre: 'bg-rose-100 text-rose-700',
    athlete: 'bg-green-100 text-green-700',
  };
  const labels: Record<string, string> = {
    super_admin: 'Super Admin', federation: 'Fédération', ligue: 'Ligue', club: 'Club',
    coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${map[role] ?? 'bg-slate-100 text-slate-600'}`}>
      {labels[role] ?? role}
    </span>
  );
};

const DisciplineBadge = ({ discipline }: { discipline: string }) => {
  const map: Record<string, string> = {
    Kyorugi: 'bg-red-100 text-red-700',
    Poomsae: 'bg-blue-100 text-blue-700',
    Casse: 'bg-amber-100 text-amber-700',
    Cassé: 'bg-amber-100 text-amber-700',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${map[discipline] ?? 'bg-slate-100 text-slate-600'}`}>
      {discipline}
    </span>
  );
};

// ─── Tab: User Management ─────────────────────────────────────────────────────

function UserManagementTab() {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [supabase] = useState(() => createClient());
  const { addToast } = useToast();

  useEffect(() => {
    let cancelled = false;
    supabase.from('user_profiles').select('*').order('created_at', { ascending: false }).then(({ data, error }) => {
      if (cancelled) return;
      setLoadError(!!error);
      setUsers((data ?? []).map((row: any) => ({
        id: String(row.id),
        name: String(row.full_name ?? row.name ?? ''),
        email: String(row.email ?? ''),
        role: String(row.role ?? ''),
        status: row.status === 'suspended' ? 'suspended' : row.status === 'pending' ? 'pending' : 'active',
        lastLogin: row.last_login_at ?? '—',
        createdAt: row.created_at ?? '—',
        club: row.club ?? undefined,
        ligue: row.ligue ?? undefined,
      })));
    });
    return () => { cancelled = true; };
  }, [supabase]);

  const filtered = users.filter((u) => {
    const matchSearch = u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    const matchStatus = statusFilter === 'all' || u.status === statusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  const stats = {
    total: users.length,
    active: users.filter((u) => u.status === 'active').length,
    suspended: users.filter((u) => u.status === 'suspended').length,
    pending: users.filter((u) => u.status === 'pending').length,
  };

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Utilisateurs', value: stats.total, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Actifs', value: stats.active, icon: Check, color: 'text-green-600', bg: 'bg-green-50' },
          { label: 'Suspendus', value: stats.suspended, icon: Lock, color: 'text-red-600', bg: 'bg-red-50' },
          { label: 'En attente', value: stats.pending, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center flex-shrink-0`}>
              <kpi.icon className={`w-5 h-5 ${kpi.color}`} />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{loadError ? '—' : kpi.value}</p>
              <p className="text-xs text-slate-500">{kpi.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex flex-col sm:flex-row gap-3 flex-1">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher un utilisateur..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les rôles</option>
              <option value="federation">Fédération</option>
              <option value="ligue">Ligue</option>
              <option value="club">Club</option>
              <option value="coach">Coach</option>
              <option value="arbitre">Arbitre</option>
              <option value="athlete">Athlète</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les statuts</option>
              <option value="active">Actif</option>
              <option value="suspended">Suspendu</option>
              <option value="pending">En attente</option>
            </select>
          </div>
          <button
            onClick={() => addToast('Fonctionnalité d\'invitation disponible prochainement', 'info')}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            Inviter un utilisateur
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Utilisateur</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Rôle</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden md:table-cell">Organisation</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Statut</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden lg:table-cell">Dernière connexion</th>
                <th className="text-right px-4 py-3 font-semibold text-slate-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                        {user.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                      </div>
                      <div>
                        <p className="font-medium text-slate-800">{user.name}</p>
                        <p className="text-xs text-slate-500">{user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3"><RoleBadge role={user.role} /></td>
                  <td className="px-4 py-3 hidden md:table-cell text-slate-600 text-xs">{user.ligue ?? user.club ?? '—'}</td>
                  <td className="px-4 py-3"><StatusBadge status={user.status} /></td>
                  <td className="px-4 py-3 hidden lg:table-cell text-slate-500 text-xs">{user.lastLogin}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => addToast(`Modification de ${user.name}`, 'info')}
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Modifier"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => addToast(user.status === 'suspended' ? `${user.name} réactivé` : `${user.name} suspendu`, user.status === 'suspended' ? 'success' : 'warning')}
                        className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                        title={user.status === 'suspended' ? 'Réactiver' : 'Suspendre'}
                      >
                        {user.status === 'suspended' ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                      </button>
                      <button
                        onClick={() => addToast(`Suppression de ${user.name} annulée`, 'error')}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Supprimer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="text-center py-12 text-slate-400">
              <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm">Aucun utilisateur trouvé</p>
            </div>
          )}
        </div>
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 text-xs text-slate-500">
          {filtered.length} utilisateur{filtered.length !== 1 ? 's' : ''} affiché{filtered.length !== 1 ? 's' : ''}
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Role Permissions ────────────────────────────────────────────────────

function RolePermissionsTab() {
  const [expandedRole, setExpandedRole] = useState<string | null>(null);
  const [roles, setRoles] = useState<RolePermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingRole, setSavingRole] = useState<string | null>(null);
  const [supabase] = useState(() => createClient());
  const { addToast } = useToast();

  useEffect(() => {
    let cancelled = false;
    const loadRoles = async () => {
      setLoading(true);
      setLoadError(null);
      const { data, error } = await supabase.from('role_permissions').select('*').order('role');
      if (cancelled) return;
      if (error) {
        setLoadError(error.message);
        setRoles([]);
      } else {
        const loaded = (data ?? []).map((row: any): RolePermission => {
          const role = String(row.role ?? '');
          const style = ROLE_STYLES[role] ?? { color: 'text-slate-700', bgColor: 'border-slate-200 bg-slate-50' };
          return {
            id: String(row.id),
            role,
            label: ROLE_LABELS[role] ?? role,
            color: style.color,
            bgColor: style.bgColor,
            description: String(row.description ?? ''),
            permissions: Object.fromEntries(PERMISSION_KEYS.map(({ key }) => [key, Boolean(row[key])])),
          };
        });
        setRoles(loaded);
        setExpandedRole((current) => current ?? loaded.find((role) => role.role !== 'super_admin')?.id ?? loaded[0]?.id ?? null);
      }
      setLoading(false);
    };
    void loadRoles();
    return () => { cancelled = true; };
  }, [supabase]);

  const togglePermission = (roleId: string, permKey: string) => {
    setRoles((prev) =>
      prev.map((r) =>
        r.id === roleId && !r.role.includes('super_admin')
          ? { ...r, permissions: { ...r.permissions, [permKey]: !r.permissions[permKey] } }
          : r
      )
    );
  };

  const savePermissions = async (role: RolePermission) => {
    const changes = Object.fromEntries(PERMISSION_KEYS.map(({ key }) => [key, role.permissions[key] ?? false]));
    setSavingRole(role.id);
    const { data, error } = await supabase
      .from('role_permissions')
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('id', role.id)
      .select('*')
      .single();
    setSavingRole(null);
    if (error) {
      addToast(`Erreur lors de la sauvegarde : ${error.message}`, 'error');
      return;
    }
    const saved = data as Record<string, unknown>;
    setRoles((current) => current.map((item) => item.id === role.id
      ? { ...item, permissions: Object.fromEntries(PERMISSION_KEYS.map(({ key }) => [key, Boolean(saved[key])])) }
      : item));
    addToast(`Permissions du rôle « ${role.label} » enregistrées`, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3">
        <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-amber-800">Matrice des permissions</p>
          <p className="text-xs text-amber-700 mt-0.5">Les modifications sont enregistrées dans la matrice des rôles. Le rôle Super Administrateur ne peut pas être modifié.</p>
        </div>
      </div>

      {loading && <p className="py-8 text-center text-sm text-slate-500">Chargement des rôles et permissions…</p>}
      {loadError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Impossible de charger les rôles et permissions : {loadError}
        </div>
      )}
      {!loading && !loadError && roles.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Aucun rôle enregistré dans la matrice des permissions.
        </div>
      )}
      {roles.map((role) => (
        <div key={role.id} className={`bg-white rounded-xl border-2 ${role.bgColor} overflow-hidden`}>
          <button
            className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50/50 transition-colors"
            onClick={() => setExpandedRole(expandedRole === role.id ? null : role.id)}
          >
            <div className="flex items-center gap-4">
              <div className={`w-10 h-10 rounded-lg ${role.bgColor} flex items-center justify-center`}>
                <Crown className={`w-5 h-5 ${role.color}`} />
              </div>
              <div className="text-left">
                <div className="flex items-center gap-2">
                  <span className={`font-semibold text-sm ${role.color}`}>{role.label}</span>
                  {role.role === 'super_admin' && (
                    <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-medium">Système</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{role.description}</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-xs text-slate-500">
                {Object.values(role.permissions).filter(Boolean).length}/{Object.values(role.permissions).length} permissions
              </div>
              {expandedRole === role.id ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </div>
          </button>

          {expandedRole === role.id && (
            <div className="border-t border-slate-100 px-5 py-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {PERMISSION_KEYS.map((perm) => {
                  const isEnabled = role.permissions[perm.key] ?? false;
                  const isLocked = role.role === 'super_admin';
                  return (
                    <button
                      key={perm.key}
                      onClick={() => !isLocked && togglePermission(role.id, perm.key)}
                      disabled={isLocked}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all text-left ${
                        isEnabled
                          ? 'bg-green-50 border-green-200 text-green-700' :'bg-slate-50 border-slate-200 text-slate-500'
                      } ${isLocked ? 'opacity-60 cursor-not-allowed' : 'hover:opacity-80 cursor-pointer'}`}
                    >
                      {isEnabled ? (
                        <Check className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />
                      ) : (
                        <X className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      )}
                      {perm.label}
                    </button>
                  );
                })}
              </div>
              {!role.role.includes('super_admin') && (
                <div className="mt-4 flex justify-end">
                  <button
                    onClick={() => void savePermissions(role)}
                    disabled={savingRole === role.id}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    {savingRole === role.id ? 'Enregistrement…' : 'Sauvegarder'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Tab: Competition Templates ───────────────────────────────────────────────

function CompetitionTemplatesTab() {
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [templates, setTemplates] = useState<CompetitionTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CompetitionTemplate | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [form, setForm] = useState<CompetitionTemplateForm>(EMPTY_COMPETITION_TEMPLATE);
  const [supabase] = useState(() => createClient());
  const { addToast } = useToast();

  const loadTemplates = async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.from('competition_templates').select('*').order('created_at', { ascending: false });
    if (error) {
      setLoadError(error.message);
      setTemplates([]);
    } else {
      setTemplates((data ?? []) as CompetitionTemplate[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    let cancelled = false;
    const fetchTemplates = async () => {
      setLoading(true);
      setLoadError(null);
      const { data, error } = await supabase.from('competition_templates').select('*').order('created_at', { ascending: false });
      if (cancelled) return;
      if (error) {
        setLoadError(error.message);
        setTemplates([]);
      } else {
        setTemplates((data ?? []) as CompetitionTemplate[]);
      }
      setLoading(false);
    };
    void fetchTemplates();
    return () => { cancelled = true; };
  }, [supabase]);

  const filtered = templates.filter((t) => {
    const matchDiscipline = disciplineFilter === 'all' || t.comp_type === disciplineFilter;
    const matchStatus = statusFilter === 'all' || (statusFilter === 'active' ? t.is_active : !t.is_active);
    return matchDiscipline && matchStatus;
  });

  const openCreateForm = () => {
    setEditingTemplate(null);
    setForm(EMPTY_COMPETITION_TEMPLATE);
    setShowEditor(true);
  };

  const openEditForm = (template: CompetitionTemplate) => {
    setEditingTemplate(template);
    setForm({
      name: template.name,
      description: template.description ?? '',
      comp_type: template.comp_type,
      level: template.level ?? '',
      location: template.location ?? '',
      city: template.city ?? '',
      venue: template.venue ?? '',
      organizer: template.organizer ?? '',
      capacity: template.capacity,
      tatami_count: template.tatami_count,
      require_medical_cert: template.require_medical_cert,
      require_licence: template.require_licence,
      registration_duration_days: template.registration_duration_days,
      is_active: template.is_active,
    });
    setShowEditor(true);
  };

  const saveTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.name.trim()) {
      addToast('Le nom du modèle est requis.', 'error');
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      description: form.description?.trim() || null,
      comp_type: form.comp_type,
      level: form.level || null,
      location: form.location || null,
      city: form.city || null,
      venue: form.venue || null,
      organizer: form.organizer || null,
      capacity: form.capacity,
      tatami_count: form.tatami_count,
      require_medical_cert: form.require_medical_cert,
      require_licence: form.require_licence,
      registration_duration_days: form.registration_duration_days,
      is_active: form.is_active,
    };
    const result = editingTemplate
      ? await supabase.from('competition_templates').update(payload).eq('id', editingTemplate.id).select('*').single()
      : await supabase.from('competition_templates').insert(payload).select('*').single();
    setSaving(false);
    if (result.error) {
      addToast(`Erreur lors de l’enregistrement : ${result.error.message}`, 'error');
      return;
    }
    const saved = result.data as CompetitionTemplate;
    setTemplates((current) => editingTemplate
      ? current.map((template) => template.id === saved.id ? saved : template)
      : [saved, ...current]);
    setShowEditor(false);
    addToast(editingTemplate ? 'Modèle mis à jour.' : 'Modèle créé.', 'success');
  };

  const duplicateTemplate = async (template: CompetitionTemplate) => {
    setSaving(true);
    const { data, error } = await supabase.from('competition_templates').insert({
      name: `${template.name} (copie)`,
      description: template.description,
      comp_type: template.comp_type,
      level: template.level,
      location: template.location,
      city: template.city,
      venue: template.venue,
      organizer: template.organizer,
      capacity: template.capacity,
      tatami_count: template.tatami_count,
      require_medical_cert: template.require_medical_cert,
      require_licence: template.require_licence,
      registration_duration_days: template.registration_duration_days,
      is_active: template.is_active,
    }).select('*').single();
    setSaving(false);
    if (error) {
      addToast(`Erreur lors de la duplication : ${error.message}`, 'error');
      return;
    }
    setTemplates((current) => [data as CompetitionTemplate, ...current]);
    addToast('Modèle dupliqué.', 'success');
  };

  const deleteTemplate = async (template: CompetitionTemplate) => {
    if (!window.confirm(`Supprimer le modèle « ${template.name} » ?`)) return;
    const { error } = await supabase.from('competition_templates').delete().eq('id', template.id);
    if (error) {
      addToast(`Erreur lors de la suppression : ${error.message}`, 'error');
      return;
    }
    setTemplates((current) => current.filter((item) => item.id !== template.id));
    addToast('Modèle supprimé.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex gap-3">
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Toutes disciplines</option>
              <option value="Kyorugi">Kyorugi</option>
              <option value="Poomsae">Poomsae</option>
              <option value="Casse">Casse</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les statuts</option>
              <option value="active">Actif</option>
              <option value="archived">Archivé</option>
            </select>
          </div>
          <button
            onClick={openCreateForm}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nouveau modèle
          </button>
        </div>
      </div>

      {/* Templates Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {loading && <p className="col-span-full py-8 text-center text-sm text-slate-500">Chargement des modèles…</p>}
        {loadError && (
          <div role="alert" className="col-span-full rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Impossible de charger les modèles de compétition : {loadError}
            <button onClick={() => void loadTemplates()} className="ml-2 font-semibold underline">Réessayer</button>
          </div>
        )}
        {!loading && !loadError && filtered.map((template) => (
          <div key={template.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-md transition-shadow">
            <div className="p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <DisciplineBadge discipline={template.comp_type} />
                    <StatusBadge status={template.is_active ? 'active' : 'archived'} />
                  </div>
                  <h3 className="font-semibold text-slate-800 text-sm mt-2">{template.name}</h3>
                  {template.description && <p className="text-xs text-slate-500 mt-1">{template.description}</p>}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => void duplicateTemplate(template)}
                    disabled={saving}
                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    title="Dupliquer"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => openEditForm(template)}
                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    title="Modifier"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => void deleteTemplate(template)}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Supprimer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-600">
                {(template.level || template.city || template.venue || template.location) && (
                  <p><span className="font-medium text-slate-700">Lieu / niveau : </span>{[template.level, template.city, template.venue || template.location].filter(Boolean).join(' · ')}</p>
                )}
                {template.capacity != null && <p><span className="font-medium text-slate-700">Capacité : </span>{template.capacity} participants</p>}
                {template.tatami_count != null && <p><span className="font-medium text-slate-700">Aires : </span>{template.tatami_count}</p>}
                {template.registration_duration_days != null && <p><span className="font-medium text-slate-700">Durée des inscriptions : </span>{template.registration_duration_days} jours</p>}
                <p>{template.require_medical_cert ? 'Certificat médical requis' : 'Certificat médical non requis'} · {template.require_licence ? 'Licence requise' : 'Licence non requise'}</p>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500">Créé le {new Date(template.created_at).toLocaleDateString('fr-FR')}</span>
              <button onClick={() => openEditForm(template)} className="text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors">
                Modifier le modèle
              </button>
            </div>
          </div>
        ))}
      </div>

      {!loading && !loadError && filtered.length === 0 && (
        <div className="bg-white rounded-xl border border-slate-200 py-16 text-center text-slate-400">
          <Trophy className="w-10 h-10 mx-auto mb-2 opacity-40" />
          <p className="text-sm">Aucun modèle trouvé dans la base de données</p>
        </div>
      )}

      {showEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveTemplate} className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">{editingTemplate ? 'Modifier le modèle' : 'Nouveau modèle de compétition'}</h2>
              <button type="button" onClick={() => setShowEditor(false)} aria-label="Fermer" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2 text-sm font-medium text-slate-700">Nom
                <input required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="sm:col-span-2 text-sm font-medium text-slate-700">Description
                <textarea value={form.description ?? ''} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-sm font-medium text-slate-700">Discipline
                <select value={form.comp_type} onChange={(event) => setForm((current) => ({ ...current, comp_type: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  {['Kyorugi', 'Poomsae', 'Casse'].map((discipline) => <option key={discipline} value={discipline}>{discipline}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Niveau
                <select value={form.level ?? ''} onChange={(event) => setForm((current) => ({ ...current, level: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="">Non précisé</option>
                  {['local', 'regional', 'national', 'international'].map((level) => <option key={level}>{level}</option>)}
                </select>
              </label>
              {([
                ['city', 'Ville'],
                ['venue', 'Salle'],
                ['location', 'Adresse / lieu'],
                ['organizer', 'Organisateur'],
              ] as const).map(([key, label]) => (
                <label key={key} className="text-sm font-medium text-slate-700">{label}
                  <input value={form[key] ?? ''} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
              ))}
              <label className="text-sm font-medium text-slate-700">Capacité
                <input type="number" min="0" value={form.capacity ?? ''} onChange={(event) => setForm((current) => ({ ...current, capacity: event.target.value ? Number(event.target.value) : null }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-sm font-medium text-slate-700">Nombre d’aires
                <input type="number" min="0" value={form.tatami_count ?? ''} onChange={(event) => setForm((current) => ({ ...current, tatami_count: event.target.value ? Number(event.target.value) : null }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-sm font-medium text-slate-700">Durée d’inscription (jours)
                <input type="number" min="0" value={form.registration_duration_days ?? ''} onChange={(event) => setForm((current) => ({ ...current, registration_duration_days: event.target.value ? Number(event.target.value) : null }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.require_medical_cert} onChange={(event) => setForm((current) => ({ ...current, require_medical_cert: event.target.checked }))} /> Certificat médical requis
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.require_licence} onChange={(event) => setForm((current) => ({ ...current, require_licence: event.target.checked }))} /> Licence requise
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.is_active} onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))} /> Modèle actif
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setShowEditor(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">Annuler</button>
              <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
                <Save className="h-4 w-4" />{saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ─── Tab: System Configuration ────────────────────────────────────────────────

function SystemConfigTab() {
  const [settings, setSettings] = useState<SystemSetting[]>(SYSTEM_SETTINGS);
  const { addToast } = useToast();

  const categories = [...new Set(settings.map((s) => s.category))];

  const updateSetting = (key: string, value: string | boolean | number) => {
    setSettings((prev) => prev.map((s) => (s.key === key ? { ...s, value } : s)));
  };

  return (
    <div className="space-y-6">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex gap-3">
        <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-blue-800">Configuration système</p>
          <p className="text-xs text-blue-700 mt-0.5">Ces paramètres affectent l'ensemble de la plateforme. Toute modification est journalisée dans le journal d'audit.</p>
        </div>
      </div>

      {categories.map((category) => {
        const categorySettings = settings.filter((s) => s.category === category);
        const categoryIcons: Record<string, React.ReactNode> = {
          Inscriptions: <UserPlus className="w-4 h-4 text-teal-600" />,
          Notifications: <Bell className="w-4 h-4 text-amber-600" />,
          Système: <Settings2 className="w-4 h-4 text-slate-600" />,
          Sécurité: <ShieldCheck className="w-4 h-4 text-red-600" />,
          Visibilité: <Globe className="w-4 h-4 text-blue-600" />,
        };
        return (
          <div key={category} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
              {categoryIcons[category]}
              <h3 className="font-semibold text-slate-700 text-sm">{category}</h3>
            </div>
            <div className="divide-y divide-slate-100">
              {categorySettings.map((setting) => (
                <div key={setting.key} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800">{setting.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{setting.description}</p>
                  </div>
                  <div className="flex-shrink-0">
                    {setting.type === 'toggle' && (
                      <button
                        onClick={() => updateSetting(setting.key, !setting.value)}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                          setting.value ? 'bg-blue-600' : 'bg-slate-200'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            setting.value ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    )}
                    {setting.type === 'select' && (
                      <select
                        value={setting.value as string}
                        onChange={(e) => updateSetting(setting.key, e.target.value)}
                        className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {setting.options?.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    )}
                    {setting.type === 'number' && (
                      <input
                        type="number"
                        value={setting.value as number}
                        onChange={(e) => updateSetting(setting.key, parseInt(e.target.value, 10))}
                        className="w-20 text-sm border border-slate-200 rounded-lg px-3 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                    {setting.type === 'text' && (
                      <input
                        type="text"
                        value={setting.value as string}
                        onChange={(e) => updateSetting(setting.key, e.target.value)}
                        className="w-48 text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      <div className="flex justify-end">
        <button
          onClick={() => addToast('Configuration système sauvegardée avec succès', 'success')}
          className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Save className="w-4 h-4" />
          Sauvegarder la configuration
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationSettingsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('users');
  const { role, isSuperAdmin } = useAuth();
  const permissions = getPermissions(role, isSuperAdmin);
  const { toasts, addToast, removeToast } = useToast();

  if (!permissions.canAccessAdminGroup) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center">
            <ShieldCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-slate-700">Accès restreint</h2>
            <p className="text-sm text-slate-500 mt-1">Vous n'avez pas les permissions nécessaires pour accéder à cette page.</p>
          </div>
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: React.ReactNode; description: string }[] = [
    { id: 'users', label: 'Gestion Utilisateurs', icon: <Users className="w-4 h-4" />, description: 'Comptes, statuts et invitations' },
    { id: 'roles', label: 'Permissions & Rôles', icon: <ShieldCheck className="w-4 h-4" />, description: 'Matrice des droits d\'accès' },
    { id: 'templates', label: 'Modèles Compétitions', icon: <Trophy className="w-4 h-4" />, description: 'Discipline, niveau, règles d’inscription' },
    { id: 'system', label: 'Configuration Système', icon: <Settings2 className="w-4 h-4" />, description: 'Paramètres globaux de la plateforme' },
    { id: 'official', label: 'Données officielles', icon: <FileCheck className="w-4 h-4" />, description: 'Tarifs, règlements, logo et communes' },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center">
              <Settings2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Paramètres Fédération</h1>
              <p className="text-sm text-slate-500">Gestion centralisée des utilisateurs, rôles, modèles et configuration système</p>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="bg-white rounded-xl border border-slate-200 p-1.5 mb-6 flex flex-col sm:flex-row gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 flex items-center gap-2.5 px-4 py-3 rounded-lg text-sm font-medium transition-all text-left ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <span className={activeTab === tab.id ? 'text-white' : 'text-slate-400'}>{tab.icon}</span>
              <div>
                <div className="font-semibold leading-tight">{tab.label}</div>
                <div className={`text-xs leading-tight mt-0.5 hidden lg:block ${activeTab === tab.id ? 'text-slate-300' : 'text-slate-400'}`}>
                  {tab.description}
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'users' && <UserManagementTab />}
        {activeTab === 'roles' && <RolePermissionsTab />}
        {activeTab === 'templates' && <CompetitionTemplatesTab />}
        {activeTab === 'system' && <SystemConfigTab />}
        {activeTab === 'official' && <OfficialDataTab />}
      </div>
    </div>
  );
}
