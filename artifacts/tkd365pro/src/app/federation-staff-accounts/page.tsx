'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Users, Plus, Search, RefreshCw, Edit2, Trash2, X, Save, Shield, UserCog, ChevronDown, ChevronUp, Activity, Clock, CheckCircle2, Ban, EyeOff, Filter, Crown, Swords, Star, AlertCircle, ToggleLeft, ToggleRight, Lock, Calendar, Building2, MailCheck, MailWarning, Send } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type StaffDbRole = 'federation' | 'ligue' | 'club';
type StaffPosition = 'admin' | 'staff' | 'coach' | 'referee';
type StaffStatus = 'actif' | 'inactif' | 'suspendu';

interface StaffMember {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: StaffDbRole;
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

interface StaffFormData {
  full_name: string;
  email: string;
  phone: string;
  role: StaffDbRole;
  position: StaffPosition;
  entity_name: string;
  status: StaffStatus;
  perm_manage_athletes: boolean;
  perm_manage_competitions: boolean;
  perm_manage_grades: boolean;
  perm_manage_formations: boolean;
  perm_manage_clubs: boolean;
  perm_manage_staff: boolean;
  perm_view_reports: boolean;
  perm_export_data: boolean;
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

type PageTab = 'accounts' | 'permissions' | 'activity';

// ─── Constants ────────────────────────────────────────────────────────────────

const POSITION_CONFIG: Record<StaffPosition, { label: string; color: string; icon: React.ReactNode; description: string }> = {
  admin: {
    label: 'Admin',
    color: 'bg-orange-100 text-orange-700 border-orange-200',
    icon: <Crown size={12} />,
    description: 'Accès complet à l\'administration fédérale',
  },
  staff: {
    label: 'Staff',
    color: 'bg-blue-100 text-blue-700 border-blue-200',
    icon: <UserCog size={12} />,
    description: 'Gestion opérationnelle et administrative',
  },
  coach: {
    label: 'Coach',
    color: 'bg-purple-100 text-purple-700 border-purple-200',
    icon: <Star size={12} />,
    description: 'Encadrement des athlètes et formations',
  },
  referee: {
    label: 'Arbitre',
    color: 'bg-amber-100 text-amber-700 border-amber-200',
    icon: <Swords size={12} />,
    description: 'Arbitrage des compétitions officielles',
  },
};

const DB_ROLE_CONFIG: Record<StaffDbRole, { label: string; color: string }> = {
  federation: { label: 'Fédération', color: 'bg-red-50 text-red-700' },
  ligue: { label: 'Ligue', color: 'bg-indigo-50 text-indigo-700' },
  club: { label: 'Club', color: 'bg-teal-50 text-teal-700' },
};

const STATUS_CONFIG: Record<StaffStatus, { label: string; color: string; icon: React.ReactNode }> = {
  actif: { label: 'Actif', color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={12} /> },
  inactif: { label: 'Inactif', color: 'bg-gray-100 text-gray-600', icon: <EyeOff size={12} /> },
  suspendu: { label: 'Suspendu', color: 'bg-red-100 text-red-700', icon: <Ban size={12} /> },
};

const PERM_LABELS: { key: keyof Pick<StaffFormData, 'perm_manage_athletes' | 'perm_manage_competitions' | 'perm_manage_grades' | 'perm_manage_formations' | 'perm_manage_clubs' | 'perm_manage_staff' | 'perm_view_reports' | 'perm_export_data'>; label: string; category: string }[] = [
  { key: 'perm_manage_athletes', label: 'Gérer les athlètes', category: 'Athlètes & Grades' },
  { key: 'perm_manage_grades', label: 'Gérer les grades', category: 'Athlètes & Grades' },
  { key: 'perm_manage_formations', label: 'Gérer les formations', category: 'Athlètes & Grades' },
  { key: 'perm_manage_competitions', label: 'Gérer les compétitions', category: 'Compétitions' },
  { key: 'perm_manage_clubs', label: 'Gérer les clubs', category: 'Administration' },
  { key: 'perm_manage_staff', label: 'Gérer le staff', category: 'Administration' },
  { key: 'perm_view_reports', label: 'Voir les rapports', category: 'Données' },
  { key: 'perm_export_data', label: 'Exporter les données', category: 'Données' },
];

const PERM_CATEGORIES = ['Athlètes & Grades', 'Compétitions', 'Administration', 'Données'];

const DEFAULT_PERMS_BY_POSITION: Record<StaffPosition, Partial<StaffFormData>> = {
  admin: {
    perm_manage_athletes: true, perm_manage_competitions: true, perm_manage_grades: true,
    perm_manage_formations: true, perm_manage_clubs: true, perm_manage_staff: true,
    perm_view_reports: true, perm_export_data: true,
  },
  staff: {
    perm_manage_athletes: true, perm_manage_competitions: true, perm_manage_grades: false,
    perm_manage_formations: true, perm_manage_clubs: false, perm_manage_staff: false,
    perm_view_reports: true, perm_export_data: false,
  },
  coach: {
    perm_manage_athletes: true, perm_manage_competitions: false, perm_manage_grades: true,
    perm_manage_formations: true, perm_manage_clubs: false, perm_manage_staff: false,
    perm_view_reports: true, perm_export_data: false,
  },
  referee: {
    perm_manage_athletes: false, perm_manage_competitions: true, perm_manage_grades: false,
    perm_manage_formations: false, perm_manage_clubs: false, perm_manage_staff: false,
    perm_view_reports: true, perm_export_data: false,
  },
};

function emptyForm(): StaffFormData {
  return {
    full_name: '', email: '', phone: '', role: 'federation', position: 'staff',
    entity_name: '', status: 'actif',
    perm_manage_athletes: false, perm_manage_competitions: false, perm_manage_grades: false,
    perm_manage_formations: false, perm_manage_clubs: false, perm_manage_staff: false,
    perm_view_reports: false, perm_export_data: false,
  };
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatDateShort(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ─── Permission Toggle ─────────────────────────────────────────────────────────

function PermToggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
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

// ─── Staff Form Modal ──────────────────────────────────────────────────────────

function StaffFormModal({ member, onClose, onSaved }: { member: StaffMember | null; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [form, setForm] = useState<StaffFormData>(
    member
      ? {
          full_name: member.full_name, email: member.email, phone: member.phone || '',
          role: member.role, position: (member.position as StaffPosition) || 'staff',
          entity_name: member.entity_name, status: member.status,
          perm_manage_athletes: member.perm_manage_athletes,
          perm_manage_competitions: member.perm_manage_competitions,
          perm_manage_grades: member.perm_manage_grades,
          perm_manage_formations: member.perm_manage_formations,
          perm_manage_clubs: member.perm_manage_clubs,
          perm_manage_staff: member.perm_manage_staff,
          perm_view_reports: member.perm_view_reports,
          perm_export_data: member.perm_export_data,
        }
      : emptyForm()
  );

  const set = <K extends keyof StaffFormData>(k: K, v: StaffFormData[K]) =>
    setForm(prev => ({ ...prev, [k]: v }));

  const applyPositionDefaults = (pos: StaffPosition) => {
    const defaults = DEFAULT_PERMS_BY_POSITION[pos];
    setForm(prev => ({ ...prev, position: pos, ...defaults }));
  };

  const handleSave = async () => {
    if (!form.full_name.trim() || !form.email.trim()) {
      toastError('Nom complet et email sont requis.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        role: form.role,
        position: form.position,
        entity_name: form.entity_name.trim(),
        status: form.status,
        perm_manage_athletes: form.perm_manage_athletes,
        perm_manage_competitions: form.perm_manage_competitions,
        perm_manage_grades: form.perm_manage_grades,
        perm_manage_formations: form.perm_manage_formations,
        perm_manage_clubs: form.perm_manage_clubs,
        perm_manage_staff: form.perm_manage_staff,
        perm_view_reports: form.perm_view_reports,
        perm_export_data: form.perm_export_data,
        updated_at: new Date().toISOString(),
      };

      if (member) {
        const { error } = await supabase.from('federation_staff').update(payload).eq('id', member.id);
        if (error) throw error;
        success('Compte staff mis à jour avec succès.');
        onSaved();
        onClose();
      } else {
        const { data: inserted, error } = await supabase
          .from('federation_staff')
          .insert({ ...payload, created_at: new Date().toISOString() })
          .select('id')
          .single();
        if (error) throw error;

        // Trigger email verification for new staff accounts
        try {
          const res = await fetch('/api/staff/send-verification', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              staffId: inserted.id,
              email: form.email.trim(),
              staffName: form.full_name.trim(),
            }),
          });
          const result = await res.json();
          if (result.success) {
            setVerificationSent(true);
            success('Compte créé. Un email de vérification a été envoyé à ' + form.email.trim());
          } else {
            success('Compte staff créé. L\'envoi de l\'email de vérification a échoué — veuillez le renvoyer manuellement.');
          }
        } catch {
          success('Compte staff créé. Impossible d\'envoyer l\'email de vérification pour l\'instant.');
        }

        onSaved();
        onClose();
      }
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center">
              <UserCog size={18} className="text-primary-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-navy-900">
                {member ? 'Modifier le compte staff' : 'Créer un compte staff'}
              </h2>
              <p className="text-xs text-navy-400">
                {member ? `Édition de ${member.full_name}` : 'Nouveau membre du staff fédéral'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Identity */}
          <section>
            <h3 className="text-xs font-semibold text-navy-500 uppercase tracking-wider mb-3">Identité</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-navy-600 mb-1">Nom complet *</label>
                <input
                  value={form.full_name}
                  onChange={e => set('full_name', e.target.value)}
                  placeholder="Prénom Nom"
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-navy-600 mb-1">Email *</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={e => set('email', e.target.value)}
                  placeholder="email@exemple.ci"
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-navy-600 mb-1">Téléphone</label>
                <input
                  value={form.phone}
                  onChange={e => set('phone', e.target.value)}
                  placeholder="+225 XX XX XX XX XX"
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-navy-600 mb-1">Entité / Organisation</label>
                <input
                  value={form.entity_name}
                  onChange={e => set('entity_name', e.target.value)}
                  placeholder="Nom de la fédération, ligue ou club"
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                />
              </div>
            </div>
          </section>

          {/* Role & Status */}
          <section>
            <h3 className="text-xs font-semibold text-navy-500 uppercase tracking-wider mb-3">Rôle & Statut</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-navy-600 mb-1">Niveau d'accès</label>
                <select
                  value={form.role}
                  onChange={e => set('role', e.target.value as StaffDbRole)}
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  {Object.entries(DB_ROLE_CONFIG).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-navy-600 mb-1">Poste / Fonction</label>
                <select
                  value={form.position}
                  onChange={e => applyPositionDefaults(e.target.value as StaffPosition)}
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  {Object.entries(POSITION_CONFIG).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-navy-600 mb-1">Statut</label>
                <select
                  value={form.status}
                  onChange={e => set('status', e.target.value as StaffStatus)}
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                >
                  {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
            </div>
            {form.position && (
              <p className="mt-2 text-xs text-navy-400 flex items-center gap-1.5">
                <AlertCircle size={12} />
                {POSITION_CONFIG[form.position].description} — Les permissions ont été pré-remplies selon le poste.
              </p>
            )}
          </section>

          {/* Permissions */}
          <section>
            <h3 className="text-xs font-semibold text-navy-500 uppercase tracking-wider mb-3">Permissions</h3>
            <div className="space-y-4">
              {PERM_CATEGORIES.map(cat => {
                const perms = PERM_LABELS.filter(p => p.category === cat);
                return (
                  <div key={cat} className="bg-navy-50/50 rounded-xl p-4">
                    <p className="text-xs font-semibold text-navy-600 mb-3">{cat}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {perms.map(p => (
                        <div key={p.key} className="flex items-center justify-between gap-3">
                          <span className="text-sm text-navy-700">{p.label}</span>
                          <PermToggle
                            value={form[p.key] as boolean}
                            onChange={v => set(p.key, v)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-navy-600 hover:bg-navy-50 rounded-lg transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-60"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {member ? 'Enregistrer' : 'Créer le compte'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Staff Card ────────────────────────────────────────────────────────────────

function StaffCard({ member, onEdit, onDelete, onToggleStatus }: {
  member: StaffMember;
  onEdit: () => void;
  onDelete: () => void;
  onToggleStatus: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [resending, setResending] = useState(false);
  const pos = POSITION_CONFIG[(member.position as StaffPosition) || 'staff'];
  const status = STATUS_CONFIG[member.status];
  const dbRole = DB_ROLE_CONFIG[member.role];
  const activePerms = PERM_LABELS.filter(p => member[p.key as keyof StaffMember]);

  const handleResendVerification = async () => {
    setResending(true);
    try {
      const res = await fetch('/api/staff/send-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: member.id, email: member.email, staffName: member.full_name }),
      });
      const result = await res.json();
      if (!result.success) throw new Error(result.error || 'Échec de l\'envoi');
    } catch {
      // silently fail — toast not available here; parent will refresh
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-navy-100 shadow-sm hover:shadow-md transition-shadow">
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center flex-shrink-0">
              <span className="text-sm font-bold text-primary-700">
                {member.full_name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy-900 truncate">{member.full_name}</p>
              <p className="text-xs text-navy-400 truncate">{member.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-primary-600 transition-colors" title="Modifier">
              <Edit2 size={14} />
            </button>
            <button onClick={onToggleStatus} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 hover:text-amber-600 transition-colors" title="Changer statut">
              {member.status === 'actif' ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
            </button>
            <button onClick={onDelete} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors" title="Supprimer">
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${pos?.color || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
            {pos?.icon}
            {pos?.label || member.position}
          </span>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${dbRole.color}`}>
            {dbRole.label}
          </span>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${status.color}`}>
            {status.icon}
            {status.label}
          </span>
          {/* Email verification badge */}
          {member.email_verified ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <MailCheck size={11} />
              Email vérifié
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
              <MailWarning size={11} />
              Email non vérifié
            </span>
          )}
        </div>

        {member.entity_name && (
          <p className="mt-2 text-xs text-navy-500 flex items-center gap-1.5">
            <Building2 size={11} />
            {member.entity_name}
          </p>
        )}

        {/* Resend verification button for unverified staff */}
        {!member.email_verified && (
          <div className="mt-3">
            <button
              onClick={handleResendVerification}
              disabled={resending}
              className="flex items-center gap-1.5 text-xs text-amber-600 hover:text-amber-800 font-medium transition-colors disabled:opacity-50"
              title="Renvoyer l'email de vérification"
            >
              {resending ? <RefreshCw size={11} className="animate-spin" /> : <Send size={11} />}
              {resending ? 'Envoi en cours…' : 'Renvoyer l\'email de vérification'}
            </button>
          </div>
        )}

        {/* Permissions summary */}
        <div className="mt-3">
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1.5 text-xs text-navy-500 hover:text-primary-600 transition-colors"
          >
            <Lock size={11} />
            <span>{activePerms.length} permission{activePerms.length !== 1 ? 's' : ''} active{activePerms.length !== 1 ? 's' : ''}</span>
            {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </button>
          {expanded && (
            <div className="mt-2 flex flex-wrap gap-1">
              {PERM_LABELS.map(p => (
                <span
                  key={p.key}
                  className={`text-xs px-2 py-0.5 rounded-full ${member[p.key as keyof StaffMember] ? 'bg-green-50 text-green-700' : 'bg-navy-50 text-navy-400 line-through'}`}
                >
                  {p.label}
                </span>
              ))}
            </div>
          )}
        </div>

        <p className="mt-3 text-xs text-navy-300 flex items-center gap-1">
          <Calendar size={10} />
          Créé le {formatDateShort(member.created_at)}
        </p>
      </div>
    </div>
  );
}

// ─── Permissions Matrix ────────────────────────────────────────────────────────

function PermissionsMatrix({ members }: { members: StaffMember[] }) {
  return (
    <div className="bg-white rounded-xl border border-navy-100 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-navy-100">
        <h3 className="text-sm font-semibold text-navy-900">Matrice des permissions</h3>
        <p className="text-xs text-navy-400 mt-0.5">Vue consolidée des accès par membre du staff</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-navy-50">
              <th className="text-left px-4 py-3 font-semibold text-navy-600 min-w-[180px]">Membre</th>
              <th className="text-left px-3 py-3 font-semibold text-navy-600">Poste</th>
              {PERM_LABELS.map(p => (
                <th key={p.key} className="px-3 py-3 font-semibold text-navy-600 text-center whitespace-nowrap">
                  {p.label.replace('Gérer les ', '').replace('Gérer le ', '').replace('Voir les ', 'Voir ').replace('Exporter les ', 'Export ')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-50">
            {members.map(m => {
              const pos = POSITION_CONFIG[(m.position as StaffPosition) || 'staff'];
              return (
                <tr key={m.id} className="hover:bg-navy-50/50 transition-colors">
                  <td className="px-4 py-3">
                    <div>
                      <p className="font-medium text-navy-800">{m.full_name}</p>
                      <p className="text-navy-400">{m.email}</p>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${pos?.color || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                      {pos?.icon}
                      {pos?.label || m.position}
                    </span>
                  </td>
                  {PERM_LABELS.map(p => (
                    <td key={p.key} className="px-3 py-3 text-center">
                      {m[p.key as keyof StaffMember] ? (
                        <CheckCircle2 size={14} className="text-green-500 mx-auto" />
                      ) : (
                        <X size={14} className="text-navy-200 mx-auto" />
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
            {members.length === 0 && (
              <tr>
                <td colSpan={PERM_LABELS.length + 2} className="px-4 py-8 text-center text-navy-400">
                  Aucun membre du staff trouvé.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Activity Log ─────────────────────────────────────────────────────────────

function ActivityLog() {
  const supabase = createClient();
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterAction, setFilterAction] = useState<string>('all');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('audit_logs')
        .select('id, action_type, entity_type, entity_id, description, actor_name:user_name, status, created_at, metadata:details')
        .order('created_at', { ascending: false })
        .limit(50);

      if (filterAction !== 'all') {
        q = q.eq('action_type', filterAction);
      }

      const { data, error } = await q;
      if (error) throw error;
      setLogs(data || []);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [filterAction]);

  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  const ACTION_COLORS: Record<string, string> = {
    create: 'bg-green-100 text-green-700',
    update: 'bg-blue-100 text-blue-700',
    delete: 'bg-red-100 text-red-700',
    login: 'bg-purple-100 text-purple-700',
    logout: 'bg-gray-100 text-gray-600',
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 bg-white border border-navy-200 rounded-lg px-3 py-1.5">
          <Filter size={14} className="text-navy-400" />
          <select
            value={filterAction}
            onChange={e => setFilterAction(e.target.value)}
            className="text-sm text-navy-700 bg-transparent focus:outline-none"
          >
            <option value="all">Toutes les actions</option>
            <option value="create">Créations</option>
            <option value="update">Modifications</option>
            <option value="delete">Suppressions</option>
            <option value="login">Connexions</option>
          </select>
        </div>
        <button onClick={fetchLogs} className="p-2 rounded-lg bg-white border border-navy-200 hover:bg-navy-50 text-navy-500 transition-colors">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="bg-white rounded-xl border border-navy-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <RefreshCw size={20} className="animate-spin text-primary-500" />
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-navy-400">
            <Activity size={32} className="mb-3 opacity-40" />
            <p className="text-sm">Aucune activité enregistrée.</p>
          </div>
        ) : (
          <div className="divide-y divide-navy-50">
            {logs.map(log => (
              <div key={log.id} className="px-5 py-3.5 hover:bg-navy-50/50 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className={`mt-0.5 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium flex-shrink-0 ${ACTION_COLORS[log.action_type] || 'bg-navy-100 text-navy-600'}`}>
                      {log.action_type}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm text-navy-800 truncate">{log.description || `${log.action_type} — ${log.entity_type}`}</p>
                      {log.actor_name && (
                        <p className="text-xs text-navy-400 mt-0.5">Par {log.actor_name}</p>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-navy-300 flex-shrink-0 flex items-center gap-1">
                    <Clock size={10} />
                    {formatDate(log.created_at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function FederationStaffAccountsPage() {
  const supabase = createClient();
  const { profile } = useAuth();
  const { success, error: toastError, toasts, removeToast } = useToast();

  const [tab, setTab] = useState<PageTab>('accounts');
  const [members, setMembers] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterPosition, setFilterPosition] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editMember, setEditMember] = useState<StaffMember | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const fetchMembers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('federation_staff')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setMembers(data || []);
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchMembers(); }, [fetchMembers]);

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase.from('federation_staff').delete().eq('id', id);
      if (error) throw error;
      success('Compte staff supprimé.');
      setDeleteConfirm(null);
      fetchMembers();
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la suppression.');
    }
  };

  const handleToggleStatus = async (member: StaffMember) => {
    const newStatus: StaffStatus = member.status === 'actif' ? 'inactif' : 'actif';
    try {
      const { error } = await supabase
        .from('federation_staff')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', member.id);
      if (error) throw error;
      success(`Statut mis à jour : ${STATUS_CONFIG[newStatus].label}`);
      fetchMembers();
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la mise à jour.');
    }
  };

  const filtered = members.filter(m => {
    const matchSearch = !search || m.full_name.toLowerCase().includes(search.toLowerCase()) || m.email.toLowerCase().includes(search.toLowerCase()) || m.entity_name.toLowerCase().includes(search.toLowerCase());
    const matchPos = filterPosition === 'all' || m.position === filterPosition;
    const matchStatus = filterStatus === 'all' || m.status === filterStatus;
    return matchSearch && matchPos && matchStatus;
  });

  // KPI counts
  const totalActive = members.filter(m => m.status === 'actif').length;
  const totalAdmins = members.filter(m => m.position === 'admin').length;
  const totalCoaches = members.filter(m => m.position === 'coach').length;
  const totalReferees = members.filter(m => m.position === 'referee').length;

  const TABS: { key: PageTab; label: string; icon: React.ReactNode }[] = [
    { key: 'accounts', label: 'Comptes Staff', icon: <Users size={15} /> },
    { key: 'permissions', label: 'Matrice des Permissions', icon: <Shield size={15} /> },
    { key: 'activity', label: 'Activité & Audit', icon: <Activity size={15} /> },
  ];

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {showModal && (
        <StaffFormModal
          member={editMember}
          onClose={() => { setShowModal(false); setEditMember(null); }}
          onSaved={fetchMembers}
        />
      )}

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
                <Trash2 size={18} className="text-red-600" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-navy-900">Confirmer la suppression</h3>
                <p className="text-xs text-navy-400">Cette action est irréversible.</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="flex-1 px-4 py-2 text-sm font-medium text-navy-600 border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button onClick={() => handleDelete(deleteConfirm)} className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors">
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                <UserCog size={16} className="text-primary-600" />
              </div>
              <h1 className="text-xl font-bold text-navy-900">Gestion des Comptes Staff</h1>
            </div>
            <p className="text-sm text-navy-500">Créez des comptes, assignez des rôles et gérez les permissions du staff fédéral.</p>
          </div>
          <button
            onClick={() => { setEditMember(null); setShowModal(true); }}
            className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold rounded-xl transition-colors shadow-sm"
          >
            <Plus size={16} />
            Créer un compte
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Membres actifs', value: totalActive, icon: <CheckCircle2 size={18} />, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Admins', value: totalAdmins, icon: <Crown size={18} />, color: 'text-orange-600', bg: 'bg-orange-50' },
            { label: 'Coachs', value: totalCoaches, icon: <Star size={18} />, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Arbitres', value: totalReferees, icon: <Swords size={18} />, color: 'text-amber-600', bg: 'bg-amber-50' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 shadow-sm p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-navy-500">{kpi.label}</p>
                <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center ${kpi.color}`}>
                  {kpi.icon}
                </div>
              </div>
              <p className="text-2xl font-bold text-navy-900">{kpi.value}</p>
              <p className="text-xs text-navy-400 mt-0.5">sur {members.length} total</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 bg-white border border-navy-100 rounded-xl p-1 w-fit overflow-x-auto scrollbar-hide">
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${tab === t.key ? 'bg-primary-600 text-white shadow-sm' : 'text-navy-600 hover:bg-navy-50'}`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {tab === 'accounts' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Rechercher par nom, email ou entité…"
                  className="w-full pl-9 pr-4 py-2.5 text-sm border border-navy-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <select
                value={filterPosition}
                onChange={e => setFilterPosition(e.target.value)}
                className="px-3 py-2.5 text-sm border border-navy-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="all">Tous les postes</option>
                {Object.entries(POSITION_CONFIG).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="px-3 py-2.5 text-sm border border-navy-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                <option value="all">Tous les statuts</option>
                {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <button onClick={fetchMembers} className="p-2.5 rounded-xl bg-white border border-navy-200 hover:bg-navy-50 text-navy-500 transition-colors">
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>

            {/* Results info */}
            <p className="text-xs text-navy-400">
              {filtered.length} résultat{filtered.length !== 1 ? 's' : ''} sur {members.length} membre{members.length !== 1 ? 's' : ''}
            </p>

            {/* Grid */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={24} className="animate-spin text-primary-500" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 bg-white rounded-xl border border-navy-100">
                <Users size={40} className="text-navy-200 mb-3" />
                <p className="text-sm font-medium text-navy-600">Aucun membre trouvé</p>
                <p className="text-xs text-navy-400 mt-1">Modifiez vos filtres ou créez un nouveau compte.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filtered.map(m => (
                  <StaffCard
                    key={m.id}
                    member={m}
                    onEdit={() => { setEditMember(m); setShowModal(true); }}
                    onDelete={() => setDeleteConfirm(m.id)}
                    onToggleStatus={() => handleToggleStatus(m)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'permissions' && (
          <PermissionsMatrix members={members} />
        )}

        {tab === 'activity' && (
          <ActivityLog />
        )}
      </div>
    </div>
  );
}
