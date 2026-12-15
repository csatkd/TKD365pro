'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import type { FederationRole } from '@/contexts/AuthContext';
import { UserPlus, Search, X, Mail, Shield, CheckCircle2, Clock, XCircle, AlertCircle, MoreVertical, UserCheck, UserX, RefreshCw, Send, Trash2, Edit2, Users, UserCog, Check,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

interface Invitation {
  id: string;
  email: string;
  role: FederationRole;
  invitedBy: string | null;
  status: InvitationStatus;
  token: string;
  message: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  tkdCode: string | null;
  role: FederationRole;
  isActive: boolean;
  createdAt: string;
}

type TabKey = 'users' | 'invitations';

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_OPTIONS: { value: FederationRole; label: string }[] = [
  { value: 'federation', label: 'Fédération' },
  { value: 'ligue', label: 'Ligue' },
  { value: 'club', label: 'Club' },
  { value: 'coach', label: 'Coach' },
  { value: 'arbitre', label: 'Arbitre' },
  { value: 'maitre', label: 'Maître' },
  { value: 'athlete', label: 'Athlète' },
];

const roleColors: Record<FederationRole, string> = {
  federation: 'bg-primary-100 text-primary-700 border-primary-200',
  ligue: 'bg-blue-100 text-blue-700 border-blue-200',
  club: 'bg-secondary-100 text-secondary-700 border-secondary-200',
  coach: 'bg-purple-100 text-purple-700 border-purple-200',
  arbitre: 'bg-amber-100 text-amber-700 border-amber-200',
  maitre: 'bg-red-100 text-red-700 border-red-200',
  athlete: 'bg-navy-100 text-navy-700 border-navy-200',
};

const statusConfig: Record<InvitationStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending: { label: 'En attente', color: 'bg-amber-50 text-amber-700 border-amber-200', icon: <Clock size={12} /> },
  accepted: { label: 'Acceptée', color: 'bg-green-50 text-green-700 border-green-200', icon: <CheckCircle2 size={12} /> },
  expired: { label: 'Expirée', color: 'bg-navy-100 text-navy-500 border-navy-200', icon: <XCircle size={12} /> },
  revoked: { label: 'Révoquée', color: 'bg-red-50 text-red-600 border-red-200', icon: <AlertCircle size={12} /> },
};

// ─── Invite Modal ─────────────────────────────────────────────────────────────

