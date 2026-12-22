'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import EntityVisual, { getEntityVisualKind } from '@/components/EntityVisual';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { FederationClubAssignmentCorrectionQueue } from '@/components/ClubAssignmentCorrections';
import { Users, Shield, Search, RefreshCw, X, Check, UserCheck, UserX, Plus, Edit3, Lock, Unlock, Key, Save, Building2, Trophy, BarChart3, FileText, Bell, Settings2, Database, ChevronDown, ChevronUp, AlertCircle, AlertTriangle, Eye, EyeOff, Mail, User, MoreVertical, CheckCircle2, XCircle, Crown, Briefcase, Sword, GraduationCap, Dumbbell, Globe } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  tkdCode: string | null;
  role: FederationRole;
  isActive: boolean;
  isSuperAdmin: boolean;
  clubId: string | null;
  ligueId: string | null;
  createdAt: string;
}

interface ClubOption {
  id: string;
  name: string;
  city: string | null;
}

interface AccessOverride {
  id: string;
  userId: string;
  module: string;
  canView: boolean;
  canEdit: boolean;
  canDelete: boolean;
  grantedBy: string | null;
  expiresAt: string | null;
  createdAt: string;
}

type ViewMode = 'users' | 'create' | 'permissions' | 'clubs' | 'link-requests';
type RoleFilter = 'all' | FederationRole;

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLE_OPTIONS: { value: FederationRole; label: string; labelFr: string; color: string; bg: string; border: string; icon: React.ReactNode; description: string }[] = [
  {
    value: 'federation',
    label: 'Admin Fédération',
    labelFr: 'Admin Fédération',
    color: 'text-red-700',
    bg: 'bg-red-50',
    border: 'border-red-200',
    icon: <Crown size={14} />,
    description: 'Accès complet à toutes les fonctionnalités fédérales',
  },
  {
    value: 'ligue',
    label: 'Admin Ligue',
    labelFr: 'Admin Ligue',
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    icon: <Globe size={14} />,
    description: 'Gestion des clubs et compétitions de la ligue',
  },
  {
    value: 'club',
    label: 'Gestionnaire Club',
    labelFr: 'Gestionnaire Club',
    color: 'text-secondary-700',
    bg: 'bg-secondary-50',
    border: 'border-secondary-200',
    icon: <Building2 size={14} />,
    description: 'Gestion des membres et activités du club',
  },
  {
    value: 'coach',
    label: 'Coach',
    labelFr: 'Coach',
    color: 'text-purple-700',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    icon: <GraduationCap size={14} />,
    description: 'Encadrement des athlètes et suivi des performances',
  },
  {
    value: 'arbitre',
    label: 'Arbitre',
    labelFr: 'Arbitre',
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    icon: <Sword size={14} />,
    description: 'Arbitrage des matchs et saisie des scores',
  },
  {
    value: 'maitre',
    label: 'Maître',
    labelFr: 'Maître',
    color: 'text-rose-700',
    bg: 'bg-rose-50',
    border: 'border-rose-200',
    icon: <Briefcase size={14} />,
    description: 'Enseignement et certification des grades',
  },
  {
    value: 'athlete',
    label: 'Athlète',
    labelFr: 'Athlète',
    color: 'text-navy-700',
    bg: 'bg-navy-50',
    border: 'border-navy-200',
    icon: <Dumbbell size={14} />,
    description: 'Participation aux compétitions et examens',
  },
];

const DATA_MODULES = [
  { key: 'competitions', label: 'Compétitions', icon: <Trophy size={13} /> },
  { key: 'athletes', label: 'Athlètes', icon: <Users size={13} /> },
  { key: 'clubs', label: 'Clubs & Ligues', icon: <Building2 size={13} /> },
  { key: 'reports', label: 'Rapports & Analytics', icon: <BarChart3 size={13} /> },
  { key: 'documents', label: 'Documents', icon: <FileText size={13} /> },
  { key: 'finances', label: 'Finances', icon: <Database size={13} /> },
  { key: 'notifications', label: 'Notifications', icon: <Bell size={13} /> },
  { key: 'settings', label: 'Paramètres', icon: <Settings2 size={13} /> },
];

function getRoleOption(role: FederationRole) {
  return ROLE_OPTIONS.find((r) => r.value === role) ?? ROLE_OPTIONS[6];
}

// ─── Create User Modal ────────────────────────────────────────────────────────

interface CreateUserModalProps {
  clubs: ClubOption[];
  onClose: () => void;
  onSuccess: () => void;
}

