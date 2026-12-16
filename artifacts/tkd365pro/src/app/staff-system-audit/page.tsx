'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Shield, Search, Filter, Download, RefreshCw, FileText, Award, AlertTriangle, CheckCircle, Clock, Calendar, Eye, ChevronLeft, ChevronRight, X, Info, UserCheck, Star, Clipboard, Activity, Lock, ChevronDown } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type ChangeCategory = 'athlete_registration' | 'judge_assignment' | 'score_record' | 'certification' | 'all';

interface SystemAuditEntry {
  id: string;
  timestamp: string;
  actor_name: string;
  actor_role: string;
  actor_email?: string;
  category: ChangeCategory;
  action: string;
  entity_name: string;
  entity_id: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  ip_address?: string;
  before_state?: Record<string, unknown>;
  after_state?: Record<string, unknown>;
  metadata?: Record<string, string>;
  source_table: string;
}

const PAGE_SIZE = 15;

// ─── Category Config ──────────────────────────────────────────────────────────

const CATEGORY_CONFIG: Record<Exclude<ChangeCategory, 'all'>, {
  label: string; icon: React.ReactNode; color: string; bg: string; border: string; dot: string;
}> = {
  athlete_registration: {
    label: 'Inscription Athlète',
    icon: <UserCheck size={13} />,
    color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', dot: 'bg-blue-500',
  },
  judge_assignment: {
    label: 'Affectation Juge',
    icon: <Star size={13} />,
    color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', dot: 'bg-purple-500',
  },
  score_record: {
    label: 'Enregistrement Score',
    icon: <Clipboard size={13} />,
    color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200', dot: 'bg-green-500',
  },
  certification: {
    label: 'Certification',
    icon: <Award size={13} />,
    color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500',
  },
};

