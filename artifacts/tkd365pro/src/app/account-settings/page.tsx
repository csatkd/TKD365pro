'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import EntityVisual, { getEntityVisualKind } from '@/components/EntityVisual';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { User, Mail, Lock, Eye, EyeOff, Shield, Bell, Globe, Sun, Moon, Monitor, Phone, Save, CheckCircle2, AlertCircle, Loader2, Key, Clock, Smartphone, ChevronRight, Users, Dumbbell, Calendar, MapPin, Settings, Download, FileText, Table, LogOut,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'profile' | 'password' | 'preferences' | 'role-config';

interface ProfileForm {
  fullName: string;
  phone: string;
  bio: string;
  city: string;
  birthYear: string;
}

interface PasswordForm {
  newPassword: string;
  confirmPassword: string;
}

interface PrefsForm {
  language: string;
  theme: string;
  notif_email: boolean;
  notif_push: boolean;
  notif_sms: boolean;
  notif_frequency: string;
  export_format: string;
  marketing_emails: boolean;
  competition_announcements: boolean;
  event_reminders: boolean;
}

// Coach-specific config
interface CoachConfig {
  speciality: string;
  max_athletes: string;
  training_days: string[];
  accepts_new_athletes: boolean;
  show_public_profile: boolean;
  contact_visible: boolean;
}

// Athlete-specific config
interface AthleteConfig {
  weight_category: string;
  discipline: string;
  belt_grade: string;
  competition_level: string;
  looking_for_coach: boolean;
  show_rankings: boolean;
  allow_contact: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS: { key: TabKey; label: string; icon: React.ReactNode; desc: string }[] = [
  { key: 'profile', label: 'Profil', icon: <User size={16} />, desc: 'Informations personnelles' },
  { key: 'password', label: 'Mot de passe', icon: <Lock size={16} />, desc: 'Sécurité du compte' },
  { key: 'preferences', label: 'Préférences', icon: <Settings size={16} />, desc: 'Langue, thème, notifications' },
  { key: 'role-config', label: 'Configuration', icon: <Shield size={16} />, desc: 'Paramètres spécifiques au rôle' },
];

const LANGUAGES = [
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'ar', label: 'العربية', flag: '🇹🇳' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
];

const THEMES = [
  { value: 'light', label: 'Clair', icon: <Sun size={18} className="text-amber-500" /> },
  { value: 'dark', label: 'Sombre', icon: <Moon size={18} className="text-indigo-500" /> },
  { value: 'system', label: 'Système', icon: <Monitor size={18} className="text-navy-500" /> },
];

const NOTIF_FREQUENCIES = [
  { value: 'realtime', label: 'Temps réel', icon: '⚡' },
  { value: 'daily', label: 'Quotidien', icon: '📅' },
  { value: 'weekly', label: 'Hebdomadaire', icon: '📆' },
];

const EXPORT_FORMATS = [
  { value: 'csv', label: 'CSV', icon: <Table size={14} className="text-emerald-600" /> },
  { value: 'xlsx', label: 'Excel', icon: <FileText size={14} className="text-green-600" /> },
  { value: 'pdf', label: 'PDF', icon: <FileText size={14} className="text-red-600" /> },
];

const COACH_SPECIALITIES = ['Kyorugi', 'Poomsae', 'Casse', 'Polyvalent', 'Jeunes', 'Compétition élite'];
const TRAINING_DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const WEIGHT_CATEGORIES = ['-49kg', '-54kg', '-58kg', '-63kg', '-68kg', '-74kg', '-80kg', '-87kg', '+87kg'];
const DISCIPLINES = ['Kyorugi', 'Poomsae', 'Casse', 'Polyvalent'];
const BELT_GRADES = ['Blanche', 'Jaune', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2ème Dan', '3ème Dan', '4ème Dan', '5ème Dan+'];
const COMPETITION_LEVELS = ['Débutant', 'Régional', 'National', 'International'];

const ROLE_LABELS: Record<string, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
};

const ROLE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  federation: { bg: 'bg-primary-50', text: 'text-primary-700', border: 'border-primary-200' },
  ligue: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  club: { bg: 'bg-secondary-50', text: 'text-secondary-700', border: 'border-secondary-200' },
  coach: { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
  arbitre: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  maitre: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
  athlete: { bg: 'bg-navy-50', text: 'text-navy-700', border: 'border-navy-200' },
};

const STRENGTH_LABELS = ['', 'Faible', 'Moyen', 'Fort', 'Très fort'];
const STRENGTH_COLORS = ['', 'bg-red-500', 'bg-amber-500', 'bg-blue-500', 'bg-emerald-500'];

function calcStrength(pw: string): number {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw)) s++;
  if (/[0-9]/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ToggleSwitch({ checked, onChange, disabled }: { checked: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onChange}
      disabled={disabled}
      className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${checked ? 'bg-primary-500' : 'bg-navy-200'} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
    </button>
  );
}

