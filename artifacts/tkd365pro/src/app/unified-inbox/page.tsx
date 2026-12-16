'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { Inbox, BellOff, Check, CheckCheck, Archive, ArchiveRestore, Search, X, RefreshCw, Swords, ClipboardList, UserCog, Clock, AlertCircle, Mail, MailOpen, Filter, ArrowLeft, ExternalLink, Info, Circle, Zap, TrendingUp, Layers, Tag,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────
type InboxCategory = 'all' | 'match_result' | 'bracket' | 'registration' | 'role_action';
type Discipline = 'all' | 'kyorugi' | 'poomsae' | 'casse';
type ViewMode = 'inbox' | 'archived';
type StatusFilter = 'all' | 'unread' | 'read';
type SortOrder = 'newest' | 'priority';
type NotifPriority = 'high' | 'medium' | 'low';

interface UnifiedNotif {
  id: string;
  userId: string;
  type: string;
  priority: NotifPriority;
  title: string;
  message: string;
  meta?: string | null;
  actionUrl?: string | null;
  actionLabel?: string | null;
  isRead: boolean;
  isArchived: boolean;
  roleTarget?: string | null;
  sourceType?: string | null;
  createdAt: string;
  // derived
  category: InboxCategory;
  discipline: Discipline;
}

// ─── Category Config ──────────────────────────────────────────────────────────
const categoryConfig: Record<InboxCategory, {
  label: string; icon: React.ElementType; color: string; bg: string; border: string; activeBg: string;
}> = {
  all:          { label: 'Tout',             icon: Inbox,         color: 'text-navy-600',    bg: 'bg-navy-50',     border: 'border-navy-200',   activeBg: 'bg-navy-800 text-white border-navy-800' },
  match_result: { label: 'Résultats Match',  icon: Swords,        color: 'text-red-600',     bg: 'bg-red-50',      border: 'border-red-200',    activeBg: 'bg-red-600 text-white border-red-600' },
  bracket:      { label: 'Brackets',         icon: TrendingUp,    color: 'text-violet-600',  bg: 'bg-violet-50',   border: 'border-violet-200', activeBg: 'bg-violet-600 text-white border-violet-600' },
  registration: { label: 'Inscriptions',     icon: ClipboardList, color: 'text-emerald-600', bg: 'bg-emerald-50',  border: 'border-emerald-200',activeBg: 'bg-emerald-600 text-white border-emerald-600' },
  role_action:  { label: 'Rôles',            icon: UserCog,       color: 'text-amber-600',   bg: 'bg-amber-50',    border: 'border-amber-200',  activeBg: 'bg-amber-600 text-white border-amber-600' },
};

const disciplineConfig: Record<Discipline, {
  label: string; color: string; dot: string; activeBg: string;
}> = {
  all:      { label: 'Toutes disciplines', color: 'text-navy-600',    dot: 'bg-navy-400',    activeBg: 'bg-navy-800 text-white' },
  kyorugi:  { label: 'Kyorugi',           color: 'text-red-600',     dot: 'bg-red-500',     activeBg: 'bg-red-600 text-white' },
  poomsae:  { label: 'Poomsae',           color: 'text-violet-600',  dot: 'bg-violet-500',  activeBg: 'bg-violet-600 text-white' },
  casse:    { label: 'Casse',             color: 'text-amber-600',   dot: 'bg-amber-500',   activeBg: 'bg-amber-600 text-white' },
};

