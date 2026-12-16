'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { Shield, Plus, Trash2, Edit2, Save, X, RefreshCw, AlertCircle, ChevronDown, ChevronUp, Lock, Eye, PenLine, FilePlus, Eraser, Crown, Check, History, Clock, User, ArrowUpDown } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface GranularPermission {
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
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

interface CustomRole {
  id: string;
  name: string;
  label: string;
  description: string | null;
  color: string;
  is_system: boolean;
  created_at: string;
  updated_at: string;
  permissions?: RoleModulePermission[];
}

type GranularKey = keyof GranularPermission;

// ─── Audit Log Types ──────────────────────────────────────────────────────────

interface AuditRoleLog {
  id: string;
  action: string;
  role_id: string | null;
  role_name: string | null;
  role_label: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_code: string | null;
  changes: { before?: Record<string, any>; after?: Record<string, any> } | null;
  module_key: string | null;
  created_at: string;
}

const ACTION_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  create_role: { label: 'Rôle créé', color: 'bg-green-50 text-green-700 border-green-200', icon: <Plus size={11} /> },
  update_role: { label: 'Rôle modifié', color: 'bg-blue-50 text-blue-700 border-blue-200', icon: <Edit2 size={11} /> },
  delete_role: { label: 'Rôle supprimé', color: 'bg-red-50 text-red-600 border-red-200', icon: <Trash2 size={11} /> },
  update_permissions: { label: 'Permissions modifiées', color: 'bg-amber-50 text-amber-700 border-amber-200', icon: <Shield size={11} /> },
};

// ─── Audit Log Panel ──────────────────────────────────────────────────────────

