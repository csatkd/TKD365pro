'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Users, UserPlus, Shield, Activity, Search, RefreshCw, CheckCircle2, XCircle, Clock, Ban, EyeOff, Edit2, Save, X, ChevronDown, ChevronUp, Mail, MailCheck, Send, Loader2, AlertCircle, ToggleLeft, ToggleRight, Inbox, Key, Layers } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type StaffRole = 'federation' | 'ligue' | 'club';
type StaffStatus = 'actif' | 'inactif' | 'suspendu';
type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';
type FederationRole = 'federation' | 'ligue' | 'club' | 'coach' | 'arbitre' | 'maitre' | 'athlete';
type PageTab = 'staff' | 'invitations' | 'permissions' | 'activity';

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

interface Invitation {
  id: string;
  email: string;
  role: FederationRole;
  status: InvitationStatus;
  message: string | null;
  expires_at: string;
  created_at: string;
  invited_by: string | null;
}

interface AuditEntry {
  id: string;
  action_type: string;
  entity_type: string;
  entity_id: string | null;
  description: string | null;
  actor_name: string | null;
  status: string | null;
  created_at: string;
  metadata: Record<string, any> | null;
}

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: FederationRole;
  is_active: boolean;
  created_at: string;
}

interface InviteFormData {
  email: string;
  role: FederationRole;
  message: string;
}

