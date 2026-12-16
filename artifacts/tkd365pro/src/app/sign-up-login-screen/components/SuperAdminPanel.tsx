'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Shield, Crown, UserCheck, UserX, RefreshCw, AlertCircle, CheckCircle2, Clock, Search, Loader2, History, Lock, Unlock } from 'lucide-react';
import { logAuditEvent } from '@/lib/auditLogger';

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  tkd_code: string | null;
  role: string;
  is_super_admin: boolean;
  is_active: boolean;
  super_admin_verified_at: string | null;
  super_admin_granted_by: string | null;
  created_at: string;
}

interface AccessGrant {
  id: string;
  granted_to_name: string;
  granted_to_email: string;
  granted_to_code: string | null;
  action: 'grant' | 'revoke' | 'verify' | 'deny';
  granted_by_name: string;
  granted_by_email: string;
  reason: string | null;
  created_at: string;
}

const ACTION_STYLES: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  grant:  { label: 'Accès accordé',  color: 'bg-green-50 text-green-700 border-green-200',  icon: <Unlock size={11} /> },
  revoke: { label: 'Accès révoqué',  color: 'bg-red-50 text-red-700 border-red-200',        icon: <Lock size={11} /> },
  verify: { label: 'Vérifié',        color: 'bg-blue-50 text-blue-700 border-blue-200',     icon: <CheckCircle2 size={11} /> },
  deny:   { label: 'Accès refusé',   color: 'bg-amber-50 text-amber-700 border-amber-200',  icon: <UserX size={11} /> },
};

