'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { Users, Shield, Trophy, BookOpen, BarChart2, Search, RefreshCw, Download, Plus, Edit2, Trash2, Eye, CheckCircle2, XCircle, Clock, FileText, Settings, Star, TrendingUp, Globe, Lock, Tag, Activity, Award, UserCheck, UserX, Crown, Layers, Target, Zap, X, Save, AlertTriangle, Mail, User, Building2, MapPin, Copy, Calendar, AlignLeft, Upload, Link as LinkIcon, Filter } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'users' | 'competitions' | 'templates' | 'resources' | 'reports';

interface UserRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  is_super_admin: boolean;
  created_at: string;
  tkd_code: string | null;
  club_id: string | null;
  ligue_id: string | null;
}

interface CompetitionRow {
  id: string;
  name: string;
  discipline: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  location: string | null;
  created_at: string;
  registration_count?: number;
}

// ─── Extended EventTemplate type ─────────────────────────────────────────────

interface EventTemplate {
  id: string;
  name: string;
  discipline: string;
  category_count: number;
  tatami_count: number;
  is_default: boolean;
  created_at: string;
  description: string | null;
  registration_deadline_days: number | null;
  late_registration_days: number | null;
  weigh_in_deadline_days: number | null;
}

interface TemplateForm {
  name: string;
  discipline: string;
  description: string;
  category_count: number;
  tatami_count: number;
  is_default: boolean;
  registration_deadline_days: number;
  late_registration_days: number;
  weigh_in_deadline_days: number;
}

const EMPTY_TEMPLATE_FORM: TemplateForm = {
  name: '',
  discipline: 'kyorugi',
  description: '',
  category_count: 8,
  tatami_count: 4,
  is_default: false,
  registration_deadline_days: 14,
  late_registration_days: 7,
  weigh_in_deadline_days: 1,
};

// ─── Extended ResourceItem type ───────────────────────────────────────────────

interface ResourceItem {
  id: string;
  title: string;
  resource_type: 'document' | 'guide' | 'regulation' | 'form' | 'template' | 'video';
  category: string;
  file_name: string | null;
  file_size: number | null;
  external_url: string | null;
  is_public: boolean;
  downloads: number;
  version: string | null;
  description: string | null;
  tags: string[];
  uploaded_by: string | null;
  created_at: string;
}

interface ResourceForm {
  title: string;
  description: string;
  resource_type: 'document' | 'guide' | 'regulation' | 'form' | 'template' | 'video';
  category: string;
  external_url: string;
  is_public: boolean;
  version: string;
  tags: string;
}

const EMPTY_RESOURCE_FORM: ResourceForm = {
  title: '',
  description: '',
  resource_type: 'document',
  category: 'Administratif',
  external_url: '',
  is_public: true,
  version: '1.0',
  tags: '',
};

const RESOURCE_CATEGORIES = [
  'Réglements', 'Formation', 'Formulaires', 'Gouvernance',
  'Médical', 'Compétitions', 'Technique', 'Administratif',
];

const RESOURCE_TYPE_LABELS: Record<string, string> = {
  document: 'Document',
  guide: 'Guide',
  regulation: 'Règlement',
  form: 'Formulaire',
  template: 'Modèle',
  video: 'Vidéo',
};

interface SystemReport {
  id: string;
  title: string;
  type: 'users' | 'competitions' | 'finance' | 'grades' | 'activity';
  generated_at: string;
  period: string;
  status: 'ready' | 'generating' | 'failed';
  size: string;
}

// ─── Modal Types ──────────────────────────────────────────────────────────────

interface AddUserForm {
  email: string;
  full_name: string;
  role: string;
  club_id: string;
  ligue_id: string;
  tkd_code: string;
}

interface EditUserForm {
  full_name: string;
  role: string;
  club_id: string;
  ligue_id: string;
  tkd_code: string;
  is_active: boolean;
  is_super_admin: boolean;
}

// ─── Static fallback data ─────────────────────────────────────────────────────

const FALLBACK_USERS: UserRow[] = [
  { id: '1', email: 'admin@federation.dz', full_name: 'Ahmed Benali', role: 'federation', is_active: true, is_super_admin: true, created_at: '2026-01-10', tkd_code: 'FED-001', club_id: null, ligue_id: null },
  { id: '2', email: 'ligue.alger@tkd.dz', full_name: 'Karim Meziane', role: 'ligue', is_active: true, is_super_admin: false, created_at: '2026-02-14', tkd_code: 'LIG-ALG-01', club_id: null, ligue_id: 'alger' },
  { id: '3', email: 'coach.oran@tkd.dz', full_name: 'Samira Hadj', role: 'coach', is_active: true, is_super_admin: false, created_at: '2026-03-05', tkd_code: 'COA-ORA-12', club_id: 'club-oran', ligue_id: null },
  { id: '4', email: 'arbitre.constantine@tkd.dz', full_name: 'Youcef Brahim', role: 'arbitre', is_active: false, is_super_admin: false, created_at: '2026-03-20', tkd_code: 'ARB-CST-07', club_id: null, ligue_id: null },
  { id: '5', email: 'athlete.ali@tkd.dz', full_name: 'Ali Khelif', role: 'athlete', is_active: true, is_super_admin: false, created_at: '2026-04-01', tkd_code: 'ATH-ALG-234', club_id: 'club-alger', ligue_id: null },
  { id: '6', email: 'maitre.sidi@tkd.dz', full_name: 'Sidi Mokhtar', role: 'maitre', is_active: true, is_super_admin: false, created_at: '2026-01-25', tkd_code: 'MAI-NAT-03', club_id: null, ligue_id: null },
];

const FALLBACK_COMPETITIONS: CompetitionRow[] = [
  { id: '1', name: 'Championnat National Kyorugi 2026', discipline: 'kyorugi', status: 'active', start_date: '2026-09-15', end_date: '2026-09-17', location: 'Alger', created_at: '2026-06-01', registration_count: 312 },
  { id: '2', name: 'Open Poomsae Jeunes — Oran', discipline: 'poomsae', status: 'registration', start_date: '2026-10-05', end_date: '2026-10-06', location: 'Oran', created_at: '2026-06-15', registration_count: 87 },
  { id: '3', name: 'Coupe Nationale Cassé 2026', discipline: 'casse', status: 'draft', start_date: '2026-11-20', end_date: '2026-11-21', location: 'Constantine', created_at: '2026-07-01', registration_count: 0 },
  { id: '4', name: 'Championnat Régional Kyorugi — Annaba', discipline: 'kyorugi', status: 'completed', start_date: '2026-05-10', end_date: '2026-05-11', location: 'Annaba', created_at: '2026-03-01', registration_count: 156 },
  { id: '5', name: 'Tournoi Poomsae Sétif', discipline: 'poomsae', status: 'archived', start_date: '2026-04-20', end_date: '2026-04-20', location: 'Sétif', created_at: '2026-02-10', registration_count: 64 },
];

const FALLBACK_TEMPLATES: EventTemplate[] = [
  { id: '1', name: 'Championnat National Standard', discipline: 'kyorugi', category_count: 12, tatami_count: 6, is_default: true, created_at: '2026-01-01', description: 'Modèle officiel pour les championnats nationaux Kyorugi' },
  { id: '2', name: 'Open Régional Poomsae', discipline: 'poomsae', category_count: 8, tatami_count: 4, is_default: true, created_at: '2026-01-01', description: 'Modèle standard pour les compétitions régionales Poomsae' },
  { id: '3', name: 'Tournoi Cassé Junior', discipline: 'casse', category_count: 6, tatami_count: 3, is_default: false, created_at: '2026-02-15', description: 'Modèle adapté pour les compétitions juniors Cassé' },
  { id: '4', name: 'Coupe Nationale Multi-Disciplines', discipline: 'multi', category_count: 24, tatami_count: 10, is_default: false, created_at: '2026-03-01', description: 'Modèle complet pour événements multi-disciplines' },
];

const FALLBACK_RESOURCES: ResourceItem[] = [
  { id: '1', title: 'Règlement Officiel Kyorugi 2026', resource_type: 'regulation', category: 'Réglements', file_name: 'reglement_kyorugi_2026.pdf', file_size: 2457600, external_url: null, downloads: 1247, created_at: '2026-01-15', is_public: true, version: '2.0', description: 'Règlement complet pour les compétitions Kyorugi', tags: ['kyorugi', 'officiel'], uploaded_by: null },
  { id: '2', title: 'Guide Arbitrage Poomsae', resource_type: 'guide', category: 'Formation', file_name: 'guide_arbitrage_poomsae.pdf', file_size: 5345280, external_url: null, downloads: 834, created_at: '2026-02-01', is_public: true, version: '1.3', description: 'Manuel complet pour les arbitres Poomsae', tags: ['poomsae', 'arbitrage'], uploaded_by: null },
  { id: '3', title: 'Formulaire Inscription Compétition', resource_type: 'form', category: 'Formulaires', file_name: 'formulaire_inscription.pdf', file_size: 307200, external_url: null, downloads: 2156, created_at: '2026-01-01', is_public: true, version: '3.1', description: 'Formulaire officiel d\'inscription aux compétitions', tags: ['inscription'], uploaded_by: null },
  { id: '4', title: 'Modèle Compétition Nationale Standard', resource_type: 'template', category: 'Compétitions', file_name: 'modele_competition_nationale.docx', file_size: 245760, external_url: null, downloads: 312, created_at: '2026-03-10', is_public: true, version: '1.0', description: 'Modèle de compétition nationale Kyorugi', tags: ['kyorugi', 'modèle'], uploaded_by: null },
  { id: '5', title: 'Charte Fédérale 2026', resource_type: 'document', category: 'Gouvernance', file_name: 'charte_federale_2026.pdf', file_size: 1887436, external_url: null, downloads: 567, created_at: '2026-01-01', is_public: true, version: '4.0', description: 'Document officiel de gouvernance fédérale', tags: ['gouvernance', 'officiel'], uploaded_by: null },
  { id: '6', title: 'Protocole Médical Compétitions', resource_type: 'document', category: 'Médical', file_name: 'protocole_medical.pdf', file_size: 921600, external_url: null, downloads: 423, created_at: '2026-04-01', is_public: false, version: '2.1', description: 'Procédures médicales pour les compétitions', tags: ['médical', 'sécurité'], uploaded_by: null },
];

