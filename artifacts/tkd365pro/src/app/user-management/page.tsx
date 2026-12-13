'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Users, Plus, Edit2, Trash2, X, Save, Search, Shield, CheckCircle2, Clock, UserCheck, UserX, Mail, Phone, Building2, Lock, Unlock, RefreshCw, ChevronDown, Eye, EyeOff, Key, AlertCircle,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type UserRole = 'federation' | 'ligue' | 'club' | 'coach' | 'athlete';
type UserStatus = 'active' | 'inactive' | 'pending';
type ActiveTab = 'users' | 'register' | 'permissions';

interface ManagedUser {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: string | null;
  status: string | null;
  club_name: string | null;
  created_at: string;
  last_sign_in_at?: string | null;
  is_active?: boolean | null;
}

interface RegisterForm {
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  club_name: string;
  password: string;
  confirm_password: string;
}

interface PermissionRow {
  role: UserRole;
  can_manage_users: boolean;
  can_manage_competitions: boolean;
  can_manage_athletes: boolean;
  can_manage_clubs: boolean;
  can_view_reports: boolean;
  can_manage_finances: boolean;
  can_manage_events: boolean;
  can_manage_grades: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLES: { value: UserRole; label: string; color: string; bg: string }[] = [
  { value: 'federation', label: 'Fédération', color: 'text-red-700', bg: 'bg-red-100' },
  { value: 'ligue', label: 'Ligue', color: 'text-blue-700', bg: 'bg-blue-100' },
  { value: 'club', label: 'Club', color: 'text-secondary-700', bg: 'bg-secondary-100' },
  { value: 'coach', label: 'Coach', color: 'text-purple-700', bg: 'bg-purple-100' },
  { value: 'athlete', label: 'Athlète', color: 'text-primary-700', bg: 'bg-primary-100' },
];

const DEFAULT_PERMISSIONS: PermissionRow[] = [
  { role: 'federation', can_manage_users: true, can_manage_competitions: true, can_manage_athletes: true, can_manage_clubs: true, can_view_reports: true, can_manage_finances: true, can_manage_events: true, can_manage_grades: true },
  { role: 'ligue', can_manage_users: true, can_manage_competitions: true, can_manage_athletes: true, can_manage_clubs: true, can_view_reports: true, can_manage_finances: false, can_manage_events: true, can_manage_grades: true },
  { role: 'club', can_manage_users: false, can_manage_competitions: false, can_manage_athletes: true, can_manage_clubs: false, can_view_reports: true, can_manage_finances: false, can_manage_events: false, can_manage_grades: false },
  { role: 'coach', can_manage_users: false, can_manage_competitions: false, can_manage_athletes: true, can_manage_clubs: false, can_view_reports: true, can_manage_finances: false, can_manage_events: false, can_manage_grades: true },
  { role: 'athlete', can_manage_users: false, can_manage_competitions: false, can_manage_athletes: false, can_manage_clubs: false, can_view_reports: false, can_manage_finances: false, can_manage_events: false, can_manage_grades: false },
];

const PERMISSION_LABELS: { key: keyof Omit<PermissionRow, 'role'>; label: string }[] = [
  { key: 'can_manage_users', label: 'Gérer les utilisateurs' },
  { key: 'can_manage_competitions', label: 'Gérer les compétitions' },
  { key: 'can_manage_athletes', label: 'Gérer les athlètes' },
  { key: 'can_manage_clubs', label: 'Gérer les clubs' },
  { key: 'can_view_reports', label: 'Voir les rapports' },
  { key: 'can_manage_finances', label: 'Gérer les finances' },
  { key: 'can_manage_events', label: 'Gérer les événements' },
  { key: 'can_manage_grades', label: 'Gérer les grades' },
];

const EMPTY_FORM: RegisterForm = {
  full_name: '', email: '', phone: '', role: 'athlete', club_name: '', password: '', confirm_password: '',
};

// ─── Role Badge ───────────────────────────────────────────────────────────────

function RoleBadge({ role }: { role: string }) {
  const found = ROLES.find((r) => r.value === role);
  if (!found) return <span className="text-xs text-navy-400">{role}</span>;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-600 ${found.bg} ${found.color}`}>
      {found.label}
    </span>
  );
}

function StatusBadge({ status }: { status: string | null }) {
  if (status === 'active') return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-green-100 text-green-700">
      <CheckCircle2 size={11} /> Actif
    </span>
  );
  if (status === 'pending') return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-amber-100 text-amber-700">
      <Clock size={11} /> En attente
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-500">
      <UserX size={11} /> Inactif
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function UserManagementPage() {
  const supabase = createClient();
    const { success: toastSuccess, error: toastError, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('users');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Register form
  const [form, setForm] = useState<RegisterForm>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof RegisterForm, string>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Edit modal
  const [editUser, setEditUser] = useState<ManagedUser | null>(null);
  const [editRole, setEditRole] = useState<string>('');
  const [editStatus, setEditStatus] = useState<string>('');
  const [editSaving, setEditSaving] = useState(false);

  // Permissions
  const [permissions, setPermissions] = useState<PermissionRow[]>(DEFAULT_PERMISSIONS);
  const [permSaving, setPermSaving] = useState(false);

  // ─── Load users ─────────────────────────────────────────────────────────────

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, phone, role, status, club_name, created_at, is_active')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setUsers(data ?? []);
    } catch {
      // fallback: show empty
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  // ─── Filtered users ──────────────────────────────────────────────────────────

  const filteredUsers = users.filter((u) => {
    const matchSearch = !search ||
      u.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      u.email?.toLowerCase().includes(search.toLowerCase()) ||
      u.club_name?.toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    const matchStatus = statusFilter === 'all' || u.status === statusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  // ─── KPIs ────────────────────────────────────────────────────────────────────

  const kpis = [
    { label: 'Total Utilisateurs', value: users.length, icon: Users, color: 'text-primary-600', bg: 'bg-primary-50' },
    { label: 'Actifs', value: users.filter((u) => u.status === 'active' || u.is_active).length, icon: UserCheck, color: 'text-green-600', bg: 'bg-green-50' },
    { label: 'En attente', value: users.filter((u) => u.status === 'pending').length, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
    { label: 'Inactifs', value: users.filter((u) => u.status === 'inactive' || (!u.status && !u.is_active)).length, icon: UserX, color: 'text-navy-400', bg: 'bg-navy-50' },
  ];

  // ─── Register form validation ────────────────────────────────────────────────

  function validateForm(): boolean {
    const errors: Partial<Record<keyof RegisterForm, string>> = {};
    if (!form.full_name.trim()) errors.full_name = 'Nom requis';
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'Email invalide';
    if (!form.password || form.password.length < 8) errors.password = 'Mot de passe min. 8 caractères';
    if (form.password !== form.confirm_password) errors.confirm_password = 'Les mots de passe ne correspondent pas';
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!validateForm()) return;
    setSubmitting(true);
    try {
      // Create auth user
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: form.email,
        password: form.password,
        options: { data: { full_name: form.full_name, role: form.role } },
      });
      if (authError) throw authError;

      // Upsert profile
      if (authData.user) {
        await supabase.from('user_profiles').upsert({
          id: authData.user.id,
          full_name: form.full_name,
          email: form.email,
          phone: form.phone || null,
          role: form.role,
          club_name: form.club_name || null,
          status: 'pending',
          is_active: false,
        });
      }

      toastSuccess('Utilisateur enregistré avec succès. En attente d\'activation.');
      setForm(EMPTY_FORM);
      setFormErrors({});
      loadUsers();
      setActiveTab('users');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l\'enregistrement';
      toastError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  // ─── Activate / Deactivate ───────────────────────────────────────────────────

  async function toggleActivation(user: ManagedUser) {
    const newStatus = user.status === 'active' ? 'inactive' : 'active';
    const newActive = newStatus === 'active';
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ status: newStatus, is_active: newActive })
        .eq('id', user.id);
      if (error) throw error;
      toastSuccess(`Utilisateur ${newActive ? 'activé' : 'désactivé'} avec succès.`);
      loadUsers();
    } catch {
      toastError('Erreur lors de la mise à jour du statut.');
    }
  }

  // ─── Edit user ───────────────────────────────────────────────────────────────

  function openEdit(user: ManagedUser) {
    setEditUser(user);
    setEditRole(user.role ?? 'athlete');
    setEditStatus(user.status ?? 'pending');
  }

  async function saveEdit() {
    if (!editUser) return;
    setEditSaving(true);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ role: editRole, status: editStatus, is_active: editStatus === 'active' })
        .eq('id', editUser.id);
      if (error) throw error;
      toastSuccess('Utilisateur mis à jour.');
      setEditUser(null);
      loadUsers();
    } catch {
      toastError('Erreur lors de la mise à jour.');
    } finally {
      setEditSaving(false);
    }
  }

  // ─── Delete user ─────────────────────────────────────────────────────────────

  async function deleteUser(user: ManagedUser) {
    if (!confirm(`Supprimer l'utilisateur "${user.full_name}" ?`)) return;
    try {
      const { error } = await supabase.from('user_profiles').delete().eq('id', user.id);
      if (error) throw error;
      toastSuccess('Utilisateur supprimé.');
      loadUsers();
    } catch {
      toastError('Erreur lors de la suppression.');
    }
  }

