'use client';
import React, { useState } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';
import { Users, ShieldCheck, Trophy, Settings2, Plus, Edit3, Trash2, Save, Search, ChevronDown, ChevronUp, Check, X, AlertCircle, Lock, Unlock, Copy, UserPlus, Crown, Zap, Globe, Clock, Weight, Layers, Tag, BarChart2, Bell,  } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'users' | 'roles' | 'templates' | 'system';

interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'active' | 'suspended' | 'pending';
  lastLogin: string;
  club?: string;
  ligue?: string;
  createdAt: string;
}

interface RolePermission {
  id: string;
  role: string;
  label: string;
  color: string;
  bgColor: string;
  description: string;
  permissions: Record<string, boolean>;
  userCount: number;
}

interface CompetitionTemplate {
  id: string;
  name: string;
  discipline: 'Kyorugi' | 'Poomsae' | 'Cassé';
  categories: string[];
  weightClasses?: string[];
  forms?: string[];
  ageGroups: string[];
  scoringSystem: string;
  duration: string;
  status: 'active' | 'draft' | 'archived';
  usageCount: number;
}

interface SystemSetting {
  key: string;
  label: string;
  description: string;
  type: 'toggle' | 'select' | 'text' | 'number';
  value: string | boolean | number;
  options?: string[];
  category: string;
  sensitive?: boolean;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_USERS: UserRecord[] = [
  { id: 'u1', name: 'Amadou Diallo', email: 'amadou.diallo@fftda.sn', role: 'federation', status: 'active', lastLogin: '2026-05-08', createdAt: '2025-01-15', ligue: 'Ligue Dakar' },
  { id: 'u2', name: 'Fatou Ndiaye', email: 'fatou.ndiaye@ligue-thies.sn', role: 'ligue', status: 'active', lastLogin: '2026-05-07', createdAt: '2025-03-10', ligue: 'Ligue Thiès' },
  { id: 'u3', name: 'Ibrahima Sow', email: 'ibrahima.sow@club-dakar.sn', role: 'club', status: 'active', lastLogin: '2026-05-06', createdAt: '2025-02-20', club: 'Club Dakar TKD' },
  { id: 'u4', name: 'Mariama Balde', email: 'mariama.balde@coach.sn', role: 'coach', status: 'active', lastLogin: '2026-05-05', createdAt: '2025-04-01', club: 'Club Ziguinchor' },
  { id: 'u5', name: 'Ousmane Faye', email: 'ousmane.faye@arbitre.sn', role: 'arbitre', status: 'suspended', lastLogin: '2026-04-20', createdAt: '2025-01-30' },
  { id: 'u6', name: 'Aissatou Camara', email: 'aissatou.camara@athlete.sn', role: 'athlete', status: 'active', lastLogin: '2026-05-08', createdAt: '2025-05-12', club: 'Club Saint-Louis' },
  { id: 'u7', name: 'Moussa Diop', email: 'moussa.diop@ligue-kaolack.sn', role: 'ligue', status: 'pending', lastLogin: '—', createdAt: '2026-05-01', ligue: 'Ligue Kaolack' },
  { id: 'u8', name: 'Rokhaya Mbaye', email: 'rokhaya.mbaye@maitre.sn', role: 'maitre', status: 'active', lastLogin: '2026-05-04', createdAt: '2025-06-18' },
];

const PERMISSION_KEYS = [
  { key: 'canAccessAdminGroup', label: 'Accès Admin' },
  { key: 'canAccessCompetitionAdmin', label: 'Admin Compétitions' },
  { key: 'canAccessUserManagement', label: 'Gestion Utilisateurs' },
  { key: 'canAccessFinance', label: 'Accès Finance' },
  { key: 'canAccessAuditLogs', label: 'Journaux Audit' },
  { key: 'canApproveAthletes', label: 'Approuver Athlètes' },
  { key: 'canCreateCompetitions', label: 'Créer Compétitions' },
  { key: 'canEditCompetitions', label: 'Modifier Compétitions' },
  { key: 'canDeleteRecords', label: 'Supprimer Données' },
  { key: 'canExportData', label: 'Exporter Données' },
  { key: 'canManageRoles', label: 'Gérer Rôles' },
  { key: 'canManageStaff', label: 'Gérer Staff' },
  { key: 'canManageClubs', label: 'Gérer Clubs' },
  { key: 'canViewAuditLog', label: 'Voir Audit' },
  { key: 'canSendMessages', label: 'Envoyer Messages' },
  { key: 'canScoreMatches', label: 'Scorer Matchs' },
  { key: 'canRegisterForCompetitions', label: 'S\'inscrire Compétitions' },
  { key: 'canManageBelts', label: 'Gérer Ceintures' },
  { key: 'canViewFinancials', label: 'Voir Finances' },
  { key: 'canManageFormations', label: 'Gérer Formations' },
];

const MOCK_ROLES: RolePermission[] = [
  {
    id: 'r1', role: 'super_admin', label: 'Super Administrateur', color: 'text-red-700', bgColor: 'bg-red-50 border-red-200',
    description: 'Accès complet à toutes les fonctionnalités du système', userCount: 2,
    permissions: { canAccessAdminGroup: true, canAccessCompetitionAdmin: true, canAccessUserManagement: true, canAccessFinance: true, canAccessAuditLogs: true, canApproveAthletes: true, canCreateCompetitions: true, canEditCompetitions: true, canDeleteRecords: true, canExportData: true, canManageRoles: true, canManageStaff: true, canManageClubs: true, canViewAuditLog: true, canSendMessages: true, canScoreMatches: true, canRegisterForCompetitions: true, canManageBelts: true, canViewFinancials: true, canManageFormations: true },
  },
  {
    id: 'r2', role: 'federation', label: 'Fédération', color: 'text-blue-700', bgColor: 'bg-blue-50 border-blue-200',
    description: 'Gestion complète de la fédération nationale', userCount: 8,
    permissions: { canAccessAdminGroup: true, canAccessCompetitionAdmin: true, canAccessUserManagement: true, canAccessFinance: true, canAccessAuditLogs: true, canApproveAthletes: true, canCreateCompetitions: true, canEditCompetitions: true, canDeleteRecords: false, canExportData: true, canManageRoles: false, canManageStaff: true, canManageClubs: true, canViewAuditLog: true, canSendMessages: true, canScoreMatches: false, canRegisterForCompetitions: true, canManageBelts: true, canViewFinancials: true, canManageFormations: true },
  },
  {
    id: 'r3', role: 'ligue', label: 'Ligue', color: 'text-purple-700', bgColor: 'bg-purple-50 border-purple-200',
    description: 'Administration des ligues régionales', userCount: 14,
    permissions: { canAccessAdminGroup: true, canAccessCompetitionAdmin: true, canAccessUserManagement: false, canAccessFinance: true, canAccessAuditLogs: false, canApproveAthletes: true, canCreateCompetitions: true, canEditCompetitions: true, canDeleteRecords: false, canExportData: true, canManageRoles: false, canManageStaff: false, canManageClubs: true, canViewAuditLog: false, canSendMessages: true, canScoreMatches: false, canRegisterForCompetitions: true, canManageBelts: true, canViewFinancials: true, canManageFormations: true },
  },
  {
    id: 'r4', role: 'club', label: 'Club', color: 'text-teal-700', bgColor: 'bg-teal-50 border-teal-200',
    description: 'Gestion des clubs affiliés', userCount: 47,
    permissions: { canAccessAdminGroup: false, canAccessCompetitionAdmin: false, canAccessUserManagement: false, canAccessFinance: true, canAccessAuditLogs: false, canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false, canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false, canManageClubs: true, canViewAuditLog: false, canSendMessages: true, canScoreMatches: false, canRegisterForCompetitions: true, canManageBelts: false, canViewFinancials: true, canManageFormations: false },
  },
  {
    id: 'r5', role: 'coach', label: 'Coach', color: 'text-yellow-700', bgColor: 'bg-yellow-50 border-yellow-200',
    description: 'Encadrement des athlètes et suivi des performances', userCount: 63,
    permissions: { canAccessAdminGroup: false, canAccessCompetitionAdmin: false, canAccessUserManagement: false, canAccessFinance: false, canAccessAuditLogs: false, canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false, canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false, canManageClubs: false, canViewAuditLog: false, canSendMessages: true, canScoreMatches: false, canRegisterForCompetitions: true, canManageBelts: false, canViewFinancials: false, canManageFormations: false },
  },
  {
    id: 'r6', role: 'arbitre', label: 'Arbitre', color: 'text-amber-700', bgColor: 'bg-amber-50 border-amber-200',
    description: 'Arbitrage et scoring des compétitions', userCount: 28,
    permissions: { canAccessAdminGroup: false, canAccessCompetitionAdmin: false, canAccessUserManagement: false, canAccessFinance: false, canAccessAuditLogs: false, canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false, canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false, canManageClubs: false, canViewAuditLog: false, canSendMessages: true, canScoreMatches: true, canRegisterForCompetitions: false, canManageBelts: false, canViewFinancials: false, canManageFormations: false },
  },
];

const MOCK_TEMPLATES: CompetitionTemplate[] = [
  {
    id: 't1', name: 'Kyorugi — Championnat National', discipline: 'Kyorugi',
    categories: ['Cadet', 'Junior', 'Senior', 'Vétéran'],
    weightClasses: ['-49kg', '-54kg', '-58kg', '-63kg', '-68kg', '-74kg', '-80kg', '-87kg', '+87kg'],
    ageGroups: ['14-17 ans', '15-17 ans', '18-30 ans', '30+ ans'],
    scoringSystem: 'PSS Daedo', duration: '3 × 2 min', status: 'active', usageCount: 12,
  },
  {
    id: 't2', name: 'Poomsae — Compétition Régionale', discipline: 'Poomsae',
    categories: ['Individuel', 'Paire', 'Équipe'],
    forms: ['Taegeuk 1-8', 'Koryo', 'Keumgang', 'Taebaek', 'Pyongwon', 'Sipjin', 'Jitae', 'Cheonkwon', 'Hansu', 'Ilyeo'],
    ageGroups: ['Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'],
    scoringSystem: 'Notation 10 points', duration: '—', status: 'active', usageCount: 8,
  },
  {
    id: 't3', name: 'Cassé — Démonstration Technique', discipline: 'Cassé',
    categories: ['Cassé de Puissance', 'Cassé de Vitesse', 'Cassé Artistique'],
    ageGroups: ['Cadet', 'Junior', 'Senior'],
    scoringSystem: 'Jury 5 juges', duration: '—', status: 'active', usageCount: 5,
  },
  {
    id: 't4', name: 'Kyorugi — Open International', discipline: 'Kyorugi',
    categories: ['Junior', 'Senior'],
    weightClasses: ['-49kg', '-54kg', '-58kg', '-63kg', '-68kg', '-74kg', '-80kg', '+80kg'],
    ageGroups: ['15-17 ans', '18+ ans'],
    scoringSystem: 'PSS KPNP', duration: '3 × 2 min', status: 'draft', usageCount: 0,
  },
  {
    id: 't5', name: 'Poomsae — Championnat Sénégal', discipline: 'Poomsae',
    categories: ['Individuel Masculin', 'Individuel Féminin', 'Mixte'],
    forms: ['Taegeuk 1-8', 'Koryo', 'Keumgang'],
    ageGroups: ['Cadet', 'Junior', 'Senior'],
    scoringSystem: 'Notation 10 points', duration: '—', status: 'archived', usageCount: 3,
  },
];

const SYSTEM_SETTINGS: SystemSetting[] = [
  { key: 'registration_open', label: 'Inscriptions ouvertes', description: 'Autoriser les nouvelles inscriptions d\'athlètes', type: 'toggle', value: true, category: 'Inscriptions' },
  { key: 'auto_approve_athletes', label: 'Approbation automatique', description: 'Approuver automatiquement les nouvelles inscriptions athlètes', type: 'toggle', value: false, category: 'Inscriptions' },
  { key: 'registration_deadline_days', label: 'Délai avant clôture (jours)', description: 'Nombre de jours avant la compétition pour fermer les inscriptions', type: 'number', value: 7, category: 'Inscriptions' },
  { key: 'max_athletes_per_club', label: 'Max athlètes par club', description: 'Nombre maximum d\'athlètes par club par compétition', type: 'number', value: 50, category: 'Inscriptions' },
  { key: 'competition_notifications', label: 'Notifications compétitions', description: 'Envoyer des notifications automatiques pour les compétitions', type: 'toggle', value: true, category: 'Notifications' },
  { key: 'email_results', label: 'Email résultats', description: 'Envoyer les résultats par email après chaque compétition', type: 'toggle', value: true, category: 'Notifications' },
  { key: 'sms_alerts', label: 'Alertes SMS', description: 'Activer les alertes SMS pour les événements critiques', type: 'toggle', value: false, category: 'Notifications' },
  { key: 'default_language', label: 'Langue par défaut', description: 'Langue d\'interface par défaut pour les nouveaux utilisateurs', type: 'select', value: 'Français', options: ['Français', 'English', 'Wolof'], category: 'Système' },
  { key: 'timezone', label: 'Fuseau horaire', description: 'Fuseau horaire de la fédération', type: 'select', value: 'Africa/Dakar', options: ['Africa/Dakar', 'Europe/Paris', 'UTC'], category: 'Système' },
  { key: 'session_timeout', label: 'Expiration session (min)', description: 'Durée d\'inactivité avant déconnexion automatique', type: 'number', value: 60, category: 'Sécurité' },
  { key: 'two_factor_required', label: '2FA obligatoire', description: 'Exiger l\'authentification à deux facteurs pour les admins', type: 'toggle', value: false, category: 'Sécurité' },
  { key: 'password_min_length', label: 'Longueur min. mot de passe', description: 'Nombre minimum de caractères pour les mots de passe', type: 'number', value: 8, category: 'Sécurité' },
  { key: 'public_results', label: 'Résultats publics', description: 'Rendre les résultats de compétition accessibles au public', type: 'toggle', value: true, category: 'Visibilité' },
  { key: 'public_rankings', label: 'Classements publics', description: 'Afficher les classements sur le portail public', type: 'toggle', value: true, category: 'Visibilité' },
  { key: 'athlete_profiles_public', label: 'Profils athlètes publics', description: 'Permettre la consultation des profils athlètes sans connexion', type: 'toggle', value: false, category: 'Visibilité' },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, string> = {
    active: 'bg-green-100 text-green-700 border-green-200',
    suspended: 'bg-red-100 text-red-700 border-red-200',
    pending: 'bg-amber-100 text-amber-700 border-amber-200',
    draft: 'bg-slate-100 text-slate-600 border-slate-200',
    archived: 'bg-gray-100 text-gray-500 border-gray-200',
  };
  const labels: Record<string, string> = {
    active: 'Actif', suspended: 'Suspendu', pending: 'En attente', draft: 'Brouillon', archived: 'Archivé',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${map[status] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
      {labels[status] ?? status}
    </span>
  );
};

const RoleBadge = ({ role }: { role: string }) => {
  const map: Record<string, string> = {
    super_admin: 'bg-red-100 text-red-700',
    federation: 'bg-blue-100 text-blue-700',
    ligue: 'bg-purple-100 text-purple-700',
    club: 'bg-teal-100 text-teal-700',
    coach: 'bg-yellow-100 text-yellow-700',
    arbitre: 'bg-amber-100 text-amber-700',
    maitre: 'bg-rose-100 text-rose-700',
    athlete: 'bg-green-100 text-green-700',
  };
  const labels: Record<string, string> = {
    super_admin: 'Super Admin', federation: 'Fédération', ligue: 'Ligue', club: 'Club',
    coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${map[role] ?? 'bg-slate-100 text-slate-600'}`}>
      {labels[role] ?? role}
    </span>
  );
};

const DisciplineBadge = ({ discipline }: { discipline: string }) => {
  const map: Record<string, string> = {
    Kyorugi: 'bg-red-100 text-red-700',
    Poomsae: 'bg-blue-100 text-blue-700',
    Cassé: 'bg-amber-100 text-amber-700',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${map[discipline] ?? 'bg-slate-100 text-slate-600'}`}>
      {discipline}
    </span>
  );
};

// ─── Tab: User Management ─────────────────────────────────────────────────────

function UserManagementTab() {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const { addToast } = useToast();

  const filtered = MOCK_USERS.filter((u) => {
    const matchSearch = u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase());
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    const matchStatus = statusFilter === 'all' || u.status === statusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  const stats = {
    total: MOCK_USERS.length,
    active: MOCK_USERS.filter((u) => u.status === 'active').length,
    suspended: MOCK_USERS.filter((u) => u.status === 'suspended').length,
    pending: MOCK_USERS.filter((u) => u.status === 'pending').length,
  };

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Utilisateurs', value: stats.total, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Actifs', value: stats.active, icon: Check, color: 'text-green-600', bg: 'bg-green-50' },
          { label: 'Suspendus', value: stats.suspended, icon: Lock, color: 'text-red-600', bg: 'bg-red-50' },
          { label: 'En attente', value: stats.pending, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center flex-shrink-0`}>
              <kpi.icon className={`w-5 h-5 ${kpi.color}`} />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{kpi.value}</p>
              <p className="text-xs text-slate-500">{kpi.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex flex-col sm:flex-row gap-3 flex-1">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher un utilisateur..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les rôles</option>
              <option value="federation">Fédération</option>
              <option value="ligue">Ligue</option>
              <option value="club">Club</option>
              <option value="coach">Coach</option>
              <option value="arbitre">Arbitre</option>
              <option value="athlete">Athlète</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les statuts</option>
              <option value="active">Actif</option>
              <option value="suspended">Suspendu</option>
              <option value="pending">En attente</option>
            </select>
          </div>
          <button
            onClick={() => addToast('Fonctionnalité d\'invitation disponible prochainement', 'info')}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            Inviter un utilisateur
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Utilisateur</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Rôle</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden md:table-cell">Organisation</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600">Statut</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden lg:table-cell">Dernière connexion</th>
                <th className="text-right px-4 py-3 font-semibold text-slate-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                        {user.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                      </div>
                      <div>
                        <p className="font-medium text-slate-800">{user.name}</p>
                        <p className="text-xs text-slate-500">{user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3"><RoleBadge role={user.role} /></td>
                  <td className="px-4 py-3 hidden md:table-cell text-slate-600 text-xs">{user.ligue ?? user.club ?? '—'}</td>
                  <td className="px-4 py-3"><StatusBadge status={user.status} /></td>
                  <td className="px-4 py-3 hidden lg:table-cell text-slate-500 text-xs">{user.lastLogin}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => addToast(`Modification de ${user.name}`, 'info')}
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Modifier"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => addToast(user.status === 'suspended' ? `${user.name} réactivé` : `${user.name} suspendu`, user.status === 'suspended' ? 'success' : 'warning')}
                        className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                        title={user.status === 'suspended' ? 'Réactiver' : 'Suspendre'}
                      >
                        {user.status === 'suspended' ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                      </button>
                      <button
                        onClick={() => addToast(`Suppression de ${user.name} annulée`, 'error')}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Supprimer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="text-center py-12 text-slate-400">
              <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm">Aucun utilisateur trouvé</p>
            </div>
          )}
        </div>
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 text-xs text-slate-500">
          {filtered.length} utilisateur{filtered.length !== 1 ? 's' : ''} affiché{filtered.length !== 1 ? 's' : ''}
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Role Permissions ────────────────────────────────────────────────────

function RolePermissionsTab() {
  const [expandedRole, setExpandedRole] = useState<string | null>('r2');
  const [localRoles, setLocalRoles] = useState<RolePermission[]>(MOCK_ROLES);
  const { addToast } = useToast();

  const togglePermission = (roleId: string, permKey: string) => {
    setLocalRoles((prev) =>
      prev.map((r) =>
        r.id === roleId && !r.role.includes('super_admin')
          ? { ...r, permissions: { ...r.permissions, [permKey]: !r.permissions[permKey] } }
          : r
      )
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3">
        <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-amber-800">Matrice des permissions</p>
          <p className="text-xs text-amber-700 mt-0.5">Les modifications des permissions prennent effet immédiatement. Le rôle Super Administrateur ne peut pas être modifié.</p>
        </div>
      </div>

      {localRoles.map((role) => (
        <div key={role.id} className={`bg-white rounded-xl border-2 ${role.bgColor} overflow-hidden`}>
          <button
            className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50/50 transition-colors"
            onClick={() => setExpandedRole(expandedRole === role.id ? null : role.id)}
          >
            <div className="flex items-center gap-4">
              <div className={`w-10 h-10 rounded-lg ${role.bgColor} flex items-center justify-center`}>
                <Crown className={`w-5 h-5 ${role.color}`} />
              </div>
              <div className="text-left">
                <div className="flex items-center gap-2">
                  <span className={`font-semibold text-sm ${role.color}`}>{role.label}</span>
                  {role.role === 'super_admin' && (
                    <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-medium">Système</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{role.description}</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right hidden sm:block">
                <p className="text-sm font-semibold text-slate-700">{role.userCount}</p>
                <p className="text-xs text-slate-400">utilisateurs</p>
              </div>
              <div className="text-xs text-slate-500">
                {Object.values(role.permissions).filter(Boolean).length}/{Object.values(role.permissions).length} permissions
              </div>
              {expandedRole === role.id ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </div>
          </button>

          {expandedRole === role.id && (
            <div className="border-t border-slate-100 px-5 py-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {PERMISSION_KEYS.map((perm) => {
                  const isEnabled = role.permissions[perm.key] ?? false;
                  const isLocked = role.role === 'super_admin';
                  return (
                    <button
                      key={perm.key}
                      onClick={() => !isLocked && togglePermission(role.id, perm.key)}
                      disabled={isLocked}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all text-left ${
                        isEnabled
                          ? 'bg-green-50 border-green-200 text-green-700' :'bg-slate-50 border-slate-200 text-slate-500'
                      } ${isLocked ? 'opacity-60 cursor-not-allowed' : 'hover:opacity-80 cursor-pointer'}`}
                    >
                      {isEnabled ? (
                        <Check className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />
                      ) : (
                        <X className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      )}
                      {perm.label}
                    </button>
                  );
                })}
              </div>
              {!role.role.includes('super_admin') && (
                <div className="mt-4 flex justify-end">
                  <button
                    onClick={() => addToast(`Permissions du rôle "${role.label}" sauvegardées`, 'success')}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    <Save className="w-4 h-4" />
                    Sauvegarder
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Tab: Competition Templates ───────────────────────────────────────────────

function CompetitionTemplatesTab() {
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const { addToast } = useToast();

  const filtered = MOCK_TEMPLATES.filter((t) => {
    const matchDiscipline = disciplineFilter === 'all' || t.discipline === disciplineFilter;
    const matchStatus = statusFilter === 'all' || t.status === statusFilter;
    return matchDiscipline && matchStatus;
  });

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex gap-3">
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Toutes disciplines</option>
              <option value="Kyorugi">Kyorugi</option>
              <option value="Poomsae">Poomsae</option>
              <option value="Cassé">Cassé</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tous les statuts</option>
              <option value="active">Actif</option>
              <option value="draft">Brouillon</option>
              <option value="archived">Archivé</option>
            </select>
          </div>
          <button
            onClick={() => addToast('Création de modèle disponible prochainement', 'info')}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nouveau modèle
          </button>
        </div>
      </div>

      {/* Templates Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((template) => (
          <div key={template.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-md transition-shadow">
            <div className="p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <DisciplineBadge discipline={template.discipline} />
                    <StatusBadge status={template.status} />
                  </div>
                  <h3 className="font-semibold text-slate-800 text-sm mt-2">{template.name}</h3>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => addToast(`Modèle "${template.name}" dupliqué`, 'success')}
                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    title="Dupliquer"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => addToast(`Modification du modèle "${template.name}"`, 'info')}
                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    title="Modifier"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => addToast(`Suppression annulée`, 'error')}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Supprimer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex items-start gap-2">
                  <Tag className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                  <div>
                    <span className="font-medium text-slate-700">Catégories: </span>
                    {template.categories.join(', ')}
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Users className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                  <div>
                    <span className="font-medium text-slate-700">Groupes d'âge: </span>
                    {template.ageGroups.join(', ')}
                  </div>
                </div>
                {template.weightClasses && (
                  <div className="flex items-start gap-2">
                    <Weight className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <span className="font-medium text-slate-700">Poids: </span>
                      {template.weightClasses.join(', ')}
                    </div>
                  </div>
                )}
                {template.forms && (
                  <div className="flex items-start gap-2">
                    <Layers className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <span className="font-medium text-slate-700">Formes: </span>
                      {template.forms.slice(0, 4).join(', ')}{template.forms.length > 4 ? ` +${template.forms.length - 4}` : ''}
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-4 pt-1">
                  <div className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-medium text-slate-700">Scoring: </span>{template.scoringSystem}
                  </div>
                  {template.duration !== '—' && (
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      {template.duration}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                <BarChart2 className="w-3.5 h-3.5 inline mr-1" />
                Utilisé {template.usageCount} fois
              </span>
              <button
                onClick={() => addToast(`Modèle "${template.name}" appliqué`, 'success')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors"
              >
                Utiliser ce modèle →
              </button>
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="bg-white rounded-xl border border-slate-200 py-16 text-center text-slate-400">
          <Trophy className="w-10 h-10 mx-auto mb-2 opacity-40" />
          <p className="text-sm">Aucun modèle trouvé</p>
        </div>
      )}
    </div>
  );
}

// ─── Tab: System Configuration ────────────────────────────────────────────────

function SystemConfigTab() {
  const [settings, setSettings] = useState<SystemSetting[]>(SYSTEM_SETTINGS);
  const { addToast } = useToast();

  const categories = [...new Set(settings.map((s) => s.category))];

  const updateSetting = (key: string, value: string | boolean | number) => {
    setSettings((prev) => prev.map((s) => (s.key === key ? { ...s, value } : s)));
  };

  return (
    <div className="space-y-6">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex gap-3">
        <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-blue-800">Configuration système</p>
          <p className="text-xs text-blue-700 mt-0.5">Ces paramètres affectent l'ensemble de la plateforme. Toute modification est journalisée dans le journal d'audit.</p>
        </div>
      </div>

      {categories.map((category) => {
        const categorySettings = settings.filter((s) => s.category === category);
        const categoryIcons: Record<string, React.ReactNode> = {
          Inscriptions: <UserPlus className="w-4 h-4 text-teal-600" />,
          Notifications: <Bell className="w-4 h-4 text-amber-600" />,
          Système: <Settings2 className="w-4 h-4 text-slate-600" />,
          Sécurité: <ShieldCheck className="w-4 h-4 text-red-600" />,
          Visibilité: <Globe className="w-4 h-4 text-blue-600" />,
        };
        return (
          <div key={category} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
              {categoryIcons[category]}
              <h3 className="font-semibold text-slate-700 text-sm">{category}</h3>
            </div>
            <div className="divide-y divide-slate-100">
              {categorySettings.map((setting) => (
                <div key={setting.key} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800">{setting.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{setting.description}</p>
                  </div>
                  <div className="flex-shrink-0">
                    {setting.type === 'toggle' && (
                      <button
                        onClick={() => updateSetting(setting.key, !setting.value)}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                          setting.value ? 'bg-blue-600' : 'bg-slate-200'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            setting.value ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    )}
                    {setting.type === 'select' && (
                      <select
                        value={setting.value as string}
                        onChange={(e) => updateSetting(setting.key, e.target.value)}
                        className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {setting.options?.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    )}
                    {setting.type === 'number' && (
                      <input
                        type="number"
                        value={setting.value as number}
                        onChange={(e) => updateSetting(setting.key, parseInt(e.target.value, 10))}
                        className="w-20 text-sm border border-slate-200 rounded-lg px-3 py-1.5 text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                    {setting.type === 'text' && (
                      <input
                        type="text"
                        value={setting.value as string}
                        onChange={(e) => updateSetting(setting.key, e.target.value)}
                        className="w-48 text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      <div className="flex justify-end">
        <button
          onClick={() => addToast('Configuration système sauvegardée avec succès', 'success')}
          className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Save className="w-4 h-4" />
          Sauvegarder la configuration
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationSettingsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('users');
  const { role, isSuperAdmin } = useAuth();
  const permissions = getPermissions(role, isSuperAdmin);
  const { toasts, addToast, removeToast } = useToast();

  if (!permissions.canAccessAdminGroup) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center">
            <ShieldCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-slate-700">Accès restreint</h2>
            <p className="text-sm text-slate-500 mt-1">Vous n'avez pas les permissions nécessaires pour accéder à cette page.</p>
          </div>
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: React.ReactNode; description: string }[] = [
    { id: 'users', label: 'Gestion Utilisateurs', icon: <Users className="w-4 h-4" />, description: 'Comptes, statuts et invitations' },
    { id: 'roles', label: 'Permissions & Rôles', icon: <ShieldCheck className="w-4 h-4" />, description: 'Matrice des droits d\'accès' },
    { id: 'templates', label: 'Modèles Compétitions', icon: <Trophy className="w-4 h-4" />, description: 'Disciplines, catégories, formats' },
    { id: 'system', label: 'Configuration Système', icon: <Settings2 className="w-4 h-4" />, description: 'Paramètres globaux de la plateforme' },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center">
              <Settings2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Paramètres Fédération</h1>
              <p className="text-sm text-slate-500">Gestion centralisée des utilisateurs, rôles, modèles et configuration système</p>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="bg-white rounded-xl border border-slate-200 p-1.5 mb-6 flex flex-col sm:flex-row gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 flex items-center gap-2.5 px-4 py-3 rounded-lg text-sm font-medium transition-all text-left ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <span className={activeTab === tab.id ? 'text-white' : 'text-slate-400'}>{tab.icon}</span>
              <div>
                <div className="font-semibold leading-tight">{tab.label}</div>
                <div className={`text-xs leading-tight mt-0.5 hidden lg:block ${activeTab === tab.id ? 'text-slate-300' : 'text-slate-400'}`}>
                  {tab.description}
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'users' && <UserManagementTab />}
        {activeTab === 'roles' && <RolePermissionsTab />}
        {activeTab === 'templates' && <CompetitionTemplatesTab />}
        {activeTab === 'system' && <SystemConfigTab />}
      </div>
    </div>
  );
}