const FALLBACK_REPORTS: SystemReport[] = [
  { id: '1', title: 'Rapport Utilisateurs & Rôles — Août 2026', type: 'users', generated_at: '2026-08-01', period: 'Août 2026', status: 'ready', size: '1.2 MB' },
  { id: '2', title: 'Bilan Compétitions S1 2026', type: 'competitions', generated_at: '2026-07-01', period: 'S1 2026', status: 'ready', size: '3.4 MB' },
  { id: '3', title: 'Rapport Financier — Juillet 2026', type: 'finance', generated_at: '2026-08-05', period: 'Juillet 2026', status: 'ready', size: '0.8 MB' },
  { id: '4', title: 'Statistiques Grades & Examens 2026', type: 'grades', generated_at: '2026-08-10', period: 'Année 2026', status: 'generating', size: '—' },
  { id: '5', title: 'Journal Activité Système — Semaine 34', type: 'activity', generated_at: '2026-08-25', period: 'Semaine 34', status: 'ready', size: '0.5 MB' },
];

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS: { key: ActiveTab; label: string; icon: React.ReactNode; desc: string }[] = [
  { key: 'users',        label: 'Utilisateurs & Rôles',       icon: <Users size={15} />,    desc: 'Gestion des comptes, rôles et permissions' },
  { key: 'competitions', label: 'Cycle de Vie Compétitions',  icon: <Trophy size={15} />,   desc: 'Suivi et gestion du cycle complet des compétitions' },
  { key: 'templates',    label: 'Modèles d\'Événements',      icon: <Layers size={15} />,   desc: 'Modèles réutilisables pour la création d\'événements' },
  { key: 'resources',    label: 'Bibliothèque Ressources',    icon: <BookOpen size={15} />, desc: 'Documents, guides et ressources fédérales' },
  { key: 'reports',      label: 'Rapports Système',           icon: <BarChart2 size={15} />, desc: 'Rapports analytiques et exports système' },
];

const ROLE_COLORS: Record<string, string> = {
  federation: 'bg-orange-100 text-orange-700 border-orange-200',
  ligue:      'bg-blue-100 text-blue-700 border-blue-200',
  club:       'bg-green-100 text-green-700 border-green-200',
  coach:      'bg-purple-100 text-purple-700 border-purple-200',
  arbitre:    'bg-amber-100 text-amber-700 border-amber-200',
  maitre:     'bg-red-100 text-red-700 border-red-200',
  athlete:    'bg-slate-100 text-slate-700 border-slate-200',
};

const ROLE_LABELS: Record<string, string> = {
  federation: 'Staff Fédéral',
  ligue:      'Ligue',
  club:       'Gestionnaire Club',
  coach:      'Coach',
  arbitre:    'Arbitre',
  maitre:     'Maître',
  athlete:    'Athlète',
};

const STATUS_COLORS: Record<string, string> = {
  draft:        'bg-gray-100 text-gray-600 border-gray-200',
  registration: 'bg-blue-100 text-blue-700 border-blue-200',
  active:       'bg-green-100 text-green-700 border-green-200',
  completed:    'bg-purple-100 text-purple-700 border-purple-200',
  archived:     'bg-slate-100 text-slate-500 border-slate-200',
  cancelled:    'bg-red-100 text-red-600 border-red-200',
};

const STATUS_LABELS: Record<string, string> = {
  draft:        'Brouillon',
  registration: 'Inscriptions',
  active:       'En cours',
  completed:    'Terminée',
  archived:     'Archivée',
  cancelled:    'Annulée',
};

const DISCIPLINE_COLORS: Record<string, string> = {
  kyorugi: 'bg-red-50 text-red-700',
  poomsae: 'bg-blue-50 text-blue-700',
  casse:   'bg-amber-50 text-amber-700',
  multi:   'bg-purple-50 text-purple-700',
};

const RESOURCE_TYPE_ICONS: Record<string, React.ReactNode> = {
  document:   <FileText size={14} className="text-blue-600" />,
  video:      <Activity size={14} className="text-red-600" />,
  form:       <Edit2 size={14} className="text-green-600" />,
  guide:      <BookOpen size={14} className="text-purple-600" />,
  regulation: <Shield size={14} className="text-orange-600" />,
  template:   <Layers size={14} className="text-teal-600" />,
};

const REPORT_TYPE_ICONS: Record<string, React.ReactNode> = {
  users:        <Users size={14} className="text-blue-600" />,
  competitions: <Trophy size={14} className="text-orange-600" />,
  finance:      <TrendingUp size={14} className="text-green-600" />,
  grades:       <Award size={14} className="text-purple-600" />,
  activity:     <Activity size={14} className="text-slate-600" />,
};

// ─── KPI Summary ─────────────────────────────────────────────────────────────

interface KPICard {
  label: string;
  value: string | number;
  sub: string;
  icon: React.ElementType;
  color: string;
  bg: string;
}

