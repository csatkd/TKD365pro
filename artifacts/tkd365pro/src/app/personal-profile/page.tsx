'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { User, Mail, Phone, Globe, Sun, Moon, Monitor, Bell, Shield, Lock, Eye, EyeOff, Save, Loader2, CheckCircle2, AlertCircle, Camera, ChevronRight, Settings, UserCheck, Dumbbell, Star, Building2, Gavel, BookOpen, Users,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'info' | 'notifications' | 'appearance' | 'privacy';

interface ProfileForm {
  fullName: string;
  phone: string;
  avatarUrl: string;
}

interface NotifPrefs {
  email: boolean;
  push: boolean;
  sms: boolean;
  new_event: boolean;
  grade_updates: boolean;
  competition_results: boolean;
  system_alerts: boolean;
  weekly_digest: boolean;
}

interface AppearancePrefs {
  language: string;
  theme: string;
}

interface PrivacySettings {
  show_public_profile: boolean;
  show_rankings: boolean;
  allow_contact: boolean;
  show_club: boolean;
  show_belt_grade: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS: { key: TabKey; label: string; icon: React.ReactNode; desc: string }[] = [
  { key: 'info', label: 'Informations', icon: <User size={16} />, desc: 'Profil personnel' },
  { key: 'notifications', label: 'Notifications', icon: <Bell size={16} />, desc: 'Canaux & types' },
  { key: 'appearance', label: 'Apparence', icon: <Sun size={16} />, desc: 'Langue & thème' },
  { key: 'privacy', label: 'Confidentialité', icon: <Shield size={16} />, desc: 'Visibilité & accès' },
];

const LANGUAGES = [
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
];

const THEMES = [
  { value: 'light', label: 'Clair', icon: <Sun size={18} className="text-amber-500" /> },
  { value: 'dark', label: 'Sombre', icon: <Moon size={18} className="text-indigo-500" /> },
  { value: 'system', label: 'Système', icon: <Monitor size={18} className="text-slate-500" /> },
];

const ROLE_LABELS: Record<string, { label: string; icon: React.ReactNode; color: string; bg: string }> = {
  federation: { label: 'Fédération', icon: <Star size={14} />, color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  ligue: { label: 'Ligue', icon: <Building2 size={14} />, color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  club: { label: 'Club', icon: <Users size={14} />, color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
  coach: { label: 'Coach', icon: <BookOpen size={14} />, color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200' },
  arbitre: { label: 'Arbitre', icon: <Gavel size={14} />, color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
  maitre: { label: 'Maître', icon: <UserCheck size={14} />, color: 'text-teal-700', bg: 'bg-teal-50 border-teal-200' },
  athlete: { label: 'Athlète', icon: <Dumbbell size={14} />, color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' },
};

// Role-specific privacy fields
const ROLE_PRIVACY_FIELDS: Record<string, { key: keyof PrivacySettings; label: string; desc: string }[]> = {
  athlete: [
    { key: 'show_public_profile', label: 'Profil public visible', desc: 'Votre profil est visible par tous les utilisateurs' },
    { key: 'show_rankings', label: 'Afficher mes classements', desc: 'Vos classements et résultats sont publics' },
    { key: 'allow_contact', label: 'Autoriser les messages', desc: 'Les coachs peuvent vous contacter' },
    { key: 'show_club', label: 'Afficher mon club', desc: 'Votre club d\'appartenance est visible' },
    { key: 'show_belt_grade', label: 'Afficher mon grade', desc: 'Votre grade de ceinture est visible' },
  ],
  coach: [
    { key: 'show_public_profile', label: 'Profil coach public', desc: 'Votre profil est visible par les athlètes' },
    { key: 'allow_contact', label: 'Autoriser les demandes', desc: 'Les athlètes peuvent vous envoyer des demandes' },
    { key: 'show_club', label: 'Afficher mon club', desc: 'Votre club d\'appartenance est visible' },
    { key: 'show_rankings', label: 'Afficher mes statistiques', desc: 'Vos statistiques de coaching sont visibles' },
  ],
  arbitre: [
    { key: 'show_public_profile', label: 'Profil arbitre public', desc: 'Votre profil est visible dans l\'annuaire' },
    { key: 'allow_contact', label: 'Autoriser les messages', desc: 'Les organisateurs peuvent vous contacter' },
    { key: 'show_club', label: 'Afficher mon club', desc: 'Votre affiliation est visible' },
  ],
  maitre: [
    { key: 'show_public_profile', label: 'Profil maître public', desc: 'Votre profil est visible dans l\'annuaire' },
    { key: 'allow_contact', label: 'Autoriser les messages', desc: 'Les clubs peuvent vous contacter' },
    { key: 'show_belt_grade', label: 'Afficher mon grade', desc: 'Votre grade Dan est visible' },
  ],
  club: [
    { key: 'show_public_profile', label: 'Profil gestionnaire public', desc: 'Votre profil est visible par les membres' },
    { key: 'allow_contact', label: 'Autoriser les messages', desc: 'Les athlètes peuvent vous contacter' },
    { key: 'show_club', label: 'Afficher mon club', desc: 'Votre club est visible dans l\'annuaire' },
  ],
  federation: [
    { key: 'show_public_profile', label: 'Profil fédéral public', desc: 'Votre profil est visible par les membres' },
    { key: 'allow_contact', label: 'Autoriser les messages', desc: 'Les clubs peuvent vous contacter' },
  ],
  ligue: [
    { key: 'show_public_profile', label: 'Profil ligue public', desc: 'Votre profil est visible par les clubs' },
    { key: 'allow_contact', label: 'Autoriser les messages', desc: 'Les clubs peuvent vous contacter' },
    { key: 'show_club', label: 'Afficher ma ligue', desc: 'Votre ligue est visible dans l\'annuaire' },
  ],
};

const NOTIF_TYPES: { key: keyof NotifPrefs; label: string; desc: string; roles?: string[] }[] = [
  { key: 'new_event', label: 'Nouveaux événements', desc: 'Alertes pour les nouveaux événements et compétitions' },
  { key: 'competition_results', label: 'Résultats de compétition', desc: 'Scores et classements mis à jour' },
  { key: 'grade_updates', label: 'Mises à jour de grade', desc: 'Résultats de passages de grade', roles: ['athlete', 'maitre', 'coach'] },
  { key: 'system_alerts', label: 'Alertes système', desc: 'Notifications importantes de la plateforme' },
  { key: 'weekly_digest', label: 'Résumé hebdomadaire', desc: 'Récapitulatif des activités de la semaine' },
];

// ─── Toggle Component ─────────────────────────────────────────────────────────

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
        checked ? 'bg-navy-600' : 'bg-slate-200'
      }`}
      style={{ backgroundColor: checked ? '#1e3a5f' : undefined }}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PersonalProfilePage() {
  const { profile, refreshProfile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabKey>('info');
  const [saving, setSaving] = useState(false);

  // Info form
  const [profileForm, setProfileForm] = useState<ProfileForm>({
    fullName: '',
    phone: '',
    avatarUrl: '',
  });

  // Notification prefs
  const [notifPrefs, setNotifPrefs] = useState<NotifPrefs>({
    email: true,
    push: true,
    sms: false,
    new_event: true,
    grade_updates: true,
    competition_results: true,
    system_alerts: true,
    weekly_digest: false,
  });

  // Appearance
  const [appearance, setAppearance] = useState<AppearancePrefs>({
    language: 'fr',
    theme: 'light',
  });

  // Privacy
  const [privacy, setPrivacy] = useState<PrivacySettings>({
    show_public_profile: true,
    show_rankings: true,
    allow_contact: true,
    show_club: true,
    show_belt_grade: true,
  });

  // Password change
  const [showPwSection, setShowPwSection] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);

  // Load profile data
  useEffect(() => {
    if (!profile) return;
    setProfileForm({
      fullName: profile.fullName || '',
      phone: '',
      avatarUrl: profile.avatarUrl || '',
    });

    // Load full profile from DB for phone, language, notification_preferences
    const loadFull = async () => {
      const { data } = await supabase
        .from('user_profiles')
        .select('phone, language, notification_preferences')
        .eq('id', profile.id)
        .single();
      if (data) {
        setProfileForm((prev) => ({ ...prev, phone: data.phone || '' }));
        setAppearance((prev) => ({ ...prev, language: data.language || 'fr' }));
        if (data.notification_preferences) {
          const np = data.notification_preferences as Record<string, boolean>;
          setNotifPrefs((prev) => ({
            ...prev,
            email: np.email ?? true,
            push: np.push ?? true,
            sms: np.sms ?? false,
            new_event: np.new_event ?? true,
            grade_updates: np.grade_updates ?? true,
            competition_results: np.competition_results ?? true,
            system_alerts: np.system_alerts ?? true,
            weekly_digest: np.weekly_digest ?? false,
          }));
        }
      }
    };

    // Load privacy settings from notification_preferences table (extended)
    const loadPrivacy = async () => {
      const { data } = await supabase
        .from('notification_preferences')
        .select('notif_type, in_app')
        .eq('user_id', profile.id)
        .in('notif_type', ['show_public_profile', 'show_rankings', 'allow_contact', 'show_club', 'show_belt_grade']);
      if (data && data.length > 0) {
        const map: Partial<PrivacySettings> = {};
        data.forEach((row) => {
          (map as Record<string, boolean>)[row.notif_type] = row.in_app;
        });
        setPrivacy((prev) => ({ ...prev, ...map }));
      }
    };

    loadFull();
    loadPrivacy();
  }, [profile?.id]);

  // Save info
  const saveInfo = useCallback(async () => {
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

  // Save notifications
  const saveNotifications = useCallback(async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({
          notification_preferences: notifPrefs,
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);
      if (error) throw error;
      showToast('Préférences de notifications sauvegardées', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  }, [profile, notifPrefs]);

  // Save appearance
  const saveAppearance = useCallback(async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({
          language: appearance.language,
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);
      if (error) throw error;
      showToast('Préférences d\'apparence sauvegardées', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  }, [profile, appearance]);

  // Save privacy (upsert into notification_preferences table)
  const savePrivacy = useCallback(async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const upserts = Object.entries(privacy).map(([key, val]) => ({
        user_id: profile.id,
        notif_type: key,
        in_app: val as boolean,
        email_enabled: false,
        push_enabled: false,
        min_priority: 'low',
      }));
      const { error } = await supabase
        .from('notification_preferences')
        .upsert(upserts, { onConflict: 'user_id,notif_type' });
      if (error) throw error;
      showToast('Paramètres de confidentialité sauvegardés', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  }, [profile, privacy]);

  // Change password
  const changePassword = useCallback(async () => {
    if (newPassword !== confirmPassword) {
      showToast('Les mots de passe ne correspondent pas', 'error');
      return;
    }
    if (newPassword.length < 8) {
      showToast('Le mot de passe doit contenir au moins 8 caractères', 'error');
      return;
    }
    setPwSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setShowPwSection(false);
      showToast('Mot de passe modifié avec succès', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du changement de mot de passe', 'error');
    } finally {
      setPwSaving(false);
    }
  }, [newPassword, confirmPassword]);

  const roleInfo = profile?.role ? ROLE_LABELS[profile.role] : null;
  const privacyFields = profile?.role ? (ROLE_PRIVACY_FIELDS[profile.role] || ROLE_PRIVACY_FIELDS['athlete']) : ROLE_PRIVACY_FIELDS['athlete'];
  const visibleNotifTypes = NOTIF_TYPES.filter(
    (n) => !n.roles || (profile?.role && n.roles.includes(profile.role))
  );

  const handleSave = () => {
    if (activeTab === 'info') saveInfo();
    else if (activeTab === 'notifications') saveNotifications();
    else if (activeTab === 'appearance') saveAppearance();
    else if (activeTab === 'privacy') savePrivacy();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-navy-700 flex items-center justify-center" style={{ backgroundColor: '#1e3a5f' }}>
              <User size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Mon Profil
              </h1>
              <p className="text-sm text-slate-500">Gérez vos informations personnelles et préférences</p>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar */}
          <aside className="lg:w-64 flex-shrink-0">
            {/* Profile card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-4 shadow-sm">
              <div className="flex flex-col items-center text-center">
                <div className="relative mb-3">
                  {profileForm.avatarUrl ? (
                    <img
                      src={profileForm.avatarUrl}
                      alt={`Avatar de ${profileForm.fullName}`}
                      className="w-20 h-20 rounded-full object-cover border-2 border-slate-200"
                    />
                  ) : (
                    <div
                      className="w-20 h-20 rounded-full flex items-center justify-center text-white text-2xl font-bold"
                      style={{ backgroundColor: '#1e3a5f' }}
                    >
                      {profileForm.fullName?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                  )}
                </div>
                <p className="font-semibold text-slate-900 text-sm leading-tight">{profileForm.fullName || '—'}</p>
                <p className="text-xs text-slate-500 mt-0.5 truncate max-w-full">{profile?.email}</p>
                {profile?.tkdCode && (
                  <p className="text-xs font-mono text-slate-400 mt-1">{profile.tkdCode}</p>
                )}
                {roleInfo && (
                  <span className={`mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${roleInfo.bg} ${roleInfo.color}`}>
                    {roleInfo.icon}
                    {roleInfo.label}
                  </span>
                )}
              </div>
            </div>

            {/* Tab nav */}
            <nav className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors border-b border-slate-100 last:border-0 ${
                    activeTab === tab.key
                      ? 'bg-slate-900 text-white' :'text-slate-700 hover:bg-slate-50'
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
                  <ChevronRight size={14} className={activeTab === tab.key ? 'text-slate-300' : 'text-slate-300'} />
                </button>
              ))}
            </nav>
          </aside>

          {/* Main content */}
          <main className="flex-1 min-w-0">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Tab header */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-slate-900">
                    {TABS.find((t) => t.key === activeTab)?.label}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {TABS.find((t) => t.key === activeTab)?.desc}
                  </p>
                </div>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white transition-opacity disabled:opacity-60"
                  style={{ backgroundColor: '#1e3a5f' }}
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Sauvegarder
                </button>
              </div>

              <div className="p-6">
                {/* ── INFO TAB ── */}
                {activeTab === 'info' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">
                          Nom complet
                        </label>
                        <div className="relative">
                          <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={profileForm.fullName}
                            onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                            className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                            placeholder="Votre nom complet"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">
                          Email
                        </label>
                        <div className="relative">
                          <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="email"
                            value={profile?.email || ''}
                            disabled
                            className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-slate-100 text-slate-500 cursor-not-allowed"
                          />
                        </div>
                        <p className="text-xs text-slate-400 mt-1">L'email ne peut pas être modifié ici</p>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">
                          Téléphone
                        </label>
                        <div className="relative">
                          <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="tel"
                            value={profileForm.phone}
                            onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                            className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                            placeholder="+225 XX XX XX XX XX"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">
                          Code TKD
                        </label>
                        <div className="relative">
                          <Shield size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={profile?.tkdCode || '—'}
                            disabled
                            className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-slate-100 text-slate-500 cursor-not-allowed font-mono"
                          />
                        </div>
                        <p className="text-xs text-slate-400 mt-1">Attribué par la fédération</p>
                      </div>
                    </div>

                    {/* Avatar URL */}
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1.5">
                        URL de l'avatar
                      </label>
                      <div className="relative">
                        <Camera size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="url"
                          value={profileForm.avatarUrl}
                          onChange={(e) => setProfileForm((p) => ({ ...p, avatarUrl: e.target.value }))}
                          className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                          placeholder="https://example.com/photo.jpg"
                        />
                      </div>
                    </div>

                    {/* Role info */}
                    {roleInfo && (
                      <div className={`rounded-xl border p-4 ${roleInfo.bg}`}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={roleInfo.color}>{roleInfo.icon}</span>
                          <span className={`text-sm font-semibold ${roleInfo.color}`}>Rôle : {roleInfo.label}</span>
                        </div>
                        <p className="text-xs text-slate-600">
                          Votre rôle détermine vos accès et fonctionnalités disponibles sur la plateforme.
                          Pour modifier votre rôle, contactez un administrateur fédéral.
                        </p>
                      </div>
                    )}

                    {/* Password change section */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <button
                        onClick={() => setShowPwSection((v) => !v)}
                        className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <Lock size={16} className="text-slate-500" />
                          <span className="text-sm font-medium text-slate-700">Changer le mot de passe</span>
                        </div>
                        <ChevronRight size={16} className={`text-slate-400 transition-transform ${showPwSection ? 'rotate-90' : ''}`} />
                      </button>
                      {showPwSection && (
                        <div className="p-4 space-y-4 border-t border-slate-200">
                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">
                              Nouveau mot de passe
                            </label>
                            <div className="relative">
                              <input
                                type={showPw ? 'text' : 'password'}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="w-full pr-10 pl-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                                placeholder="Minimum 8 caractères"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPw((v) => !v)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                              >
                                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">
                              Confirmer le mot de passe
                            </label>
                            <input
                              type={showPw ? 'text' : 'password'}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              className="w-full pl-3 pr-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                              placeholder="Répétez le mot de passe"
                            />
                          </div>
                          {confirmPassword && newPassword !== confirmPassword && (
                            <div className="flex items-center gap-2 text-red-600 text-xs">
                              <AlertCircle size={13} />
                              Les mots de passe ne correspondent pas
                            </div>
                          )}
                          <button
                            onClick={changePassword}
                            disabled={pwSaving || !newPassword || newPassword !== confirmPassword}
                            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-50 transition-opacity"
                            style={{ backgroundColor: '#1e3a5f' }}
                          >
                            {pwSaving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                            Confirmer le changement
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ── NOTIFICATIONS TAB ── */}
                {activeTab === 'notifications' && (
                  <div className="space-y-6">
                    {/* Channels */}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-800 mb-3">Canaux de notification</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {[
                          { key: 'email' as const, label: 'Email', desc: 'Notifications par email', icon: <Mail size={18} className="text-blue-500" /> },
                          { key: 'push' as const, label: 'Push', desc: 'Notifications dans l\'app', icon: <Bell size={18} className="text-violet-500" /> },
                          { key: 'sms' as const, label: 'SMS', desc: 'Notifications par SMS', icon: <Phone size={18} className="text-green-500" /> },
                        ].map((ch) => (
                          <div
                            key={ch.key}
                            className={`flex items-center justify-between p-4 rounded-xl border transition-colors cursor-pointer ${
                              notifPrefs[ch.key]
                                ? 'border-slate-300 bg-slate-50' :'border-slate-200 bg-white'
                            }`}
                            onClick={() => setNotifPrefs((p) => ({ ...p, [ch.key]: !p[ch.key] }))}
                          >
                            <div className="flex items-center gap-3">
                              {ch.icon}
                              <div>
                                <p className="text-sm font-medium text-slate-800">{ch.label}</p>
                                <p className="text-xs text-slate-500">{ch.desc}</p>
                              </div>
                            </div>
                            <Toggle
                              checked={notifPrefs[ch.key]}
                              onChange={(v) => setNotifPrefs((p) => ({ ...p, [ch.key]: v }))}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Notification types */}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-800 mb-3">Types de notifications</h3>
                      <div className="space-y-2">
                        {visibleNotifTypes.map((nt) => (
                          <div
                            key={nt.key}
                            className="flex items-center justify-between p-4 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors"
                          >
                            <div>
                              <p className="text-sm font-medium text-slate-800">{nt.label}</p>
                              <p className="text-xs text-slate-500 mt-0.5">{nt.desc}</p>
                            </div>
                            <Toggle
                              checked={notifPrefs[nt.key] as boolean}
                              onChange={(v) => setNotifPrefs((p) => ({ ...p, [nt.key]: v }))}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Role-specific note */}
                    {profile?.role && (
                      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                        <p className="text-xs text-blue-700">
                          <strong>Note :</strong> Certaines notifications sont filtrées selon votre rôle ({ROLE_LABELS[profile.role]?.label}).
                          Les alertes critiques de la plateforme sont toujours envoyées.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* ── APPEARANCE TAB ── */}
                {activeTab === 'appearance' && (
                  <div className="space-y-6">
                    {/* Language */}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                        <Globe size={16} className="text-slate-500" />
                        Langue de l'interface
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {LANGUAGES.map((lang) => (
                          <button
                            key={lang.code}
                            onClick={() => setAppearance((p) => ({ ...p, language: lang.code }))}
                            className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all text-left ${
                              appearance.language === lang.code
                                ? 'border-slate-800 bg-slate-50' :'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                            style={appearance.language === lang.code ? { borderColor: '#1e3a5f' } : {}}
                          >
                            <span className="text-2xl">{lang.flag}</span>
                            <div>
                              <p className="text-sm font-medium text-slate-800">{lang.label}</p>
                              <p className="text-xs text-slate-500">{lang.code.toUpperCase()}</p>
                            </div>
                            {appearance.language === lang.code && (
                              <CheckCircle2 size={16} className="ml-auto text-slate-700" style={{ color: '#1e3a5f' }} />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Theme */}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                        <Sun size={16} className="text-slate-500" />
                        Thème d'affichage
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {THEMES.map((th) => (
                          <button
                            key={th.value}
                            onClick={() => setAppearance((p) => ({ ...p, theme: th.value }))}
                            className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all text-left ${
                              appearance.theme === th.value
                                ? 'border-slate-800 bg-slate-50' :'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                            style={appearance.theme === th.value ? { borderColor: '#1e3a5f' } : {}}
                          >
                            {th.icon}
                            <p className="text-sm font-medium text-slate-800">{th.label}</p>
                            {appearance.theme === th.value && (
                              <CheckCircle2 size={16} className="ml-auto" style={{ color: '#1e3a5f' }} />
                            )}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-slate-400 mt-2">
                        Le thème sombre sera disponible dans une prochaine mise à jour.
                      </p>
                    </div>
                  </div>
                )}

                {/* ── PRIVACY TAB ── */}
                {activeTab === 'privacy' && (
                  <div className="space-y-6">
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                      <div className="flex items-start gap-2">
                        <Shield size={16} className="text-amber-600 mt-0.5 flex-shrink-0" />
                        <p className="text-xs text-amber-700">
                          Ces paramètres contrôlent la visibilité de votre profil et de vos données sur la plateforme TKD365.
                          Les paramètres disponibles varient selon votre rôle ({roleInfo?.label}).
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {privacyFields.map((field) => (
                        <div
                          key={field.key}
                          className="flex items-center justify-between p-4 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors"
                        >
                          <div className="flex-1 pr-4">
                            <p className="text-sm font-medium text-slate-800">{field.label}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{field.desc}</p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={`text-xs font-medium ${privacy[field.key] ? 'text-green-600' : 'text-slate-400'}`}>
                              {privacy[field.key] ? 'Activé' : 'Désactivé'}
                            </span>
                            <Toggle
                              checked={privacy[field.key]}
                              onChange={(v) => setPrivacy((p) => ({ ...p, [field.key]: v }))}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Data summary */}
                    <div className="border border-slate-200 rounded-xl p-4">
                      <h4 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                        <Settings size={14} className="text-slate-500" />
                        Résumé de confidentialité
                      </h4>
                      <div className="grid grid-cols-2 gap-2">
                        {privacyFields.map((field) => (
                          <div key={field.key} className="flex items-center gap-2">
                            {privacy[field.key] ? (
                              <CheckCircle2 size={13} className="text-green-500 flex-shrink-0" />
                            ) : (
                              <AlertCircle size={13} className="text-slate-300 flex-shrink-0" />
                            )}
                            <span className="text-xs text-slate-600 truncate">{field.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
