'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Palette, Bell, ShieldCheck, Settings2, Save, RefreshCw, Plus, Trash2, Edit3, Check, Globe, Mail, Smartphone, Lock, ChevronDown, ChevronUp, AlertCircle, Info, Upload,  } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'branding' | 'notifications' | 'roles' | 'preferences';

interface BrandingConfig {
  federationName: string;
  shortName: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  logoUrl: string;
  faviconUrl: string;
  websiteUrl: string;
  contactEmail: string;
  footerText: string;
}

interface NotificationTemplate {
  id: string;
  key: string;
  label: string;
  channel: 'email' | 'sms' | 'push' | 'in_app';
  subject: string;
  body: string;
  enabled: boolean;
  variables: string[];
}

interface RoleDefinition {
  id: string;
  key: string;
  label: string;
  description: string;
  color: string;
  permissions: string[];
  isSystem: boolean;
}

interface SystemPreference {
  key: string;
  label: string;
  description: string;
  type: 'toggle' | 'select' | 'text' | 'number';
  value: string | boolean | number;
  options?: string[];
  category: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const DEFAULT_BRANDING: BrandingConfig = {
  federationName: COUNTRY_PROFILE.federation.name,
  shortName: COUNTRY_PROFILE.federation.acronym,
  tagline: 'Excellence, Discipline, Respect',
  primaryColor: '#1e3a5f',
  secondaryColor: '#0f2340',
  accentColor: '#f97316',
  logoUrl: '/assets/images/app_logo.png',
  faviconUrl: '/favicon.ico',
  websiteUrl: COUNTRY_PROFILE.federation.website,
  contactEmail: COUNTRY_PROFILE.federation.email,
  footerText: `${COUNTRY_PROFILE.federation.name} — Tous droits réservés`,
};

const NOTIFICATION_TEMPLATES: NotificationTemplate[] = [
  {
    id: 'nt-1',
    key: 'athlete_registration_approved',
    label: 'Inscription Athlète Approuvée',
    channel: 'email',
    subject: 'Votre inscription a été approuvée — {{federation_name}}',
    body: 'Bonjour {{athlete_name}},\n\nNous avons le plaisir de vous informer que votre inscription a été approuvée.\n\nCordialement,\n{{federation_name}}',
    enabled: true,
    variables: ['athlete_name', 'federation_name', 'club_name', 'date'],
  },
  {
    id: 'nt-2',
    key: 'competition_registration_open',
    label: 'Ouverture Inscriptions Compétition',
    channel: 'email',
    subject: 'Inscriptions ouvertes — {{competition_name}}',
    body: 'Bonjour {{recipient_name}},\n\nLes inscriptions pour {{competition_name}} sont maintenant ouvertes jusqu\'au {{deadline}}.\n\nCordialement,\n{{federation_name}}',
    enabled: true,
    variables: ['recipient_name', 'competition_name', 'deadline', 'federation_name'],
  },
  {
    id: 'nt-3',
    key: 'grade_promotion_certificate',
    label: 'Certificat de Promotion de Grade',
    channel: 'email',
    subject: 'Félicitations pour votre promotion — {{new_belt}}',
    body: 'Bonjour {{athlete_name}},\n\nFélicitations ! Vous avez été promu(e) au grade {{new_belt}} le {{date}}.\n\nCordialement,\n{{federation_name}}',
    enabled: true,
    variables: ['athlete_name', 'new_belt', 'old_belt', 'date', 'dojang', 'federation_name'],
  },
  {
    id: 'nt-4',
    key: 'staff_account_created',
    label: 'Création Compte Staff',
    channel: 'email',
    subject: 'Votre compte staff a été créé — {{federation_name}}',
    body: 'Bonjour {{staff_name}},\n\nVotre compte staff a été créé avec le rôle {{role}}.\n\nIdentifiants :\nEmail : {{email}}\nMot de passe temporaire : {{temp_password}}\n\nCordialement,\n{{federation_name}}',
    enabled: true,
    variables: ['staff_name', 'role', 'email', 'temp_password', 'federation_name'],
  },
  {
    id: 'nt-5',
    key: 'competition_result_published',
    label: 'Résultats Compétition Publiés',
    channel: 'push',
    subject: 'Résultats disponibles — {{competition_name}}',
    body: 'Les résultats officiels de {{competition_name}} sont maintenant disponibles.',
    enabled: false,
    variables: ['competition_name', 'date'],
  },
  {
    id: 'nt-6',
    key: 'document_expiry_reminder',
    label: 'Rappel Expiration Document',
    channel: 'in_app',
    subject: 'Document expirant bientôt — {{document_type}}',
    body: 'Votre {{document_type}} expire dans {{days_remaining}} jours. Veuillez le renouveler.',
    enabled: true,
    variables: ['document_type', 'days_remaining', 'expiry_date'],
  },
];

const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'role-1',
    key: 'federation',
    label: 'Administrateur Fédération',
    description: 'Accès complet à toutes les fonctionnalités de gestion fédérale',
    color: '#1e3a5f',
    permissions: ['manage_athletes', 'manage_competitions', 'manage_staff', 'manage_clubs', 'view_reports', 'export_data', 'manage_finances', 'system_config'],
    isSystem: true,
  },
  {
    id: 'role-2',
    key: 'ligue',
    label: 'Responsable Ligue',
    description: 'Gestion des compétitions et athlètes au niveau régional',
    color: '#0369a1',
    permissions: ['manage_athletes', 'manage_competitions', 'manage_clubs', 'view_reports'],
    isSystem: true,
  },
  {
    id: 'role-3',
    key: 'maitre',
    label: 'Maître / Entraîneur National',
    description: 'Supervision technique des athlètes et des grades',
    color: '#7c3aed',
    permissions: ['manage_athletes', 'manage_grades', 'view_competitions', 'view_reports'],
    isSystem: true,
  },
  {
    id: 'role-4',
    key: 'coach',
    label: 'Coach',
    description: 'Gestion de l\'équipe et suivi des athlètes du club',
    color: '#059669',
    permissions: ['view_athletes', 'manage_team', 'view_competitions', 'register_athletes'],
    isSystem: true,
  },
  {
    id: 'role-5',
    key: 'referee',
    label: 'Arbitre',
    description: 'Accès aux outils de scoring et gestion des matchs',
    color: '#d97706',
    permissions: ['score_matches', 'view_competitions', 'view_athletes'],
    isSystem: true,
  },
  {
    id: 'role-6',
    key: 'club',
    label: 'Gestionnaire Club',
    description: 'Administration du club et inscription des membres',
    color: '#dc2626',
    permissions: ['manage_club_members', 'register_athletes', 'view_competitions', 'manage_club_finances'],
    isSystem: false,
  },
];

