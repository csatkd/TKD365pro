'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  User, Mail, Phone, Lock, Eye, EyeOff, Save, Loader2,
  Shield, Building2, Star, Users, BookOpen, Gavel, UserCheck,
  Dumbbell, CheckCircle2, AlertCircle, Camera, Edit3, Key,
  MapPin, Calendar, Hash, ChevronRight, BadgeCheck,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'profile' | 'security' | 'affiliation';

interface ProfileForm {
  fullName: string;
  phone: string;
  avatarUrl: string;
  address: string;
  position: string;
}

interface SecurityForm {
  currentEmail: string;
  newEmail: string;
  newPassword: string;
  confirmPassword: string;
}

// ─── Role Config ──────────────────────────────────────────────────────────────

const ROLE_CONFIG: Record<string, {
  label: string;
  icon: React.ReactNode;
  color: string;
  bg: string;
  border: string;
  description: string;
}> = {
  federation: {
    label: 'Staff Fédéral',
    icon: <Star size={15} />,
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    description: 'Accès complet à la gestion fédérale',
  },
  ligue: {
    label: 'Staff Ligue',
    icon: <Building2 size={15} />,
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    description: 'Gestion régionale et coordination des clubs',
  },
  club: {
    label: 'Gestionnaire Club',
    icon: <Users size={15} />,
    color: 'text-green-700',
    bg: 'bg-green-50',
    border: 'border-green-200',
    description: 'Administration du club et des membres',
  },
  coach: {
    label: 'Coach',
    icon: <BookOpen size={15} />,
    color: 'text-violet-700',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
    description: 'Encadrement technique des athlètes',
  },
  arbitre: {
    label: 'Arbitre',
    icon: <Gavel size={15} />,
    color: 'text-red-700',
    bg: 'bg-red-50',
    border: 'border-red-200',
    description: 'Officiel de compétition certifié',
  },
  maitre: {
    label: 'Maître',
    icon: <UserCheck size={15} />,
    color: 'text-teal-700',
    bg: 'bg-teal-50',
    border: 'border-teal-200',
    description: 'Instructeur technique certifié',
  },
  athlete: {
    label: 'Athlète',
    icon: <Dumbbell size={15} />,
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    description: 'Compétiteur licencié',
  },
};

const TABS: { key: TabKey; label: string; icon: React.ReactNode; desc: string }[] = [
  { key: 'profile', label: 'Profil', icon: <User size={16} />, desc: 'Informations personnelles' },
  { key: 'security', label: 'Sécurité', icon: <Lock size={16} />, desc: 'Email & mot de passe' },
  { key: 'affiliation', label: 'Affiliation', icon: <Shield size={16} />, desc: 'Rôle & fédération' },
];

// ─── Field Input ──────────────────────────────────────────────────────────────

