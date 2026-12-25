'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import {
  Bell, BellOff, CheckCheck, Check, Archive, ArchiveRestore, Search, X,
  Trophy, Swords, CalendarDays, UserCog, Shield, BookOpen, Star, Award,
  RefreshCw, Inbox, Info, Clock, CreditCard, Target, MessageSquare,
  DollarSign, MailOpen, Mail, SlidersHorizontal, Circle, AlertCircle,
  ArrowLeft, ExternalLink, Users, Tag, Zap, CheckCircle2, TrendingUp,
  ClipboardList, ShieldCheck, BadgeCheck, Settings2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';


// ─── Quick Filter Chips ───────────────────────────────────────────────────────
type QuickFilter = 'none' | 'recent' | 'alerts' | 'confirmations';

const quickFilterConfig: Record<QuickFilter, {
  label: string;
  icon: React.ElementType;
  activeClass: string;
  inactiveClass: string;
}> = {
  none:          { label: 'Tous',           icon: Inbox,        activeClass: 'bg-navy-800 text-white border-navy-800',         inactiveClass: 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50' },
  recent:        { label: 'Récents',        icon: Clock,        activeClass: 'bg-blue-600 text-white border-blue-600',          inactiveClass: 'bg-white text-blue-600 border-blue-200 hover:bg-blue-50' },
  alerts:        { label: 'Alertes',        icon: Zap,          activeClass: 'bg-red-600 text-white border-red-600',            inactiveClass: 'bg-white text-red-600 border-red-200 hover:bg-red-50' },
  confirmations: { label: 'Confirmations',  icon: CheckCircle2, activeClass: 'bg-emerald-600 text-white border-emerald-600',    inactiveClass: 'bg-white text-emerald-600 border-emerald-200 hover:bg-emerald-50' },
};

type SortPreset = 'newest' | 'oldest' | 'priority';
const sortPresetConfig: Record<SortPreset, { label: string; icon: React.ElementType }> = {
  newest:   { label: 'Récent',   icon: Clock },
  oldest:   { label: 'Ancien',   icon: Clock },
  priority: { label: 'Priorité', icon: TrendingUp },
};

// ─── Types ────────────────────────────────────────────────────────────────────
type NotifType =
  | 'match_result' | 'event_update' | 'certification' | 'role_action'
  | 'designation' | 'formation' | 'competition' | 'grade' | 'payment'
  | 'score'| 'fee_alert' | 'message' |'registration' | 'insurance' | 'license' | 'system';

type NotifPriority = 'high' | 'medium' | 'low';
type StatusFilter = 'all' | 'unread' | 'read';
type ViewMode = 'inbox' | 'archived';
type SortOrder = 'newest' | 'oldest' | 'priority';

interface Notification {
  id: string;
  userId: string;
  type: NotifType;
  priority: NotifPriority;
  title: string;
  message: string;
  meta?: string | null;
  actionUrl?: string | null;
  actionLabel?: string | null;
  isRead: boolean;
  isDismissed: boolean;
  isArchived: boolean;
  roleTarget?: string | null;
  sourceType?: string | null;
  sourceId?: string | null;
  createdAt: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const typeConfig: Record<NotifType, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  match_result:  { label: 'Résultats',      icon: Swords,        color: 'text-red-600',     bg: 'bg-red-50',      border: 'border-red-200' },
  event_update:  { label: 'Événements',     icon: CalendarDays,  color: 'text-blue-600',    bg: 'bg-blue-50',     border: 'border-blue-200' },
  certification: { label: 'Certifications', icon: Award,         color: 'text-yellow-600',  bg: 'bg-yellow-50',   border: 'border-yellow-200' },
  role_action:   { label: 'Rôles',          icon: UserCog,       color: 'text-purple-600',  bg: 'bg-purple-50',   border: 'border-purple-200' },
  designation:   { label: 'Désignations',   icon: Shield,        color: 'text-indigo-600',  bg: 'bg-indigo-50',   border: 'border-indigo-200' },
  formation:     { label: 'Formations',     icon: BookOpen,      color: 'text-teal-600',    bg: 'bg-teal-50',     border: 'border-teal-200' },
  competition:   { label: 'Compétitions',   icon: Trophy,        color: 'text-primary-600', bg: 'bg-primary-50',  border: 'border-primary-200' },
  grade:         { label: 'Grades',         icon: Star,          color: 'text-orange-600',  bg: 'bg-orange-50',   border: 'border-orange-200' },
  payment:       { label: 'Paiements',      icon: CreditCard,    color: 'text-emerald-600', bg: 'bg-emerald-50',  border: 'border-emerald-200' },
  score:         { label: 'Scores',         icon: Target,        color: 'text-rose-600',    bg: 'bg-rose-50',     border: 'border-rose-200' },
  fee_alert:     { label: 'Frais',          icon: DollarSign,    color: 'text-green-600',   bg: 'bg-green-50',    border: 'border-green-200' },
  message:       { label: 'Messages',       icon: MessageSquare, color: 'text-cyan-600',    bg: 'bg-cyan-50',     border: 'border-cyan-200' },
  registration:  { label: 'Inscriptions',   icon: ClipboardList, color: 'text-violet-600',  bg: 'bg-violet-50',   border: 'border-violet-200' },
  insurance:     { label: 'Assurance',      icon: ShieldCheck,   color: 'text-sky-600',     bg: 'bg-sky-50',      border: 'border-sky-200' },
  license:       { label: 'Licence',        icon: BadgeCheck,    color: 'text-amber-600',   bg: 'bg-amber-50',    border: 'border-amber-200' },
  system:        { label: 'Système',        icon: Settings2,     color: 'text-slate-600',   bg: 'bg-slate-50',    border: 'border-slate-200' },
};

const priorityConfig: Record<NotifPriority, { label: string; dot: string; badge: string }> = {
  high:   { label: 'Urgent', dot: 'bg-red-500',    badge: 'bg-red-100 text-red-700 border-red-200' },
  medium: { label: 'Normal', dot: 'bg-orange-400', badge: 'bg-orange-100 text-orange-700 border-orange-200' },
  low:    { label: 'Info',   dot: 'bg-green-500',  badge: 'bg-green-100 text-green-700 border-green-200' },
};

const ALL_TYPES: NotifType[] = [
  'match_result', 'event_update', 'certification', 'role_action',
  'designation', 'formation', 'competition', 'grade', 'payment',
  'score', 'fee_alert', 'message', 'registration', 'insurance', 'license', 'system',
];

const roleRelevantTypes: Record<FederationRole, NotifType[]> = {
  federation: ALL_TYPES,
  ligue:      ['match_result', 'event_update', 'competition', 'designation', 'formation', 'payment', 'registration', 'system'],
  club:       ['match_result', 'event_update', 'competition', 'formation', 'payment', 'fee_alert', 'registration', 'insurance', 'license', 'system'],
  coach:      ['match_result', 'event_update', 'competition', 'designation', 'formation', 'score', 'registration', 'system'],
  arbitre:    ['match_result', 'competition', 'designation', 'score', 'system'],
  maitre:     ['grade', 'certification', 'formation', 'event_update', 'system'],
  athlete:    ['match_result', 'event_update', 'competition', 'grade', 'certification', 'payment', 'score', 'registration', 'insurance', 'license', 'system'],
  organisateur: ['event_update', 'competition', 'message'],
};

const priorityOrder: Record<NotifPriority, number> = { high: 0, medium: 1, low: 2 };

// ─── Helpers ──────────────────────────────────────────────────────────────────
function mapRow(row: Record<string, unknown>): Notification {
  const isDismissed = row.is_dismissed as boolean ?? false;
  const isArchived  = (row.is_archived as boolean ?? isDismissed);
  return {
    id:          row.id as string,
    userId:      row.user_id as string,
    type:        (row.type as NotifType) in typeConfig ? row.type as NotifType : 'system',
    priority:    row.priority as NotifPriority,
    title:       row.title as string,
    message:     row.message as string,
    meta:        row.meta as string | null,
    actionUrl:   row.action_url as string | null,
    actionLabel: row.action_label as string | null,
    isRead:      row.is_read as boolean,
    isDismissed,
    isArchived,
    roleTarget:  row.role_target as string | null,
    sourceType:  row.source_type as string | null,
    sourceId:    row.source_id as string | null,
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
  if (days < 7)   return `il y a ${days} jours`;
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatFullDate(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, icon: IconComp, color, bg }: {
  label: string; value: number; icon: React.ElementType; color: string; bg: string;
}) {
  const IconComponent = IconComp as React.ElementType;
  return (
    <div className={`rounded-xl border ${bg} p-4 flex items-center gap-3`}>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${bg} border ${color.replace('text-', 'border-').replace('600', '200').replace('500', '200')}`}>
        <IconComponent size={16} className={color} />
      </div>
      <div>
        <p className="text-2xl font-800 text-navy-800">{value}</p>
        <p className="text-xs text-navy-500 font-500">{label}</p>
      </div>
    </div>
  );
}

// ─── Notification Row ─────────────────────────────────────────────────────────
function NotifRow({
  notif, selected, checked, onSelect, onCheck, onMarkRead, onArchive,
}: {
  notif: Notification;
  selected: boolean;
  checked: boolean;
  onSelect: () => void;
  onCheck: (checked: boolean) => void;
  onMarkRead: () => void;
  onArchive: () => void;
}) {
  const cfg = typeConfig[notif.type] ?? typeConfig.system;
  const TypeIcon = cfg.icon;
  const pri = priorityConfig[notif.priority] ?? priorityConfig.low;

  return (
    <div
      onClick={onSelect}
      className={`group relative flex items-start gap-3 px-4 py-3.5 cursor-pointer border-b border-navy-100 last:border-0 transition-colors
        ${selected ? 'bg-primary-50/60' : notif.isRead ? 'bg-white hover:bg-navy-50/60' : 'bg-primary-50/20 hover:bg-primary-50/40'}
      `}
    >
      {/* Unread dot */}
      <div className="mt-1.5 shrink-0 w-2">
        {!notif.isRead && <span className="block w-2 h-2 rounded-full bg-primary-500" />}
      </div>

      {/* Checkbox */}
      <div className="mt-0.5 shrink-0" onClick={(e) => { e.stopPropagation(); onCheck(!checked); }}>
        <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors
          ${checked ? 'bg-primary-500 border-primary-500' : 'border-navy-300 hover:border-primary-400'}`}
        >
          {checked && <Check size={10} className="text-white" strokeWidth={3} />}
        </div>
      </div>

      {/* Type icon */}
      <div className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${cfg.bg} border ${cfg.border}`}>
        <TypeIcon size={14} className={cfg.color} />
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
        <div className="flex items-center gap-1.5 mt-1.5">
          <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
            {cfg.label}
          </span>
          <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded border ${pri.badge}`}>
            {pri.label}
          </span>
        </div>
      </div>

      {/* Hover actions */}
      <div className="shrink-0 hidden group-hover:flex items-center gap-1 ml-1" onClick={(e) => e.stopPropagation()}>
        {!notif.isRead && (
          <button
            onClick={onMarkRead}
            title="Marquer comme lu"
            className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors"
          >
            <MailOpen size={13} />
          </button>
        )}
        <button
          onClick={onArchive}
          title={notif.isArchived ? 'Désarchiver' : 'Archiver'}
          className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors"
        >
          {notif.isArchived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
        </button>
      </div>
    </div>
  );
}

// ─── Detail Panel ─────────────────────────────────────────────────────────────
function DetailPanel({ notif, onClose, onMarkRead, onArchive }: {
  notif: Notification;
  onClose: () => void;
  onMarkRead: () => void;
  onArchive: () => void;
}) {
  const cfg = typeConfig[notif.type] ?? typeConfig.system;
  const TypeIcon = cfg.icon;
  const pri = priorityConfig[notif.priority] ?? priorityConfig.low;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100 shrink-0">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-sm text-navy-500 hover:text-navy-700 transition-colors"
        >
          <ArrowLeft size={15} />
          Retour
        </button>
        <div className="flex items-center gap-1.5">
          {!notif.isRead && (
            <button
              onClick={onMarkRead}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-colors border border-primary-200"
            >
              <MailOpen size={12} />
              Marquer lu
            </button>
          )}
          <button
            onClick={onArchive}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 hover:bg-navy-100 transition-colors border border-navy-200"
          >
            {notif.isArchived ? <ArchiveRestore size={12} /> : <Archive size={12} />}
            {notif.isArchived ? 'Désarchiver' : 'Archiver'}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5">
        {/* Type + Priority badges */}
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg ${cfg.bg} border ${cfg.border}`}>
            <TypeIcon size={13} className={cfg.color} />
            <span className={`text-xs font-600 ${cfg.color}`}>{cfg.label}</span>
          </div>
          <span className={`text-xs font-600 px-2.5 py-1 rounded-lg border ${pri.badge}`}>
            {pri.label}
          </span>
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

        {/* Title */}
        <h2 className="text-lg font-700 text-navy-800 leading-snug mb-2">{notif.title}</h2>

        {/* Timestamp */}
        <p className="text-xs text-navy-400 mb-5 flex items-center gap-1.5">
          <Clock size={12} />
          {formatFullDate(notif.createdAt)}
        </p>

        {/* Message */}
        <div className="bg-navy-50 rounded-xl p-4 mb-5">
          <p className="text-sm text-navy-700 leading-relaxed">{notif.message}</p>
        </div>

        {/* Meta */}
        {notif.meta && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5">
            <p className="text-xs font-600 text-amber-700 mb-1 flex items-center gap-1.5">
              <Info size={12} />
              Informations complémentaires
            </p>
            <p className="text-sm text-amber-800">{notif.meta}</p>
          </div>
        )}

        {/* Role target */}
        {notif.roleTarget && (
          <div className="flex items-center gap-2 mb-4">
            <Tag size={13} className="text-navy-400" />
            <span className="text-xs text-navy-500">Destinataire : </span>
            <span className="text-xs font-600 text-navy-700 capitalize">{notif.roleTarget}</span>
          </div>
        )}

        {/* Action button */}
        {notif.actionUrl && notif.actionLabel && (
          <Link
            href={notif.actionUrl}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity"
          >
            {notif.actionLabel}
            <ExternalLink size={13} />
          </Link>
        )}
      </div>
    </div>
  );
}

// ─── Main Page Component ──────────────────────────────────────────────────────
export default function NotificationInboxPage() {
  const supabase = createClient();
  const { user, loading: authLoading } = useAuth();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('inbox');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<NotifType | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<NotifPriority | 'all'>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [search, setSearch] = useState('');
  const [selectedNotif, setSelectedNotif] = useState<Notification | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [roleFilterOn, setRoleFilterOn] = useState(false);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('none');

  const role = (user as { user_metadata?: { role?: FederationRole } } | null)
    ?.user_metadata?.role ?? null;

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(200);

    if (!error && data) {
      setNotifications(data.map(mapRow));
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      fetchNotifications();
    } else if (!authLoading && !user) {
      setLoading(false);
    }
  }, [authLoading, user, fetchNotifications]);

  // ── Real-time subscription ─────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`notification-inbox:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          setRealtimePulse(true);
          setTimeout(() => setRealtimePulse(false), 1500);

          if (payload.eventType === 'INSERT') {
            setNotifications((prev) => [mapRow(payload.new as Record<string, unknown>), ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapRow(payload.new as Record<string, unknown>);
            setNotifications((prev) => prev.map((n) => n.id === updated.id ? updated : n));
            setSelectedNotif((prev) => prev?.id === updated.id ? updated : prev);
          } else if (payload.eventType === 'DELETE') {
            setNotifications((prev) => prev.filter((n) => n.id !== (payload.old as { id: string }).id));
            setSelectedNotif((prev) => prev?.id === (payload.old as { id: string }).id ? null : prev);
          }
        }
      )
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
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, isArchived: true, isDismissed: true } : n));
    setSelectedNotif((prev) => prev?.id === id ? { ...prev, isArchived: true, isDismissed: true } : prev);
    await supabase.from('notifications').update({ is_dismissed: true, is_archived: true }).eq('id', id);
  }, []);

  const unarchiveNotif = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, isArchived: false, isDismissed: false } : n));
    setSelectedNotif((prev) => prev?.id === id ? { ...prev, isArchived: false, isDismissed: false } : prev);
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
    setNotifications((prev) => prev.map((n) => ids.includes(n.id) ? { ...n, isArchived: true, isDismissed: true } : n));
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

  // ── Quick filter ───────────────────────────────────────────────────────────
  const applyQuickFilter = useCallback((qf: QuickFilter) => {
    setQuickFilter(qf);
    if (qf === 'recent') {
      setStatusFilter('all'); setPriorityFilter('all'); setTypeFilter('all'); setSortOrder('newest');
    } else if (qf === 'alerts') {
      setStatusFilter('unread'); setPriorityFilter('high'); setTypeFilter('all'); setSortOrder('priority');
    } else if (qf === 'confirmations') {
      setStatusFilter('all'); setPriorityFilter('all'); setTypeFilter('all'); setSortOrder('newest');
    }
  }, []);

  // ── Filter + Sort ──────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const relevantTypes = role ? (roleRelevantTypes[role] ?? ALL_TYPES) : ALL_TYPES;
    const now = Date.now();
    const RECENT_MS = 24 * 60 * 60 * 1000;
    const CONFIRMATION_TYPES: NotifType[] = ['certification', 'grade', 'competition', 'payment', 'formation', 'registration', 'license'];

    let list = notifications.filter((n) => {
      const inArchive = n.isArchived || n.isDismissed;
      if (viewMode === 'archived' && !inArchive) return false;
      if (viewMode === 'inbox' && inArchive) return false;
      if (statusFilter === 'unread' && n.isRead) return false;
      if (statusFilter === 'read' && !n.isRead) return false;
      if (typeFilter !== 'all' && n.type !== typeFilter) return false;
      if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;
      if (roleFilterOn && !relevantTypes.includes(n.type)) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!n.title.toLowerCase().includes(q) && !n.message.toLowerCase().includes(q)) return false;
      }
      if (quickFilter === 'recent' && now - new Date(n.createdAt).getTime() > RECENT_MS) return false;
      if (quickFilter === 'alerts' && (n.priority !== 'high' || n.isRead)) return false;
      if (quickFilter === 'confirmations' && !CONFIRMATION_TYPES.includes(n.type)) return false;
      return true;
    });

    if (sortOrder === 'oldest') list = [...list].reverse();
    else if (sortOrder === 'priority') list = [...list].sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
    return list;
  }, [notifications, viewMode, statusFilter, typeFilter, priorityFilter, search, sortOrder, roleFilterOn, role, quickFilter]);

  // ── Stats ──────────────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const inbox = notifications.filter((n) => !n.isArchived && !n.isDismissed);
    return {
      total:    inbox.length,
      unread:   inbox.filter((n) => !n.isRead).length,
      urgent:   inbox.filter((n) => n.priority === 'high').length,
      archived: notifications.filter((n) => n.isArchived || n.isDismissed).length,
    };
  }, [notifications]);

  const availableTypes = useMemo(() => {
    const types = new Set(notifications.map((n) => n.type));
    return ALL_TYPES.filter((t) => types.has(t));
  }, [notifications]);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      return prev.size === filtered.length && filtered.length > 0
        ? new Set()
        : new Set(filtered.map((n) => n.id));
    });
  }, [filtered]);

  // ── Not logged in ──────────────────────────────────────────────────────────
  if (!authLoading && !user) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Bell size={48} className="text-navy-300" />
          <p className="text-navy-600 font-600">Connectez-vous pour accéder à votre boîte de notifications</p>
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
        {/* Page Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 flex items-center gap-2.5">
              <Inbox size={24} className="text-primary-600" />
              Boîte de Notifications
              {realtimePulse && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-600 border border-green-200 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                  Live
                </span>
              )}
            </h1>
            <p className="text-sm text-navy-500 mt-0.5">
              Inscriptions, assurances, licences, messages et alertes système
            </p>
          </div>
          <button
            onClick={fetchNotifications}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-colors"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          <StatCard label="Total boîte"  value={stats.total}    icon={Inbox}        color="text-navy-600"    bg="bg-white border-navy-200" />
          <StatCard label="Non lus"      value={stats.unread}   icon={Mail}         color="text-primary-600" bg="bg-primary-50 border-primary-200" />
          <StatCard label="Urgents"      value={stats.urgent}   icon={AlertCircle}  color="text-red-600"     bg="bg-red-50 border-red-200" />
          <StatCard label="Archivés"     value={stats.archived} icon={Archive}      color="text-navy-500"    bg="bg-navy-100 border-navy-200" />
        </div>

        {/* Main Layout */}
        <div className="flex gap-4 h-[calc(100vh-320px)] min-h-[500px]">
          {/* Left: List Panel */}
          <div className={`flex flex-col bg-white rounded-2xl border border-navy-200 overflow-hidden transition-all duration-200
            ${selectedNotif ? 'hidden lg:flex lg:w-[420px] shrink-0' : 'flex-1'}`}
          >
            {/* Toolbar */}
            <div className="px-4 py-3 border-b border-navy-100 space-y-2.5 shrink-0">
              {/* View mode tabs */}
              <div className="flex items-center gap-1 bg-navy-50 rounded-xl p-1">
                <button
                  onClick={() => { setViewMode('inbox'); setSelectedNotif(null); }}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-sm font-600 transition-colors
                    ${viewMode === 'inbox' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}
                >
                  <Inbox size={14} />
                  Boîte de réception
                  {stats.unread > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-primary-500 text-white text-[10px] font-700">
                      {stats.unread}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => { setViewMode('archived'); setSelectedNotif(null); }}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-sm font-600 transition-colors
                    ${viewMode === 'archived' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}
                >
                  <Archive size={14} />
                  Archivés
                  {stats.archived > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-navy-400 text-white text-[10px] font-700">
                      {stats.archived}
                    </span>
                  )}
                </button>
              </div>

              {/* Search */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher dans les notifications..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 text-sm bg-navy-50 border border-navy-200 rounded-xl text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                />
                {search && (
                  <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600">
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Filter row */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1 bg-navy-50 rounded-lg p-0.5">
                  {(['all', 'unread', 'read'] as StatusFilter[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setStatusFilter(s)}
                      className={`px-2.5 py-1 rounded-md text-xs font-600 transition-colors
                        ${statusFilter === s ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}
                    >
                      {s === 'all' ? 'Tous' : s === 'unread' ? 'Non lus' : 'Lus'}
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 border transition-colors
                    ${showFilters ? 'bg-primary-50 text-primary-700 border-primary-200' : 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'}`}
                >
                  <SlidersHorizontal size={12} />
                  Filtres
                </button>

                {role && (
                  <button
                    onClick={() => setRoleFilterOn(!roleFilterOn)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-600 border transition-colors
                      ${roleFilterOn ? 'bg-purple-50 text-purple-700 border-purple-200' : 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'}`}
                  >
                    <Users size={12} />
                    Mon rôle
                  </button>
                )}

                <div className="ml-auto flex items-center gap-1 bg-navy-50 rounded-lg p-0.5">
                  {(Object.entries(sortPresetConfig) as [SortPreset, typeof sortPresetConfig[SortPreset]][]).map(([key, cfg]) => {
                    const PresetIcon = cfg.icon;
                    return (
                      <button
                        key={key}
                        onClick={() => setSortOrder(key)}
                        title={cfg.label}
                        className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-600 transition-colors
                          ${sortOrder === key ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}
                      >
                        <PresetIcon size={11} />
                        {cfg.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick-filter chips */}
              <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-navy-100">
                <span className="text-[10px] font-600 text-navy-400 uppercase tracking-wide shrink-0">Triage :</span>
                {(Object.entries(quickFilterConfig) as [QuickFilter, typeof quickFilterConfig[QuickFilter]][]).map(([key, cfg]) => {
                  const ChipIcon = cfg.icon;
                  return (
                    <button
                      key={key}
                      onClick={() => applyQuickFilter(key === quickFilter ? 'none' : key)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border transition-all
                        ${quickFilter === key ? cfg.activeClass : cfg.inactiveClass}`}
                    >
                      <ChipIcon size={11} />
                      {cfg.label}
                      {key === 'alerts' && stats.urgent > 0 && quickFilter !== 'alerts' && (
                        <span className="ml-0.5 px-1 rounded-full bg-red-500 text-white text-[9px] font-700 leading-4">
                          {stats.urgent}
                        </span>
                      )}
                    </button>
                  );
                })}
                {quickFilter !== 'none' && (
                  <button onClick={() => applyQuickFilter('none')} className="flex items-center gap-1 text-xs text-navy-400 hover:text-navy-600 font-500 ml-auto">
                    <X size={11} />
                    Effacer
                  </button>
                )}
              </div>

              {/* Advanced filters */}
              {showFilters && (
                <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-navy-100">
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as NotifType | 'all')}
                    className="text-xs bg-white border border-navy-200 rounded-lg px-2 py-1.5 text-navy-600 focus:outline-none focus:ring-1 focus:ring-primary-300"
                  >
                    <option value="all">Tous les types</option>
                    {availableTypes.map((t) => (
                      <option key={t} value={t}>{typeConfig[t].label}</option>
                    ))}
                  </select>

                  <select
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value as NotifPriority | 'all')}
                    className="text-xs bg-white border border-navy-200 rounded-lg px-2 py-1.5 text-navy-600 focus:outline-none focus:ring-1 focus:ring-primary-300"
                  >
                    <option value="all">Toutes priorités</option>
                    <option value="high">Urgent</option>
                    <option value="medium">Normal</option>
                    <option value="low">Info</option>
                  </select>

                  {(typeFilter !== 'all' || priorityFilter !== 'all') && (
                    <button
                      onClick={() => { setTypeFilter('all'); setPriorityFilter('all'); }}
                      className="text-xs text-red-500 hover:text-red-700 font-500 flex items-center gap-1"
                    >
                      <X size={11} />
                      Réinitialiser
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Bulk actions bar */}
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-primary-50 border-b border-primary-200 shrink-0">
                <span className="text-xs font-600 text-primary-700">{selectedIds.size} sélectionné(s)</span>
                <button
                  onClick={bulkMarkRead}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-navy-700 text-xs font-600 border border-navy-200 hover:bg-navy-50 transition-colors"
                >
                  <MailOpen size={11} />
                  Marquer lus
                </button>
                <button
                  onClick={bulkArchive}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-navy-700 text-xs font-600 border border-navy-200 hover:bg-navy-50 transition-colors"
                >
                  <Archive size={11} />
                  Archiver
                </button>
                <button onClick={() => setSelectedIds(new Set())} className="ml-auto text-xs text-navy-400 hover:text-navy-600">
                  <X size={13} />
                </button>
              </div>
            )}

            {/* Select all + mark all read */}
            {filtered.length > 0 && (
              <div className="flex items-center justify-between px-4 py-2 border-b border-navy-100 bg-navy-50/40 shrink-0">
                <button
                  onClick={toggleSelectAll}
                  className="flex items-center gap-1.5 text-xs text-navy-500 hover:text-navy-700 font-500"
                >
                  <div className={`w-3.5 h-3.5 rounded border-2 flex items-center justify-center transition-colors
                    ${selectedIds.size === filtered.length && filtered.length > 0 ? 'bg-primary-500 border-primary-500' : 'border-navy-300'}`}
                  >
                    {selectedIds.size === filtered.length && filtered.length > 0 && (
                      <Check size={9} className="text-white" strokeWidth={3} />
                    )}
                  </div>
                  Tout sélectionner
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-navy-400">{filtered.length} notification{filtered.length !== 1 ? 's' : ''}</span>
                  {filtered.some((n) => !n.isRead) && (
                    <button
                      onClick={markAllRead}
                      className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-800 font-600"
                    >
                      <CheckCheck size={12} />
                      Tout lire
                    </button>
                  )}
                </div>
              </div>
            )}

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
                        {search || typeFilter !== 'all' || priorityFilter !== 'all' || statusFilter !== 'all' || quickFilter !== 'none' ?'Aucun résultat pour ces filtres' :'Votre boîte est vide'}
                      </p>
                      {(search || typeFilter !== 'all' || priorityFilter !== 'all' || quickFilter !== 'none') && (
                        <button
                          onClick={() => { setSearch(''); setTypeFilter('all'); setPriorityFilter('all'); setStatusFilter('all'); setQuickFilter('none'); }}
                          className="text-xs text-primary-600 hover:underline font-600"
                        >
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
                    onSelect={() => {
                      setSelectedNotif(notif);
                      if (!notif.isRead) markRead(notif.id);
                    }}
                    onCheck={(c) => toggleCheck(notif.id, c)}
                    onMarkRead={() => markRead(notif.id)}
                    onArchive={() => toggleArchive(notif.id, notif.isArchived)}
                  />
                ))
              )}
            </div>
          </div>

          {/* Right: Detail Panel */}
          {selectedNotif && (
            <div className="flex-1 bg-white rounded-2xl border border-navy-200 overflow-hidden">
              <DetailPanel
                notif={selectedNotif}
                onClose={() => setSelectedNotif(null)}
                onMarkRead={() => markRead(selectedNotif.id)}
                onArchive={() => toggleArchive(selectedNotif.id, selectedNotif.isArchived)}
              />
            </div>
          )}

          {/* Empty detail state (desktop) */}
          {!selectedNotif && (
            <div className="hidden lg:flex flex-1 bg-white rounded-2xl border border-navy-200 items-center justify-center">
              <div className="text-center text-navy-400">
                <Inbox size={40} className="mx-auto mb-3 text-navy-300" />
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
