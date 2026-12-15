'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { Shield, Users, Search, RefreshCw, Plus, Edit2, Trash2, X, Save, CheckCircle2, Ban, ToggleLeft, ToggleRight, Lock, Crown, UserCog, ChevronDown, ChevronUp, AlertCircle, Building2, UserCheck, Key, Activity } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type FedRole = 'federation' | 'ligue' | 'club' | 'coach' | 'arbitre' | 'maitre' | 'athlete';

interface StaffAccount {
  id: string;
  email: string;
  full_name: string;
  tkd_code: string | null;
  role: FedRole;
  phone: string | null;
  club_id: string | null;
  ligue_id: string | null;
  is_active: boolean;
  is_super_admin: boolean;
  is_admin: boolean;
  permission_overrides: PermissionOverride[];
  created_at: string;
  updated_at: string;
}

interface PermissionOverride {
  key: string;
  granted: boolean;
  reason?: string;
}

interface RolePermission {
  id: string;
  role: FedRole;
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

type PermKey = keyof Omit<RolePermission, 'id' | 'role' | 'description' | 'updated_at'>;

interface StaffFormData {
  email: string;
  full_name: string;
  tkd_code: string;
  role: FedRole;
  phone: string;
  is_active: boolean;
  is_admin: boolean;
}

type AdminTab = 'accounts' | 'roles' | 'overrides';

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLES: { value: FedRole; label: string; color: string; icon: React.ReactNode }[] = [
  { value: 'federation', label: 'Fédération', color: 'bg-orange-100 text-orange-700 border-orange-200', icon: <Crown size={12} /> },
  { value: 'ligue', label: 'Ligue', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: <Building2 size={12} /> },
  { value: 'club', label: 'Club', color: 'bg-green-100 text-green-700 border-green-200', icon: <Shield size={12} /> },
  { value: 'arbitre', label: 'Arbitre', color: 'bg-amber-100 text-amber-700 border-amber-200', icon: <UserCheck size={12} /> },
  { value: 'coach', label: 'Coach', color: 'bg-purple-100 text-purple-700 border-purple-200', icon: <UserCog size={12} /> },
  { value: 'maitre', label: 'Maître', color: 'bg-red-100 text-red-700 border-red-200', icon: <Key size={12} /> },
  { value: 'athlete', label: 'Athlète', color: 'bg-navy-100 text-navy-700 border-navy-200', icon: <Activity size={12} /> },
];

const PERM_LABELS: { key: PermKey; label: string; category: string }[] = [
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

const PERM_CATEGORIES = ['Administration', 'Compétitions', 'Athlètes & Grades', 'Données'];

function getRoleConfig(role: FedRole) {
  return ROLES.find(r => r.value === role) || ROLES[0];
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

const emptyForm = (): StaffFormData => ({
  email: '',
  full_name: '',
  tkd_code: '',
  role: 'club',
  phone: '',
  is_active: true,
  is_admin: false,
});

// ─── Permission Toggle ─────────────────────────────────────────────────────────

function PermToggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      onClick={() => !disabled && onChange(!value)}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus:outline-none ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${value ? 'bg-primary-500' : 'bg-navy-200'}`}
    >
      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ${value ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
    </button>
  );
}

// ─── Staff Form Modal ──────────────────────────────────────────────────────────

function StaffFormModal({ account, onClose, onSaved }: { account: StaffAccount | null; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<StaffFormData>(
    account
      ? { email: account.email, full_name: account.full_name, tkd_code: account.tkd_code || '', role: account.role, phone: account.phone || '', is_active: account.is_active, is_admin: account.is_admin }
      : emptyForm()
  );

  const set = (k: keyof StaffFormData, v: any) => setForm(prev => ({ ...prev, [k]: v }));

  const handleSave = async () => {
    if (!form.email.trim() || !form.full_name.trim()) {
      toastError('Email et nom complet sont requis.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        email: form.email.trim(),
        full_name: form.full_name.trim(),
        tkd_code: form.tkd_code.trim() || null,
        role: form.role,
        phone: form.phone.trim() || null,
        is_active: form.is_active,
        is_admin: form.is_admin,
        updated_at: new Date().toISOString(),
      };

      if (account) {
        const { error } = await supabase.from('user_profiles').update(payload).eq('id', account.id);
        if (error) throw error;
        success('Compte mis à jour avec succès.');
      } else {
        const { error } = await supabase.from('user_profiles').insert({ ...payload, created_at: new Date().toISOString() });
        if (error) throw error;
        success('Compte créé avec succès.');
      }
      setTimeout(() => { onSaved(); onClose(); }, 800);
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
              <UserCog size={16} className="text-primary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">
              {account ? 'Modifier le compte' : 'Nouveau compte staff'}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Email */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Email *</label>
            <input
              type="email"
              value={form.email}
              onChange={e => set('email', e.target.value)}
              disabled={!!account}
              placeholder="staff@exemple.ci"
              className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 disabled:bg-navy-50 disabled:text-navy-400"
            />
          </div>

          {/* Full Name */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
            <input
              type="text"
              value={form.full_name}
              onChange={e => set('full_name', e.target.value)}
              placeholder="Prénom Nom"
              className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>

          {/* TKD Code + Phone */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Code TKD</label>
              <input
                type="text"
                value={form.tkd_code}
                onChange={e => set('tkd_code', e.target.value)}
                placeholder="TKD-XXXXX"
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
              <input
                type="tel"
                value={form.phone}
                onChange={e => set('phone', e.target.value)}
                placeholder="+225 XX XX XX XX XX"
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
          </div>

          {/* Role */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Rôle *</label>
            <div className="grid grid-cols-2 gap-2">
              {ROLES.map(r => (
                <button
                  key={r.value}
                  onClick={() => set('role', r.value)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-600 transition-all ${form.role === r.value ? r.color + ' ring-2 ring-offset-1 ring-current/30' : 'border-navy-200 text-navy-500 hover:border-navy-300 bg-white'}`}
                >
                  {r.icon}
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="flex items-center gap-6 pt-1">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <PermToggle value={form.is_active} onChange={v => set('is_active', v)} />
              <span className="text-sm font-500 text-navy-700">Compte actif</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <PermToggle value={form.is_admin} onChange={v => set('is_admin', v)} />
              <span className="text-sm font-500 text-navy-700">Admin</span>
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 disabled:opacity-60 transition-colors"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {account ? 'Mettre à jour' : 'Créer le compte'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Accounts Tab ──────────────────────────────────────────────────────────────

function AccountsTab() {
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState<FedRole | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [showModal, setShowModal] = useState(false);
  const [editAccount, setEditAccount] = useState<StaffAccount | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, phone, club_id, ligue_id, is_active, is_super_admin, is_admin, permission_overrides, created_at, updated_at')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setAccounts((data || []) as StaffAccount[]);
    } catch (err: any) {
      toastError(err.message || 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAccounts(); }, [fetchAccounts]);

  const handleToggleActive = async (acc: StaffAccount) => {
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ is_active: !acc.is_active, updated_at: new Date().toISOString() })
        .eq('id', acc.id);
      if (error) throw error;
      success(acc.is_active ? 'Compte désactivé.' : 'Compte activé.');
      fetchAccounts();
    } catch (err: any) {
      toastError(err.message || 'Erreur.');
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('user_profiles').delete().eq('id', deleteId);
      if (error) throw error;
      success('Compte supprimé.');
      setDeleteId(null);
      fetchAccounts();
    } catch (err: any) {
      toastError(err.message || 'Erreur de suppression.');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = accounts.filter(a => {
    const matchSearch = !search || a.full_name?.toLowerCase().includes(search.toLowerCase()) || a.email?.toLowerCase().includes(search.toLowerCase()) || a.tkd_code?.toLowerCase().includes(search.toLowerCase());
    const matchRole = filterRole === 'all' || a.role === filterRole;
    const matchStatus = filterStatus === 'all' || (filterStatus === 'active' ? a.is_active : !a.is_active);
    return matchSearch && matchRole && matchStatus;
  });

  const stats = {
    total: accounts.length,
    active: accounts.filter(a => a.is_active).length,
    admins: accounts.filter(a => a.is_admin || a.is_super_admin).length,
    byRole: ROLES.reduce((acc, r) => ({ ...acc, [r.value]: accounts.filter(a => a.role === r.value).length }), {} as Record<string, number>),
  };

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Total comptes', value: stats.total, color: 'text-navy-700', bg: 'bg-navy-50' },
          { label: 'Comptes actifs', value: stats.active, color: 'text-green-700', bg: 'bg-green-50' },
          { label: 'Administrateurs', value: stats.admins, color: 'text-primary-700', bg: 'bg-primary-50' },
          { label: 'Inactifs', value: stats.total - stats.active, color: 'text-red-700', bg: 'bg-red-50' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} rounded-xl p-3.5`}>
            <p className="text-xs font-500 text-navy-500 mb-0.5">{s.label}</p>
            <p className={`text-2xl font-700 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher par nom, email, code…"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300"
          />
        </div>
        <select
          value={filterRole}
          onChange={e => setFilterRole(e.target.value as any)}
          className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
        >
          <option value="all">Tous les rôles</option>
          {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value as any)}
          className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
        >
          <option value="all">Tous les statuts</option>
          <option value="active">Actifs</option>
          <option value="inactive">Inactifs</option>
        </select>
        <button onClick={fetchAccounts} className="p-2 rounded-xl border border-navy-200 text-navy-500 hover:bg-navy-50 transition-colors">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
        <button
          onClick={() => { setEditAccount(null); setShowModal(true); }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-colors"
        >
          <Plus size={14} />
          Nouveau compte
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <RefreshCw size={20} className="animate-spin text-primary-400" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-navy-400">
          <Users size={32} className="mb-3 opacity-40" />
          <p className="text-sm font-500">Aucun compte trouvé</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(acc => {
            const rc = getRoleConfig(acc.role);
            const isExpanded = expandedId === acc.id;
            return (
              <div key={acc.id} className="bg-white rounded-xl border border-navy-100 overflow-hidden">
                <div className="flex items-center gap-3 px-4 py-3">
                  {/* Avatar */}
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center flex-shrink-0">
                    <span className="text-sm font-700 text-primary-700">{acc.full_name?.charAt(0)?.toUpperCase() || '?'}</span>
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-600 text-navy-900 truncate">{acc.full_name || '—'}</span>
                      {acc.is_super_admin && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700 text-xs font-600 border border-amber-200">
                          <Crown size={10} /> Super Admin
                        </span>
                      )}
                      {acc.is_admin && !acc.is_super_admin && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-primary-100 text-primary-700 text-xs font-600 border border-primary-200">
                          <Shield size={10} /> Admin
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-xs text-navy-400 truncate">{acc.email}</span>
                      {acc.tkd_code && <span className="text-xs font-600 text-navy-500 bg-navy-50 px-1.5 py-0.5 rounded-md">{acc.tkd_code}</span>}
                    </div>
                  </div>

                  {/* Role Badge */}
                  <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-600 ${rc.color}`}>
                    {rc.icon} {rc.label}
                  </span>

                  {/* Status */}
                  <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 ${acc.is_active ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                    {acc.is_active ? <CheckCircle2 size={11} /> : <Ban size={11} />}
                    {acc.is_active ? 'Actif' : 'Inactif'}
                  </span>

                  {/* Actions */}
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => handleToggleActive(acc)}
                      title={acc.is_active ? 'Désactiver' : 'Activer'}
                      className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors"
                    >
                      {acc.is_active ? <ToggleRight size={16} className="text-green-500" /> : <ToggleLeft size={16} />}
                    </button>
                    <button
                      onClick={() => { setEditAccount(acc); setShowModal(true); }}
                      className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      onClick={() => setDeleteId(acc.id)}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : acc.id)}
                      className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors"
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                </div>

                {/* Expanded Details */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-1 border-t border-navy-50 bg-navy-50/30">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <p className="text-navy-400 font-500 mb-0.5">Rôle</p>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-600 ${rc.color}`}>{rc.icon} {rc.label}</span>
                      </div>
                      <div>
                        <p className="text-navy-400 font-500 mb-0.5">Statut</p>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-600 ${acc.is_active ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                          {acc.is_active ? <CheckCircle2 size={10} /> : <Ban size={10} />}
                          {acc.is_active ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                      <div>
                        <p className="text-navy-400 font-500 mb-0.5">Téléphone</p>
                        <p className="text-navy-700 font-500">{acc.phone || '—'}</p>
                      </div>
                      <div>
                        <p className="text-navy-400 font-500 mb-0.5">Créé le</p>
                        <p className="text-navy-700 font-500">{formatDate(acc.created_at)}</p>
                      </div>
                    </div>
                    {Array.isArray(acc.permission_overrides) && acc.permission_overrides.length > 0 && (
                      <div className="mt-3">
                        <p className="text-xs font-600 text-navy-500 mb-1.5">Permissions personnalisées ({acc.permission_overrides.length})</p>
                        <div className="flex flex-wrap gap-1.5">
                          {acc.permission_overrides.map((po, i) => (
                            <span key={i} className={`px-2 py-0.5 rounded-md text-xs font-600 border ${po.granted ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
                              {po.granted ? '✓' : '✗'} {po.key}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirm */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
                <AlertCircle size={20} className="text-red-500" />
              </div>
              <div>
                <h3 className="text-sm font-700 text-navy-900">Supprimer le compte</h3>
                <p className="text-xs text-navy-500">Cette action est irréversible.</p>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button onClick={() => setDeleteId(null)} className="flex-1 px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-red-500 text-white text-sm font-600 hover:bg-red-600 disabled:opacity-60 transition-colors"
              >
                {deleting ? <RefreshCw size={14} className="animate-spin" /> : <Trash2 size={14} />}
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <StaffFormModal
          account={editAccount}
          onClose={() => { setShowModal(false); setEditAccount(null); }}
          onSaved={fetchAccounts}
        />
      )}
    </>
  );
}

// ─── Roles Tab ─────────────────────────────────────────────────────────────────

function RolesTab() {
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const [permissions, setPermissions] = useState<RolePermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<FedRole | null>(null);
  const [expanded, setExpanded] = useState<FedRole | null>('federation');
  const [dirty, setDirty] = useState<Record<FedRole, boolean>>({} as any);

  const fetchPerms = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('role_permissions').select('*').order('role');
      if (error) throw error;
      setPermissions((data || []) as RolePermission[]);
    } catch (err: any) {
      toastError(err.message || 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchPerms(); }, [fetchPerms]);

  const handleToggle = (role: FedRole, key: PermKey, value: boolean) => {
    setPermissions(prev => prev.map(p => p.role === role ? { ...p, [key]: value } : p));
    setDirty(prev => ({ ...prev, [role]: true }));
  };

  const handleSave = async (role: FedRole) => {
    const perm = permissions.find(p => p.role === role);
    if (!perm) return;
    setSaving(role);
    try {
      const { error } = await supabase
        .from('role_permissions')
        .update({ ...Object.fromEntries(PERM_LABELS.map(pl => [pl.key, perm[pl.key]])), updated_at: new Date().toISOString() })
        .eq('role', role);
      if (error) throw error;
      success(`Permissions du rôle "${getRoleConfig(role).label}" sauvegardées.`);
      setDirty(prev => ({ ...prev, [role]: false }));
    } catch (err: any) {
      toastError(err.message || 'Erreur de sauvegarde.');
    } finally {
      setSaving(null);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <RefreshCw size={20} className="animate-spin text-primary-400" />
    </div>
  );

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="space-y-3">
        {ROLES.map(r => {
          const perm = permissions.find(p => p.role === r.value);
          const isExpanded = expanded === r.value;
          const isDirty = dirty[r.value];
          if (!perm) return null;

          return (
            <div key={r.value} className="bg-white rounded-xl border border-navy-100 overflow-hidden">
              <button
                onClick={() => setExpanded(isExpanded ? null : r.value)}
                className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-navy-50/50 transition-colors text-left"
              >
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-600 ${r.color}`}>
                  {r.icon} {r.label}
                </span>
                <span className="flex-1 text-xs text-navy-500">
                  {PERM_LABELS.filter(pl => perm[pl.key]).length} / {PERM_LABELS.length} permissions actives
                </span>
                {isDirty && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-700 text-xs font-600 border border-amber-200">
                    Non sauvegardé
                  </span>
                )}
                {isExpanded ? <ChevronUp size={14} className="text-navy-400" /> : <ChevronDown size={14} className="text-navy-400" />}
              </button>

              {isExpanded && (
                <div className="px-4 pb-4 border-t border-navy-50">
                  {PERM_CATEGORIES.map(cat => {
                    const catPerms = PERM_LABELS.filter(pl => pl.category === cat);
                    return (
                      <div key={cat} className="mt-4">
                        <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2.5">{cat}</p>
                        <div className="space-y-2">
                          {catPerms.map(pl => (
                            <div key={pl.key} className="flex items-center justify-between py-1.5">
                              <span className="text-sm text-navy-700 font-500">{pl.label}</span>
                              <PermToggle
                                value={!!perm[pl.key]}
                                onChange={v => handleToggle(r.value, pl.key, v)}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex justify-end mt-4 pt-3 border-t border-navy-50">
                    <button
                      onClick={() => handleSave(r.value)}
                      disabled={saving === r.value || !isDirty}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 disabled:opacity-50 transition-colors"
                    >
                      {saving === r.value ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                      Sauvegarder
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ─── Overrides Tab ─────────────────────────────────────────────────────────────

function OverridesTab() {
  const supabase = createClient();
  const { profile } = useAuth();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const [overrides, setOverrides] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [users, setUsers] = useState<{ id: string; full_name: string; email: string }[]>([]);
  const [form, setForm] = useState({ user_id: '', permission_key: '', is_granted: true, reason: '', expires_at: '' });
  const [saving, setSaving] = useState(false);

  const PERM_KEYS = [
    'can_manage_users', 'can_manage_events', 'can_manage_competitions',
    'can_manage_grades', 'can_manage_athletes', 'can_manage_clubs',
    'can_manage_formations', 'can_manage_documents', 'can_view_reports',
    'can_export_data', 'can_send_notifications', 'can_manage_designations',
  ];

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [overridesResult, usersResult] = await Promise.all([
        supabase.from('user_access_overrides').select('*, user:user_profiles!user_access_overrides_user_id_fkey(full_name, email, role), granted_by_profile:user_profiles!user_access_overrides_granted_by_fkey(full_name)').order('created_at', { ascending: false }),
        supabase.from('user_profiles').select('id, full_name, email').order('full_name'),
      ]);
      setOverrides(overridesResult.data || []);
      setUsers((usersResult.data || []) as { id: string; full_name: string; email: string }[]);
    } catch (err: any) {
      toastError(err.message || 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCreate = async () => {
    if (!form.user_id || !form.permission_key) {
      toastError('Utilisateur et permission requis.');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('user_access_overrides').insert({
        user_id: form.user_id,
        permission_key: form.permission_key,
        is_granted: form.is_granted,
        reason: form.reason || null,
        granted_by: profile?.id || null,
        expires_at: form.expires_at || null,
        created_at: new Date().toISOString(),
      });
      if (error) throw error;
      success('Override de permission créé.');
      setShowForm(false);
      setForm({ user_id: '', permission_key: '', is_granted: true, reason: '', expires_at: '' });
      fetchData();
    } catch (err: any) {
      toastError(err.message || 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      const { error } = await supabase.from('user_access_overrides').delete().eq('id', id);
      if (error) throw error;
      success('Override révoqué.');
      fetchData();
    } catch (err: any) {
      toastError(err.message || 'Erreur.');
    }
  };

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-700 text-navy-900">Overrides de permissions individuels</h3>
          <p className="text-xs text-navy-500 mt-0.5">Accordez ou révoquez des permissions spécifiques par utilisateur.</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-colors"
        >
          <Plus size={14} />
          Ajouter
        </button>
      </div>

      {showForm && (
        <div className="bg-navy-50 rounded-xl border border-navy-200 p-4 mb-4 space-y-3">
          <h4 className="text-sm font-700 text-navy-800">Nouvel override</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Utilisateur *</label>
              <select
                value={form.user_id}
                onChange={e => setForm(p => ({ ...p, user_id: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="">Sélectionner…</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.full_name} ({u.email})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Permission *</label>
              <select
                value={form.permission_key}
                onChange={e => setForm(p => ({ ...p, permission_key: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="">Sélectionner…</option>
                {PERM_KEYS.map(k => <option key={k} value={k}>{PERM_LABELS.find(pl => pl.key === k)?.label || k}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Type</label>
              <div className="flex gap-2">
                {[{ v: true, l: 'Accorder', c: 'bg-green-100 text-green-700 border-green-200' }, { v: false, l: 'Révoquer', c: 'bg-red-100 text-red-600 border-red-200' }].map(opt => (
                  <button
                    key={String(opt.v)}
                    onClick={() => setForm(p => ({ ...p, is_granted: opt.v }))}
                    className={`flex-1 px-3 py-2 rounded-xl border text-xs font-600 transition-all ${form.is_granted === opt.v ? opt.c : 'border-navy-200 text-navy-500 bg-white'}`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Expire le</label>
              <input
                type="datetime-local"
                value={form.expires_at}
                onChange={e => setForm(p => ({ ...p, expires_at: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1">Raison</label>
            <input
              type="text"
              value={form.reason}
              onChange={e => setForm(p => ({ ...p, reason: e.target.value }))}
              placeholder="Motif de l'override…"
              className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>
          <div className="flex gap-2.5 pt-1">
            <button onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-white transition-colors">
              Annuler
            </button>
            <button
              onClick={handleCreate}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 disabled:opacity-60 transition-colors"
            >
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              Créer
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <RefreshCw size={20} className="animate-spin text-primary-400" />
        </div>
      ) : overrides.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-navy-400">
          <Lock size={28} className="mb-2 opacity-40" />
          <p className="text-sm font-500">Aucun override configuré</p>
        </div>
      ) : (
        <div className="space-y-2">
          {overrides.map(ov => {
            const isExpired = ov.expires_at && new Date(ov.expires_at) < new Date();
            return (
              <div key={ov.id} className={`bg-white rounded-xl border px-4 py-3 flex items-center gap-3 ${isExpired ? 'border-red-100 opacity-60' : 'border-navy-100'}`}>
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${ov.is_granted ? 'bg-green-100' : 'bg-red-100'}`}>
                  {ov.is_granted ? <CheckCircle2 size={14} className="text-green-600" /> : <Ban size={14} className="text-red-500" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-600 text-navy-900">{ov.user?.full_name || '—'}</span>
                    <span className="text-xs text-navy-400">{ov.user?.email}</span>
                    {isExpired && <span className="px-1.5 py-0.5 rounded-md bg-red-50 text-red-500 text-xs font-600">Expiré</span>}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className={`text-xs font-600 px-1.5 py-0.5 rounded-md ${ov.is_granted ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                      {ov.is_granted ? '✓ Accordé' : '✗ Révoqué'}: {PERM_LABELS.find(pl => pl.key === ov.permission_key)?.label || ov.permission_key}
                    </span>
                    {ov.reason && <span className="text-xs text-navy-400 italic">"{ov.reason}"</span>}
                    {ov.expires_at && <span className="text-xs text-navy-400">Expire: {formatDate(ov.expires_at)}</span>}
                  </div>
                </div>
                <button
                  onClick={() => handleRevoke(ov.id)}
                  className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors flex-shrink-0"
                  title="Révoquer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function FederationStaffAdminPage() {
  const { isAuthorized, isLoading } = useSuperAdminGuard();
  const [tab, setTab] = useState<AdminTab>('accounts');

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <RefreshCw size={24} className="animate-spin text-primary-400" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  const tabs: { key: AdminTab; label: string; icon: React.ReactNode }[] = [
    { key: 'accounts', label: 'Comptes Staff', icon: <Users size={15} /> },
    { key: 'roles', label: 'Rôles & Permissions', icon: <Shield size={15} /> },
    { key: 'overrides', label: 'Overrides Individuels', icon: <Lock size={15} /> },
  ];

  return (
    <div className="min-h-screen bg-background">
      <TopBar />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">

        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center">
                <Shield size={18} className="text-primary-600" />
              </div>
              <h1 className="text-xl font-700 text-navy-900">Panel Admin — Gestion du Staff</h1>
            </div>
            <p className="text-sm text-navy-500 ml-11.5">
              Gérez les comptes staff, assignez les rôles et contrôlez les permissions d'accès système.
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 bg-navy-50 rounded-xl p-1 mb-6 w-fit">
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 transition-all ${tab === t.key ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}
            >
              {t.icon}
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div>
          {tab === 'accounts' && <AccountsTab />}
          {tab === 'roles' && <RolesTab />}
          {tab === 'overrides' && <OverridesTab />}
        </div>
      </div>
    </div>
  );
}
