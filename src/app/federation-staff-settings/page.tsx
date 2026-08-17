'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { User, Lock, Bell, Activity, Save, Eye, EyeOff, Phone, Mail, MapPin, Shield, Building2, Monitor, Smartphone, Globe, Clock, AlertTriangle, Check, X, ChevronRight, LogIn, RefreshCw,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey = 'profile' | 'password' | 'notifications' | 'activity';

interface StaffProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: string;
  position: string;
  entity_name: string;
  status: string;
  address: string;
}

interface NotifPref {
  key: string;
  label: string;
  desc: string;
  category: string;
}

interface LoginEvent {
  id: string;
  created_at: string;
  event_type: string;
  ip_address?: string;
  user_agent?: string;
  metadata?: Record<string, any>;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'profile', label: 'Profil Personnel', icon: <User size={16} /> },
  { key: 'password', label: 'Mot de Passe', icon: <Lock size={16} /> },
  { key: 'notifications', label: 'Notifications', icon: <Bell size={16} /> },
  { key: 'activity', label: 'Activité de Connexion', icon: <Activity size={16} /> },
];

const NOTIF_PREFS: NotifPref[] = [
  { key: 'new_competition', label: 'Nouvelles compétitions', desc: 'Alertes pour les nouvelles compétitions programmées', category: 'Compétitions' },
  { key: 'competition_results', label: 'Résultats de compétition', desc: 'Scores et classements mis à jour en temps réel', category: 'Compétitions' },
  { key: 'athlete_registration', label: 'Inscriptions athlètes', desc: 'Nouvelles inscriptions soumises pour validation', category: 'Athlètes' },
  { key: 'grade_updates', label: 'Passages de grade', desc: 'Résultats et demandes de passages de grade', category: 'Athlètes' },
  { key: 'club_requests', label: 'Demandes clubs', desc: 'Nouvelles demandes d\'affiliation ou de modification', category: 'Clubs' },
  { key: 'staff_changes', label: 'Changements de staff', desc: 'Modifications de rôles et permissions du staff', category: 'Administration' },
  { key: 'system_alerts', label: 'Alertes système', desc: 'Notifications critiques de la plateforme', category: 'Système' },
  { key: 'weekly_digest', label: 'Résumé hebdomadaire', desc: 'Récapitulatif des activités de la semaine', category: 'Système' },
];

