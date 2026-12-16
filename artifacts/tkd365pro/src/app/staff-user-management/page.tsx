'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import type { FederationRole } from '@/contexts/AuthContext';
import { UserPlus, Search, X, Mail, Shield, CheckCircle2, Clock, XCircle, AlertCircle, UserCheck, UserX, RefreshCw, Send, Edit2, Users, UserCog, ChevronDown, Filter, Activity, MoreVertical, Ban, Unlock, History, ArrowUpDown, Download,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';
type TabKey = 'users' | 'invitations' | 'audit';
type SortField = 'name' | 'role' | 'created_at' | 'status';
type SortDir = 'asc' | 'desc';

interface Invitation {
  id: string;
  email: string;
  role: FederationRole;
  invited_by: string | null;
  status: InvitationStatus;
  token: string;
  message: string | null;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
  inviter_name?: string | null;
}

interface StaffUser {
  id: string;
  email: string;
  full_name: string;
  tkd_code: string | null;
  role: FederationRole;
  is_active: boolean;
  is_super_admin: boolean;
  created_at: string;
  phone: string | null;
}

interface AuditEntry {
  id: string;
  action: string;
  performed_by: string | null;
  target_user_id: string | null;
  target_email: string | null;
  old_role: string | null;
  new_role: string | null;
  notes: string | null;
  created_at: string;
  performer_name?: string | null;
}

interface EditForm {
  full_name: string;
  role: FederationRole;
  phone: string;
}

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

const invitationStatusConfig: Record<InvitationStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending: { label: 'En attente', color: 'bg-amber-50 text-amber-700 border-amber-200', icon: <Clock size={11} /> },
  accepted: { label: 'Acceptée', color: 'bg-green-50 text-green-700 border-green-200', icon: <CheckCircle2 size={11} /> },
  expired: { label: 'Expirée', color: 'bg-navy-100 text-navy-500 border-navy-200', icon: <XCircle size={11} /> },
  revoked: { label: 'Révoquée', color: 'bg-red-50 text-red-600 border-red-200', icon: <AlertCircle size={11} /> },
};

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  invite_sent: { label: 'Invitation envoyée', color: 'text-blue-600' },
  invite_resent: { label: 'Invitation renvoyée', color: 'text-blue-500' },
  invite_revoked: { label: 'Invitation révoquée', color: 'text-red-500' },
  account_activated: { label: 'Compte activé', color: 'text-green-600' },
  account_deactivated: { label: 'Compte désactivé', color: 'text-amber-600' },
  role_changed: { label: 'Rôle modifié', color: 'text-purple-600' },
  account_deleted: { label: 'Compte supprimé', color: 'text-red-700' },
  account_created: { label: 'Compte créé', color: 'text-green-700' },
  password_reset_sent: { label: 'Réinitialisation envoyée', color: 'text-navy-600' },
};

function getRoleConfig(role: FederationRole) {
  return ROLE_OPTIONS.find((r) => r.value === role) ?? ROLE_OPTIONS[ROLE_OPTIONS.length - 1];
}

function fmtDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTime(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ─── Invite Modal ─────────────────────────────────────────────────────────────

interface InviteModalProps { onClose: () => void; onSuccess: () => void; }

function InviteModal({ onClose, onSuccess }: InviteModalProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<FederationRole>('coach');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { profile } = useAuth();
  const { success, error, toasts, removeToast } = useToast();

  const validate = () => {
    const e: Record<string, string> = {};
    if (!email.trim()) e.email = "L'email est requis.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = 'Email invalide.';
    return e;
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase.from('user_invitations').insert({
        email: email.trim().toLowerCase(),
        role,
        invited_by: profile?.id ?? null,
        message: message.trim() || null,
      });
      if (dbErr) throw dbErr;
      // Log audit
      await supabase.from('staff_account_audit').insert({
        action: 'invite_sent',
        performed_by: profile?.id ?? null,
        target_email: email.trim().toLowerCase(),
        new_role: role,
        notes: message.trim() || null,
      });
      success(`Invitation envoyée à ${email}`);
      setTimeout(() => { onSuccess(); onClose(); }, 1000);
    } catch (err: any) {
      error(err?.message || "Erreur lors de l'envoi de l'invitation.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
          <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg gradient-orange flex items-center justify-center">
                <UserPlus size={15} className="text-white" />
              </div>
              <h2 className="text-base font-700 text-navy-900">Inviter un utilisateur</h2>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">Email <span className="text-red-500">*</span></label>
              <input
                type="email" value={email}
                onChange={(e) => { setEmail(e.target.value); setErrors((p) => ({ ...p, email: '' })); }}
                placeholder="utilisateur@exemple.ci"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all ${errors.email ? 'border-red-400 bg-red-50' : 'border-navy-200 bg-white'}`}
              />
              {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
            </div>
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle assigné <span className="text-red-500">*</span></label>
              <select
                value={role} onChange={(e) => setRole(e.target.value as FederationRole)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
              >
                {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">Message (optionnel)</label>
              <textarea
                value={message} onChange={(e) => setMessage(e.target.value)} rows={3}
                placeholder="Message personnalisé pour l'invitation..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all resize-none"
              />
            </div>
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button type="submit" disabled={loading} className="flex-1 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity disabled:opacity-60 flex items-center justify-center gap-2">
                {loading ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
                {loading ? 'Envoi...' : 'Envoyer'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

// ─── Edit User Modal ──────────────────────────────────────────────────────────

interface EditUserModalProps { user: StaffUser; onClose: () => void; onSuccess: () => void; }

function EditUserModal({ user, onClose, onSuccess }: EditUserModalProps) {
  const [form, setForm] = useState<EditForm>({ full_name: user.full_name, role: user.role, phone: user.phone ?? '' });
  const [loading, setLoading] = useState(false);
  const { profile } = useAuth();
  const { success, error, toasts, removeToast } = useToast();

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase.from('user_profiles').update({
        full_name: form.full_name.trim(),
        role: form.role,
        phone: form.phone.trim() || null,
        updated_at: new Date().toISOString(),
      }).eq('id', user.id);
      if (dbErr) throw dbErr;
      if (form.role !== user.role) {
        await supabase.from('staff_account_audit').insert({
          action: 'role_changed',
          performed_by: profile?.id ?? null,
          target_user_id: user.id,
          target_email: user.email,
          old_role: user.role,
          new_role: form.role,
        });
      }
      success('Utilisateur mis à jour.');
      setTimeout(() => { onSuccess(); onClose(); }, 900);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
          <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center">
                <Edit2 size={15} className="text-purple-600" />
              </div>
              <div>
                <h2 className="text-base font-700 text-navy-900">Modifier l'utilisateur</h2>
                <p className="text-xs text-navy-400">{user.email}</p>
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
          </div>
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">Nom complet</label>
              <input
                type="text" value={form.full_name}
                onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
              />
            </div>
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle</label>
              <select
                value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as FederationRole }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
              >
                {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">Téléphone</label>
              <input
                type="tel" value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+225 XX XX XX XX XX"
                className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
              />
            </div>
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
              <button type="submit" disabled={loading} className="flex-1 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity disabled:opacity-60 flex items-center justify-center gap-2">
                {loading ? <RefreshCw size={14} className="animate-spin" /> : null}
                {loading ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffUserManagementPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { profile } = useAuth();
  const { success, error, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('users');
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<FederationRole | ''>('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | ''>('');
  const [invStatusFilter, setInvStatusFilter] = useState<InvitationStatus | ''>('');
  const [sortField, setSortField] = useState<SortField>('created_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  // Modals
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [editingUser, setEditingUser] = useState<StaffUser | null>(null);
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, phone')
        .order('created_at', { ascending: false });
      if (err) throw err;
      setUsers((data ?? []) as StaffUser[]);
    } catch (err: any) {
      error(err?.message || 'Erreur lors du chargement des utilisateurs.');
    } finally {
      setLoading(false);
    }
  }, [error]);

  const fetchInvitations = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase
        .from('user_invitations')
        .select('*')
        .order('created_at', { ascending: false });
      if (err) throw err;
      setInvitations((data ?? []) as Invitation[]);
    } catch (err: any) {
      error(err?.message || 'Erreur lors du chargement des invitations.');
    } finally {
      setLoading(false);
    }
  }, [error]);

  const fetchAudit = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: err } = await supabase
        .from('staff_account_audit')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (err) throw err;
      setAuditEntries((data ?? []) as AuditEntry[]);
    } catch (err: any) {
      error(err?.message || "Erreur lors du chargement de l'audit.");
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (activeTab === 'users') fetchUsers();
    else if (activeTab === 'invitations') fetchInvitations();
    else if (activeTab === 'audit') fetchAudit();
  }, [activeTab, isAuthorized, fetchUsers, fetchInvitations, fetchAudit]);

  // ── Actions ────────────────────────────────────────────────────────────────

  const toggleUserStatus = async (user: StaffUser) => {
    try {
      const supabase = createClient();
      const newStatus = !user.is_active;
      const { error: err } = await supabase.from('user_profiles').update({ is_active: newStatus }).eq('id', user.id);
      if (err) throw err;
      await supabase.from('staff_account_audit').insert({
        action: newStatus ? 'account_activated' : 'account_deactivated',
        performed_by: profile?.id ?? null,
        target_user_id: user.id,
        target_email: user.email,
      });
      success(newStatus ? 'Compte activé.' : 'Compte désactivé.');
      fetchUsers();
    } catch (err: any) {
      error(err?.message || 'Erreur lors du changement de statut.');
    }
    setActionMenuId(null);
  };

  const revokeInvitation = async (inv: Invitation) => {
    try {
      const supabase = createClient();
      const { error: err } = await supabase.from('user_invitations').update({ status: 'revoked' }).eq('id', inv.id);
      if (err) throw err;
      await supabase.from('staff_account_audit').insert({
        action: 'invite_revoked',
        performed_by: profile?.id ?? null,
        target_email: inv.email,
        new_role: inv.role,
      });
      success('Invitation révoquée.');
      fetchInvitations();
    } catch (err: any) {
      error(err?.message || "Erreur lors de la révocation de l'invitation.");
    }
    setActionMenuId(null);
  };

  const resendInvitation = async (inv: Invitation) => {
    try {
      const supabase = createClient();
      const { error: err } = await supabase.from('user_invitations').update({
        status: 'pending',
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      }).eq('id', inv.id);
      if (err) throw err;
      await supabase.from('staff_account_audit').insert({
        action: 'invite_resent',
        performed_by: profile?.id ?? null,
        target_email: inv.email,
        new_role: inv.role,
      });
      success('Invitation renvoyée.');
      fetchInvitations();
    } catch (err: any) {
      error(err?.message || "Erreur lors du renvoi de l'invitation.");
    }
    setActionMenuId(null);
  };

  // ── Filtered / Sorted Data ─────────────────────────────────────────────────

  const filteredUsers = users
    .filter((u) => {
      const q = search.toLowerCase();
      const matchSearch = !q || u.full_name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q) || u.tkd_code?.toLowerCase().includes(q);
      const matchRole = !roleFilter || u.role === roleFilter;
      const matchStatus = !statusFilter || (statusFilter === 'active' ? u.is_active : !u.is_active);
      return matchSearch && matchRole && matchStatus;
    })
    .sort((a, b) => {
      let va: string = '', vb: string = '';
      if (sortField === 'name') { va = a.full_name ?? ''; vb = b.full_name ?? ''; }
      else if (sortField === 'role') { va = a.role; vb = b.role; }
      else if (sortField === 'created_at') { va = a.created_at; vb = b.created_at; }
      else if (sortField === 'status') { va = String(a.is_active); vb = String(b.is_active); }
      return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
    });

  const filteredInvitations = invitations.filter((inv) => {
    const q = search.toLowerCase();
    const matchSearch = !q || inv.email.toLowerCase().includes(q);
    const matchRole = !roleFilter || inv.role === roleFilter;
    const matchStatus = !invStatusFilter || inv.status === invStatusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortField(field); setSortDir('asc'); }
  };

  // ── Export CSV ─────────────────────────────────────────────────────────────

  const exportUsersCSV = () => {
    const esc = (v: string) => { const s = String(v ?? ''); return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s; };
    const headers = ['Nom', 'Email', 'Code TKD', 'Rôle', 'Statut', 'Super Admin', 'Créé le'];
    const rows = filteredUsers.map((u) => [
      u.full_name, u.email, u.tkd_code ?? '—',
      getRoleConfig(u.role)?.label ?? u.role,
      u.is_active ? 'Actif' : 'Inactif',
      u.is_super_admin ? 'Oui' : 'Non',
      fmtDate(u.created_at),
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `utilisateurs_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // ── Stats ──────────────────────────────────────────────────────────────────

  const stats = {
    total: users.length,
    active: users.filter((u) => u.is_active).length,
    inactive: users.filter((u) => !u.is_active).length,
    pendingInvites: invitations.filter((i) => i.status === 'pending').length,
  };

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-navy-500">
          <RefreshCw size={20} className="animate-spin" />
          <span className="text-sm font-500">Vérification des accès...</span>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {showInviteModal && (
        <InviteModal
          onClose={() => setShowInviteModal(false)}
          onSuccess={() => { fetchInvitations(); fetchAudit(); }}
        />
      )}
      {editingUser && (
        <EditUserModal
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSuccess={() => { fetchUsers(); fetchAudit(); }}
        />
      )}

      {/* Click-away for action menus */}
      {actionMenuId && (
        <div className="fixed inset-0 z-20" onClick={() => setActionMenuId(null)} />
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
                <UserCog size={18} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Gestion des Comptes</h1>
            </div>
            <p className="text-sm text-navy-500 ml-11.5">Inviter, gérer et révoquer les accès utilisateurs</p>
          </div>
          <button
            onClick={() => setShowInviteModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity shadow-sm"
          >
            <UserPlus size={16} />
            Inviter un utilisateur
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Utilisateurs total', value: stats.total, icon: <Users size={18} />, color: 'text-navy-600', bg: 'bg-navy-100' },
            { label: 'Comptes actifs', value: stats.active, icon: <UserCheck size={18} />, color: 'text-green-600', bg: 'bg-green-100' },
            { label: 'Comptes inactifs', value: stats.inactive, icon: <UserX size={18} />, color: 'text-red-500', bg: 'bg-red-100' },
            { label: 'Invitations en attente', value: stats.pendingInvites, icon: <Clock size={18} />, color: 'text-amber-600', bg: 'bg-amber-100' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-navy-100 p-4 shadow-sm">
              <div className={`w-9 h-9 rounded-xl ${kpi.bg} flex items-center justify-center mb-3 ${kpi.color}`}>
                {kpi.icon}
              </div>
              <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto tabs-scroll">
            {([
              { key: 'users', label: 'Utilisateurs', icon: <Users size={15} />, count: stats.total },
              { key: 'invitations', label: 'Invitations', icon: <Mail size={15} />, count: stats.pendingInvites },
              { key: 'audit', label: 'Journal d\'activité', icon: <History size={15} />, count: null },
            ] as { key: TabKey; label: string; icon: React.ReactNode; count: number | null }[]).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 whitespace-nowrap border-b-2 transition-colors ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {tab.icon}
                {tab.label}
                {tab.count !== null && tab.count > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-700 ${activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-600'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Filters Bar */}
          <div className="px-5 py-3.5 border-b border-navy-100 bg-navy-50/40 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder={activeTab === 'users' ? 'Rechercher par nom, email, code...' : 'Rechercher par email...'}
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-navy-200 bg-white text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600">
                  <X size={13} />
                </button>
              )}
            </div>
            <div className="relative">
              <Filter size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              <select
                value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as FederationRole | '')}
                className="pl-7 pr-7 py-2 rounded-xl border border-navy-200 bg-white text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none cursor-pointer"
              >
                <option value="">Tous les rôles</option>
                {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
            </div>
            {activeTab === 'users' && (
              <div className="relative">
                <select
                  value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'active' | 'inactive' | '')}
                  className="pl-3 pr-7 py-2 rounded-xl border border-navy-200 bg-white text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none cursor-pointer"
                >
                  <option value="">Tous les statuts</option>
                  <option value="active">Actif</option>
                  <option value="inactive">Inactif</option>
                </select>
                <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
            )}
            {activeTab === 'invitations' && (
              <div className="relative">
                <select
                  value={invStatusFilter} onChange={(e) => setInvStatusFilter(e.target.value as InvitationStatus | '')}
                  className="pl-3 pr-7 py-2 rounded-xl border border-navy-200 bg-white text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none cursor-pointer"
                >
                  <option value="">Tous les statuts</option>
                  <option value="pending">En attente</option>
                  <option value="accepted">Acceptée</option>
                  <option value="expired">Expirée</option>
                  <option value="revoked">Révoquée</option>
                </select>
                <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
            )}
            <div className="ml-auto flex items-center gap-2">
              {activeTab === 'users' && (
                <button onClick={exportUsersCSV} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 bg-white text-sm font-500 text-navy-600 hover:bg-navy-50 transition-colors">
                  <Download size={13} />
                  Export CSV
                </button>
              )}
              <button
                onClick={() => { if (activeTab === 'users') fetchUsers(); else if (activeTab === 'invitations') fetchInvitations(); else fetchAudit(); }}
                className="p-2 rounded-xl border border-navy-200 bg-white text-navy-500 hover:bg-navy-50 transition-colors"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* ── Users Tab ── */}
          {activeTab === 'users' && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px]">
                <thead>
                  <tr className="border-b border-navy-100 bg-navy-50/30">
                    {[
                      { label: 'Utilisateur', field: 'name' as SortField },
                      { label: 'Rôle', field: 'role' as SortField },
                      { label: 'Statut', field: 'status' as SortField },
                      { label: 'Créé le', field: 'created_at' as SortField },
                    ].map((col) => (
                      <th key={col.field} className="px-5 py-3 text-left">
                        <button
                          onClick={() => toggleSort(col.field)}
                          className="flex items-center gap-1 text-xs font-700 text-navy-500 uppercase tracking-wide hover:text-navy-700 transition-colors"
                        >
                          {col.label}
                          <ArrowUpDown size={11} className={sortField === col.field ? 'text-primary-500' : 'text-navy-300'} />
                        </button>
                      </th>
                    ))}
                    <th className="px-5 py-3 text-right text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {loading ? (
                    <tr><td colSpan={5} className="px-5 py-12 text-center text-sm text-navy-400">
                      <RefreshCw size={18} className="animate-spin mx-auto mb-2" />Chargement...
                    </td></tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr><td colSpan={5} className="px-5 py-12 text-center text-sm text-navy-400">
                      <Users size={32} className="mx-auto mb-2 text-navy-200" />Aucun utilisateur trouvé.
                    </td></tr>
                  ) : filteredUsers.map((u) => {
                    const rc = getRoleConfig(u.role);
                    return (
                      <tr key={u.id} className="hover:bg-navy-50/40 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-xs font-700 shrink-0">
                              {(u.full_name?.[0] ?? u.email?.[0] ?? '?').toUpperCase()}
                            </div>
                            <div>
                              <p className="text-sm font-600 text-navy-800">{u.full_name || '—'}</p>
                              <p className="text-xs text-navy-400">{u.email}</p>
                              {u.tkd_code && <p className="text-xs text-navy-300 font-mono">{u.tkd_code}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 border ${rc.color}`}>
                            <Shield size={10} />
                            {rc.label}
                          </span>
                          {u.is_super_admin && (
                            <span className="ml-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-red-50 text-red-600 border border-red-200">
                              Super Admin
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${u.is_active ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
                            {u.is_active ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                            {u.is_active ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-sm text-navy-500">{fmtDate(u.created_at)}</td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="relative inline-block">
                            <button
                              onClick={() => setActionMenuId(actionMenuId === u.id ? null : u.id)}
                              className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                            >
                              <MoreVertical size={15} />
                            </button>
                            {actionMenuId === u.id && (
                              <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl border border-navy-100 shadow-lg z-30 py-1 overflow-hidden">
                                <button
                                  onClick={() => { setEditingUser(u); setActionMenuId(null); }}
                                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-navy-700 hover:bg-navy-50 transition-colors"
                                >
                                  <Edit2 size={13} className="text-navy-400" />Modifier
                                </button>
                                <button
                                  onClick={() => toggleUserStatus(u)}
                                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm hover:bg-navy-50 transition-colors"
                                >
                                  {u.is_active
                                    ? <><Ban size={13} className="text-red-400" /><span className="text-red-600">Désactiver</span></>
                                    : <><Unlock size={13} className="text-green-500" /><span className="text-green-600">Activer</span></>
                                  }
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
              {filteredUsers.length > 0 && (
                <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 text-xs text-navy-400">
                  {filteredUsers.length} utilisateur{filteredUsers.length > 1 ? 's' : ''} affiché{filteredUsers.length > 1 ? 's' : ''}
                </div>
              )}
            </div>
          )}

          {/* ── Invitations Tab ── */}
          {activeTab === 'invitations' && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr className="border-b border-navy-100 bg-navy-50/30">
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Email</th>
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Expiration</th>
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Envoyée le</th>
                    <th className="px-5 py-3 text-right text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {loading ? (
                    <tr><td colSpan={6} className="px-5 py-12 text-center text-sm text-navy-400">
                      <RefreshCw size={18} className="animate-spin mx-auto mb-2" />Chargement...
                    </td></tr>
                  ) : filteredInvitations.length === 0 ? (
                    <tr><td colSpan={6} className="px-5 py-12 text-center text-sm text-navy-400">
                      <Mail size={32} className="mx-auto mb-2 text-navy-200" />Aucune invitation trouvée.
                    </td></tr>
                  ) : filteredInvitations.map((inv) => {
                    const sc = invitationStatusConfig[inv.status];
                    const rc = getRoleConfig(inv.role);
                    const isExpired = inv.status === 'pending' && new Date(inv.expires_at) < new Date();
                    return (
                      <tr key={inv.id} className="hover:bg-navy-50/40 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-navy-100 flex items-center justify-center text-navy-500 text-xs font-700 shrink-0">
                              {inv.email[0].toUpperCase()}
                            </div>
                            <span className="text-sm font-500 text-navy-800">{inv.email}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 border ${rc.color}`}>
                            {rc.label}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${isExpired ? 'bg-navy-100 text-navy-500 border-navy-200' : sc.color}`}>
                            {sc.icon}
                            {isExpired ? 'Expirée' : sc.label}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-sm text-navy-500 hidden md:table-cell">{fmtDate(inv.expires_at)}</td>
                        <td className="px-5 py-3.5 text-sm text-navy-500 hidden lg:table-cell">{fmtDate(inv.created_at)}</td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="relative inline-block">
                            <button
                              onClick={() => setActionMenuId(actionMenuId === inv.id ? null : inv.id)}
                              className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                            >
                              <MoreVertical size={15} />
                            </button>
                            {actionMenuId === inv.id && (
                              <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl border border-navy-100 shadow-lg z-30 py-1 overflow-hidden">
                                {(inv.status === 'pending' || inv.status === 'expired') && (
                                  <button
                                    onClick={() => resendInvitation(inv)}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-navy-700 hover:bg-navy-50 transition-colors"
                                  >
                                    <Send size={13} className="text-blue-400" />Renvoyer
                                  </button>
                                )}
                                {inv.status === 'pending' && (
                                  <button
                                    onClick={() => revokeInvitation(inv)}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
                                  >
                                    <XCircle size={13} className="text-red-400" />Révoquer
                                  </button>
                                )}
                                {inv.status !== 'pending' && inv.status !== 'expired' && (
                                  <p className="px-4 py-2.5 text-xs text-navy-400 italic">Aucune action disponible</p>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredInvitations.length > 0 && (
                <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 text-xs text-navy-400">
                  {filteredInvitations.length} invitation{filteredInvitations.length > 1 ? 's' : ''} affichée{filteredInvitations.length > 1 ? 's' : ''}
                </div>
              )}
            </div>
          )}

          {/* ── Audit Tab ── */}
          {activeTab === 'audit' && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px]">
                <thead>
                  <tr className="border-b border-navy-100 bg-navy-50/30">
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Action</th>
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Cible</th>
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Détails</th>
                    <th className="px-5 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {loading ? (
                    <tr><td colSpan={4} className="px-5 py-12 text-center text-sm text-navy-400">
                      <RefreshCw size={18} className="animate-spin mx-auto mb-2" />Chargement...
                    </td></tr>
                  ) : auditEntries.length === 0 ? (
                    <tr><td colSpan={4} className="px-5 py-12 text-center text-sm text-navy-400">
                      <Activity size={32} className="mx-auto mb-2 text-navy-200" />Aucune activité enregistrée.
                    </td></tr>
                  ) : auditEntries.map((entry) => {
                    const ac = ACTION_LABELS[entry.action] ?? { label: entry.action, color: 'text-navy-600' };
                    return (
                      <tr key={entry.id} className="hover:bg-navy-50/40 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-current shrink-0" style={{ color: 'currentColor' }} />
                            <span className={`text-sm font-600 ${ac.color}`}>{ac.label}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="text-sm text-navy-700">{entry.target_email ?? '—'}</p>
                          {entry.target_user_id && (
                            <p className="text-xs text-navy-400 font-mono">{entry.target_user_id.slice(0, 8)}...</p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 hidden md:table-cell">
                          {entry.old_role && entry.new_role ? (
                            <div className="flex items-center gap-1.5 text-xs">
                              <span className="px-2 py-0.5 rounded-full bg-navy-100 text-navy-600 font-500">
                                {getRoleConfig(entry.old_role as FederationRole)?.label ?? entry.old_role}
                              </span>
                              <span className="text-navy-400">→</span>
                              <span className="px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 font-500">
                                {getRoleConfig(entry.new_role as FederationRole)?.label ?? entry.new_role}
                              </span>
                            </div>
                          ) : entry.notes ? (
                            <p className="text-xs text-navy-500 truncate max-w-[200px]">{entry.notes}</p>
                          ) : (
                            <span className="text-xs text-navy-300">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-sm text-navy-500 whitespace-nowrap">{fmtDateTime(entry.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {auditEntries.length > 0 && (
                <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 text-xs text-navy-400">
                  {auditEntries.length} entrée{auditEntries.length > 1 ? 's' : ''} dans le journal
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
