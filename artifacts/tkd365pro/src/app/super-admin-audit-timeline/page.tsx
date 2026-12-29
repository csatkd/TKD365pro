'use client';
import DocumentGovernanceOverview from '@/components/DocumentGovernanceOverview';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Clock, Search, Filter, X, RefreshCw, ChevronDown, ChevronRight, LogIn, UserCog, Trophy, Shield, Key, AlertTriangle, Info, AlertCircle, Eye, User, Globe, Tag, Crown } from 'lucide-react';
import { useRouter } from '@/lib/next-compat/navigation';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuditEvent {
  id: string;
  event_type: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_code: string | null;
  actor_role: string | null;
  target_id: string | null;
  target_name: string | null;
  target_type: string | null;
  description: string;
  ip_address: string | null;
  metadata: Record<string, any>;
  changes: { before?: Record<string, any>; after?: Record<string, any> } | null;
  severity: 'info' | 'warning' | 'critical';
  created_at: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const EVENT_TYPES: { value: string; label: string; icon: React.ReactNode; color: string }[] = [
  { value: 'login',             label: 'Connexion',           icon: <LogIn size={14} />,    color: 'text-blue-600 bg-blue-50 border-blue-200' },
  { value: 'account_change',    label: 'Modif. compte',       icon: <UserCog size={14} />,  color: 'text-amber-600 bg-amber-50 border-amber-200' },
  { value: 'competition_edit',  label: 'Compétition',         icon: <Trophy size={14} />,   color: 'text-purple-600 bg-purple-50 border-purple-200' },
  { value: 'permission_update', label: 'Permissions',         icon: <Shield size={14} />,   color: 'text-green-600 bg-green-50 border-green-200' },
  { value: 'role_modification', label: 'Rôle modifié',        icon: <Key size={14} />,      color: 'text-red-600 bg-red-50 border-red-200' },
];

const SEVERITY_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  info:     { label: 'Info',     color: 'text-blue-600 bg-blue-50 border-blue-200',   icon: <Info size={12} /> },
  warning:  { label: 'Attention',color: 'text-amber-600 bg-amber-50 border-amber-200',icon: <AlertTriangle size={12} /> },
  critical: { label: 'Critique', color: 'text-red-600 bg-red-50 border-red-200',      icon: <AlertCircle size={12} /> },
};

const ROLE_LABELS: Record<string, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
};

function getEventConfig(type: string) {
  return EVENT_TYPES.find((e) => e.value === type) || EVENT_TYPES[0];
}

