'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  User, Phone, Mail, Shield, Building2, Camera, Save,
  Bell, Globe, Lock, CheckCircle2, AlertCircle, Loader2,
  ChevronDown, Eye, EyeOff
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { validateUserProfileForm } from '@/lib/validation';


// ─── Types ────────────────────────────────────────────────────────────────────

interface NotificationPreferences {
  email: boolean;
  push: boolean;
  sms: boolean;
  new_event: boolean;
  competition_results: boolean;
  grade_updates: boolean;
  system_alerts: boolean;
  weekly_digest: boolean;
}

interface ProfileForm {
  full_name: string;
  phone: string;
  club_id: string;
  ligue_id: string;
  language: string;
  avatar_url: string;
}

interface AthleteForm {
  belt: string;
}

const BELT_OPTIONS = [
  { value: 'blanche', label: 'Blanche', color: 'bg-white border border-gray-300' },
  { value: 'jaune', label: 'Jaune', color: 'bg-yellow-400' },
  { value: 'orange', label: 'Orange', color: 'bg-orange-500' },
  { value: 'verte', label: 'Verte', color: 'bg-green-500' },
  { value: 'bleue', label: 'Bleue', color: 'bg-blue-600' },
  { value: 'rouge', label: 'Rouge', color: 'bg-red-600' },
  { value: 'noire', label: 'Noire (1er Dan)', color: 'bg-gray-900' },
  { value: 'noire_2', label: 'Noire (2e Dan)', color: 'bg-gray-900' },
  { value: 'noire_3', label: 'Noire (3e Dan)', color: 'bg-gray-900' },
  { value: 'noire_4', label: 'Noire (4e Dan)', color: 'bg-gray-900' },
  { value: 'noire_5', label: 'Noire (5e Dan+)', color: 'bg-gray-900' },
];

const LANGUAGE_OPTIONS = [
  { value: 'fr', label: 'Français' },
  { value: 'ar', label: 'العربية' },
  { value: 'en', label: 'English' },
];

