'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  UserPlus, Search, X, Shield, Edit2, Trash2, RefreshCw,
  Users, ChevronDown, ChevronUp, Check, AlertCircle, Phone, Mail,
  Building2, Filter
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type StaffRole = 'federation' | 'ligue' | 'club';
type StaffStatus = 'actif' | 'inactif' | 'suspendu';

interface StaffPermissions {
  perm_manage_athletes: boolean;
  perm_manage_competitions: boolean;
  perm_manage_grades: boolean;
  perm_manage_formations: boolean;
  perm_manage_clubs: boolean;
  perm_manage_staff: boolean;
  perm_view_reports: boolean;
  perm_export_data: boolean;
}

interface FederationStaff extends StaffPermissions {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: StaffRole;
  position: string;
  entity_name: string;
  status: StaffStatus;
  created_at: string;
}

type FormData = Omit<FederationStaff, 'id' | 'created_at'>;

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_OPTIONS: { value: StaffRole; label: string; color: string }[] = [
  { value: 'federation', label: 'Fédération', color: 'bg-primary-100 text-primary-700 border-primary-200' },
  { value: 'ligue', label: 'Ligue', color: 'bg-blue-100 text-blue-700 border-blue-200' },
  { value: 'club', label: 'Club', color: 'bg-secondary-100 text-secondary-700 border-secondary-200' },
];

const STATUS_OPTIONS: { value: StaffStatus; label: string; color: string }[] = [
  { value: 'actif', label: 'Actif', color: 'bg-green-50 text-green-700 border-green-200' },
  { value: 'inactif', label: 'Inactif', color: 'bg-navy-100 text-navy-500 border-navy-200' },
  { value: 'suspendu', label: 'Suspendu', color: 'bg-red-50 text-red-600 border-red-200' },
];

const PERMISSIONS: { key: keyof StaffPermissions; label: string; desc: string }[] = [
  { key: 'perm_manage_athletes', label: 'Gérer les athlètes', desc: 'Ajouter, modifier, supprimer des athlètes' },
  { key: 'perm_manage_competitions', label: 'Gérer les compétitions', desc: 'Créer et gérer les compétitions' },
  { key: 'perm_manage_grades', label: 'Gérer les grades', desc: 'Valider les passages de grade' },
  { key: 'perm_manage_formations', label: 'Gérer les formations', desc: 'Planifier et gérer les formations' },
  { key: 'perm_manage_clubs', label: 'Gérer les clubs', desc: 'Administrer les clubs et ligues' },
  { key: 'perm_manage_staff', label: 'Gérer le staff', desc: 'Ajouter et modifier le staff' },
  { key: 'perm_view_reports', label: 'Voir les rapports', desc: 'Accéder aux rapports et statistiques' },
  { key: 'perm_export_data', label: 'Exporter les données', desc: 'Exporter les données en CSV/PDF' },
];

