'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  ShieldCheck, Search, Filter, Download, RefreshCw, ChevronLeft, ChevronRight,
  X, Globe, Clock, User, AlertTriangle, CheckCircle, Info, LogIn, UserCheck,
  Trophy, Eye, ChevronDown, Lock, Activity, FileText,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type EventCategory = 'score_change' | 'role_assignment' | 'access_attempt' | 'all';

interface ComplianceEntry {
  id: string;
  user_id: string | null;
  user_name: string;
  user_role: string;
  action_type: string;
  entity_type: string;
  entity_name: string;
  entity_id: string;
  description: string;
  status: 'success' | 'warning' | 'error' | 'info';
  ip_address: string;
  details: Record<string, unknown>;
  changes: Array<{ field?: string; from?: unknown; to?: unknown }>;
  created_at: string;
  category: EventCategory;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const CATEGORY_CONFIG: Record<Exclude<EventCategory, 'all'>, {
  label: string;
  icon: React.ReactNode;
  color: string;
  bg: string;
  border: string;
  dot: string;
  description: string;
}> = {
  score_change: {
    label: 'Changement de score',
    icon: <Trophy size={14} />,
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
    description: 'Modifications de scores de compétition',
  },
  role_assignment: {
    label: 'Assignation de rôle',
    icon: <UserCheck size={14} />,
    color: 'text-indigo-700',
    bg: 'bg-indigo-50',
    border: 'border-indigo-200',
    dot: 'bg-indigo-500',
    description: 'Attributions et révocations de rôles',
  },
  access_attempt: {
    label: 'Tentative d\'accès',
    icon: <LogIn size={14} />,
    color: 'text-violet-700',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
    dot: 'bg-violet-500',
    description: 'Connexions et tentatives d\'authentification',
  },
};

const STATUS_CONFIG = {
  success: { label: 'Succès', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500', icon: <CheckCircle size={11} /> },
  warning: { label: 'Avertissement', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500', icon: <AlertTriangle size={11} /> },
  error:   { label: 'Erreur', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', dot: 'bg-red-500', icon: <AlertTriangle size={11} /> },
  info:    { label: 'Info', color: 'text-sky-700', bg: 'bg-sky-50', border: 'border-sky-200', dot: 'bg-sky-500', icon: <Info size={11} /> },
};

const PAGE_SIZE = 20;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function categorize(row: { action_type: string; entity_type: string }): EventCategory {
  const at = row.action_type;
  const et = row.entity_type;
  if (at === 'login') return 'access_attempt';
  if (at === 'assign' || (at === 'update' && et === 'user')) return 'role_assignment';
  if ((at === 'update' || at === 'create') && (et === 'competition' || et === 'grade')) return 'score_change';
  return 'score_change'; // fallback for filtered query
}

function formatTs(ts: string) {
  const d = new Date(ts);
  return {
    date: d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    iso: d.toISOString(),
  };
}

function CategoryBadge({ cat }: { cat: Exclude<EventCategory, 'all'> }) {
  const cfg = CATEGORY_CONFIG[cat];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function StatusBadge({ status }: { status: 'success' | 'warning' | 'error' | 'info' }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

// ─── Detail Drawer ────────────────────────────────────────────────────────────

function DetailDrawer({ entry, onClose }: { entry: ComplianceEntry; onClose: () => void }) {
  const { date, time } = formatTs(entry.created_at);
  const cat = entry.category as Exclude<EventCategory, 'all'>;
  const catCfg = CATEGORY_CONFIG[cat];
  const statusCfg = STATUS_CONFIG[entry.status];
  const hasChanges = Array.isArray(entry.changes) && entry.changes.length > 0;
  const hasDetails = entry.details && Object.keys(entry.details).length > 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl overflow-y-auto flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white">
          <div>
            <p className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">Détail — Conformité</p>
            <p className="text-sm font-black text-gray-900 mt-0.5 font-mono">#{entry.id.slice(0, 8).toUpperCase()}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors">
            <X size={14} className="text-gray-600" />
          </button>
        </div>

        <div className="flex-1 p-6 space-y-5">
          {/* Category + Status */}
          <div className="flex items-center gap-2 flex-wrap">
            <CategoryBadge cat={cat} />
            <StatusBadge status={entry.status} />
          </div>

          {/* Timestamp */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center flex-shrink-0">
              <Clock size={15} className="text-gray-500" />
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">Horodatage</p>
              <p className="text-sm font-bold text-gray-800">{date} à {time}</p>
            </div>
          </div>

          {/* Actor */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Utilisateur</p>
            <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-gray-200">
              <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-black text-sm flex-shrink-0">
                {entry.user_name ? entry.user_name.charAt(0).toUpperCase() : '?'}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 truncate">{entry.user_name || '—'}</p>
                <p className="text-[10px] text-gray-400 font-mono mt-0.5 truncate">ID: {entry.user_id || 'N/A'}</p>
                {entry.user_role && (
                  <span className="inline-block mt-1 px-2 py-0.5 bg-primary-50 text-primary-700 text-[10px] font-semibold rounded-full border border-primary-200">
                    {entry.user_role}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* IP Address */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Adresse IP</p>
            <div className="flex items-center gap-2 p-3 bg-white rounded-xl border border-gray-200">
              <div className="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                <Globe size={13} className="text-gray-500" />
              </div>
              <span className="text-sm font-mono text-gray-700">{entry.ip_address || '—'}</span>
            </div>
          </div>

          {/* Action */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Action & Entité</p>
            <div className="p-3 bg-white rounded-xl border border-gray-200 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${catCfg.bg} ${catCfg.color}`}>
                  {entry.action_type}
                </span>
                <span className="text-xs text-gray-500">{entry.entity_type}</span>
                {entry.entity_name && <span className="text-xs font-semibold text-gray-700">· {entry.entity_name}</span>}
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">{entry.description}</p>
              {entry.entity_id && (
                <p className="text-[10px] font-mono text-gray-400">Entité ID: {entry.entity_id}</p>
              )}
            </div>
          </div>

          {/* Changes diff */}
          {hasChanges && (
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Modifications</p>
              <div className="bg-gray-900 rounded-xl p-4 space-y-2 max-h-48 overflow-y-auto">
                {entry.changes.map((change, i) => (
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
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Détails supplémentaires</p>
              <div className="bg-gray-900 rounded-xl p-4 space-y-1.5 max-h-48 overflow-y-auto">
                {Object.entries(entry.details).map(([k, v]) => (
                  <div key={k} className="flex items-start gap-2 text-xs font-mono">
                    <span className="text-blue-400 flex-shrink-0">{k}:</span>
                    <span className="text-green-300 break-all">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ComplianceAuditLogPage() {
  const { user } = useAuth();

  const [entries, setEntries] = useState<ComplianceEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<EventCategory>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'success' | 'warning' | 'error' | 'info'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<ComplianceEntry | null>(null);

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();

      // Fetch audit_logs filtered to compliance-relevant events
      const { data, error: fetchError } = await supabase
        .from('audit_logs')
        .select('*')
        .in('action_type', ['login', 'assign', 'update', 'create'])
        .order('created_at', { ascending: false })
        .limit(1000);

      if (fetchError) {
        setError(fetchError.message);
        return;
      }

      const mapped: ComplianceEntry[] = (data || []).map((row: Record<string, unknown>) => ({
        id: String(row.id ?? ''),
        user_id: row.user_id ? String(row.user_id) : null,
        user_name: String(row.user_name ?? ''),
        user_role: String(row.user_role ?? ''),
        action_type: String(row.action_type ?? ''),
        entity_type: String(row.entity_type ?? ''),
        entity_name: String(row.entity_name ?? ''),
        entity_id: String(row.entity_id ?? ''),
        description: String(row.description ?? ''),
        status: (row.status as 'success' | 'warning' | 'error' | 'info') ?? 'info',
        ip_address: String(row.ip_address ?? ''),
        details: (row.details as Record<string, unknown>) ?? {},
        changes: (row.changes as Array<{ field?: string; from?: unknown; to?: unknown }>) ?? [],
        created_at: String(row.created_at ?? ''),
        category: categorize({ action_type: String(row.action_type ?? ''), entity_type: String(row.entity_type ?? '') }),
      }));

      setEntries(mapped);
      setLastRefreshed(new Date());
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  // Filtered entries
  const filtered = entries.filter((e) => {
    const matchesSearch =
      searchQuery === '' ||
      e.user_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.ip_address.includes(searchQuery) ||
      (e.user_id && e.user_id.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesCategory = filterCategory === 'all' || e.category === filterCategory;
    const matchesStatus = filterStatus === 'all' || e.status === filterStatus;
    const matchesDateFrom = !dateFrom || new Date(e.created_at) >= new Date(dateFrom);
    const matchesDateTo = !dateTo || new Date(e.created_at) <= new Date(dateTo + 'T23:59:59');
    return matchesSearch && matchesCategory && matchesStatus && matchesDateFrom && matchesDateTo;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  // KPI counts
  const scoreChanges = entries.filter((e) => e.category === 'score_change').length;
  const roleAssignments = entries.filter((e) => e.category === 'role_assignment').length;
  const accessAttempts = entries.filter((e) => e.category === 'access_attempt').length;
  const failedAccess = entries.filter((e) => e.category === 'access_attempt' && e.status === 'error').length;

  const exportCSV = () => {
    const headers = ['ID', 'Horodatage', 'Catégorie', 'Utilisateur', 'User ID', 'Rôle', 'IP', 'Action', 'Entité', 'Description', 'Statut'];
    const rows = filtered.map((e) => {
      const cat = e.category !== 'all' ? CATEGORY_CONFIG[e.category as Exclude<EventCategory, 'all'>].label : '';
      return [
        e.id.slice(0, 8),
        new Date(e.created_at).toLocaleString('fr-FR'),
        cat,
        e.user_name,
        e.user_id || '',
        e.user_role,
        e.ip_address,
        e.action_type,
        e.entity_type,
        e.description,
        STATUS_CONFIG[e.status].label,
      ];
    });
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `compliance-audit-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <TopBar />
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

          {/* ── Header ── */}
          <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center shadow-lg flex-shrink-0">
                <ShieldCheck size={22} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">Journal d'Audit — Conformité</h1>
                <p className="text-sm text-gray-500 mt-0.5">Scores · Rôles · Accès — Traçabilité complète pour conformité & litiges</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {lastRefreshed && (
                <span className="text-[11px] text-gray-400 hidden sm:block">
                  Actualisé à {lastRefreshed.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              <button
                onClick={fetchEntries}
                disabled={loading}
                className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-100 flex items-center gap-2 text-sm font-medium text-gray-700 transition-colors disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Actualiser
              </button>
              <button
                onClick={exportCSV}
                className="px-3 py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-900 flex items-center gap-2 text-sm font-semibold transition-colors"
              >
                <Download size={14} />
                Exporter CSV
              </button>
            </div>
          </div>

          {/* ── KPI Cards ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {[
              { label: 'Changements de scores', value: scoreChanges, icon: <Trophy size={16} />, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', cat: 'score_change' as EventCategory },
              { label: 'Assignations de rôles', value: roleAssignments, icon: <UserCheck size={16} />, color: 'text-indigo-600', bg: 'bg-indigo-50', border: 'border-indigo-200', cat: 'role_assignment' as EventCategory },
              { label: 'Tentatives d\'accès', value: accessAttempts, icon: <LogIn size={16} />, color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-200', cat: 'access_attempt' as EventCategory },
              { label: 'Accès refusés', value: failedAccess, icon: <Lock size={16} />, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', cat: 'access_attempt' as EventCategory },
            ].map((kpi) => (
              <button
                key={kpi.label}
                onClick={() => { setFilterCategory(kpi.cat); setCurrentPage(1); }}
                className={`bg-white rounded-xl border p-4 text-left hover:shadow-md transition-all ${filterCategory === kpi.cat && kpi.label !== 'Accès refusés' ? 'ring-2 ring-slate-400' : 'border-gray-200'}`}
              >
                <div className={`w-8 h-8 rounded-lg ${kpi.bg} ${kpi.border} border flex items-center justify-center mb-3`}>
                  <span className={kpi.color}>{kpi.icon}</span>
                </div>
                <p className="text-2xl font-black text-gray-900">{kpi.value}</p>
                <p className="text-xs text-gray-500 mt-0.5 leading-tight">{kpi.label}</p>
              </button>
            ))}
          </div>

          {/* ── Category Tabs ── */}
          <div className="flex items-center gap-2 mb-5 overflow-x-auto pb-1">
            {(['all', 'score_change', 'role_assignment', 'access_attempt'] as EventCategory[]).map((cat) => {
              const isActive = filterCategory === cat;
              const cfg = cat !== 'all' ? CATEGORY_CONFIG[cat] : null;
              return (
                <button
                  key={cat}
                  onClick={() => { setFilterCategory(cat); setCurrentPage(1); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {cfg ? cfg.icon : <Activity size={12} />}
                  {cat === 'all' ? 'Tous les événements' : cfg!.label}
                  <span className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'}`}>
                    {cat === 'all' ? entries.length : entries.filter((e) => e.category === cat).length}
                  </span>
                </button>
              );
            })}
          </div>

          {/* ── Search & Filters ── */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 mb-5">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
              <div className="flex-1 relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher par utilisateur, description, IP, User ID..."
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                  className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
                />
              </div>
              <button
                onClick={() => setShowFilters(!showFilters)}
                className={`px-3 py-2 border rounded-lg flex items-center gap-2 text-sm font-medium transition-colors ${showFilters ? 'bg-slate-800 text-white border-slate-800' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}
              >
                <Filter size={14} />
                Filtres
                <ChevronDown size={12} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {showFilters && (
              <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block mb-1">Statut</label>
                  <select
                    value={filterStatus}
                    onChange={(e) => { setFilterStatus(e.target.value as typeof filterStatus); setCurrentPage(1); }}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                  >
                    <option value="all">Tous</option>
                    {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block mb-1">Date de début</label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => { setDateFrom(e.target.value); setCurrentPage(1); }}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block mb-1">Date de fin</label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => { setDateTo(e.target.value); setCurrentPage(1); }}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                </div>
              </div>
            )}
          </div>

          {/* ── Results count ── */}
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs text-gray-500">
              <span className="font-bold text-gray-800">{filtered.length}</span> entrée{filtered.length !== 1 ? 's' : ''} trouvée{filtered.length !== 1 ? 's' : ''}
              {filtered.length !== entries.length && <span className="ml-1 text-gray-400">sur {entries.length} total</span>}
            </p>
            {(filterCategory !== 'all' || filterStatus !== 'all' || searchQuery || dateFrom || dateTo) && (
              <button
                onClick={() => { setFilterCategory('all'); setFilterStatus('all'); setSearchQuery(''); setDateFrom(''); setDateTo(''); setCurrentPage(1); }}
                className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1 font-medium"
              >
                <X size={11} /> Réinitialiser
              </button>
            )}
          </div>

          {/* ── Table ── */}
          {loading ? (
            <div className="bg-white rounded-xl border border-gray-200 p-16 text-center">
              <div className="inline-block w-8 h-8 border-4 border-gray-200 border-t-slate-700 rounded-full animate-spin" />
              <p className="text-gray-500 mt-3 text-sm">Chargement des entrées d'audit...</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-red-700">
              <div className="flex items-center gap-2 mb-1">
                <AlertTriangle size={16} />
                <p className="font-bold text-sm">Erreur de chargement</p>
              </div>
              <p className="text-sm">{error}</p>
              <button onClick={fetchEntries} className="mt-3 px-3 py-1.5 bg-red-100 hover:bg-red-200 rounded-lg text-xs font-semibold transition-colors">
                Réessayer
              </button>
            </div>
          ) : paginated.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-16 text-center">
              <div className="w-14 h-14 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-4">
                <FileText size={24} className="text-gray-400" />
              </div>
              <p className="text-gray-600 font-semibold">Aucune entrée trouvée</p>
              <p className="text-gray-400 text-sm mt-1">Modifiez vos filtres ou attendez de nouvelles activités.</p>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              {/* Table header */}
              <div className="hidden lg:grid grid-cols-[1fr_140px_160px_120px_80px_40px] gap-4 px-5 py-3 bg-gray-50 border-b border-gray-200">
                {['Utilisateur / Action', 'Catégorie', 'Horodatage', 'Adresse IP', 'Statut', ''].map((h) => (
                  <p key={h} className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">{h}</p>
                ))}
              </div>

              {/* Rows */}
              <div className="divide-y divide-gray-100">
                {paginated.map((entry) => {
                  const { date, time } = formatTs(entry.created_at);
                  const cat = entry.category as Exclude<EventCategory, 'all'>;
                  const catCfg = CATEGORY_CONFIG[cat];
                  const statusCfg = STATUS_CONFIG[entry.status];

                  return (
                    <div
                      key={entry.id}
                      className="px-5 py-3.5 hover:bg-gray-50 transition-colors cursor-pointer"
                      onClick={() => setSelectedEntry(entry)}
                    >
                      {/* Mobile layout */}
                      <div className="lg:hidden space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-black text-xs flex-shrink-0">
                              {entry.user_name ? entry.user_name.charAt(0).toUpperCase() : '?'}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-gray-900 truncate">{entry.user_name || '—'}</p>
                              <p className="text-xs text-gray-500 truncate">{entry.description}</p>
                            </div>
                          </div>
                          <CategoryBadge cat={cat} />
                        </div>
                        <div className="flex items-center gap-3 text-xs text-gray-400 flex-wrap">
                          <span className="flex items-center gap-1"><Clock size={10} /> {date} {time}</span>
                          {entry.ip_address && <span className="flex items-center gap-1"><Globe size={10} /> {entry.ip_address}</span>}
                          <StatusBadge status={entry.status} />
                        </div>
                      </div>

                      {/* Desktop layout */}
                      <div className="hidden lg:grid grid-cols-[1fr_140px_160px_120px_80px_40px] gap-4 items-center">
                        {/* User + action */}
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-black text-xs flex-shrink-0">
                            {entry.user_name ? entry.user_name.charAt(0).toUpperCase() : '?'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-gray-900 truncate">{entry.user_name || '—'}</p>
                            <p className="text-xs text-gray-400 truncate">{entry.description}</p>
                          </div>
                        </div>

                        {/* Category */}
                        <div>
                          <CategoryBadge cat={cat} />
                        </div>

                        {/* Timestamp */}
                        <div>
                          <p className="text-xs font-semibold text-gray-700">{date}</p>
                          <p className="text-[11px] text-gray-400 font-mono">{time}</p>
                        </div>

                        {/* IP */}
                        <div>
                          <p className="text-xs font-mono text-gray-600">{entry.ip_address || '—'}</p>
                          {entry.user_id && (
                            <p className="text-[10px] font-mono text-gray-400 truncate" title={entry.user_id}>
                              {entry.user_id.slice(0, 8)}…
                            </p>
                          )}
                        </div>

                        {/* Status */}
                        <div>
                          <StatusBadge status={entry.status} />
                        </div>

                        {/* View */}
                        <button
                          onClick={(e) => { e.stopPropagation(); setSelectedEntry(entry); }}
                          className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 flex items-center justify-center transition-colors"
                        >
                          <Eye size={12} className="text-gray-500" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between px-5 py-3 border-t border-gray-200 bg-gray-50">
                  <p className="text-xs text-gray-500">
                    Page <span className="font-bold">{currentPage}</span> sur <span className="font-bold">{totalPages}</span>
                    <span className="ml-2 text-gray-400">({filtered.length} entrées)</span>
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="w-7 h-7 rounded-lg border border-gray-300 flex items-center justify-center hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      const page = currentPage <= 3 ? i + 1 : currentPage + i - 2;
                      if (page < 1 || page > totalPages) return null;
                      return (
                        <button
                          key={page}
                          onClick={() => setCurrentPage(page)}
                          className={`w-7 h-7 rounded-lg text-xs font-bold transition-colors ${page === currentPage ? 'bg-slate-800 text-white' : 'border border-gray-300 hover:bg-gray-100 text-gray-700'}`}
                        >
                          {page}
                        </button>
                      );
                    })}
                    <button
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className="w-7 h-7 rounded-lg border border-gray-300 flex items-center justify-center hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Detail Drawer */}
      {selectedEntry && (
        <DetailDrawer entry={selectedEntry} onClose={() => setSelectedEntry(null)} />
      )}
    </>
  );
}
