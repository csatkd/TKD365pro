'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'wouter';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import type { FederationRole } from '@/contexts/AuthContext';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { Crown, Shield, Users, UserCog, Lock, RefreshCw, Plus, Edit2, Save, X, Search, CheckCircle2, Ban, Key, UserCheck, UserX, Layers, Settings, AlertCircle,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'athletes' | 'coaches' | 'profiles' | 'roles' | 'access';

interface AthleteProfile {
  id: string;
  fullName: string;
  email: string;
  tkdCode: string | null;
  phone: string | null;
  clubId: string | null;
  clubName: string | null;
  ligueId: string | null;
  grade: string | null;
  weight: number | null;
  birthDate: string | null;
  gender: string | null;
  isActive: boolean;
  createdAt: string;
}

interface CoachProfile {
  id: string;
  fullName: string;
  email: string;
  tkdCode: string | null;
  phone: string | null;
  clubId: string | null;
  clubName: string | null;
  grade: string | null;
  licenseNumber: string | null;
  isActive: boolean;
  createdAt: string;
}

interface UserProfile {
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
  createdAt: string;
}

interface RolePermission {
  id: string;
  role: FederationRole;
  can_manage_users: boolean;
  can_manage_events: boolean;
  can_manage_competitions: boolean;
  can_manage_grades: boolean;
  can_manage_athletes: boolean;
  can_manage_clubs: boolean;
  can_manage_formations: boolean;
  can_manage_documents: boolean;
  can_view_reports: boolean;
  can_export_data: boolean;
  can_send_notifications: boolean;
  can_manage_designations: boolean;
}

