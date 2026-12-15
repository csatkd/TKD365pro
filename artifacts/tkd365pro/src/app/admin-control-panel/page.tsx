'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Shield, Users, Settings, Globe, RefreshCw, Save, Edit2, X, Plus, Trash2, Check, AlertCircle, Lock, Eye, FilePlus, ToggleLeft, ToggleRight, Crown, Key, UserCog, Layers, Database, Bell, Mail, Sliders, Building2, Flag, Search, CheckCircle2,  } from 'lucide-react';


// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'roles' | 'permissions' | 'system' | 'federation';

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

interface FederationProfile {
  id: string;
  name: string;
  short_name: string | null;
  country: string | null;
  founded_year: number | null;
  president_name: string | null;
  secretary_name: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  city: string | null;
  logo_url: string | null;
  is_active: boolean;
  updated_at: string;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  tkd_code: string | null;
  role: string;
  is_active: boolean;
  is_super_admin: boolean;
  created_at: string;
}

interface CustomRole {
  id: string;
  name: string;
  label: string;
  description: string | null;
  color: string;
  is_system: boolean;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_LABELS: Record<string, string> = {
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
  athlete: 'Athlète',
};

const PERM_FIELDS: { key: keyof RolePermission; label: string; icon: React.ReactNode }[] = [
  { key: 'can_manage_users', label: 'Gérer utilisateurs', icon: <Users size={12} /> },
  { key: 'can_manage_events', label: 'Gérer événements', icon: <Flag size={12} /> },
  { key: 'can_manage_competitions', label: 'Gérer compétitions', icon: <Crown size={12} /> },
  { key: 'can_manage_grades', label: 'Gérer grades', icon: <Shield size={12} /> },
  { key: 'can_manage_athletes', label: 'Gérer athlètes', icon: <UserCog size={12} /> },
  { key: 'can_manage_clubs', label: 'Gérer clubs', icon: <Building2 size={12} /> },
  { key: 'can_manage_formations', label: 'Gérer formations', icon: <Layers size={12} /> },
  { key: 'can_manage_documents', label: 'Gérer documents', icon: <FilePlus size={12} /> },
  { key: 'can_view_reports', label: 'Voir rapports', icon: <Eye size={12} /> },
  { key: 'can_export_data', label: 'Exporter données', icon: <Database size={12} /> },
  { key: 'can_send_notifications', label: 'Envoyer notifications', icon: <Bell size={12} /> },
  { key: 'can_manage_designations', label: 'Gérer désignations', icon: <Key size={12} /> },
];

const SETTING_CATEGORIES = ['general', 'security', 'notifications', 'registration', 'competition', 'email'];
const CATEGORY_LABELS: Record<string, string> = {
  general: 'Général',
  security: 'Sécurité',
  notifications: 'Notifications',
  registration: 'Inscriptions',
  competition: 'Compétitions',
  email: 'Email',
};
const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  general: <Settings size={14} />,
  security: <Lock size={14} />,
  notifications: <Bell size={14} />,
  registration: <Users size={14} />,
  competition: <Crown size={14} />,
  email: <Mail size={14} />,
};

// ─── Tab: Roles ───────────────────────────────────────────────────────────────