const ALL_PERMISSIONS = [
  'manage_athletes', 'view_athletes', 'manage_competitions', 'view_competitions',
  'manage_staff', 'manage_clubs', 'manage_club_members', 'view_reports',
  'export_data', 'manage_finances', 'manage_club_finances', 'system_config',
  'manage_grades', 'score_matches', 'register_athletes', 'manage_team',
];

const SYSTEM_PREFERENCES: SystemPreference[] = [
  { key: 'registration_open', label: 'Inscriptions Ouvertes', description: 'Autoriser les nouvelles inscriptions d\'athlètes', type: 'toggle', value: true, category: 'Inscriptions' },
  { key: 'auto_approve_athletes', label: 'Approbation Automatique Athlètes', description: 'Approuver automatiquement les nouvelles inscriptions', type: 'toggle', value: false, category: 'Inscriptions' },
  { key: 'require_medical_cert', label: 'Certificat Médical Obligatoire', description: 'Exiger un certificat médical pour les compétitions', type: 'toggle', value: true, category: 'Inscriptions' },
  { key: 'require_federal_insurance', label: 'Assurance Fédérale Obligatoire', description: 'Exiger une assurance fédérale valide', type: 'toggle', value: true, category: 'Inscriptions' },
  { key: 'competition_auto_publish', label: 'Publication Automatique Résultats', description: 'Publier automatiquement les résultats après validation', type: 'toggle', value: false, category: 'Compétitions' },
  { key: 'bracket_approval_required', label: 'Approbation Tableaux Requise', description: 'Nécessiter une approbation avant publication des tableaux', type: 'toggle', value: true, category: 'Compétitions' },
  { key: 'max_athletes_per_club', label: 'Max Athlètes par Club', description: 'Nombre maximum d\'athlètes par club par compétition', type: 'number', value: 50, category: 'Compétitions' },
  { key: 'session_timeout', label: 'Délai d\'Expiration Session (min)', description: 'Durée avant déconnexion automatique', type: 'number', value: 60, category: 'Sécurité' },
  { key: 'two_factor_auth', label: 'Authentification à Deux Facteurs', description: 'Exiger la 2FA pour les comptes staff', type: 'toggle', value: false, category: 'Sécurité' },
  { key: 'audit_log_retention', label: 'Rétention Journal d\'Audit', description: 'Durée de conservation des journaux d\'audit', type: 'select', value: '12_months', options: ['3_months', '6_months', '12_months', '24_months', 'indefinite'], category: 'Sécurité' },
  { key: 'default_language', label: 'Langue par Défaut', description: 'Langue d\'interface par défaut', type: 'select', value: 'fr', options: ['fr', 'en', 'ar', 'es'], category: 'Général' },
  { key: 'timezone', label: 'Fuseau Horaire', description: 'Fuseau horaire de la fédération', type: 'select', value: 'Europe/Paris', options: ['Europe/Paris', 'UTC', 'America/New_York', 'Asia/Seoul'], category: 'Général' },
  { key: 'date_format', label: 'Format de Date', description: 'Format d\'affichage des dates', type: 'select', value: 'DD/MM/YYYY', options: ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'], category: 'Général' },
  { key: 'notifications_enabled', label: 'Notifications Activées', description: 'Activer le système de notifications global', type: 'toggle', value: true, category: 'Notifications' },
  { key: 'email_notifications', label: 'Notifications Email', description: 'Envoyer des notifications par email', type: 'toggle', value: true, category: 'Notifications' },
  { key: 'sms_notifications', label: 'Notifications SMS', description: 'Envoyer des notifications par SMS', type: 'toggle', value: false, category: 'Notifications' },
];

const CHANNEL_ICONS: Record<string, React.ReactNode> = {
  email: <Mail className="w-3.5 h-3.5" />,
  sms: <Smartphone className="w-3.5 h-3.5" />,
  push: <Bell className="w-3.5 h-3.5" />,
  in_app: <Globe className="w-3.5 h-3.5" />,
};

const CHANNEL_COLORS: Record<string, string> = {
  email: 'bg-blue-100 text-blue-700',
  sms: 'bg-green-100 text-green-700',
  push: 'bg-purple-100 text-purple-700',
  in_app: 'bg-orange-100 text-orange-700',
};

const PREF_CATEGORY_ICONS: Record<string, React.ReactNode> = {
  Inscriptions: <Edit3 className="w-4 h-4" />,
  Compétitions: <ShieldCheck className="w-4 h-4" />,
  Sécurité: <Lock className="w-4 h-4" />,
  Général: <Settings2 className="w-4 h-4" />,
  Notifications: <Bell className="w-4 h-4" />,
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-6">
      <h2 className="text-lg font-semibold text-navy-900">{title}</h2>
      <p className="text-sm text-navy-500 mt-0.5">{description}</p>
    </div>
  );
}