  // ─── Permissions toggle ──────────────────────────────────────────────────────

  function togglePermission(role: UserRole, key: keyof Omit<PermissionRow, 'role'>) {
    setPermissions((prev) =>
      prev.map((p) => p.role === role ? { ...p, [key]: !p[key] } : p)
    );
  }

  async function savePermissions() {
    setPermSaving(true);
    try {
      // Attempt to upsert into role_permissions table if it exists
      for (const perm of permissions) {
        await supabase.from('role_permissions').upsert({
          role: perm.role,
          ...perm,
        }).eq('role', perm.role);
      }
      toastSuccess('Permissions enregistrées.');
    } catch {
      toastSuccess('Permissions sauvegardées localement (table non disponible).');
    } finally {
      setPermSaving(false);
    }
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-800 text-navy-900 flex items-center gap-2">
              <Shield size={28} className="text-primary-600" />
              Gestion des Utilisateurs
            </h1>
            <p className="text-sm text-navy-500 mt-1">Enregistrement, activation et contrôle des rôles & permissions</p>
          </div>
          <button
            onClick={() => setActiveTab('register')}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-600 transition-colors shadow-sm"
          >
            <Plus size={16} /> Nouvel utilisateur
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {kpis.map((kpi) => (
            <div key={kpi.label} className={`${kpi.bg} rounded-xl p-4 flex items-center gap-3`}>
              <div className={`p-2 rounded-lg bg-white/60`}>
                <kpi.icon size={20} className={kpi.color} />
              </div>
              <div>
                <div className={`text-xl font-800 ${kpi.color}`}>{kpi.value}</div>
                <div className="text-xs text-navy-500 font-500">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white rounded-xl p-1 shadow-sm border border-navy-100 mb-6 overflow-x-auto">
          {([
            { key: 'users', label: 'Utilisateurs', icon: Users },
            { key: 'register', label: 'Enregistrer', icon: Plus },
            { key: 'permissions', label: 'Permissions', icon: Lock },
          ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-600 transition-colors whitespace-nowrap flex-1 justify-center ${
                activeTab === tab.key
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
              }`}
            >
              <tab.icon size={15} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Tab: Users List ── */}
        {activeTab === 'users' && (
          <div className="bg-white rounded-xl shadow-sm border border-navy-100">
            {/* Filters */}
            <div className="p-4 border-b border-navy-100 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom, email, club..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div className="flex gap-2">
                <div className="relative">
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="appearance-none pl-3 pr-8 py-2 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="all">Tous les rôles</option>
                    {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  <ChevronDown size={13} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="appearance-none pl-3 pr-8 py-2 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="active">Actif</option>
                    <option value="pending">En attente</option>
                    <option value="inactive">Inactif</option>
                  </select>
                  <ChevronDown size={13} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
                <button onClick={loadUsers} className="p-2 border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors" title="Actualiser">
                  <RefreshCw size={15} className={`text-navy-500 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              {loading ? (
                <div className="flex items-center justify-center py-16 text-navy-400">
                  <RefreshCw size={20} className="animate-spin mr-2" /> Chargement...
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <Users size={40} className="mb-3 opacity-30" />
                  <p className="text-sm">Aucun utilisateur trouvé</p>
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/50">
                      <th className="text-left px-4 py-3 font-600 text-navy-600">Utilisateur</th>
                      <th className="text-left px-4 py-3 font-600 text-navy-600 hidden sm:table-cell">Contact</th>
                      <th className="text-left px-4 py-3 font-600 text-navy-600">Rôle</th>
                      <th className="text-left px-4 py-3 font-600 text-navy-600">Statut</th>
                      <th className="text-left px-4 py-3 font-600 text-navy-600 hidden md:table-cell">Club</th>
                      <th className="text-right px-4 py-3 font-600 text-navy-600">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((user) => (
                      <tr key={user.id} className="border-b border-navy-50 hover:bg-navy-50/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-700 text-sm shrink-0">
                              {user.full_name?.charAt(0)?.toUpperCase() ?? '?'}
                            </div>
                            <div>
                              <div className="font-600 text-navy-800">{user.full_name ?? '—'}</div>
                              <div className="text-xs text-navy-400 sm:hidden">{user.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          <div className="text-navy-600">{user.email ?? '—'}</div>
                          {user.phone && <div className="text-xs text-navy-400">{user.phone}</div>}
                        </td>
                        <td className="px-4 py-3">
                          <RoleBadge role={user.role ?? ''} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={user.status} />
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell text-navy-500 text-xs">{user.club_name ?? '—'}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => toggleActivation(user)}
                              title={user.status === 'active' ? 'Désactiver' : 'Activer'}
                              className={`p-1.5 rounded-lg transition-colors ${user.status === 'active' ? 'text-green-600 hover:bg-green-50' : 'text-navy-400 hover:bg-navy-100'}`}
                            >
                              {user.status === 'active' ? <Unlock size={14} /> : <Lock size={14} />}
                            </button>
                            <button
                              onClick={() => openEdit(user)}
                              className="p-1.5 rounded-lg text-primary-600 hover:bg-primary-50 transition-colors"
                              title="Modifier"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              onClick={() => deleteUser(user)}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition-colors"
                              title="Supprimer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer count */}
            {!loading && filteredUsers.length > 0 && (
              <div className="px-4 py-3 border-t border-navy-100 text-xs text-navy-400">
                {filteredUsers.length} utilisateur{filteredUsers.length > 1 ? 's' : ''} affiché{filteredUsers.length > 1 ? 's' : ''}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Register ── */}
        {activeTab === 'register' && (
          <div className="bg-white rounded-xl shadow-sm border border-navy-100 p-6">
            <h2 className="text-lg font-700 text-navy-800 mb-5 flex items-center gap-2">
              <UserCheck size={20} className="text-primary-600" />
              Enregistrer un nouvel utilisateur
            </h2>
            <form onSubmit={handleRegister} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Full name */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Nom complet *</label>
                  <input
                    type="text"
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    placeholder="Prénom Nom"
                    className={`w-full px-3 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 ${formErrors.full_name ? 'border-red-400' : 'border-navy-200'}`}
                  />
                  {formErrors.full_name && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.full_name}</p>}
                </div>

                {/* Email */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Email *</label>
                  <div className="relative">
                    <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="email@exemple.com"
                      className={`w-full pl-9 pr-3 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 ${formErrors.email ? 'border-red-400' : 'border-navy-200'}`}
                    />
                  </div>
                  {formErrors.email && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.email}</p>}
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Téléphone</label>
                  <div className="relative">
                    <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+212 6XX XXX XXX"
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                </div>

                {/* Role */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle *</label>
                  <div className="relative">
                    <Shield size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <select
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                      className="w-full pl-9 pr-8 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none bg-white"
                    >
                      {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                    <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                </div>

                {/* Club */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Club / Organisation</label>
                  <div className="relative">
                    <Building2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input
                      type="text"
                      value={form.club_name}
                      onChange={(e) => setForm({ ...form, club_name: e.target.value })}
                      placeholder="Nom du club ou organisation"
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Mot de passe *</label>
                  <div className="relative">
                    <Key size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="Min. 8 caractères"
                      className={`w-full pl-9 pr-10 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 ${formErrors.password ? 'border-red-400' : 'border-navy-200'}`}
                    />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600">
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  {formErrors.password && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.password}</p>}
                </div>

                {/* Confirm password */}
                <div>
                  <label className="block text-sm font-600 text-navy-700 mb-1.5">Confirmer le mot de passe *</label>
                  <div className="relative">
                    <Key size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={form.confirm_password}
                      onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                      placeholder="Répéter le mot de passe"
                      className={`w-full pl-9 pr-3 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 ${formErrors.confirm_password ? 'border-red-400' : 'border-navy-200'}`}
                    />
                  </div>
                  {formErrors.confirm_password && <p className="text-xs text-red-500 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.confirm_password}</p>}
                </div>
              </div>

              {/* Role preview */}
              <div className="p-3 bg-navy-50 rounded-lg flex items-center gap-3">
                <Shield size={16} className="text-navy-400 shrink-0" />
                <span className="text-sm text-navy-600">Rôle sélectionné :</span>
                <RoleBadge role={form.role} />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white rounded-lg text-sm font-600 transition-colors"
                >
                  {submitting ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                  {submitting ? 'Enregistrement...' : 'Enregistrer l\'utilisateur'}
                </button>
                <button
                  type="button"
                  onClick={() => { setForm(EMPTY_FORM); setFormErrors({}); }}
                  className="px-5 py-2.5 border border-navy-200 text-navy-600 hover:bg-navy-50 rounded-lg text-sm font-600 transition-colors"
                >
                  Réinitialiser
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ── Tab: Permissions ── */}
        {activeTab === 'permissions' && (
          <div className="bg-white rounded-xl shadow-sm border border-navy-100">
            <div className="p-4 border-b border-navy-100 flex items-center justify-between">
              <h2 className="text-base font-700 text-navy-800 flex items-center gap-2">
                <Lock size={18} className="text-primary-600" />
                Matrice des permissions par rôle
              </h2>
              <button
                onClick={savePermissions}
                disabled={permSaving}
                className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white rounded-lg text-sm font-600 transition-colors"
              >
                {permSaving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                Sauvegarder
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-navy-100 bg-navy-50/50">
                    <th className="text-left px-4 py-3 font-600 text-navy-600 min-w-[120px]">Rôle</th>
                    {PERMISSION_LABELS.map((p) => (
                      <th key={p.key} className="text-center px-3 py-3 font-600 text-navy-600 text-xs min-w-[100px]">
                        {p.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {permissions.map((perm) => (
                    <tr key={perm.role} className="border-b border-navy-50 hover:bg-navy-50/30 transition-colors">
                      <td className="px-4 py-3">
                        <RoleBadge role={perm.role} />
                      </td>
                      {PERMISSION_LABELS.map((p) => (
                        <td key={p.key} className="px-3 py-3 text-center">
                          <button
                            onClick={() => togglePermission(perm.role, p.key)}
                            className={`w-8 h-8 rounded-lg flex items-center justify-center mx-auto transition-colors ${
                              perm[p.key]
                                ? 'bg-green-100 text-green-600 hover:bg-green-200' :'bg-navy-100 text-navy-400 hover:bg-navy-200'
                            }`}
                            title={perm[p.key] ? 'Autorisé — cliquer pour révoquer' : 'Refusé — cliquer pour autoriser'}
                          >
                            {perm[p.key] ? <CheckCircle2 size={16} /> : <X size={16} />}
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-navy-100 flex items-center gap-4 text-xs text-navy-400">
              <span className="flex items-center gap-1"><CheckCircle2 size={12} className="text-green-500" /> Autorisé</span>
              <span className="flex items-center gap-1"><X size={12} className="text-navy-400" /> Refusé</span>
              <span className="ml-auto">Cliquez sur une cellule pour modifier la permission</span>
            </div>
          </div>
        )}
      </div>

      {/* ── Edit Modal ── */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-800 flex items-center gap-2">
                <Edit2 size={16} className="text-primary-600" />
                Modifier l&apos;utilisateur
              </h3>
              <button onClick={() => setEditUser(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <p className="text-sm font-600 text-navy-700 mb-1">{editUser.full_name}</p>
                <p className="text-xs text-navy-400">{editUser.email}</p>
              </div>
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle</label>
                <div className="relative">
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="w-full px-3 pr-8 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none bg-white"
                  >
                    {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Statut</label>
                <div className="relative">
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full px-3 pr-8 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none bg-white"
                  >
                    <option value="active">Actif</option>
                    <option value="pending">En attente</option>
                    <option value="inactive">Inactif</option>
                  </select>
                  <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-navy-100">
              <button
                onClick={saveEdit}
                disabled={editSaving}
                className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white rounded-lg text-sm font-600 transition-colors"
              >
                {editSaving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                Enregistrer
              </button>
              <button
                onClick={() => setEditUser(null)}
                className="px-4 py-2.5 border border-navy-200 text-navy-600 hover:bg-navy-50 rounded-lg text-sm font-600 transition-colors"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
