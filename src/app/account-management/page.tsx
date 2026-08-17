'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  User, Bell, Lock, Key, Mail, Save, Eye, EyeOff,
  CheckCircle2, Shield, Camera, Edit3, Phone, Globe,
  AlertTriangle, Fingerprint, ToggleLeft, ToggleRight,
  ChevronRight, Sparkles, RefreshCw,
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


type Tab = 'profile' | 'password' | 'notifications';

interface ProfileForm {
  fullName: string;
  phone: string;
  bio: string;
  language: string;
}

interface PasswordForm {
  newPassword: string;
  confirmPassword: string;
}

interface NotifChannel {
  key: string;
  label: string;
  desc: string;
  icon: React.ElementType;
  color: string;
}

interface NotifEvent {
  key: string;
  label: string;
  desc: string;
  category: string;
}

const LANGUAGES = [
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'ar', label: 'العربية', flag: '🇹🇳' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
];

const NOTIF_CHANNELS: NotifChannel[] = [
  { key: 'email', label: 'Email', desc: 'Notifications par email via Resend', icon: Mail, color: 'text-blue-600' },
  { key: 'push', label: 'Push in-app', desc: 'Alertes dans l\'application', icon: Bell, color: 'text-primary-600' },
  { key: 'sms', label: 'SMS', desc: 'Messages texte sur votre mobile', icon: Phone, color: 'text-emerald-600' },
];

const NOTIF_EVENTS: NotifEvent[] = [
  { key: 'registration_confirmation', label: 'Confirmations d\'inscription', desc: 'Email de confirmation après inscription à un événement', category: 'Inscriptions' },
  { key: 'payment_receipt', label: 'Reçus de paiement', desc: 'Reçu automatique après chaque paiement validé', category: 'Paiements' },
  { key: 'referee_summons', label: 'Convocations arbitre', desc: 'Convocations officielles pour les désignations d\'arbitrage', category: 'Arbitrage' },
  { key: 'protest_updates', label: 'Mises à jour protestations', desc: 'Suivi des réclamations et décisions du jury', category: 'Compétitions' },
  { key: 'grade_results', label: 'Résultats de grade', desc: 'Résultats des passages de ceinture', category: 'Grades' },
  { key: 'competition_results', label: 'Résultats de compétition', desc: 'Scores et classements mis à jour', category: 'Compétitions' },
  { key: 'event_reminders', label: 'Rappels d\'événements', desc: 'Rappels 24h avant chaque événement', category: 'Événements' },
  { key: 'system_alerts', label: 'Alertes système', desc: 'Notifications importantes de la plateforme', category: 'Système' },
  { key: 'weekly_digest', label: 'Résumé hebdomadaire', desc: 'Récapitulatif des activités de la semaine', category: 'Système' },
];

const roleLabel: Record<string, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
};

const roleColor: Record<string, string> = {
  federation: 'bg-primary-100 text-primary-700',
  ligue: 'bg-blue-100 text-blue-700',
  club: 'bg-secondary-100 text-secondary-700',
  coach: 'bg-purple-100 text-purple-700',
  arbitre: 'bg-amber-100 text-amber-700',
  maitre: 'bg-red-100 text-red-700',
  athlete: 'bg-navy-100 text-navy-700',
};

