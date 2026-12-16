'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { logAuditEvent } from '@/lib/auditLogger';
import { Shield, Users, Search, RefreshCw, Save, ChevronDown, ChevronUp, X, AlertCircle, UserCog, Lock, Unlock, Edit2, Eye, UserPlus, History, Clock } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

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
  description: string | null;
  updated_at: string;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  tkd_code: string | null;
  role: FederationRole;
  ligue_id: string | null;
  club_id: string | null;
  is_active: boolean;
  created_at: string;
}

interface RoleAssignmentLog {
  id: string;
  action_type: string;
  actor_name: string;
  actor_email: string;
  actor_role: string;
  target: string;
  description: string;
  severity: string;
  created_at: string;
  metadata: Record<string, string>;
}

type PermissionKey = keyof Omit<RolePermission, 'id' | 'role' | 'description' | 'updated_at'>;

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_OPTIONS: { value: FederationRole; label: string; color: string }[] = [
  { value: 'federation', label: 'Fédération', color: 'bg-primary-100 text-primary-700 border-primary-200' },
  { value: 'ligue', label: 'Ligue', color: 'bg-blue-100 text-blue-700 border-blue-200' },
  { value: 'club', label: 'Club', color: 'bg-secondary-100 text-secondary-700 border-secondary-200' },
  { value: 'coach', label: 'Coach', color: 'bg-purple-100 text-purple-700 border-purple-200' },
  { value: 'arbitre', label: 'Arbitre', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'maitre', label: 'Maître', color: 'bg-red-100 text-red-700 border-red-200' },
  { value: 'athlete', label: 'Athlète', color: 'bg-navy-100 text-navy-700 border-navy-200' },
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

const CATEGORIES = ['Administration', 'Compétitions', 'Athlètes & Grades', 'Données'];

const SEVERITY_CONFIG: Record<string, { label: string; color: string }> = {
  critical: { label: 'Critique', color: 'bg-red-100 text-red-700 border-red-200' },
  warning:  { label: 'Attention', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  info:     { label: 'Info', color: 'bg-blue-100 text-blue-700 border-blue-200' },
};

// ─── Permission Toggle ────────────────────────────────────────────────────────

function PermToggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      onClick={() => !disabled && onChange(!value)}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus:outline-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${value ? 'bg-primary-500' : 'bg-navy-200'}`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ${
          value ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

// ─── Edit Role Modal ──────────────────────────────────────────────────────────

interface EditUserRoleModalProps {
  user: UserProfile;
  onClose: () => void;
  onSuccess: () => void;
}

function EditUserRoleModal({ user, onClose, onSuccess }: EditUserRoleModalProps) {
  const [role, setRole] = useState<FederationRole>(user.role);
  const [isActive, setIsActive] = useState(user.is_active);
  const [loading, setLoading] = useState(false);
  const { profile } = useAuth();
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

      // Audit log
      await logAuditEvent({
        action_type: 'role_assigned',
        severity: 'critical',
        actor_name: profile?.fullName ?? 'Admin',
        actor_email: profile?.email ?? '',
        actor_role: profile?.role ?? 'federation',
        target: `${user.full_name} (${user.email})`,
        description: `Rôle modifié : ${user.role} → ${role}${!isActive ? ' | Compte désactivé' : ''}`,
        metadata: {
          user_id: user.id,
          old_role: user.role,
          new_role: role,
          is_active: String(isActive),
        },
      });

      success(`Rôle mis à jour pour ${user.full_name}`);
      setTimeout(() => { onSuccess(); onClose(); }, 900);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm animate-fade-in">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <UserCog size={16} className="text-blue-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">Modifier l'accès utilisateur</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3 p-3 bg-navy-50 rounded-xl">
            <div className="w-9 h-9 rounded-full gradient-orange flex items-center justify-center text-white text-sm font-700 shrink-0">
              {user.full_name?.charAt(0)?.toUpperCase() || '?'}
            </div>
            <div>
              <p className="text-sm font-600 text-navy-800">{user.full_name}</p>
              <p className="text-xs text-navy-400">{user.email}</p>
              {user.tkd_code && <p className="text-xs font-mono text-navy-500">{user.tkd_code}</p>}
            </div>
          </div>
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle assigné</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as FederationRole)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between p-3 bg-navy-50 rounded-xl">
            <div>
              <p className="text-sm font-600 text-navy-700">Compte actif</p>
              <p className="text-xs text-navy-400">Désactiver bloque l'accès immédiatement</p>
            </div>
            <PermToggle value={isActive} onChange={setIsActive} />
          </div>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              onClick={handleSave}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {loading ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Role Assignment Form ─────────────────────────────────────────────────────

interface RoleAssignmentFormProps {
  users: UserProfile[];
  onSuccess: () => void;
}

function RoleAssignmentForm({ users, onSuccess }: RoleAssignmentFormProps) {
  const { profile } = useAuth();
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<FederationRole>('athlete');
  const [ligueId, setLigueId] = useState('');
  const [clubId, setClubId] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [userSearch, setUserSearch] = useState('');

  const selectedUser = users.find((u) => u.id === selectedUserId);

  const filteredUsers = users.filter((u) =>
    !userSearch ||
    u.full_name?.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.email?.toLowerCase().includes(userSearch.toLowerCase())
  );

  const requiresLigue = selectedRole === 'ligue';
  const requiresClub = selectedRole === 'club' || selectedRole === 'coach' || selectedRole === 'maitre';

  const handleAssign = async () => {
    if (!selectedUserId) { error('Sélectionnez un utilisateur.'); return; }
    if (requiresLigue && !ligueId.trim()) { error('L\'ID de ligue est requis pour ce rôle.'); return; }
    if (requiresClub && !clubId.trim()) { error('L\'ID de club est requis pour ce rôle.'); return; }

    setSaving(true);
    try {
      const updatePayload: Record<string, any> = { role: selectedRole };
      if (requiresLigue) updatePayload.ligue_id = ligueId.trim() || null;
      if (requiresClub) updatePayload.club_id = clubId.trim() || null;

      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update(updatePayload)
        .eq('id', selectedUserId);
      if (dbErr) throw dbErr;

      // Audit log
      await logAuditEvent({
        action_type: 'role_assigned',
        severity: 'critical',
        actor_name: profile?.fullName ?? 'Admin',
        actor_email: profile?.email ?? '',
        actor_role: profile?.role ?? 'federation',
        target: `${selectedUser?.full_name} (${selectedUser?.email})`,
        description: `Assignation de rôle : ${selectedUser?.role} → ${selectedRole}${reason ? ` | Motif : ${reason}` : ''}`,
        metadata: {
          user_id: selectedUserId,
          old_role: selectedUser?.role ?? '',
          new_role: selectedRole,
          ligue_id: ligueId || '',
          club_id: clubId || '',
          reason: reason || '',
        },
      });

      success(`Rôle "${ROLE_OPTIONS.find(r => r.value === selectedRole)?.label}" assigné à ${selectedUser?.full_name}`);
      setSelectedUserId('');
      setSelectedRole('athlete');
      setLigueId('');
      setClubId('');
      setReason('');
      setUserSearch('');
      onSuccess();
    } catch (err: any) {
      error(err?.message || 'Erreur lors de l\'assignation.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
      <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-6 space-y-5">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center">
            <UserPlus size={16} className="text-green-600" />
          </div>
          <div>
            <h2 className="text-base font-700 text-navy-900">Formulaire d'assignation de rôle</h2>
            <p className="text-xs text-navy-400">Chaque modification est enregistrée dans le journal d'audit</p>
          </div>
        </div>

        {/* User search + select */}
        <div>
          <label className="block text-sm font-600 text-navy-700 mb-1.5">Utilisateur *</label>
          <div className="relative mb-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Rechercher un utilisateur..."
              className="w-full pl-8 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
            />
          </div>
          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
            size={4}
          >
            <option value="">— Sélectionner un utilisateur —</option>
            {filteredUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} ({u.email}) — {ROLE_OPTIONS.find(r => r.value === u.role)?.label ?? u.role}
              </option>
            ))}
          </select>
          {selectedUser && (
            <div className="mt-2 flex items-center gap-2 px-3 py-2 bg-primary-50 border border-primary-200 rounded-xl">
              <div className="w-7 h-7 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                {selectedUser.full_name?.charAt(0)?.toUpperCase() || '?'}
              </div>
              <div>
                <p className="text-xs font-600 text-navy-800">{selectedUser.full_name}</p>
                <p className="text-xs text-navy-500">Rôle actuel : <span className="font-600">{ROLE_OPTIONS.find(r => r.value === selectedUser.role)?.label}</span></p>
              </div>
            </div>
          )}
        </div>

        {/* Role selector */}
        <div>
          <label className="block text-sm font-600 text-navy-700 mb-1.5">Nouveau rôle *</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {ROLE_OPTIONS.map((r) => (
              <button
                key={r.value}
                onClick={() => setSelectedRole(r.value)}
                className={`px-3 py-2 rounded-xl text-xs font-700 border transition-all ${
                  selectedRole === r.value
                    ? r.color + ' ring-2 ring-offset-1 ring-primary-300 shadow-sm'
                    : 'bg-white text-navy-500 border-navy-200 hover:bg-navy-50'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* Contextual fields */}
        {requiresLigue && (
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">
              ID de Ligue <span className="text-red-500">*</span>
              <span className="text-xs font-400 text-navy-400 ml-1">(requis pour le rôle Ligue)</span>
            </label>
            <input
              type="text"
              value={ligueId}
              onChange={(e) => setLigueId(e.target.value)}
              placeholder="UUID de la ligue..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
            />
          </div>
        )}

        {requiresClub && (
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">
              ID de Club <span className="text-red-500">*</span>
              <span className="text-xs font-400 text-navy-400 ml-1">(requis pour ce rôle)</span>
            </label>
            <input
              type="text"
              value={clubId}
              onChange={(e) => setClubId(e.target.value)}
              placeholder="UUID du club..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
            />
          </div>
        )}

        {/* Reason */}
        <div>
          <label className="block text-sm font-600 text-navy-700 mb-1.5">Motif de l'assignation</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Expliquez la raison de ce changement de rôle (optionnel)..."
            rows={2}
            className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all resize-none"
          />
        </div>

        {/* Audit notice */}
        <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-xl">
          <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-700">
            Cette action sera enregistrée dans le journal d'audit avec votre identité, la date et le motif.
          </p>
        </div>

        <button
          onClick={handleAssign}
          disabled={saving || !selectedUserId}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? <RefreshCw size={15} className="animate-spin" /> : <UserPlus size={15} />}
          {saving ? 'Assignation en cours...' : 'Assigner le rôle'}
        </button>
      </div>
    </>
  );
}