function Field({
  label, icon, children, hint,
}: {
  label: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1.5">{label}</label>
      <div className="relative">
        {icon && (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
            {icon}
          </span>
        )}
        {children}
      </div>
      {hint && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PersonalAccountPage() {
  const { profile, refreshProfile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabKey>('profile');
  const [saving, setSaving] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  const [profileForm, setProfileForm] = useState<ProfileForm>({
    fullName: '',
    phone: '',
    avatarUrl: '',
    address: '',
    position: '',
  });

  const [securityForm, setSecurityForm] = useState<SecurityForm>({
    currentEmail: '',
    newEmail: '',
    newPassword: '',
    confirmPassword: '',
  });

  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [affiliationData, setAffiliationData] = useState<{
    entityName: string;
    entityType: string;
    joinedAt: string;
    tkdCode: string;
    staffId: string;
  } | null>(null);

  // ─── Load data ───────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!profile) return;

    setProfileForm({
      fullName: profile.fullName || '',
      phone: '',
      avatarUrl: profile.avatarUrl || '',
      address: '',
      position: '',
    });

    setSecurityForm((prev) => ({ ...prev, currentEmail: profile.email || '' }));

    const loadExtended = async () => {
      // Load from user_profiles
      const { data: upData } = await supabase
        .from('user_profiles')
        .select('phone')
        .eq('id', profile.id)
        .single();

      if (upData) {
        setProfileForm((prev) => ({
          ...prev,
          phone: (upData as any).phone || '',
          address: (upData as any).address || '',
          position: (upData as any).position || '',
        }));
      }

      // Load federation_staff affiliation
      const { data: staffData } = await supabase
        .from('federation_staff')
        .select('id, entity_name, role, position, created_at')
        .eq('email', profile.email)
        .maybeSingle();

      if (staffData) {
        setAffiliationData({
          entityName: (staffData as any).entity_name || '—',
          entityType: (staffData as any).role || profile.role,
          joinedAt: (staffData as any).created_at || profile.createdAt,
          tkdCode: profile.tkdCode || '—',
          staffId: (staffData as any).id || '—',
        });
        if ((staffData as any).position && !profileForm.position) {
          setProfileForm((prev) => ({ ...prev, position: (staffData as any).position || '' }));
        }
      } else {
        setAffiliationData({
          entityName: '—',
          entityType: profile.role,
          joinedAt: profile.createdAt,
          tkdCode: profile.tkdCode || '—',
          staffId: '—',
        });
      }
    };

    loadExtended();
  }, [profile?.id]);

  // ─── Save profile ─────────────────────────────────────────────────────────────

  const saveProfile = useCallback(async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({
          full_name: profileForm.fullName.trim(),
          phone: profileForm.phone.trim(),
          avatar_url: profileForm.avatarUrl.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);
      if (error) throw error;
      await refreshProfile();
      showToast('Profil mis à jour avec succès', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la mise à jour', 'error');
    } finally {
      setSaving(false);
    }
  }, [profile, profileForm]);

  // ─── Update email ─────────────────────────────────────────────────────────────

  const updateEmail = useCallback(async () => {
    if (!securityForm.newEmail.trim()) {
      showToast('Veuillez saisir un nouvel email', 'error');
      return;
    }
    if (securityForm.newEmail === securityForm.currentEmail) {
      showToast('Le nouvel email est identique à l\'actuel', 'error');
      return;
    }
    setEmailSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ email: securityForm.newEmail.trim() });
      if (error) throw error;
      showToast('Un email de confirmation a été envoyé à votre nouvelle adresse', 'success');
      setSecurityForm((prev) => ({ ...prev, newEmail: '' }));
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la mise à jour de l\'email', 'error');
    } finally {
      setEmailSaving(false);
    }
  }, [securityForm]);

  // ─── Change password ──────────────────────────────────────────────────────────

  const changePassword = useCallback(async () => {
    if (!securityForm.newPassword) {
      showToast('Veuillez saisir un nouveau mot de passe', 'error');
      return;
    }
    if (securityForm.newPassword.length < 8) {
      showToast('Le mot de passe doit contenir au moins 8 caractères', 'error');
      return;
    }
    if (securityForm.newPassword !== securityForm.confirmPassword) {
      showToast('Les mots de passe ne correspondent pas', 'error');
      return;
    }
    setPwSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: securityForm.newPassword });
      if (error) throw error;
      setSecurityForm((prev) => ({ ...prev, newPassword: '', confirmPassword: '' }));
      showToast('Mot de passe modifié avec succès', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du changement de mot de passe', 'error');
    } finally {
      setPwSaving(false);
    }
  }, [securityForm]);

  const roleInfo = profile?.role ? ROLE_CONFIG[profile.role] : null;

  const inputCls = (hasIcon = true) =>
    `w-full ${hasIcon ? 'pl-10' : 'pl-3'} pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white text-slate-800 placeholder-slate-400`;

  return (
    <div className="min-h-screen bg-slate-50" style={{ fontFamily: 'DM Sans, sans-serif' }}>
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-4xl mx-auto px-4 py-8">

        {/* ── Page Header ── */}
        <div className="mb-8 flex items-start gap-4">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: '#1e3a5f' }}
          >
            <User size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Mon Compte</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Gérez vos informations personnelles, sécurité et affiliation fédérale
            </p>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">

          {/* ── Sidebar ── */}
          <aside className="lg:w-60 flex-shrink-0 space-y-4">

            {/* Avatar card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <div className="flex flex-col items-center text-center">
                <div className="relative mb-3">
                  {profileForm.avatarUrl ? (
                    <img
                      src={profileForm.avatarUrl}
                      alt={`Photo de profil de ${profileForm.fullName}`}
                      className="w-20 h-20 rounded-full object-cover border-2 border-slate-100"
                    />
                  ) : (
                    <div
                      className="w-20 h-20 rounded-full flex items-center justify-center text-white text-2xl font-bold"
                      style={{ backgroundColor: '#1e3a5f' }}
                    >
                      {profileForm.fullName?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                  )}
                  <div className="absolute -bottom-1 -right-1 w-7 h-7 bg-white border border-slate-200 rounded-full flex items-center justify-center shadow-sm">
                    <Camera size={13} className="text-slate-500" />
                  </div>
                </div>

                <p className="font-semibold text-slate-900 text-sm leading-tight">
                  {profileForm.fullName || '—'}
                </p>
                <p className="text-xs text-slate-400 mt-0.5 truncate max-w-full">
                  {profile?.email}
                </p>
                {profile?.tkdCode && (
                  <p className="text-xs font-mono text-slate-400 mt-1 bg-slate-50 px-2 py-0.5 rounded">
                    {profile.tkdCode}
                  </p>
                )}

                {/* Role badge */}
                {roleInfo && (
                  <div
                    className={`mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${roleInfo.bg} ${roleInfo.color} ${roleInfo.border}`}
                  >
                    {roleInfo.icon}
                    {roleInfo.label}
                  </div>
                )}

                {profile?.isSuperAdmin && (
                  <div className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                    <BadgeCheck size={12} />
                    Super Admin
                  </div>
                )}
              </div>
            </div>

            {/* Tab nav */}
            <nav className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {TABS.map((tab, idx) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                    idx < TABS.length - 1 ? 'border-b border-slate-100' : ''
                  } ${
                    activeTab === tab.key
                      ? 'text-white' :'text-slate-700 hover:bg-slate-50'
                  }`}
                  style={activeTab === tab.key ? { backgroundColor: '#1e3a5f' } : {}}
                >
                  <span className={activeTab === tab.key ? 'text-white' : 'text-slate-400'}>
                    {tab.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium leading-tight">{tab.label}</p>
                    <p className={`text-xs leading-tight ${activeTab === tab.key ? 'text-slate-300' : 'text-slate-400'}`}>
                      {tab.desc}
                    </p>
                  </div>
                  <ChevronRight size={13} className={activeTab === tab.key ? 'text-slate-300' : 'text-slate-300'} />
                </button>
              ))}
            </nav>
          </aside>

          {/* ── Main Content ── */}
          <main className="flex-1 min-w-0 space-y-4">

            {/* ══ PROFILE TAB ══ */}
            {activeTab === 'profile' && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h2 className="font-semibold text-slate-900">Informations personnelles</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Nom, téléphone et photo de profil</p>
                  </div>
                  <button
                    onClick={saveProfile}
                    disabled={saving}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white transition-opacity disabled:opacity-60"
                    style={{ backgroundColor: '#1e3a5f' }}
                  >
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    Sauvegarder
                  </button>
                </div>

                <div className="p-6 space-y-5">
                  {/* Avatar URL */}
                  <Field label="URL de la photo de profil" icon={<Camera size={16} />}>
                    <input
                      type="url"
                      value={profileForm.avatarUrl}
                      onChange={(e) => setProfileForm((p) => ({ ...p, avatarUrl: e.target.value }))}
                      placeholder="https://..."
                      className={inputCls()}
                    />
                  </Field>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {/* Full name */}
                    <Field label="Nom complet" icon={<User size={16} />}>
                      <input
                        type="text"
                        value={profileForm.fullName}
                        onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                        placeholder="Prénom Nom"
                        className={inputCls()}
                      />
                    </Field>

                    {/* Phone */}
                    <Field label="Téléphone" icon={<Phone size={16} />}>
                      <input
                        type="tel"
                        value={profileForm.phone}
                        onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                        placeholder="+225 XX XX XX XX XX"
                        className={inputCls()}
                      />
                    </Field>
                  </div>

                  {/* Position */}
                  <Field label="Poste / Fonction" icon={<Edit3 size={16} />} hint="Votre titre ou fonction au sein de la fédération">
                    <input
                      type="text"
                      value={profileForm.position}
                      onChange={(e) => setProfileForm((p) => ({ ...p, position: e.target.value }))}
                      placeholder="Ex: Directeur Technique, Secrétaire Général..."
                      className={inputCls()}
                    />
                  </Field>

                  {/* Address */}
                  <Field label="Adresse" icon={<MapPin size={16} />}>
                    <input
                      type="text"
                      value={profileForm.address}
                      onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
                      placeholder="Ville, Région"
                      className={inputCls()}
                    />
                  </Field>

                  {/* Read-only info */}
                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-3">
                      Informations système
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-slate-50 rounded-lg px-4 py-3">
                        <p className="text-xs text-slate-400 mb-0.5">Code TKD</p>
                        <p className="text-sm font-mono font-medium text-slate-700">
                          {profile?.tkdCode || '—'}
                        </p>
                      </div>
                      <div className="bg-slate-50 rounded-lg px-4 py-3">
                        <p className="text-xs text-slate-400 mb-0.5">Membre depuis</p>
                        <p className="text-sm font-medium text-slate-700">
                          {profile?.createdAt
                            ? new Date(profile.createdAt).toLocaleDateString('fr-FR', {
                                day: '2-digit', month: '2-digit', year: 'numeric',
                              })
                            : '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ══ SECURITY TAB ══ */}
            {activeTab === 'security' && (
              <div className="space-y-4">

                {/* Email section */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Mail size={16} className="text-slate-500" />
                      <h2 className="font-semibold text-slate-900">Adresse email</h2>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Un email de confirmation sera envoyé à la nouvelle adresse
                    </p>
                  </div>

                  <div className="p-6 space-y-4">
                    <Field label="Email actuel" icon={<Mail size={16} />}>
                      <input
                        type="email"
                        value={securityForm.currentEmail}
                        readOnly
                        className={`${inputCls()} bg-slate-50 text-slate-500 cursor-not-allowed`}
                      />
                    </Field>

                    <Field label="Nouvel email" icon={<Mail size={16} />} hint="Vous devrez confirmer le changement via un lien envoyé à la nouvelle adresse">
                      <input
                        type="email"
                        value={securityForm.newEmail}
                        onChange={(e) => setSecurityForm((p) => ({ ...p, newEmail: e.target.value }))}
                        placeholder="nouveau@email.com"
                        className={inputCls()}
                      />
                    </Field>

                    <div className="flex justify-end">
                      <button
                        onClick={updateEmail}
                        disabled={emailSaving || !securityForm.newEmail.trim()}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white transition-opacity disabled:opacity-50"
                        style={{ backgroundColor: '#1e3a5f' }}
                      >
                        {emailSaving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                        Mettre à jour l&apos;email
                      </button>
                    </div>
                  </div>
                </div>

                {/* Password section */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Key size={16} className="text-slate-500" />
                      <h2 className="font-semibold text-slate-900">Mot de passe</h2>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Minimum 8 caractères — utilisez un mot de passe fort
                    </p>
                  </div>

                  <div className="p-6 space-y-4">
                    <Field label="Nouveau mot de passe" icon={<Lock size={16} />}>
                      <input
                        type={showNewPw ? 'text' : 'password'}
                        value={securityForm.newPassword}
                        onChange={(e) => setSecurityForm((p) => ({ ...p, newPassword: e.target.value }))}
                        placeholder="••••••••"
                        className={`${inputCls()} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </Field>

                    <Field label="Confirmer le mot de passe" icon={<Lock size={16} />}>
                      <input
                        type={showConfirmPw ? 'text' : 'password'}
                        value={securityForm.confirmPassword}
                        onChange={(e) => setSecurityForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                        placeholder="••••••••"
                        className={`${inputCls()} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showConfirmPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </Field>

                    {/* Password strength indicator */}
                    {securityForm.newPassword && (
                      <div className="space-y-1.5">
                        <div className="flex gap-1">
                          {[1, 2, 3, 4].map((level) => {
                            const strength = Math.min(
                              4,
                              (securityForm.newPassword.length >= 8 ? 1 : 0) +
                              (/[A-Z]/.test(securityForm.newPassword) ? 1 : 0) +
                              (/[0-9]/.test(securityForm.newPassword) ? 1 : 0) +
                              (/[^A-Za-z0-9]/.test(securityForm.newPassword) ? 1 : 0)
                            );
                            return (
                              <div
                                key={level}
                                className={`h-1.5 flex-1 rounded-full transition-colors ${
                                  level <= strength
                                    ? strength <= 1 ? 'bg-red-400'
                                    : strength <= 2 ? 'bg-amber-400'
                                    : strength <= 3 ? 'bg-blue-400' :'bg-green-500' :'bg-slate-200'
                                }`}
                              />
                            );
                          })}
                        </div>
                        <p className="text-xs text-slate-400">
                          {(() => {
                            const s = Math.min(
                              4,
                              (securityForm.newPassword.length >= 8 ? 1 : 0) +
                              (/[A-Z]/.test(securityForm.newPassword) ? 1 : 0) +
                              (/[0-9]/.test(securityForm.newPassword) ? 1 : 0) +
                              (/[^A-Za-z0-9]/.test(securityForm.newPassword) ? 1 : 0)
                            );
                            return s <= 1 ? 'Faible' : s <= 2 ? 'Moyen' : s <= 3 ? 'Fort' : 'Très fort';
                          })()}
                        </p>
                      </div>
                    )}

                    {securityForm.newPassword && securityForm.confirmPassword &&
                      securityForm.newPassword !== securityForm.confirmPassword && (
                      <div className="flex items-center gap-2 text-red-600 text-xs">
                        <AlertCircle size={13} />
                        Les mots de passe ne correspondent pas
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        onClick={changePassword}
                        disabled={pwSaving || !securityForm.newPassword}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white transition-opacity disabled:opacity-50"
                        style={{ backgroundColor: '#1e3a5f' }}
                      >
                        {pwSaving ? <Loader2 size={14} className="animate-spin" /> : <Key size={14} />}
                        Changer le mot de passe
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ══ AFFILIATION TAB ══ */}
            {activeTab === 'affiliation' && (
              <div className="space-y-4">

                {/* Role badge card */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Shield size={16} className="text-slate-500" />
                      <h2 className="font-semibold text-slate-900">Rôle & Permissions</h2>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Votre rôle est attribué par l&apos;administration fédérale
                    </p>
                  </div>

                  <div className="p-6">
                    {roleInfo ? (
                      <div className={`rounded-xl border p-5 ${roleInfo.bg} ${roleInfo.border}`}>
                        <div className="flex items-start gap-4">
                          <div
                            className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${roleInfo.bg} border ${roleInfo.border}`}
                          >
                            <span className={`${roleInfo.color} scale-125`}>{roleInfo.icon}</span>
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-lg font-bold ${roleInfo.color}`}>
                                {roleInfo.label}
                              </span>
                              {profile?.isSuperAdmin && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-700 border border-purple-200">
                                  <BadgeCheck size={11} />
                                  Super Admin
                                </span>
                              )}
                            </div>
                            <p className={`text-sm mt-1 ${roleInfo.color} opacity-80`}>
                              {roleInfo.description}
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="text-sm text-slate-400 text-center py-4">
                        Rôle non défini
                      </div>
                    )}

                    <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-100">
                      <p className="text-xs text-slate-500 flex items-center gap-1.5">
                        <AlertCircle size={12} className="text-slate-400" />
                        Pour modifier votre rôle, contactez l&apos;administrateur fédéral.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Federation affiliation card */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Building2 size={16} className="text-slate-500" />
                      <h2 className="font-semibold text-slate-900">Affiliation Fédérale</h2>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Votre rattachement à la structure fédérale
                    </p>
                  </div>

                  <div className="p-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                        <div className="flex items-center gap-2 mb-2">
                          <Building2 size={14} className="text-slate-400" />
                          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                            Entité
                          </p>
                        </div>
                        <p className="text-sm font-semibold text-slate-800">
                          {affiliationData?.entityName || '—'}
                        </p>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                        <div className="flex items-center gap-2 mb-2">
                          <Shield size={14} className="text-slate-400" />
                          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                            Type
                          </p>
                        </div>
                        <p className="text-sm font-semibold text-slate-800 capitalize">
                          {affiliationData?.entityType
                            ? ROLE_CONFIG[affiliationData.entityType]?.label || affiliationData.entityType
                            : '—'}
                        </p>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                        <div className="flex items-center gap-2 mb-2">
                          <Hash size={14} className="text-slate-400" />
                          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                            Code TKD
                          </p>
                        </div>
                        <p className="text-sm font-mono font-semibold text-slate-800">
                          {affiliationData?.tkdCode || '—'}
                        </p>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                        <div className="flex items-center gap-2 mb-2">
                          <Calendar size={14} className="text-slate-400" />
                          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                            Membre depuis
                          </p>
                        </div>
                        <p className="text-sm font-semibold text-slate-800">
                          {affiliationData?.joinedAt
                            ? new Date(affiliationData.joinedAt).toLocaleDateString('fr-FR', {
                                day: '2-digit', month: '2-digit', year: 'numeric',
                              })
                            : '—'}
                        </p>
                      </div>
                    </div>

                    {/* Staff ID */}
                    {affiliationData?.staffId && affiliationData.staffId !== '—' && (
                      <div className="mt-4 flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <CheckCircle2 size={15} className="text-green-500 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-medium text-slate-600">Enregistrement Staff Fédéral</p>
                          <p className="text-xs font-mono text-slate-400 mt-0.5">
                            ID: {affiliationData.staffId}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

          </main>
        </div>
      </div>
    </div>
  );
}
