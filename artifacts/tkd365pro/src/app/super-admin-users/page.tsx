'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import EntityVisual, { getEntityVisualKind } from '@/components/EntityVisual';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { createClient } from '@/lib/supabase/client';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import type { FederationRole } from '@/contexts/AuthContext';
import { Users, Search, X, RefreshCw, Edit2, Ban, CheckCircle2, UserCog, Phone, Shield, ChevronDown, Filter, UserCheck, UserX, Save, Building2, Bookmark, BookmarkCheck, FileSpreadsheet } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface MemberUser {
  id: string;
  email: string;
  fullName: string;
  tkdCode: string | null;
  role: FederationRole;
  phone: string | null;
  clubId: string | null;
  ligueId: string | null;
  isActive: boolean;
  isSuperAdmin: boolean;
  isIndependentOrganizer: boolean;
  organizerApplicationStatus: 'pending' | 'approved' | 'rejected' | null;
  organizerName: string | null;
  organizerPhone: string | null;
  organizerRegion: string | null;
  createdAt: string;
}

interface EditFormData {
  fullName: string;
  role: FederationRole;
  phone: string;
  clubId: string;
  ligueId: string;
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

const ORGANIZER_ROLE_CONFIG = {
  value: 'organisateur',
  label: 'Organisateur indépendant',
  color: 'bg-amber-50 text-amber-800 border-amber-200',
};

function getRoleConfig(role: FederationRole) {
  return ROLE_OPTIONS.find((r) => r.value === role) || ROLE_OPTIONS[ROLE_OPTIONS.length - 1];
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── CSV Export ───────────────────────────────────────────────────────────────

function exportUsersCSV(users: MemberUser[]) {
  const escape = (v: string) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headers = ['Nom complet', 'Email', 'Code TKD', 'Rôle', 'Structure', 'Ville / région', 'Téléphone', 'Validation', 'Statut', 'Super Admin', 'Date création'];
  const rows = users.map((u) => [
    u.fullName, u.email, u.tkdCode || '—',
    u.isIndependentOrganizer || u.organizerApplicationStatus
      ? ORGANIZER_ROLE_CONFIG.label
      : ROLE_OPTIONS.find((r) => r.value === u.role)?.label || u.role,
    u.organizerName || '—', u.organizerRegion || '—', u.organizerPhone || u.phone || '—',
    u.organizerApplicationStatus || '—', u.isActive ? 'Actif' : 'Inactif',
    u.isSuperAdmin ? 'Oui' : 'Non', formatDate(u.createdAt),
  ]);
  const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(escape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `utilisateurs_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Edit Modal ───────────────────────────────────────────────────────────────

interface EditModalProps {
  user: MemberUser;
  onClose: () => void;
  onSuccess: () => void;
}

function EditModal({ user, onClose, onSuccess }: EditModalProps) {
  const [form, setForm] = useState<EditFormData>({
    fullName: user.fullName,
    role: user.role,
    phone: user.phone || '',
    clubId: user.clubId || '',
    ligueId: user.ligueId || '',
  });
  const [saving, setSaving] = useState(false);
  const { success, error, toasts, removeToast } = useToast();

  const handleSave = async () => {
    if (!form.fullName.trim()) { error('Le nom complet est requis.'); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({
          full_name: uppercasePersonName(form.fullName.trim()),
          role: form.role,
          phone: form.phone.trim() || null,
          club_id: form.clubId.trim() || null,
          ligue_id: form.ligueId.trim() || null,
        })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success(`Compte de ${form.fullName} mis à jour.`);
      setTimeout(() => { onSuccess(); onClose(); }, 1000);
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const roleConfig = getRoleConfig(form.role);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg animate-fade-in max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100 sticky top-0 bg-white rounded-t-2xl z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <UserCog size={16} className="text-blue-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">Modifier le compte</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors touch-manipulation min-h-[40px] min-w-[40px] flex items-center justify-center">
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* User identity */}
          <div className="flex items-center gap-3 p-3 bg-navy-50 rounded-xl">
            <EntityVisual kind={getEntityVisualKind(user.role)} name={user.fullName} className="h-10 w-10 shrink-0" shape="circle" />
            <div>
              <p className="text-sm font-600 text-navy-800">{user.email}</p>
              {user.tkdCode && <p className="text-xs font-mono text-navy-500">{user.tkdCode}</p>}
            </div>
          </div>

          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={form.fullName}
              onChange={(e) => setForm((p) => ({ ...p, fullName: uppercasePersonName(e.target.value) }))}
              className="w-full px-3.5 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
            />
          </div>

          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle</label>
            <select
              value={form.role}
              onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as FederationRole }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            <div className="mt-1.5">
              <span className={`inline-block text-xs font-600 px-2 py-0.5 rounded-md border ${roleConfig.color}`}>
                {roleConfig.label}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-600 text-navy-700 mb-1.5">Téléphone</label>
            <div className="relative">
              <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                placeholder="+225 XX XX XX XX XX"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">ID Club</label>
              <input
                type="text"
                value={form.clubId}
                onChange={(e) => setForm((p) => ({ ...p, clubId: e.target.value }))}
                className="w-full px-3.5 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                placeholder="club-001"
              />
            </div>
            <div>
              <label className="block text-sm font-600 text-navy-700 mb-1.5">ID Ligue</label>
              <input
                type="text"
                value={form.ligueId}
                onChange={(e) => setForm((p) => ({ ...p, ligueId: e.target.value }))}
                className="w-full px-3.5 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                placeholder="ligue-001"
              />
            </div>
          </div>
        </div>

        <div className="flex gap-3 px-5 pb-5">
          <button onClick={onClose} className="flex-1 px-4 py-3 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors touch-manipulation min-h-[44px]">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60 touch-manipulation min-h-[44px]"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            Enregistrer
          </button>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminUsersPage() {
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const { success, error, toasts, removeToast } = useToast();

  const [users, setUsers] = useState<MemberUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<FederationRole | 'organisateur' | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [editUser, setEditUser] = useState<MemberUser | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  // Saved filters
  const [savedFilters, setSavedFilters] = useState<{ id: string; name: string; search: string; roleFilter: string; statusFilter: string }[]>([]);
  const [saveFilterName, setSaveFilterName] = useState('');
  const [showSaveFilter, setShowSaveFilter] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('super-admin-users-filters');
      if (stored) setSavedFilters(JSON.parse(stored));
    } catch { /* ignore */ }
  }, []);

  const saveCurrentFilter = () => {
    if (!saveFilterName.trim()) return;
    const newFilter = { id: Date.now().toString(), name: saveFilterName.trim(), search, roleFilter, statusFilter };
    const updated = [...savedFilters, newFilter];
    setSavedFilters(updated);
    localStorage.setItem('super-admin-users-filters', JSON.stringify(updated));
    setSaveFilterName('');
    setShowSaveFilter(false);
    success('Filtre sauvegardé');
  };

  const applyFilter = (f: { search: string; roleFilter: string; statusFilter: string }) => {
    setSearch(f.search);
    setRoleFilter(f.roleFilter as FederationRole | 'organisateur' | 'all');
    setStatusFilter(f.statusFilter as 'all' | 'active' | 'inactive');
  };

  const deleteFilter = (id: string) => {
    const updated = savedFilters.filter((f) => f.id !== id);
    setSavedFilters(updated);
    localStorage.setItem('super-admin-users-filters', JSON.stringify(updated));
  };

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, phone, club_id, ligue_id, is_active, is_super_admin, created_at')
        .order('created_at', { ascending: false });
      if (data) {
        let organizerFieldsById: Record<string, any> = {};
        if (data.length > 0) {
          const { data: organizerFields } = await supabase.rpc('list_independent_organizer_applications');
          organizerFieldsById = Object.fromEntries((organizerFields || []).map((fields: any) => [fields.user_id, fields]));
        }
        setUsers(data.map((u: any) => ({
          id: u.id, email: u.email, fullName: u.full_name, tkdCode: u.tkd_code,
          role: u.role, phone: u.phone, clubId: u.club_id, ligueId: u.ligue_id,
          isActive: u.is_active, isSuperAdmin: u.is_super_admin, createdAt: u.created_at,
          isIndependentOrganizer: organizerFieldsById[u.id]?.is_independent_organizer ?? false,
          organizerApplicationStatus: organizerFieldsById[u.id]?.organizer_application_status ?? null,
          organizerName: organizerFieldsById[u.id]?.organizer_name ?? null,
          organizerPhone: organizerFieldsById[u.id]?.organizer_phone ?? null,
          organizerRegion: organizerFieldsById[u.id]?.organizer_region ?? null,
        })));
      }
    } catch { /* ignore */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const toggleStatus = async (user: MemberUser) => {
    setActionLoading(user.id);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ is_active: !user.isActive })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success(`Compte ${!user.isActive ? 'activé' : 'désactivé'}.`);
      fetchUsers();
    } catch (e: any) {
      error(e?.message || 'Erreur.');
    } finally {
      setActionLoading(null);
      setOpenMenu(null);
    }
  };

  const reviewOrganizerApplication = async (user: MemberUser, decision: 'approved' | 'rejected') => {
    if (user.organizerApplicationStatus !== 'pending') return;
    if (decision === 'rejected' && !window.confirm(`Refuser la demande de ${user.fullName} ? Le compte restera désactivé.`)) return;
    setActionLoading(user.id);
    try {
      const supabase = createClient();
      const { data: reviewedApplication, error: dbErr } = await supabase.rpc(
        'review_independent_organizer_application',
        { p_user_id: user.id, p_decision: decision, p_review_note: null },
      );
      if (dbErr) throw dbErr;
      if (reviewedApplication !== true) throw new Error('Cette demande a déjà été examinée. Actualisez la liste.');
      success(decision === 'approved'
        ? `Compte organisateur de ${user.fullName} approuvé.`
        : `Demande de ${user.fullName} refusée.`);
      await fetchUsers();
    } catch (e: any) {
      error(e?.message || 'La décision n’a pas pu être enregistrée.');
    } finally {
      setActionLoading(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const matchSearch = !search ||
      u.fullName.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      (u.tkdCode || '').toLowerCase().includes(search.toLowerCase()) ||
      (u.organizerName || '').toLowerCase().includes(search.toLowerCase()) ||
      (u.organizerRegion || '').toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all'
      || (roleFilter === 'organisateur'
        ? u.isIndependentOrganizer || u.organizerApplicationStatus !== null
        : u.role === roleFilter);
    const matchStatus = statusFilter === 'all' || (statusFilter === 'active' ? u.isActive : !u.isActive);
    return matchSearch && matchRole && matchStatus;
  });

  const hasFilters = search || roleFilter !== 'all' || statusFilter !== 'all';
  const pendingOrganizerCount = users.filter((u) => u.organizerApplicationStatus === 'pending').length;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 py-6 lg:px-8 lg:py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center shrink-0">
              <Users size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl lg:text-2xl font-800 text-navy-900">Gestion des Membres</h1>
              <p className="text-xs lg:text-sm text-navy-500">Tous les comptes utilisateurs de la fédération</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => exportUsersCSV(filteredUsers)}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-green-200 bg-green-50 text-green-700 text-sm font-600 hover:bg-green-100 transition-all touch-manipulation min-h-[44px]"
            >
              <FileSpreadsheet size={14} />
              <span className="hidden sm:inline">Exporter CSV</span>
              <span className="sm:hidden">CSV</span>
            </button>
            <button onClick={fetchUsers} className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors touch-manipulation min-h-[44px]">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
            <button
              onClick={() => { setRoleFilter('organisateur'); setStatusFilter('all'); }}
              className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-600 transition-colors touch-manipulation min-h-[44px] ${
                roleFilter === 'organisateur'
                  ? 'border-amber-300 bg-amber-100 text-amber-900'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <span>Organisateurs</span>
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs">{pendingOrganizerCount} en attente</span>
            </button>
          </div>
        </div>

        {/* Saved Filters */}
        {savedFilters.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {savedFilters.map((f) => (
              <div key={f.id} className="flex items-center gap-1 bg-white border border-navy-200 rounded-lg px-2.5 py-1.5">
                <button onClick={() => applyFilter(f)} className="flex items-center gap-1.5 text-xs font-600 text-navy-800 hover:text-primary-600 touch-manipulation">
                  <BookmarkCheck size={12} className="text-primary-500" />
                  {f.name}
                </button>
                <button onClick={() => deleteFilter(f.id)} className="ml-1 text-navy-300 hover:text-navy-600 touch-manipulation p-0.5">
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Filter Bar */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm p-4 mb-5">
          <div className="flex flex-col gap-3">
            <div className="relative">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par nom, email, code TKD..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all" />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 touch-manipulation p-1">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="flex gap-2 flex-wrap">
              <div className="relative">
                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as FederationRole | 'organisateur' | 'all')}
                  className="appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[44px]">
                  <option value="all">Tous les rôles</option>
                  <option value="organisateur">Organisateurs indépendants</option>
                  {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
              <div className="relative">
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                  className="appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[44px]">
                  <option value="all">Tous les statuts</option>
                  <option value="active">Actifs</option>
                  <option value="inactive">Inactifs</option>
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
              {hasFilters && (
                <button onClick={() => { setSearch(''); setRoleFilter('all'); setStatusFilter('all'); }}
                  className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-colors touch-manipulation min-h-[44px]">
                  <X size={13} /> Réinitialiser
                </button>
              )}
            </div>
          </div>

          {/* Save filter */}
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-navy-100">
            <Filter size={13} className="text-navy-400" />
              <span className="text-xs text-navy-500">
                <span className="font-600 text-navy-700">{filteredUsers.length}</span> utilisateur(s)
                {pendingOrganizerCount > 0 && <span className="ml-2 text-amber-800">· {pendingOrganizerCount} demande(s) à examiner</span>}
              </span>
            {hasFilters && (
              <div className="ml-auto flex items-center gap-2">
                {showSaveFilter ? (
                  <>
                    <input value={saveFilterName} onChange={(e) => setSaveFilterName(e.target.value)}
                      placeholder="Nom du filtre..."
                      className="px-2.5 py-1.5 rounded-lg border border-navy-200 text-xs text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 w-32"
                      onKeyDown={(e) => e.key === 'Enter' && saveCurrentFilter()} />
                    <button onClick={saveCurrentFilter} className="text-xs text-primary-600 font-600 hover:underline touch-manipulation py-1 px-2">Sauvegarder</button>
                    <button onClick={() => setShowSaveFilter(false)} className="text-xs text-navy-400 hover:text-navy-600 touch-manipulation py-1 px-2">Annuler</button>
                  </>
                ) : (
                  <button onClick={() => setShowSaveFilter(true)} className="flex items-center gap-1 text-xs text-primary-600 hover:underline font-600 touch-manipulation py-1 px-2">
                    <Bookmark size={11} /> Sauvegarder ce filtre
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <RefreshCw size={24} className="animate-spin text-primary-500" />
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mb-3">
                <Users size={24} className="text-navy-400" />
              </div>
              <p className="text-sm font-600 text-navy-600">Aucun utilisateur trouvé</p>
              <p className="text-xs text-navy-400 mt-1">Modifiez vos critères de recherche</p>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/50">
                      <th className="text-left px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Utilisateur</th>
                      <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Rôle</th>
                      <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Contact</th>
                      <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Statut</th>
                      <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Créé le</th>
                      <th className="text-right px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredUsers.map((u) => {
                      const hasOrganizerApplication = u.isIndependentOrganizer || u.organizerApplicationStatus !== null;
                      const roleConfig = hasOrganizerApplication ? ORGANIZER_ROLE_CONFIG : getRoleConfig(u.role);
                      const statusLabel = u.organizerApplicationStatus === 'pending'
                        ? 'À valider'
                        : u.organizerApplicationStatus === 'approved'
                          ? 'Approuvé'
                          : u.organizerApplicationStatus === 'rejected'
                            ? 'Refusé'
                            : u.isActive ? 'Actif' : 'Inactif';
                      const statusClass = u.organizerApplicationStatus === 'pending'
                        ? 'bg-amber-100 text-amber-800'
                        : u.organizerApplicationStatus === 'approved' || (u.isActive && !u.organizerApplicationStatus)
                          ? 'bg-green-100 text-green-700'
                          : 'bg-red-100 text-red-600';
                      return (
                        <tr key={u.id} className="hover:bg-navy-50/40 transition-colors">
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                                <EntityVisual kind={getEntityVisualKind(u.role)} name={u.fullName} className="h-9 w-9 shrink-0" shape="circle" />
                              <div>
                                <p className="text-sm font-600 text-navy-800 flex items-center gap-1.5">
                                  {u.fullName}
                                  {u.isSuperAdmin && <Shield size={12} className="text-primary-500" />}
                                </p>
                                <p className="text-xs text-navy-400">{u.email}</p>
                                {u.tkdCode && <p className="text-xs font-mono text-navy-400">{u.tkdCode}</p>}
                                {hasOrganizerApplication && (
                                  <p className="mt-1 text-xs text-amber-900">
                                    {u.organizerName || 'Structure non renseignée'}
                                    {u.organizerRegion ? ` · ${u.organizerRegion}` : ''}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <span className={`text-xs font-600 px-2.5 py-1 rounded-lg border ${roleConfig.color}`}>{roleConfig.label}</span>
                          </td>
                          <td className="px-4 py-4">
                            {(u.organizerPhone || u.phone) && (
                              <div className="flex items-center gap-1.5 text-xs text-navy-600">
                                <Phone size={12} className="text-navy-400" />
                                {u.organizerPhone || u.phone}
                              </div>
                            )}
                            {(u.clubId || u.ligueId) && (
                              <div className="flex items-center gap-1.5 text-xs text-navy-400 mt-0.5">
                                <Building2 size={12} />
                                {u.clubId || u.ligueId}
                              </div>
                            )}
                            {!u.phone && !u.organizerPhone && !u.clubId && !u.ligueId && <span className="text-xs text-navy-300">—</span>}
                          </td>
                          <td className="px-4 py-4">
                            <span className={`inline-flex items-center gap-1.5 text-xs font-600 px-2.5 py-1 rounded-lg ${statusClass}`}>
                              {u.organizerApplicationStatus === 'pending'
                                ? <RefreshCw size={12} />
                                : u.isActive ? <UserCheck size={12} /> : <UserX size={12} />}
                              {statusLabel}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-xs text-navy-500">{formatDate(u.createdAt)}</td>
                          <td className="px-5 py-4">
                            <div className="flex items-center justify-end gap-2">
                              {u.organizerApplicationStatus === 'pending' ? (
                                <>
                                  <button
                                    onClick={() => reviewOrganizerApplication(u, 'approved')}
                                    disabled={actionLoading === u.id}
                                    className="flex items-center gap-1 rounded-lg bg-green-50 px-2.5 py-2 text-xs font-600 text-green-700 hover:bg-green-100 disabled:opacity-50"
                                    title="Approuver la demande"
                                  >
                                    {actionLoading === u.id ? <RefreshCw size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                                    Approuver
                                  </button>
                                  <button
                                    onClick={() => reviewOrganizerApplication(u, 'rejected')}
                                    disabled={actionLoading === u.id}
                                    className="flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-2 text-xs font-600 text-red-700 hover:bg-red-100 disabled:opacity-50"
                                    title="Refuser la demande"
                                  >
                                    <X size={13} />
                                    Refuser
                                  </button>
                                </>
                              ) : (
                                <>
                                  {!hasOrganizerApplication && (
                                    <button onClick={() => setEditUser(u)}
                                      className="p-2 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors touch-manipulation min-h-[36px] min-w-[36px] flex items-center justify-center"
                                      title="Modifier">
                                      <Edit2 size={14} />
                                    </button>
                                  )}
                                  <button
                                    onClick={() => toggleStatus(u)}
                                    disabled={actionLoading === u.id || u.isSuperAdmin}
                                    className={`p-2 rounded-lg transition-colors touch-manipulation min-h-[36px] min-w-[36px] flex items-center justify-center ${u.isActive ? 'bg-red-50 text-red-500' : 'bg-green-50 text-green-600'} disabled:opacity-40`}
                                    title={u.isActive ? 'Désactiver' : 'Activer'}>
                                    {actionLoading === u.id ? <RefreshCw size={14} className="animate-spin" /> : u.isActive ? <Ban size={14} /> : <CheckCircle2 size={14} />}
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="lg:hidden divide-y divide-navy-100">
                {filteredUsers.map((u) => {
                  const hasOrganizerApplication = u.isIndependentOrganizer || u.organizerApplicationStatus !== null;
                  const roleConfig = hasOrganizerApplication ? ORGANIZER_ROLE_CONFIG : getRoleConfig(u.role);
                  const statusLabel = u.organizerApplicationStatus === 'pending'
                    ? 'À valider'
                    : u.organizerApplicationStatus === 'approved'
                      ? 'Approuvé'
                      : u.organizerApplicationStatus === 'rejected'
                        ? 'Refusé'
                        : u.isActive ? 'Actif' : 'Inactif';
                  const statusClass = u.organizerApplicationStatus === 'pending'
                    ? 'bg-amber-100 text-amber-800'
                    : u.organizerApplicationStatus === 'approved' || (u.isActive && !u.organizerApplicationStatus)
                      ? 'bg-green-100 text-green-700'
                      : 'bg-red-100 text-red-600';
                  return (
                    <div key={u.id} className="p-4">
                      <div className="flex items-start gap-3">
                        <EntityVisual kind={getEntityVisualKind(u.role)} name={u.fullName} className="h-10 w-10 shrink-0" shape="circle" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-600 text-navy-800">{u.fullName}</p>
                            {u.isSuperAdmin && <Shield size={12} className="text-primary-500" />}
                            <span className={`text-xs font-600 px-2 py-0.5 rounded-lg border ${roleConfig.color}`}>{roleConfig.label}</span>
                          </div>
                          <p className="text-xs text-navy-400 mt-0.5 truncate">{u.email}</p>
                          {u.tkdCode && <p className="text-xs font-mono text-navy-400">{u.tkdCode}</p>}
                          {hasOrganizerApplication && (
                            <p className="mt-1 text-xs text-amber-900">
                              {u.organizerName || 'Structure non renseignée'}
                              {u.organizerRegion ? ` · ${u.organizerRegion}` : ''}
                            </p>
                          )}
                          <div className="flex items-center gap-3 mt-2 flex-wrap">
                            <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-lg ${statusClass}`}>
                              {u.organizerApplicationStatus === 'pending'
                                ? <RefreshCw size={11} />
                                : u.isActive ? <UserCheck size={11} /> : <UserX size={11} />}
                              {statusLabel}
                            </span>
                            {(u.organizerPhone || u.phone) && <span className="text-xs text-navy-500 flex items-center gap-1"><Phone size={11} />{u.organizerPhone || u.phone}</span>}
                            <span className="text-xs text-navy-400">{formatDate(u.createdAt)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {u.organizerApplicationStatus === 'pending' ? (
                            <>
                              <button
                                onClick={() => reviewOrganizerApplication(u, 'approved')}
                                disabled={actionLoading === u.id}
                                aria-label="Approuver la demande"
                                className="p-2.5 rounded-xl bg-green-50 text-green-700 touch-manipulation min-h-[44px] min-w-[44px] flex items-center justify-center disabled:opacity-50"
                              >
                                {actionLoading === u.id ? <RefreshCw size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                              </button>
                              <button
                                onClick={() => reviewOrganizerApplication(u, 'rejected')}
                                disabled={actionLoading === u.id}
                                aria-label="Refuser la demande"
                                className="p-2.5 rounded-xl bg-red-50 text-red-700 touch-manipulation min-h-[44px] min-w-[44px] flex items-center justify-center disabled:opacity-50"
                              >
                                <X size={15} />
                              </button>
                            </>
                          ) : (
                            <>
                              {!hasOrganizerApplication && (
                                <button onClick={() => setEditUser(u)}
                                  aria-label="Modifier l’utilisateur"
                                  className="p-2.5 rounded-xl bg-blue-50 text-blue-600 touch-manipulation min-h-[44px] min-w-[44px] flex items-center justify-center">
                                  <Edit2 size={15} />
                                </button>
                              )}
                              <button
                                onClick={() => toggleStatus(u)}
                                disabled={actionLoading === u.id || u.isSuperAdmin}
                                aria-label={u.isActive ? 'Désactiver le compte' : 'Activer le compte'}
                                className={`p-2.5 rounded-xl touch-manipulation min-h-[44px] min-w-[44px] flex items-center justify-center ${u.isActive ? 'bg-red-50 text-red-500' : 'bg-green-50 text-green-600'} disabled:opacity-40`}>
                                {actionLoading === u.id ? <RefreshCw size={15} className="animate-spin" /> : u.isActive ? <Ban size={15} /> : <CheckCircle2 size={15} />}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="px-5 py-3.5 border-t border-navy-100 bg-navy-50/30">
                <p className="text-xs text-navy-500">
                  <span className="font-600 text-navy-700">{filteredUsers.length}</span> utilisateur(s) · {users.filter((u) => u.isActive).length} actifs
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {editUser && <EditModal user={editUser} onClose={() => setEditUser(null)} onSuccess={fetchUsers} />}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
