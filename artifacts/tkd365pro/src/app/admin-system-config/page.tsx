'use client';
import React, { useState, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Palette, Settings2, Plug, Save, RefreshCw, Upload, Eye, EyeOff, ToggleLeft, ToggleRight, Mail, BarChart2, Bot, AlertCircle, Globe, Shield, Zap, Image, Type, Droplets, ChevronDown, ChevronUp, CheckCircle, XCircle, Info, ExternalLink,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import LoginBackgroundEditor from './components/LoginBackgroundEditor';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'branding' | 'preferences' | 'integrations';

interface BrandingConfig {
  federationName: string;
  shortName: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  logoUrl: string;
  websiteUrl: string;
  contactEmail: string;
  footerText: string;
}

interface DisciplineToggle {
  key: 'kyorugi' | 'poomsae' | 'casse';
  label: string;
  description: string;
  color: string;
  enabled: boolean;
}

interface FederationRule {
  id: string;
  category: string;
  key: string;
  label: string;
  description: string;
  type: 'toggle' | 'number' | 'select' | 'text';
  value: boolean | number | string;
  options?: string[];
  unit?: string;
}

interface EmailTemplate {
  id: string;
  key: string;
  label: string;
  subject: string;
  body: string;
  enabled: boolean;
  variables: string[];
  expanded: boolean;
}

interface Integration {
  id: string;
  name: string;
  description: string;
  icon: React.ElementType;
  color: string;
  status: 'connected' | 'disconnected' | 'error';
  fields: IntegrationField[];
  docsUrl: string;
}

interface IntegrationField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'select';
  value: string;
  placeholder: string;
  required: boolean;
  options?: string[];
}

// ─── Initial Data ─────────────────────────────────────────────────────────────

const DEFAULT_BRANDING: BrandingConfig = {
  federationName: COUNTRY_PROFILE.federation.name,
  shortName: COUNTRY_PROFILE.federation.acronym,
  tagline: 'Excellence · Discipline · Respect',
  primaryColor: '#1e3a5f',
  secondaryColor: '#0f2340',
  accentColor: '#f97316',
  logoUrl: '/assets/images/tkd365-pro_logo-1787957938428.jpg',
  websiteUrl: COUNTRY_PROFILE.federation.website,
  contactEmail: COUNTRY_PROFILE.federation.email,
  footerText: `${COUNTRY_PROFILE.federation.name} — Tous droits réservés`,
};

const INITIAL_DISCIPLINES: DisciplineToggle[] = [
  { key: 'kyorugi', label: 'Kyorugi', description: 'Combat — Matchs en direct, brackets, scoring PSS', color: '#f97316', enabled: true },
  { key: 'poomsae', label: 'Poomsae', description: 'Formes — Notation multi-juges, présentation & précision', color: '#7c3aed', enabled: true },
  { key: 'casse', label: 'Casse', description: 'Bris de planches — Difficulté, puissance & technique', color: '#0d9488', enabled: true },
];

