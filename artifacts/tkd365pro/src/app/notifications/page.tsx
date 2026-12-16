'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Bell, CheckCircle, Award, BookOpen, Trophy, Search, ChevronRight, Clock, Check, Info, Shield, Swords, CalendarDays, UserCog, Star, RefreshCw, Archive, ArchiveRestore, DollarSign, MessageSquare, Inbox, Filter,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

// ─── Types ────────────────────────────────────────────────────────────────────
type NotifType =
  | 'match_result' | 'event_update' | 'certification' | 'role_action'
  | 'designation' | 'formation' | 'competition' | 'grade' | 'fee_alert' | 'message';

type NotifPriority = 'high' | 'medium' | 'low';
type NotifCategory = 'all' | NotifType;
type NotifStatus = 'all' | 'unread' | 'read';
type ViewMode = 'inbox' | 'archived';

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
  createdAt: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const categoryConfig: Record<NotifCategory, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  all:          { label: 'Toutes',        icon: Bell,          color: 'text-navy-600',    bg: 'bg-navy-100' },
  match_result: { label: 'Résultats',     icon: Swords,        color: 'text-red-600',     bg: 'bg-red-100' },
  event_update: { label: 'Événements',    icon: CalendarDays,  color: 'text-blue-600',    bg: 'bg-blue-100' },
  certification:{ label: 'Certifications',icon: Award,         color: 'text-yellow-600',  bg: 'bg-yellow-100' },
  role_action:  { label: 'Rôles',         icon: UserCog,       color: 'text-purple-600',  bg: 'bg-purple-100' },
  designation:  { label: 'Désignations',  icon: Shield,        color: 'text-indigo-600',  bg: 'bg-indigo-100' },
  formation:    { label: 'Formations',    icon: BookOpen,      color: 'text-teal-600',    bg: 'bg-teal-100' },
  competition:  { label: 'Compétitions',  icon: Trophy,        color: 'text-primary-600', bg: 'bg-primary-100' },
  grade:        { label: 'Grades',        icon: Star,          color: 'text-orange-600',  bg: 'bg-orange-100' },
  fee_alert:    { label: 'Frais',         icon: DollarSign,    color: 'text-emerald-600', bg: 'bg-emerald-100' },
  message:      { label: 'Messages',      icon: MessageSquare, color: 'text-cyan-600',    bg: 'bg-cyan-100' },
};

const typeColors: Record<NotifType, string> = {
  match_result:  'bg-red-100 text-red-600',
  event_update:  'bg-blue-100 text-blue-600',
  certification: 'bg-yellow-100 text-yellow-600',
  role_action:   'bg-purple-100 text-purple-600',
  designation:   'bg-indigo-100 text-indigo-600',
  formation:     'bg-teal-100 text-teal-600',
  competition:   'bg-primary-100 text-primary-600',
  grade:         'bg-orange-100 text-orange-600',
  fee_alert:     'bg-emerald-100 text-emerald-600',
  message:       'bg-cyan-100 text-cyan-600',
};

const priorityBadge: Record<NotifPriority, string> = {
  high:   'bg-red-100 text-red-600 border-red-200',
  medium: 'bg-orange-100 text-orange-600 border-orange-200',
  low:    'bg-green-100 text-green-600 border-green-200',
};

const priorityLabel: Record<NotifPriority, string> = {
  high: 'Urgent', medium: 'Normal', low: 'Info',
};

