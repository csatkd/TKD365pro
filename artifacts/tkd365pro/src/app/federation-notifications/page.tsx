'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Bell, BellOff, CheckCheck, Check, Archive, ArchiveRestore, Search, X, Trophy, Shield, CreditCard, Target, Activity, RefreshCw, Inbox, ChevronRight, Info, Clock, Filter, Zap, TrendingUp, FileText, GitBranch, DollarSign, Swords, ClipboardList, ChevronDown, UserCheck,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────
type AlertCategory = 'all' | 'scores' | 'brackets' | 'payments' | 'audit';
type NotifPriority = 'high' | 'medium' | 'low';
type ViewMode = 'inbox' | 'archived';
type StatusFilter = 'all' | 'unread' | 'read';

interface StaffAlert {
  id: string;
  category: AlertCategory;
  priority: NotifPriority;
  title: string;
  message: string;
  meta?: string | null;
  actionUrl?: string | null;
  actionLabel?: string | null;
  isRead: boolean;
  isDismissed: boolean;
  sourceTable?: string | null;
  sourceId?: string | null;
  actorName?: string | null;
  entityName?: string | null;
  createdAt: string;
  // raw notification type for DB mapping
  rawType?: string;
}

// ─── Category Config ──────────────────────────────────────────────────────────
const categoryConfig: Record<AlertCategory, {
  label: string;
  description: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  gradient: string;
  tables: string[];
}> = {
  all: {
    label: 'Toutes les alertes',
    description: 'Vue consolidée de toutes les alertes fédérales',
    icon: Bell,
    color: 'text-navy-700',
    bg: 'bg-navy-50',
    border: 'border-navy-200',
    gradient: 'from-navy-900 via-navy-800 to-primary-900',
    tables: [],
  },
  scores: {
    label: 'Scores & Résultats',
    description: 'Mises à jour des scores en direct, résultats de matchs et classements',
    icon: Target,
    color: 'text-rose-600',
    bg: 'bg-rose-50',
    border: 'border-rose-200',
    gradient: 'from-rose-900 via-rose-800 to-red-900',
    tables: ['live_match_scores', 'match_scores', 'poomsae_scores', 'kyorugi_matches'],
  },
  brackets: {
    label: 'Tableaux & Brackets',
    description: 'Changements de tableaux, approbations et modifications de structure',
    icon: GitBranch,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    border: 'border-indigo-200',
    gradient: 'from-indigo-900 via-indigo-800 to-violet-900',
    tables: ['bracket_approval_requests', 'competition_brackets', 'bracket_matches', 'kyorugi_registrations'],
  },
  payments: {
    label: 'Paiements & Finances',
    description: 'Statuts de paiement, frais en attente et réconciliations',
    icon: CreditCard,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    gradient: 'from-emerald-900 via-emerald-800 to-teal-900',
    tables: ['competition_entry_payments', 'participation_fees', 'event_registrations'],
  },
  audit: {
    label: 'Audit & Traçabilité',
    description: 'Actions utilisateurs, modifications critiques et événements de sécurité',
    icon: ClipboardList,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    gradient: 'from-amber-900 via-amber-800 to-orange-900',
    tables: ['audit_logs', 'admin_audit_events', 'audit_timeline_events'],
  },
};

// Notification type → category mapping
const typeToCategory: Record<string, AlertCategory> = {
  score: 'scores',
  match_result: 'scores',
  competition: 'brackets',
  designation: 'brackets',
  payment: 'payments',
  fee_alert: 'payments',
  role_action: 'audit',
  certification: 'audit',
  grade: 'audit',
  formation: 'audit',
  event_update: 'all',
};

const priorityConfig: Record<NotifPriority, { label: string; color: string; dot: string; ring: string }> = {
  high:   { label: 'Urgent',  color: 'text-red-600 bg-red-50 border-red-200',          dot: 'bg-red-500',    ring: 'ring-red-200' },
  medium: { label: 'Normal',  color: 'text-orange-500 bg-orange-50 border-orange-200', dot: 'bg-orange-400', ring: 'ring-orange-200' },
  low:    { label: 'Info',    color: 'text-green-600 bg-green-50 border-green-200',    dot: 'bg-green-500',  ring: 'ring-green-200' },
};