// ─── Audit Log Panel ──────────────────────────────────────────────────────────

function AuditLogPanel() {
  const supabase = createClient();
  const [logs, setLogs] = useState<RoleAssignmentLog[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('admin_audit_events')
      .select('*')
      .eq('action_type', 'role_assigned')
      .order('created_at', { ascending: false })
      .limit(50);
    setLogs(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <RefreshCw size={20} className="animate-spin text-primary-400" />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
        <div className="flex items-center gap-2.5">
          <History size={16} className="text-navy-500" />
          <h2 className="text-base font-700 text-navy-900">Journal d'audit — Assignations de rôles</h2>
        </div>
        <button
          onClick={fetchLogs}
          className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
          title="Actualiser"
        >
          <RefreshCw size={14} />
        </button>
      </div>
      {logs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-navy-400">
          <History size={28} className="mb-2 opacity-40" />
          <p className="text-sm font-500">Aucune assignation de rôle enregistrée</p>
        </div>
      ) : (
        <div className="divide-y divide-navy-50">
          {logs.map((log) => {
            const sev = SEVERITY_CONFIG[log.severity] ?? SEVERITY_CONFIG.info;
            return (
              <div key={log.id} className="px-6 py-4 hover:bg-navy-50/30 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-700 border ${sev.color}`}>
                        {sev.label}
                      </span>
                      <span className="text-xs font-600 text-navy-700 truncate">{log.target}</span>
                    </div>
                    <p className="text-sm text-navy-600 mb-1">{log.description}</p>
                    <div className="flex items-center gap-3 text-xs text-navy-400">
                      <span className="flex items-center gap-1">
                        <UserCog size={11} />
                        {log.actor_name} ({log.actor_role})
                      </span>
                      {log.metadata?.old_role && log.metadata?.new_role && (
                        <span className="flex items-center gap-1">
                          <span className="px-1.5 py-0.5 bg-navy-100 rounded text-navy-600">{log.metadata.old_role}</span>
                          →
                          <span className="px-1.5 py-0.5 bg-primary-100 rounded text-primary-700">{log.metadata.new_role}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-navy-400 shrink-0">
                    <Clock size={11} />
                    {new Date(log.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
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

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function RoleManagementPage() {
  const { profile, hasRole, isSuperAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<'permissions' | 'users' | 'assign'>('permissions');
  const [permissions, setPermissions] = useState<RolePermission[]>([]);
  const [editedPerms, setEditedPerms] = useState<Record<string, Partial<RolePermission>>>({});
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState<FederationRole | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [loadingPerms, setLoadingPerms] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [savingRole, setSavingRole] = useState<string | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>(
    Object.fromEntries(CATEGORIES.map((c) => [c, true]))
  );
  const [editUserModal, setEditUserModal] = useState<UserProfile | null>(null);
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const isFedAdmin = isSuperAdmin || hasRole(['federation']);

  // ── Fetch permissions ──
  const fetchPermissions = useCallback(async () => {
    setLoadingPerms(true);
    try {
      const { data, error: err } = await supabase
        .from('role_permissions')
        .select('*')
        .order('role');
      if (err) throw err;
      setPermissions(data || []);
    } catch (e: any) {
      error(e?.message || 'Erreur chargement permissions');
    } finally {
      setLoadingPerms(false);
    }
  }, []);

  // ── Fetch users ──
  const fetchUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const { data, error: err } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, ligue_id, club_id, is_active, created_at')
        .order('full_name');
      if (err) throw err;
      setUsers(data || []);
    } catch (e: any) {
      error(e?.message || 'Erreur chargement utilisateurs');
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    fetchPermissions();
    fetchUsers();
  }, [fetchPermissions, fetchUsers]);

  // ── Real-time sync for user_profiles ──
  useEffect(() => {
    const channel = supabase
      .channel('role-mgmt-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_profiles' }, () => {
        fetchUsers();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'role_permissions' }, () => {
        fetchPermissions();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchUsers, fetchPermissions]);

  // ── Toggle permission in local state ──
  const handleTogglePerm = (roleVal: FederationRole, key: PermissionKey, value: boolean) => {
    setEditedPerms((prev) => ({
      ...prev,
      [roleVal]: { ...(prev[roleVal] || {}), [key]: value },
    }));
  };

  // ── Get current value (edited or original) ──
  const getPermValue = (roleVal: FederationRole, key: PermissionKey): boolean => {
    const edited = editedPerms[roleVal];
    if (edited && key in edited) return edited[key] as boolean;
    const perm = permissions.find((p) => p.role === roleVal);
    return perm ? (perm[key] as boolean) : false;
  };

  const hasUnsavedChanges = (roleVal: FederationRole) => {
    return roleVal in editedPerms && Object.keys(editedPerms[roleVal]).length > 0;
  };

  // ── Save role permissions ──
  const handleSaveRole = async (roleVal: FederationRole) => {
    const changes = editedPerms[roleVal];
    if (!changes || Object.keys(changes).length === 0) return;
    setSavingRole(roleVal);
    try {
      const { error: err } = await supabase
        .from('role_permissions')
        .update({ ...changes, updated_by: profile?.id })
        .eq('role', roleVal);
      if (err) throw err;

      // Audit log for permission change
      await logAuditEvent({
        action_type: 'permission_changed',
        severity: 'critical',
        actor_name: profile?.fullName ?? 'Admin',
        actor_email: profile?.email ?? '',
        actor_role: profile?.role ?? 'federation',
        target: `Rôle : ${ROLE_OPTIONS.find((r) => r.value === roleVal)?.label}`,
        description: `Permissions modifiées pour le rôle ${roleVal} : ${Object.keys(changes).join(', ')}`,
        metadata: Object.fromEntries(
          Object.entries(changes).map(([k, v]) => [k, String(v)])
        ),
      });

      success(`Permissions du rôle ${ROLE_OPTIONS.find((r) => r.value === roleVal)?.label} mises à jour`);
      setEditedPerms((prev) => {
        const next = { ...prev };
        delete next[roleVal];
        return next;
      });
      fetchPermissions();
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSavingRole(null);
    }
  };

  // ── Discard changes ──
  const handleDiscardRole = (roleVal: FederationRole) => {
    setEditedPerms((prev) => {
      const next = { ...prev };
      delete next[roleVal];
      return next;
    });
  };

  // ── Filtered users ──
  const filteredUsers = users.filter((u) => {
    const matchSearch =
      !search ||
      u.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      u.email?.toLowerCase().includes(search.toLowerCase()) ||
      u.tkd_code?.toLowerCase().includes(search.toLowerCase());
    const matchRole = filterRole === 'all' || u.role === filterRole;
    const matchStatus =
      filterStatus === 'all' ||
      (filterStatus === 'active' && u.is_active) ||
      (filterStatus === 'inactive' && !u.is_active);
    return matchSearch && matchRole && matchStatus;
  });

  // ── Toggle category expand ──
  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  // ── Stats ──
  const totalUsers = users.length;
  const activeUsers = users.filter((u) => u.is_active).length;
  const roleDistribution = ROLE_OPTIONS.map((r) => ({
    ...r,
    count: users.filter((u) => u.role === r.value).length,
  }));

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
                <Shield size={18} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Gestion des Rôles & Permissions</h1>
            </div>
            <p className="text-sm text-navy-500 ml-11.5">
              Contrôlez les accès et permissions de chaque rôle sur la plateforme
            </p>
          </div>
          {!isFedAdmin && (
            <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 text-sm">
              <AlertCircle size={15} />
              <span className="font-500">Accès lecture seule — réservé aux admins fédération</span>
            </div>
          )}
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow">
            <p className="text-xs font-600 text-navy-400 uppercase tracking-wide mb-1">Utilisateurs</p>
            <p className="text-2xl font-800 text-navy-900">{totalUsers}</p>
            <p className="text-xs text-navy-400 mt-0.5">{activeUsers} actifs</p>
          </div>
          <div className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow">
            <p className="text-xs font-600 text-navy-400 uppercase tracking-wide mb-1">Rôles définis</p>
            <p className="text-2xl font-800 text-navy-900">{permissions.length}</p>
            <p className="text-xs text-navy-400 mt-0.5">sur {ROLE_OPTIONS.length} rôles</p>
          </div>
          <div className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow">
            <p className="text-xs font-600 text-navy-400 uppercase tracking-wide mb-1">Admins fédération</p>
            <p className="text-2xl font-800 text-primary-600">
              {users.filter((u) => u.role === 'federation').length}
            </p>
            <p className="text-xs text-navy-400 mt-0.5">accès complet</p>
          </div>
          <div className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow">
            <p className="text-xs font-600 text-navy-400 uppercase tracking-wide mb-1">Comptes inactifs</p>
            <p className="text-2xl font-800 text-red-500">{totalUsers - activeUsers}</p>
            <p className="text-xs text-navy-400 mt-0.5">accès bloqué</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-navy-100/60 rounded-xl p-1 w-fit mb-6 flex-wrap">
          {[
            { key: 'permissions', label: 'Permissions par rôle', icon: <Lock size={14} /> },
            { key: 'users', label: 'Utilisateurs & Accès', icon: <Users size={14} /> },
            { key: 'assign', label: 'Assignation de rôle', icon: <UserPlus size={14} /> },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-600 transition-all duration-150 ${
                activeTab === tab.key
                  ? 'bg-white text-navy-900 shadow-sm'
                  : 'text-navy-500 hover:text-navy-700'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Tab: Permissions ── */}
        {activeTab === 'permissions' && (
          <div className="space-y-6">
            {loadingPerms ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={24} className="animate-spin text-primary-400" />
              </div>
            ) : (
              <>
                {/* Role distribution bar */}
                <div className="bg-white rounded-2xl border border-navy-100 p-5 card-shadow">
                  <p className="text-sm font-700 text-navy-700 mb-4">Distribution des utilisateurs par rôle</p>
                  <div className="flex flex-wrap gap-3">
                    {roleDistribution.map((r) => (
                      <div key={r.value} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-600 ${r.color}`}>
                        <span>{r.label}</span>
                        <span className="bg-white/60 px-1.5 py-0.5 rounded-md">{r.count}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Permission matrix by role */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
                  <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-700 text-navy-900">Matrice des permissions</h2>
                      <p className="text-xs text-navy-400 mt-0.5">Activez ou désactivez les permissions pour chaque rôle</p>
                    </div>
                    {!isFedAdmin && (
                      <div className="flex items-center gap-1.5 text-xs text-navy-400">
                        <Eye size={13} />
                        Lecture seule
                      </div>
                    )}
                  </div>

                  {/* Scrollable table */}
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px]">
                      <thead>
                        <tr className="bg-navy-50/60">
                          <th className="text-left px-6 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide w-56">
                            Permission
                          </th>
                          {ROLE_OPTIONS.map((r) => (
                            <th key={r.value} className="px-3 py-3 text-center">
                              <span className={`inline-block px-2.5 py-1 rounded-lg text-xs font-700 border ${r.color}`}>
                                {r.label}
                              </span>
                            </th>
                          ))}
                          {isFedAdmin && <th className="px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {CATEGORIES.map((cat) => {
                          const catPerms = PERMISSION_LABELS.filter((p) => p.category === cat);
                          const isExpanded = expandedCategories[cat];
                          return (
                            <React.Fragment key={cat}>
                              {/* Category header row */}
                              <tr
                                className="bg-navy-50/40 cursor-pointer hover:bg-navy-50 transition-colors"
                                onClick={() => toggleCategory(cat)}
                              >
                                <td colSpan={ROLE_OPTIONS.length + (isFedAdmin ? 2 : 1)} className="px-6 py-2.5">
                                  <div className="flex items-center gap-2">
                                    {isExpanded ? <ChevronUp size={14} className="text-navy-400" /> : <ChevronDown size={14} className="text-navy-400" />}
                                    <span className="text-xs font-700 text-navy-600 uppercase tracking-wide">{cat}</span>
                                    <span className="text-xs text-navy-400">({catPerms.length})</span>
                                  </div>
                                </td>
                              </tr>
                              {isExpanded && catPerms.map((perm, idx) => (
                                <tr key={perm.key} className={`border-b border-navy-50 hover:bg-navy-50/30 transition-colors ${idx % 2 === 0 ? '' : 'bg-navy-50/10'}`}>
                                  <td className="px-6 py-3">
                                    <span className="text-sm text-navy-700 font-500">{perm.label}</span>
                                  </td>
                                  {ROLE_OPTIONS.map((r) => (
                                    <td key={r.value} className="px-3 py-3 text-center">
                                      <div className="flex justify-center">
                                        <PermToggle
                                          value={getPermValue(r.value, perm.key)}
                                          onChange={(v) => handleTogglePerm(r.value, perm.key, v)}
                                          disabled={!isFedAdmin}
                                        />
                                      </div>
                                    </td>
                                  ))}
                                  {isFedAdmin && <td />}
                                </tr>
                              ))}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Per-role save buttons */}
                  {isFedAdmin && (
                    <div className="px-6 py-4 border-t border-navy-100 bg-navy-50/30">
                      <p className="text-xs font-600 text-navy-500 mb-3">Enregistrer les modifications par rôle :</p>
                      <div className="flex flex-wrap gap-2">
                        {ROLE_OPTIONS.map((r) => {
                          const hasChanges = hasUnsavedChanges(r.value);
                          const isSaving = savingRole === r.value;
                          return (
                            <div key={r.value} className="flex items-center gap-1">
                              {hasChanges && (
                                <>
                                  <button
                                    onClick={() => handleSaveRole(r.value)}
                                    disabled={isSaving}
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all disabled:opacity-60"
                                  >
                                    {isSaving ? <RefreshCw size={11} className="animate-spin" /> : <Save size={11} />}
                                    Sauvegarder {r.label}
                                  </button>
                                  <button
                                    onClick={() => handleDiscardRole(r.value)}
                                    className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                                    title="Annuler les modifications"
                                  >
                                    <X size={13} />
                                  </button>
                                </>
                              )}
                            </div>
                          );
                        })}
                        {Object.keys(editedPerms).length === 0 && (
                          <p className="text-xs text-navy-400 italic">Aucune modification en attente</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Role descriptions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {permissions.map((perm) => {
                    const roleOpt = ROLE_OPTIONS.find((r) => r.value === perm.role);
                    const permCount = PERMISSION_LABELS.filter((p) => getPermValue(perm.role, p.key)).length;
                    return (
                      <div key={perm.id} className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow">
                        <div className="flex items-center justify-between mb-3">
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-700 border ${roleOpt?.color}`}>
                            {roleOpt?.label}
                          </span>
                          <span className="text-xs text-navy-400 font-500">{permCount}/{PERMISSION_LABELS.length} perms</span>
                        </div>
                        <div className="w-full bg-navy-100 rounded-full h-1.5 mb-3">
                          <div
                            className="h-1.5 rounded-full gradient-orange transition-all duration-300"
                            style={{ width: `${(permCount / PERMISSION_LABELS.length) * 100}%` }}
                          />
                        </div>
                        {perm.description && (
                          <p className="text-xs text-navy-500 leading-relaxed">{perm.description}</p>
                        )}
                        <p className="text-[10px] text-navy-300 mt-2">
                          Mis à jour : {new Date(perm.updated_at).toLocaleDateString('fr-FR')}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* ── Tab: Users ── */}
        {activeTab === 'users' && (
          <div className="space-y-5">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher par nom, email ou code TKD..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                  />
                </div>
                <select
                  value={filterRole}
                  onChange={(e) => setFilterRole(e.target.value as FederationRole | 'all')}
                  className="px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                >
                  <option value="all">Tous les rôles</option>
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
                  className="px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="active">Actifs</option>
                  <option value="inactive">Inactifs</option>
                </select>
              </div>
              <p className="text-xs text-navy-400 mt-2.5">{filteredUsers.length} utilisateur(s) trouvé(s)</p>
            </div>

            {/* Users table */}
            <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
              {loadingUsers ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={24} className="animate-spin text-primary-400" />
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <Users size={32} className="mb-3 opacity-40" />
                  <p className="text-sm font-500">Aucun utilisateur trouvé</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px]">
                    <thead>
                      <tr className="bg-navy-50/60 border-b border-navy-100">
                        <th className="text-left px-6 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Utilisateur</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Permissions actives</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Inscrit le</th>
                        {isFedAdmin && <th className="px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => {
                        const roleOpt = ROLE_OPTIONS.find((r) => r.value === u.role);
                        const perm = permissions.find((p) => p.role === u.role);
                        const permCount = perm
                          ? PERMISSION_LABELS.filter((pl) => perm[pl.key as keyof RolePermission] === true).length
                          : 0;
                        return (
                          <tr key={u.id} className="border-b border-navy-50 hover:bg-navy-50/30 transition-colors">
                            <td className="px-6 py-3.5">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                                  {u.full_name?.charAt(0)?.toUpperCase() || '?'}
                                </div>
                                <div>
                                  <p className="text-sm font-600 text-navy-800">{u.full_name}</p>
                                  <p className="text-xs text-navy-400">{u.email}</p>
                                  {u.tkd_code && <p className="text-[10px] font-mono text-navy-400">{u.tkd_code}</p>}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className={`inline-block px-2.5 py-1 rounded-lg text-xs font-700 border ${roleOpt?.color}`}>
                                {roleOpt?.label}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <div className="w-20 bg-navy-100 rounded-full h-1.5">
                                  <div
                                    className="h-1.5 rounded-full gradient-orange"
                                    style={{ width: `${(permCount / PERMISSION_LABELS.length) * 100}%` }}
                                  />
                                </div>
                                <span className="text-xs text-navy-500 font-500">{permCount}/{PERMISSION_LABELS.length}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 ${
                                u.is_active
                                  ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-600 border border-red-200'
                              }`}>
                                {u.is_active ? <Unlock size={10} /> : <Lock size={10} />}
                                {u.is_active ? 'Actif' : 'Inactif'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="text-xs text-navy-500">
                                {new Date(u.created_at).toLocaleDateString('fr-FR')}
                              </span>
                            </td>
                            {isFedAdmin && (
                              <td className="px-4 py-3.5">
                                <button
                                  onClick={() => setEditUserModal(u)}
                                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 hover:bg-primary-50 text-navy-600 hover:text-primary-600 text-xs font-600 transition-colors border border-navy-200 hover:border-primary-200"
                                >
                                  <Edit2 size={12} />
                                  Modifier
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Tab: Assign Role ── */}
        {activeTab === 'assign' && (
          <div className="space-y-6">
            {!isFedAdmin ? (
              <div className="flex items-center gap-3 px-5 py-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-700">
                <AlertCircle size={18} />
                <div>
                  <p className="text-sm font-700">Accès restreint</p>
                  <p className="text-xs mt-0.5">L'assignation de rôles est réservée aux administrateurs fédéraux.</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <RoleAssignmentForm users={users} onSuccess={fetchUsers} />
                <AuditLogPanel />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Edit user modal */}
      {editUserModal && (
        <EditUserRoleModal
          user={editUserModal}
          onClose={() => setEditUserModal(null)}
          onSuccess={() => { fetchUsers(); setEditUserModal(null); }}
        />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