const priorityConfig: Record<NotifPriority, { label: string; dot: string; badge: string }> = {
  high:   { label: 'Urgent', dot: 'bg-red-500',    badge: 'bg-red-100 text-red-700 border-red-200' },
  medium: { label: 'Normal', dot: 'bg-orange-400', badge: 'bg-orange-100 text-orange-700 border-orange-200' },
  low:    { label: 'Info',   dot: 'bg-green-500',  badge: 'bg-green-100 text-green-700 border-green-200' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const MATCH_RESULT_TYPES = ['match_result', 'score', 'competition'];
const BRACKET_TYPES = ['bracket', 'bracket_progression', 'event_update', 'designation'];
const REGISTRATION_TYPES = ['registration', 'competition_registration', 'certification', 'license', 'insurance', 'payment', 'fee_alert'];
const ROLE_TYPES = ['role_action', 'system', 'formation', 'grade'];

function deriveCategory(type: string): InboxCategory {
  if (MATCH_RESULT_TYPES.includes(type)) return 'match_result';
  if (BRACKET_TYPES.includes(type)) return 'bracket';
  if (REGISTRATION_TYPES.includes(type)) return 'registration';
  if (ROLE_TYPES.includes(type)) return 'role_action';
  return 'match_result';
}

function deriveDiscipline(title: string, message: string, meta?: string | null): Discipline {
  const text = `${title} ${message} ${meta ?? ''}`.toLowerCase();
  if (text.includes('kyorugi') || text.includes('combat')) return 'kyorugi';
  if (text.includes('poomsae') || text.includes('forme')) return 'poomsae';
  if (text.includes('cassé') || text.includes('casse') || text.includes('breaking')) return 'casse';
  return 'all';
}

function mapRow(row: Record<string, unknown>): UnifiedNotif {
  const type = row.type as string;
  const title = row.title as string;
  const message = row.message as string;
  const meta = row.meta as string | null;
  const isArchived = (row.is_archived as boolean) || (row.is_dismissed as boolean) || false;
  return {
    id:          row.id as string,
    userId:      row.user_id as string,
    type,
    priority:    (row.priority as NotifPriority) ?? 'low',
    title,
    message,
    meta,
    actionUrl:   row.action_url as string | null,
    actionLabel: row.action_label as string | null,
    isRead:      row.is_read as boolean,
    isArchived,
    roleTarget:  row.role_target as string | null,
    sourceType:  row.source_type as string | null,
    createdAt:   row.created_at as string,
    category:    deriveCategory(type),
    discipline:  deriveDiscipline(title, message, meta),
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
  if (days < 7)   return `il y a ${days}j`;
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
}

function formatFullDate(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

const priorityOrder: Record<NotifPriority, number> = { high: 0, medium: 1, low: 2 };

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, icon: IconComp, colorClass, bgClass }: {
  label: string; value: number; icon: React.ElementType; colorClass: string; bgClass: string;
}) {
  const Icon = IconComp as React.ElementType;
  return (
    <div className={`rounded-xl border p-4 flex items-center gap-3 ${bgClass}`}>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center bg-white/60 border border-white/80`}>
        <Icon size={16} className={colorClass} />
      </div>
      <div>
        <p className={`text-2xl font-800 ${colorClass}`}>{value}</p>
        <p className="text-xs text-navy-500 font-500 leading-tight">{label}</p>
      </div>
    </div>
  );
}

// ─── Notif Row ────────────────────────────────────────────────────────────────
function NotifRow({ notif, selected, checked, onSelect, onCheck, onMarkRead, onArchive }: {
  notif: UnifiedNotif; selected: boolean; checked: boolean;
  onSelect: () => void; onCheck: (v: boolean) => void;
  onMarkRead: () => void; onArchive: () => void;
}) {
  const cat = categoryConfig[notif.category];
  const CatIcon = cat.icon;
  const disc = disciplineConfig[notif.discipline];
  const pri = priorityConfig[notif.priority];

  return (
    <div
      onClick={onSelect}
      className={`group relative flex items-start gap-3 px-4 py-3.5 cursor-pointer border-b border-navy-100 last:border-0 transition-colors
        ${selected ? 'bg-primary-50/60' : notif.isRead ? 'bg-white hover:bg-navy-50/40' : 'bg-primary-50/20 hover:bg-primary-50/40'}`}
    >
      {/* Unread dot */}
      <div className="mt-2 shrink-0 w-2">
        {!notif.isRead && <span className="block w-2 h-2 rounded-full bg-primary-500" />}
      </div>

      {/* Checkbox */}
      <div className="mt-1 shrink-0" onClick={(e) => { e.stopPropagation(); onCheck(!checked); }}>
        <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors
          ${checked ? 'bg-primary-500 border-primary-500' : 'border-navy-300 hover:border-primary-400'}`}>
          {checked && <Check size={10} className="text-white" strokeWidth={3} />}
        </div>
      </div>

      {/* Category icon */}
      <div className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${cat.bg} border ${cat.border}`}>
        <CatIcon size={14} className={cat.color} />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className={`text-sm leading-snug truncate ${notif.isRead ? 'font-500 text-navy-600' : 'font-700 text-navy-800'}`}>
            {notif.title}
          </p>
          <span className="shrink-0 text-xs text-navy-400 whitespace-nowrap">{timeAgo(notif.createdAt)}</span>
        </div>
        <p className="text-xs text-navy-500 mt-0.5 line-clamp-1">{notif.message}</p>
        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
          <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded border ${cat.bg} ${cat.color} ${cat.border}`}>
            {cat.label}
          </span>
          {notif.discipline !== 'all' && (
            <span className="flex items-center gap-1 text-[10px] font-600 px-1.5 py-0.5 rounded border bg-white border-navy-200 text-navy-600">
              <span className={`w-1.5 h-1.5 rounded-full ${disc.dot}`} />
              {disc.label}
            </span>
          )}
          <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded border ${pri.badge}`}>
            {pri.label}
          </span>
        </div>
      </div>

      {/* Hover actions */}
      <div className="shrink-0 hidden group-hover:flex items-center gap-1 ml-1" onClick={(e) => e.stopPropagation()}>
        {!notif.isRead && (
          <button onClick={onMarkRead} title="Marquer comme lu"
            className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors">
            <MailOpen size={13} />
          </button>
        )}
        <button onClick={onArchive} title={notif.isArchived ? 'Désarchiver' : 'Archiver'}
          className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors">
          {notif.isArchived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
        </button>
      </div>
    </div>
  );
}

// ─── Detail Panel ─────────────────────────────────────────────────────────────
function DetailPanel({ notif, onClose, onMarkRead, onArchive }: {
  notif: UnifiedNotif; onClose: () => void; onMarkRead: () => void; onArchive: () => void;
}) {
  const cat = categoryConfig[notif.category];
  const CatIcon = cat.icon;
  const disc = disciplineConfig[notif.discipline];
  const pri = priorityConfig[notif.priority];

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100 shrink-0">
        <button onClick={onClose}
          className="flex items-center gap-1.5 text-sm text-navy-500 hover:text-navy-700 transition-colors">
          <ArrowLeft size={15} />
          Retour
        </button>
        <div className="flex items-center gap-1.5">
          {!notif.isRead && (
            <button onClick={onMarkRead}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-colors border border-primary-200">
              <MailOpen size={12} />
              Marquer lu
            </button>
          )}
          <button onClick={onArchive}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 hover:bg-navy-100 transition-colors border border-navy-200">
            {notif.isArchived ? <ArchiveRestore size={12} /> : <Archive size={12} />}
            {notif.isArchived ? 'Désarchiver' : 'Archiver'}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {/* Badges */}
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg ${cat.bg} border ${cat.border}`}>
            <CatIcon size={13} className={cat.color} />
            <span className={`text-xs font-600 ${cat.color}`}>{cat.label}</span>
          </div>
          {notif.discipline !== 'all' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-navy-200">
              <span className={`w-2 h-2 rounded-full ${disc.dot}`} />
              <span className={`text-xs font-600 ${disc.color}`}>{disc.label}</span>
            </div>
          )}
          <span className={`text-xs font-600 px-2.5 py-1 rounded-lg border ${pri.badge}`}>{pri.label}</span>
          {!notif.isRead && (
            <span className="flex items-center gap-1 text-xs font-600 px-2.5 py-1 rounded-lg bg-primary-100 text-primary-700 border border-primary-200">
              <Circle size={8} className="fill-primary-500 text-primary-500" />
              Non lu
            </span>
          )}
          {notif.isArchived && (
            <span className="flex items-center gap-1 text-xs font-600 px-2.5 py-1 rounded-lg bg-navy-100 text-navy-600 border border-navy-200">
              <Archive size={10} />
              Archivé
            </span>
          )}
        </div>

        <h2 className="text-lg font-700 text-navy-800 leading-snug mb-2">{notif.title}</h2>
        <p className="text-xs text-navy-400 mb-5 flex items-center gap-1.5">
          <Clock size={12} />
          {formatFullDate(notif.createdAt)}
        </p>

        <div className="bg-navy-50 rounded-xl p-4 mb-5">
          <p className="text-sm text-navy-700 leading-relaxed">{notif.message}</p>
        </div>

        {notif.meta && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5">
            <p className="text-xs font-600 text-amber-700 mb-1 flex items-center gap-1.5">
              <Info size={12} />
              Informations complémentaires
            </p>
            <p className="text-sm text-amber-800">{notif.meta}</p>
          </div>
        )}

        {notif.roleTarget && (
          <div className="flex items-center gap-2 mb-4">
            <Tag size={13} className="text-navy-400" />
            <span className="text-xs text-navy-500">Destinataire : </span>
            <span className="text-xs font-600 text-navy-700 capitalize">{notif.roleTarget}</span>
          </div>
        )}

        {notif.actionUrl && notif.actionLabel && (
          <Link href={notif.actionUrl}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity">
            {notif.actionLabel}
            <ExternalLink size={13} />
          </Link>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function UnifiedInboxPage() {
  const supabase = createClient();
  const { user, loading: authLoading } = useAuth();

  const [notifications, setNotifications] = useState<UnifiedNotif[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('inbox');
  const [category, setCategory] = useState<InboxCategory>('all');
  const [discipline, setDiscipline] = useState<Discipline>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [search, setSearch] = useState('');
  const [selectedNotif, setSelectedNotif] = useState<UnifiedNotif | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [realtimePulse, setRealtimePulse] = useState(false);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(300);
    if (!error && data) {
      setNotifications(data.map(mapRow));
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) fetchNotifications();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, fetchNotifications]);

  // ── Realtime ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`unified-inbox:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}`,
      }, (payload) => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1500);
        if (payload.eventType === 'INSERT') {
          setNotifications((prev) => [mapRow(payload.new as Record<string, unknown>), ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          const updated = mapRow(payload.new as Record<string, unknown>);
          setNotifications((prev) => prev.map((n) => n.id === updated.id ? updated : n));
          setSelectedNotif((prev) => prev?.id === updated.id ? updated : prev);
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id: string }).id;
          setNotifications((prev) => prev.filter((n) => n.id !== oldId));
          setSelectedNotif((prev) => prev?.id === oldId ? null : prev);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const markRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, isRead: true } : n));
    setSelectedNotif((prev) => prev?.id === id ? { ...prev, isRead: true } : prev);
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  }, []);

  const markAllRead = useCallback(async () => {
    if (!user) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false);
  }, [user]);

  const archiveNotif = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, isArchived: true } : n));
    setSelectedNotif((prev) => prev?.id === id ? { ...prev, isArchived: true } : prev);
    await supabase.from('notifications').update({ is_dismissed: true, is_archived: true }).eq('id', id);
  }, []);

  const unarchiveNotif = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, isArchived: false } : n));
    setSelectedNotif((prev) => prev?.id === id ? { ...prev, isArchived: false } : prev);
    await supabase.from('notifications').update({ is_dismissed: false, is_archived: false }).eq('id', id);
  }, []);

  const toggleArchive = useCallback((id: string, isArchived: boolean) => {
    if (isArchived) unarchiveNotif(id);
    else archiveNotif(id);
  }, [archiveNotif, unarchiveNotif]);

  const bulkMarkRead = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setNotifications((prev) => prev.map((n) => ids.includes(n.id) ? { ...n, isRead: true } : n));
    setSelectedIds(new Set());
    await supabase.from('notifications').update({ is_read: true }).in('id', ids);
  }, [selectedIds]);

  const bulkArchive = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setNotifications((prev) => prev.map((n) => ids.includes(n.id) ? { ...n, isArchived: true } : n));
    setSelectedIds(new Set());
    await supabase.from('notifications').update({ is_dismissed: true, is_archived: true }).in('id', ids);
  }, [selectedIds]);

  const toggleCheck = useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      checked ? next.add(id) : next.delete(id);
      return next;
    });
  }, []);

  // ── Filter ─────────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = notifications.filter((n) => {
      const inArchive = n.isArchived;
      if (viewMode === 'archived' && !inArchive) return false;
      if (viewMode === 'inbox' && inArchive) return false;
      if (category !== 'all' && n.category !== category) return false;
      if (discipline !== 'all' && n.discipline !== 'all' && n.discipline !== discipline) return false;
      if (statusFilter === 'unread' && n.isRead) return false;
      if (statusFilter === 'read' && !n.isRead) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!n.title.toLowerCase().includes(q) && !n.message.toLowerCase().includes(q)) return false;
      }
      return true;
    });
    if (sortOrder === 'priority') {
      list = [...list].sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
    }
    return list;
  }, [notifications, viewMode, category, discipline, statusFilter, search, sortOrder]);

  // ── Stats ──────────────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const inbox = notifications.filter((n) => !n.isArchived);
    return {
      total:        inbox.length,
      unread:       inbox.filter((n) => !n.isRead).length,
      urgent:       inbox.filter((n) => n.priority === 'high').length,
      archived:     notifications.filter((n) => n.isArchived).length,
      matchResults: inbox.filter((n) => n.category === 'match_result').length,
      brackets:     inbox.filter((n) => n.category === 'bracket').length,
      registrations:inbox.filter((n) => n.category === 'registration').length,
      roles:        inbox.filter((n) => n.category === 'role_action').length,
    };
  }, [notifications]);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) =>
      prev.size === filtered.length && filtered.length > 0
        ? new Set()
        : new Set(filtered.map((n) => n.id))
    );
  }, [filtered]);

  // ── Not logged in ──────────────────────────────────────────────────────────
  if (!authLoading && !user) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Inbox size={48} className="text-navy-300" />
          <p className="text-navy-600 font-600">Connectez-vous pour accéder à votre boîte unifiée</p>
          <Link href="/sign-up-login-screen" className="px-5 py-2.5 rounded-xl gradient-orange text-white font-600 text-sm">
            Se connecter
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-6">

        {/* Header */}
        <div className="flex items-start justify-between mb-6 gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 flex items-center gap-2.5">
              <Layers size={24} className="text-primary-600" />
              Boîte de Réception Unifiée
              {realtimePulse && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-600 border border-green-200 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                  Live
                </span>
              )}
            </h1>
            <p className="text-sm text-navy-500 mt-0.5">
              Résultats, brackets, inscriptions et rôles — toutes disciplines
            </p>
          </div>
          <button onClick={fetchNotifications}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-colors shrink-0">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mb-6">
          <StatCard label="Total"        value={stats.total}         icon={Inbox}         colorClass="text-navy-700"    bgClass="bg-white border-navy-200" />
          <StatCard label="Non lus"      value={stats.unread}        icon={Mail}          colorClass="text-primary-600" bgClass="bg-primary-50 border-primary-200" />
          <StatCard label="Urgents"      value={stats.urgent}        icon={AlertCircle}   colorClass="text-red-600"     bgClass="bg-red-50 border-red-200" />
          <StatCard label="Archivés"     value={stats.archived}      icon={Archive}       colorClass="text-navy-500"    bgClass="bg-navy-100 border-navy-200" />
          <StatCard label="Résultats"    value={stats.matchResults}  icon={Swords}        colorClass="text-red-600"     bgClass="bg-red-50 border-red-200" />
          <StatCard label="Brackets"     value={stats.brackets}      icon={TrendingUp}    colorClass="text-violet-600"  bgClass="bg-violet-50 border-violet-200" />
          <StatCard label="Inscriptions" value={stats.registrations} icon={ClipboardList} colorClass="text-emerald-600" bgClass="bg-emerald-50 border-emerald-200" />
          <StatCard label="Rôles"        value={stats.roles}         icon={UserCog}       colorClass="text-amber-600"   bgClass="bg-amber-50 border-amber-200" />
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          {(Object.entries(categoryConfig) as [InboxCategory, typeof categoryConfig[InboxCategory]][]).map(([key, cfg]) => {
            const TabIcon = cfg.icon;
            const isActive = category === key;
            const count = key === 'all' ? stats.total
              : key === 'match_result' ? stats.matchResults
              : key === 'bracket' ? stats.brackets
              : key === 'registration' ? stats.registrations
              : stats.roles;
            return (
              <button key={key} onClick={() => setCategory(key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-600 border transition-all
                  ${isActive ? cfg.activeBg + ' border-transparent shadow-sm' : `bg-white ${cfg.color} ${cfg.border} hover:${cfg.bg}`}`}>
                <TabIcon size={14} />
                {cfg.label}
                {count > 0 && (
                  <span className={`text-[10px] font-700 px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : 'bg-navy-100 text-navy-600'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Discipline Filter + Controls */}
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          {/* Discipline pills */}
          <div className="flex items-center gap-1 bg-white border border-navy-200 rounded-xl p-1">
            {(Object.entries(disciplineConfig) as [Discipline, typeof disciplineConfig[Discipline]][]).map(([key, cfg]) => (
              <button key={key} onClick={() => setDiscipline(key)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 transition-all
                  ${discipline === key ? cfg.activeBg + ' shadow-sm' : `${cfg.color} hover:bg-navy-50`}`}>
                {key !== 'all' && <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />}
                {cfg.label}
              </button>
            ))}
          </div>

          {/* Status filter */}
          <div className="flex items-center gap-1 bg-white border border-navy-200 rounded-xl p-1">
            {(['all', 'unread', 'read'] as StatusFilter[]).map((s) => (
              <button key={s} onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 rounded-lg text-xs font-600 transition-colors
                  ${statusFilter === s ? 'bg-navy-800 text-white shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}>
                {s === 'all' ? 'Tous' : s === 'unread' ? 'Non lus' : 'Lus'}
              </button>
            ))}
          </div>

          {/* Sort */}
          <div className="flex items-center gap-1 bg-white border border-navy-200 rounded-xl p-1">
            <button onClick={() => setSortOrder('newest')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 transition-colors
                ${sortOrder === 'newest' ? 'bg-navy-800 text-white shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}>
              <Clock size={11} />
              Récent
            </button>
            <button onClick={() => setSortOrder('priority')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 transition-colors
                ${sortOrder === 'priority' ? 'bg-navy-800 text-white shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}>
              <Zap size={11} />
              Priorité
            </button>
          </div>

          {/* Search */}
          <div className="relative flex-1 min-w-[180px]">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input type="text" placeholder="Rechercher..." value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-navy-200 rounded-xl text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400" />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600">
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Main Layout */}
        <div className="flex gap-4 h-[calc(100vh-380px)] min-h-[480px]">

          {/* Left: List Panel */}
          <div className={`flex flex-col bg-white rounded-2xl border border-navy-200 overflow-hidden transition-all duration-200
            ${selectedNotif ? 'hidden lg:flex lg:w-[420px] shrink-0' : 'flex-1'}`}>

            {/* Toolbar */}
            <div className="px-4 py-2.5 border-b border-navy-100 shrink-0">
              {/* View mode */}
              <div className="flex items-center gap-1 bg-navy-50 rounded-xl p-1 mb-2">
                <button onClick={() => { setViewMode('inbox'); setSelectedNotif(null); }}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-sm font-600 transition-colors
                    ${viewMode === 'inbox' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}>
                  <Inbox size={14} />
                  Boîte de réception
                  {stats.unread > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-primary-500 text-white text-[10px] font-700">{stats.unread}</span>
                  )}
                </button>
                <button onClick={() => { setViewMode('archived'); setSelectedNotif(null); }}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-sm font-600 transition-colors
                    ${viewMode === 'archived' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}>
                  <Archive size={14} />
                  Archivés
                  {stats.archived > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-navy-400 text-white text-[10px] font-700">{stats.archived}</span>
                  )}
                </button>
              </div>

              {/* Bulk actions */}
              {selectedIds.size > 0 && (
                <div className="flex items-center gap-2 py-1.5 bg-primary-50 rounded-lg px-2 mb-2">
                  <span className="text-xs font-600 text-primary-700">{selectedIds.size} sélectionné(s)</span>
                  <button onClick={bulkMarkRead}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white text-navy-700 text-xs font-600 border border-navy-200 hover:bg-navy-50 transition-colors">
                    <MailOpen size={11} />
                    Lus
                  </button>
                  <button onClick={bulkArchive}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white text-navy-700 text-xs font-600 border border-navy-200 hover:bg-navy-50 transition-colors">
                    <Archive size={11} />
                    Archiver
                  </button>
                  <button onClick={() => setSelectedIds(new Set())} className="ml-auto text-navy-400 hover:text-navy-600">
                    <X size={13} />
                  </button>
                </div>
              )}

              {/* Select all + count */}
              {filtered.length > 0 && (
                <div className="flex items-center justify-between">
                  <button onClick={toggleSelectAll}
                    className="flex items-center gap-1.5 text-xs text-navy-500 hover:text-navy-700 font-500">
                    <div className={`w-3.5 h-3.5 rounded border-2 flex items-center justify-center transition-colors
                      ${selectedIds.size === filtered.length && filtered.length > 0 ? 'bg-primary-500 border-primary-500' : 'border-navy-300'}`}>
                      {selectedIds.size === filtered.length && filtered.length > 0 && (
                        <Check size={9} className="text-white" strokeWidth={3} />
                      )}
                    </div>
                    Tout sélectionner
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-navy-400">{filtered.length} notification{filtered.length !== 1 ? 's' : ''}</span>
                    {filtered.some((n) => !n.isRead) && (
                      <button onClick={markAllRead}
                        className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-800 font-600">
                        <CheckCheck size={12} />
                        Tout lire
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto">
              {loading ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-navy-400">
                  <RefreshCw size={24} className="animate-spin" />
                  <p className="text-sm">Chargement...</p>
                </div>
              ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-navy-400 px-6 text-center">
                  {viewMode === 'archived' ? (
                    <>
                      <Archive size={36} className="text-navy-300" />
                      <p className="text-sm font-600 text-navy-500">Aucune notification archivée</p>
                    </>
                  ) : (
                    <>
                      <BellOff size={36} className="text-navy-300" />
                      <p className="text-sm font-600 text-navy-500">
                        {search || category !== 'all' || discipline !== 'all' || statusFilter !== 'all' ?'Aucun résultat pour ces filtres' :'Votre boîte est vide'}
                      </p>
                      {(search || category !== 'all' || discipline !== 'all') && (
                        <button onClick={() => { setSearch(''); setCategory('all'); setDiscipline('all'); setStatusFilter('all'); }}
                          className="text-xs text-primary-600 hover:underline font-600">
                          Effacer les filtres
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : (
                filtered.map((notif) => (
                  <NotifRow
                    key={notif.id}
                    notif={notif}
                    selected={selectedNotif?.id === notif.id}
                    checked={selectedIds.has(notif.id)}
                    onSelect={() => { setSelectedNotif(notif); if (!notif.isRead) markRead(notif.id); }}
                    onCheck={(c) => toggleCheck(notif.id, c)}
                    onMarkRead={() => markRead(notif.id)}
                    onArchive={() => toggleArchive(notif.id, notif.isArchived)}
                  />
                ))
              )}
            </div>
          </div>

          {/* Right: Detail Panel */}
          {selectedNotif ? (
            <div className="flex-1 bg-white rounded-2xl border border-navy-200 overflow-hidden">
              <DetailPanel
                notif={selectedNotif}
                onClose={() => setSelectedNotif(null)}
                onMarkRead={() => markRead(selectedNotif.id)}
                onArchive={() => toggleArchive(selectedNotif.id, selectedNotif.isArchived)}
              />
            </div>
          ) : (
            <div className="hidden lg:flex flex-1 bg-white rounded-2xl border border-navy-200 items-center justify-center">
              <div className="text-center text-navy-400">
                <Layers size={40} className="mx-auto mb-3 text-navy-300" />
                <p className="text-sm font-600 text-navy-500">Sélectionnez une notification</p>
                <p className="text-xs text-navy-400 mt-1">pour voir les détails</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