function RolesTab() {
  const supabase = createClient();
  const { showToast } = useToast();
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editingRole, setEditingRole] = useState<CustomRole | null>(null);
  const [showAddRole, setShowAddRole] = useState(false);
  const [newRole, setNewRole] = useState({ name: '', label: '', description: '', color: '#3b82f6' });
  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [rolesRes, usersRes] = await Promise.all([
        supabase.from('custom_roles').select('*').order('created_at', { ascending: true }),
        supabase.from('user_profiles').select('id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at').order('created_at', { ascending: false }).limit(100),
      ]);
      if (rolesRes.data) setRoles(rolesRes.data);
      if (usersRes.data) setUsers(usersRes.data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSaveRole = async () => {
    if (!editingRole) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('custom_roles').update({
        label: editingRole.label,
        description: editingRole.description,
        color: editingRole.color,
      }).eq('id', editingRole.id);
      if (error) throw error;
      showToast('Rôle mis à jour', 'success');
      setEditingRole(null);
      fetchData();
    } catch {
      showToast('Erreur lors de la mise à jour', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRole = async () => {
    if (!newRole.name || !newRole.label) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('custom_roles').insert({
        name: newRole.name.toLowerCase().replace(/\s+/g, '_'),
        label: newRole.label,
        description: newRole.description || null,
        color: newRole.color,
        is_system: false,
      });
      if (error) throw error;
      showToast('Rôle créé avec succès', 'success');
      setShowAddRole(false);
      setNewRole({ name: '', label: '', description: '', color: '#3b82f6' });
      fetchData();
    } catch {
      showToast('Erreur lors de la création', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = async (role: CustomRole) => {
    if (role.is_system) { showToast('Les rôles système ne peuvent pas être supprimés', 'error'); return; }
    if (!confirm(`Supprimer le rôle "${role.label}" ?`)) return;
    try {
      const { error } = await supabase.from('custom_roles').delete().eq('id', role.id);
      if (error) throw error;
      showToast('Rôle supprimé', 'success');
      fetchData();
    } catch {
      showToast('Erreur lors de la suppression', 'error');
    }
  };

  const filteredUsers = users.filter(u =>
    !search || u.full_name?.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase()) || u.tkd_code?.toLowerCase().includes(search.toLowerCase())
  );

  const roleCounts = users.reduce<Record<string, number>>((acc, u) => {
    acc[u.role] = (acc[u.role] || 0) + 1;
    return acc;
  }, {});

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <RefreshCw size={20} className="animate-spin text-blue-600 mr-2" />
      <span className="text-sm text-gray-500">Chargement des rôles…</span>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Role Cards */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-700">Rôles du système</h3>
        <button onClick={() => setShowAddRole(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 transition-colors">
          <Plus size={13} /> Nouveau rôle
        </button>
      </div>

      {showAddRole && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-blue-800">Créer un nouveau rôle</span>
            <button onClick={() => setShowAddRole(false)} className="text-blue-400 hover:text-blue-600"><X size={15} /></button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-600 mb-1 block">Identifiant (slug)</label>
              <input value={newRole.name} onChange={e => setNewRole(p => ({ ...p, name: e.target.value }))} placeholder="ex: moderateur" className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-600 mb-1 block">Libellé affiché</label>
              <input value={newRole.label} onChange={e => setNewRole(p => ({ ...p, label: e.target.value }))} placeholder="ex: Modérateur" className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="col-span-2">
              <label className="text-xs text-gray-600 mb-1 block">Description</label>
              <input value={newRole.description} onChange={e => setNewRole(p => ({ ...p, description: e.target.value }))} placeholder="Description du rôle…" className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-600 mb-1 block">Couleur</label>
              <input type="color" value={newRole.color} onChange={e => setNewRole(p => ({ ...p, color: e.target.value }))} className="h-9 w-full rounded-lg border border-gray-200 cursor-pointer" />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowAddRole(false)} className="px-3 py-1.5 text-xs text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Annuler</button>
            <button onClick={handleAddRole} disabled={saving} className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1">
              {saving ? <RefreshCw size={11} className="animate-spin" /> : <Check size={11} />} Créer
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {roles.map(role => (
          <div key={role.id} className="bg-white border border-gray-200 rounded-xl p-4 hover:shadow-sm transition-shadow">
            {editingRole?.id === role.id ? (
              <div className="space-y-2">
                <input value={editingRole.label} onChange={e => setEditingRole(p => p ? { ...p, label: e.target.value } : p)} className="w-full px-2 py-1 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <textarea value={editingRole.description || ''} onChange={e => setEditingRole(p => p ? { ...p, description: e.target.value } : p)} rows={2} className="w-full px-2 py-1 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" placeholder="Description…" />
                <input type="color" value={editingRole.color} onChange={e => setEditingRole(p => p ? { ...p, color: e.target.value } : p)} className="h-7 w-full rounded border border-gray-200 cursor-pointer" />
                <div className="flex gap-1.5 justify-end">
                  <button onClick={() => setEditingRole(null)} className="px-2 py-1 text-xs text-gray-500 border border-gray-200 rounded hover:bg-gray-50"><X size={11} /></button>
                  <button onClick={handleSaveRole} disabled={saving} className="px-2 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1">
                    {saving ? <RefreshCw size={10} className="animate-spin" /> : <Save size={10} />} Sauver
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: role.color }} />
                    <span className="text-sm font-semibold text-gray-800">{role.label}</span>
                    {role.is_system && <span className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded-full">Système</span>}
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => setEditingRole(role)} className="p-1 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"><Edit2 size={12} /></button>
                    {!role.is_system && <button onClick={() => handleDeleteRole(role)} className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"><Trash2 size={12} /></button>}
                  </div>
                </div>
                <p className="text-xs text-gray-500 mb-3 line-clamp-2">{role.description || 'Aucune description'}</p>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded">{role.name}</span>
                  <span className="text-xs text-gray-500">{roleCounts[role.name] || 0} utilisateur{(roleCounts[role.name] || 0) !== 1 ? 's' : ''}</span>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Users Table */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-700">Utilisateurs & Rôles assignés</h3>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher…" className="pl-7 pr-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 w-48" />
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-2.5 text-gray-500 font-medium">Utilisateur</th>
                <th className="text-left px-4 py-2.5 text-gray-500 font-medium">Code TKD</th>
                <th className="text-left px-4 py-2.5 text-gray-500 font-medium">Rôle</th>
                <th className="text-left px-4 py-2.5 text-gray-500 font-medium">Statut</th>
                <th className="text-left px-4 py-2.5 text-gray-500 font-medium">Super Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredUsers.slice(0, 20).map(u => (
                <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-gray-800">{u.full_name || '—'}</div>
                    <div className="text-gray-400">{u.email}</div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-gray-500">{u.tkd_code || '—'}</td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-100">
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`flex items-center gap-1 w-fit px-2 py-0.5 rounded-full text-[10px] font-medium ${u.is_active ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-600 border border-red-100'}`}>
                      {u.is_active ? <CheckCircle2 size={10} /> : <X size={10} />}
                      {u.is_active ? 'Actif' : 'Inactif'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {u.is_super_admin ? <span className="flex items-center gap-1 text-amber-600 font-medium"><Crown size={11} /> Oui</span> : <span className="text-gray-400">—</span>}
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">Aucun utilisateur trouvé</td></tr>
              )}
            </tbody>
          </table>
          {filteredUsers.length > 20 && (
            <div className="px-4 py-2 bg-gray-50 border-t border-gray-100 text-xs text-gray-400 text-center">
              {filteredUsers.length - 20} utilisateurs supplémentaires non affichés
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Permissions ─────────────────────────────────────────────────────────

function PermissionsTab() {
  const supabase = createClient();
  const { showToast } = useToast();
  const [permissions, setPermissions] = useState<RolePermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [editRow, setEditRow] = useState<RolePermission | null>(null);

  const fetchPermissions = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase.from('role_permissions').select('*').order('role');
      if (data) setPermissions(data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchPermissions(); }, [fetchPermissions]);

  const handleToggle = async (perm: RolePermission, field: keyof RolePermission) => {
    const updated: RolePermission = { ...perm, [field]: !perm[field] };
    setPermissions(prev => prev.map(p => p.id === perm.id ? updated : p));
    setSaving(perm.id);
    try {
      const { error } = await supabase.from('role_permissions').update({ [field]: updated[field] }).eq('id', perm.id);
      if (error) throw error;
      showToast('Permission mise à jour', 'success');
    } catch {
      setPermissions(prev => prev.map(p => p.id === perm.id ? perm : p));
      showToast('Erreur lors de la mise à jour', 'error');
    } finally {
      setSaving(null);
    }
  };

  const handleSaveDescription = async () => {
    if (!editRow) return;
    setSaving(editRow.id);
    try {
      const { error } = await supabase.from('role_permissions').update({ description: editRow.description }).eq('id', editRow.id);
      if (error) throw error;
      setPermissions(prev => prev.map(p => p.id === editRow.id ? editRow : p));
      showToast('Description mise à jour', 'success');
      setEditRow(null);
    } catch {
      showToast('Erreur lors de la mise à jour', 'error');
    } finally {
      setSaving(null);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <RefreshCw size={20} className="animate-spin text-blue-600 mr-2" />
      <span className="text-sm text-gray-500">Chargement des permissions…</span>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-gray-700">Matrice des permissions par rôle</h3>
          <p className="text-xs text-gray-400 mt-0.5">Activez ou désactivez les permissions pour chaque rôle du système</p>
        </div>
        <button onClick={fetchPermissions} className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
          <RefreshCw size={12} /> Actualiser
        </button>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs min-w-[900px]">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="text-left px-4 py-3 text-gray-500 font-medium w-32">Rôle</th>
              {PERM_FIELDS.map(f => (
                <th key={f.key as string} className="px-2 py-3 text-center text-gray-500 font-medium">
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-gray-400">{f.icon}</span>
                    <span className="text-[10px] leading-tight text-center max-w-[60px]">{f.label}</span>
                  </div>
                </th>
              ))}
              <th className="px-4 py-3 text-gray-500 font-medium text-left">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {permissions.map(perm => (
              <tr key={perm.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3">
                  <span className="font-semibold text-gray-800">{ROLE_LABELS[perm.role] || perm.role}</span>
                </td>
                {PERM_FIELDS.map(f => {
                  const val = perm[f.key] as boolean;
                  return (
                    <td key={f.key as string} className="px-2 py-3 text-center">
                      <button
                        onClick={() => handleToggle(perm, f.key)}
                        disabled={saving === perm.id}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center mx-auto transition-all ${val ? 'bg-green-100 text-green-600 hover:bg-green-200' : 'bg-gray-100 text-gray-300 hover:bg-gray-200'}`}
                      >
                        {saving === perm.id ? <RefreshCw size={10} className="animate-spin" /> : val ? <Check size={12} /> : <X size={12} />}
                      </button>
                    </td>
                  );
                })}
                <td className="px-4 py-3">
                  {editRow?.id === perm.id ? (
                    <div className="flex gap-1.5 items-center">
                      <input value={editRow.description || ''} onChange={e => setEditRow(p => p ? { ...p, description: e.target.value } : p)} className="flex-1 px-2 py-1 text-xs border border-gray-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="Description…" />
                      <button onClick={handleSaveDescription} className="p-1 text-green-600 hover:bg-green-50 rounded"><Save size={11} /></button>
                      <button onClick={() => setEditRow(null)} className="p-1 text-gray-400 hover:bg-gray-100 rounded"><X size={11} /></button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 group">
                      <span className="text-gray-500 text-[11px] flex-1">{perm.description || <span className="text-gray-300 italic">—</span>}</span>
                      <button onClick={() => setEditRow(perm)} className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-blue-600 rounded transition-all"><Edit2 size={10} /></button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {permissions.length === 0 && (
              <tr><td colSpan={PERM_FIELDS.length + 2} className="px-4 py-8 text-center text-gray-400">Aucune permission configurée</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Tab: System Config ───────────────────────────────────────────────────────

function SystemConfigTab() {
  const supabase = createClient();
  const { showToast } = useToast();
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState('general');
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase.from('system_settings').select('*').order('category').order('setting_key');
      if (data) {
        setSettings(data);
        const vals: Record<string, string> = {};
        data.forEach(s => { vals[s.id] = s.setting_value || ''; });
        setEditValues(vals);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchSettings(); }, [fetchSettings]);

  const handleSave = async (setting: SystemSetting) => {
    setSaving(setting.id);
    try {
      const { error } = await supabase.from('system_settings').update({ setting_value: editValues[setting.id] || null }).eq('id', setting.id);
      if (error) throw error;
      setSettings(prev => prev.map(s => s.id === setting.id ? { ...s, setting_value: editValues[setting.id] || null } : s));
      showToast('Paramètre sauvegardé', 'success');
    } catch {
      showToast('Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(null);
    }
  };

  const categorized = settings.filter(s => s.category === activeCategory);
  const availableCategories = [...new Set(settings.map(s => s.category))];

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <RefreshCw size={20} className="animate-spin text-blue-600 mr-2" />
      <span className="text-sm text-gray-500">Chargement de la configuration…</span>
    </div>
  );

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-gray-700">Configuration du système</h3>
        <p className="text-xs text-gray-400 mt-0.5">Paramètres globaux de la plateforme TKD365</p>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {(availableCategories.length > 0 ? availableCategories : SETTING_CATEGORIES).map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg font-medium transition-all ${activeCategory === cat ? 'bg-blue-600 text-white shadow-sm' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}
          >
            {CATEGORY_ICONS[cat] || <Settings size={12} />}
            {CATEGORY_LABELS[cat] || cat}
          </button>
        ))}
      </div>

      {categorized.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-8 text-center">
          <Settings size={28} className="text-gray-300 mx-auto mb-2" />
          <p className="text-sm text-gray-400">Aucun paramètre dans cette catégorie</p>
        </div>
      ) : (
        <div className="space-y-3">
          {categorized.map(setting => (
            <div key={setting.id} className="bg-white border border-gray-200 rounded-xl p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-medium text-gray-800">{setting.label || setting.setting_key}</span>
                    {setting.is_public && <span className="text-[10px] bg-green-50 text-green-600 border border-green-100 px-1.5 py-0.5 rounded-full">Public</span>}
                    <span className="text-[10px] bg-gray-50 text-gray-400 border border-gray-100 px-1.5 py-0.5 rounded-full font-mono">{setting.setting_type}</span>
                  </div>
                  {setting.description && <p className="text-xs text-gray-400 mb-2">{setting.description}</p>}
                  <div className="flex items-center gap-2">
                    {setting.setting_type === 'boolean' ? (
                      <button
                        onClick={() => {
                          const newVal = editValues[setting.id] === 'true' ? 'false' : 'true';
                          setEditValues(p => ({ ...p, [setting.id]: newVal }));
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg font-medium transition-all ${editValues[setting.id] === 'true' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}
                      >
                        {editValues[setting.id] === 'true' ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                        {editValues[setting.id] === 'true' ? 'Activé' : 'Désactivé'}
                      </button>
                    ) : (
                      <input
                        value={editValues[setting.id] || ''}
                        onChange={e => setEditValues(p => ({ ...p, [setting.id]: e.target.value }))}
                        className="flex-1 max-w-sm px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder={`Valeur (${setting.setting_type})…`}
                      />
                    )}
                    <button
                      onClick={() => handleSave(setting)}
                      disabled={saving === setting.id}
                      className="flex items-center gap-1 px-3 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
                    >
                      {saving === setting.id ? <RefreshCw size={11} className="animate-spin" /> : <Save size={11} />} Sauver
                    </button>
                  </div>
                </div>
                <code className="text-[10px] text-gray-300 font-mono flex-shrink-0 hidden sm:block">{setting.setting_key}</code>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Tab: Federation Settings ─────────────────────────────────────────────────

function FederationSettingsTab() {
  const supabase = createClient();
  const { showToast } = useToast();
  const [federation, setFederation] = useState<FederationProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Partial<FederationProfile>>({});
  const [ligues, setLigues] = useState<{ id: string; name: string; region: string | null; is_active?: boolean }[]>([]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [fedRes, liguesRes] = await Promise.all([
        supabase.from('federations').select('*').limit(1).single(),
        supabase.from('ligues').select('id, name, region').order('name'),
      ]);
      if (fedRes.data) { setFederation(fedRes.data); setForm(fedRes.data); }
      if (liguesRes.data) setLigues(liguesRes.data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSave = async () => {
    if (!federation) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('federations').update({
        name: form.name,
        short_name: form.short_name,
        country: form.country,
        founded_year: form.founded_year,
        president_name: form.president_name,
        secretary_name: form.secretary_name,
        email: form.email,
        phone: form.phone,
        website: form.website,
        address: form.address,
        city: form.city,
      }).eq('id', federation.id);
      if (error) throw error;
      showToast('Profil fédération mis à jour', 'success');
      fetchData();
    } catch {
      showToast('Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLigue = async (ligueId: string, isActive: boolean) => {
    try {
      const { error } = await supabase.from('ligues').update({ status: !isActive ? 'actif' : 'inactif' }).eq('id', ligueId);
      if (error) throw error;
      setLigues(prev => prev.map(l => l.id === ligueId ? { ...l, is_active: !isActive } : l));
      showToast(`Ligue ${!isActive ? 'activée' : 'désactivée'}`, 'success');
    } catch {
      showToast('Erreur lors de la mise à jour', 'error');
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <RefreshCw size={20} className="animate-spin text-blue-600 mr-2" />
      <span className="text-sm text-gray-500">Chargement des paramètres fédération…</span>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Federation Profile */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
              <Flag size={16} className="text-blue-600" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-800">Profil de la Fédération</h3>
              <p className="text-xs text-gray-400">Informations officielles et coordonnées</p>
            </div>
          </div>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">
            {saving ? <RefreshCw size={11} className="animate-spin" /> : <Save size={11} />} Enregistrer
          </button>
        </div>

        {federation ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { key: 'name', label: 'Nom officiel', type: 'text' },
              { key: 'short_name', label: 'Sigle / Abréviation', type: 'text' },
              { key: 'country', label: 'Pays', type: 'text' },
              { key: 'founded_year', label: 'Année de fondation', type: 'number' },
              { key: 'president_name', label: 'Président', type: 'text' },
              { key: 'secretary_name', label: 'Secrétaire Général', type: 'text' },
              { key: 'email', label: 'Email officiel', type: 'email' },
              { key: 'phone', label: 'Téléphone', type: 'text' },
              { key: 'website', label: 'Site web', type: 'url' },
              { key: 'address', label: 'Adresse', type: 'text' },
              { key: 'city', label: 'Ville', type: 'text' },
            ].map(field => (
              <div key={field.key}>
                <label className="text-xs text-gray-500 mb-1 block">{field.label}</label>
                <input
                  type={field.type}
                  value={(form as any)[field.key] || ''}
                  onChange={e => setForm(p => ({ ...p, [field.key]: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <AlertCircle size={24} className="text-gray-300 mx-auto mb-2" />
            <p className="text-sm text-gray-400">Aucun profil fédération trouvé</p>
          </div>
        )}
      </div>

      {/* Ligues Management */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
            <Building2 size={16} className="text-purple-600" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-800">Ligues Régionales</h3>
            <p className="text-xs text-gray-400">Activer ou désactiver les ligues affiliées</p>
          </div>
        </div>
        <div className="space-y-2">
          {ligues.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">Aucune ligue enregistrée</p>
          ) : ligues.map(ligue => (
            <div key={ligue.id} className="flex items-center justify-between px-3 py-2.5 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
              <div>
                <span className="text-sm font-medium text-gray-800">{ligue.name}</span>
                {ligue.region && <span className="text-xs text-gray-400 ml-2">— {ligue.region}</span>}
              </div>
              <button
                onClick={() => handleToggleLigue(ligue.id, Boolean(ligue.is_active))}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg font-medium transition-all ${ligue.is_active ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-gray-200 text-gray-500 hover:bg-gray-300'}`}
              >
                {ligue.is_active ? <ToggleRight size={13} /> : <ToggleLeft size={13} />}
                {ligue.is_active ? 'Active' : 'Inactive'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const TABS: { key: TabKey; label: string; icon: React.ReactNode; description: string }[] = [
  { key: 'roles', label: 'Rôles Utilisateurs', icon: <Users size={15} />, description: 'Gérer les rôles et les utilisateurs assignés' },
  { key: 'permissions', label: 'Permissions', icon: <Shield size={15} />, description: 'Matrice des droits par rôle' },
  { key: 'system', label: 'Configuration Système', icon: <Settings size={15} />, description: 'Paramètres globaux de la plateforme' },
  { key: 'federation', label: 'Paramètres Fédération', icon: <Globe size={15} />, description: 'Profil officiel et ligues affiliées' },
];

export default function AdminControlPanelPage() {
  const { profile, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const { toasts, removeToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>('roles');

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 bg-gradient-to-br from-blue-600 to-indigo-700 rounded-xl flex items-center justify-center shadow-sm">
              <Sliders size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Panneau de Contrôle Admin</h1>
              <p className="text-xs text-gray-400">Gestion unifiée des rôles, permissions, configuration système et paramètres fédération</p>
            </div>
          </div>
          {isSuperAdmin && (
            <div className="mt-3 flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 w-fit">
              <Crown size={12} /> Accès Super Administrateur
            </div>
          )}
        </div>

        {/* Tab Navigation */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex flex-col items-start gap-1 px-4 py-3 rounded-xl border text-left transition-all ${activeTab === tab.key ? 'bg-blue-600 border-blue-600 text-white shadow-sm' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-gray-300'}`}
            >
              <div className={`${activeTab === tab.key ? 'text-white' : 'text-blue-500'}`}>{tab.icon}</div>
              <span className="text-xs font-semibold leading-tight">{tab.label}</span>
              <span className={`text-[10px] leading-tight ${activeTab === tab.key ? 'text-blue-100' : 'text-gray-400'}`}>{tab.description}</span>
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div>
          {activeTab === 'roles' && <RolesTab />}
          {activeTab === 'permissions' && <PermissionsTab />}
          {activeTab === 'system' && <SystemConfigTab />}
          {activeTab === 'federation' && <FederationSettingsTab />}
        </div>
      </div>
    </div>
  );
}