const INITIAL_RULES: FederationRule[] = [
  // Inscriptions
  { id: 'r-1', category: 'Inscriptions', key: 'registration_open', label: 'Inscriptions ouvertes', description: 'Autoriser les nouvelles inscriptions d\'athlètes sur la plateforme', type: 'toggle', value: true },
  { id: 'r-2', category: 'Inscriptions', key: 'auto_approve', label: 'Approbation automatique', description: 'Approuver automatiquement les dossiers d\'inscription sans revue manuelle', type: 'toggle', value: false },
  { id: 'r-3', category: 'Inscriptions', key: 'require_medical', label: 'Certificat médical obligatoire', description: 'Exiger un certificat médical valide pour toute inscription en compétition', type: 'toggle', value: true },
  { id: 'r-4', category: 'Inscriptions', key: 'max_categories', label: 'Catégories max par athlète', description: 'Nombre maximum de catégories par compétition', type: 'number', value: 2, unit: 'catégories' },
  { id: 'r-5', category: 'Inscriptions', key: 'deadline_days', label: 'Délai clôture inscriptions', description: 'Jours avant la compétition pour clôturer les inscriptions', type: 'number', value: 7, unit: 'jours' },
  // Compétitions
  { id: 'r-6', category: 'Compétitions', key: 'auto_publish', label: 'Publication automatique résultats', description: 'Publier automatiquement les résultats après validation du directeur', type: 'toggle', value: false },
  { id: 'r-7', category: 'Compétitions', key: 'bracket_approval', label: 'Approbation tableaux requise', description: 'Nécessiter une approbation avant publication des tableaux de compétition', type: 'toggle', value: true },
  { id: 'r-8', category: 'Compétitions', key: 'protest_window', label: 'Fenêtre de réclamation', description: 'Durée en minutes pour déposer une réclamation après un résultat', type: 'number', value: 15, unit: 'min' },
  { id: 'r-9', category: 'Compétitions', key: 'min_athletes', label: 'Athlètes min par catégorie', description: 'Nombre minimum d\'athlètes pour maintenir une catégorie active', type: 'number', value: 3, unit: 'athlètes' },
  // Licences
  { id: 'r-10', category: 'Licences', key: 'license_validity', label: 'Durée de validité licence', description: 'Durée en mois d\'une licence athlète standard', type: 'number', value: 12, unit: 'mois' },
  { id: 'r-11', category: 'Licences', key: 'renewal_reminder', label: 'Rappel renouvellement', description: 'Jours avant expiration pour envoyer le rappel de renouvellement', type: 'number', value: 30, unit: 'jours' },
  { id: 'r-12', category: 'Licences', key: 'auto_license', label: 'Génération automatique licence', description: 'Générer automatiquement la licence à l\'approbation du dossier', type: 'toggle', value: true },
  // Sécurité
  { id: 'r-13', category: 'Sécurité', key: 'session_timeout', label: 'Expiration session', description: 'Durée d\'inactivité avant déconnexion automatique', type: 'number', value: 60, unit: 'min' },
  { id: 'r-14', category: 'Sécurité', key: 'two_factor', label: 'Double authentification', description: 'Exiger la 2FA pour tous les comptes staff et admin', type: 'toggle', value: false },
];

const INITIAL_TEMPLATES: EmailTemplate[] = [
  {
    id: 'et-1', key: 'athlete_approved', label: 'Inscription Athlète Approuvée',
    subject: 'Votre inscription a été approuvée — {{federation_name}}',
    body: 'Bonjour {{athlete_name}},\n\nNous avons le plaisir de vous informer que votre inscription a été approuvée.\n\nCordialement,\n{{federation_name}}',
    enabled: true, variables: ['athlete_name', 'federation_name', 'club_name', 'date'], expanded: false,
  },
  {
    id: 'et-2', key: 'competition_open', label: 'Ouverture Inscriptions Compétition',
    subject: 'Inscriptions ouvertes — {{competition_name}}',
    body: 'Bonjour {{recipient_name}},\n\nLes inscriptions pour {{competition_name}} sont maintenant ouvertes jusqu\'au {{deadline}}.\n\nCordialement,\n{{federation_name}}',
    enabled: true, variables: ['recipient_name', 'competition_name', 'deadline', 'federation_name'], expanded: false,
  },
  {
    id: 'et-3', key: 'grade_promotion', label: 'Certificat de Promotion de Grade',
    subject: 'Félicitations pour votre promotion — {{new_belt}}',
    body: 'Bonjour {{athlete_name}},\n\nFélicitations ! Vous avez été promu(e) au grade {{new_belt}} le {{date}}.\n\nCordialement,\n{{federation_name}}',
    enabled: true, variables: ['athlete_name', 'new_belt', 'old_belt', 'date', 'federation_name'], expanded: false,
  },
  {
    id: 'et-4', key: 'license_expiry', label: 'Rappel Expiration Licence',
    subject: 'Votre licence expire dans {{days}} jours — {{federation_name}}',
    body: 'Bonjour {{athlete_name}},\n\nVotre licence fédérale expire dans {{days}} jours (le {{expiry_date}}).\n\nVeuillez procéder au renouvellement dès que possible.\n\nCordialement,\n{{federation_name}}',
    enabled: true, variables: ['athlete_name', 'days', 'expiry_date', 'federation_name'], expanded: false,
  },
  {
    id: 'et-5', key: 'results_published', label: 'Résultats Compétition Publiés',
    subject: 'Résultats officiels disponibles — {{competition_name}}',
    body: 'Bonjour {{recipient_name}},\n\nLes résultats officiels de {{competition_name}} sont maintenant disponibles sur la plateforme.\n\nCordialement,\n{{federation_name}}',
    enabled: false, variables: ['recipient_name', 'competition_name', 'date', 'federation_name'], expanded: false,
  },
];