function AuditLogPanel() {
  const supabase = createClient();
  const [logs, setLogs] = useState<AuditRoleLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterAction, setFilterAction] = useState<string>('all');
  const [expandedLog, setExpandedLog] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('audit_role_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (!error) setLogs(data || []);
    } catch {
      // silently fail — table may not have data yet
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchLogs(); }, []);

  const filtered = logs.filter((l) => filterAction === 'all' || l.action === filterAction);

  function formatDate(d: string) {
    return new Date(d).toLocaleString('fr-FR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  }

  function formatChanges(log: AuditRoleLog): string | null {
    if (!log.changes) return null;
    const parts: string[] = [];
    if (log.changes.before && log.changes.after) {
      Object.keys(log.changes.after).forEach((key) => {
        const before = log.changes?.before?.[key];
        const after = log.changes?.after?.[key];
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          parts.push(`${key}: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
        }
      });
    }
    return parts.length > 0 ? parts.join(', ') : null;
  }

  return (
    <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
      {/* Panel header */}
      <div className="px-6 py-4 border-b border-navy-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-navy-100 flex items-center justify-center">
            <History size={15} className="text-navy-600" />
          </div>
          <div>
            <h2 className="text-sm font-700 text-navy-800">Journal d'audit — Rôles & Permissions</h2>
            <p className="text-xs text-navy-400">Historique des créations, modifications et suppressions</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300"
          >
            <option value="all">Toutes les actions</option>
            {Object.entries(ACTION_CONFIG).map(([key, conf]) => (
              <option key={key} value={key}>{conf.label}</option>
            ))}
          </select>
          <button
            onClick={fetchLogs}
            className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
            title="Actualiser"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-0 border-b border-navy-100">
        {Object.entries(ACTION_CONFIG).map(([key, conf]) => {
          const count = logs.filter((l) => l.action === key).length;
          return (
            <div key={key} className="px-5 py-3 border-r border-navy-100 last:border-r-0">
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-600 border ${conf.color}`}>
                  {conf.icon}
                  {conf.label}
                </span>
              </div>
              <p className="text-xl font-800 text-navy-800">{count}</p>
            </div>
          );
        })}
      </div>

      {/* Log entries */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <RefreshCw size={20} className="animate-spin text-primary-400" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 gap-3 text-navy-400">
          <History size={28} />
          <p className="text-sm font-500">Aucune entrée dans le journal</p>
          <p className="text-xs text-center max-w-xs">
            Les actions sur les rôles et permissions apparaîtront ici automatiquement.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-navy-50">
          {filtered.map((log) => {
            const conf = ACTION_CONFIG[log.action] || { label: log.action, color: 'bg-navy-50 text-navy-600 border-navy-200', icon: <Shield size={11} /> };
            const isExpanded = expandedLog === log.id;
            const changesSummary = formatChanges(log);

            return (
              <div key={log.id} className="px-6 py-3.5 hover:bg-navy-50/20 transition-colors">
                <div className="flex items-start gap-3">
                  {/* Timeline dot */}
                  <div className="flex flex-col items-center mt-1 flex-shrink-0">
                    <div className={`w-7 h-7 rounded-full border flex items-center justify-center ${conf.color}`}>
                      {conf.icon}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-600 border ${conf.color}`}>
                        {conf.label}
                      </span>
                      {log.role_label && (
                        <span className="text-xs font-700 text-navy-800">«{log.role_label}»</span>
                      )}
                      {log.module_key && (
                        <span className="text-xs text-navy-500">module: <span className="font-600">{log.module_key}</span></span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-navy-400">
                      <span className="flex items-center gap-1">
                        <User size={11} />
                        {log.actor_name || 'Inconnu'}
                        {log.actor_code && <span className="font-mono text-navy-500">({log.actor_code})</span>}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock size={11} />
                        {formatDate(log.created_at)}
                      </span>
                    </div>

                    {changesSummary && (
                      <button
                        onClick={() => setExpandedLog(isExpanded ? null : log.id)}
                        className="mt-1.5 flex items-center gap-1 text-xs text-primary-500 hover:text-primary-700 font-500 transition-colors"
                      >
                        <ArrowUpDown size={10} />
                        {isExpanded ? 'Masquer les détails' : 'Voir les modifications'}
                      </button>
                    )}

                    {isExpanded && changesSummary && (
                      <div className="mt-2 px-3 py-2 bg-navy-50 rounded-lg border border-navy-200">
                        <p className="text-xs font-700 text-navy-600 mb-1">Modifications :</p>
                        <p className="text-xs text-navy-500 font-mono break-all">{changesSummary}</p>
                        {log.changes?.before && (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <div>
                              <p className="text-[10px] font-700 text-red-500 mb-1">Avant</p>
                              <pre className="text-[10px] text-navy-500 whitespace-pre-wrap break-all">{JSON.stringify(log.changes.before, null, 2)}</pre>
                            </div>
                            <div>
                              <p className="text-[10px] font-700 text-green-600 mb-1">Après</p>
                              <pre className="text-[10px] text-navy-500 whitespace-pre-wrap break-all">{JSON.stringify(log.changes.after, null, 2)}</pre>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Constants ────────────────────────────────────────────────────────────────

const MODULES = [
  { key: 'users', label: 'Utilisateurs', category: 'Administration' },
  { key: 'clubs', label: 'Clubs & Ligues', category: 'Administration' },
  { key: 'notifications', label: 'Notifications', category: 'Administration' },
  { key: 'events', label: 'Événements', category: 'Compétitions' },
  { key: 'competitions', label: 'Compétitions', category: 'Compétitions' },
  { key: 'designations', label: 'Désignations', category: 'Compétitions' },
  { key: 'kyorugi', label: 'Kyorugi', category: 'Compétitions' },
  { key: 'poomsae', label: 'Poomsae', category: 'Compétitions' },
  { key: 'athletes', label: 'Athlètes', category: 'Athlètes & Grades' },
  { key: 'grades', label: 'Grades', category: 'Athlètes & Grades' },
  { key: 'formations', label: 'Formations', category: 'Athlètes & Grades' },
  { key: 'documents', label: 'Documents', category: 'Données' },
  { key: 'reports', label: 'Rapports', category: 'Données' },
  { key: 'exports', label: 'Exports', category: 'Données' },
  { key: 'messaging', label: 'Messagerie', category: 'Données' },
];

const MODULE_CATEGORIES = ['Administration', 'Compétitions', 'Athlètes & Grades', 'Données'];

const GRANULAR_ACTIONS: { key: GranularKey; label: string; icon: React.ReactNode; color: string }[] = [
  { key: 'can_view', label: 'Voir', icon: <Eye size={12} />, color: 'text-blue-600 bg-blue-50 border-blue-200' },
  { key: 'can_create', label: 'Créer', icon: <FilePlus size={12} />, color: 'text-green-600 bg-green-50 border-green-200' },
  { key: 'can_edit', label: 'Modifier', icon: <PenLine size={12} />, color: 'text-amber-600 bg-amber-50 border-amber-200' },
  { key: 'can_delete', label: 'Supprimer', icon: <Eraser size={12} />, color: 'text-red-600 bg-red-50 border-red-200' },
];

const ROLE_COLORS = [
  'bg-primary-100 text-primary-700 border-primary-200',
  'bg-blue-100 text-blue-700 border-blue-200',
  'bg-purple-100 text-purple-700 border-purple-200',
  'bg-green-100 text-green-700 border-green-200',
  'bg-amber-100 text-amber-700 border-amber-200',
  'bg-red-100 text-red-700 border-red-200',
  'bg-teal-100 text-teal-700 border-teal-200',
  'bg-indigo-100 text-indigo-700 border-indigo-200',
];

const emptyGranular = (): GranularPermission => ({
  can_view: false, can_create: false, can_edit: false, can_delete: false,
});

// ─── Granular Toggle Cell ─────────────────────────────────────────────────────

function GranularCell({
  value, actionKey, onChange, disabled, color,
}: {
  value: boolean; actionKey: GranularKey; onChange: (v: boolean) => void; disabled?: boolean; color: string;
}) {
  return (
    <button
      onClick={() => !disabled && onChange(!value)}
      disabled={disabled}
      title={GRANULAR_ACTIONS.find(a => a.key === actionKey)?.label}
      className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all duration-150 ${
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer hover:scale-105'
      } ${value ? color : 'bg-navy-50 border-navy-200 text-navy-300'}`}
    >
      {value ? <Check size={11} strokeWidth={3} /> : <X size={10} strokeWidth={2} />}
    </button>
  );
}

// ─── Role Form Modal ──────────────────────────────────────────────────────────

interface RoleFormModalProps {
  role?: CustomRole | null;
  onClose: () => void;
  onSuccess: (role: CustomRole) => void;
}

function RoleFormModal({ role, onClose, onSuccess }: RoleFormModalProps) {
  const [name, setName] = useState(role?.name || '');
  const [label, setLabel] = useState(role?.label || '');
  const [description, setDescription] = useState(role?.description || '');
  const [color, setColor] = useState(role?.color || ROLE_COLORS[0]);
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();
  const isEdit = !!role;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !label.trim()) {
      error('Le nom et le libellé sont requis.');
      return;
    }
    setLoading(true);
    try {
      if (isEdit) {
        const { data, error: err } = await supabase
          .from('custom_roles')
          .update({ name: name.trim(), label: label.trim(), description: description.trim() || null, color, updated_at: new Date().toISOString() })
          .eq('id', role.id)
          .select()
          .single();
        if (err) throw err;
        success('Rôle mis à jour avec succès');
        setTimeout(() => { onSuccess(data); onClose(); }, 700);
      } else {
        const { data, error: err } = await supabase
          .from('custom_roles')
          .insert({ name: name.trim(), label: label.trim(), description: description.trim() || null, color, is_system: false })
          .select()
          .single();
        if (err) throw err;
        success('Rôle créé avec succès');
        setTimeout(() => { onSuccess(data); onClose(); }, 700);
      }
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
              <Shield size={15} className="text-primary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{isEdit ? 'Modifier le rôle' : 'Créer un nouveau rôle'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Identifiant technique <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
              placeholder="ex: club_manager"
              disabled={isEdit && role?.is_system}
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 font-mono focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all disabled:bg-navy-50 disabled:text-navy-400"
            />
            <p className="text-xs text-navy-400 mt-1">Lettres minuscules, chiffres et underscores uniquement</p>
          </div>
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Libellé affiché <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="ex: Gestionnaire de Club"
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
            />
          </div>
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Description optionnelle du rôle..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all resize-none"
            />
          </div>
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-2">Couleur du badge</label>
            <div className="flex flex-wrap gap-2">
              {ROLE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-600 transition-all ${c} ${color === c ? 'ring-2 ring-offset-1 ring-navy-400' : ''}`}
                >
                  {label || 'Rôle'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {loading ? 'Enregistrement...' : isEdit ? 'Mettre à jour' : 'Créer le rôle'}
            </button>
          </div>
        </form>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

function DeleteConfirmModal({ role, onClose, onConfirm }: { role: CustomRole; onClose: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
            <Trash2 size={18} className="text-red-600" />
          </div>
          <div>
            <h3 className="text-base font-700 text-navy-900">Supprimer le rôle</h3>
            <p className="text-xs text-navy-400">Cette action est irréversible</p>
          </div>
        </div>
        <p className="text-sm text-navy-600 mb-5">
          Êtes-vous sûr de vouloir supprimer le rôle <span className="font-700 text-navy-900">«{role.label}»</span> ?
          Toutes les permissions associées seront également supprimées.
        </p>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
            Annuler
          </button>
          <button onClick={onConfirm} className="flex-1 px-4 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-600 transition-colors">
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminRolesPage() {
  const { profile, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const [activeTab, setActiveTab] = useState<'roles' | 'audit'>('roles');
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [modulePerms, setModulePerms] = useState<Record<string, GranularPermission>>({});
  const [editedPerms, setEditedPerms] = useState<Record<string, GranularPermission>>({});
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>(
    Object.fromEntries(MODULE_CATEGORIES.map((c) => [c, true]))
  );
  const [loadingRoles, setLoadingRoles] = useState(true);
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);
  const [roleFormModal, setRoleFormModal] = useState<{ open: boolean; role?: CustomRole | null }>({ open: false });
  const [deleteModal, setDeleteModal] = useState<CustomRole | null>(null);
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const selectedRole = roles.find((r) => r.id === selectedRoleId) || null;

  // ── Fetch roles ──
  const fetchRoles = useCallback(async () => {
    setLoadingRoles(true);
    try {
      const { data, error: err } = await supabase
        .from('custom_roles')
        .select('*')
        .order('is_system', { ascending: false })
        .order('created_at');
      if (err) throw err;
      setRoles(data || []);
      if (!selectedRoleId && data && data.length > 0) {
        setSelectedRoleId(data[0].id);
      }
    } catch (e: any) {
      error(e?.message || 'Erreur chargement des rôles');
    } finally {
      setLoadingRoles(false);
    }
  }, [selectedRoleId]);

  // ── Fetch permissions for selected role ──
  const fetchPermissions = useCallback(async (roleId: string) => {
    setLoadingPerms(true);
    try {
      const { data, error: err } = await supabase
        .from('role_module_permissions')
        .select('*')
        .eq('role_id', roleId);
      if (err) throw err;
      const map: Record<string, GranularPermission> = {};
      (data || []).forEach((p: RoleModulePermission) => {
        map[p.module_key] = {
          can_view: p.can_view,
          can_create: p.can_create,
          can_edit: p.can_edit,
          can_delete: p.can_delete,
        };
      });
      setModulePerms(map);
      setEditedPerms({});
    } catch (e: any) {
      error(e?.message || 'Erreur chargement permissions');
    } finally {
      setLoadingPerms(false);
    }
  }, []);

  useEffect(() => {
    fetchRoles();
  }, []);

  useEffect(() => {
    if (selectedRoleId) {
      fetchPermissions(selectedRoleId);
    }
  }, [selectedRoleId]);

  // ── Get current perm value (edited or saved) ──
  const getPermValue = (moduleKey: string, actionKey: GranularKey): boolean => {
    if (editedPerms[moduleKey] && actionKey in editedPerms[moduleKey]) {
      return editedPerms[moduleKey][actionKey];
    }
    return modulePerms[moduleKey]?.[actionKey] ?? false;
  };

  const hasUnsavedChanges = Object.keys(editedPerms).length > 0;

  // ── Toggle permission ──
  const handleToggle = (moduleKey: string, actionKey: GranularKey, value: boolean) => {
    setEditedPerms((prev) => ({
      ...prev,
      [moduleKey]: {
        ...(prev[moduleKey] || modulePerms[moduleKey] || emptyGranular()),
        [actionKey]: value,
      },
    }));
  };

  // ── Toggle entire row (all 4 actions) ──
  const handleToggleRow = (moduleKey: string, allOn: boolean) => {
    setEditedPerms((prev) => ({
      ...prev,
      [moduleKey]: { can_view: allOn, can_create: allOn, can_edit: allOn, can_delete: allOn },
    }));
  };

  // ── Toggle entire category ──
  const handleToggleCategory = (cat: string, allOn: boolean) => {
    const catModules = MODULES.filter((m) => m.category === cat);
    const updates: Record<string, GranularPermission> = {};
    catModules.forEach((m) => {
      updates[m.key] = { can_view: allOn, can_create: allOn, can_edit: allOn, can_delete: allOn };
    });
    setEditedPerms((prev) => ({ ...prev, ...updates }));
  };

  // ── Save permissions ──
  const handleSavePermissions = async () => {
    if (!selectedRoleId || !hasUnsavedChanges) return;
    setSavingPerms(true);
    try {
      const upserts = Object.entries(editedPerms).map(([moduleKey, perm]) => ({
        role_id: selectedRoleId,
        module_key: moduleKey,
        can_view: perm.can_view,
        can_create: perm.can_create,
        can_edit: perm.can_edit,
        can_delete: perm.can_delete,
        updated_at: new Date().toISOString(),
      }));
      const { error: err } = await supabase
        .from('role_module_permissions')
        .upsert(upserts, { onConflict: 'role_id,module_key' });
      if (err) throw err;
      success('Permissions enregistrées avec succès');
      await fetchPermissions(selectedRoleId);
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSavingPerms(false);
    }
  };

  // ── Delete role ──
  const handleDeleteRole = async () => {
    if (!deleteModal) return;
    try {
      const { error: err } = await supabase.from('custom_roles').delete().eq('id', deleteModal.id);
      if (err) throw err;
      success(`Rôle «${deleteModal.label}» supprimé`);
      setDeleteModal(null);
      if (selectedRoleId === deleteModal.id) setSelectedRoleId(null);
      await fetchRoles();
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la suppression');
    }
  };

  // ── Access guard ──
  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-navy-50/30">
        <TopBar />
        <main className="max-w-screen-xl mx-auto px-4 py-16 flex flex-col items-center justify-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center">
            <Lock size={28} className="text-red-500" />
          </div>
          <h1 className="text-xl font-800 text-navy-900">Accès réservé au Super Administrateur</h1>
          <p className="text-sm text-navy-500 text-center max-w-sm">
            Ce panneau est exclusivement accessible au Super Administrateur (TKD-0001).
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
                <Crown size={18} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Panneau Super Admin — Rôles & Permissions</h1>
            </div>
            <p className="text-sm text-navy-500 ml-11.5">
              Créez, modifiez et supprimez des rôles. Assignez des permissions granulaires par module.
            </p>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-2 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 text-xs font-600">
            <Crown size={13} />
            Super Administrateur
          </div>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center gap-1 p-1 bg-white border border-navy-100 rounded-xl card-shadow mb-6 w-fit">
          <button
            onClick={() => setActiveTab('roles')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 transition-all ${
              activeTab === 'roles' ?'gradient-orange text-white shadow-sm' :'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
            }`}
          >
            <Shield size={14} />
            Rôles & Permissions
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 transition-all ${
              activeTab === 'audit' ?'gradient-orange text-white shadow-sm' :'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
            }`}
          >
            <History size={14} />
            Journal d'audit
          </button>
        </div>

        {/* Audit log tab */}
        {activeTab === 'audit' && <AuditLogPanel />}

        {/* Roles & Permissions tab */}
        {activeTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6">

          {/* ── Left: Roles List ── */}
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                <h2 className="text-sm font-700 text-navy-800">Rôles ({roles.length})</h2>
                <button
                  onClick={() => setRoleFormModal({ open: true, role: null })}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all"
                >
                  <Plus size={13} />
                  Nouveau rôle
                </button>
              </div>

              {loadingRoles ? (
                <div className="flex items-center justify-center py-10">
                  <RefreshCw size={20} className="animate-spin text-primary-400" />
                </div>
              ) : roles.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 gap-2 text-navy-400">
                  <Shield size={24} />
                  <p className="text-sm">Aucun rôle défini</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50">
                  {roles.map((role) => (
                    <div
                      key={role.id}
                      onClick={() => setSelectedRoleId(role.id)}
                      className={`flex items-center justify-between px-5 py-3.5 cursor-pointer transition-colors group ${
                        selectedRoleId === role.id ? 'bg-primary-50 border-l-2 border-primary-500' : 'hover:bg-navy-50/60'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-700 border ${role.color}`}>
                            {role.label}
                          </span>
                          {role.is_system && (
                            <span className="text-xs text-navy-400 font-500">Système</span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-navy-400 truncate">{role.name}</p>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); setRoleFormModal({ open: true, role }); }}
                          className="p-1.5 rounded-lg hover:bg-blue-100 text-navy-400 hover:text-blue-600 transition-colors"
                          title="Modifier"
                        >
                          <Edit2 size={13} />
                        </button>
                        {!role.is_system && (
                          <button
                            onClick={(e) => { e.stopPropagation(); setDeleteModal(role); }}
                            className="p-1.5 rounded-lg hover:bg-red-100 text-navy-400 hover:text-red-600 transition-colors"
                            title="Supprimer"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Legend */}
            <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-4">
              <p className="text-xs font-700 text-navy-600 mb-3 uppercase tracking-wide">Légende des permissions</p>
              <div className="space-y-2">
                {GRANULAR_ACTIONS.map((a) => (
                  <div key={a.key} className="flex items-center gap-2">
                    <span className={`w-6 h-6 rounded-md border flex items-center justify-center text-xs ${a.color}`}>
                      {a.icon}
                    </span>
                    <span className="text-xs text-navy-600 font-500">{a.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ── Right: Permissions Matrix ── */}
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
            {!selectedRole ? (
              <div className="flex flex-col items-center justify-center h-64 gap-3 text-navy-400">
                <Shield size={32} />
                <p className="text-sm font-500">Sélectionnez un rôle pour gérer ses permissions</p>
              </div>
            ) : (
              <>
                {/* Panel header */}
                <div className="px-6 py-4 border-b border-navy-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className={`px-3 py-1 rounded-lg border text-sm font-700 ${selectedRole.color}`}>
                      {selectedRole.label}
                    </span>
                    {selectedRole.description && (
                      <p className="text-xs text-navy-400">{selectedRole.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {hasUnsavedChanges && (
                      <div className="flex items-center gap-1.5 text-xs text-amber-600 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                        <AlertCircle size={12} />
                        Modifications non sauvegardées
                      </div>
                    )}
                    <button
                      onClick={() => setEditedPerms({})}
                      disabled={!hasUnsavedChanges}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-xs font-600 text-navy-600 hover:bg-navy-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <X size={12} />
                      Annuler
                    </button>
                    <button
                      onClick={handleSavePermissions}
                      disabled={!hasUnsavedChanges || savingPerms}
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {savingPerms ? <RefreshCw size={12} className="animate-spin" /> : <Save size={12} />}
                      {savingPerms ? 'Enregistrement...' : 'Enregistrer'}
                    </button>
                  </div>
                </div>

                {/* Column headers */}
                <div className="px-6 py-3 bg-navy-50/50 border-b border-navy-100">
                  <div className="grid grid-cols-[1fr_repeat(4,_44px)_80px] gap-2 items-center">
                    <span className="text-xs font-700 text-navy-500 uppercase tracking-wide">Module</span>
                    {GRANULAR_ACTIONS.map((a) => (
                      <div key={a.key} className="flex flex-col items-center gap-0.5">
                        <span className={`w-6 h-6 rounded-md border flex items-center justify-center ${a.color}`}>
                          {a.icon}
                        </span>
                        <span className="text-[10px] font-600 text-navy-400">{a.label}</span>
                      </div>
                    ))}
                    <span className="text-xs font-700 text-navy-500 uppercase tracking-wide text-center">Tout</span>
                  </div>
                </div>

                {/* Permissions by category */}
                {loadingPerms ? (
                  <div className="flex items-center justify-center py-16">
                    <RefreshCw size={22} className="animate-spin text-primary-400" />
                  </div>
                ) : (
                  <div className="divide-y divide-navy-50">
                    {MODULE_CATEGORIES.map((cat) => {
                      const catModules = MODULES.filter((m) => m.category === cat);
                      const isExpanded = expandedCategories[cat];
                      const allCatOn = catModules.every((m) =>
                        GRANULAR_ACTIONS.every((a) => getPermValue(m.key, a.key))
                      );
                      return (
                        <React.Fragment key={cat}>
                          {/* Category header */}
                          <div className="flex items-center justify-between px-6 py-2.5 bg-navy-50/40 cursor-pointer hover:bg-navy-50 transition-colors"
                            onClick={() => setExpandedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }))}>
                            <div className="flex items-center gap-2">
                              {isExpanded ? <ChevronUp size={13} className="text-navy-400" /> : <ChevronDown size={13} className="text-navy-400" />}
                              <span className="text-xs font-700 text-navy-600 uppercase tracking-wide">{cat}</span>
                              <span className="text-xs text-navy-400">({catModules.length} modules)</span>
                            </div>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleToggleCategory(cat, !allCatOn); }}
                              className={`text-xs font-600 px-2.5 py-1 rounded-lg border transition-colors ${
                                allCatOn
                                  ? 'bg-primary-50 border-primary-200 text-primary-600 hover:bg-primary-100' :'bg-navy-50 border-navy-200 text-navy-500 hover:bg-navy-100'
                              }`}
                            >
                              {allCatOn ? 'Tout retirer' : 'Tout accorder'}
                            </button>
                          </div>

                          {/* Module rows */}
                          {isExpanded && catModules.map((mod, idx) => {
                            const rowAllOn = GRANULAR_ACTIONS.every((a) => getPermValue(mod.key, a.key));
                            return (
                              <div
                                key={mod.key}
                                className={`px-6 py-3 grid grid-cols-[1fr_repeat(4,_44px)_80px] gap-2 items-center border-b border-navy-50/60 hover:bg-navy-50/20 transition-colors ${idx % 2 === 0 ? '' : 'bg-navy-50/10'}`}
                              >
                                <span className="text-sm text-navy-700 font-500">{mod.label}</span>
                                {GRANULAR_ACTIONS.map((a) => (
                                  <div key={a.key} className="flex justify-center">
                                    <GranularCell
                                      value={getPermValue(mod.key, a.key)}
                                      actionKey={a.key}
                                      onChange={(v) => handleToggle(mod.key, a.key, v)}
                                      color={a.color}
                                    />
                                  </div>
                                ))}
                                <div className="flex justify-center">
                                  <button
                                    onClick={() => handleToggleRow(mod.key, !rowAllOn)}
                                    className={`text-xs font-600 px-2 py-1 rounded-lg border transition-colors ${
                                      rowAllOn
                                        ? 'bg-primary-50 border-primary-200 text-primary-600 hover:bg-primary-100' :'bg-navy-50 border-navy-200 text-navy-500 hover:bg-navy-100'
                                    }`}
                                  >
                                    {rowAllOn ? 'Retirer' : 'Tout'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        )}
      </main>

      {/* Modals */}
      {roleFormModal.open && (
        <RoleFormModal
          role={roleFormModal.role}
          onClose={() => setRoleFormModal({ open: false })}
          onSuccess={async () => { await fetchRoles(); }}
        />
      )}
      {deleteModal && (
        <DeleteConfirmModal
          role={deleteModal}
          onClose={() => setDeleteModal(null)}
          onConfirm={handleDeleteRole}
        />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
