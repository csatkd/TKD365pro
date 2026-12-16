'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Users, Shield, Activity, Search, RefreshCw, CheckCircle2, Ban, EyeOff, Crown, UserCog, X, ToggleLeft, ToggleRight, Clock, Info, ChevronLeft, ChevronRight, Lock, History, ShieldCheck, ShieldOff, UserCheck, UserX, Key, FileText } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type StaffRole = 'federation' | 'ligue' | 'club';
type StaffStatus = 'actif' | 'inactif' | 'suspendu';
type PageTab = 'accounts' | 'roles' | 'audit';
type AuditAction =
  | 'invite_sent' | 'invite_resent' | 'invite_revoked' |'account_activated'| 'account_deactivated' |'role_changed' | 'account_deleted' | 'account_created'
  | 'password_reset_sent';

interface StaffMember {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  position: string;
  entity_name: string;
  status: StaffStatus;
  email_verified: boolean;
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

interface AuditEntry {
  id: string;
  action: AuditAction;
  performed_by: string | null;
  target_user_id: string | null;
  target_email: string | null;
  old_role: string | null;
  new_role: string | null;
  notes: string | null;
  metadata: Record<string, any> | null;
  created_at: string;
  performer_name?: string | null;
  target_name?: string | null;
}

interface RoleAssignForm {
  staffId: string;
  staffName: string;
  currentRole: StaffRole;
  currentPosition: string;
  newRole: StaffRole;
  newPosition: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ROLE_CONFIG: Record<StaffRole, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  federation: { label: 'Fédération', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: <Crown size={12} /> },
  ligue: { label: 'Ligue', color: 'text-indigo-700', bg: 'bg-indigo-50 border-indigo-200', icon: <Shield size={12} /> },
  club: { label: 'Club', color: 'text-teal-700', bg: 'bg-teal-50 border-teal-200', icon: <UserCog size={12} /> },
};

const STATUS_CONFIG: Record<StaffStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  actif: { label: 'Actif', color: 'text-green-700', bg: 'bg-green-50 border-green-200', icon: <CheckCircle2 size={12} /> },
  inactif: { label: 'Inactif', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200', icon: <EyeOff size={12} /> },
  suspendu: { label: 'Suspendu', color: 'text-red-700', bg: 'bg-red-50 border-red-200', icon: <Ban size={12} /> },
};

const POSITION_OPTIONS = ['admin', 'staff', 'coach', 'referee', 'directeur_technique', 'secretaire', 'tresorier'];
const POSITION_LABELS: Record<string, string> = {
  admin: 'Admin', staff: 'Staff', coach: 'Coach', referee: 'Arbitre',
  directeur_technique: 'Directeur Technique', secretaire: 'Secrétaire', tresorier: 'Trésorier',
};

const AUDIT_ACTION_CONFIG: Record<AuditAction, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  invite_sent: { label: 'Invitation envoyée', color: 'text-blue-700', bg: 'bg-blue-50', icon: <FileText size={13} /> },
  invite_resent: { label: 'Invitation renvoyée', color: 'text-blue-600', bg: 'bg-blue-50', icon: <FileText size={13} /> },
  invite_revoked: { label: 'Invitation révoquée', color: 'text-orange-700', bg: 'bg-orange-50', icon: <X size={13} /> },
  account_activated: { label: 'Compte activé', color: 'text-green-700', bg: 'bg-green-50', icon: <UserCheck size={13} /> },
  account_deactivated: { label: 'Compte désactivé', color: 'text-red-700', bg: 'bg-red-50', icon: <UserX size={13} /> },
  role_changed: { label: 'Rôle modifié', color: 'text-purple-700', bg: 'bg-purple-50', icon: <Key size={13} /> },
  account_deleted: { label: 'Compte supprimé', color: 'text-red-800', bg: 'bg-red-100', icon: <UserX size={13} /> },
  account_created: { label: 'Compte créé', color: 'text-teal-700', bg: 'bg-teal-50', icon: <UserCheck size={13} /> },
  password_reset_sent: { label: 'Réinitialisation MDP', color: 'text-amber-700', bg: 'bg-amber-50', icon: <Lock size={13} /> },
};