function CreateUserModal({ clubs, onClose, onSuccess }: CreateUserModalProps) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<FederationRole>('athlete');
  const [clubId, setClubId] = useState('');
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();

  const handleCreate = async () => {
    if (!email.trim() || !fullName.trim() || !password.trim()) {
      error('Veuillez remplir tous les champs obligatoires.');
      return;
    }
    if (password.length < 8) {
      error('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const { data: authData, error: authErr } = await supabase.auth.admin
        ? await (supabase.auth as any).admin.createUser({
            email: email.trim(),
            password,
            email_confirm: true,
            user_metadata: { full_name: fullName.trim(), role },
          })
        : { data: null, error: { message: 'Admin API non disponible' } };

      if (authErr) {
        // Fallback: use signUp and then update profile
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim(), role } },
        });
        if (signUpErr) throw signUpErr;
        if (signUpData.user) {
          await supabase.from('user_profiles').upsert({
            id: signUpData.user.id,
            email: email.trim(),
            full_name: fullName.trim(),
            role,
            club_id: clubId || null,
            is_active: true,
          });
        }
      } else if (authData?.user) {
        await supabase.from('user_profiles').upsert({
          id: authData.user.id,
          email: email.trim(),
          full_name: fullName.trim(),
          role,
          club_id: clubId || null,
          is_active: true,
        });
      }
      success(`Compte créé pour ${fullName.trim()}`);
      setTimeout(() => { onSuccess(); onClose(); }, 900);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la création du compte.');
    } finally {
      setLoading(false);
    }
  };

  const selectedRole = getRoleOption(role);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
              <Plus size={16} className="text-white" />
            </div>
            <div>
              <h2 className="text-sm font-700 text-navy-900">Créer un compte utilisateur</h2>
              <p className="text-xs text-navy-400">Nouvel utilisateur fédéral</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Full Name */}
          <div>
            <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-1.5">
              Nom complet <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Prénom Nom"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
              />
            </div>
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-1.5">
              Adresse email <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="utilisateur@exemple.ci"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-1.5">
              Mot de passe <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Key size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 caractères"
                className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            {password && password.length < 8 && (
              <p className="text-xs text-red-500 mt-1">Au moins 8 caractères requis</p>
            )}
          </div>

          {/* Role Selection */}
          <div>
            <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-2">
              Rôle assigné <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {ROLE_OPTIONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRole(r.value)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-600 transition-all text-left ${
                    role === r.value
                      ? `${r.bg} ${r.color} ${r.border} ring-2 ring-offset-1 ring-primary-300`
                      : 'border-navy-200 text-navy-500 hover:bg-navy-50'
                  }`}
                >
                  <span className={role === r.value ? r.color : 'text-navy-400'}>{r.icon}</span>
                  <span className="truncate">{r.label}</span>
                  {role === r.value && <Check size={11} className="ml-auto shrink-0" />}
                </button>
              ))}
            </div>
            {role && (
              <p className="text-xs text-navy-400 mt-2 flex items-start gap-1.5">
                <AlertCircle size={11} className="mt-0.5 shrink-0" />
                {selectedRole.description}
              </p>
            )}
          </div>

          {/* Club Assignment (for club/coach/athlete/arbitre) */}
          {['club', 'coach', 'athlete', 'arbitre', 'maitre'].includes(role) && (
            <div>
              <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-1.5">
                Club associé <span className="text-navy-400 font-500 normal-case">(optionnel)</span>
              </label>
              <div className="relative">
                <Building2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <select
                  value={clubId}
                  onChange={(e) => setClubId(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white appearance-none"
                >
                  <option value="">Aucun club</option>
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.city ? ` — ${c.city}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleCreate}
              disabled={loading || !email.trim() || !fullName.trim() || !password.trim()}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
              {loading ? 'Création...' : 'Créer le compte'}
            </button>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Edit Role Modal ──────────────────────────────────────────────────────────

interface EditRoleModalProps {
  user: UserAccount;
  clubs: ClubOption[];
  onClose: () => void;
  onSuccess: () => void;
}

