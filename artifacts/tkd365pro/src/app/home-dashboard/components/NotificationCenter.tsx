'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Bell, Swords, UserCheck, ClipboardList, Calendar, CheckCheck, ChevronRight, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import Link from '@/lib/next-compat/link';

// ── Types ─────────────────────────────────────────────────────────────────────
interface Notification {
  id: string;
  user_id: string | null;
  title: string;
  message: string | null;
  type: string;
  is_read: boolean;
  is_archived: boolean;
  created_at: string;
  link_url?: string | null;
}

type FilterType = 'all' | 'match' | 'referee' | 'registration' | 'schedule';

// ── Helpers ───────────────────────────────────────────────────────────────────
function timeAgo(ts: string): string {
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}j`;
}

function getNotifCategory(type: string, title: string): FilterType {
  const t = (type + ' ' + title).toLowerCase();
  if (t.includes('match') || t.includes('combat') || t.includes('score') || t.includes('bout')) return 'match';
  if (t.includes('arbitr') || t.includes('referee') || t.includes('juge') || t.includes('judge') || t.includes('assignment') || t.includes('désignation')) return 'referee';
  if (t.includes('inscri') || t.includes('registr') || t.includes('dossier') || t.includes('license') || t.includes('licence')) return 'registration';
  if (t.includes('program') || t.includes('schedule') || t.includes('horaire') || t.includes('calendrier') || t.includes('report') || t.includes('annul')) return 'schedule';
  return 'all';
}

const CATEGORY_CONFIG: Record<FilterType, {
  label: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  activeBg: string;
  activeText: string;
}> = {
  all:          { label: 'Tout',           icon: Bell,          color: 'text-navy-600',   bg: 'bg-navy-50',    border: 'border-navy-200',   activeBg: 'bg-navy-800',    activeText: 'text-white' },
  match:        { label: 'Matchs',         icon: Swords,        color: 'text-red-600',    bg: 'bg-red-50',     border: 'border-red-200',    activeBg: 'bg-red-600',     activeText: 'text-white' },
  referee:      { label: 'Arbitres',       icon: UserCheck,     color: 'text-amber-600',  bg: 'bg-amber-50',   border: 'border-amber-200',  activeBg: 'bg-amber-500',   activeText: 'text-white' },
  registration: { label: 'Inscriptions',   icon: ClipboardList, color: 'text-emerald-600',bg: 'bg-emerald-50', border: 'border-emerald-200',activeBg: 'bg-emerald-600', activeText: 'text-white' },
  schedule:     { label: 'Programme',      icon: Calendar,      color: 'text-blue-600',   bg: 'bg-blue-50',    border: 'border-blue-200',   activeBg: 'bg-blue-600',    activeText: 'text-white' },
};

// ── Notification Item ─────────────────────────────────────────────────────────
function NotifItem({
  notif,
  onMarkRead,
}: {
  notif: Notification;
  onMarkRead: (id: string) => void;
}) {
  const cat = getNotifCategory(notif.type, notif.title);
  const cfg = CATEGORY_CONFIG[cat === 'all' ? 'all' : cat];
  const CatIcon = cfg.icon;

  return (
    <div
      className={`flex items-start gap-3 px-4 py-3 transition-colors hover:bg-navy-50/60 ${
        !notif.is_read ? 'bg-primary-50/30' : ''
      }`}
    >
      {/* Icon */}
      <div className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${cfg.bg} ${cfg.border} border`}>
        <CatIcon size={14} className={cfg.color} />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className={`text-xs leading-snug truncate ${!notif.is_read ? 'font-700 text-navy-800' : 'font-500 text-navy-700'}`}>
            {notif.title}
          </p>
          <span className="shrink-0 text-[10px] text-navy-400 font-500 mt-0.5">
            {timeAgo(notif.created_at)}
          </span>
        </div>
        {notif.message && (
          <p className="text-[11px] text-navy-500 mt-0.5 line-clamp-2 leading-relaxed">
            {notif.message}
          </p>
        )}
        <div className="flex items-center gap-2 mt-1.5">
          {!notif.is_read && (
            <button
              onClick={() => onMarkRead(notif.id)}
              className="flex items-center gap-1 text-[10px] text-primary-600 hover:text-primary-700 font-600 transition-colors"
            >
              <CheckCheck size={10} />
              Marquer lu
            </button>
          )}
          {notif.link_url && (
            <Link
              href={notif.link_url}
              className="flex items-center gap-0.5 text-[10px] text-navy-500 hover:text-navy-700 font-500 transition-colors"
            >
              Voir <ChevronRight size={10} />
            </Link>
          )}
        </div>
      </div>

      {/* Unread dot */}
      {!notif.is_read && (
        <span className="shrink-0 w-2 h-2 rounded-full bg-primary-500 mt-1" />
      )}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function NotificationCenter({ userId }: { userId: string | null }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [filter, setFilter] = useState<FilterType>('all');
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const channelRef = useRef<ReturnType<typeof createClient>['channel'] | null>(null);
  const prevIdsRef = useRef<Set<string>>(new Set());

  const fetchNotifications = useCallback(async () => {
    const supabase = createClient();
    let query = supabase
      .from('notifications')
      .select('id, user_id, title, message, type, is_read, is_archived, created_at, link_url:action_url')
      .eq('is_archived', false)
      .order('created_at', { ascending: false })
      .limit(50);

    // If userId provided, fetch user-specific + broadcast (null user_id)
    if (userId) {
      query = query.or(`user_id.eq.${userId},user_id.is.null`);
    } else {
      query = query.is('user_id', null);
    }

    const { data, error } = await query;
    if (!error && data) {
      const items = data as Notification[];
      // Count genuinely new items since last fetch
      const newIds = items.filter(n => !prevIdsRef.current.has(n.id) && !n.is_read);
      if (prevIdsRef.current.size > 0 && newIds.length > 0) {
        setNewCount(prev => prev + newIds.length);
      }
      items.forEach(n => prevIdsRef.current.add(n.id));
      setNotifications(items);
    }
    setLoading(false);
  }, [userId]);

  // Initial fetch
  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Realtime subscription
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('notification-center-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        () => { fetchNotifications(); }
      )
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel as unknown as ReturnType<typeof createClient>['channel'];

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchNotifications]);

  const markRead = useCallback(async (id: string) => {
    const supabase = createClient();
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
  }, []);

  const markAllRead = useCallback(async () => {
    const supabase = createClient();
    const unreadIds = notifications.filter(n => !n.is_read).map(n => n.id);
    if (!unreadIds.length) return;
    await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    setNewCount(0);
  }, [notifications]);

  // Filtered list
  const filtered = notifications.filter(n => {
    if (filter === 'all') return true;
    return getNotifCategory(n.type, n.title) === filter;
  });

  const unreadCount = notifications.filter(n => !n.is_read).length;

  // Category counts
  const counts: Record<FilterType, number> = {
    all: notifications.length,
    match: notifications.filter(n => getNotifCategory(n.type, n.title) === 'match').length,
    referee: notifications.filter(n => getNotifCategory(n.type, n.title) === 'referee').length,
    registration: notifications.filter(n => getNotifCategory(n.type, n.title) === 'registration').length,
    schedule: notifications.filter(n => getNotifCategory(n.type, n.title) === 'schedule').length,
  };

  return (
    <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-navy-50 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Bell size={18} className="text-navy-700" />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-primary-500 text-white text-[9px] font-800 flex items-center justify-center leading-none">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </div>
          <div>
            <h3 className="text-sm font-700 text-navy-800 leading-none">Centre de Notifications</h3>
            <p className="text-[10px] text-navy-400 mt-0.5 flex items-center gap-1">
              {connected ? (
                <>
                  <Wifi size={9} className="text-green-500" />
                  <span className="text-green-600 font-600">Temps réel</span>
                </>
              ) : (
                <>
                  <WifiOff size={9} className="text-amber-500" />
                  <span className="text-amber-600">Reconnexion…</span>
                </>
              )}
              {newCount > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 text-[9px] font-700">
                  +{newCount} nouveau{newCount > 1 ? 'x' : ''}
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              onClick={markAllRead}
              className="flex items-center gap-1 text-[10px] text-navy-500 hover:text-navy-700 font-600 transition-colors px-2 py-1 rounded-lg hover:bg-navy-50 min-h-[28px]"
            >
              <CheckCheck size={11} />
              <span className="hidden sm:inline">Tout lire</span>
            </button>
          )}
          <button
            onClick={() => { setNewCount(0); fetchNotifications(); }}
            className="p-1.5 rounded-lg hover:bg-navy-50 transition-colors text-navy-400 hover:text-navy-600"
            title="Actualiser"
          >
            <RefreshCw size={13} />
          </button>
          <Link
            href="/notification-inbox"
            className="flex items-center gap-1 text-[10px] font-600 text-primary-600 hover:text-primary-700 transition-colors min-h-[28px]"
          >
            Tout voir <ChevronRight size={11} />
          </Link>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1.5 px-4 py-2.5 border-b border-navy-50 overflow-x-auto scrollbar-hide">
        {(Object.keys(CATEGORY_CONFIG) as FilterType[]).map((cat) => {
          const cfg = CATEGORY_CONFIG[cat];
          const CatIcon = cfg.icon;
          const isActive = filter === cat;
          const count = counts[cat];
          return (
            <button
              key={cat}
              onClick={() => { setFilter(cat); setNewCount(0); }}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] font-600 transition-all border ${
                isActive
                  ? `${cfg.activeBg} ${cfg.activeText} border-transparent`
                  : `${cfg.bg} ${cfg.color} ${cfg.border} hover:opacity-80`
              }`}
            >
              <CatIcon size={10} />
              {cfg.label}
              {count > 0 && (
                <span className={`px-1 py-0.5 rounded-full text-[9px] font-700 ${
                  isActive ? 'bg-white/20 text-white' : 'bg-white text-navy-600'
                }`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Notification list */}
      <div className="overflow-y-auto divide-y divide-navy-50/80" style={{ maxHeight: 340 }}>
        {loading ? (
          <div className="flex flex-col gap-0">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="flex items-start gap-3 px-4 py-3">
                <div className="w-8 h-8 bg-navy-100 rounded-lg animate-pulse shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 bg-navy-100 rounded animate-pulse w-3/4" />
                  <div className="h-2.5 bg-navy-50 rounded animate-pulse w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
            <Bell size={28} className="text-navy-200 mb-2" />
            <p className="text-xs text-navy-400 font-500">
              {filter === 'all' ? 'Aucune notification' : `Aucune notification de type "${CATEGORY_CONFIG[filter].label}"`}
            </p>
            <p className="text-[10px] text-navy-300 mt-0.5">
              Les alertes apparaîtront ici en temps réel
            </p>
          </div>
        ) : (
          filtered.map(notif => (
            <NotifItem key={notif.id} notif={notif} onMarkRead={markRead} />
          ))
        )}
      </div>

      {/* Footer */}
      {filtered.length > 0 && (
        <div className="px-4 py-2.5 border-t border-navy-50 bg-navy-50/30 flex items-center justify-between">
          <span className="text-[10px] text-navy-400">
            {filtered.length} notification{filtered.length > 1 ? 's' : ''}
            {unreadCount > 0 && ` · ${unreadCount} non lue${unreadCount > 1 ? 's' : ''}`}
          </span>
          <Link
            href="/notification-inbox"
            className="text-[10px] font-600 text-primary-600 hover:text-primary-700 transition-colors flex items-center gap-0.5"
          >
            Historique complet <ChevronRight size={10} />
          </Link>
        </div>
      )}
    </div>
  );
}