const ROLE_LABELS: Record<string, string> = {
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
  athlete: 'Athlète',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function UserProfilePage() {
  const { profile, refreshProfile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [activeTab, setActiveTab] = useState<'personal' | 'preferences' | 'notifications' | 'security'>('personal');

  const [profileForm, setProfileForm] = useState<ProfileForm>({
    full_name: '',
    phone: '',
    club_id: '',
    ligue_id: '',
    language: 'fr',
    avatar_url: '',
  });

  const [athleteForm, setAthleteForm] = useState<AthleteForm>({ belt: 'blanche' });
  const [athleteId, setAthleteId] = useState<string | null>(null);

  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>({
    email: true,
    push: true,
    sms: false,
    new_event: true,
    competition_results: true,
    grade_updates: true,
    system_alerts: true,
    weekly_digest: false,
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  const [profileFormErrors, setProfileFormErrors] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Load profile data ──────────────────────────────────────────────────────

  const loadProfile = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const supabase = createClient();

      // Load user_profiles
      const { data: up } = await supabase
        .from('user_profiles')
        .select('full_name, phone, club_id, ligue_id, language, avatar_url, notification_preferences')
        .eq('id', profile.id)
        .single();

      if (up) {
        setProfileForm({
          full_name: up.full_name || '',
          phone: up.phone || '',
          club_id: up.club_id || '',
          ligue_id: up.ligue_id || '',
          language: up.language || 'fr',
          avatar_url: up.avatar_url || '',
        });
        if (up.avatar_url) setAvatarPreview(up.avatar_url);
        if (up.notification_preferences) {
          setNotifPrefs((prev) => ({ ...prev, ...up.notification_preferences }));
        }
      }

      // Load athlete belt if role is athlete
      if (profile.role === 'athlete') {
        const { data: ath } = await supabase
          .from('athletes')
          .select('id, belt')
          .eq('email', profile.email)
          .maybeSingle();
        if (ath) {
          setAthleteId(ath.id);
          setAthleteForm({ belt: ath.belt || 'blanche' });
        }
      }
    } catch (err) {
      console.error('Profile load error:', err);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // ── Avatar upload ──────────────────────────────────────────────────────────

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;

    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      showToast('La photo ne doit pas dépasser 5 Mo.', 'error');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Format accepté : JPG, PNG, WebP.', 'error');
      return;
    }

    // Local preview
    const reader = new FileReader();
    reader.onload = (ev) => setAvatarPreview(ev.target?.result as string);
    reader.readAsDataURL(file);

    setUploadingAvatar(true);
    try {
      const supabase = createClient();
      const ext = file.name.split('.').pop();
      const path = `avatars/${profile.id}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('id-photos')
        .upload(path, file, { upsert: true, cacheControl: '3600' });

      if (uploadErr) throw uploadErr;

      const { data: urlData } = supabase.storage.from('id-photos').getPublicUrl(path);
      const publicUrl = urlData?.publicUrl || '';

      const { error: updateErr } = await supabase
        .from('user_profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', profile.id);

      if (updateErr) throw updateErr;

      setProfileForm((prev) => ({ ...prev, avatar_url: publicUrl }));
      setAvatarPreview(publicUrl);
      await refreshProfile();
      showToast('Photo de profil mise à jour.', 'success');
    } catch (err: any) {
      console.error('Avatar upload error:', err);
      showToast('Erreur lors du téléchargement de la photo.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  // ── Save personal info ─────────────────────────────────────────────────────

  const handleSavePersonal = async () => {
    if (!profile) return;

    const { valid, errors } = validateUserProfileForm({
      full_name: profileForm.full_name,
      phone: profileForm.phone,
    });
    if (!valid) {
      setProfileFormErrors(errors);
      showToast('Veuillez corriger les erreurs dans le formulaire.', 'error');
      return;
    }
    setProfileFormErrors({});

    setSaving(true);
    try {
      const supabase = createClient();

      const { error } = await supabase
        .from('user_profiles')
        .update({
          full_name: profileForm.full_name,
          phone: profileForm.phone,
          club_id: profileForm.club_id || null,
          ligue_id: profileForm.ligue_id || null,
        })
        .eq('id', profile.id);

      if (error) throw error;

      // Update athlete belt if applicable
      if (profile.role === 'athlete' && athleteId) {
        const { error: athErr } = await supabase
          .from('athletes')
          .update({ belt: athleteForm.belt })
          .eq('id', athleteId);
        if (athErr) console.error('Belt update error:', athErr);
      }

      await refreshProfile();
      showToast('Profil mis à jour avec succès.', 'success');
    } catch (err: any) {
      console.error('Save personal error:', err);
      showToast('Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── Save preferences ───────────────────────────────────────────────────────

  const handleSavePreferences = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('user_profiles')
        .update({ language: profileForm.language })
        .eq('id', profile.id);
      if (error) throw error;
      await refreshProfile();
      showToast('Préférences enregistrées.', 'success');
    } catch (err: any) {
      console.error('Save preferences error:', err);
      showToast('Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── Save notifications ─────────────────────────────────────────────────────

  const handleSaveNotifications = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('user_profiles')
        .update({ notification_preferences: notifPrefs })
        .eq('id', profile.id);
      if (error) throw error;
      showToast('Paramètres de notification enregistrés.', 'success');
    } catch (err: any) {
      console.error('Save notifications error:', err);
      showToast('Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── Change password ────────────────────────────────────────────────────────

  const handleChangePassword = async () => {
    if (!newPassword || newPassword !== confirmPassword) {
      showToast('Les mots de passe ne correspondent pas.', 'error');
      return;
    }
    if (newPassword.length < 8) {
      showToast('Le mot de passe doit contenir au moins 8 caractères.', 'error');
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Mot de passe modifié avec succès.', 'success');
    } catch (err: any) {
      console.error('Password change error:', err);
      showToast(err.message || 'Erreur lors du changement de mot de passe.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  const tabs = [
    { id: 'personal', label: 'Informations', icon: User },
    { id: 'preferences', label: 'Préférences', icon: Globe },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'security', label: 'Sécurité', icon: Lock },
  ] as const;

  const selectedBelt = BELT_OPTIONS.find((b) => b.value === athleteForm.belt);

  return (
    <div className="min-h-screen bg-background">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* ── Page Header ── */}
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-800 text-navy-900">Mon Profil</h1>
          <p className="text-sm text-navy-500 mt-1">Gérez vos informations personnelles et vos préférences</p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 size={32} className="animate-spin text-primary-500" />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
            {/* ── Left: Avatar + Identity Card ── */}
            <div className="space-y-4">
              {/* Avatar Card */}
              <div className="bg-white rounded-2xl border border-border p-6 flex flex-col items-center gap-4">
                <div className="relative">
                  <div className="w-24 h-24 rounded-full overflow-hidden bg-navy-100 flex items-center justify-center ring-4 ring-primary-100">
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt="Photo de profil de l'utilisateur"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User size={40} className="text-navy-400" />
                    )}
                  </div>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-primary-500 hover:bg-primary-600 text-white flex items-center justify-center shadow-md transition-colors disabled:opacity-60"
                    aria-label="Changer la photo de profil"
                  >
                    {uploadingAvatar ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Camera size={14} />
                    )}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleAvatarChange}
                  />
                </div>

                <div className="text-center">
                  <p className="font-700 text-navy-900 text-base leading-tight">
                    {profileForm.full_name || profile?.email || '—'}
                  </p>
                  <p className="text-xs text-navy-500 mt-0.5">{profile?.email}</p>
                  {profile?.role && (
                    <span className="inline-block mt-2 px-2.5 py-0.5 rounded-full text-xs font-600 bg-primary-100 text-primary-700">
                      {ROLE_LABELS[profile.role] || profile.role}
                    </span>
                  )}
                </div>

                <p className="text-xs text-navy-400 text-center">
                  JPG, PNG ou WebP · max 5 Mo
                </p>
              </div>

              {/* Identity Info Card */}
              <div className="bg-white rounded-2xl border border-border p-5 space-y-3">
                <p className="text-xs font-700 text-navy-500 uppercase tracking-wide">Identifiant TKD</p>
                <div className="flex items-center gap-2">
                  <Shield size={16} className="text-primary-500 shrink-0" />
                  <span className="text-sm font-600 text-navy-800 font-mono">
                    {profile?.tkdCode || '—'}
                  </span>
                </div>
                {profileForm.club_id && (
                  <div className="flex items-center gap-2">
                    <Building2 size={16} className="text-navy-400 shrink-0" />
                    <span className="text-sm text-navy-700">{profileForm.club_id}</span>
                  </div>
                )}
                {profile?.role === 'athlete' && selectedBelt && (
                  <div className="flex items-center gap-2">
                    <span className={`w-4 h-4 rounded-sm shrink-0 ${selectedBelt.color}`} />
                    <span className="text-sm text-navy-700">Ceinture {selectedBelt.label}</span>
                  </div>
                )}
              </div>

              {/* Tab Nav (mobile: horizontal scroll, desktop: vertical) */}
              <nav className="bg-white rounded-2xl border border-border overflow-hidden">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`w-full flex items-center gap-3 px-5 py-3.5 text-left text-sm font-600 transition-colors border-b border-border last:border-0 ${
                        activeTab === tab.id
                          ? 'bg-primary-50 text-primary-700' :'text-navy-600 hover:bg-navy-50'
                      }`}
                    >
                      <Icon size={16} className={activeTab === tab.id ? 'text-primary-600' : 'text-navy-400'} />
                      {tab.label}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* ── Right: Tab Content ── */}
            <div className="bg-white rounded-2xl border border-border p-6 sm:p-8">
              {/* ── Personal Info Tab ── */}
              {activeTab === 'personal' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-700 text-navy-900">Informations personnelles</h2>
                    <p className="text-sm text-navy-500 mt-0.5">Mettez à jour vos coordonnées et informations de club</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {/* Full Name */}
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">
                        Nom complet <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input
                          type="text"
                          value={profileForm.full_name}
                          onChange={(e) => { setProfileForm((p) => ({ ...p, full_name: e.target.value })); setProfileFormErrors(fe => ({ ...fe, full_name: '' })); }}
                          placeholder="Votre nom complet"
                          className={`w-full pl-9 pr-4 py-2.5 rounded-xl border bg-background text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 transition ${profileFormErrors.full_name ? 'border-red-400 focus:ring-red-300' : 'border-border focus:ring-primary-300 focus:border-primary-400'}`}
                        />
                      </div>
                      {profileFormErrors.full_name && (
                        <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{profileFormErrors.full_name}</p>
                      )}
                    </div>

                    {/* Email (read-only) */}
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">
                        Adresse e-mail
                      </label>
                      <div className="relative">
                        <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input
                          type="email"
                          value={profile?.email || ''}
                          readOnly
                          className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-border bg-navy-50 text-sm text-navy-500 cursor-not-allowed"
                        />
                      </div>
                      <p className="text-xs text-navy-400 mt-1">L'adresse e-mail ne peut pas être modifiée ici.</p>
                    </div>

                    {/* Phone */}
                    <div>
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">Téléphone</label>
                      <div className="relative">
                        <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input
                          type="tel"
                          value={profileForm.phone}
                          onChange={(e) => { setProfileForm((p) => ({ ...p, phone: e.target.value })); setProfileFormErrors(fe => ({ ...fe, phone: '' })); }}
                          placeholder="+225 XX XX XX XX XX"
                          className={`w-full pl-9 pr-4 py-2.5 rounded-xl border bg-background text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 transition ${profileFormErrors.phone ? 'border-red-400 focus:ring-red-300' : 'border-border focus:ring-primary-300 focus:border-primary-400'}`}
                        />
                      </div>
                      {profileFormErrors.phone && (
                        <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{profileFormErrors.phone}</p>
                      )}
                    </div>

                    {/* Club */}
                    <div>
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">Club</label>
                      <div className="relative">
                        <Building2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input
                          type="text"
                          value={profileForm.club_id}
                          onChange={(e) => setProfileForm((p) => ({ ...p, club_id: e.target.value }))}
                          placeholder="Nom ou code du club"
                          className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-border bg-background text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition"
                        />
                      </div>
                    </div>

                    {/* Ligue */}
                    <div>
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">Ligue</label>
                      <input
                        type="text"
                        value={profileForm.ligue_id}
                        onChange={(e) => setProfileForm((p) => ({ ...p, ligue_id: e.target.value }))}
                        placeholder="Ligue de wilaya"
                        className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition"
                      />
                    </div>

                    {/* Belt Rank (athletes only) */}
                    {profile?.role === 'athlete' && (
                      <div>
                        <label className="block text-sm font-600 text-navy-700 mb-1.5">Grade / Ceinture</label>
                        <div className="relative">
                          <span className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 rounded-sm ${selectedBelt?.color || 'bg-white border border-gray-300'}`} />
                          <select
                            value={athleteForm.belt}
                            onChange={(e) => setAthleteForm({ belt: e.target.value })}
                            className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-border bg-background text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition appearance-none"
                          >
                            {BELT_OPTIONS.map((b) => (
                              <option key={b.value} value={b.value}>{b.label}</option>
                            ))}
                          </select>
                          <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={handleSavePersonal}
                      disabled={saving}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-600 transition-colors disabled:opacity-60 min-h-[44px]"
                    >
                      {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}

              {/* ── Preferences Tab ── */}
              {activeTab === 'preferences' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-700 text-navy-900">Préférences</h2>
                    <p className="text-sm text-navy-500 mt-0.5">Personnalisez votre expérience sur la plateforme</p>
                  </div>

                  <div className="space-y-5">
                    {/* Language */}
                    <div>
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">Langue d'interface</label>
                      <div className="relative">
                        <Globe size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <select
                          value={profileForm.language}
                          onChange={(e) => setProfileForm((p) => ({ ...p, language: e.target.value }))}
                          className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-border bg-background text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition appearance-none"
                        >
                          {LANGUAGE_OPTIONS.map((l) => (
                            <option key={l.value} value={l.value}>{l.label}</option>
                          ))}
                        </select>
                        <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                      </div>
                    </div>

                    {/* Role display */}
                    <div>
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">Rôle sur la plateforme</label>
                      <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-navy-50">
                        <Shield size={16} className="text-primary-500" />
                        <span className="text-sm font-600 text-navy-700">
                          {ROLE_LABELS[profile?.role || ''] || profile?.role || '—'}
                        </span>
                        <span className="ml-auto text-xs text-navy-400">Non modifiable</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={handleSavePreferences}
                      disabled={saving}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-600 transition-colors disabled:opacity-60 min-h-[44px]"
                    >
                      {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}

              {/* ── Notifications Tab ── */}
              {activeTab === 'notifications' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-700 text-navy-900">Notifications</h2>
                    <p className="text-sm text-navy-500 mt-0.5">Choisissez comment et quand vous souhaitez être notifié</p>
                  </div>

                  {/* Channels */}
                  <div>
                    <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Canaux de notification</p>
                    <div className="space-y-3">
                      {([
                        { key: 'email', label: 'E-mail', desc: 'Recevoir les notifications par e-mail' },
                        { key: 'push', label: 'Notifications push', desc: 'Alertes dans le navigateur' },
                        { key: 'sms', label: 'SMS', desc: 'Recevoir les alertes par SMS' },
                      ] as { key: keyof NotificationPreferences; label: string; desc: string }[]).map((item) => (
                        <label key={item.key} className="flex items-center justify-between p-4 rounded-xl border border-border hover:bg-navy-50 cursor-pointer transition-colors">
                          <div>
                            <p className="text-sm font-600 text-navy-800">{item.label}</p>
                            <p className="text-xs text-navy-500">{item.desc}</p>
                          </div>
                          <div
                            onClick={() => setNotifPrefs((p) => ({ ...p, [item.key]: !p[item.key] }))}
                            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${notifPrefs[item.key] ? 'bg-primary-500' : 'bg-navy-200'}`}
                          >
                            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${notifPrefs[item.key] ? 'translate-x-5' : 'translate-x-0'}`} />
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Event types */}
                  <div>
                    <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Types d'événements</p>
                    <div className="space-y-3">
                      {([
                        { key: 'new_event', label: 'Nouveaux événements', desc: 'Compétitions, formations, passages de grade' },
                        { key: 'competition_results', label: 'Résultats de compétition', desc: 'Scores et classements publiés' },
                        { key: 'grade_updates', label: 'Mises à jour de grade', desc: 'Résultats de passages de ceinture' },
                        { key: 'system_alerts', label: 'Alertes système', desc: 'Maintenance et mises à jour importantes' },
                        { key: 'weekly_digest', label: 'Récapitulatif hebdomadaire', desc: 'Résumé des activités de la semaine' },
                      ] as { key: keyof NotificationPreferences; label: string; desc: string }[]).map((item) => (
                        <label key={item.key} className="flex items-center justify-between p-4 rounded-xl border border-border hover:bg-navy-50 cursor-pointer transition-colors">
                          <div>
                            <p className="text-sm font-600 text-navy-800">{item.label}</p>
                            <p className="text-xs text-navy-500">{item.desc}</p>
                          </div>
                          <div
                            onClick={() => setNotifPrefs((p) => ({ ...p, [item.key]: !p[item.key] }))}
                            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${notifPrefs[item.key] ? 'bg-primary-500' : 'bg-navy-200'}`}
                          >
                            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${notifPrefs[item.key] ? 'translate-x-5' : 'translate-x-0'}`} />
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={handleSaveNotifications}
                      disabled={saving}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-600 transition-colors disabled:opacity-60 min-h-[44px]"
                    >
                      {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}

              {/* ── Security Tab ── */}
              {activeTab === 'security' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-700 text-navy-900">Sécurité</h2>
                    <p className="text-sm text-navy-500 mt-0.5">Modifiez votre mot de passe pour sécuriser votre compte</p>
                  </div>

                  <div className="space-y-4">
                    {/* Current password */}
                    <div>
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">Mot de passe actuel</label>
                      <div className="relative">
                        <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input
                          type={showCurrentPwd ? 'text' : 'password'}
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-border bg-background text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPwd(!showCurrentPwd)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                          aria-label="Afficher/masquer le mot de passe actuel"
                        >
                          {showCurrentPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    {/* New password */}
                    <div>
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">Nouveau mot de passe</label>
                      <div className="relative">
                        <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input
                          type={showNewPwd ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Minimum 8 caractères"
                          className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-border bg-background text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPwd(!showNewPwd)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                          aria-label="Afficher/masquer le nouveau mot de passe"
                        >
                          {showNewPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {newPassword.length > 0 && newPassword.length < 8 && (
                        <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                          <AlertCircle size={12} /> Au moins 8 caractères requis
                        </p>
                      )}
                    </div>

                    {/* Confirm password */}
                    <div>
                      <label className="block text-sm font-600 text-navy-700 mb-1.5">Confirmer le mot de passe</label>
                      <div className="relative">
                        <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Répétez le nouveau mot de passe"
                          className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-border bg-background text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition"
                        />
                      </div>
                      {confirmPassword.length > 0 && newPassword !== confirmPassword && (
                        <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                          <AlertCircle size={12} /> Les mots de passe ne correspondent pas
                        </p>
                      )}
                      {confirmPassword.length > 0 && newPassword === confirmPassword && newPassword.length >= 8 && (
                        <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
                          <CheckCircle2 size={12} /> Les mots de passe correspondent
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={handleChangePassword}
                      disabled={saving || !newPassword || newPassword !== confirmPassword || newPassword.length < 8}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-600 transition-colors disabled:opacity-60 min-h-[44px]"
                    >
                      {saving ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
                      Modifier le mot de passe
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