const EMPTY_FORM: FormData = {
  full_name: '', email: '', phone: '', role: 'club', position: '', entity_name: '',
  status: 'actif',
  perm_manage_athletes: false, perm_manage_competitions: false, perm_manage_grades: false,
  perm_manage_formations: false, perm_manage_clubs: false, perm_manage_staff: false,
  perm_view_reports: false, perm_export_data: false,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getRoleConfig(role: StaffRole) {
  return ROLE_OPTIONS.find((r) => r.value === role) ?? ROLE_OPTIONS[2];
}

function getStatusConfig(status: StaffStatus) {
  return STATUS_OPTIONS.find((s) => s.value === status) ?? STATUS_OPTIONS[0];
}

function countPermissions(staff: FederationStaff): number {
  return PERMISSIONS.filter((p) => staff[p.key]).length;
}

// ─── Staff Form Modal ─────────────────────────────────────────────────────────

interface StaffFormModalProps {
  editStaff?: FederationStaff | null;
  onClose: () => void;
  onSuccess: () => void;
}

function StaffFormModal({ editStaff, onClose, onSuccess }: StaffFormModalProps) {
  const [form, setForm] = useState<FormData>(editStaff ? {
    full_name: editStaff.full_name, email: editStaff.email, phone: editStaff.phone,
    role: editStaff.role, position: editStaff.position, entity_name: editStaff.entity_name,
    status: editStaff.status,
    perm_manage_athletes: editStaff.perm_manage_athletes,
    perm_manage_competitions: editStaff.perm_manage_competitions,
    perm_manage_grades: editStaff.perm_manage_grades,
    perm_manage_formations: editStaff.perm_manage_formations,
    perm_manage_clubs: editStaff.perm_manage_clubs,
    perm_manage_staff: editStaff.perm_manage_staff,
    perm_view_reports: editStaff.perm_view_reports,
    perm_export_data: editStaff.perm_export_data,
  } : EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [permExpanded, setPermExpanded] = useState(true);
  const { profile } = useAuth();
  const { success, error, toasts, removeToast } = useToast();

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.full_name.trim()) e.full_name = 'Le nom complet est requis.';
    if (!form.email.trim()) e.email = "L'email est requis.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = 'Email invalide.';
    if (!form.position.trim()) e.position = 'Le poste est requis.';
    if (!form.entity_name.trim()) e.entity_name = "L'entité est requise.";
    return e;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setLoading(true);
    try {
      const supabase = createClient();
      const payload = { ...form, email: form.email.trim().toLowerCase() };
      if (editStaff) {
        const { error: dbErr } = await supabase.from('federation_staff').update(payload).eq('id', editStaff.id);
        if (dbErr) throw dbErr;
        success(`Staff mis à jour : ${form.full_name}`);
      } else {
        const { error: dbErr } = await supabase.from('federation_staff').insert({ ...payload, created_by: profile?.id ?? null });
        if (dbErr) throw dbErr;
        success(`Staff ajouté : ${form.full_name}`);
      }
      setTimeout(() => { onSuccess(); onClose(); }, 1000);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la sauvegarde.');
    } finally {
      setLoading(false);
    }
  };

  const setField = (key: keyof FormData, value: any) => {
    setForm((p) => ({ ...p, [key]: value }));
    setErrors((p) => ({ ...p, [key]: '' }));
  };

  const toggleAllPerms = (val: boolean) => {
    const update: Partial<FormData> = {};
    PERMISSIONS.forEach((p) => { (update as any)[p.key] = val; });
    setForm((prev) => ({ ...prev, ...update }));
  };

  const allPermsOn = PERMISSIONS.every((p) => form[p.key]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg gradient-orange flex items-center justify-center">
              {editStaff ? <Edit2 size={15} className="text-white" /> : <UserPlus size={15} className="text-white" />}
            </div>
            <h2 className="text-base font-700 text-navy-900">
              {editStaff ? 'Modifier le membre du staff' : 'Ajouter un membre du staff'}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Identity */}
          <div>
            <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Informations personnelles</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
                <input
                  value={form.full_name}
                  onChange={(e) => setField('full_name', e.target.value)}
                  placeholder="Mohamed Ali Ben Salah"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all ${errors.full_name ? 'border-red-400 bg-red-50' : 'border-navy-200'}`}
                />
                {errors.full_name && <p className="text-xs text-red-500 mt-1">{errors.full_name}</p>}
              </div>
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Email <span className="text-red-500">*</span></label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setField('email', e.target.value)}
                  placeholder="staff@exemple.ci"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all ${errors.email ? 'border-red-400 bg-red-50' : 'border-navy-200'}`}
                />
                {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
              </div>
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Téléphone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setField('phone', e.target.value)}
                  placeholder="+225 XX XX XX XX XX"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                />
              </div>
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Statut</label>
                <select
                  value={form.status}
                  onChange={(e) => setField('status', e.target.value as StaffStatus)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                >
                  {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Role & Entity */}
          <div>
            <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Rôle & Entité</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle <span className="text-red-500">*</span></label>
                <div className="flex gap-2">
                  {ROLE_OPTIONS.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => setField('role', r.value)}
                      className={`flex-1 py-2 rounded-xl border text-xs font-600 transition-all ${form.role === r.value ? r.color + ' border-current' : 'border-navy-200 text-navy-500 hover:bg-navy-50'}`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Poste <span className="text-red-500">*</span></label>
                <input
                  value={form.position}
                  onChange={(e) => setField('position', e.target.value)}
                  placeholder="Secrétaire Général"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all ${errors.position ? 'border-red-400 bg-red-50' : 'border-navy-200'}`}
                />
                {errors.position && <p className="text-xs text-red-500 mt-1">{errors.position}</p>}
              </div>
              <div>
                <label className="block text-sm font-600 text-navy-700 mb-1.5">Entité <span className="text-red-500">*</span></label>
                <input
                  value={form.entity_name}
                  onChange={(e) => setField('entity_name', e.target.value)}
                  placeholder="Fédération / Ligue Nord / Club..."
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all ${errors.entity_name ? 'border-red-400 bg-red-50' : 'border-navy-200'}`}
                />
                {errors.entity_name && <p className="text-xs text-red-500 mt-1">{errors.entity_name}</p>}
              </div>
            </div>
          </div>

          {/* Permissions */}
          <div className="border border-navy-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setPermExpanded((p) => !p)}
              className="w-full flex items-center justify-between px-4 py-3 bg-navy-50 hover:bg-navy-100 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Shield size={15} className="text-primary-600" />
                <span className="text-sm font-700 text-navy-800">Permissions</span>
                <span className="text-xs text-navy-400">({PERMISSIONS.filter((p) => form[p.key]).length}/{PERMISSIONS.length} actives)</span>
              </div>
              {permExpanded ? <ChevronUp size={15} className="text-navy-400" /> : <ChevronDown size={15} className="text-navy-400" />}
            </button>
            {permExpanded && (
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs text-navy-500">Cochez les permissions à accorder</p>
                  <button
                    type="button"
                    onClick={() => toggleAllPerms(!allPermsOn)}
                    className="text-xs font-600 text-primary-600 hover:text-primary-700 transition-colors"
                  >
                    {allPermsOn ? 'Tout désactiver' : 'Tout activer'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PERMISSIONS.map((perm) => (
                    <label
                      key={perm.key}
                      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${form[perm.key] ? 'border-primary-300 bg-primary-50' : 'border-navy-200 hover:bg-navy-50'}`}
                    >
                      <div className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-all ${form[perm.key] ? 'bg-primary-500 border-primary-500' : 'border-navy-300'}`}>
                        {form[perm.key] && <Check size={10} className="text-white" />}
                      </div>
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={form[perm.key]}
                        onChange={(e) => setField(perm.key, e.target.checked)}
                      />
                      <div>
                        <p className="text-xs font-600 text-navy-800">{perm.label}</p>
                        <p className="text-xs text-navy-400">{perm.desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : (editStaff ? <Edit2 size={14} /> : <UserPlus size={14} />)}
              {loading ? 'Sauvegarde...' : (editStaff ? 'Mettre à jour' : 'Ajouter')}
            </button>
          </div>
        </form>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

interface DeleteModalProps {
  staff: FederationStaff;
  onClose: () => void;
  onSuccess: () => void;
}

function DeleteModal({ staff, onClose, onSuccess }: DeleteModalProps) {
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();

  const handleDelete = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase.from('federation_staff').delete().eq('id', staff.id);
      if (dbErr) throw dbErr;
      success(`${staff.full_name} supprimé du staff.`);
      setTimeout(() => { onSuccess(); onClose(); }, 900);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la suppression.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm animate-fade-in">
        <div className="p-6 text-center">
          <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mx-auto mb-4">
            <AlertCircle size={22} className="text-red-500" />
          </div>
          <h3 className="text-base font-700 text-navy-900 mb-1">Supprimer ce membre ?</h3>
          <p className="text-sm text-navy-500 mb-1">{staff.full_name}</p>
          <p className="text-xs text-navy-400 mb-5">{staff.position} — {staff.entity_name}</p>
          <p className="text-xs text-red-500 mb-5">Cette action est irréversible.</p>
          <div className="flex gap-3">
            <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              onClick={handleDelete}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-500 text-white text-sm font-600 hover:bg-red-600 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Trash2 size={14} />}
              {loading ? 'Suppression...' : 'Supprimer'}
            </button>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Permissions Detail Panel ─────────────────────────────────────────────────

interface PermDetailProps {
  staff: FederationStaff;
  onClose: () => void;
}

function PermDetailPanel({ staff, onClose }: PermDetailProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md animate-fade-in">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
              <Shield size={15} className="text-primary-600" />
            </div>
            <div>
              <h2 className="text-sm font-700 text-navy-900">{staff.full_name}</h2>
              <p className="text-xs text-navy-400">{staff.position}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="p-5 space-y-2">
          <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Permissions assignées</p>
          {PERMISSIONS.map((perm) => (
            <div key={perm.key} className={`flex items-center gap-3 p-3 rounded-xl border ${staff[perm.key] ? 'border-green-200 bg-green-50' : 'border-navy-100 bg-navy-50 opacity-60'}`}>
              <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${staff[perm.key] ? 'bg-green-500' : 'bg-navy-300'}`}>
                {staff[perm.key] ? <Check size={11} className="text-white" /> : <X size={11} className="text-white" />}
              </div>
              <div>
                <p className="text-xs font-600 text-navy-800">{perm.label}</p>
                <p className="text-xs text-navy-400">{perm.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationStaffPage() {
  const [staffList, setStaffList] = useState<FederationStaff[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState<StaffRole | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<StaffStatus | 'all'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editStaff, setEditStaff] = useState<FederationStaff | null>(null);
  const [deleteStaff, setDeleteStaff] = useState<FederationStaff | null>(null);
  const [permStaff, setPermStaff] = useState<FederationStaff | null>(null);
  const { role, isSuperAdmin } = useAuth();
  const { toasts, removeToast, error: showError } = useToast();

  const canManage = isSuperAdmin || role === 'federation';

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('federation_staff')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setStaffList((data as FederationStaff[]) ?? []);
    } catch (err: any) {
      showError(err?.message || 'Erreur lors du chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStaff(); }, [fetchStaff]);

  const filtered = staffList.filter((s) => {
    const matchSearch = !search || s.full_name.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase()) ||
      s.entity_name.toLowerCase().includes(search.toLowerCase()) ||
      s.position.toLowerCase().includes(search.toLowerCase());
    const matchRole = filterRole === 'all' || s.role === filterRole;
    const matchStatus = filterStatus === 'all' || s.status === filterStatus;
    return matchSearch && matchRole && matchStatus;
  });

  const stats = {
    total: staffList.length,
    federation: staffList.filter((s) => s.role === 'federation').length,
    ligue: staffList.filter((s) => s.role === 'ligue').length,
    club: staffList.filter((s) => s.role === 'club').length,
    actif: staffList.filter((s) => s.status === 'actif').length,
  };

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Staff Fédération</h1>
            <p className="text-sm text-navy-500 mt-0.5">{stats.total} membres · {stats.actif} actifs</p>
          </div>
          {canManage && (
            <button
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95"
            >
              <UserPlus size={16} />
              Ajouter un membre
            </button>
          )}
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total Staff', value: stats.total, color: 'bg-primary-50 text-primary-700', icon: <Users size={18} /> },
            { label: 'Fédération', value: stats.federation, color: 'bg-primary-50 text-primary-700', icon: <Shield size={18} /> },
            { label: 'Ligue', value: stats.ligue, color: 'bg-blue-50 text-blue-700', icon: <Building2 size={18} /> },
            { label: 'Club', value: stats.club, color: 'bg-secondary-50 text-secondary-700', icon: <Building2 size={18} /> },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow">
              <div className={`w-9 h-9 rounded-xl ${kpi.color} flex items-center justify-center mb-3`}>
                {kpi.icon}
              </div>
              <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow p-4 mb-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par nom, email, entité..."
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter size={14} className="text-navy-400 shrink-0" />
              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value as StaffRole | 'all')}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
              >
                <option value="all">Tous les rôles</option>
                {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as StaffStatus | 'all')}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
              >
                <option value="all">Tous les statuts</option>
                {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <RefreshCw size={22} className="animate-spin text-primary-500" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mb-4">
                <Users size={24} className="text-navy-400" />
              </div>
              <p className="text-sm font-600 text-navy-700">Aucun membre trouvé</p>
              <p className="text-xs text-navy-400 mt-1">Modifiez vos filtres ou ajoutez un membre.</p>
              {canManage && (
                <button
                  onClick={() => setShowAddModal(true)}
                  className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                >
                  <UserPlus size={14} />
                  Ajouter
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-navy-100 bg-navy-50/50">
                    <th className="text-left px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wider">Membre</th>
                    <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wider hidden md:table-cell">Contact</th>
                    <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wider">Rôle</th>
                    <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wider hidden lg:table-cell">Entité</th>
                    <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wider">Statut</th>
                    <th className="text-left px-4 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wider hidden sm:table-cell">Permissions</th>
                    <th className="text-right px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-50">
                  {filtered.map((staff) => {
                    const roleConf = getRoleConfig(staff.role);
                    const statusConf = getStatusConfig(staff.status);
                    const permCount = countPermissions(staff);
                    return (
                      <tr key={staff.id} className="hover:bg-navy-50/40 transition-colors">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full gradient-orange flex items-center justify-center text-white text-sm font-700 shrink-0">
                              {staff.full_name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="text-sm font-600 text-navy-800">{staff.full_name}</p>
                              <p className="text-xs text-navy-400">{staff.position}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 hidden md:table-cell">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 text-xs text-navy-500">
                              <Mail size={11} className="shrink-0" />
                              <span className="truncate max-w-[160px]">{staff.email}</span>
                            </div>
                            {staff.phone && (
                              <div className="flex items-center gap-1.5 text-xs text-navy-400">
                                <Phone size={11} className="shrink-0" />
                                <span>{staff.phone}</span>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-600 ${roleConf.color}`}>
                            {roleConf.label}
                          </span>
                        </td>
                        <td className="px-4 py-4 hidden lg:table-cell">
                          <div className="flex items-center gap-1.5 text-xs text-navy-600">
                            <Building2 size={12} className="text-navy-400 shrink-0" />
                            <span className="truncate max-w-[140px]">{staff.entity_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-600 ${statusConf.color}`}>
                            {statusConf.label}
                          </span>
                        </td>
                        <td className="px-4 py-4 hidden sm:table-cell">
                          <button
                            onClick={() => setPermStaff(staff)}
                            className="flex items-center gap-1.5 text-xs text-primary-600 hover:text-primary-700 font-600 transition-colors"
                          >
                            <Shield size={12} />
                            {permCount}/{PERMISSIONS.length}
                          </button>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setPermStaff(staff)}
                              className="p-2 rounded-lg hover:bg-primary-50 text-primary-500 transition-colors"
                              title="Voir les permissions"
                            >
                              <Shield size={15} />
                            </button>
                            {canManage && (
                              <>
                                <button
                                  onClick={() => setEditStaff(staff)}
                                  className="p-2 rounded-lg hover:bg-blue-50 text-blue-500 transition-colors"
                                  title="Modifier"
                                >
                                  <Edit2 size={15} />
                                </button>
                                <button
                                  onClick={() => setDeleteStaff(staff)}
                                  className="p-2 rounded-lg hover:bg-red-50 text-red-500 transition-colors"
                                  title="Supprimer"
                                >
                                  <Trash2 size={15} />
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
          )}
        </div>

        {/* Result count */}
        {!loading && filtered.length > 0 && (
          <p className="text-xs text-navy-400 mt-3 text-right">{filtered.length} résultat{filtered.length > 1 ? 's' : ''}</p>
        )}
      </main>

      {/* Modals */}
      {showAddModal && (
        <StaffFormModal onClose={() => setShowAddModal(false)} onSuccess={fetchStaff} />
      )}
      {editStaff && (
        <StaffFormModal editStaff={editStaff} onClose={() => setEditStaff(null)} onSuccess={fetchStaff} />
      )}
      {deleteStaff && (
        <DeleteModal staff={deleteStaff} onClose={() => setDeleteStaff(null)} onSuccess={fetchStaff} />
      )}
      {permStaff && (
        <PermDetailPanel staff={permStaff} onClose={() => setPermStaff(null)} />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
