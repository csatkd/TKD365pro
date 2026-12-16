'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Users, Shield, Activity, Search, RefreshCw, CheckCircle2, XCircle, Save, X, ChevronDown, ChevronUp, Loader2, UserCheck, UserX, Key, ShieldCheck, ShieldOff, History, ArrowUpDown, UserCog, Trash2, RotateCcw } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type FederationRole = 'federation' | 'ligue' | 'arbitre' | 'coach' | 'maitre' | 'club' | 'athlete';
type AccountStatus = 'actif' | 'inactif' | 'suspendu' | 'revoked';
type PageTab = 'comptes' | 'audit';

interface StaffAccount {
  id: string;
  full_name: string;
  email: string;
  role: FederationRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  ligue_id: string | null;
  club_id: string | null;
  tkd_code: string | null;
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
  metadata: Record<string, any> | null;
  created_at: string;
  performer?: { full_name: string; email: string } | null;
  target?: { full_name: string; email: string } | null;
}

interface RoleChangeForm {
  userId: string;
  currentRole: FederationRole;
  newRole: FederationRole;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_CONFIG: Record<FederationRole, { label: string; color: string; bg: string; border: string }> = {
  federation: { label: 'Fédération', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
  ligue:      { label: 'Ligue',       color: 'text-indigo-700', bg: 'bg-indigo-50', border: 'border-indigo-200' },
  arbitre:    { label: 'Arbitre',     color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  coach:      { label: 'Coach',       color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  maitre:     { label: 'Maître',      color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
  club:       { label: 'Club',        color: 'text-teal-700', bg: 'bg-teal-50', border: 'border-teal-200' },
  athlete:    { label: 'Athlète',     color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
};

const STAFF_ROLES: FederationRole[] = ['federation', 'ligue', 'arbitre', 'coach', 'maitre', 'club'];

const ACTION_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  invite_sent:          { label: 'Invitation envoyée',    color: 'text-blue-600',   icon: <Key size={12} /> },
  invite_resent:        { label: 'Invitation renvoyée',   color: 'text-blue-500',   icon: <RotateCcw size={12} /> },
  invite_revoked:       { label: 'Invitation révoquée',   color: 'text-red-600',    icon: <XCircle size={12} /> },
  account_activated:    { label: 'Compte activé',         color: 'text-emerald-600',icon: <CheckCircle2 size={12} /> },
  account_deactivated:  { label: 'Compte désactivé',      color: 'text-slate-600',  icon: <ShieldOff size={12} /> },
  role_changed:         { label: 'Rôle modifié',          color: 'text-violet-600', icon: <UserCog size={12} /> },
  account_deleted:      { label: 'Compte supprimé',       color: 'text-red-700',    icon: <Trash2 size={12} /> },
  account_created:      { label: 'Compte créé',           color: 'text-emerald-700',icon: <UserCheck size={12} /> },
  password_reset_sent:  { label: 'Réinitialisation MDP',  color: 'text-amber-600',  icon: <Key size={12} /> },
  access_revoked:       { label: 'Accès révoqué',         color: 'text-red-600',    icon: <UserX size={12} /> },
};

function fmtDate(iso: string): string {
  try { return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  catch { return iso; }
}

function fmtDateTime(iso: string): string {
  try { return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return iso; }
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationStaffAccountManagementPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'maitre']);
  const { user, profile } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<PageTab>('comptes');
  const [loading, setLoading] = useState(false);

  // Accounts state
  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [roleChangeForm, setRoleChangeForm] = useState<RoleChangeForm | null>(null);
  const [savingRole, setSavingRole] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Audit state
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');
  const [auditLoading, setAuditLoading] = useState(false);

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, role, is_active, created_at, updated_at, ligue_id, club_id, tkd_code')
        .in('role', STAFF_ROLES)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setAccounts((data as StaffAccount[]) || []);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors du chargement des comptes' });
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const fetchAuditTrail = useCallback(async () => {
    setAuditLoading(true);
    try {
      const { data, error } = await supabase
        .from('staff_account_audit')
        .select(`
          id, action, performed_by, target_user_id, target_email,
          old_role, new_role, notes, metadata, created_at
        `)
        .order('created_at', { ascending: false })
        .limit(200);

      if (error) throw error;

      // Enrich with performer/target names
      const entries = data || [];
      const userIds = [...new Set([
        ...entries.map((e: any) => e.performed_by).filter(Boolean),
        ...entries.map((e: any) => e.target_user_id).filter(Boolean),
      ])];

      let profileMap: Record<string, { full_name: string; email: string }> = {};
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from('user_profiles')
          .select('id, full_name, email')
          .in('id', userIds);
        (profiles || []).forEach((p: any) => { profileMap[p.id] = p; });
      }

      const enriched = entries.map((e: any) => ({
        ...e,
        performer: e.performed_by ? profileMap[e.performed_by] || null : null,
        target: e.target_user_id ? profileMap[e.target_user_id] || null : null,
      }));

      setAuditEntries(enriched);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors du chargement de l\'audit' });
    } finally {
      setAuditLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (!guardLoading && isAuthorized) {
      fetchAccounts();
    }
  }, [guardLoading, isAuthorized, fetchAccounts]);

  useEffect(() => {
    if (activeTab === 'audit' && auditEntries.length === 0) {
      fetchAuditTrail();
    }
  }, [activeTab]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  const logAuditAction = async (action: string, targetUserId: string | null, targetEmail: string | null, oldRole: string | null, newRole: string | null, notes: string | null) => {
    await supabase.from('staff_account_audit').insert({
      action,
      performed_by: user?.id || null,
      target_user_id: targetUserId,
      target_email: targetEmail,
      old_role: oldRole,
      new_role: newRole,
      notes,
      metadata: { performed_by_name: profile?.fullName || 'Admin', timestamp: new Date().toISOString() },
    });
  };

  const handleToggleActive = async (account: StaffAccount) => {
    setTogglingId(account.id);
    try {
      const newActive = !account.is_active;
      const { error } = await supabase
        .from('user_profiles')
        .update({ is_active: newActive, updated_at: new Date().toISOString() })
        .eq('id', account.id);

      if (error) throw error;

      await logAuditAction(
        newActive ? 'account_activated' : 'account_deactivated',
        account.id, account.email, null, null,
        `Compte ${newActive ? 'activé' : 'désactivé'} par admin`
      );

      setAccounts(prev => prev.map(a => a.id === account.id ? { ...a, is_active: newActive } : a));
      addToast({ type: 'success', message: `Compte ${newActive ? 'activé' : 'désactivé'} avec succès` });
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors de la mise à jour' });
    } finally {
      setTogglingId(null);
    }
  };

  const handleRevokeAccess = async (account: StaffAccount) => {
    if (!confirm(`Révoquer l'accès de ${account.full_name} ? Cette action désactivera le compte.`)) return;
    setRevokingId(account.id);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('id', account.id);

      if (error) throw error;

      await logAuditAction('access_revoked', account.id, account.email, account.role, null, 'Accès révoqué par admin fédéral');

      setAccounts(prev => prev.map(a => a.id === account.id ? { ...a, is_active: false } : a));
      addToast({ type: 'success', message: `Accès de ${account.full_name} révoqué` });
      setExpandedId(null);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors de la révocation' });
    } finally {
      setRevokingId(null);
    }
  };

  const handleSaveRoleChange = async () => {
    if (!roleChangeForm) return;
    setSavingRole(true);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ role: roleChangeForm.newRole, updated_at: new Date().toISOString() })
        .eq('id', roleChangeForm.userId);

      if (error) throw error;

      await logAuditAction(
        'role_changed',
        roleChangeForm.userId,
        accounts.find(a => a.id === roleChangeForm.userId)?.email || null,
        roleChangeForm.currentRole,
        roleChangeForm.newRole,
        roleChangeForm.notes || 'Rôle modifié par admin fédéral'
      );

      setAccounts(prev => prev.map(a => a.id === roleChangeForm.userId ? { ...a, role: roleChangeForm.newRole } : a));
      addToast({ type: 'success', message: 'Rôle mis à jour avec succès' });
      setRoleChangeForm(null);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors de la mise à jour du rôle' });
    } finally {
      setSavingRole(false);
    }
  };

  // ─── Filtered Data ──────────────────────────────────────────────────────────

  const filteredAccounts = accounts.filter(a => {
    const matchSearch = !search || a.full_name.toLowerCase().includes(search.toLowerCase()) || a.email.toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all' || a.role === roleFilter;
    const matchStatus = statusFilter === 'all' || (statusFilter === 'actif' ? a.is_active : !a.is_active);
    return matchSearch && matchRole && matchStatus;
  });

  const filteredAudit = auditEntries.filter(e => {
    const matchSearch = !auditSearch ||
      (e.target_email || '').toLowerCase().includes(auditSearch.toLowerCase()) ||
      (e.target?.full_name || '').toLowerCase().includes(auditSearch.toLowerCase()) ||
      (e.performer?.full_name || '').toLowerCase().includes(auditSearch.toLowerCase()) ||
      (e.notes || '').toLowerCase().includes(auditSearch.toLowerCase());
    const matchAction = auditActionFilter === 'all' || e.action === auditActionFilter;
    return matchSearch && matchAction;
  });

  // ─── KPIs ───────────────────────────────────────────────────────────────────

  const kpis = {
    total: accounts.length,
    actifs: accounts.filter(a => a.is_active).length,
    inactifs: accounts.filter(a => !a.is_active).length,
    federation: accounts.filter(a => a.role === 'federation').length,
    ligue: accounts.filter(a => a.role === 'ligue').length,
    arbitre: accounts.filter(a => a.role === 'arbitre').length,
    coach: accounts.filter(a => a.role === 'coach').length,
    maitre: accounts.filter(a => a.role === 'maitre').length,
  };

  // ─── Guard ──────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <Loader2 className="animate-spin text-red-600" size={32} />
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center h-64 gap-3">
          <ShieldOff size={40} className="text-slate-400" />
          <p className="text-slate-600 font-medium">Accès réservé aux admins fédéraux</p>
        </div>
      </div>
    );
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <UserCog size={24} className="text-red-600" />
              Gestion des Comptes Staff
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Assignation des rôles, révocation d'accès et journal d'audit complet
            </p>
          </div>
          <button
            onClick={() => { fetchAccounts(); if (activeTab === 'audit') fetchAuditTrail(); }}
            className="flex items-center gap-2 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {[
            { label: 'Total', value: kpis.total, color: 'text-slate-700', bg: 'bg-white' },
            { label: 'Actifs', value: kpis.actifs, color: 'text-emerald-700', bg: 'bg-emerald-50' },
            { label: 'Inactifs', value: kpis.inactifs, color: 'text-slate-500', bg: 'bg-slate-100' },
            { label: 'Fédération', value: kpis.federation, color: 'text-red-700', bg: 'bg-red-50' },
            { label: 'Ligue', value: kpis.ligue, color: 'text-indigo-700', bg: 'bg-indigo-50' },
            { label: 'Arbitre', value: kpis.arbitre, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Coach', value: kpis.coach, color: 'text-purple-700', bg: 'bg-purple-50' },
            { label: 'Maître', value: kpis.maitre, color: 'text-orange-700', bg: 'bg-orange-50' },
          ].map(k => (
            <div key={k.label} className={`${k.bg} border border-slate-200 rounded-xl p-3 text-center`}>
              <div className={`text-xl font-bold ${k.color}`}>{k.value}</div>
              <div className="text-xs text-slate-500 mt-0.5">{k.label}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 w-fit">
          {([
            { key: 'comptes', label: 'Comptes Staff', icon: <Users size={14} /> },
            { key: 'audit', label: 'Journal d\'Audit', icon: <History size={14} /> },
          ] as { key: PageTab; label: string; icon: React.ReactNode }[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.key
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── TAB: COMPTES ── */}
        {activeTab === 'comptes' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom ou email…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
                />
              </div>
              <select
                value={roleFilter}
                onChange={e => setRoleFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
              >
                <option value="all">Tous les rôles</option>
                {STAFF_ROLES.map(r => (
                  <option key={r} value={r}>{ROLE_CONFIG[r].label}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
              >
                <option value="all">Tous les statuts</option>
                <option value="actif">Actifs</option>
                <option value="inactif">Inactifs</option>
              </select>
            </div>

            {/* Accounts List */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="animate-spin text-red-600" size={28} />
              </div>
            ) : filteredAccounts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                <Users size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 text-sm">Aucun compte trouvé</p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredAccounts.map(account => {
                  const rc = ROLE_CONFIG[account.role] || ROLE_CONFIG.club;
                  const isExpanded = expandedId === account.id;
                  const isEditingRole = roleChangeForm?.userId === account.id;

                  return (
                    <div key={account.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      {/* Row */}
                      <div className="flex items-center gap-3 px-4 py-3">
                        {/* Avatar */}
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold ${rc.bg} ${rc.color} border ${rc.border} flex-shrink-0`}>
                          {account.full_name.charAt(0).toUpperCase()}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-slate-900 text-sm truncate">{account.full_name}</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${rc.bg} ${rc.color} ${rc.border}`}>
                              <Shield size={10} />
                              {rc.label}
                            </span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${
                              account.is_active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :'bg-slate-100 text-slate-500 border-slate-200'
                            }`}>
                              {account.is_active ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
                              {account.is_active ? 'Actif' : 'Inactif'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 truncate">{account.email}</p>
                        </div>

                        {/* Date */}
                        <div className="hidden sm:block text-xs text-slate-400 flex-shrink-0">
                          {fmtDate(account.created_at)}
                        </div>

                        {/* Expand */}
                        <button
                          onClick={() => setExpandedId(isExpanded ? null : account.id)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors"
                        >
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </button>
                      </div>

                      {/* Expanded Panel */}
                      {isExpanded && (
                        <div className="border-t border-slate-100 bg-slate-50 px-4 py-4 space-y-4">
                          {/* Details */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div>
                              <span className="text-slate-400 block mb-0.5">Code TKD</span>
                              <span className="font-medium text-slate-700">{account.tkd_code || '—'}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block mb-0.5">Rôle actuel</span>
                              <span className={`font-medium ${rc.color}`}>{rc.label}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block mb-0.5">Créé le</span>
                              <span className="font-medium text-slate-700">{fmtDate(account.created_at)}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block mb-0.5">Mis à jour</span>
                              <span className="font-medium text-slate-700">{fmtDate(account.updated_at)}</span>
                            </div>
                          </div>

                          {/* Role Change Form */}
                          {isEditingRole ? (
                            <div className="bg-white border border-violet-200 rounded-lg p-4 space-y-3">
                              <h4 className="text-sm font-semibold text-violet-700 flex items-center gap-1.5">
                                <UserCog size={14} />
                                Modifier le rôle
                              </h4>
                              <div className="flex flex-col sm:flex-row gap-3">
                                <div className="flex-1">
                                  <label className="text-xs text-slate-500 mb-1 block">Nouveau rôle</label>
                                  <select
                                    value={roleChangeForm.newRole}
                                    onChange={e => setRoleChangeForm(prev => prev ? { ...prev, newRole: e.target.value as FederationRole } : null)}
                                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20 bg-white"
                                  >
                                    {STAFF_ROLES.map(r => (
                                      <option key={r} value={r}>{ROLE_CONFIG[r].label}</option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex-1">
                                  <label className="text-xs text-slate-500 mb-1 block">Notes (optionnel)</label>
                                  <input
                                    type="text"
                                    placeholder="Raison du changement…"
                                    value={roleChangeForm.notes}
                                    onChange={e => setRoleChangeForm(prev => prev ? { ...prev, notes: e.target.value } : null)}
                                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                                  />
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={handleSaveRoleChange}
                                  disabled={savingRole || roleChangeForm.newRole === roleChangeForm.currentRole}
                                  className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 text-white text-xs rounded-lg hover:bg-violet-700 disabled:opacity-50 transition-colors"
                                >
                                  {savingRole ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                                  Enregistrer
                                </button>
                                <button
                                  onClick={() => setRoleChangeForm(null)}
                                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-600 text-xs rounded-lg hover:bg-slate-50 transition-colors"
                                >
                                  <X size={12} />
                                  Annuler
                                </button>
                              </div>
                            </div>
                          ) : null}

                          {/* Action Buttons */}
                          {!isEditingRole && (
                            <div className="flex flex-wrap gap-2">
                              <button
                                onClick={() => setRoleChangeForm({
                                  userId: account.id,
                                  currentRole: account.role,
                                  newRole: account.role,
                                  notes: '',
                                })}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-50 border border-violet-200 text-violet-700 text-xs rounded-lg hover:bg-violet-100 transition-colors"
                              >
                                <UserCog size={12} />
                                Changer le rôle
                              </button>

                              <button
                                onClick={() => handleToggleActive(account)}
                                disabled={togglingId === account.id}
                                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border transition-colors ${
                                  account.is_active
                                    ? 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100' :'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                }`}
                              >
                                {togglingId === account.id
                                  ? <Loader2 size={12} className="animate-spin" />
                                  : account.is_active ? <ShieldOff size={12} /> : <ShieldCheck size={12} />
                                }
                                {account.is_active ? 'Désactiver' : 'Activer'}
                              </button>

                              {account.is_active && (
                                <button
                                  onClick={() => handleRevokeAccess(account)}
                                  disabled={revokingId === account.id}
                                  className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg hover:bg-red-100 transition-colors"
                                >
                                  {revokingId === account.id
                                    ? <Loader2 size={12} className="animate-spin" />
                                    : <UserX size={12} />
                                  }
                                  Révoquer l'accès
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── TAB: AUDIT ── */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            {/* Audit Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher dans l'audit…"
                  value={auditSearch}
                  onChange={e => setAuditSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
                />
              </div>
              <select
                value={auditActionFilter}
                onChange={e => setAuditActionFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
              >
                <option value="all">Toutes les actions</option>
                {Object.entries(ACTION_CONFIG).map(([key, cfg]) => (
                  <option key={key} value={key}>{cfg.label}</option>
                ))}
              </select>
              <button
                onClick={fetchAuditTrail}
                className="flex items-center gap-2 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <RefreshCw size={14} />
                Actualiser
              </button>
            </div>

            {/* Audit Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Total entrées', value: auditEntries.length, color: 'text-slate-700' },
                { label: 'Rôles modifiés', value: auditEntries.filter(e => e.action === 'role_changed').length, color: 'text-violet-700' },
                { label: 'Accès révoqués', value: auditEntries.filter(e => e.action === 'access_revoked' || e.action === 'invite_revoked').length, color: 'text-red-700' },
                { label: 'Comptes activés', value: auditEntries.filter(e => e.action === 'account_activated').length, color: 'text-emerald-700' },
              ].map(k => (
                <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-3 text-center">
                  <div className={`text-xl font-bold ${k.color}`}>{k.value}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{k.label}</div>
                </div>
              ))}
            </div>

            {/* Audit Table */}
            {auditLoading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="animate-spin text-red-600" size={28} />
              </div>
            ) : filteredAudit.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                <History size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 text-sm">Aucune entrée d'audit trouvée</p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Date</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Action</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Cible</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rôle</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Effectué par</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAudit.map(entry => {
                        const ac = ACTION_CONFIG[entry.action] || { label: entry.action, color: 'text-slate-600', icon: <Activity size={12} /> };
                        return (
                          <tr key={entry.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                              {fmtDateTime(entry.created_at)}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${ac.color}`}>
                                {ac.icon}
                                {ac.label}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="text-xs">
                                <div className="font-medium text-slate-700">
                                  {entry.target?.full_name || entry.target_email || '—'}
                                </div>
                                {entry.target?.full_name && entry.target_email && (
                                  <div className="text-slate-400">{entry.target_email}</div>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              {(entry.old_role || entry.new_role) ? (
                                <div className="flex items-center gap-1.5 text-xs">
                                  {entry.old_role && (
                                    <span className={`px-1.5 py-0.5 rounded border ${ROLE_CONFIG[entry.old_role as FederationRole]?.bg || 'bg-slate-50'} ${ROLE_CONFIG[entry.old_role as FederationRole]?.color || 'text-slate-600'} ${ROLE_CONFIG[entry.old_role as FederationRole]?.border || 'border-slate-200'}`}>
                                      {ROLE_CONFIG[entry.old_role as FederationRole]?.label || entry.old_role}
                                    </span>
                                  )}
                                  {entry.old_role && entry.new_role && (
                                    <ArrowUpDown size={10} className="text-slate-400" />
                                  )}
                                  {entry.new_role && (
                                    <span className={`px-1.5 py-0.5 rounded border ${ROLE_CONFIG[entry.new_role as FederationRole]?.bg || 'bg-slate-50'} ${ROLE_CONFIG[entry.new_role as FederationRole]?.color || 'text-slate-600'} ${ROLE_CONFIG[entry.new_role as FederationRole]?.border || 'border-slate-200'}`}>
                                      {ROLE_CONFIG[entry.new_role as FederationRole]?.label || entry.new_role}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400 text-xs">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              {entry.performer?.full_name || 'Système'}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-500 max-w-xs truncate">
                              {entry.notes || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 text-xs text-slate-500">
                  {filteredAudit.length} entrée{filteredAudit.length !== 1 ? 's' : ''} affichée{filteredAudit.length !== 1 ? 's' : ''}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