function EditRoleModal({ user, clubs, onClose, onSuccess }: EditRoleModalProps) {
  const [role, setRole] = useState<FederationRole>(user.role);
  const [isActive, setIsActive] = useState(user.isActive);
  const [clubId, setClubId] = useState(user.clubId || '');
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();

  const handleSave = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ role, is_active: isActive, club_id: clubId || null })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success(`Rôle de ${user.fullName} mis à jour`);
      setTimeout(() => { onSuccess(); onClose(); }, 900);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
              <Edit3 size={16} className="text-white" />
            </div>
            <div>
              <h2 className="text-sm font-700 text-navy-900">Modifier le rôle</h2>
              <p className="text-xs text-navy-400">{user.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* User info */}
          <div className="flex items-center gap-3 p-3.5 bg-navy-50 rounded-xl">
            <EntityVisual kind={getEntityVisualKind(user.role)} name={user.fullName || ''} className="h-10 w-10 shrink-0" shape="circle" />
            <div>
              <p className="font-600 text-navy-800 text-sm">{user.fullName}</p>
              <p className="text-xs text-navy-400">{user.tkdCode ? `Code: ${user.tkdCode}` : user.email}</p>
            </div>
          </div>

          {/* Role */}
          <div>
            <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-2">Rôle assigné</label>
            <div className="grid grid-cols-2 gap-2">
              {ROLE_OPTIONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRole(r.value)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-600 transition-all ${
                    role === r.value
                      ? `${r.bg} ${r.color} ${r.border} ring-2 ring-offset-1 ring-primary-300`
                      : 'border-navy-200 text-navy-500 hover:bg-navy-50'
                  }`}
                >
                  <span className={role === r.value ? r.color : 'text-navy-400'}>{r.icon}</span>
                  <span className="truncate">{r.label}</span>
                  {role === r.value && <Check size={11} className="ml-auto shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          {/* Club */}
          {['club', 'coach', 'athlete', 'arbitre', 'maitre'].includes(role) && (
            <div>
              <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-1.5">Club associé</label>
              <div className="relative">
                <Building2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <select
                  value={clubId}
                  onChange={(e) => setClubId(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white appearance-none"
                >
                  <option value="">Aucun club</option>
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}{c.city ? ` — ${c.city}` : ''}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Status */}
          <div>
            <label className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-2">Statut du compte</label>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setIsActive(true)}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm font-600 transition-all ${
                  isActive ? 'bg-green-50 border-green-300 text-green-700 ring-2 ring-offset-1 ring-green-200' : 'border-navy-200 text-navy-500 hover:bg-navy-50'
                }`}
              >
                <UserCheck size={14} />
                Actif
              </button>
              <button
                type="button"
                onClick={() => setIsActive(false)}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm font-600 transition-all ${
                  !isActive ? 'bg-red-50 border-red-300 text-red-600 ring-2 ring-offset-1 ring-red-200' : 'border-navy-200 text-navy-500 hover:bg-navy-50'
                }`}
              >
                <UserX size={14} />
                Inactif
              </button>
            </div>
          </div>

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {loading ? 'Sauvegarde...' : 'Enregistrer'}
            </button>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

interface AssignClubModalProps {
  user: UserAccount;
  clubs: ClubOption[];
  onClose: () => void;
  onSuccess: () => void;
}

function AssignClubModal({ user, clubs, onClose, onSuccess }: AssignClubModalProps) {
  const [clubId, setClubId] = useState(user.clubId || '');
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();

  const handleSave = async () => {
    if (clubId && !clubs.some((club) => club.id === clubId)) {
      error('Veuillez sélectionner un club valide.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const targetClubId = clubId || null;
      const { data: currentProfile, error: currentProfileError } = await supabase
        .from('user_profiles')
        .select('id, club_id')
        .eq('id', user.id)
        .eq('role', 'club')
        .maybeSingle();

      if (currentProfileError) throw currentProfileError;
      if (!currentProfile) {
        throw new Error('Le compte a changé ou vous ne pouvez pas modifier son club.');
      }

      const previousClubId = currentProfile.club_id ?? null;
      if (previousClubId === targetClubId) {
        success('Aucun changement : ce compte est déjà dans cet état.');
        onSuccess();
        setTimeout(onClose, 900);
        return;
      }

      let updateQuery = supabase
        .from('user_profiles')
        .update({ club_id: targetClubId })
        .eq('id', user.id)
        .eq('role', 'club');

      updateQuery = previousClubId
        ? updateQuery.eq('club_id', previousClubId)
        : updateQuery.is('club_id', null);

      const { data, error: dbErr } = await updateQuery
        .select('id, club_id')
        .maybeSingle();

      if (dbErr) throw dbErr;
      if (!data) {
        throw new Error('Le rattachement a changé pendant la sauvegarde. Rechargez la fiche avant de réessayer.');
      }

      const selectedClub = clubs.find((club) => club.id === data.club_id);
      const isAssigned = Boolean(data.club_id);
      const { error: notificationError } = await supabase.from('notifications').insert({
        user_id: user.id,
        type: 'role_action',
        priority: 'medium',
        title: isAssigned
          ? 'Changement de rattachement à un club'
          : 'Accès aux données des clubs suspendu',
        message: isAssigned
          ? `La Fédération a associé votre compte au club « ${selectedClub?.name || 'club indiqué'} ». Votre accès est maintenant limité aux données de ce club.`
          : 'La Fédération a retiré le rattachement de votre compte à un club. L’accès aux données des clubs est bloqué jusqu’à une nouvelle affectation.',
        action_url: '/notification-hub',
        action_label: 'Voir la notification',
        is_read: false,
      });

      onSuccess();

      if (notificationError) {
        error('Le rattachement a été modifié, mais la notification n’a pas pu être enregistrée. Informez directement le compte concerné.');
        return;
      }

      setTimeout(onClose, 900);
      success(
        isAssigned
          ? `${user.fullName} associé(e) à ${selectedClub?.name || 'ce club'}`
          : `Club retiré pour ${user.fullName}; son accès reste bloqué`,
      );
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour du club.');
    } finally {
      setLoading(false);
    }
  };

  const selectedClub = clubs.find((club) => club.id === clubId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center">
              <Building2 size={16} className="text-white" />
            </div>
            <div>
              <h2 className="text-sm font-700 text-navy-900">Associer ce compte à un club</h2>
              <p className="text-xs text-navy-400">{user.fullName} · {user.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors" aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-navy-500">
            Choisissez explicitement le club de ce compte. Le nom et l’adresse e-mail ne servent pas à déterminer son rattachement.
          </p>
          <div>
            <label htmlFor="club-assignment" className="block text-xs font-700 text-navy-600 uppercase tracking-wide mb-1.5">
              Club
            </label>
            <div className="relative">
              <Building2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <select
                id="club-assignment"
                value={clubId}
                onChange={(event) => setClubId(event.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white appearance-none"
              >
                <option value="">Aucun club — accès bloqué</option>
                {clubs.map((club) => (
                  <option key={club.id} value={club.id}>
                    {club.name}{club.city ? ` — ${club.city}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className={`flex items-start gap-2 p-3 rounded-xl border ${selectedClub ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'}`}>
            <AlertCircle size={13} className={`mt-0.5 shrink-0 ${selectedClub ? 'text-green-700' : 'text-amber-700'}`} />
            <p className={`text-xs ${selectedClub ? 'text-green-800' : 'text-amber-800'}`}>
              {selectedClub
                ? `Le compte sera limité aux données de ${selectedClub.name}.`
                : 'Sans club associé, ce compte ne pourra pas accéder aux données des clubs.'}
            </p>
          </div>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading || clubId === (user.clubId || '')}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {loading ? 'Sauvegarde...' : 'Enregistrer le club'}
            </button>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Permissions Modal ────────────────────────────────────────────────────────