const ROLE_LABELS: Record<string, { label: string; color: string }> = {
  federation: { label: 'Fédération', color: 'bg-primary-100 text-primary-700 border border-primary-200' },
  ligue: { label: 'Ligue', color: 'bg-blue-100 text-blue-700 border border-blue-200' },
  club: { label: 'Club', color: 'bg-secondary-100 text-secondary-700 border border-secondary-200' },
  super_admin: { label: 'Super Admin', color: 'bg-purple-100 text-purple-700 border border-purple-200' },
  admin: { label: 'Admin', color: 'bg-orange-100 text-orange-700 border border-orange-200' },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function FederationStaffSettingsPage() {
  const supabase = createClient();
  const { user, profile, role, refreshProfile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('profile');
  const [saving, setSaving] = useState(false);

  // ── Profile state ──────────────────────────────────────────────────────────
  const [staffData, setStaffData] = useState<Partial<StaffProfile>>({});
  const [profileForm, setProfileForm] = useState<Partial<StaffProfile>>({});
  const [profileDirty, setProfileDirty] = useState(false);

  // ── Password state ─────────────────────────────────────────────────────────
  const [pwForm, setPwForm] = useState({ current: '', newPw: '', confirm: '' });
  const [showPw, setShowPw] = useState({ current: false, newPw: false, confirm: false });
  const [pwStrength, setPwStrength] = useState(0);

  // ── Notification state ─────────────────────────────────────────────────────
  const [notifChannels, setNotifChannels] = useState({ email: true, push: true, sms: false });
  const [notifPrefs, setNotifPrefs] = useState<Record<string, boolean>>({
    new_competition: true, competition_results: true, athlete_registration: true,
    grade_updates: true, club_requests: false, staff_changes: true,
    system_alerts: true, weekly_digest: false,
  });

  // ── Activity state ─────────────────────────────────────────────────────────
  const [loginEvents, setLoginEvents] = useState<LoginEvent[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(false);

  // ─── Load staff profile ────────────────────────────────────────────────────

  useEffect(() => {
    if (!user) return;
    const loadStaff = async () => {
      const { data } = await supabase
        .from('federation_staff')
        .select('*')
        .eq('email', user.email)
        .single();
      if (data) {
        setStaffData(data);
        setProfileForm(data);
      } else if (profile) {
        const fallback: Partial<StaffProfile> = {
          full_name: (profile as any).fullName || '',
          email: (profile as any).email || user.email || '',
          phone: (profile as any).phone || '',
          role: role || 'federation',
          position: '',
          entity_name: '',
          address: '',
        };
        setStaffData(fallback);
        setProfileForm(fallback);
      }
      // Load notification prefs
      const prefs = (profile as any)?.notification_preferences;
      if (prefs) {
        if (prefs.email !== undefined) setNotifChannels((p) => ({ ...p, email: prefs.email, push: prefs.push ?? true, sms: prefs.sms ?? false }));
        const prefKeys = NOTIF_PREFS.map((n) => n.key);
        const filtered: Record<string, boolean> = {};
        prefKeys.forEach((k) => { if (prefs[k] !== undefined) filtered[k] = prefs[k]; });
        if (Object.keys(filtered).length) setNotifPrefs((p) => ({ ...p, ...filtered }));
      }
    };
    loadStaff();
  }, [user, profile, role, supabase]);

  // ─── Load login activity ───────────────────────────────────────────────────

  const loadActivity = useCallback(async () => {
    if (!user) return;
    setLoadingActivity(true);
    try {
      const { data } = await supabase
        .from('audit_logs')
        .select('id, created_at, event_type, ip_address, user_agent, metadata')
        .eq('user_id', user.id)
        .in('event_type', ['login', 'logout', 'password_change', 'role_change', 'profile_update', 'login_failed'])
        .order('created_at', { ascending: false })
        .limit(30);
      setLoginEvents((data as LoginEvent[]) || []);
    } catch {
      // fallback: show empty
      setLoginEvents([]);
    } finally {
      setLoadingActivity(false);
    }
  }, [user, supabase]);

  useEffect(() => {
    if (activeTab === 'activity') loadActivity();
  }, [activeTab, loadActivity]);

  // ─── Password strength ─────────────────────────────────────────────────────

  useEffect(() => {
    const pw = pwForm.newPw;
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    setPwStrength(score);
  }, [pwForm.newPw]);

  // ─── Save profile ──────────────────────────────────────────────────────────

  const saveProfile = async () => {
    if (!user) return;
    setSaving(true);
    try {
      // Update user_profiles
      await supabase.from('user_profiles')
        .update({ full_name: profileForm.full_name, phone: profileForm.phone })
        .eq('id', user.id);
      // Update federation_staff if record exists
      if (staffData.id) {
        await supabase.from('federation_staff')
          .update({
            full_name: profileForm.full_name,
            phone: profileForm.phone,
            address: profileForm.address,
            position: profileForm.position,
            entity_name: profileForm.entity_name,
            updated_at: new Date().toISOString(),
          })
          .eq('id', staffData.id);
      }
      await refreshProfile();
      setStaffData((p) => ({ ...p, ...profileForm }));
      setProfileDirty(false);
      toastSuccess('Profil mis à jour avec succès');
    } catch (e: any) {
      toastError(e?.message || 'Erreur lors de la mise à jour du profil');
    } finally {
      setSaving(false);
    }
  };

  // ─── Change password ───────────────────────────────────────────────────────

  const changePassword = async () => {
    if (!pwForm.newPw) { toastError('Le nouveau mot de passe est requis.'); return; }
    if (pwForm.newPw.length < 8) { toastError('Le mot de passe doit contenir au moins 8 caractères.'); return; }
    if (pwForm.newPw !== pwForm.confirm) { toastError('Les mots de passe ne correspondent pas.'); return; }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pwForm.newPw });
      if (error) throw error;
      setPwForm({ current: '', newPw: '', confirm: '' });
      toastSuccess('Mot de passe mis à jour avec succès');
    } catch (e: any) {
      toastError(e?.message || 'Erreur lors du changement de mot de passe');
    } finally {
      setSaving(false);
    }
  };

  // ─── Save notifications ────────────────────────────────────────────────────

  const saveNotifications = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const prefs = { ...notifChannels, ...notifPrefs };
      await supabase.from('user_profiles')
        .update({ notification_preferences: prefs })
        .eq('id', user.id);
      toastSuccess('Préférences de notification enregistrées');
    } catch (e: any) {
      toastError(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  // ─── Helpers ───────────────────────────────────────────────────────────────

  const updateProfile = (key: keyof StaffProfile, val: string) => {
    setProfileForm((p) => ({ ...p, [key]: val }));
    setProfileDirty(true);
  };

  const pwStrengthLabel = ['', 'Faible', 'Moyen', 'Fort', 'Très fort'][pwStrength];
  const pwStrengthColor = ['', 'bg-red-400', 'bg-yellow-400', 'bg-blue-400', 'bg-green-500'][pwStrength];

  const roleConf = ROLE_LABELS[staffData.role || role || 'federation'] ?? ROLE_LABELS.federation;

  const getEventIcon = (type: string) => {
    if (type === 'login') return <LogIn size={14} className="text-green-500" />;
    if (type === 'logout') return <LogIn size={14} className="text-navy-400 rotate-180" />;
    if (type === 'password_change') return <Lock size={14} className="text-blue-500" />;
    if (type === 'role_change') return <Shield size={14} className="text-purple-500" />;
    if (type === 'login_failed') return <AlertTriangle size={14} className="text-red-500" />;
    return <Activity size={14} className="text-navy-400" />;
  };

  const getEventLabel = (type: string) => {
    const map: Record<string, string> = {
      login: 'Connexion réussie',
      logout: 'Déconnexion',
      password_change: 'Changement de mot de passe',
      role_change: 'Modification de rôle',
      profile_update: 'Mise à jour du profil',
      login_failed: 'Tentative de connexion échouée',
    };
    return map[type] || type;
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const getDeviceIcon = (ua?: string) => {
    if (!ua) return <Monitor size={14} className="text-navy-400" />;
    if (/mobile|android|iphone/i.test(ua)) return <Smartphone size={14} className="text-navy-400" />;
    return <Monitor size={14} className="text-navy-400" />;
  };

  // Group notif prefs by category
  const notifByCategory = NOTIF_PREFS.reduce<Record<string, NotifPref[]>>((acc, n) => {
    if (!acc[n.category]) acc[n.category] = [];
    acc[n.category].push(n);
    return acc;
  }, {});

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
              <User size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-800 text-navy-900">Paramètres du Compte</h1>
              <p className="text-sm text-navy-500">Gérez votre profil, sécurité et préférences</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* ── Sidebar ── */}
          <div className="lg:col-span-1 space-y-3">
            {/* Identity card */}
            <div className="bg-white rounded-xl border border-navy-200 card-shadow p-4">
              <div className="flex flex-col items-center text-center gap-2">
                <div className="w-16 h-16 rounded-full gradient-orange flex items-center justify-center">
                  <User size={28} className="text-white" />
                </div>
                <div>
                  <p className="font-700 text-navy-900 text-sm">{staffData.full_name || 'Chargement...'}</p>
                  <p className="text-xs text-navy-500 mt-0.5">{staffData.position || '—'}</p>
                  <p className="text-xs text-navy-400">{staffData.entity_name || '—'}</p>
                </div>
                <span className={`text-xs font-600 px-2 py-0.5 rounded ${roleConf.color}`}>
                  {roleConf.label}
                </span>
              </div>
            </div>

            {/* Nav tabs */}
            <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`w-full flex items-center justify-between px-4 py-3 text-sm transition-colors border-b border-navy-50 last:border-0 ${
                    activeTab === tab.key
                      ? 'bg-primary-50 text-primary-700 font-600 border-l-2 border-l-primary-500' :'text-navy-600 hover:bg-navy-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {tab.icon}
                    {tab.label}
                  </div>
                  <ChevronRight size={14} className="text-navy-300" />
                </button>
              ))}
            </div>
          </div>

          {/* ── Main Content ── */}
          <div className="lg:col-span-3">

            {/* ── PROFILE TAB ── */}
            {activeTab === 'profile' && (
              <div className="bg-white rounded-xl border border-navy-200 card-shadow">
                <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <User size={18} className="text-primary-500" />
                    <h2 className="font-700 text-navy-900">Informations Personnelles</h2>
                  </div>
                  {profileDirty && (
                    <button
                      onClick={saveProfile}
                      disabled={saving}
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity disabled:opacity-60"
                    >
                      <Save size={14} /> {saving ? 'Sauvegarde...' : 'Enregistrer'}
                    </button>
                  )}
                </div>
                <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {/* Full name */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1.5 flex items-center gap-1">
                      <User size={11} /> Nom complet
                    </label>
                    <input
                      type="text"
                      value={profileForm.full_name || ''}
                      onChange={(e) => updateProfile('full_name', e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      placeholder="Votre nom complet"
                    />
                  </div>
                  {/* Email (read-only) */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1.5 flex items-center gap-1">
                      <Mail size={11} /> Adresse email
                    </label>
                    <input
                      type="email"
                      value={profileForm.email || user?.email || ''}
                      readOnly
                      className="w-full px-3 py-2 text-sm border border-navy-100 rounded-lg bg-navy-50 text-navy-400 cursor-not-allowed"
                    />
                    <p className="text-xs text-navy-400 mt-1">L&apos;email ne peut pas être modifié ici</p>
                  </div>
                  {/* Phone */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1.5 flex items-center gap-1">
                      <Phone size={11} /> Téléphone
                    </label>
                    <input
                      type="tel"
                      value={profileForm.phone || ''}
                      onChange={(e) => updateProfile('phone', e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      placeholder="+216 XX XXX XXX"
                    />
                  </div>
                  {/* Position */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1.5 flex items-center gap-1">
                      <Shield size={11} /> Poste / Fonction
                    </label>
                    <input
                      type="text"
                      value={profileForm.position || ''}
                      onChange={(e) => updateProfile('position', e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      placeholder="Ex: Directeur Technique"
                    />
                  </div>
                  {/* Entity */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1.5 flex items-center gap-1">
                      <Building2 size={11} /> Entité / Club
                    </label>
                    <input
                      type="text"
                      value={profileForm.entity_name || ''}
                      onChange={(e) => updateProfile('entity_name', e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      placeholder="Nom de l'entité"
                    />
                  </div>
                  {/* Address */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1.5 flex items-center gap-1">
                      <MapPin size={11} /> Adresse
                    </label>
                    <input
                      type="text"
                      value={profileForm.address || ''}
                      onChange={(e) => updateProfile('address', e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                      placeholder="Votre adresse"
                    />
                  </div>
                  {/* Role (read-only) */}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-600 text-navy-500 mb-1.5 flex items-center gap-1">
                      <Shield size={11} /> Rôle dans la fédération
                    </label>
                    <div className="flex items-center gap-2 px-3 py-2 bg-navy-50 rounded-lg border border-navy-100">
                      <span className={`text-xs font-600 px-2 py-0.5 rounded ${roleConf.color}`}>{roleConf.label}</span>
                      <span className="text-xs text-navy-400">Le rôle est géré par l&apos;administration</span>
                    </div>
                  </div>
                </div>
                {profileDirty && (
                  <div className="px-6 pb-5">
                    <button
                      onClick={saveProfile}
                      disabled={saving}
                      className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity disabled:opacity-60"
                    >
                      <Save size={15} /> {saving ? 'Sauvegarde en cours...' : 'Enregistrer les modifications'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ── PASSWORD TAB ── */}
            {activeTab === 'password' && (
              <div className="bg-white rounded-xl border border-navy-200 card-shadow">
                <div className="px-6 py-4 border-b border-navy-100 flex items-center gap-2">
                  <Lock size={18} className="text-primary-500" />
                  <h2 className="font-700 text-navy-900">Changer le Mot de Passe</h2>
                </div>
                <div className="p-6 max-w-md space-y-5">
                  {/* Security notice */}
                  <div className="flex items-start gap-3 p-3 bg-blue-50 rounded-lg border border-blue-100">
                    <Shield size={16} className="text-blue-500 mt-0.5 shrink-0" />
                    <p className="text-xs text-blue-700">
                      Utilisez un mot de passe fort d&apos;au moins 8 caractères, incluant majuscules, chiffres et caractères spéciaux.
                    </p>
                  </div>

                  {/* New password */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1.5">Nouveau mot de passe</label>
                    <div className="relative">
                      <input
                        type={showPw.newPw ? 'text' : 'password'}
                        value={pwForm.newPw}
                        onChange={(e) => setPwForm((p) => ({ ...p, newPw: e.target.value }))}
                        className="w-full px-3 py-2 pr-10 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                        placeholder="Nouveau mot de passe"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((p) => ({ ...p, newPw: !p.newPw }))}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                      >
                        {showPw.newPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {/* Strength bar */}
                    {pwForm.newPw && (
                      <div className="mt-2">
                        <div className="flex gap-1 mb-1">
                          {[1, 2, 3, 4].map((i) => (
                            <div
                              key={i}
                              className={`h-1 flex-1 rounded-full transition-colors ${i <= pwStrength ? pwStrengthColor : 'bg-navy-100'}`}
                            />
                          ))}
                        </div>
                        <p className="text-xs text-navy-400">Force : <span className="font-600 text-navy-600">{pwStrengthLabel}</span></p>
                      </div>
                    )}
                  </div>

                  {/* Confirm password */}
                  <div>
                    <label className="block text-xs font-600 text-navy-500 mb-1.5">Confirmer le mot de passe</label>
                    <div className="relative">
                      <input
                        type={showPw.confirm ? 'text' : 'password'}
                        value={pwForm.confirm}
                        onChange={(e) => setPwForm((p) => ({ ...p, confirm: e.target.value }))}
                        className="w-full px-3 py-2 pr-10 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                        placeholder="Confirmer le mot de passe"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((p) => ({ ...p, confirm: !p.confirm }))}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                      >
                        {showPw.confirm ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {pwForm.confirm && pwForm.newPw && (
                      <div className="flex items-center gap-1 mt-1">
                        {pwForm.newPw === pwForm.confirm ? (
                          <><Check size={12} className="text-green-500" /><span className="text-xs text-green-600">Les mots de passe correspondent</span></>
                        ) : (
                          <><X size={12} className="text-red-500" /><span className="text-xs text-red-500">Les mots de passe ne correspondent pas</span></>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={changePassword}
                    disabled={saving || !pwForm.newPw || pwForm.newPw !== pwForm.confirm}
                    className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity disabled:opacity-50"
                  >
                    <Lock size={15} /> {saving ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
                  </button>
                </div>
              </div>
            )}

            {/* ── NOTIFICATIONS TAB ── */}
            {activeTab === 'notifications' && (
              <div className="space-y-4">
                {/* Channels */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow">
                  <div className="px-6 py-4 border-b border-navy-100 flex items-center gap-2">
                    <Bell size={18} className="text-primary-500" />
                    <h2 className="font-700 text-navy-900">Canaux de Notification</h2>
                  </div>
                  <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {[
                      { key: 'email' as const, label: 'Email', icon: <Mail size={18} />, desc: 'Notifications par email' },
                      { key: 'push' as const, label: 'Push', icon: <Bell size={18} />, desc: 'Notifications navigateur' },
                      { key: 'sms' as const, label: 'SMS', icon: <Phone size={18} />, desc: 'Notifications par SMS' },
                    ].map(({ key, label, icon, desc }) => (
                      <button
                        key={key}
                        onClick={() => setNotifChannels((p) => ({ ...p, [key]: !p[key] }))}
                        className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
                          notifChannels[key]
                            ? 'border-primary-400 bg-primary-50 text-primary-700' :'border-navy-200 bg-navy-50 text-navy-400'
                        }`}
                      >
                        {icon}
                        <span className="text-sm font-600">{label}</span>
                        <span className="text-xs opacity-70">{desc}</span>
                        <div className={`w-8 h-4 rounded-full transition-colors relative ${notifChannels[key] ? 'bg-primary-500' : 'bg-navy-300'}`}>
                          <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform ${notifChannels[key] ? 'translate-x-4' : 'translate-x-0.5'}`} />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preferences by category */}
                {Object.entries(notifByCategory).map(([category, prefs]) => (
                  <div key={category} className="bg-white rounded-xl border border-navy-200 card-shadow">
                    <div className="px-6 py-3 border-b border-navy-100">
                      <h3 className="text-sm font-700 text-navy-700">{category}</h3>
                    </div>
                    <div className="divide-y divide-navy-50">
                      {prefs.map((pref) => (
                        <div key={pref.key} className="flex items-center justify-between px-6 py-3">
                          <div>
                            <p className="text-sm font-500 text-navy-800">{pref.label}</p>
                            <p className="text-xs text-navy-400">{pref.desc}</p>
                          </div>
                          <button
                            onClick={() => setNotifPrefs((p) => ({ ...p, [pref.key]: !p[pref.key] }))}
                            className={`w-10 h-5 rounded-full transition-colors relative shrink-0 ${notifPrefs[pref.key] ? 'bg-primary-500' : 'bg-navy-300'}`}
                          >
                            <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${notifPrefs[pref.key] ? 'translate-x-5' : 'translate-x-0.5'}`} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                <button
                  onClick={saveNotifications}
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity disabled:opacity-60"
                >
                  <Save size={15} /> {saving ? 'Sauvegarde...' : 'Enregistrer les préférences'}
                </button>
              </div>
            )}

            {/* ── ACTIVITY TAB ── */}
            {activeTab === 'activity' && (
              <div className="bg-white rounded-xl border border-navy-200 card-shadow">
                <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity size={18} className="text-primary-500" />
                    <div>
                      <h2 className="font-700 text-navy-900">Activité de Connexion</h2>
                      <p className="text-xs text-navy-400">Historique des 30 dernières actions par rôle</p>
                    </div>
                  </div>
                  <button
                    onClick={loadActivity}
                    disabled={loadingActivity}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 text-navy-600 border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
                  >
                    <RefreshCw size={13} className={loadingActivity ? 'animate-spin' : ''} />
                    Actualiser
                  </button>
                </div>

                {/* Role badge */}
                <div className="px-6 py-3 bg-navy-50 border-b border-navy-100 flex items-center gap-2">
                  <Shield size={14} className="text-navy-500" />
                  <span className="text-xs text-navy-500">Activité pour le rôle :</span>
                  <span className={`text-xs font-600 px-2 py-0.5 rounded ${roleConf.color}`}>{roleConf.label}</span>
                </div>

                {loadingActivity ? (
                  <div className="p-12 text-center text-navy-400 text-sm">
                    <RefreshCw size={24} className="mx-auto mb-2 animate-spin text-navy-300" />
                    Chargement de l&apos;activité...
                  </div>
                ) : loginEvents.length === 0 ? (
                  <div className="p-12 text-center">
                    <Activity size={36} className="mx-auto text-navy-200 mb-3" />
                    <p className="text-navy-400 text-sm">Aucune activité enregistrée</p>
                    <p className="text-navy-300 text-xs mt-1">Les connexions et actions apparaîtront ici</p>
                  </div>
                ) : (
                  <div className="divide-y divide-navy-50">
                    {loginEvents.map((event) => (
                      <div key={event.id} className="flex items-start gap-4 px-6 py-4 hover:bg-navy-50 transition-colors">
                        <div className="w-8 h-8 rounded-full bg-navy-100 flex items-center justify-center shrink-0 mt-0.5">
                          {getEventIcon(event.event_type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-600 text-navy-800">{getEventLabel(event.event_type)}</p>
                            <span className="text-xs text-navy-400 shrink-0 flex items-center gap-1">
                              <Clock size={11} />
                              {formatDate(event.created_at)}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 mt-1">
                            {event.ip_address && (
                              <span className="flex items-center gap-1 text-xs text-navy-400">
                                <Globe size={11} />
                                {event.ip_address}
                              </span>
                            )}
                            {event.user_agent && (
                              <span className="flex items-center gap-1 text-xs text-navy-400">
                                {getDeviceIcon(event.user_agent)}
                                {/mobile|android|iphone/i.test(event.user_agent) ? 'Mobile' : 'Bureau'}
                              </span>
                            )}
                            {event.metadata?.role && (
                              <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded ${ROLE_LABELS[event.metadata.role]?.color || 'bg-navy-100 text-navy-500'}`}>
                                {ROLE_LABELS[event.metadata.role]?.label || event.metadata.role}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