function formatDateTime(d: string) {
  return new Date(d).toLocaleString('fr-FR', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function formatDateShort(d: string) {
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function timeAgo(d: string) {
  const diff = Date.now() - new Date(d).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'À l\'instant';
  if (mins < 60) return `Il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Il y a ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `Il y a ${days}j`;
}

// ─── Event Row ────────────────────────────────────────────────────────────────

function EventRow({ event }: { event: AuditEvent }) {
  const [expanded, setExpanded] = useState(false);
  const cfg = getEventConfig(event.event_type);
  const sev = SEVERITY_CONFIG[event.severity] || SEVERITY_CONFIG.info;
  const hasChanges = event.changes && (event.changes.before || event.changes.after);

  return (
    <div className={`border border-navy-100 rounded-xl overflow-hidden transition-all ${expanded ? 'shadow-md' : 'hover:shadow-sm'}`}>
      <div
        className="flex items-start gap-3 p-4 cursor-pointer bg-white hover:bg-navy-50/30 transition-colors"
        onClick={() => setExpanded((v) => !v)}
      >
        {/* Event type icon */}
        <div className={`flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center border ${cfg.color}`}>
          {cfg.icon}
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-600 ${cfg.color}`}>
              {cfg.icon}
              {cfg.label}
            </span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-600 ${sev.color}`}>
              {sev.icon}
              {sev.label}
            </span>
          </div>
          <p className="text-sm font-500 text-navy-800 leading-snug">{event.description}</p>
          <div className="flex items-center gap-3 mt-1.5 flex-wrap">
            {event.actor_name && (
              <span className="flex items-center gap-1 text-xs text-navy-500">
                <User size={11} />
                <span className="font-500">{event.actor_name}</span>
                {event.actor_code && <span className="text-navy-400">({event.actor_code})</span>}
                {event.actor_role && <span className="text-navy-400">— {ROLE_LABELS[event.actor_role] || event.actor_role}</span>}
              </span>
            )}
            {event.target_name && (
              <span className="flex items-center gap-1 text-xs text-navy-500">
                <Tag size={11} />
                {event.target_name}
              </span>
            )}
            {event.ip_address && (
              <span className="flex items-center gap-1 text-xs text-navy-400">
                <Globe size={11} />
                {event.ip_address}
              </span>
            )}
          </div>
        </div>

        {/* Timestamp + expand */}
        <div className="flex-shrink-0 flex flex-col items-end gap-1">
          <span className="text-xs text-navy-400 whitespace-nowrap">{timeAgo(event.created_at)}</span>
          <span className="text-xs text-navy-300 whitespace-nowrap">{formatDateShort(event.created_at)}</span>
          {hasChanges && (
            <div className={`mt-1 p-1 rounded-lg transition-colors ${expanded ? 'bg-navy-100 text-navy-600' : 'text-navy-300 hover:text-navy-500'}`}>
              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </div>
          )}
        </div>
      </div>

      {/* Expanded changes */}
      {expanded && hasChanges && (
        <div className="border-t border-navy-100 bg-navy-50/50 p-4">
          <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Détails des modifications</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {event.changes?.before && Object.keys(event.changes.before).length > 0 && (
              <div className="bg-red-50 border border-red-100 rounded-xl p-3">
                <p className="text-xs font-700 text-red-600 mb-2">Avant</p>
                {Object.entries(event.changes.before).map(([k, v]) => (
                  <div key={k} className="flex items-start gap-2 text-xs mb-1">
                    <span className="text-red-400 font-600 min-w-0 flex-shrink-0">{k}:</span>
                    <span className="text-red-700 break-all">{String(v)}</span>
                  </div>
                ))}
              </div>
            )}
            {event.changes?.after && Object.keys(event.changes.after).length > 0 && (
              <div className="bg-green-50 border border-green-100 rounded-xl p-3">
                <p className="text-xs font-700 text-green-600 mb-2">Après</p>
                {Object.entries(event.changes.after).map(([k, v]) => (
                  <div key={k} className="flex items-start gap-2 text-xs mb-1">
                    <span className="text-green-600 font-600 min-w-0 flex-shrink-0">{k}:</span>
                    <span className="text-green-800 break-all">{String(v)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          {event.metadata && Object.keys(event.metadata).length > 0 && (
            <div className="mt-3 bg-white border border-navy-100 rounded-xl p-3">
              <p className="text-xs font-700 text-navy-500 mb-2">Métadonnées</p>
              {Object.entries(event.metadata).map(([k, v]) => (
                <div key={k} className="flex items-start gap-2 text-xs mb-1">
                  <span className="text-navy-500 font-600">{k}:</span>
                  <span className="text-navy-700 break-all">{String(v)}</span>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-navy-400 mt-3 flex items-center gap-1">
            <Clock size={11} />
            {formatDateTime(event.created_at)}
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminAuditTimelinePage() {
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const router = useRouter();
  const supabase = createClient();
  const { error: toastError, toasts, removeToast } = useToast();

  const [docAudit, setDocAudit] = useState<{id:number; occurred_at:string; actor_id:string|null; operation:string; bucket:string|null; source_table:string|null; source_id:string|null}[] | null>(null);
  const [docAuditBusy, setDocAuditBusy] = useState(false);
  const [docAuditError, setDocAuditError] = useState(false);
  const loadDocumentAudit = async () => {
    if (!isSuperAdmin) return;
    setDocAuditBusy(true); setDocAuditError(false);
    try {
      const {data,error}=await supabase.rpc('phase23_document_audit',{p_limit:100});
      if (error || !Array.isArray(data)) throw Error('Journal indisponible');
      setDocAudit(data);
    } catch { setDocAudit(null); setDocAuditError(true); }
    finally { setDocAuditBusy(false); }
  };
  useEffect(() => { if (!isSuperAdmin) setDocAudit(null); }, [isSuperAdmin]);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<string>('');
  const [filterSeverity, setFilterSeverity] = useState<string>('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterActor, setFilterActor] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 25;

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isSuperAdmin) {
      router.replace('/home-dashboard');
    }
  }, [authLoading, isSuperAdmin, router]);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('audit_timeline_events')
        .select('*')
        .order('created_at', { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

      if (filterType) query = query.eq('event_type', filterType);
      if (filterSeverity) query = query.eq('severity', filterSeverity);
      if (filterDateFrom) query = query.gte('created_at', filterDateFrom);
      if (filterDateTo) query = query.lte('created_at', filterDateTo + 'T23:59:59');
      if (filterActor) query = query.ilike('actor_name', `%${filterActor}%`);
      if (search) query = query.ilike('description', `%${search}%`);

      const { data, error } = await query;
      if (error) throw error;
      setEvents(data || []);
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du chargement');
    } finally {
      setLoading(false);
    }
  }, [supabase, page, filterType, filterSeverity, filterDateFrom, filterDateTo, filterActor, search]);

  useEffect(() => {
    if (isSuperAdmin) fetchEvents();
  }, [isSuperAdmin, fetchEvents]);

  // Stats
  const stats = useMemo(() => {
    const total = events.length;
    const logins = events.filter((e) => e.event_type === 'login').length;
    const critical = events.filter((e) => e.severity === 'critical').length;
    const warnings = events.filter((e) => e.severity === 'warning').length;
    return { total, logins, critical, warnings };
  }, [events]);

  const clearFilters = () => {
    setFilterType('');
    setFilterSeverity('');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterActor('');
    setSearch('');
    setPage(0);
  };

  const hasActiveFilters = filterType || filterSeverity || filterDateFrom || filterDateTo || filterActor || search;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isSuperAdmin) return null;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-xl bg-primary-600 flex items-center justify-center">
                <Clock size={16} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Journal d'Audit</h1>
              <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 text-xs font-700 flex items-center gap-1">
                <Crown size={11} />
                Super Admin
              </span>
            </div>
            <p className="text-sm text-navy-500">Chronologie en lecture seule — connexions, modifications de comptes, compétitions, permissions et rôles</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchEvents}
              className="flex items-center gap-2 px-3 py-2 rounded-xl border border-navy-200 bg-white text-navy-600 hover:bg-navy-50 text-sm font-500 transition-colors"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {isSuperAdmin && <section className="bg-white border border-navy-100 rounded-xl p-4 mb-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div><h2 className="font-700 text-navy-900">Traçabilité des pièces justificatives</h2>
              <p className="text-xs text-navy-500">Autorisations, refus et modifications de dossiers (100 dernières traces).</p></div>
            <button onClick={loadDocumentAudit} disabled={docAuditBusy} className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700">{docAuditBusy ? 'Chargement…' : 'Consulter / actualiser'}</button>
          </div>
          {docAuditError && <p role="alert" className="text-sm text-red-600 mt-3">Journal documentaire indisponible.</p>}
          {docAudit && <div className="overflow-x-auto mt-3">
            {docAudit.length === 0 ? <p className="text-sm text-navy-500">Aucune trace disponible.</p> :
            <table className="w-full text-xs text-left"><thead><tr className="text-navy-500"><th className="py-2">Date / UTC</th><th>Action</th><th>Origine</th><th>Identifiant acteur</th></tr></thead>
              <tbody>{docAudit.map(r=><tr key={r.id} className="border-t border-navy-100">
                <td className="py-2 whitespace-nowrap">{new Date(r.occurred_at).toLocaleString('fr-FR',{timeZone:'UTC'})}</td>
                <td>{({access_granted:'Accès autorisé',access_denied:'Accès refusé',delete_requested:'Suppression demandée',insert:'Création',update:'Modification',delete:'Suppression'} as Record<string,string>)[r.operation] || r.operation}</td>
                <td>{r.bucket || r.source_table || '—'}</td><td className="font-mono">{r.actor_id || 'Système'}</td>
              </tr>)}</tbody></table>}
          </div>}
        </section>}
        {isSuperAdmin && <DocumentGovernanceOverview/>}
        {/* Stats row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Événements', value: stats.total, color: 'text-navy-700', bg: 'bg-white' },
            { label: 'Connexions', value: stats.logins, color: 'text-blue-700', bg: 'bg-blue-50' },
            { label: 'Avertissements', value: stats.warnings, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Critiques', value: stats.critical, color: 'text-red-700', bg: 'bg-red-50' },
          ].map((s) => (
            <div key={s.label} className={`${s.bg} border border-navy-100 rounded-xl p-4`}>
              <p className="text-xs text-navy-500 font-500 mb-1">{s.label}</p>
              <p className={`text-2xl font-800 ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>

        {/* Search & Filters */}
        <div className="bg-white border border-navy-100 rounded-2xl p-4 mb-4 shadow-sm">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex-1 min-w-48 relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                placeholder="Rechercher dans les descriptions..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
              />
            </div>
            <button
              onClick={() => setShowFilters((v) => !v)}
              className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-500 transition-colors ${showFilters ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-navy-200 text-navy-600 hover:bg-navy-50'}`}
            >
              <Filter size={14} />
              Filtres
              {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-primary-500" />}
            </button>
            {hasActiveFilters && (
              <button onClick={clearFilters} className="flex items-center gap-1 px-3 py-2.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-sm font-500 transition-colors">
                <X size={14} />
                Effacer
              </button>
            )}
          </div>

          {showFilters && (
            <div className="mt-4 pt-4 border-t border-navy-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Event type */}
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Type d'événement</label>
                <select
                  value={filterType}
                  onChange={(e) => { setFilterType(e.target.value); setPage(0); }}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Tous les types</option>
                  {EVENT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              {/* Severity */}
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Sévérité</label>
                <select
                  value={filterSeverity}
                  onChange={(e) => { setFilterSeverity(e.target.value); setPage(0); }}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Toutes</option>
                  <option value="info">Info</option>
                  <option value="warning">Avertissement</option>
                  <option value="critical">Critique</option>
                </select>
              </div>
              {/* Actor */}
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Acteur</label>
                <input
                  type="text"
                  placeholder="Nom de l'acteur..."
                  value={filterActor}
                  onChange={(e) => { setFilterActor(e.target.value); setPage(0); }}
                  className="w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              {/* Date range */}
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1.5">Période</label>
                <div className="flex items-center gap-1">
                  <input
                    type="date"
                    value={filterDateFrom}
                    onChange={(e) => { setFilterDateFrom(e.target.value); setPage(0); }}
                    className="flex-1 px-2 py-2 rounded-xl border border-navy-200 text-xs text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                  <span className="text-navy-400 text-xs">→</span>
                  <input
                    type="date"
                    value={filterDateTo}
                    onChange={(e) => { setFilterDateTo(e.target.value); setPage(0); }}
                    className="flex-1 px-2 py-2 rounded-xl border border-navy-200 text-xs text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Read-only notice */}
        <div className="flex items-center gap-2 px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-xl mb-4 text-sm text-blue-700">
          <Eye size={14} />
          <span className="font-500">Vue en lecture seule</span>
          <span className="text-blue-500">— Ce journal est immuable et ne peut pas être modifié.</span>
        </div>

        {/* Timeline */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : events.length === 0 ? (
          <div className="bg-white border border-navy-100 rounded-2xl p-12 text-center">
            <Clock size={40} className="mx-auto text-navy-300 mb-3" />
            <p className="text-navy-500 font-500">Aucun événement trouvé</p>
            <p className="text-navy-400 text-sm mt-1">Modifiez vos filtres ou attendez de nouvelles activités.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {events.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
          </div>
        )}

        {/* Pagination */}
        {events.length > 0 && (
          <div className="flex items-center justify-between mt-6">
            <p className="text-sm text-navy-500">
              Page {page + 1} — {events.length} événement{events.length > 1 ? 's' : ''}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Précédent
              </button>
              <button
                onClick={() => setPage((p) => p + 1)}
                disabled={events.length < PAGE_SIZE}
                className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Suivant
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
