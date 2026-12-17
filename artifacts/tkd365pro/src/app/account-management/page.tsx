'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import EntityVisual, { getEntityVisualKind } from '@/components/EntityVisual';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { User, Bell, Lock, Key, Mail, Save, CheckCircle2, Shield, Camera, Edit3, Phone, Globe, AlertTriangle, ChevronRight, RefreshCw, Building2, Users, Award, BadgeCheck, Clock, XCircle, Copy, Hash, Link2, Calendar, Info, ShieldCheck, ShieldAlert, FileText } from 'lucide-react';


type Tab = 'profile' | 'role' | 'affiliations' | 'notifications' | 'password';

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

interface ClubAffiliation {
  id: string;
  club_id: string | null;
  ligue_id: string | null;
  affiliation_year: number;
  affiliation_status: string;
  affiliation_date: string | null;
  expiry_date: string | null;
  license_count: number | null;
  fee_paid: boolean | null;
  notes: string | null;
  club_name?: string;
  ligue_name?: string;
}

interface TkdCredential {
  id: string;
  recipient_name: string;
  recipient_role: string;
  recipient_club: string | null;
  credential_data: Record<string, any>;
  issued_at: string | null;
  expires_at: string | null;
  is_revoked: boolean;
  file_url: string | null;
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

const roleDescriptions: Record<string, string> = {
  federation: 'Accès complet à la gestion fédérale, compétitions, clubs et statistiques nationales.',
  ligue: 'Gestion régionale des clubs affiliés, compétitions de ligue et rapports.',
  club: 'Administration du club, gestion des membres, inscriptions et finances.',
  coach: 'Suivi des athlètes, planification des entraînements et inscriptions aux compétitions.',
  arbitre: 'Désignation aux compétitions, saisie des scores et gestion des protestations.',
  maitre: 'Gestion des examens de grade, certification des ceintures et formations.',
  athlete: 'Inscription aux compétitions, suivi des performances et historique de grade.',
};

const affiliationStatusConfig: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  active: { label: 'Active', color: 'bg-emerald-100 text-emerald-700', icon: CheckCircle2 },
  'expirée': { label: 'Expirée', color: 'bg-red-100 text-red-700', icon: XCircle },
  en_attente: { label: 'En attente', color: 'bg-amber-100 text-amber-700', icon: Clock },
  suspendue: { label: 'Suspendue', color: 'bg-gray-100 text-gray-600', icon: AlertTriangle },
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

  // Role & affiliations data
  const [affiliations, setAffiliations] = useState<ClubAffiliation[]>([]);
  const [credentials, setCredentials] = useState<TkdCredential[]>([]);
  const [loadingAffiliations, setLoadingAffiliations] = useState(false);
  const [loadingCredentials, setLoadingCredentials] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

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

  // Load affiliations when tab is active
  useEffect(() => {
    if (activeTab === 'affiliations' && user) {
      loadAffiliations();
      loadCredentials();
    }
  }, [activeTab, user]);

  const loadAffiliations = async () => {
    if (!user || !profile?.clubId) return;
    setLoadingAffiliations(true);
    try {
      const supabase = createClient();
      const { data, error: dbErr } = await supabase
        .from('club_affiliations')
        .select(`
          id, club_id, ligue_id, affiliation_year, affiliation_status,
          affiliation_date, expiry_date, license_count, fee_paid, notes
        `)
        .eq('club_id', profile.clubId)
        .order('affiliation_year', { ascending: false });
      if (dbErr) throw dbErr;

      // Enrich with club/ligue names
      const enriched: ClubAffiliation[] = await Promise.all(
        (data || []).map(async (aff) => {
          let club_name = '';
          let ligue_name = '';
          if (aff.club_id) {
            const { data: club } = await supabase.from('clubs').select('name').eq('id', aff.club_id).single();
            club_name = club?.name || '';
          }
          if (aff.ligue_id) {
            const { data: ligue } = await supabase.from('ligues').select('name').eq('id', aff.ligue_id).single();
            ligue_name = ligue?.name || '';
          }
          return { ...aff, club_name, ligue_name };
        })
      );
      setAffiliations(enriched);
    } catch {
      // silently fail — show empty state
    } finally {
      setLoadingAffiliations(false);
    }
  };

