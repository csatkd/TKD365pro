'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Users, Plus, Edit2, Search, Save, X, RefreshCw, Lock, Crown, UserCog, Mail, Phone, CheckCircle2, Ban, ToggleLeft, ToggleRight, Key, ChevronDown, UserPlus, Bookmark, BookmarkCheck, Filter } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type StaffRole = 'federation' | 'ligue' | 'club' | 'coach' | 'arbitre' | 'maitre' | 'athlete';

interface PermissionOverride {
  module_key: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

interface StaffAccount {
  id: string;
  email: string;
  fullName: string;
  tkdCode: string | null;
  role: StaffRole;
  phone: string | null;
  clubId: string | null;
  clubName: string | null;
  ligueId: string | null;
  isActive: boolean;
  isSuperAdmin: boolean;
  createdAt: string;
  permissionOverrides: PermissionOverride[];
}

interface StaffFormData {
  email: string;
  fullName: string;
  tkdCode: string;
  role: StaffRole;
  phone: string;
  isActive: boolean;
  permissionOverrides: PermissionOverride[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLES: { value: StaffRole; label: string; color: string }[] = [
  { value: 'federation', label: 'Fédération', color: 'bg-primary-100 text-primary-700 border-primary-200' },
  { value: 'ligue', label: 'Ligue', color: 'bg-blue-100 text-blue-700 border-blue-200' },
  { value: 'club', label: 'Club', color: 'bg-secondary-100 text-secondary-700 border-secondary-200' },
  { value: 'coach', label: 'Coach', color: 'bg-purple-100 text-purple-700 border-purple-200' },
  { value: 'arbitre', label: 'Arbitre', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'maitre', label: 'Maître', color: 'bg-red-100 text-red-700 border-red-200' },
  { value: 'athlete', label: 'Athlète', color: 'bg-navy-100 text-navy-700 border-navy-200' },
];

const MODULES = [
  { key: 'users', label: 'Utilisateurs' },
  { key: 'clubs', label: 'Clubs & Ligues' },
  { key: 'events', label: 'Événements' },
  { key: 'competitions', label: 'Compétitions' },
  { key: 'athletes', label: 'Athlètes' },
  { key: 'grades', label: 'Grades' },
  { key: 'documents', label: 'Documents' },
  { key: 'reports', label: 'Rapports' },
];

const emptyForm = (): StaffFormData => ({
  email: '',
  fullName: '',
  tkdCode: '',
  role: 'federation',
  phone: '',
  isActive: true,
  permissionOverrides: [],
});

function getRoleConfig(role: StaffRole) {
  return ROLES.find((r) => r.value === role) || ROLES[0];
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

// ─── Permission Override Row ──────────────────────────────────────────────────

function PermOverrideRow({
  override, onUpdate, onRemove,
}: {
  override: PermissionOverride;
  onUpdate: (o: PermissionOverride) => void;
  onRemove: () => void;
}) {
  const mod = MODULES.find((m) => m.key === override.module_key);
  const toggle = (key: keyof Omit<PermissionOverride, 'module_key'>) =>
    onUpdate({ ...override, [key]: !override[key] });

  const actions: { key: keyof Omit<PermissionOverride, 'module_key'>; label: string; color: string }[] = [
    { key: 'can_view', label: 'Voir', color: 'text-blue-600 bg-blue-50 border-blue-200' },
    { key: 'can_create', label: 'Créer', color: 'text-green-600 bg-green-50 border-green-200' },
    { key: 'can_edit', label: 'Modifier', color: 'text-amber-600 bg-amber-50 border-amber-200' },
    { key: 'can_delete', label: 'Supprimer', color: 'text-red-600 bg-red-50 border-red-200' },
  ];

  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-navy-50 last:border-0">
      <span className="flex-1 text-sm font-500 text-navy-700">{mod?.label || override.module_key}</span>
      <div className="flex items-center gap-1.5">
        {actions.map((a) => (
          <button
            key={a.key}
            onClick={() => toggle(a.key)}
            className={`px-2 py-1 rounded-lg border text-xs font-600 transition-all ${override[a.key] ? a.color : 'bg-navy-50 border-navy-200 text-navy-400'}`}
          >
            {a.label}
          </button>
        ))}
      </div>
      <button onClick={onRemove} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-300 hover:text-red-500 transition-colors">
        <X size={13} />
      </button>
    </div>
  );
}

// ─── Staff Form Modal ─────────────────────────────────────────────────────────

interface StaffFormModalProps {
  account: StaffAccount | null;
  onClose: () => void;
  onSaved: () => void;
}

function StaffFormModal({ account, onClose, onSaved }: StaffFormModalProps) {
  const supabase = createClient();
  const { success, error, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<StaffFormData>(
    account
      ? {
          email: account.email,
          fullName: account.fullName,
          tkdCode: account.tkdCode || '',
          role: account.role,
          phone: account.phone || '',
          isActive: account.isActive,
          permissionOverrides: account.permissionOverrides || [],
        }
      : emptyForm()
  );
  const [showOverrides, setShowOverrides] = useState(false);
  const [selectedModule, setSelectedModule] = useState('');
  const isEdit = !!account;

  const addOverride = () => {
    if (!selectedModule) return;
    if (form.permissionOverrides.find((o) => o.module_key === selectedModule)) return;
    setForm((f) => ({
      ...f,
      permissionOverrides: [
        ...f.permissionOverrides,
        { module_key: selectedModule, can_view: true, can_create: false, can_edit: false, can_delete: false },
      ],
    }));
    setSelectedModule('');
  };

  const handleSave = async () => {
    if (!form.email.trim() || !form.fullName.trim()) {
      error('Email et nom complet sont requis');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        email: form.email.trim().toLowerCase(),
        full_name: form.fullName.trim(),
        tkd_code: form.tkdCode.trim() || null,
        role: form.role,
        phone: form.phone.trim() || null,
        is_active: form.isActive,
        permission_overrides: form.permissionOverrides,
        updated_at: new Date().toISOString(),
      };

      if (isEdit) {
        const { error: err } = await supabase
          .from('user_profiles')
          .update(payload)
          .eq('id', account.id);
        if (err) throw err;
        success('Compte mis à jour avec succès');
      } else {
        // Create new staff account
        const { error: err } = await supabase
          .from('user_profiles')
          .insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success('Compte créé avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 700);
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const availableModules = MODULES.filter((m) => !form.permissionOverrides.find((o) => o.module_key === m.key));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
              <UserCog size={15} className="text-primary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{isEdit ? 'Modifier le compte' : 'Créer un compte staff'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Identity */}
          <div>
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Identité</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
                <input
                  value={form.fullName}
                  onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                  placeholder="Prénom Nom"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Code TKD</label>
                <input
                  value={form.tkdCode}
                  onChange={(e) => setForm((f) => ({ ...f, tkdCode: e.target.value.toUpperCase() }))}
                  placeholder="ex: TKD-0042"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
            </div>
          </div>

          {/* Contact */}
          <div>
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Contact</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Email <span className="text-red-500">*</span></label>
                <div className="relative">
                  <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="contact@exemple.ci"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Téléphone</label>
                <div className="relative">
                  <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+225 XX XX XX XX XX"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Role & Status */}
          <div>
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Rôle & Statut</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Rôle assigné</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as StaffRole }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <div className="mt-2">
                  <span className={`inline-block px-2.5 py-1 rounded-lg border text-xs font-600 ${getRoleConfig(form.role).color}`}>
                    {getRoleConfig(form.role).label}
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Statut du compte</label>
                <button
                  onClick={() => setForm((f) => ({ ...f, isActive: !f.isActive }))}
                  className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-sm font-600 transition-all w-full ${
                    form.isActive
                      ? 'bg-green-50 border-green-200 text-green-700' :'bg-red-50 border-red-200 text-red-600'
                  }`}
                >
                  {form.isActive ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                  {form.isActive ? 'Compte actif' : 'Compte désactivé'}
                </button>
              </div>
            </div>
          </div>

          {/* Permission Overrides */}
          <div>
            <button
              onClick={() => setShowOverrides((v) => !v)}
              className="flex items-center justify-between w-full text-xs font-700 text-navy-500 uppercase tracking-wide mb-3 hover:text-navy-700 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Key size={13} />
                Surcharges de permissions ({form.permissionOverrides.length})
              </span>
              {showOverrides ? <ChevronDown size={13} /> : <ChevronDown size={13} className="rotate-[-90deg]" />}
            </button>

            {showOverrides && (
              <div className="border border-navy-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-navy-50/50 border-b border-navy-100">
                  <p className="text-xs text-navy-500">
                    Les surcharges remplacent les permissions du rôle pour cet utilisateur spécifiquement.
                  </p>
                </div>

                {form.permissionOverrides.length > 0 && (
                  <div className="px-4 py-2">
                    {form.permissionOverrides.map((o, idx) => (
                      <PermOverrideRow
                        key={o.module_key}
                        override={o}
                        onUpdate={(updated) =>
                          setForm((f) => ({
                            ...f,
                            permissionOverrides: f.permissionOverrides.map((p, i) => (i === idx ? updated : p)),
                          }))
                        }
                        onRemove={() =>
                          setForm((f) => ({
                            ...f,
                            permissionOverrides: f.permissionOverrides.filter((_, i) => i !== idx),
                          }))
                        }
                      />
                    ))}
                  </div>
                )}

                <div className="px-4 py-3 border-t border-navy-100 flex gap-2">
                  <select
                    value={selectedModule}
                    onChange={(e) => setSelectedModule(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-navy-200 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Sélectionner un module...</option>
                    {availableModules.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                  </select>
                  <button
                    onClick={addOverride}
                    disabled={!selectedModule}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all disabled:opacity-40"
                  >
                    <Plus size={12} />
                    Ajouter
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-navy-100 sticky bottom-0 bg-white">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement...' : isEdit ? 'Mettre à jour' : 'Créer le compte'}
          </button>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Deactivate Confirm Modal ─────────────────────────────────────────────────

function DeactivateModal({
  account, onClose, onConfirm,
}: {
  account: StaffAccount; onClose: () => void; onConfirm: () => void;
}) {
  const isActive = account.isActive;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isActive ? 'bg-red-100' : 'bg-green-100'}`}>
            {isActive ? <Ban size={18} className="text-red-600" /> : <CheckCircle2 size={18} className="text-green-600" />}
          </div>
          <div>
            <h3 className="text-base font-700 text-navy-900">{isActive ? 'Désactiver le compte' : 'Réactiver le compte'}</h3>
            <p className="text-xs text-navy-400">{account.fullName}</p>
          </div>
        </div>
        <p className="text-sm text-navy-600 mb-5">
          {isActive
            ? `Désactiver le compte de ${account.fullName} empêchera toute connexion.`
            : `Réactiver le compte de ${account.fullName} lui permettra de se reconnecter.`}
        </p>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button
            onClick={onConfirm}
            className={`flex-1 px-4 py-2.5 rounded-xl text-white text-sm font-600 transition-colors ${isActive ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600'}`}
          >
            {isActive ? 'Désactiver' : 'Réactiver'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminStaffPage() {
  const { isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<StaffRole | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [formModal, setFormModal] = useState<{ open: boolean; account: StaffAccount | null }>({ open: false, account: null });
  const [deactivateModal, setDeactivateModal] = useState<StaffAccount | null>(null);

  // Saved filters
  const [savedFilters, setSavedFilters] = useState<{ id: string; name: string; searchQuery: string; filterRole: string; filterStatus: string }[]>([]);
  const [saveFilterName, setSaveFilterName] = useState('');
  const [showSaveFilter, setShowSaveFilter] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('super-admin-staff-filters');
      if (stored) setSavedFilters(JSON.parse(stored));
    } catch { /* ignore */ }
  }, []);

  const saveCurrentFilter = () => {
    if (!saveFilterName.trim()) return;
    const newFilter = { id: Date.now().toString(), name: saveFilterName.trim(), searchQuery, filterRole, filterStatus };
    const updated = [...savedFilters, newFilter];
    setSavedFilters(updated);
    localStorage.setItem('super-admin-staff-filters', JSON.stringify(updated));
    setSaveFilterName('');
    setShowSaveFilter(false);
    success('Filtre sauvegardé');
  };

  const applyFilter = (f: { searchQuery: string; filterRole: string; filterStatus: string }) => {
    setSearchQuery(f.searchQuery);
    setFilterRole(f.filterRole as StaffRole | 'all');
    setFilterStatus(f.filterStatus as 'all' | 'active' | 'inactive');
  };

  const deleteFilter = (id: string) => {
    const updated = savedFilters.filter((f) => f.id !== id);
    setSavedFilters(updated);
    localStorage.setItem('super-admin-staff-filters', JSON.stringify(updated));
  };

  // ── Fetch accounts ──
  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error: err } = await supabase
        .from('user_profiles')
        .select('*')
        .order('created_at', { ascending: false });
      if (err) throw err;
      setAccounts((data || []).map((d: any) => ({
        id: d.id,
        email: d.email,
        fullName: d.full_name || '',
        tkdCode: d.tkd_code,
        role: d.role as StaffRole,
        phone: d.phone || null,
        clubId: d.club_id,
        clubName: null,
        ligueId: d.ligue_id,
        isActive: d.is_active,
        isSuperAdmin: d.is_super_admin || false,
        createdAt: d.created_at,
        permissionOverrides: d.permission_overrides || [],
      })));
    } catch (e: any) {
      error(e?.message || 'Erreur chargement des comptes');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAccounts(); }, []);

  // ── Toggle active ──
  const handleToggleActive = async () => {
    if (!deactivateModal) return;
    try {
      const { error: err } = await supabase
        .from('user_profiles')
        .update({ is_active: !deactivateModal.isActive, updated_at: new Date().toISOString() })
        .eq('id', deactivateModal.id);
      if (err) throw err;
      success(deactivateModal.isActive ? 'Compte désactivé' : 'Compte réactivé');
      setDeactivateModal(null);
      await fetchAccounts();
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour');
    }
  };

  // ── Filtered ──
  const filtered = accounts.filter((a) => {
    const matchSearch = !searchQuery ||
      a.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (a.tkdCode || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchRole = filterRole === 'all' || a.role === filterRole;
    const matchStatus = filterStatus === 'all' || (filterStatus === 'active' ? a.isActive : !a.isActive);
    return matchSearch && matchRole && matchStatus;
  });

  const stats = {
    total: accounts.length,
    active: accounts.filter((a) => a.isActive).length,
    inactive: accounts.filter((a) => !a.isActive).length,
    superAdmins: accounts.filter((a) => a.isSuperAdmin).length,
  };

  // ── Access guard ──
  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-navy-50/30">
        <TopBar />
        <main className="max-w-screen-xl mx-auto px-4 py-16 flex flex-col items-center justify-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center">
            <Lock size={28} className="text-red-500" />
          </div>
          <h1 className="text-xl font-800 text-navy-900">Accès réservé au Super Administrateur</h1>
          <p className="text-sm text-navy-500 text-center max-w-sm">Ce panneau est exclusivement accessible au Super Administrateur (TKD-0001).</p>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
                <Users size={18} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Gestion des Comptes Staff</h1>
            </div>
            <p className="text-sm text-navy-500 ml-11.5">Créez, modifiez et gérez les comptes staff avec assignation de rôles et surcharges de permissions.</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3.5 py-2 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 text-xs font-600">
              <Crown size={13} />
              Super Administrateur
            </div>
            <button
              onClick={() => setFormModal({ open: true, account: null })}
              className="flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
            >
              <UserPlus size={15} />
              Nouveau compte
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total comptes', value: stats.total, color: 'text-navy-700', bg: 'bg-navy-50', icon: Users },
            { label: 'Comptes actifs', value: stats.active, color: 'text-green-700', bg: 'bg-green-50', icon: CheckCircle2 },
            { label: 'Désactivés', value: stats.inactive, color: 'text-red-600', bg: 'bg-red-50', icon: Ban },
            { label: 'Super Admins', value: stats.superAdmins, color: 'text-amber-700', bg: 'bg-amber-50', icon: Crown },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className={`${s.bg} rounded-2xl p-4 border border-navy-100`}>
                <div className="flex items-center gap-2 mb-1">
                  <Icon size={14} className={s.color} />
                  <span className="text-xs font-600 text-navy-500">{s.label}</span>
                </div>
                <p className={`text-2xl font-800 ${s.color}`}>{s.value}</p>
              </div>
            );
          })}
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
          {/* Filters */}
          <div className="px-5 py-4 border-b border-navy-100">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher par nom, email, code TKD..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value as StaffRole | 'all')}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="all">Tous les rôles</option>
                {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as 'all' | 'active' | 'inactive')}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="all">Tous les statuts</option>
                <option value="active">Actifs</option>
                <option value="inactive">Désactivés</option>
              </select>
              <button onClick={() => setShowSaveFilter((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-colors">
                <Bookmark size={13} />
                Sauvegarder
              </button>
            </div>

            {/* Save filter input */}
            {showSaveFilter && (
              <div className="flex gap-2 mt-3 pt-3 border-t border-navy-100">
                <input value={saveFilterName} onChange={(e) => setSaveFilterName(e.target.value)}
                  placeholder="Nom du filtre sauvegardé..."
                  className="flex-1 px-3.5 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                  onKeyDown={(e) => e.key === 'Enter' && saveCurrentFilter()} />
                <button onClick={saveCurrentFilter} className="px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">
                  <BookmarkCheck size={14} />
                </button>
                <button onClick={() => setShowSaveFilter(false)} className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-500 hover:bg-navy-50">
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Saved filters */}
            {savedFilters.length > 0 && (
              <div className="flex items-center gap-2 mt-3 pt-3 border-t border-navy-100 flex-wrap">
                <span className="text-xs text-navy-400 font-600 flex items-center gap-1"><BookmarkCheck size={12} /> Filtres sauvegardés :</span>
                {savedFilters.map((f) => (
                  <div key={f.id} className="flex items-center gap-1 bg-primary-50 border border-primary-200 rounded-lg px-2 py-1">
                    <button onClick={() => applyFilter(f)} className="text-xs font-600 text-primary-700 hover:text-primary-900">{f.name}</button>
                    <button onClick={() => deleteFilter(f.id)} className="text-primary-400 hover:text-red-500 transition-colors">
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(searchQuery || filterRole !== 'all' || filterStatus !== 'all') && (
              <div className="flex items-center gap-2 mt-3 pt-3 border-t border-navy-100">
                <Filter size={13} className="text-navy-400" />
                <span className="text-xs text-navy-500">{filtered.length} résultat(s) sur {accounts.length}</span>
                <button onClick={() => { setSearchQuery(''); setFilterRole('all'); setFilterStatus('all'); }}
                  className="ml-auto text-xs text-primary-600 hover:underline font-600">Réinitialiser</button>
              </div>
            )}
          </div>

          {/* Column headers */}
          <div className="hidden sm:grid grid-cols-[1fr_1fr_120px_100px_100px_120px] gap-4 px-5 py-2.5 bg-navy-50/40 border-b border-navy-100">
            {['Nom / Email', 'Code TKD', 'Rôle', 'Statut', 'Surcharges', 'Actions'].map((h) => (
              <span key={h} className="text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</span>
            ))}
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <RefreshCw size={22} className="animate-spin text-primary-400" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-navy-400">
              <Users size={32} />
              <p className="text-sm font-500">Aucun compte trouvé</p>
            </div>
          ) : (
            <div className="divide-y divide-navy-50">
              {filtered.map((account) => {
                const roleConf = getRoleConfig(account.role);
                return (
                  <div key={account.id} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_120px_100px_100px_120px] gap-4 px-5 py-4 hover:bg-navy-50/20 transition-colors items-center">
                    {/* Name / Email */}
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center flex-shrink-0">
                        <span className="text-sm font-700 text-primary-700">
                          {account.fullName.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-700 text-navy-800 truncate">{account.fullName}</p>
                          {account.isSuperAdmin && (
                            <Crown size={11} className="text-amber-500 flex-shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-navy-400 truncate">{account.email}</p>
                        {account.phone && <p className="text-xs text-navy-400">{account.phone}</p>}
                      </div>
                    </div>

                    {/* TKD Code */}
                    <div>
                      <span className="text-xs font-mono text-navy-600 bg-navy-50 px-2 py-1 rounded-lg border border-navy-200">
                        {account.tkdCode || '—'}
                      </span>
                    </div>

                    {/* Role */}
                    <div>
                      <span className={`inline-block px-2.5 py-1 rounded-lg border text-xs font-600 ${roleConf.color}`}>
                        {roleConf.label}
                      </span>
                    </div>

                    {/* Status */}
                    <div>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 border ${
                        account.isActive
                          ? 'bg-green-50 text-green-700 border-green-200' :'bg-red-50 text-red-600 border-red-200'
                      }`}>
                        {account.isActive ? <CheckCircle2 size={10} /> : <Ban size={10} />}
                        {account.isActive ? 'Actif' : 'Inactif'}
                      </span>
                    </div>

                    {/* Overrides */}
                    <div>
                      {account.permissionOverrides.length > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 bg-purple-50 text-purple-700 border border-purple-200">
                          <Key size={10} />
                          {account.permissionOverrides.length} module{account.permissionOverrides.length > 1 ? 's' : ''}
                        </span>
                      ) : (
                        <span className="text-xs text-navy-400">—</span>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setFormModal({ open: true, account })}
                        className="p-1.5 rounded-lg hover:bg-amber-50 text-navy-400 hover:text-amber-600 transition-colors"
                        title="Modifier"
                      >
                        <Edit2 size={14} />
                      </button>
                      {!account.isSuperAdmin && (
                        <button
                          onClick={() => setDeactivateModal(account)}
                          className={`p-1.5 rounded-lg transition-colors ${
                            account.isActive
                              ? 'hover:bg-red-50 text-navy-400 hover:text-red-500' :'hover:bg-green-50 text-navy-400 hover:text-green-600'
                          }`}
                          title={account.isActive ? 'Désactiver' : 'Réactiver'}
                        >
                          {account.isActive ? <Ban size={14} /> : <CheckCircle2 size={14} />}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {formModal.open && (
        <StaffFormModal
          account={formModal.account}
          onClose={() => setFormModal({ open: false, account: null })}
          onSaved={fetchAccounts}
        />
      )}
      {deactivateModal && (
        <DeactivateModal
          account={deactivateModal}
          onClose={() => setDeactivateModal(null)}
          onConfirm={handleToggleActive}
        />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
