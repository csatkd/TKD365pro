'use client';
import React, { useState, useEffect, useCallback } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { Shield, Search, Filter, Download, RefreshCw, User, Key, FileText, Globe, Settings, AlertTriangle, CheckCircle, Clock, Calendar, Eye, ChevronLeft, ChevronRight, X, Info } from 'lucide-react';

import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActionType =
  | 'permission_changed' | 'template_edited' | 'credential_generated' | 'content_published' |'user_created' | 'user_deleted' | 'role_assigned' | 'settings_changed';

type Severity = 'info' | 'warning' | 'critical';

interface AuditEntry {
  id: string;
  timestamp: string;
  user_name: string;
  user_email: string;
  user_role: string;
  action_type: ActionType;
  description: string;
  target: string;
  ip_address: string;
  severity: Severity;
  metadata?: Record<string, string>;
}

interface ScoreConflictArchiveAudit {
  id: string;
  local_action_id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  competition_id: string;
  pairing_id: string | null;
  discipline: 'kyorugi' | 'poomsae' | 'casse';
  score_payload: unknown;
  pairing_snapshot: unknown;
  verification_note: string;
  archived_at: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ACTION_CONFIG: Record<ActionType, { label: string; icon: React.ReactNode; color: string; bg: string; border: string }> = {
  permission_changed: { label: 'Permission modifiée', icon: <Key size={13} />, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
  template_edited: { label: 'Modèle édité', icon: <FileText size={13} />, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  credential_generated: { label: 'Accréditation générée', icon: <Shield size={13} />, color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  content_published: { label: 'Contenu publié', icon: <Globe size={13} />, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
  user_created: { label: 'Utilisateur créé', icon: <User size={13} />, color: 'text-teal-700', bg: 'bg-teal-50', border: 'border-teal-200' },
  user_deleted: { label: 'Utilisateur supprimé', icon: <User size={13} />, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
  role_assigned: { label: 'Rôle attribué', icon: <Shield size={13} />, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
  settings_changed: { label: 'Paramètres modifiés', icon: <Settings size={13} />, color: 'text-gray-700', bg: 'bg-gray-50', border: 'border-gray-200' },
};

const SEVERITY_CONFIG: Record<Severity, { label: string; icon: React.ReactNode; color: string; bg: string; border: string }> = {
  info: { label: 'Info', icon: <Info size={12} />, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  warning: { label: 'Avertissement', icon: <AlertTriangle size={12} />, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  critical: { label: 'Critique', icon: <AlertTriangle size={12} />, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
};

const PAGE_SIZE = 10;

// ─── Helper ───────────────────────────────────────────────────────────────────

function formatTimestamp(ts: string) {
  const d = new Date(ts);
  return {
    date: d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function ActionBadge({ type }: { type: ActionType }) {
  const cfg = ACTION_CONFIG[type];
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: Severity }) {
  const cfg = SEVERITY_CONFIG[severity];
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

// ─── Detail Drawer ────────────────────────────────────────────────────────────

function DetailDrawer({ entry, onClose }: { entry: AuditEntry; onClose: () => void }) {
  const { date, time } = formatTimestamp(entry.timestamp);
  const actionCfg = ACTION_CONFIG[entry.action_type];
  const severityCfg = SEVERITY_CONFIG[entry.severity];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl overflow-y-auto flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
          <div>
            <p className="text-xs text-gray-400 uppercase tracking-wider">Détail de l'action</p>
            <p className="text-sm font-bold text-gray-900 mt-0.5">#{entry.id.slice(0, 8).toUpperCase()}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center hover:bg-gray-100 transition-colors">
            <X size={15} className="text-gray-500" />
          </button>
        </div>

        <div className="flex-1 p-6 space-y-5">
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center">
              <Clock size={16} className="text-gray-500" />
            </div>
            <div>
              <p className="text-xs text-gray-400">Horodatage</p>
              <p className="text-sm font-semibold text-gray-800">{date} à {time}</p>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Utilisateur</p>
            <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-gray-200">
              <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-sm flex-shrink-0">
                {entry.user_name.charAt(0)}
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900">{entry.user_name}</p>
                <p className="text-xs text-gray-500">{entry.user_email}</p>
                <span className="inline-block mt-1 px-2 py-0.5 bg-primary-50 text-primary-700 text-[10px] font-medium rounded-full border border-primary-200">{entry.user_role}</span>
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Action</p>
            <div className="p-3 bg-white rounded-xl border border-gray-200 space-y-2">
              <div className="flex items-center gap-2">
                <ActionBadge type={entry.action_type} />
                <SeverityBadge severity={entry.severity} />
              </div>
              <p className="text-sm text-gray-700 leading-relaxed">{entry.description}</p>
              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                <span className="font-medium text-gray-600">Cible:</span> {entry.target}
              </div>
            </div>
          </div>

          {entry.metadata && Object.keys(entry.metadata).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Métadonnées</p>
              <div className="bg-gray-900 rounded-xl p-4 space-y-1.5">
                {Object.entries(entry.metadata).map(([k, v]) => (
                  <div key={k} className="flex items-start gap-2 text-xs font-mono">
                    <span className="text-blue-400 flex-shrink-0">{k}:</span>
                    <span className="text-green-300 break-all">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Adresse IP</p>
            <div className="flex items-center gap-2 p-3 bg-white rounded-xl border border-gray-200">
              <div className="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center">
                <Globe size={13} className="text-gray-500" />
              </div>
              <span className="text-sm font-mono text-gray-700">{entry.ip_address || '—'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminAuditTrailPage() {
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const [allLogs, setAllLogs] = useState<AuditEntry[]>([]);
  const [scoreConflictArchives, setScoreConflictArchives] = useState<ScoreConflictArchiveAudit[]>([]);
  const [scoreConflictArchiveError, setScoreConflictArchiveError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterUser, setFilterUser] = useState('all');
  const [filterAction, setFilterAction] = useState<ActionType | 'all'>('all');
  const [filterSeverity, setFilterSeverity] = useState<Severity | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<AuditEntry | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: fetchError } = await supabase
        .from('admin_audit_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);

      if (fetchError) {
        setError(fetchError.message);
        return;
      }

      const mapped: AuditEntry[] = (data || []).map((row: any) => ({
        id: row.id,
        timestamp: row.created_at,
        user_name: row.actor_name || '',
        user_email: row.actor_email || '',
        user_role: row.actor_role || '',
        action_type: row.action_type as ActionType,
        description: row.description || '',
        target: row.target || '',
        ip_address: row.ip_address || '',
        severity: (row.severity || 'info') as Severity,
        metadata: row.metadata || {},
      }));

      setAllLogs(mapped);
      const { data: archives, error: archiveError } = await supabase
        .from('live_score_conflict_archive_audit')
        .select('id, local_action_id, actor_id, actor_name, actor_role, competition_id, pairing_id, discipline, score_payload, pairing_snapshot, verification_note, archived_at')
        .order('archived_at', { ascending: false })
        .limit(100);
      if (archiveError) {
        setScoreConflictArchives([]);
        setScoreConflictArchiveError('Historique des archivages indisponible. Vérifiez la migration Supabase et les droits du compte.');
      } else {
        setScoreConflictArchives((archives ?? []) as ScoreConflictArchiveAudit[]);
        setScoreConflictArchiveError(null);
      }
      setLastRefreshed(new Date());
    } catch (err: any) {
      setError(err?.message || 'Erreur de chargement');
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
      .channel('admin_audit_events_realtime')
       .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_audit_events' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        const row = payload.new as any;
        const newEntry: AuditEntry = {
          id: row.id,
          timestamp: row.created_at,
          user_name: row.actor_name || '',
          user_email: row.actor_email || '',
          user_role: row.actor_role || '',
          action_type: row.action_type as ActionType,
          description: row.description || '',
          target: row.target || '',
          ip_address: row.ip_address || '',
          severity: (row.severity || 'info') as Severity,
          metadata: row.metadata || {},
        };
        setAllLogs((prev) => [newEntry, ...prev]);
        setLastRefreshed(new Date());
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  const uniqueUsers = Array.from(new Set(allLogs.map((l) => l.user_name))).filter(Boolean);

  const filtered = allLogs.filter((entry) => {
    const matchSearch =
      !searchQuery ||
      entry.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.user_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.target.toLowerCase().includes(searchQuery.toLowerCase());
    const matchUser = filterUser === 'all' || entry.user_name === filterUser;
    const matchAction = filterAction === 'all' || entry.action_type === filterAction;
    const matchSeverity = filterSeverity === 'all' || entry.severity === filterSeverity;
    const entryDate = new Date(entry.timestamp);
    const matchFrom = !dateFrom || entryDate >= new Date(dateFrom);
    const matchTo = !dateTo || entryDate <= new Date(dateTo + 'T23:59:59Z');
    return matchSearch && matchUser && matchAction && matchSeverity && matchFrom && matchTo;
  });

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const activeFiltersCount = [
    filterUser !== 'all', filterAction !== 'all', filterSeverity !== 'all', !!dateFrom, !!dateTo,
  ].filter(Boolean).length;

  function clearFilters() {
    setFilterUser('all'); setFilterAction('all'); setFilterSeverity('all');
    setDateFrom(''); setDateTo(''); setSearchQuery(''); setCurrentPage(1);
  }

  const summaryStats = {
    total: allLogs.length,
    critical: allLogs.filter((l) => l.severity === 'critical').length,
    today: allLogs.filter((l) => new Date(l.timestamp).toDateString() === new Date().toDateString()).length,
    permissions: allLogs.filter((l) => l.action_type === 'permission_changed').length,
  };

  function exportCSV() {
    const headers = ['ID', 'Horodatage', 'Utilisateur', 'Email', 'Rôle', 'Type', 'Description', 'Cible', 'Sévérité', 'IP'];
    const rows = filtered.map((e) => [
      e.id, e.timestamp, e.user_name, e.user_email, e.user_role,
      e.action_type, `"${e.description}"`, `"${e.target}"`, e.severity, e.ip_address,
    ]);
    const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `audit-trail-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:py-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shrink-0">
                <Shield size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-black text-gray-900">Journal d'Audit Admin</h1>
                <p className="text-xs sm:text-sm text-gray-500">Traçabilité complète de toutes les actions administratives</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {lastRefreshed && (
                <span className="text-xs text-gray-400 flex items-center gap-1 hidden sm:flex">
                  <Clock size={11} /> Actualisé à {lastRefreshed.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              <button
                onClick={fetchLogs}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50 min-h-[40px]"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> <span className="hidden sm:inline">Actualiser</span>
              </button>
              <button
                onClick={exportCSV}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition-colors min-h-[40px]"
              >
                <Download size={14} /> <span className="hidden sm:inline">Exporter CSV</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* Summary Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Actions', value: summaryStats.total, icon: <CheckCircle size={16} />, color: 'text-blue-600 bg-blue-50 border-blue-200' },
            { label: 'Actions Critiques', value: summaryStats.critical, icon: <AlertTriangle size={16} />, color: 'text-red-600 bg-red-50 border-red-200' },
            { label: "Aujourd'hui", value: summaryStats.today, icon: <Calendar size={16} />, color: 'text-green-600 bg-green-50 border-green-200' },
            { label: 'Permissions Modifiées', value: summaryStats.permissions, icon: <Key size={16} />, color: 'text-purple-600 bg-purple-50 border-purple-200' },
          ].map((s) => (
            <div key={s.label} className={`bg-white rounded-2xl border p-4 flex items-center gap-3 ${s.color.split(' ').slice(1).join(' ')}`}>
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${s.color.split(' ')[1]} ${s.color.split(' ')[0]}`}>
                {s.icon}
              </div>
              <div>
                <p className="text-xl font-black text-gray-900">{loading ? '—' : s.value}</p>
                <p className="text-xs text-gray-500">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Error Banner */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-2 text-sm text-red-700">
            <AlertTriangle size={15} /> {error}
          </div>
        )}

        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <div className="flex flex-col gap-1 border-b border-gray-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Archivages des scores conflictuels</h2>
              <p className="mt-1 text-xs text-gray-500">Historique serveur immuable, limité aux 100 décisions les plus récentes.</p>
            </div>
            <span className="text-xs font-semibold text-gray-500">{scoreConflictArchives.length} trace(s)</span>
          </div>
          {scoreConflictArchiveError ? (
            <p role="status" className="px-4 py-4 text-sm text-amber-800">{scoreConflictArchiveError}</p>
          ) : scoreConflictArchives.length === 0 ? (
            <p className="px-4 py-4 text-sm text-gray-500">Aucun score conflictuel archivé pour le moment.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {scoreConflictArchives.map((entry) => (
                <details key={entry.id} className="px-4 py-3">
                  <summary className="flex cursor-pointer list-none flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-gray-900">
                        {entry.discipline.toUpperCase()} · {entry.actor_name || 'Arbitre'}
                      </span>
                      <span className="mt-0.5 block text-xs text-gray-500">
                        {new Date(entry.archived_at).toLocaleString('fr-FR')} · Compétition {entry.competition_id}
                        {entry.pairing_id ? ` · Combat ${entry.pairing_id}` : ' · Saisie libre'}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                      {entry.actor_role}
                    </span>
                  </summary>
                  <div className="mt-3 grid gap-3 border-t border-gray-100 pt-3 lg:grid-cols-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Confirmation</p>
                      <p className="mt-1 text-sm text-gray-700">{entry.verification_note}</p>
                      <p className="mt-2 break-all text-[11px] text-gray-500">Action locale : {entry.local_action_id}</p>
                      <p className="break-all text-[11px] text-gray-500">Trace serveur : {entry.id}</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Score conservé</p>
                        <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-2 text-[10px] text-gray-700">
                          {JSON.stringify(entry.score_payload, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Combat de référence</p>
                        <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-2 text-[10px] text-gray-700">
                          {JSON.stringify(entry.pairing_snapshot, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          )}
        </section>

        {/* Search + Filter Bar */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher par utilisateur, action, cible…"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
              />
            </div>

            {/* Filter Toggle */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ${showFilters ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              <Filter size={14} />
              Filtres
              {activeFiltersCount > 0 && (
                <span className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center ${showFilters ? 'bg-white text-primary-600' : 'bg-primary-600 text-white'}`}>
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {activeFiltersCount > 0 && (
              <button onClick={clearFilters} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-500 hover:bg-gray-50 transition-colors">
                <X size={13} /> Effacer
              </button>
            )}
          </div>

          {/* Expanded Filters */}
          {showFilters && (
            <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* User Filter */}
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Utilisateur</label>
                <select
                  value={filterUser}
                  onChange={(e) => { setFilterUser(e.target.value); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none"
                >
                  <option value="all">Tous les utilisateurs</option>
                  {uniqueUsers.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>

              {/* Action Type Filter */}
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Type d'action</label>
                <select
                  value={filterAction}
                  onChange={(e) => { setFilterAction(e.target.value as ActionType | 'all'); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none"
                >
                  <option value="all">Toutes les actions</option>
                  {(Object.keys(ACTION_CONFIG) as ActionType[]).map((k) => (
                    <option key={k} value={k}>{ACTION_CONFIG[k].label}</option>
                  ))}
                </select>
              </div>

              {/* Severity Filter */}
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Sévérité</label>
                <select
                  value={filterSeverity}
                  onChange={(e) => { setFilterSeverity(e.target.value as Severity | 'all'); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none"
                >
                  <option value="all">Toutes</option>
                  <option value="info">Info</option>
                  <option value="warning">Avertissement</option>
                  <option value="critical">Critique</option>
                </select>
              </div>

              {/* Date Range */}
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Période</label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => { setDateFrom(e.target.value); setCurrentPage(1); }}
                    className="flex-1 px-2 py-2 rounded-xl border border-gray-200 text-xs bg-white focus:ring-2 focus:ring-primary-500 outline-none"
                  />
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => { setDateTo(e.target.value); setCurrentPage(1); }}
                    className="flex-1 px-2 py-2 rounded-xl border border-gray-200 text-xs bg-white focus:ring-2 focus:ring-primary-500 outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Results Count */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">
            <span className="font-semibold text-gray-800">{filtered.length}</span> entrée{filtered.length !== 1 ? 's' : ''} trouvée{filtered.length !== 1 ? 's' : ''}
            {activeFiltersCount > 0 && <span className="text-primary-600 ml-1">(filtré)</span>}
          </p>
          <p className="text-xs text-gray-400">Page {currentPage} / {Math.max(1, totalPages)}</p>
        </div>

        {/* Audit Log Table */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="py-16 text-center">
              <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-gray-500">Chargement des événements…</p>
            </div>
          ) : paginated.length === 0 ? (
            <div className="py-16 text-center">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-3">
                <Search size={20} className="text-gray-400" />
              </div>
              <p className="text-sm font-semibold text-gray-600">Aucune entrée trouvée</p>
              <p className="text-xs text-gray-400 mt-1">Essayez de modifier vos filtres</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Horodatage</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Utilisateur</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Type d'action</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Description</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Sévérité</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">IP</th>
                    <th className="px-4 py-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginated.map((entry) => {
                    const { date, time } = formatTimestamp(entry.timestamp);
                    return (
                      <tr
                        key={entry.id}
                        className={`hover:bg-gray-50 transition-colors cursor-pointer ${entry.severity === 'critical' ? 'border-l-2 border-l-red-400' : entry.severity === 'warning' ? 'border-l-2 border-l-amber-400' : ''}`}
                        onClick={() => setSelectedEntry(entry)}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-xs font-semibold text-gray-800">{date}</p>
                          <p className="text-[10px] text-gray-400 font-mono">{time}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-xs font-bold flex-shrink-0">
                              {entry.user_name.charAt(0)}
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-gray-900 whitespace-nowrap">{entry.user_name}</p>
                              <p className="text-[10px] text-gray-400">{entry.user_role}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <ActionBadge type={entry.action_type} />
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="text-xs text-gray-700 line-clamp-2">{entry.description}</p>
                          <p className="text-[10px] text-gray-400 mt-0.5">{entry.target}</p>
                        </td>
                        <td className="px-4 py-3">
                          <SeverityBadge severity={entry.severity} />
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs font-mono text-gray-500">{entry.ip_address}</span>
                        </td>
                        <td className="px-4 py-3">
                          <button className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-primary-50 hover:text-primary-600 flex items-center justify-center transition-colors">
                            <Eye size={13} className="text-gray-500" />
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
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const page = i + 1;
                  return (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`w-7 h-7 rounded-lg text-xs font-medium transition-colors ${currentPage === page ? 'bg-primary-600 text-white' : 'text-gray-600 hover:bg-white border border-gray-200'}`}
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
      {selectedEntry && <DetailDrawer entry={selectedEntry} onClose={() => setSelectedEntry(null)} />}
    </div>
  );
}
