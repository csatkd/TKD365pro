'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { Users, Shield, Search, RefreshCw, X, Check, UserCheck, UserX, Edit3, Lock, Unlock, Settings2, CheckCircle2, XCircle, MoreVertical, Building2, Trophy, Database, FileText, BarChart3, Bell, Key, Info, Save, RotateCcw,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  tkdCode: string | null;
  role: FederationRole;
  isActive: boolean;
  isSuperAdmin: boolean;
  clubId: string | null;
  ligueId: string | null;
  createdAt: string;
}

interface AccessOverride {
  id: string;
  userId: string;
  module: string;
  canView: boolean;
  canEdit: boolean;
  canDelete: boolean;
  grantedBy: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface RolePermission {
  role: FederationRole;
  canManageUsers: boolean;
  canManageCompetitions: boolean;
  canManageClubs: boolean;
  canViewReports: boolean;
  canManageFinances: boolean;
  canManageContent: boolean;
  canManageRoles: boolean;
}

type ViewMode = 'users' | 'permissions' | 'access';

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_OPTIONS: { value: FederationRole; label: string; color: string; bg: string }[] = [
  { value: 'federation', label: 'Admin Fédération', color: 'text-primary-700', bg: 'bg-primary-50 border-primary-200' },
  { value: 'ligue', label: 'Admin Ligue', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  { value: 'club', label: 'Gestionnaire Club', color: 'text-secondary-700', bg: 'bg-secondary-50 border-secondary-200' },
  { value: 'coach', label: 'Coach', color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200' },
  { value: 'arbitre', label: 'Arbitre', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  { value: 'maitre', label: 'Maître', color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
  { value: 'athlete', label: 'Athlète', color: 'text-navy-700', bg: 'bg-navy-50 border-navy-200' },
];

const DATA_MODULES = [
  { key: 'competitions', label: 'Compétitions', icon: <Trophy size={14} /> },
  { key: 'athletes', label: 'Athlètes', icon: <Users size={14} /> },
  { key: 'clubs', label: 'Clubs & Ligues', icon: <Building2 size={14} /> },
  { key: 'reports', label: 'Rapports & Analytics', icon: <BarChart3 size={14} /> },
  { key: 'documents', label: 'Documents', icon: <FileText size={14} /> },
  { key: 'finances', label: 'Finances', icon: <Database size={14} /> },
  { key: 'notifications', label: 'Notifications', icon: <Bell size={14} /> },
  { key: 'settings', label: 'Paramètres', icon: <Settings2 size={14} /> },
];

const PERMISSION_COLS = [
  { key: 'can_manage_users', label: 'Utilisateurs' },
  { key: 'can_manage_competitions', label: 'Compétitions' },
  { key: 'can_manage_clubs', label: 'Clubs' },
  { key: 'can_view_reports', label: 'Rapports' },
  { key: 'can_manage_finances', label: 'Finances' },
  { key: 'can_manage_content', label: 'Contenu' },
  { key: 'can_manage_roles', label: 'Rôles' },
];

function getRoleOption(role: FederationRole) {
  return ROLE_OPTIONS.find((r) => r.value === role) ?? ROLE_OPTIONS[6];
}

// ─── Edit User Modal ──────────────────────────────────────────────────────────

interface EditUserModalProps {
  user: UserAccount;
  onClose: () => void;
  onSuccess: () => void;
}

function EditUserModal({ user, onClose, onSuccess }: EditUserModalProps) {
  const [role, setRole] = useState<FederationRole>(user.role);
  const [isActive, setIsActive] = useState(user.isActive);
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();

  const handleSave = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ role, is_active: isActive })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success(`Compte de ${user.fullName} mis à jour`);
      setTimeout(() => { onSuccess(); onClose(); }, 900);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setLoading(false);
    }
  };

  const ro = getRoleOption(role);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
              <Edit3 size={16} className="text-white" />
            </div>
            <div>
              <h2 className="text-sm font-700 text-navy-900">Modifier le compte</h2>
              <p className="text-xs text-navy-400">{user.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* User info */}
          <div className="flex items-center gap-3 p-3.5 bg-navy-50 rounded-xl">
            <div className="w-10 h-10 rounded-full gradient-orange flex items-center justify-center text-white font-700 text-sm shrink-0">
              {user.fullName.charAt(0).toUpperCase()}
            </div>
            <div>
              <p className="font-600 text-navy-800 text-sm">{user.fullName}</p>
              <p className="text-xs text-navy-400">{user.tkdCode ? `Code: ${user.tkdCode}` : 'Aucun code TKD'}</p>
            </div>
          </div>

          {/* Role */}
          <div>
            <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-2">Rôle assigné</label>
            <div className="grid grid-cols-2 gap-2">
              {ROLE_OPTIONS.map((r) => (
                <button
                  key={r.value}
                  onClick={() => setRole(r.value)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-600 transition-all ${
                    role === r.value
                      ? `${r.bg} ${r.color} ring-2 ring-offset-1 ring-primary-300`
                      : 'border-navy-200 text-navy-500 hover:bg-navy-50'
                  }`}
                >
                  <Shield size={12} />
                  {r.label}
                  {role === r.value && <Check size={11} className="ml-auto" />}
                </button>
              ))}
            </div>
          </div>

          {/* Status */}
          <div>
            <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-2">Statut du compte</label>
            <div className="flex gap-3">
              <button
                onClick={() => setIsActive(true)}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm font-600 transition-all ${
                  isActive ? 'bg-green-50 border-green-300 text-green-700 ring-2 ring-offset-1 ring-green-200' : 'border-navy-200 text-navy-500 hover:bg-navy-50'
                }`}
              >
                <UserCheck size={14} />
                Actif
              </button>
              <button
                onClick={() => setIsActive(false)}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm font-600 transition-all ${
                  !isActive ? 'bg-red-50 border-red-300 text-red-600 ring-2 ring-offset-1 ring-red-200' : 'border-navy-200 text-navy-500 hover:bg-navy-50'
                }`}
              >
                <UserX size={14} />
                Inactif
              </button>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              onClick={handleSave}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {loading ? 'Sauvegarde...' : 'Enregistrer'}
            </button>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Access Override Modal ────────────────────────────────────────────────────

interface AccessModalProps {
  user: UserAccount;
  overrides: AccessOverride[];
  onClose: () => void;
  onSuccess: () => void;
}

function AccessModal({ user, overrides, onClose, onSuccess }: AccessModalProps) {
  const [permissions, setPermissions] = useState<Record<string, { view: boolean; edit: boolean; del: boolean }>>(
    () => {
      const init: Record<string, { view: boolean; edit: boolean; del: boolean }> = {};
      DATA_MODULES.forEach((m) => {
        const ov = overrides.find((o) => o.module === m.key);
        init[m.key] = { view: ov?.canView ?? false, edit: ov?.canEdit ?? false, del: ov?.canDelete ?? false };
      });
      return init;
    }
  );
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();
  const { profile } = useAuth();

  const toggle = (module: string, perm: 'view' | 'edit' | 'del') => {
    setPermissions((prev) => ({
      ...prev,
      [module]: { ...prev[module], [perm]: !prev[module][perm] },
    }));
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      // Delete existing overrides for this user
      await supabase.from('user_access_overrides').delete().eq('user_id', user.id);
      // Insert new overrides for modules with any permission set
      const toInsert = DATA_MODULES
        .filter((m) => permissions[m.key].view || permissions[m.key].edit || permissions[m.key].del)
        .map((m) => ({
          user_id: user.id,
          module: m.key,
          can_view: permissions[m.key].view,
          can_edit: permissions[m.key].edit,
          can_delete: permissions[m.key].del,
          granted_by: profile?.id ?? null,
        }));
      if (toInsert.length > 0) {
        const { error: dbErr } = await supabase.from('user_access_overrides').insert(toInsert);
        if (dbErr) throw dbErr;
      }
      success(`Permissions mises à jour pour ${user.fullName}`);
      setTimeout(() => { onSuccess(); onClose(); }, 900);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour des permissions.');
    } finally {
      setLoading(false);
    }
  };

  const resetAll = () => {
    const reset: Record<string, { view: boolean; edit: boolean; del: boolean }> = {};
    DATA_MODULES.forEach((m) => { reset[m.key] = { view: false, edit: false, del: false }; });
    setPermissions(reset);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center">
              <Key size={16} className="text-blue-600" />
            </div>
            <div>
              <h2 className="text-sm font-700 text-navy-900">Contrôle d&apos;accès</h2>
              <p className="text-xs text-navy-400">{user.fullName} · {getRoleOption(user.role).label}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Info banner */}
        <div className="mx-6 mt-4 flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl shrink-0">
          <Info size={14} className="text-amber-600 mt-0.5 shrink-0" />
          <p className="text-xs text-amber-700">Ces permissions s&apos;appliquent en supplément du rôle de base. Elles permettent d&apos;accorder ou restreindre l&apos;accès à des modules spécifiques.</p>
        </div>

        {/* Permissions grid */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="space-y-2">
            {/* Header row */}
            <div className="grid grid-cols-[1fr_80px_80px_80px] gap-2 px-3 pb-1">
              <span className="text-xs font-700 text-navy-500 uppercase tracking-wide">Module</span>
              <span className="text-xs font-700 text-navy-500 uppercase tracking-wide text-center">Voir</span>
              <span className="text-xs font-700 text-navy-500 uppercase tracking-wide text-center">Éditer</span>
              <span className="text-xs font-700 text-navy-500 uppercase tracking-wide text-center">Suppr.</span>
            </div>
            {DATA_MODULES.map((m) => {
              const p = permissions[m.key];
              const hasAny = p.view || p.edit || p.del;
              return (
                <div
                  key={m.key}
                  className={`grid grid-cols-[1fr_80px_80px_80px] gap-2 items-center px-3 py-2.5 rounded-xl border transition-all ${
                    hasAny ? 'bg-primary-50/60 border-primary-200' : 'bg-navy-50/40 border-navy-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={hasAny ? 'text-primary-600' : 'text-navy-400'}>{m.icon}</span>
                    <span className={`text-sm font-600 ${hasAny ? 'text-navy-800' : 'text-navy-500'}`}>{m.label}</span>
                  </div>
                  {(['view', 'edit', 'del'] as const).map((perm) => (
                    <div key={perm} className="flex justify-center">
                      <button
                        onClick={() => toggle(m.key, perm)}
                        className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-all ${
                          p[perm]
                            ? 'bg-primary-500 border-primary-500 text-white' :'border-navy-200 bg-white hover:border-primary-300'
                        }`}
                      >
                        {p[perm] && <Check size={12} />}
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-navy-100 shrink-0">
          <button
            onClick={resetAll}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-500 hover:bg-navy-50 transition-colors"
          >
            <RotateCcw size={13} />
            Réinitialiser
          </button>
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
          >
            {loading ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {loading ? 'Sauvegarde...' : 'Appliquer'}
          </button>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationAdminUsersPage() {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [overrides, setOverrides] = useState<AccessOverride[]>([]);
  const [rolePerms, setRolePerms] = useState<RolePermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<FederationRole | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('users');
  const [editUser, setEditUser] = useState<UserAccount | null>(null);
  const [accessUser, setAccessUser] = useState<UserAccount | null>(null);
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, overridesRes, rolePermsRes] = await Promise.all([
        supabase
          .from('user_profiles')
          .select('id, email, full_name, tkd_code, role, is_active, is_super_admin, club_id, ligue_id, created_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('user_access_overrides')
          .select('id, user_id, module, can_view, can_edit, can_delete, granted_by, expires_at, created_at'),
        supabase
          .from('role_permissions')
          .select('role, can_manage_users, can_manage_competitions, can_manage_clubs, can_view_reports, can_manage_finances, can_manage_content, can_manage_roles'),
      ]);

      if (usersRes.data) {
        setUsers(usersRes.data.map((u: any) => ({
          id: u.id,
          email: u.email,
          fullName: u.full_name,
          tkdCode: u.tkd_code,
          role: u.role as FederationRole,
          isActive: u.is_active,
          isSuperAdmin: u.is_super_admin ?? false,
          clubId: u.club_id,
          ligueId: u.ligue_id,
          createdAt: u.created_at,
        })));
      }
      if (overridesRes.data) {
        setOverrides(overridesRes.data.map((o: any) => ({
          id: o.id,
          userId: o.user_id,
          module: o.module,
          canView: o.can_view,
          canEdit: o.can_edit,
          canDelete: o.can_delete,
          grantedBy: o.granted_by,
          expiresAt: o.expires_at,
          createdAt: o.created_at,
        })));
      }
      if (rolePermsRes.data) {
        setRolePerms(rolePermsRes.data.map((r: any) => ({
          role: r.role as FederationRole,
          canManageUsers: r.can_manage_users,
          canManageCompetitions: r.can_manage_competitions,
          canManageClubs: r.can_manage_clubs,
          canViewReports: r.can_view_reports,
          canManageFinances: r.can_manage_finances,
          canManageContent: r.can_manage_content,
          canManageRoles: r.can_manage_roles,
        })));
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleToggleActive = async (user: UserAccount) => {
    setActionMenuId(null);
    try {
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ is_active: !user.isActive })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success(user.isActive ? `${user.fullName} désactivé(e)` : `${user.fullName} activé(e)`);
      await loadData();
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour.');
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase();
    const matchSearch = !search
      || u.fullName.toLowerCase().includes(q)
      || u.email.toLowerCase().includes(q)
      || (u.tkdCode || '').toLowerCase().includes(q);
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    const matchStatus = statusFilter === 'all'
      || (statusFilter === 'active' && u.isActive)
      || (statusFilter === 'inactive' && !u.isActive);
    return matchSearch && matchRole && matchStatus;
  });

  const kpis = [
    { label: 'Total comptes', value: users.length, icon: <Users size={17} />, color: 'text-primary-600', bg: 'bg-primary-50' },
    { label: 'Actifs', value: users.filter((u) => u.isActive).length, icon: <UserCheck size={17} />, color: 'text-green-600', bg: 'bg-green-50' },
    { label: 'Inactifs', value: users.filter((u) => !u.isActive).length, icon: <UserX size={17} />, color: 'text-red-500', bg: 'bg-red-50' },
    { label: 'Admins fédération', value: users.filter((u) => u.role === 'federation').length, icon: <Shield size={17} />, color: 'text-amber-600', bg: 'bg-amber-50' },
    { label: 'Coachs', value: users.filter((u) => u.role === 'coach').length, icon: <Trophy size={17} />, color: 'text-purple-600', bg: 'bg-purple-50' },
    { label: 'Gestionnaires club', value: users.filter((u) => u.role === 'club').length, icon: <Building2 size={17} />, color: 'text-secondary-600', bg: 'bg-secondary-50' },
  ];

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });

  const getUserOverrideCount = (userId: string) =>
    overrides.filter((o) => o.userId === userId).length;

  return (
    <div className="min-h-screen bg-gradient-to-br from-navy-50 via-white to-primary-50/20">
      <TopBar />
      <main className="max-w-screen-xl mx-auto px-4 lg:px-8 py-8">

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-8 h-8 rounded-xl gradient-orange flex items-center justify-center">
                <Shield size={16} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Gestion des comptes & accès</h1>
            </div>
            <p className="text-sm text-navy-500 ml-10.5">Gérer les comptes utilisateurs, assigner les rôles et contrôler les permissions d&apos;accès</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => loadData()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
          {kpis.map((kpi, i) => (
            <div key={i} className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow-sm">
              <div className={`w-8 h-8 rounded-xl ${kpi.bg} flex items-center justify-center mb-2.5 ${kpi.color}`}>
                {kpi.icon}
              </div>
              <p className="text-xl font-800 text-navy-900">{loading ? '—' : kpi.value}</p>
              <p className="text-xs text-navy-400 mt-0.5 leading-tight">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* View Mode Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="flex items-center gap-1 px-4 pt-4 border-b border-navy-100">
            {([
              { key: 'users' as ViewMode, label: 'Comptes utilisateurs', icon: <Users size={14} /> },
              { key: 'permissions' as ViewMode, label: 'Matrice des rôles', icon: <Shield size={14} /> },
              { key: 'access' as ViewMode, label: 'Accès par module', icon: <Key size={14} /> },
            ]).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setViewMode(tab.key)}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-600 rounded-t-lg border-b-2 transition-all -mb-px ${
                  viewMode === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {/* ── USERS TAB ── */}
          {viewMode === 'users' && (
            <>
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-navy-50">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher par nom, email, code TKD..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-200 transition-all"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as FederationRole | 'all')}
                  className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-200 bg-white transition-all"
                >
                  <option value="all">Tous les rôles</option>
                  {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                  className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-200 bg-white transition-all"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="active">Actifs</option>
                  <option value="inactive">Inactifs</option>
                </select>
              </div>

              {/* Table */}
              <div className="overflow-x-auto">
                {loading ? (
                  <div className="p-10 flex items-center justify-center gap-2">
                    <RefreshCw size={18} className="animate-spin text-primary-400" />
                    <span className="text-sm text-navy-400">Chargement des comptes...</span>
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="p-14 text-center">
                    <Users size={40} className="mx-auto text-navy-200 mb-3" />
                    <p className="text-sm text-navy-400 font-500">Aucun compte trouvé</p>
                    <p className="text-xs text-navy-300 mt-1">Modifiez vos filtres de recherche</p>
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50/50">
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Utilisateur</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Code TKD</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Accès spéciaux</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Inscrit le</th>
                        <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredUsers.map((user) => {
                        const ro = getRoleOption(user.role);
                        const overrideCount = getUserOverrideCount(user.id);
                        return (
                          <tr key={user.id} className="hover:bg-navy-50/40 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                                  {user.fullName.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-600 text-navy-800 leading-tight">{user.fullName}</p>
                                    {user.isSuperAdmin && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-700 bg-amber-100 text-amber-700">SA</span>
                                    )}
                                  </div>
                                  <p className="text-xs text-navy-400">{user.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 border ${ro.bg} ${ro.color}`}>
                                <Shield size={10} />
                                {ro.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              <span className="font-mono text-xs text-navy-500 bg-navy-50 px-2 py-0.5 rounded-lg">
                                {user.tkdCode || '—'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 border ${
                                user.isActive
                                  ? 'bg-green-50 text-green-700 border-green-200' :'bg-red-50 text-red-600 border-red-200'
                              }`}>
                                {user.isActive ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                                {user.isActive ? 'Actif' : 'Inactif'}
                              </span>
                            </td>
                            <td className="px-4 py-3 hidden lg:table-cell">
                              {overrideCount > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 bg-blue-50 text-blue-700 border border-blue-200">
                                  <Key size={10} />
                                  {overrideCount} module{overrideCount > 1 ? 's' : ''}
                                </span>
                              ) : (
                                <span className="text-xs text-navy-300">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 hidden lg:table-cell text-xs text-navy-400">
                              {formatDate(user.createdAt)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="relative inline-block">
                                <button
                                  onClick={() => setActionMenuId(actionMenuId === user.id ? null : user.id)}
                                  className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                                >
                                  <MoreVertical size={15} />
                                </button>
                                {actionMenuId === user.id && (
                                  <div className="absolute right-0 top-full mt-1 w-52 bg-white rounded-xl border border-navy-200 shadow-lg z-20">
                                    <button
                                      onClick={() => { setEditUser(user); setActionMenuId(null); }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-navy-600 hover:bg-navy-50 transition-colors rounded-t-xl"
                                    >
                                      <Edit3 size={13} />
                                      Modifier rôle & statut
                                    </button>
                                    <button
                                      onClick={() => { setAccessUser(user); setActionMenuId(null); }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-blue-600 hover:bg-blue-50 transition-colors"
                                    >
                                      <Key size={13} />
                                      Contrôle d&apos;accès
                                    </button>
                                    <div className="border-t border-navy-100 my-0.5" />
                                    <button
                                      onClick={() => handleToggleActive(user)}
                                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm transition-colors rounded-b-xl ${
                                        user.isActive
                                          ? 'text-red-600 hover:bg-red-50' :'text-green-600 hover:bg-green-50'
                                      }`}
                                    >
                                      {user.isActive ? <Lock size={13} /> : <Unlock size={13} />}
                                      {user.isActive ? 'Désactiver le compte' : 'Activer le compte'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Footer count */}
              {!loading && filteredUsers.length > 0 && (
                <div className="px-4 py-3 border-t border-navy-50 flex items-center justify-between">
                  <p className="text-xs text-navy-400">
                    {filteredUsers.length} compte{filteredUsers.length > 1 ? 's' : ''} affiché{filteredUsers.length > 1 ? 's' : ''}
                    {users.length !== filteredUsers.length && ` sur ${users.length}`}
                  </p>
                </div>
              )}
            </>
          )}

          {/* ── PERMISSIONS TAB ── */}
          {viewMode === 'permissions' && (
            <div className="p-4">
              <div className="mb-4 flex items-start gap-2.5 p-3 bg-navy-50 border border-navy-200 rounded-xl">
                <Info size={14} className="text-navy-500 mt-0.5 shrink-0" />
                <p className="text-xs text-navy-600">La matrice ci-dessous présente les permissions par défaut associées à chaque rôle. Ces permissions s&apos;appliquent à tous les utilisateurs ayant ce rôle, sauf override individuel.</p>
              </div>
              {loading ? (
                <div className="p-10 flex items-center justify-center gap-2">
                  <RefreshCw size={18} className="animate-spin text-primary-400" />
                  <span className="text-sm text-navy-400">Chargement...</span>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-navy-100">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50/80 border-b border-navy-100">
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-600 uppercase tracking-wide">Rôle</th>
                        {PERMISSION_COLS.map((col) => (
                          <th key={col.key} className="text-center px-3 py-3 text-xs font-700 text-navy-600 uppercase tracking-wide whitespace-nowrap">
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {ROLE_OPTIONS.map((ro) => {
                        const perm = rolePerms.find((p) => p.role === ro.value);
                        const permValues = perm ? [
                          perm.canManageUsers,
                          perm.canManageCompetitions,
                          perm.canManageClubs,
                          perm.canViewReports,
                          perm.canManageFinances,
                          perm.canManageContent,
                          perm.canManageRoles,
                        ] : Array(7).fill(false);
                        return (
                          <tr key={ro.value} className="hover:bg-navy-50/40 transition-colors">
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-600 border ${ro.bg} ${ro.color}`}>
                                <Shield size={10} />
                                {ro.label}
                              </span>
                            </td>
                            {permValues.map((val, idx) => (
                              <td key={idx} className="px-3 py-3 text-center">
                                {val ? (
                                  <div className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-green-100">
                                    <Check size={12} className="text-green-600" />
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-navy-100">
                                    <X size={11} className="text-navy-400" />
                                  </div>
                                )}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── ACCESS TAB ── */}
          {viewMode === 'access' && (
            <div className="p-4">
              <div className="mb-4 flex items-start gap-2.5 p-3 bg-blue-50 border border-blue-200 rounded-xl">
                <Key size={14} className="text-blue-600 mt-0.5 shrink-0" />
                <p className="text-xs text-blue-700">Les overrides d&apos;accès permettent d&apos;accorder des permissions supplémentaires à des utilisateurs spécifiques, indépendamment de leur rôle de base.</p>
              </div>
              {loading ? (
                <div className="p-10 flex items-center justify-center gap-2">
                  <RefreshCw size={18} className="animate-spin text-primary-400" />
                  <span className="text-sm text-navy-400">Chargement...</span>
                </div>
              ) : overrides.length === 0 ? (
                <div className="p-14 text-center">
                  <Key size={40} className="mx-auto text-navy-200 mb-3" />
                  <p className="text-sm text-navy-400 font-500">Aucun override d&apos;accès configuré</p>
                  <p className="text-xs text-navy-300 mt-1">Utilisez le menu Actions d&apos;un utilisateur pour configurer ses accès</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {users
                    .filter((u) => overrides.some((o) => o.userId === u.id))
                    .map((user) => {
                      const userOverrides = overrides.filter((o) => o.userId === user.id);
                      const ro = getRoleOption(user.role);
                      return (
                        <div key={user.id} className="bg-white border border-navy-100 rounded-xl overflow-hidden">
                          <div className="flex items-center justify-between px-4 py-3 bg-navy-50/50 border-b border-navy-100">
                            <div className="flex items-center gap-3">
                              <div className="w-7 h-7 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                                {user.fullName.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <p className="text-sm font-600 text-navy-800">{user.fullName}</p>
                                <p className="text-xs text-navy-400">{user.email}</p>
                              </div>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-600 border ${ro.bg} ${ro.color}`}>
                                <Shield size={9} />
                                {ro.label}
                              </span>
                            </div>
                            <button
                              onClick={() => { setAccessUser(user); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-xs font-600 text-navy-600 hover:bg-white transition-colors"
                            >
                              <Edit3 size={11} />
                              Modifier
                            </button>
                          </div>
                          <div className="p-3 flex flex-wrap gap-2">
                            {userOverrides.map((ov) => {
                              const mod = DATA_MODULES.find((m) => m.key === ov.module);
                              return (
                                <div key={ov.id} className="flex items-center gap-2 px-3 py-1.5 bg-primary-50 border border-primary-200 rounded-lg">
                                  <span className="text-primary-600">{mod?.icon}</span>
                                  <span className="text-xs font-600 text-primary-700">{mod?.label || ov.module}</span>
                                  <div className="flex items-center gap-1 ml-1">
                                    {ov.canView && <span className="text-[10px] px-1 py-0.5 bg-green-100 text-green-700 rounded font-600">V</span>}
                                    {ov.canEdit && <span className="text-[10px] px-1 py-0.5 bg-blue-100 text-blue-700 rounded font-600">E</span>}
                                    {ov.canDelete && <span className="text-[10px] px-1 py-0.5 bg-red-100 text-red-700 rounded font-600">D</span>}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Modals */}
      {editUser && (
        <EditUserModal
          user={editUser}
          onClose={() => setEditUser(null)}
          onSuccess={loadData}
        />
      )}
      {accessUser && (
        <AccessModal
          user={accessUser}
          overrides={overrides.filter((o) => o.userId === accessUser.id)}
          onClose={() => setAccessUser(null)}
          onSuccess={loadData}
        />
      )}

      {/* Click outside to close action menus */}
      {actionMenuId && (
        <div className="fixed inset-0 z-10" onClick={() => setActionMenuId(null)} />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
