'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import { Users, Shield, Trophy, BookOpen, BarChart2, Search, RefreshCw, Download, Plus, Edit2, Trash2, Eye, CheckCircle2, XCircle, Clock, FileText, Settings, Star, TrendingUp, Globe, Lock, Tag, Activity, Award, UserCheck, UserX, Crown, Layers, Target, Zap,  } from 'lucide-react';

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

interface EventTemplate {
  id: string;
  name: string;
  discipline: string;
  category_count: number;
  tatami_count: number;
  is_default: boolean;
  created_at: string;
  description: string | null;
}

interface ResourceItem {
  id: string;
  title: string;
  type: 'document' | 'video' | 'form' | 'guide' | 'regulation';
  category: string;
  url: string | null;
  file_size: string | null;
  downloads: number;
  created_at: string;
  is_public: boolean;
}

interface SystemReport {
  id: string;
  title: string;
  type: 'users' | 'competitions' | 'finance' | 'grades' | 'activity';
  generated_at: string;
  period: string;
  status: 'ready' | 'generating' | 'failed';
  size: string;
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
  { id: '1', title: 'Règlement Officiel Kyorugi 2026', type: 'regulation', category: 'Réglements', url: null, file_size: '2.4 MB', downloads: 1247, created_at: '2026-01-15', is_public: true },
  { id: '2', title: 'Guide Arbitrage Poomsae', type: 'guide', category: 'Formation', url: null, file_size: '5.1 MB', downloads: 834, created_at: '2026-02-01', is_public: true },
  { id: '3', title: 'Formulaire Inscription Compétition', type: 'form', category: 'Formulaires', url: null, file_size: '0.3 MB', downloads: 2156, created_at: '2026-01-01', is_public: true },
  { id: '4', title: 'Vidéo Formation Juges Cassé', type: 'video', category: 'Formation', url: null, file_size: '145 MB', downloads: 312, created_at: '2026-03-10', is_public: false },
  { id: '5', title: 'Charte Fédérale 2026', type: 'document', category: 'Gouvernance', url: null, file_size: '1.8 MB', downloads: 567, created_at: '2026-01-01', is_public: true },
  { id: '6', title: 'Protocole Médical Compétitions', type: 'document', category: 'Médical', url: null, file_size: '0.9 MB', downloads: 423, created_at: '2026-04-01', is_public: false },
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
  federation: 'Fédération',
  ligue:      'Ligue',
  club:       'Club',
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

  // Competitions state
  const [competitions, setCompetitions] = useState<CompetitionRow[]>(FALLBACK_COMPETITIONS);
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [compStatusFilter, setCompStatusFilter] = useState<string>('all');

  // Templates state
  const [templates, setTemplates] = useState<EventTemplate[]>(FALLBACK_TEMPLATES);

