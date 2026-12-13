'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import {
  Bell, Trophy, CreditCard, Swords, CalendarDays,
  Clock, ChevronRight, Check, CheckCheck, RefreshCw,
  AlertCircle, AlertTriangle, Info, Zap, Target,
  Calendar, DollarSign, Medal, Timer, ArrowRight,
  TrendingUp, Star, Filter, Search, X
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────
type NotifType =
  | 'match_result' | 'event_update' | 'certification' | 'role_action'
  | 'designation' | 'formation' | 'competition' | 'grade' | 'fee_alert' | 'message';

type NotifPriority = 'high' | 'medium' | 'low';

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
  createdAt: string;
}

type AthleteCategory = 'all' | 'deadlines' | 'payments' | 'results' | 'training';

// ─── Category Mapping ─────────────────────────────────────────────────────────
const CATEGORY_TYPES: Record<AthleteCategory, NotifType[]> = {
  all:       ['match_result', 'event_update', 'competition', 'fee_alert', 'formation', 'grade', 'certification', 'role_action', 'designation', 'message'],
  deadlines: ['competition', 'event_update'],
  payments:  ['fee_alert'],
  results:   ['match_result', 'grade', 'certification'],
  training:  ['formation', 'designation'],
};

const CATEGORY_CONFIG: Record<AthleteCategory, {
  label: string;
  sublabel: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  activeBg: string;
  activeText: string;
}> = {
  all: {
    label: 'Toutes',
    sublabel: 'Toutes les notifications',
    icon: Bell,
    color: 'text-navy-600',
    bg: 'bg-navy-100',
    border: 'border-navy-200',
    activeBg: 'bg-navy-800',
    activeText: 'text-white',
  },
  deadlines: {
    label: 'Échéances',
    sublabel: 'Compétitions & inscriptions',
    icon: Timer,
    color: 'text-orange-600',
    bg: 'bg-orange-100',
    border: 'border-orange-200',
    activeBg: 'bg-orange-600',
    activeText: 'text-white',
  },
  payments: {
    label: 'Paiements',
    sublabel: 'Frais & règlements',
    icon: CreditCard,
    color: 'text-emerald-600',
    bg: 'bg-emerald-100',
    border: 'border-emerald-200',
    activeBg: 'bg-emerald-600',
    activeText: 'text-white',
  },
  results: {
    label: 'Résultats',
    sublabel: 'Matchs, grades & certifs',
    icon: Medal,
    color: 'text-primary-600',
    bg: 'bg-primary-100',
    border: 'border-primary-200',
    activeBg: 'bg-primary-600',
    activeText: 'text-white',
  },
  training: {
    label: 'Entraînement',
    sublabel: 'Planning & formations',
    icon: Target,
    color: 'text-purple-600',
    bg: 'bg-purple-100',
    border: 'border-purple-200',
    activeBg: 'bg-purple-600',
    activeText: 'text-white',
  },
};