interface PermEditState {
  perm_manage_athletes: boolean;
  perm_manage_competitions: boolean;
  perm_manage_grades: boolean;
  perm_manage_formations: boolean;
  perm_manage_clubs: boolean;
  perm_manage_staff: boolean;
  perm_view_reports: boolean;
  perm_export_data: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_CONFIG: Record<FederationRole, { label: string; color: string; bg: string }> = {
  federation: { label: 'Fédération', color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
  ligue: { label: 'Ligue', color: 'text-indigo-700', bg: 'bg-indigo-50 border-indigo-200' },
  club: { label: 'Club', color: 'text-teal-700', bg: 'bg-teal-50 border-teal-200' },
  coach: { label: 'Coach', color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200' },
  arbitre: { label: 'Arbitre', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  maitre: { label: 'Maître', color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' },
  athlete: { label: 'Athlète', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
};

const STATUS_CONFIG: Record<StaffStatus, { label: string; color: string; icon: React.ReactNode }> = {
  actif: { label: 'Actif', color: 'bg-emerald-100 text-emerald-700 border-emerald-200', icon: <CheckCircle2 size={11} /> },
  inactif: { label: 'Inactif', color: 'bg-slate-100 text-slate-600 border-slate-200', icon: <EyeOff size={11} /> },
  suspendu: { label: 'Suspendu', color: 'bg-red-100 text-red-700 border-red-200', icon: <Ban size={11} /> },
};

const INV_STATUS_CONFIG: Record<InvitationStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending: { label: 'En attente', color: 'bg-amber-100 text-amber-700 border-amber-200', icon: <Clock size={11} /> },
  accepted: { label: 'Acceptée', color: 'bg-emerald-100 text-emerald-700 border-emerald-200', icon: <CheckCircle2 size={11} /> },
  expired: { label: 'Expirée', color: 'bg-slate-100 text-slate-600 border-slate-200', icon: <XCircle size={11} /> },
  revoked: { label: 'Révoquée', color: 'bg-red-100 text-red-700 border-red-200', icon: <Ban size={11} /> },
};

const PERM_GROUPS = [
  {
    label: 'Athlètes & Grades',
    color: 'text-teal-700',
    bg: 'bg-teal-50',
    perms: [
      { key: 'perm_manage_athletes' as const, label: 'Gérer les athlètes' },
      { key: 'perm_manage_grades' as const, label: 'Gérer les grades' },
      { key: 'perm_manage_formations' as const, label: 'Gérer les formations' },
    ],
  },
  {
    label: 'Compétitions',
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    perms: [
      { key: 'perm_manage_competitions' as const, label: 'Gérer les compétitions' },
    ],
  },
  {
    label: 'Administration',
    color: 'text-red-700',
    bg: 'bg-red-50',
    perms: [
      { key: 'perm_manage_clubs' as const, label: 'Gérer les clubs' },
      { key: 'perm_manage_staff' as const, label: 'Gérer le staff' },
    ],
  },
  {
    label: 'Données & Rapports',
    color: 'text-indigo-700',
    bg: 'bg-indigo-50',
    perms: [
      { key: 'perm_view_reports' as const, label: 'Voir les rapports' },
      { key: 'perm_export_data' as const, label: 'Exporter les données' },
    ],
  },
];

const STAFF_ROLES: FederationRole[] = ['federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch { return iso; }
}

function fmtDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
}

function isExpired(iso: string): boolean {
  return new Date(iso) < new Date();
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationStaffManagementPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation']);
  const { user, profile } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<PageTab>('staff');
  const [loading, setLoading] = useState(false);

  // Staff state
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRoleFilter, setStaffRoleFilter] = useState<string>('all');
  const [staffStatusFilter, setStaffStatusFilter] = useState<string>('all');
  const [expandedStaff, setExpandedStaff] = useState<string | null>(null);
  const [editingPermStaffId, setEditingPermStaffId] = useState<string | null>(null);
  const [permEditState, setPermEditState] = useState<PermEditState | null>(null);
  const [savingPerm, setSavingPerm] = useState(false);

  // Invitations state
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [invSearch, setInvSearch] = useState('');
  const [invStatusFilter, setInvStatusFilter] = useState<string>('all');
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteForm, setInviteForm] = useState<InviteFormData>({ email: '', role: 'federation', message: '' });
  const [sendingInvite, setSendingInvite] = useState(false);

  // Users state (for permissions tab)
  const [userProfiles, setUserProfiles] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');

  // Activity state
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditTypeFilter, setAuditTypeFilter] = useState<string>('all');

  // Stats
  const [stats, setStats] = useState({ total: 0, active: 0, pending: 0, suspended: 0 });

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('federation_staff')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      const list = (data || []) as StaffMember[];
      setStaffList(list);
      setStats({
        total: list.length,
        active: list.filter(s => s.status === 'actif').length,
        pending: 0,
        suspended: list.filter(s => s.status === 'suspendu').length,
      });
    } catch (err: any) {
      addToast(err.message || 'Erreur chargement staff', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const fetchInvitations = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('user_invitations')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      const list = (data || []) as Invitation[];
      setInvitations(list);
      setStats(prev => ({ ...prev, pending: list.filter(i => i.status === 'pending').length }));
    } catch (err: any) {
      addToast(err.message || 'Erreur chargement invitations', 'error');
    }
  }, [supabase]);

  const fetchUserProfiles = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, role, is_active, created_at')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setUserProfiles((data || []) as UserProfile[]);
    } catch (err: any) {
      addToast(err.message || 'Erreur chargement utilisateurs', 'error');
    }
  }, [supabase]);

  const fetchAuditLogs = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      setAuditLogs((data || []) as AuditEntry[]);
    } catch (err: any) {
      addToast(err.message || 'Erreur chargement activité', 'error');
    }
  }, [supabase]);

  useEffect(() => {
    if (!isAuthorized) return;
    fetchStaff();
    fetchInvitations();
  }, [isAuthorized, fetchStaff, fetchInvitations]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (activeTab === 'permissions') fetchUserProfiles();
    if (activeTab === 'activity') fetchAuditLogs();
  }, [activeTab, isAuthorized, fetchUserProfiles, fetchAuditLogs]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  const handleSendInvite = async () => {
    if (!inviteForm.email.trim()) { addToast('Email requis', 'error'); return; }
    setSendingInvite(true);
    try {
      const { error } = await supabase.from('user_invitations').insert({
        email: inviteForm.email.trim().toLowerCase(),
        role: inviteForm.role,
        message: inviteForm.message || null,
        invited_by: user?.id ?? null,
        status: 'pending',
      });
      if (error) throw error;
      addToast(`Invitation envoyée à ${inviteForm.email}`, 'success');
      setInviteForm({ email: '', role: 'federation', message: '' });
      setShowInviteForm(false);
      fetchInvitations();
    } catch (err: any) {
      addToast(err.message || 'Erreur envoi invitation', 'error');
    } finally {
      setSendingInvite(false);
    }
  };

  const handleRevokeInvitation = async (id: string) => {
    try {
      const { error } = await supabase
        .from('user_invitations')
        .update({ status: 'revoked' })
        .eq('id', id);
      if (error) throw error;
      addToast('Invitation révoquée', 'success');
      fetchInvitations();
    } catch (err: any) {
      addToast(err.message || 'Erreur révocation', 'error');
    }
  };

  const handleToggleStaffStatus = async (staff: StaffMember) => {
    const newStatus: StaffStatus = staff.status === 'actif' ? 'suspendu' : 'actif';
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update({ status: newStatus })
        .eq('id', staff.id);
      if (error) throw error;
      addToast(`Statut mis à jour : ${newStatus}`, 'success');
      fetchStaff();
    } catch (err: any) {
      addToast(err.message || 'Erreur mise à jour statut', 'error');
    }
  };

  const startEditPerms = (staff: StaffMember) => {
    setEditingPermStaffId(staff.id);
    setPermEditState({
      perm_manage_athletes: staff.perm_manage_athletes,
      perm_manage_competitions: staff.perm_manage_competitions,
      perm_manage_grades: staff.perm_manage_grades,
      perm_manage_formations: staff.perm_manage_formations,
      perm_manage_clubs: staff.perm_manage_clubs,
      perm_manage_staff: staff.perm_manage_staff,
      perm_view_reports: staff.perm_view_reports,
      perm_export_data: staff.perm_export_data,
    });
  };

  const handleSavePerms = async (staffId: string) => {
    if (!permEditState) return;
    setSavingPerm(true);
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update(permEditState)
        .eq('id', staffId);
      if (error) throw error;
      addToast('Permissions mises à jour', 'success');
      setEditingPermStaffId(null);
      setPermEditState(null);
      fetchStaff();
    } catch (err: any) {
      addToast(err.message || 'Erreur mise à jour permissions', 'error');
    } finally {
      setSavingPerm(false);
    }
  };

  // ─── Filtered Data ──────────────────────────────────────────────────────────

  const filteredStaff = staffList.filter(s => {
    const matchSearch = !staffSearch || s.full_name.toLowerCase().includes(staffSearch.toLowerCase()) || s.email.toLowerCase().includes(staffSearch.toLowerCase()) || s.entity_name.toLowerCase().includes(staffSearch.toLowerCase());
    const matchRole = staffRoleFilter === 'all' || s.role === staffRoleFilter;
    const matchStatus = staffStatusFilter === 'all' || s.status === staffStatusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  const filteredInvitations = invitations.filter(i => {
    const matchSearch = !invSearch || i.email.toLowerCase().includes(invSearch.toLowerCase());
    const matchStatus = invStatusFilter === 'all' || i.status === invStatusFilter;
    return matchSearch && matchStatus;
  });

  const filteredUsers = userProfiles.filter(u => {
    const matchSearch = !userSearch || u.full_name.toLowerCase().includes(userSearch.toLowerCase()) || u.email.toLowerCase().includes(userSearch.toLowerCase());
    const matchRole = userRoleFilter === 'all' || u.role === userRoleFilter;
    return matchSearch && matchRole;
  });

  const filteredAudit = auditLogs.filter(a => {
    const matchSearch = !auditSearch || (a.description || '').toLowerCase().includes(auditSearch.toLowerCase()) || (a.actor_name || '').toLowerCase().includes(auditSearch.toLowerCase()) || a.action_type.toLowerCase().includes(auditSearch.toLowerCase());
    const matchType = auditTypeFilter === 'all' || a.action_type === auditTypeFilter;
    return matchSearch && matchType;
  });

  const auditTypes = Array.from(new Set(auditLogs.map(a => a.action_type))).slice(0, 20);

  // ─── Guard ──────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="animate-spin text-red-600" size={32} />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ─────────────────────────────────────────────────────────────────

  const tabs: { key: PageTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'staff', label: 'Membres Staff', icon: <Users size={15} />, count: staffList.length },
    { key: 'invitations', label: 'Invitations', icon: <Mail size={15} />, count: invitations.filter(i => i.status === 'pending').length },
    { key: 'permissions', label: 'Accès & Rôles', icon: <Shield size={15} /> },
    { key: 'activity', label: 'Activité', icon: <Activity size={15} /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-start justify-between flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center shadow-sm">
                  <Shield size={20} className="text-white" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Gestion du Staff Fédéral</h1>
                  <p className="text-sm text-slate-500">Invitations, rôles, permissions et suivi d'activité</p>
                </div>
              </div>
            </div>
            <button
              onClick={() => { fetchStaff(); fetchInvitations(); }}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors shadow-sm"
            >
              <RefreshCw size={14} />
              Actualiser
            </button>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
            {[
              { label: 'Staff total', value: stats.total, icon: <Users size={16} />, color: 'text-slate-700', bg: 'bg-white', border: 'border-slate-200' },
              { label: 'Actifs', value: stats.active, icon: <CheckCircle2 size={16} />, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
              { label: 'Invitations en attente', value: stats.pending, icon: <Clock size={16} />, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
              { label: 'Suspendus', value: stats.suspended, icon: <Ban size={16} />, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
            ].map((kpi, i) => (
              <div key={i} className={`${kpi.bg} border ${kpi.border} rounded-xl p-4 shadow-sm`}>
                <div className={`flex items-center gap-2 ${kpi.color} mb-1`}>
                  {kpi.icon}
                  <span className="text-xs font-medium">{kpi.label}</span>
                </div>
                <div className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 shadow-sm overflow-x-auto">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === tab.key
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: STAFF
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'staff' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-48">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom, email, entité..."
                  value={staffSearch}
                  onChange={e => setStaffSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
                />
              </div>
              <select
                value={staffRoleFilter}
                onChange={e => setStaffRoleFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
              >
                <option value="all">Tous les rôles</option>
                <option value="federation">Fédération</option>
                <option value="ligue">Ligue</option>
                <option value="club">Club</option>
              </select>
              <select
                value={staffStatusFilter}
                onChange={e => setStaffStatusFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
              >
                <option value="all">Tous les statuts</option>
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
              <span className="text-xs text-slate-400 ml-auto">{filteredStaff.length} résultat{filteredStaff.length !== 1 ? 's' : ''}</span>
            </div>

            {loading ? (
              <div className="flex justify-center py-16"><Loader2 className="animate-spin text-red-500" size={28} /></div>
            ) : filteredStaff.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm">
                <Users size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucun membre staff trouvé</p>
                <p className="text-slate-400 text-sm mt-1">Modifiez vos filtres ou invitez de nouveaux membres</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredStaff.map(staff => {
                  const isExpanded = expandedStaff === staff.id;
                  const isEditingPerm = editingPermStaffId === staff.id;
                  const sc = STATUS_CONFIG[staff.status] ?? STATUS_CONFIG.inactif;
                  const rc = ROLE_CONFIG[staff.role as FederationRole] ?? ROLE_CONFIG.club;
                  const permCount = [staff.perm_manage_athletes, staff.perm_manage_competitions, staff.perm_manage_grades, staff.perm_manage_formations, staff.perm_manage_clubs, staff.perm_manage_staff, staff.perm_view_reports, staff.perm_export_data].filter(Boolean).length;

                  return (
                    <div key={staff.id} className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                      {/* Row */}
                      <div className="flex items-center gap-4 p-4">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-slate-200 to-slate-300 flex items-center justify-center flex-shrink-0">
                          <span className="text-sm font-bold text-slate-600">{staff.full_name.charAt(0).toUpperCase()}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-900 text-sm">{staff.full_name}</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${rc.bg} ${rc.color}`}>{rc.label}</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${sc.color}`}>{sc.icon}{sc.label}</span>
                            {staff.email_verified && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200"><MailCheck size={10} />Vérifié</span>}
                          </div>
                          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                            <span className="text-xs text-slate-500">{staff.email}</span>
                            {staff.entity_name && <span className="text-xs text-slate-400">· {staff.entity_name}</span>}
                            {staff.position && <span className="text-xs text-slate-400">· {staff.position}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="text-xs text-slate-400 hidden sm:block">{permCount}/8 perms</span>
                          <button
                            onClick={() => handleToggleStaffStatus(staff)}
                            title={staff.status === 'actif' ? 'Suspendre' : 'Activer'}
                            className={`p-1.5 rounded-lg transition-colors ${staff.status === 'actif' ? 'text-red-500 hover:bg-red-50' : 'text-emerald-600 hover:bg-emerald-50'}`}
                          >
                            {staff.status === 'actif' ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                          </button>
                          <button
                            onClick={() => setExpandedStaff(isExpanded ? null : staff.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-50 transition-colors"
                          >
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                        </div>
                      </div>

                      {/* Expanded Permissions */}
                      {isExpanded && (
                        <div className="border-t border-slate-100 bg-slate-50 p-4">
                          <div className="flex items-center justify-between mb-4">
                            <h4 className="text-sm font-semibold text-slate-700 flex items-center gap-2"><Key size={14} />Permissions d'accès</h4>
                            {!isEditingPerm ? (
                              <button onClick={() => startEditPerms(staff)} className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-600 hover:bg-slate-50 transition-colors">
                                <Edit2 size={12} />Modifier
                              </button>
                            ) : (
                              <div className="flex gap-2">
                                <button onClick={() => { setEditingPermStaffId(null); setPermEditState(null); }} className="flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-600 hover:bg-slate-50">
                                  <X size={12} />Annuler
                                </button>
                                <button onClick={() => handleSavePerms(staff.id)} disabled={savingPerm} className="flex items-center gap-1 px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs hover:bg-red-700 disabled:opacity-60">
                                  {savingPerm ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}Sauvegarder
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {PERM_GROUPS.map(group => (
                              <div key={group.label} className={`${group.bg} rounded-lg p-3`}>
                                <p className={`text-xs font-semibold ${group.color} mb-2`}>{group.label}</p>
                                <div className="space-y-2">
                                  {group.perms.map(perm => {
                                    const currentVal = isEditingPerm && permEditState ? permEditState[perm.key] : staff[perm.key];
                                    return (
                                      <div key={perm.key} className="flex items-center justify-between">
                                        <span className="text-xs text-slate-600">{perm.label}</span>
                                        {isEditingPerm && permEditState ? (
                                          <button
                                            onClick={() => setPermEditState(prev => prev ? { ...prev, [perm.key]: !prev[perm.key] } : null)}
                                            className={`w-8 h-4 rounded-full transition-colors relative ${permEditState[perm.key] ? 'bg-red-500' : 'bg-slate-300'}`}
                                          >
                                            <span className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform ${permEditState[perm.key] ? 'translate-x-4' : 'translate-x-0.5'}`} />
                                          </button>
                                        ) : (
                                          <span className={`text-xs font-medium ${currentVal ? 'text-emerald-600' : 'text-slate-400'}`}>
                                            {currentVal ? '✓' : '—'}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className="mt-3 pt-3 border-t border-slate-200 flex items-center gap-4 text-xs text-slate-400">
                            <span>Créé le {fmtDate(staff.created_at)}</span>
                            <span>Mis à jour le {fmtDate(staff.updated_at)}</span>
                            {staff.phone && <span>📞 {staff.phone}</span>}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: INVITATIONS
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'invitations' && (
          <div className="space-y-4">
            {/* Invite Form */}
            {showInviteForm && (
              <div className="bg-white border border-red-200 rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-slate-900 flex items-center gap-2"><UserPlus size={16} className="text-red-600" />Nouvelle invitation</h3>
                  <button onClick={() => setShowInviteForm(false)} className="p-1 text-slate-400 hover:text-slate-600"><X size={16} /></button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Email *</label>
                    <input
                      type="email"
                      value={inviteForm.email}
                      onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))}
                      placeholder="nom@example.com"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Rôle assigné *</label>
                    <select
                      value={inviteForm.role}
                      onChange={e => setInviteForm(f => ({ ...f, role: e.target.value as FederationRole }))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
                    >
                      {STAFF_ROLES.map(r => (
                        <option key={r} value={r}>{ROLE_CONFIG[r].label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Message personnalisé (optionnel)</label>
                    <textarea
                      value={inviteForm.message}
                      onChange={e => setInviteForm(f => ({ ...f, message: e.target.value }))}
                      placeholder="Bienvenue dans l'équipe..."
                      rows={2}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 resize-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-3 mt-4">
                  <button onClick={() => setShowInviteForm(false)} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">Annuler</button>
                  <button
                    onClick={handleSendInvite}
                    disabled={sendingInvite || !inviteForm.email}
                    className="flex items-center gap-2 px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 transition-colors"
                  >
                    {sendingInvite ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    Envoyer l'invitation
                  </button>
                </div>
              </div>
            )}

            {/* Filters + CTA */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-48">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher par email..."
                  value={invSearch}
                  onChange={e => setInvSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
                />
              </div>
              <select
                value={invStatusFilter}
                onChange={e => setInvStatusFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
              >
                <option value="all">Tous les statuts</option>
                <option value="pending">En attente</option>
                <option value="accepted">Acceptées</option>
                <option value="expired">Expirées</option>
                <option value="revoked">Révoquées</option>
              </select>
              <button
                onClick={() => setShowInviteForm(true)}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 transition-colors ml-auto"
              >
                <UserPlus size={14} />
                Inviter un membre
              </button>
            </div>

            {filteredInvitations.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm">
                <Inbox size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucune invitation trouvée</p>
                <p className="text-slate-400 text-sm mt-1">Invitez de nouveaux membres staff via le bouton ci-dessus</p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Email</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rôle</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Expiration</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Envoyée le</th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredInvitations.map(inv => {
                      const sc = INV_STATUS_CONFIG[inv.status] ?? INV_STATUS_CONFIG.pending;
                      const rc = ROLE_CONFIG[inv.role] ?? ROLE_CONFIG.club;
                      const expired = isExpired(inv.expires_at);
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0">
                                <Mail size={12} className="text-slate-500" />
                              </div>
                              <span className="font-medium text-slate-800">{inv.email}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${rc.bg} ${rc.color}`}>{rc.label}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${sc.color}`}>{sc.icon}{sc.label}</span>
                          </td>
                          <td className="px-4 py-3 hidden sm:table-cell">
                            <span className={`text-xs ${expired && inv.status === 'pending' ? 'text-red-500 font-medium' : 'text-slate-500'}`}>{fmtDate(inv.expires_at)}</span>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <span className="text-xs text-slate-400">{fmtDate(inv.created_at)}</span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {inv.status === 'pending' && (
                              <button
                                onClick={() => handleRevokeInvitation(inv.id)}
                                className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 transition-colors"
                              >
                                Révoquer
                              </button>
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

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: PERMISSIONS / ACCESS ROLES
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'permissions' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-48">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher un utilisateur..."
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
                />
              </div>
              <select
                value={userRoleFilter}
                onChange={e => setUserRoleFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
              >
                <option value="all">Tous les rôles</option>
                {Object.entries(ROLE_CONFIG).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <span className="text-xs text-slate-400 ml-auto">{filteredUsers.length} compte{filteredUsers.length !== 1 ? 's' : ''}</span>
            </div>

            {/* Role Legend */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2"><Layers size={14} />Matrice des rôles</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Object.entries(ROLE_CONFIG).map(([role, cfg]) => (
                  <div key={role} className={`${cfg.bg} border rounded-lg p-3`}>
                    <span className={`text-xs font-semibold ${cfg.color}`}>{cfg.label}</span>
                    <p className="text-xs text-slate-500 mt-1">
                      {role === 'federation' && 'Accès complet fédération'}
                      {role === 'ligue' && 'Gestion régionale'}
                      {role === 'club' && 'Gestion club local'}
                      {role === 'coach' && 'Encadrement athlètes'}
                      {role === 'arbitre' && 'Arbitrage compétitions'}
                      {role === 'maitre' && 'Passages de grade'}
                      {role === 'athlete' && 'Accès personnel athlète'}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Users Table */}
            {filteredUsers.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm">
                <Shield size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucun compte trouvé</p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Utilisateur</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rôle</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Statut</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Créé le</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredUsers.map(u => {
                      const rc = ROLE_CONFIG[u.role] ?? ROLE_CONFIG.athlete;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-slate-200 to-slate-300 flex items-center justify-center flex-shrink-0">
                                <span className="text-xs font-bold text-slate-600">{u.full_name.charAt(0).toUpperCase()}</span>
                              </div>
                              <div>
                                <div className="font-medium text-slate-900">{u.full_name}</div>
                                <div className="text-xs text-slate-400">{u.email}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${rc.bg} ${rc.color}`}>{rc.label}</span>
                          </td>
                          <td className="px-4 py-3 hidden sm:table-cell">
                            <span className={`inline-flex items-center gap-1 text-xs font-medium ${u.is_active ? 'text-emerald-600' : 'text-slate-400'}`}>
                              {u.is_active ? <><CheckCircle2 size={11} />Actif</> : <><XCircle size={11} />Inactif</>}
                            </span>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <span className="text-xs text-slate-400">{fmtDate(u.created_at)}</span>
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

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: ACTIVITY
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'activity' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-48">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher dans l'activité..."
                  value={auditSearch}
                  onChange={e => setAuditSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
                />
              </div>
              <select
                value={auditTypeFilter}
                onChange={e => setAuditTypeFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 bg-white"
              >
                <option value="all">Tous les types</option>
                {auditTypes.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <button
                onClick={fetchAuditLogs}
                className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <RefreshCw size={13} />
                Actualiser
              </button>
              <span className="text-xs text-slate-400 ml-auto">{filteredAudit.length} événement{filteredAudit.length !== 1 ? 's' : ''}</span>
            </div>

            {filteredAudit.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm">
                <Activity size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucune activité enregistrée</p>
                <p className="text-slate-400 text-sm mt-1">Les actions des utilisateurs apparaîtront ici</p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div className="divide-y divide-slate-50">
                  {filteredAudit.map(entry => {
                    const isSuccess = entry.status === 'success' || entry.status === 'completed';
                    const isError = entry.status === 'error' || entry.status === 'failed';
                    return (
                      <div key={entry.id} className="flex items-start gap-4 px-4 py-3 hover:bg-slate-50 transition-colors">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${isSuccess ? 'bg-emerald-100' : isError ? 'bg-red-100' : 'bg-slate-100'}`}>
                          {isSuccess ? <CheckCircle2 size={14} className="text-emerald-600" /> : isError ? <AlertCircle size={14} className="text-red-500" /> : <Activity size={14} className="text-slate-500" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">{entry.action_type}</span>
                            {entry.entity_type && <span className="text-xs text-slate-500">{entry.entity_type}</span>}
                            {entry.actor_name && <span className="text-xs text-slate-400">par <span className="font-medium text-slate-600">{entry.actor_name}</span></span>}
                          </div>
                          {entry.description && <p className="text-sm text-slate-600 mt-0.5 truncate">{entry.description}</p>}
                        </div>
                        <div className="flex-shrink-0 text-right">
                          <span className="text-xs text-slate-400">{fmtDateTime(entry.created_at)}</span>
                          {entry.status && (
                            <div className={`text-xs mt-0.5 font-medium ${isSuccess ? 'text-emerald-600' : isError ? 'text-red-500' : 'text-slate-400'}`}>{entry.status}</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