// ─── Live Feed Event (from realtime subscriptions) ────────────────────────────
interface LiveEvent {
  id: string;
  category: AlertCategory;
  title: string;
  time: string;
  priority: NotifPriority;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function mapNotifRow(row: Record<string, unknown>): StaffAlert {
  const rawType = row.type as string;
  const cat = typeToCategory[rawType] ?? 'all';
  return {
    id:          row.id as string,
    category:    cat,
    priority:    (row.priority as NotifPriority) ?? 'low',
    title:       row.title as string,
    message:     row.message as string,
    meta:        row.meta as string | null,
    actionUrl:   row.action_url as string | null,
    actionLabel: row.action_label as string | null,
    isRead:      row.is_read as boolean,
    isDismissed: row.is_dismissed as boolean,
    sourceTable: row.source_type as string | null,
    sourceId:    row.source_id as string | null,
    actorName:   null,
    entityName:  null,
    createdAt:   row.created_at as string,
    rawType,
  };
}

function mapAuditRow(row: Record<string, unknown>): StaffAlert {
  return {
    id:          `audit-${row.id as string}`,
    category:    'audit',
    priority:    (row.action_type as string) === 'DELETE' ? 'high' : 'medium',
    title:       `${row.action_type as string} — ${(row.entity_type as string ?? '').replace(/_/g, ' ')}`,
    message:     (row.description as string) ?? `Action ${row.action_type as string} sur ${row.entity_type as string}`,
    meta:        null,
    actionUrl:   '/federation-audit',
    actionLabel: 'Voir l\'audit',
    isRead:      false,
    isDismissed: false,
    sourceTable: 'audit_logs',
    sourceId:    row.entity_id as string | null,
    actorName:   row.user_email as string | null,
    entityName:  row.entity_type as string | null,
    createdAt:   row.created_at as string,
  };
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)   return 'à l\'instant';
  if (mins < 60)  return `il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)   return `il y a ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'hier';
  return `il y a ${days} j`;
}

function getCategoryIcon(cat: AlertCategory, size = 16): React.ReactElement {
  const cfg = categoryConfig[cat];
  const Icon = cfg.icon;
  return <Icon size={size} />;
}