interface PermissionsModalProps {
  user: UserAccount;
  overrides: AccessOverride[];
  onClose: () => void;
  onSuccess: () => void;
}

function PermissionsModal({ user, overrides, onClose, onSuccess }: PermissionsModalProps) {
  const [perms, setPerms] = useState<Record<string, { view: boolean; edit: boolean; del: boolean }>>(() => {
    const init: Record<string, { view: boolean; edit: boolean; del: boolean }> = {};
    DATA_MODULES.forEach((m) => {
      const ov = overrides.find((o) => o.module === m.key);
      init[m.key] = { view: ov?.canView ?? false, edit: ov?.canEdit ?? false, del: ov?.canDelete ?? false };
    });
    return init;
  });
  const [loading, setLoading] = useState(false);
  const { success, error, toasts, removeToast } = useToast();
  const { profile } = useAuth();

  const toggle = (module: string, perm: 'view' | 'edit' | 'del') => {
    setPerms((prev) => ({ ...prev, [module]: { ...prev[module], [perm]: !prev[module][perm] } }));
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      await supabase.from('user_access_overrides').delete().eq('user_id', user.id);
      const toInsert = DATA_MODULES
        .filter((m) => perms[m.key].view || perms[m.key].edit || perms[m.key].del)
        .map((m) => ({
          user_id: user.id,
          module: m.key,
          can_view: perms[m.key].view,
          can_edit: perms[m.key].edit,
          can_delete: perms[m.key].del,
          granted_by: profile?.id ?? null,
        }));
      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from('user_access_overrides').insert(toInsert);
        if (insErr) throw insErr;
      }
      success(`Permissions de ${user.fullName} mises à jour`);
      setTimeout(() => { onSuccess(); onClose(); }, 900);
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour des permissions.');
    } finally {
      setLoading(false);
    }
  };

  const ro = getRoleOption(user.role);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center">
              <Key size={16} className="text-white" />
            </div>
            <div>
              <h2 className="text-sm font-700 text-navy-900">Permissions individuelles</h2>
              <p className="text-xs text-navy-400">{user.fullName}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3 p-3 bg-navy-50 rounded-xl">
            <EntityVisual kind={getEntityVisualKind(user.role)} name={user.fullName || ''} className="h-8 w-8 shrink-0" shape="circle" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-600 text-navy-800 truncate">{user.fullName}</p>
              <p className="text-xs text-navy-400 truncate">{user.email}</p>
            </div>
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 border ${ro.bg} ${ro.color} ${ro.border}`}>
              {ro.icon}
              {ro.label}
            </span>
          </div>

          <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-xl">
            <AlertCircle size={13} className="text-blue-600 mt-0.5 shrink-0" />
            <p className="text-xs text-blue-700">Ces permissions s&apos;ajoutent aux droits de base du rôle. Elles permettent d&apos;accorder des accès supplémentaires à cet utilisateur.</p>
          </div>

          <div className="space-y-2">
            {/* Header */}
            <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 px-3 py-1.5">
              <span className="text-xs font-700 text-navy-500 uppercase tracking-wide">Module</span>
              <span className="text-xs font-700 text-navy-500 uppercase tracking-wide w-12 text-center">Voir</span>
              <span className="text-xs font-700 text-navy-500 uppercase tracking-wide w-12 text-center">Éditer</span>
              <span className="text-xs font-700 text-navy-500 uppercase tracking-wide w-12 text-center">Suppr.</span>
            </div>
            {DATA_MODULES.map((m) => (
              <div key={m.key} className="grid grid-cols-[1fr_auto_auto_auto] gap-2 items-center px-3 py-2.5 rounded-xl border border-navy-100 hover:bg-navy-50/50 transition-colors">
                <div className="flex items-center gap-2">
                  <span className="text-navy-500">{m.icon}</span>
                  <span className="text-sm font-500 text-navy-700">{m.label}</span>
                </div>
                {(['view', 'edit', 'del'] as const).map((perm) => (
                  <button
                    key={perm}
                    type="button"
                    onClick={() => toggle(m.key, perm)}
                    className={`w-12 h-7 rounded-lg border text-xs font-600 transition-all flex items-center justify-center ${
                      perms[m.key][perm]
                        ? perm === 'del' ? 'bg-red-50 border-red-300 text-red-600' : perm === 'edit' ? 'bg-blue-50 border-blue-300 text-blue-600' : 'bg-green-50 border-green-300 text-green-600' :'border-navy-200 text-navy-300 hover:border-navy-300'
                    }`}
                  >
                    {perms[m.key][perm] ? <Check size={11} /> : <X size={11} />}
                  </button>
                ))}
              </div>
            ))}
          </div>

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
            >
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {loading ? 'Sauvegarde...' : 'Enregistrer'}
            </button>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationUserAdminPage() {
  const { profile } = useAuth();
  const { success, error, toasts, removeToast } = useToast();

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [clubs, setClubs] = useState<ClubOption[]>([]);
  const [overrides, setOverrides] = useState<AccessOverride[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('users');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editUser, setEditUser] = useState<UserAccount | null>(null);
  const [clubAssignmentUser, setClubAssignmentUser] = useState<UserAccount | null>(null);
  const [permUser, setPermUser] = useState<UserAccount | null>(null);
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);
  const [expandedClub, setExpandedClub] = useState<string | null>(null);

  const supabase = createClient();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, clubsRes, overridesRes] = await Promise.all([
        supabase
          .from('user_profiles')
          .select('id, email, full_name, tkd_code, role, is_active, is_super_admin, club_id, ligue_id, created_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('clubs')
          .select('id, name, city')
          .order('name'),
        supabase
          .from('user_access_overrides')
          .select('id, user_id, module:permission_key, can_view:is_granted, granted_by, expires_at, created_at'),
      ]);

      if (usersRes.data) {
        setUsers(usersRes.data.map((u: any) => ({
          id: u.id,
          email: u.email,
          fullName: u.full_name || u.email,
          tkdCode: u.tkd_code,
          role: u.role as FederationRole,
          isActive: u.is_active,
          isSuperAdmin: u.is_super_admin ?? false,
          clubId: u.club_id,
          ligueId: u.ligue_id,
          createdAt: u.created_at,
        })));
      }
      if (clubsRes.data) {
        setClubs(clubsRes.data.map((c: any) => ({ id: c.id, name: c.name, city: c.city })));
      }
      if (overridesRes.data) {
        setOverrides(overridesRes.data.map((o: any) => ({
          id: o.id,
          userId: o.user_id,
          module: o.module,
          canView: o.can_view,
          canEdit: o.can_edit,
          canDelete: o.can_delete,
          grantedBy: o.granted_by,
          expiresAt: o.expires_at,
          createdAt: o.created_at,
        })));
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleToggleActive = async (user: UserAccount) => {
    setActionMenuId(null);
    try {
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ is_active: !user.isActive })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success(user.isActive ? `${user.fullName} désactivé(e)` : `${user.fullName} activé(e)`);
      await loadData();
    } catch (err: any) {
      error(err?.message || 'Erreur lors de la mise à jour.');
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase();
    const matchSearch = !search
      || (u.fullName || '').toLowerCase().includes(q)
      || u.email.toLowerCase().includes(q)
      || (u.tkdCode || '').toLowerCase().includes(q);
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    const matchStatus = statusFilter === 'all'
      || (statusFilter === 'active' && u.isActive)
      || (statusFilter === 'inactive' && !u.isActive);
    return matchSearch && matchRole && matchStatus;
  });

  // Group users by club for clubs view
  const clubsWithUsers = clubs.map((club) => ({
    ...club,
    members: users.filter((u) => u.clubId === club.id),
  })).filter((c) => c.members.length > 0);

  const unassignedUsers = users.filter((u) => !u.clubId);

  const kpis = [
    { label: 'Total comptes', value: users.length, icon: <Users size={16} />, color: 'text-primary-600', bg: 'bg-primary-50 border-primary-100' },
    { label: 'Actifs', value: users.filter((u) => u.isActive).length, icon: <UserCheck size={16} />, color: 'text-green-600', bg: 'bg-green-50 border-green-100' },
    { label: 'Arbitres', value: users.filter((u) => u.role === 'arbitre').length, icon: <Sword size={16} />, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-100' },
    { label: 'Coachs', value: users.filter((u) => u.role === 'coach').length, icon: <GraduationCap size={16} />, color: 'text-purple-600', bg: 'bg-purple-50 border-purple-100' },
    { label: 'Athlètes', value: users.filter((u) => u.role === 'athlete').length, icon: <Dumbbell size={16} />, color: 'text-navy-600', bg: 'bg-navy-50 border-navy-100' },
    { label: 'Clubs', value: clubs.length, icon: <Building2 size={16} />, color: 'text-secondary-600', bg: 'bg-secondary-50 border-secondary-100' },
  ];

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return '—';
    }
  };

  const tabs: { key: ViewMode; label: string; icon: React.ReactNode }[] = [
    { key: 'users', label: 'Utilisateurs', icon: <Users size={14} /> },
    { key: 'clubs', label: 'Par Club', icon: <Building2 size={14} /> },
    { key: 'link-requests', label: 'Signalements', icon: <AlertTriangle size={14} /> },
    { key: 'permissions', label: 'Permissions', icon: <Shield size={14} /> },
  ];

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <main className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-8 h-8 rounded-xl gradient-orange flex items-center justify-center">
                <Shield size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-800 text-navy-900">Admin Fédéral — Utilisateurs & Rôles</h1>
            </div>
            <p className="text-sm text-navy-500 ml-10.5">Créer des comptes, assigner des rôles et gérer les permissions pour tous les utilisateurs et clubs</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={loadData}
              className="p-2 rounded-xl border border-navy-200 text-navy-500 hover:bg-white hover:text-navy-700 transition-colors"
              title="Actualiser"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all shadow-sm"
            >
              <Plus size={15} />
              Créer un compte
            </button>
          </div>
        </div>

        {/* ── KPIs ── */}
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-3">
          {kpis.map((kpi) => (
            <div key={kpi.label} className={`rounded-xl border p-3.5 ${kpi.bg} flex items-center gap-3`}>
              <div className={`${kpi.color} shrink-0`}>{kpi.icon}</div>
              <div className="min-w-0">
                <p className={`text-xl font-800 ${kpi.color}`}>{kpi.value}</p>
                <p className="text-xs text-navy-500 truncate">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Main Card ── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">

          {/* Tabs + Filters */}
          <div className="px-4 pt-4 pb-0 border-b border-navy-100">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
              {/* Tabs */}
              <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-navy-50 p-1">
                {tabs.map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setViewMode(tab.key)}
                      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 py-2 rounded-lg text-xs font-600 transition-all ${
                      viewMode === tab.key
                        ? 'bg-white text-navy-800 shadow-sm'
                        : 'text-navy-500 hover:text-navy-700'
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Search + Filters (users tab only) */}
              {viewMode === 'users' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Rechercher..."
                      className="pl-8 pr-3 py-2 rounded-xl border border-navy-200 text-xs text-navy-700 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 w-44"
                    />
                  </div>
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
                    className="px-3 py-2 rounded-xl border border-navy-200 text-xs text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="all">Tous les rôles</option>
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                    className="px-3 py-2 rounded-xl border border-navy-200 text-xs text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="active">Actifs</option>
                    <option value="inactive">Inactifs</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* ── USERS TAB ── */}
          {viewMode === 'users' && (
            <>
              {loading ? (
                <div className="p-16 flex items-center justify-center gap-2">
                  <RefreshCw size={18} className="animate-spin text-primary-400" />
                  <span className="text-sm text-navy-400">Chargement des utilisateurs...</span>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="p-16 text-center">
                  <Users size={40} className="mx-auto text-navy-200 mb-3" />
                  <p className="text-sm text-navy-400 font-500">Aucun utilisateur trouvé</p>
                  <p className="text-xs text-navy-300 mt-1">Modifiez vos filtres ou créez un nouveau compte</p>
                  <button
                    onClick={() => setShowCreateModal(true)}
                    className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all mx-auto"
                  >
                    <Plus size={14} />
                    Créer un compte
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50/60 border-b border-navy-100">
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Utilisateur</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Club</th>
                        <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                        <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Créé le</th>
                        <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Permissions</th>
                        <th className="px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredUsers.map((user) => {
                        const ro = getRoleOption(user.role);
                        const userOverrides = overrides.filter((o) => o.userId === user.id);
                        const club = clubs.find((c) => c.id === user.clubId);
                        return (
                          <tr key={user.id} className="hover:bg-navy-50/30 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <EntityVisual kind={getEntityVisualKind(user.role)} name={user.fullName || ''} className="h-8 w-8 shrink-0" shape="circle" />
                                <div className="min-w-0">
                                  <p className="font-600 text-navy-800 text-sm truncate max-w-[160px]">{user.fullName}</p>
                                  <p className="text-xs text-navy-400 truncate max-w-[160px]">{user.email}</p>
                                  {user.tkdCode && <p className="text-xs text-primary-500 font-500">{user.tkdCode}</p>}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-600 border ${ro.bg} ${ro.color} ${ro.border}`}>
                                {ro.icon}
                                {ro.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              {club ? (
                                <div className="flex items-center gap-1.5">
                                  <Building2 size={12} className="text-navy-400 shrink-0" />
                                  <span className="text-xs text-navy-600 truncate max-w-[120px]">{club.name}</span>
                                </div>
                              ) : (
                                <span className="text-xs text-navy-300">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {user.isActive ? (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-green-50 border border-green-200 text-xs font-600 text-green-700">
                                  <CheckCircle2 size={10} />
                                  Actif
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 border border-red-200 text-xs font-600 text-red-600">
                                  <XCircle size={10} />
                                  Inactif
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 hidden lg:table-cell">
                              <span className="text-xs text-navy-400">{formatDate(user.createdAt)}</span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              {userOverrides.length > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs font-600 text-blue-600">
                                  <Key size={10} />
                                  {userOverrides.length} module{userOverrides.length > 1 ? 's' : ''}
                                </span>
                              ) : (
                                <span className="text-xs text-navy-300">Par défaut</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="relative inline-block">
                                <button
                                  onClick={() => setActionMenuId(actionMenuId === user.id ? null : user.id)}
                                  className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                                >
                                  <MoreVertical size={15} />
                                </button>
                                {actionMenuId === user.id && (
                                  <div className="absolute right-0 top-8 z-30 bg-white rounded-xl shadow-xl border border-navy-100 w-48 py-1 overflow-hidden">
                                    <button
                                      onClick={() => { setEditUser(user); setActionMenuId(null); }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-navy-700 hover:bg-navy-50 transition-colors"
                                    >
                                      <Edit3 size={13} />
                                      Modifier le rôle
                                    </button>
                                    {user.role === 'club' && (
                                      <button
                                        onClick={() => { setClubAssignmentUser(user); setActionMenuId(null); }}
                                        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-secondary-700 hover:bg-secondary-50 transition-colors"
                                      >
                                        <Building2 size={13} />
                                        Associer / corriger le club
                                      </button>
                                    )}
                                    <button
                                      onClick={() => { setPermUser(user); setActionMenuId(null); }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-blue-600 hover:bg-blue-50 transition-colors"
                                    >
                                      <Key size={13} />
                                      Gérer les permissions
                                    </button>
                                    <div className="border-t border-navy-100 my-0.5" />
                                    <button
                                      onClick={() => handleToggleActive(user)}
                                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm transition-colors rounded-b-xl ${
                                        user.isActive ? 'text-red-600 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'
                                      }`}
                                    >
                                      {user.isActive ? <Lock size={13} /> : <Unlock size={13} />}
                                      {user.isActive ? 'Désactiver' : 'Activer'}
                                    </button>
                                  </div>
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
              {!loading && filteredUsers.length > 0 && (
                <div className="px-4 py-3 border-t border-navy-50 flex items-center justify-between">
                  <p className="text-xs text-navy-400">
                    {filteredUsers.length} compte{filteredUsers.length > 1 ? 's' : ''} affiché{filteredUsers.length > 1 ? 's' : ''}
                    {users.length !== filteredUsers.length && ` sur ${users.length}`}
                  </p>
                  <button
                    onClick={() => setShowCreateModal(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all"
                  >
                    <Plus size={12} />
                    Nouveau compte
                  </button>
                </div>
              )}
            </>
          )}

          {/* ── CLUBS TAB ── */}
          {viewMode === 'clubs' && (
            <div className="p-4 space-y-3">
              {loading ? (
                <div className="p-16 flex items-center justify-center gap-2">
                  <RefreshCw size={18} className="animate-spin text-primary-400" />
                  <span className="text-sm text-navy-400">Chargement...</span>
                </div>
              ) : (
                <>
                  {clubsWithUsers.map((club) => (
                    <div key={club.id} className="border border-navy-100 rounded-xl overflow-hidden">
                      <button
                        onClick={() => setExpandedClub(expandedClub === club.id ? null : club.id)}
                        className="w-full flex items-center justify-between px-4 py-3 bg-navy-50/50 hover:bg-navy-50 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-secondary-100 border border-secondary-200 flex items-center justify-center">
                            <Building2 size={14} className="text-secondary-600" />
                          </div>
                          <div className="text-left">
                            <p className="text-sm font-700 text-navy-800">{club.name}</p>
                            {club.city && <p className="text-xs text-navy-400">{club.city}</p>}
                          </div>
                          <span className="px-2 py-0.5 rounded-lg bg-navy-100 text-xs font-600 text-navy-600">
                            {club.members.length} membre{club.members.length > 1 ? 's' : ''}
                          </span>
                        </div>
                        {expandedClub === club.id ? <ChevronUp size={15} className="text-navy-400" /> : <ChevronDown size={15} className="text-navy-400" />}
                      </button>
                      {expandedClub === club.id && (
                        <div className="divide-y divide-navy-50">
                          {club.members.map((user) => {
                            const ro = getRoleOption(user.role);
                            return (
                              <div key={user.id} className="flex items-center justify-between px-4 py-2.5 hover:bg-navy-50/30 transition-colors">
                                <div className="flex items-center gap-3">
                                  <EntityVisual kind={getEntityVisualKind(user.role)} name={user.fullName || ''} className="h-7 w-7 shrink-0" shape="circle" />
                                  <div>
                                    <p className="text-sm font-600 text-navy-800">{user.fullName}</p>
                                    <p className="text-xs text-navy-400">{user.email}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 border ${ro.bg} ${ro.color} ${ro.border}`}>
                                    {ro.icon}
                                    {ro.label}
                                  </span>
                                  {user.isActive ? (
                                    <span className="w-2 h-2 rounded-full bg-green-400" title="Actif" />
                                  ) : (
                                    <span className="w-2 h-2 rounded-full bg-red-400" title="Inactif" />
                                  )}
                                  <button
                                    onClick={() => setEditUser(user)}
                                    className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                                    title="Modifier le rôle"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                  {user.role === 'club' && (
                                    <button
                                      onClick={() => setClubAssignmentUser(user)}
                                      className="p-1.5 rounded-lg hover:bg-secondary-50 text-secondary-600 transition-colors"
                                      title={user.clubId ? 'Corriger le club' : 'Associer un club'}
                                    >
                                      <Building2 size={13} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Unassigned users */}
                  {unassignedUsers.length > 0 && (
                    <div className="border border-navy-100 rounded-xl overflow-hidden">
                      <button
                        onClick={() => setExpandedClub(expandedClub === '__none__' ? null : '__none__')}
                        className="w-full flex items-center justify-between px-4 py-3 bg-navy-50/50 hover:bg-navy-50 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-navy-100 border border-navy-200 flex items-center justify-center">
                            <Users size={14} className="text-navy-500" />
                          </div>
                          <div className="text-left">
                            <p className="text-sm font-700 text-navy-700">Sans club assigné</p>
                            <p className="text-xs text-navy-400">Utilisateurs non affiliés</p>
                          </div>
                          <span className="px-2 py-0.5 rounded-lg bg-navy-100 text-xs font-600 text-navy-600">
                            {unassignedUsers.length} utilisateur{unassignedUsers.length > 1 ? 's' : ''}
                          </span>
                        </div>
                        {expandedClub === '__none__' ? <ChevronUp size={15} className="text-navy-400" /> : <ChevronDown size={15} className="text-navy-400" />}
                      </button>
                      {expandedClub === '__none__' && (
                        <div className="divide-y divide-navy-50">
                          {unassignedUsers.map((user) => {
                            const ro = getRoleOption(user.role);
                            return (
                              <div key={user.id} className="flex items-center justify-between px-4 py-2.5 hover:bg-navy-50/30 transition-colors">
                                <div className="flex items-center gap-3">
                                  <div className="w-7 h-7 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                                    {(user.fullName || 'U').charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <p className="text-sm font-600 text-navy-800">{user.fullName}</p>
                                    <p className="text-xs text-navy-400">{user.email}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 border ${ro.bg} ${ro.color} ${ro.border}`}>
                                    {ro.icon}
                                    {ro.label}
                                  </span>
                                  <button
                                    onClick={() => setEditUser(user)}
                                    className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"
                                    title="Modifier le rôle"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                  {user.role === 'club' && (
                                    <button
                                      onClick={() => setClubAssignmentUser(user)}
                                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-secondary-200 text-xs font-600 text-secondary-700 hover:bg-secondary-50 transition-colors"
                                    >
                                      <Building2 size={12} />
                                      Associer un club
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {clubsWithUsers.length === 0 && unassignedUsers.length === 0 && (
                    <div className="p-14 text-center">
                      <Building2 size={40} className="mx-auto text-navy-200 mb-3" />
                      <p className="text-sm text-navy-400 font-500">Aucun utilisateur associé à un club</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── PERMISSIONS TAB ── */}
          {viewMode === 'permissions' && (
            <div className="p-4 space-y-4">
              <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                <Shield size={14} className="text-amber-600 mt-0.5 shrink-0" />
                <p className="text-xs text-amber-700">
                  Cliquez sur un utilisateur pour gérer ses permissions individuelles. Les overrides s&apos;ajoutent aux droits de base du rôle.
                </p>
              </div>

              {loading ? (
                <div className="p-10 flex items-center justify-center gap-2">
                  <RefreshCw size={18} className="animate-spin text-primary-400" />
                  <span className="text-sm text-navy-400">Chargement...</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {users.map((user) => {
                    const ro = getRoleOption(user.role);
                    const userOverrides = overrides.filter((o) => o.userId === user.id);
                    return (
                      <div
                        key={user.id}
                        className="flex items-center justify-between px-4 py-3 rounded-xl border border-navy-100 hover:border-primary-200 hover:bg-primary-50/20 transition-all cursor-pointer group"
                        onClick={() => setPermUser(user)}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full gradient-orange flex items-center justify-center text-white text-xs font-700 shrink-0">
                            {(user.fullName || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-600 text-navy-800">{user.fullName}</p>
                            <p className="text-xs text-navy-400">{user.email}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 border ${ro.bg} ${ro.color} ${ro.border}`}>
                            {ro.icon}
                            {ro.label}
                          </span>
                          {userOverrides.length > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs font-600 text-blue-600">
                              <Key size={10} />
                              {userOverrides.length} override{userOverrides.length > 1 ? 's' : ''}
                            </span>
                          ) : (
                            <span className="text-xs text-navy-300 px-2">Par défaut</span>
                          )}
                          <Key size={13} className="text-navy-300 group-hover:text-primary-500 transition-colors" />
                        </div>
                      </div>
                    );
                  })}
                  {users.length === 0 && (
                    <div className="p-14 text-center">
                      <Shield size={40} className="mx-auto text-navy-200 mb-3" />
                      <p className="text-sm text-navy-400 font-500">Aucun utilisateur disponible</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── CLUB ASSIGNMENT CORRECTION REQUESTS ── */}
          {viewMode === 'link-requests' && (
            <FederationClubAssignmentCorrectionQueue />
          )}
        </div>
      </main>

      {/* Modals */}
      {showCreateModal && (
        <CreateUserModal
          clubs={clubs}
          onClose={() => setShowCreateModal(false)}
          onSuccess={loadData}
        />
      )}
      {editUser && (
        <EditRoleModal
          user={editUser}
          clubs={clubs}
          onClose={() => setEditUser(null)}
          onSuccess={loadData}
        />
      )}
      {clubAssignmentUser && (
        <AssignClubModal
          user={clubAssignmentUser}
          clubs={clubs}
          onClose={() => setClubAssignmentUser(null)}
          onSuccess={loadData}
        />
      )}
      {permUser && (
        <PermissionsModal
          user={permUser}
          overrides={overrides.filter((o) => o.userId === permUser.id)}
          onClose={() => setPermUser(null)}
          onSuccess={loadData}
        />
      )}

      {actionMenuId && (
        <div className="fixed inset-0 z-10" onClick={() => setActionMenuId(null)} />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