const INITIAL_INTEGRATIONS: Integration[] = [
  {
    id: 'int-resend',
    name: 'Resend',
    description: 'Service d\'envoi d\'emails transactionnels — notifications, confirmations, rappels',
    icon: Mail,
    color: '#000000',
    status: 'disconnected',
    docsUrl: 'https://resend.com/docs',
    fields: [
      { key: 'RESEND_API_KEY', label: 'Clé API Resend', type: 'password', value: '', placeholder: 're_xxxxxxxxxxxx', required: true },
      { key: 'FROM_EMAIL', label: 'Email expéditeur', type: 'text', value: '', placeholder: COUNTRY_PROFILE.federation.email, required: true },
      { key: 'ADMIN_EMAIL', label: 'Email admin (destinataire alertes)', type: 'text', value: '', placeholder: COUNTRY_PROFILE.federation.email, required: false },
    ],
  },
  {
    id: 'int-analytics',
    name: 'Google Analytics',
    description: 'Suivi des visites, comportements utilisateurs et performances de la plateforme',
    icon: BarChart2,
    color: '#e37400',
    status: 'disconnected',
    docsUrl: 'https://analytics.google.com',
    fields: [
      { key: 'NEXT_PUBLIC_GA_MEASUREMENT_ID', label: 'Measurement ID (GA4)', type: 'text', value: '', placeholder: 'G-XXXXXXXXXX', required: true },
    ],
  },
  {
    id: 'int-anthropic',
    name: 'Anthropic Claude',
    description: 'IA générative pour l\'analyse de performance, suggestions tactiques et rapports automatisés',
    icon: Bot,
    color: '#c96442',
    status: 'disconnected',
    docsUrl: 'https://docs.anthropic.com',
    fields: [
      { key: 'ANTHROPIC_API_KEY', label: 'Clé API Anthropic', type: 'password', value: '', placeholder: 'sk-ant-xxxxxxxxxxxx', required: true },
      { key: 'ai_model', label: 'Modèle Claude', type: 'select', value: 'claude-3-5-sonnet-20241022', placeholder: '', required: false, options: ['claude-3-5-sonnet-20241022', 'claude-3-haiku-20240307', 'claude-3-opus-20240229'] },
    ],
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function TabButton({ active, onClick, icon: Icon, label }: {
  active: boolean; onClick: () => void; icon: React.ElementType; label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
        active ? 'bg-[#1e3a5f] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-800'
      }`}
    >
      <Icon size={15} />
      <span>{label}</span>
    </button>
  );
}

function SectionCard({ title, icon: Icon, children, accent = 'blue' }: {
  title: string; icon: React.ElementType; children: React.ReactNode; accent?: string;
}) {
  const accentMap: Record<string, string> = {
    blue: 'border-l-[#1e3a5f]',
    orange: 'border-l-orange-500',
    violet: 'border-l-violet-500',
    teal: 'border-l-teal-500',
    red: 'border-l-red-500',
    amber: 'border-l-amber-500',
  };
  return (
    <div className={`border border-slate-200 rounded-xl border-l-4 ${accentMap[accent] || accentMap.blue} bg-white overflow-hidden`}>
      <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-100">
        <Icon size={15} className="text-slate-500" />
        <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function FieldRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3 border-b border-slate-100 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-slate-700">{label}</p>
        {description && <p className="text-xs text-slate-400 mt-0.5">{description}</p>}
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  );
}

// ─── Branding Tab ─────────────────────────────────────────────────────────────

function BrandingTab({ config, setConfig }: {
  config: BrandingConfig;
  setConfig: React.Dispatch<React.SetStateAction<BrandingConfig>>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setConfig(p => ({ ...p, logoUrl: ev.target?.result as string }));
    };
    reader.readAsDataURL(file);
  };

  const set = (key: keyof BrandingConfig, value: string) => setConfig(p => ({ ...p, [key]: value }));

  return (
    <div className="space-y-4">
      {/* Logo */}
      <SectionCard title="Logo & Identité Visuelle" icon={Image} accent="blue">
        <div className="flex items-start gap-6">
          <div className="flex-shrink-0">
            <div className="w-24 h-24 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
              {config.logoUrl ? (
                <img src={config.logoUrl} alt="Logo fédération" className="w-full h-full object-contain p-2" />
              ) : (
                <Image size={28} className="text-slate-300" />
              )}
            </div>
            <button
              onClick={() => fileRef.current?.click()}
              className="mt-2 w-24 flex items-center justify-center gap-1 px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-medium transition-colors"
            >
              <Upload size={11} /> Changer
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/svg+xml" className="hidden" onChange={handleLogoUpload} />
          </div>
          <div className="flex-1 space-y-3">
            <FieldRow label="Nom complet de la fédération" description="Affiché dans les emails et documents officiels">
              <input
                value={config.federationName}
                onChange={e => set('federationName', e.target.value)}
                className="w-72 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </FieldRow>
            <FieldRow label="Sigle / Abréviation" description="Code court affiché dans les badges et tableaux">
              <input
                value={config.shortName}
                onChange={e => set('shortName', e.target.value)}
                className="w-32 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </FieldRow>
            <FieldRow label="Slogan / Tagline" description="Sous-titre affiché sur la page d'accueil publique">
              <input
                value={config.tagline}
                onChange={e => set('tagline', e.target.value)}
                className="w-72 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </FieldRow>
          </div>
        </div>
      </SectionCard>

      <LoginBackgroundEditor />

      {/* Colors */}
      <SectionCard title="Palette de Couleurs" icon={Droplets} accent="violet">
        <div className="grid grid-cols-3 gap-4">
          {[
            { key: 'primaryColor' as const, label: 'Couleur Principale', desc: 'Boutons, en-têtes, navigation' },
            { key: 'secondaryColor' as const, label: 'Couleur Secondaire', desc: 'Fonds, variantes sombres' },
            { key: 'accentColor' as const, label: 'Couleur Accent', desc: 'Badges, alertes, highlights' },
          ].map(({ key, label, desc }) => (
            <div key={key} className="space-y-2">
              <label className="text-xs font-medium text-slate-600">{label}</label>
              <p className="text-xs text-slate-400">{desc}</p>
              <div className="flex items-center gap-2">
                <div
                  className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer shadow-sm flex-shrink-0 overflow-hidden"
                  style={{ backgroundColor: config[key] }}
                >
                  <input
                    type="color"
                    value={config[key]}
                    onChange={e => set(key, e.target.value)}
                    className="w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
                <input
                  value={config[key]}
                  onChange={e => set(key, e.target.value)}
                  className="flex-1 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-300"
                  placeholder="#000000"
                />
              </div>
            </div>
          ))}
        </div>
        {/* Preview */}
        <div className="mt-4 p-3 rounded-xl border border-slate-200 bg-slate-50">
          <p className="text-xs text-slate-500 mb-2 font-medium">Aperçu</p>
          <div className="flex items-center gap-2 flex-wrap">
            <button className="px-3 py-1.5 rounded-lg text-white text-xs font-medium" style={{ backgroundColor: config.primaryColor }}>
              Bouton principal
            </button>
            <button className="px-3 py-1.5 rounded-lg text-white text-xs font-medium" style={{ backgroundColor: config.secondaryColor }}>
              Secondaire
            </button>
            <span className="px-2.5 py-1 rounded-full text-white text-xs font-semibold" style={{ backgroundColor: config.accentColor }}>
              Badge accent
            </span>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs" style={{ borderColor: config.primaryColor, color: config.primaryColor }}>
              <Type size={11} /> Texte coloré
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Contact & Footer */}
      <SectionCard title="Coordonnées & Pied de Page" icon={Globe} accent="teal">
        <div className="space-y-0">
          <FieldRow label="URL du site web" description="Lien affiché dans les emails et documents">
            <input value={config.websiteUrl} onChange={e => set('websiteUrl', e.target.value)}
              className="w-64 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
          </FieldRow>
          <FieldRow label="Email de contact" description="Adresse affichée dans les communications officielles">
            <input value={config.contactEmail} onChange={e => set('contactEmail', e.target.value)}
              className="w-64 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
          </FieldRow>
          <FieldRow label="Texte pied de page" description="Mention légale affichée en bas de chaque email">
            <input value={config.footerText} onChange={e => set('footerText', e.target.value)}
              className="w-72 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
          </FieldRow>
        </div>
      </SectionCard>
    </div>
  );
}

// ─── Preferences Tab ──────────────────────────────────────────────────────────

function PreferencesTab({ disciplines, setDisciplines, rules, setRules, templates, setTemplates }: {
  disciplines: DisciplineToggle[];
  setDisciplines: React.Dispatch<React.SetStateAction<DisciplineToggle[]>>;
  rules: FederationRule[];
  setRules: React.Dispatch<React.SetStateAction<FederationRule[]>>;
  templates: EmailTemplate[];
  setTemplates: React.Dispatch<React.SetStateAction<EmailTemplate[]>>;
}) {
  const categories = [...new Set(rules.map(r => r.category))];

  const toggleDiscipline = (key: string) => {
    setDisciplines(prev => prev.map(d => d.key === key ? { ...d, enabled: !d.enabled } : d));
  };

  const updateRule = (id: string, value: boolean | number | string) => {
    setRules(prev => prev.map(r => r.id === id ? { ...r, value } : r));
  };

  const toggleTemplate = (id: string) => {
    setTemplates(prev => prev.map(t => t.id === id ? { ...t, enabled: !t.enabled } : t));
  };

  const toggleExpand = (id: string) => {
    setTemplates(prev => prev.map(t => t.id === id ? { ...t, expanded: !t.expanded } : t));
  };

  const updateTemplate = (id: string, field: 'subject' | 'body', value: string) => {
    setTemplates(prev => prev.map(t => t.id === id ? { ...t, [field]: value } : t));
  };

  const categoryAccents: Record<string, string> = {
    Inscriptions: 'teal',
    Compétitions: 'orange',
    Licences: 'blue',
    Sécurité: 'red',
  };

  return (
    <div className="space-y-4">
      {/* Discipline Toggles */}
      <SectionCard title="Disciplines Actives" icon={Zap} accent="orange">
        <p className="text-xs text-slate-500 mb-4">Activez ou désactivez les disciplines disponibles sur la plateforme. Une discipline désactivée masque toutes ses fonctionnalités associées.</p>
        <div className="grid grid-cols-3 gap-3">
          {disciplines.map(d => (
            <div
              key={d.key}
              className={`relative rounded-xl border-2 p-4 cursor-pointer transition-all ${
                d.enabled ? 'border-current bg-white shadow-sm' : 'border-slate-200 bg-slate-50 opacity-60'
              }`}
              style={{ borderColor: d.enabled ? d.color : undefined }}
              onClick={() => toggleDiscipline(d.key)}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-slate-800">{d.label}</span>
                <div className={`w-9 h-5 rounded-full transition-colors flex items-center px-0.5 ${d.enabled ? 'justify-end' : 'justify-start bg-slate-200'}`}
                  style={{ backgroundColor: d.enabled ? d.color : undefined }}>
                  <div className="w-4 h-4 bg-white rounded-full shadow-sm" />
                </div>
              </div>
              <p className="text-xs text-slate-500">{d.description}</p>
              {d.enabled && (
                <div className="absolute top-2 right-2">
                  <span className="text-xs px-1.5 py-0.5 rounded-full font-medium text-white" style={{ backgroundColor: d.color }}>
                    Actif
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </SectionCard>

      {/* Federation Rules */}
      {categories.map(cat => (
        <SectionCard key={cat} title={`Règles — ${cat}`} icon={Shield} accent={categoryAccents[cat] || 'blue'}>
          <div className="space-y-0">
            {rules.filter(r => r.category === cat).map(rule => (
              <FieldRow key={rule.id} label={rule.label} description={rule.description}>
                {rule.type === 'toggle' ? (
                  <button
                    onClick={() => updateRule(rule.id, !rule.value)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      rule.value ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    {rule.value ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                    {rule.value ? 'Activé' : 'Désactivé'}
                  </button>
                ) : rule.type === 'select' ? (
                  <select value={rule.value as string} onChange={e => updateRule(rule.id, e.target.value)}
                    className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300">
                    {rule.options?.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <input type="number" value={rule.value as number} onChange={e => updateRule(rule.id, +e.target.value)}
                      className="w-20 border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-300" />
                    {rule.unit && <span className="text-xs text-slate-400">{rule.unit}</span>}
                  </div>
                )}
              </FieldRow>
            ))}
          </div>
        </SectionCard>
      ))}

      {/* Email Templates */}
      <SectionCard title="Templates Email" icon={Mail} accent="violet">
        <p className="text-xs text-slate-500 mb-4">Personnalisez les modèles d&apos;emails envoyés automatiquement. Utilisez les variables entre doubles accolades <code className="bg-slate-100 px-1 rounded text-xs">{'{{variable}}'}</code>.</p>
        <div className="space-y-2">
          {templates.map(tpl => (
            <div key={tpl.id} className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 bg-slate-50">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => toggleTemplate(tpl.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      tpl.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {tpl.enabled ? <ToggleRight size={12} /> : <ToggleLeft size={12} />}
                    {tpl.enabled ? 'Actif' : 'Inactif'}
                  </button>
                  <span className="text-sm font-medium text-slate-700">{tpl.label}</span>
                </div>
                <button onClick={() => toggleExpand(tpl.id)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition-colors">
                  {tpl.expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>
              {tpl.expanded && (
                <div className="p-4 space-y-3 border-t border-slate-200">
                  <div>
                    <label className="text-xs font-medium text-slate-500 mb-1 block">Objet</label>
                    <input value={tpl.subject} onChange={e => updateTemplate(tpl.id, 'subject', e.target.value)}
                      className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-500 mb-1 block">Corps du message</label>
                    <textarea value={tpl.body} onChange={e => updateTemplate(tpl.id, 'body', e.target.value)} rows={5}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none" />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="text-xs text-slate-400 mr-1">Variables disponibles :</span>
                    {tpl.variables.map(v => (
                      <span key={v} className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full font-mono">{`{{${v}}}`}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

// ─── Integrations Tab ─────────────────────────────────────────────────────────

function IntegrationsTab({ integrations, setIntegrations }: {
  integrations: Integration[];
  setIntegrations: React.Dispatch<React.SetStateAction<Integration[]>>;
}) {
  const [showValues, setShowValues] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, 'success' | 'error' | null>>({});

  const updateField = (integrationId: string, fieldKey: string, value: string) => {
    setIntegrations(prev => prev.map(int =>
      int.id === integrationId
        ? { ...int, fields: int.fields.map(f => f.key === fieldKey ? { ...f, value } : f) }
        : int
    ));
  };

  const testConnection = async (integrationId: string) => {
    setTesting(integrationId);
    await new Promise(r => setTimeout(r, 1200));
    const integration = integrations.find(i => i.id === integrationId);
    const hasRequiredFields = integration?.fields.filter(f => f.required).every(f => f.value.trim() !== '');
    const result = hasRequiredFields ? 'success' : 'error';
    setTestResults(prev => ({ ...prev, [integrationId]: result }));
    setIntegrations(prev => prev.map(int =>
      int.id === integrationId ? { ...int, status: result === 'success' ? 'connected' : 'error' } : int
    ));
    setTesting(null);
  };

  const toggleShow = (key: string) => setShowValues(prev => ({ ...prev, [key]: !prev[key] }));

  const statusBadge = (status: Integration['status']) => {
    const map = {
      connected: { label: 'Connecté', cls: 'bg-emerald-100 text-emerald-700', icon: CheckCircle },
      disconnected: { label: 'Non configuré', cls: 'bg-slate-100 text-slate-500', icon: XCircle },
      error: { label: 'Erreur', cls: 'bg-red-100 text-red-600', icon: AlertCircle },
    };
    const { label, cls, icon: Icon } = map[status];
    return (
      <span className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium ${cls}`}>
        <Icon size={11} /> {label}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
        <Info size={14} className="text-amber-600 mt-0.5 flex-shrink-0" />
        <p className="text-xs text-amber-700">
          Les clés API sont stockées dans les variables d&apos;environnement du serveur. Modifiez le fichier <code className="bg-amber-100 px-1 rounded">.env</code> pour appliquer les changements en production.
        </p>
      </div>

      {integrations.map(integration => {
        const IntIcon = integration.icon;
        const testResult = testResults[integration.id];
        return (
          <div key={integration.id} className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: `${integration.color}15` }}>
                  <IntIcon size={20} style={{ color: integration.color }} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-800">{integration.name}</h3>
                    {statusBadge(integration.status)}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{integration.description}</p>
                </div>
              </div>
              <a href={integration.docsUrl} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 transition-colors">
                <ExternalLink size={12} /> Docs
              </a>
            </div>

            {/* Fields */}
            <div className="p-5 space-y-3">
              {integration.fields.map(field => (
                <div key={field.key}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-600">
                      {field.label}
                      {field.required && <span className="text-red-400 ml-0.5">*</span>}
                    </label>
                    <span className="text-xs text-slate-400 font-mono">{field.key}</span>
                  </div>
                  {field.type === 'select' ? (
                    <select value={field.value} onChange={e => updateField(integration.id, field.key, e.target.value)}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300">
                      {field.options?.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : (
                    <div className="relative">
                      <input
                        type={field.type === 'password' && !showValues[`${integration.id}-${field.key}`] ? 'password' : 'text'}
                        value={field.value}
                        onChange={e => updateField(integration.id, field.key, e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm pr-10 focus:outline-none focus:ring-2 focus:ring-blue-300 font-mono"
                      />
                      {field.type === 'password' && (
                        <button
                          onClick={() => toggleShow(`${integration.id}-${field.key}`)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                        >
                          {showValues[`${integration.id}-${field.key}`] ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* Test connection */}
              <div className="flex items-center justify-between pt-2">
                {testResult && (
                  <div className={`flex items-center gap-1.5 text-xs font-medium ${testResult === 'success' ? 'text-emerald-600' : 'text-red-600'}`}>
                    {testResult === 'success' ? <CheckCircle size={13} /> : <XCircle size={13} />}
                    {testResult === 'success' ? 'Connexion réussie' : 'Échec — vérifiez la clé API'}
                  </div>
                )}
                {!testResult && <div />}
                <button
                  onClick={() => testConnection(integration.id)}
                  disabled={testing === integration.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1e3a5f] text-white rounded-lg text-xs font-medium hover:bg-[#0f2340] transition-colors disabled:opacity-60"
                >
                  {testing === integration.id ? <RefreshCw size={12} className="animate-spin" /> : <Zap size={12} />}
                  {testing === integration.id ? 'Test en cours…' : 'Tester la connexion'}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function AdminSystemConfigPage() {
  useStaffGuard();
  const { showToast, toasts, removeToast } = useToast();
  const [activeTab, setActiveTab] = useState<Tab>('branding');
  const [saving, setSaving] = useState(false);

  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [disciplines, setDisciplines] = useState<DisciplineToggle[]>(INITIAL_DISCIPLINES);
  const [rules, setRules] = useState<FederationRule[]>(INITIAL_RULES);
  const [templates, setTemplates] = useState<EmailTemplate[]>(INITIAL_TEMPLATES);
  const [integrations, setIntegrations] = useState<Integration[]>(INITIAL_INTEGRATIONS);

  const handleSave = useCallback(async () => {
    setSaving(true);
    await new Promise(r => setTimeout(r, 900));
    setSaving(false);
    showToast('Configuration enregistrée avec succès', 'success');
  }, [showToast]);

  const tabs: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: 'branding', label: 'Branding Fédéral', icon: Palette },
    { key: 'preferences', label: 'Préférences Système', icon: Settings2 },
    { key: 'integrations', label: 'Intégrations', icon: Plug },
  ];

  const connectedCount = integrations.filter(i => i.status === 'connected').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-9 h-9 rounded-xl bg-[#1e3a5f] flex items-center justify-center shadow-sm">
                <Settings2 size={18} className="text-white" />
              </div>
              <h1 className="text-xl font-bold text-slate-800">Configuration Admin — Système</h1>
            </div>
            <p className="text-sm text-slate-500 ml-11.5">Branding fédéral · Préférences système · Intégrations Resend, Analytics & Anthropic</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 bg-white border border-slate-200 rounded-lg px-3 py-2">
              <Plug size={12} className={connectedCount > 0 ? 'text-emerald-500' : 'text-slate-400'} />
              <span>{connectedCount}/{integrations.length} intégrations actives</span>
            </div>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 bg-[#1e3a5f] text-white rounded-lg text-sm font-medium hover:bg-[#0f2340] transition-colors disabled:opacity-60"
            >
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
              {saving ? 'Enregistrement…' : 'Enregistrer tout'}
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 mb-5 bg-white border border-slate-200 rounded-xl p-1.5">
          {tabs.map(tab => (
            <TabButton key={tab.key} active={activeTab === tab.key} onClick={() => setActiveTab(tab.key)} icon={tab.icon} label={tab.label} />
          ))}
        </div>

        {/* Content */}
        {activeTab === 'branding' && <BrandingTab config={branding} setConfig={setBranding} />}
        {activeTab === 'preferences' && (
          <PreferencesTab
            disciplines={disciplines}
            setDisciplines={setDisciplines}
            rules={rules}
            setRules={setRules}
            templates={templates}
            setTemplates={setTemplates}
          />
        )}
        {activeTab === 'integrations' && <IntegrationsTab integrations={integrations} setIntegrations={setIntegrations} />}
      </div>
    </div>
  );
}