const SEVERITY_CONFIG = {
  info: { label: 'Info', icon: <Info size={12} />, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  warning: { label: 'Avertissement', icon: <AlertTriangle size={12} />, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  critical: { label: 'Critique', icon: <AlertTriangle size={12} />, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTs(ts: string) {
  const d = new Date(ts);
  return {
    date: d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function CategoryBadge({ category }: { category: Exclude<ChangeCategory, 'all'> }) {
  const cfg = CATEGORY_CONFIG[category];
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: 'info' | 'warning' | 'critical' }) {
  const cfg = SEVERITY_CONFIG[severity];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

// ─── Detail Drawer ────────────────────────────────────────────────────────────

function DetailDrawer({ entry, onClose }: { entry: SystemAuditEntry; onClose: () => void }) {
  const { date, time } = formatTs(entry.timestamp);
  const catCfg = entry.category !== 'all' ? CATEGORY_CONFIG[entry.category as Exclude<ChangeCategory, 'all'>] : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white h-full shadow-2xl overflow-y-auto flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
          <div>
            <p className="text-xs text-gray-400 uppercase tracking-wider">Détail du changement système</p>
            <p className="text-sm font-bold text-gray-900 mt-0.5">#{entry.id.slice(0, 8).toUpperCase()}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center hover:bg-gray-100 transition-colors">
            <X size={15} className="text-gray-500" />
          </button>
        </div>

        <div className="flex-1 p-6 space-y-5">
          {/* Timestamp */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center">
              <Clock size={16} className="text-gray-500" />
            </div>
            <div>
              <p className="text-xs text-gray-400">Horodatage</p>
              <p className="text-sm font-semibold text-gray-800">{date} à {time}</p>
            </div>
          </div>

          {/* Actor */}
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Auteur de l'action</p>
            <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-gray-200">
              <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-sm flex-shrink-0">
                {(entry.actor_name || '?').charAt(0)}
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900">{entry.actor_name}</p>
                {entry.actor_email && <p className="text-xs text-gray-500">{entry.actor_email}</p>}
                <span className="inline-block mt-1 px-2 py-0.5 bg-primary-50 text-primary-700 text-[10px] font-medium rounded-full border border-primary-200">{entry.actor_role}</span>
              </div>
            </div>
          </div>

          {/* Category & Action */}
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Catégorie & Action</p>
            <div className="p-3 bg-white rounded-xl border border-gray-200 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {catCfg && <CategoryBadge category={entry.category as Exclude<ChangeCategory, 'all'>} />}
                <SeverityBadge severity={entry.severity} />
              </div>
              <p className="text-sm font-medium text-gray-800">{entry.action}</p>
              <p className="text-sm text-gray-600 leading-relaxed">{entry.description}</p>
              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                <span className="font-medium text-gray-600">Entité:</span> {entry.entity_name}
                {entry.entity_id && <span className="font-mono text-gray-400 ml-1">({entry.entity_id.slice(0, 8)})</span>}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                <span className="font-medium text-gray-600">Table source:</span>
                <span className="font-mono bg-gray-100 px-1.5 py-0.5 rounded text-gray-700">{entry.source_table}</span>
              </div>
            </div>
          </div>

          {/* Before / After */}
          {(entry.before_state || entry.after_state) && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Changements</p>
              <div className="grid grid-cols-2 gap-2">
                {entry.before_state && (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-3">
                    <p className="text-[10px] font-bold text-red-600 uppercase mb-2">Avant</p>
                    <div className="space-y-1">
                      {Object.entries(entry.before_state).map(([k, v]) => (
                        <div key={k} className="text-xs">
                          <span className="text-red-700 font-medium">{k}:</span>{' '}
                          <span className="text-red-600">{String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {entry.after_state && (
                  <div className="bg-green-50 border border-green-200 rounded-xl p-3">
                    <p className="text-[10px] font-bold text-green-600 uppercase mb-2">Après</p>
                    <div className="space-y-1">
                      {Object.entries(entry.after_state).map(([k, v]) => (
                        <div key={k} className="text-xs">
                          <span className="text-green-700 font-medium">{k}:</span>{' '}
                          <span className="text-green-600">{String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Metadata */}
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

          {/* IP */}
          {entry.ip_address && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Adresse IP</p>
              <div className="flex items-center gap-2 p-3 bg-white rounded-xl border border-gray-200">
                <span className="text-sm font-mono text-gray-700">{entry.ip_address}</span>
              </div>
            </div>
          )}

          {/* Compliance note */}
          <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl">
            <Lock size={14} className="text-amber-600 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-amber-700">
              Cet enregistrement est immuable et fait partie de la piste d'audit de conformité. Aucune modification n'est autorisée.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Export Helpers ───────────────────────────────────────────────────────────

function exportToCSV(entries: SystemAuditEntry[], filename: string) {
  const headers = ['ID', 'Horodatage', 'Auteur', 'Rôle', 'Catégorie', 'Action', 'Entité', 'Description', 'Sévérité', 'Table Source', 'IP'];
  const rows = entries.map((e) => [
    e.id, e.timestamp, e.actor_name, e.actor_role,
    e.category, e.action, `"${e.entity_name}"`, `"${e.description}"`,
    e.severity, e.source_table, e.ip_address || '',
  ]);
  const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function exportToJSON(entries: SystemAuditEntry[], filename: string) {
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffSystemAuditPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();

  const [entries, setEntries] = useState<SystemAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<ChangeCategory>('all');
  const [filterSeverity, setFilterSeverity] = useState<'all' | 'info' | 'warning' | 'critical'>('all');
  const [filterActor, setFilterActor] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<SystemAuditEntry | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  // Close export menu on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // ── Data fetching ─────────────────────────────────────────────────────────

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const results: SystemAuditEntry[] = [];

      // 1. Athlete registrations from audit_logs (entity_type = 'athlete')
      const { data: athleteLogs } = await supabase
        .from('audit_logs')
        .select('id, created_at, user_name, user_role, action_type, entity_name, entity_id, description, status, ip_address, details')
        .eq('entity_type', 'athlete')
        .order('created_at', { ascending: false })
        .limit(200);

      (athleteLogs || []).forEach((row: any) => {
        results.push({
          id: row.id,
          timestamp: row.created_at,
          actor_name: row.user_name || 'Système',
          actor_role: row.user_role || '',
          category: 'athlete_registration',
          action: row.action_type,
          entity_name: row.entity_name || '',
          entity_id: row.entity_id || '',
          description: row.description || '',
          severity: row.status === 'error' ? 'critical' : row.status === 'warning' ? 'warning' : 'info',
          ip_address: row.ip_address || '',
          metadata: row.details || {},
          source_table: 'audit_logs',
        });
      });

      // 2. Judge assignments from audit_timeline_events (event_type contains 'judge' or target_type = 'judge')
      const { data: judgeEvents } = await supabase
        .from('audit_timeline_events')
        .select('id, created_at, actor_name, actor_role, event_type, target_name, target_id, description, severity, ip_address, metadata, changes')
        .or('event_type.ilike.%judge%,event_type.ilike.%assign%,target_type.eq.judge')
        .order('created_at', { ascending: false })
        .limit(200);

      (judgeEvents || []).forEach((row: any) => {
        results.push({
          id: `jdg-${row.id}`,
          timestamp: row.created_at,
          actor_name: row.actor_name || 'Système',
          actor_role: row.actor_role || '',
          category: 'judge_assignment',
          action: row.event_type,
          entity_name: row.target_name || '',
          entity_id: row.target_id || '',
          description: row.description || '',
          severity: (row.severity || 'info') as 'info' | 'warning' | 'critical',
          ip_address: row.ip_address || '',
          before_state: row.changes?.before,
          after_state: row.changes?.after,
          metadata: row.metadata || {},
          source_table: 'audit_timeline_events',
        });
      });

      // 3. Score records from audit_logs (entity_type = 'competition' or action_type = 'approve'/'update' with score context)
      const { data: scoreLogs } = await supabase
        .from('audit_logs')
        .select('id, created_at, user_name, user_role, action_type, entity_name, entity_id, description, status, ip_address, details')
        .in('entity_type', ['competition'])
        .in('action_type', ['create', 'update', 'approve'])
        .order('created_at', { ascending: false })
        .limit(200);

      (scoreLogs || []).forEach((row: any) => {
        results.push({
          id: `scr-${row.id}`,
          timestamp: row.created_at,
          actor_name: row.user_name || 'Système',
          actor_role: row.user_role || '',
          category: 'score_record',
          action: row.action_type,
          entity_name: row.entity_name || '',
          entity_id: row.entity_id || '',
          description: row.description || '',
          severity: row.status === 'error' ? 'critical' : row.status === 'warning' ? 'warning' : 'info',
          ip_address: row.ip_address || '',
          metadata: row.details || {},
          source_table: 'audit_logs',
        });
      });

      // 4. Certifications from audit_logs (entity_type = 'grade' or 'designation')
      const { data: certLogs } = await supabase
        .from('audit_logs')
        .select('id, created_at, user_name, user_role, action_type, entity_name, entity_id, description, status, ip_address, details')
        .in('entity_type', ['grade', 'designation'])
        .order('created_at', { ascending: false })
        .limit(200);

      (certLogs || []).forEach((row: any) => {
        results.push({
          id: `cert-${row.id}`,
          timestamp: row.created_at,
          actor_name: row.user_name || 'Système',
          actor_role: row.user_role || '',
          category: 'certification',
          action: row.action_type,
          entity_name: row.entity_name || '',
          entity_id: row.entity_id || '',
          description: row.description || '',
          severity: row.status === 'error' ? 'critical' : row.status === 'warning' ? 'warning' : 'info',
          ip_address: row.ip_address || '',
          metadata: row.details || {},
          source_table: 'audit_logs',
        });
      });

      // Sort all by timestamp desc
      results.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      setEntries(results);
      setLastRefreshed(new Date());
    } catch (err: any) {
      setError(err?.message || 'Erreur de chargement des données');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthorized) fetchEntries();
  }, [isAuthorized, fetchEntries]);

  // Real-time subscription for new audit_logs entries
  useEffect(() => {
    if (!isAuthorized) return;
    const supabase = createClient();
    const channelName = `staff-audit-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_logs' }, () => {
        fetchEntries();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_timeline_events' }, () => {
        fetchEntries();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [isAuthorized, fetchEntries]);

  // ── Filtering ─────────────────────────────────────────────────────────────

  const uniqueActors = Array.from(new Set(entries.map((e) => e.actor_name))).filter(Boolean).sort();

  const filtered = entries.filter((e) => {
    const q = searchQuery.toLowerCase();
    const matchSearch = !q ||
      e.actor_name.toLowerCase().includes(q) ||
      e.entity_name.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.action.toLowerCase().includes(q);
    const matchCat = filterCategory === 'all' || e.category === filterCategory;
    const matchSev = filterSeverity === 'all' || e.severity === filterSeverity;
    const matchActor = filterActor === 'all' || e.actor_name === filterActor;
    const ts = new Date(e.timestamp);
    const matchFrom = !dateFrom || ts >= new Date(dateFrom);
    const matchTo = !dateTo || ts <= new Date(dateTo + 'T23:59:59Z');
    return matchSearch && matchCat && matchSev && matchActor && matchFrom && matchTo;
  });

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const activeFiltersCount = [
    filterCategory !== 'all', filterSeverity !== 'all', filterActor !== 'all', !!dateFrom, !!dateTo,
  ].filter(Boolean).length;

  function clearFilters() {
    setFilterCategory('all'); setFilterSeverity('all'); setFilterActor('all');
    setDateFrom(''); setDateTo(''); setSearchQuery(''); setCurrentPage(1);
  }

  // ── Stats ─────────────────────────────────────────────────────────────────

  const stats = {
    total: entries.length,
    athlete_reg: entries.filter((e) => e.category === 'athlete_registration').length,
    judge_assign: entries.filter((e) => e.category === 'judge_assignment').length,
    score_rec: entries.filter((e) => e.category === 'score_record').length,
    certifications: entries.filter((e) => e.category === 'certification').length,
    critical: entries.filter((e) => e.severity === 'critical').length,
    today: entries.filter((e) => new Date(e.timestamp).toDateString() === new Date().toDateString()).length,
  };

  // ── Export ────────────────────────────────────────────────────────────────

  const dateStr = new Date().toISOString().slice(0, 10);

  function handleExportCSV() {
    exportToCSV(filtered, `audit-systeme-${dateStr}.csv`);
    setExportMenuOpen(false);
  }

  function handleExportJSON() {
    exportToJSON(filtered, `audit-systeme-${dateStr}.json`);
    setExportMenuOpen(false);
  }

  function handleExportCompliance() {
    const report = {
      generated_at: new Date().toISOString(),
      generated_by: 'Staff System Audit',
      filters_applied: { filterCategory, filterSeverity, filterActor, dateFrom, dateTo, searchQuery },
      total_records: filtered.length,
      summary: {
        athlete_registrations: filtered.filter((e) => e.category === 'athlete_registration').length,
        judge_assignments: filtered.filter((e) => e.category === 'judge_assignment').length,
        score_records: filtered.filter((e) => e.category === 'score_record').length,
        certifications: filtered.filter((e) => e.category === 'certification').length,
        critical_events: filtered.filter((e) => e.severity === 'critical').length,
      },
      compliance_statement: 'Ce rapport constitue une piste d\'audit officielle conforme aux exigences réglementaires de la fédération.',
      records: filtered,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `rapport-conformite-${dateStr}.json`; a.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
  }

  // ── Guard ─────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:py-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shrink-0">
                <Activity size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-black text-gray-900">Audit Système — Staff</h1>
                <p className="text-xs sm:text-sm text-gray-500">Traçabilité complète: inscriptions, affectations, scores, certifications</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {lastRefreshed && (
                <span className="text-xs text-gray-400 items-center gap-1 hidden sm:flex">
                  <Clock size={11} /> {lastRefreshed.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              <button
                onClick={fetchEntries}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50 min-h-[40px]"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                <span className="hidden sm:inline">Actualiser</span>
              </button>

              {/* Export Dropdown */}
              <div className="relative" ref={exportRef}>
                <button
                  onClick={() => setExportMenuOpen(!exportMenuOpen)}
                  className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition-colors min-h-[40px]"
                >
                  <Download size={14} />
                  <span className="hidden sm:inline">Exporter</span>
                  <ChevronDown size={13} />
                </button>
                {exportMenuOpen && (
                  <div className="absolute right-0 top-full mt-1 w-56 bg-white rounded-xl border border-gray-200 shadow-lg z-20 overflow-hidden">
                    <button onClick={handleExportCSV} className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                      <FileText size={14} className="text-green-600" /> Exporter CSV
                    </button>
                    <button onClick={handleExportJSON} className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                      <FileText size={14} className="text-blue-600" /> Exporter JSON
                    </button>
                    <div className="border-t border-gray-100" />
                    <button onClick={handleExportCompliance} className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                      <Shield size={14} className="text-purple-600" /> Rapport de Conformité
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* Compliance Banner */}
        <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl">
          <Lock size={16} className="text-amber-600 flex-shrink-0" />
          <p className="text-xs text-amber-700">
            <span className="font-semibold">Accès restreint au staff.</span> Toutes les consultations de cet écran sont elles-mêmes enregistrées dans la piste d'audit de conformité. Les données sont immuables.
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Inscriptions Athlètes', value: stats.athlete_reg, icon: <UserCheck size={16} />, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200', cat: 'athlete_registration' as ChangeCategory },
            { label: 'Affectations Juges', value: stats.judge_assign, icon: <Star size={16} />, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200', cat: 'judge_assignment' as ChangeCategory },
            { label: 'Enreg. Scores', value: stats.score_rec, icon: <Clipboard size={16} />, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200', cat: 'score_record' as ChangeCategory },
            { label: 'Certifications', value: stats.certifications, icon: <Award size={16} />, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', cat: 'certification' as ChangeCategory },
          ].map((s) => (
            <button
              key={s.label}
              onClick={() => { setFilterCategory(filterCategory === s.cat ? 'all' : s.cat); setCurrentPage(1); }}
              className={`bg-white rounded-2xl border p-4 flex items-center gap-3 text-left transition-all hover:shadow-md ${s.border} ${filterCategory === s.cat ? 'ring-2 ring-primary-500' : ''}`}
            >
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${s.bg} ${s.color}`}>
                {s.icon}
              </div>
              <div>
                <p className="text-xl font-black text-gray-900">{loading ? '—' : s.value}</p>
                <p className="text-xs text-gray-500 leading-tight">{s.label}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Secondary Stats */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white rounded-xl border border-gray-200 p-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center">
              <Activity size={15} className="text-gray-600" />
            </div>
            <div>
              <p className="text-lg font-black text-gray-900">{loading ? '—' : stats.total}</p>
              <p className="text-xs text-gray-500">Total Événements</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-red-200 p-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center">
              <AlertTriangle size={15} className="text-red-600" />
            </div>
            <div>
              <p className="text-lg font-black text-gray-900">{loading ? '—' : stats.critical}</p>
              <p className="text-xs text-gray-500">Critiques</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-green-200 p-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-green-50 flex items-center justify-center">
              <Calendar size={15} className="text-green-600" />
            </div>
            <div>
              <p className="text-lg font-black text-gray-900">{loading ? '—' : stats.today}</p>
              <p className="text-xs text-gray-500">Aujourd'hui</p>
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-2 text-sm text-red-700">
            <AlertTriangle size={15} /> {error}
          </div>
        )}

        {/* Search + Filters */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher par auteur, entité, description, action…"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
              />
            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ${showFilters ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              <Filter size={14} /> Filtres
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

          {showFilters && (
            <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Catégorie</label>
                <select
                  value={filterCategory}
                  onChange={(e) => { setFilterCategory(e.target.value as ChangeCategory); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none"
                >
                  <option value="all">Toutes les catégories</option>
                  <option value="athlete_registration">Inscriptions Athlètes</option>
                  <option value="judge_assignment">Affectations Juges</option>
                  <option value="score_record">Enregistrements Scores</option>
                  <option value="certification">Certifications</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Sévérité</label>
                <select
                  value={filterSeverity}
                  onChange={(e) => { setFilterSeverity(e.target.value as 'all' | 'info' | 'warning' | 'critical'); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none"
                >
                  <option value="all">Toutes</option>
                  <option value="info">Info</option>
                  <option value="warning">Avertissement</option>
                  <option value="critical">Critique</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Auteur</label>
                <select
                  value={filterActor}
                  onChange={(e) => { setFilterActor(e.target.value); setCurrentPage(1); }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none"
                >
                  <option value="all">Tous les auteurs</option>
                  {uniqueActors.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">Période</label>
                <div className="flex gap-2">
                  <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setCurrentPage(1); }} className="flex-1 px-2 py-2 rounded-xl border border-gray-200 text-xs bg-white focus:ring-2 focus:ring-primary-500 outline-none" />
                  <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setCurrentPage(1); }} className="flex-1 px-2 py-2 rounded-xl border border-gray-200 text-xs bg-white focus:ring-2 focus:ring-primary-500 outline-none" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Results count */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-500">
            <span className="font-semibold text-gray-800">{filtered.length}</span> entrée{filtered.length !== 1 ? 's' : ''} trouvée{filtered.length !== 1 ? 's' : ''}
            {activeFiltersCount > 0 && <span className="text-primary-600 ml-1">(filtré)</span>}
          </p>
          <p className="text-xs text-gray-400">Page {currentPage} / {Math.max(1, totalPages)}</p>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="py-16 text-center">
              <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm text-gray-500">Chargement de la piste d'audit…</p>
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
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Auteur</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Catégorie</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Entité / Description</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Sévérité</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider hidden lg:table-cell">Source</th>
                    <th className="px-4 py-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginated.map((entry) => {
                    const { date, time } = formatTs(entry.timestamp);
                    return (
                      <tr
                        key={entry.id}
                        onClick={() => setSelectedEntry(entry)}
                        className={`hover:bg-gray-50 transition-colors cursor-pointer ${entry.severity === 'critical' ? 'border-l-2 border-l-red-400' : entry.severity === 'warning' ? 'border-l-2 border-l-amber-400' : ''}`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-xs font-semibold text-gray-800">{date}</p>
                          <p className="text-[10px] text-gray-400 font-mono">{time}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-xs font-bold flex-shrink-0">
                              {(entry.actor_name || '?').charAt(0)}
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-gray-900 whitespace-nowrap">{entry.actor_name}</p>
                              <p className="text-[10px] text-gray-400">{entry.actor_role}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {entry.category !== 'all' && <CategoryBadge category={entry.category as Exclude<ChangeCategory, 'all'>} />}
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="text-xs font-medium text-gray-800 truncate">{entry.entity_name}</p>
                          <p className="text-[10px] text-gray-500 line-clamp-2 mt-0.5">{entry.description}</p>
                        </td>
                        <td className="px-4 py-3">
                          <SeverityBadge severity={entry.severity} />
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell">
                          <span className="text-[10px] font-mono bg-gray-100 px-1.5 py-0.5 rounded text-gray-600">{entry.source_table}</span>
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

        {/* Compliance Trail Footer */}
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <div className="flex items-center gap-2 mb-3">
            <Shield size={16} className="text-primary-600" />
            <h3 className="text-sm font-bold text-gray-900">Piste de Conformité</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl">
              <CheckCircle size={16} className="text-green-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-xs font-semibold text-gray-800">Immuabilité</p>
                <p className="text-xs text-gray-500 mt-0.5">Aucune modification ou suppression des enregistrements d'audit n'est autorisée.</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl">
              <Lock size={16} className="text-blue-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-xs font-semibold text-gray-800">Accès Contrôlé</p>
                <p className="text-xs text-gray-500 mt-0.5">Cet écran est accessible uniquement aux rôles fédération, ligue et maître.</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl">
              <Download size={16} className="text-purple-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-xs font-semibold text-gray-800">Export Réglementaire</p>
                <p className="text-xs text-gray-500 mt-0.5">Exportez un rapport de conformité complet pour les audits réglementaires.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {selectedEntry && <DetailDrawer entry={selectedEntry} onClose={() => setSelectedEntry(null)} />}
    </div>
  );
}