interface InviteModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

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
    if (!role) e.role = 'Le rôle est requis.';
    return e;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
      success(`Invitation envoyée à ${email}`);
      setTimeout(() => { onSuccess(); onClose(); }, 1200);
    } catch (err: any) {
      error(err?.message || "Erreur lors de l'envoi de l'invitation.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md animate-fade-in">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg gradient-orange flex items-center justify-center">
              <UserPlus size={16} className="text-white" />
            </div>
            <h2 className="text-base font-700 text-navy-900">Inviter un membre du staff</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Adresse email <span className="text-red-500">*</span></label>
            <input
              type="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setErrors((p) => ({ ...p, email: '' })); }}
              placeholder="staff@exemple.ci"
              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all ${errors.email ? 'border-red-400 bg-red-50' : 'border-navy-200 bg-white'}`}
            />
            {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
          </div>
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle assigné <span className="text-red-500">*</span></label>
            <select
              value={role}
              onChange={(e) => { setRole(e.target.value as FederationRole); setErrors((p) => ({ ...p, role: '' })); }}
              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all ${errors.role ? 'border-red-400 bg-red-50' : 'border-navy-200 bg-white'}`}
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            {errors.role && <p className="text-xs text-red-500 mt-1">{errors.role}</p>}
          </div>
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Message personnalisé <span className="text-navy-400 font-400">(optionnel)</span></label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Bienvenue sur la plateforme TKD365..."
              rows={3}
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all resize-none"
            />
          </div>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
              {loading ? 'Envoi...' : 'Envoyer'}
            </button>
          </div>
        </form>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Edit Role Modal ──────────────────────────────────────────────────────────

interface EditRoleModalProps {
  user: StaffUser;
  onClose: () => void;
  onSuccess: () => void;
}

function EditRoleModal({ user, onClose, onSuccess }: EditRoleModalProps) {
  const [role, setRole] = useState<FederationRole>(user.role);
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();

  const handleSave = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ role })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success(`Rôle mis à jour pour ${user.fullName}`);
      setTimeout(() => { onSuccess(); onClose(); }, 1000);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour du rôle.');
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
            <h2 className="text-base font-700 text-navy-900">Modifier le rôle</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3 p-3 bg-navy-50 rounded-xl">
            <div className="w-9 h-9 rounded-full gradient-orange flex items-center justify-center text-white text-sm font-700 shrink-0">
              {user.fullName.charAt(0).toUpperCase()}
            </div>
            <div>
              <p className="text-sm font-600 text-navy-800">{user.fullName}</p>
              <p className="text-xs text-navy-400">{user.email}</p>
            </div>
          </div>
          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Nouveau rôle</label>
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
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              onClick={handleSave}
              disabled={loading || role === user.role}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
              {loading ? 'Sauvegarde...' : 'Enregistrer'}
            </button>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminUsersPage() {
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const [activeTab, setActiveTab] = useState<TabKey>('users');
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<FederationRole | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<InvitationStatus | 'all'>('all');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [editRoleUser, setEditRoleUser] = useState<StaffUser | null>(null);
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const loadUsers = useCallback(async () => {
    try {
      const { data, error: dbErr } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, is_active, created_at')
        .order('created_at', { ascending: false });
      if (dbErr) throw dbErr;
      setUsers((data || []).map((u: any) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        tkdCode: u.tkd_code,
        role: u.role as FederationRole,
        isActive: u.is_active,
        createdAt: u.created_at,
      })));
    } catch {
      // fallback: keep empty
    }
  }, []);

  const loadInvitations = useCallback(async () => {
    try {
      const { data, error: dbErr } = await supabase
        .from('user_invitations')
        .select('id, email, role, invited_by, status, token, message, expires_at, accepted_at, created_at')
        .order('created_at', { ascending: false });
      if (dbErr) throw dbErr;
      setInvitations((data || []).map((inv: any) => ({
        id: inv.id,
        email: inv.email,
        role: inv.role as FederationRole,
        invitedBy: inv.invited_by,
        status: inv.status as InvitationStatus,
        token: inv.token,
        message: inv.message,
        expiresAt: inv.expires_at,
        acceptedAt: inv.accepted_at,
        createdAt: inv.created_at,
      })));
    } catch {
      // fallback: keep empty
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      await Promise.all([loadUsers(), loadInvitations()]);
      setLoading(false);
    };
    load();
  }, [loadUsers, loadInvitations]);

  const handleToggleActive = async (user: StaffUser) => {
    setActionMenuId(null);
    try {
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ is_active: !user.isActive })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success(user.isActive ? `${user.fullName} désactivé(e)` : `${user.fullName} activé(e)`);
      await loadUsers();
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour.');
    }
  };

  const handleRevokeInvitation = async (inv: Invitation) => {
    setActionMenuId(null);
    try {
      const { error: dbErr } = await supabase
        .from('user_invitations')
        .update({ status: 'revoked' })
        .eq('id', inv.id);
      if (dbErr) throw dbErr;
      success('Invitation révoquée.');
      await loadInvitations();
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la révocation.');
    }
  };

  const handleResendInvitation = async (inv: Invitation) => {
    setActionMenuId(null);
    try {
      const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const { error: dbErr } = await supabase
        .from('user_invitations')
        .update({ status: 'pending', expires_at: newExpiry })
        .eq('id', inv.id);
      if (dbErr) throw dbErr;
      success(`Invitation renvoyée à ${inv.email}`);
      await loadInvitations();
    } catch (err: any) {
      error(err?.message || 'Erreur lors du renvoi.');
    }
  };

  const handleDeleteInvitation = async (inv: Invitation) => {
    setActionMenuId(null);
    try {
      const { error: dbErr } = await supabase
        .from('user_invitations')
        .delete()
        .eq('id', inv.id);
      if (dbErr) throw dbErr;
      success('Invitation supprimée.');
      await loadInvitations();
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la suppression.');
    }
  };

  // Filtered users
  const filteredUsers = users.filter((u) => {
    const matchSearch = !search || u.fullName.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase()) || (u.tkdCode || '').toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  // Filtered invitations
  const filteredInvitations = invitations.filter((inv) => {
    const matchSearch = !search || inv.email.toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all' || inv.role === roleFilter;
    const matchStatus = statusFilter === 'all' || inv.status === statusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  // KPIs
  const activeCount = users.filter((u) => u.isActive).length;
  const inactiveCount = users.filter((u) => !u.isActive).length;
  const pendingInvites = invitations.filter((i) => i.status === 'pending').length;

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));

  return (
    <div className="min-h-screen bg-gradient-to-br from-navy-50 via-white to-primary-50/20">
      <TopBar />
      <main className="max-w-screen-xl mx-auto px-4 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Gestion des utilisateurs</h1>
            <p className="text-sm text-navy-500 mt-0.5">Inviter le staff, assigner des rôles et gérer les accès</p>
          </div>
          <button
            onClick={() => setShowInviteModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 shadow-sm"
          >
            <UserPlus size={16} />
            Inviter un membre
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total utilisateurs', value: users.length, icon: <Users size={18} />, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Actifs', value: activeCount, icon: <UserCheck size={18} />, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Inactifs', value: inactiveCount, icon: <UserX size={18} />, color: 'text-red-500', bg: 'bg-red-50' },
            { label: 'Invitations en attente', value: pendingInvites, icon: <Clock size={18} />, color: 'text-amber-600', bg: 'bg-amber-50' },
          ].map((kpi, i) => (
            <div key={i} className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow-sm">
              <div className={`w-9 h-9 rounded-xl ${kpi.bg} flex items-center justify-center mb-3 ${kpi.color}`}>
                {kpi.icon}
              </div>
              <p className="text-2xl font-800 text-navy-900">{loading ? '—' : kpi.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="flex items-center gap-1 px-4 pt-4 border-b border-navy-100">
            {([
              { key: 'users', label: 'Utilisateurs', count: users.length },
              { key: 'invitations', label: 'Invitations', count: invitations.length },
            ] as { key: TabKey; label: string; count: number }[]).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-600 rounded-t-lg border-b-2 transition-all -mb-px ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                {tab.label}
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-700 ${activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-500'}`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-navy-50">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={activeTab === 'users' ? 'Rechercher par nom, email, code...' : 'Rechercher par email...'}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-200 transition-all"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as FederationRole | 'all')}
              className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-200 transition-all bg-white"
            >
              <option value="all">Tous les rôles</option>
              {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            {activeTab === 'invitations' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as InvitationStatus | 'all')}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-200 transition-all bg-white"
              >
                <option value="all">Tous les statuts</option>
                <option value="pending">En attente</option>
                <option value="accepted">Acceptée</option>
                <option value="expired">Expirée</option>
                <option value="revoked">Révoquée</option>
              </select>
            )}
            <button
              onClick={() => { loadUsers(); loadInvitations(); }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-colors"
            >
              <RefreshCw size={14} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
          </div>

          {/* Users Tab */}
          {activeTab === 'users' && (
            <div className="overflow-x-auto">
              {loading ? (
                <div className="p-8 flex items-center justify-center">
                  <RefreshCw size={20} className="animate-spin text-primary-400" />
                  <span className="ml-2 text-sm text-navy-400">Chargement...</span>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="p-12 text-center">
                  <Users size={36} className="mx-auto text-navy-200 mb-3" />
                  <p className="text-sm text-navy-400">Aucun utilisateur trouvé.</p>
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/50">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Utilisateur</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Code TKD</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Inscrit le</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredUsers.map((user) => (
                      <tr key={user.id} className="hover:bg-navy-50/40 transition-colors group">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                              {user.fullName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-600 text-navy-800 leading-tight">{user.fullName}</p>
                              <p className="text-xs text-navy-400">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border ${roleColors[user.role]}`}>
                            <Shield size={10} />
                            {ROLE_OPTIONS.find((r) => r.value === user.role)?.label || user.role}
                          </span>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <span className="font-mono text-xs text-navy-500">{user.tkdCode || '—'}</span>
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell text-xs text-navy-400">
                          {formatDate(user.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 border ${user.isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
                            {user.isActive ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                            {user.isActive ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="relative inline-block">
                            <button
                              onClick={() => setActionMenuId(actionMenuId === user.id ? null : user.id)}
                              className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                            >
                              <MoreVertical size={15} />
                            </button>
                            {actionMenuId === user.id && (
                              <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl border border-navy-200 shadow-lg z-20 animate-fade-in">
                                <button
                                  onClick={() => { setEditRoleUser(user); setActionMenuId(null); }}
                                  className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-navy-600 hover:bg-navy-50 transition-colors rounded-t-xl"
                                >
                                  <Edit2 size={13} />
                                  Modifier le rôle
                                </button>
                                <button
                                  onClick={() => handleToggleActive(user)}
                                  className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm transition-colors rounded-b-xl ${user.isActive ? 'text-red-600 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'}`}
                                >
                                  {user.isActive ? <UserX size={13} /> : <UserCheck size={13} />}
                                  {user.isActive ? 'Désactiver' : 'Activer'}
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Invitations Tab */}
          {activeTab === 'invitations' && (
            <div className="overflow-x-auto">
              {loading ? (
                <div className="p-8 flex items-center justify-center">
                  <RefreshCw size={20} className="animate-spin text-primary-400" />
                  <span className="ml-2 text-sm text-navy-400">Chargement...</span>
                </div>
              ) : filteredInvitations.length === 0 ? (
                <div className="p-12 text-center">
                  <Mail size={36} className="mx-auto text-navy-200 mb-3" />
                  <p className="text-sm text-navy-400">Aucune invitation trouvée.</p>
                  <button
                    onClick={() => setShowInviteModal(true)}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                  >
                    <UserPlus size={14} />
                    Envoyer une invitation
                  </button>
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/50">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Email invité</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Expire le</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Envoyée le</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredInvitations.map((inv) => {
                      const sc = statusConfig[inv.status];
                      return (
                        <tr key={inv.id} className="hover:bg-navy-50/40 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-navy-100 flex items-center justify-center shrink-0">
                                <Mail size={13} className="text-navy-500" />
                              </div>
                              <span className="font-500 text-navy-700">{inv.email}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border ${roleColors[inv.role]}`}>
                              <Shield size={10} />
                              {ROLE_OPTIONS.find((r) => r.value === inv.role)?.label || inv.role}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 border ${sc.color}`}>
                              {sc.icon}
                              {sc.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell text-xs text-navy-400">
                            {formatDate(inv.expiresAt)}
                          </td>
                          <td className="px-4 py-3 hidden lg:table-cell text-xs text-navy-400">
                            {formatDate(inv.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="relative inline-block">
                              <button
                                onClick={() => setActionMenuId(actionMenuId === inv.id ? null : inv.id)}
                                className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                              >
                                <MoreVertical size={15} />
                              </button>
                              {actionMenuId === inv.id && (
                                <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl border border-navy-200 shadow-lg z-20 animate-fade-in">
                                  {(inv.status === 'pending' || inv.status === 'expired') && (
                                    <button
                                      onClick={() => handleResendInvitation(inv)}
                                      className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-navy-600 hover:bg-navy-50 transition-colors rounded-t-xl"
                                    >
                                      <Send size={13} />
                                      Renvoyer
                                    </button>
                                  )}
                                  {inv.status === 'pending' && (
                                    <button
                                      onClick={() => handleRevokeInvitation(inv)}
                                      className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-amber-600 hover:bg-amber-50 transition-colors"
                                    >
                                      <XCircle size={13} />
                                      Révoquer
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleDeleteInvitation(inv)}
                                    className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors rounded-b-xl"
                                  >
                                    <Trash2 size={13} />
                                    Supprimer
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
              )}
            </div>
          )}
        </div>
      </main>

      {/* Modals */}
      {showInviteModal && (
        <InviteModal
          onClose={() => setShowInviteModal(false)}
          onSuccess={() => { loadInvitations(); }}
        />
      )}
      {editRoleUser && (
        <EditRoleModal
          user={editRoleUser}
          onClose={() => setEditRoleUser(null)}
          onSuccess={() => { loadUsers(); }}
        />
      )}

      {/* Click outside to close action menus */}
      {actionMenuId && (
        <div className="fixed inset-0 z-10" onClick={() => setActionMenuId(null)} />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
