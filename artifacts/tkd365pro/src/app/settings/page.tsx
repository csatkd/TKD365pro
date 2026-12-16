'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  User, Bell, Globe, Lock, Key, Phone, Mail, Save, Eye, EyeOff,
  RefreshCw, CheckCircle2, Shield, Smartphone, ChevronRight, AlertTriangle,
  Sun, Moon, Monitor, Download, FileText, Table, Clock, MailCheck,
} from 'lucide-react';

type SectionKey = 'contact' | 'notifications' | 'language' | 'theme' | 'email-optin' | 'export' | 'security';

interface NavItem {
  key: SectionKey;
  label: string;
  icon: React.ReactNode;
  desc: string;
}

const navItems: NavItem[] = [
  { key: 'contact', label: 'Informations de contact', icon: <User size={18} />, desc: 'Nom, email, téléphone' },
  { key: 'notifications', label: 'Notifications', icon: <Bell size={18} />, desc: 'Fréquence et canaux' },
  { key: 'language', label: 'Langue & Région', icon: <Globe size={18} />, desc: 'Langue de l\'interface' },
  { key: 'theme', label: 'Thème & Affichage', icon: <Sun size={18} />, desc: 'Apparence de l\'interface' },
  { key: 'email-optin', label: 'Opt-in Email', icon: <MailCheck size={18} />, desc: 'Abonnements et communications' },
  { key: 'export', label: 'Paramètres d\'export', icon: <Download size={18} />, desc: 'Format et options par défaut' },
  { key: 'security', label: 'Sécurité du compte', icon: <Lock size={18} />, desc: 'Mot de passe et PIN' },
];

const LANGUAGES = [
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'ar', label: 'العربية', flag: '🇹🇳' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
];

interface NotifPref {
  key: string;
  label: string;
  desc: string;
}

const NOTIF_PREFS: NotifPref[] = [
  { key: 'new_event', label: 'Nouveaux événements', desc: 'Alertes pour les nouveaux événements et compétitions' },
  { key: 'grade_updates', label: 'Mises à jour de grade', desc: 'Résultats de passages de grade' },
  { key: 'competition_results', label: 'Résultats de compétition', desc: 'Scores et classements mis à jour' },
  { key: 'system_alerts', label: 'Alertes système', desc: 'Notifications importantes de la plateforme' },
  { key: 'weekly_digest', label: 'Résumé hebdomadaire', desc: 'Récapitulatif des activités de la semaine' },
];

const NOTIF_FREQUENCIES = [
  { value: 'realtime', label: 'Temps réel', desc: 'Dès qu\'un événement se produit', icon: '⚡' },
  { value: 'hourly', label: 'Toutes les heures', desc: 'Regroupées chaque heure', icon: '🕐' },
  { value: 'daily', label: 'Quotidien', desc: 'Un résumé chaque jour', icon: '📅' },
  { value: 'weekly', label: 'Hebdomadaire', desc: 'Un résumé chaque semaine', icon: '📆' },
];

const THEMES = [
  { value: 'light', label: 'Clair', desc: 'Interface lumineuse', icon: <Sun size={20} className="text-amber-500" /> },
  { value: 'dark', label: 'Sombre', desc: 'Interface sombre', icon: <Moon size={20} className="text-indigo-500" /> },
  { value: 'system', label: 'Système', desc: 'Suit les préférences OS', icon: <Monitor size={20} className="text-navy-500" /> },
];

const EXPORT_FORMATS = [
  { value: 'csv', label: 'CSV', desc: 'Valeurs séparées par virgule', icon: <Table size={16} className="text-emerald-600" /> },
  { value: 'xlsx', label: 'Excel (XLSX)', desc: 'Classeur Microsoft Excel', icon: <FileText size={16} className="text-green-600" /> },
  { value: 'pdf', label: 'PDF', desc: 'Document portable', icon: <FileText size={16} className="text-red-600" /> },
];

interface ContactForm {
  fullName: string;
  email: string;
  phone: string;
}

interface NotifForm {
  email: boolean;
  push: boolean;
  sms: boolean;
  new_event: boolean;
  grade_updates: boolean;
  competition_results: boolean;
  system_alerts: boolean;
  weekly_digest: boolean;
  frequency: string;
}

interface EmailOptinForm {
  marketing_emails: boolean;
  competition_announcements: boolean;
  grade_results_email: boolean;
  event_reminders: boolean;
  newsletter: boolean;
  partner_offers: boolean;
}

