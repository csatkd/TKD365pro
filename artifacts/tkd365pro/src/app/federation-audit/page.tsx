'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { Shield, Search, Download, RefreshCw, User, Clock, ChevronLeft, ChevronRight, X, AlertTriangle, CheckCircle, Plus, Pencil, Trash2, LogIn, Archive, FileOutput, UserCheck, Trophy, Star, CreditCard, Layers, Info, Activity,  } from 'lucide-react';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type EntityDomain = 'all' | 'athlete' | 'competition' | 'score' | 'payment' | 'user';
type ActionFilter = 'all' | 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'assign' | 'export' | 'login' | 'archive';
type AuditStatus = 'success' | 'warning' | 'error' | 'info';

interface AuditEntry {
  id: string;
  timestamp: string;
  user_id: string | null;
  user_name: string;
  user_role: string;
  user_avatar: string;
  action_type: string;
  entity_type: string;
  entity_name: string;
  entity_id: string;
  description: string;
  status: AuditStatus;
  ip_address: string;
  details: Record<string, unknown>;
  changes: unknown[];
  source: 'audit_logs' | 'admin_audit_events' | 'audit_timeline_events' | 'federation_club_assignment_audit';
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ENTITY_DOMAINS: { key: EntityDomain; label: string; icon: React.ReactNode; color: string; bg: string; border: string; entities: string[] }[] = [
  { key: 'all',         label: 'Toutes',       icon: <Layers size={14} />,    color: 'text-gray-700',    bg: 'bg-gray-100',    border: 'border-gray-200',   entities: [] },
  { key: 'athlete',     label: 'Athlètes',     icon: <User size={14} />,      color: 'text-blue-700',    bg: 'bg-blue-50',     border: 'border-blue-200',   entities: ['athlete', 'member', 'grade', 'formation'] },
  { key: 'competition', label: 'Compétitions', icon: <Trophy size={14} />,    color: 'text-purple-700',  bg: 'bg-purple-50',   border: 'border-purple-200', entities: ['competition', 'designation', 'club'] },
  { key: 'score',       label: 'Scores',       icon: <Star size={14} />,      color: 'text-amber-700',   bg: 'bg-amber-50',    border: 'border-amber-200',  entities: ['grade'] },
  { key: 'payment',     label: 'Paiements',    icon: <CreditCard size={14} />,color: 'text-emerald-700', bg: 'bg-emerald-50',  border: 'border-emerald-200',entities: ['setting', 'user'] },
  { key: 'user',        label: 'Comptes',      icon: <User size={14} />,       color: 'text-cyan-700',    bg: 'bg-cyan-50',     border: 'border-cyan-200',   entities: ['user'] },
];

const ACTION_ICONS: Record<string, React.ReactNode> = {
  create:  <Plus size={12} />,
  update:  <Pencil size={12} />,
  delete:  <Trash2 size={12} />,
  approve: <CheckCircle size={12} />,
  reject:  <X size={12} />,
  login:   <LogIn size={12} />,
  export:  <FileOutput size={12} />,
  assign:  <UserCheck size={12} />,
  archive: <Archive size={12} />,
};

const ACTION_COLORS: Record<string, { bg: string; border: string; color: string }> = {
  create:  { bg: 'bg-emerald-50', border: 'border-emerald-200', color: 'text-emerald-700' },
  update:  { bg: 'bg-blue-50',    border: 'border-blue-200',    color: 'text-blue-700' },
  delete:  { bg: 'bg-red-50',     border: 'border-red-200',     color: 'text-red-700' },
  approve: { bg: 'bg-teal-50',    border: 'border-teal-200',    color: 'text-teal-700' },
  reject:  { bg: 'bg-orange-50',  border: 'border-orange-200',  color: 'text-orange-700' },
  login:   { bg: 'bg-gray-50',    border: 'border-gray-200',    color: 'text-gray-700' },
  export:  { bg: 'bg-indigo-50',  border: 'border-indigo-200',  color: 'text-indigo-700' },
  assign:  { bg: 'bg-violet-50',  border: 'border-violet-200',  color: 'text-violet-700' },
  archive: { bg: 'bg-yellow-50',  border: 'border-yellow-200',  color: 'text-yellow-700' },
};

const STATUS_CONFIG: Record<AuditStatus, { label: string; bg: string; border: string; color: string; dot: string }> = {
  success: { label: 'Succès',       bg: 'bg-emerald-50', border: 'border-emerald-200', color: 'text-emerald-700', dot: 'bg-emerald-400' },
  info:    { label: 'Info',         bg: 'bg-blue-50',    border: 'border-blue-200',    color: 'text-blue-700',    dot: 'bg-blue-400' },
  warning: { label: 'Avertissement',bg: 'bg-amber-50',   border: 'border-amber-200',   color: 'text-amber-700',   dot: 'bg-amber-400' },
  error:   { label: 'Erreur',       bg: 'bg-red-50',     border: 'border-red-200',     color: 'text-red-700',     dot: 'bg-red-500' },
};

const ENTITY_LABELS: Record<string, string> = {
  athlete: 'Athlète', competition: 'Compétition', grade: 'Grade', member: 'Membre',
  club: 'Club', formation: 'Formation', designation: 'Désignation', user: 'Utilisateur', setting: 'Paramètre',
};

const ACTION_LABELS: Record<string, string> = {
  create: 'Création', update: 'Modification', delete: 'Suppression', approve: 'Approbation',
  reject: 'Rejet', login: 'Connexion', export: 'Export', assign: 'Changement de club', archive: 'Archivage',
};

const PAGE_SIZE = 20;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTs(ts: string) {
  const d = new Date(ts);
  return {
    date: d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'à l\'instant';
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `il y a ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'hier';
  return `il y a ${days} jours`;
}

function mapAuditLog(row: Record<string, unknown>, source: AuditEntry['source']): AuditEntry {
  return {
    id: String(row.id ?? ''),
    timestamp: String(row.created_at ?? row.timestamp ?? ''),
    user_id: row.user_id ? String(row.user_id) : null,
    user_name: String(row.user_name ?? row.actor_name ?? row.performed_by ?? 'Système'),
    user_role: String(row.user_role ?? row.actor_role ?? row.role ?? ''),
    user_avatar: String(row.user_avatar ?? ''),
    action_type: String(row.action_type ?? row.event_type ?? row.action ?? ''),
    entity_type: String(row.entity_type ?? row.resource_type ?? row.target_type ?? ''),
    entity_name: String(row.entity_name ?? row.target ?? row.resource ?? ''),
    entity_id: String(row.entity_id ?? ''),
    description: String(row.description ?? row.details ?? row.change_description ?? ''),
    status: (row.status as AuditStatus) ?? 'info',
    ip_address: String(row.ip_address ?? ''),
    details: (row.details as Record<string, unknown>) ?? {},
    changes: (row.changes as unknown[]) ?? [],
    source,
  };
}

function mapClubAssignment(row: Record<string, unknown>): AuditEntry {
  const targetName = String(row.target_user_name ?? row.target_user_email ?? 'Compte utilisateur');
  const oldClubName = String(row.old_club_name ?? (row.old_club_id ? `Club ${row.old_club_id}` : 'Aucun club'));
  const newClubName = String(row.new_club_name ?? (row.new_club_id ? `Club ${row.new_club_id}` : 'Aucun club'));
  const changedAt = String(row.changed_at ?? '');
  return {
    id: String(row.id ?? ''),
    timestamp: changedAt,
    user_id: row.actor_id ? String(row.actor_id) : null,
    user_name: String(row.actor_name ?? 'Personnel fédéral'),
    user_role: String(row.actor_role ?? ''),
    user_avatar: '',
    action_type: 'assign',
    entity_type: 'user',
    entity_name: targetName,
    entity_id: String(row.target_user_id ?? ''),
    description: `Club du compte ${targetName} (${String(row.target_user_email ?? 'e-mail non renseigné')}) : ${oldClubName} → ${newClubName}`,
    status: 'success',
    ip_address: '',
    details: {
      'Compte concerné': targetName,
      'E-mail du compte': String(row.target_user_email ?? '—'),
      'Ancien club': oldClubName,
      'ID ancien club': String(row.old_club_id ?? '—'),
      'Nouveau club': newClubName,
      'ID nouveau club': String(row.new_club_id ?? '—'),
    },
    changes: [{ field: 'club_id', old_value: oldClubName, new_value: newClubName }],
    source: 'federation_club_assignment_audit',
  };
}

// ─── Action Badge ─────────────────────────────────────────────────────────────

function ActionBadge({ action }: { action: string }) {
  const cfg = ACTION_COLORS[action] ?? { bg: 'bg-gray-50', border: 'border-gray-200', color: 'text-gray-700' };
  const icon = ACTION_ICONS[action] ?? <Activity size={12} />;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      {icon} {ACTION_LABELS[action] ?? action}
    </span>
  );
}

function EntityBadge({ entity }: { entity: string }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
      {ENTITY_LABELS[entity] ?? entity}
    </span>
  );
}

function StatusDot({ status }: { status: AuditStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.info;
  return <span className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${cfg.dot}`} />;
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({ label, value, icon, color, sub }: { label: string; value: number; icon: React.ReactNode; color: string; sub?: string }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-start gap-3">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value.toLocaleString('fr-FR')}</p>
        <p className="text-xs text-gray-500 mt-0.5 leading-tight">{label}</p>
        {sub && <p className="text-[10px] text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}
// ─── Detail Drawer ────────────────────────────────────────────────────────────

function DetailDrawer({ entry, onClose }: { entry: AuditEntry; onClose: () => void }) {
  const { date, time } = formatTs(entry.timestamp);
  const statusCfg = STATUS_CONFIG[entry.status] ?? STATUS_CONFIG.info;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl overflow-y-auto flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50 flex-shrink-0">
          <div>
            <p className="text-xs text-gray-400 uppercase tracking-wider">Détail de l'action</p>
            <p className="text-sm font-bold text-gray-900 mt-0.5">#{entry.id.slice(0, 8).toUpperCase()}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center hover:bg-gray-100 transition-colors">
            <X size={15} className="text-gray-500" />
          </button>
        </div>

        <div className="flex-1 p-6 space-y-5 overflow-y-auto">
          {/* Timestamp */}
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center flex-shrink-0">
              <Clock size={16} className="text-gray-500" />
            </div>
            <div>
              <p className="text-xs text-gray-400">Horodatage</p>
              <p className="text-sm font-semibold text-gray-800">{date} à {time}</p>
              <p className="text-xs text-gray-400">{timeAgo(entry.timestamp)}</p>
            </div>
          </div>

          {/* Actor */}
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Utilisateur</p>
            <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-gray-200">
              <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-sm flex-shrink-0">
                {(entry.user_name || 'S').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900">{entry.user_name || '—'}</p>
                {entry.user_role && (
                  <span className="inline-block mt-1 px-2 py-0.5 bg-primary-50 text-primary-700 text-[10px] font-medium rounded-full border border-primary-200">
                    {entry.user_role}
                  </span>
                )}
                {entry.user_id && (
                  <p className="text-[10px] text-gray-400 mt-1 font-mono truncate">{entry.user_id}</p>
                )}
              </div>
            </div>
          </div>

          {/* Action & Entity */}
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Action</p>
            <div className="p-3 bg-white rounded-xl border border-gray-200 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <ActionBadge action={entry.action_type} />
                <EntityBadge entity={entry.entity_type} />
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${statusCfg.bg} ${statusCfg.border} ${statusCfg.color}`}>
                  {statusCfg.label}
                </span>
              </div>
              {entry.entity_name && (
                <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
                  <p className="text-xs text-gray-400">Entité :</p>
                  <p className="text-xs font-semibold text-gray-800">{entry.entity_name}</p>
                  {entry.entity_id && <p className="text-[10px] text-gray-400 font-mono">#{entry.entity_id.slice(0, 8)}</p>}
                </div>
              )}
              {entry.description && (
                <p className="text-sm text-gray-700 leading-relaxed pt-1 border-t border-gray-100">{entry.description}</p>
              )}
            </div>
          </div>

          {/* Changes */}
          {Array.isArray(entry.changes) && entry.changes.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Modifications</p>
              <div className="bg-gray-900 rounded-xl p-4 space-y-2 overflow-x-auto">
                {entry.changes.map((change, i) => (
                  <div key={i} className="text-xs font-mono text-gray-300">
                    {typeof change === 'object' ? JSON.stringify(change, null, 2) : String(change)}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Details */}
          {entry.details && Object.keys(entry.details).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Métadonnées</p>
              <div className="bg-gray-900 rounded-xl p-4 space-y-1.5 overflow-x-auto">
                {Object.entries(entry.details).map(([k, v]) => (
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
                <Shield size={13} className="text-gray-400" />
                <span className="text-sm font-mono text-gray-700">{entry.ip_address}</span>
              </div>
            </div>
          )}

          {/* Source */}
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Source</p>
            <div className="flex items-center gap-2 p-3 bg-white rounded-xl border border-gray-200">
              <Layers size={13} className="text-gray-400" />
              <span className="text-xs font-mono text-gray-500">{entry.source}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationAuditPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const [allEntries, setAllEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clubHistoryError, setClubHistoryError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeDomain, setActiveDomain] = useState<EntityDomain>('all');
  const [filterAction, setFilterAction] = useState<ActionFilter>('all');
  const [filterStatus, setFilterStatus] = useState<AuditStatus | 'all'>('all');
  const [filterUser, setFilterUser] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<AuditEntry | null>(null);

  const setPage = setCurrentPage;
  const page = currentPage;

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [r1, r2, r3, clubHistory] = await Promise.all([
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('admin_audit_events').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('audit_timeline_events').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('federation_club_assignment_audit').select('*').order('changed_at', { ascending: false }).limit(500),
      ]);

      setClubHistoryError(clubHistory.error
        ? 'L’historique des changements de club est indisponible. Vérifiez que le correctif SQL de traçabilité a été appliqué.'
        : null);
      const combined: AuditEntry[] = [
        ...(r1.data ?? []).map((row: Record<string, unknown>) => mapAuditLog(row, 'audit_logs')),
        ...(r2.data ?? []).map((row: Record<string, unknown>) => mapAuditLog(row, 'admin_audit_events')),
        ...(r3.data ?? []).map((row: Record<string, unknown>) => mapAuditLog(row, 'audit_timeline_events')),
        ...(clubHistory.data ?? []).map((row: Record<string, unknown>) => mapClubAssignment(row)),
      ];

      combined.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      setAllEntries(combined);
      setLastRefreshed(new Date());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchEntries(); }, [fetchEntries]);

  // ─── Domain filtering ────────────────────────────────────────────────────────

  const domainConfig = ENTITY_DOMAINS.find(d => d.key === activeDomain)!;

  const filtered = allEntries.filter(e => {
    // Domain filter
    if (activeDomain !== 'all' && domainConfig.entities.length > 0) {
      if (!domainConfig.entities.includes(e.entity_type)) return false;
    }
    // Action filter
    if (filterAction !== 'all' && e.action_type !== filterAction) return false;
    // Status filter
    if (filterStatus !== 'all' && e.status !== filterStatus) return false;
    // User filter
    if (filterUser && !e.user_name.toLowerCase().includes(filterUser.toLowerCase())) return false;
    // Date range
    if (dateFrom && new Date(e.timestamp) < new Date(dateFrom)) return false;
    if (dateTo && new Date(e.timestamp) > new Date(dateTo + 'T23:59:59')) return false;
    // Search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        e.user_name.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.action_type.toLowerCase().includes(q) ||
        e.entity_type.toLowerCase().includes(q) ||
        e.entity_name.toLowerCase().includes(q) ||
        e.entity_id.toLowerCase().includes(q) ||
        JSON.stringify(e.details).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const filteredEntries = filtered;
  const paginatedEntries = paginated;
  const domainFilter = activeDomain;
  const setDomainFilter = setActiveDomain;
  const actionFilter = filterAction;
  const setActionFilter = setFilterAction;
  const statusFilter = filterStatus;
  const setStatusFilter = setFilterStatus;
  const loadAuditData = fetchEntries;

  // ─── KPIs ────────────────────────────────────────────────────────────────────

  const kpis = {
    total:    allEntries.length,
    creates:  allEntries.filter(e => e.action_type === 'create').length,
    updates:  allEntries.filter(e => e.action_type === 'update').length,
    deletes:  allEntries.filter(e => e.action_type === 'delete').length,
    athletes: allEntries.filter(e => ['athlete', 'member'].includes(e.entity_type)).length,
    competitions: allEntries.filter(e => e.entity_type === 'competition').length,
    scores:   allEntries.filter(e => e.entity_type === 'grade').length,
    errors:   allEntries.filter(e => e.status === 'error' || e.status === 'warning').length,
  };

  function domainCount(key: EntityDomain) {
    if (key === 'all') return allEntries.length;
    const cfg = ENTITY_DOMAINS.find(d => d.key === key)!;
    return allEntries.filter(e => cfg.entities.includes(e.entity_type)).length;
  }

  // ─── Export CSV ──────────────────────────────────────────────────────────────

  function exportCSV() {
    const headers = ['ID', 'Horodatage', 'Utilisateur', 'Rôle', 'Action', 'Entité', 'Nom Entité', 'ID Entité', 'Description', 'Statut', 'IP'];
    const rows = filtered.map(e => [
      e.id, e.timestamp, e.user_name, e.user_role,
      e.action_type, e.entity_type, e.entity_name, e.entity_id,
      `"${e.description.replace(/"/g, '""')}"`,
      e.status, e.ip_address,
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `federation-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <RefreshCw size={20} className="animate-spin text-primary-500 mr-2" />
          <span className="text-sm text-gray-500">Vérification des accès…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Page Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
                <Shield className="w-5 h-5 text-primary-600" />
                Audit Fédération
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">Traçabilité complète des actions utilisateurs</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={exportCSV} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-medium hover:bg-slate-700 transition-colors min-h-[36px]">
                <Download size={13} /> Exporter CSV
              </button>
              <button onClick={loadAuditData} disabled={loading} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs font-medium hover:bg-slate-50 transition-colors min-h-[36px]">
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualiser
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">

        {clubHistoryError && (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            {clubHistoryError}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KpiCard label="Total actions"   value={kpis.total}        icon={<Layers size={16} className="text-gray-600" />}        color="bg-gray-100" />
          <KpiCard label="Créations"       value={kpis.creates}      icon={<Plus size={16} className="text-emerald-600" />}       color="bg-emerald-50" />
          <KpiCard label="Modifications"   value={kpis.updates}      icon={<Pencil size={16} className="text-blue-600" />}        color="bg-blue-50" />
          <KpiCard label="Suppressions"    value={kpis.deletes}      icon={<Trash2 size={16} className="text-red-600" />}         color="bg-red-50" />
          <KpiCard label="Athlètes"        value={kpis.athletes}     icon={<User size={16} className="text-indigo-600" />}        color="bg-indigo-50" />
          <KpiCard label="Compétitions"    value={kpis.competitions} icon={<Trophy size={16} className="text-purple-600" />}      color="bg-purple-50" />
          <KpiCard label="Scores/Grades"   value={kpis.scores}       icon={<Star size={16} className="text-amber-600" />}         color="bg-amber-50" />
          <KpiCard label="Alertes"         value={kpis.errors}       icon={<AlertTriangle size={16} className="text-orange-600" />} color="bg-orange-50" />
        </div>

        {/* Domain Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide -mx-1 px-1">
          {ENTITY_DOMAINS.map(d => (
            <button
              key={d.key}
              onClick={() => { setDomainFilter(d.key); setPage(1); }}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-600 border whitespace-nowrap flex-shrink-0 transition-all min-h-[36px] ${domainFilter === d.key ? `${d.bg} ${d.color} ${d.border}` : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'}`}
            >
              {d.icon} {d.label}
            </button>
          ))}
        </div>

        {/* Action Quick Filters */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide -mx-1 px-1">
          {(['all', 'create', 'update', 'delete'] as ActionFilter[]).map(a => (
            <button
              key={a}
              onClick={() => { setActionFilter(a); setPage(1); }}
              className={`px-3 py-1.5 rounded-full text-xs font-600 border whitespace-nowrap flex-shrink-0 transition-all min-h-[32px] ${actionFilter === a ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'}`}
            >
              {a === 'all' ? 'Toutes actions' : ACTION_LABELS[a]}
            </button>
          ))}
        </div>

        {/* Search + Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={searchQuery} onChange={e => { setSearchQuery(e.target.value); setPage(1); }} placeholder="Rechercher utilisateur, entité, description…" className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[44px]" />
            </div>
            <div className="flex gap-2 flex-wrap">
              <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value as AuditStatus | 'all'); setPage(1); }} className="px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[44px]">
                <option value="all">Tous statuts</option>
                {(Object.keys(STATUS_CONFIG) as AuditStatus[]).map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
              </select>
              <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1); }} className="px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[44px]" />
              <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1); }} className="px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[44px]" />
            </div>
          </div>
        </div>

        {/* Main content area */}
        <div className="flex flex-col xl:flex-row gap-4 sm:gap-6">
          {/* Audit Log List */}
          <div className="flex-1 min-w-0">
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Activity size={15} className="text-slate-500" />
                  <span className="text-sm font-600 text-slate-700">Journal d'audit</span>
                  <span className="text-xs text-slate-400">({filteredEntries.length} entrées)</span>
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <RefreshCw size={24} className="animate-spin text-slate-400" />
                </div>
              ) : paginatedEntries.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <Info size={32} className="mb-3 opacity-40" />
                  <p className="text-sm font-medium">Aucune entrée trouvée</p>
                  <p className="text-xs mt-1">Modifiez les filtres pour voir d'autres résultats</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {paginatedEntries.map(entry => {
                    const ts = formatTs(entry.timestamp);
                    return (
                      <div
                        key={entry.id}
                        onClick={() => setSelectedEntry(entry)}
                        className="px-4 sm:px-5 py-3 sm:py-4 hover:bg-slate-50 active:bg-slate-100 cursor-pointer transition-colors"
                      >
                        <div className="flex items-start gap-3">
                          {/* Avatar */}
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-xs font-700 flex-shrink-0 mt-0.5">
                            {entry.user_name.charAt(0).toUpperCase()}
                          </div>
                          {/* Content */}
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <span className="text-sm font-600 text-slate-800">{entry.user_name}</span>
                              <span className="text-xs text-slate-400">{entry.user_role}</span>
                              <ActionBadge action={entry.action_type} />
                              <EntityBadge entity={entry.entity_type} />
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">{entry.description}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                              <span className="text-[10px] text-slate-400">{ts.date} {ts.time}</span>
                              <span className="text-[10px] text-slate-300">·</span>
                              <span className="text-[10px] text-slate-400">{timeAgo(entry.timestamp)}</span>
                              {entry.ip_address && <><span className="text-[10px] text-slate-300">·</span><span className="text-[10px] text-slate-400 font-mono">{entry.ip_address}</span></>}
                            </div>
                          </div>
                          {/* Status dot */}
                          <div className="flex flex-col items-end gap-1 flex-shrink-0">
                            <span className={`w-2 h-2 rounded-full ${STATUS_CONFIG[entry.status].dot}`} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-t border-slate-100">
                  <span className="text-xs text-slate-400">Page {page} / {totalPages}</span>
                  <div className="flex gap-1">
                    <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center">
                      <ChevronLeft size={14} />
                    </button>
                    <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center">
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Detail Panel — hidden on mobile unless entry selected */}
          {selectedEntry && (
            <div className="xl:w-80 xl:flex-shrink-0">
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden sticky top-20">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                  <span className="text-sm font-600 text-slate-700">Détail de l'action</span>
                  <button onClick={() => setSelectedEntry(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 min-h-[32px] min-w-[32px] flex items-center justify-center">
                    <X size={14} />
                  </button>
                </div>
                <div className="p-4 space-y-3 text-sm max-h-[70vh] overflow-y-auto">
                  <div>
                    <p className="text-xs text-slate-400 mb-1">Utilisateur</p>
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-xs font-700">{selectedEntry.user_name.charAt(0)}</div>
                      <div>
                        <p className="text-sm font-600 text-slate-800">{selectedEntry.user_name}</p>
                        <p className="text-xs text-slate-400">{selectedEntry.user_role}</p>
                      </div>
                    </div>
                  </div>
                  <div><p className="text-xs text-slate-400 mb-1">Action</p><ActionBadge action={selectedEntry.action_type} /></div>
                  <div><p className="text-xs text-slate-400 mb-1">Entité</p><EntityBadge entity={selectedEntry.entity_type} /><p className="text-xs text-slate-600 mt-1">{selectedEntry.entity_name}</p></div>
                  <div><p className="text-xs text-slate-400 mb-1">Description</p><p className="text-xs text-slate-600 leading-relaxed">{selectedEntry.description}</p></div>
                  {Object.keys(selectedEntry.details).length > 0 && (
                    <div>
                      <p className="text-xs text-slate-400 mb-1">Détails du changement</p>
                      <dl className="space-y-1 rounded-lg bg-slate-50 p-3">
                        {Object.entries(selectedEntry.details).map(([label, value]) => (
                          <div key={label} className="flex justify-between gap-3 text-xs">
                            <dt className="text-slate-500">{label}</dt>
                            <dd className="text-right font-medium text-slate-700 break-all">{String(value)}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                  <div><p className="text-xs text-slate-400 mb-1">Horodatage</p><p className="text-xs text-slate-600">{formatTs(selectedEntry.timestamp).date} à {formatTs(selectedEntry.timestamp).time}</p></div>
                  {selectedEntry.ip_address && <div><p className="text-xs text-slate-400 mb-1">Adresse IP</p><p className="text-xs font-mono text-slate-500">{selectedEntry.ip_address}</p></div>}
                  <div><p className="text-xs text-slate-400 mb-1">Statut</p><span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${STATUS_CONFIG[selectedEntry.status].bg} ${STATUS_CONFIG[selectedEntry.status].border} ${STATUS_CONFIG[selectedEntry.status].color}`}><span className={`w-1.5 h-1.5 rounded-full ${STATUS_CONFIG[selectedEntry.status].dot}`} />{STATUS_CONFIG[selectedEntry.status].label}</span></div>
                  {selectedEntry.entity_id && <div><p className="text-xs text-slate-400 mb-1">ID Entité</p><p className="text-xs font-mono text-slate-500 break-all">{selectedEntry.entity_id}</p></div>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