export default function AccountManagementPage() {
  const { user, profile, refreshProfile } = useAuth();
  const { success, error, toasts, removeToast } = useToast();
  const [activeTab, setActiveTab] = useState<Tab>('profile');
  const [saving, setSaving] = useState(false);

  // Profile form
  const [profileForm, setProfileForm] = useState<ProfileForm>({
    fullName: '', phone: '', bio: '', language: 'fr',
  });

  // Password form
  const [passwordForm, setPasswordForm] = useState<PasswordForm>({
    newPassword: '', confirmPassword: '',
  });
  const [showPw, setShowPw] = useState({ new: false, confirm: false });
  const [pwStrength, setPwStrength] = useState(0);

  // Notification prefs
  const [channels, setChannels] = useState<Record<string, boolean>>({
    email: true, push: true, sms: false,
  });
  const [events, setEvents] = useState<Record<string, boolean>>({
    registration_confirmation: true,
    payment_receipt: true,
    referee_summons: true,
    protest_updates: true,
    grade_results: true,
    competition_results: true,
    event_reminders: true,
    system_alerts: true,
    weekly_digest: false,
  });

  useEffect(() => {
    if (!profile) return;
    setProfileForm({
      fullName: profile.fullName || '',
      phone: (profile as any).phone || '',
      bio: (profile as any).bio || '',
      language: (profile as any).language || 'fr',
    });
    const prefs = (profile as any).notification_preferences;
    if (prefs) {
      const ch: Record<string, boolean> = {};
      const ev: Record<string, boolean> = {};
      NOTIF_CHANNELS.forEach((c) => { ch[c.key] = prefs[c.key] ?? channels[c.key]; });
      NOTIF_EVENTS.forEach((e) => { ev[e.key] = prefs[e.key] ?? events[e.key]; });
      if (Object.keys(ch).length) setChannels(ch);
      if (Object.keys(ev).length) setEvents(ev);
    }
  }, [profile]);

  const calcStrength = (pw: string) => {
    let s = 0;
    if (pw.length >= 8) s++;
    if (/[A-Z]/.test(pw)) s++;
    if (/[0-9]/.test(pw)) s++;
    if (/[^A-Za-z0-9]/.test(pw)) s++;
    return s;
  };

  const handlePwChange = (val: string) => {
    setPasswordForm((p) => ({ ...p, newPassword: val }));
    setPwStrength(calcStrength(val));
  };

  const saveProfile = async () => {
    if (!user) return;
    if (!profileForm.fullName.trim()) { error('Le nom complet est requis.'); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({
          full_name: profileForm.fullName.trim(),
          phone: profileForm.phone.trim() || null,
          bio: profileForm.bio.trim() || null,
          language: profileForm.language,
        })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      await refreshProfile();
      success('Profil mis à jour avec succès.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async () => {
    if (!passwordForm.newPassword) { error('Le nouveau mot de passe est requis.'); return; }
    if (passwordForm.newPassword.length < 8) { error('Minimum 8 caractères requis.'); return; }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) { error('Les mots de passe ne correspondent pas.'); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.updateUser({ password: passwordForm.newPassword });
      if (authErr) throw authErr;
      setPasswordForm({ newPassword: '', confirmPassword: '' });
      setPwStrength(0);
      success('Mot de passe mis à jour avec succès.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors du changement de mot de passe.');
    } finally {
      setSaving(false);
    }
  };

  const saveNotifications = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const prefs = { ...channels, ...events };
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ notification_preferences: prefs })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success('Préférences de notification enregistrées.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const strengthColors = ['bg-red-400', 'bg-orange-400', 'bg-yellow-400', 'bg-emerald-500'];
  const strengthLabels = ['Très faible', 'Faible', 'Moyen', 'Fort'];

  const tabs: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: 'profile', label: 'Profil', icon: User },
    { key: 'password', label: 'Mot de passe', icon: Lock },
    { key: 'notifications', label: 'Notifications', icon: Bell },
  ];

  const groupedEvents = NOTIF_EVENTS.reduce<Record<string, NotifEvent[]>>((acc, ev) => {
    if (!acc[ev.category]) acc[ev.category] = [];
    acc[ev.category].push(ev);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-4xl mx-auto px-4 py-8 lg:px-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
              <User size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-800 text-navy-900">Gestion du compte</h1>
              <p className="text-sm text-navy-500">Profil, sécurité et préférences de notification</p>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Left sidebar */}
          <aside className="lg:w-64 shrink-0 space-y-4">
            {/* Avatar card */}
            <div className="bg-white rounded-2xl border border-navy-100 p-5 card-shadow-sm">
              <div className="flex flex-col items-center text-center gap-3">
                <div className="relative">
                  <div className="w-20 h-20 rounded-2xl gradient-orange flex items-center justify-center text-white text-3xl font-800 shadow-lg">
                    {profile?.fullName?.charAt(0)?.toUpperCase() || '?'}
                  </div>
                  <button className="absolute -bottom-1 -right-1 w-7 h-7 bg-white border-2 border-navy-100 rounded-lg flex items-center justify-center shadow-sm hover:bg-navy-50 transition-colors">
                    <Camera size={12} className="text-navy-500" />
                  </button>
                </div>
                <div>
                  <p className="font-700 text-navy-900 text-sm">{profile?.fullName || '—'}</p>
                  <p className="text-xs text-navy-400 truncate max-w-[180px]">{profile?.email}</p>
                  {profile?.role && (
                    <span className={`inline-block mt-1 text-xs font-600 px-2 py-0.5 rounded-full ${roleColor[profile.role] || 'bg-navy-100 text-navy-600'}`}>
                      {roleLabel[profile.role] || profile.role}
                    </span>
                  )}
                </div>
                {profile?.tkdCode && (
                  <div className="w-full bg-navy-50 rounded-lg px-3 py-2">
                    <p className="text-xs text-navy-400">Code TKD</p>
                    <p className="text-sm font-700 text-navy-700 font-mono">{profile.tkdCode}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Tab nav */}
            <nav className="bg-white rounded-2xl border border-navy-100 p-2 card-shadow-sm space-y-1">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-600 transition-all ${
                      active
                        ? 'bg-primary-50 text-primary-700 border border-primary-100' :'text-navy-600 hover:bg-navy-50'
                    }`}
                  >
                    <Icon size={16} className={active ? 'text-primary-600' : 'text-navy-400'} />
                    {tab.label}
                    {active && <ChevronRight size={14} className="ml-auto text-primary-400" />}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Main content */}
          <div className="flex-1 min-w-0">
            {/* ── Profile Tab ── */}
            {activeTab === 'profile' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2">
                    <Edit3 size={18} className="text-primary-600" />
                    <h2 className="text-base font-700 text-navy-900">Informations personnelles</h2>
                  </div>
                  <p className="text-xs text-navy-400 mt-0.5">Modifiez vos informations de profil</p>
                </div>
                <div className="p-6 space-y-5">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
                    <input
                      type="text"
                      value={profileForm.fullName}
                      onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                      className="w-full border border-navy-200 rounded-xl px-4 py-3 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 min-h-[48px]"
                      placeholder="Votre nom complet"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Email</label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-300" />
                      <input
                        type="email"
                        value={profile?.email || ''}
                        disabled
                        className="w-full border border-navy-100 rounded-xl pl-10 pr-4 py-3 text-sm text-navy-400 bg-navy-50 cursor-not-allowed min-h-[48px]"
                      />
                    </div>
                    <p className="text-xs text-navy-400 mt-1">L&apos;email ne peut pas être modifié ici.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
                    <div className="relative">
                      <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-300" />
                      <input
                        type="tel"
                        value={profileForm.phone}
                        onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                        className="w-full border border-navy-200 rounded-xl pl-10 pr-4 py-3 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 min-h-[48px]"
                        placeholder="+216 XX XXX XXX"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Biographie</label>
                    <textarea
                      value={profileForm.bio}
                      onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
                      rows={3}
                      className="w-full border border-navy-200 rounded-xl px-4 py-3 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 resize-none"
                      placeholder="Quelques mots sur vous..."
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">
                      <Globe size={13} className="inline mr-1" />
                      Langue de l&apos;interface
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {LANGUAGES.map((lang) => (
                        <button
                          key={lang.code}
                          onClick={() => setProfileForm((p) => ({ ...p, language: lang.code }))}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-600 transition-all min-h-[48px] ${
                            profileForm.language === lang.code
                              ? 'border-primary-400 bg-primary-50 text-primary-700' :'border-navy-200 text-navy-600 hover:bg-navy-50'
                          }`}
                        >
                          <span className="text-base">{lang.flag}</span>
                          <span className="text-xs">{lang.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={saveProfile}
                      disabled={saving}
                      className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-6 py-2.5 rounded-xl text-sm font-700 transition-colors disabled:opacity-60 min-h-[48px]"
                    >
                      {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                      Enregistrer le profil
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Password Tab ── */}
            {activeTab === 'password' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2">
                    <Shield size={18} className="text-primary-600" />
                    <h2 className="text-base font-700 text-navy-900">Sécurité du compte</h2>
                  </div>
                  <p className="text-xs text-navy-400 mt-0.5">Changez votre mot de passe</p>
                </div>
                <div className="p-6 space-y-5">
                  {/* Security tips */}
                  <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex gap-3">
                    <Sparkles size={16} className="text-blue-500 shrink-0 mt-0.5" />
                    <div className="text-xs text-blue-700 space-y-1">
                      <p className="font-700">Conseils pour un mot de passe sécurisé :</p>
                      <ul className="list-disc list-inside space-y-0.5 text-blue-600">
                        <li>Au moins 8 caractères</li>
                        <li>Majuscules et minuscules</li>
                        <li>Chiffres et caractères spéciaux</li>
                        <li>Évitez les informations personnelles</li>
                      </ul>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Nouveau mot de passe *</label>
                    <div className="relative">
                      <Key size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-300" />
                      <input
                        type={showPw.new ? 'text' : 'password'}
                        value={passwordForm.newPassword}
                        onChange={(e) => handlePwChange(e.target.value)}
                        className="w-full border border-navy-200 rounded-xl pl-10 pr-10 py-3 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 min-h-[48px]"
                        placeholder="Nouveau mot de passe"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((p) => ({ ...p, new: !p.new }))}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                      >
                        {showPw.new ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {/* Strength meter */}
                    {passwordForm.newPassword && (
                      <div className="mt-2 space-y-1">
                        <div className="flex gap-1">
                          {[0, 1, 2, 3].map((i) => (
                            <div
                              key={i}
                              className={`h-1.5 flex-1 rounded-full transition-colors ${
                                i < pwStrength ? strengthColors[pwStrength - 1] : 'bg-navy-100'
                              }`}
                            />
                          ))}
                        </div>
                        <p className={`text-xs font-600 ${
                          pwStrength <= 1 ? 'text-red-500' : pwStrength === 2 ? 'text-yellow-600' : pwStrength === 3 ? 'text-orange-500' : 'text-emerald-600'
                        }`}>
                          {pwStrength > 0 ? strengthLabels[pwStrength - 1] : ''}
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Confirmer le mot de passe *</label>
                    <div className="relative">
                      <Fingerprint size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-300" />
                      <input
                        type={showPw.confirm ? 'text' : 'password'}
                        value={passwordForm.confirmPassword}
                        onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                        className={`w-full border rounded-xl pl-10 pr-10 py-3 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px] ${
                          passwordForm.confirmPassword && passwordForm.newPassword !== passwordForm.confirmPassword
                            ? 'border-red-300 bg-red-50'
                            : passwordForm.confirmPassword && passwordForm.newPassword === passwordForm.confirmPassword
                            ? 'border-emerald-300 bg-emerald-50' :'border-navy-200'
                        }`}
                        placeholder="Confirmer le mot de passe"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((p) => ({ ...p, confirm: !p.confirm }))}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                      >
                        {showPw.confirm ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      {passwordForm.confirmPassword && passwordForm.newPassword === passwordForm.confirmPassword && (
                        <CheckCircle2 size={15} className="absolute right-10 top-1/2 -translate-y-1/2 text-emerald-500" />
                      )}
                    </div>
                    {passwordForm.confirmPassword && passwordForm.newPassword !== passwordForm.confirmPassword && (
                      <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                        <AlertTriangle size={11} /> Les mots de passe ne correspondent pas
                      </p>
                    )}
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={savePassword}
                      disabled={saving || !passwordForm.newPassword}
                      className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-6 py-2.5 rounded-xl text-sm font-700 transition-colors disabled:opacity-60 min-h-[48px]"
                    >
                      {saving ? <RefreshCw size={15} className="animate-spin" /> : <Lock size={15} />}
                      Changer le mot de passe
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Notifications Tab ── */}
            {activeTab === 'notifications' && (
              <div className="space-y-4">
                {/* Channels */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <div className="flex items-center gap-2">
                      <Bell size={18} className="text-primary-600" />
                      <h2 className="text-base font-700 text-navy-900">Canaux de notification</h2>
                    </div>
                    <p className="text-xs text-navy-400 mt-0.5">Choisissez comment recevoir vos notifications</p>
                  </div>
                  <div className="p-6 space-y-3">
                    {NOTIF_CHANNELS.map((ch) => {
                      const Icon = ch.icon;
                      const enabled = channels[ch.key] ?? false;
                      return (
                        <div key={ch.key} className="flex items-center justify-between p-4 rounded-xl border border-navy-100 hover:bg-navy-50 transition-colors">
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-xl bg-navy-50 flex items-center justify-center`}>
                              <Icon size={16} className={ch.color} />
                            </div>
                            <div>
                              <p className="text-sm font-700 text-navy-800">{ch.label}</p>
                              <p className="text-xs text-navy-400">{ch.desc}</p>
                            </div>
                          </div>
                          <button
                            onClick={() => setChannels((p) => ({ ...p, [ch.key]: !p[ch.key] }))}
                            className="shrink-0"
                          >
                            {enabled
                              ? <ToggleRight size={28} className="text-primary-600" />
                              : <ToggleLeft size={28} className="text-navy-300" />
                            }
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Events by category */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <h2 className="text-base font-700 text-navy-900">Types de notifications</h2>
                    <p className="text-xs text-navy-400 mt-0.5">Activez ou désactivez chaque type d&apos;alerte</p>
                  </div>
                  <div className="p-6 space-y-6">
                    {Object.entries(groupedEvents).map(([category, evList]) => (
                      <div key={category}>
                        <p className="text-xs font-700 text-navy-400 uppercase tracking-wider mb-3">{category}</p>
                        <div className="space-y-2">
                          {evList.map((ev) => {
                            const enabled = events[ev.key] ?? false;
                            return (
                              <div key={ev.key} className="flex items-center justify-between p-3 rounded-xl hover:bg-navy-50 transition-colors">
                                <div>
                                  <p className="text-sm font-600 text-navy-800">{ev.label}</p>
                                  <p className="text-xs text-navy-400">{ev.desc}</p>
                                </div>
                                <button
                                  onClick={() => setEvents((p) => ({ ...p, [ev.key]: !p[ev.key] }))}
                                  className="shrink-0 ml-4"
                                >
                                  {enabled
                                    ? <ToggleRight size={26} className="text-primary-600" />
                                    : <ToggleLeft size={26} className="text-navy-300" />
                                  }
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={saveNotifications}
                    disabled={saving}
                    className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-6 py-2.5 rounded-xl text-sm font-700 transition-colors disabled:opacity-60 min-h-[48px]"
                  >
                    {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                    Enregistrer les préférences
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