// ─── Live Feed Ticker ─────────────────────────────────────────────────────────
function LiveFeedTicker({ events }: { events: LiveEvent[] }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (events.length === 0) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % events.length), 4000);
    return () => clearInterval(t);
  }, [events.length]);

  if (events.length === 0) return null;
  const ev = events[idx];
  const cfg = categoryConfig[ev.category];
  const Icon = cfg.icon;

  return (
    <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl px-3 py-2 min-w-0 max-w-sm">
      <span className="flex items-center gap-1 text-xs text-emerald-300 font-semibold shrink-0">
        <Activity size={10} className="animate-pulse" />
        LIVE
      </span>
      <div className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${cfg.bg}`}>
        <Icon size={11} className={cfg.color} />
      </div>
      <span className="text-xs text-white/80 truncate">{ev.title}</span>
      <span className="text-xs text-white/40 shrink-0">{ev.time}</span>
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────
function KpiCard({
  label, value, sub, icon: Icon, color, bg, border, pulse,
}: {
  label: string; value: number | string; sub?: string;
  icon: React.ElementType; color: string; bg: string; border: string; pulse?: boolean;
}) {
  return (
    <div className={`bg-white rounded-2xl border ${border} p-4 flex items-center gap-3 shadow-sm`}>
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${bg} relative`}>
        <Icon size={20} className={color} />
        {pulse && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-full animate-ping" />}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-500 font-medium truncate">{label}</p>
        <p className="text-xl font-bold text-gray-900 leading-tight">{value}</p>
        {sub && <p className="text-xs text-gray-400">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Alert Card ───────────────────────────────────────────────────────────────
function AlertCard({
  alert, isActive, isSelected, onOpen, onToggleSelect, onMarkRead, onArchive, onUnarchive, viewMode,
}: {
  alert: StaffAlert;
  isActive: boolean;
  isSelected: boolean;
  onOpen: () => void;
  onToggleSelect: (e: React.MouseEvent) => void;
  onMarkRead: (e: React.MouseEvent) => void;
  onArchive: (e: React.MouseEvent) => void;
  onUnarchive: (e: React.MouseEvent) => void;
  viewMode: ViewMode;
}) {
  const catCfg = categoryConfig[alert.category];
  const CatIcon = catCfg.icon;
  const pCfg = priorityConfig[alert.priority];

  return (
    <div
      onClick={onOpen}
      className={`group bg-white rounded-2xl border transition-all cursor-pointer select-none ${
        isActive
          ? 'border-primary-400 shadow-md ring-1 ring-primary-200'
          : 'border-gray-200 hover:border-gray-300 hover:shadow-sm'
      } ${!alert.isRead ? 'border-l-4 border-l-primary-500' : ''}`}
    >
      <div className="p-4 flex items-start gap-3">
        {/* Checkbox */}
        <div className="mt-0.5 shrink-0" onClick={onToggleSelect}>
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => {}}
            className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
          />
        </div>

        {/* Category icon */}
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${catCfg.bg} border ${catCfg.border}`}>
          <CatIcon size={18} className={catCfg.color} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${catCfg.bg} ${catCfg.color} ${catCfg.border}`}>
                {catCfg.label}
              </span>
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${pCfg.color}`}>
                {pCfg.label}
              </span>
              {!alert.isRead && (
                <span className="w-2 h-2 rounded-full bg-primary-500 shrink-0" />
              )}
            </div>
            <span className="text-xs text-gray-400 whitespace-nowrap flex items-center gap-1 shrink-0">
              <Clock size={11} />
              {timeAgo(alert.createdAt)}
            </span>
          </div>

          <p className={`text-sm mt-1.5 ${!alert.isRead ? 'font-semibold text-gray-900' : 'font-medium text-gray-700'}`}>
            {alert.title}
          </p>
          <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{alert.message}</p>

          {alert.actorName && (
            <span className="inline-flex items-center gap-1 mt-1.5 text-xs text-violet-600 bg-violet-50 px-2 py-0.5 rounded-full border border-violet-200">
              <UserCheck size={10} />
              {alert.actorName}
            </span>
          )}
        </div>

        {/* Hover actions */}
        <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          {!alert.isRead && (
            <button
              onClick={onMarkRead}
              title="Marquer comme lu"
              className="p-1.5 rounded-lg bg-primary-50 text-primary-600 hover:bg-primary-100 transition-colors"
            >
              <Check size={13} />
            </button>
          )}
          {viewMode === 'inbox' ? (
            <button
              onClick={onArchive}
              title="Archiver"
              className="p-1.5 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors"
            >
              <Archive size={13} />
            </button>
          ) : (
            <button
              onClick={onUnarchive}
              title="Restaurer"
              className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors"
            >
              <ArchiveRestore size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function FederationNotificationsPage() {
  const supabase = createClient();
  const { user, loading: authLoading } = useAuth();

  const [alerts, setAlerts] = useState<StaffAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<AlertCategory>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('inbox');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedAlert, setSelectedAlert] = useState<StaffAlert | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [liveEvents, setLiveEvents] = useState<LiveEvent[]>([]);
  const [priorityFilter, setPriorityFilter] = useState<NotifPriority | 'all'>('all');
  const [showFilters, setShowFilters] = useState(false);

  // Realtime counters per category
  const [rtCounts, setRtCounts] = useState<Record<AlertCategory, number>>({
    all: 0, scores: 0, brackets: 0, payments: 0, audit: 0,
  });

  const pulse = useCallback((category: AlertCategory, title: string) => {
    setRealtimePulse(true);
    setTimeout(() => setRealtimePulse(false), 2500);
    setRtCounts((prev) => ({
      ...prev,
      all: prev.all + 1,
      [category]: prev[category] + 1,
    }));
    setLiveEvents((prev) => [
      { id: `${Date.now()}`, category, title, time: 'maintenant', priority: 'medium' },
      ...prev.slice(0, 9),
    ]);
  }, []);

  // ── Fetch notifications ────────────────────────────────────────────────────
  const fetchAlerts = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    const { data: notifData } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(200);

    const notifAlerts: StaffAlert[] = ((notifData ?? []) as Record<string, unknown>[])
      .map((r) => mapNotifRow(r));

    // Fetch recent audit logs for audit category
    const { data: auditData } = await supabase
      .from('audit_logs')
      .select('id, action_type, entity_type, entity_id, description, created_at')
      .order('created_at', { ascending: false })
      .limit(50);

    const auditAlerts: StaffAlert[] = ((auditData ?? []) as Record<string, unknown>[])
      .map((r) => mapAuditRow(r));

    // Merge, deduplicate by id, sort by date
    const merged = [...notifAlerts, ...auditAlerts].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    setAlerts(merged);
    setLoading(false);
  }, [user, supabase]);

  useEffect(() => {
    if (!authLoading && user) fetchAlerts();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, fetchAlerts]);

  // ── Real-time subscriptions ────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;

    // Notifications table
    const notifCh = supabase
      .channel(`fed-notif-center:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        const cat = typeToCategory[(payload.new as Record<string, unknown>)?.type as string ?? ''] ?? 'all';
        pulse(cat, (payload.new as Record<string, unknown>)?.title as string ?? 'Nouvelle notification');
        if (payload.eventType === 'INSERT') {
          setAlerts((prev) => [mapNotifRow(payload.new as Record<string, unknown>), ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          const updated = mapNotifRow(payload.new as Record<string, unknown>);
          setAlerts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
          setSelectedAlert((prev) => (prev?.id === updated.id ? updated : prev));
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as Record<string, unknown>).id as string;
          setAlerts((prev) => prev.filter((a) => a.id !== oldId));
          setSelectedAlert((prev) => (prev?.id === oldId ? null : prev));
        }
      })
      .subscribe();

    // Score updates
    const scoreCh = supabase
      .channel('fed-scores-watch')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_match_scores' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        pulse('scores', 'Score mis à jour en direct');
        const row = (payload.new ?? payload.old) as Record<string, unknown>;
        if (payload.eventType === 'INSERT') {
          const synth: StaffAlert = {
            id: `score-${row.id as string}-${Date.now()}`,
            category: 'scores',
            priority: 'high',
            title: 'Nouveau score enregistré',
            message: `Score mis à jour — Tatami ${row.tatami_id ?? ''} Match ${row.match_id ?? ''}`,
            isRead: false,
            isDismissed: false,
            createdAt: (row.created_at as string) ?? new Date().toISOString(),
            sourceTable: 'live_match_scores',
            sourceId: row.id as string,
            actionUrl: '/tournament-brackets',
            actionLabel: 'Voir les tableaux',
          };
          setAlerts((prev) => [synth, ...prev]);
        }
      })
      .subscribe();

    // Bracket changes
    const bracketCh = supabase
      .channel('fed-brackets-watch')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_approval_requests' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        pulse('brackets', 'Demande d\'approbation tableau');
        const row = (payload.new ?? payload.old) as Record<string, unknown>;
        if (payload.eventType === 'INSERT') {
          const synth: StaffAlert = {
            id: `bracket-${row.id as string}-${Date.now()}`,
            category: 'brackets',
            priority: 'high',
            title: 'Nouvelle demande d\'approbation tableau',
            message: `Un tableau requiert votre validation — Compétition ${row.competition_id ?? ''}`,
            isRead: false,
            isDismissed: false,
            createdAt: (row.created_at as string) ?? new Date().toISOString(),
            sourceTable: 'bracket_approval_requests',
            sourceId: row.id as string,
            actionUrl: '/bracket-approval-gate',
            actionLabel: 'Valider le tableau',
          };
          setAlerts((prev) => [synth, ...prev]);
        }
      })
      .subscribe();

    // Payment updates
    const paymentCh = supabase
      .channel('fed-payments-watch')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_entry_payments' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        pulse('payments', 'Statut paiement modifié');
        const row = (payload.new ?? payload.old) as Record<string, unknown>;
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const status = row.status as string ?? 'inconnu';
          const synth: StaffAlert = {
            id: `payment-${row.id as string}-${Date.now()}`,
            category: 'payments',
            priority: status === 'failed' ? 'high' : status === 'pending' ? 'medium' : 'low',
            title: `Paiement ${status === 'paid' ? 'confirmé' : status === 'failed' ? 'échoué' : 'en attente'}`,
            message: `Statut: ${status} — Montant: ${row.amount ?? '—'} ${row.currency ?? 'MAD'}`,
            isRead: false,
            isDismissed: false,
            createdAt: (row.updated_at as string ?? row.created_at as string) ?? new Date().toISOString(),
            sourceTable: 'competition_entry_payments',
            sourceId: row.id as string,
            actionUrl: '/finance',
            actionLabel: 'Voir les finances',
          };
          setAlerts((prev) => [synth, ...prev]);
        }
      })
      .subscribe();

    // Audit events
    const auditCh = supabase
      .channel('fed-audit-watch')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_logs' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        pulse('audit', `Audit: ${(payload.new as Record<string, unknown>).action_type as string}`);
        const synth = mapAuditRow(payload.new as Record<string, unknown>);
        setAlerts((prev) => [synth, ...prev]);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(notifCh);
      supabase.removeChannel(scoreCh);
      supabase.removeChannel(bracketCh);
      supabase.removeChannel(paymentCh);
      supabase.removeChannel(auditCh);
    };
  }, [user, supabase, pulse]);

  // ── Filtering ──────────────────────────────────────────────────────────────
  const filtered = alerts.filter((a) => {
    if (viewMode === 'archived' && !a.isDismissed) return false;
    if (viewMode === 'inbox' && a.isDismissed) return false;
    if (activeCategory !== 'all' && a.category !== activeCategory) return false;
    if (statusFilter === 'unread' && a.isRead) return false;
    if (statusFilter === 'read' && !a.isRead) return false;
    if (priorityFilter !== 'all' && a.priority !== priorityFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!a.title.toLowerCase().includes(q) && !a.message.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  // ── Actions ────────────────────────────────────────────────────────────────
  const markRead = async (id: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, isRead: true } : a)));
    if (!id.startsWith('audit-') && !id.startsWith('score-') && !id.startsWith('bracket-') && !id.startsWith('payment-')) {
      await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    }
  };

  const markAllRead = async () => {
    const unreadIds = filtered.filter((a) => !a.isRead).map((a) => a.id);
    if (!unreadIds.length) return;
    setAlerts((prev) => prev.map((a) => (unreadIds.includes(a.id) ? { ...a, isRead: true } : a)));
    const dbIds = unreadIds.filter((id) => !id.startsWith('audit-') && !id.startsWith('score-') && !id.startsWith('bracket-') && !id.startsWith('payment-'));
    if (dbIds.length) await supabase.from('notifications').update({ is_read: true }).in('id', dbIds);
  };

  const archiveAlert = async (id: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, isDismissed: true } : a)));
    if (selectedAlert?.id === id) setSelectedAlert(null);
    if (!id.startsWith('audit-') && !id.startsWith('score-') && !id.startsWith('bracket-') && !id.startsWith('payment-')) {
      await supabase.from('notifications').update({ is_dismissed: true }).eq('id', id);
    }
  };

  const unarchiveAlert = async (id: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, isDismissed: false } : a)));
    if (!id.startsWith('audit-') && !id.startsWith('score-') && !id.startsWith('bracket-') && !id.startsWith('payment-')) {
      await supabase.from('notifications').update({ is_dismissed: false }).eq('id', id);
    }
  };

  const archiveSelected = async () => {
    const ids = Array.from(selectedIds);
    setAlerts((prev) => prev.map((a) => (ids.includes(a.id) ? { ...a, isDismissed: true } : a)));
    setSelectedIds(new Set());
    const dbIds = ids.filter((id) => !id.startsWith('audit-') && !id.startsWith('score-') && !id.startsWith('bracket-') && !id.startsWith('payment-'));
    if (dbIds.length) await supabase.from('notifications').update({ is_dismissed: true }).in('id', dbIds);
  };

  const markSelectedRead = async () => {
    const ids = Array.from(selectedIds);
    setAlerts((prev) => prev.map((a) => (ids.includes(a.id) ? { ...a, isRead: true } : a)));
    setSelectedIds(new Set());
    const dbIds = ids.filter((id) => !id.startsWith('audit-') && !id.startsWith('score-') && !id.startsWith('bracket-') && !id.startsWith('payment-'));
    if (dbIds.length) await supabase.from('notifications').update({ is_read: true }).in('id', dbIds);
  };

  const openAlert = (a: StaffAlert) => {
    setSelectedAlert(a);
    if (!a.isRead) markRead(a.id);
  };

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(filtered.map((a) => a.id)));
  };

  // Per-category unread counts
  const catCounts = (Object.keys(categoryConfig) as AlertCategory[]).reduce<Record<AlertCategory, number>>((acc, cat) => {
    acc[cat] = alerts.filter((a) => !a.isRead && !a.isDismissed && (cat === 'all' || a.category === cat)).length;
    return acc;
  }, {} as Record<AlertCategory, number>);

  const unreadTotal = catCounts.all;
  const archivedCount = alerts.filter((a) => a.isDismissed).length;

  const activeCatCfg = categoryConfig[activeCategory];

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      {/* ── Hero Banner ──────────────────────────────────────────────────── */}
      <div className={`bg-gradient-to-r ${activeCatCfg.gradient} text-white`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="relative">
                <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/20">
                  <Bell size={28} className="text-white" />
                </div>
                {realtimePulse && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-400 rounded-full animate-ping" />
                )}
                {unreadTotal > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full text-xs font-bold flex items-center justify-center text-white">
                    {unreadTotal > 9 ? '9+' : unreadTotal}
                  </span>
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-2xl font-bold tracking-tight">Centre de Notifications Fédéral</h1>
                  {realtimePulse && (
                    <span className="flex items-center gap-1 text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                      <Activity size={10} className="animate-pulse" />
                      Temps réel actif
                    </span>
                  )}
                </div>
                <p className="text-white/70 text-sm mt-0.5">
                  Scores · Tableaux · Paiements · Audit — Alertes en direct pour le staff fédéral
                </p>
                <div className="mt-2">
                  <LiveFeedTicker events={liveEvents} />
                </div>
              </div>
            </div>

            {/* KPI chips */}
            <div className="flex flex-wrap gap-2 shrink-0">
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-3 py-2 border border-white/20">
                <Bell size={14} className="text-primary-300" />
                <span className="text-sm font-semibold">{unreadTotal}</span>
                <span className="text-xs text-white/60">non lues</span>
              </div>
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-3 py-2 border border-white/20">
                <Archive size={14} className="text-white/60" />
                <span className="text-sm font-semibold">{archivedCount}</span>
                <span className="text-xs text-white/60">archivées</span>
              </div>
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-3 py-2 border border-white/20">
                <TrendingUp size={14} className="text-emerald-300" />
                <span className="text-sm font-semibold">{alerts.length}</span>
                <span className="text-xs text-white/60">total</span>
              </div>
            </div>
          </div>

          {/* Category tabs */}
          <div className="flex gap-2 mt-6 overflow-x-auto pb-1 scrollbar-hide">
            {(Object.keys(categoryConfig) as AlertCategory[]).map((cat) => {
              const cfg = categoryConfig[cat];
              const CatIcon = cfg.icon;
              const isActive = activeCategory === cat;
              const cnt = catCounts[cat];
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-white text-navy-900 shadow-md'
                      : 'bg-white/10 text-white/80 hover:bg-white/20 border border-white/20'
                  }`}
                >
                  <CatIcon size={15} />
                  {cfg.label}
                  {cnt > 0 && (
                    <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${
                      isActive ? 'bg-primary-600 text-white' : 'bg-white/20 text-white'
                    }`}>
                      {cnt}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── KPI Row ───────────────────────────────────────────────────────── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4 mb-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KpiCard
            label="Scores en direct"
            value={catCounts.scores}
            sub="non lus"
            icon={Target}
            color="text-rose-600"
            bg="bg-rose-50"
            border="border-rose-200"
            pulse={realtimePulse && activeCategory === 'scores'}
          />
          <KpiCard
            label="Tableaux"
            value={catCounts.brackets}
            sub="en attente"
            icon={GitBranch}
            color="text-indigo-600"
            bg="bg-indigo-50"
            border="border-indigo-200"
            pulse={realtimePulse && activeCategory === 'brackets'}
          />
          <KpiCard
            label="Paiements"
            value={catCounts.payments}
            sub="à traiter"
            icon={CreditCard}
            color="text-emerald-600"
            bg="bg-emerald-50"
            border="border-emerald-200"
            pulse={realtimePulse && activeCategory === 'payments'}
          />
          <KpiCard
            label="Événements audit"
            value={catCounts.audit}
            sub="récents"
            icon={ClipboardList}
            color="text-amber-600"
            bg="bg-amber-50"
            border="border-amber-200"
            pulse={realtimePulse && activeCategory === 'audit'}
          />
        </div>
      </div>

      {/* ── Main Content ──────────────────────────────────────────────────── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
        <div className="flex flex-col lg:flex-row gap-6">

          {/* ── Left: Alert List ─────────────────────────────────────────── */}
          <div className={`flex-1 min-w-0 ${selectedAlert ? 'hidden lg:block' : ''}`}>

            {/* Toolbar */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm mb-4">
              <div className="p-4 flex flex-col sm:flex-row gap-3">
                {/* Search */}
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Rechercher une alerte…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-400"
                  />
                  {search && (
                    <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* View mode */}
                  <div className="flex rounded-xl border border-gray-200 overflow-hidden">
                    <button
                      onClick={() => setViewMode('inbox')}
                      className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors ${
                        viewMode === 'inbox' ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <Inbox size={13} /> Boîte
                    </button>
                    <button
                      onClick={() => setViewMode('archived')}
                      className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors ${
                        viewMode === 'archived' ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <Archive size={13} /> Archives
                    </button>
                  </div>

                  {/* Status filter */}
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                    className="text-xs border border-gray-200 rounded-xl px-3 py-2 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                  >
                    <option value="all">Tous statuts</option>
                    <option value="unread">Non lues</option>
                    <option value="read">Lues</option>
                  </select>

                  {/* Advanced filters toggle */}
                  <button
                    onClick={() => setShowFilters((v) => !v)}
                    className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors ${
                      showFilters ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <Filter size={13} />
                    Filtres
                    <ChevronDown size={12} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Refresh */}
                  <button
                    onClick={fetchAlerts}
                    className="p-2 rounded-xl border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 transition-colors"
                    title="Actualiser"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>
              </div>

              {/* Advanced filters row */}
              {showFilters && (
                <div className="px-4 pb-4 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
                  <span className="text-xs font-semibold text-gray-500 self-center">Priorité :</span>
                  {(['all', 'high', 'medium', 'low'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setPriorityFilter(p)}
                      className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                        priorityFilter === p
                          ? 'bg-primary-600 text-white border-primary-600'
                          : p === 'all' ?'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                          : `${priorityConfig[p as NotifPriority].color} border`
                      }`}
                    >
                      {p === 'all' ? 'Toutes' : priorityConfig[p as NotifPriority].label}
                    </button>
                  ))}
                </div>
              )}

              {/* Bulk actions */}
              {filtered.length > 0 && (
                <div className="px-4 pb-3 flex items-center gap-3 border-t border-gray-100 pt-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedIds.size === filtered.length && filtered.length > 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                    />
                    <span className="text-xs text-gray-500">
                      {selectedIds.size > 0 ? `${selectedIds.size} sélectionnée(s)` : 'Tout sélectionner'}
                    </span>
                  </label>

                  {selectedIds.size > 0 && (
                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        onClick={markSelectedRead}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-primary-50 text-primary-700 rounded-lg hover:bg-primary-100 transition-colors"
                      >
                        <CheckCheck size={13} /> Marquer lues
                      </button>
                      <button
                        onClick={archiveSelected}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
                      >
                        <Archive size={13} /> Archiver
                      </button>
                    </div>
                  )}

                  {selectedIds.size === 0 && unreadTotal > 0 && viewMode === 'inbox' && (
                    <button
                      onClick={markAllRead}
                      className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-primary-50 text-primary-700 rounded-lg hover:bg-primary-100 transition-colors"
                    >
                      <CheckCheck size={13} /> Tout marquer comme lu
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Category description */}
            {activeCategory !== 'all' && (
              <div className={`flex items-center gap-3 p-3 rounded-xl border ${activeCatCfg.bg} ${activeCatCfg.border} mb-4`}>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${activeCatCfg.bg} border ${activeCatCfg.border}`}>
                  {getCategoryIcon(activeCategory, 16)}
                </div>
                <div>
                  <p className={`text-xs font-semibold ${activeCatCfg.color}`}>{activeCatCfg.label}</p>
                  <p className="text-xs text-gray-500">{activeCatCfg.description}</p>
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs text-gray-400">Temps réel</span>
                </div>
              </div>
            )}

            {/* Alert list */}
            <div className="space-y-2">
              {loading ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <RefreshCw size={28} className="mx-auto text-gray-300 animate-spin mb-3" />
                  <p className="text-sm text-gray-500">Chargement des alertes…</p>
                </div>
              ) : !user ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <Shield size={32} className="mx-auto text-gray-300 mb-3" />
                  <p className="text-sm text-gray-500">Connectez-vous pour accéder au centre de notifications.</p>
                </div>
              ) : filtered.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <BellOff size={32} className="mx-auto text-gray-300 mb-3" />
                  <p className="text-sm font-medium text-gray-600">Aucune alerte</p>
                  <p className="text-xs text-gray-400 mt-1">
                    {search ? 'Aucun résultat pour cette recherche.' : 'Vous êtes à jour !'}
                  </p>
                </div>
              ) : (
                filtered.map((a) => (
                  <AlertCard
                    key={a.id}
                    alert={a}
                    isActive={selectedAlert?.id === a.id}
                    isSelected={selectedIds.has(a.id)}
                    onOpen={() => openAlert(a)}
                    onToggleSelect={(e) => toggleSelect(a.id, e)}
                    onMarkRead={(e) => { e.stopPropagation(); markRead(a.id); }}
                    onArchive={(e) => { e.stopPropagation(); archiveAlert(a.id); }}
                    onUnarchive={(e) => { e.stopPropagation(); unarchiveAlert(a.id); }}
                    viewMode={viewMode}
                  />
                ))
              )}
            </div>

            {filtered.length > 0 && (
              <p className="text-center text-xs text-gray-400 mt-4">
                {filtered.length} alerte{filtered.length > 1 ? 's' : ''} affichée{filtered.length > 1 ? 's' : ''}
              </p>
            )}
          </div>

          {/* ── Right: Detail + Sidebar ───────────────────────────────────── */}
          <div className={`w-full lg:w-96 shrink-0 space-y-4 ${selectedAlert ? '' : 'hidden lg:block'}`}>

            {/* Detail panel */}
            {selectedAlert ? (
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm sticky top-4">
                <div className="p-5 border-b border-gray-100">
                  <div className="flex items-center justify-between mb-4">
                    <button
                      onClick={() => setSelectedAlert(null)}
                      className="lg:hidden flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
                    >
                      <ChevronRight size={16} className="rotate-180" />
                      Retour
                    </button>
                    <div className="flex items-center gap-2 ml-auto">
                      {viewMode === 'inbox' ? (
                        <button
                          onClick={() => archiveAlert(selectedAlert.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
                        >
                          <Archive size={13} /> Archiver
                        </button>
                      ) : (
                        <button
                          onClick={() => unarchiveAlert(selectedAlert.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 transition-colors"
                        >
                          <ArchiveRestore size={13} /> Restaurer
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Badges */}
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    {(() => {
                      const cfg = categoryConfig[selectedAlert.category];
                      const DetailIcon = cfg.icon;
                      return (
                        <span className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                          <DetailIcon size={12} />
                          {cfg.label}
                        </span>
                      );
                    })()}
                    <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${priorityConfig[selectedAlert.priority].color}`}>
                      {priorityConfig[selectedAlert.priority].label}
                    </span>
                    {selectedAlert.isRead && (
                      <span className="flex items-center gap-1 text-xs text-gray-400 bg-gray-50 px-2.5 py-1 rounded-full border border-gray-200">
                        <Check size={11} /> Lu
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-bold text-gray-900 leading-snug">{selectedAlert.title}</h2>
                  <p className="text-xs text-gray-400 mt-1 flex items-center gap-1">
                    <Clock size={11} />
                    {timeAgo(selectedAlert.createdAt)} · {new Date(selectedAlert.createdAt).toLocaleDateString('fr-FR', {
                      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
                    })}
                  </p>
                </div>

                <div className="p-5 space-y-4">
                  <p className="text-sm text-gray-700 leading-relaxed">{selectedAlert.message}</p>

                  {selectedAlert.actorName && (
                    <div className="flex items-center gap-2 p-3 bg-violet-50 rounded-xl border border-violet-200">
                      <UserCheck size={15} className="text-violet-600 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-violet-700">Auteur de l'action</p>
                        <p className="text-xs text-violet-600">{selectedAlert.actorName}</p>
                      </div>
                    </div>
                  )}

                  {selectedAlert.entityName && (
                    <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-xl border border-gray-200">
                      <FileText size={15} className="text-gray-500 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-gray-600">Entité concernée</p>
                        <p className="text-xs text-gray-500 capitalize">{selectedAlert.entityName.replace(/_/g, ' ')}</p>
                      </div>
                    </div>
                  )}

                  {selectedAlert.sourceTable && (
                    <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-xl border border-gray-200">
                      <Info size={15} className="text-gray-500 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-gray-600">Source</p>
                        <p className="text-xs text-gray-500 font-mono">{selectedAlert.sourceTable}</p>
                      </div>
                    </div>
                  )}

                  {selectedAlert.meta && (
                    <div className="p-3 bg-gray-50 rounded-xl border border-gray-200">
                      <p className="text-xs font-semibold text-gray-600 mb-1">Métadonnées</p>
                      <p className="text-xs text-gray-500 font-mono break-all">{selectedAlert.meta}</p>
                    </div>
                  )}

                  {selectedAlert.actionUrl && (
                    <a
                      href={selectedAlert.actionUrl}
                      className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-primary-600 text-white text-sm font-semibold rounded-xl hover:bg-primary-700 transition-colors"
                    >
                      {selectedAlert.actionLabel ?? 'Voir les détails'}
                      <ChevronRight size={16} />
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-10 text-center sticky top-4">
                <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-4">
                  <Bell size={28} className="text-gray-300" />
                </div>
                <p className="text-sm font-medium text-gray-600">Sélectionnez une alerte</p>
                <p className="text-xs text-gray-400 mt-1">Le détail s'affichera ici</p>
              </div>
            )}

            {/* Real-time sources */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
              <div className="flex items-center gap-2 mb-3">
                <Activity size={15} className="text-emerald-600" />
                <p className="text-xs font-semibold text-gray-700">Sources temps réel actives</p>
              </div>
              <div className="space-y-2">
                {[
                  { icon: Target,       label: 'Scores en direct',           color: 'text-rose-600',    bg: 'bg-rose-50',    table: 'live_match_scores' },
                  { icon: GitBranch,    label: 'Approbations tableaux',      color: 'text-indigo-600',  bg: 'bg-indigo-50',  table: 'bracket_approval_requests' },
                  { icon: CreditCard,   label: 'Statuts paiements',          color: 'text-emerald-600', bg: 'bg-emerald-50', table: 'competition_entry_payments' },
                  { icon: ClipboardList,label: 'Événements audit',           color: 'text-amber-600',   bg: 'bg-amber-50',   table: 'audit_logs' },
                  { icon: Bell,         label: 'Notifications fédérales',    color: 'text-primary-600', bg: 'bg-primary-50', table: 'notifications' },
                ].map(({ icon: SrcIcon, label, color, bg, table }) => (
                  <div key={table} className="flex items-center gap-2">
                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center ${bg}`}>
                      {React.createElement(SrcIcon, { size: 12, className: color })}
                    </div>
                    <span className="text-xs text-gray-600 flex-1">{label}</span>
                    <span className="text-xs text-gray-400 font-mono hidden sm:block">{table}</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  </div>
                ))}
              </div>
            </div>

            {/* Quick links */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
              <div className="flex items-center gap-2 mb-3">
                <Zap size={15} className="text-primary-600" />
                <p className="text-xs font-semibold text-gray-700">Accès rapide</p>
              </div>
              <div className="space-y-1.5">
                {[
                  { href: '/tournament-brackets', icon: Trophy,       label: 'Tableaux de tournoi',    color: 'text-primary-600' },
                  { href: '/bracket-approval-gate', icon: Shield,     label: 'Validation tableaux',    color: 'text-indigo-600' },
                  { href: '/finance',              icon: DollarSign,  label: 'Gestion finances',       color: 'text-emerald-600' },
                  { href: '/federation-audit',     icon: ClipboardList, label: 'Journal d\'audit',     color: 'text-amber-600' },
                  { href: '/match-scoring-input',  icon: Swords,      label: 'Saisie des scores',      color: 'text-rose-600' },
                ].map(({ href, icon: QLIcon, label, color }) => (
                  <a
                    key={href}
                    href={href}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-gray-50 transition-colors group"
                  >
                    {React.createElement(QLIcon, { size: 14, className: `${color} shrink-0` })}
                    <span className="text-xs text-gray-700 group-hover:text-gray-900 flex-1">{label}</span>
                    <ChevronRight size={12} className="text-gray-300 group-hover:text-gray-500 transition-colors" />
                  </a>
                ))}
              </div>
            </div>

            {/* Recent live events */}
            {liveEvents.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Activity size={15} className="text-emerald-600" />
                  <p className="text-xs font-semibold text-gray-700">Événements récents</p>
                  <span className="ml-auto text-xs text-gray-400">{liveEvents.length}</span>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {liveEvents.map((ev) => {
                    const cfg = categoryConfig[ev.category];
                    const EvIcon = cfg.icon;
                    return (
                      <div key={ev.id} className="flex items-center gap-2">
                        <div className={`w-6 h-6 rounded-lg flex items-center justify-center ${cfg.bg} shrink-0`}>
                          <EvIcon size={11} className={cfg.color} />
                        </div>
                        <span className="text-xs text-gray-600 flex-1 truncate">{ev.title}</span>
                        <span className="text-xs text-gray-400 shrink-0">{ev.time}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
