'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { Settings, Shield, FileText, Activity, Search, RefreshCw, Download, ChevronLeft, ChevronRight, Save, Eye, PenLine, FilePlus, Eraser, Check, X, AlertTriangle, CheckCircle, Clock, User, Crown, Lock, Globe, Bell, Database, Server, AlertCircle, ShieldCheck, ShieldAlert, Users, Building2, Trophy, ChevronDown, ChevronUp,  } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'settings' | 'roles' | 'audit' | 'compliance';

interface SystemSetting {
  id: string;
  key: string;
  value: string;
  description: string | null;
  category: string | null;
  updated_at: string;
  updated_by: string | null;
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

interface RoleModulePermission {
  id: string;
  role_id: string;
  module_key: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

interface AuditEntry {
  id: string;
  created_at: string;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  status: string | null;
}

interface ComplianceMetric {
  label: string;
  value: number;
  total: number;
  status: 'good' | 'warning' | 'critical';
  icon: React.ReactNode;
  description: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS: { key: ActiveTab; label: string; icon: React.ReactNode }[] = [
  { key: 'settings',   label: 'Paramètres Système',     icon: <Settings size={15} /> },
  { key: 'roles',      label: 'Rôles & Permissions',    icon: <Shield size={15} /> },
  { key: 'audit',      label: 'Journaux d\'Audit',      icon: <FileText size={15} /> },
  { key: 'compliance', label: 'Conformité Fédérale',    icon: <Activity size={15} /> },
];

const SETTING_CATEGORIES: { key: string; label: string; icon: React.ReactNode; color: string }[] = [
  { key: 'all',          label: 'Tous',           icon: <Database size={13} />,  color: 'text-gray-600' },
  { key: 'general',      label: 'Général',        icon: <Globe size={13} />,     color: 'text-blue-600' },
  { key: 'security',     label: 'Sécurité',       icon: <Lock size={13} />,      color: 'text-red-600' },
  { key: 'notifications',label: 'Notifications',  icon: <Bell size={13} />,      color: 'text-amber-600' },
  { key: 'competition',  label: 'Compétitions',   icon: <Trophy size={13} />,    color: 'text-purple-600' },
  { key: 'system',       label: 'Système',        icon: <Server size={13} />,    color: 'text-slate-600' },
];

const MODULES = [
  { key: 'users',        label: 'Utilisateurs',   icon: '👥' },
  { key: 'clubs',        label: 'Clubs & Ligues', icon: '🏛️' },
  { key: 'competitions', label: 'Compétitions',   icon: '🏆' },
  { key: 'athletes',     label: 'Athlètes',       icon: '🥋' },
  { key: 'grades',       label: 'Grades',         icon: '🎖️' },
  { key: 'documents',    label: 'Documents',      icon: '📄' },
  { key: 'reports',      label: 'Rapports',       icon: '📊' },
  { key: 'settings',     label: 'Paramètres',     icon: '⚙️' },
  { key: 'audit',        label: 'Audit',          icon: '🔍' },
];

const PERM_KEYS: { key: keyof Pick<RoleModulePermission, 'can_view'|'can_create'|'can_edit'|'can_delete'>; label: string; icon: React.ReactNode; color: string }[] = [
  { key: 'can_view',   label: 'Voir',      icon: <Eye size={11} />,     color: 'bg-blue-500' },
  { key: 'can_create', label: 'Créer',     icon: <FilePlus size={11} />,color: 'bg-green-500' },
  { key: 'can_edit',   label: 'Modifier',  icon: <PenLine size={11} />, color: 'bg-amber-500' },
  { key: 'can_delete', label: 'Supprimer', icon: <Eraser size={11} />,  color: 'bg-red-500' },
];

const ACTION_COLORS: Record<string, string> = {
  create:  'bg-emerald-50 text-emerald-700 border-emerald-200',
  update:  'bg-blue-50 text-blue-700 border-blue-200',
  delete:  'bg-red-50 text-red-700 border-red-200',
  approve: 'bg-teal-50 text-teal-700 border-teal-200',
  reject:  'bg-orange-50 text-orange-700 border-orange-200',
  login:   'bg-gray-50 text-gray-700 border-gray-200',
  export:  'bg-indigo-50 text-indigo-700 border-indigo-200',
  default: 'bg-gray-50 text-gray-700 border-gray-200',
};

const STATUS_COLORS: Record<string, string> = {
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  error:   'bg-red-50 text-red-700 border-red-200',
  info:    'bg-blue-50 text-blue-700 border-blue-200',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  } catch { return iso; }
}

function getActionColor(action: string) {
  const key = action?.toLowerCase().split('_')[0] ?? 'default';
  return ACTION_COLORS[key] ?? ACTION_COLORS.default;
}

// ─── System Settings Tab ──────────────────────────────────────────────────────

function SystemSettingsTab() {
  const supabase = createClient();
  const { showToast } = useToast();
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('system_settings')
      .select('*')
      .order('category', { ascending: true })
      .order('setting_key', { ascending: true });
    if (error) { showToast('Erreur chargement paramètres', 'error'); }
    else { setSettings(data ?? []); }
    setLoading(false);
  }, [supabase, showToast]);

