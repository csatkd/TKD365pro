'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { Bell, BellOff, Check, CheckCheck, Archive, ArchiveRestore, Search, X, Trophy, Swords, CalendarDays, UserCog, Shield, BookOpen, Star, DollarSign, MessageSquare, Award, RefreshCw, Inbox, ChevronRight, Clock, AlertCircle, Info, Zap, Users,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────
type NotifType =
  | 'match_result' | 'event_update' | 'certification' | 'role_action'
  | 'designation' | 'formation' | 'competition' | 'grade' | 'fee_alert' | 'message';

type NotifPriority = 'high' | 'medium' | 'low';
type ViewMode = 'inbox' | 'archived';
type StatusFilter = 'all' | 'unread' | 'read';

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
  roleTarget?: string | null;
  sourceType?: string | null;
  createdAt: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const typeConfig: Record<NotifType, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  match_result:  { label: 'Résultats',      icon: Swords,        color: 'text-red-600',     bg: 'bg-red-50',     border: 'border-red-200' },
  event_update:  { label: 'Événements',     icon: CalendarDays,  color: 'text-blue-600',    bg: 'bg-blue-50',    border: 'border-blue-200' },
  certification: { label: 'Certifications', icon: Award,         color: 'text-yellow-600',  bg: 'bg-yellow-50',  border: 'border-yellow-200' },
  role_action:   { label: 'Rôles',          icon: UserCog,       color: 'text-purple-600',  bg: 'bg-purple-50',  border: 'border-purple-200' },
  designation:   { label: 'Désignations',   icon: Shield,        color: 'text-indigo-600',  bg: 'bg-indigo-50',  border: 'border-indigo-200' },
  formation:     { label: 'Formations',     icon: BookOpen,      color: 'text-teal-600',    bg: 'bg-teal-50',    border: 'border-teal-200' },
  competition:   { label: 'Compétitions',   icon: Trophy,        color: 'text-primary-600', bg: 'bg-primary-50', border: 'border-primary-200' },
  grade:         { label: 'Grades',         icon: Star,          color: 'text-orange-600',  bg: 'bg-orange-50',  border: 'border-orange-200' },
  fee_alert:     { label: 'Frais',          icon: DollarSign,    color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  message:       { label: 'Messages',       icon: MessageSquare, color: 'text-cyan-600',    bg: 'bg-cyan-50',    border: 'border-cyan-200' },
};

const priorityConfig: Record<NotifPriority, { label: string; color: string; icon: React.ElementType }> = {
  high:   { label: 'Urgent', color: 'text-red-600 bg-red-50 border-red-200',       icon: AlertCircle },
  medium: { label: 'Normal', color: 'text-orange-600 bg-orange-50 border-orange-200', icon: Info },
  low:    { label: 'Info',   color: 'text-green-600 bg-green-50 border-green-200',  icon: Info },
};

// Role-based notification type relevance
const roleRelevantTypes: Record<FederationRole, NotifType[]> = {
  federation: ['match_result', 'event_update', 'certification', 'role_action', 'designation', 'formation', 'competition', 'grade', 'fee_alert', 'message'],
  ligue:      ['match_result', 'event_update', 'competition', 'fee_alert', 'designation', 'formation', 'message'],
  club:       ['match_result', 'event_update', 'competition', 'fee_alert', 'formation', 'message'],
  coach:      ['match_result', 'event_update', 'competition', 'designation', 'formation', 'message'],
  arbitre:    ['match_result', 'competition', 'designation', 'message'],
  maitre:     ['grade', 'certification', 'formation', 'event_update', 'message'],
  athlete:    ['match_result', 'event_update', 'competition', 'grade', 'certification', 'message'],
  organisateur: ['event_update', 'competition', 'message'],
};

const ALL_TYPES: NotifType[] = [
  'match_result', 'event_update', 'competition', 'role_action',
  'designation', 'formation', 'grade', 'certification', 'fee_alert', 'message',
];

