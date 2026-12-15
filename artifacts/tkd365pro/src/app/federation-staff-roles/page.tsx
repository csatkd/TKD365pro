'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Shield, Users, Search, RefreshCw, Save, X, UserCog, Lock, Edit2, Crown, Building2, UserCheck, Key, Activity, ChevronDown, ChevronUp, Plus, Trash2, Clock, CheckCircle2, Ban, History, Info, BarChart3 } from 'lucide-react';
import { getPermissions, ROLE_LABELS, ROLE_BADGE_COLORS } from '@/lib/rolePermissions';
import type { AppRole, FeaturePermissions } from '@/lib/rolePermissions';

// ─── Types ────────────────────────────────────────────────────────────────────

type FedRole = 'federation' | 'ligue' | 'club' | 'coach' | 'arbitre' | 'maitre' | 'athlete';
type StaffStatus = 'actif' | 'inactif' | 'suspendu';
type AuditActionType = 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'login' | 'export' | 'assign' | 'archive';
type AuditEntityType = 'athlete' | 'competition' | 'grade' | 'member' | 'club' | 'formation' | 'designation' | 'user' | 'setting';
type AuditStatus = 'success' | 'warning' | 'error' | 'info';

type AdminTab = 'staff' | 'permissions' | 'overrides' | 'audit' | 'matrix';

