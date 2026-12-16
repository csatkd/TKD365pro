'use client';
import React, { useState, useEffect, useCallback } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import {
  Shield, Search, Filter, Download, RefreshCw, AlertTriangle, CheckCircle,
  Clock, Calendar, Eye, ChevronLeft, ChevronRight, X, Info, User, Database,
  Trophy, Star, BookOpen, Users, Settings, LogIn, Archive, FileCheck,
  UserCheck, Activity, Globe, ChevronDown, Zap,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActionType = 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'login' | 'export' | 'assign' | 'archive';
type EntityType = 'athlete' | 'competition' | 'grade' | 'member' | 'club' | 'formation' | 'designation' | 'user' | 'setting';
type StatusType = 'success' | 'warning' | 'error' | 'info';

interface AuditLog {
  id: string;
  user_id: string | null;
  user_name: string;
  user_role: string;
  user_avatar: string;
  action_type: ActionType;
  entity_type: EntityType;
  entity_name: string;
  entity_id: string;
  description: string;
  status: StatusType;
  ip_address: string;
  details: Record<string, unknown>;
  changes: unknown[];
  created_at: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ACTION_CONFIG: Record<ActionType, { label: string; icon: React.ReactNode; color: string; bg: string; border: string }> = {
  create:  { label: 'Création',     icon: <Zap size={12} />,       color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-200' },
  update:  { label: 'Modification', icon: <Activity size={12} />,  color: 'text-blue-700',    bg: 'bg-blue-50',     border: 'border-blue-200' },
  delete:  { label: 'Suppression',  icon: <X size={12} />,         color: 'text-red-700',     bg: 'bg-red-50',      border: 'border-red-200' },
  approve: { label: 'Approbation',  icon: <FileCheck size={12} />, color: 'text-teal-700',    bg: 'bg-teal-50',     border: 'border-teal-200' },
  reject:  { label: 'Rejet',        icon: <AlertTriangle size={12} />, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
  login:   { label: 'Connexion',    icon: <LogIn size={12} />,     color: 'text-violet-700',  bg: 'bg-violet-50',   border: 'border-violet-200' },
  export:  { label: 'Export',       icon: <Download size={12} />,  color: 'text-sky-700',     bg: 'bg-sky-50',      border: 'border-sky-200' },
  assign:  { label: 'Assignation',  icon: <UserCheck size={12} />, color: 'text-indigo-700',  bg: 'bg-indigo-50',   border: 'border-indigo-200' },
  archive: { label: 'Archivage',    icon: <Archive size={12} />,   color: 'text-gray-700',    bg: 'bg-gray-100',    border: 'border-gray-300' },
};

const ENTITY_CONFIG: Record<EntityType, { label: string; icon: React.ReactNode; color: string }> = {
  athlete:     { label: 'Athlète',      icon: <Star size={12} />,     color: 'text-blue-600' },
  competition: { label: 'Compétition',  icon: <Trophy size={12} />,   color: 'text-amber-600' },
  grade:       { label: 'Grade',        icon: <BookOpen size={12} />, color: 'text-green-600' },
  member:      { label: 'Membre',       icon: <Users size={12} />,    color: 'text-purple-600' },
  club:        { label: 'Club',         icon: <Shield size={12} />,   color: 'text-red-600' },
  formation:   { label: 'Formation',    icon: <BookOpen size={12} />, color: 'text-teal-600' },
  designation: { label: 'Désignation',  icon: <Star size={12} />,     color: 'text-orange-600' },
  user:        { label: 'Utilisateur',  icon: <User size={12} />,     color: 'text-indigo-600' },
  setting:     { label: 'Paramètre',    icon: <Settings size={12} />, color: 'text-gray-600' },
};

const STATUS_CONFIG: Record<StatusType, { label: string; icon: React.ReactNode; color: string; bg: string; border: string; dot: string }> = {
  success: { label: 'Succès',        icon: <CheckCircle size={12} />,  color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  warning: { label: 'Avertissement', icon: <AlertTriangle size={12} />, color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200',   dot: 'bg-amber-500' },
  error:   { label: 'Erreur',        icon: <AlertTriangle size={12} />, color: 'text-red-700',    bg: 'bg-red-50',     border: 'border-red-200',     dot: 'bg-red-500' },
  info:    { label: 'Info',          icon: <Info size={12} />,          color: 'text-sky-700',    bg: 'bg-sky-50',     border: 'border-sky-200',     dot: 'bg-sky-500' },
};

const PAGE_SIZE = 15;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTs(ts: string) {
  const d = new Date(ts);
  return {
    date: d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function ActionBadge({ type }: { type: ActionType }) {
  const cfg = ACTION_CONFIG[type];
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function EntityBadge({ type }: { type: EntityType }) {
  const cfg = ENTITY_CONFIG[type];
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function StatusDot({ status }: { status: StatusType }) {
  const cfg = STATUS_CONFIG[status];
  return <span className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${cfg.dot}`} />;
}

// ─── Detail Drawer ────────────────────────────────────────────────────────────

function DetailDrawer({ log, onClose }: { log: AuditLog; onClose: () => void }) {
  const { date, time } = formatTs(log.created_at);
  const actionCfg = ACTION_CONFIG[log.action_type];
  const statusCfg = STATUS_CONFIG[log.status];
  const entityCfg = ENTITY_CONFIG[log.entity_type];

  const hasChanges = Array.isArray(log.changes) && log.changes.length > 0;
  const hasDetails = log.details && Object.keys(log.details).length > 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white h-full shadow-2xl overflow-y-auto flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50 sticky top-0 z-10">
          <div>
            <p className="text-[10px] text-gray-400 uppercase tracking-widest font-semibold">Détail de l'entrée</p>
            <p className="text-sm font-black text-gray-900 mt-0.5 font-mono">#{log.id.slice(0, 8).toUpperCase()}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center hover:bg-gray-100 transition-colors">
            <X size={14} className="text-gray-500" />
          </button>
        </div>

        <div className="flex-1 p-6 space-y-5">
          {/* Timestamp */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center flex-shrink-0">
              <Clock size={15} className="text-gray-500" />
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase tracking-wider">Horodatage</p>
              <p className="text-sm font-bold text-gray-800">{date} à {time}</p>
            </div>
          </div>

          {/* Actor */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Acteur</p>
            <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-gray-200">
              <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-black text-sm flex-shrink-0">
                {log.user_name ? log.user_name.charAt(0).toUpperCase() : '?'}
              </div>
              <div>
                <p className="text-sm font-bold text-gray-900">{log.user_name || '—'}</p>
                <span className="inline-block mt-0.5 px-2 py-0.5 bg-primary-50 text-primary-700 text-[10px] font-semibold rounded-full border border-primary-200">{log.user_role || 'Inconnu'}</span>
              </div>
            </div>
          </div>

          {/* Action + Entity */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Action & Entité</p>
            <div className="p-3 bg-white rounded-xl border border-gray-200 space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <ActionBadge type={log.action_type} />
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusCfg.bg} ${statusCfg.border} ${statusCfg.color}`}>
                  {statusCfg.icon} {statusCfg.label}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 text-xs font-semibold ${entityCfg?.color}`}>
                  {entityCfg?.icon} {entityCfg?.label}
                </span>
                <span className="text-gray-300">·</span>
                <span className="text-xs font-semibold text-gray-700">{log.entity_name}</span>
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">{log.description}</p>
              {log.entity_id && (
                <p className="text-[10px] font-mono text-gray-400">ID: {log.entity_id}</p>
              )}
            </div>
          </div>

          {/* Changes */}
          {hasChanges && (
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Modifications</p>
              <div className="bg-gray-900 rounded-xl p-4 space-y-2 max-h-48 overflow-y-auto">
                {(log.changes as Array<{ field?: string; from?: unknown; to?: unknown }>).map((change, i) => (
                  <div key={i} className="text-xs font-mono">
                    {change.field && <span className="text-yellow-400">{change.field}: </span>}
                    {change.from !== undefined && <span className="text-red-400 line-through">{String(change.from)}</span>}
                    {change.from !== undefined && change.to !== undefined && <span className="text-gray-500 mx-1">→</span>}
                    {change.to !== undefined && <span className="text-green-400">{String(change.to)}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Details */}
          {hasDetails && (
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Détails</p>
              <div className="bg-gray-900 rounded-xl p-4 space-y-1.5 max-h-48 overflow-y-auto">
                {Object.entries(log.details).map(([k, v]) => (
                  <div key={k} className="flex items-start gap-2 text-xs font-mono">
                    <span className="text-blue-400 flex-shrink-0">{k}:</span>
                    <span className="text-green-300 break-all">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* IP */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Adresse IP</p>
            <div className="flex items-center gap-2 p-3 bg-white rounded-xl border border-gray-200">
              <div className="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                <Globe size={13} className="text-gray-500" />
              </div>
              <span className="text-sm font-mono text-gray-700">{log.ip_address || '—'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminAuditLogPage() {
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAction, setFilterAction] = useState<ActionType | 'all'>('all');
  const [filterEntity, setFilterEntity] = useState<EntityType | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<StatusType | 'all'>('all');
  const [filterUser, setFilterUser] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: fetchError } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1000);

      if (fetchError) {
        setError(fetchError.message);
        return;
      }

      setLogs((data || []) as AuditLog[]);
      setLastRefreshed(new Date());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Real-time subscription
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('audit_logs_realtime')
       .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_logs' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        setLogs((prev) => [payload.new as AuditLog, ...prev]);
        setLastRefreshed(new Date());
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const uniqueUsers = Array.from(new Set(logs.map((l) => l.user_name))).filter(Boolean).sort();

  const filtered = logs.filter((log) => {
    const q = searchQuery.toLowerCase();
    const matchSearch = !q ||
      log.description.toLowerCase().includes(q) ||
      log.user_name.toLowerCase().includes(q) ||
      log.entity_name.toLowerCase().includes(q) ||
      log.user_role.toLowerCase().includes(q) ||
      log.entity_id.toLowerCase().includes(q);
    const matchAction = filterAction === 'all' || log.action_type === filterAction;
    const matchEntity = filterEntity === 'all' || log.entity_type === filterEntity;
    const matchStatus = filterStatus === 'all' || log.status === filterStatus;
    const matchUser = filterUser === 'all' || log.user_name === filterUser;
    const entryDate = new Date(log.created_at);
    const matchFrom = !dateFrom || entryDate >= new Date(dateFrom);
    const matchTo = !dateTo || entryDate <= new Date(dateTo + 'T23:59:59Z');
    return matchSearch && matchAction && matchEntity && matchStatus && matchUser && matchFrom && matchTo;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const activeFiltersCount = [
    filterAction !== 'all', filterEntity !== 'all', filterStatus !== 'all',
    filterUser !== 'all', !!dateFrom, !!dateTo,
  ].filter(Boolean).length;

  function clearFilters() {
    setFilterAction('all'); setFilterEntity('all'); setFilterStatus('all');
    setFilterUser('all'); setDateFrom(''); setDateTo(''); setSearchQuery('');
    setCurrentPage(1);
  }

  // KPI stats
  const stats = {
    total: logs.length,
    errors: logs.filter((l) => l.status === 'error').length,
    approvals: logs.filter((l) => l.action_type === 'approve').length,
    today: logs.filter((l) => new Date(l.created_at).toDateString() === new Date().toDateString()).length,
    deletions: logs.filter((l) => l.action_type === 'delete').length,
    logins: logs.filter((l) => l.action_type === 'login').length,
  };

  function exportCSV() {
    const headers = ['ID', 'Date', 'Utilisateur', 'Rôle', 'Action', 'Entité', 'Nom Entité', 'Description', 'Statut', 'IP'];
    const rows = filtered.map((l) => [
      l.id, l.created_at, l.user_name, l.user_role,
      l.action_type, l.entity_type, `"${l.entity_name}"`,
      `"${l.description}"`, l.status, l.ip_address,
    ]);
    const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      {/* Page Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:py-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center flex-shrink-0">
                <Database size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-black text-gray-900">Journal d'Audit — Admin</h1>
                <p className="text-xs sm:text-sm text-gray-500">Traçabilité complète : actions staff, modifications, approbations, événements système</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {lastRefreshed && (
                <span className="text-xs text-gray-400 items-center gap-1 hidden sm:flex">
                  <Clock size={11} /> {lastRefreshed.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              <button
                onClick={fetchLogs}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50 min-h-[38px]"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                <span className="hidden sm:inline">Actualiser</span>
              </button>
              <button
                onClick={exportCSV}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 transition-colors min-h-[38px]"
              >
                <Download size={14} />
                <span className="hidden sm:inline">Exporter CSV</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total', value: stats.total, icon: <Activity size={15} />, cls: 'text-gray-600 bg-gray-100 border-gray-200' },
            { label: "Aujourd\'hui", value: stats.today, icon: <Calendar size={15} />, cls: 'text-blue-600 bg-blue-50 border-blue-200' },
            { label: 'Approbations', value: stats.approvals, icon: <FileCheck size={15} />, cls: 'text-teal-600 bg-teal-50 border-teal-200' },
            { label: 'Suppressions', value: stats.deletions, icon: <AlertTriangle size={15} />, cls: 'text-red-600 bg-red-50 border-red-200' },
            { label: 'Connexions', value: stats.logins, icon: <LogIn size={15} />, cls: 'text-violet-600 bg-violet-50 border-violet-200' },
            { label: 'Erreurs', value: stats.errors, icon: <AlertTriangle size={15} />, cls: 'text-amber-600 bg-amber-50 border-amber-200' },
          ].map((s) => (
            <div key={s.label} className={`bg-white rounded-xl border p-3 flex items-center gap-2.5 ${s.cls.split(' ').slice(1).join(' ')}`}>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${s.cls.split(' ')[1]} ${s.cls.split(' ')[0]}`}>
                {s.icon}
              </div>
              <div>
                <p className="text-lg font-black text-gray-900 leading-none">{loading ? '—' : s.value}</p>
                <p className="text-[10px] text-gray-500 mt-0.5">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Error Banner */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-2 text-sm text-red-700">
            <AlertTriangle size={15} className="flex-shrink-0" /> {error}
          </div>
        )}

        {/* Search + Filter Bar */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher par utilisateur, entité, description, rôle…"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
              />
            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all ${showFilters ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              <Filter size={14} />
              Filtres
              {activeFiltersCount > 0 && (
                <span className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center ${showFilters ? 'bg-white text-primary-600' : 'bg-primary-600 text-white'}`}>
                  {activeFiltersCount}
                </span>
              )}
              <ChevronDown size={13} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
            {activeFiltersCount > 0 && (
              <button onClick={clearFilters} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-500 hover:bg-gray-50 transition-colors">
                <X size={13} /> Effacer
              </button>
            )}
          </div>

          {showFilters && (
            <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {/* Action */}
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Action</label>
                <select value={filterAction} onChange={(e) => { setFilterAction(e.target.value as ActionType | 'all'); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none">
                  <option value="all">Toutes</option>
                  {(Object.keys(ACTION_CONFIG) as ActionType[]).map((k) => (
                    <option key={k} value={k}>{ACTION_CONFIG[k].label}</option>
                  ))}
                </select>
              </div>
              {/* Entity */}
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Entité</label>
                <select value={filterEntity} onChange={(e) => { setFilterEntity(e.target.value as EntityType | 'all'); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none">
                  <option value="all">Toutes</option>
                  {(Object.keys(ENTITY_CONFIG) as EntityType[]).map((k) => (
                    <option key={k} value={k}>{ENTITY_CONFIG[k].label}</option>
                  ))}
                </select>
              </div>
              {/* Status */}
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Statut</label>
                <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value as StatusType | 'all'); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none">
                  <option value="all">Tous</option>
                  {(Object.keys(STATUS_CONFIG) as StatusType[]).map((k) => (
                    <option key={k} value={k}>{STATUS_CONFIG[k].label}</option>
                  ))}
                </select>
              </div>
              {/* User */}
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Utilisateur</label>
                <select value={filterUser} onChange={(e) => { setFilterUser(e.target.value); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none">
                  <option value="all">Tous</option>
                  {uniqueUsers.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              {/* Date From */}
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Du</label>
                <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none" />
              </div>
              {/* Date To */}
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Au</label>
                <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none" />
              </div>
            </div>
          )}
        </div>

        {/* Results Count */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">
            <span className="font-bold text-gray-800">{filtered.length}</span> entrée{filtered.length !== 1 ? 's' : ''}
            {activeFiltersCount > 0 && <span className="text-primary-600 ml-1">(filtré)</span>}
          </p>
          <p className="text-xs text-gray-400">Page {currentPage} / {totalPages}</p>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="py-16 text-center">
              <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-gray-500">Chargement du journal d'audit…</p>
            </div>
          ) : paginated.length === 0 ? (
            <div className="py-16 text-center">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-3">
                <Search size={20} className="text-gray-400" />
              </div>
              <p className="text-sm font-bold text-gray-600">Aucune entrée trouvée</p>
              <p className="text-xs text-gray-400 mt-1">Essayez de modifier vos filtres ou votre recherche</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px]">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Horodatage</th>
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Acteur</th>
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Action</th>
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase tracking-widest hidden md:table-cell">Entité</th>
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase tracking-widest hidden lg:table-cell">Description</th>
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Statut</th>
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-gray-400 uppercase tracking-widest hidden lg:table-cell">IP</th>
                    <th className="px-4 py-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginated.map((log) => {
                    const { date, time } = formatTs(log.created_at);
                    const statusCfg = STATUS_CONFIG[log.status];
                    return (
                      <tr
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        className={`hover:bg-gray-50 transition-colors cursor-pointer ${log.status === 'error' ? 'border-l-2 border-l-red-400' : log.status === 'warning' ? 'border-l-2 border-l-amber-400' : ''}`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-xs font-bold text-gray-800">{date}</p>
                          <p className="text-[10px] text-gray-400 font-mono">{time}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-xs font-black flex-shrink-0">
                              {log.user_name ? log.user_name.charAt(0).toUpperCase() : '?'}
                            </div>
                            <div>
                              <p className="text-xs font-bold text-gray-900 whitespace-nowrap">{log.user_name || '—'}</p>
                              <p className="text-[10px] text-gray-400">{log.user_role || '—'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <ActionBadge type={log.action_type} />
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <EntityBadge type={log.entity_type} />
                          <p className="text-[10px] text-gray-500 mt-0.5 max-w-[100px] truncate">{log.entity_name}</p>
                        </td>
                        <td className="px-4 py-3 max-w-xs hidden lg:table-cell">
                          <p className="text-xs text-gray-700 line-clamp-2">{log.description}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <StatusDot status={log.status} />
                            <span className="text-xs font-semibold hidden sm:inline">{statusCfg.label}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell">
                          <span className="text-[10px] font-mono text-gray-400">{log.ip_address || '—'}</span>
                        </td>
                        <td className="px-4 py-3">
                          <button className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-primary-50 flex items-center justify-center transition-colors">
                            <Eye size={13} className="text-gray-500 hover:text-primary-600" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 bg-gray-50">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={13} /> Précédent
              </button>
              <div className="flex gap-1">
                {Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
                  let page: number;
                  if (totalPages <= 7) {
                    page = i + 1;
                  } else if (currentPage <= 4) {
                    page = i + 1;
                  } else if (currentPage >= totalPages - 3) {
                    page = totalPages - 6 + i;
                  } else {
                    page = currentPage - 3 + i;
                  }
                  return (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`w-7 h-7 rounded-lg text-xs font-semibold transition-colors ${currentPage === page ? 'bg-primary-600 text-white' : 'text-gray-600 hover:bg-white border border-gray-200'}`}
                    >
                      {page}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Suivant <ChevronRight size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Detail Drawer */}
      {selectedLog && <DetailDrawer log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  );
}
