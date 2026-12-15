'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { UserPlus, Users, Mail, Crown, Search, RefreshCw, ToggleLeft, ToggleRight, Eye, EyeOff, Copy, CheckCircle2, Ban, Globe, X, Send, Building, Layers } from 'lucide-react';
import { useRouter } from '@/lib/next-compat/navigation';

// ─── Types ────────────────────────────────────────────────────────────────────

type OrgType = 'federation' | 'ligue' | 'club';
type StaffRole = 'federation' | 'ligue' | 'club' | 'coach' | 'arbitre' | 'maitre' | 'athlete';

interface GeneratedAccount {
  id: string;
  email: string;
  fullName: string;
  tkdCode: string | null;
  role: StaffRole;
  orgType: OrgType | null;
  orgName: string | null;
  isActive: boolean;
  isSuperAdmin: boolean;
  createdAt: string;
  phone: string | null;
}

interface AccountFormData {
  email: string;
  fullName: string;
  tkdCode: string;
  role: StaffRole;
  orgType: OrgType;
  orgName: string;
  phone: string;
  password: string;
  sendEmail: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROLES: { value: StaffRole; label: string; color: string; orgTypes: OrgType[] }[] = [
  { value: 'federation', label: 'Fédération',  color: 'bg-primary-100 text-primary-700 border-primary-200',  orgTypes: ['federation'] },
  { value: 'ligue',      label: 'Ligue',        color: 'bg-blue-100 text-blue-700 border-blue-200',           orgTypes: ['ligue'] },
  { value: 'club',       label: 'Club',         color: 'bg-secondary-100 text-secondary-700 border-secondary-200', orgTypes: ['club'] },
  { value: 'coach',      label: 'Coach',        color: 'bg-purple-100 text-purple-700 border-purple-200',     orgTypes: ['federation', 'ligue', 'club'] },
  { value: 'arbitre',    label: 'Arbitre',      color: 'bg-amber-100 text-amber-700 border-amber-200',        orgTypes: ['federation', 'ligue'] },
  { value: 'maitre',     label: 'Maître',       color: 'bg-red-100 text-red-700 border-red-200',              orgTypes: ['federation', 'ligue', 'club'] },
  { value: 'athlete',    label: 'Athlète',      color: 'bg-navy-100 text-navy-700 border-navy-200',           orgTypes: ['federation', 'ligue', 'club'] },
];

const ORG_TYPES: { value: OrgType; label: string; icon: React.ReactNode }[] = [
  { value: 'federation', label: 'Fédération', icon: <Globe size={14} /> },
  { value: 'ligue',      label: 'Ligue',       icon: <Layers size={14} /> },
  { value: 'club',       label: 'Club',        icon: <Building size={14} /> },
];

function getRoleConfig(role: StaffRole) {
  return ROLES.find((r) => r.value === role) || ROLES[0];
}

function generatePassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#';
  let pwd = '';
  for (let i = 0; i < length; i++) {
    pwd += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pwd;
}

function generateTkdCode(role: StaffRole): string {
  const prefix: Record<StaffRole, string> = {
    federation: 'FED', ligue: 'LIG', club: 'CLB',
    coach: 'COA', arbitre: 'ARB', maitre: 'MAI', athlete: 'ATH',
  };
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix[role]}-${num}`;
}

function formatDate(d: string) {
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

const emptyForm = (): AccountFormData => ({
  email: '',
  fullName: '',
  tkdCode: '',
  role: 'federation',
  orgType: 'federation',
  orgName: '',
  phone: '',
  password: generatePassword(),
  sendEmail: true,
});

// ─── Account Form Modal ───────────────────────────────────────────────────────

interface AccountFormModalProps {
  onClose: () => void;
  onCreated: () => void;
  superAdminId: string;
}

function AccountFormModal({ onClose, onCreated, superAdminId }: AccountFormModalProps) {
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();
  const [form, setForm] = useState<AccountFormData>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);

  const set = (k: keyof AccountFormData, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const copyPassword = () => {
    navigator.clipboard.writeText(form.password).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleCreate = async () => {
    if (!form.email.trim() || !form.fullName.trim()) {
      toastError('Email et nom complet sont requis');
      return;
    }
    if (!form.password.trim() || form.password.length < 8) {
      toastError('Le mot de passe doit contenir au moins 8 caractères');
      return;
    }
    setSaving(true);
    try {
      const tkdCode = form.tkdCode.trim() || generateTkdCode(form.role);

      // Create auth user via admin API (using service role would be ideal, but we use signUp here)
      // Insert profile directly (super admin creates the record)
      const profilePayload = {
        email: form.email.trim().toLowerCase(),
        full_name: form.fullName.trim(),
        tkd_code: tkdCode,
        role: form.role,
        phone: form.phone.trim() || null,
        is_active: true,
        is_super_admin: false,
        updated_at: new Date().toISOString(),
      };

      // Upsert profile (will create if not exists)
      const { data: profileData, error: profileErr } = await supabase
        .from('user_profiles')
        .upsert(profilePayload, { onConflict: 'email' })
        .select('id')
        .single();

      if (profileErr) throw profileErr;

      // Log the generation
      await supabase.from('account_generation_logs').insert({
        generated_by: superAdminId,
        target_email: form.email.trim().toLowerCase(),
        target_name: form.fullName.trim(),
        target_role: form.role,
        tkd_code: tkdCode,
        org_type: form.orgType,
        org_name: form.orgName.trim() || null,
        temp_password: form.password,
        email_sent: false,
        profile_id: profileData?.id || null,
      });

      // Log audit event
      await supabase.from('audit_timeline_events').insert({
        event_type: 'account_change',
        actor_id: superAdminId,
        actor_name: 'Super Administrateur',
        actor_code: 'TKD-0001',
        actor_role: 'federation',
        target_name: form.fullName.trim(),
        target_type: 'user',
        description: `Création du compte ${form.fullName.trim()} (${form.email}) — Rôle: ${getRoleConfig(form.role).label}`,
        severity: 'info',
        metadata: { role: form.role, org_type: form.orgType, org_name: form.orgName },
      });

      // Send credentials email if requested
      if (form.sendEmail) {
        try {
          await supabase.functions.invoke('send-email-alert', {
            body: {
              alertType: 'account_credentials',
              subject: '[TKD365 pro] Vos identifiants de connexion',
              title: 'Bienvenue sur TKD365 pro',
              body: `Bonjour ${form.fullName.trim()},\n\nVotre compte a été créé sur la plateforme TKD. Voici vos identifiants de connexion.`,
              details: {
                'Email': form.email.trim().toLowerCase(),
                'Code TKD': tkdCode,
                'Mot de passe temporaire': form.password,
                'Rôle': getRoleConfig(form.role).label,
                'Organisation': form.orgName.trim() || '—',
              },
              recipientEmail: form.email.trim().toLowerCase(),
              recipientName: form.fullName.trim(),
            },
          });

          // Mark email as sent
          await supabase
            .from('account_generation_logs')
            .update({ email_sent: true, email_sent_at: new Date().toISOString() })
            .eq('target_email', form.email.trim().toLowerCase())
            .order('created_at', { ascending: false })
            .limit(1);
        } catch {
          // Email failure is non-blocking
        }
      }

      success(`Compte créé${form.sendEmail ? ' — identifiants envoyés par email' : ''}`);
      onCreated();
      onClose();
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la création');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-900/60 backdrop-blur-sm p-4">
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-navy-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary-600 flex items-center justify-center">
              <UserPlus size={16} className="text-white" />
            </div>
            <h2 className="text-lg font-700 text-navy-900">Créer un compte staff</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Full name */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
            <input
              type="text"
              placeholder="Prénom Nom"
              value={form.fullName}
              onChange={(e) => set('fullName', e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Email *</label>
            <input
              type="email"
              placeholder="email@organisation.ci"
              value={form.email}
              onChange={(e) => set('email', e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>

          {/* Role + Org type */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Rôle *</label>
              <select
                value={form.role}
                onChange={(e) => set('role', e.target.value as StaffRole)}
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Type d'organisation</label>
              <select
                value={form.orgType}
                onChange={(e) => set('orgType', e.target.value as OrgType)}
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
              >
                {ORG_TYPES.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Org name */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom de l'organisation</label>
            <input
              type="text"
              placeholder="Ex: Ligue, Club..."
              value={form.orgName}
              onChange={(e) => set('orgName', e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>

          {/* TKD Code + Phone */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Code TKD</label>
              <input
                type="text"
                placeholder="Auto-généré si vide"
                value={form.tkdCode}
                onChange={(e) => set('tkdCode', e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
              <input
                type="tel"
                placeholder="+225 XX XX XX XX XX"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Mot de passe temporaire *</label>
            <div className="flex items-center gap-2">
              <div className="flex-1 relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => set('password', e.target.value)}
                  className="w-full px-3 py-2.5 pr-10 rounded-xl border border-navy-200 text-sm text-navy-700 font-mono focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600"
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <button
                type="button"
                onClick={copyPassword}
                className={`p-2.5 rounded-xl border transition-colors ${copied ? 'bg-green-50 border-green-200 text-green-600' : 'border-navy-200 text-navy-500 hover:bg-navy-50'}`}
                title="Copier"
              >
                {copied ? <CheckCircle2 size={14} /> : <Copy size={14} />}
              </button>
              <button
                type="button"
                onClick={() => set('password', generatePassword())}
                className="p-2.5 rounded-xl border border-navy-200 text-navy-500 hover:bg-navy-50 transition-colors"
                title="Régénérer"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </div>

          {/* Send email toggle */}
          <div className="flex items-center justify-between p-3 bg-navy-50 rounded-xl border border-navy-100">
            <div className="flex items-center gap-2">
              <Mail size={15} className="text-navy-500" />
              <div>
                <p className="text-sm font-600 text-navy-700">Envoyer les identifiants par email</p>
                <p className="text-xs text-navy-400">Email automatique avec les accès de connexion</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => set('sendEmail', !form.sendEmail)}
              className={`transition-colors ${form.sendEmail ? 'text-primary-600' : 'text-navy-300'}`}
            >
              {form.sendEmail ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
            </button>
          </div>

          {/* Role badge preview */}
          <div className="flex items-center gap-2 p-3 bg-navy-50 rounded-xl border border-navy-100">
            <span className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-600 ${getRoleConfig(form.role).color}`}>
              {getRoleConfig(form.role).label}
            </span>
            <span className="text-xs text-navy-500">{form.orgType && ORG_TYPES.find(o => o.value === form.orgType)?.label}</span>
            {form.orgName && <span className="text-xs text-navy-500">— {form.orgName}</span>}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-6 border-t border-navy-100">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-navy-200 text-navy-600 hover:bg-navy-50 text-sm font-500 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleCreate}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 transition-colors disabled:opacity-60"
          >
            {saving ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <UserPlus size={14} />
            )}
            {saving ? 'Création...' : 'Créer le compte'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Account Card ─────────────────────────────────────────────────────────────

interface AccountCardProps {
  account: GeneratedAccount;
  onToggleActive: (id: string, current: boolean) => void;
  toggling: string | null;
}

function AccountCard({ account, onToggleActive, toggling }: AccountCardProps) {
  const cfg = getRoleConfig(account.role);
  const isToggling = toggling === account.id;

  return (
    <div className={`bg-white border rounded-xl p-4 transition-all hover:shadow-md ${!account.isActive ? 'opacity-60 border-navy-100' : 'border-navy-100'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {/* Avatar */}
          <div className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-sm font-700 border ${cfg.color}`}>
            {account.fullName.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-0.5">
              <p className="text-sm font-700 text-navy-900 truncate">{account.fullName}</p>
              {account.isSuperAdmin && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 text-xs font-700">
                  <Crown size={10} />
                  Super Admin
                </span>
              )}
            </div>
            <p className="text-xs text-navy-500 truncate">{account.email}</p>
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              <span className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-xs font-600 ${cfg.color}`}>
                {cfg.label}
              </span>
              {account.tkdCode && (
                <span className="text-xs text-navy-400 font-mono">{account.tkdCode}</span>
              )}
              {account.orgName && (
                <span className="text-xs text-navy-400">{account.orgName}</span>
              )}
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="flex-shrink-0 flex flex-col items-end gap-2">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-600 ${account.isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
            {account.isActive ? <CheckCircle2 size={10} /> : <Ban size={10} />}
            {account.isActive ? 'Actif' : 'Désactivé'}
          </span>
          {!account.isSuperAdmin && (
            <button
              onClick={() => onToggleActive(account.id, account.isActive)}
              disabled={isToggling}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-500 transition-colors ${
                account.isActive
                  ? 'border-red-200 text-red-600 hover:bg-red-50' :'border-green-200 text-green-600 hover:bg-green-50'
              } disabled:opacity-50`}
            >
              {isToggling ? (
                <RefreshCw size={11} className="animate-spin" />
              ) : account.isActive ? (
                <><Ban size={11} /> Désactiver</>
              ) : (
                <><CheckCircle2 size={11} /> Activer</>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-navy-50 flex items-center justify-between">
        <span className="text-xs text-navy-400">Créé le {formatDate(account.createdAt)}</span>
        {account.phone && (
          <span className="text-xs text-navy-400">{account.phone}</span>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminAccountGenPage() {
  const { isSuperAdmin, profile, loading: authLoading } = useAuth();
  const router = useRouter();
  const supabase = createClient();
  const { success, error: toastError, toasts, removeToast } = useToast();

  const [accounts, setAccounts] = useState<GeneratedAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState<string>('');
  const [filterOrg, setFilterOrg] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [toggling, setToggling] = useState<string | null>(null);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isSuperAdmin) {
      router.replace('/home-dashboard');
    }
  }, [authLoading, isSuperAdmin, router]);

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, tkd_code, role, is_active, is_super_admin, created_at, phone')
        .order('created_at', { ascending: false });

      if (error) throw error;

      const mapped: GeneratedAccount[] = (data || []).map((d: any) => ({
        id: d.id,
        email: d.email,
        fullName: d.full_name,
        tkdCode: d.tkd_code,
        role: d.role,
        orgType: null,
        orgName: null,
        isActive: d.is_active,
        isSuperAdmin: d.is_super_admin,
        createdAt: d.created_at,
        phone: d.phone,
      }));
      setAccounts(mapped);
    } catch (err: any) {
      toastError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (isSuperAdmin) fetchAccounts();
  }, [isSuperAdmin, fetchAccounts]);

  const handleToggleActive = async (id: string, current: boolean) => {
    setToggling(id);
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ is_active: !current, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;

      // Log audit event
      const acct = accounts.find((a) => a.id === id);
      if (acct && profile) {
        await supabase.from('audit_timeline_events').insert({
          event_type: 'account_change',
          actor_id: profile.id,
          actor_name: profile.fullName,
          actor_code: profile.tkdCode,
          actor_role: profile.role,
          target_name: acct.fullName,
          target_type: 'user',
          description: `${current ? 'Désactivation' : 'Activation'} du compte ${acct.fullName} (${acct.email})`,
          severity: current ? 'warning' : 'info',
        });
      }

      setAccounts((prev) => prev.map((a) => a.id === id ? { ...a, isActive: !current } : a));
      success(`Compte ${!current ? 'activé' : 'désactivé'} avec succès`);
    } catch (err: any) {
      toastError(err.message || 'Erreur');
    } finally {
      setToggling(null);
    }
  };

  // Filtered accounts
  const filtered = accounts.filter((a) => {
    const matchSearch = !search || a.fullName.toLowerCase().includes(search.toLowerCase()) || a.email.toLowerCase().includes(search.toLowerCase()) || (a.tkdCode || '').toLowerCase().includes(search.toLowerCase());
    const matchRole = !filterRole || a.role === filterRole;
    const matchStatus = !filterStatus || (filterStatus === 'active' ? a.isActive : !a.isActive);
    return matchSearch && matchRole && matchStatus;
  });

  // Stats
  const total = accounts.length;
  const active = accounts.filter((a) => a.isActive).length;
  const inactive = accounts.filter((a) => !a.isActive).length;
  const byRole = ROLES.map((r) => ({ ...r, count: accounts.filter((a) => a.role === r.value).length }));

  if (authLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isSuperAdmin) return null;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {showModal && profile && (
        <AccountFormModal
          onClose={() => setShowModal(false)}
          onCreated={fetchAccounts}
          superAdminId={profile.id}
        />
      )}

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-xl bg-primary-600 flex items-center justify-center">
                <Users size={16} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Gestion des Comptes</h1>
              <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 text-xs font-700 flex items-center gap-1">
                <Crown size={11} />
                Super Admin
              </span>
            </div>
            <p className="text-sm text-navy-500">Créer des comptes fédération, ligue et club avec attribution de rôle et envoi automatique des identifiants</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchAccounts}
              className="flex items-center gap-2 px-3 py-2 rounded-xl border border-navy-200 bg-white text-navy-600 hover:bg-navy-50 text-sm font-500 transition-colors"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
            <button
              onClick={() => setShowModal(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 transition-colors shadow-sm"
            >
              <UserPlus size={14} />
              Nouveau compte
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <div className="bg-white border border-navy-100 rounded-xl p-4">
            <p className="text-xs text-navy-500 font-500 mb-1">Total comptes</p>
            <p className="text-2xl font-800 text-navy-800">{total}</p>
          </div>
          <div className="bg-green-50 border border-green-100 rounded-xl p-4">
            <p className="text-xs text-green-600 font-500 mb-1">Actifs</p>
            <p className="text-2xl font-800 text-green-700">{active}</p>
          </div>
          <div className="bg-red-50 border border-red-100 rounded-xl p-4">
            <p className="text-xs text-red-500 font-500 mb-1">Désactivés</p>
            <p className="text-2xl font-800 text-red-600">{inactive}</p>
          </div>
          <div className="bg-primary-50 border border-primary-100 rounded-xl p-4">
            <p className="text-xs text-primary-600 font-500 mb-1">Rôles distincts</p>
            <p className="text-2xl font-800 text-primary-700">{byRole.filter((r) => r.count > 0).length}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Sidebar: role breakdown */}
          <div className="lg:col-span-1">
            <div className="bg-white border border-navy-100 rounded-2xl p-4 shadow-sm">
              <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Par rôle</p>
              <div className="space-y-2">
                {byRole.map((r) => (
                  <button
                    key={r.value}
                    onClick={() => setFilterRole(filterRole === r.value ? '' : r.value)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-500 transition-colors ${filterRole === r.value ? r.color : 'border-navy-100 text-navy-600 hover:bg-navy-50'}`}
                  >
                    <span>{r.label}</span>
                    <span className="font-700">{r.count}</span>
                  </button>
                ))}
              </div>

              <div className="mt-4 pt-4 border-t border-navy-100">
                <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Statut</p>
                {[
                  { value: 'active', label: 'Actifs', color: 'text-green-700 bg-green-50 border-green-200' },
                  { value: 'inactive', label: 'Désactivés', color: 'text-red-600 bg-red-50 border-red-200' },
                ].map((s) => (
                  <button
                    key={s.value}
                    onClick={() => setFilterStatus(filterStatus === s.value ? '' : s.value)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-500 transition-colors mb-1.5 ${filterStatus === s.value ? s.color : 'border-navy-100 text-navy-600 hover:bg-navy-50'}`}
                  >
                    <span>{s.label}</span>
                    <span className="font-700">{s.value === 'active' ? active : inactive}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Main: accounts list */}
          <div className="lg:col-span-3">
            {/* Search */}
            <div className="bg-white border border-navy-100 rounded-2xl p-4 mb-4 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="flex-1 relative">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher par nom, email ou code TKD..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                {(search || filterRole || filterStatus) && (
                  <button
                    onClick={() => { setSearch(''); setFilterRole(''); setFilterStatus(''); }}
                    className="flex items-center gap-1 px-3 py-2.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-sm font-500 transition-colors"
                  >
                    <X size={14} />
                    Effacer
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="bg-white border border-navy-100 rounded-2xl p-12 text-center">
                <Users size={40} className="mx-auto text-navy-300 mb-3" />
                <p className="text-navy-500 font-500">Aucun compte trouvé</p>
                <p className="text-navy-400 text-sm mt-1">Modifiez vos filtres ou créez un nouveau compte.</p>
                <button
                  onClick={() => setShowModal(true)}
                  className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 mx-auto transition-colors hover:bg-primary-700"
                >
                  <UserPlus size={14} />
                  Créer un compte
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filtered.map((account) => (
                  <AccountCard
                    key={account.id}
                    account={account}
                    onToggleActive={handleToggleActive}
                    toggling={toggling}
                  />
                ))}
              </div>
            )}

            {filtered.length > 0 && (
              <p className="text-xs text-navy-400 mt-4 text-center">
                {filtered.length} compte{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
