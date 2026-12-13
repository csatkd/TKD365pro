'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { Shield, Save, RefreshCw, AlertCircle, Eye, PenLine, FilePlus, Eraser, ChevronDown, ChevronRight, Check, X, Lock, RotateCcw, Grid3X3, Layers } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CustomRole {
  id: string;
  name: string;
  label: string;
  color: string;
  is_system: boolean;
}

interface PermissionCell {
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

type PermissionKey = keyof PermissionCell;

interface ModulePermissionRow {
  module_key: string;
  resource_type: string;
  permissions: Record<string, PermissionCell>; // roleId -> PermissionCell
}

// ─── Constants ────────────────────────────────────────────────────────────────

const MODULES: { key: string; label: string; icon: string; resources: string[] }[] = [
  { key: 'users', label: 'Utilisateurs', icon: '👥', resources: ['default', 'athletes', 'coaches', 'referees', 'staff'] },
  { key: 'clubs', label: 'Clubs & Ligues', icon: '🏛️', resources: ['default', 'clubs', 'ligues', 'affiliations'] },
  { key: 'competitions', label: 'Compétitions', icon: '🏆', resources: ['default', 'kyorugi', 'poomsae', 'brackets', 'results'] },
  { key: 'events', label: 'Événements', icon: '📅', resources: ['default', 'registrations', 'files', 'fees'] },
  { key: 'athletes', label: 'Athlètes', icon: '🥋', resources: ['default', 'profiles', 'grades', 'performance', 'history'] },
  { key: 'grades', label: 'Grades & Passages', icon: '🎖️', resources: ['default', 'passages', 'certifications'] },
  { key: 'formations', label: 'Formations', icon: '📚', resources: ['default', 'sessions', 'attendances'] },
  { key: 'documents', label: 'Documents', icon: '📄', resources: ['default', 'federation', 'certificates', 'reports'] },
  { key: 'reports', label: 'Rapports & KPIs', icon: '📊', resources: ['default', 'exports', 'analytics'] },
  { key: 'messaging', label: 'Messagerie', icon: '💬', resources: ['default', 'conversations', 'notifications'] },
  { key: 'designations', label: 'Désignations', icon: '📋', resources: ['default', 'referee_assignments'] },
  { key: 'credentials', label: 'Accréditations', icon: '🪪', resources: ['default', 'badges', 'certificates', 'templates'] },
  { key: 'settings', label: 'Paramètres', icon: '⚙️', resources: ['default', 'system', 'roles', 'permissions'] },
  { key: 'audit', label: 'Journal Audit', icon: '🔍', resources: ['default', 'logs', 'timeline'] },
];

const PERM_ICONS: Record<PermissionKey, React.ReactNode> = {
  can_view: <Eye size={11} />,
  can_create: <FilePlus size={11} />,
  can_edit: <PenLine size={11} />,
  can_delete: <Eraser size={11} />,
};

const PERM_LABELS: Record<PermissionKey, string> = {
  can_view: 'Voir',
  can_create: 'Créer',
  can_edit: 'Modifier',
  can_delete: 'Supprimer',
};

const PERM_COLORS: Record<PermissionKey, string> = {
  can_view: 'bg-blue-500',
  can_create: 'bg-green-500',
  can_edit: 'bg-amber-500',
  can_delete: 'bg-red-500',
};

const EMPTY_PERM: PermissionCell = { can_view: false, can_create: false, can_edit: false, can_delete: false };
const FULL_PERM: PermissionCell = { can_view: true, can_create: true, can_edit: true, can_delete: true };

// ─── Helpers ──────────────────────────────────────────────────────────────────

function permKey(p: PermissionCell): string {
  return `${p.can_view ? 1 : 0}${p.can_create ? 1 : 0}${p.can_edit ? 1 : 0}${p.can_delete ? 1 : 0}`;
}

function isFullAccess(p: PermissionCell) { return p.can_view && p.can_create && p.can_edit && p.can_delete; }
function isNoAccess(p: PermissionCell) { return !p.can_view && !p.can_create && !p.can_edit && !p.can_delete; }
function isReadOnly(p: PermissionCell) { return p.can_view && !p.can_create && !p.can_edit && !p.can_delete; }

// ─── Permission Cell Component ────────────────────────────────────────────────

function PermCell({
  perm, onChange, disabled,
}: {
  perm: PermissionCell;
  onChange: (p: PermissionCell) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);

  const bg = isFullAccess(perm)
    ? 'bg-green-50 border-green-300 hover:bg-green-100'
    : isNoAccess(perm)
    ? 'bg-gray-50 border-gray-200 hover:bg-gray-100'
    : isReadOnly(perm)
    ? 'bg-blue-50 border-blue-200 hover:bg-blue-100' :'bg-amber-50 border-amber-200 hover:bg-amber-100';

  return (
    <div className="relative">
      <button
        onClick={() => !disabled && setOpen((o) => !o)}
        disabled={disabled}
        className={`w-full min-h-[44px] rounded-lg border text-xs font-medium transition-all flex flex-col items-center justify-center gap-0.5 px-1 ${bg} ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        {isFullAccess(perm) ? (
          <span className="text-green-700 font-semibold text-[10px]">Complet</span>
        ) : isNoAccess(perm) ? (
          <span className="text-gray-400 text-[10px]">Aucun</span>
        ) : isReadOnly(perm) ? (
          <span className="text-blue-600 text-[10px]">Lecture</span>
        ) : (
          <div className="flex gap-0.5 flex-wrap justify-center">
            {(Object.keys(PERM_ICONS) as PermissionKey[]).map((k) =>
              perm[k] ? (
                <span key={k} className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-white ${PERM_COLORS[k]}`}>
                  {PERM_ICONS[k]}
                </span>
              ) : null
            )}
          </div>
        )}
      </button>

      {open && !disabled && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute z-50 top-full mt-1 left-0 bg-white border border-gray-200 rounded-xl shadow-xl p-3 min-w-[160px]">
            <div className="flex gap-1 mb-2">
              <button
                onClick={() => { onChange(FULL_PERM); setOpen(false); }}
                className="flex-1 text-[10px] bg-green-50 text-green-700 border border-green-200 rounded-lg py-1 hover:bg-green-100 font-medium"
              >
                Tout
              </button>
              <button
                onClick={() => { onChange({ ...EMPTY_PERM, can_view: true }); setOpen(false); }}
                className="flex-1 text-[10px] bg-blue-50 text-blue-700 border border-blue-200 rounded-lg py-1 hover:bg-blue-100 font-medium"
              >
                Lecture
              </button>
              <button
                onClick={() => { onChange(EMPTY_PERM); setOpen(false); }}
                className="flex-1 text-[10px] bg-gray-50 text-gray-600 border border-gray-200 rounded-lg py-1 hover:bg-gray-100 font-medium"
              >
                Aucun
              </button>
            </div>
            <div className="space-y-1">
              {(Object.keys(PERM_ICONS) as PermissionKey[]).map((k) => (
                <label key={k} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 rounded-lg px-1 py-0.5">
                  <input
                    type="checkbox"
                    checked={perm[k]}
                    onChange={(e) => onChange({ ...perm, [k]: e.target.checked })}
                    className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                  />
                  <span className={`w-4 h-4 rounded-full flex items-center justify-center text-white ${PERM_COLORS[k]}`}>
                    {PERM_ICONS[k]}
                  </span>
                  <span className="text-xs text-gray-700">{PERM_LABELS[k]}</span>
                </label>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminPermissionsPage() {
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const { profile, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();

  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [matrix, setMatrix] = useState<Record<string, Record<string, PermissionCell>>>({});
  // matrix[`${module_key}::${resource_type}`][roleId] = PermissionCell
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set(['users', 'competitions', 'athletes']));
  const [filterRole, setFilterRole] = useState<string>('all');
  const [showResourceTypes, setShowResourceTypes] = useState(false);
  const [activeTab, setActiveTab] = useState<'matrix' | 'summary'>('matrix');

  // ── Load data ──────────────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rolesRes, permsRes] = await Promise.all([
        supabase.from('custom_roles').select('id, name, label, color, is_system').order('is_system', { ascending: false }).order('label'),
        supabase.from('role_module_permissions').select('role_id, module_key, resource_type, can_view, can_create, can_edit, can_delete'),
      ]);

      if (rolesRes.error) throw rolesRes.error;
      setRoles(rolesRes.data || []);

      const newMatrix: Record<string, Record<string, PermissionCell>> = {};
      (permsRes.data || []).forEach((p) => {
        const rowKey = `${p.module_key}::${p.resource_type || 'default'}`;
        if (!newMatrix[rowKey]) newMatrix[rowKey] = {};
        newMatrix[rowKey][p.role_id] = {
          can_view: p.can_view,
          can_create: p.can_create,
          can_edit: p.can_edit,
          can_delete: p.can_delete,
        };
      });
      setMatrix(newMatrix);
      setDirty(false);
    } catch (err: any) {
      toastError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // ── Update cell ────────────────────────────────────────────────────────────
  function updateCell(moduleKey: string, resourceType: string, roleId: string, perm: PermissionCell) {
    const rowKey = `${moduleKey}::${resourceType}`;
    setMatrix((prev) => ({
      ...prev,
      [rowKey]: { ...(prev[rowKey] || {}), [roleId]: perm },
    }));
    setDirty(true);
  }

  // ── Set entire row ─────────────────────────────────────────────────────────
  function setRowPerm(moduleKey: string, resourceType: string, perm: PermissionCell) {
    const rowKey = `${moduleKey}::${resourceType}`;
    const newRow: Record<string, PermissionCell> = {};
    roles.forEach((r) => { newRow[r.id] = { ...perm }; });
    setMatrix((prev) => ({ ...prev, [rowKey]: newRow }));
    setDirty(true);
  }

  // ── Set entire column ──────────────────────────────────────────────────────
  function setColumnPerm(roleId: string, perm: PermissionCell) {
    setMatrix((prev) => {
      const next = { ...prev };
      MODULES.forEach((mod) => {
        const resources = showResourceTypes ? mod.resources : ['default'];
        resources.forEach((res) => {
          const rowKey = `${mod.key}::${res}`;
          next[rowKey] = { ...(next[rowKey] || {}), [roleId]: { ...perm } };
        });
      });
      return next;
    });
    setDirty(true);
  }

  // ── Save ───────────────────────────────────────────────────────────────────
  async function handleSave() {
    setSaving(true);
    try {
      const upserts: any[] = [];
      MODULES.forEach((mod) => {
        const resources = showResourceTypes ? mod.resources : ['default'];
        resources.forEach((res) => {
          const rowKey = `${mod.key}::${res}`;
          roles.forEach((role) => {
            const perm = matrix[rowKey]?.[role.id] || EMPTY_PERM;
            upserts.push({
              role_id: role.id,
              module_key: mod.key,
              resource_type: res,
              can_view: perm.can_view,
              can_create: perm.can_create,
              can_edit: perm.can_edit,
              can_delete: perm.can_delete,
            });
          });
        });
      });

      const { error } = await supabase
        .from('role_module_permissions')
        .upsert(upserts, { onConflict: 'role_id,module_key,resource_type' });

      if (error) throw error;

      toastSuccess('Matrice de permissions sauvegardée avec succès');
      setDirty(false);
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  }

  // ── Toggle module expand ───────────────────────────────────────────────────
  function toggleModule(key: string) {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const visibleRoles = filterRole === 'all' ? roles : roles.filter((r) => r.id === filterRole);

  // ── Access guard ──────────────────────────────────────────────────────────
  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <main className="max-w-screen-xl mx-auto px-4 py-16 flex flex-col items-center justify-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center">
            <Lock size={28} className="text-red-500" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">Accès réservé au Super Administrateur</h1>
          <p className="text-sm text-gray-500 text-center max-w-sm">
            Ce panneau est exclusivement accessible au Super Administrateur.
          </p>
        </main>
      </div>
    );
  }

  // ── Summary stats ──────────────────────────────────────────────────────────
  function getRoleSummary(roleId: string) {
    let full = 0, readOnly = 0, none = 0, partial = 0;
    MODULES.forEach((mod) => {
      const perm = matrix[`${mod.key}::default`]?.[roleId] || EMPTY_PERM;
      if (isFullAccess(perm)) full++;
      else if (isReadOnly(perm)) readOnly++;
      else if (isNoAccess(perm)) none++;
      else partial++;
    });
    return { full, readOnly, none, partial, total: MODULES.length };
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-[1600px] mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-600 to-navy-700 flex items-center justify-center shadow-md">
              <Grid3X3 size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Matrice de Permissions</h1>
              <p className="text-sm text-gray-500">Définissez les droits d'accès par rôle et module</p>
            </div>
            <span className="ml-2 px-2 py-0.5 bg-red-100 text-red-700 text-xs font-bold rounded-full border border-red-200">
              SUPER ADMIN
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setShowResourceTypes((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-all ${showResourceTypes ? 'bg-primary-50 text-primary-700 border-primary-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              <Layers size={14} />
              Types de ressources
            </button>
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="px-3 py-2 rounded-lg text-sm border border-gray-200 bg-white text-gray-700 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            >
              <option value="all">Tous les rôles</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
            <button
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 transition-all"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
            {dirty && (
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-primary-600 text-white hover:bg-primary-700 transition-all shadow-sm"
              >
                <Save size={14} />
                {saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-4 bg-white rounded-xl p-1 border border-gray-200 w-fit">
          {[
            { key: 'matrix', label: 'Matrice visuelle', icon: <Grid3X3 size={14} /> },
            { key: 'summary', label: 'Résumé par rôle', icon: <Shield size={14} /> },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as any)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === tab.key ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 mb-4 p-3 bg-white rounded-xl border border-gray-200">
          <span className="text-xs font-medium text-gray-500 self-center">Légende :</span>
          {[
            { label: 'Accès complet', bg: 'bg-green-50 border-green-300', text: 'text-green-700' },
            { label: 'Lecture seule', bg: 'bg-blue-50 border-blue-200', text: 'text-blue-600' },
            { label: 'Partiel', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700' },
            { label: 'Aucun accès', bg: 'bg-gray-50 border-gray-200', text: 'text-gray-400' },
          ].map((item) => (
            <div key={item.label} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${item.bg} ${item.text}`}>
              <div className={`w-2 h-2 rounded-full ${item.bg.replace('bg-', 'bg-').replace('50', '400').replace('border-', '')}`} />
              {item.label}
            </div>
          ))}
          <div className="flex items-center gap-3 ml-auto">
            {(Object.keys(PERM_ICONS) as PermissionKey[]).map((k) => (
              <div key={k} className="flex items-center gap-1 text-xs text-gray-500">
                <span className={`w-4 h-4 rounded-full flex items-center justify-center text-white ${PERM_COLORS[k]}`}>
                  {PERM_ICONS[k]}
                </span>
                {PERM_LABELS[k]}
              </div>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <RefreshCw size={24} className="animate-spin text-primary-500" />
          </div>
        ) : activeTab === 'matrix' ? (
          /* ── Matrix View ── */
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            {/* Sticky header row */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="sticky left-0 z-10 bg-gray-50 text-left px-4 py-3 text-xs font-semibold text-gray-600 min-w-[220px] border-r border-gray-200">
                      Module / Ressource
                    </th>
                    {visibleRoles.map((role) => (
                      <th key={role.id} className="px-2 py-3 text-center min-w-[120px]">
                        <div className="flex flex-col items-center gap-1">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${role.color}`}>
                            {role.label}
                          </span>
                          {role.is_system && (
                            <span className="text-[9px] text-gray-400 flex items-center gap-0.5">
                              <Lock size={8} /> Système
                            </span>
                          )}
                          <div className="flex gap-1 mt-1">
                            <button
                              onClick={() => setColumnPerm(role.id, FULL_PERM)}
                              title="Tout accorder"
                              className="w-5 h-5 rounded bg-green-100 text-green-700 hover:bg-green-200 flex items-center justify-center"
                            >
                              <Check size={10} />
                            </button>
                            <button
                              onClick={() => setColumnPerm(role.id, EMPTY_PERM)}
                              title="Tout révoquer"
                              className="w-5 h-5 rounded bg-red-100 text-red-600 hover:bg-red-200 flex items-center justify-center"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {MODULES.map((mod) => {
                    const isExpanded = expandedModules.has(mod.key);
                    const resources = showResourceTypes ? mod.resources : ['default'];
                    return (
                      <React.Fragment key={mod.key}>
                        {/* Module header row */}
                        <tr className="bg-gray-50/80 border-b border-gray-100 hover:bg-gray-100/80 transition-colors">
                          <td className="sticky left-0 z-10 bg-gray-50/80 px-4 py-2.5 border-r border-gray-200">
                            <div className="flex items-center gap-2">
                              {showResourceTypes && (
                                <button
                                  onClick={() => toggleModule(mod.key)}
                                  className="w-5 h-5 rounded flex items-center justify-center text-gray-500 hover:bg-gray-200"
                                >
                                  {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                </button>
                              )}
                              <span className="text-base">{mod.icon}</span>
                              <span className="text-sm font-semibold text-gray-800">{mod.label}</span>
                              {showResourceTypes && (
                                <span className="text-[10px] text-gray-400 ml-1">({mod.resources.length} ressources)</span>
                              )}
                            </div>
                          </td>
                          {visibleRoles.map((role) => {
                            const perm = matrix[`${mod.key}::default`]?.[role.id] || EMPTY_PERM;
                            return (
                              <td key={role.id} className="px-2 py-2 text-center">
                                {!showResourceTypes ? (
                                  <PermCell
                                    perm={perm}
                                    onChange={(p) => updateCell(mod.key, 'default', role.id, p)}
                                  />
                                ) : (
                                  <div className="flex gap-1 justify-center">
                                    <button
                                      onClick={() => setRowPerm(mod.key, 'default', FULL_PERM)}
                                      className="text-[9px] px-1.5 py-0.5 bg-green-50 text-green-700 border border-green-200 rounded hover:bg-green-100"
                                    >
                                      Tout
                                    </button>
                                    <button
                                      onClick={() => setRowPerm(mod.key, 'default', EMPTY_PERM)}
                                      className="text-[9px] px-1.5 py-0.5 bg-gray-50 text-gray-600 border border-gray-200 rounded hover:bg-gray-100"
                                    >
                                      Aucun
                                    </button>
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>

                        {/* Resource type rows */}
                        {showResourceTypes && isExpanded && mod.resources.filter((r) => r !== 'default').map((res) => (
                          <tr key={`${mod.key}::${res}`} className="border-b border-gray-100 hover:bg-blue-50/30 transition-colors">
                            <td className="sticky left-0 z-10 bg-white px-4 py-2 border-r border-gray-200">
                              <div className="flex items-center gap-2 pl-7">
                                <div className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                                <span className="text-xs text-gray-600 capitalize">{res.replace(/_/g, ' ')}</span>
                              </div>
                            </td>
                            {visibleRoles.map((role) => {
                              const perm = matrix[`${mod.key}::${res}`]?.[role.id] || EMPTY_PERM;
                              return (
                                <td key={role.id} className="px-2 py-1.5 text-center">
                                  <PermCell
                                    perm={perm}
                                    onChange={(p) => updateCell(mod.key, res, role.id, p)}
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* ── Summary View ── */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {roles.map((role) => {
              const summary = getRoleSummary(role.id);
              const pct = Math.round(((summary.full + summary.readOnly * 0.5 + summary.partial * 0.25) / summary.total) * 100);
              return (
                <div key={role.id} className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${role.color}`}>
                      {role.label}
                    </span>
                    {role.is_system && (
                      <span className="flex items-center gap-1 text-[10px] text-gray-400">
                        <Lock size={10} /> Système
                      </span>
                    )}
                  </div>
                  <div className="mb-3">
                    <div className="flex justify-between text-xs text-gray-500 mb-1">
                      <span>Niveau d'accès global</span>
                      <span className="font-semibold text-gray-700">{pct}%</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-primary-500 to-primary-600 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'Complet', count: summary.full, color: 'bg-green-50 text-green-700 border-green-200' },
                      { label: 'Lecture', count: summary.readOnly, color: 'bg-blue-50 text-blue-700 border-blue-200' },
                      { label: 'Partiel', count: summary.partial, color: 'bg-amber-50 text-amber-700 border-amber-200' },
                      { label: 'Aucun', count: summary.none, color: 'bg-gray-50 text-gray-500 border-gray-200' },
                    ].map((item) => (
                      <div key={item.label} className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs ${item.color}`}>
                        <span>{item.label}</span>
                        <span className="font-bold">{item.count}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 pt-3 border-t border-gray-100">
                    <div className="text-[10px] text-gray-400 mb-1.5">Modules avec accès complet :</div>
                    <div className="flex flex-wrap gap-1">
                      {MODULES.filter((mod) => isFullAccess(matrix[`${mod.key}::default`]?.[role.id] || EMPTY_PERM)).map((mod) => (
                        <span key={mod.key} className="text-[10px] px-1.5 py-0.5 bg-green-50 text-green-700 rounded border border-green-200">
                          {mod.icon} {mod.label}
                        </span>
                      ))}
                      {MODULES.filter((mod) => isFullAccess(matrix[`${mod.key}::default`]?.[role.id] || EMPTY_PERM)).length === 0 && (
                        <span className="text-[10px] text-gray-400 italic">Aucun module en accès complet</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Dirty indicator */}
        {dirty && (
          <div className="fixed bottom-6 right-6 flex items-center gap-3 bg-white border border-amber-200 rounded-2xl shadow-xl px-4 py-3 z-50">
            <AlertCircle size={16} className="text-amber-500" />
            <span className="text-sm text-gray-700">Modifications non sauvegardées</span>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700 transition-all"
            >
              <Save size={13} />
              {saving ? 'Sauvegarde...' : 'Sauvegarder'}
            </button>
            <button
              onClick={() => { loadData(); }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-200 transition-all"
            >
              <RotateCcw size={13} />
              Annuler
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