function mapRow(row: any): Notification {
  return {
    id:          row.id,
    userId:      row.user_id,
    type:        row.type as NotifType,
    priority:    row.priority as NotifPriority,
    title:       row.title,
    message:     row.message,
    meta:        row.meta,
    actionUrl:   row.action_url,
    actionLabel: row.action_label,
    isRead:      row.is_read,
    isDismissed: row.is_dismissed,
    roleTarget:  row.role_target,
    sourceType:  row.source_type,
    createdAt:   row.created_at,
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
  return `il y a ${days} jours`;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function NotificationFeedPage() {
  const supabase = createClient();
  const { user, role, loading: authLoading } = useAuth();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('inbox');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<NotifType | 'all'>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'role_relevant'>('all');
  const [search, setSearch] = useState('');
  const [selectedNotif, setSelectedNotif] = useState<Notification | null>(null);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (!error && data) setNotifications(data.map(mapRow));
    setLoading(false);
  }, [user, supabase]);

  useEffect(() => {
    if (!authLoading && user) fetchNotifications();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, fetchNotifications]);

  // ── Real-time subscription ─────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`notification_feed:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        (payload) => {
          setRealtimePulse(true);
          setTimeout(() => setRealtimePulse(false), 2000);
          if (payload.eventType === 'INSERT') {
            setNotifications((prev) => [mapRow(payload.new), ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapRow(payload.new);
            setNotifications((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
            setSelectedNotif((prev) => (prev?.id === updated.id ? updated : prev));
          } else if (payload.eventType === 'DELETE') {
            setNotifications((prev) => prev.filter((n) => n.id !== payload.old.id));
            setSelectedNotif((prev) => (prev?.id === payload.old.id ? null : prev));
          }
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, supabase]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const markRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  };

  const markAllRead = async () => {
    if (!user) return;
    const unreadIds = notifications.filter((n) => !n.isRead && !n.isDismissed).map((n) => n.id);
    if (!unreadIds.length) return;
    setNotifications((prev) => prev.map((n) => (unreadIds.includes(n.id) ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
  };

  const archiveNotif = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isDismissed: true } : n)));
    if (selectedNotif?.id === id) setSelectedNotif(null);
    await supabase.from('notifications').update({ is_dismissed: true }).eq('id', id);
  };

  const unarchiveNotif = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isDismissed: false } : n)));
    await supabase.from('notifications').update({ is_dismissed: false }).eq('id', id);
  };

  const archiveSelected = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setNotifications((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, isDismissed: true } : n)));
    setSelectedIds(new Set());
    await supabase.from('notifications').update({ is_dismissed: true }).in('id', ids);
  };

  const markSelectedRead = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setNotifications((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, isRead: true } : n)));
    setSelectedIds(new Set());
    await supabase.from('notifications').update({ is_read: true }).in('id', ids);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // ── Filtering ──────────────────────────────────────────────────────────────
  const relevantTypes = role ? roleRelevantTypes[role] : ALL_TYPES;

  const filtered = notifications.filter((n) => {
    const inArchive = n.isDismissed;
    if (viewMode === 'archived' && !inArchive) return false;
    if (viewMode === 'inbox' && inArchive) return false;
    if (statusFilter === 'unread' && n.isRead) return false;
    if (statusFilter === 'read' && !n.isRead) return false;
    if (typeFilter !== 'all' && n.type !== typeFilter) return false;
    if (roleFilter === 'role_relevant' && !relevantTypes.includes(n.type)) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!n.title.toLowerCase().includes(q) && !n.message.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.isRead && !n.isDismissed).length;
  const archivedCount = notifications.filter((n) => n.isDismissed).length;

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(filtered.map((n) => n.id)));
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Bell className="text-primary-600" size={28} />
              Fil de Notifications
              {realtimePulse && (
                <span className="flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-3 w-3 rounded-full bg-primary-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-primary-500" />
                </span>
              )}
            </h1>
            <p className="text-gray-500 mt-1 text-sm">
              Alertes en temps réel — inscriptions, résultats, changements de rôle
            </p>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="flex items-center gap-2 px-3 py-2 text-sm text-gray-600 hover:text-gray-900 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <CheckCheck size={16} />
                Tout lire
              </button>
            )}
            <button
              onClick={fetchNotifications}
              className="p-2 text-gray-500 hover:text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
              title="Actualiser"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total', value: notifications.filter((n) => !n.isDismissed).length, icon: Bell, color: 'text-navy-600 bg-navy-50 border-navy-100' },
            { label: 'Non lues', value: unreadCount, icon: AlertCircle, color: 'text-red-600 bg-red-50 border-red-100' },
            { label: 'Archivées', value: archivedCount, icon: Archive, color: 'text-gray-600 bg-gray-50 border-gray-200' },
            { label: 'Pertinentes', value: notifications.filter((n) => !n.isDismissed && relevantTypes.includes(n.type)).length, icon: Zap, color: 'text-primary-600 bg-primary-50 border-primary-100' },
          ].map((stat) => (
            <div key={stat.label} className={`flex items-center gap-3 p-4 rounded-xl border ${stat.color}`}>
              <stat.icon size={20} />
              <div>
                <p className="text-xl font-bold">{stat.value}</p>
                <p className="text-xs opacity-70">{stat.label}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar filters */}
          <div className="lg:w-64 shrink-0 space-y-4">
            {/* View mode */}
            <div className="bg-white rounded-xl border border-gray-200 p-3 space-y-1">
              {([
                { mode: 'inbox' as ViewMode, label: 'Boîte de réception', icon: Inbox, count: notifications.filter((n) => !n.isDismissed).length },
                { mode: 'archived' as ViewMode, label: 'Archivées', icon: Archive, count: archivedCount },
              ]).map(({ mode, label, icon: Icon, count }) => (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                    viewMode === mode ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <span className="flex items-center gap-2"><Icon size={15} />{label}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${viewMode === mode ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-500'}`}>{count}</span>
                </button>
              ))}
            </div>

            {/* Status filter */}
            <div className="bg-white rounded-xl border border-gray-200 p-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-1">Statut</p>
              <div className="space-y-1">
                {([
                  { value: 'all' as StatusFilter, label: 'Tous' },
                  { value: 'unread' as StatusFilter, label: 'Non lus' },
                  { value: 'read' as StatusFilter, label: 'Lus' },
                ]).map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => setStatusFilter(value)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                      statusFilter === value ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Role-based filter */}
            {role && (
              <div className="bg-white rounded-xl border border-gray-200 p-3">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-1">Filtrage par rôle</p>
                <div className="space-y-1">
                  {([
                    { value: 'all' as const, label: 'Toutes les notifications' },
                    { value: 'role_relevant' as const, label: `Pertinentes (${role})` },
                  ]).map(({ value, label }) => (
                    <button
                      key={value}
                      onClick={() => setRoleFilter(value)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                        roleFilter === value ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Type filter */}
            <div className="bg-white rounded-xl border border-gray-200 p-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 px-1">Catégorie</p>
              <div className="space-y-1">
                <button
                  onClick={() => setTypeFilter('all')}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                    typeFilter === 'all' ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <Bell size={14} /> Toutes
                </button>
                {ALL_TYPES.map((type) => {
                  const cfg = typeConfig[type];
                  const Icon = cfg.icon;
                  const isRelevant = relevantTypes.includes(type);
                  return (
                    <button
                      key={type}
                      onClick={() => setTypeFilter(type)}
                      className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                        typeFilter === type ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <Icon size={14} className={cfg.color} />
                      <span>{cfg.label}</span>
                      {isRelevant && role && (
                        <span className="ml-auto w-1.5 h-1.5 rounded-full bg-primary-400" title="Pertinent pour votre rôle" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Main feed */}
          <div className="flex-1 min-w-0">
            {/* Search & bulk actions */}
            <div className="bg-white rounded-xl border border-gray-200 p-3 mb-4 flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Rechercher dans les notifications..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
                {search && (
                  <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    <X size={14} />
                  </button>
                )}
              </div>
              {selectedIds.size > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{selectedIds.size} sélectionnée(s)</span>
                  <button
                    onClick={markSelectedRead}
                    className="flex items-center gap-1 px-2 py-1.5 text-xs text-gray-600 hover:text-gray-900 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                  >
                    <Check size={12} /> Marquer lues
                  </button>
                  <button
                    onClick={archiveSelected}
                    className="flex items-center gap-1 px-2 py-1.5 text-xs text-gray-600 hover:text-gray-900 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                  >
                    <Archive size={12} /> Archiver
                  </button>
                </div>
              )}
              <span className="text-xs text-gray-400">{filtered.length} notification(s)</span>
            </div>

            {/* Notification list */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={24} className="animate-spin text-primary-500" />
              </div>
            ) : !user ? (
              <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                <BellOff size={40} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500 font-medium">Connectez-vous pour voir vos notifications</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                <Bell size={40} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500 font-medium">
                  {viewMode === 'archived' ? 'Aucune notification archivée' : 'Aucune notification'}
                </p>
                <p className="text-gray-400 text-sm mt-1">
                  {search || typeFilter !== 'all' ? 'Essayez de modifier vos filtres' : 'Vous êtes à jour !'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {/* Select all */}
                {filtered.length > 1 && (
                  <div className="flex items-center gap-2 px-2 py-1">
                    <input
                      type="checkbox"
                      checked={selectedIds.size === filtered.length}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 text-primary-600 rounded"
                    />
                    <span className="text-xs text-gray-500">Tout sélectionner</span>
                  </div>
                )}

                {filtered.map((notif) => {
                  const cfg = typeConfig[notif.type];
                  const Icon = cfg.icon;
                  const priCfg = priorityConfig[notif.priority];
                  const PriIcon = priCfg.icon;
                  const isSelected = selectedIds.has(notif.id);

                  return (
                    <div
                      key={notif.id}
                      onClick={() => {
                        setSelectedNotif(selectedNotif?.id === notif.id ? null : notif);
                        if (!notif.isRead) markRead(notif.id);
                      }}
                      className={`bg-white rounded-xl border transition-all cursor-pointer ${
                        !notif.isRead ? 'border-primary-200 shadow-sm' : 'border-gray-200'
                      } ${selectedNotif?.id === notif.id ? 'ring-2 ring-primary-300' : 'hover:shadow-sm'}`}
                    >
                      <div className="p-4 flex items-start gap-3">
                        {/* Checkbox */}
                        <div onClick={(e) => { e.stopPropagation(); toggleSelect(notif.id); }} className="mt-0.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="w-4 h-4 text-primary-600 rounded"
                          />
                        </div>

                        {/* Icon */}
                        <div className={`p-2 rounded-lg ${cfg.bg} ${cfg.border} border shrink-0`}>
                          <Icon size={16} className={cfg.color} />
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                {!notif.isRead && (
                                  <span className="w-2 h-2 rounded-full bg-primary-500 shrink-0" />
                                )}
                                <p className={`text-sm font-semibold text-gray-900 truncate ${!notif.isRead ? '' : 'font-medium'}`}>
                                  {notif.title}
                                </p>
                                <span className={`text-xs px-1.5 py-0.5 rounded-full border font-medium ${priCfg.color}`}>
                                  {priCfg.label}
                                </span>
                              </div>
                              <p className="text-sm text-gray-500 mt-0.5 line-clamp-2">{notif.message}</p>
                              <div className="flex items-center gap-3 mt-1.5">
                                <span className={`text-xs px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.color} font-medium`}>
                                  {cfg.label}
                                </span>
                                <span className="text-xs text-gray-400 flex items-center gap-1">
                                  <Clock size={11} />{timeAgo(notif.createdAt)}
                                </span>
                                {notif.roleTarget && (
                                  <span className="text-xs text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded-full border border-purple-100 flex items-center gap-1">
                                    <Users size={10} />{notif.roleTarget}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                              {!notif.isRead && (
                                <button
                                  onClick={() => markRead(notif.id)}
                                  className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                                  title="Marquer comme lu"
                                >
                                  <Check size={14} />
                                </button>
                              )}
                              {viewMode === 'inbox' ? (
                                <button
                                  onClick={() => archiveNotif(notif.id)}
                                  className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                                  title="Archiver"
                                >
                                  <Archive size={14} />
                                </button>
                              ) : (
                                <button
                                  onClick={() => unarchiveNotif(notif.id)}
                                  className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                                  title="Désarchiver"
                                >
                                  <ArchiveRestore size={14} />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Expanded detail */}
                          {selectedNotif?.id === notif.id && (
                            <div className="mt-3 pt-3 border-t border-gray-100">
                              <p className="text-sm text-gray-700">{notif.message}</p>
                              {notif.meta && (
                                <p className="text-xs text-gray-400 mt-2 font-mono bg-gray-50 px-2 py-1 rounded">{notif.meta}</p>
                              )}
                              {notif.actionUrl && notif.actionLabel && (
                                <a
                                  href={notif.actionUrl}
                                  className="inline-flex items-center gap-1 mt-3 text-sm text-primary-600 hover:text-primary-700 font-medium"
                                >
                                  {notif.actionLabel} <ChevronRight size={14} />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
