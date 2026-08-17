'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import {
  User, Phone, Mail, MapPin, Shield, Building2,
  Search, Save, ChevronDown, ChevronUp,
  AlertCircle, CheckCircle2, Edit2, X, Check
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type StaffRole = 'federation' | 'ligue' | 'club';
type StaffStatus = 'actif' | 'inactif' | 'suspendu';

interface StaffProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: StaffRole;
  position: string;
  entity_name: string;
  status: StaffStatus;
  address: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  emergency_contact_relation: string;
  perm_manage_athletes: boolean;
  perm_manage_competitions: boolean;
  perm_manage_grades: boolean;
  perm_manage_formations: boolean;
  perm_manage_clubs: boolean;
  perm_manage_staff: boolean;
  perm_view_reports: boolean;
  perm_export_data: boolean;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_CONFIG: Record<StaffRole, { label: string; color: string }> = {
  federation: { label: 'Fédération', color: 'bg-primary-100 text-primary-700 border border-primary-200' },
  ligue: { label: 'Ligue', color: 'bg-blue-100 text-blue-700 border border-blue-200' },
  club: { label: 'Club', color: 'bg-secondary-100 text-secondary-700 border border-secondary-200' },
};

const STATUS_CONFIG: Record<StaffStatus, { label: string; color: string }> = {
  actif: { label: 'Actif', color: 'bg-green-100 text-green-700 border border-green-200' },
  inactif: { label: 'Inactif', color: 'bg-navy-100 text-navy-500 border border-navy-200' },
  suspendu: { label: 'Suspendu', color: 'bg-red-100 text-red-600 border border-red-200' },
};

