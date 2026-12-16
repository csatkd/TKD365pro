'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Users, UserPlus, Shield, FileText, Search, RefreshCw, X, Save, Mail, Send, CheckCircle2, Clock, XCircle, Ban, ToggleLeft, ToggleRight, AlertCircle, UserCheck, UserX, Key, ChevronLeft, ChevronRight } from 'lucide-react';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type AdminTab = 'staff' | 'invitations' | 'permissions' | 'audit';
type FederationRole = 'federation' | 'ligue' | 'club' | 'coach' | 'arbitre' | 'maitre' | 'athlete';
type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

interface StaffMember {
  id: string;
  email: string;
  fullName: string;
  tkdCode: string | null;
  role: FederationRole;
  isActive: boolean;
  isAdmin: boolean;
  createdAt: string;
  clubId: string | null;
  ligueId: string | null;
}

interface Invitation {
  id: string;
  email: string;
  role: FederationRole;
  invitedBy: string | null;
  inviterName: string | null;
  status: InvitationStatus;
  message: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

interface PermissionRow {
  id: string;
  roleId: string;
  roleName: string;
  moduleKey: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

interface AuditEntry {
  id: string;
  userName: string;
  userRole: string;
  actionType: string;
  entityType: string;
  entityName: string;
  description: string;
  status: string;
  createdAt: string;
}

interface StaffProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  tkd_code: string | null;
  role: string;
  is_active: boolean | null;
  is_admin: boolean | null;
  created_at: string;
  club_id: string | null;
  ligue_id: string | null;
}

interface InvitationQueryRow {
  id: string;
  email: string;
  role: string;
  invited_by: string | null;
  status: string;
  message: string | null;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

interface PermissionQueryRow {
  id: string;
  role_id: string;
  module_key: string;
  can_view: boolean | null;
  can_create: boolean | null;
  can_edit: boolean | null;
  can_delete: boolean | null;
}

interface AuditQueryRow {
  id: string;
  user_name: string | null;
  user_role: string | null;
  action_type: string | null;
  entity_type: string | null;
  entity_name: string | null;
  description: string | null;
  status: string | null;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLES: { value: FederationRole; label: string; color: string }[] = [
  { value: 'federation', label: 'Fédération', color: 'bg-primary-100 text-primary-700 border-primary-200' },
  { value: 'ligue', label: 'Ligue', color: 'bg-blue-100 text-blue-700 border-blue-200' },
  { value: 'club', label: 'Club', color: 'bg-secondary-100 text-secondary-700 border-secondary-200' },
  { value: 'coach', label: 'Coach', color: 'bg-purple-100 text-purple-700 border-purple-200' },
  { value: 'arbitre', label: 'Arbitre', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'maitre', label: 'Maître', color: 'bg-red-100 text-red-700 border-red-200' },
  { value: 'athlete', label: 'Athlète', color: 'bg-navy-100 text-navy-700 border-navy-200' },
];

const ROLE_MAP: Record<FederationRole, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
};

const ROLE_COLORS: Record<FederationRole, string> = {
  federation: 'bg-primary-100 text-primary-700 border-primary-200',
  ligue: 'bg-blue-100 text-blue-700 border-blue-200',
  club: 'bg-secondary-100 text-secondary-700 border-secondary-200',
  coach: 'bg-purple-100 text-purple-700 border-purple-200',
  arbitre: 'bg-amber-100 text-amber-700 border-amber-200',
  maitre: 'bg-red-100 text-red-700 border-red-200',
  athlete: 'bg-navy-100 text-navy-700 border-navy-200',
};

const INV_STATUS_CONFIG: Record<InvitationStatus, { label: string; color: string; icon: React.ElementType }> = {
  pending: { label: 'En attente', color: 'bg-amber-50 text-amber-700 border border-amber-200', icon: Clock },
  accepted: { label: 'Acceptée', color: 'bg-green-50 text-green-700 border border-green-200', icon: CheckCircle2 },
  expired: { label: 'Expirée', color: 'bg-gray-50 text-gray-500 border border-gray-200', icon: XCircle },
  revoked: { label: 'Révoquée', color: 'bg-red-50 text-red-600 border border-red-200', icon: Ban },
};

const AUDIT_STATUS_COLORS: Record<string, string> = {
  success: 'bg-green-50 text-green-700',
  warning: 'bg-amber-50 text-amber-700',
  error: 'bg-red-50 text-red-600',
  info: 'bg-blue-50 text-blue-700',
};

const MODULES = [
  { key: 'athletes', label: 'Athlètes' },
  { key: 'competitions', label: 'Compétitions' },
  { key: 'grades', label: 'Grades' },
  { key: 'formations', label: 'Formations' },
  { key: 'clubs', label: 'Clubs' },
  { key: 'staff', label: 'Staff' },
  { key: 'reports', label: 'Rapports' },
  { key: 'exports', label: 'Exports' },
];

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function formatDateTime(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ─── Invite Modal ─────────────────────────────────────────────────────────────

interface InviteModalProps {
  onClose: () => void;
  onSent: () => void;
}

function InviteModal({ onClose, onSent }: InviteModalProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState({ email: '', role: 'athlete' as FederationRole, message: '' });

  const handleSend = async () => {
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      toastError('Adresse email invalide'); return;
    }
    setSending(true);
    const { error } = await supabase.from('user_invitations').insert({
      email: form.email.trim().toLowerCase(),
      role: form.role,
      invited_by: user?.id ?? null,
      message: form.message.trim() || null,
      status: 'pending',
    });
    if (error) {
      toastError(error.message.includes('unique') ? 'Une invitation existe déjà pour cet email' : 'Erreur lors de l\'envoi');
    } else {
      toastSuccess('Invitation envoyée avec succès');
      onSent(); onClose();
    }
    setSending(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md max-h-[95vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center">
              <UserPlus size={18} className="text-primary-600" />
            </div>
            <h3 className="text-base font-700 text-navy-900">Inviter un membre du staff</h3>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Adresse email *</label>
            <div className="relative">
              <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="email"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                className="w-full pl-9 pr-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]"
                placeholder="nom@exemple.com"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Rôle assigné *</label>
            <select
              value={form.role}
              onChange={e => setForm(f => ({ ...f, role: e.target.value as FederationRole }))}
              className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px] bg-white"
            >
              {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Message personnalisé (optionnel)</label>
            <textarea
              value={form.message}
              onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
              rows={3}
              className="w-full px-3 py-3 rounded-lg border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none"
              placeholder="Message d'accueil pour le nouveau membre..."
            />
          </div>
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="flex-1 py-3 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              onClick={handleSend}
              disabled={sending}
              className="flex-1 py-3 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {sending ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
              {sending ? 'Envoi...' : 'Envoyer l\'invitation'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Edit Role Modal ──────────────────────────────────────────────────────────

interface EditRoleModalProps {
  member: StaffMember;
  onClose: () => void;
  onSaved: () => void;
}

function EditRoleModal({ member, onClose, onSaved }: EditRoleModalProps) {
  const supabase = createClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);
  const [role, setRole] = useState<FederationRole>(member.role);

  const handleSave = async () => {
    setSaving(true);
    const { error } = await supabase.from('user_profiles').update({ role }).eq('id', member.id);
    if (error) toastError('Erreur lors de la mise à jour du rôle');
    else { toastSuccess('Rôle mis à jour'); onSaved(); onClose(); }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-sm max-h-[95vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center">
              <Key size={18} className="text-blue-600" />
            </div>
            <div>
              <h3 className="text-base font-700 text-navy-900">Modifier le rôle</h3>
              <p className="text-xs text-navy-500">{member.fullName || member.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-2">Nouveau rôle</label>
            <div className="grid grid-cols-1 gap-2">
              {ROLES.map(r => (
                <button
                  key={r.value}
                  onClick={() => setRole(r.value)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl border-2 text-sm font-500 transition-all ${role === r.value ? 'border-primary-400 bg-primary-50' : 'border-navy-100 hover:border-navy-200'}`}
                >
                  <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${r.color}`}>{r.label}</span>
                  {role === r.value && <CheckCircle2 size={16} className="ml-auto text-primary-600" />}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="flex-1 py-3 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              onClick={handleSave}
              disabled={saving || role === member.role}
              className="flex-1 py-3 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
              {saving ? 'Sauvegarde...' : 'Confirmer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function StaffAdministrationPage() {
  useStaffGuard();
  const supabase = createClient();
  const { user } = useAuth();
  const { success: toastSuccess, error: toastError, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>('staff');
  const [loading, setLoading] = useState(false);

  // Staff
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRoleFilter, setStaffRoleFilter] = useState<FederationRole | 'all'>('all');
  const [staffStatusFilter, setStaffStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);

  // Invitations
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [invSearch, setInvSearch] = useState('');
  const [invStatusFilter, setInvStatusFilter] = useState<InvitationStatus | 'all'>('all');
  const [showInviteModal, setShowInviteModal] = useState(false);

  // Permissions
  const [permissions, setPermissions] = useState<PermissionRow[]>([]);
  const [permRoleFilter, setPermRoleFilter] = useState<FederationRole | 'all'>('all');
  const [savingPerm, setSavingPerm] = useState<string | null>(null);

  // Audit
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('all');

  // Stats
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, pendingInvites: 0 });

  // ── Fetch Staff ──────────────────────────────────────────────────────────────

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, email, full_name, tkd_code, role, is_active, is_admin, created_at, club_id, ligue_id')
      .order('created_at', { ascending: false });
    if (!error && data) {
      const mapped: StaffMember[] = (data as StaffProfileRow[]).map(d => ({
        id: d.id,
        email: d.email,
        fullName: d.full_name ?? '',
        tkdCode: d.tkd_code,
        role: d.role as FederationRole,
        isActive: d.is_active ?? true,
        isAdmin: d.is_admin ?? false,
        createdAt: d.created_at,
        clubId: d.club_id,
        ligueId: d.ligue_id,
      }));
      setStaff(mapped);
      setStats(s => ({
        ...s,
        total: mapped.length,
        active: mapped.filter(m => m.isActive).length,
        inactive: mapped.filter(m => !m.isActive).length,
      }));
    }
    setLoading(false);
  }, [supabase]);

  // ── Fetch Invitations ────────────────────────────────────────────────────────

  const fetchInvitations = useCallback(async () => {
    const { data, error } = await supabase
      .from('user_invitations')
      .select('id, email, role, invited_by, status, message, expires_at, accepted_at, created_at')
      .order('created_at', { ascending: false });
    if (!error && data) {
      const mapped: Invitation[] = (data as InvitationQueryRow[]).map(d => ({
        id: d.id,
        email: d.email,
        role: d.role as FederationRole,
        invitedBy: d.invited_by,
        inviterName: null,
        status: d.status as InvitationStatus,
        message: d.message,
        expiresAt: d.expires_at,
        acceptedAt: d.accepted_at,
        createdAt: d.created_at,
      }));
      setInvitations(mapped);
      setStats(s => ({ ...s, pendingInvites: mapped.filter(i => i.status === 'pending').length }));
    }
  }, [supabase]);

  // ── Fetch Permissions ────────────────────────────────────────────────────────

  const fetchPermissions = useCallback(async () => {
    const { data, error } = await supabase
      .from('role_module_permissions')
      .select('id, role_id, module_key, can_view, can_create, can_edit, can_delete')
      .order('role_id');
    if (!error && data) {
      const mapped: PermissionRow[] = (data as PermissionQueryRow[]).map(d => ({
        id: d.id,
        roleId: d.role_id,
        roleName: d.role_id,
        moduleKey: d.module_key,
        canView: d.can_view ?? false,
        canCreate: d.can_create ?? false,
        canEdit: d.can_edit ?? false,
        canDelete: d.can_delete ?? false,
      }));
      setPermissions(mapped);
    }
  }, [supabase]);

  // ── Fetch Audit Logs ─────────────────────────────────────────────────────────

  const fetchAuditLogs = useCallback(async () => {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, user_name, user_role, action_type, entity_type, entity_name, description, status, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (!error && data) {
      setAuditLogs((data as AuditQueryRow[]).map(d => ({
        id: d.id,
        userName: d.user_name ?? '',
        userRole: d.user_role ?? '',
        actionType: d.action_type ?? '',
        entityType: d.entity_type ?? '',
        entityName: d.entity_name ?? '',
        description: d.description ?? '',
        status: d.status ?? '',
        createdAt: d.created_at,
      })));
    }
  }, [supabase]);

  useEffect(() => {
    fetchStaff();
    fetchInvitations();
    fetchPermissions();
    fetchAuditLogs();
  }, [fetchStaff, fetchInvitations, fetchPermissions, fetchAuditLogs]);

  // ── Toggle Account Status ────────────────────────────────────────────────────

  const toggleAccountStatus = async (member: StaffMember) => {
    const newStatus = !member.isActive;
    const { error } = await supabase.from('user_profiles').update({ is_active: newStatus }).eq('id', member.id);
    if (error) toastError('Erreur lors de la mise à jour');
    else {
      toastSuccess(newStatus ? `Compte de ${member.fullName || member.email} activé` : `Compte de ${member.fullName || member.email} désactivé`);
      fetchStaff();
    }
  };

  // ── Revoke Invitation ────────────────────────────────────────────────────────

  const revokeInvitation = async (inv: Invitation) => {
    const { error } = await supabase.from('user_invitations').update({ status: 'revoked' }).eq('id', inv.id);
    if (error) toastError('Erreur lors de la révocation');
    else { toastSuccess('Invitation révoquée'); fetchInvitations(); }
  };

  // ── Toggle Permission ────────────────────────────────────────────────────────

  const togglePermission = async (perm: PermissionRow, field: 'canView' | 'canCreate' | 'canEdit' | 'canDelete') => {
    setSavingPerm(perm.id + field);
    const dbField = field === 'canView' ? 'can_view' : field === 'canCreate' ? 'can_create' : field === 'canEdit' ? 'can_edit' : 'can_delete';
    const newVal = !perm[field];
    const { error } = await supabase.from('role_module_permissions').update({ [dbField]: newVal }).eq('id', perm.id);
    if (error) toastError('Erreur lors de la mise à jour');
    else {
      setPermissions(prev => prev.map(p => p.id === perm.id ? { ...p, [field]: newVal } : p));
    }
    setSavingPerm(null);
  };

  // ── Filtered Data ────────────────────────────────────────────────────────────

  const filteredStaff = staff.filter(m => {
    const matchSearch = !staffSearch || m.email.toLowerCase().includes(staffSearch.toLowerCase()) || m.fullName.toLowerCase().includes(staffSearch.toLowerCase());
    const matchRole = staffRoleFilter === 'all' || m.role === staffRoleFilter;
    const matchStatus = staffStatusFilter === 'all' || (staffStatusFilter === 'active' ? m.isActive : !m.isActive);
    return matchSearch && matchRole && matchStatus;
  });

  const filteredInvitations = invitations.filter(i => {
    const matchSearch = !invSearch || i.email.toLowerCase().includes(invSearch.toLowerCase());
    const matchStatus = invStatusFilter === 'all' || i.status === invStatusFilter;
    return matchSearch && matchStatus;
  });

  const filteredPermissions = permissions.filter(p =>
    permRoleFilter === 'all' || p.roleId === permRoleFilter
  );

  const filteredAudit = auditLogs.filter(a => {
    const matchSearch = !auditSearch || a.userName.toLowerCase().includes(auditSearch.toLowerCase()) || a.description.toLowerCase().includes(auditSearch.toLowerCase()) || a.entityName.toLowerCase().includes(auditSearch.toLowerCase());
    const matchAction = auditActionFilter === 'all' || a.actionType === auditActionFilter;
    return matchSearch && matchAction;
  });

  // Pagination
  const STAFF_PAGE_SIZE = 20;
  const AUDIT_PAGE_SIZE = 25;
  const [staffPage, setStaffPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);

  useEffect(() => { setStaffPage(1); }, [staffSearch, staffRoleFilter, staffStatusFilter]);
  useEffect(() => { setAuditPage(1); }, [auditSearch, auditActionFilter]);

  const staffTotalPages = Math.ceil(filteredStaff.length / STAFF_PAGE_SIZE);
  const auditTotalPages = Math.ceil(filteredAudit.length / AUDIT_PAGE_SIZE);
  const paginatedStaff = filteredStaff.slice((staffPage - 1) * STAFF_PAGE_SIZE, staffPage * STAFF_PAGE_SIZE);
  const paginatedAudit = filteredAudit.slice((auditPage - 1) * AUDIT_PAGE_SIZE, auditPage * AUDIT_PAGE_SIZE);

  // ── Render ───────────────────────────────────────────────────────────────────

  const tabs: { key: AdminTab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'staff', label: 'Comptes Staff', icon: Users, count: stats.total },
    { key: 'invitations', label: 'Invitations', icon: Mail, count: stats.pendingInvites || undefined },
    { key: 'permissions', label: 'Permissions', icon: Shield },
    { key: 'audit', label: 'Journal d\'Audit', icon: FileText },
  ];

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {showInviteModal && (
        <InviteModal onClose={() => setShowInviteModal(false)} onSent={() => { fetchInvitations(); }} />
      )}
      {editingMember && (
        <EditRoleModal member={editingMember} onClose={() => setEditingMember(null)} onSaved={fetchStaff} />
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-800 text-navy-900 tracking-tight">Administration du Staff</h1>
            <p className="text-sm text-navy-500 mt-1">Gérer les comptes, rôles, permissions et accès du personnel</p>
          </div>
          <button
            onClick={() => setShowInviteModal(true)}
            className="flex items-center gap-2 px-5 py-3 bg-primary-600 text-white rounded-xl text-sm font-600 hover:bg-primary-700 transition-colors shadow-sm"
          >
            <UserPlus size={16} />
            Inviter un membre
          </button>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Total membres', value: stats.total, icon: Users, color: 'text-navy-600', bg: 'bg-navy-100' },
            { label: 'Comptes actifs', value: stats.active, icon: UserCheck, color: 'text-green-600', bg: 'bg-green-100' },
            { label: 'Comptes désactivés', value: stats.inactive, icon: UserX, color: 'text-red-500', bg: 'bg-red-100' },
            { label: 'Invitations en attente', value: stats.pendingInvites, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-100' },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-2xl p-4 border border-navy-100 shadow-sm">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl ${s.bg} flex items-center justify-center flex-shrink-0`}>
                  <s.icon size={18} className={s.color} />
                </div>
                <div>
                  <p className="text-2xl font-800 text-navy-900">{s.value}</p>
                  <p className="text-xs text-navy-500 leading-tight">{s.label}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-4 text-sm font-600 whitespace-nowrap border-b-2 transition-colors ${activeTab === tab.key ? 'border-primary-500 text-primary-600 bg-primary-50/50' : 'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'}`}
              >
                <tab.icon size={16} />
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`px-2 py-0.5 rounded-full text-xs font-700 ${activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-600'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* ── Staff Tab ── */}
          {activeTab === 'staff' && (
            <div className="p-5">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3 mb-5">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={staffSearch}
                    onChange={e => setStaffSearch(e.target.value)}
                    placeholder="Rechercher par nom ou email..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select
                  value={staffRoleFilter}
                  onChange={e => setStaffRoleFilter(e.target.value as FederationRole | 'all')}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="all">Tous les rôles</option>
                  {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <select
                  value={staffStatusFilter}
                  onChange={e => setStaffStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="active">Actifs</option>
                  <option value="inactive">Désactivés</option>
                </select>
                <button onClick={fetchStaff} className="p-2.5 rounded-xl border border-navy-200 hover:bg-navy-50 transition-colors text-navy-500">
                  <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                </button>
              </div>

              {/* Staff Table */}
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={24} className="animate-spin text-primary-400" />
                </div>
              ) : filteredStaff.length === 0 ? (
                <div className="text-center py-16 text-navy-400">
                  <Users size={40} className="mx-auto mb-3 opacity-30" />
                  <p className="font-500">Aucun membre trouvé</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-navy-100">
                        <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Membre</th>
                        <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Rôle</th>
                        <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Code TKD</th>
                        <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                        <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Inscrit le</th>
                        <th className="text-right py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {paginatedStaff.map(member => (
                        <tr key={member.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center flex-shrink-0">
                                <span className="text-sm font-700 text-primary-700">
                                  {(member.fullName || member.email).charAt(0).toUpperCase()}
                                </span>
                              </div>
                              <div>
                                <p className="font-600 text-navy-800 text-sm">{member.fullName || '—'}</p>
                                <p className="text-xs text-navy-400">{member.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 hidden sm:table-cell">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-600 border ${ROLE_COLORS[member.role] || 'bg-gray-100 text-gray-600'}`}>
                              {ROLE_MAP[member.role] || member.role}
                            </span>
                          </td>
                          <td className="py-3 px-3 hidden md:table-cell">
                            <span className="text-xs font-500 text-navy-500 font-mono">{member.tkdCode || '—'}</span>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${member.isActive ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-600 border border-red-200'}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${member.isActive ? 'bg-green-500' : 'bg-red-400'}`} />
                              {member.isActive ? 'Actif' : 'Désactivé'}
                            </span>
                          </td>
                          <td className="py-3 px-3 hidden lg:table-cell">
                            <span className="text-xs text-navy-400">{formatDate(member.createdAt)}</span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => setEditingMember(member)}
                                title="Modifier le rôle"
                                className="p-2 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
                              >
                                <Key size={15} />
                              </button>
                              <button
                                onClick={() => toggleAccountStatus(member)}
                                title={member.isActive ? 'Désactiver le compte' : 'Activer le compte'}
                                className={`p-2 rounded-lg transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center ${member.isActive ? 'hover:bg-red-50 text-navy-400 hover:text-red-500' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}
                              >
                                {member.isActive ? <ToggleRight size={15} /> : <ToggleLeft size={15} />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {/* Staff Pagination */}
                  {staffTotalPages > 1 && (
                    <div className="border-t border-navy-100 px-3 py-3 flex items-center justify-between">
                      <p className="text-xs text-navy-500">{filteredStaff.length} membres — Page {staffPage}/{staffTotalPages}</p>
                      <div className="flex items-center gap-1">
                        <button onClick={() => setStaffPage(p => Math.max(1, p - 1))} disabled={staffPage === 1}
                          className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                          <ChevronLeft size={14} />
                        </button>
                        {Array.from({ length: Math.min(staffTotalPages, 5) }, (_, i) => {
                          const p = staffTotalPages <= 5 ? i + 1 : staffPage <= 3 ? i + 1 : staffPage >= staffTotalPages - 2 ? staffTotalPages - 4 + i : staffPage - 2 + i;
                          return (
                            <button key={p} onClick={() => setStaffPage(p)}
                              className={`w-8 h-8 rounded-lg text-xs font-600 ${p === staffPage ? 'bg-primary-600 text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                              {p}
                            </button>
                          );
                        })}
                        <button onClick={() => setStaffPage(p => Math.min(staffTotalPages, p + 1))} disabled={staffPage === staffTotalPages}
                          className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Invitations Tab ── */}
          {activeTab === 'invitations' && (
            <div className="p-5">
              <div className="flex flex-col sm:flex-row gap-3 mb-5">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={invSearch}
                    onChange={e => setInvSearch(e.target.value)}
                    placeholder="Rechercher par email..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select
                  value={invStatusFilter}
                  onChange={e => setInvStatusFilter(e.target.value as InvitationStatus | 'all')}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="pending">En attente</option>
                  <option value="accepted">Acceptées</option>
                  <option value="expired">Expirées</option>
                  <option value="revoked">Révoquées</option>
                </select>
                <button
                  onClick={() => setShowInviteModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 text-white rounded-xl text-sm font-600 hover:bg-primary-700 transition-colors"
                >
                  <UserPlus size={15} />
                  Nouvelle invitation
                </button>
              </div>

              {filteredInvitations.length === 0 ? (
                <div className="text-center py-16 text-navy-400">
                  <Mail size={40} className="mx-auto mb-3 opacity-30" />
                  <p className="font-500">Aucune invitation trouvée</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredInvitations.map(inv => {
                    const cfg = INV_STATUS_CONFIG[inv.status];
                    const StatusIcon = cfg.icon;
                    return (
                      <div key={inv.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors bg-navy-50/30">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-primary-100 flex items-center justify-center flex-shrink-0">
                            <Mail size={18} className="text-primary-600" />
                          </div>
                          <div>
                            <p className="font-600 text-navy-800 text-sm">{inv.email}</p>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${ROLE_COLORS[inv.role] || 'bg-gray-100 text-gray-600'}`}>
                                {ROLE_MAP[inv.role] || inv.role}
                              </span>
                              <span className="text-xs text-navy-400">Expire: {formatDate(inv.expiresAt)}</span>
                              {inv.message && <span className="text-xs text-navy-400 italic truncate max-w-[200px]">"{inv.message}"</span>}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 sm:flex-shrink-0">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-600 ${cfg.color}`}>
                            <StatusIcon size={12} />
                            {cfg.label}
                          </span>
                          {inv.status === 'pending' && (
                            <button
                              onClick={() => revokeInvitation(inv)}
                              className="p-2 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
                              title="Révoquer l'invitation"
                            >
                              <X size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Permissions Tab ── */}
          {activeTab === 'permissions' && (
            <div className="p-5">
              <div className="flex items-center gap-3 mb-5">
                <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-700">
                  <AlertCircle size={14} />
                  Les modifications sont appliquées immédiatement
                </div>
                <select
                  value={permRoleFilter}
                  onChange={e => setPermRoleFilter(e.target.value as FederationRole | 'all')}
                  className="ml-auto px-3 py-2.5 rounded-xl border border-navy-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="all">Tous les rôles</option>
                  {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>

              {filteredPermissions.length === 0 ? (
                <div className="text-center py-16 text-navy-400">
                  <Shield size={40} className="mx-auto mb-3 opacity-30" />
                  <p className="font-500">Aucune permission configurée</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-navy-100">
                        <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                        <th className="text-left py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Module</th>
                        <th className="text-center py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Voir</th>
                        <th className="text-center py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Créer</th>
                        <th className="text-center py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Modifier</th>
                        <th className="text-center py-3 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Supprimer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredPermissions.map(perm => {
                        const roleColor = ROLE_COLORS[perm.roleId as FederationRole] || 'bg-gray-100 text-gray-600 border-gray-200';
                        const moduleLabel = MODULES.find(m => m.key === perm.moduleKey)?.label || perm.moduleKey;
                        return (
                          <tr key={perm.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3">
                              <span className={`px-2.5 py-1 rounded-full text-xs font-600 border ${roleColor}`}>
                                {ROLE_MAP[perm.roleId as FederationRole] || perm.roleId}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <span className="text-sm font-500 text-navy-700">{moduleLabel}</span>
                            </td>
                            {(['canView', 'canCreate', 'canEdit', 'canDelete'] as const).map(field => (
                              <td key={field} className="py-3 px-3 text-center">
                                <button
                                  onClick={() => togglePermission(perm, field)}
                                  disabled={savingPerm === perm.id + field}
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center mx-auto transition-all ${perm[field] ? 'bg-green-100 text-green-600 hover:bg-green-200' : 'bg-navy-100 text-navy-400 hover:bg-navy-200'} disabled:opacity-50`}
                                >
                                  {savingPerm === perm.id + field ? (
                                    <RefreshCw size={13} className="animate-spin" />
                                  ) : perm[field] ? (
                                    <CheckCircle2 size={14} />
                                  ) : (
                                    <XCircle size={14} />
                                  )}
                                </button>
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

          {/* ── Audit Tab ── */}
          {activeTab === 'audit' && (
            <div className="p-5">
              <div className="flex flex-col sm:flex-row gap-3 mb-5">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={auditSearch}
                    onChange={e => setAuditSearch(e.target.value)}
                    placeholder="Rechercher dans les logs..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select
                  value={auditActionFilter}
                  onChange={e => setAuditActionFilter(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="all">Toutes les actions</option>
                  <option value="create">Création</option>
                  <option value="update">Modification</option>
                  <option value="delete">Suppression</option>
                  <option value="login">Connexion</option>
                  <option value="assign">Assignation</option>
                  <option value="approve">Approbation</option>
                  <option value="reject">Rejet</option>
                  <option value="export">Export</option>
                </select>
                <button onClick={fetchAuditLogs} className="p-2.5 rounded-xl border border-navy-200 hover:bg-navy-50 transition-colors text-navy-500">
                  <RefreshCw size={16} />
                </button>
              </div>

              {filteredAudit.length === 0 ? (
                <div className="text-center py-16 text-navy-400">
                  <FileText size={40} className="mx-auto mb-3 opacity-30" />
                  <p className="font-500">Aucun log trouvé</p>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    {paginatedAudit.map(log => (
                      <div key={log.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors bg-white">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className={`mt-0.5 px-2 py-1 rounded-lg text-xs font-700 uppercase flex-shrink-0 ${AUDIT_STATUS_COLORS[log.status] || 'bg-gray-50 text-gray-600'}`}>
                            {log.actionType}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-500 text-navy-800 truncate">{log.description || `${log.actionType} — ${log.entityName}`}</p>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className="text-xs text-navy-500 font-500">{log.userName}</span>
                              {log.userRole && (
                                <span className={`px-1.5 py-0.5 rounded text-xs font-600 border ${ROLE_COLORS[log.userRole as FederationRole] || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                                  {ROLE_MAP[log.userRole as FederationRole] || log.userRole}
                                </span>
                              )}
                              <span className="text-xs text-navy-400">{log.entityType} · {log.entityName}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 sm:flex-shrink-0">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-600 ${AUDIT_STATUS_COLORS[log.status] || 'bg-gray-50 text-gray-600'}`}>
                            {log.status}
                          </span>
                          <span className="text-xs text-navy-400 whitespace-nowrap">{formatDateTime(log.createdAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Audit Pagination */}
                  {auditTotalPages > 1 && (
                    <div className="mt-4 flex items-center justify-between">
                      <p className="text-xs text-navy-500">{filteredAudit.length} entrées — Page {auditPage}/{auditTotalPages}</p>
                      <div className="flex items-center gap-1">
                        <button onClick={() => setAuditPage(p => Math.max(1, p - 1))} disabled={auditPage === 1}
                          className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                          <ChevronLeft size={14} />
                        </button>
                        {Array.from({ length: Math.min(auditTotalPages, 5) }, (_, i) => {
                          const p = auditTotalPages <= 5 ? i + 1 : auditPage <= 3 ? i + 1 : auditPage >= auditTotalPages - 2 ? auditTotalPages - 4 + i : auditPage - 2 + i;
                          return (
                            <button key={p} onClick={() => setAuditPage(p)}
                              className={`w-8 h-8 rounded-lg text-xs font-600 ${p === auditPage ? 'bg-primary-600 text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                              {p}
                            </button>
                          );
                        })}
                        <button onClick={() => setAuditPage(p => Math.min(auditTotalPages, p + 1))} disabled={auditPage === auditTotalPages}
                          className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