function SectionHeader({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-center gap-3 px-6 py-4 border-b border-navy-100 bg-navy-50/40">
      <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center shrink-0">
        <span className="text-primary-600">{icon}</span>
      </div>
      <div>
        <h2 className="text-sm font-700 text-navy-900">{title}</h2>
        <p className="text-xs text-navy-500">{desc}</p>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AccountSettingsPage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { toasts, removeToast, success: showSuccess, error: showError } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('profile');
  const [saving, setSaving] = useState(false);
  const [isResetMode, setIsResetMode] = useState(false);

  // Profile form
  const [profileForm, setProfileForm] = useState<ProfileForm>({
    fullName: '', phone: '', bio: '', city: '', birthYear: '',
  });

  // Password form
  const [pwForm, setPwForm] = useState<PasswordForm>({ newPassword: '', confirmPassword: '' });
  const [showPw, setShowPw] = useState({ new: false, confirm: false });
  const [pwStrength, setPwStrength] = useState(0);

  // Preferences
  const [prefs, setPrefs] = useState<PrefsForm>({
    language: 'fr', theme: 'system',
    notif_email: true, notif_push: true, notif_sms: false,
    notif_frequency: 'realtime', export_format: 'csv',
    marketing_emails: false, competition_announcements: true, event_reminders: true,
  });

  // Role-specific config
  const [coachConfig, setCoachConfig] = useState<CoachConfig>({
    speciality: 'Polyvalent', max_athletes: '20', training_days: ['Lun', 'Mer', 'Ven'],
    accepts_new_athletes: true, show_public_profile: true, contact_visible: false,
  });
  const [athleteConfig, setAthleteConfig] = useState<AthleteConfig>({
    weight_category: '-68kg', discipline: 'Kyorugi', belt_grade: '1er Dan',
    competition_level: 'National', looking_for_coach: false, show_rankings: true, allow_contact: false,
  });

  // Handle password reset flow: exchange hash token for session
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (!hash) return;
    const params = new URLSearchParams(hash.replace('#', ''));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    const type = params.get('type');
    if (accessToken && (type === 'recovery' || type === 'signup')) {
      const supabase = createClient();
      supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken ?? '' })
        .then(({ error }: { error: unknown }) => {
          if (!error) {
            setIsResetMode(type === 'recovery');
            setActiveTab('password');
            // Clean the hash from URL without reload
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
        })
        .catch(() => {/* ignore */});
    }
  }, []);

  // Load profile
  useEffect(() => {
    if (!profile) return;
    setProfileForm({
      fullName: profile.fullName || '',
      phone: (profile as any).phone || '',
      bio: (profile as any).bio || '',
      city: (profile as any).city || '',
      birthYear: (profile as any).birth_year || '',
    });
    const prefs_data = (profile as any).notification_preferences;
    if (prefs_data) {
      setPrefs((p) => ({
        ...p,
        language: (profile as any).language || 'fr',
        theme: prefs_data.theme || 'system',
        notif_email: prefs_data.email ?? true,
        notif_push: prefs_data.push ?? true,
        notif_sms: prefs_data.sms ?? false,
        notif_frequency: prefs_data.frequency || 'realtime',
        export_format: prefs_data.export_defaults?.default_format || 'csv',
        marketing_emails: prefs_data.email_optin?.marketing_emails ?? false,
        competition_announcements: prefs_data.email_optin?.competition_announcements ?? true,
        event_reminders: prefs_data.email_optin?.event_reminders ?? true,
      }));
    }
    const roleConf = (profile as any).role_config;
    if (roleConf) {
      if (profile.role === 'coach') setCoachConfig((p) => ({ ...p, ...roleConf }));
      if (profile.role === 'athlete') setAthleteConfig((p) => ({ ...p, ...roleConf }));
    }
  }, [profile]);

  // ── Save Profile ──────────────────────────────────────────────────────────
  const saveProfile = async () => {
    if (!user) return;
    if (!profileForm.fullName.trim()) { showError('Le nom complet est requis.'); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('user_profiles')
        .update({
          full_name: profileForm.fullName.trim(),
          phone: profileForm.phone.trim() || null,
          bio: profileForm.bio.trim() || null,
          city: profileForm.city.trim() || null,
          birth_year: profileForm.birthYear ? parseInt(profileForm.birthYear) : null,
        })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      showSuccess('Profil mis à jour avec succès.');
    } catch (e: any) {
      showError(e?.message || 'Erreur lors de la mise à jour du profil.');
    } finally {
      setSaving(false);
    }
  };

  // ── Save Password ─────────────────────────────────────────────────────────
  const savePassword = async () => {
    if (!pwForm.newPassword) { showError('Le nouveau mot de passe est requis.'); return; }
    if (pwForm.newPassword.length < 8) { showError('Minimum 8 caractères requis.'); return; }
    if (pwForm.newPassword !== pwForm.confirmPassword) { showError('Les mots de passe ne correspondent pas.'); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: pwForm.newPassword });
      if (error) throw error;
      setPwForm({ newPassword: '', confirmPassword: '' });
      setPwStrength(0);
      setIsResetMode(false);
      showSuccess('Mot de passe mis à jour avec succès.');
    } catch (e: any) {
      showError(e?.message || 'Erreur lors du changement de mot de passe.');
    } finally {
      setSaving(false);
    }
  };

  // ── Save Preferences ──────────────────────────────────────────────────────
  const savePreferences = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const currentPrefs = (profile as any)?.notification_preferences || {};
      const { error } = await supabase
        .from('user_profiles')
        .update({
          language: prefs.language,
          notification_preferences: {
            ...currentPrefs,
            theme: prefs.theme,
            email: prefs.notif_email,
            push: prefs.notif_push,
            sms: prefs.notif_sms,
            frequency: prefs.notif_frequency,
            export_defaults: { default_format: prefs.export_format },
            email_optin: {
              marketing_emails: prefs.marketing_emails,
              competition_announcements: prefs.competition_announcements,
              event_reminders: prefs.event_reminders,
            },
          },
        })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      showSuccess('Préférences enregistrées.');
    } catch (e: any) {
      showError(e?.message || 'Erreur lors de la mise à jour des préférences.');
    } finally {
      setSaving(false);
    }
  };

  // ── Save Role Config ──────────────────────────────────────────────────────
  const saveRoleConfig = async () => {
    if (!user || !profile) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const configData = profile.role === 'coach' ? coachConfig : athleteConfig;
      const { error } = await supabase
        .from('user_profiles')
        .update({ role_config: configData })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      showSuccess('Configuration de rôle enregistrée.');
    } catch (e: any) {
      showError(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const roleKey = profile?.role || 'athlete';
  const roleColor = ROLE_COLORS[roleKey] || ROLE_COLORS.athlete;

  const SaveButton = ({ onClick }: { onClick: () => void }) => (
    <button
      onClick={onClick}
      disabled={saving}
      className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60 shadow-sm"
    >
      {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
      {saving ? 'Enregistrement…' : 'Enregistrer'}
    </button>
  );

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-8 lg:px-8">

        {/* ── Page Header ── */}
        <div className="mb-6 flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Paramètres du Compte</h1>
            <p className="text-sm text-navy-500 mt-1">Gérez votre profil, sécurité, préférences et configuration de rôle</p>
          </div>
          {profile?.isSuperAdmin && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 text-amber-700 text-xs font-700 border border-amber-200">
              <Shield size={12} /> Super Admin
            </span>
          )}
        </div>

        <div className="flex flex-col lg:flex-row gap-6">

          {/* ── Sidebar ── */}
          <aside className="lg:w-64 shrink-0 space-y-4">

            {/* Avatar card */}
            <div className="bg-white rounded-2xl border border-navy-100 p-5 card-shadow-sm">
              <div className="flex flex-col items-center text-center gap-3">
                <EntityVisual kind={getEntityVisualKind(roleKey)} name={profile?.fullName || ''} className="h-16 w-16 shrink-0" shape="circle" />
                <div className="min-w-0 w-full">
                  <p className="text-sm font-700 text-navy-900 truncate">{profile?.fullName || '—'}</p>
                  <p className="text-xs text-navy-500 truncate mt-0.5">{profile?.email || user?.email || '—'}</p>
                  <div className="mt-2 flex items-center justify-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-700 border ${roleColor.bg} ${roleColor.text} ${roleColor.border}`}>
                      <Shield size={10} />
                      {ROLE_LABELS[roleKey] || roleKey}
                    </span>
                  </div>
                </div>
                {profile?.tkdCode && (
                  <div className="w-full pt-3 border-t border-navy-100">
                    <p className="text-xs font-mono text-navy-400 text-center">{profile.tkdCode}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Tab nav */}
            <nav className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow-sm">
              {TABS.map((tab, idx) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-all duration-150 ${idx < TABS.length - 1 ? 'border-b border-navy-50' : ''} ${activeTab === tab.key ? 'bg-primary-50' : 'hover:bg-navy-50'}`}
                >
                  <span className={`shrink-0 ${activeTab === tab.key ? 'text-primary-600' : 'text-navy-400'}`}>
                    {tab.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-600 truncate ${activeTab === tab.key ? 'text-primary-700' : 'text-navy-700'}`}>{tab.label}</p>
                    <p className="text-xs text-navy-400 truncate">{tab.desc}</p>
                  </div>
                  <ChevronRight size={14} className={activeTab === tab.key ? 'text-primary-400' : 'text-navy-300'} />
                </button>
              ))}
            </nav>

            {/* Account status */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4 card-shadow-sm space-y-3">
              <p className="text-xs font-700 text-navy-500 uppercase tracking-wide">Statut du compte</p>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${profile?.isActive ? 'bg-emerald-500' : 'bg-red-500'}`} />
                <span className={`text-xs font-600 ${profile?.isActive ? 'text-emerald-700' : 'text-red-700'}`}>
                  {profile?.isActive ? 'Compte actif' : 'Compte inactif'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={12} className="text-emerald-500" />
                <span className="text-xs text-navy-600 font-500">Email vérifié</span>
              </div>
              <button
                onClick={() => signOut()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-red-200 bg-red-50 text-red-600 text-xs font-600 hover:bg-red-100 transition-colors mt-1"
              >
                <LogOut size={12} />
                Se déconnecter
              </button>
            </div>
          </aside>

          {/* ── Main Content ── */}
          <main className="flex-1 min-w-0 space-y-5">

            {/* ══ PROFILE TAB ══ */}
            {activeTab === 'profile' && (
              <>
                {/* Personal info */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                  <SectionHeader icon={<User size={16} />} title="Informations personnelles" desc="Nom, téléphone, biographie et localisation" />
                  <div className="p-6 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Nom complet <span className="text-red-500">*</span></label>
                        <div className="relative">
                          <User size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                          <input
                            type="text"
                            value={profileForm.fullName}
                            onChange={(e) => setProfileForm((p) => ({ ...p, fullName: uppercasePersonName(e.target.value) }))}
                            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                            placeholder="Votre nom complet"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Téléphone</label>
                        <div className="relative">
                          <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                          <input
                            type="tel"
                            value={profileForm.phone}
                            onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                            placeholder="+225 XX XX XX XX XX"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Ville</label>
                        <div className="relative">
                          <MapPin size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                          <input
                            type="text"
                            value={profileForm.city}
                            onChange={(e) => setProfileForm((p) => ({ ...p, city: e.target.value }))}
                            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                            placeholder="Commune, région…"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Année de naissance</label>
                        <div className="relative">
                          <Calendar size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                          <input
                            type="number"
                            value={profileForm.birthYear}
                            onChange={(e) => setProfileForm((p) => ({ ...p, birthYear: e.target.value }))}
                            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                            placeholder="1995"
                            min="1950"
                            max="2015"
                          />
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Biographie</label>
                      <textarea
                        value={profileForm.bio}
                        onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
                        rows={3}
                        className="w-full px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all resize-none"
                        placeholder="Décrivez votre parcours en Taekwondo…"
                      />
                      <p className="text-xs text-navy-400 mt-1">{profileForm.bio.length}/300 caractères</p>
                    </div>
                    <div className="pt-1">
                      <SaveButton onClick={saveProfile} />
                    </div>
                  </div>
                </div>

                {/* Read-only identity */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                  <SectionHeader icon={<Key size={16} />} title="Identité & Rôle" desc="Informations gérées par la fédération" />
                  <div className="p-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        { label: 'Adresse email', value: profile?.email || user?.email || '—', icon: <Mail size={14} className="text-navy-400" /> },
                        { label: 'Code TKD', value: profile?.tkdCode || '—', icon: <Key size={14} className="text-navy-400" /> },
                        { label: 'Rôle', value: ROLE_LABELS[roleKey] || roleKey, icon: <Shield size={14} className="text-navy-400" /> },
                        { label: 'Membre depuis', value: profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '—', icon: <Clock size={14} className="text-navy-400" /> },
                      ].map((item) => (
                        <div key={item.label} className="flex items-start gap-3 p-3.5 rounded-xl bg-navy-50 border border-navy-100">
                          <div className="w-7 h-7 rounded-lg bg-white border border-navy-100 flex items-center justify-center shrink-0 mt-0.5">
                            {item.icon}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs text-navy-400 font-500">{item.label}</p>
                            <p className="text-sm font-600 text-navy-800 truncate mt-0.5">{item.value}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-navy-400 mt-4 flex items-center gap-1.5">
                      <AlertCircle size={12} />
                      Ces informations ne peuvent pas être modifiées ici. Contactez l'administrateur.
                    </p>
                  </div>
                </div>
              </>
            )}

            {/* ══ PASSWORD TAB ══ */}
            {activeTab === 'password' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                <SectionHeader icon={<Lock size={16} />} title="Changer le mot de passe" desc="Mettez à jour votre mot de passe de connexion" />
                <div className="p-6 space-y-5 max-w-md">
                  {isResetMode && (
                    <div className="p-3.5 rounded-xl bg-green-50 border border-green-200 flex items-start gap-2.5">
                      <CheckCircle2 size={14} className="text-green-600 shrink-0 mt-0.5" />
                      <p className="text-xs text-green-700 leading-relaxed font-600">
                        Lien de réinitialisation validé. Définissez votre nouveau mot de passe ci-dessous.
                      </p>
                    </div>
                  )}
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                    <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-700 leading-relaxed">
                      Choisissez un mot de passe fort d'au moins 8 caractères incluant majuscules, chiffres et symboles.
                    </p>
                  </div>

                  {/* New password */}
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Nouveau mot de passe</label>
                    <div className="relative">
                      <input
                        type={showPw.new ? 'text' : 'password'}
                        value={pwForm.newPassword}
                        onChange={(e) => { setPwForm((p) => ({ ...p, newPassword: e.target.value })); setPwStrength(calcStrength(e.target.value)); }}
                        placeholder="Nouveau mot de passe"
                        className="w-full px-4 py-3 pr-11 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                      />
                      <button type="button" onClick={() => setShowPw((p) => ({ ...p, new: !p.new }))} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors">
                        {showPw.new ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {pwForm.newPassword && (
                      <div className="mt-2 space-y-1">
                        <div className="flex gap-1">
                          {[1, 2, 3, 4].map((i) => (
                            <div key={i} className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${i <= pwStrength ? STRENGTH_COLORS[pwStrength] : 'bg-navy-100'}`} />
                          ))}
                        </div>
                        <p className={`text-xs font-500 ${pwStrength >= 3 ? 'text-emerald-600' : pwStrength >= 2 ? 'text-amber-600' : 'text-red-500'}`}>
                          {STRENGTH_LABELS[pwStrength]}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Confirm password */}
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Confirmer le mot de passe</label>
                    <div className="relative">
                      <input
                        type={showPw.confirm ? 'text' : 'password'}
                        value={pwForm.confirmPassword}
                        onChange={(e) => setPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                        placeholder="Confirmer le mot de passe"
                        className="w-full px-4 py-3 pr-11 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                      />
                      <button type="button" onClick={() => setShowPw((p) => ({ ...p, confirm: !p.confirm }))} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors">
                        {showPw.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {pwForm.confirmPassword && pwForm.newPassword && (
                      <div className="flex items-center gap-1.5 mt-1.5">
                        {pwForm.newPassword === pwForm.confirmPassword
                          ? <><CheckCircle2 size={12} className="text-emerald-500" /><span className="text-xs text-emerald-600 font-500">Les mots de passe correspondent</span></>
                          : <><AlertCircle size={12} className="text-red-500" /><span className="text-xs text-red-500 font-500">Les mots de passe ne correspondent pas</span></>
                        }
                      </div>
                    )}
                  </div>

                  {/* Password requirements */}
                  <div className="p-4 rounded-xl bg-navy-50 border border-navy-100 space-y-2">
                    <p className="text-xs font-700 text-navy-600 uppercase tracking-wide mb-2">Exigences</p>
                    {[
                      { label: 'Au moins 8 caractères', met: pwForm.newPassword.length >= 8 },
                      { label: 'Une lettre majuscule', met: /[A-Z]/.test(pwForm.newPassword) },
                      { label: 'Un chiffre', met: /[0-9]/.test(pwForm.newPassword) },
                      { label: 'Un caractère spécial', met: /[^A-Za-z0-9]/.test(pwForm.newPassword) },
                    ].map((req) => (
                      <div key={req.label} className="flex items-center gap-2">
                        <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${req.met ? 'bg-emerald-100' : 'bg-navy-100'}`}>
                          {req.met ? <CheckCircle2 size={10} className="text-emerald-600" /> : <span className="w-1.5 h-1.5 rounded-full bg-navy-300 block" />}
                        </div>
                        <span className={`text-xs font-500 ${req.met ? 'text-emerald-700' : 'text-navy-500'}`}>{req.label}</span>
                      </div>
                    ))}
                  </div>

                  <SaveButton onClick={savePassword} />
                </div>
              </div>
            )}

            {/* ══ PREFERENCES TAB ══ */}
            {activeTab === 'preferences' && (
              <>
                {/* Language & Theme */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                  <SectionHeader icon={<Globe size={16} />} title="Langue & Thème" desc="Interface et apparence de l'application" />
                  <div className="p-6 space-y-6">
                    <div>
                      <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Langue de l'interface</p>
                      <div className="grid grid-cols-3 gap-2.5">
                        {LANGUAGES.map((lang) => (
                          <button
                            key={lang.code}
                            onClick={() => setPrefs((p) => ({ ...p, language: lang.code }))}
                            className={`flex flex-col items-center gap-2 p-3.5 rounded-xl border-2 transition-all duration-150 ${prefs.language === lang.code ? 'border-primary-400 bg-primary-50' : 'border-navy-200 hover:border-navy-300 bg-white'}`}
                          >
                            <span className="text-2xl">{lang.flag}</span>
                            <span className={`text-xs font-700 ${prefs.language === lang.code ? 'text-primary-700' : 'text-navy-700'}`}>{lang.label}</span>
                            {prefs.language === lang.code && <CheckCircle2 size={12} className="text-primary-500" />}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Thème d'affichage</p>
                      <div className="grid grid-cols-3 gap-2.5">
                        {THEMES.map((t) => (
                          <button
                            key={t.value}
                            onClick={() => setPrefs((p) => ({ ...p, theme: t.value }))}
                            className={`flex flex-col items-center gap-2 p-3.5 rounded-xl border-2 transition-all duration-150 ${prefs.theme === t.value ? 'border-primary-400 bg-primary-50' : 'border-navy-200 hover:border-navy-300 bg-white'}`}
                          >
                            {t.icon}
                            <span className={`text-xs font-700 ${prefs.theme === t.value ? 'text-primary-700' : 'text-navy-700'}`}>{t.label}</span>
                            {prefs.theme === t.value && <CheckCircle2 size={12} className="text-primary-500" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Notifications */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                  <SectionHeader icon={<Bell size={16} />} title="Notifications" desc="Canaux et fréquence de notification" />
                  <div className="p-6 space-y-5">
                    <div>
                      <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Fréquence</p>
                      <div className="flex flex-wrap gap-2">
                        {NOTIF_FREQUENCIES.map((f) => (
                          <button
                            key={f.value}
                            onClick={() => setPrefs((p) => ({ ...p, notif_frequency: f.value }))}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl border-2 text-sm font-600 transition-all ${prefs.notif_frequency === f.value ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-navy-200 text-navy-600 hover:border-navy-300'}`}
                          >
                            <span>{f.icon}</span> {f.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Canaux</p>
                      <div className="space-y-2.5">
                        {[
                          { key: 'notif_email' as const, label: 'Email', desc: 'Notifications par email', icon: <Mail size={15} className="text-primary-500" /> },
                          { key: 'notif_push' as const, label: 'Push', desc: 'Alertes dans l\'application', icon: <Bell size={15} className="text-amber-500" /> },
                          { key: 'notif_sms' as const, label: 'SMS', desc: 'Messages texte', icon: <Smartphone size={15} className="text-green-500" /> },
                        ].map((ch) => (
                          <div key={ch.key} className="flex items-center justify-between p-3.5 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-navy-50 flex items-center justify-center">{ch.icon}</div>
                              <div>
                                <p className="text-sm font-600 text-navy-800">{ch.label}</p>
                                <p className="text-xs text-navy-500">{ch.desc}</p>
                              </div>
                            </div>
                            <ToggleSwitch checked={prefs[ch.key]} onChange={() => setPrefs((p) => ({ ...p, [ch.key]: !p[ch.key] }))} />
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Abonnements email</p>
                      <div className="space-y-2">
                        {[
                          { key: 'competition_announcements' as const, label: 'Annonces de compétitions', desc: 'Nouvelles compétitions et inscriptions' },
                          { key: 'event_reminders' as const, label: 'Rappels d\'événements', desc: 'Rappels avant les événements' },
                          { key: 'marketing_emails' as const, label: 'Emails marketing', desc: 'Offres et actualités de la fédération' },
                        ].map((item) => (
                          <div key={item.key} className="flex items-center justify-between p-3 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                            <div>
                              <p className="text-sm font-600 text-navy-800">{item.label}</p>
                              <p className="text-xs text-navy-500">{item.desc}</p>
                            </div>
                            <ToggleSwitch checked={prefs[item.key]} onChange={() => setPrefs((p) => ({ ...p, [item.key]: !p[item.key] }))} />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Export format */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                  <SectionHeader icon={<Download size={16} />} title="Format d'export par défaut" desc="Format utilisé lors des exports de données" />
                  <div className="p-6">
                    <div className="flex flex-wrap gap-2.5">
                      {EXPORT_FORMATS.map((fmt) => (
                        <button
                          key={fmt.value}
                          onClick={() => setPrefs((p) => ({ ...p, export_format: fmt.value }))}
                          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-sm font-600 transition-all ${prefs.export_format === fmt.value ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-navy-200 text-navy-600 hover:border-navy-300'}`}
                        >
                          {fmt.icon} {fmt.label}
                          {prefs.export_format === fmt.value && <CheckCircle2 size={13} className="text-primary-500 ml-1" />}
                        </button>
                      ))}
                    </div>
                    <div className="mt-5">
                      <SaveButton onClick={savePreferences} />
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ══ ROLE CONFIG TAB ══ */}
            {activeTab === 'role-config' && (
              <>
                {/* Role badge */}
                <div className={`flex items-center gap-4 p-4 rounded-2xl border ${roleColor.bg} ${roleColor.border}`}>
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${roleColor.bg} border ${roleColor.border} shrink-0`}>
                    <Shield size={22} className={roleColor.text} />
                  </div>
                  <div>
                    <p className={`text-base font-800 ${roleColor.text}`}>{ROLE_LABELS[roleKey] || roleKey}</p>
                    <p className="text-xs text-navy-500 mt-0.5">Configuration spécifique à votre rôle</p>
                  </div>
                </div>

                {/* Coach config */}
                {roleKey === 'coach' && (
                  <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                    <SectionHeader icon={<Users size={16} />} title="Configuration Coach" desc="Paramètres de votre espace entraîneur" />
                    <div className="p-6 space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Spécialité</label>
                          <select
                            value={coachConfig.speciality}
                            onChange={(e) => setCoachConfig((p) => ({ ...p, speciality: e.target.value }))}
                            className="w-full px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all bg-white"
                          >
                            {COACH_SPECIALITIES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Capacité max. athlètes</label>
                          <div className="relative">
                            <Users size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                            <input
                              type="number"
                              value={coachConfig.max_athletes}
                              onChange={(e) => setCoachConfig((p) => ({ ...p, max_athletes: e.target.value }))}
                              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                              min="1" max="100"
                            />
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Jours d'entraînement</label>
                        <div className="flex flex-wrap gap-2">
                          {TRAINING_DAYS.map((day) => (
                            <button
                              key={day}
                              onClick={() => setCoachConfig((p) => ({
                                ...p,
                                training_days: p.training_days.includes(day)
                                  ? p.training_days.filter((d) => d !== day)
                                  : [...p.training_days, day],
                              }))}
                              className={`px-3.5 py-1.5 rounded-lg border-2 text-xs font-700 transition-all ${coachConfig.training_days.includes(day) ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-navy-200 text-navy-600 hover:border-navy-300'}`}
                            >
                              {day}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-2.5">
                        {[
                          { key: 'accepts_new_athletes' as const, label: 'Accepte de nouveaux athlètes', desc: 'Visible pour les athlètes cherchant un coach' },
                          { key: 'show_public_profile' as const, label: 'Profil public visible', desc: 'Votre profil apparaît dans l\'annuaire des coachs' },
                          { key: 'contact_visible' as const, label: 'Coordonnées visibles', desc: 'Téléphone et email visibles sur le profil public' },
                        ].map((item) => (
                          <div key={item.key} className="flex items-center justify-between p-3.5 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                            <div>
                              <p className="text-sm font-600 text-navy-800">{item.label}</p>
                              <p className="text-xs text-navy-500">{item.desc}</p>
                            </div>
                            <ToggleSwitch checked={coachConfig[item.key]} onChange={() => setCoachConfig((p) => ({ ...p, [item.key]: !p[item.key] }))} />
                          </div>
                        ))}
                      </div>
                      <SaveButton onClick={saveRoleConfig} />
                    </div>
                  </div>
                )}

                {/* Athlete config */}
                {roleKey === 'athlete' && (
                  <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                    <SectionHeader icon={<Dumbbell size={16} />} title="Configuration Athlète" desc="Paramètres de votre espace athlète" />
                    <div className="p-6 space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Discipline principale</label>
                          <select
                            value={athleteConfig.discipline}
                            onChange={(e) => setAthleteConfig((p) => ({ ...p, discipline: e.target.value }))}
                            className="w-full px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all bg-white"
                          >
                            {DISCIPLINES.map((d) => <option key={d} value={d}>{d}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Catégorie de poids</label>
                          <select
                            value={athleteConfig.weight_category}
                            onChange={(e) => setAthleteConfig((p) => ({ ...p, weight_category: e.target.value }))}
                            className="w-full px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all bg-white"
                          >
                            {WEIGHT_CATEGORIES.map((w) => <option key={w} value={w}>{w}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Grade / Ceinture</label>
                          <select
                            value={athleteConfig.belt_grade}
                            onChange={(e) => setAthleteConfig((p) => ({ ...p, belt_grade: e.target.value }))}
                            className="w-full px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all bg-white"
                          >
                            {BELT_GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Niveau de compétition</label>
                          <select
                            value={athleteConfig.competition_level}
                            onChange={(e) => setAthleteConfig((p) => ({ ...p, competition_level: e.target.value }))}
                            className="w-full px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all bg-white"
                          >
                            {COMPETITION_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                          </select>
                        </div>
                      </div>
                      <div className="space-y-2.5">
                        {[
                          { key: 'looking_for_coach' as const, label: 'Recherche un coach', desc: 'Visible pour les coachs disponibles' },
                          { key: 'show_rankings' as const, label: 'Afficher mes classements', desc: 'Classements visibles sur votre profil public' },
                          { key: 'allow_contact' as const, label: 'Autoriser les contacts', desc: 'Les coachs peuvent vous contacter directement' },
                        ].map((item) => (
                          <div key={item.key} className="flex items-center justify-between p-3.5 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                            <div>
                              <p className="text-sm font-600 text-navy-800">{item.label}</p>
                              <p className="text-xs text-navy-500">{item.desc}</p>
                            </div>
                            <ToggleSwitch checked={athleteConfig[item.key]} onChange={() => setAthleteConfig((p) => ({ ...p, [item.key]: !p[item.key] }))} />
                          </div>
                        ))}
                      </div>
                      <SaveButton onClick={saveRoleConfig} />
                    </div>
                  </div>
                )}

                {/* Other roles — generic config */}
                {roleKey !== 'coach' && roleKey !== 'athlete' && (
                  <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
                    <SectionHeader icon={<Settings size={16} />} title="Configuration du rôle" desc="Paramètres de visibilité et de contact" />
                    <div className="p-6 space-y-4">
                      <div className="p-4 rounded-xl bg-navy-50 border border-navy-100">
                        <p className="text-sm text-navy-600 font-500">
                          La configuration avancée pour le rôle <span className="font-700 text-navy-800">{ROLE_LABELS[roleKey]}</span> est gérée par l'administrateur de la fédération.
                        </p>
                      </div>
                      <div className="space-y-2.5">
                        {[
                          { key: 'show_public_profile', label: 'Profil public visible', desc: 'Votre profil apparaît dans les annuaires' },
                          { key: 'allow_contact', label: 'Autoriser les contacts', desc: 'Les membres peuvent vous contacter' },
                        ].map((item) => (
                          <div key={item.key} className="flex items-center justify-between p-3.5 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                            <div>
                              <p className="text-sm font-600 text-navy-800">{item.label}</p>
                              <p className="text-xs text-navy-500">{item.desc}</p>
                            </div>
                            <ToggleSwitch checked={false} onChange={() => {}} disabled />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

          </main>
        </div>
      </div>
    </div>
  );
}
