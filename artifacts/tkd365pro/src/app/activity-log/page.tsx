'use client';
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import {
  Search, Filter, ChevronDown, X, Eye, Clock, User, Tag, Database,
  Shield, Trophy, GraduationCap, Users, Settings, Bell, FileText,
  CheckCircle, AlertCircle, Info, AlertTriangle, ChevronRight, Download, RefreshCw
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface ActivityEntry {
  id: string;
  timestamp: string;
  user: string;
  userRole: string;
  userAvatar: string;
  actionType: ActionType;
  entity: EntityType;
  entityName: string;
  entityId: string;
  description: string;
  status: 'success' | 'warning' | 'error' | 'info';
  ipAddress: string;
  details: Record<string, string | number | boolean>;
  changes?: { field: string; from: string; to: string }[];
}

type ActionType = 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'login' | 'export' | 'assign' | 'archive';
type EntityType = 'athlete' | 'competition' | 'grade' | 'member' | 'club' | 'formation' | 'designation' | 'user' | 'setting';

// ─── Mock Data (fallback) ─────────────────────────────────────────────────────
const MOCK_LOGS: ActivityEntry[] = [
  {
    id: 'log-001', timestamp: '2026-04-06T10:42:15Z',
    user: 'Karim Mansouri', userRole: 'Fédération', userAvatar: 'KM',
    actionType: 'approve', entity: 'grade', entityName: 'Passage Ceinture Noire 1er Dan', entityId: 'GRD-2026-0412',
    description: 'Approbation du passage de grade pour 12 athlètes du Club Étoile de Tunis.',
    status: 'success', ipAddress: '196.203.12.44',
    details: { 'Athlètes concernés': 12, 'Club': 'Étoile de Tunis', 'Discipline': 'Kyorugi', 'Saison': '2025–2026' },
    changes: [{ field: 'Statut', from: 'En attente', to: 'Approuvé' }]
  },
  {
    id: 'log-002', timestamp: '2026-04-06T09:18:03Z',
    user: 'Sonia Trabelsi', userRole: 'Ligue', userAvatar: 'ST',
    actionType: 'create', entity: 'competition', entityName: 'Championnat Régional Kyorugi U18', entityId: 'COMP-2026-0089',
    description: 'Création d\'une nouvelle compétition régionale Kyorugi pour la catégorie U18.',
    status: 'success', ipAddress: '41.228.55.17',
    details: { 'Catégorie': 'U18', 'Discipline': 'Kyorugi', 'Lieu': 'Salle Omnisports Sfax', 'Date': '2026-05-14' },
    changes: []
  },
  {
    id: 'log-003', timestamp: '2026-04-06T08:55:47Z',
    user: 'Ahmed Belhaj', userRole: 'Club', userAvatar: 'AB',
    actionType: 'update', entity: 'athlete', entityName: 'Yassine Khelifi', entityId: 'ATH-2024-1103',
    description: 'Mise à jour du profil athlète — modification du poids de compétition.',
    status: 'info', ipAddress: '197.15.88.201',
    details: { 'Club': 'Club Avenir Sousse', 'Licence': 'LIC-2024-1103' },
    changes: [{ field: 'Poids', from: '68 kg', to: '74 kg' }, { field: 'Catégorie', from: '-68 kg', to: '-74 kg' }]
  },
  {
    id: 'log-004', timestamp: '2026-04-05T17:30:22Z',
    user: 'Nadia Hamdi', userRole: 'Fédération', userAvatar: 'NH',
    actionType: 'export', entity: 'athlete', entityName: 'Liste Athlètes Actifs', entityId: 'EXP-2026-0041',
    description: 'Export CSV de la liste complète des athlètes actifs (saison 2025–2026).',
    status: 'success', ipAddress: '196.203.12.44',
    details: { 'Format': 'CSV', 'Enregistrements': 1247, 'Filtres': 'Statut: Actif, Saison: 2025–2026' },
  },
  {
    id: 'log-005', timestamp: '2026-04-05T15:12:09Z',
    user: 'Mehdi Chaabane', userRole: 'Arbitre', userAvatar: 'MC',
    actionType: 'login', entity: 'user', entityName: 'Mehdi Chaabane', entityId: 'USR-0088',
    description: 'Connexion réussie à la plateforme depuis un nouvel appareil.',
    status: 'warning', ipAddress: '41.229.100.5',
    details: { 'Navigateur': 'Chrome 124', 'OS': 'Windows 11', 'Appareil': 'Nouveau' },
  },
  {
    id: 'log-006', timestamp: '2026-04-05T14:05:33Z',
    user: 'Karim Mansouri', userRole: 'Fédération', userAvatar: 'KM',
    actionType: 'assign', entity: 'designation', entityName: 'Désignation Arbitre — Finale Poomsae', entityId: 'DES-2026-0217',
    description: 'Désignation de 3 arbitres pour la finale nationale Poomsae.',
    status: 'success', ipAddress: '196.203.12.44',
    details: { 'Arbitres désignés': 3, 'Compétition': 'Finale Nationale Poomsae', 'Date': '2026-04-20' },
    changes: [{ field: 'Statut désignation', from: 'Ouverte', to: 'Confirmée' }]
  },
  {
    id: 'log-007', timestamp: '2026-04-05T11:48:55Z',
    user: 'Rim Bouazizi', userRole: 'Ligue', userAvatar: 'RB',
    actionType: 'reject', entity: 'formation', entityName: 'Formation Coach Niveau 2 — Ligue Sud', entityId: 'FORM-2026-0034',
    description: 'Rejet de la demande d\'inscription à la formation — quota atteint.',
    status: 'error', ipAddress: '197.28.44.12',
    details: { 'Motif': 'Quota atteint (20/20)', 'Formation': 'Coach Niveau 2', 'Ligue': 'Ligue Sud' },
    changes: [{ field: 'Statut inscription', from: 'En attente', to: 'Rejeté' }]
  },
  {
    id: 'log-008', timestamp: '2026-04-05T10:22:18Z',
    user: 'Sonia Trabelsi', userRole: 'Ligue', userAvatar: 'ST',
    actionType: 'update', entity: 'club', entityName: 'Club Avenir Sousse', entityId: 'CLB-0044',
    description: 'Mise à jour des informations de contact du club.',
    status: 'info', ipAddress: '41.228.55.17',
    details: { 'Ligue': 'Ligue Centre', 'Membres': 87 },
    changes: [{ field: 'Email', from: 'ancien@club.tn', to: 'contact@avenirsousse.tn' }, { field: 'Téléphone', from: '+216 73 000 000', to: '+216 73 112 233' }]
  },
  {
    id: 'log-009', timestamp: '2026-04-04T16:40:01Z',
    user: 'Nadia Hamdi', userRole: 'Fédération', userAvatar: 'NH',
    actionType: 'create', entity: 'member', entityName: 'Invitations Membres — Ligue Nord', entityId: 'MBR-INV-0019',
    description: 'Envoi de 5 invitations pour de nouveaux membres de la Ligue Nord.',
    status: 'success', ipAddress: '196.203.12.44',
    details: { 'Invitations envoyées': 5, 'Ligue': 'Ligue Nord', 'Rôle cible': 'Coach' },
  },
  {
    id: 'log-010', timestamp: '2026-04-04T14:15:44Z',
    user: 'Ahmed Belhaj', userRole: 'Club', userAvatar: 'AB',
    actionType: 'archive', entity: 'athlete', entityName: 'Fatma Jebali', entityId: 'ATH-2021-0567',
    description: 'Archivage du profil athlète — fin de licence non renouvelée.',
    status: 'warning', ipAddress: '197.15.88.201',
    details: { 'Motif': 'Licence expirée', 'Dernière compétition': '2025-11-08', 'Club': 'Club Avenir Sousse' },
    changes: [{ field: 'Statut', from: 'Actif', to: 'Archivé' }]
  },
  {
    id: 'log-011', timestamp: '2026-04-04T09:05:30Z',
    user: 'Karim Mansouri', userRole: 'Fédération', userAvatar: 'KM',
    actionType: 'update', entity: 'setting', entityName: 'Configuration Saison 2025–2026', entityId: 'SET-SEASON-2026',
    description: 'Modification des dates de la saison active.',
    status: 'info', ipAddress: '196.203.12.44',
    details: { 'Saison': '2025–2026' },
    changes: [{ field: 'Date fin', from: '2026-06-30', to: '2026-07-15' }]
  },
  {
    id: 'log-012', timestamp: '2026-04-03T18:22:10Z',
    user: 'Mehdi Chaabane', userRole: 'Arbitre', userAvatar: 'MC',
    actionType: 'update', entity: 'designation', entityName: 'Désignation Arbitre — Kyorugi U21', entityId: 'DES-2026-0198',
    description: 'Confirmation de disponibilité pour la désignation.',
    status: 'success', ipAddress: '41.229.100.5',
    details: { 'Compétition': 'Kyorugi U21 Régional', 'Date': '2026-04-18' },
    changes: [{ field: 'Disponibilité', from: 'En attente', to: 'Confirmé' }]
  },
];

// ─── Config ───────────────────────────────────────────────────────────────────
const ACTION_LABELS: Record<ActionType, string> = {
  create: 'Création', update: 'Modification', delete: 'Suppression',
  approve: 'Approbation', reject: 'Rejet', login: 'Connexion',
  export: 'Export', assign: 'Désignation', archive: 'Archivage',
};

const ACTION_COLORS: Record<ActionType, string> = {
  create: 'bg-emerald-100 text-emerald-700',
  update: 'bg-blue-100 text-blue-700',
  delete: 'bg-red-100 text-red-700',
  approve: 'bg-green-100 text-green-700',
  reject: 'bg-red-100 text-red-700',
  login: 'bg-purple-100 text-purple-700',
  export: 'bg-amber-100 text-amber-700',
  assign: 'bg-indigo-100 text-indigo-700',
  archive: 'bg-gray-100 text-gray-600',
};

const ENTITY_ICONS: Record<EntityType, React.ReactNode> = {
  athlete: <Trophy size={14} />,
  competition: <Trophy size={14} />,
  grade: <GraduationCap size={14} />,
  member: <Users size={14} />,
  club: <Shield size={14} />,
  formation: <FileText size={14} />,
  designation: <Tag size={14} />,
  user: <User size={14} />,
  setting: <Settings size={14} />,
};

const ENTITY_LABELS: Record<EntityType, string> = {
  athlete: 'Athlète', competition: 'Compétition', grade: 'Grade',
  member: 'Membre', club: 'Club', formation: 'Formation',
  designation: 'Désignation', user: 'Utilisateur', setting: 'Paramètre',
};

const STATUS_CONFIG = {
  success: { icon: <CheckCircle size={14} />, cls: 'text-emerald-600 bg-emerald-50', label: 'Succès' },
  warning: { icon: <AlertTriangle size={14} />, cls: 'text-amber-600 bg-amber-50', label: 'Avertissement' },
  error: { icon: <AlertCircle size={14} />, cls: 'text-red-600 bg-red-50', label: 'Erreur' },
  info: { icon: <Info size={14} />, cls: 'text-blue-600 bg-blue-50', label: 'Info' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}
function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}
function formatFull(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `il y a ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `il y a ${days}j`;
}

// ─── Supabase row → ActivityEntry mapper ─────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(row: any): ActivityEntry {
  return {
    id: row.id,
    timestamp: row.created_at,
    user: row.user_name,
    userRole: row.user_role,
    userAvatar: row.user_avatar,
    actionType: row.action_type as ActionType,
    entity: row.entity_type as EntityType,
    entityName: row.entity_name,
    entityId: row.entity_id,
    description: row.description,
    status: row.status as ActivityEntry['status'],
    ipAddress: row.ip_address ?? '',
    details: (row.details as Record<string, string | number | boolean>) ?? {},
    changes: Array.isArray(row.changes) ? row.changes : [],
  };
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────
function DetailModal({ entry, onClose }: { entry: ActivityEntry; onClose: () => void }) {
  const status = STATUS_CONFIG[entry.status];
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl card-shadow-lg overflow-hidden max-h-[95vh] sm:max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between p-4 sm:p-6 border-b border-navy-100 shrink-0">
          <div className="flex items-start gap-3 sm:gap-4 min-w-0">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-700 shrink-0 ${entry.userRole === 'Fédération' ? 'bg-primary-100 text-primary-700' : entry.userRole === 'Ligue' ? 'bg-indigo-100 text-indigo-700' : entry.userRole === 'Club' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
              {entry.userAvatar}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-700 text-navy-900 leading-snug">{entry.entityName}</h2>
              <p className="text-xs sm:text-sm text-navy-500 mt-0.5">{entry.user} · {entry.userRole}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors shrink-0 ml-2">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto flex-1">
          {/* Meta row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <div className="bg-navy-50 rounded-xl p-3">
              <p className="text-xs text-navy-400 mb-1">Action</p>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${ACTION_COLORS[entry.actionType]}`}>
                {ACTION_LABELS[entry.actionType]}
              </span>
            </div>
            <div className="bg-navy-50 rounded-xl p-3">
              <p className="text-xs text-navy-400 mb-1">Entité</p>
              <span className="inline-flex items-center gap-1 text-xs font-600 text-navy-700">
                {ENTITY_ICONS[entry.entity]} {ENTITY_LABELS[entry.entity]}
              </span>
            </div>
            <div className="bg-navy-50 rounded-xl p-3">
              <p className="text-xs text-navy-400 mb-1">Statut</p>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${status.cls}`}>
                {status.icon} {status.label}
              </span>
            </div>
            <div className="bg-navy-50 rounded-xl p-3">
              <p className="text-xs text-navy-400 mb-1">ID</p>
              <p className="text-xs font-600 text-navy-700 font-mono truncate">{entry.entityId}</p>
            </div>
          </div>

          {/* Timestamp & IP */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:gap-4 text-xs sm:text-sm text-navy-600">
            <span className="flex items-center gap-1.5"><Clock size={13} className="text-navy-400 shrink-0" />{formatFull(entry.timestamp)}</span>
            <span className="flex items-center gap-1.5"><Database size={13} className="text-navy-400 shrink-0" />IP: {entry.ipAddress}</span>
          </div>

          {/* Description */}
          <div className="bg-navy-50 rounded-xl p-4">
            <p className="text-xs font-600 text-navy-500 mb-1.5 uppercase tracking-wide">Description</p>
            <p className="text-sm text-navy-800">{entry.description}</p>
          </div>

          {/* Details */}
          {entry.details && Object.keys(entry.details).length > 0 && (
            <div>
              <p className="text-xs font-600 text-navy-500 mb-2 uppercase tracking-wide">Détails</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(entry.details).map(([k, v]) => (
                  <div key={k} className="flex justify-between items-center py-2 px-3 bg-navy-50 rounded-lg">
                    <span className="text-xs text-navy-500 mr-2">{k}</span>
                    <span className="text-xs font-600 text-navy-800 text-right">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Changes */}
          {entry.changes && entry.changes.length > 0 && (
            <div>
              <p className="text-xs font-600 text-navy-500 mb-2 uppercase tracking-wide">Modifications</p>
              <div className="space-y-2">
                {entry.changes.map((c, i) => (
                  <div key={i} className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 p-3 bg-navy-50 rounded-lg text-xs">
                    <span className="font-600 text-navy-700 sm:w-28 shrink-0">{c.field}</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 bg-red-100 text-red-600 rounded font-mono line-through">{c.from}</span>
                      <ChevronRight size={12} className="text-navy-400 shrink-0" />
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded font-mono">{c.to}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 py-4 border-t border-navy-100 flex justify-end shrink-0">
          <button onClick={onClose} className="px-5 py-2 rounded-lg bg-navy-100 text-navy-700 text-sm font-600 hover:bg-navy-200 transition-colors">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ActivityLogPage() {
  const [logs, setLogs] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterUser, setFilterUser] = useState('');
  const [filterEntity, setFilterEntity] = useState('');
  const [filterAction, setFilterAction] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<ActivityEntry | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (error || !data || data.length === 0) {
        setLogs(MOCK_LOGS);
      } else {
        setLogs(data.map(mapRow));
      }
    } catch {
      setLogs(MOCK_LOGS);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Derived filter options from loaded data
  const USERS = useMemo(() => [...new Set(logs.map(l => l.user))], [logs]);
  const ENTITIES = useMemo(() => [...new Set(logs.map(l => l.entity))] as EntityType[], [logs]);
  const ACTION_TYPES = useMemo(() => [...new Set(logs.map(l => l.actionType))] as ActionType[], [logs]);

  const filtered = useMemo(() => {
    return logs.filter(l => {
      const q = search.toLowerCase();
      const matchSearch = !q || l.user.toLowerCase().includes(q) || l.entityName.toLowerCase().includes(q) || l.description.toLowerCase().includes(q) || l.entityId.toLowerCase().includes(q);
      const matchUser = !filterUser || l.user === filterUser;
      const matchEntity = !filterEntity || l.entity === filterEntity;
      const matchAction = !filterAction || l.actionType === filterAction;
      const matchStatus = !filterStatus || l.status === filterStatus;
      return matchSearch && matchUser && matchEntity && matchAction && matchStatus;
    });
  }, [logs, search, filterUser, filterEntity, filterAction, filterStatus]);

  const activeFilters = [filterUser, filterEntity, filterAction, filterStatus].filter(Boolean).length;

  const clearFilters = () => {
    setFilterUser(''); setFilterEntity(''); setFilterAction(''); setFilterStatus('');
  };

  // KPI counts
  const kpis = useMemo(() => {
    const today = new Date().toDateString();
    return {
      total: logs.length,
      today: logs.filter(l => new Date(l.timestamp).toDateString() === today).length,
      errors: logs.filter(l => l.status === 'error' || l.status === 'warning').length,
      users: new Set(logs.map(l => l.user)).size,
    };
  }, [logs]);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Page Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-80 h-80 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 lg:py-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-3 py-1 rounded-full bg-primary-500/20 text-primary-300 text-xs font-600 border border-primary-500/30">
                  Journal d'activité
                </span>
              </div>
              <h1 className="text-2xl lg:text-3xl font-800 text-white">Historique des actions sur la plateforme</h1>
              <p className="mt-1 text-navy-300 text-sm">Traçabilité complète des opérations fédérales</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
                <Download size={15} />
                Exporter
              </button>
              <button
                onClick={fetchLogs}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all disabled:opacity-60"
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                Actualiser
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 sm:py-8 space-y-5 sm:space-y-6">

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: 'Total actions', value: kpis.total, icon: <Clock size={18} />, color: 'text-primary-600 bg-primary-50' },
            { label: "Aujourd\'hui", value: kpis.today, icon: <Bell size={18} />, color: 'text-emerald-600 bg-emerald-50' },
            { label: 'Alertes', value: kpis.errors, icon: <AlertTriangle size={18} />, color: 'text-amber-600 bg-amber-50' },
            { label: 'Utilisateurs actifs', value: kpis.users, icon: <User size={18} />, color: 'text-indigo-600 bg-indigo-50' },
          ].map((k, i) => (
            <div key={i} className="bg-white rounded-2xl p-4 sm:p-5 card-shadow-sm border border-navy-100/60">
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <p className="text-xs sm:text-sm text-navy-500 font-500 leading-tight">{k.label}</p>
                <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center ${k.color}`}>{k.icon}</div>
              </div>
              <p className="text-2xl sm:text-3xl font-800 text-navy-900">{loading ? '—' : k.value}</p>
            </div>
          ))}
        </div>

        {/* Search & Filters */}
        <div className="bg-white rounded-2xl border border-navy-100/60 card-shadow-sm p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                placeholder="Rechercher par utilisateur, entité, description..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all"
              />
            </div>
            {/* Filter toggle + clear */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowFilters(!showFilters)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-all flex-1 sm:flex-none justify-center ${showFilters || activeFilters > 0 ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-navy-200 text-navy-600 hover:bg-navy-50'}`}
              >
                <Filter size={15} />
                Filtres
                {activeFilters > 0 && (
                  <span className="w-5 h-5 rounded-full bg-primary-500 text-white text-xs flex items-center justify-center font-700">{activeFilters}</span>
                )}
                <ChevronDown size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>
              {activeFilters > 0 && (
                <button onClick={clearFilters} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-red-200 text-red-600 text-sm font-600 hover:bg-red-50 transition-all">
                  <X size={14} />
                  <span className="hidden sm:inline">Effacer</span>
                </button>
              )}
            </div>
          </div>

          {/* Filter dropdowns */}
          {showFilters && (
            <div className="mt-4 pt-4 border-t border-navy-100 grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Utilisateur</label>
                <select value={filterUser} onChange={e => setFilterUser(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all">
                  <option value="">Tous</option>
                  {USERS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Entité</label>
                <select value={filterEntity} onChange={e => setFilterEntity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all">
                  <option value="">Toutes</option>
                  {ENTITIES.map(e => <option key={e} value={e}>{ENTITY_LABELS[e]}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Type d'action</label>
                <select value={filterAction} onChange={e => setFilterAction(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all">
                  <option value="">Tous</option>
                  {ACTION_TYPES.map(a => <option key={a} value={a}>{ACTION_LABELS[a]}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Statut</label>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all">
                  <option value="">Tous</option>
                  <option value="success">Succès</option>
                  <option value="info">Info</option>
                  <option value="warning">Avertissement</option>
                  <option value="error">Erreur</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Results count */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-navy-500">
            {loading ? (
              <span className="inline-flex items-center gap-2"><RefreshCw size={13} className="animate-spin text-navy-400" /> Chargement...</span>
            ) : (
              <><span className="font-700 text-navy-800">{filtered.length}</span> action{filtered.length !== 1 ? 's' : ''} trouvée{filtered.length !== 1 ? 's' : ''}</>
            )}
          </p>
        </div>

        {/* Log Table */}
        <div className="bg-white rounded-2xl border border-navy-100/60 card-shadow-sm overflow-hidden">
          {/* Desktop table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-navy-100 bg-navy-50/60">
                  <th className="text-left px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Horodatage</th>
                  <th className="text-left px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Utilisateur / Rôle</th>
                  <th className="text-left px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Action</th>
                  <th className="text-left px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Entité</th>
                  <th className="text-left px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Description</th>
                  <th className="text-left px-5 py-3.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                  <th className="px-5 py-3.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={7} className="px-5 py-4">
                        <div className="h-4 bg-navy-100 rounded animate-pulse w-full" />
                      </td>
                    </tr>
                  ))
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-16 text-navy-400 text-sm">
                      Aucune action ne correspond aux filtres sélectionnés.
                    </td>
                  </tr>
                ) : filtered.map(entry => {
                  const status = STATUS_CONFIG[entry.status];
                  return (
                    <tr key={entry.id} className="hover:bg-navy-50/40 transition-colors group">
                      <td className="px-5 py-4 whitespace-nowrap">
                        <p className="text-sm font-600 text-navy-800">{formatDate(entry.timestamp)}</p>
                        <p className="text-xs text-navy-400 mt-0.5 flex items-center gap-1">
                          <Clock size={11} />{formatTime(entry.timestamp)}
                          <span className="ml-1 text-navy-300">· {timeAgo(entry.timestamp)}</span>
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-700 shrink-0 ${entry.userRole === 'Fédération' ? 'bg-primary-100 text-primary-700' : entry.userRole === 'Ligue' ? 'bg-indigo-100 text-indigo-700' : entry.userRole === 'Club' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {entry.userAvatar}
                          </div>
                          <div>
                            <p className="text-sm font-600 text-navy-800">{entry.user}</p>
                            <span className={`inline-block text-xs font-600 px-1.5 py-0.5 rounded mt-0.5 ${entry.userRole === 'Fédération' ? 'bg-primary-100 text-primary-700' : entry.userRole === 'Ligue' ? 'bg-indigo-100 text-indigo-700' : entry.userRole === 'Club' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                              {entry.userRole}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 ${ACTION_COLORS[entry.actionType]}`}>
                          {ACTION_LABELS[entry.actionType]}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-600 text-navy-600 bg-navy-100 px-2.5 py-1 rounded-full">
                          {ENTITY_ICONS[entry.entity]}
                          {ENTITY_LABELS[entry.entity]}
                        </span>
                      </td>
                      <td className="px-5 py-4 max-w-xs">
                        <p className="text-sm text-navy-700 truncate">{entry.description}</p>
                        <p className="text-xs text-navy-400 mt-0.5 font-mono">{entry.entityId}</p>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-600 ${status.cls}`}>
                          {status.icon} {status.label}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <button
                          onClick={() => setSelectedEntry(entry)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 hover:bg-primary-50 hover:text-primary-700 transition-all opacity-0 group-hover:opacity-100"
                        >
                          <Eye size={13} /> Détails
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="lg:hidden divide-y divide-navy-50">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4 space-y-2">
                  <div className="h-4 bg-navy-100 rounded animate-pulse w-3/4" />
                  <div className="h-3 bg-navy-100 rounded animate-pulse w-1/2" />
                </div>
              ))
            ) : filtered.length === 0 ? (
              <div className="text-center py-12 text-navy-400 text-sm">Aucune action trouvée.</div>
            ) : filtered.map(entry => {
              const status = STATUS_CONFIG[entry.status];
              return (
                <div key={entry.id} className="p-4 hover:bg-navy-50/40 transition-colors">
                  {/* Top row: avatar + user + status */}
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-700 shrink-0 ${entry.userRole === 'Fédération' ? 'bg-primary-100 text-primary-700' : entry.userRole === 'Ligue' ? 'bg-indigo-100 text-indigo-700' : entry.userRole === 'Club' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {entry.userAvatar}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-600 text-navy-800 truncate">{entry.user}</p>
                        <p className="text-xs text-navy-400">{entry.userRole} · {timeAgo(entry.timestamp)}</p>
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 shrink-0 ${status.cls}`}>
                      {status.icon} {status.label}
                    </span>
                  </div>

                  {/* Description */}
                  <p className="text-sm text-navy-700 mb-2 leading-snug">{entry.description}</p>

                  {/* Badges row */}
                  <div className="flex flex-wrap items-center gap-1.5 mb-3">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${ACTION_COLORS[entry.actionType]}`}>
                      {ACTION_LABELS[entry.actionType]}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-600 text-navy-600 bg-navy-100 px-2 py-0.5 rounded-full">
                      {ENTITY_ICONS[entry.entity]} {ENTITY_LABELS[entry.entity]}
                    </span>
                    <span className="text-xs text-navy-400 font-mono">{entry.entityId}</span>
                  </div>

                  {/* Date + Details button */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-navy-400 flex items-center gap-1">
                      <Clock size={11} /> {formatDate(entry.timestamp)} {formatTime(entry.timestamp)}
                    </span>
                    <button
                      onClick={() => setSelectedEntry(entry)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 hover:bg-primary-50 hover:text-primary-700 transition-all"
                    >
                      <Eye size={13} /> Détails
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Detail Modal */}
      {selectedEntry && (
        <DetailModal entry={selectedEntry} onClose={() => setSelectedEntry(null)} />
      )}
    </div>
  );
}
