'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { User, Mail, Lock, Eye, EyeOff, Shield, LogOut, Monitor, Smartphone, Clock, CheckCircle2, AlertCircle, RefreshCw, Loader2, Key, Activity, Globe, MapPin, Calendar, Save,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface SessionEntry {
  id: string;
  created_at: string;
  action: string;
  ip_address?: string;
  user_agent?: string;
  entity_type?: string;
}

interface PasswordForm {
  newPassword: string;
  confirmPassword: string;
}

// ─── Role config ──────────────────────────────────────────────────────────────

const ROLE_LABELS: Record<string, string> = {
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
  athlete: 'Athlète',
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

const ROLE_PERMISSIONS: Record<string, string[]> = {
  federation: ['Gestion complète de la fédération', 'Accès à tous les modules', 'Création et gestion des compétitions', 'Gestion des clubs et ligues', 'Rapports et exports fédéraux', 'Administration des utilisateurs'],
  ligue: ['Gestion de la ligue régionale', 'Supervision des clubs affiliés', 'Rapports régionaux', 'Gestion des événements régionaux'],
  club: ['Gestion du club', 'Inscription des athlètes', 'Suivi des paiements', 'Gestion des membres'],
  coach: ['Suivi des athlètes', 'Gestion des entraînements', 'Accès aux performances', 'Inscriptions aux compétitions'],
  arbitre: ['Arbitrage des matchs', 'Saisie des scores', 'Accès aux désignations', 'Rapports d\'arbitrage'],
  maitre: ['Enseignement et grades', 'Passages de ceinture', 'Suivi pédagogique', 'Formations'],
  athlete: ['Profil personnel', 'Inscriptions aux compétitions', 'Suivi des performances', 'Historique des grades'],
};

// ─── Password strength ────────────────────────────────────────────────────────

function calcStrength(pw: string): number {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw)) s++;
  if (/[0-9]/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

const STRENGTH_LABELS = ['', 'Faible', 'Moyen', 'Fort', 'Très fort'];
const STRENGTH_COLORS = ['', 'bg-red-500', 'bg-amber-500', 'bg-blue-500', 'bg-emerald-500'];

// ─── Section components ───────────────────────────────────────────────────────

function SectionCard({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
      <div className="flex items-center gap-3 px-6 py-4 border-b border-navy-100 bg-navy-50/40">
        <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
          <Icon size={16} className="text-primary-600" />
        </div>
        <h2 className="text-sm font-700 text-navy-800 uppercase tracking-wide">{title}</h2>
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function AccountProfilePage() {
  const { user, profile, signOut } = useAuth();
  const { toasts, removeToast, success: showSuccess, error: showError } = useToast();

  const [pwForm, setPwForm] = useState<PasswordForm>({ newPassword: '', confirmPassword: '' });
  const [showPw, setShowPw] = useState({ new: false, confirm: false });
  const [pwStrength, setPwStrength] = useState(0);
  const [savingPw, setSavingPw] = useState(false);

  const [sessions, setSessions] = useState<SessionEntry[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [signingOutAll, setSigningOutAll] = useState(false);

  // ── Fetch session/audit log ────────────────────────────────────────────────
  const fetchSessions = useCallback(async () => {
    if (!user) return;
    setLoadingSessions(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('audit_logs')
        .select('id, created_at, action:action_type, ip_address, entity_type')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10);
      setSessions(data || []);
    } catch {
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  }, [user]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  // ── Password change ────────────────────────────────────────────────────────
  const handlePwChange = (val: string) => {
    setPwForm((p) => ({ ...p, newPassword: val }));
    setPwStrength(calcStrength(val));
  };

  const savePassword = async () => {
    if (!pwForm.newPassword) { showError('Le nouveau mot de passe est requis.'); return; }
    if (pwForm.newPassword.length < 8) { showError('Minimum 8 caractères requis.'); return; }
    if (pwForm.newPassword !== pwForm.confirmPassword) { showError('Les mots de passe ne correspondent pas.'); return; }
    setSavingPw(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: pwForm.newPassword });
      if (error) throw error;
      setPwForm({ newPassword: '', confirmPassword: '' });
      setPwStrength(0);
      showSuccess('Mot de passe mis à jour avec succès.');
    } catch (e: any) {
      showError(e?.message || 'Erreur lors du changement de mot de passe.');
    } finally {
      setSavingPw(false);
    }
  };

  // ── Sign out all sessions ──────────────────────────────────────────────────
  const handleSignOutAll = async () => {
    setSigningOutAll(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut({ scope: 'global' });
      showSuccess('Déconnecté de toutes les sessions.');
      setTimeout(() => { window.location.href = '/sign-up-login-screen'; }, 1200);
    } catch (e: any) {
      showError(e?.message || 'Erreur lors de la déconnexion.');
      setSigningOutAll(false);
    }
  };

  // ── Helpers ────────────────────────────────────────────────────────────────
  function timeAgo(iso: string) {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'à l\'instant';
    if (mins < 60) return `il y a ${mins} min`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `il y a ${hrs}h`;
    const days = Math.floor(hrs / 24);
    if (days < 30) return `il y a ${days}j`;
    return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function formatDate(iso: string) {
    return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
  }

  function getDeviceIcon(ua?: string) {
    if (!ua) return Monitor;
    const lower = ua.toLowerCase();
    if (lower.includes('mobile') || lower.includes('android') || lower.includes('iphone')) return Smartphone;
    return Monitor;
  }

  function getActionLabel(action: string) {
    const map: Record<string, string> = {
      login: 'Connexion',
      logout: 'Déconnexion',
      update: 'Mise à jour',
      create: 'Création',
      delete: 'Suppression',
      password_change: 'Changement de mot de passe',
      profile_update: 'Mise à jour du profil',
    };
    return map[action] || action;
  }

  const roleKey = profile?.role || 'athlete';
  const roleColor = ROLE_COLORS[roleKey] || ROLE_COLORS.athlete;
  const permissions = ROLE_PERMISSIONS[roleKey] || [];

  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-4xl mx-auto px-4 lg:px-8 py-8 space-y-6">

        {/* ── Page header ── */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Profil du Compte</h1>
            <p className="text-sm text-navy-500 mt-1">Gérez vos informations, sécurité et sessions actives</p>
          </div>
          {profile?.isSuperAdmin && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 text-amber-700 text-xs font-700 border border-amber-200">
              <Shield size={12} />
              Super Admin
            </span>
          )}
        </div>

        {/* ── Email & Identity ── */}
        <SectionCard title="Identité & Email" icon={Mail}>
          <div className="space-y-4">
            <div className="flex items-center gap-4 p-4 rounded-xl bg-navy-50 border border-navy-100">
              <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                <User size={22} className="text-primary-600" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-700 text-navy-800 truncate">{profile?.fullName || '—'}</p>
                <p className="text-xs text-navy-500 mt-0.5">Nom complet</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-navy-100 bg-white">
                <div className="flex items-center gap-2 mb-1">
                  <Mail size={14} className="text-navy-400" />
                  <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Adresse Email</span>
                </div>
                <p className="text-sm font-600 text-navy-800 truncate">{profile?.email || user?.email || '—'}</p>
                <div className="flex items-center gap-1.5 mt-2">
                  <CheckCircle2 size={12} className="text-emerald-500" />
                  <span className="text-xs text-emerald-600 font-500">Email vérifié</span>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-navy-100 bg-white">
                <div className="flex items-center gap-2 mb-1">
                  <Key size={14} className="text-navy-400" />
                  <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Code TKD</span>
                </div>
                <p className="text-sm font-600 text-navy-800">{profile?.tkdCode || '—'}</p>
                <p className="text-xs text-navy-400 mt-2">Identifiant fédéral unique</p>
              </div>

              <div className="p-4 rounded-xl border border-navy-100 bg-white">
                <div className="flex items-center gap-2 mb-1">
                  <Calendar size={14} className="text-navy-400" />
                  <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Membre depuis</span>
                </div>
                <p className="text-sm font-600 text-navy-800">
                  {profile?.createdAt ? formatDate(profile.createdAt) : '—'}
                </p>
              </div>

              <div className="p-4 rounded-xl border border-navy-100 bg-white">
                <div className="flex items-center gap-2 mb-1">
                  <Activity size={14} className="text-navy-400" />
                  <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Statut du compte</span>
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className={`w-2 h-2 rounded-full ${profile?.isActive ? 'bg-emerald-500' : 'bg-red-500'}`} />
                  <span className={`text-sm font-600 ${profile?.isActive ? 'text-emerald-700' : 'text-red-700'}`}>
                    {profile?.isActive ? 'Actif' : 'Inactif'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </SectionCard>

        {/* ── Role Summary ── */}
        <SectionCard title="Rôle & Permissions" icon={Shield}>
          <div className="space-y-4">
            <div className={`flex items-center gap-4 p-4 rounded-xl border ${roleColor.bg} ${roleColor.border}`}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${roleColor.bg} border ${roleColor.border}`}>
                <Shield size={22} className={roleColor.text} />
              </div>
              <div>
                <p className={`text-lg font-800 ${roleColor.text}`}>{ROLE_LABELS[roleKey] || roleKey}</p>
                <p className="text-xs text-navy-500 mt-0.5">Rôle attribué par la fédération</p>
              </div>
              <span className={`ml-auto px-3 py-1 rounded-full text-xs font-700 border ${roleColor.bg} ${roleColor.text} ${roleColor.border}`}>
                {ROLE_LABELS[roleKey]}
              </span>
            </div>

            <div>
              <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Accès & Permissions</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {permissions.map((perm, i) => (
                  <div key={i} className="flex items-center gap-2.5 p-3 rounded-lg bg-navy-50 border border-navy-100">
                    <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                    <span className="text-xs text-navy-700 font-500">{perm}</span>
                  </div>
                ))}
              </div>
            </div>

            {profile?.clubId && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-navy-50 border border-navy-100">
                <Globe size={14} className="text-navy-400 shrink-0" />
                <span className="text-xs text-navy-600 font-500">Club ID: <span className="font-700 text-navy-800">{profile.clubId}</span></span>
              </div>
            )}
            {profile?.ligueId && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-navy-50 border border-navy-100">
                <MapPin size={14} className="text-navy-400 shrink-0" />
                <span className="text-xs text-navy-600 font-500">Ligue ID: <span className="font-700 text-navy-800">{profile.ligueId}</span></span>
              </div>
            )}
          </div>
        </SectionCard>

        {/* ── Password Change ── */}
        <SectionCard title="Changer le Mot de Passe" icon={Lock}>
          <div className="space-y-4 max-w-md">
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2">
              <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700">Choisissez un mot de passe fort d'au moins 8 caractères avec majuscules, chiffres et symboles.</p>
            </div>

            {/* New password */}
            <div>
              <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wide">Nouveau mot de passe</label>
              <div className="relative">
                <input
                  type={showPw.new ? 'text' : 'password'}
                  value={pwForm.newPassword}
                  onChange={(e) => handlePwChange(e.target.value)}
                  placeholder="Nouveau mot de passe"
                  className="w-full px-4 py-3 pr-11 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((p) => ({ ...p, new: !p.new }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors"
                >
                  {showPw.new ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {pwForm.newPassword && (
                <div className="mt-2 space-y-1">
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${i <= pwStrength ? STRENGTH_COLORS[pwStrength] : 'bg-navy-100'}`}
                      />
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
                  className="w-full px-4 py-3 pr-11 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((p) => ({ ...p, confirm: !p.confirm }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors"
                >
                  {showPw.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {pwForm.confirmPassword && pwForm.newPassword && (
                <div className="flex items-center gap-1.5 mt-1.5">
                  {pwForm.newPassword === pwForm.confirmPassword ? (
                    <><CheckCircle2 size={12} className="text-emerald-500" /><span className="text-xs text-emerald-600 font-500">Les mots de passe correspondent</span></>
                  ) : (
                    <><AlertCircle size={12} className="text-red-500" /><span className="text-xs text-red-500 font-500">Les mots de passe ne correspondent pas</span></>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={savePassword}
              disabled={savingPw || !pwForm.newPassword || !pwForm.confirmPassword}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150 shadow-sm"
            >
              {savingPw ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingPw ? 'Enregistrement…' : 'Mettre à jour le mot de passe'}
            </button>
          </div>
        </SectionCard>

        {/* ── Session Management ── */}
        <SectionCard title="Gestion des Sessions" icon={Monitor}>
          <div className="space-y-4">
            {/* Current session info */}
            <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="w-9 h-9 rounded-lg bg-emerald-100 flex items-center justify-center shrink-0">
                <CheckCircle2 size={18} className="text-emerald-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-700 text-emerald-800">Session active</p>
                <p className="text-xs text-emerald-600 mt-0.5">Vous êtes actuellement connecté</p>
              </div>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            </div>

            {/* Audit log / session history */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-700 text-navy-500 uppercase tracking-wide">Activité récente</p>
                <button
                  onClick={fetchSessions}
                  className="flex items-center gap-1.5 text-xs text-primary-600 hover:text-primary-700 font-600 transition-colors"
                >
                  <RefreshCw size={12} />
                  Actualiser
                </button>
              </div>

              {loadingSessions ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 size={20} className="animate-spin text-navy-400" />
                </div>
              ) : sessions.length === 0 ? (
                <div className="text-center py-8 text-navy-400">
                  <Clock size={28} className="mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Aucune activité récente enregistrée</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {sessions.map((s) => {
                    const DeviceIcon = getDeviceIcon(s.user_agent);
                    return (
                      <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl border border-navy-100 bg-white hover:bg-navy-50/50 transition-colors">
                        <div className="w-8 h-8 rounded-lg bg-navy-100 flex items-center justify-center shrink-0">
                          <DeviceIcon size={15} className="text-navy-500" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-700 text-navy-700">{getActionLabel(s.action)}</p>
                          {s.entity_type && (
                            <p className="text-xs text-navy-400 truncate">{s.entity_type}</p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs text-navy-500 font-500">{timeAgo(s.created_at)}</p>
                          {s.ip_address && (
                            <p className="text-xs text-navy-400 mt-0.5">{s.ip_address}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sign out all sessions */}
            <div className="pt-2 border-t border-navy-100">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-700 text-navy-800">Déconnecter toutes les sessions</p>
                  <p className="text-xs text-navy-500 mt-0.5">Vous serez déconnecté de tous les appareils, y compris celui-ci.</p>
                </div>
                <button
                  onClick={handleSignOutAll}
                  disabled={signingOutAll}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-red-200 bg-red-50 text-red-600 text-xs font-700 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-150 shrink-0"
                >
                  {signingOutAll ? <Loader2 size={13} className="animate-spin" /> : <LogOut size={13} />}
                  {signingOutAll ? 'Déconnexion…' : 'Tout déconnecter'}
                </button>
              </div>
            </div>
          </div>
        </SectionCard>

      </main>
    </div>
  );
}