const KPI_CARDS: KPICard[] = [
  { label: 'Utilisateurs Actifs', value: '2 847', sub: '+124 ce mois', icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
  { label: 'Compétitions 2026', value: '38', sub: '12 en cours', icon: Trophy, color: 'text-orange-600', bg: 'bg-orange-50' },
  { label: 'Modèles Actifs', value: '16', sub: '4 disciplines', icon: Layers, color: 'text-purple-600', bg: 'bg-purple-50' },
  { label: 'Ressources Publiées', value: '94', sub: '12 403 téléchargements', icon: BookOpen, color: 'text-green-600', bg: 'bg-green-50' },
];

// ─── Add User Modal ───────────────────────────────────────────────────────────

function AddUserModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: (user: UserRow) => void }) {
  const [form, setForm] = useState<AddUserForm>({
    email: '', full_name: '', role: 'athlete', club_id: '', ligue_id: '', tkd_code: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.email.trim() || !form.full_name.trim()) {
      setError('L\'email et le nom complet sont obligatoires.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      // Insert into user_invitations to track the invite
      const { error: invErr } = await supabase
        .from('user_invitations')
        .insert({
          email: form.email.trim().toLowerCase(),
          role: form.role,
          status: 'pending',
        });
      if (invErr && !invErr.message.includes('duplicate')) throw invErr;

      // Also upsert into user_profiles (for direct admin creation)
      const { data, error: profErr } = await supabase
        .from('user_profiles')
        .upsert({
          email: form.email.trim().toLowerCase(),
          full_name: form.full_name.trim(),
          role: form.role,
          is_active: true,
          is_super_admin: false,
          tkd_code: form.tkd_code.trim() || null,
          club_id: form.club_id.trim() || null,
          ligue_id: form.ligue_id.trim() || null,
        }, { onConflict: 'email' })
        .select('id, email, full_name, role, is_active, is_super_admin, created_at, tkd_code, club_id, ligue_id')
        .single();

      if (profErr) throw profErr;
      if (data) onSuccess(data as UserRow);
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la création de l\'utilisateur.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-navy-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-orange-600 flex items-center justify-center shadow-sm">
              <Plus size={16} className="text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-navy-900">Ajouter un utilisateur</h2>
              <p className="text-xs text-navy-400">Créer un nouveau compte et assigner un rôle</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Mail size={11} className="inline mr-1" />
                Email <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                placeholder="utilisateur@federation.dz"
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <User size={11} className="inline mr-1" />
                Nom complet <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.full_name}
                onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))}
                placeholder="Prénom Nom"
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Shield size={11} className="inline mr-1" />
                Rôle <span className="text-red-500">*</span>
              </label>
              <select
                value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
              >
                {Object.entries(ROLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Tag size={11} className="inline mr-1" />
                Code TKD
              </label>
              <input
                type="text"
                value={form.tkd_code}
                onChange={e => setForm(f => ({ ...f, tkd_code: e.target.value }))}
                placeholder="ex: COA-ALG-01"
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            {(form.role === 'coach' || form.role === 'club' || form.role === 'athlete') && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                  <Building2 size={11} className="inline mr-1" />
                  ID Club (optionnel)
                </label>
                <input
                  type="text"
                  value={form.club_id}
                  onChange={e => setForm(f => ({ ...f, club_id: e.target.value }))}
                  placeholder="UUID du club"
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
            )}

            {form.role === 'ligue' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                  <MapPin size={11} className="inline mr-1" />
                  ID Ligue (optionnel)
                </label>
                <input
                  type="text"
                  value={form.ligue_id}
                  onChange={e => setForm(f => ({ ...f, ligue_id: e.target.value }))}
                  placeholder="UUID de la ligue"
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
            )}
          </div>

          {/* Role description */}
          <div className="p-3 bg-navy-50 rounded-lg border border-navy-100">
            <p className="text-xs text-navy-500">
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border mr-2 ${ROLE_COLORS[form.role] || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                {ROLE_LABELS[form.role] || form.role}
              </span>
              {form.role === 'federation' && 'Accès complet à la gestion fédérale, compétitions et utilisateurs.'}
              {form.role === 'ligue' && 'Gestion des clubs et athlètes de la ligue régionale.'}
              {form.role === 'club' && 'Gestion des membres, inscriptions et finances du club.'}
              {form.role === 'coach' && 'Suivi des athlètes, planification des entraînements et compétitions.'}
              {form.role === 'arbitre' && 'Arbitrage des matchs et notation des compétitions.'}
              {form.role === 'maitre' && 'Enseignement, examens de ceintures et formations techniques.'}
              {form.role === 'athlete' && 'Inscription aux compétitions, suivi des performances et grades.'}
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-navy-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors shadow-sm disabled:opacity-60"
            >
              {saving ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Plus size={14} />
              )}
              {saving ? 'Création…' : 'Créer l\'utilisateur'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Edit User Modal ──────────────────────────────────────────────────────────

function EditUserModal({ user, onClose, onSuccess }: { user: UserRow; onClose: () => void; onSuccess: (updated: UserRow) => void }) {
  const [form, setForm] = useState<EditUserForm>({
    full_name: user.full_name || '',
    role: user.role,
    club_id: user.club_id || '',
    ligue_id: user.ligue_id || '',
    tkd_code: user.tkd_code || '',
    is_active: user.is_active,
    is_super_admin: user.is_super_admin,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim()) {
      setError('Le nom complet est obligatoire.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: updateErr } = await supabase
        .from('user_profiles')
        .update({
          full_name: form.full_name.trim(),
          role: form.role,
          club_id: form.club_id.trim() || null,
          ligue_id: form.ligue_id.trim() || null,
          tkd_code: form.tkd_code.trim() || null,
          is_active: form.is_active,
          is_super_admin: form.is_super_admin,
        })
        .eq('id', user.id)
        .select('id, email, full_name, role, is_active, is_super_admin, created_at, tkd_code, club_id, ligue_id')
        .single();

      if (updateErr) throw updateErr;
      if (data) onSuccess(data as UserRow);
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-navy-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shadow-sm">
              <Edit2 size={16} className="text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-navy-900">Modifier l'utilisateur</h2>
              <p className="text-xs text-navy-400">{user.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <User size={11} className="inline mr-1" />
                Nom complet <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.full_name}
                onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Shield size={11} className="inline mr-1" />
                Rôle <span className="text-red-500">*</span>
              </label>
              <select
                value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
              >
                {Object.entries(ROLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Tag size={11} className="inline mr-1" />
                Code TKD
              </label>
              <input
                type="text"
                value={form.tkd_code}
                onChange={e => setForm(f => ({ ...f, tkd_code: e.target.value }))}
                placeholder="ex: COA-ALG-01"
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            {(form.role === 'coach' || form.role === 'club' || form.role === 'athlete') && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                  <Building2 size={11} className="inline mr-1" />
                  ID Club
                </label>
                <input
                  type="text"
                  value={form.club_id}
                  onChange={e => setForm(f => ({ ...f, club_id: e.target.value }))}
                  placeholder="UUID du club"
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
            )}

            {form.role === 'ligue' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                  <MapPin size={11} className="inline mr-1" />
                  ID Ligue
                </label>
                <input
                  type="text"
                  value={form.ligue_id}
                  onChange={e => setForm(f => ({ ...f, ligue_id: e.target.value }))}
                  placeholder="UUID de la ligue"
                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
            )}
          </div>

          {/* Status & Permissions */}
          <div className="space-y-2 p-3 bg-navy-50 rounded-lg border border-navy-100">
            <p className="text-xs font-semibold text-navy-600 mb-2">Statut & Permissions</p>
            <label className="flex items-center gap-3 cursor-pointer group">
              <div
                onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}
                className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${form.is_active ? 'bg-green-500' : 'bg-navy-200'}`}
              >
                <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.is_active ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </div>
              <span className="text-sm text-navy-700 font-medium">
                Compte {form.is_active ? 'actif' : 'désactivé'}
              </span>
              <span className={`ml-auto text-xs px-2 py-0.5 rounded-full font-medium ${form.is_active ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                {form.is_active ? 'Actif' : 'Inactif'}
              </span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer group">
              <div
                onClick={() => setForm(f => ({ ...f, is_super_admin: !f.is_super_admin }))}
                className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${form.is_super_admin ? 'bg-amber-500' : 'bg-navy-200'}`}
              >
                <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.is_super_admin ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </div>
              <span className="text-sm text-navy-700 font-medium">Super Admin</span>
              <Crown size={13} className={`ml-auto ${form.is_super_admin ? 'text-amber-500' : 'text-navy-300'}`} />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-navy-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-60"
            >
              {saving ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Save size={14} />
              )}
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Deactivate Confirm Modal ─────────────────────────────────────────────────

function DeactivateConfirmModal({ user, onClose, onConfirm, loading }: {
  user: UserRow;
  onClose: () => void;
  onConfirm: () => void;
  loading: boolean;
}) {
  const isDeactivating = user.is_active;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-navy-100">
        <div className="px-6 py-5 text-center">
          <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4 ${isDeactivating ? 'bg-red-50' : 'bg-green-50'}`}>
            {isDeactivating ? <UserX size={24} className="text-red-500" /> : <UserCheck size={24} className="text-green-500" />}
          </div>
          <h3 className="text-base font-bold text-navy-900 mb-1">
            {isDeactivating ? 'Désactiver l\'utilisateur' : 'Réactiver l\'utilisateur'}
          </h3>
          <p className="text-sm text-navy-500 mb-1">
            <span className="font-medium text-navy-700">{user.full_name || user.email}</span>
          </p>
          <p className="text-xs text-navy-400 mb-5">
            {isDeactivating
              ? 'Cet utilisateur ne pourra plus se connecter à la plateforme.'
              : 'Cet utilisateur pourra à nouveau accéder à la plateforme.'}
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={onConfirm}
              disabled={loading}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors shadow-sm disabled:opacity-60 ${isDeactivating ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600'}`}
            >
              {loading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : null}
              {isDeactivating ? 'Désactiver' : 'Réactiver'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── View User Modal ──────────────────────────────────────────────────────────

function ViewUserModal({ user, onClose, onEdit }: { user: UserRow; onClose: () => void; onEdit: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-navy-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <h2 className="text-base font-bold text-navy-900">Profil utilisateur</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {/* Avatar + name */}
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-gradient-to-br from-primary/20 to-orange-100 flex items-center justify-center text-xl font-bold text-primary shrink-0">
              {(user.full_name || user.email).charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-bold text-navy-900 text-base">{user.full_name || '—'}</p>
                {user.is_super_admin && <Crown size={14} className="text-amber-500" />}
              </div>
              <p className="text-sm text-navy-400">{user.email}</p>
              <div className="flex items-center gap-2 mt-1">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${ROLE_COLORS[user.role] || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                  {ROLE_LABELS[user.role] || user.role}
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${user.is_active ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                  {user.is_active ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
                  {user.is_active ? 'Actif' : 'Inactif'}
                </span>
              </div>
            </div>
          </div>

          {/* Details grid */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Code TKD', value: user.tkd_code || '—', icon: <Tag size={12} /> },
              { label: 'Inscription', value: new Date(user.created_at).toLocaleDateString('fr-FR'), icon: <Clock size={12} /> },
              { label: 'Club ID', value: user.club_id || '—', icon: <Building2 size={12} /> },
              { label: 'Ligue ID', value: user.ligue_id || '—', icon: <MapPin size={12} /> },
            ].map(item => (
              <div key={item.label} className="p-3 bg-navy-50 rounded-lg border border-navy-100">
                <div className="flex items-center gap-1.5 text-xs text-navy-400 mb-1">
                  {item.icon}
                  {item.label}
                </div>
                <p className="text-sm font-medium text-navy-700 truncate">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-navy-100">
            <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors">
              Fermer
            </button>
            <button onClick={onEdit} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors shadow-sm">
              <Edit2 size={14} />
              Modifier
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Template Create/Edit Modal ───────────────────────────────────────────────

function TemplateFormModal({
  mode,
  initial,
  onClose,
  onSuccess,
}: {
  mode: 'create' | 'edit' | 'duplicate';
  initial?: EventTemplate;
  onClose: () => void;
  onSuccess: (tpl: EventTemplate) => void;
}) {
  const [form, setForm] = useState<TemplateForm>(() => {
    if (initial) {
      return {
        name: mode === 'duplicate' ? `Copie de ${initial.name}` : initial.name,
        discipline: initial.discipline,
        description: initial.description || '',
        category_count: initial.category_count,
        tatami_count: initial.tatami_count,
        is_default: mode === 'duplicate' ? false : initial.is_default,
        registration_deadline_days: initial.registration_deadline_days ?? 14,
        late_registration_days: initial.late_registration_days ?? 7,
        weigh_in_deadline_days: initial.weigh_in_deadline_days ?? 1,
      };
    }
    return EMPTY_TEMPLATE_FORM;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleMap = {
    create: 'Nouveau modèle',
    edit: 'Modifier le modèle',
    duplicate: 'Dupliquer le modèle',
  };
  const iconBg = {
    create: 'from-primary to-orange-600',
    edit: 'from-blue-500 to-blue-700',
    duplicate: 'from-purple-500 to-purple-700',
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Le nom du modèle est obligatoire.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const payload = {
        name: form.name.trim(),
        discipline: form.discipline,
        description: form.description.trim() || null,
        category_count: form.category_count,
        tatami_count: form.tatami_count,
        is_default: form.is_default,
        registration_deadline_days: form.registration_deadline_days,
        late_registration_days: form.late_registration_days,
        weigh_in_deadline_days: form.weigh_in_deadline_days,
      };

      if (mode === 'edit' && initial) {
        const { data, error: updateErr } = await supabase
          .from('event_templates')
          .update(payload)
          .eq('id', initial.id)
          .select('id, name, discipline, description, category_count, tatami_count, is_default, created_at, registration_deadline_days, late_registration_days, weigh_in_deadline_days')
          .single();
        if (updateErr) throw updateErr;
        if (data) onSuccess(data as EventTemplate);
      } else {
        const { data, error: insertErr } = await supabase
          .from('event_templates')
          .insert(payload)
          .select('id, name, discipline, description, category_count, tatami_count, is_default, created_at, registration_deadline_days, late_registration_days, weigh_in_deadline_days')
          .single();
        if (insertErr) throw insertErr;
        if (data) onSuccess(data as EventTemplate);
      }
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l\'enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  const setNum = (field: keyof TemplateForm, val: string) => {
    const n = parseInt(val, 10);
    if (!isNaN(n) && n >= 0) setForm(f => ({ ...f, [field]: n }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl border border-navy-100 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${iconBg[mode]} flex items-center justify-center shadow-sm`}>
              {mode === 'create' ? <Plus size={16} className="text-white" /> :
               mode === 'duplicate' ? <Copy size={16} className="text-white" /> :
               <Edit2 size={16} className="text-white" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-navy-900">{titleMap[mode]}</h2>
              <p className="text-xs text-navy-400">Modèle de compétition réutilisable</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          {/* Name */}
          <div>
            <label className="block text-xs font-semibold text-navy-600 mb-1.5">
              <Layers size={11} className="inline mr-1" />
              Nom du modèle <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="ex: Championnat National Kyorugi"
              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              required
            />
          </div>

          {/* Discipline */}
          <div>
            <label className="block text-xs font-semibold text-navy-600 mb-1.5">
              <Trophy size={11} className="inline mr-1" />
              Discipline <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[
                { key: 'kyorugi', label: 'Kyorugi', color: 'bg-red-50 text-red-700 border-red-200' },
                { key: 'poomsae', label: 'Poomsae', color: 'bg-blue-50 text-blue-700 border-blue-200' },
                { key: 'casse',   label: 'Cassé',   color: 'bg-amber-50 text-amber-700 border-amber-200' },
                { key: 'multi',   label: 'Multi',   color: 'bg-purple-50 text-purple-700 border-purple-200' },
              ].map(d => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setForm(f => ({ ...f, discipline: d.key }))}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${
                    form.discipline === d.key
                      ? d.color + ' ring-2 ring-offset-1 ring-current shadow-sm'
                      : 'bg-white text-navy-500 border-navy-200 hover:bg-navy-50'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-navy-600 mb-1.5">
              <AlignLeft size={11} className="inline mr-1" />
              Description
            </label>
            <textarea
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              placeholder="Description du modèle et cas d'utilisation…"
              rows={2}
              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary resize-none"
            />
          </div>

          {/* Tatami & Categories */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Target size={11} className="inline mr-1" />
                Nombre de tatamis
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={form.tatami_count}
                onChange={e => setNum('tatami_count', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              <p className="text-xs text-navy-400 mt-1">Tatamis de compétition</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Tag size={11} className="inline mr-1" />
                Nombre de catégories
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.category_count}
                onChange={e => setNum('category_count', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              <p className="text-xs text-navy-400 mt-1">Catégories de compétition</p>
            </div>
          </div>

          {/* Deadline configurations */}
          <div className="p-4 bg-navy-50 rounded-xl border border-navy-100 space-y-3">
            <p className="text-xs font-semibold text-navy-600 flex items-center gap-1.5">
              <Calendar size={12} />
              Configuration des délais (jours avant la compétition)
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-navy-500 mb-1">Clôture inscriptions</label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={form.registration_deadline_days}
                  onChange={e => setNum('registration_deadline_days', e.target.value)}
                  className="w-full px-2 py-1.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
                />
                <p className="text-xs text-navy-400 mt-0.5">jours avant</p>
              </div>
              <div>
                <label className="block text-xs text-navy-500 mb-1">Inscriptions tardives</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={form.late_registration_days}
                  onChange={e => setNum('late_registration_days', e.target.value)}
                  className="w-full px-2 py-1.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
                />
                <p className="text-xs text-navy-400 mt-0.5">jours avant</p>
              </div>
              <div>
                <label className="block text-xs text-navy-500 mb-1">Pesée</label>
                <input
                  type="number"
                  min={0}
                  max={7}
                  value={form.weigh_in_deadline_days}
                  onChange={e => setNum('weigh_in_deadline_days', e.target.value)}
                  className="w-full px-2 py-1.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
                />
                <p className="text-xs text-navy-400 mt-0.5">jours avant</p>
              </div>
            </div>
          </div>

          {/* Default toggle */}
          <label className="flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-navy-100 hover:bg-navy-50 transition-colors">
            <div
              onClick={() => setForm(f => ({ ...f, is_default: !f.is_default }))}
              className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${form.is_default ? 'bg-amber-500' : 'bg-navy-200'}`}
            >
              <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.is_default ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </div>
            <div>
              <p className="text-sm font-medium text-navy-700 flex items-center gap-1.5">
                <Star size={13} className={form.is_default ? 'text-amber-500' : 'text-navy-300'} />
                Modèle par défaut
              </p>
              <p className="text-xs text-navy-400">Proposé en premier lors de la création d'une compétition</p>
            </div>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-navy-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors shadow-sm disabled:opacity-60 ${
                mode === 'edit' ? 'bg-blue-600 hover:bg-blue-700' :
                mode === 'duplicate'? 'bg-purple-600 hover:bg-purple-700' : 'bg-primary hover:bg-primary-600'
              }`}
            >
              {saving ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : mode === 'edit' ? <Save size={14} /> : mode === 'duplicate' ? <Copy size={14} /> : <Plus size={14} />}
              {saving ? 'Enregistrement…' :
               mode === 'edit' ? 'Enregistrer' :
               mode === 'duplicate' ? 'Dupliquer' : 'Créer le modèle'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Delete Template Confirm Modal ───────────────────────────────────────────

function DeleteTemplateModal({
  template,
  onClose,
  onConfirm,
  loading,
}: {
  template: EventTemplate;
  onClose: () => void;
  onConfirm: () => void;
  loading: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-navy-100">
        <div className="px-6 py-5 text-center">
          <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
            <Trash2 size={24} className="text-red-500" />
          </div>
          <h3 className="text-base font-bold text-navy-900 mb-1">Supprimer le modèle</h3>
          <p className="text-sm font-medium text-navy-700 mb-1">{template.name}</p>
          <p className="text-xs text-navy-400 mb-5">
            Cette action est irréversible. Le modèle sera définitivement supprimé.
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={onConfirm}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors shadow-sm disabled:opacity-60"
            >
              {loading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Trash2 size={14} />}
              Supprimer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Resource Form Modal ──────────────────────────────────────────────────────

function ResourceFormModal({
  mode,
  initial,
  onClose,
  onSuccess,
}: {
  mode: 'create' | 'edit';
  initial?: ResourceItem;
  onClose: () => void;
  onSuccess: (res: ResourceItem) => void;
}) {
  const [form, setForm] = useState<ResourceForm>(() => {
    if (initial) {
      return {
        title: initial.title,
        description: initial.description || '',
        resource_type: initial.resource_type,
        category: initial.category,
        external_url: initial.external_url || '',
        is_public: initial.is_public,
        version: initial.version || '1.0',
        tags: (initial.tags || []).join(', '),
      };
    }
    return EMPTY_RESOURCE_FORM;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setError('Le titre est obligatoire.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const tagsArray = form.tags
        .split(',')
        .map(t => t.trim())
        .filter(Boolean);

      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        resource_type: form.resource_type,
        category: form.category,
        external_url: form.external_url.trim() || null,
        is_public: form.is_public,
        version: form.version.trim() || '1.0',
        tags: tagsArray,
        uploaded_by: user?.id || null,
      };

      if (mode === 'edit' && initial) {
        const { data, error: updateErr } = await supabase
          .from('federation_resources')
          .update(payload)
          .eq('id', initial.id)
          .select('id, title, resource_type, category, file_name, file_size, external_url, is_public, downloads, version, description, tags, uploaded_by, created_at')
          .single();
        if (updateErr) throw updateErr;
        if (data) onSuccess(data as ResourceItem);
      } else {
        const { data, error: insertErr } = await supabase
          .from('federation_resources')
          .insert({ ...payload, downloads: 0 })
          .select('id, title, resource_type, category, file_name, file_size, external_url, is_public, downloads, version, description, tags, uploaded_by, created_at')
          .single();
        if (insertErr) throw insertErr;
        if (data) onSuccess(data as ResourceItem);
      }
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l\'enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl border border-navy-100 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${mode === 'create' ? 'from-primary to-orange-600' : 'from-blue-500 to-blue-700'} flex items-center justify-center shadow-sm`}>
              {mode === 'create' ? <Plus size={16} className="text-white" /> : <Edit2 size={16} className="text-white" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-navy-900">
                {mode === 'create' ? 'Ajouter une ressource' : 'Modifier la ressource'}
              </h2>
              <p className="text-xs text-navy-400">Bibliothèque Ressources Fédérales</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-navy-600 mb-1.5">
              <FileText size={11} className="inline mr-1" />
              Titre <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              placeholder="ex: Règlement Officiel Kyorugi 2026"
              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              required
            />
          </div>

          {/* Type + Category */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Tag size={11} className="inline mr-1" />
                Type <span className="text-red-500">*</span>
              </label>
              <select
                value={form.resource_type}
                onChange={e => setForm(f => ({ ...f, resource_type: e.target.value as ResourceForm['resource_type'] }))}
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700"
              >
                {Object.entries(RESOURCE_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Filter size={11} className="inline mr-1" />
                Catégorie <span className="text-red-500">*</span>
              </label>
              <select
                value={form.category}
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700"
              >
                {RESOURCE_CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-navy-600 mb-1.5">
              <AlignLeft size={11} className="inline mr-1" />
              Description
            </label>
            <textarea
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              placeholder="Description de la ressource…"
              rows={2}
              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            />
          </div>

          {/* External URL */}
          <div>
            <label className="block text-xs font-semibold text-navy-600 mb-1.5">
              <LinkIcon size={11} className="inline mr-1" />
              URL externe (optionnel)
            </label>
            <input
              type="url"
              value={form.external_url}
              onChange={e => setForm(f => ({ ...f, external_url: e.target.value }))}
              placeholder="https://…"
              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            />
          </div>

          {/* Version + Tags */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Star size={11} className="inline mr-1" />
                Version
              </label>
              <input
                type="text"
                value={form.version}
                onChange={e => setForm(f => ({ ...f, version: e.target.value }))}
                placeholder="ex: 1.0"
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-navy-600 mb-1.5">
                <Tag size={11} className="inline mr-1" />
                Tags (séparés par virgule)
              </label>
              <input
                type="text"
                value={form.tags}
                onChange={e => setForm(f => ({ ...f, tags: e.target.value }))}
                placeholder="ex: kyorugi, officiel"
                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>
          </div>

          {/* Visibility */}
          <div className="flex items-center gap-3 p-3 bg-navy-50 rounded-lg border border-navy-100">
            <button
              type="button"
              onClick={() => setForm(f => ({ ...f, is_public: !f.is_public }))}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${form.is_public ? 'bg-green-500' : 'bg-navy-300'}`}
            >
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform shadow ${form.is_public ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
            <div>
              <p className="text-xs font-semibold text-navy-700">
                {form.is_public ? <><Globe size={11} className="inline mr-1 text-green-600" />Ressource publique</> : <><Lock size={11} className="inline mr-1 text-navy-500" />Ressource privée</>}
              </p>
              <p className="text-xs text-navy-400">
                {form.is_public ? 'Visible par tous les utilisateurs authentifiés' : 'Visible uniquement par le staff fédéral'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-navy-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors shadow-sm disabled:opacity-60"
            >
              {saving ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Save size={14} />}
              {saving ? 'Enregistrement…' : mode === 'create' ? 'Ajouter la ressource' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Delete Resource Modal ────────────────────────────────────────────────────

function DeleteResourceModal({
  resource,
  onClose,
  onConfirm,
  loading,
}: {
  resource: ResourceItem;
  onClose: () => void;
  onConfirm: () => void;
  loading: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-navy-100 p-6 text-center">
        <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
          <Trash2 size={22} className="text-red-500" />
        </div>
        <h3 className="text-base font-bold text-navy-900 mb-1">Supprimer la ressource</h3>
        <p className="text-sm text-navy-500 mb-1">
          <span className="font-medium text-navy-700">"{resource.title}"</span>
        </p>
        <p className="text-xs text-navy-400 mb-5">Cette action est irréversible. La ressource sera définitivement supprimée.</p>
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors shadow-sm disabled:opacity-60"
          >
            {loading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Trash2 size={14} />}
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── View Resource Modal ──────────────────────────────────────────────────────

function ViewResourceModal({
  resource,
  onClose,
  onEdit,
}: {
  resource: ResourceItem;
  onClose: () => void;
  onEdit: () => void;
}) {
  const formatBytes = (bytes: number | null) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-navy-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-navy-50 flex items-center justify-center">
              {RESOURCE_TYPE_ICONS[resource.resource_type]}
            </div>
            <div>
              <h2 className="text-base font-bold text-navy-900 leading-tight">{resource.title}</h2>
              <p className="text-xs text-navy-400">{RESOURCE_TYPE_LABELS[resource.resource_type]} · v{resource.version || '1.0'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {resource.description && (
            <p className="text-sm text-navy-600 bg-navy-50 p-3 rounded-lg border border-navy-100">{resource.description}</p>
          )}

          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Catégorie', value: resource.category, icon: <Filter size={12} /> },
              { label: 'Accès', value: resource.is_public ? 'Public' : 'Privé', icon: resource.is_public ? <Globe size={12} className="text-green-600" /> : <Lock size={12} /> },
              { label: 'Téléchargements', value: resource.downloads.toLocaleString('fr-FR'), icon: <Download size={12} /> },
              { label: 'Taille', value: formatBytes(resource.file_size), icon: <FileText size={12} /> },
              { label: 'Ajouté le', value: new Date(resource.created_at).toLocaleDateString('fr-FR'), icon: <Calendar size={12} /> },
              { label: 'Fichier', value: resource.file_name || '—', icon: <Upload size={12} /> },
            ].map(item => (
              <div key={item.label} className="p-3 bg-navy-50 rounded-lg border border-navy-100">
                <div className="flex items-center gap-1.5 text-xs text-navy-400 mb-1">{item.icon}{item.label}</div>
                <p className="text-sm font-medium text-navy-700 truncate">{item.value}</p>
              </div>
            ))}
          </div>

          {(resource.tags || []).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {resource.tags.map(tag => (
                <span key={tag} className="px-2 py-0.5 bg-primary/10 text-primary rounded-full text-xs font-medium">#{tag}</span>
              ))}
            </div>
          )}

          {resource.external_url && (
            <a
              href={resource.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-primary hover:underline"
            >
              <LinkIcon size={13} />
              Ouvrir le lien externe
            </a>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-navy-100">
            <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors">
              Fermer
            </button>
            <button onClick={onEdit} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors shadow-sm">
              <Edit2 size={14} />
              Modifier
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function FederationManagementPanel() {
  const { isAuthorized, isLoading } = useSuperAdminGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('users');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  // Users state
  const [users, setUsers] = useState<UserRow[]>(FALLBACK_USERS);
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // CRUD modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [viewingUser, setViewingUser] = useState<UserRow | null>(null);
  const [deactivatingUser, setDeactivatingUser] = useState<UserRow | null>(null);
  const [deactivateLoading, setDeactivateLoading] = useState(false);

  // Competitions state
  const [competitions, setCompetitions] = useState<CompetitionRow[]>(FALLBACK_COMPETITIONS);
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [compStatusFilter, setCompStatusFilter] = useState<string>('all');

  // Templates state — now with full CRUD
  const [templates, setTemplates] = useState<EventTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templateDisciplineFilter, setTemplateDisciplineFilter] = useState<string>('all');
  const [showCreateTemplate, setShowCreateTemplate] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EventTemplate | null>(null);
  const [duplicatingTemplate, setDuplicatingTemplate] = useState<EventTemplate | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<EventTemplate | null>(null);
  const [deleteTemplateLoading, setDeleteTemplateLoading] = useState(false);

  // Resources state
  const [resources, setResources] = useState<ResourceItem[]>(FALLBACK_RESOURCES);
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [resourceTypeFilter, setResourceTypeFilter] = useState<string>('all');
  const [resourceCategoryFilter, setResourceCategoryFilter] = useState<string>('all');
  const [showCreateResource, setShowCreateResource] = useState(false);
  const [editingResource, setEditingResource] = useState<ResourceItem | null>(null);
  const [viewingResource, setViewingResource] = useState<ResourceItem | null>(null);
  const [deletingResource, setDeletingResource] = useState<ResourceItem | null>(null);
  const [deleteResourceLoading, setDeleteResourceLoading] = useState(false);

  // Reports state
  const [reports, setReports] = useState<SystemReport[]>(FALLBACK_REPORTS);

  // ─── Data fetching ──────────────────────────────────────────────────────────

  const fetchUsers = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, role, is_active, is_super_admin, created_at, tkd_code, club_id, ligue_id')
        .order('created_at', { ascending: false })
        .limit(100);
      if (!error && data && data.length > 0) setUsers(data);
    } catch { /* use fallback */ }
  }, []);

  const fetchCompetitions = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, discipline:comp_type, status, start_date:date_start, end_date:date_end, location, created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (!error && data && data.length > 0) setCompetitions(data);
    } catch { /* use fallback */ }
  }, []);

  const fetchTemplates = useCallback(async () => {
    setTemplatesLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('event_templates')
        .select('id, name, discipline, description, category_count, tatami_count, is_default, created_at, registration_deadline_days, late_registration_days, weigh_in_deadline_days')
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false });
      if (!error && data) {
        setTemplates(data as EventTemplate[]);
      } else {
        // Fallback to static data if table doesn't exist yet
        setTemplates(FALLBACK_TEMPLATES as EventTemplate[]);
      }
    } catch {
      setTemplates(FALLBACK_TEMPLATES as EventTemplate[]);
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  // ─── Resource CRUD Actions ──────────────────────────────────────────────────

  const fetchResources = useCallback(async () => {
    setResourcesLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('federation_resources')
        .select('id, title, resource_type, category, file_name, file_size, external_url, is_public, downloads, version, description, tags, uploaded_by, created_at')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      if (data && data.length > 0) setResources(data as ResourceItem[]);
    } catch {
      // fallback to static data already set
    } finally {
      setResourcesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorized) return;
    fetchUsers();
    fetchCompetitions();
    fetchTemplates();
    fetchResources();
  }, [isAuthorized, fetchUsers, fetchCompetitions, fetchTemplates, fetchResources]);

  // ─── Filtered data ──────────────────────────────────────────────────────────

  const filteredUsers = users.filter(u => {
    const matchSearch = !search ||
      (u.full_name?.toLowerCase().includes(search.toLowerCase())) ||
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      (u.tkd_code?.toLowerCase().includes(search.toLowerCase()));
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    const matchStatus = statusFilter === 'all' ||
      (statusFilter === 'active' && u.is_active) ||
      (statusFilter === 'inactive' && !u.is_active);
    return matchSearch && matchRole && matchStatus;
  });

  const filteredCompetitions = competitions.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.location?.toLowerCase().includes(search.toLowerCase()));
    const matchDisc = disciplineFilter === 'all' || c.discipline === disciplineFilter;
    const matchStatus = compStatusFilter === 'all' || c.status === compStatusFilter;
    return matchSearch && matchDisc && matchStatus;
  });

  const filteredTemplates = templates.filter(t => {
    const matchSearch = !search || t.name.toLowerCase().includes(search.toLowerCase()) || (t.description?.toLowerCase().includes(search.toLowerCase()));
    const matchDisc = templateDisciplineFilter === 'all' || t.discipline === templateDisciplineFilter;
    return matchSearch && matchDisc;
  });

  const filteredResources = resources.filter(r => {
    const matchSearch = !search || r.title.toLowerCase().includes(search.toLowerCase()) || r.category.toLowerCase().includes(search.toLowerCase()) || (r.description?.toLowerCase().includes(search.toLowerCase()));
    const matchType = resourceTypeFilter === 'all' || r.resource_type === resourceTypeFilter;
    const matchCat = resourceCategoryFilter === 'all' || r.category === resourceCategoryFilter;
    return matchSearch && matchType && matchCat;
  });

  const filteredReports = reports.filter(r =>
    !search || r.title.toLowerCase().includes(search.toLowerCase()) || r.period.toLowerCase().includes(search.toLowerCase())
  );

  // ─── User CRUD Actions ──────────────────────────────────────────────────────

  const handleUserAdded = (newUser: UserRow) => {
    setUsers(prev => [newUser, ...prev.filter(u => u.id !== newUser.id)]);
    setShowAddModal(false);
    addToast({ type: 'success', message: `Utilisateur "${newUser.full_name || newUser.email}" créé avec succès` });
  };

  const handleUserEdited = (updated: UserRow) => {
    setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
    setEditingUser(null);
    setViewingUser(null);
    addToast({ type: 'success', message: `Profil de "${updated.full_name || updated.email}" mis à jour` });
  };

  const handleToggleUserStatus = async () => {
    if (!deactivatingUser) return;
    setDeactivateLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('user_profiles')
        .update({ is_active: !deactivatingUser.is_active })
        .eq('id', deactivatingUser.id);
      if (error) throw error;
      setUsers(prev => prev.map(u => u.id === deactivatingUser.id ? { ...u, is_active: !deactivatingUser.is_active } : u));
      addToast({ type: 'success', message: `Utilisateur ${!deactivatingUser.is_active ? 'activé' : 'désactivé'} avec succès` });
      setDeactivatingUser(null);
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour du statut' });
    } finally {
      setDeactivateLoading(false);
    }
  };

  // ─── Template CRUD Actions ──────────────────────────────────────────────────

  const handleTemplateCreated = (tpl: EventTemplate) => {
    setTemplates(prev => [tpl, ...prev]);
    setShowCreateTemplate(false);
    addToast({ type: 'success', message: `Modèle "${tpl.name}" créé avec succès` });
  };

  const handleTemplateEdited = (tpl: EventTemplate) => {
    setTemplates(prev => prev.map(t => t.id === tpl.id ? tpl : t));
    setEditingTemplate(null);
    addToast({ type: 'success', message: `Modèle "${tpl.name}" mis à jour` });
  };

  const handleTemplateDuplicated = (tpl: EventTemplate) => {
    setTemplates(prev => [tpl, ...prev]);
    setDuplicatingTemplate(null);
    addToast({ type: 'success', message: `Modèle dupliqué : "${tpl.name}"` });
  };

  const handleDeleteTemplate = async () => {
    if (!deletingTemplate) return;
    setDeleteTemplateLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('event_templates')
        .delete()
        .eq('id', deletingTemplate.id);
      if (error) throw error;
      setTemplates(prev => prev.filter(t => t.id !== deletingTemplate.id));
      addToast({ type: 'success', message: `Modèle "${deletingTemplate.name}" supprimé` });
      setDeletingTemplate(null);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors de la suppression' });
    } finally {
      setDeleteTemplateLoading(false);
    }
  };

  const handleGenerateReport = (reportType: string) => {
    addToast({ type: 'success', message: `Génération du rapport ${reportType} lancée…` });
  };

  const handleDownloadResource = (res: ResourceItem) => {
    if (res.external_url) {
      window.open(res.external_url, '_blank');
    } else {
      addToast({ type: 'success', message: `Téléchargement de "${res.title}" démarré` });
    }
  };

  const handleResourceCreated = (res: ResourceItem) => {
    setResources(prev => [res, ...prev]);
    setShowCreateResource(false);
    addToast({ type: 'success', message: `Ressource "${res.title}" ajoutée avec succès` });
  };

  const handleResourceEdited = (res: ResourceItem) => {
    setResources(prev => prev.map(r => r.id === res.id ? res : r));
    setEditingResource(null);
    setViewingResource(null);
    addToast({ type: 'success', message: `Ressource "${res.title}" mise à jour` });
  };

  const handleDeleteResource = async () => {
    if (!deletingResource) return;
    setDeleteResourceLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('federation_resources')
        .delete()
        .eq('id', deletingResource.id);
      if (error) throw error;
      setResources(prev => prev.filter(r => r.id !== deletingResource.id));
      addToast({ type: 'success', message: `Ressource "${deletingResource.title}" supprimée` });
      setDeletingResource(null);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors de la suppression' });
    } finally {
      setDeleteResourceLoading(false);
    }
  };

  // ─── Guard ──────────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-navy-500 font-medium">Chargement du panneau admin…</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Modals — Users */}
      {showAddModal && (
        <AddUserModal
          onClose={() => setShowAddModal(false)}
          onSuccess={handleUserAdded}
        />
      )}
      {editingUser && (
        <EditUserModal
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSuccess={handleUserEdited}
        />
      )}
      {viewingUser && !editingUser && (
        <ViewUserModal
          user={viewingUser}
          onClose={() => setViewingUser(null)}
          onEdit={() => { setEditingUser(viewingUser); setViewingUser(null); }}
        />
      )}
      {deactivatingUser && (
        <DeactivateConfirmModal
          user={deactivatingUser}
          onClose={() => setDeactivatingUser(null)}
          onConfirm={handleToggleUserStatus}
          loading={deactivateLoading}
        />
      )}

      {/* Modals — Templates */}
      {showCreateTemplate && (
        <TemplateFormModal
          mode="create"
          onClose={() => setShowCreateTemplate(false)}
          onSuccess={handleTemplateCreated}
        />
      )}
      {editingTemplate && (
        <TemplateFormModal
          mode="edit"
          initial={editingTemplate}
          onClose={() => setEditingTemplate(null)}
          onSuccess={handleTemplateEdited}
        />
      )}
      {duplicatingTemplate && (
        <TemplateFormModal
          mode="duplicate"
          initial={duplicatingTemplate}
          onClose={() => setDuplicatingTemplate(null)}
          onSuccess={handleTemplateDuplicated}
        />
      )}
      {deletingTemplate && (
        <DeleteTemplateModal
          template={deletingTemplate}
          onClose={() => setDeletingTemplate(null)}
          onConfirm={handleDeleteTemplate}
          loading={deleteTemplateLoading}
        />
      )}

      {/* Modals — Resources */}
      {showCreateResource && (
        <ResourceFormModal
          mode="create"
          onClose={() => setShowCreateResource(false)}
          onSuccess={handleResourceCreated}
        />
      )}
      {editingResource && (
        <ResourceFormModal
          mode="edit"
          initial={editingResource}
          onClose={() => setEditingResource(null)}
          onSuccess={handleResourceEdited}
        />
      )}
      {viewingResource && !editingResource && (
        <ViewResourceModal
          resource={viewingResource}
          onClose={() => setViewingResource(null)}
          onEdit={() => { setEditingResource(viewingResource); setViewingResource(null); }}
        />
      )}
      {deletingResource && (
        <DeleteResourceModal
          resource={deletingResource}
          onClose={() => setDeletingResource(null)}
          onConfirm={handleDeleteResource}
          loading={deleteResourceLoading}
        />
      )}

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-orange-600 flex items-center justify-center shadow-sm">
                <Crown size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-bold text-navy-900">Panneau Admin Fédéral</h1>
            </div>
            <p className="text-sm text-navy-500">Gestion centralisée — Utilisateurs, Compétitions, Modèles, Ressources & Rapports</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { fetchUsers(); fetchCompetitions(); fetchTemplates(); fetchResources(); addToast({ type: 'success', message: 'Données actualisées' }); }}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-navy-600 bg-white border border-navy-200 rounded-lg hover:bg-navy-50 transition-colors"
            >
              <RefreshCw size={14} />
              Actualiser
            </button>
            <button className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors shadow-sm">
              <Download size={14} />
              Exporter
            </button>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {KPI_CARDS.map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 p-4 shadow-sm">
              <div className="flex items-start justify-between mb-2">
                <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center`}>
                  <kpi.icon size={18} className={kpi.color} />
                </div>
              </div>
              <p className="text-2xl font-bold text-navy-900">{kpi.value}</p>
              <p className="text-xs font-medium text-navy-600 mt-0.5">{kpi.label}</p>
              <p className="text-xs text-navy-400 mt-0.5">{kpi.sub}</p>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="bg-white rounded-xl border border-navy-100 shadow-sm overflow-hidden">
          {/* Tab bar */}
          <div className="border-b border-navy-100 overflow-x-auto">
            <div className="flex min-w-max">
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => { setActiveTab(tab.key); setSearch(''); }}
                  className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                    activeTab === tab.key
                      ? 'border-primary text-primary bg-orange-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab content */}
          <div className="p-5">
            {/* ── Search & Filters bar ── */}
            <div className="flex flex-col sm:flex-row gap-3 mb-5">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder={
                    activeTab === 'users' ? 'Rechercher par nom, email ou code TKD…' :
                    activeTab === 'competitions' ? 'Rechercher une compétition…' :
                    activeTab === 'templates' ? 'Rechercher un modèle…' :
                    activeTab === 'resources'? 'Rechercher une ressource…' : 'Rechercher un rapport…'
                  }
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-navy-50/50"
                />
              </div>

              {/* Contextual filters */}
              {activeTab === 'users' && (
                <>
                  <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700">
                    <option value="all">Tous les rôles</option>
                    {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700">
                    <option value="all">Tous les statuts</option>
                    <option value="active">Actif</option>
                    <option value="inactive">Inactif</option>
                  </select>
                </>
              )}

              {activeTab === 'competitions' && (
                <>
                  <select value={disciplineFilter} onChange={e => setDisciplineFilter(e.target.value)} className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700">
                    <option value="all">Toutes disciplines</option>
                    <option value="kyorugi">Kyorugi</option>
                    <option value="poomsae">Poomsae</option>
                    <option value="casse">Cassé</option>
                  </select>
                  <select value={compStatusFilter} onChange={e => setCompStatusFilter(e.target.value)} className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700">
                    <option value="all">Tous les statuts</option>
                    {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </>
              )}

              {activeTab === 'templates' && (
                <>
                  <select value={templateDisciplineFilter} onChange={e => setTemplateDisciplineFilter(e.target.value)} className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700">
                    <option value="all">Toutes disciplines</option>
                    <option value="kyorugi">Kyorugi</option>
                    <option value="poomsae">Poomsae</option>
                    <option value="casse">Cassé</option>
                    <option value="multi">Multi</option>
                  </select>
                  <button
                    onClick={() => setShowCreateTemplate(true)}
                    className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors shadow-sm whitespace-nowrap"
                  >
                    <Plus size={14} />
                    Nouveau modèle
                  </button>
                </>
              )}

              {activeTab === 'resources' && (
                <>
                  <select value={resourceTypeFilter} onChange={e => setResourceTypeFilter(e.target.value)} className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700">
                    <option value="all">Tous les types</option>
                    <option value="document">Document</option>
                    <option value="guide">Guide</option>
                    <option value="regulation">Règlement</option>
                    <option value="form">Formulaire</option>
                    <option value="template">Modèle</option>
                    <option value="video">Vidéo</option>
                  </select>
                  <select value={resourceCategoryFilter} onChange={e => setResourceCategoryFilter(e.target.value)} className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700">
                    <option value="all">Toutes catégories</option>
                    {RESOURCE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <button
                    onClick={() => setShowCreateResource(true)}
                    className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors shadow-sm whitespace-nowrap"
                  >
                    <Plus size={14} />
                    Ajouter ressource
                  </button>
                </>
              )}

              {activeTab === 'reports' && (
                <button className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors shadow-sm whitespace-nowrap">
                  <Plus size={14} />
                  Générer rapport
                </button>
              )}
            </div>

            {/* ══════════════════════════════════════════════════════════════ */}
            {/* TAB: USERS & ROLES */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'users' && (
              <div>
                {/* Stats bar */}
                <div className="flex flex-wrap items-center gap-3 mb-4">
                  <div className="flex items-center gap-2">
                    <p className="text-sm text-navy-500">{filteredUsers.length} utilisateur{filteredUsers.length !== 1 ? 's' : ''} trouvé{filteredUsers.length !== 1 ? 's' : ''}</p>
                    <span className="text-navy-200">·</span>
                    <span className="text-xs text-green-600 font-medium">{users.filter(u => u.is_active).length} actifs</span>
                    <span className="text-navy-200">·</span>
                    <span className="text-xs text-red-500 font-medium">{users.filter(u => !u.is_active).length} inactifs</span>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    {Object.entries(ROLE_LABELS).slice(0, 4).map(([k]) => {
                      const count = users.filter(u => u.role === k).length;
                      if (count === 0) return null;
                      return (
                        <button
                          key={k}
                          onClick={() => setRoleFilter(roleFilter === k ? 'all' : k)}
                          className={`hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-all ${
                            roleFilter === k ? ROLE_COLORS[k] + ' ring-2 ring-offset-1 ring-current' : ROLE_COLORS[k]
                          }`}
                        >
                          {count} {ROLE_LABELS[k]}
                        </button>
                      );
                    })}
                    <button
                      onClick={() => setShowAddModal(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors shadow-sm"
                    >
                      <Plus size={12} />
                      Ajouter un utilisateur
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-navy-100">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50 border-b border-navy-100">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Utilisateur</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Rôle</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide hidden md:table-cell">Code TKD</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide hidden lg:table-cell">Inscription</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Statut</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-navy-50/50 transition-colors group">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary/20 to-orange-100 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                                {(u.full_name || u.email).charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <p className="font-medium text-navy-800 text-sm leading-tight">
                                  {u.full_name || '—'}
                                  {u.is_super_admin && <Crown size={11} className="inline ml-1 text-amber-500" />}
                                </p>
                                <p className="text-xs text-navy-400">{u.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${ROLE_COLORS[u.role] || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                              {ROLE_LABELS[u.role] || u.role}
                            </span>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <span className="text-xs font-mono text-navy-500">{u.tkd_code || '—'}</span>
                          </td>
                          <td className="px-4 py-3 hidden lg:table-cell">
                            <span className="text-xs text-navy-400">{new Date(u.created_at).toLocaleDateString('fr-FR')}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${u.is_active ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                              {u.is_active ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
                              {u.is_active ? 'Actif' : 'Inactif'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => setViewingUser(u)}
                                className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors"
                                title="Voir le profil"
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                onClick={() => setEditingUser(u)}
                                className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors"
                                title="Modifier"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => setDeactivatingUser(u)}
                                className={`p-1.5 rounded-lg transition-colors ${u.is_active ? 'hover:bg-red-50 text-navy-400 hover:text-red-600' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}
                                title={u.is_active ? 'Désactiver' : 'Réactiver'}
                              >
                                {u.is_active ? <UserX size={14} /> : <UserCheck size={14} />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {filteredUsers.length === 0 && (
                    <div className="py-12 text-center">
                      <Users size={32} className="mx-auto text-navy-200 mb-2" />
                      <p className="text-sm text-navy-400">Aucun utilisateur trouvé</p>
                      <button
                        onClick={() => setShowAddModal(true)}
                        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-primary bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors"
                      >
                        <Plus size={12} />
                        Ajouter le premier utilisateur
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════ */}
            {/* TAB: COMPETITION LIFECYCLE */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'competitions' && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm text-navy-500">{filteredCompetitions.length} compétition{filteredCompetitions.length !== 1 ? 's' : ''}</p>
                  <Link href="/federation-competition-creation" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors">
                    <Plus size={12} />
                    Nouvelle compétition
                  </Link>
                </div>

                {/* Lifecycle pipeline summary */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-5">
                  {Object.entries(STATUS_LABELS).map(([key, label]) => {
                    const count = competitions.filter(c => c.status === key).length;
                    return (
                      <button
                        key={key}
                        onClick={() => setCompStatusFilter(compStatusFilter === key ? 'all' : key)}
                        className={`flex flex-col items-center gap-1 p-2.5 rounded-lg border text-center transition-all ${
                          compStatusFilter === key ? 'ring-2 ring-primary border-primary/30 bg-orange-50' : 'border-navy-100 bg-white hover:bg-navy-50'
                        }`}
                      >
                        <span className={`text-lg font-bold ${count > 0 ? 'text-navy-800' : 'text-navy-300'}`}>{count}</span>
                        <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full border ${STATUS_COLORS[key]}`}>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  {filteredCompetitions.map((comp) => (
                    <div key={comp.id} className="flex items-center gap-4 p-4 bg-white rounded-xl border border-navy-100 hover:border-primary/30 hover:shadow-sm transition-all">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${DISCIPLINE_COLORS[comp.discipline] || 'bg-gray-50 text-gray-600'}`}>
                        <Trophy size={18} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-navy-800 text-sm truncate">{comp.name}</p>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${STATUS_COLORS[comp.status] || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                            {STATUS_LABELS[comp.status] || comp.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-navy-400 flex-wrap">
                          <span className={`font-medium capitalize ${DISCIPLINE_COLORS[comp.discipline]?.split(' ')[1] || 'text-gray-600'}`}>{comp.discipline}</span>
                          {comp.location && <span>📍 {comp.location}</span>}
                          {comp.start_date && <span>📅 {new Date(comp.start_date).toLocaleDateString('fr-FR')}</span>}
                          {comp.registration_count !== undefined && <span>👥 {comp.registration_count} inscrits</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
                          <Eye size={14} />
                        </button>
                        <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
                          <Edit2 size={14} />
                        </button>
                        <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
                          <Settings size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {filteredCompetitions.length === 0 && (
                    <div className="py-12 text-center">
                      <Trophy size={32} className="mx-auto text-navy-200 mb-2" />
                      <p className="text-sm text-navy-400">Aucune compétition trouvée</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════ */}
            {/* TAB: EVENT TEMPLATES — FULL CRUD */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'templates' && (
              <div>
                {/* Stats bar */}
                <div className="flex flex-wrap items-center gap-3 mb-4">
                  <p className="text-sm text-navy-500">
                    {filteredTemplates.length} modèle{filteredTemplates.length !== 1 ? 's' : ''} disponible{filteredTemplates.length !== 1 ? 's' : ''}
                  </p>
                  <div className="flex items-center gap-2 ml-auto">
                    {/* Discipline quick-filters */}
                    {(['kyorugi', 'poomsae', 'casse', 'multi'] as const).map(disc => {
                      const count = templates.filter(t => t.discipline === disc).length;
                      if (count === 0) return null;
                      return (
                        <button
                          key={disc}
                          onClick={() => setTemplateDisciplineFilter(templateDisciplineFilter === disc ? 'all' : disc)}
                          className={`hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-all ${
                            templateDisciplineFilter === disc
                              ? DISCIPLINE_COLORS[disc] + ' ring-2 ring-offset-1 ring-current'
                              : DISCIPLINE_COLORS[disc]
                          }`}
                        >
                          {count} {disc.charAt(0).toUpperCase() + disc.slice(1)}
                        </button>
                      );
                    })}
                    <span className="text-xs text-navy-400 hidden sm:inline">
                      {templates.filter(t => t.is_default).length} par défaut
                    </span>
                  </div>
                </div>

                {templatesLoading ? (
                  <div className="py-12 text-center">
                    <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Chargement des modèles…</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredTemplates.map((tpl) => (
                      <div key={tpl.id} className="bg-white rounded-xl border border-navy-100 p-5 hover:border-primary/30 hover:shadow-sm transition-all group">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${DISCIPLINE_COLORS[tpl.discipline] || 'bg-gray-50 text-gray-600'}`}>
                              <Layers size={18} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-semibold text-navy-800 text-sm">{tpl.name}</p>
                                {tpl.is_default && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                                    <Star size={9} />
                                    Défaut
                                  </span>
                                )}
                              </div>
                              <p className={`text-xs font-medium capitalize mt-0.5 ${DISCIPLINE_COLORS[tpl.discipline]?.split(' ')[1] || 'text-gray-600'}`}>{tpl.discipline}</p>
                            </div>
                          </div>
                          {/* Action buttons */}
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => setDuplicatingTemplate(tpl)}
                              className="p-1.5 rounded-lg hover:bg-purple-50 text-navy-400 hover:text-purple-600 transition-colors"
                              title="Dupliquer"
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              onClick={() => setEditingTemplate(tpl)}
                              className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors"
                              title="Modifier"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              onClick={() => setDeletingTemplate(tpl)}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors"
                              title="Supprimer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {tpl.description && (
                          <p className="text-xs text-navy-500 mb-3 leading-relaxed line-clamp-2">{tpl.description}</p>
                        )}

                        {/* Preset stats */}
                        <div className="flex items-center gap-4 py-3 border-t border-navy-50">
                          <div className="flex items-center gap-1.5 text-xs text-navy-500">
                            <Tag size={11} className="text-navy-400" />
                            <span>{tpl.category_count} catégories</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-navy-500">
                            <Target size={11} className="text-navy-400" />
                            <span>{tpl.tatami_count} tatamis</span>
                          </div>
                          {tpl.registration_deadline_days != null && (
                            <div className="flex items-center gap-1.5 text-xs text-navy-500">
                              <Calendar size={11} className="text-navy-400" />
                              <span>J-{tpl.registration_deadline_days}</span>
                            </div>
                          )}
                          <button
                            onClick={() => setDuplicatingTemplate(tpl)}
                            className="ml-auto flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-primary bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors"
                          >
                            <Zap size={11} />
                            Utiliser
                          </button>
                        </div>

                        {/* Deadline config pills */}
                        {(tpl.registration_deadline_days != null || tpl.late_registration_days != null || tpl.weigh_in_deadline_days != null) && (
                          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-navy-50">
                            {tpl.registration_deadline_days != null && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-blue-50 text-blue-700 border border-blue-100">
                                <Clock size={9} />
                                Inscriptions J-{tpl.registration_deadline_days}
                              </span>
                            )}
                            {tpl.late_registration_days != null && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-amber-50 text-amber-700 border border-amber-100">
                                <Clock size={9} />
                                Tardif J-{tpl.late_registration_days}
                              </span>
                            )}
                            {tpl.weigh_in_deadline_days != null && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-green-50 text-green-700 border border-green-100">
                                <Clock size={9} />
                                Pesée J-{tpl.weigh_in_deadline_days}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}

                    {/* Empty state */}
                    {filteredTemplates.length === 0 && !templatesLoading && (
                      <div className="col-span-2 py-12 text-center">
                        <Layers size={32} className="mx-auto text-navy-200 mb-2" />
                        <p className="text-sm text-navy-400 mb-3">Aucun modèle trouvé</p>
                        <button
                          onClick={() => setShowCreateTemplate(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-primary bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors"
                        >
                          <Plus size={12} />
                          Créer le premier modèle
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════ */}
            {/* TAB: RESOURCE LIBRARY */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'resources' && (
              <div>
                {/* Stats bar */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-4">
                    <p className="text-sm text-navy-500">
                      {resourcesLoading ? 'Chargement…' : `${filteredResources.length} ressource${filteredResources.length !== 1 ? 's' : ''}`}
                    </p>
                    <div className="hidden sm:flex items-center gap-2">
                      {(['document','guide','regulation','form','template'] as const).map(type => {
                        const count = resources.filter(r => r.resource_type === type).length;
                        if (!count) return null;
                        return (
                          <button
                            key={type}
                            onClick={() => setResourceTypeFilter(resourceTypeFilter === type ? 'all' : type)}
                            className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${resourceTypeFilter === type ? 'bg-primary/10 text-primary border-primary/30' : 'bg-navy-50 text-navy-500 border-navy-200 hover:bg-navy-100'}`}
                          >
                            {RESOURCE_TYPE_ICONS[type]}
                            {RESOURCE_TYPE_LABELS[type]} ({count})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    onClick={() => setShowCreateResource(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-primary bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors border border-orange-200"
                  >
                    <Plus size={12} />
                    Ajouter
                  </button>
                </div>

                {resourcesLoading ? (
                  <div className="py-12 text-center">
                    <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Chargement des ressources…</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-navy-100">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-navy-50 border-b border-navy-100">
                          <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Ressource</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide hidden sm:table-cell">Catégorie</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide hidden md:table-cell">Version</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide hidden lg:table-cell">Téléchargements</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Accès</th>
                          <th className="text-right px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {filteredResources.map((res) => (
                          <tr key={res.id} className="hover:bg-navy-50/50 transition-colors group">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-navy-50 flex items-center justify-center shrink-0 group-hover:bg-white transition-colors border border-navy-100">
                                  {RESOURCE_TYPE_ICONS[res.resource_type]}
                                </div>
                                <div>
                                  <p className="font-medium text-navy-800 text-sm leading-tight">{res.title}</p>
                                  <p className="text-xs text-navy-400">{RESOURCE_TYPE_LABELS[res.resource_type]}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 hidden sm:table-cell">
                              <span className="text-xs text-navy-600 bg-navy-50 px-2 py-0.5 rounded-full border border-navy-100">{res.category}</span>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              <span className="text-xs text-navy-500 font-mono bg-navy-50 px-1.5 py-0.5 rounded">v{res.version || '1.0'}</span>
                            </td>
                            <td className="px-4 py-3 hidden lg:table-cell">
                              <div className="flex items-center gap-1 text-xs text-navy-500">
                                <Download size={11} className="text-navy-400" />
                                {res.downloads.toLocaleString('fr-FR')}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${res.is_public ? 'bg-green-50 text-green-700' : 'bg-slate-50 text-slate-600'}`}>
                                {res.is_public ? <Globe size={10} /> : <Lock size={10} />}
                                {res.is_public ? 'Public' : 'Privé'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  onClick={() => setViewingResource(res)}
                                  className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors"
                                  title="Voir les détails"
                                >
                                  <Eye size={14} />
                                </button>
                                <button
                                  onClick={() => handleDownloadResource(res)}
                                  className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors"
                                  title="Télécharger / Ouvrir"
                                >
                                  <Download size={14} />
                                </button>
                                <button
                                  onClick={() => setEditingResource(res)}
                                  className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors"
                                  title="Modifier"
                                >
                                  <Edit2 size={14} />
                                </button>
                                <button
                                  onClick={() => setDeletingResource(res)}
                                  className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors"
                                  title="Supprimer"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {filteredResources.length === 0 && (
                      <div className="py-12 text-center">
                        <BookOpen size={32} className="mx-auto text-navy-200 mb-2" />
                        <p className="text-sm text-navy-500 font-medium mb-1">Aucune ressource trouvée</p>
                        <p className="text-xs text-navy-400 mb-3">Ajoutez des documents, guides ou modèles de compétition</p>
                        <button
                          onClick={() => setShowCreateResource(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-primary bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors"
                        >
                          <Plus size={12} />
                          Ajouter la première ressource
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════ */}
            {/* TAB: SYSTEM REPORTS */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'reports' && (
              <div>
                {/* Quick generate buttons */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-5">
                  {[
                    { key: 'users', label: 'Utilisateurs', icon: Users, color: 'text-blue-600 bg-blue-50 border-blue-200' },
                    { key: 'competitions', label: 'Compétitions', icon: Trophy, color: 'text-orange-600 bg-orange-50 border-orange-200' },
                    { key: 'finance', label: 'Finance', icon: TrendingUp, color: 'text-green-600 bg-green-50 border-green-200' },
                    { key: 'grades', label: 'Grades', icon: Award, color: 'text-purple-600 bg-purple-50 border-purple-200' },
                    { key: 'activity', label: 'Activité', icon: Activity, color: 'text-slate-600 bg-slate-50 border-slate-200' },
                  ].map((rt) => (
                    <button
                      key={rt.key}
                      onClick={() => handleGenerateReport(rt.label)}
                      className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-center hover:shadow-sm transition-all ${rt.color}`}
                    >
                      <rt.icon size={18} />
                      <span className="text-xs font-medium">{rt.label}</span>
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {filteredReports.map((report) => (
                    <div key={report.id} className="flex items-center gap-4 p-4 bg-white rounded-xl border border-navy-100 hover:border-primary/30 hover:shadow-sm transition-all">
                      <div className="w-9 h-9 rounded-lg bg-navy-50 flex items-center justify-center shrink-0">
                        {REPORT_TYPE_ICONS[report.type]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-navy-800 text-sm truncate">{report.title}</p>
                        <div className="flex items-center gap-3 mt-0.5 text-xs text-navy-400">
                          <span>📅 {new Date(report.generated_at).toLocaleDateString('fr-FR')}</span>
                          <span>📊 {report.period}</span>
                          {report.size !== '—' && <span>💾 {report.size}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                          report.status === 'ready' ? 'bg-green-50 text-green-700' :
                          report.status === 'generating'? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-600'
                        }`}>
                          {report.status === 'ready' ? <CheckCircle2 size={10} /> :
                           report.status === 'generating' ? <Clock size={10} /> :
                           <XCircle size={10} />}
                          {report.status === 'ready' ? 'Prêt' : report.status === 'generating' ? 'En cours' : 'Échec'}
                        </span>
                        {report.status === 'ready' && (
                          <button
                                                      onClick={() => handleDownloadResource({ title: report.title, id: report.id, resource_type: 'document', category: 'Rapports', file_name: null, file_size: null, external_url: null, is_public: false, downloads: 0, version: null, description: null, tags: [], uploaded_by: null, created_at: report.generated_at })}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-primary bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors"
                          >
                            <Download size={11} />
                            Télécharger
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {filteredReports.length === 0 && (
                    <div className="py-12 text-center">
                      <BarChart2 size={32} className="mx-auto text-navy-200 mb-2" />
                      <p className="text-sm text-navy-400">Aucun rapport trouvé</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