  useEffect(() => { fetchSettings(); }, [fetchSettings]);

  const handleEdit = (s: SystemSetting) => {
    setEditingId(s.id);
    setEditValues(prev => ({ ...prev, [s.id]: s.value }));
  };

  const handleSave = async (s: SystemSetting) => {
    setSaving(s.id);
    const newVal = editValues[s.id] ?? s.value;
    const { error } = await supabase
      .from('system_settings')
      .update({ setting_value: newVal, updated_at: new Date().toISOString() })
      .eq('id', s.id);
    if (error) { showToast('Erreur sauvegarde', 'error'); }
    else {
      showToast('Paramètre mis à jour', 'success');
      setSettings(prev => prev.map(x => x.id === s.id ? { ...x, value: newVal } : x));
      setEditingId(null);
    }
    setSaving(null);
  };

  const filtered = settings.filter(s => {
    const matchCat = categoryFilter === 'all' || (s.category ?? 'general') === categoryFilter;
    const matchSearch = !search || s.key.toLowerCase().includes(search.toLowerCase()) || (s.description ?? '').toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  const grouped = filtered.reduce<Record<string, SystemSetting[]>>((acc, s) => {
    const cat = s.category ?? 'general';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(s);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Rechercher un paramètre..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {SETTING_CATEGORIES.map(cat => (
            <button
              key={cat.key}
              onClick={() => setCategoryFilter(cat.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                categoryFilter === cat.key
                  ? 'bg-red-600 text-white border-red-600' :'bg-white text-gray-600 border-gray-200 hover:border-red-300'
              }`}
            >
              <span className={categoryFilter === cat.key ? 'text-white' : cat.color}>{cat.icon}</span>
              {cat.label}
            </button>
          ))}
        </div>
        <button onClick={fetchSettings} className="flex items-center gap-1.5 px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-600">
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Actualiser
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <RefreshCw size={20} className="animate-spin text-red-500" />
        </div>
      ) : Object.keys(grouped).length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">Aucun paramètre trouvé</div>
      ) : (
        Object.entries(grouped).map(([cat, items]) => (
          <div key={cat} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{cat}</span>
              <span className="text-xs text-gray-400">({items.length})</span>
            </div>
            <div className="divide-y divide-gray-100">
              {items.map(s => (
                <div key={s.id} className="px-4 py-3 flex items-start gap-4 hover:bg-gray-50/50 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-sm font-medium text-gray-800 font-mono">{s.key}</span>
                    </div>
                    {s.description && <p className="text-xs text-gray-500">{s.description}</p>}
                    <p className="text-xs text-gray-400 mt-0.5">Modifié: {fmtDate(s.updated_at)}</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {editingId === s.id ? (
                      <>
                        <input
                          type="text"
                          value={editValues[s.id] ?? s.value}
                          onChange={e => setEditValues(prev => ({ ...prev, [s.id]: e.target.value }))}
                          className="w-48 px-2 py-1 text-sm border border-red-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20"
                          autoFocus
                        />
                        <button
                          onClick={() => handleSave(s)}
                          disabled={saving === s.id}
                          className="p-1.5 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 disabled:opacity-50"
                        >
                          {saving === s.id ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                        </button>
                        <button onClick={() => setEditingId(null)} className="p-1.5 bg-gray-200 text-gray-600 rounded-lg hover:bg-gray-300">
                          <X size={12} />
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-lg text-xs font-mono max-w-[180px] truncate">{s.value}</span>
                        <button onClick={() => handleEdit(s)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                          <PenLine size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

// ─── Roles & Permissions Tab ──────────────────────────────────────────────────

function RolesPermissionsTab() {
  const supabase = createClient();
  const { showToast } = useToast();
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [permissions, setPermissions] = useState<RoleModulePermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [localPerms, setLocalPerms] = useState<Record<string, RoleModulePermission>>({});
  const [expandedModule, setExpandedModule] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [rolesRes, permsRes] = await Promise.all([
      supabase.from('custom_roles').select('*').order('is_system', { ascending: false }).order('label'),
      supabase.from('role_module_permissions').select('*'),
    ]);
    if (rolesRes.error) showToast('Erreur chargement rôles', 'error');
    else {
      setRoles(rolesRes.data ?? []);
      if (!selectedRole && rolesRes.data?.length) setSelectedRole(rolesRes.data[0].id);
    }
    if (!permsRes.error) setPermissions(permsRes.data ?? []);
    setLoading(false);
  }, [supabase, showToast, selectedRole]);

  useEffect(() => { fetchData(); }, []);

  useEffect(() => {
    if (!selectedRole) return;
    const map: Record<string, RoleModulePermission> = {};
    permissions.filter(p => p.role_id === selectedRole).forEach(p => { map[p.module_key] = p; });
    setLocalPerms(map);
  }, [selectedRole, permissions]);

  const togglePerm = (moduleKey: string, permKey: keyof Pick<RoleModulePermission, 'can_view'|'can_create'|'can_edit'|'can_delete'>) => {
    setLocalPerms(prev => {
      const existing = prev[moduleKey] ?? { id: '', role_id: selectedRole!, module_key: moduleKey, can_view: false, can_create: false, can_edit: false, can_delete: false };
      return { ...prev, [moduleKey]: { ...existing, [permKey]: !existing[permKey] } };
    });
  };

  const handleSave = async () => {
    if (!selectedRole) return;
    setSaving(true);
    const upserts = Object.values(localPerms).map(p => ({
      role_id: selectedRole,
      module_key: p.module_key,
      can_view: p.can_view,
      can_create: p.can_create,
      can_edit: p.can_edit,
      can_delete: p.can_delete,
    }));
    const { error } = await supabase.from('role_module_permissions').upsert(upserts, { onConflict: 'role_id,module_key' });
    if (error) showToast('Erreur sauvegarde permissions', 'error');
    else { showToast('Permissions sauvegardées', 'success'); await fetchData(); }
    setSaving(false);
  };

  const currentRole = roles.find(r => r.id === selectedRole);

  return (
    <div className="flex gap-4 h-full">
      {/* Role list */}
      <div className="w-56 flex-shrink-0 space-y-1">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-1 mb-2">Rôles ({roles.length})</p>
        {loading ? (
          <div className="flex justify-center py-8"><RefreshCw size={16} className="animate-spin text-red-500" /></div>
        ) : roles.map(role => (
          <button
            key={role.id}
            onClick={() => setSelectedRole(role.id)}
            className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all ${
              selectedRole === role.id
                ? 'bg-red-600 text-white border-red-600 shadow-sm'
                : 'bg-white text-gray-700 border-gray-200 hover:border-red-300 hover:bg-red-50/50'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${selectedRole === role.id ? 'bg-white' : ''}`}
                style={selectedRole !== role.id ? { backgroundColor: role.color || '#6b7280' } : {}} />
              <span className="text-sm font-medium truncate">{role.label}</span>
              {role.is_system && (
                <Crown size={10} className={`flex-shrink-0 ${selectedRole === role.id ? 'text-yellow-300' : 'text-amber-500'}`} />
              )}
            </div>
            <p className={`text-xs mt-0.5 truncate ${selectedRole === role.id ? 'text-red-100' : 'text-gray-400'}`}>{role.name}</p>
          </button>
        ))}
      </div>

      {/* Permissions matrix */}
      <div className="flex-1 min-w-0">
        {!selectedRole ? (
          <div className="flex items-center justify-center h-48 text-gray-400 text-sm">Sélectionnez un rôle</div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: currentRole?.color || '#6b7280' }} />
                <h3 className="font-semibold text-gray-800">{currentRole?.label}</h3>
                {currentRole?.is_system && (
                  <span className="px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-xs flex items-center gap-1">
                    <Crown size={10} /> Système
                  </span>
                )}
              </div>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {saving ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
                Sauvegarder
              </button>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              {/* Header */}
              <div className="grid grid-cols-[1fr_repeat(4,_80px)] gap-0 bg-gray-50 border-b border-gray-200 px-4 py-2">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Module</span>
                {PERM_KEYS.map(pk => (
                  <div key={pk.key} className="flex flex-col items-center gap-0.5">
                    <span className={`w-4 h-4 rounded-full ${pk.color} flex items-center justify-center text-white`}>{pk.icon}</span>
                    <span className="text-xs text-gray-500">{pk.label}</span>
                  </div>
                ))}
              </div>
              {/* Rows */}
              {MODULES.map(mod => {
                const perm = localPerms[mod.key];
                const hasAny = perm && (perm.can_view || perm.can_create || perm.can_edit || perm.can_delete);
                return (
                  <div key={mod.key} className={`grid grid-cols-[1fr_repeat(4,_80px)] gap-0 px-4 py-2.5 border-b border-gray-100 last:border-0 hover:bg-gray-50/50 transition-colors ${hasAny ? '' : 'opacity-60'}`}>
                    <div className="flex items-center gap-2">
                      <span className="text-base">{mod.icon}</span>
                      <span className="text-sm text-gray-700 font-medium">{mod.label}</span>
                    </div>
                    {PERM_KEYS.map(pk => {
                      const val = perm?.[pk.key] ?? false;
                      return (
                        <div key={pk.key} className="flex justify-center">
                          <button
                            onClick={() => togglePerm(mod.key, pk.key)}
                            className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-all ${
                              val
                                ? `${pk.color} border-transparent text-white`
                                : 'bg-white border-gray-200 text-gray-300 hover:border-gray-400'
                            }`}
                          >
                            {val ? <Check size={12} /> : <X size={12} />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Audit Logs Tab ───────────────────────────────────────────────────────────

function AuditLogsTab() {
  const supabase = createClient();
  const { showToast } = useToast();
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const PAGE_SIZE = 20;

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('audit_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

    if (actionFilter !== 'all') q = q.ilike('action', `%${actionFilter}%`);
    if (search) q = q.or(`action.ilike.%${search}%,entity_type.ilike.%${search}%`);

    const { data, error, count } = await q;
    if (error) showToast('Erreur chargement audit', 'error');
    else { setLogs(data ?? []); setTotal(count ?? 0); }
    setLoading(false);
  }, [supabase, showToast, page, actionFilter, search]);

  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  const ACTION_FILTERS = ['all', 'create', 'update', 'delete', 'approve', 'reject', 'login', 'export'];

  const handleExport = () => {
    const csv = [
      ['Date', 'Action', 'Entité', 'ID Entité', 'Statut', 'IP'].join(','),
      ...logs.map(l => [fmtDate(l.created_at), l.action, l.entity_type ?? '', l.entity_id ?? '', l.status ?? '', l.ip_address ?? ''].join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'audit_logs.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Rechercher dans les logs..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(0); }}
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {ACTION_FILTERS.map(f => (
            <button
              key={f}
              onClick={() => { setActionFilter(f); setPage(0); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all capitalize ${
                actionFilter === f ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-200 hover:border-red-300'
              }`}
            >
              {f === 'all' ? 'Tous' : f}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button onClick={fetchLogs} className="flex items-center gap-1.5 px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-600">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={handleExport} className="flex items-center gap-1.5 px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-600">
            <Download size={13} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total entrées', value: total, icon: <FileText size={14} />, color: 'text-blue-600 bg-blue-50' },
          { label: 'Cette page', value: logs.length, icon: <Eye size={14} />, color: 'text-gray-600 bg-gray-50' },
          { label: 'Succès', value: logs.filter(l => l.status === 'success').length, icon: <CheckCircle size={14} />, color: 'text-emerald-600 bg-emerald-50' },
          { label: 'Erreurs', value: logs.filter(l => l.status === 'error').length, icon: <AlertTriangle size={14} />, color: 'text-red-600 bg-red-50' },
        ].map(stat => (
          <div key={stat.label} className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center gap-3">
            <div className={`p-2 rounded-lg ${stat.color}`}>{stat.icon}</div>
            <div>
              <p className="text-lg font-bold text-gray-800">{stat.value}</p>
              <p className="text-xs text-gray-500">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48"><RefreshCw size={20} className="animate-spin text-red-500" /></div>
        ) : logs.length === 0 ? (
          <div className="text-center py-16 text-gray-400 text-sm">Aucun log trouvé</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Date</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Action</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Entité</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Statut</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {logs.map(log => (
                    <tr key={log.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Clock size={11} className="text-gray-400" />
                          {fmtDate(log.created_at)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getActionColor(log.action)}`}>
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs text-gray-700 font-medium">{log.entity_type ?? '—'}</div>
                        {log.entity_id && <div className="text-xs text-gray-400 font-mono truncate max-w-[120px]">{log.entity_id}</div>}
                      </td>
                      <td className="px-4 py-3">
                        {log.status ? (
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${STATUS_COLORS[log.status] ?? STATUS_COLORS.info}`}>
                            {log.status}
                          </span>
                        ) : <span className="text-gray-400 text-xs">—</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500 font-mono">{log.ip_address ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 bg-gray-50">
              <span className="text-xs text-gray-500">
                {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} sur {total}
              </span>
              <div className="flex gap-1">
                <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0} className="p-1.5 rounded-lg border border-gray-200 disabled:opacity-40 hover:bg-white transition-colors">
                  <ChevronLeft size={14} />
                </button>
                <button onClick={() => setPage(p => p + 1)} disabled={(page + 1) * PAGE_SIZE >= total} className="p-1.5 rounded-lg border border-gray-200 disabled:opacity-40 hover:bg-white transition-colors">
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Compliance Tab ───────────────────────────────────────────────────────────

function ComplianceTab() {
  const supabase = createClient();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<ComplianceMetric[]>([]);
  const [recentActions, setRecentActions] = useState<AuditEntry[]>([]);
  const [expandedSection, setExpandedSection] = useState<string | null>('overview');

  const fetchCompliance = useCallback(async () => {
    setLoading(true);
    try {
      const [athletesRes, clubsRes, competitionsRes, auditRes, usersRes] = await Promise.all([
        supabase.from('athletes').select('id, license_status, insurance_valid', { count: 'exact' }),
        supabase.from('clubs').select('id', { count: 'exact' }),
        supabase.from('competitions').select('id, status', { count: 'exact' }),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(10),
        supabase.from('user_profiles').select('id, role', { count: 'exact' }),
      ]);

      const totalAthletes = athletesRes.count ?? 0;
      const activeAthletes = (athletesRes.data ?? []).filter((a: any) => a.license_status === 'active').length;
      const insuredAthletes = (athletesRes.data ?? []).filter((a: any) => a.insurance_valid === true).length;
      const totalClubs = clubsRes.count ?? 0;
      const totalComps = competitionsRes.count ?? 0;
      const activeComps = (competitionsRes.data ?? []).filter((c: any) => c.status === 'active' || c.status === 'ongoing').length;
      const totalUsers = usersRes.count ?? 0;

      const newMetrics: ComplianceMetric[] = [
        {
          label: 'Licences Actives',
          value: activeAthletes,
          total: totalAthletes,
          status: totalAthletes > 0 && activeAthletes / totalAthletes >= 0.8 ? 'good' : activeAthletes / totalAthletes >= 0.5 ? 'warning' : 'critical',
          icon: <ShieldCheck size={18} />,
          description: 'Athlètes avec licence active / total',
        },
        {
          label: 'Couverture Assurance',
          value: insuredAthletes,
          total: totalAthletes,
          status: totalAthletes > 0 && insuredAthletes / totalAthletes >= 0.9 ? 'good' : insuredAthletes / totalAthletes >= 0.6 ? 'warning' : 'critical',
          icon: <ShieldAlert size={18} />,
          description: 'Athlètes avec assurance valide',
        },
        {
          label: 'Clubs Affiliés',
          value: totalClubs,
          total: totalClubs,
          status: totalClubs >= 10 ? 'good' : totalClubs >= 5 ? 'warning' : 'critical',
          icon: <Building2 size={18} />,
          description: 'Clubs enregistrés dans la fédération',
        },
        {
          label: 'Compétitions Actives',
          value: activeComps,
          total: totalComps,
          status: 'good',
          icon: <Trophy size={18} />,
          description: 'Compétitions en cours / total',
        },
        {
          label: 'Utilisateurs Enregistrés',
          value: totalUsers,
          total: totalUsers,
          status: totalUsers >= 20 ? 'good' : totalUsers >= 10 ? 'warning' : 'critical',
          icon: <Users size={18} />,
          description: 'Comptes actifs sur la plateforme',
        },
        {
          label: 'Intégrité Audit',
          value: auditRes.data?.length ?? 0,
          total: 10,
          status: (auditRes.data?.length ?? 0) > 0 ? 'good' : 'warning',
          icon: <FileText size={18} />,
          description: 'Entrées récentes dans le journal d\'audit',
        },
      ];

      setMetrics(newMetrics);
      setRecentActions(auditRes.data ?? []);
    } catch {
      showToast('Erreur chargement conformité', 'error');
    }
    setLoading(false);
  }, [supabase, showToast]);

  useEffect(() => { fetchCompliance(); }, [fetchCompliance]);

  const statusConfig = {
    good:     { label: 'Conforme',     bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-400', icon: <CheckCircle size={14} /> },
    warning:  { label: 'Attention',    bg: 'bg-amber-50',   border: 'border-amber-200',   text: 'text-amber-700',   dot: 'bg-amber-400',   icon: <AlertTriangle size={14} /> },
    critical: { label: 'Critique',     bg: 'bg-red-50',     border: 'border-red-200',     text: 'text-red-700',     dot: 'bg-red-500',     icon: <AlertCircle size={14} /> },
  };

  const overallStatus = metrics.some(m => m.status === 'critical') ? 'critical' : metrics.some(m => m.status === 'warning') ? 'warning' : 'good';
  const overallCfg = statusConfig[overallStatus];

  const SECTIONS = [
    { key: 'overview', label: 'Vue d\'ensemble' },
    { key: 'athletes', label: 'Conformité Athlètes' },
    { key: 'activity', label: 'Activité Récente' },
  ];

  return (
    <div className="space-y-4">
      {loading ? (
        <div className="flex items-center justify-center h-48"><RefreshCw size={20} className="animate-spin text-red-500" /></div>
      ) : (
        <>
          {/* Overall status banner */}
          <div className={`flex items-center gap-3 px-5 py-4 rounded-xl border ${overallCfg.bg} ${overallCfg.border}`}>
            <div className={overallCfg.text}>{overallCfg.icon}</div>
            <div className="flex-1">
              <p className={`font-semibold text-sm ${overallCfg.text}`}>
                Statut Global de Conformité: {overallCfg.label}
              </p>
              <p className={`text-xs mt-0.5 ${overallCfg.text} opacity-80`}>
                {metrics.filter(m => m.status === 'good').length}/{metrics.length} indicateurs conformes
              </p>
            </div>
            <button onClick={fetchCompliance} className={`p-2 rounded-lg ${overallCfg.text} hover:opacity-70 transition-opacity`}>
              <RefreshCw size={14} />
            </button>
          </div>

          {/* Metrics grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {metrics.map(metric => {
              const cfg = statusConfig[metric.status];
              const pct = metric.total > 0 ? Math.round((metric.value / metric.total) * 100) : 0;
              return (
                <div key={metric.label} className={`bg-white rounded-xl border ${cfg.border} p-4 space-y-3`}>
                  <div className="flex items-start justify-between">
                    <div className={`p-2 rounded-lg ${cfg.bg} ${cfg.text}`}>{metric.icon}</div>
                    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.border} ${cfg.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                      {cfg.label}
                    </span>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-gray-800">{metric.value}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{metric.label}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{metric.description}</p>
                  </div>
                  {metric.total > 0 && metric.total !== metric.value && (
                    <div>
                      <div className="flex justify-between text-xs text-gray-500 mb-1">
                        <span>{pct}%</span>
                        <span>/{metric.total}</span>
                      </div>
                      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${metric.status === 'good' ? 'bg-emerald-400' : metric.status === 'warning' ? 'bg-amber-400' : 'bg-red-400'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Recent audit activity */}
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <button
              onClick={() => setExpandedSection(expandedSection === 'activity' ? null : 'activity')}
              className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-200 hover:bg-gray-100 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Activity size={14} className="text-gray-500" />
                <span className="text-sm font-semibold text-gray-700">Activité Récente — Audit Fédéral</span>
                <span className="text-xs text-gray-400">({recentActions.length} entrées)</span>
              </div>
              {expandedSection === 'activity' ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
            </button>
            {expandedSection === 'activity' && (
              <div className="divide-y divide-gray-100">
                {recentActions.length === 0 ? (
                  <div className="text-center py-8 text-gray-400 text-sm">Aucune activité récente</div>
                ) : recentActions.map(entry => (
                  <div key={entry.id} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50/50 transition-colors">
                    <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                      <User size={14} className="text-gray-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getActionColor(entry.action)}`}>
                          {entry.action}
                        </span>
                        {entry.entity_type && (
                          <span className="text-xs text-gray-600">{entry.entity_type}</span>
                        )}
                      </div>
                      <p className="text-xs text-gray-400 mt-0.5">{fmtDate(entry.created_at)}</p>
                    </div>
                    {entry.status && (
                      <span className={`px-2 py-0.5 rounded-full text-xs border ${STATUS_COLORS[entry.status] ?? STATUS_COLORS.info}`}>
                        {entry.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MasterAdminPage() {
  useSuperAdminGuard();
  const { toasts, removeToast } = useToast();
  const [activeTab, setActiveTab] = useState<ActiveTab>('settings');

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="p-2.5 bg-red-600 rounded-xl shadow-sm">
              <Crown size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Administration Maître</h1>
              <p className="text-sm text-gray-500">Paramètres système, rôles, audit et conformité fédérale</p>
            </div>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex gap-1 bg-white rounded-xl border border-gray-200 p-1 mb-6 overflow-x-auto">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap flex-1 justify-center ${
                activeTab === tab.key
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div>
          {activeTab === 'settings'   && <SystemSettingsTab />}
          {activeTab === 'roles'      && <RolesPermissionsTab />}
          {activeTab === 'audit'      && <AuditLogsTab />}
          {activeTab === 'compliance' && <ComplianceTab />}
        </div>
      </div>
    </div>
  );
}