interface StaffMember {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: 'federation' | 'ligue' | 'club';
  position: string;
  entity_name: string;
  status: StaffStatus;
  perm_manage_athletes: boolean;
  perm_manage_competitions: boolean;
  perm_manage_grades: boolean;
  perm_manage_formations: boolean;
  perm_manage_clubs: boolean;
  perm_manage_staff: boolean;
  perm_view_reports: boolean;
  perm_export_data: boolean;
  created_at: string;
  updated_at: string;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  tkd_code: string | null;
  role: FedRole;
  club_id: string | null;
  ligue_id: string | null;
  is_active: boolean;
  is_admin: boolean;
  is_super_admin: boolean;
  permission_overrides: PermissionOverride[];
  created_at: string;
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

interface AccessOverride {
  id: string;
  user_id: string;
  permission_key: string;
  is_granted: boolean;
  reason: string | null;
  granted_by: string | null;
  expires_at: string | null;
  created_at: string;
  user?: { full_name: string; email: string; role: FedRole };
}

interface AuditLog {
  id: string;
  user_id: string | null;
  user_name: string;
  user_role: string;
  action_type: AuditActionType;
  entity_type: AuditEntityType;
  entity_name: string;
  entity_id: string;
  description: string;
  status: AuditStatus;
  ip_address: string | null;
  details: Record<string, any>;
  created_at: string;
}

type PermKey = keyof Omit<RolePermission, 'id' | 'role' | 'description' | 'updated_at'>;
type StaffPermKey = 'perm_manage_athletes' | 'perm_manage_competitions' | 'perm_manage_grades' | 'perm_manage_formations' | 'perm_manage_clubs' | 'perm_manage_staff' | 'perm_view_reports' | 'perm_export_data';

// ─── Constants ────────────────────────────────────────────────────────────────

const FED_ROLES: { value: FedRole; label: string; color: string; icon: React.ReactNode }[] = [
  { value: 'federation', label: 'Fédération', color: 'bg-orange-100 text-orange-700 border-orange-200', icon: <Crown size={12} /> },
  { value: 'ligue', label: 'Ligue', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: <Building2 size={12} /> },
  { value: 'club', label: 'Club', color: 'bg-green-100 text-green-700 border-green-200', icon: <Shield size={12} /> },
  { value: 'coach', label: 'Coach', color: 'bg-purple-100 text-purple-700 border-purple-200', icon: <UserCog size={12} /> },
  { value: 'arbitre', label: 'Arbitre', color: 'bg-amber-100 text-amber-700 border-amber-200', icon: <UserCheck size={12} /> },
  { value: 'maitre', label: 'Maître', color: 'bg-red-100 text-red-700 border-red-200', icon: <Key size={12} /> },
  { value: 'athlete', label: 'Athlète', color: 'bg-navy-100 text-navy-700 border-navy-200', icon: <Activity size={12} /> },
];

const STAFF_ROLES: { value: 'federation' | 'ligue' | 'club'; label: string }[] = [
  { value: 'federation', label: 'Fédération' },
  { value: 'ligue', label: 'Ligue' },
  { value: 'club', label: 'Club' },
];

const STATUS_CONFIG: Record<StaffStatus, { label: string; color: string; icon: React.ReactNode }> = {
  actif:    { label: 'Actif',    color: 'bg-green-100 text-green-700 border-green-200',  icon: <CheckCircle2 size={11} /> },
  inactif:  { label: 'Inactif',  color: 'bg-gray-100 text-gray-600 border-gray-200',     icon: <Clock size={11} /> },
  suspendu: { label: 'Suspendu', color: 'bg-red-100 text-red-700 border-red-200',        icon: <Ban size={11} /> },
};

const PERM_LABELS: { key: PermKey; label: string; category: string }[] = [
  { key: 'can_manage_users',        label: 'Gérer les utilisateurs',   category: 'Administration' },
  { key: 'can_manage_clubs',        label: 'Gérer les clubs & ligues', category: 'Administration' },
  { key: 'can_send_notifications',  label: 'Envoyer des notifications',category: 'Administration' },
  { key: 'can_manage_events',       label: 'Gérer les événements',     category: 'Compétitions' },
  { key: 'can_manage_competitions', label: 'Gérer les compétitions',   category: 'Compétitions' },
  { key: 'can_manage_designations', label: 'Gérer les désignations',   category: 'Compétitions' },
  { key: 'can_manage_athletes',     label: 'Gérer les athlètes',       category: 'Athlètes & Grades' },
  { key: 'can_manage_grades',       label: 'Gérer les grades',         category: 'Athlètes & Grades' },
  { key: 'can_manage_formations',   label: 'Gérer les formations',     category: 'Athlètes & Grades' },
  { key: 'can_manage_documents',    label: 'Gérer les documents',      category: 'Données' },
  { key: 'can_view_reports',        label: 'Voir les rapports',        category: 'Données' },
  { key: 'can_export_data',         label: 'Exporter les données',     category: 'Données' },
];

const STAFF_PERM_LABELS: { key: StaffPermKey; label: string }[] = [
  { key: 'perm_manage_athletes',    label: 'Gérer les athlètes' },
  { key: 'perm_manage_competitions',label: 'Gérer les compétitions' },
  { key: 'perm_manage_grades',      label: 'Gérer les grades' },
  { key: 'perm_manage_formations',  label: 'Gérer les formations' },
  { key: 'perm_manage_clubs',       label: 'Gérer les clubs' },
  { key: 'perm_manage_staff',       label: 'Gérer le staff' },
  { key: 'perm_view_reports',       label: 'Voir les rapports' },
  { key: 'perm_export_data',        label: 'Exporter les données' },
];

const PERM_CATEGORIES = ['Administration', 'Compétitions', 'Athlètes & Grades', 'Données'];

const AUDIT_STATUS_CONFIG: Record<AuditStatus, { label: string; color: string }> = {
  success: { label: 'Succès',        color: 'bg-green-100 text-green-700 border-green-200' },
  warning: { label: 'Avertissement', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  error:   { label: 'Erreur',        color: 'bg-red-100 text-red-700 border-red-200' },
  info:    { label: 'Info',          color: 'bg-blue-100 text-blue-700 border-blue-200' },
};

const AUDIT_ACTION_LABELS: Record<AuditActionType, string> = {
  create:  'Création',
  update:  'Modification',
  delete:  'Suppression',
  approve: 'Approbation',
  reject:  'Rejet',
  login:   'Connexion',
  export:  'Export',
  assign:  'Assignation',
  archive: 'Archivage',
};

const PAGE_SIZE = 20;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getRoleConfig(role: FedRole) {
  return FED_ROLES.find(r => r.value === role) || FED_ROLES[0];
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'à l\'instant';
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `il y a ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'hier';
  return `il y a ${days} jours`;
}

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-white text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] focus:border-[hsl(var(--primary))] transition-all placeholder:text-[hsl(var(--muted-foreground))]";
const selectCls = `${inputCls} appearance-none cursor-pointer`;

// ─── Permission Toggle ────────────────────────────────────────────────────────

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

// ─── Staff Edit Modal ─────────────────────────────────────────────────────────

function StaffEditModal({ staff, onClose, onSaved }: { staff: StaffMember; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    full_name: staff.full_name,
    email: staff.email,
    phone: staff.phone || '',
    role: staff.role,
    position: staff.position,
    entity_name: staff.entity_name,
    status: staff.status,
    perm_manage_athletes: staff.perm_manage_athletes,
    perm_manage_competitions: staff.perm_manage_competitions,
    perm_manage_grades: staff.perm_manage_grades,
    perm_manage_formations: staff.perm_manage_formations,
    perm_manage_clubs: staff.perm_manage_clubs,
    perm_manage_staff: staff.perm_manage_staff,
    perm_view_reports: staff.perm_view_reports,
    perm_export_data: staff.perm_export_data,
  });

  const set = (k: string, v: any) => setForm(prev => ({ ...prev, [k]: v }));

  const handleSave = async () => {
    if (!form.full_name.trim() || !form.email.trim()) {
      toastError('Nom et email sont requis.');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update({ ...form, updated_at: new Date().toISOString() })
        .eq('id', staff.id);
      if (error) throw error;
      success('Membre du staff mis à jour.');
      onSaved();
      onClose();
    } catch (e: any) {
      toastError(e.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
            <div className="flex items-center gap-2">
              <UserCog size={18} className="text-primary-600" />
              <h2 className="text-base font-700 text-[hsl(var(--foreground))]">Modifier le membre du staff</h2>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 transition-colors"><X size={16} /></button>
          </div>
          <div className="p-6 space-y-5">
            {/* Identity */}
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Nom complet *</label>
                <input className={inputCls} value={form.full_name} onChange={e => set('full_name', e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Email *</label>
                <input className={inputCls} type="email" value={form.email} onChange={e => set('email', e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Téléphone</label>
                <input className={inputCls} value={form.phone} onChange={e => set('phone', e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Rôle</label>
                <select className={selectCls} value={form.role} onChange={e => set('role', e.target.value)}>
                  {STAFF_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Poste</label>
                <input className={inputCls} value={form.position} onChange={e => set('position', e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Entité</label>
                <input className={inputCls} value={form.entity_name} onChange={e => set('entity_name', e.target.value)} />
              </div>
            </div>
            {/* Status */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Statut</label>
              <div className="flex gap-2">
                {(['actif', 'inactif', 'suspendu'] as StaffStatus[]).map(s => (
                  <button
                    key={s}
                    onClick={() => set('status', s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-all ${form.status === s ? STATUS_CONFIG[s].color + ' ring-2 ring-offset-1 ring-primary-300' : 'bg-white text-navy-500 border-navy-200 hover:bg-navy-50'}`}
                  >
                    {STATUS_CONFIG[s].label}
                  </button>
                ))}
              </div>
            </div>
            {/* Permissions */}
            <div>
              <p className="text-xs font-700 uppercase tracking-wide text-[hsl(var(--muted-foreground))] mb-3">Permissions spécifiques</p>
              <div className="grid grid-cols-2 gap-2">
                {STAFF_PERM_LABELS.map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between px-3 py-2 rounded-lg bg-navy-50 border border-navy-100">
                    <span className="text-xs font-500 text-navy-700">{label}</span>
                    <PermToggle value={form[key as keyof typeof form] as boolean} onChange={v => set(key, v)} />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 px-6 py-4 border-t border-[hsl(var(--border))] bg-navy-50/40">
            <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-600 text-navy-600 hover:bg-navy-100 transition-colors">Annuler</button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-600 gradient-orange text-white hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              Enregistrer
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Override Modal ───────────────────────────────────────────────────────────

function OverrideModal({ override, users, onClose, onSaved }: {
  override: AccessOverride | null;
  users: UserProfile[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    user_id: override?.user_id || '',
    permission_key: override?.permission_key || '',
    is_granted: override?.is_granted ?? true,
    reason: override?.reason || '',
    expires_at: override?.expires_at ? override.expires_at.slice(0, 10) : '',
  });

  const set = (k: string, v: any) => setForm(prev => ({ ...prev, [k]: v }));

  const handleSave = async () => {
    if (!form.user_id || !form.permission_key) {
      toastError('Utilisateur et permission requis.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        user_id: form.user_id,
        permission_key: form.permission_key,
        is_granted: form.is_granted,
        reason: form.reason || null,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
      };
      if (override) {
        const { error } = await supabase.from('user_access_overrides').update(payload).eq('id', override.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('user_access_overrides').insert(payload);
        if (error) throw error;
      }
      success(override ? 'Override mis à jour.' : 'Override créé.');
      onSaved();
      onClose();
    } catch (e: any) {
      toastError(e.message || 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const PERM_OPTIONS = [
    'can_manage_users', 'can_manage_events', 'can_manage_competitions',
    'can_manage_grades', 'can_manage_athletes', 'can_manage_clubs',
    'can_manage_formations', 'can_manage_documents', 'can_view_reports',
    'can_export_data', 'can_send_notifications', 'can_manage_designations',
  ];

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
            <div className="flex items-center gap-2">
              <Lock size={18} className="text-primary-600" />
              <h2 className="text-base font-700 text-[hsl(var(--foreground))]">{override ? 'Modifier l\'override' : 'Nouvel override de permission'}</h2>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 transition-colors"><X size={16} /></button>
          </div>
          <div className="p-6 space-y-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Utilisateur *</label>
              <select className={selectCls} value={form.user_id} onChange={e => set('user_id', e.target.value)}>
                <option value="">Sélectionner un utilisateur</option>
                {users.map(u => (
                  <option key={u.id} value={u.id}>{u.full_name} ({u.email})</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Permission *</label>
              <select className={selectCls} value={form.permission_key} onChange={e => set('permission_key', e.target.value)}>
                <option value="">Sélectionner une permission</option>
                {PERM_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-navy-50 border border-navy-100">
              <div>
                <p className="text-sm font-600 text-navy-800">Accès accordé</p>
                <p className="text-xs text-navy-500">Activer ou désactiver cette permission</p>
              </div>
              <PermToggle value={form.is_granted} onChange={v => set('is_granted', v)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Raison</label>
              <input className={inputCls} placeholder="Motif de l'override..." value={form.reason} onChange={e => set('reason', e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-600 text-[hsl(var(--muted-foreground))] uppercase tracking-wide">Expiration (optionnel)</label>
              <input className={inputCls} type="date" value={form.expires_at} onChange={e => set('expires_at', e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 px-6 py-4 border-t border-[hsl(var(--border))] bg-navy-50/40">
            <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-600 text-navy-600 hover:bg-navy-100 transition-colors">Annuler</button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-600 gradient-orange text-white hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              Enregistrer
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationStaffRolesPage() {
  const supabase = createClient();
  const { role } = useAuth();
  const { success, error: toastError, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>('staff');
  const [loading, setLoading] = useState(true);

  // Staff tab
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRoleFilter, setStaffRoleFilter] = useState<string>('all');
  const [staffStatusFilter, setStaffStatusFilter] = useState<string>('all');
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [expandedStaff, setExpandedStaff] = useState<string | null>(null);

  // Permissions tab
  const [rolePerms, setRolePerms] = useState<RolePermission[]>([]);
  const [editingPerms, setEditingPerms] = useState<Record<string, Partial<RolePermission>>>({});
  const [savingPerms, setSavingPerms] = useState<string | null>(null);
  const [expandedRole, setExpandedRole] = useState<string | null>(null);

  // Overrides tab
  const [overrides, setOverrides] = useState<AccessOverride[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [overrideModal, setOverrideModal] = useState<{ open: boolean; item: AccessOverride | null }>({ open: false, item: null });

  // Audit tab
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');
  const [auditEntityFilter, setAuditEntityFilter] = useState<string>('all');
  const [auditPage, setAuditPage] = useState(0);
  const [auditTotal, setAuditTotal] = useState(0);

  // Matrix edit mode
  const [matrixEditMode, setMatrixEditMode] = useState(false);
  const [matrixEdits, setMatrixEdits] = useState<Record<string, Record<string, boolean>>>({});
  const [matrixSaving, setMatrixSaving] = useState(false);

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('federation_staff')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setStaffList(data || []);
    } catch (e: any) {
      toastError(e.message || 'Erreur chargement staff.');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const fetchRolePerms = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('role_permissions')
        .select('*')
        .order('role');
      if (error) throw error;
      setRolePerms(data || []);
    } catch (e: any) {
      toastError(e.message || 'Erreur chargement permissions.');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const fetchOverrides = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, usersRes] = await Promise.all([
        supabase.from('user_access_overrides').select('*').order('created_at', { ascending: false }),
        supabase.from('user_profiles').select('id, email, full_name, role').order('full_name'),
      ]);
      if (ovRes.error) throw ovRes.error;
      if (usersRes.error) throw usersRes.error;
      setOverrides(ovRes.data || []);
      setUsers((usersRes.data || []) as unknown as UserProfile[]);
    } catch (e: any) {
      toastError(e.message || 'Erreur chargement overrides.');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const fetchAuditLogs = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('audit_logs')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(auditPage * PAGE_SIZE, (auditPage + 1) * PAGE_SIZE - 1);

      if (auditActionFilter !== 'all') query = query.eq('action_type', auditActionFilter);
      if (auditEntityFilter !== 'all') query = query.eq('entity_type', auditEntityFilter);
      if (auditSearch.trim()) query = query.or(`user_name.ilike.%${auditSearch}%,description.ilike.%${auditSearch}%,entity_name.ilike.%${auditSearch}%`);

      const { data, error, count } = await query;
      if (error) throw error;
      setAuditLogs(data || []);
      setAuditTotal(count || 0);
    } catch (e: any) {
      toastError(e.message || 'Erreur chargement audit.');
    } finally {
      setLoading(false);
    }
  }, [supabase, auditPage, auditActionFilter, auditEntityFilter, auditSearch]);

  useEffect(() => {
    if (activeTab === 'staff') fetchStaff();
    else if (activeTab === 'permissions') fetchRolePerms();
    else if (activeTab === 'overrides') fetchOverrides();
    else if (activeTab === 'audit') fetchAuditLogs();
  }, [activeTab, fetchStaff, fetchRolePerms, fetchOverrides, fetchAuditLogs]);

  useEffect(() => {
    if (activeTab === 'audit') fetchAuditLogs();
  }, [auditPage, auditActionFilter, auditEntityFilter]);

  // ─── Permission Editing ──────────────────────────────────────────────────────

  const getPermValue = (perm: RolePermission, key: PermKey): boolean => {
    const override = editingPerms[perm.id];
    if (override && key in override) return override[key] as boolean;
    return perm[key] as boolean;
  };

  const setPermValue = (permId: string, key: PermKey, value: boolean) => {
    setEditingPerms(prev => ({
      ...prev,
      [permId]: { ...(prev[permId] || {}), [key]: value },
    }));
  };

  const saveRolePerm = async (perm: RolePermission) => {
    const changes = editingPerms[perm.id];
    if (!changes || Object.keys(changes).length === 0) return;
    setSavingPerms(perm.id);
    try {
      const { error } = await supabase
        .from('role_permissions')
        .update({ ...changes, updated_at: new Date().toISOString() })
        .eq('id', perm.id);
      if (error) throw error;
      success(`Permissions du rôle "${perm.role}" mises à jour.`);
      setEditingPerms(prev => { const n = { ...prev }; delete n[perm.id]; return n; });
      fetchRolePerms();
    } catch (e: any) {
      toastError(e.message || 'Erreur sauvegarde.');
    } finally {
      setSavingPerms(null);
    }
  };

  const deleteOverride = async (id: string) => {
    try {
      const { error } = await supabase.from('user_access_overrides').delete().eq('id', id);
      if (error) throw error;
      success('Override supprimé.');
      fetchOverrides();
    } catch (e: any) {
      toastError(e.message || 'Erreur suppression.');
    }
  };

  // ─── Filtered Data ───────────────────────────────────────────────────────────

  const filteredStaff = staffList.filter(s => {
    const matchSearch = !staffSearch || s.full_name.toLowerCase().includes(staffSearch.toLowerCase()) || s.email.toLowerCase().includes(staffSearch.toLowerCase()) || s.entity_name.toLowerCase().includes(staffSearch.toLowerCase());
    const matchRole = staffRoleFilter === 'all' || s.role === staffRoleFilter;
    const matchStatus = staffStatusFilter === 'all' || s.status === staffStatusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  const getUserName = (userId: string) => {
    const u = users.find(u => u.id === userId);
    return u ? `${u.full_name} (${u.email})` : userId.slice(0, 8) + '…';
  };

  const totalAuditPages = Math.ceil(auditTotal / PAGE_SIZE);

  // ─── KPI Strip ───────────────────────────────────────────────────────────────

  const kpis = [
    { label: 'Staff total', value: staffList.length, icon: <Users size={16} />, color: 'text-blue-600 bg-blue-50' },
    { label: 'Actifs', value: staffList.filter(s => s.status === 'actif').length, icon: <CheckCircle2 size={16} />, color: 'text-green-600 bg-green-50' },
    { label: 'Suspendus', value: staffList.filter(s => s.status === 'suspendu').length, icon: <Ban size={16} />, color: 'text-red-600 bg-red-50' },
    { label: 'Overrides actifs', value: overrides.filter(o => !o.expires_at || new Date(o.expires_at) > new Date()).length, icon: <Lock size={16} />, color: 'text-amber-600 bg-amber-50' },
  ];

  // ─── Tabs ────────────────────────────────────────────────────────────────────

  const TABS: { key: AdminTab; label: string; icon: React.ReactNode }[] = [
    { key: 'staff',       label: 'Membres du Staff',    icon: <Users size={15} /> },
    { key: 'permissions', label: 'Permissions par Rôle', icon: <Shield size={15} /> },
    { key: 'overrides',   label: 'Overrides d\'Accès',  icon: <Lock size={15} /> },
    { key: 'audit',       label: 'Journal d\'Activité', icon: <History size={15} /> },
    { key: 'matrix',      label: 'Matrice Visuelle',    icon: <BarChart3 size={15} /> },
  ];

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-xl gradient-orange flex items-center justify-center shrink-0">
                <Shield size={16} className="text-white" />
              </div>
              <h1 className="text-lg sm:text-xl font-800 text-[hsl(var(--foreground))]">Panel Admin — Rôles & Permissions</h1>
            </div>
            <p className="text-xs sm:text-sm text-[hsl(var(--muted-foreground))]">Gestion des rôles du staff fédéral et club, contrôle des permissions et journal d'activité</p>
          </div>
          <button
            onClick={() => { if (activeTab === 'staff') fetchStaff(); else if (activeTab === 'permissions') fetchRolePerms(); else if (activeTab === 'overrides') fetchOverrides(); else fetchAuditLogs(); }}
            className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-600 bg-white border border-[hsl(var(--border))] text-navy-600 hover:bg-navy-50 transition-colors shadow-sm self-start sm:self-auto"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          {kpis.map((k, i) => (
            <div key={i} className="bg-white rounded-2xl border border-[hsl(var(--border))] px-3 sm:px-4 py-3 flex items-center gap-2 sm:gap-3 shadow-sm">
              <div className={`w-8 sm:w-9 h-8 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${k.color}`}>{k.icon}</div>
              <div className="min-w-0">
                <p className="text-lg sm:text-xl font-800 text-[hsl(var(--foreground))]">{k.value}</p>
                <p className="text-[10px] sm:text-xs text-[hsl(var(--muted-foreground))] truncate">{k.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-[hsl(var(--border))] shadow-sm overflow-hidden">
          <div className="flex border-b border-[hsl(var(--border))] overflow-x-auto">
            {TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 sm:py-3.5 text-xs sm:text-sm font-600 whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/40' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {tab.icon}
                <span className="hidden xs:inline sm:inline">{tab.label}</span>
              </button>
            ))}
          </div>

          {/* ── Tab: Staff ─────────────────────────────────────────────────── */}
          {activeTab === 'staff' && (
            <div className="p-4 sm:p-5 space-y-4">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    className={`${inputCls} pl-9`}
                    placeholder="Rechercher par nom, email, entité…"
                    value={staffSearch}
                    onChange={e => setStaffSearch(e.target.value)}
                  />
                </div>
                <div className="flex gap-2">
                  <select className={`${selectCls} flex-1 sm:flex-none sm:w-40`} value={staffRoleFilter} onChange={e => setStaffRoleFilter(e.target.value)}>
                    <option value="all">Tous les rôles</option>
                    {STAFF_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                  <select className={`${selectCls} flex-1 sm:flex-none sm:w-40`} value={staffStatusFilter} onChange={e => setStaffStatusFilter(e.target.value)}>
                    <option value="all">Tous les statuts</option>
                    <option value="actif">Actif</option>
                    <option value="inactif">Inactif</option>
                    <option value="suspendu">Suspendu</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={20} className="animate-spin text-primary-500" />
                </div>
              ) : filteredStaff.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <Users size={32} className="mb-2 opacity-40" />
                  <p className="text-sm font-500">Aucun membre du staff trouvé</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredStaff.map(s => {
                    const statusCfg = STATUS_CONFIG[s.status];
                    const isExpanded = expandedStaff === s.id;
                    const activePerms = STAFF_PERM_LABELS.filter(p => s[p.key as keyof StaffMember] === true);
                    return (
                      <div key={s.id} className="border border-[hsl(var(--border))] rounded-xl overflow-hidden">
                        <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-3 bg-white hover:bg-navy-50/40 transition-colors">
                          <div className="w-8 sm:w-9 h-8 sm:h-9 rounded-full gradient-orange flex items-center justify-center shrink-0">
                            <span className="text-white text-xs font-700">{s.full_name.charAt(0).toUpperCase()}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                              <p className="text-sm font-700 text-navy-800 truncate">{s.full_name}</p>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${statusCfg.color}`}>
                                {statusCfg.icon}<span className="hidden sm:inline">{statusCfg.label}</span>
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-600 border border-navy-200 capitalize">{s.role}</span>
                            </div>
                            <p className="text-xs text-navy-500 truncate">{s.email} · <span className="hidden sm:inline">{s.position} · </span>{s.entity_name}</p>
                          </div>
                          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                            <span className="hidden sm:block text-xs text-navy-400">{activePerms.length} perm{activePerms.length !== 1 ? 's' : ''}</span>
                            <button
                              onClick={() => setEditingStaff(s)}
                              className="p-1.5 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors"
                              title="Modifier"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              onClick={() => setExpandedStaff(isExpanded ? null : s.id)}
                              className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                            >
                              {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                          </div>
                        </div>
                        {isExpanded && (
                          <div className="px-3 sm:px-4 pb-4 pt-2 bg-navy-50/30 border-t border-navy-100">
                            <p className="text-xs font-700 uppercase tracking-wide text-navy-400 mb-2">Permissions actives</p>
                            {activePerms.length === 0 ? (
                              <p className="text-xs text-navy-400 italic">Aucune permission spécifique accordée</p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {activePerms.map(p => (
                                  <span key={p.key} className="px-2.5 py-1 rounded-lg text-xs font-600 bg-primary-50 text-primary-700 border border-primary-200">
                                    {p.label}
                                  </span>
                                ))}
                              </div>
                            )}
                            <p className="text-xs text-navy-400 mt-2">Créé le {formatDate(s.created_at)} · Mis à jour le {formatDate(s.updated_at)}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Permissions ───────────────────────────────────────────── */}
          {activeTab === 'permissions' && (
            <div className="p-4 sm:p-5 space-y-3">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={20} className="animate-spin text-primary-500" />
                </div>
              ) : rolePerms.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <Shield size={32} className="mb-2 opacity-40" />
                  <p className="text-sm font-500">Aucune permission configurée</p>
                </div>
              ) : (
                rolePerms.map(perm => {
                  const roleCfg = getRoleConfig(perm.role);
                  const isExpanded = expandedRole === perm.id;
                  const hasChanges = !!(editingPerms[perm.id] && Object.keys(editingPerms[perm.id]).length > 0);
                  return (
                    <div key={perm.id} className="border border-[hsl(var(--border))] rounded-xl overflow-hidden">
                      <div
                        className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-3 sm:py-3.5 bg-white hover:bg-navy-50/40 transition-colors cursor-pointer"
                        onClick={() => setExpandedRole(isExpanded ? null : perm.id)}
                      >
                        <div className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-700 border ${roleCfg.color}`}>
                          {roleCfg.icon}
                          {roleCfg.label}
                        </div>
                        {perm.description && (
                          <p className="text-xs text-navy-500 flex-1 truncate hidden sm:block">{perm.description}</p>
                        )}
                        <div className="flex items-center gap-2 ml-auto">
                          {hasChanges && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-amber-100 text-amber-700 border border-amber-200">Modifié</span>
                          )}
                          <p className="text-xs text-navy-400 hidden md:block">Mis à jour {timeAgo(perm.updated_at)}</p>
                          {isExpanded ? <ChevronUp size={14} className="text-navy-400" /> : <ChevronDown size={14} className="text-navy-400" />}
                        </div>
                      </div>
                      {isExpanded && (
                        <div className="px-3 sm:px-4 pb-4 pt-3 bg-navy-50/20 border-t border-navy-100 space-y-4">
                          {PERM_CATEGORIES.map(cat => {
                            const catPerms = PERM_LABELS.filter(p => p.category === cat);
                            return (
                              <div key={cat}>
                                <p className="text-xs font-700 uppercase tracking-wide text-navy-400 mb-2">{cat}</p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {catPerms.map(({ key, label }) => (
                                    <div key={key} className="flex items-center justify-between px-3 py-2 rounded-lg bg-white border border-navy-100">
                                      <span className="text-xs font-500 text-navy-700 mr-2">{label}</span>
                                      <PermToggle
                                        value={getPermValue(perm, key)}
                                        onChange={v => setPermValue(perm.id, key, v)}
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                          <div className="flex justify-end pt-1">
                            <button
                              onClick={() => saveRolePerm(perm)}
                              disabled={!hasChanges || savingPerms === perm.id}
                              className="flex items-center gap-2 px-4 sm:px-5 py-2 rounded-xl text-sm font-600 gradient-orange text-white hover:opacity-90 transition-opacity disabled:opacity-40"
                            >
                              {savingPerms === perm.id ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                              Sauvegarder les permissions
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ── Tab: Overrides ─────────────────────────────────────────────── */}
          {activeTab === 'overrides' && (
            <div className="p-4 sm:p-5 space-y-4">
              <div className="flex justify-between items-center">
                <p className="text-xs sm:text-sm text-navy-500">{overrides.length} override{overrides.length !== 1 ? 's' : ''} configuré{overrides.length !== 1 ? 's' : ''}</p>
                <button
                  onClick={() => setOverrideModal({ open: true, item: null })}
                  className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-sm font-600 gradient-orange text-white hover:opacity-90 transition-opacity shadow-sm"
                >
                  <Plus size={14} />
                  <span className="hidden sm:inline">Nouvel override</span>
                  <span className="sm:hidden">Nouveau</span>
                </button>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={20} className="animate-spin text-primary-500" />
                </div>
              ) : overrides.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <Lock size={32} className="mb-2 opacity-40" />
                  <p className="text-sm font-500">Aucun override configuré</p>
                  <p className="text-xs mt-1 text-center">Les overrides permettent d'accorder ou révoquer des permissions individuelles</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {overrides.map(ov => {
                    const isExpired = ov.expires_at && new Date(ov.expires_at) < new Date();
                    return (
                      <div key={ov.id} className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-3 bg-white border border-[hsl(var(--border))] rounded-xl hover:bg-navy-50/30 transition-colors">
                        <div className={`w-2 h-2 rounded-full shrink-0 ${ov.is_granted ? 'bg-green-500' : 'bg-red-500'}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            <p className="text-sm font-600 text-navy-800 truncate">{getUserName(ov.user_id)}</p>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${ov.is_granted ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                              {ov.is_granted ? 'Accordé' : 'Révoqué'}
                            </span>
                            {isExpired && <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-gray-100 text-gray-500 border border-gray-200">Expiré</span>}
                          </div>
                          <p className="text-xs text-navy-500 truncate">
                            <span className="font-600 text-navy-700">{ov.permission_key}</span>
                            {ov.reason && ` · ${ov.reason}`}
                            {ov.expires_at && <span className="hidden sm:inline"> · Expire le {formatDate(ov.expires_at)}</span>}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => setOverrideModal({ open: true, item: ov })}
                            className="p-1.5 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            onClick={() => deleteOverride(ov.id)}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Audit ─────────────────────────────────────────────────── */}
          {activeTab === 'audit' && (
            <div className="p-4 sm:p-5 space-y-4">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    className={`${inputCls} pl-9`}
                    placeholder="Rechercher par utilisateur, description…"
                    value={auditSearch}
                    onChange={e => { setAuditSearch(e.target.value); setAuditPage(0); }}
                  />
                </div>
                <div className="flex gap-2">
                  <select className={`${selectCls} flex-1 sm:flex-none sm:w-44`} value={auditActionFilter} onChange={e => { setAuditActionFilter(e.target.value); setAuditPage(0); }}>
                    <option value="all">Toutes les actions</option>
                    {(Object.keys(AUDIT_ACTION_LABELS) as AuditActionType[]).map(a => (
                      <option key={a} value={a}>{AUDIT_ACTION_LABELS[a]}</option>
                    ))}
                  </select>
                  <select className={`${selectCls} flex-1 sm:flex-none sm:w-44`} value={auditEntityFilter} onChange={e => { setAuditEntityFilter(e.target.value); setAuditPage(0); }}>
                    <option value="all">Toutes les entités</option>
                    {['athlete', 'competition', 'grade', 'member', 'club', 'formation', 'designation', 'user', 'setting'].map(e => (
                      <option key={e} value={e}>{e}</option>
                    ))}
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={20} className="animate-spin text-primary-500" />
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <History size={32} className="mb-2 opacity-40" />
                  <p className="text-sm font-500">Aucune entrée d'audit</p>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    {auditLogs.map(log => {
                      const statusCfg = AUDIT_STATUS_CONFIG[log.status];
                      return (
                        <div key={log.id} className="flex items-start gap-2 sm:gap-3 px-3 sm:px-4 py-3 bg-white border border-[hsl(var(--border))] rounded-xl hover:bg-navy-50/30 transition-colors">
                          <div className={`mt-0.5 px-2 py-0.5 rounded-lg text-xs font-600 border shrink-0 ${statusCfg.color}`}>
                            <span className="hidden sm:inline">{statusCfg.label}</span>
                            <span className="sm:hidden">{statusCfg.label.charAt(0)}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                              <span className="text-xs font-700 text-navy-800">{log.user_name}</span>
                              <span className="text-xs text-navy-400">·</span>
                              <span className="text-xs font-600 text-primary-600">{AUDIT_ACTION_LABELS[log.action_type] || log.action_type}</span>
                              <span className="text-xs text-navy-400">·</span>
                              <span className="text-xs text-navy-500 capitalize hidden sm:inline">{log.entity_type}</span>
                              {log.entity_name && <span className="text-xs font-500 text-navy-700 hidden sm:inline">"{log.entity_name}"</span>}
                            </div>
                            <p className="text-xs text-navy-500 mt-0.5 truncate">{log.description}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs text-navy-400">{timeAgo(log.created_at)}</p>
                            <p className="text-xs text-navy-300 hidden sm:block">{formatDate(log.created_at)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pagination */}
                  {totalAuditPages > 1 && (
                    <div className="flex items-center justify-between pt-2">
                      <p className="text-xs text-navy-400">{auditTotal} entrées · Page {auditPage + 1}/{totalAuditPages}</p>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setAuditPage(p => Math.max(0, p - 1))}
                          disabled={auditPage === 0}
                          className="px-3 py-1.5 rounded-lg text-xs font-600 border border-[hsl(var(--border))] text-navy-600 hover:bg-navy-50 disabled:opacity-40 transition-colors"
                        >
                          Précédent
                        </button>
                        <button
                          onClick={() => setAuditPage(p => Math.min(totalAuditPages - 1, p + 1))}
                          disabled={auditPage >= totalAuditPages - 1}
                          className="px-3 py-1.5 rounded-lg text-xs font-600 border border-[hsl(var(--border))] text-navy-600 hover:bg-navy-50 disabled:opacity-40 transition-colors"
                        >
                          Suivant
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── Tab: Visual Permissions Matrix ─────────────────────────────── */}
          {activeTab === 'matrix' && (
            <div className="p-4 sm:p-5 space-y-5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-base font-700 text-[hsl(var(--foreground))] mb-1">Matrice Visuelle des Permissions</h2>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {matrixEditMode
                      ? 'Mode édition — modifiez les permissions et sauvegardez dans la table permission_matrix_overrides'
                      : 'Vue complète des permissions par rôle — données issues de rolePermissions.ts'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {matrixEditMode && Object.keys(matrixEdits).length > 0 && (
                    <button
                      onClick={async () => {
                        setMatrixSaving(true);
                        try {
                          const rows = Object.entries(matrixEdits).flatMap(([roleKey, perms]) =>
                            Object.entries(perms).map(([permKey, value]) => ({
                              role: roleKey,
                              permission_key: permKey,
                              is_granted: value,
                              updated_at: new Date().toISOString(),
                            }))
                          );
                          if (rows.length > 0) {
                            const { error } = await supabase
                              .from('permission_matrix_overrides')
                              .upsert(rows, { onConflict: 'role,permission_key' });
                            if (error) throw error;
                          }
                          success(`${rows.length} permission(s) sauvegardée(s)`);
                          setMatrixEdits({});
                          setMatrixEditMode(false);
                        } catch (e: any) {
                          toastError(e.message ?? 'Erreur lors de la sauvegarde');
                        } finally {
                          setMatrixSaving(false);
                        }
                      }}
                      disabled={matrixSaving}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-600 gradient-orange text-white hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {matrixSaving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                      Sauvegarder ({Object.values(matrixEdits).reduce((acc, p) => acc + Object.keys(p).length, 0)})
                    </button>
                  )}
                  {matrixEditMode && (
                    <button
                      onClick={() => { setMatrixEdits({}); setMatrixEditMode(false); }}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-600 border border-[hsl(var(--border))] text-navy-600 hover:bg-navy-50 transition-colors"
                    >
                      <X size={14} /> Annuler
                    </button>
                  )}
                  <button
                    onClick={() => { setMatrixEditMode(v => !v); setMatrixEdits({}); }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-600 border transition-colors ${
                      matrixEditMode
                        ? 'border-primary-300 bg-primary-50 text-primary-700' :'border-[hsl(var(--border))] text-navy-600 hover:bg-navy-50'
                    }`}
                  >
                    <Edit2 size={14} />
                    {matrixEditMode ? 'Mode édition actif' : 'Modifier'}
                  </button>
                </div>
              </div>

              {/* Role summary cards */}
              {(() => {
                const MATRIX_ROLES: AppRole[] = ['super_admin', 'federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre', 'athlete'];
                const PERM_GROUPS: { label: string; keys: (keyof FeaturePermissions)[] }[] = [
                  {
                    label: 'Navigation & Accès',
                    keys: [
                      'canAccessAdminGroup', 'canAccessStaffMetrics', 'canAccessFederationDocs',
                      'canAccessFinance', 'canAccessAuditLogs', 'canAccessUserManagement',
                      'canAccessCompetitionAdmin', 'canAccessAthleteManagement', 'canAccessClubManagement',
                      'canAccessCoachFeatures', 'canAccessAthleteFeatures', 'canAccessRefereeFeatures',
                      'canAccessExports', 'canAccessLiveStream', 'canAccessPublicPages',
                    ],
                  },
                  {
                    label: 'Actions',
                    keys: [
                      'canApproveAthletes', 'canCreateCompetitions', 'canEditCompetitions',
                      'canDeleteRecords', 'canExportData', 'canManageRoles', 'canManageStaff',
                      'canManageClubs', 'canViewAuditLog', 'canSendMessages', 'canScoreMatches',
                      'canRegisterForCompetitions', 'canViewOwnProfileOnly', 'canManageBelts',
                      'canViewFinancials', 'canManageFormations',
                    ],
                  },
                  {
                    label: 'Visibilité des données',
                    keys: [
                      'showAthleteContactInfo', 'showAthleteApprovalStatus', 'showAthleteClubDetails',
                      'showFinancialColumns', 'showAuditColumns', 'showStaffColumns',
                      'showInternalNotes', 'showRankingPoints', 'showMedicalInfo',
                    ],
                  },
                ];

                const PERM_LABELS_MAP: Partial<Record<keyof FeaturePermissions, string>> = {
                  canAccessAdminGroup: 'Admin',
                  canAccessStaffMetrics: 'Métriques staff',
                  canAccessFederationDocs: 'Docs fédération',
                  canAccessFinance: 'Finance',
                  canAccessAuditLogs: 'Audit logs',
                  canAccessUserManagement: 'Gestion users',
                  canAccessCompetitionAdmin: 'Admin compétitions',
                  canAccessAthleteManagement: 'Gestion athlètes',
                  canAccessClubManagement: 'Gestion clubs',
                  canAccessCoachFeatures: 'Fonctions coach',
                  canAccessAthleteFeatures: 'Fonctions athlète',
                  canAccessRefereeFeatures: 'Fonctions arbitre',
                  canAccessExports: 'Exports',
                  canAccessLiveStream: 'Live stream',
                  canAccessPublicPages: 'Pages publiques',
                  canApproveAthletes: 'Approuver athlètes',
                  canCreateCompetitions: 'Créer compétitions',
                  canEditCompetitions: 'Modifier compétitions',
                  canDeleteRecords: 'Supprimer données',
                  canExportData: 'Exporter données',
                  canManageRoles: 'Gérer rôles',
                  canManageStaff: 'Gérer staff',
                  canManageClubs: 'Gérer clubs',
                  canViewAuditLog: 'Voir audit',
                  canSendMessages: 'Envoyer messages',
                  canScoreMatches: 'Saisir scores',
                  canRegisterForCompetitions: 'S\'inscrire compétitions',
                  canViewOwnProfileOnly: 'Profil seul',
                  canManageBelts: 'Gérer grades',
                  canViewFinancials: 'Voir finances',
                  canManageFormations: 'Gérer formations',
                  showAthleteContactInfo: 'Contact athlète',
                  showAthleteApprovalStatus: 'Statut approbation',
                  showAthleteClubDetails: 'Détails club',
                  showFinancialColumns: 'Colonnes finance',
                  showAuditColumns: 'Colonnes audit',
                  showStaffColumns: 'Colonnes staff',
                  showInternalNotes: 'Notes internes',
                  showRankingPoints: 'Points classement',
                  showMedicalInfo: 'Info médicale',
                };

                return (
                  <div className="space-y-6">
                    {/* Role summary row */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                      {MATRIX_ROLES.map((r) => {
                        const perms = getPermissions(r === 'super_admin' ? null : r as any, r === 'super_admin');
                        const editedPerms = matrixEdits[r] ?? {};
                        const mergedPerms = { ...perms, ...editedPerms };
                        const totalPerms = Object.values(mergedPerms).filter(Boolean).length;
                        const totalKeys = Object.keys(mergedPerms).length;
                        const badge = ROLE_BADGE_COLORS[r];
                        const hasEdits = Object.keys(editedPerms).length > 0;
                        return (
                          <div key={r} className={`rounded-xl border p-3 text-center ${badge.bg} ${badge.border} ${hasEdits ? 'ring-2 ring-primary-400 ring-offset-1' : ''}`}>
                            <p className={`text-xs font-700 ${badge.text} mb-1`}>{ROLE_LABELS[r]}</p>
                            <p className={`text-lg font-800 ${badge.text}`}>{totalPerms}</p>
                            <p className="text-[10px] text-navy-400">/ {totalKeys}</p>
                            <div className="w-full bg-white/60 rounded-full h-1 mt-1.5">
                              <div
                                className="h-1 rounded-full bg-current opacity-60 transition-all"
                                style={{ width: `${(totalPerms / totalKeys) * 100}%` }}
                              />
                            </div>
                            {hasEdits && (
                              <p className="text-[9px] text-primary-600 font-700 mt-1">
                                {Object.keys(editedPerms).length} modif.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Permission groups */}
                    {PERM_GROUPS.map((group) => (
                      <div key={group.label} className="bg-white rounded-2xl border border-[hsl(var(--border))] overflow-hidden shadow-sm">
                        <div className="px-4 py-3 bg-navy-50/60 border-b border-[hsl(var(--border))]">
                          <h3 className="text-sm font-700 text-navy-700">{group.label}</h3>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[700px]">
                            <thead>
                              <tr className="bg-navy-50/30">
                                <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase tracking-wide w-44">Permission</th>
                                {MATRIX_ROLES.map((r) => {
                                  const badge = ROLE_BADGE_COLORS[r];
                                  return (
                                    <th key={r} className="px-2 py-2.5 text-center">
                                      <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-700 border ${badge.bg} ${badge.text} ${badge.border}`}>
                                        {ROLE_LABELS[r]}
                                      </span>
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody>
                              {group.keys.map((key, idx) => (
                                <tr key={key} className={`border-b border-navy-50 ${idx % 2 === 0 ? '' : 'bg-navy-50/10'}`}>
                                  <td className="px-4 py-2.5">
                                    <span className="text-xs font-500 text-navy-700">{PERM_LABELS_MAP[key] ?? key}</span>
                                  </td>
                                  {MATRIX_ROLES.map((r) => {
                                    const basePerms = getPermissions(r === 'super_admin' ? null : r as any, r === 'super_admin');
                                    const editedVal = matrixEdits[r]?.[key];
                                    const val = editedVal !== undefined ? editedVal : (basePerms[key] as boolean);
                                    const isEdited = editedVal !== undefined && editedVal !== (basePerms[key] as boolean);
                                    const isSuperAdminRole = r === 'super_admin';

                                    if (matrixEditMode && !isSuperAdminRole) {
                                      return (
                                        <td key={r} className="px-2 py-2 text-center">
                                          <button
                                            onClick={() => {
                                              setMatrixEdits(prev => {
                                                const roleEdits = { ...(prev[r] ?? {}) };
                                                const newVal = !val;
                                                // If reverting to base value, remove the edit
                                                if (newVal === (basePerms[key] as boolean)) {
                                                  delete roleEdits[key];
                                                } else {
                                                  roleEdits[key] = newVal;
                                                }
                                                return { ...prev, [r]: roleEdits };
                                              });
                                            }}
                                            className={`inline-flex items-center justify-center w-6 h-6 rounded-full transition-all hover:scale-110 ${
                                              val
                                                ? isEdited
                                                  ? 'bg-primary-100 text-primary-600 ring-2 ring-primary-400' :'bg-green-100 text-green-600'
                                                : isEdited
                                                  ? 'bg-red-100 text-red-500 ring-2 ring-red-400' :'bg-navy-100 text-navy-300'
                                            }`}
                                            title={`${val ? 'Révoquer' : 'Accorder'} "${PERM_LABELS_MAP[key] ?? key}" pour ${ROLE_LABELS[r]}`}
                                          >
                                            {val ? <CheckCircle2 size={13} /> : <X size={11} />}
                                          </button>
                                        </td>
                                      );
                                    }

                                    return (
                                      <td key={r} className="px-2 py-2.5 text-center">
                                        {val ? (
                                          <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full ${isEdited ? 'bg-primary-100 text-primary-600 ring-2 ring-primary-300' : 'bg-green-100 text-green-600'}`}>
                                            <CheckCircle2 size={12} />
                                          </span>
                                        ) : (
                                          <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full ${isEdited ? 'bg-red-100 text-red-500 ring-2 ring-red-300' : 'bg-navy-100 text-navy-300'}`}>
                                            <X size={10} />
                                          </span>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}

                    {/* Edit mode legend */}
                    {matrixEditMode && (
                      <div className="bg-primary-50 border border-primary-200 rounded-xl p-3 flex items-start gap-3">
                        <Info size={14} className="text-primary-600 flex-shrink-0 mt-0.5" />
                        <div className="text-xs text-primary-800">
                          <span className="font-700">Mode édition actif</span> — Cliquez sur les cases pour basculer les permissions.
                          Les modifications sont surlignées en <span className="font-700 text-primary-600">bleu</span> (accordé) ou <span className="font-700 text-red-600">rouge</span> (révoqué).
                          Cliquez sur <strong>Sauvegarder</strong> pour persister dans <code className="bg-primary-100 px-1 rounded">permission_matrix_overrides</code>.
                          Le rôle <strong>Super Admin</strong> n&apos;est pas modifiable.
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </main>

      {/* Modals */}
      {editingStaff && (
        <StaffEditModal
          staff={editingStaff}
          onClose={() => setEditingStaff(null)}
          onSaved={fetchStaff}
        />
      )}
      {overrideModal.open && (
        <OverrideModal
          override={overrideModal.item}
          users={users}
          onClose={() => setOverrideModal({ open: false, item: null })}
          onSaved={fetchOverrides}
        />
      )}
    </div>
  );
}