  const loadCredentials = async () => {
    if (!user) return;
    setLoadingCredentials(true);
    try {
      const supabase = createClient();
      const { data, error: dbErr } = await supabase
        .from('generated_credentials')
        .select('id, recipient_name, recipient_role, recipient_club, credential_data, issued_at, expires_at, is_revoked, file_url')
        .eq('recipient_id', user.id)
        .order('issued_at', { ascending: false });
      if (dbErr) throw dbErr;
      setCredentials(data || []);
    } catch {
      // silently fail
    } finally {
      setLoadingCredentials(false);
    }
  };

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

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedCode(id);
      setTimeout(() => setCopiedCode(null), 2000);
    });
  };

  const strengthColors = ['bg-red-400', 'bg-orange-400', 'bg-yellow-400', 'bg-emerald-500'];
  const strengthLabels = ['Très faible', 'Faible', 'Moyen', 'Fort'];

  const tabs: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: 'profile', label: 'Profil', icon: User },
    { key: 'role', label: 'Rôle & Vérification', icon: ShieldCheck },
    { key: 'affiliations', label: 'Affiliations & Codes', icon: Link2 },
    { key: 'notifications', label: 'Notifications', icon: Bell },
    { key: 'password', label: 'Mot de passe', icon: Lock },
  ];

  const groupedEvents = NOTIF_EVENTS.reduce<Record<string, NotifEvent[]>>((acc, ev) => {
    if (!acc[ev.category]) acc[ev.category] = [];
    acc[ev.category].push(ev);
    return acc;
  }, {});

  const currentRole = profile?.role || 'athlete';
  const isVerified = profile?.isActive ?? false;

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
              <p className="text-sm text-navy-500">Profil, rôle, affiliations, sécurité et préférences</p>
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
                  <EntityVisual
                    kind={getEntityVisualKind(profile?.role)}
                    name={profile?.fullName || ''}
                    className="h-20 w-20 rounded-2xl shadow-lg"
                    shape="square"
                  />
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
                {/* Verification badge */}
                <div className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 ${isVerified ? 'bg-emerald-50 border border-emerald-100' : 'bg-amber-50 border border-amber-100'}`}>
                  {isVerified
                    ? <BadgeCheck size={14} className="text-emerald-600 shrink-0" />
                    : <ShieldAlert size={14} className="text-amber-600 shrink-0" />
                  }
                  <p className={`text-xs font-600 ${isVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {isVerified ? 'Compte vérifié' : 'Vérification en attente'}
                  </p>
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
                const TabIcon = tab.icon;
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
                    <TabIcon size={16} className={active ? 'text-primary-600' : 'text-navy-400'} />
                    <span className="text-xs leading-tight">{tab.label}</span>
                    {active && <ChevronRight size={14} className="ml-auto text-primary-400 shrink-0" />}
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
                      onChange={(e) => setProfileForm((p) => ({ ...p, fullName: uppercasePersonName(e.target.value) }))}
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
                        placeholder="+225 XX XX XX XX XX"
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

            {/* ── Role & Verification Tab ── */}
            {activeTab === 'role' && (
              <div className="space-y-4">
                {/* Current role card */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <div className="flex items-center gap-2">
                      <ShieldCheck size={18} className="text-primary-600" />
                      <h2 className="text-base font-700 text-navy-900">Rôle actuel</h2>
                    </div>
                    <p className="text-xs text-navy-400 mt-0.5">Votre rôle et vos permissions sur la plateforme</p>
                  </div>
                  <div className="p-6">
                    <div className="flex items-start gap-4">
                      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${
                        currentRole === 'federation' ? 'bg-primary-100' :
                        currentRole === 'ligue' ? 'bg-blue-100' :
                        currentRole === 'club' ? 'bg-secondary-100' :
                        currentRole === 'coach' ? 'bg-purple-100' :
                        currentRole === 'arbitre' ? 'bg-amber-100' :
                        currentRole === 'maitre' ? 'bg-red-100' : 'bg-navy-100'
                      }`}>
                        <Award size={24} className={
                          currentRole === 'federation' ? 'text-primary-600' :
                          currentRole === 'ligue' ? 'text-blue-600' :
                          currentRole === 'club' ? 'text-secondary-600' :
                          currentRole === 'coach' ? 'text-purple-600' :
                          currentRole === 'arbitre' ? 'text-amber-600' :
                          currentRole === 'maitre' ? 'text-red-600' : 'text-navy-600'
                        } />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg font-800 text-navy-900">
                            {roleLabel[currentRole] || currentRole}
                          </h3>
                          <span className={`text-xs font-600 px-2.5 py-1 rounded-full ${roleColor[currentRole] || 'bg-navy-100 text-navy-600'}`}>
                            {roleLabel[currentRole] || currentRole}
                          </span>
                        </div>
                        <p className="text-sm text-navy-500 mt-1">
                          {roleDescriptions[currentRole] || 'Accès standard à la plateforme.'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Verification status */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <div className="flex items-center gap-2">
                      <BadgeCheck size={18} className="text-primary-600" />
                      <h2 className="text-base font-700 text-navy-900">Statut de vérification</h2>
                    </div>
                  </div>
                  <div className="p-6 space-y-4">
                    {/* Account active status */}
                    <div className={`flex items-center gap-4 p-4 rounded-xl border ${isVerified ? 'bg-emerald-50 border-emerald-100' : 'bg-amber-50 border-amber-100'}`}>
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isVerified ? 'bg-emerald-100' : 'bg-amber-100'}`}>
                        {isVerified
                          ? <CheckCircle2 size={20} className="text-emerald-600" />
                          : <Clock size={20} className="text-amber-600" />
                        }
                      </div>
                      <div className="flex-1">
                        <p className={`text-sm font-700 ${isVerified ? 'text-emerald-800' : 'text-amber-800'}`}>
                          {isVerified ? 'Compte actif et vérifié' : 'Vérification en attente'}
                        </p>
                        <p className={`text-xs mt-0.5 ${isVerified ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {isVerified
                            ? 'Votre compte a été validé par l\'administration fédérale.' :'Votre compte est en cours de vérification par l\'administration.'}
                        </p>
                      </div>
                    </div>

                    {/* TKD Code */}
                    <div className="flex items-center gap-4 p-4 rounded-xl border border-navy-100 bg-navy-50">
                      <div className="w-10 h-10 rounded-xl bg-white border border-navy-100 flex items-center justify-center shrink-0">
                        <Hash size={18} className="text-navy-500" />
                      </div>
                      <div className="flex-1">
                        <p className="text-xs font-600 text-navy-500 uppercase tracking-wider">Code TKD-XXXX</p>
                        <p className="text-base font-800 text-navy-800 font-mono mt-0.5">
                          {profile?.tkdCode || '—'}
                        </p>
                        <p className="text-xs text-navy-400 mt-0.5">Identifiant unique de connexion à la plateforme</p>
                      </div>
                      {profile?.tkdCode && (
                        <button
                          onClick={() => copyToClipboard(profile.tkdCode!, 'tkd-code')}
                          className="w-9 h-9 rounded-lg border border-navy-200 bg-white flex items-center justify-center hover:bg-navy-100 transition-colors shrink-0"
                          title="Copier le code"
                        >
                          {copiedCode === 'tkd-code'
                            ? <CheckCircle2 size={15} className="text-emerald-500" />
                            : <Copy size={15} className="text-navy-400" />
                          }
                        </button>
                      )}
                    </div>

                    {/* Email verification */}
                    <div className="flex items-center gap-4 p-4 rounded-xl border border-navy-100">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                        <Mail size={18} className="text-blue-500" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-700 text-navy-800">Email</p>
                        <p className="text-xs text-navy-500 mt-0.5">{profile?.email || '—'}</p>
                      </div>
                      <span className="text-xs font-600 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                        Vérifié
                      </span>
                    </div>

                    {/* Super admin badge */}
                    {profile?.isSuperAdmin && (
                      <div className="flex items-center gap-4 p-4 rounded-xl border border-primary-100 bg-primary-50">
                        <div className="w-10 h-10 rounded-xl bg-primary-100 flex items-center justify-center shrink-0">
                          <Shield size={18} className="text-primary-600" />
                        </div>
                        <div>
                          <p className="text-sm font-700 text-primary-800">Super Administrateur</p>
                          <p className="text-xs text-primary-600 mt-0.5">Accès complet à toutes les fonctionnalités de la plateforme</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Role info */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <div className="flex items-center gap-2">
                      <Info size={18} className="text-primary-600" />
                      <h2 className="text-base font-700 text-navy-900">Informations du rôle</h2>
                    </div>
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-navy-50 border border-navy-100">
                        <p className="text-xs text-navy-400 mb-1">Rôle assigné</p>
                        <p className="text-sm font-700 text-navy-800">{roleLabel[currentRole] || currentRole}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-navy-50 border border-navy-100">
                        <p className="text-xs text-navy-400 mb-1">Statut du compte</p>
                        <p className={`text-sm font-700 ${isVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {isVerified ? 'Actif' : 'En attente'}
                        </p>
                      </div>
                      {profile?.ligueId && (
                        <div className="p-3 rounded-xl bg-navy-50 border border-navy-100">
                          <p className="text-xs text-navy-400 mb-1">Ligue</p>
                          <p className="text-sm font-700 text-navy-800 font-mono text-xs">{profile.ligueId}</p>
                        </div>
                      )}
                      {profile?.clubId && (
                        <div className="p-3 rounded-xl bg-navy-50 border border-navy-100">
                          <p className="text-xs text-navy-400 mb-1">Club</p>
                          <p className="text-sm font-700 text-navy-800 font-mono text-xs">{profile.clubId}</p>
                        </div>
                      )}
                    </div>
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 flex gap-2">
                      <Info size={14} className="text-blue-500 shrink-0 mt-0.5" />
                      <p className="text-xs text-blue-700">
                        Pour modifier votre rôle ou vos affiliations, contactez l&apos;administration fédérale via la messagerie.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── Affiliations & TKD Codes Tab ── */}
            {activeTab === 'affiliations' && (
              <div className="space-y-4">
                {/* Club/Team affiliations */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <div className="flex items-center gap-2">
                      <Building2 size={18} className="text-primary-600" />
                      <h2 className="text-base font-700 text-navy-900">Affiliations Club / Équipe</h2>
                    </div>
                    <p className="text-xs text-navy-400 mt-0.5">Vos affiliations officielles aux clubs et ligues</p>
                  </div>
                  <div className="p-6">
                    {loadingAffiliations ? (
                      <div className="flex items-center justify-center py-10">
                        <RefreshCw size={20} className="animate-spin text-primary-400" />
                      </div>
                    ) : affiliations.length === 0 ? (
                      <div className="text-center py-10">
                        <div className="w-12 h-12 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-3">
                          <Building2 size={22} className="text-navy-400" />
                        </div>
                        <p className="text-sm font-600 text-navy-600">Aucune affiliation trouvée</p>
                        <p className="text-xs text-navy-400 mt-1">
                          {profile?.clubId
                            ? 'Aucune affiliation enregistrée pour votre club.' :'Vous n\'êtes pas encore affilié à un club.'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {affiliations.map((aff) => {
                          const statusCfg = affiliationStatusConfig[aff.affiliation_status] || affiliationStatusConfig['en_attente'];
                          const StatusIcon = statusCfg.icon;
                          return (
                            <div key={aff.id} className="p-4 rounded-xl border border-navy-100 hover:bg-navy-50 transition-colors">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3">
                                  <div className="w-10 h-10 rounded-xl bg-primary-50 border border-primary-100 flex items-center justify-center shrink-0">
                                    <Building2 size={18} className="text-primary-600" />
                                  </div>
                                  <div>
                                    <p className="text-sm font-700 text-navy-800">
                                      {aff.club_name || 'Club non renseigné'}
                                    </p>
                                    {aff.ligue_name && (
                                      <p className="text-xs text-navy-500 mt-0.5">
                                        Ligue : {aff.ligue_name}
                                      </p>
                                    )}
                                    <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                                      <span className="text-xs text-navy-400 flex items-center gap-1">
                                        <Calendar size={11} />
                                        Saison {aff.affiliation_year}
                                      </span>
                                      {aff.affiliation_date && (
                                        <span className="text-xs text-navy-400">
                                          Depuis le {new Date(aff.affiliation_date).toLocaleDateString('fr-FR')}
                                        </span>
                                      )}
                                      {aff.expiry_date && (
                                        <span className="text-xs text-navy-400">
                                          Expire le {new Date(aff.expiry_date).toLocaleDateString('fr-FR')}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-2 shrink-0">
                                  <span className={`flex items-center gap-1 text-xs font-600 px-2.5 py-1 rounded-full ${statusCfg.color}`}>
                                    <StatusIcon size={11} />
                                    {statusCfg.label}
                                  </span>
                                  {aff.fee_paid !== null && (
                                    <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${aff.fee_paid ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                                      {aff.fee_paid ? 'Cotisation payée' : 'Cotisation impayée'}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {aff.license_count !== null && aff.license_count > 0 && (
                                <div className="mt-3 pt-3 border-t border-navy-100 flex items-center gap-2">
                                  <Users size={13} className="text-navy-400" />
                                  <span className="text-xs text-navy-500">{aff.license_count} licence{aff.license_count > 1 ? 's' : ''} enregistrée{aff.license_count > 1 ? 's' : ''}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* TKD Login Codes / Credentials */}
                <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                  <div className="px-6 py-5 border-b border-navy-100">
                    <div className="flex items-center gap-2">
                      <Key size={18} className="text-primary-600" />
                      <h2 className="text-base font-700 text-navy-900">Codes de connexion TKD-XXXX</h2>
                    </div>
                    <p className="text-xs text-navy-400 mt-0.5">Vos accréditations et codes d&apos;accès générés par la fédération</p>
                  </div>
                  <div className="p-6">
                    {/* Current TKD code highlight */}
                    {profile?.tkdCode && (
                      <div className="mb-4 p-4 rounded-xl bg-gradient-to-r from-primary-50 to-blue-50 border border-primary-100">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-600 text-primary-600 uppercase tracking-wider mb-1">Code TKD principal</p>
                            <p className="text-2xl font-800 text-navy-900 font-mono tracking-widest">{profile.tkdCode}</p>
                            <p className="text-xs text-navy-500 mt-1">Utilisez ce code pour vous connecter à la plateforme TKD365</p>
                          </div>
                          <button
                            onClick={() => copyToClipboard(profile.tkdCode!, 'main-tkd')}
                            className="flex flex-col items-center gap-1 px-4 py-3 rounded-xl bg-white border border-primary-200 hover:bg-primary-50 transition-colors shrink-0"
                          >
                            {copiedCode === 'main-tkd'
                              ? <CheckCircle2 size={18} className="text-emerald-500" />
                              : <Copy size={18} className="text-primary-500" />
                            }
                            <span className="text-xs font-600 text-primary-600">
                              {copiedCode === 'main-tkd' ? 'Copié !' : 'Copier'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {loadingCredentials ? (
                      <div className="flex items-center justify-center py-8">
                        <RefreshCw size={20} className="animate-spin text-primary-400" />
                      </div>
                    ) : credentials.length === 0 ? (
                      <div className="text-center py-8">
                        <div className="w-12 h-12 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-3">
                          <FileText size={22} className="text-navy-400" />
                        </div>
                        <p className="text-sm font-600 text-navy-600">Aucune accréditation générée</p>
                        <p className="text-xs text-navy-400 mt-1">Les accréditations sont générées par l&apos;administration fédérale.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs font-700 text-navy-400 uppercase tracking-wider mb-2">Accréditations émises</p>
                        {credentials.map((cred) => {
                          const isExpired = cred.expires_at ? new Date(cred.expires_at) < new Date() : false;
                          const tkdLoginCode = cred.credential_data?.tkd_code || cred.credential_data?.login_code || null;
                          return (
                            <div
                              key={cred.id}
                              className={`p-4 rounded-xl border transition-colors ${
                                cred.is_revoked
                                  ? 'border-red-100 bg-red-50 opacity-70'
                                  : isExpired
                                  ? 'border-amber-100 bg-amber-50' :'border-navy-100 hover:bg-navy-50'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3">
                                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                    cred.is_revoked ? 'bg-red-100' : isExpired ? 'bg-amber-100' : 'bg-emerald-100'
                                  }`}>
                                    <Key size={18} className={
                                      cred.is_revoked ? 'text-red-500' : isExpired ? 'text-amber-500' : 'text-emerald-600'
                                    } />
                                  </div>
                                  <div>
                                    <p className="text-sm font-700 text-navy-800">{cred.recipient_name}</p>
                                    <p className="text-xs text-navy-500 mt-0.5">
                                      Rôle : {cred.recipient_role}
                                      {cred.recipient_club && ` · ${cred.recipient_club}`}
                                    </p>
                                    {tkdLoginCode && (
                                      <div className="flex items-center gap-2 mt-1.5">
                                        <span className="text-xs font-800 text-navy-700 font-mono bg-navy-100 px-2 py-0.5 rounded">
                                          {tkdLoginCode}
                                        </span>
                                        <button
                                          onClick={() => copyToClipboard(tkdLoginCode, cred.id)}
                                          className="text-navy-400 hover:text-navy-600 transition-colors"
                                        >
                                          {copiedCode === cred.id
                                            ? <CheckCircle2 size={13} className="text-emerald-500" />
                                            : <Copy size={13} />
                                          }
                                        </button>
                                      </div>
                                    )}
                                    <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                                      {cred.issued_at && (
                                        <span className="text-xs text-navy-400 flex items-center gap-1">
                                          <Calendar size={11} />
                                          Émis le {new Date(cred.issued_at).toLocaleDateString('fr-FR')}
                                        </span>
                                      )}
                                      {cred.expires_at && (
                                        <span className={`text-xs flex items-center gap-1 ${isExpired ? 'text-amber-600' : 'text-navy-400'}`}>
                                          <Clock size={11} />
                                          Expire le {new Date(cred.expires_at).toLocaleDateString('fr-FR')}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-2 shrink-0">
                                  <span className={`text-xs font-600 px-2.5 py-1 rounded-full ${
                                    cred.is_revoked
                                      ? 'bg-red-100 text-red-700'
                                      : isExpired
                                      ? 'bg-amber-100 text-amber-700' :'bg-emerald-100 text-emerald-700'
                                  }`}>
                                    {cred.is_revoked ? 'Révoqué' : isExpired ? 'Expiré' : 'Actif'}
                                  </span>
                                  {cred.file_url && (
                                    <a
                                      href={cred.file_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-xs font-600 text-primary-600 hover:text-primary-700 flex items-center gap-1"
                                    >
                                      <FileText size={12} />
                                      Télécharger
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── Notifications Tab ── */}
            {activeTab === 'notifications' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2">
                    <Bell size={18} className="text-primary-600" />
                    <h2 className="text-base font-700 text-navy-900">Préférences de notification</h2>
                  </div>
                  <p className="text-xs text-navy-400 mt-0.5">Choisissez comment et quand vous souhaitez être notifié</p>
                </div>
                <div className="p-6 space-y-6">
                  {/* Channels */}
                  <div>
                    <p className="text-xs font-700 text-navy-400 uppercase tracking-wider mb-3">Canaux de notification</p>
                    <div className="space-y-2">
                      {NOTIF_CHANNELS.map((ch) => {
                        const ChIcon = ch.icon;
                        return (
                          <div key={ch.key} className="flex items-center justify-between p-3 rounded-xl border border-navy-100 hover:bg-navy-50 transition-colors">
                            <div className="flex items-center gap-3">
                              <ChIcon size={16} className={ch.color} />
                              <div>
                                <p className="text-sm font-600 text-navy-800">{ch.label}</p>
                                <p className="text-xs text-navy-400">{ch.desc}</p>
                              </div>
                            </div>
                            <button
                              onClick={() => setChannels((prev) => ({ ...prev, [ch.key]: !prev[ch.key] }))}
                              className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${channels[ch.key] ? 'bg-primary-500' : 'bg-navy-200'}`}
                            >
                              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${channels[ch.key] ? 'left-5' : 'left-0.5'}`} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Events grouped by category */}
                  {Object.entries(groupedEvents).map(([category, evList]) => (
                    <div key={category}>
                      <p className="text-xs font-700 text-navy-400 uppercase tracking-wider mb-3">{category}</p>
                      <div className="space-y-2">
                        {evList.map((ev) => (
                          <div key={ev.key} className="flex items-center justify-between p-3 rounded-xl border border-navy-100 hover:bg-navy-50 transition-colors">
                            <div>
                              <p className="text-sm font-600 text-navy-800">{ev.label}</p>
                              <p className="text-xs text-navy-400">{ev.desc}</p>
                            </div>
                            <button
                              onClick={() => setEvents((prev) => ({ ...prev, [ev.key]: !prev[ev.key] }))}
                              className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${events[ev.key] ? 'bg-primary-500' : 'bg-navy-200'}`}
                            >
                              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${events[ev.key] ? 'left-5' : 'left-0.5'}`} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  <div className="pt-2 flex justify-end">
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
              </div>
            )}

            {/* ── Password Tab ── */}
            {activeTab === 'password' && (
              <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm">
                <div className="px-6 py-5 border-b border-navy-100">
                  <div className="flex items-center gap-2">
                    <Lock size={18} className="text-primary-600" />
                    <h2 className="text-base font-700 text-navy-900">Changer le mot de passe</h2>
                  </div>
                  <p className="text-xs text-navy-400 mt-0.5">Mettez à jour votre mot de passe de connexion</p>
                </div>
                <div className="p-6 space-y-5">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Nouveau mot de passe *</label>
                    <div className="relative">
                      <Key size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-300" />
                      <input
                        type={showPw.new ? 'text' : 'password'}
                        value={passwordForm.newPassword}
                        onChange={(e) => handlePwChange(e.target.value)}
                        className="w-full border border-navy-200 rounded-xl pl-10 pr-12 py-3 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 min-h-[48px]"
                        placeholder="Minimum 8 caractères"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((p) => ({ ...p, new: !p.new }))}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                      >
                        {showPw.new ? <CheckCircle2 size={15} /> : <Lock size={15} />}
                      </button>
                    </div>
                    {passwordForm.newPassword && (
                      <div className="mt-2">
                        <div className="flex gap-1 mb-1">
                          {[0, 1, 2, 3].map((i) => (
                            <div
                              key={i}
                              className={`h-1.5 flex-1 rounded-full transition-colors ${i < pwStrength ? strengthColors[pwStrength - 1] : 'bg-navy-100'}`}
                            />
                          ))}
                        </div>
                        <p className="text-xs text-navy-400">
                          Force : <span className="font-600">{strengthLabels[pwStrength - 1] || 'Très faible'}</span>
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Confirmer le mot de passe *</label>
                    <div className="relative">
                      <Key size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-300" />
                      <input
                        type={showPw.confirm ? 'text' : 'password'}
                        value={passwordForm.confirmPassword}
                        onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                        className="w-full border border-navy-200 rounded-xl pl-10 pr-12 py-3 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 min-h-[48px]"
                        placeholder="Répétez le mot de passe"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((p) => ({ ...p, confirm: !p.confirm }))}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                      >
                        {showPw.confirm ? <CheckCircle2 size={15} /> : <Lock size={15} />}
                      </button>
                    </div>
                    {passwordForm.confirmPassword && passwordForm.newPassword !== passwordForm.confirmPassword && (
                      <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                        <AlertTriangle size={11} />
                        Les mots de passe ne correspondent pas
                      </p>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 flex gap-2">
                    <Info size={14} className="text-blue-500 shrink-0 mt-0.5" />
                    <p className="text-xs text-blue-700">
                      Utilisez un mot de passe fort avec au moins 8 caractères, incluant des majuscules, chiffres et caractères spéciaux.
                    </p>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={savePassword}
                      disabled={saving}
                      className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-6 py-2.5 rounded-xl text-sm font-700 transition-colors disabled:opacity-60 min-h-[48px]"
                    >
                      {saving ? <RefreshCw size={15} className="animate-spin" /> : <Shield size={15} />}
                      Mettre à jour le mot de passe
                    </button>
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}