interface ModuleAccess {
  module: string;
  label: string;
  icon: string;
  roles: Record<FederationRole, boolean>;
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

const GRADES = ['Blanc', 'Jaune', 'Vert', 'Bleu', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan', '7e Dan', '8e Dan', '9e Dan'];

const PERMISSION_KEYS: { key: keyof Omit<RolePermission, 'id' | 'role'>; label: string; category: string }[] = [
  { key: 'can_manage_users', label: 'Gérer les utilisateurs', category: 'Administration' },
  { key: 'can_manage_clubs', label: 'Gérer les clubs & ligues', category: 'Administration' },
  { key: 'can_send_notifications', label: 'Envoyer des notifications', category: 'Administration' },
  { key: 'can_manage_events', label: 'Gérer les événements', category: 'Compétitions' },
  { key: 'can_manage_competitions', label: 'Gérer les compétitions', category: 'Compétitions' },
  { key: 'can_manage_designations', label: 'Gérer les désignations', category: 'Compétitions' },
  { key: 'can_manage_athletes', label: 'Gérer les athlètes', category: 'Athlètes & Grades' },
  { key: 'can_manage_grades', label: 'Gérer les grades', category: 'Athlètes & Grades' },
  { key: 'can_manage_formations', label: 'Gérer les formations', category: 'Athlètes & Grades' },
  { key: 'can_manage_documents', label: 'Gérer les documents', category: 'Données' },
  { key: 'can_view_reports', label: 'Voir les rapports', category: 'Données' },
  { key: 'can_export_data', label: 'Exporter les données', category: 'Données' },
];

const MODULES_ACCESS = [
  { key: 'competitions', label: 'Compétitions', icon: '🏆', href: '/competitions' },
  { key: 'clubs', label: 'Clubs & Ligues', icon: '🏛️', href: '/clubs' },
  { key: 'athletes', label: 'Athlètes', icon: '🥋', href: '/athletes' },
  { key: 'grades', label: 'Grades', icon: '🎖️', href: '/grades' },
  { key: 'formations', label: 'Formations', icon: '📚', href: '/formations' },
  { key: 'events', label: 'Événements', icon: '📅', href: '/events' },
  { key: 'reports', label: 'Rapports', icon: '📊', href: '/reports' },
  { key: 'documents', label: 'Documents', icon: '📄', href: '/documents-repository' },
  { key: 'messaging', label: 'Messagerie', icon: '💬', href: '/messaging' },
  { key: 'designations', label: 'Désignations', icon: '📋', href: '/designations' },
  { key: 'audit', label: 'Journal Audit', icon: '🔍', href: '/admin-audit-trail' },
  { key: 'settings', label: 'Paramètres', icon: '⚙️', href: '/settings' },
];

function getRoleConfig(role: FederationRole) {
  return ROLE_OPTIONS.find((r) => r.value === role) || ROLE_OPTIONS[ROLE_OPTIONS.length - 1];
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── Toggle Component ─────────────────────────────────────────────────────────

function Toggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      onClick={() => !disabled && onChange(!value)}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus:outline-none ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${value ? 'bg-primary-500' : 'bg-navy-200'}`}
    >
      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ${value ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
    </button>
  );
}

// ─── Athlete Form Modal ───────────────────────────────────────────────────────

interface AthleteModalProps {
  athlete: AthleteProfile | null;
  onClose: () => void;
  onSaved: () => void;
}

function AthleteModal({ athlete, onClose, onSaved }: AthleteModalProps) {
  const supabase = createClient();
  const { success, error, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const isEdit = !!athlete;
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [form, setForm] = useState({
    fullName: athlete?.fullName || '',
    email: athlete?.email || '',
    phone: athlete?.phone || '',
    grade: athlete?.grade || '',
    weight: athlete?.weight?.toString() || '',
    birthDate: athlete?.birthDate || '',
    gender: athlete?.gender || 'M',
    isActive: athlete?.isActive ?? true,
  });

  const setField = (key: string, value: string | boolean) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((fe) => ({ ...fe, [key]: '' }));
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.fullName.trim()) errs.fullName = 'Le nom complet est requis.';
    if (!form.email.trim()) errs.email = "L'email est requis.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Format d\'email invalide.';
    if (form.weight && (isNaN(parseFloat(form.weight)) || parseFloat(form.weight) < 20 || parseFloat(form.weight) > 200)) {
      errs.weight = 'Le poids doit être entre 20 et 200 kg.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) {
      error('Veuillez corriger les erreurs dans le formulaire.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        full_name: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || null,
        birth_date: form.birthDate || null,
        is_active: form.isActive,
        updated_at: new Date().toISOString(),
      };

      if (isEdit) {
        const { error: err } = await supabase.from('user_profiles').update(payload).eq('id', athlete.id);
        if (err) throw err;
        success('Profil athlète mis à jour');
      } else {
        const { error: err } = await supabase.from('user_profiles').insert({
          ...payload,
          role: 'athlete',
          created_at: new Date().toISOString(),
        });
        if (err) throw err;
        success('Athlète créé avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 700);
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (field: string) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 transition-all ${
      fieldErrors[field] ? 'border-red-400 focus:ring-red-100 bg-red-50' : 'border-navy-200 focus:ring-primary-300'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-navy-100 flex items-center justify-center">
              <Users size={15} className="text-navy-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{isEdit ? 'Modifier l\'athlète' : 'Créer un athlète'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
              <input value={form.fullName} onChange={(e) => setField('fullName', e.target.value)}
                placeholder="Prénom Nom" className={inputClass('fullName')} />
              {fieldErrors.fullName && <p className="text-xs text-red-600 mt-1">{fieldErrors.fullName}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Email <span className="text-red-500">*</span></label>
              <input type="email" value={form.email} onChange={(e) => setField('email', e.target.value)}
                placeholder="athlete@exemple.ci" className={inputClass('email')} />
              {fieldErrors.email && <p className="text-xs text-red-600 mt-1">{fieldErrors.email}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Téléphone</label>
              <input value={form.phone} onChange={(e) => setField('phone', e.target.value)}
                placeholder="+225 XX XX XX XX XX" className={inputClass('phone')} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Grade</label>
              <select value={form.grade} onChange={(e) => setField('grade', e.target.value)}
                className={inputClass('grade')}>
                <option value="">— Sélectionner —</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Poids (kg)</label>
              <input type="number" value={form.weight} onChange={(e) => setField('weight', e.target.value)}
                placeholder="68" className={inputClass('weight')} />
              {fieldErrors.weight && <p className="text-xs text-red-600 mt-1">{fieldErrors.weight}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Date de naissance</label>
              <input type="date" value={form.birthDate} onChange={(e) => setField('birthDate', e.target.value)}
                className={inputClass('birthDate')} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Genre</label>
              <select value={form.gender} onChange={(e) => setField('gender', e.target.value)}
                className={inputClass('gender')}>
                <option value="M">Masculin</option>
                <option value="F">Féminin</option>
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between p-3 bg-navy-50 rounded-xl">
            <div>
              <p className="text-sm font-600 text-navy-700">Compte actif</p>
              <p className="text-xs text-navy-400">Désactiver bloque l'accès</p>
            </div>
            <Toggle value={form.isActive} onChange={(v) => setField('isActive', v)} />
          </div>
        </div>
        <div className="flex gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement...' : isEdit ? 'Mettre à jour' : 'Créer'}
          </button>
        </div>
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    </div>
  );
}

// ─── Coach Form Modal ─────────────────────────────────────────────────────────

interface CoachModalProps {
  coach: CoachProfile | null;
  onClose: () => void;
  onSaved: () => void;
}

function CoachModal({ coach, onClose, onSaved }: CoachModalProps) {
  const supabase = createClient();
  const { success, error, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const isEdit = !!coach;
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [form, setForm] = useState({
    fullName: coach?.fullName || '',
    email: coach?.email || '',
    phone: coach?.phone || '',
    grade: coach?.grade || '',
    licenseNumber: coach?.licenseNumber || '',
    isActive: coach?.isActive ?? true,
  });

  const setField = (key: string, value: string | boolean) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((fe) => ({ ...fe, [key]: '' }));
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.fullName.trim()) errs.fullName = 'Le nom complet est requis.';
    if (!form.email.trim()) errs.email = "L'email est requis.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Format d\'email invalide.';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) {
      error('Veuillez corriger les erreurs dans le formulaire.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        full_name: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || null,
        is_active: form.isActive,
        updated_at: new Date().toISOString(),
      };

      if (isEdit) {
        const { error: err } = await supabase.from('user_profiles').update(payload).eq('id', coach.id);
        if (err) throw err;
        success('Profil coach mis à jour');
      } else {
        const { error: err } = await supabase.from('user_profiles').insert({
          ...payload,
          role: 'coach',
          created_at: new Date().toISOString(),
        });
        if (err) throw err;
        success('Coach créé avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 700);
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (field: string) =>
    `w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 transition-all ${
      fieldErrors[field] ? 'border-red-400 focus:ring-red-100 bg-red-50' : 'border-navy-200 focus:ring-primary-300'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center">
              <UserCog size={15} className="text-purple-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{isEdit ? 'Modifier le coach' : 'Créer un coach'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
              <input value={form.fullName} onChange={(e) => setField('fullName', e.target.value)}
                placeholder="Prénom Nom" className={inputClass('fullName')} />
              {fieldErrors.fullName && <p className="text-xs text-red-600 mt-1">{fieldErrors.fullName}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Email <span className="text-red-500">*</span></label>
              <input type="email" value={form.email} onChange={(e) => setField('email', e.target.value)}
                placeholder="coach@exemple.ci" className={inputClass('email')} />
              {fieldErrors.email && <p className="text-xs text-red-600 mt-1">{fieldErrors.email}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Téléphone</label>
              <input value={form.phone} onChange={(e) => setField('phone', e.target.value)}
                placeholder="+225 XX XX XX XX XX" className={inputClass('phone')} />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Grade</label>
              <select value={form.grade} onChange={(e) => setField('grade', e.target.value)}
                className={inputClass('grade')}>
                <option value="">— Sélectionner —</option>
                {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">N° Licence</label>
              <input value={form.licenseNumber} onChange={(e) => setField('licenseNumber', e.target.value)}
                placeholder="LIC-2024-001" className={`${inputClass('licenseNumber')} font-mono`} />
            </div>
          </div>
          <div className="flex items-center justify-between p-3 bg-navy-50 rounded-xl">
            <div>
              <p className="text-sm font-600 text-navy-700">Compte actif</p>
              <p className="text-xs text-navy-400">Désactiver bloque l'accès</p>
            </div>
            <Toggle value={form.isActive} onChange={(v) => setField('isActive', v)} />
          </div>
        </div>
        <div className="flex gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement...' : isEdit ? 'Mettre à jour' : 'Créer'}
          </button>
        </div>
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    </div>
  );
}

// ─── Profile Edit Modal ───────────────────────────────────────────────────────

interface ProfileModalProps {
  user: UserProfile;
  onClose: () => void;
  onSaved: () => void;
}

function ProfileModal({ user, onClose, onSaved }: ProfileModalProps) {
  const supabase = createClient();
  const { success, error, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    fullName: user.fullName,
    role: user.role,
    phone: user.phone || '',
    isActive: user.isActive,
    isSuperAdmin: user.isSuperAdmin,
  });

  const handleSave = async () => {
    if (!form.fullName.trim()) { error('Le nom est requis.'); return; }
    setSaving(true);
    try {
      const { error: err } = await supabase.from('user_profiles').update({
        full_name: form.fullName.trim(),
        role: form.role,
        phone: form.phone.trim() || null,
        is_active: form.isActive,
        is_super_admin: form.isSuperAdmin,
        updated_at: new Date().toISOString(),
      }).eq('id', user.id);
      if (err) throw err;
      success('Profil mis à jour avec succès');
      setTimeout(() => { onSaved(); onClose(); }, 700);
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <UserCog size={15} className="text-blue-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">Modifier le profil</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3 p-3 bg-navy-50 rounded-xl">
            <div className="w-9 h-9 rounded-full gradient-orange flex items-center justify-center text-white text-sm font-700 shrink-0">
              {user.fullName?.charAt(0)?.toUpperCase() || '?'}
            </div>
            <div>
              <p className="text-sm font-600 text-navy-800">{user.fullName}</p>
              <p className="text-xs text-navy-400">{user.email}</p>
              {user.tkdCode && <p className="text-xs font-mono text-navy-500">{user.tkdCode}</p>}
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom complet</label>
            <input value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-700 mb-1.5">Rôle</label>
            <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as FederationRole }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
              {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-700 mb-1.5">Téléphone</label>
            <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="+225 XX XX XX XX XX" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
          </div>
          <div className="flex items-center justify-between p-3 bg-navy-50 rounded-xl">
            <div>
              <p className="text-sm font-600 text-navy-700">Compte actif</p>
              <p className="text-xs text-navy-400">Désactiver bloque l'accès</p>
            </div>
            <Toggle value={form.isActive} onChange={(v) => setForm((f) => ({ ...f, isActive: v }))} />
          </div>
          <div className="flex items-center justify-between p-3 bg-amber-50 border border-amber-200 rounded-xl">
            <div>
              <p className="text-sm font-600 text-amber-800">Super Administrateur</p>
              <p className="text-xs text-amber-600">Accès total à toutes les fonctionnalités</p>
            </div>
            <Toggle value={form.isSuperAdmin} onChange={(v) => setForm((f) => ({ ...f, isSuperAdmin: v }))} />
          </div>
        </div>
        <div className="flex gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminHubPage() {
  const { isSuperAdmin, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabKey>('athletes');
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState<FederationRole | 'all'>('all');

  // Athletes
  const [athletes, setAthletes] = useState<AthleteProfile[]>([]);
  const [loadingAthletes, setLoadingAthletes] = useState(false);
  const [athleteModal, setAthleteModal] = useState<AthleteProfile | null | 'new'>('new' as any);

  // Coaches
  const [coaches, setCoaches] = useState<CoachProfile[]>([]);
  const [loadingCoaches, setLoadingCoaches] = useState(false);
  const [coachModal, setCoachModal] = useState<CoachProfile | null | 'new'>('new' as any);

  // Profiles
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [profileModal, setProfileModal] = useState<UserProfile | null>(null);

  // Roles / Permissions
  const [permissions, setPermissions] = useState<RolePermission[]>([]);
  const [editedPerms, setEditedPerms] = useState<Record<string, Partial<RolePermission>>>({});
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [savingRole, setSavingRole] = useState<string | null>(null);

  // Modal open states
  const [showAthleteModal, setShowAthleteModal] = useState(false);
  const [showCoachModal, setShowCoachModal] = useState(false);
  const [editAthleteTarget, setEditAthleteTarget] = useState<AthleteProfile | null>(null);
  const [editCoachTarget, setEditCoachTarget] = useState<CoachProfile | null>(null);

  // ── Fetch athletes ──
  const fetchAthletes = useCallback(async () => {
    setLoadingAthletes(true);
    try {
      const { data, error: err } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, phone, club_id, ligue_id, is_active, created_at, birth_date')
        .eq('role', 'athlete')
        .order('full_name');
      if (err) throw err;
      setAthletes((data || []).map((d: any) => ({
        id: d.id, email: d.email, fullName: d.full_name, tkdCode: d.tkd_code,
        phone: d.phone, clubId: d.club_id, clubName: null, ligueId: d.ligue_id,
        grade: d.grade, weight: d.weight, birthDate: d.birth_date, gender: d.gender,
        isActive: d.is_active, createdAt: d.created_at,
      })));
    } catch (e: any) {
      error(e?.message || 'Erreur chargement athlètes');
    } finally {
      setLoadingAthletes(false);
    }
  }, []);

  // ── Fetch coaches ──
  const fetchCoaches = useCallback(async () => {
    setLoadingCoaches(true);
    try {
      const { data, error: err } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, phone, club_id, is_active, created_at')
        .eq('role', 'coach')
        .order('full_name');
      if (err) throw err;
      setCoaches((data || []).map((d: any) => ({
        id: d.id, email: d.email, fullName: d.full_name, tkdCode: d.tkd_code,
        phone: d.phone, clubId: d.club_id, clubName: null, grade: d.grade,
        licenseNumber: null, isActive: d.is_active, createdAt: d.created_at,
      })));
    } catch (e: any) {
      error(e?.message || 'Erreur chargement coachs');
    } finally {
      setLoadingCoaches(false);
    }
  }, []);

  // ── Fetch profiles ──
  const fetchProfiles = useCallback(async () => {
    setLoadingProfiles(true);
    try {
      const { data, error: err } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, phone, club_id, ligue_id, is_active, is_super_admin, created_at')
        .order('full_name');
      if (err) throw err;
      setProfiles((data || []).map((d: any) => ({
        id: d.id, email: d.email, fullName: d.full_name, tkdCode: d.tkd_code,
        role: d.role, phone: d.phone, clubId: d.club_id, ligueId: d.ligue_id,
        isActive: d.is_active, isSuperAdmin: d.is_super_admin || false, createdAt: d.created_at,
      })));
    } catch (e: any) {
      error(e?.message || 'Erreur chargement profils');
    } finally {
      setLoadingProfiles(false);
    }
  }, []);

  // ── Fetch permissions ──
  const fetchPermissions = useCallback(async () => {
    setLoadingPerms(true);
    try {
      const { data, error: err } = await supabase.from('role_permissions').select('*').order('role');
      if (err) throw err;
      setPermissions(data || []);
    } catch (e: any) {
      error(e?.message || 'Erreur chargement permissions');
    } finally {
      setLoadingPerms(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'athletes') fetchAthletes();
    else if (activeTab === 'coaches') fetchCoaches();
    else if (activeTab === 'profiles') fetchProfiles();
    else if (activeTab === 'roles' || activeTab === 'access') fetchPermissions();
  }, [activeTab]);

  // ── Toggle user status ──
  const toggleUserStatus = async (id: string, current: boolean) => {
    try {
      const { error: err } = await supabase.from('user_profiles').update({ is_active: !current }).eq('id', id);
      if (err) throw err;
      success(current ? 'Compte désactivé' : 'Compte activé');
      if (activeTab === 'athletes') fetchAthletes();
      else if (activeTab === 'coaches') fetchCoaches();
      else fetchProfiles();
    } catch (e: any) {
      error(e?.message || 'Erreur');
    }
  };

  // ── Save role permission ──
  const saveRolePerm = async (roleId: string) => {
    const edits = editedPerms[roleId];
    if (!edits) return;
    setSavingRole(roleId);
    try {
      const { error: err } = await supabase.from('role_permissions').update(edits).eq('id', roleId);
      if (err) throw err;
      success('Permissions mises à jour');
      setEditedPerms((prev) => { const n = { ...prev }; delete n[roleId]; return n; });
      fetchPermissions();
    } catch (e: any) {
      error(e?.message || 'Erreur sauvegarde');
    } finally {
      setSavingRole(null);
    }
  };

  const updatePerm = (roleId: string, key: keyof Omit<RolePermission, 'id' | 'role'>, value: boolean) => {
    setEditedPerms((prev) => ({
      ...prev,
      [roleId]: { ...(prev[roleId] || {}), [key]: value },
    }));
  };

  const getPermValue = (perm: RolePermission, key: keyof Omit<RolePermission, 'id' | 'role'>): boolean => {
    const edited = editedPerms[perm.id];
    if (edited && key in edited) return edited[key] as boolean;
    return perm[key] as boolean;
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
          <p className="text-sm text-navy-500 text-center max-w-sm">
            Ce panneau est exclusivement accessible au Super Administrateur.
          </p>
        </main>
      </div>
    );
  }

  // ── Filtered data ──
  const filteredAthletes = athletes.filter((a) => {
    const q = search.toLowerCase();
    return !q || a.fullName.toLowerCase().includes(q) || a.email.toLowerCase().includes(q) || (a.tkdCode || '').toLowerCase().includes(q);
  });

  const filteredCoaches = coaches.filter((c) => {
    const q = search.toLowerCase();
    return !q || c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
  });

  const filteredProfiles = profiles.filter((p) => {
    const q = search.toLowerCase();
    const matchSearch = !q || p.fullName.toLowerCase().includes(q) || p.email.toLowerCase().includes(q) || (p.tkdCode || '').toLowerCase().includes(q);
    const matchRole = filterRole === 'all' || p.role === filterRole;
    return matchSearch && matchRole;
  });

  const TABS: { key: TabKey; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'athletes', label: 'Athlètes', icon: <Users size={15} />, count: athletes.length },
    { key: 'coaches', label: 'Coachs', icon: <UserCog size={15} />, count: coaches.length },
    { key: 'profiles', label: 'Profils', icon: <Shield size={15} />, count: profiles.length },
    { key: 'roles', label: 'Rôles & Droits', icon: <Key size={15} /> },
    { key: 'access', label: 'Accès Modules', icon: <Layers size={15} /> },
  ];

  const PERM_CATEGORIES = ['Administration', 'Compétitions', 'Athlètes & Grades', 'Données'];

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
                <Crown size={18} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Super Admin — Hub de Gestion</h1>
            </div>
            <p className="text-sm text-navy-500 ml-11.5">
              Créez et modifiez les athlètes, coachs, profils, rôles et droits d'accès par module.
            </p>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-2 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 text-xs font-600">
            <Crown size={13} />
            Super Administrateur — Accès total
          </div>
        </div>

        <Link href="/super-admin-public-verification" className="mb-5 inline-flex rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-sm font-semibold">Supervision nationale du portail de vérification</Link>
        {/* KPI Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Athlètes', value: athletes.length, icon: <Users size={18} />, color: 'text-navy-600', bg: 'bg-navy-50' },
            { label: 'Coachs', value: coaches.length, icon: <UserCog size={18} />, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Profils totaux', value: profiles.length, icon: <Shield size={18} />, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Super Admins', value: profiles.filter((p) => p.isSuperAdmin).length, icon: <Crown size={18} />, color: 'text-amber-600', bg: 'bg-amber-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-navy-100 card-shadow p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl ${kpi.bg} flex items-center justify-center ${kpi.color}`}>
                {kpi.icon}
              </div>
              <div>
                <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
                <p className="text-xs text-navy-400">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 p-1 bg-white border border-navy-100 rounded-xl card-shadow mb-6 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => { setActiveTab(tab.key); setSearch(''); setFilterRole('all'); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 transition-all whitespace-nowrap ${
                activeTab === tab.key ? 'gradient-orange text-white shadow-sm' : 'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
              }`}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-navy-100 text-navy-500'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Athletes Tab ── */}
        {activeTab === 'athletes' && (
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-navy-100 flex items-center justify-center">
                  <Users size={15} className="text-navy-600" />
                </div>
                <div>
                  <h2 className="text-sm font-700 text-navy-800">Gestion des Athlètes</h2>
                  <p className="text-xs text-navy-400">Créer, modifier et gérer les profils athlètes</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher..." className="pl-9 pr-3 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 w-48" />
                </div>
                <button onClick={fetchAthletes} className="p-2 rounded-xl hover:bg-navy-100 text-navy-400 transition-colors" title="Actualiser">
                  <RefreshCw size={14} className={loadingAthletes ? 'animate-spin' : ''} />
                </button>
                <button onClick={() => { setEditAthleteTarget(null); setShowAthleteModal(true); }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">
                  <Plus size={14} />
                  Nouvel athlète
                </button>
              </div>
            </div>
            {loadingAthletes ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={20} className="animate-spin text-primary-400" />
              </div>
            ) : filteredAthletes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-navy-400">
                <Users size={32} />
                <p className="text-sm">Aucun athlète trouvé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/50">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Grade</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Poids</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredAthletes.map((a) => (
                      <tr key={a.id} className="hover:bg-navy-50/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                              {a.fullName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-600 text-navy-800">{a.fullName}</p>
                              <p className="text-xs text-navy-400">{a.email}</p>
                              {a.tkdCode && <p className="text-xs font-mono text-navy-500">{a.tkdCode}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <span className="text-xs text-navy-600">{a.grade || '—'}</span>
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell">
                          <span className="text-xs text-navy-600">{a.weight ? `${a.weight} kg` : '—'}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border ${a.isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
                            {a.isActive ? <CheckCircle2 size={11} /> : <Ban size={11} />}
                            {a.isActive ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => { setEditAthleteTarget(a); setShowAthleteModal(true); }}
                              className="p-1.5 rounded-lg hover:bg-amber-50 text-navy-400 hover:text-amber-600 transition-colors" title="Modifier">
                              <Edit2 size={14} />
                            </button>
                            <button onClick={() => toggleUserStatus(a.id, a.isActive)}
                              className={`p-1.5 rounded-lg transition-colors ${a.isActive ? 'hover:bg-red-50 text-navy-400 hover:text-red-500' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}
                              title={a.isActive ? 'Désactiver' : 'Activer'}>
                              {a.isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Coaches Tab ── */}
        {activeTab === 'coaches' && (
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center">
                  <UserCog size={15} className="text-purple-600" />
                </div>
                <div>
                  <h2 className="text-sm font-700 text-navy-800">Gestion des Coachs</h2>
                  <p className="text-xs text-navy-400">Créer, modifier et gérer les profils coachs</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher..." className="pl-9 pr-3 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 w-48" />
                </div>
                <button onClick={fetchCoaches} className="p-2 rounded-xl hover:bg-navy-100 text-navy-400 transition-colors" title="Actualiser">
                  <RefreshCw size={14} className={loadingCoaches ? 'animate-spin' : ''} />
                </button>
                <button onClick={() => { setEditCoachTarget(null); setShowCoachModal(true); }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">
                  <Plus size={14} />
                  Nouveau coach
                </button>
              </div>
            </div>
            {loadingCoaches ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={20} className="animate-spin text-primary-400" />
              </div>
            ) : filteredCoaches.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-navy-400">
                <UserCog size={32} />
                <p className="text-sm">Aucun coach trouvé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/50">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Coach</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Grade</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Téléphone</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredCoaches.map((c) => (
                      <tr key={c.id} className="hover:bg-navy-50/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center text-purple-700 text-xs font-700 shrink-0">
                              {c.fullName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-600 text-navy-800">{c.fullName}</p>
                              <p className="text-xs text-navy-400">{c.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <span className="text-xs text-navy-600">{c.grade || '—'}</span>
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell">
                          <span className="text-xs text-navy-600">{c.phone || '—'}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border ${c.isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
                            {c.isActive ? <CheckCircle2 size={11} /> : <Ban size={11} />}
                            {c.isActive ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => { setEditCoachTarget(c); setShowCoachModal(true); }}
                              className="p-1.5 rounded-lg hover:bg-amber-50 text-navy-400 hover:text-amber-600 transition-colors" title="Modifier">
                              <Edit2 size={14} />
                            </button>
                            <button onClick={() => toggleUserStatus(c.id, c.isActive)}
                              className={`p-1.5 rounded-lg transition-colors ${c.isActive ? 'hover:bg-red-50 text-navy-400 hover:text-red-500' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}
                              title={c.isActive ? 'Désactiver' : 'Activer'}>
                              {c.isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Profiles Tab ── */}
        {activeTab === 'profiles' && (
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                  <Shield size={15} className="text-blue-600" />
                </div>
                <div>
                  <h2 className="text-sm font-700 text-navy-800">Gestion des Profils</h2>
                  <p className="text-xs text-navy-400">Modifier les rôles, statuts et droits Super Admin</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher..." className="pl-9 pr-3 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 w-48" />
                </div>
                <select value={filterRole} onChange={(e) => setFilterRole(e.target.value as FederationRole | 'all')}
                  className="px-3 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="all">Tous les rôles</option>
                  {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <button onClick={fetchProfiles} className="p-2 rounded-xl hover:bg-navy-100 text-navy-400 transition-colors" title="Actualiser">
                  <RefreshCw size={14} className={loadingProfiles ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
            {loadingProfiles ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={20} className="animate-spin text-primary-400" />
              </div>
            ) : filteredProfiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-navy-400">
                <Shield size={32} />
                <p className="text-sm">Aucun profil trouvé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/50">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Utilisateur</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Super Admin</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredProfiles.map((p) => {
                      const roleConf = getRoleConfig(p.role);
                      return (
                        <tr key={p.id} className="hover:bg-navy-50/40 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                                {p.fullName?.charAt(0)?.toUpperCase() || '?'}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <p className="font-600 text-navy-800">{p.fullName}</p>
                                  {p.isSuperAdmin && <Crown size={11} className="text-amber-500" />}
                                </div>
                                <p className="text-xs text-navy-400">{p.email}</p>
                                {p.tkdCode && <p className="text-xs font-mono text-navy-500">{p.tkdCode}</p>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border ${roleConf.color}`}>
                              {roleConf.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            {p.isSuperAdmin ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border bg-amber-50 text-amber-700 border-amber-200">
                                <Crown size={10} /> Oui
                              </span>
                            ) : (
                              <span className="text-xs text-navy-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 border ${p.isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
                              {p.isActive ? <CheckCircle2 size={11} /> : <Ban size={11} />}
                              {p.isActive ? 'Actif' : 'Inactif'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button onClick={() => setProfileModal(p)}
                                className="p-1.5 rounded-lg hover:bg-amber-50 text-navy-400 hover:text-amber-600 transition-colors" title="Modifier">
                                <Edit2 size={14} />
                              </button>
                              {!p.isSuperAdmin && (
                                <button onClick={() => toggleUserStatus(p.id, p.isActive)}
                                  className={`p-1.5 rounded-lg transition-colors ${p.isActive ? 'hover:bg-red-50 text-navy-400 hover:text-red-500' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}
                                  title={p.isActive ? 'Désactiver' : 'Activer'}>
                                  {p.isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                                </button>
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
        )}

        {/* ── Roles & Permissions Tab ── */}
        {activeTab === 'roles' && (
          <div className="space-y-4">
            {/* Super-Admin Auth Management shortcut */}
            <a
              href="/admin-auth-management"
              className="flex items-center gap-3 p-4 rounded-2xl bg-navy-900 border border-navy-700 hover:bg-navy-800 transition-colors group"
            >
              <div className="w-9 h-9 rounded-xl bg-amber-400/20 flex items-center justify-center shrink-0">
                <Crown size={17} className="text-amber-300" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-700 text-white">Authentification Admin — Attribution Super-Admin</p>
                <p className="text-xs text-navy-300 mt-0.5">Gérer l&apos;attribution des rôles super-admin, vérification et journal d&apos;audit des accès</p>
              </div>
              <span className="text-navy-400 group-hover:text-white transition-colors text-lg">→</span>
            </a>

            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
              <AlertCircle size={16} className="text-amber-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-700 text-amber-800">Configuration des droits d'accès par rôle</p>
                <p className="text-xs text-amber-700 mt-0.5">
                  Définissez les permissions de chaque rôle. Le Super Admin a toujours accès à tout, indépendamment de ces paramètres.
                </p>
              </div>
            </div>

            {loadingPerms ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={20} className="animate-spin text-primary-400" />
              </div>
            ) : (
              <div className="space-y-4">
                {permissions.map((perm) => {
                  const roleConf = getRoleConfig(perm.role);
                  const hasEdits = !!editedPerms[perm.id];
                  return (
                    <div key={perm.id} className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
                      <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className={`px-3 py-1 rounded-lg border text-sm font-700 ${roleConf.color}`}>
                            {roleConf.label}
                          </span>
                          {hasEdits && (
                            <span className="flex items-center gap-1 text-xs text-amber-600 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg">
                              <AlertCircle size={11} />
                              Modifications non sauvegardées
                            </span>
                          )}
                        </div>
                        {hasEdits && (
                          <div className="flex items-center gap-2">
                            <button onClick={() => setEditedPerms((prev) => { const n = { ...prev }; delete n[perm.id]; return n; })}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-xs font-600 text-navy-600 hover:bg-navy-50 transition-colors">
                              <X size={12} />
                              Annuler
                            </button>
                            <button onClick={() => saveRolePerm(perm.id)} disabled={savingRole === perm.id}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all disabled:opacity-60">
                              {savingRole === perm.id ? <RefreshCw size={12} className="animate-spin" /> : <Save size={12} />}
                              Enregistrer
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="p-5">
                        {PERM_CATEGORIES.map((cat) => {
                          const catPerms = PERMISSION_KEYS.filter((pk) => pk.category === cat);
                          return (
                            <div key={cat} className="mb-4 last:mb-0">
                              <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">{cat}</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {catPerms.map((pk) => (
                                  <div key={pk.key} className="flex items-center justify-between p-2.5 bg-navy-50/50 rounded-xl">
                                    <span className="text-xs text-navy-700 font-500">{pk.label}</span>
                                    <Toggle
                                      value={getPermValue(perm, pk.key)}
                                      onChange={(v) => updatePerm(perm.id, pk.key, v)}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Module Access Tab ── */}
        {activeTab === 'access' && (
          <div className="space-y-4">
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-start gap-3">
              <Layers size={16} className="text-blue-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-700 text-blue-800">Accès aux modules par rôle</p>
                <p className="text-xs text-blue-700 mt-0.5">
                  Vue d'ensemble des modules accessibles. Pour une configuration granulaire (Voir/Créer/Modifier/Supprimer), utilisez la{' '}
                  <a href="/super-admin-permissions" className="underline font-600">Matrice de Permissions</a>.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-100 bg-navy-50/50">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide sticky left-0 bg-navy-50/50 min-w-[160px]">Module</th>
                      {ROLE_OPTIONS.map((r) => (
                        <th key={r.value} className="px-3 py-3 text-center min-w-[80px]">
                          <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-700 border ${r.color}`}>
                            {r.label}
                          </span>
                        </th>
                      ))}
                      <th className="px-3 py-3 text-center min-w-[80px]">
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-700 border bg-amber-50 text-amber-700 border-amber-200">
                          Super Admin
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {MODULES_ACCESS.map((mod) => (
                      <tr key={mod.key} className="hover:bg-navy-50/30 transition-colors">
                        <td className="px-4 py-3 sticky left-0 bg-white">
                          <div className="flex items-center gap-2">
                            <span className="text-base">{mod.icon}</span>
                            <a href={mod.href} className="text-sm font-600 text-navy-700 hover:text-primary-600 transition-colors">
                              {mod.label}
                            </a>
                          </div>
                        </td>
                        {ROLE_OPTIONS.map((r) => {
                          const rolePerm = permissions.find((p) => p.role === r.value);
                          const hasAccess = rolePerm ? (
                            mod.key === 'competitions' ? rolePerm.can_manage_competitions :
                            mod.key === 'clubs' ? rolePerm.can_manage_clubs :
                            mod.key === 'athletes' ? rolePerm.can_manage_athletes :
                            mod.key === 'grades' ? rolePerm.can_manage_grades :
                            mod.key === 'formations' ? rolePerm.can_manage_formations :
                            mod.key === 'events' ? rolePerm.can_manage_events :
                            mod.key === 'reports' ? rolePerm.can_view_reports :
                            mod.key === 'documents' ? rolePerm.can_manage_documents :
                            mod.key === 'messaging' ? true :
                            mod.key === 'designations' ? rolePerm.can_manage_designations :
                            mod.key === 'audit' ? (r.value === 'federation' || r.value === 'ligue' || r.value === 'maitre') :
                            mod.key === 'settings' ? (r.value === 'federation' || r.value === 'ligue') :
                            false
                          ) : false;
                          return (
                            <td key={r.value} className="px-3 py-3 text-center">
                              {hasAccess ? (
                                <CheckCircle2 size={16} className="text-green-500 mx-auto" />
                              ) : (
                                <X size={16} className="text-navy-200 mx-auto" />
                              )}
                            </td>
                          );
                        })}
                        <td className="px-3 py-3 text-center">
                          <CheckCircle2 size={16} className="text-amber-500 mx-auto" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-6 py-4 border-t border-navy-100 bg-navy-50/30">
                <div className="flex items-center gap-4 text-xs text-navy-500">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 size={13} className="text-green-500" />
                    Accès autorisé
                  </div>
                  <div className="flex items-center gap-1.5">
                    <X size={13} className="text-navy-300" />
                    Accès restreint
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 size={13} className="text-amber-500" />
                    Super Admin — accès total
                  </div>
                  <a href="/super-admin-permissions" className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all">
                    <Settings size={12} />
                    Configuration granulaire
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      {showAthleteModal && (
        <AthleteModal
          athlete={editAthleteTarget}
          onClose={() => { setShowAthleteModal(false); setEditAthleteTarget(null); }}
          onSaved={fetchAthletes}
        />
      )}
      {showCoachModal && (
        <CoachModal
          coach={editCoachTarget}
          onClose={() => { setShowCoachModal(false); setEditCoachTarget(null); }}
          onSaved={fetchCoaches}
        />
      )}
      {profileModal && (
        <ProfileModal
          user={profileModal}
          onClose={() => setProfileModal(null)}
          onSaved={fetchProfiles}
        />
      )}
    </div>
  );
}