interface ExportForm {
  default_format: string;
  include_headers: boolean;
  date_format: string;
  encoding: string;
  include_metadata: boolean;
}

interface SecurityForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  newPin: string;
  confirmPin: string;
}

export default function PersonalSettingsPage() {
  const { user, profile, refreshProfile } = useAuth();
  const { success, error, toasts, removeToast } = useToast();
  const [activeSection, setActiveSection] = useState<SectionKey>('contact');
  const [saving, setSaving] = useState(false);

  // Contact form
  const [contact, setContact] = useState<ContactForm>({ fullName: '', email: '', phone: '' });

  // Notification preferences
  const [notif, setNotif] = useState<NotifForm>({
    email: true, push: true, sms: false,
    new_event: true, grade_updates: true, competition_results: true,
    system_alerts: true, weekly_digest: false,
    frequency: 'realtime',
  });

  // Language
  const [language, setLanguage] = useState('fr');

  // Theme
  const [theme, setTheme] = useState('system');

  // Email opt-in
  const [emailOptin, setEmailOptin] = useState<EmailOptinForm>({
    marketing_emails: false,
    competition_announcements: true,
    grade_results_email: true,
    event_reminders: true,
    newsletter: false,
    partner_offers: false,
  });

  // Export defaults
  const [exportDefaults, setExportDefaults] = useState<ExportForm>({
    default_format: 'csv',
    include_headers: true,
    date_format: 'DD/MM/YYYY',
    encoding: 'utf-8',
    include_metadata: false,
  });

  // Security
  const [security, setSecurity] = useState<SecurityForm>({
    currentPassword: '', newPassword: '', confirmPassword: '',
    newPin: '', confirmPin: '',
  });
  const [showPw, setShowPw] = useState({ current: false, new: false, confirm: false });
  const [showPin, setShowPin] = useState({ new: false, confirm: false });

  // Load profile data
  useEffect(() => {
    if (!profile) return;
    setContact({
      fullName: profile.fullName || '',
      email: profile.email || '',
      phone: (profile as any).phone || '',
    });
    setLanguage((profile as any).language || 'fr');
    const prefs = (profile as any).notification_preferences;
    if (prefs) {
      setNotif((prev) => ({ ...prev, ...prefs }));
      if (prefs.theme) setTheme(prefs.theme);
      if (prefs.email_optin) setEmailOptin((prev) => ({ ...prev, ...prefs.email_optin }));
      if (prefs.export_defaults) setExportDefaults((prev) => ({ ...prev, ...prefs.export_defaults }));
    }
  }, [profile]);

  // ── Save Contact Info ─────────────────────────────────────────────────────
  const saveContact = async () => {
    if (!user) return;
    if (!contact.fullName.trim()) { error('Le nom complet est requis.'); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ full_name: contact.fullName.trim(), phone: contact.phone.trim() || null })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      await refreshProfile();
      success('Informations de contact mises à jour.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  // ── Save Notifications ────────────────────────────────────────────────────
  const saveNotifications = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const currentPrefs = (profile as any)?.notification_preferences || {};
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({
          notification_preferences: {
            ...currentPrefs,
            email: notif.email,
            push: notif.push,
            sms: notif.sms,
            new_event: notif.new_event,
            grade_updates: notif.grade_updates,
            competition_results: notif.competition_results,
            system_alerts: notif.system_alerts,
            weekly_digest: notif.weekly_digest,
            frequency: notif.frequency,
          },
        })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success('Préférences de notification enregistrées.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  // ── Save Language ─────────────────────────────────────────────────────────
  const saveLanguage = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ language })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success('Langue mise à jour.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  // ── Save Theme ────────────────────────────────────────────────────────────
  const saveTheme = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const currentPrefs = (profile as any)?.notification_preferences || {};
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ notification_preferences: { ...currentPrefs, theme } })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success('Thème enregistré.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  // ── Save Email Opt-in ─────────────────────────────────────────────────────
  const saveEmailOptin = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const currentPrefs = (profile as any)?.notification_preferences || {};
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ notification_preferences: { ...currentPrefs, email_optin: emailOptin } })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success('Préférences email enregistrées.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  // ── Save Export Defaults ──────────────────────────────────────────────────
  const saveExportDefaults = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const currentPrefs = (profile as any)?.notification_preferences || {};
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ notification_preferences: { ...currentPrefs, export_defaults: exportDefaults } })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      success('Paramètres d\'export enregistrés.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  // ── Change Password ───────────────────────────────────────────────────────
  const changePassword = async () => {
    if (!security.newPassword) { error('Le nouveau mot de passe est requis.'); return; }
    if (security.newPassword.length < 8) { error('Le mot de passe doit contenir au moins 8 caractères.'); return; }
    if (security.newPassword !== security.confirmPassword) { error('Les mots de passe ne correspondent pas.'); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.updateUser({ password: security.newPassword });
      if (authErr) throw authErr;
      setSecurity((p) => ({ ...p, currentPassword: '', newPassword: '', confirmPassword: '' }));
      success('Mot de passe mis à jour avec succès.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors du changement de mot de passe.');
    } finally {
      setSaving(false);
    }
  };

  // ── Change PIN ────────────────────────────────────────────────────────────
  const changePin = async () => {
    if (!user) return;
    if (!security.newPin) { error('Le nouveau PIN est requis.'); return; }
    if (!/^\d{4,6}$/.test(security.newPin)) { error('Le PIN doit contenir 4 à 6 chiffres.'); return; }
    if (security.newPin !== security.confirmPin) { error('Les PINs ne correspondent pas.'); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: dbErr } = await supabase
        .from('user_profiles')
        .update({ pin_hash: security.newPin })
        .eq('id', user.id);
      if (dbErr) throw dbErr;
      setSecurity((p) => ({ ...p, newPin: '', confirmPin: '' }));
      success('PIN mis à jour avec succès.');
    } catch (e: any) {
      error(e?.message || 'Erreur lors du changement de PIN.');
    } finally {
      setSaving(false);
    }
  };

  const roleLabel: Record<string, string> = {
    federation: 'Fédération', ligue: 'Ligue', club: 'Club',
    coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
  };

  // ── Toggle helper ─────────────────────────────────────────────────────────
  function ToggleSwitch({ checked, onChange }: { checked: boolean; onChange: () => void }) {
    return (
      <button
        onClick={onChange}
        className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${checked ? 'bg-primary-500' : 'bg-navy-200'}`}
      >
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <div className="max-w-5xl mx-auto px-4 py-8 lg:px-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
              <User size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-800 text-navy-900">Paramètres du compte</h1>
              <p className="text-sm text-navy-500">Gérez vos préférences, notifications, thème et exports</p>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar Nav */}
          <aside className="lg:w-64 shrink-0">
            {/* Profile card */}
            <div className="bg-white rounded-2xl border border-navy-100 p-4 mb-4 card-shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full gradient-orange flex items-center justify-center text-white text-lg font-700 shrink-0">
                  {profile?.fullName?.charAt(0)?.toUpperCase() || '?'}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-700 text-navy-900 truncate">{profile?.fullName || '—'}</p>
                  <p className="text-xs text-navy-500 truncate">{profile?.email}</p>
                  {profile?.role && (
                    <span className="inline-block mt-1 text-xs font-600 px-2 py-0.5 rounded-md bg-primary-100 text-primary-700">
                      {roleLabel[profile.role] || profile.role}
                    </span>
                  )}
                </div>
              </div>
              {profile?.tkdCode && (
                <div className="mt-3 pt-3 border-t border-navy-100">
                  <p className="text-xs font-mono text-navy-500">{profile.tkdCode}</p>
                </div>
              )}
            </div>

            {/* Nav items */}
            <nav className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow-sm">
              {navItems.map((item, idx) => (
                <button
                  key={item.key}
                  onClick={() => setActiveSection(item.key)}
                  className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-all duration-150 ${idx < navItems.length - 1 ? 'border-b border-navy-50' : ''} ${activeSection === item.key ? 'bg-primary-50 text-primary-700' : 'text-navy-600 hover:bg-navy-50'}`}
                >
                  <span className={activeSection === item.key ? 'text-primary-600' : 'text-navy-400'}>
                    {item.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-600 truncate ${activeSection === item.key ? 'text-primary-700' : 'text-navy-700'}`}>{item.label}</p>
                    <p className="text-xs text-navy-400 truncate">{item.desc}</p>
                  </div>
                  <ChevronRight size={14} className={activeSection === item.key ? 'text-primary-400' : 'text-navy-300'} />
                </button>
              ))}
            </nav>
          </aside>

          {/* Main Content */}
          <main className="flex-1 min-w-0">

            {/* ── Contact Info ── */}
            {activeSection === 'contact' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                      <User size={16} className="text-primary-600" />
                    </div>
                    <div>
                      <h2 className="text-base font-700 text-navy-900">Informations de contact</h2>
                      <p className="text-xs text-navy-500">Mettez à jour vos coordonnées personnelles</p>
                    </div>
                  </div>
                </div>
                <div className="p-6 space-y-5">
                  <div>
                    <label className="block text-sm font-600 text-navy-700 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="text"
                        value={contact.fullName}
                        onChange={(e) => setContact((p) => ({ ...p, fullName: e.target.value }))}
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                        placeholder="Votre nom complet"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-600 text-navy-700 mb-1.5">Adresse email</label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="email"
                        value={contact.email}
                        disabled
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-500 bg-navy-50 cursor-not-allowed"
                        placeholder="email@exemple.com"
                      />
                    </div>
                    <p className="text-xs text-navy-400 mt-1">L'email ne peut pas être modifié ici. Contactez l'administrateur.</p>
                  </div>
                  <div>
                    <label className="block text-sm font-600 text-navy-700 mb-1.5">Téléphone</label>
                    <div className="relative">
                      <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                      <input
                        type="tel"
                        value={contact.phone}
                        onChange={(e) => setContact((p) => ({ ...p, phone: e.target.value }))}
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                        placeholder="+225 XX XX XX XX XX"
                      />
                    </div>
                  </div>
                  <div className="pt-2">
                    <button
                      onClick={saveContact}
                      disabled={saving}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                    >
                      {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                      Enregistrer les modifications
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Notifications ── */}
            {activeSection === 'notifications' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
                      <Bell size={16} className="text-amber-600" />
                    </div>
                    <div>
                      <h2 className="text-base font-700 text-navy-900">Notifications</h2>
                      <p className="text-xs text-navy-500">Fréquence, canaux et types d'événements</p>
                    </div>
                  </div>
                </div>
                <div className="p-6 space-y-6">

                  {/* Frequency */}
                  <div>
                    <p className="text-xs font-700 uppercase tracking-widest text-navy-400 mb-3 flex items-center gap-1.5">
                      <Clock size={12} /> Fréquence de notification
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {NOTIF_FREQUENCIES.map((freq) => (
                        <button
                          key={freq.value}
                          onClick={() => setNotif((p) => ({ ...p, frequency: freq.value }))}
                          className={`flex items-center gap-3 p-3.5 rounded-xl border-2 text-left transition-all duration-150 ${notif.frequency === freq.value ? 'border-primary-400 bg-primary-50' : 'border-navy-200 hover:border-navy-300 bg-white'}`}
                        >
                          <span className="text-xl shrink-0">{freq.icon}</span>
                          <div className="min-w-0">
                            <p className={`text-sm font-700 ${notif.frequency === freq.value ? 'text-primary-700' : 'text-navy-800'}`}>{freq.label}</p>
                            <p className="text-xs text-navy-500 truncate">{freq.desc}</p>
                          </div>
                          {notif.frequency === freq.value && (
                            <CheckCircle2 size={15} className="ml-auto text-primary-500 shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Channels */}
                  <div>
                    <p className="text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Canaux de notification</p>
                    <div className="space-y-3">
                      {[
                        { key: 'email' as const, label: 'Email', desc: 'Recevoir des notifications par email', icon: <Mail size={16} className="text-primary-500" /> },
                        { key: 'push' as const, label: 'Notifications push', desc: 'Alertes dans l\'application', icon: <Bell size={16} className="text-amber-500" /> },
                        { key: 'sms' as const, label: 'SMS', desc: 'Notifications par message texte', icon: <Smartphone size={16} className="text-green-500" /> },
                      ].map((ch) => (
                        <div key={ch.key} className="flex items-center justify-between p-3.5 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-navy-50 flex items-center justify-center">{ch.icon}</div>
                            <div>
                              <p className="text-sm font-600 text-navy-800">{ch.label}</p>
                              <p className="text-xs text-navy-500">{ch.desc}</p>
                            </div>
                          </div>
                          <ToggleSwitch checked={notif[ch.key]} onChange={() => setNotif((p) => ({ ...p, [ch.key]: !p[ch.key] }))} />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Event types */}
                  <div>
                    <p className="text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Types d'événements</p>
                    <div className="space-y-2">
                      {NOTIF_PREFS.map((pref) => (
                        <div key={pref.key} className="flex items-center justify-between p-3 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                          <div>
                            <p className="text-sm font-600 text-navy-800">{pref.label}</p>
                            <p className="text-xs text-navy-500">{pref.desc}</p>
                          </div>
                          <ToggleSwitch
                            checked={(notif as any)[pref.key]}
                            onChange={() => setNotif((p) => ({ ...p, [pref.key]: !(p as any)[pref.key] }))}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={saveNotifications}
                      disabled={saving}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                    >
                      {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                      Enregistrer les préférences
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Language ── */}
            {activeSection === 'language' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center">
                      <Globe size={16} className="text-emerald-600" />
                    </div>
                    <div>
                      <h2 className="text-base font-700 text-navy-900">Langue & Région</h2>
                      <p className="text-xs text-navy-500">Sélectionnez la langue de l'interface</p>
                    </div>
                  </div>
                </div>
                <div className="p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        onClick={() => setLanguage(lang.code)}
                        className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all duration-150 text-left ${language === lang.code ? 'border-primary-400 bg-primary-50' : 'border-navy-200 hover:border-navy-300 bg-white'}`}
                      >
                        <span className="text-2xl">{lang.flag}</span>
                        <div>
                          <p className={`text-sm font-700 ${language === lang.code ? 'text-primary-700' : 'text-navy-800'}`}>{lang.label}</p>
                          <p className="text-xs text-navy-400">{lang.code.toUpperCase()}</p>
                        </div>
                        {language === lang.code && (
                          <CheckCircle2 size={16} className="ml-auto text-primary-500 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                    <AlertTriangle size={15} className="text-amber-600 mt-0.5 shrink-0" />
                    <p className="text-xs text-amber-700">Le changement de langue sera appliqué lors de votre prochaine connexion.</p>
                  </div>
                  <div className="pt-2">
                    <button
                      onClick={saveLanguage}
                      disabled={saving}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                    >
                      {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                      Enregistrer la langue
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Theme ── */}
            {activeSection === 'theme' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center">
                      <Sun size={16} className="text-indigo-600" />
                    </div>
                    <div>
                      <h2 className="text-base font-700 text-navy-900">Thème & Affichage</h2>
                      <p className="text-xs text-navy-500">Personnalisez l'apparence de l'interface</p>
                    </div>
                  </div>
                </div>
                <div className="p-6 space-y-5">
                  <div>
                    <p className="text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Thème de l'interface</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {THEMES.map((t) => (
                        <button
                          key={t.value}
                          onClick={() => setTheme(t.value)}
                          className={`flex flex-col items-center gap-3 p-5 rounded-xl border-2 transition-all duration-150 ${theme === t.value ? 'border-primary-400 bg-primary-50' : 'border-navy-200 hover:border-navy-300 bg-white'}`}
                        >
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${theme === t.value ? 'bg-primary-100' : 'bg-navy-50'}`}>
                            {t.icon}
                          </div>
                          <div className="text-center">
                            <p className={`text-sm font-700 ${theme === t.value ? 'text-primary-700' : 'text-navy-800'}`}>{t.label}</p>
                            <p className="text-xs text-navy-500">{t.desc}</p>
                          </div>
                          {theme === t.value && (
                            <CheckCircle2 size={15} className="text-primary-500" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Theme preview */}
                  <div className="rounded-xl border border-navy-200 overflow-hidden">
                    <div className="px-4 py-2.5 bg-navy-50 border-b border-navy-200">
                      <p className="text-xs font-600 text-navy-500">Aperçu</p>
                    </div>
                    <div className={`p-4 ${theme === 'dark' ? 'bg-gray-900' : 'bg-white'}`}>
                      <div className="flex items-center gap-3 mb-3">
                        <div className={`w-8 h-8 rounded-lg gradient-orange flex items-center justify-center`}>
                          <User size={14} className="text-white" />
                        </div>
                        <div>
                          <p className={`text-sm font-700 ${theme === 'dark' ? 'text-white' : 'text-navy-900'}`}>TKD365 Platform</p>
                          <p className={`text-xs ${theme === 'dark' ? 'text-gray-400' : 'text-navy-500'}`}>Tableau de bord</p>
                        </div>
                      </div>
                      <div className={`h-2 rounded-full mb-2 ${theme === 'dark' ? 'bg-gray-700' : 'bg-navy-100'}`}>
                        <div className="h-2 rounded-full gradient-orange w-3/5" />
                      </div>
                      <div className={`h-2 rounded-full w-4/5 ${theme === 'dark' ? 'bg-gray-700' : 'bg-navy-100'}`} />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-2.5">
                    <AlertTriangle size={15} className="text-blue-600 mt-0.5 shrink-0" />
                    <p className="text-xs text-blue-700">Le thème sombre sera disponible dans une prochaine mise à jour. Votre préférence est enregistrée.</p>
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={saveTheme}
                      disabled={saving}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                    >
                      {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                      Enregistrer le thème
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Email Opt-in ── */}
            {activeSection === 'email-optin' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                      <MailCheck size={16} className="text-blue-600" />
                    </div>
                    <div>
                      <h2 className="text-base font-700 text-navy-900">Opt-in Email</h2>
                      <p className="text-xs text-navy-500">Gérez vos abonnements aux communications email</p>
                    </div>
                  </div>
                </div>
                <div className="p-6 space-y-5">
                  <div className="p-3.5 rounded-xl bg-navy-50 border border-navy-200 flex items-start gap-2.5">
                    <Shield size={15} className="text-navy-500 mt-0.5 shrink-0" />
                    <p className="text-xs text-navy-600">Conformément au RGPD, vous pouvez gérer vos préférences de communication à tout moment. Les emails transactionnels essentiels (confirmations, alertes de sécurité) ne peuvent pas être désactivés.</p>
                  </div>

                  <div>
                    <p className="text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Communications marketing</p>
                    <div className="space-y-2">
                      {[
                        { key: 'marketing_emails' as const, label: 'Emails marketing', desc: 'Promotions et offres spéciales de la fédération' },
                        { key: 'newsletter' as const, label: 'Newsletter', desc: 'Actualités et informations mensuelles TKD365' },
                        { key: 'partner_offers' as const, label: 'Offres partenaires', desc: 'Offres exclusives de nos partenaires officiels' },
                      ].map((item) => (
                        <div key={item.key} className="flex items-center justify-between p-3.5 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                          <div>
                            <p className="text-sm font-600 text-navy-800">{item.label}</p>
                            <p className="text-xs text-navy-500">{item.desc}</p>
                          </div>
                          <ToggleSwitch
                            checked={emailOptin[item.key]}
                            onChange={() => setEmailOptin((p) => ({ ...p, [item.key]: !p[item.key] }))}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Communications sportives</p>
                    <div className="space-y-2">
                      {[
                        { key: 'competition_announcements' as const, label: 'Annonces de compétitions', desc: 'Nouvelles compétitions et événements à venir' },
                        { key: 'grade_results_email' as const, label: 'Résultats de grades', desc: 'Notifications email pour vos passages de ceinture' },
                        { key: 'event_reminders' as const, label: 'Rappels d\'événements', desc: 'Rappels avant vos inscriptions et compétitions' },
                      ].map((item) => (
                        <div key={item.key} className="flex items-center justify-between p-3.5 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                          <div>
                            <p className="text-sm font-600 text-navy-800">{item.label}</p>
                            <p className="text-xs text-navy-500">{item.desc}</p>
                          </div>
                          <ToggleSwitch
                            checked={emailOptin[item.key]}
                            onChange={() => setEmailOptin((p) => ({ ...p, [item.key]: !p[item.key] }))}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={saveEmailOptin}
                      disabled={saving}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                    >
                      {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                      Enregistrer les préférences email
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Export Defaults ── */}
            {activeSection === 'export' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center">
                      <Download size={16} className="text-emerald-600" />
                    </div>
                    <div>
                      <h2 className="text-base font-700 text-navy-900">Paramètres d'export par défaut</h2>
                      <p className="text-xs text-navy-500">Configurez le format et les options d'export utilisés par défaut</p>
                    </div>
                  </div>
                </div>
                <div className="p-6 space-y-6">

                  {/* Format */}
                  <div>
                    <p className="text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Format de fichier par défaut</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {EXPORT_FORMATS.map((fmt) => (
                        <button
                          key={fmt.value}
                          onClick={() => setExportDefaults((p) => ({ ...p, default_format: fmt.value }))}
                          className={`flex items-center gap-3 p-4 rounded-xl border-2 text-left transition-all duration-150 ${exportDefaults.default_format === fmt.value ? 'border-primary-400 bg-primary-50' : 'border-navy-200 hover:border-navy-300 bg-white'}`}
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${exportDefaults.default_format === fmt.value ? 'bg-primary-100' : 'bg-navy-50'}`}>
                            {fmt.icon}
                          </div>
                          <div className="min-w-0">
                            <p className={`text-sm font-700 ${exportDefaults.default_format === fmt.value ? 'text-primary-700' : 'text-navy-800'}`}>{fmt.label}</p>
                            <p className="text-xs text-navy-500 truncate">{fmt.desc}</p>
                          </div>
                          {exportDefaults.default_format === fmt.value && (
                            <CheckCircle2 size={14} className="ml-auto text-primary-500 shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Date format */}
                  <div>
                    <label className="block text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Format de date</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        { value: 'DD/MM/YYYY', label: 'JJ/MM/AAAA', example: '16/04/2026' },
                        { value: 'MM/DD/YYYY', label: 'MM/JJ/AAAA', example: '04/16/2026' },
                        { value: 'YYYY-MM-DD', label: 'ISO 8601', example: '2026-04-16' },
                      ].map((df) => (
                        <button
                          key={df.value}
                          onClick={() => setExportDefaults((p) => ({ ...p, date_format: df.value }))}
                          className={`flex flex-col gap-1 p-3.5 rounded-xl border-2 text-left transition-all duration-150 ${exportDefaults.date_format === df.value ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-navy-200 hover:border-navy-300 text-navy-700 bg-white'}`}
                        >
                          <p className={`text-sm font-700 ${exportDefaults.date_format === df.value ? 'text-primary-700' : 'text-navy-800'}`}>{df.label}</p>
                          <p className="text-xs font-mono text-navy-500">{df.example}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Encoding */}
                  <div>
                    <label className="block text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Encodage des fichiers</label>
                    <div className="flex flex-wrap gap-2.5">
                      {[
                        { value: 'utf-8', label: 'UTF-8', desc: 'Recommandé' },
                        { value: 'utf-16', label: 'UTF-16', desc: 'Unicode étendu' },
                        { value: 'iso-8859-1', label: 'ISO-8859-1', desc: 'Latin-1' },
                      ].map((enc) => (
                        <button
                          key={enc.value}
                          onClick={() => setExportDefaults((p) => ({ ...p, encoding: enc.value }))}
                          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-sm font-600 transition-all duration-150 ${exportDefaults.encoding === enc.value ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-navy-200 hover:border-navy-300 text-navy-700 bg-white'}`}
                        >
                          {enc.label}
                          <span className="text-xs font-400 opacity-70">{enc.desc}</span>
                          {exportDefaults.encoding === enc.value && <CheckCircle2 size={13} className="text-primary-500" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Options */}
                  <div>
                    <p className="text-xs font-700 uppercase tracking-widest text-navy-400 mb-3">Options d'export</p>
                    <div className="space-y-2">
                      {[
                        { key: 'include_headers' as const, label: 'Inclure les en-têtes de colonnes', desc: 'Ajoute une ligne d\'en-tête avec les noms de colonnes' },
                        { key: 'include_metadata' as const, label: 'Inclure les métadonnées', desc: 'Date d\'export, utilisateur, filtres appliqués' },
                      ].map((opt) => (
                        <div key={opt.key} className="flex items-center justify-between p-3.5 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                          <div>
                            <p className="text-sm font-600 text-navy-800">{opt.label}</p>
                            <p className="text-xs text-navy-500">{opt.desc}</p>
                          </div>
                          <ToggleSwitch
                            checked={exportDefaults[opt.key]}
                            onChange={() => setExportDefaults((p) => ({ ...p, [opt.key]: !p[opt.key] }))}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Summary */}
                  <div className="p-4 rounded-xl bg-navy-50 border border-navy-200">
                    <p className="text-xs font-700 text-navy-600 mb-2">Résumé de la configuration</p>
                    <div className="grid grid-cols-2 gap-2 text-xs text-navy-600">
                      <div><span className="text-navy-400">Format :</span> <span className="font-600 uppercase">{exportDefaults.default_format}</span></div>
                      <div><span className="text-navy-400">Date :</span> <span className="font-600">{exportDefaults.date_format}</span></div>
                      <div><span className="text-navy-400">Encodage :</span> <span className="font-600 uppercase">{exportDefaults.encoding}</span></div>
                      <div><span className="text-navy-400">En-têtes :</span> <span className="font-600">{exportDefaults.include_headers ? 'Oui' : 'Non'}</span></div>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={saveExportDefaults}
                      disabled={saving}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                    >
                      {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                      Enregistrer les paramètres d'export
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── Security ── */}
            {activeSection === 'security' && (
              <div className="space-y-5">
                {/* Password */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center">
                        <Lock size={16} className="text-red-600" />
                      </div>
                      <div>
                        <h2 className="text-base font-700 text-navy-900">Changer le mot de passe</h2>
                        <p className="text-xs text-navy-500">Minimum 8 caractères recommandé</p>
                      </div>
                    </div>
                  </div>
                  <div className="p-6 space-y-4">
                    {[
                      { key: 'newPassword' as const, label: 'Nouveau mot de passe', showKey: 'new' as const },
                      { key: 'confirmPassword' as const, label: 'Confirmer le mot de passe', showKey: 'confirm' as const },
                    ].map((field) => (
                      <div key={field.key}>
                        <label className="block text-sm font-600 text-navy-700 mb-1.5">{field.label}</label>
                        <div className="relative">
                          <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                          <input
                            type={showPw[field.showKey] ? 'text' : 'password'}
                            value={security[field.key]}
                            onChange={(e) => setSecurity((p) => ({ ...p, [field.key]: e.target.value }))}
                            className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                            placeholder="••••••••"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPw((p) => ({ ...p, [field.showKey]: !p[field.showKey] }))}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors"
                          >
                            {showPw[field.showKey] ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>
                    ))}
                    {security.newPassword && security.confirmPassword && security.newPassword !== security.confirmPassword && (
                      <p className="text-xs text-red-500 flex items-center gap-1">
                        <AlertTriangle size={12} /> Les mots de passe ne correspondent pas.
                      </p>
                    )}
                    <div className="pt-1">
                      <button
                        onClick={changePassword}
                        disabled={saving || !security.newPassword}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60"
                      >
                        {saving ? <RefreshCw size={14} className="animate-spin" /> : <Shield size={14} />}
                        Mettre à jour le mot de passe
                      </button>
                    </div>
                  </div>
                </div>

                {/* PIN */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center">
                        <Key size={16} className="text-purple-600" />
                      </div>
                      <div>
                        <h2 className="text-base font-700 text-navy-900">Changer le PIN</h2>
                        <p className="text-xs text-navy-500">Code PIN de 4 à 6 chiffres pour l'accès rapide</p>
                      </div>
                    </div>
                  </div>
                  <div className="p-6 space-y-4">
                    {[
                      { key: 'newPin' as const, label: 'Nouveau PIN', showKey: 'new' as const },
                      { key: 'confirmPin' as const, label: 'Confirmer le PIN', showKey: 'confirm' as const },
                    ].map((field) => (
                      <div key={field.key}>
                        <label className="block text-sm font-600 text-navy-700 mb-1.5">{field.label}</label>
                        <div className="relative">
                          <Key size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
                          <input
                            type={showPin[field.showKey] ? 'text' : 'password'}
                            value={security[field.key]}
                            onChange={(e) => setSecurity((p) => ({ ...p, [field.key]: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                            maxLength={6}
                            className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all tracking-widest"
                            placeholder="• • • •"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPin((p) => ({ ...p, [field.showKey]: !p[field.showKey] }))}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors"
                          >
                            {showPin[field.showKey] ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>
                    ))}
                    {security.newPin && security.confirmPin && security.newPin !== security.confirmPin && (
                      <p className="text-xs text-red-500 flex items-center gap-1">
                        <AlertTriangle size={12} /> Les PINs ne correspondent pas.
                      </p>
                    )}
                    <div className="pt-1">
                      <button
                        onClick={changePin}
                        disabled={saving || !security.newPin}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 text-white text-sm font-600 hover:bg-purple-700 transition-all disabled:opacity-60"
                      >
                        {saving ? <RefreshCw size={14} className="animate-spin" /> : <Key size={14} />}
                        Mettre à jour le PIN
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