const PERM_LABELS: { key: keyof Pick<StaffMember, 'perm_manage_athletes' | 'perm_manage_competitions' | 'perm_manage_grades' | 'perm_manage_formations' | 'perm_manage_clubs' | 'perm_manage_staff' | 'perm_view_reports' | 'perm_export_data'>; label: string }[] = [
  { key: 'perm_manage_athletes', label: 'Athlètes' },
  { key: 'perm_manage_competitions', label: 'Compétitions' },
  { key: 'perm_manage_grades', label: 'Grades' },
  { key: 'perm_manage_formations', label: 'Formations' },
  { key: 'perm_manage_clubs', label: 'Clubs' },
  { key: 'perm_manage_staff', label: 'Staff' },
  { key: 'perm_view_reports', label: 'Rapports' },
  { key: 'perm_export_data', label: 'Exports' },
];

const PAGE_SIZE = 12;

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

function formatDateTime(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ─── Role Assignment Modal ─────────────────────────────────────────────────────

function RoleAssignModal({
  form, onClose, onSaved,
}: {
  form: RoleAssignForm;
  onClose: () => void;
  onSaved: (newRole: StaffRole, newPosition: string) => void;
}) {
  const [newRole, setNewRole] = useState<StaffRole>(form.newRole);
  const [newPosition, setNewPosition] = useState(form.newPosition);
  const [saving, setSaving] = useState(false);
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const { user } = useAuth();

  const handleSave = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update({ role: newRole, position: newPosition, updated_at: new Date().toISOString() })
        .eq('id', form.staffId);
      if (error) throw error;

      // Log audit
      await supabase.from('staff_account_audit').insert({
        action: 'role_changed',
        performed_by: user?.id ?? null,
        target_user_id: form.staffId,
        target_email: null,
        old_role: `${form.currentRole}/${form.currentPosition}`,
        new_role: `${newRole}/${newPosition}`,
        notes: `Rôle modifié de ${form.currentRole}/${form.currentPosition} vers ${newRole}/${newPosition}`,
      });

      success('Rôle mis à jour avec succès.');
      onSaved(newRole, newPosition);
      onClose();
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la mise à jour du rôle.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-100 flex items-center justify-center">
              <Key size={18} className="text-purple-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-navy-900">Modifier le rôle</h2>
              <p className="text-xs text-navy-400">{form.staffName}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <div className="p-3 rounded-xl bg-navy-50 border border-navy-100">
            <p className="text-xs text-navy-500 mb-1">Rôle actuel</p>
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${ROLE_CONFIG[form.currentRole]?.bg} ${ROLE_CONFIG[form.currentRole]?.color}`}>
                {ROLE_CONFIG[form.currentRole]?.icon}
                {ROLE_CONFIG[form.currentRole]?.label}
              </span>
              <span className="text-xs text-navy-500">/ {POSITION_LABELS[form.currentPosition] || form.currentPosition}</span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-navy-600 mb-1.5">Nouveau niveau d'accès</label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(ROLE_CONFIG) as StaffRole[]).map(r => (
                <button
                  key={r}
                  onClick={() => setNewRole(r)}
                  className={`flex flex-col items-center gap-1 p-3 rounded-xl border-2 text-xs font-medium transition-all ${newRole === r ? `border-primary-400 ${ROLE_CONFIG[r].bg} ${ROLE_CONFIG[r].color}` : 'border-navy-100 text-navy-500 hover:border-navy-200'}`}
                >
                  {ROLE_CONFIG[r].icon}
                  {ROLE_CONFIG[r].label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-navy-600 mb-1.5">Poste / Fonction</label>
            <select
              value={newPosition}
              onChange={e => setNewPosition(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
            >
              {POSITION_OPTIONS.map(p => (
                <option key={p} value={p}>{POSITION_LABELS[p] || p}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-navy-600 hover:bg-navy-50 rounded-lg transition-colors">Annuler</button>
          <button
            onClick={handleSave}
            disabled={saving || (newRole === form.currentRole && newPosition === form.currentPosition)}
            className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
          >
            {saving ? 'Enregistrement…' : 'Confirmer le changement'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Permission Edit Modal ─────────────────────────────────────────────────────

function PermissionsModal({
  member, onClose, onSaved,
}: {
  member: StaffMember;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [perms, setPerms] = useState({
    perm_manage_athletes: member.perm_manage_athletes,
    perm_manage_competitions: member.perm_manage_competitions,
    perm_manage_grades: member.perm_manage_grades,
    perm_manage_formations: member.perm_manage_formations,
    perm_manage_clubs: member.perm_manage_clubs,
    perm_manage_staff: member.perm_manage_staff,
    perm_view_reports: member.perm_view_reports,
    perm_export_data: member.perm_export_data,
  });
  const [saving, setSaving] = useState(false);
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const { user } = useAuth();

  const handleSave = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update({ ...perms, updated_at: new Date().toISOString() })
        .eq('id', member.id);
      if (error) throw error;

      // Build changed perms description
      const changed = PERM_LABELS.filter(p => perms[p.key] !== member[p.key])
        .map(p => `${p.label}: ${perms[p.key] ? 'activé' : 'désactivé'}`).join(', ');

      if (changed) {
        await supabase.from('staff_account_audit').insert({
          action: 'role_changed',
          performed_by: user?.id ?? null,
          target_user_id: member.id,
          target_email: member.email,
          old_role: member.role,
          new_role: member.role,
          notes: `Permissions modifiées: ${changed}`,
        });
      }

      success('Permissions mises à jour.');
      onSaved();
      onClose();
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center">
              <ShieldCheck size={18} className="text-blue-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-navy-900">Permissions</h2>
              <p className="text-xs text-navy-400">{member.full_name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5">
          <div className="space-y-2">
            {PERM_LABELS.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between py-2.5 px-3 rounded-xl hover:bg-navy-50 transition-colors">
                <span className="text-sm text-navy-700 font-medium">{label}</span>
                <button
                  onClick={() => setPerms(prev => ({ ...prev, [key]: !prev[key] }))}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 ${perms[key] ? 'bg-primary-500' : 'bg-navy-200'}`}
                >
                  <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ${perms[key] ? 'translate-x-4' : 'translate-x-0.5'}`} />
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-navy-600 hover:bg-navy-50 rounded-lg transition-colors">Annuler</button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 transition-colors font-medium"
          >
            {saving ? 'Enregistrement…' : 'Sauvegarder'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function FederationAdminStaffPage() {
  const { user } = useAuth();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<PageTab>('accounts');
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [auditLoading, setAuditLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<StaffRole | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<StaffStatus | 'all'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const [auditFilterAction, setAuditFilterAction] = useState<AuditAction | 'all'>('all');
  const [roleModal, setRoleModal] = useState<RoleAssignForm | null>(null);
  const [permModal, setPermModal] = useState<StaffMember | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // ── Fetch staff ──────────────────────────────────────────────────────────────
  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('federation_staff')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setStaff(data || []);
    } catch (err: any) {
      toastError(err.message || 'Erreur de chargement du staff.');
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Fetch audit logs ─────────────────────────────────────────────────────────
  const fetchAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const { data, error } = await supabase
        .from('staff_account_audit')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;

      // Enrich with names from user_profiles
      const enriched: AuditEntry[] = await Promise.all(
        (data || []).map(async (row: any) => {
          let performerName: string | null = null;
          let targetName: string | null = null;

          if (row.performed_by) {
            const { data: p } = await supabase
              .from('user_profiles')
              .select('full_name')
              .eq('id', row.performed_by)
              .maybeSingle();
            performerName = p?.full_name ?? null;
          }
          if (row.target_user_id) {
            const { data: t } = await supabase
              .from('federation_staff')
              .select('full_name')
              .eq('id', row.target_user_id)
              .maybeSingle();
            targetName = t?.full_name ?? null;
          }

          return {
            id: row.id,
            action: row.action as AuditAction,
            performed_by: row.performed_by,
            target_user_id: row.target_user_id,
            target_email: row.target_email,
            old_role: row.old_role,
            new_role: row.new_role,
            notes: row.notes,
            metadata: row.metadata,
            created_at: row.created_at,
            performer_name: performerName,
            target_name: targetName,
          };
        })
      );
      setAuditLogs(enriched);
    } catch (err: any) {
      toastError(err.message || 'Erreur de chargement de l\'audit.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  useEffect(() => {
    if (activeTab === 'audit') fetchAuditLogs();
  }, [activeTab, fetchAuditLogs]);

  // ── Toggle status ────────────────────────────────────────────────────────────
  const handleToggleStatus = async (member: StaffMember) => {
    const newStatus: StaffStatus = member.status === 'actif' ? 'inactif' : 'actif';
    const action: AuditAction = newStatus === 'actif' ? 'account_activated' : 'account_deactivated';
    setTogglingId(member.id);
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', member.id);
      if (error) throw error;

      await supabase.from('staff_account_audit').insert({
        action,
        performed_by: user?.id ?? null,
        target_user_id: member.id,
        target_email: member.email,
        old_role: member.role,
        new_role: member.role,
        notes: `Compte ${newStatus === 'actif' ? 'activé' : 'désactivé'} par l\'administrateur`,
      });

      setStaff(prev => prev.map(s => s.id === member.id ? { ...s, status: newStatus } : s));
      success(`Compte ${newStatus === 'actif' ? 'activé' : 'désactivé'} avec succès.`);
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du changement de statut.');
    } finally {
      setTogglingId(null);
    }
  };

  // ── Suspend ──────────────────────────────────────────────────────────────────
  const handleSuspend = async (member: StaffMember) => {
    if (member.status === 'suspendu') return;
    setTogglingId(member.id);
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update({ status: 'suspendu', updated_at: new Date().toISOString() })
        .eq('id', member.id);
      if (error) throw error;

      await supabase.from('staff_account_audit').insert({
        action: 'account_deactivated',
        performed_by: user?.id ?? null,
        target_user_id: member.id,
        target_email: member.email,
        old_role: member.role,
        new_role: member.role,
        notes: 'Compte suspendu par l\'administrateur fédéral',
      });

      setStaff(prev => prev.map(s => s.id === member.id ? { ...s, status: 'suspendu' } : s));
      success('Compte suspendu.');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la suspension.');
    } finally {
      setTogglingId(null);
    }
  };

  // ── Filtered staff ───────────────────────────────────────────────────────────
  const filteredStaff = staff.filter(s => {
    const q = searchQuery.toLowerCase();
    const matchSearch = !q || s.full_name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q) || s.entity_name?.toLowerCase().includes(q);
    const matchRole = filterRole === 'all' || s.role === filterRole;
    const matchStatus = filterStatus === 'all' || s.status === filterStatus;
    return matchSearch && matchRole && matchStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / PAGE_SIZE));
  const pagedStaff = filteredStaff.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const filteredAudit = auditLogs.filter(a => auditFilterAction === 'all' || a.action === auditFilterAction);
  const auditTotalPages = Math.max(1, Math.ceil(filteredAudit.length / PAGE_SIZE));
  const pagedAudit = filteredAudit.slice((auditPage - 1) * PAGE_SIZE, auditPage * PAGE_SIZE);

  // ── KPIs ─────────────────────────────────────────────────────────────────────
  const kpis = {
    total: staff.length,
    actif: staff.filter(s => s.status === 'actif').length,
    inactif: staff.filter(s => s.status === 'inactif').length,
    suspendu: staff.filter(s => s.status === 'suspendu').length,
    federation: staff.filter(s => s.role === 'federation').length,
    ligue: staff.filter(s => s.role === 'ligue').length,
    club: staff.filter(s => s.role === 'club').length,
  };

  // ── Roles tab: grouped by role ───────────────────────────────────────────────
  const staffByRole = {
    federation: staff.filter(s => s.role === 'federation'),
    ligue: staff.filter(s => s.role === 'ligue'),
    club: staff.filter(s => s.role === 'club'),
  };

  return (
    <div className="min-h-screen bg-navy-25 flex flex-col">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Role/Perm Modals */}
      {roleModal && (
        <RoleAssignModal
          form={roleModal}
          onClose={() => setRoleModal(null)}
          onSaved={(newRole, newPosition) => {
            setStaff(prev => prev.map(s =>
              s.id === roleModal.staffId ? { ...s, role: newRole, position: newPosition } : s
            ));
          }}
        />
      )}
      {permModal && (
        <PermissionsModal
          member={permModal}
          onClose={() => setPermModal(null)}
          onSaved={fetchStaff}
        />
      )}

      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto w-full">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-primary-100 flex items-center justify-center">
              <Shield size={20} className="text-primary-600" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-navy-900">Administration Fédérale — Comptes Staff</h1>
              <p className="text-sm text-navy-500">Gestion des accès, rôles et audit des permissions</p>
            </div>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-6">
          {[
            { label: 'Total', value: kpis.total, color: 'text-navy-700', bg: 'bg-white' },
            { label: 'Actifs', value: kpis.actif, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'Inactifs', value: kpis.inactif, color: 'text-gray-600', bg: 'bg-gray-50' },
            { label: 'Suspendus', value: kpis.suspendu, color: 'text-red-700', bg: 'bg-red-50' },
            { label: 'Fédération', value: kpis.federation, color: 'text-red-700', bg: 'bg-red-50' },
            { label: 'Ligue', value: kpis.ligue, color: 'text-indigo-700', bg: 'bg-indigo-50' },
            { label: 'Club', value: kpis.club, color: 'text-teal-700', bg: 'bg-teal-50' },
          ].map(k => (
            <div key={k.label} className={`${k.bg} rounded-xl border border-navy-100 px-4 py-3 flex flex-col`}>
              <span className={`text-2xl font-bold ${k.color}`}>{k.value}</span>
              <span className="text-xs text-navy-500 mt-0.5">{k.label}</span>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-navy-50 rounded-xl p-1 mb-6 w-fit">
          {([
            { key: 'accounts', label: 'Comptes', icon: <Users size={14} /> },
            { key: 'roles', label: 'Rôles & Permissions', icon: <Shield size={14} /> },
            { key: 'audit', label: 'Journal d\'Audit', icon: <Activity size={14} /> },
          ] as { key: PageTab; label: string; icon: React.ReactNode }[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === tab.key ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── ACCOUNTS TAB ──────────────────────────────────────────────────────── */}
        {activeTab === 'accounts' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white rounded-xl border border-navy-100 p-4">
              <div className="flex flex-wrap gap-3 items-center">
                <div className="relative flex-1 min-w-48">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={searchQuery}
                    onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                    placeholder="Rechercher par nom, email, entité…"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <select
                  value={filterRole}
                  onChange={e => { setFilterRole(e.target.value as StaffRole | 'all'); setCurrentPage(1); }}
                  className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  <option value="all">Tous les rôles</option>
                  {(Object.keys(ROLE_CONFIG) as StaffRole[]).map(r => (
                    <option key={r} value={r}>{ROLE_CONFIG[r].label}</option>
                  ))}
                </select>
                <select
                  value={filterStatus}
                  onChange={e => { setFilterStatus(e.target.value as StaffStatus | 'all'); setCurrentPage(1); }}
                  className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  <option value="all">Tous les statuts</option>
                  {(Object.keys(STATUS_CONFIG) as StaffStatus[]).map(s => (
                    <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
                  ))}
                </select>
                <button
                  onClick={fetchStaff}
                  className="flex items-center gap-2 px-3 py-2 text-sm text-navy-600 border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
                >
                  <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                  Actualiser
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={20} className="animate-spin text-primary-500 mr-2" />
                  <span className="text-sm text-navy-500">Chargement…</span>
                </div>
              ) : pagedStaff.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <Users size={32} className="mb-3 opacity-40" />
                  <p className="text-sm">Aucun compte staff trouvé</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50 border-b border-navy-100">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wider">Membre</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wider">Rôle</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wider">Statut</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wider hidden lg:table-cell">Permissions</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wider hidden md:table-cell">Créé le</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {pagedStaff.map(member => {
                        const roleCfg = ROLE_CONFIG[member.role];
                        const statusCfg = STATUS_CONFIG[member.status];
                        const activePerms = PERM_LABELS.filter(p => member[p.key]).length;
                        return (
                          <tr key={member.id} className="hover:bg-navy-25 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-semibold text-xs flex-shrink-0">
                                  {member.full_name?.charAt(0)?.toUpperCase() || '?'}
                                </div>
                                <div>
                                  <p className="font-medium text-navy-900 text-sm">{member.full_name}</p>
                                  <p className="text-xs text-navy-400">{member.email}</p>
                                  {member.entity_name && <p className="text-xs text-navy-400">{member.entity_name}</p>}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-1">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border w-fit ${roleCfg?.bg} ${roleCfg?.color}`}>
                                  {roleCfg?.icon}
                                  {roleCfg?.label}
                                </span>
                                {member.position && (
                                  <span className="text-xs text-navy-400">{POSITION_LABELS[member.position] || member.position}</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${statusCfg?.bg} ${statusCfg?.color}`}>
                                {statusCfg?.icon}
                                {statusCfg?.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 hidden lg:table-cell">
                              <div className="flex items-center gap-1.5">
                                <span className={`text-xs font-semibold ${activePerms >= 6 ? 'text-green-700' : activePerms >= 3 ? 'text-amber-700' : 'text-navy-500'}`}>
                                  {activePerms}/{PERM_LABELS.length}
                                </span>
                                <div className="flex gap-0.5">
                                  {PERM_LABELS.map(p => (
                                    <div
                                      key={p.key}
                                      title={p.label}
                                      className={`w-2 h-2 rounded-full ${member[p.key] ? 'bg-primary-400' : 'bg-navy-100'}`}
                                    />
                                  ))}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell text-xs text-navy-400">
                              {formatDate(member.created_at)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1">
                                {/* Toggle enable/disable */}
                                <button
                                  onClick={() => handleToggleStatus(member)}
                                  disabled={togglingId === member.id || member.status === 'suspendu'}
                                  title={member.status === 'actif' ? 'Désactiver' : 'Activer'}
                                  className={`p-1.5 rounded-lg transition-colors disabled:opacity-40 ${member.status === 'actif' ? 'text-green-600 hover:bg-green-50' : 'text-gray-500 hover:bg-gray-50'}`}
                                >
                                  {member.status === 'actif' ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                                </button>
                                {/* Suspend */}
                                {member.status !== 'suspendu' && (
                                  <button
                                    onClick={() => handleSuspend(member)}
                                    disabled={togglingId === member.id}
                                    title="Suspendre"
                                    className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 transition-colors disabled:opacity-40"
                                  >
                                    <ShieldOff size={16} />
                                  </button>
                                )}
                                {/* Assign role */}
                                <button
                                  onClick={() => setRoleModal({
                                    staffId: member.id,
                                    staffName: member.full_name,
                                    currentRole: member.role,
                                    currentPosition: member.position,
                                    newRole: member.role,
                                    newPosition: member.position,
                                  })}
                                  title="Modifier le rôle"
                                  className="p-1.5 rounded-lg text-purple-600 hover:bg-purple-50 transition-colors"
                                >
                                  <Key size={16} />
                                </button>
                                {/* Edit permissions */}
                                <button
                                  onClick={() => setPermModal(member)}
                                  title="Gérer les permissions"
                                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition-colors"
                                >
                                  <ShieldCheck size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-2">
                <p className="text-xs text-navy-500">{filteredStaff.length} résultat(s)</p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40 transition-colors"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="text-xs text-navy-600 font-medium">{currentPage} / {totalPages}</span>
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40 transition-colors"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── ROLES TAB ─────────────────────────────────────────────────────────── */}
        {activeTab === 'roles' && (
          <div className="space-y-6">
            {(Object.keys(staffByRole) as StaffRole[]).map(role => {
              const members = staffByRole[role];
              const cfg = ROLE_CONFIG[role];
              return (
                <div key={role} className="bg-white rounded-xl border border-navy-100 overflow-hidden">
                  <div className={`flex items-center justify-between px-5 py-3 border-b border-navy-100 ${cfg.bg}`}>
                    <div className="flex items-center gap-2">
                      <span className={`${cfg.color}`}>{cfg.icon}</span>
                      <h3 className={`text-sm font-semibold ${cfg.color}`}>{cfg.label}</h3>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.bg} ${cfg.color} border`}>{members.length}</span>
                    </div>
                  </div>
                  {members.length === 0 ? (
                    <div className="py-8 text-center text-navy-400 text-sm">Aucun membre dans ce groupe</div>
                  ) : (
                    <div className="divide-y divide-navy-50">
                      {members.map(member => {
                        const statusCfg = STATUS_CONFIG[member.status];
                        const activePerms = PERM_LABELS.filter(p => member[p.key]);
                        return (
                          <div key={member.id} className="flex items-center justify-between px-5 py-3 hover:bg-navy-25 transition-colors">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-semibold text-xs flex-shrink-0">
                                {member.full_name?.charAt(0)?.toUpperCase() || '?'}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-navy-900 truncate">{member.full_name}</p>
                                <p className="text-xs text-navy-400 truncate">{member.email}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                              <span className="text-xs text-navy-500 hidden sm:block">{POSITION_LABELS[member.position] || member.position}</span>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${statusCfg?.bg} ${statusCfg?.color}`}>
                                {statusCfg?.icon}
                                {statusCfg?.label}
                              </span>
                              <div className="flex gap-0.5 hidden md:flex">
                                {PERM_LABELS.map(p => (
                                  <div key={p.key} title={p.label} className={`w-2 h-2 rounded-full ${member[p.key] ? 'bg-primary-400' : 'bg-navy-100'}`} />
                                ))}
                              </div>
                              <button
                                onClick={() => setRoleModal({
                                  staffId: member.id,
                                  staffName: member.full_name,
                                  currentRole: member.role,
                                  currentPosition: member.position,
                                  newRole: member.role,
                                  newPosition: member.position,
                                })}
                                className="p-1.5 rounded-lg text-purple-600 hover:bg-purple-50 transition-colors"
                                title="Modifier le rôle"
                              >
                                <Key size={14} />
                              </button>
                              <button
                                onClick={() => setPermModal(member)}
                                className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition-colors"
                                title="Gérer les permissions"
                              >
                                <ShieldCheck size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── AUDIT TAB ─────────────────────────────────────────────────────────── */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white rounded-xl border border-navy-100 p-4 flex flex-wrap gap-3 items-center">
              <select
                value={auditFilterAction}
                onChange={e => { setAuditFilterAction(e.target.value as AuditAction | 'all'); setAuditPage(1); }}
                className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
              >
                <option value="all">Toutes les actions</option>
                {(Object.keys(AUDIT_ACTION_CONFIG) as AuditAction[]).map(a => (
                  <option key={a} value={a}>{AUDIT_ACTION_CONFIG[a].label}</option>
                ))}
              </select>
              <button
                onClick={fetchAuditLogs}
                className="flex items-center gap-2 px-3 py-2 text-sm text-navy-600 border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
              >
                <RefreshCw size={14} className={auditLoading ? 'animate-spin' : ''} />
                Actualiser
              </button>
              <span className="text-xs text-navy-400 ml-auto">{filteredAudit.length} entrée(s)</span>
            </div>

            {/* Audit log list */}
            <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
              {auditLoading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={20} className="animate-spin text-primary-500 mr-2" />
                  <span className="text-sm text-navy-500">Chargement du journal…</span>
                </div>
              ) : pagedAudit.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <History size={32} className="mb-3 opacity-40" />
                  <p className="text-sm">Aucune entrée d'audit trouvée</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50">
                  {pagedAudit.map(entry => {
                    const actionCfg = AUDIT_ACTION_CONFIG[entry.action] || {
                      label: entry.action, color: 'text-navy-600', bg: 'bg-navy-50', icon: <Info size={13} />,
                    };
                    return (
                      <div key={entry.id} className="flex items-start gap-4 px-5 py-4 hover:bg-navy-25 transition-colors">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${actionCfg.bg}`}>
                          <span className={actionCfg.color}>{actionCfg.icon}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${actionCfg.bg} ${actionCfg.color}`}>
                              {actionCfg.label}
                            </span>
                            {entry.target_name && (
                              <span className="text-sm font-medium text-navy-800">{entry.target_name}</span>
                            )}
                            {entry.target_email && !entry.target_name && (
                              <span className="text-sm text-navy-600">{entry.target_email}</span>
                            )}
                          </div>
                          {entry.notes && (
                            <p className="text-xs text-navy-500 mt-1">{entry.notes}</p>
                          )}
                          {(entry.old_role || entry.new_role) && entry.old_role !== entry.new_role && (
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs bg-red-50 text-red-600 px-2 py-0.5 rounded">{entry.old_role}</span>
                              <span className="text-xs text-navy-400">→</span>
                              <span className="text-xs bg-green-50 text-green-600 px-2 py-0.5 rounded">{entry.new_role}</span>
                            </div>
                          )}
                          <div className="flex items-center gap-3 mt-1.5">
                            <span className="text-xs text-navy-400 flex items-center gap-1">
                              <Clock size={11} />
                              {formatDateTime(entry.created_at)}
                            </span>
                            {entry.performer_name && (
                              <span className="text-xs text-navy-400">par <span className="font-medium text-navy-600">{entry.performer_name}</span></span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Audit pagination */}
            {auditTotalPages > 1 && (
              <div className="flex items-center justify-between px-2">
                <p className="text-xs text-navy-500">{filteredAudit.length} entrée(s)</p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setAuditPage(p => Math.max(1, p - 1))}
                    disabled={auditPage === 1}
                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40 transition-colors"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="text-xs text-navy-600 font-medium">{auditPage} / {auditTotalPages}</span>
                  <button
                    onClick={() => setAuditPage(p => Math.min(auditTotalPages, p + 1))}
                    disabled={auditPage === auditTotalPages}
                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40 transition-colors"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