function formatDate(d: string) {
  return new Date(d).toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ─── Component ────────────────────────────────────────────────────────────────

interface SuperAdminPanelProps {
  currentUser: { id: string; name: string; email: string; role: string };
  onClose: () => void;
}

export default function SuperAdminPanel({ currentUser, onClose }: SuperAdminPanelProps) {
  const supabase = createClient();

  // Users tab
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Audit tab
  const [grants, setGrants] = useState<AccessGrant[]>([]);
  const [grantsLoading, setGrantsLoading] = useState(true);
  const [filterAction, setFilterAction] = useState<string>('all');

  // Tab state
  const [activeTab, setActiveTab] = useState<'users' | 'audit'>('users');

  // Reason modal
  const [reasonModal, setReasonModal] = useState<{ userId: string; action: 'grant' | 'revoke' | 'deny' } | null>(null);
  const [reason, setReason] = useState('');

  // ── Fetch users ──────────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError('');
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, tkd_code, role, is_super_admin, is_active, super_admin_verified_at, super_admin_granted_by, created_at')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      setUsers(data || []);
    } catch (err: any) {
      setUsersError(err?.message || 'Erreur lors du chargement des utilisateurs');
    } finally {
      setUsersLoading(false);
    }
  }, []);

  // ── Fetch audit grants ────────────────────────────────────────────────────────
  const fetchGrants = useCallback(async () => {
    setGrantsLoading(true);
    try {
      const { data, error } = await supabase
        .from('super_admin_access_grants')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (!error) setGrants(data || []);
    } catch {
      // silently fail
    } finally {
      setGrantsLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); fetchGrants(); }, [fetchUsers, fetchGrants]);

  // ── Grant / Revoke / Verify / Deny ───────────────────────────────────────────
  const performAction = async (userId: string, action: 'grant' | 'revoke' | 'verify' | 'deny', reasonText?: string) => {
    setActionLoading(userId + action);
    setActionSuccess(null);
    try {
      const targetUser = users.find((u) => u.id === userId);
      if (!targetUser) throw new Error('Utilisateur introuvable');

      // Update user_profiles
      if (action === 'grant') {
        const { error } = await supabase
          .from('user_profiles')
          .update({
            is_super_admin: true,
            super_admin_verified_at: new Date().toISOString(),
            super_admin_granted_by: currentUser.id,
          })
          .eq('id', userId);
        if (error) throw error;
      } else if (action === 'revoke') {
        const { error } = await supabase
          .from('user_profiles')
          .update({
            is_super_admin: false,
            super_admin_verified_at: null,
            super_admin_granted_by: null,
          })
          .eq('id', userId);
        if (error) throw error;
      } else if (action === 'verify') {
        const { error } = await supabase
          .from('user_profiles')
          .update({ super_admin_verified_at: new Date().toISOString() })
          .eq('id', userId);
        if (error) throw error;
      }
      // 'deny' does not change user_profiles — just logs the denial

      // Insert into super_admin_access_grants
      await supabase.from('super_admin_access_grants').insert({
        granted_to_id: userId,
        granted_to_name: targetUser.full_name,
        granted_to_email: targetUser.email,
        granted_to_code: targetUser.tkd_code || '',
        action,
        granted_by_id: currentUser.id,
        granted_by_name: currentUser.name,
        granted_by_email: currentUser.email,
        reason: reasonText || '',
        metadata: { role: targetUser.role },
      });

      // Log to admin_audit_events
      await logAuditEvent({
        action_type: action === 'grant' ? 'role_assigned' : action === 'revoke' ? 'role_assigned' : 'permission_changed',
        severity: action === 'grant' ? 'critical' : action === 'revoke' ? 'critical' : 'warning',
        actor_name: currentUser.name,
        actor_email: currentUser.email,
        actor_role: currentUser.role,
        target: `${targetUser.full_name} (${targetUser.email})`,
        description: action === 'grant'
          ? `Rôle super-admin accordé à ${targetUser.full_name}`
          : action === 'revoke'
          ? `Rôle super-admin révoqué pour ${targetUser.full_name}`
          : action === 'verify'
          ? `Super-admin vérifié: ${targetUser.full_name}`
          : `Accès super-admin refusé à ${targetUser.full_name}`,
        metadata: { reason: reasonText || '', user_id: userId, action },
      });

      setActionSuccess(userId + action);
      await fetchUsers();
      await fetchGrants();
    } catch (err: any) {
      setUsersError(err?.message || 'Erreur lors de l\'action');
    } finally {
      setActionLoading(null);
      setReasonModal(null);
      setReason('');
    }
  };

  const openReasonModal = (userId: string, action: 'grant' | 'revoke' | 'deny') => {
    setReasonModal({ userId, action });
    setReason('');
  };

  const confirmAction = () => {
    if (!reasonModal) return;
    performAction(reasonModal.userId, reasonModal.action, reason);
  };

  // ── Filtered users ────────────────────────────────────────────────────────────
  const filteredUsers = users.filter((u) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.tkd_code || '').toLowerCase().includes(q)
    );
  });

  const filteredGrants = grants.filter((g) => filterAction === 'all' || g.action === filterAction);

  const superAdminCount = users.filter((u) => u.is_super_admin).length;
  const verifiedCount = users.filter((u) => u.is_super_admin && u.super_admin_verified_at).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 bg-gradient-to-r from-navy-900 to-navy-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 flex items-center justify-center">
              <Crown size={18} className="text-amber-300" />
            </div>
            <div>
              <h2 className="text-sm font-700 text-white">Gestion Super-Admin</h2>
              <p className="text-xs text-navy-300">Attribution des rôles et journal d&apos;audit</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
            aria-label="Fermer"
          >
            ×
          </button>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-3 divide-x divide-navy-100 border-b border-navy-100 bg-navy-50">
          <div className="px-4 py-3 text-center">
            <p className="text-lg font-800 text-navy-900">{users.length}</p>
            <p className="text-xs text-navy-500">Utilisateurs</p>
          </div>
          <div className="px-4 py-3 text-center">
            <p className="text-lg font-800 text-amber-600">{superAdminCount}</p>
            <p className="text-xs text-navy-500">Super-admins</p>
          </div>
          <div className="px-4 py-3 text-center">
            <p className="text-lg font-800 text-green-600">{verifiedCount}</p>
            <p className="text-xs text-navy-500">Vérifiés</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-navy-100">
          <button
            onClick={() => setActiveTab('users')}
            className={`flex-1 py-2.5 text-xs font-700 transition-colors ${activeTab === 'users' ? 'text-primary-700 border-b-2 border-primary-500 bg-primary-50/50' : 'text-navy-600 hover:text-navy-800'}`}
          >
            <span className="flex items-center justify-center gap-1.5"><UserCheck size={13} />Utilisateurs & Rôles</span>
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            className={`flex-1 py-2.5 text-xs font-700 transition-colors ${activeTab === 'audit' ? 'text-primary-700 border-b-2 border-primary-500 bg-primary-50/50' : 'text-navy-600 hover:text-navy-800'}`}
          >
            <span className="flex items-center justify-center gap-1.5"><History size={13} />Journal d&apos;audit</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">

          {/* ── USERS TAB ── */}
          {activeTab === 'users' && (
            <div className="p-4 space-y-3">
              {/* Search */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom, e-mail ou code TKD…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-xs text-navy-800 bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none"
                />
              </div>

              {usersError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2">
                  <AlertCircle size={14} className="text-red-500 shrink-0" />
                  <p className="text-xs text-red-700">{usersError}</p>
                </div>
              )}

              {usersLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 size={20} className="animate-spin text-primary-500" />
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="text-center py-10 text-navy-500 text-xs">Aucun utilisateur trouvé</div>
              ) : (
                <div className="space-y-2">
                  {filteredUsers.map((user) => {
                    const isGranting = actionLoading === user.id + 'grant';
                    const isRevoking = actionLoading === user.id + 'revoke';
                    const isVerifying = actionLoading === user.id + 'verify';
                    const isDenying = actionLoading === user.id + 'deny';
                    const isSelf = user.id === currentUser.id;

                    return (
                      <div
                        key={user.id}
                        className={`rounded-xl border p-3.5 transition-all ${user.is_super_admin ? 'border-amber-200 bg-amber-50/40' : 'border-navy-100 bg-white'}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            {/* Avatar */}
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-700 ${user.is_super_admin ? 'bg-amber-100 text-amber-700' : 'bg-navy-100 text-navy-600'}`}>
                              {user.full_name?.charAt(0)?.toUpperCase() || '?'}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-xs font-700 text-navy-900 truncate">{user.full_name}</p>
                                {user.is_super_admin && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700 text-[10px] font-700 border border-amber-200">
                                    <Crown size={9} />Super-Admin
                                  </span>
                                )}
                                {isSelf && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-primary-100 text-primary-700 text-[10px] font-600">Vous</span>
                                )}
                              </div>
                              <p className="text-[11px] text-navy-500 truncate">{user.email}</p>
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                {user.tkd_code && (
                                  <span className="text-[10px] font-mono text-navy-600 bg-navy-50 px-1.5 py-0.5 rounded">{user.tkd_code}</span>
                                )}
                                <span className="text-[10px] text-navy-500 capitalize">{user.role}</span>
                                {user.is_super_admin && user.super_admin_verified_at && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] text-green-600">
                                    <CheckCircle2 size={9} />Vérifié {formatDate(user.super_admin_verified_at)}
                                  </span>
                                )}
                                {user.is_super_admin && !user.super_admin_verified_at && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-600">
                                    <Clock size={9} />Non vérifié
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Actions */}
                          {!isSelf && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {!user.is_super_admin ? (
                                <>
                                  <button
                                    onClick={() => openReasonModal(user.id, 'grant')}
                                    disabled={!!actionLoading}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-50 border border-green-200 text-green-700 text-[11px] font-600 hover:bg-green-100 disabled:opacity-50 transition-colors"
                                    title="Accorder le rôle super-admin"
                                  >
                                    {isGranting ? <Loader2 size={10} className="animate-spin" /> : <Unlock size={10} />}
                                    Accorder
                                  </button>
                                  <button
                                    onClick={() => openReasonModal(user.id, 'deny')}
                                    disabled={!!actionLoading}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-600 hover:bg-amber-100 disabled:opacity-50 transition-colors"
                                    title="Refuser l'accès super-admin"
                                  >
                                    {isDenying ? <Loader2 size={10} className="animate-spin" /> : <UserX size={10} />}
                                    Refuser
                                  </button>
                                </>
                              ) : (
                                <>
                                  {!user.super_admin_verified_at && (
                                    <button
                                      onClick={() => performAction(user.id, 'verify')}
                                      disabled={!!actionLoading}
                                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-600 hover:bg-blue-100 disabled:opacity-50 transition-colors"
                                      title="Vérifier le super-admin"
                                    >
                                      {isVerifying ? <Loader2 size={10} className="animate-spin" /> : <CheckCircle2 size={10} />}
                                      Vérifier
                                    </button>
                                  )}
                                  <button
                                    onClick={() => openReasonModal(user.id, 'revoke')}
                                    disabled={!!actionLoading}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-600 hover:bg-red-100 disabled:opacity-50 transition-colors"
                                    title="Révoquer le rôle super-admin"
                                  >
                                    {isRevoking ? <Loader2 size={10} className="animate-spin" /> : <Lock size={10} />}
                                    Révoquer
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── AUDIT TAB ── */}
          {activeTab === 'audit' && (
            <div className="p-4 space-y-3">
              {/* Filter */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-navy-600 font-600">Filtrer:</span>
                {['all', 'grant', 'revoke', 'verify', 'deny'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilterAction(f)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-600 border transition-colors ${filterAction === f ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-navy-600 border-navy-200 hover:border-navy-300'}`}
                  >
                    {f === 'all' ? 'Tous' : ACTION_STYLES[f]?.label || f}
                  </button>
                ))}
                <button
                  onClick={fetchGrants}
                  className="ml-auto p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:text-navy-700 hover:bg-navy-50 transition-colors"
                  title="Actualiser"
                >
                  <RefreshCw size={12} />
                </button>
              </div>

              {grantsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 size={20} className="animate-spin text-primary-500" />
                </div>
              ) : filteredGrants.length === 0 ? (
                <div className="text-center py-10">
                  <History size={28} className="mx-auto text-navy-300 mb-2" />
                  <p className="text-xs text-navy-500">Aucun enregistrement d&apos;audit trouvé</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredGrants.map((grant) => {
                    const style = ACTION_STYLES[grant.action] || ACTION_STYLES['deny'];
                    return (
                      <div key={grant.id} className="rounded-xl border border-navy-100 bg-white p-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className={`mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-700 shrink-0 ${style.color}`}>
                              {style.icon}
                              {style.label}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-700 text-navy-900 truncate">
                                {grant.granted_to_name}
                                {grant.granted_to_code && (
                                  <span className="ml-1.5 font-mono text-[10px] text-navy-500 bg-navy-50 px-1 py-0.5 rounded">{grant.granted_to_code}</span>
                                )}
                              </p>
                              <p className="text-[11px] text-navy-500 truncate">{grant.granted_to_email}</p>
                              {grant.reason && (
                                <p className="text-[11px] text-navy-600 mt-0.5 italic">&quot;{grant.reason}&quot;</p>
                              )}
                              <p className="text-[10px] text-navy-400 mt-1">
                                Par <span className="font-600 text-navy-600">{grant.granted_by_name}</span> · {formatDate(grant.created_at)}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-navy-100 bg-navy-50 flex items-center justify-between">
          <p className="text-[11px] text-navy-500">
            <Shield size={10} className="inline mr-1" />
            Toutes les actions sont enregistrées dans le journal d&apos;audit
          </p>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-navy-900 text-white text-xs font-600 hover:bg-navy-800 transition-colors"
          >
            Fermer
          </button>
        </div>
      </div>

      {/* Reason Modal */}
      {reasonModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-sm font-700 text-navy-900 mb-1">
              {reasonModal.action === 'grant' ? 'Accorder le rôle super-admin' :
               reasonModal.action === 'revoke'? 'Révoquer le rôle super-admin' : 'Refuser l\'accès super-admin'}
            </h3>
            <p className="text-xs text-navy-600 mb-4">
              {reasonModal.action === 'grant' ?'Cette action donnera un accès complet à la plateforme. Veuillez indiquer la raison.'
                : reasonModal.action === 'revoke' ?'Cette action retirera tous les privilèges super-admin. Veuillez indiquer la raison.' :'Veuillez indiquer la raison du refus.'}
            </p>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Raison (optionnel)…"
              rows={3}
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-xs text-navy-800 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none resize-none mb-4"
            />
            <div className="flex gap-2">
              <button
                onClick={() => { setReasonModal(null); setReason(''); }}
                className="flex-1 py-2 rounded-xl border border-navy-200 text-xs font-600 text-navy-700 hover:bg-navy-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={confirmAction}
                className={`flex-1 py-2 rounded-xl text-xs font-700 text-white transition-colors ${
                  reasonModal.action === 'grant' ? 'bg-green-600 hover:bg-green-700' :
                  reasonModal.action === 'revoke'? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