// Quick action links per category
const QUICK_ACTIONS: Record<AthleteCategory, { label: string; href: string; icon: React.ElementType }[]> = {
  all: [
    { label: 'Mon Espace', href: '/athlete-dashboard', icon: Target },
    { label: 'Compétitions', href: '/competitions-publiques', icon: Trophy },
    { label: 'Mes Résultats', href: '/competition-results', icon: Medal },
  ],
  deadlines: [
    { label: 'Voir les compétitions', href: '/competitions-publiques', icon: Trophy },
    { label: 'S\'inscrire', href: '/competition-entry', icon: ArrowRight },
    { label: 'Mon calendrier', href: '/athlete-competition-dashboard', icon: Calendar },
  ],
  payments: [
    { label: 'Mes factures', href: '/payment-invoices', icon: DollarSign },
    { label: 'Frais participation', href: '/frais-participation', icon: CreditCard },
    { label: 'Tableau de bord', href: '/athlete-dashboard', icon: TrendingUp },
  ],
  results: [
    { label: 'Mes résultats', href: '/competition-results', icon: Medal },
    { label: 'Classements', href: '/rankings-leaderboards', icon: Star },
    { label: 'Mon profil', href: '/athlete-my-profile', icon: Target },
  ],
  training: [
    { label: 'Mes formations', href: '/formations', icon: CalendarDays },
    { label: 'Portail athlète', href: '/athlete-portal', icon: Target },
    { label: 'Grades', href: '/grades', icon: TrendingUp },
  ],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function mapRow(row: Record<string, unknown>): Notification {
  return {
    id:          row.id as string,
    userId:      row.user_id as string,
    type:        row.type as NotifType,
    priority:    row.priority as NotifPriority,
    title:       row.title as string,
    message:     row.message as string,
    meta:        row.meta as string | null,
    actionUrl:   row.action_url as string | null,
    actionLabel: row.action_label as string | null,
    isRead:      row.is_read as boolean,
    isDismissed: row.is_dismissed as boolean,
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
  return `il y a ${days} jours`;
}

function getPriorityStyle(priority: NotifPriority) {
  if (priority === 'high')   return { bar: 'bg-red-500',    badge: 'bg-red-100 text-red-700 border-red-200',    label: 'Urgent' };
  if (priority === 'medium') return { bar: 'bg-orange-400', badge: 'bg-orange-100 text-orange-700 border-orange-200', label: 'Normal' };
  return                            { bar: 'bg-green-400',  badge: 'bg-green-100 text-green-700 border-green-200',   label: 'Info' };
}

function getTypeStyle(type: NotifType): { icon: React.ElementType; color: string; bg: string } {
  const map: Record<NotifType, { icon: React.ElementType; color: string; bg: string }> = {
    match_result:  { icon: Swords,       color: 'text-red-600',     bg: 'bg-red-100' },
    event_update:  { icon: CalendarDays, color: 'text-blue-600',    bg: 'bg-blue-100' },
    certification: { icon: Star,         color: 'text-yellow-600',  bg: 'bg-yellow-100' },
    role_action:   { icon: Zap,          color: 'text-purple-600',  bg: 'bg-purple-100' },
    designation:   { icon: Target,       color: 'text-indigo-600',  bg: 'bg-indigo-100' },
    formation:     { icon: CalendarDays, color: 'text-teal-600',    bg: 'bg-teal-100' },
    competition:   { icon: Trophy,       color: 'text-primary-600', bg: 'bg-primary-100' },
    grade:         { icon: TrendingUp,   color: 'text-orange-600',  bg: 'bg-orange-100' },
    fee_alert:     { icon: CreditCard,   color: 'text-emerald-600', bg: 'bg-emerald-100' },
    message:       { icon: Bell,         color: 'text-cyan-600',    bg: 'bg-cyan-100' },
  };
  return map[type] ?? { icon: Bell, color: 'text-navy-600', bg: 'bg-navy-100' };
}

// ─── Notification Card ────────────────────────────────────────────────────────
interface NotifCardProps {
  notif: Notification;
  onMarkRead: (id: string) => void;
  onDismiss: (id: string) => void;
}

function NotifCard({ notif, onMarkRead, onDismiss }: NotifCardProps) {
  const pStyle = getPriorityStyle(notif.priority);
  const tStyle = getTypeStyle(notif.type);
  const TypeIcon = tStyle.icon;

  return (
    <div className={`relative bg-white rounded-2xl border transition-all duration-200 overflow-hidden group hover:shadow-md ${
      notif.isRead ? 'border-navy-200' : 'border-primary-300 shadow-sm'
    }`}>
      {/* Priority bar */}
      <div className={`absolute left-0 top-0 bottom-0 w-1 ${pStyle.bar}`} />

      <div className="pl-4 pr-4 py-4">
        <div className="flex items-start gap-3">
          {/* Type Icon */}
          <div className={`p-2.5 rounded-xl shrink-0 ${tStyle.bg}`}>
            <TypeIcon size={16} className={tStyle.color} />
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2 mb-1">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <p className={`text-sm font-700 truncate ${notif.isRead ? 'text-navy-700' : 'text-navy-900'}`}>
                  {notif.title}
                </p>
                {!notif.isRead && (
                  <span className="w-2 h-2 rounded-full bg-primary-500 shrink-0" />
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className={`px-2 py-0.5 rounded-full text-xs font-600 border ${pStyle.badge}`}>
                  {pStyle.label}
                </span>
                <button
                  onClick={() => onDismiss(notif.id)}
                  className="p-1 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-all"
                  title="Ignorer"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            <p className={`text-sm leading-relaxed mb-2.5 ${notif.isRead ? 'text-navy-500' : 'text-navy-600'}`}>
              {notif.message}
            </p>

            {notif.meta && (
              <div className="flex items-center gap-1.5 mb-2.5 px-2.5 py-1.5 rounded-lg bg-navy-50 border border-navy-100 w-fit">
                <Info size={11} className="text-navy-400 shrink-0" />
                <span className="text-xs text-navy-500 font-500">{notif.meta}</span>
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1.5">
                <Clock size={11} className="text-navy-400" />
                <span className="text-xs text-navy-400">{timeAgo(notif.createdAt)}</span>
              </div>

              <div className="flex items-center gap-2">
                {!notif.isRead && (
                  <button
                    onClick={() => onMarkRead(notif.id)}
                    className="flex items-center gap-1 text-xs text-navy-500 hover:text-navy-700 font-500 transition-colors"
                  >
                    <Check size={11} />
                    Lu
                  </button>
                )}
                {notif.actionUrl && notif.actionLabel && (
                  <Link
                    href={notif.actionUrl}
                    onClick={() => { if (!notif.isRead) onMarkRead(notif.id); }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-600 hover:bg-primary-700 transition-colors"
                  >
                    {notif.actionLabel}
                    <ChevronRight size={11} />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function AthleteNotificationsPage() {
  const supabase = createClient();
  const { user, loading: authLoading } = useAuth();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<AthleteCategory>('all');
  const [search, setSearch] = useState('');
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [pulse, setPulse] = useState(false);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_dismissed', false)
      .order('created_at', { ascending: false })
      .limit(100);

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
      .channel(`athlete-notifs:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, (payload) => {
        setPulse(true);
        setTimeout(() => setPulse(false), 1500);
        if (payload.eventType === 'INSERT') {
          setNotifications((prev) => [mapRow(payload.new as Record<string, unknown>), ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          const updated = mapRow(payload.new as Record<string, unknown>);
          setNotifications((prev) => prev.map((n) => n.id === updated.id ? updated : n));
        } else if (payload.eventType === 'DELETE') {
          setNotifications((prev) => prev.filter((n) => n.id !== (payload.old as { id: string }).id));
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const markRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, isRead: true } : n));
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  };

  // ── Filtering ──────────────────────────────────────────────────────────────
  const filtered = notifications.filter((n) => {
    const matchCat = activeCategory === 'all' || CATEGORY_TYPES[activeCategory].includes(n.type);
    const matchRead = !showUnreadOnly || !n.isRead;
    const matchSearch = search === '' ||
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.message.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchRead && matchSearch;
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const countFor = (cat: AthleteCategory) =>
    notifications.filter((n) => (cat === 'all' || CATEGORY_TYPES[cat].includes(n.type)) && !n.isRead).length;

  const quickActions = QUICK_ACTIONS[activeCategory];
  const catCfg = CATEGORY_CONFIG[activeCategory];
  const CatIcon = catCfg.icon;

  const markAllRead = async () => {
    if (!user) return;
    const ids = filtered.filter((n) => !n.isRead).map((n) => n.id);
    if (!ids.length) return;
    setNotifications((prev) => prev.map((n) => ids.includes(n.id) ? { ...n, isRead: true } : n));
    await supabase.from('notifications').update({ is_read: true }).in('id', ids);
  };

  const dismiss = async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await supabase.from('notifications').update({ is_dismissed: true }).eq('id', id);
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-purple-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-xl mx-auto px-4 lg:px-8 py-8 lg:py-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className={`p-2.5 rounded-xl bg-primary-500/20 border border-primary-500/30 transition-all duration-300 ${pulse ? 'ring-2 ring-primary-400 ring-offset-1 ring-offset-transparent scale-110' : ''}`}>
                  <Bell size={20} className="text-primary-300" />
                </div>
                <div>
                  <h1 className="text-2xl lg:text-3xl font-800 text-white leading-tight">
                    Mes Notifications
                  </h1>
                  <p className="text-navy-300 text-sm mt-0.5">
                    Échéances, paiements, résultats & entraînements
                  </p>
                </div>
                {unreadCount > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-primary-500 text-white text-xs font-700 shrink-0">
                    {unreadCount} non lues
                  </span>
                )}
                {pulse && (
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-500/20 border border-green-400/30 text-green-300 text-xs font-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                    Live
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={fetchNotifications}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all"
              >
                <RefreshCw size={14} />
              </button>
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all"
                >
                  <CheckCheck size={14} />
                  Tout marquer lu
                </button>
              )}
            </div>
          </div>

          {/* Category Tabs */}
          <div className="flex gap-2 mt-6 overflow-x-auto pb-1 scrollbar-hide">
            {(Object.keys(CATEGORY_CONFIG) as AthleteCategory[]).map((cat) => {
              const cfg = CATEGORY_CONFIG[cat];
              const Icon = cfg.icon;
              const cnt = countFor(cat);
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 whitespace-nowrap transition-all duration-200 border ${
                    isActive
                      ? `${cfg.activeBg} ${cfg.activeText} border-transparent shadow-md`
                      : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20'
                  }`}
                >
                  <Icon size={14} />
                  {cfg.label}
                  {cnt > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-xs font-700 ${
                      isActive ? 'bg-white/25 text-white' : 'bg-primary-500 text-white'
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

      <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-6 lg:py-8">
        {/* Not logged in */}
        {!authLoading && !user && (
          <div className="bg-white rounded-2xl border border-navy-200 p-12 text-center shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mx-auto mb-4">
              <Bell size={24} className="text-navy-400" />
            </div>
            <p className="text-navy-700 font-700 mb-1">Connexion requise</p>
            <p className="text-navy-400 text-sm mb-4">Connectez-vous pour accéder à vos notifications.</p>
            <Link href="/sign-up-login-screen" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors">
              Se connecter <ArrowRight size={14} />
            </Link>
          </div>
        )}

        {!authLoading && user && (
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Sidebar */}
            <div className="lg:w-72 xl:w-80 shrink-0 space-y-4">
              {/* Category Summary Card */}
              <div className={`bg-white rounded-2xl border ${catCfg.border} shadow-sm overflow-hidden`}>
                <div className={`p-4 ${catCfg.bg} border-b ${catCfg.border}`}>
                  <div className="flex items-center gap-2.5">
                    <div className={`p-2 rounded-xl bg-white/60`}>
                      <CatIcon size={16} className={catCfg.color} />
                    </div>
                    <div>
                      <p className={`text-sm font-700 ${catCfg.color}`}>{catCfg.label}</p>
                      <p className="text-xs text-navy-500">{catCfg.sublabel}</p>
                    </div>
                  </div>
                </div>
                <div className="p-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="text-center p-3 rounded-xl bg-navy-50 border border-navy-100">
                      <p className="text-2xl font-800 text-navy-800">{filtered.length}</p>
                      <p className="text-xs text-navy-500 mt-0.5">Total</p>
                    </div>
                    <div className="text-center p-3 rounded-xl bg-primary-50 border border-primary-100">
                      <p className="text-2xl font-800 text-primary-700">{filtered.filter((n) => !n.isRead).length}</p>
                      <p className="text-xs text-primary-600 mt-0.5">Non lues</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-navy-100">
                  <p className="text-sm font-700 text-navy-800 flex items-center gap-2">
                    <Zap size={14} className="text-primary-500" />
                    Actions rapides
                  </p>
                </div>
                <div className="p-3 space-y-1">
                  {quickActions.map((action) => {
                    const ActionIcon = action.icon;
                    return (
                      <Link
                        key={action.href}
                        href={action.href}
                        className="flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-500 text-navy-600 hover:bg-primary-50 hover:text-primary-700 transition-all group"
                      >
                        <div className="flex items-center gap-2.5">
                          <ActionIcon size={14} className="text-navy-400 group-hover:text-primary-500 transition-colors" />
                          {action.label}
                        </div>
                        <ChevronRight size={13} className="text-navy-300 group-hover:text-primary-400 transition-colors" />
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Category breakdown */}
              <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-navy-100">
                  <p className="text-sm font-700 text-navy-800 flex items-center gap-2">
                    <Filter size={13} className="text-navy-400" />
                    Par catégorie
                  </p>
                </div>
                <div className="p-3 space-y-1">
                  {(Object.keys(CATEGORY_CONFIG) as AthleteCategory[]).filter((c) => c !== 'all').map((cat) => {
                    const cfg = CATEGORY_CONFIG[cat];
                    const Icon = cfg.icon;
                    const total = notifications.filter((n) => CATEGORY_TYPES[cat].includes(n.type)).length;
                    const unread = notifications.filter((n) => CATEGORY_TYPES[cat].includes(n.type) && !n.isRead).length;
                    return (
                      <button
                        key={cat}
                        onClick={() => setActiveCategory(cat)}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-all ${
                          activeCategory === cat ? 'bg-primary-50 text-primary-700' : 'text-navy-600 hover:bg-navy-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div className={`p-1.5 rounded-lg ${cfg.bg}`}>
                            <Icon size={12} className={cfg.color} />
                          </div>
                          <span className="font-500">{cfg.label}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-navy-400">{total}</span>
                          {unread > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-primary-500 text-white text-xs font-700">{unread}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Main Feed */}
            <div className="flex-1 min-w-0">
              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3 mb-5">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 bg-white text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all"
                  />
                </div>
                <button
                  onClick={() => setShowUnreadOnly(!showUnreadOnly)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 border transition-all ${
                    showUnreadOnly
                      ? 'bg-primary-600 text-white border-primary-600' :'bg-white text-navy-600 border-navy-200 hover:border-primary-300'
                  }`}
                >
                  <AlertCircle size={14} />
                  Non lues seulement
                </button>
              </div>

              {/* Loading */}
              {loading && (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((i) => (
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

              {/* Empty */}
              {!loading && filtered.length === 0 && (
                <div className="bg-white rounded-2xl border border-navy-200 p-12 text-center shadow-sm">
                  <div className={`w-14 h-14 rounded-2xl ${catCfg.bg} flex items-center justify-center mx-auto mb-4`}>
                    <CatIcon size={24} className={catCfg.color} />
                  </div>
                  <p className="text-navy-700 font-700 mb-1">Aucune notification</p>
                  <p className="text-navy-400 text-sm">
                    {showUnreadOnly ? 'Toutes vos notifications sont lues.' : `Aucune notification dans la catégorie "${catCfg.label}".`}
                  </p>
                  {showUnreadOnly && (
                    <button
                      onClick={() => setShowUnreadOnly(false)}
                      className="mt-4 text-sm text-primary-600 hover:text-primary-700 font-600 transition-colors"
                    >
                      Voir toutes les notifications
                    </button>
                  )}
                </div>
              )}

              {/* Notification List */}
              {!loading && filtered.length > 0 && (
                <>
                  {/* High priority section */}
                  {filtered.some((n) => n.priority === 'high' && !n.isRead) && (
                    <div className="mb-5">
                      <div className="flex items-center gap-2 mb-3">
                        <AlertTriangle size={14} className="text-red-500" />
                        <p className="text-sm font-700 text-red-600">Urgent — Action requise</p>
                      </div>
                      <div className="space-y-3">
                        {filtered.filter((n) => n.priority === 'high' && !n.isRead).map((notif) => (
                          <NotifCard key={notif.id} notif={notif} onMarkRead={markRead} onDismiss={dismiss} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Other notifications */}
                  {filtered.some((n) => !(n.priority === 'high' && !n.isRead)) && (
                    <div>
                      {filtered.some((n) => n.priority === 'high' && !n.isRead) && (
                        <div className="flex items-center gap-2 mb-3">
                          <Info size={14} className="text-navy-400" />
                          <p className="text-sm font-700 text-navy-600">Autres notifications</p>
                        </div>
                      )}
                      <div className="space-y-3">
                        {filtered.filter((n) => !(n.priority === 'high' && !n.isRead)).map((notif) => (
                          <NotifCard key={notif.id} notif={notif} onMarkRead={markRead} onDismiss={dismiss} />
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