const CATEGORIES: NotifCategory[] = [
  'all', 'match_result', 'event_update', 'fee_alert', 'message',
  'certification', 'role_action', 'designation', 'formation', 'competition', 'grade',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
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
    isArchived:  row.is_archived ?? row.is_dismissed ?? false,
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

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function NotificationsPage() {
  const supabase = createClient();
  const { user, loading: authLoading } = useAuth();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<NotifCategory>('all');
  const [statusFilter, setStatusFilter] = useState<NotifStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedNotif, setSelectedNotif] = useState<Notification | null>(null);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('inbox');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_dismissed', false)
      .order('created_at', { ascending: false });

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
      .channel(`notifications:${user.id}`)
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
            const newNotif = mapRow(payload.new);
            setNotifications((prev) => [newNotif, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapRow(payload.new);
            setNotifications((prev) =>
              prev.map((n) => (n.id === updated.id ? updated : n))
            );
            setSelectedNotif((prev) =>
              prev?.id === updated.id ? updated : prev
            );
          } else if (payload.eventType === 'DELETE') {
            setNotifications((prev) => prev.filter((n) => n.id !== payload.old.id));
            setSelectedNotif((prev) => (prev?.id === payload.old.id ? null : prev));
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user]);

  // ── Filtering ──────────────────────────────────────────────────────────────
  const filtered = notifications.filter((n) => {
    const inArchive = n.isDismissed || n.isArchived;
    const matchView = viewMode === 'archived' ? inArchive : !inArchive;
    const matchCat    = activeCategory === 'all' || n.type === activeCategory;
    const matchStatus = statusFilter === 'all' || (statusFilter === 'unread' ? !n.isRead : n.isRead);
    const matchSearch = search === '' ||
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.message.toLowerCase().includes(search.toLowerCase());
    return matchView && matchCat && matchStatus && matchSearch;
  });

  const inboxNotifs = notifications.filter((n) => !n.isDismissed && !n.isArchived);
  const archivedNotifs = notifications.filter((n) => n.isDismissed || n.isArchived);
  const unreadCount = inboxNotifs.filter((n) => !n.isRead).length;

  const countByCategory = (cat: NotifCategory) =>
    inboxNotifs.filter((n) => (cat === 'all' || n.type === cat) && !n.isRead).length;

  // ── Actions ────────────────────────────────────────────────────────────────
  const markRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  };

  const markAllRead = async () => {
    if (!user) return;
    const unreadIds = filtered.filter((n) => !n.isRead).map((n) => n.id);
    if (!unreadIds.length) return;
    setNotifications((prev) => prev.map((n) => (unreadIds.includes(n.id) ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
  };

  const archiveNotif = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isArchived: true, isDismissed: true } : n)));
    if (selectedNotif?.id === id) setSelectedNotif(null);
    await supabase.from('notifications').update({ is_dismissed: true }).eq('id', id);
  };

  const unarchiveNotif = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isArchived: false, isDismissed: false } : n)));
    await supabase.from('notifications').update({ is_dismissed: false }).eq('id', id);
  };

  const archiveSelected = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setNotifications((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, isArchived: true, isDismissed: true } : n)));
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

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((n) => n.id)));
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Page Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 lg:py-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className={`p-2 rounded-xl bg-primary-500/20 border border-primary-500/30 transition-all duration-300 ${realtimePulse ? 'ring-2 ring-primary-400 ring-offset-1 ring-offset-transparent' : ''}`}>
                  <Bell size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Centre de Notifications</h1>
                {unreadCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-500 text-white text-xs font-700">
                    {unreadCount} non lues
                  </span>
                )}
                {realtimePulse && (
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-500/20 border border-green-400/30 text-green-300 text-xs font-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                    Temps réel
                  </span>
                )}
              </div>
              <p className="text-navy-300 text-sm">
                Résultats matchs, événements, frais, messages et certifications — en temps réel
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={fetchNotifications}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150"
                title="Actualiser"
              >
                <RefreshCw size={14} />
              </button>
              {unreadCount > 0 && viewMode === 'inbox' && (
                <button
                  onClick={markAllRead}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150"
                >
                  <Check size={14} />
                  Tout marquer lu
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 lg:py-8">
        {/* Not logged in */}
        {!authLoading && !user && (
          <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm p-12 text-center">
            <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-4">
              <Bell size={24} className="text-navy-400" />
            </div>
            <p className="text-navy-600 font-600 mb-1">Connexion requise</p>
            <p className="text-navy-400 text-sm">Veuillez vous connecter pour voir vos notifications.</p>
          </div>
        )}

        {!authLoading && user && (
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Left Panel */}
            <div className="lg:w-72 xl:w-80 shrink-0 space-y-4">
              {/* View Mode Toggle */}
              <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm p-2 flex gap-1">
                <button
                  onClick={() => { setViewMode('inbox'); setSelectedIds(new Set()); }}
                  className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-600 transition-all ${viewMode === 'inbox' ? 'bg-primary-600 text-white shadow-sm' : 'text-navy-600 hover:bg-navy-50'}`}
                >
                  <Inbox size={14} />
                  Boîte de réception
                  {unreadCount > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-xs font-700 ${viewMode === 'inbox' ? 'bg-white/20 text-white' : 'bg-primary-500 text-white'}`}>{unreadCount}</span>
                  )}
                </button>
                <button
                  onClick={() => { setViewMode('archived'); setSelectedIds(new Set()); }}
                  className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-600 transition-all ${viewMode === 'archived' ? 'bg-navy-700 text-white shadow-sm' : 'text-navy-600 hover:bg-navy-50'}`}
                >
                  <Archive size={14} />
                  Archives
                  {archivedNotifs.length > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-xs font-700 ${viewMode === 'archived' ? 'bg-white/20 text-white' : 'bg-navy-200 text-navy-600'}`}>{archivedNotifs.length}</span>
                  )}
                </button>
              </div>

              {/* Category Tabs */}
              <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm overflow-hidden">
                <div className="p-4 border-b border-navy-100 flex items-center gap-2">
                  <Filter size={13} className="text-navy-400" />
                  <p className="text-sm font-700 text-navy-800">Catégories</p>
                </div>
                <div className="p-2">
                  {CATEGORIES.map((cat) => {
                    const cfg = categoryConfig[cat];
                    const CatIcon = cfg.icon;
                    const cnt = countByCategory(cat);
                    return (
                      <button
                        key={cat}
                        onClick={() => setActiveCategory(cat)}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-500 transition-all duration-150 ${
                          activeCategory === cat ? 'bg-primary-50 text-primary-700' : 'text-navy-600 hover:bg-navy-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div className={`p-1.5 rounded-lg ${cfg.bg}`}>
                            <CatIcon size={13} className={cfg.color} />
                          </div>
                          <span>{cfg.label}</span>
                        </div>
                        {cnt > 0 && viewMode === 'inbox' && (
                          <span className="px-2 py-0.5 rounded-full bg-primary-500 text-white text-xs font-700">{cnt}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stats */}
              <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm p-4">
                <p className="text-sm font-700 text-navy-800 mb-3">Résumé</p>
                <div className="space-y-2">
                  {(['match_result', 'event_update', 'fee_alert', 'message', 'certification', 'role_action', 'designation', 'formation', 'competition', 'grade'] as NotifCategory[]).map((cat) => {
                    const cfg = categoryConfig[cat];
                    const CatIcon = cfg.icon;
                    const total  = inboxNotifs.filter((n) => n.type === cat).length;
                    const unread = inboxNotifs.filter((n) => n.type === cat && !n.isRead).length;
                    if (total === 0) return null;
                    return (
                      <div key={cat} className="flex items-center justify-between py-1.5">
                        <div className="flex items-center gap-2">
                          <div className={`p-1.5 rounded-lg ${cfg.bg}`}>
                            <CatIcon size={12} className={cfg.color} />
                          </div>
                          <span className="text-xs font-500 text-navy-600">{cfg.label}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-navy-400">{total}</span>
                          {unread > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-red-100 text-red-600 text-xs font-700">{unread}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {inboxNotifs.length === 0 && !loading && (
                    <p className="text-xs text-navy-400 text-center py-2">Aucune notification</p>
                  )}
                </div>
              </div>
            </div>

            {/* Main Content */}
            <div className="flex-1 min-w-0">
              {/* Filters Bar */}
              <div className="flex flex-col sm:flex-row gap-3 mb-4">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher une notification..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all"
                  />
                </div>
                <div className="flex gap-2">
                  {(['all', 'unread', 'read'] as NotifStatus[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setStatusFilter(s)}
                      className={`px-3.5 py-2 rounded-xl text-sm font-500 border transition-all duration-150 ${
                        statusFilter === s
                          ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-navy-600 border-navy-200 hover:border-primary-300'
                      }`}
                    >
                      {s === 'all' ? 'Toutes' : s === 'unread' ? 'Non lues' : 'Lues'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bulk Actions Bar */}
              {filtered.length > 0 && (
                <div className="flex items-center gap-3 mb-4 p-3 bg-white rounded-xl border border-navy-200">
                  <input
                    type="checkbox"
                    checked={selectedIds.size === filtered.length && filtered.length > 0}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-300"
                  />
                  <span className="text-xs text-navy-500 font-500">
                    {selectedIds.size > 0 ? `${selectedIds.size} sélectionné(s)` : 'Tout sélectionner'}
                  </span>
                  {selectedIds.size > 0 && (
                    <div className="flex items-center gap-2 ml-auto">
                      {viewMode === 'inbox' && (
                        <>
                          <button
                            onClick={markSelectedRead}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-colors"
                          >
                            <Check size={12} />
                            Marquer lues
                          </button>
                          <button
                            onClick={archiveSelected}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-100 text-navy-700 text-xs font-600 hover:bg-navy-200 transition-colors"
                          >
                            <Archive size={12} />
                            Archiver
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Loading */}
              {loading && (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="bg-white rounded-2xl border border-navy-200 p-4 animate-pulse">
                      <div className="flex gap-3">
                        <div className="w-10 h-10 rounded-xl bg-navy-100 shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-4 bg-navy-100 rounded w-3/4" />
                          <div className="h-3 bg-navy-100 rounded w-full" />
                          <div className="h-3 bg-navy-100 rounded w-1/2" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Empty State */}
              {!loading && filtered.length === 0 && (
                <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm p-12 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-4">
                    {viewMode === 'archived' ? <Archive size={24} className="text-navy-400" /> : <Bell size={24} className="text-navy-400" />}
                  </div>
                  <p className="text-navy-600 font-600 mb-1">
                    {viewMode === 'archived' ? 'Aucune notification archivée' : 'Aucune notification'}
                  </p>
                  <p className="text-navy-400 text-sm">
                    {viewMode === 'archived' ? 'Les notifications archivées apparaîtront ici.' : 'Aucune notification ne correspond à vos filtres actuels.'}
                  </p>
                </div>
              )}

              {/* Notification List */}
              {!loading && filtered.length > 0 && (
                <div className="space-y-3">
                  {filtered.map((notif) => {
                    const cfg = categoryConfig[notif.type];
                    const NotifIcon = cfg.icon;
                    const isSelected = selectedNotif?.id === notif.id;
                    const isChecked = selectedIds.has(notif.id);
                    return (
                      <div
                        key={notif.id}
                        className={`bg-white rounded-2xl border transition-all duration-150 card-shadow-sm hover:card-shadow-md ${
                          isSelected
                            ? 'border-primary-400 ring-2 ring-primary-100'
                            : isChecked
                            ? 'border-primary-300 bg-primary-50/30'
                            : notif.isRead
                            ? 'border-navy-200' :'border-primary-200'
                        }`}
                      >
                        <div className="p-4">
                          <div className="flex items-start gap-3">
                            {/* Checkbox */}
                            <div className="pt-0.5 shrink-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelect(notif.id)}
                                onClick={(e) => e.stopPropagation()}
                                className="w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-300"
                              />
                            </div>

                            {/* Icon */}
                            <div
                              className={`p-2.5 rounded-xl shrink-0 cursor-pointer ${typeColors[notif.type]}`}
                              onClick={() => {
                                setSelectedNotif(isSelected ? null : notif);
                                if (!notif.isRead) markRead(notif.id);
                              }}
                            >
                              <NotifIcon size={16} />
                            </div>

                            {/* Content */}
                            <div
                              className="flex-1 min-w-0 cursor-pointer"
                              onClick={() => {
                                setSelectedNotif(isSelected ? null : notif);
                                if (!notif.isRead) markRead(notif.id);
                              }}
                            >
                              <div className="flex items-start justify-between gap-2 mb-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className={`text-sm font-700 ${notif.isRead ? 'text-navy-700' : 'text-navy-900'}`}>
                                    {notif.title}
                                  </p>
                                  {!notif.isRead && (
                                    <span className="w-2 h-2 rounded-full bg-primary-500 shrink-0" />
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${priorityBadge[notif.priority]}`}>
                                    {priorityLabel[notif.priority]}
                                  </span>
                                  {viewMode === 'inbox' ? (
                                    <button
                                      onClick={(e) => { e.stopPropagation(); archiveNotif(notif.id); }}
                                      className="p-1 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors"
                                      title="Archiver"
                                    >
                                      <Archive size={13} />
                                    </button>
                                  ) : (
                                    <button
                                      onClick={(e) => { e.stopPropagation(); unarchiveNotif(notif.id); }}
                                      className="p-1 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors"
                                      title="Restaurer"
                                    >
                                      <ArchiveRestore size={13} />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <p className={`text-sm leading-relaxed mb-2 ${notif.isRead ? 'text-navy-500' : 'text-navy-600'}`}>
                                {notif.message}
                              </p>

                              {notif.meta && (
                                <div className="flex items-center gap-1.5 mb-2">
                                  <Info size={12} className="text-navy-400 shrink-0" />
                                  <span className="text-xs text-navy-500 font-500">{notif.meta}</span>
                                </div>
                              )}

                              <div className="flex items-center justify-between flex-wrap gap-2">
                                <div className="flex items-center gap-1.5">
                                  <Clock size={12} className="text-navy-400" />
                                  <span className="text-xs text-navy-400">{timeAgo(notif.createdAt)}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {!notif.isRead && (
                                    <button
                                      onClick={(e) => { e.stopPropagation(); markRead(notif.id); }}
                                      className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-500 transition-colors"
                                    >
                                      <CheckCircle size={12} />
                                      Marquer lu
                                    </button>
                                  )}
                                  {notif.actionUrl && notif.actionLabel && (
                                    <a
                                      href={notif.actionUrl}
                                      onClick={(e) => e.stopPropagation()}
                                      className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-600 transition-colors"
                                    >
                                      {notif.actionLabel}
                                      <ChevronRight size={12} />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Expanded Detail */}
                          {isSelected && (
                            <div className="mt-4 pt-4 border-t border-navy-100">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 ${typeColors[notif.type]}`}>
                                  <NotifIcon size={11} />
                                  {cfg.label}
                                </span>
                                <span className={`px-2.5 py-1 rounded-lg text-xs font-600 border ${priorityBadge[notif.priority]}`}>
                                  Priorité : {priorityLabel[notif.priority]}
                                </span>
                                <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 bg-navy-100 text-navy-600">
                                  <Clock size={11} />
                                  {new Date(notif.createdAt).toLocaleDateString('fr-FR', {
                                    day: '2-digit', month: '2-digit', year: 'numeric',
                                    hour: '2-digit', minute: '2-digit',
                                  })}
                                </span>
                                {viewMode === 'inbox' && (
                                  <button
                                    onClick={(e) => { e.stopPropagation(); archiveNotif(notif.id); }}
                                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-600 bg-navy-100 text-navy-600 hover:bg-navy-200 transition-colors"
                                  >
                                    <Archive size={11} />
                                    Archiver
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