function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <label className="block text-sm font-medium text-navy-700 mb-1">
      {label} {required && <span className="text-red-500">*</span>}
    </label>
  );
}

// ─── Tab: Branding ────────────────────────────────────────────────────────────

function BrandingTab({ config, onChange, onSave, saving }: {
  config: BrandingConfig;
  onChange: (key: keyof BrandingConfig, value: string) => void;
  onSave: () => void;
  saving: boolean;
}) {
  return (
    <div className="space-y-8">
      <SectionHeader
        title="Identité Fédérale"
        description="Configurez le nom, les couleurs et les informations de contact de la fédération"
      />

      {/* Identity */}
      <div className="bg-white rounded-xl border border-navy-100 p-6 space-y-5">
        <h3 className="text-sm font-semibold text-navy-800 uppercase tracking-wide">Informations Générales</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <FieldLabel label="Nom Complet de la Fédération" required />
            <input
              type="text"
              value={config.federationName}
              onChange={e => onChange('federationName', e.target.value)}
              className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div>
            <FieldLabel label="Sigle / Abréviation" required />
            <input
              type="text"
              value={config.shortName}
              onChange={e => onChange('shortName', e.target.value)}
              className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div>
            <FieldLabel label="Slogan / Tagline" />
            <input
              type="text"
              value={config.tagline}
              onChange={e => onChange('tagline', e.target.value)}
              className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div>
            <FieldLabel label="Email de Contact" required />
            <input
              type="email"
              value={config.contactEmail}
              onChange={e => onChange('contactEmail', e.target.value)}
              className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div className="md:col-span-2">
            <FieldLabel label="URL du Site Web" />
            <input
              type="url"
              value={config.websiteUrl}
              onChange={e => onChange('websiteUrl', e.target.value)}
              className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div className="md:col-span-2">
            <FieldLabel label="Texte de Pied de Page" />
            <textarea
              value={config.footerText}
              onChange={e => onChange('footerText', e.target.value)}
              rows={2}
              className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          </div>
        </div>
      </div>

      {/* Colors */}
      <div className="bg-white rounded-xl border border-navy-100 p-6 space-y-5">
        <h3 className="text-sm font-semibold text-navy-800 uppercase tracking-wide">Palette de Couleurs</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          {[
            { key: 'primaryColor' as keyof BrandingConfig, label: 'Couleur Principale' },
            { key: 'secondaryColor' as keyof BrandingConfig, label: 'Couleur Secondaire' },
            { key: 'accentColor' as keyof BrandingConfig, label: 'Couleur d\'Accent' },
          ].map(({ key, label }) => (
            <div key={key}>
              <FieldLabel label={label} />
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-lg border border-navy-200 flex-shrink-0 cursor-pointer shadow-sm"
                  style={{ backgroundColor: config[key] as string }}
                />
                <input
                  type="color"
                  value={config[key] as string}
                  onChange={e => onChange(key, e.target.value)}
                  className="sr-only"
                  id={`color-${key}`}
                />
                <input
                  type="text"
                  value={config[key] as string}
                  onChange={e => onChange(key, e.target.value)}
                  className="flex-1 px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 font-mono focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="#000000"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Preview */}
        <div className="mt-4 rounded-xl overflow-hidden border border-navy-100">
          <div className="px-5 py-3 flex items-center gap-3" style={{ backgroundColor: config.primaryColor }}>
            <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white" style={{ backgroundColor: config.accentColor }}>
              {config.shortName.slice(0, 2)}
            </div>
            <span className="text-white font-semibold text-sm">{config.federationName}</span>
          </div>
          <div className="px-5 py-4 bg-white">
            <p className="text-sm text-navy-600 italic">{config.tagline}</p>
            <div className="mt-3 flex gap-2">
              <button className="px-4 py-1.5 rounded-lg text-xs font-medium text-white" style={{ backgroundColor: config.primaryColor }}>
                Action Principale
              </button>
              <button className="px-4 py-1.5 rounded-lg text-xs font-medium text-white" style={{ backgroundColor: config.accentColor }}>
                Action Accent
              </button>
            </div>
          </div>
          <div className="px-5 py-2 text-xs text-navy-400" style={{ backgroundColor: config.secondaryColor + '18' }}>
            {config.footerText}
          </div>
        </div>
      </div>

      {/* Assets */}
      <div className="bg-white rounded-xl border border-navy-100 p-6 space-y-5">
        <h3 className="text-sm font-semibold text-navy-800 uppercase tracking-wide">Ressources Visuelles</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            { key: 'logoUrl' as keyof BrandingConfig, label: 'URL du Logo' },
            { key: 'faviconUrl' as keyof BrandingConfig, label: 'URL du Favicon' },
          ].map(({ key, label }) => (
            <div key={key}>
              <FieldLabel label={label} />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={config[key] as string}
                  onChange={e => onChange(key, e.target.value)}
                  className="flex-1 px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                <button className="px-3 py-2 border border-navy-200 rounded-lg text-navy-500 hover:bg-navy-50 transition-colors">
                  <Upload className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          onClick={onSave}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Enregistrer le Branding
        </button>
      </div>
    </div>
  );
}

// ─── Tab: Notification Templates ─────────────────────────────────────────────

function NotificationsTab({ templates, onToggle, onSave, saving }: {
  templates: NotificationTemplate[];
  onToggle: (id: string) => void;
  onSave: () => void;
  saving: boolean;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editData, setEditData] = useState<Partial<NotificationTemplate>>({});

  const startEdit = (t: NotificationTemplate) => {
    setEditing(t.id);
    setEditData({ subject: t.subject, body: t.body });
    setExpanded(t.id);
  };

  const cancelEdit = () => { setEditing(null); setEditData({}); };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Modèles de Notifications"
        description="Personnalisez les messages envoyés automatiquement aux utilisateurs"
      />

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3">
        <Info className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-amber-700">
          Utilisez les variables entre doubles accolades (ex: <code className="bg-amber-100 px-1 rounded">{'{{athlete_name}}'}</code>) pour insérer des données dynamiques dans vos modèles.
        </p>
      </div>

      <div className="space-y-3">
        {templates.map(t => (
          <div key={t.id} className="bg-white rounded-xl border border-navy-100 overflow-hidden">
            {/* Header row */}
            <div className="flex items-center gap-3 px-5 py-4">
              <button
                onClick={() => setExpanded(expanded === t.id ? null : t.id)}
                className="flex-1 flex items-center gap-3 text-left min-w-0"
              >
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium flex-shrink-0 ${CHANNEL_COLORS[t.channel]}`}>
                  {CHANNEL_ICONS[t.channel]}
                  {t.channel === 'email' ? 'Email' : t.channel === 'sms' ? 'SMS' : t.channel === 'push' ? 'Push' : 'In-App'}
                </span>
                <span className="font-medium text-navy-800 text-sm truncate">{t.label}</span>
                <span className="text-xs text-navy-400 font-mono truncate hidden sm:block">{t.key}</span>
              </button>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={() => startEdit(t)}
                  className="p-1.5 text-navy-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                  title="Modifier"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onToggle(t.id)}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${t.enabled ? 'bg-green-500' : 'bg-navy-200'}`}
                  title={t.enabled ? 'Désactiver' : 'Activer'}
                >
                  <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${t.enabled ? 'translate-x-4' : 'translate-x-1'}`} />
                </button>
                <button
                  onClick={() => setExpanded(expanded === t.id ? null : t.id)}
                  className="p-1.5 text-navy-400 hover:text-navy-600 rounded-lg transition-colors"
                >
                  {expanded === t.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Expanded body */}
            {expanded === t.id && (
              <div className="border-t border-navy-100 px-5 py-4 space-y-4 bg-navy-50/30">
                {editing === t.id ? (
                  <>
                    <div>
                      <FieldLabel label="Objet" />
                      <input
                        type="text"
                        value={editData.subject ?? ''}
                        onChange={e => setEditData(d => ({ ...d, subject: e.target.value }))}
                        className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                    <div>
                      <FieldLabel label="Corps du Message" />
                      <textarea
                        value={editData.body ?? ''}
                        onChange={e => setEditData(d => ({ ...d, body: e.target.value }))}
                        rows={5}
                        className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none font-mono"
                      />
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button onClick={cancelEdit} className="px-4 py-1.5 border border-navy-200 rounded-lg text-sm text-navy-600 hover:bg-navy-50 transition-colors">
                        Annuler
                      </button>
                      <button onClick={cancelEdit} className="px-4 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors">
                        Appliquer
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <p className="text-xs font-medium text-navy-500 mb-1">Objet</p>
                      <p className="text-sm text-navy-700 bg-white border border-navy-100 rounded-lg px-3 py-2">{t.subject}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-navy-500 mb-1">Corps</p>
                      <pre className="text-sm text-navy-700 bg-white border border-navy-100 rounded-lg px-3 py-2 whitespace-pre-wrap font-sans">{t.body}</pre>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-navy-500 mb-1">Variables disponibles</p>
                      <div className="flex flex-wrap gap-1.5">
                        {t.variables.map(v => (
                          <code key={v} className="text-xs bg-navy-100 text-navy-600 px-2 py-0.5 rounded font-mono">{`{{${v}}}`}</code>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex justify-end">
        <button
          onClick={onSave}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Enregistrer les Modèles
        </button>
      </div>
    </div>
  );
}

// ─── Tab: Role Definitions ────────────────────────────────────────────────────

function RolesTab({ roles, onSave, saving }: {
  roles: RoleDefinition[];
  onSave: () => void;
  saving: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(roles[0]?.id ?? null);
  const [localRoles, setLocalRoles] = useState(roles);

  const selectedRole = localRoles.find(r => r.id === selected);

  const togglePermission = (roleId: string, perm: string) => {
    setLocalRoles(prev => prev.map(r => {
      if (r.id !== roleId) return r;
      const has = r.permissions.includes(perm);
      return { ...r, permissions: has ? r.permissions.filter(p => p !== perm) : [...r.permissions, perm] };
    }));
  };

  const PERM_LABELS: Record<string, string> = {
    manage_athletes: 'Gérer les Athlètes',
    view_athletes: 'Voir les Athlètes',
    manage_competitions: 'Gérer les Compétitions',
    view_competitions: 'Voir les Compétitions',
    manage_staff: 'Gérer le Staff',
    manage_clubs: 'Gérer les Clubs',
    manage_club_members: 'Gérer les Membres du Club',
    view_reports: 'Voir les Rapports',
    export_data: 'Exporter les Données',
    manage_finances: 'Gérer les Finances',
    manage_club_finances: 'Gérer les Finances du Club',
    system_config: 'Configuration Système',
    manage_grades: 'Gérer les Grades',
    score_matches: 'Scorer les Matchs',
    register_athletes: 'Inscrire des Athlètes',
    manage_team: 'Gérer l\'Équipe',
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Définitions des Rôles"
        description="Configurez les permissions associées à chaque rôle dans le système"
      />

      <div className="flex gap-5">
        {/* Role list */}
        <div className="w-56 flex-shrink-0 space-y-1.5">
          {localRoles.map(r => (
            <button
              key={r.id}
              onClick={() => setSelected(r.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors ${selected === r.id ? 'bg-primary-50 border border-primary-200' : 'bg-white border border-navy-100 hover:bg-navy-50'}`}
            >
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: r.color }} />
              <div className="min-w-0">
                <p className={`text-sm font-medium truncate ${selected === r.id ? 'text-primary-700' : 'text-navy-800'}`}>{r.label}</p>
                {r.isSystem && <p className="text-xs text-navy-400">Système</p>}
              </div>
            </button>
          ))}
          <button className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-navy-200 text-navy-400 hover:text-primary-600 hover:border-primary-300 transition-colors text-sm">
            <Plus className="w-4 h-4" />
            Nouveau Rôle
          </button>
        </div>

        {/* Role detail */}
        {selectedRole && (
          <div className="flex-1 bg-white rounded-xl border border-navy-100 p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: selectedRole.color + '20' }}>
                  <ShieldCheck className="w-5 h-5" style={{ color: selectedRole.color }} />
                </div>
                <div>
                  <h3 className="font-semibold text-navy-900">{selectedRole.label}</h3>
                  <p className="text-xs text-navy-500">{selectedRole.description}</p>
                </div>
              </div>
              {!selectedRole.isSystem && (
                <button className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {selectedRole.isSystem && (
              <div className="flex items-center gap-2 bg-navy-50 rounded-lg px-3 py-2">
                <AlertCircle className="w-3.5 h-3.5 text-navy-400" />
                <p className="text-xs text-navy-500">Rôle système — les permissions peuvent être ajustées mais le rôle ne peut pas être supprimé</p>
              </div>
            )}

            <div>
              <p className="text-sm font-medium text-navy-700 mb-3">Permissions ({selectedRole.permissions.length}/{ALL_PERMISSIONS.length})</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ALL_PERMISSIONS.map(perm => {
                  const has = selectedRole.permissions.includes(perm);
                  return (
                    <button
                      key={perm}
                      onClick={() => togglePermission(selectedRole.id, perm)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors ${has ? 'bg-green-50 border-green-200 text-green-800' : 'bg-navy-50 border-navy-100 text-navy-500 hover:bg-navy-100'}`}
                    >
                      <div className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 ${has ? 'bg-green-500' : 'bg-navy-200'}`}>
                        {has && <Check className="w-2.5 h-2.5 text-white" />}
                      </div>
                      <span className="text-xs font-medium">{PERM_LABELS[perm] ?? perm}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <button
          onClick={onSave}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Enregistrer les Rôles
        </button>
      </div>
    </div>
  );
}

// ─── Tab: System Preferences ──────────────────────────────────────────────────

function PreferencesTab({ preferences, onChange, onSave, saving }: {
  preferences: SystemPreference[];
  onChange: (key: string, value: string | boolean | number) => void;
  onSave: () => void;
  saving: boolean;
}) {
  const categories = Array.from(new Set(preferences.map(p => p.category)));

  const OPTION_LABELS: Record<string, string> = {
    '3_months': '3 mois', '6_months': '6 mois', '12_months': '12 mois',
    '24_months': '24 mois', 'indefinite': 'Indéfini',
    'fr': 'Français', 'en': 'English', 'ar': 'العربية', 'es': 'Español',
    'Europe/Paris': 'Europe/Paris (CET)', 'UTC': 'UTC', 'America/New_York': 'America/New_York', 'Asia/Seoul': 'Asia/Seoul (KST)',
    'DD/MM/YYYY': 'JJ/MM/AAAA', 'MM/DD/YYYY': 'MM/JJ/AAAA', 'YYYY-MM-DD': 'AAAA-MM-JJ',
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Préférences Système"
        description="Paramètres globaux contrôlant le comportement de la plateforme"
      />

      {categories.map(cat => (
        <div key={cat} className="bg-white rounded-xl border border-navy-100 overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-navy-100 bg-navy-50/40">
            <span className="text-navy-500">{PREF_CATEGORY_ICONS[cat]}</span>
            <h3 className="text-sm font-semibold text-navy-800">{cat}</h3>
          </div>
          <div className="divide-y divide-navy-50">
            {preferences.filter(p => p.category === cat).map(pref => (
              <div key={pref.key} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-navy-800">{pref.label}</p>
                  <p className="text-xs text-navy-500 mt-0.5">{pref.description}</p>
                </div>
                <div className="flex-shrink-0">
                  {pref.type === 'toggle' && (
                    <button
                      onClick={() => onChange(pref.key, !pref.value)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${pref.value ? 'bg-green-500' : 'bg-navy-200'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${pref.value ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  )}
                  {pref.type === 'select' && (
                    <select
                      value={pref.value as string}
                      onChange={e => onChange(pref.key, e.target.value)}
                      className="px-3 py-1.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                    >
                      {pref.options?.map(opt => (
                        <option key={opt} value={opt}>{OPTION_LABELS[opt] ?? opt}</option>
                      ))}
                    </select>
                  )}
                  {pref.type === 'number' && (
                    <input
                      type="number"
                      value={pref.value as number}
                      onChange={e => onChange(pref.key, Number(e.target.value))}
                      className="w-24 px-3 py-1.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500 text-right"
                    />
                  )}
                  {pref.type === 'text' && (
                    <input
                      type="text"
                      value={pref.value as string}
                      onChange={e => onChange(pref.key, e.target.value)}
                      className="w-40 px-3 py-1.5 border border-navy-200 rounded-lg text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="flex justify-end">
        <button
          onClick={onSave}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Enregistrer les Préférences
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationSystemConfigPage() {
  const { isAuthorized, isLoading } = useStaffGuard(['federation']);
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<Tab>('branding');
  const [saving, setSaving] = useState(false);

  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [templates, setTemplates] = useState<NotificationTemplate[]>(NOTIFICATION_TEMPLATES);
  const [preferences, setPreferences] = useState<SystemPreference[]>(SYSTEM_PREFERENCES);

  const handleBrandingChange = useCallback((key: keyof BrandingConfig, value: string) => {
    setBranding(prev => ({ ...prev, [key]: value }));
  }, []);

  const handleTemplateToggle = useCallback((id: string) => {
    setTemplates(prev => prev.map(t => t.id === id ? { ...t, enabled: !t.enabled } : t));
  }, []);

  const handlePrefChange = useCallback((key: string, value: string | boolean | number) => {
    setPreferences(prev => prev.map(p => p.key === key ? { ...p, value } : p));
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    await new Promise(r => setTimeout(r, 900));
    setSaving(false);
    addToast({ type: 'success', message: 'Configuration enregistrée avec succès' });
  }, [addToast]);

  const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: 'branding', label: 'Branding Fédéral', icon: <Palette className="w-4 h-4" /> },
    { key: 'notifications', label: 'Modèles Notifications', icon: <Bell className="w-4 h-4" /> },
    { key: 'roles', label: 'Définitions des Rôles', icon: <ShieldCheck className="w-4 h-4" /> },
    { key: 'preferences', label: 'Préférences Système', icon: <Settings2 className="w-4 h-4" /> },
  ];

  if (isLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <RefreshCw className="w-6 h-6 text-primary-500 animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {/* Page header */}
        <div className="mb-7">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center">
              <Settings2 className="w-5 h-5 text-primary-600" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-navy-900">Configuration Système Fédéral</h1>
              <p className="text-sm text-navy-500">Branding, notifications, rôles et préférences — accès administrateur uniquement</p>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-navy-100 rounded-xl p-1 mb-6 overflow-x-auto">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors flex-1 justify-center ${
                activeTab === tab.key
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-navy-600 hover:bg-navy-50'
              }`}
            >
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Tab content */}
        {activeTab === 'branding' && (
          <BrandingTab config={branding} onChange={handleBrandingChange} onSave={handleSave} saving={saving} />
        )}
        {activeTab === 'notifications' && (
          <NotificationsTab templates={templates} onToggle={handleTemplateToggle} onSave={handleSave} saving={saving} />
        )}
        {activeTab === 'roles' && (
          <RolesTab roles={ROLE_DEFINITIONS} onSave={handleSave} saving={saving} />
        )}
        {activeTab === 'preferences' && (
          <PreferencesTab preferences={preferences} onChange={handlePrefChange} onSave={handleSave} saving={saving} />
        )}
      </main>
    </div>
  );
}