  // Resources state
  const [resources, setResources] = useState<ResourceItem[]>(FALLBACK_RESOURCES);
  const [resourceTypeFilter, setResourceTypeFilter] = useState<string>('all');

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
        .select('id, name, discipline, status, start_date, end_date, location, created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (!error && data && data.length > 0) setCompetitions(data);
    } catch { /* use fallback */ }
  }, []);

  useEffect(() => {
    if (!isAuthorized) return;
    fetchUsers();
    fetchCompetitions();
  }, [isAuthorized, fetchUsers, fetchCompetitions]);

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

  const filteredTemplates = templates.filter(t =>
    !search || t.name.toLowerCase().includes(search.toLowerCase()) || (t.description?.toLowerCase().includes(search.toLowerCase()))
  );

  const filteredResources = resources.filter(r => {
    const matchSearch = !search || r.title.toLowerCase().includes(search.toLowerCase()) || r.category.toLowerCase().includes(search.toLowerCase());
    const matchType = resourceTypeFilter === 'all' || r.type === resourceTypeFilter;
    return matchSearch && matchType;
  });

  const filteredReports = reports.filter(r =>
    !search || r.title.toLowerCase().includes(search.toLowerCase()) || r.period.toLowerCase().includes(search.toLowerCase())
  );

  // ─── Actions ────────────────────────────────────────────────────────────────

  const handleToggleUserStatus = async (userId: string, currentStatus: boolean) => {
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('user_profiles')
        .update({ is_active: !currentStatus })
        .eq('id', userId);
      if (error) throw error;
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_active: !currentStatus } : u));
      addToast({ type: 'success', message: `Utilisateur ${!currentStatus ? 'activé' : 'désactivé'} avec succès` });
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la mise à jour du statut' });
    }
  };

  const handleGenerateReport = (reportType: string) => {
    addToast({ type: 'success', message: `Génération du rapport ${reportType} lancée…` });
  };

  const handleDownloadResource = (title: string) => {
    addToast({ type: 'success', message: `Téléchargement de "${title}" démarré` });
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
              onClick={() => { fetchUsers(); fetchCompetitions(); addToast({ type: 'success', message: 'Données actualisées' }); }}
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

              {activeTab === 'resources' && (
                <select value={resourceTypeFilter} onChange={e => setResourceTypeFilter(e.target.value)} className="px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white text-navy-700">
                  <option value="all">Tous les types</option>
                  <option value="document">Document</option>
                  <option value="video">Vidéo</option>
                  <option value="form">Formulaire</option>
                  <option value="guide">Guide</option>
                  <option value="regulation">Règlement</option>
                </select>
              )}

              {(activeTab === 'templates' || activeTab === 'resources' || activeTab === 'reports') && (
                <button className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors shadow-sm whitespace-nowrap">
                  <Plus size={14} />
                  {activeTab === 'templates' ? 'Nouveau modèle' : activeTab === 'resources' ? 'Ajouter ressource' : 'Générer rapport'}
                </button>
              )}
            </div>

            {/* ══════════════════════════════════════════════════════════════ */}
            {/* TAB: USERS & ROLES */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'users' && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm text-navy-500">{filteredUsers.length} utilisateur{filteredUsers.length !== 1 ? 's' : ''} trouvé{filteredUsers.length !== 1 ? 's' : ''}</p>
                  <button className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary rounded-lg hover:bg-primary-600 transition-colors">
                    <Plus size={12} />
                    Inviter un utilisateur
                  </button>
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
                      {filteredUsers.map((user) => (
                        <tr key={user.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary/20 to-orange-100 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                                {(user.full_name || user.email).charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <p className="font-medium text-navy-800 text-sm leading-tight">
                                  {user.full_name || '—'}
                                  {user.is_super_admin && <Crown size={11} className="inline ml-1 text-amber-500" />}
                                </p>
                                <p className="text-xs text-navy-400">{user.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${ROLE_COLORS[user.role] || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                              {ROLE_LABELS[user.role] || user.role}
                            </span>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <span className="text-xs font-mono text-navy-500">{user.tkd_code || '—'}</span>
                          </td>
                          <td className="px-4 py-3 hidden lg:table-cell">
                            <span className="text-xs text-navy-400">{new Date(user.created_at).toLocaleDateString('fr-FR')}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${user.is_active ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                              {user.is_active ? <CheckCircle2 size={10} /> : <XCircle size={10} />}
                              {user.is_active ? 'Actif' : 'Inactif'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors" title="Voir le profil">
                                <Eye size={14} />
                              </button>
                              <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors" title="Modifier">
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => handleToggleUserStatus(user.id, user.is_active)}
                                className={`p-1.5 rounded-lg transition-colors ${user.is_active ? 'hover:bg-red-50 text-navy-400 hover:text-red-600' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}
                                title={user.is_active ? 'Désactiver' : 'Activer'}
                              >
                                {user.is_active ? <UserX size={14} /> : <UserCheck size={14} />}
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
            {/* TAB: EVENT TEMPLATES */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'templates' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm text-navy-500">{filteredTemplates.length} modèle{filteredTemplates.length !== 1 ? 's' : ''} disponible{filteredTemplates.length !== 1 ? 's' : ''}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredTemplates.map((tpl) => (
                    <div key={tpl.id} className="bg-white rounded-xl border border-navy-100 p-5 hover:border-primary/30 hover:shadow-sm transition-all">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${DISCIPLINE_COLORS[tpl.discipline] || 'bg-gray-50 text-gray-600'}`}>
                            <Layers size={18} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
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
                        <div className="flex items-center gap-1">
                          <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
                            <Edit2 size={13} />
                          </button>
                          <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      {tpl.description && (
                        <p className="text-xs text-navy-500 mb-3 leading-relaxed">{tpl.description}</p>
                      )}
                      <div className="flex items-center gap-4 pt-3 border-t border-navy-50">
                        <div className="flex items-center gap-1.5 text-xs text-navy-500">
                          <Tag size={11} className="text-navy-400" />
                          <span>{tpl.category_count} catégories</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-navy-500">
                          <Target size={11} className="text-navy-400" />
                          <span>{tpl.tatami_count} tatamis</span>
                        </div>
                        <button className="ml-auto flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-primary bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors">
                          <Zap size={11} />
                          Utiliser
                        </button>
                      </div>
                    </div>
                  ))}
                  {filteredTemplates.length === 0 && (
                    <div className="col-span-2 py-12 text-center">
                      <Layers size={32} className="mx-auto text-navy-200 mb-2" />
                      <p className="text-sm text-navy-400">Aucun modèle trouvé</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════════ */}
            {/* TAB: RESOURCE LIBRARY */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {activeTab === 'resources' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm text-navy-500">{filteredResources.length} ressource{filteredResources.length !== 1 ? 's' : ''}</p>
                </div>
                <div className="overflow-x-auto rounded-lg border border-navy-100">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-navy-50 border-b border-navy-100">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Ressource</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide hidden sm:table-cell">Catégorie</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide hidden md:table-cell">Taille</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide hidden lg:table-cell">Téléchargements</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Accès</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-navy-500 uppercase tracking-wide">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredResources.map((res) => (
                        <tr key={res.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-navy-50 flex items-center justify-center shrink-0">
                                {RESOURCE_TYPE_ICONS[res.type]}
                              </div>
                              <div>
                                <p className="font-medium text-navy-800 text-sm leading-tight">{res.title}</p>
                                <p className="text-xs text-navy-400 capitalize">{res.type}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 hidden sm:table-cell">
                            <span className="text-xs text-navy-600 bg-navy-50 px-2 py-0.5 rounded-full">{res.category}</span>
                          </td>
                          <td className="px-4 py-3 hidden md:table-cell">
                            <span className="text-xs text-navy-500 font-mono">{res.file_size || '—'}</span>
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
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => handleDownloadResource(res.title)}
                                className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors"
                                title="Télécharger"
                              >
                                <Download size={14} />
                              </button>
                              <button className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors" title="Modifier">
                                <Edit2 size={14} />
                              </button>
                              <button className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-600 transition-colors" title="Supprimer">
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
                      <p className="text-sm text-navy-400">Aucune ressource trouvée</p>
                    </div>
                  )}
                </div>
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
                            onClick={() => handleDownloadResource(report.title)}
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
