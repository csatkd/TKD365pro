'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { Crown, UserCheck, UserX, RefreshCw, AlertCircle, CheckCircle2, Clock, Search, Loader2, History, Lock, Unlock, Filter } from 'lucide-react';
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

const ACTION_STYLES: Record<string, { label: string; color: string }> = {
  grant:  { label: 'Accès accordé',  color: 'bg-green-50 text-green-700 border-green-200' },
  revoke: { label: 'Accès révoqué',  color: 'bg-red-50 text-red-700 border-red-200' },
  verify: { label: 'Vérifié',        color: 'bg-blue-50 text-blue-700 border-blue-200' },
  deny:   { label: 'Accès refusé',   color: 'bg-amber-50 text-amber-700 border-amber-200' },
};

function formatDate(d: string) {
  return new Date(d).toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminAuthManagementPage() {
  const { user } = useAuth();
  const { isAuthorized: isAllowed, isLoading: isChecking } = useSuperAdminGuard();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<'users' | 'audit'>('users');

  // Users
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Audit
  const [grants, setGrants] = useState<AccessGrant[]>([]);
  const [grantsLoading, setGrantsLoading] = useState(true);
  const [filterAction, setFilterAction] = useState<string>('all');

  // Reason modal
  const [reasonModal, setReasonModal] = useState<{ userId: string; action: 'grant' | 'revoke' | 'deny' } | null>(null);
  const [reason, setReason] = useState('');

  // Current user profile
  const [currentProfile, setCurrentProfile] = useState<{ id: string; name: string; email: string; role: string } | null>(null);

  // ── Fetch current user profile ────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    supabase
      .from('user_profiles')
      .select('id, full_name, email, role')
      .eq('id', user.id)
      .single()
       .then(({ data }: { data: { id: string; full_name: string | null; email: string; role: string } | null }) => {
        if (data) {
           setCurrentProfile({ id: data.id, name: data.full_name ?? '', email: data.email, role: data.role });
        }
      });
  }, [user]);

  // ── Fetch users ──────────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError('');
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, tkd_code, role, is_super_admin, is_active, super_admin_verified_at, super_admin_granted_by, created_at')
        .order('is_super_admin', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;
      setUsers(data || []);
    } catch (err: any) {
      setUsersError(err?.message || 'Erreur lors du chargement');
    } finally {
      setUsersLoading(false);
    }
  }, []);

  // ── Fetch grants ──────────────────────────────────────────────────────────────
  const fetchGrants = useCallback(async () => {
    setGrantsLoading(true);
    try {
      const { data } = await supabase
        .from('super_admin_access_grants')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      setGrants(data || []);
    } catch {
      // silently fail
    } finally {
      setGrantsLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); fetchGrants(); }, [fetchUsers, fetchGrants]);

  // ── Actions ───────────────────────────────────────────────────────────────────
  const performAction = async (userId: string, action: 'grant' | 'revoke' | 'verify' | 'deny', reasonText?: string) => {
    if (!currentProfile) return;
    setActionLoading(userId + action);
    try {
      const targetUser = users.find((u) => u.id === userId);
      if (!targetUser) throw new Error('Utilisateur introuvable');

      if (action === 'grant') {
        await supabase.from('user_profiles').update({
          is_super_admin: true,
          super_admin_verified_at: new Date().toISOString(),
          super_admin_granted_by: currentProfile.id,
        }).eq('id', userId);
      } else if (action === 'revoke') {
        await supabase.from('user_profiles').update({
          is_super_admin: false,
          super_admin_verified_at: null,
          super_admin_granted_by: null,
        }).eq('id', userId);
      } else if (action === 'verify') {
        await supabase.from('user_profiles').update({
          super_admin_verified_at: new Date().toISOString(),
        }).eq('id', userId);
      }

      await supabase.from('super_admin_access_grants').insert({
        granted_to_id: userId,
        granted_to_name: targetUser.full_name,
        granted_to_email: targetUser.email,
        granted_to_code: targetUser.tkd_code || '',
        action,
        granted_by_id: currentProfile.id,
        granted_by_name: currentProfile.name,
        granted_by_email: currentProfile.email,
        reason: reasonText || '',
        metadata: { role: targetUser.role },
      });

      await logAuditEvent({
        action_type: action === 'grant' || action === 'revoke' ? 'role_assigned' : 'permission_changed',
        severity: action === 'grant' || action === 'revoke' ? 'critical' : 'warning',
        actor_name: currentProfile.name,
        actor_email: currentProfile.email,
        actor_role: currentProfile.role,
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

  // ── Filtered data ─────────────────────────────────────────────────────────────
  const filteredUsers = users.filter((u) => {
    const matchSearch = !searchQuery ||
      u.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.tkd_code || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchRole = filterRole === 'all' ||
      (filterRole === 'super_admin' ? u.is_super_admin : u.role === filterRole);
    return matchSearch && matchRole;
  });

  const filteredGrants = grants.filter((g) => filterAction === 'all' || g.action === filterAction);

  const superAdminCount = users.filter((u) => u.is_super_admin).length;
  const verifiedCount = users.filter((u) => u.is_super_admin && u.super_admin_verified_at).length;
  const pendingCount = users.filter((u) => u.is_super_admin && !u.super_admin_verified_at).length;

  if (isChecking) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <Loader2 size={24} className="animate-spin text-primary-500" />
      </div>
    );
  }

  if (!isAllowed) return null;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Page Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center">
              <Crown size={20} className="text-amber-600" />
            </div>
            <div>
              <h1 className="text-xl font-800 text-navy-900">Authentification Admin — Gestion Super-Admin</h1>
              <p className="text-sm text-navy-500">Attribution des rôles super-admin, vérification et journal d&apos;audit des accès</p>
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div className="bg-white rounded-xl border border-navy-100 p-4">
            <p className="text-2xl font-800 text-navy-900">{users.length}</p>
            <p className="text-xs text-navy-500 mt-0.5">Utilisateurs total</p>
          </div>
          <div className="bg-white rounded-xl border border-amber-200 p-4">
            <p className="text-2xl font-800 text-amber-600">{superAdminCount}</p>
            <p className="text-xs text-navy-500 mt-0.5">Super-admins actifs</p>
          </div>
          <div className="bg-white rounded-xl border border-green-200 p-4">
            <p className="text-2xl font-800 text-green-600">{verifiedCount}</p>
            <p className="text-xs text-navy-500 mt-0.5">Vérifiés</p>
          </div>
          <div className="bg-white rounded-xl border border-orange-200 p-4">
            <p className="text-2xl font-800 text-orange-600">{pendingCount}</p>
            <p className="text-xs text-navy-500 mt-0.5">En attente de vérif.</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100">
            <button
              onClick={() => setActiveTab('users')}
              className={`flex-1 py-3 text-sm font-700 transition-colors flex items-center justify-center gap-2 ${activeTab === 'users' ? 'text-primary-700 border-b-2 border-primary-500 bg-primary-50/30' : 'text-navy-600 hover:text-navy-800 hover:bg-navy-50'}`}
            >
              <UserCheck size={15} />Utilisateurs &amp; Attribution
            </button>
            <button
              onClick={() => setActiveTab('audit')}
              className={`flex-1 py-3 text-sm font-700 transition-colors flex items-center justify-center gap-2 ${activeTab === 'audit' ? 'text-primary-700 border-b-2 border-primary-500 bg-primary-50/30' : 'text-navy-600 hover:text-navy-800 hover:bg-navy-50'}`}
            >
              <History size={15} />Journal d&apos;audit des accès
            </button>
          </div>

          {/* ── USERS TAB ── */}
          {activeTab === 'users' && (
            <div className="p-5 space-y-4">
              {/* Toolbar */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher par nom, e-mail ou code TKD…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none"
                  />
                </div>
                <select
                  value={filterRole}
                  onChange={(e) => setFilterRole(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 bg-white focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none"
                >
                  <option value="all">Tous les rôles</option>
                  <option value="super_admin">Super-Admin uniquement</option>
                  <option value="federation">Fédération</option>
                  <option value="ligue">Ligue</option>
                  <option value="club">Club</option>
                  <option value="coach">Coach</option>
                  <option value="arbitre">Arbitre</option>
                  <option value="athlete">Athlète</option>
                </select>
                <button
                  onClick={fetchUsers}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-colors"
                >
                  <RefreshCw size={14} />
                  Actualiser
                </button>
              </div>

              {usersError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2">
                  <AlertCircle size={15} className="text-red-500 shrink-0" />
                  <p className="text-sm text-red-700">{usersError}</p>
                </div>
              )}

              {usersLoading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="text-center py-14 text-navy-500 text-sm">Aucun utilisateur trouvé</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-navy-100">
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500">Utilisateur</th>
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 hidden sm:table-cell">Rôle</th>
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500">Statut Super-Admin</th>
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 hidden md:table-cell">Vérification</th>
                        <th className="text-right py-2.5 px-3 text-xs font-700 text-navy-500">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === currentProfile?.id;
                        const isActing = !!actionLoading?.startsWith(u.id);
                        return (
                          <tr key={u.id} className={`hover:bg-navy-50/50 transition-colors ${u.is_super_admin ? 'bg-amber-50/30' : ''}`}>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2.5">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-700 shrink-0 ${u.is_super_admin ? 'bg-amber-100 text-amber-700' : 'bg-navy-100 text-navy-600'}`}>
                                  {u.full_name?.charAt(0)?.toUpperCase() || '?'}
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-700 text-navy-900">{u.full_name}</p>
                                    {isSelf && <span className="px-1.5 py-0.5 rounded bg-primary-100 text-primary-700 text-[10px] font-600">Vous</span>}
                                  </div>
                                  <p className="text-[11px] text-navy-500">{u.email}</p>
                                  {u.tkd_code && <span className="text-[10px] font-mono text-navy-500">{u.tkd_code}</span>}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 hidden sm:table-cell">
                              <span className="px-2 py-0.5 rounded-md bg-navy-100 text-navy-700 text-[11px] font-600 capitalize">{u.role}</span>
                            </td>
                            <td className="py-3 px-3">
                              {u.is_super_admin ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-700">
                                  <Crown size={10} />Super-Admin
                                </span>
                              ) : (
                                <span className="text-[11px] text-navy-400">Standard</span>
                              )}
                            </td>
                            <td className="py-3 px-3 hidden md:table-cell">
                              {u.is_super_admin ? (
                                u.super_admin_verified_at ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-green-600">
                                    <CheckCircle2 size={11} />
                                    {formatDate(u.super_admin_verified_at)}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-600">
                                    <Clock size={11} />Non vérifié
                                  </span>
                                )
                              ) : (
                                <span className="text-[11px] text-navy-300">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {!isSelf && (
                                <div className="flex items-center justify-end gap-1.5">
                                  {!u.is_super_admin ? (
                                    <>
                                      <button
                                        onClick={() => { setReasonModal({ userId: u.id, action: 'grant' }); setReason(''); }}
                                        disabled={isActing}
                                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-50 border border-green-200 text-green-700 text-[11px] font-600 hover:bg-green-100 disabled:opacity-50 transition-colors"
                                      >
                                        {actionLoading === u.id + 'grant' ? <Loader2 size={10} className="animate-spin" /> : <Unlock size={10} />}
                                        Accorder
                                      </button>
                                      <button
                                        onClick={() => { setReasonModal({ userId: u.id, action: 'deny' }); setReason(''); }}
                                        disabled={isActing}
                                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-600 hover:bg-amber-100 disabled:opacity-50 transition-colors"
                                      >
                                        {actionLoading === u.id + 'deny' ? <Loader2 size={10} className="animate-spin" /> : <UserX size={10} />}
                                        Refuser
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      {!u.super_admin_verified_at && (
                                        <button
                                          onClick={() => performAction(u.id, 'verify')}
                                          disabled={isActing}
                                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-600 hover:bg-blue-100 disabled:opacity-50 transition-colors"
                                        >
                                          {actionLoading === u.id + 'verify' ? <Loader2 size={10} className="animate-spin" /> : <CheckCircle2 size={10} />}
                                          Vérifier
                                        </button>
                                      )}
                                      <button
                                        onClick={() => { setReasonModal({ userId: u.id, action: 'revoke' }); setReason(''); }}
                                        disabled={isActing}
                                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-600 hover:bg-red-100 disabled:opacity-50 transition-colors"
                                      >
                                        {actionLoading === u.id + 'revoke' ? <Loader2 size={10} className="animate-spin" /> : <Lock size={10} />}
                                        Révoquer
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── AUDIT TAB ── */}
          {activeTab === 'audit' && (
            <div className="p-5 space-y-4">
              {/* Toolbar */}
              <div className="flex items-center gap-2 flex-wrap">
                <Filter size={14} className="text-navy-400" />
                <span className="text-sm text-navy-600 font-600">Filtrer par action:</span>
                {['all', 'grant', 'revoke', 'verify', 'deny'].map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilterAction(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-colors ${filterAction === f ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-navy-600 border-navy-200 hover:border-navy-300'}`}
                  >
                    {f === 'all' ? 'Tous' : ACTION_STYLES[f]?.label || f}
                  </button>
                ))}
                <button
                  onClick={fetchGrants}
                  className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-xs text-navy-600 hover:bg-navy-50 transition-colors"
                >
                  <RefreshCw size={12} />Actualiser
                </button>
              </div>

              {grantsLoading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 size={24} className="animate-spin text-primary-500" />
                </div>
              ) : filteredGrants.length === 0 ? (
                <div className="text-center py-14">
                  <History size={32} className="mx-auto text-navy-300 mb-3" />
                  <p className="text-sm text-navy-500">Aucun enregistrement d&apos;audit trouvé</p>
                  <p className="text-xs text-navy-400 mt-1">Les actions d&apos;attribution de rôle apparaîtront ici</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-navy-100">
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500">Action</th>
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500">Utilisateur concerné</th>
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 hidden sm:table-cell">Effectué par</th>
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 hidden md:table-cell">Raison</th>
                        <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredGrants.map((g) => {
                        const style = ACTION_STYLES[g.action] || ACTION_STYLES['deny'];
                        return (
                          <tr key={g.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="py-3 px-3">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-700 ${style.color}`}>
                                {style.label}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <p className="text-xs font-700 text-navy-900">{g.granted_to_name}</p>
                              <p className="text-[11px] text-navy-500">{g.granted_to_email}</p>
                              {g.granted_to_code && <span className="text-[10px] font-mono text-navy-400">{g.granted_to_code}</span>}
                            </td>
                            <td className="py-3 px-3 hidden sm:table-cell">
                              <p className="text-xs font-600 text-navy-700">{g.granted_by_name}</p>
                              <p className="text-[11px] text-navy-500">{g.granted_by_email}</p>
                            </td>
                            <td className="py-3 px-3 hidden md:table-cell">
                              {g.reason ? (
                                <p className="text-xs text-navy-600 italic max-w-xs truncate">&quot;{g.reason}&quot;</p>
                              ) : (
                                <span className="text-[11px] text-navy-300">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <p className="text-[11px] text-navy-500 whitespace-nowrap">{formatDate(g.created_at)}</p>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Reason Modal */}
      {reasonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-base font-700 text-navy-900 mb-1">
              {reasonModal.action === 'grant' ? 'Accorder le rôle super-admin' :
               reasonModal.action === 'revoke'? 'Révoquer le rôle super-admin' : 'Refuser l\'accès super-admin'}
            </h3>
            <p className="text-sm text-navy-600 mb-4">
              {reasonModal.action === 'grant' ?'Cette action donnera un accès complet à la plateforme.'
                : reasonModal.action === 'revoke' ?'Cette action retirera tous les privilèges super-admin.' :'Veuillez indiquer la raison du refus.'}
            </p>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Raison (optionnel)…"
              rows={3}
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:border-primary-400 focus:ring-2 focus:ring-primary-100 focus-visible:outline-none resize-none mb-4"
            />
            <div className="flex gap-3">
              <button
                onClick={() => { setReasonModal(null); setReason(''); }}
                className="flex-1 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-700 hover:bg-navy-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={() => performAction(reasonModal.userId, reasonModal.action, reason)}
                className={`flex-1 py-2.5 rounded-xl text-sm font-700 text-white transition-colors ${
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