const PERMISSIONS: { key: keyof Pick<StaffProfile, 'perm_manage_athletes' | 'perm_manage_competitions' | 'perm_manage_grades' | 'perm_manage_formations' | 'perm_manage_clubs' | 'perm_manage_staff' | 'perm_view_reports' | 'perm_export_data'>; label: string }[] = [
  { key: 'perm_manage_athletes', label: 'Gérer les athlètes' },
  { key: 'perm_manage_competitions', label: 'Gérer les compétitions' },
  { key: 'perm_manage_grades', label: 'Gérer les grades' },
  { key: 'perm_manage_formations', label: 'Gérer les formations' },
  { key: 'perm_manage_clubs', label: 'Gérer les clubs' },
  { key: 'perm_manage_staff', label: 'Gérer le staff' },
  { key: 'perm_view_reports', label: 'Voir les rapports' },
  { key: 'perm_export_data', label: 'Exporter les données' },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function StaffProfilePage() {
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const { role, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();

  const [searchQuery, setSearchQuery] = useState('');
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [selectedStaff, setSelectedStaff] = useState<StaffProfile | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Partial<StaffProfile>>({});
  const [editMode, setEditMode] = useState(false);

  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    contact: true,
    emergency: true,
    affiliation: true,
    permissions: true,
  });

  const canEdit = isSuperAdmin || role === 'federation' || role === 'ligue';

  // ─── Fetch staff list ────────────────────────────────────────────────────────

  const fetchStaff = useCallback(async (query: string) => {
    setLoadingList(true);
    try {
      let q = supabase
        .from('federation_staff')
        .select('*')
        .order('full_name');

      if (query.trim()) {
        q = q.or(`full_name.ilike.%${query}%,email.ilike.%${query}%,entity_name.ilike.%${query}%`);
      }

      const { data, error } = await q.limit(50);
      if (error) throw error;
      setStaffList((data as StaffProfile[]) || []);
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du chargement du staff');
    } finally {
      setLoadingList(false);
    }
  }, [supabase, toastError]);

  useEffect(() => {
    fetchStaff('');
  }, [fetchStaff]);

  // ─── Select staff member ─────────────────────────────────────────────────────

  const selectStaff = (staff: StaffProfile) => {
    setSelectedStaff(staff);
    setForm(staff);
    setEditMode(false);
  };

  // ─── Save profile ────────────────────────────────────────────────────────────

  const saveProfile = async () => {
    if (!selectedStaff) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update({
          full_name: form.full_name,
          phone: form.phone,
          email: form.email,
          position: form.position,
          entity_name: form.entity_name,
          role: form.role,
          status: form.status,
          address: form.address,
          emergency_contact_name: form.emergency_contact_name,
          emergency_contact_phone: form.emergency_contact_phone,
          emergency_contact_relation: form.emergency_contact_relation,
          perm_manage_athletes: form.perm_manage_athletes,
          perm_manage_competitions: form.perm_manage_competitions,
          perm_manage_grades: form.perm_manage_grades,
          perm_manage_formations: form.perm_manage_formations,
          perm_manage_clubs: form.perm_manage_clubs,
          perm_manage_staff: form.perm_manage_staff,
          perm_view_reports: form.perm_view_reports,
          perm_export_data: form.perm_export_data,
          updated_at: new Date().toISOString(),
        })
        .eq('id', selectedStaff.id);
      if (error) throw error;
      const updated = { ...selectedStaff, ...form } as StaffProfile;
      setSelectedStaff(updated);
      setStaffList((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setEditMode(false);
      toastSuccess('Profil mis à jour avec succès');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const toggleSection = (key: string) =>
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-800 text-navy-900 flex items-center gap-2">
            <Shield size={24} className="text-primary-600" />
            Profils Staff
          </h1>
          <p className="text-navy-500 mt-1 text-sm">
            Gérez les informations de contact, contacts d&apos;urgence et affiliations du staff fédéral.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ── Left: Staff List ── */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
              <div className="p-4 border-b border-navy-100">
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher un membre du staff..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      fetchStaff(e.target.value);
                    }}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>
              <div className="overflow-y-auto max-h-[600px]">
                {loadingList ? (
                  <div className="p-6 text-center text-navy-400 text-sm">Chargement...</div>
                ) : staffList.length === 0 ? (
                  <div className="p-6 text-center text-navy-400 text-sm">Aucun membre du staff trouvé</div>
                ) : (
                  staffList.map((staff) => {
                    const roleConf = ROLE_CONFIG[staff.role] ?? ROLE_CONFIG.club;
                    const statusConf = STATUS_CONFIG[staff.status] ?? STATUS_CONFIG.actif;
                    return (
                      <button
                        key={staff.id}
                        onClick={() => selectStaff(staff)}
                        className={`w-full text-left px-4 py-3 border-b border-navy-50 hover:bg-primary-50 transition-colors ${
                          selectedStaff?.id === staff.id ? 'bg-primary-50 border-l-2 border-l-primary-500' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-600 text-navy-800 truncate">{staff.full_name}</p>
                            <p className="text-xs text-navy-400 truncate">{staff.position} · {staff.entity_name}</p>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded ${roleConf.color}`}>
                              {roleConf.label}
                            </span>
                            <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded ${statusConf.color}`}>
                              {statusConf.label}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* ── Right: Profile Detail ── */}
          <div className="lg:col-span-2 space-y-4">
            {!selectedStaff ? (
              <div className="bg-white rounded-xl border border-navy-200 card-shadow p-12 text-center">
                <Shield size={40} className="mx-auto text-navy-300 mb-3" />
                <p className="text-navy-500 font-500">Sélectionnez un membre du staff pour voir son profil</p>
              </div>
            ) : (
              <>
                {/* Profile Header */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-full gradient-orange flex items-center justify-center shrink-0">
                        <User size={24} className="text-white" />
                      </div>
                      <div>
                        <h2 className="text-lg font-700 text-navy-900">{selectedStaff.full_name}</h2>
                        <p className="text-sm text-navy-500">{selectedStaff.position}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className={`text-xs font-600 px-2 py-0.5 rounded ${ROLE_CONFIG[selectedStaff.role]?.color}`}>
                            {ROLE_CONFIG[selectedStaff.role]?.label}
                          </span>
                          <span className={`text-xs font-600 px-2 py-0.5 rounded ${STATUS_CONFIG[selectedStaff.status]?.color}`}>
                            {STATUS_CONFIG[selectedStaff.status]?.label}
                          </span>
                        </div>
                      </div>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-2">
                        {editMode ? (
                          <>
                            <button
                              onClick={() => { setEditMode(false); setForm(selectedStaff); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-colors"
                            >
                              <X size={14} /> Annuler
                            </button>
                            <button
                              onClick={saveProfile}
                              disabled={saving}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity disabled:opacity-60"
                            >
                              <Save size={14} /> {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => setEditMode(true)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary-300 text-primary-600 text-sm font-600 hover:bg-primary-50 transition-colors"
                          >
                            <Edit2 size={14} /> Modifier
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Contact Info ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('contact')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Phone size={16} className="text-primary-500" />
                      Informations de contact
                    </div>
                    {expandedSections.contact ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.contact && (
                    <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-navy-100">
                      {[
                        { label: 'Nom complet', key: 'full_name', icon: User },
                        { label: 'Téléphone', key: 'phone', icon: Phone },
                        { label: 'Email', key: 'email', icon: Mail },
                        { label: 'Adresse', key: 'address', icon: MapPin },
                        { label: 'Poste', key: 'position', icon: Shield },
                      ].map(({ label, key, icon: Icon }) => (
                        <div key={key} className="mt-4">
                          <label className="block text-xs font-600 text-navy-500 mb-1 flex items-center gap-1">
                            <Icon size={12} /> {label}
                          </label>
                          {editMode ? (
                            <input
                              type="text"
                              value={(form as any)[key] ?? ''}
                              onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                            />
                          ) : (
                            <p className="text-sm text-navy-800 py-2 px-3 bg-navy-50 rounded-lg">
                              {(selectedStaff as any)[key] || <span className="text-navy-400 italic">Non renseigné</span>}
                            </p>
                          )}
                        </div>
                      ))}
                      {/* Status */}
                      <div className="mt-4">
                        <label className="block text-xs font-600 text-navy-500 mb-1 flex items-center gap-1">
                          <CheckCircle2 size={12} /> Statut
                        </label>
                        {editMode ? (
                          <select
                            value={form.status ?? 'actif'}
                            onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as StaffStatus }))}
                            className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                          >
                            {Object.entries(STATUS_CONFIG).map(([val, cfg]) => (
                              <option key={val} value={val}>{cfg.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-block text-xs font-600 px-2 py-1 rounded ${STATUS_CONFIG[selectedStaff.status]?.color}`}>
                            {STATUS_CONFIG[selectedStaff.status]?.label}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* ── Emergency Contact ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('emergency')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <AlertCircle size={16} className="text-red-500" />
                      Contact d&apos;urgence
                    </div>
                    {expandedSections.emergency ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.emergency && (
                    <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-navy-100">
                      {[
                        { label: 'Nom', key: 'emergency_contact_name' },
                        { label: 'Téléphone', key: 'emergency_contact_phone' },
                        { label: 'Relation', key: 'emergency_contact_relation' },
                      ].map(({ label, key }) => (
                        <div key={key} className="mt-4">
                          <label className="block text-xs font-600 text-navy-500 mb-1">{label}</label>
                          {editMode ? (
                            <input
                              type="text"
                              value={(form as any)[key] ?? ''}
                              onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                            />
                          ) : (
                            <p className="text-sm text-navy-800 py-2 px-3 bg-navy-50 rounded-lg">
                              {(selectedStaff as any)[key] || <span className="text-navy-400 italic">Non renseigné</span>}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── Club Affiliation ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('affiliation')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Building2 size={16} className="text-secondary-500" />
                      Affiliation
                    </div>
                    {expandedSections.affiliation ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.affiliation && (
                    <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-navy-100">
                      {[
                        { label: 'Entité / Club', key: 'entity_name', icon: Building2 },
                      ].map(({ label, key, icon: Icon }) => (
                        <div key={key} className="mt-4">
                          <label className="block text-xs font-600 text-navy-500 mb-1 flex items-center gap-1">
                            <Icon size={12} /> {label}
                          </label>
                          {editMode ? (
                            <input
                              type="text"
                              value={(form as any)[key] ?? ''}
                              onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                            />
                          ) : (
                            <p className="text-sm text-navy-800 py-2 px-3 bg-navy-50 rounded-lg">
                              {(selectedStaff as any)[key] || <span className="text-navy-400 italic">Non renseigné</span>}
                            </p>
                          )}
                        </div>
                      ))}
                      {/* Role */}
                      <div className="mt-4">
                        <label className="block text-xs font-600 text-navy-500 mb-1 flex items-center gap-1">
                          <Shield size={12} /> Rôle
                        </label>
                        {editMode ? (
                          <select
                            value={form.role ?? 'club'}
                            onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value as StaffRole }))}
                            className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                          >
                            {Object.entries(ROLE_CONFIG).map(([val, cfg]) => (
                              <option key={val} value={val}>{cfg.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-block text-xs font-600 px-2 py-1 rounded ${ROLE_CONFIG[selectedStaff.role]?.color}`}>
                            {ROLE_CONFIG[selectedStaff.role]?.label}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* ── Permissions ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('permissions')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Check size={16} className="text-green-500" />
                      Permissions
                    </div>
                    {expandedSections.permissions ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.permissions && (
                    <div className="px-5 pb-5 border-t border-navy-100">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                        {PERMISSIONS.map(({ key, label }) => (
                          <div key={key} className="flex items-center gap-3">
                            {editMode ? (
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={(form as any)[key] ?? false}
                                  onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.checked }))}
                                  className="w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-300"
                                />
                                <span className="text-sm text-navy-700">{label}</span>
                              </label>
                            ) : (
                              <div className="flex items-center gap-2">
                                <div className={`w-4 h-4 rounded flex items-center justify-center ${(selectedStaff as any)[key] ? 'bg-green-100' : 'bg-navy-100'}`}>
                                  {(selectedStaff as any)[key] ? (
                                    <Check size={10} className="text-green-600" />
                                  ) : (
                                    <X size={10} className="text-navy-400" />
                                  )}
                                </div>
                                <span className={`text-sm ${(selectedStaff as any)[key] ? 'text-navy-800 font-500' : 'text-navy-400'}`}>
                                  {label}
                                </span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
