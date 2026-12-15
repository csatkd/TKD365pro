'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Bell, BellOff, CheckCheck, Check, Archive, Search, X, Trophy, CreditCard,
  Users, Filter, Zap, Clock, Activity, Wifi, WifiOff, RefreshCw, Loader2,
  Shield, ChevronRight, ChevronDown, ChevronUp, AlertCircle, Info, CheckCircle2,
  ClipboardCheck, AlarmClock, Megaphone, Flag, ThumbsUp, ThumbsDown, ArrowUpCircle,
  MessageSquare, SlidersHorizontal, CalendarDays, Star, Award, LayoutGrid,
  Inbox, TrendingUp, Eye, EyeOff, MoreHorizontal, Swords, Target,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type NotifType =
  | 'match_result' | 'event_update' | 'certification' | 'role_action'
  | 'designation' | 'formation' | 'competition' | 'grade' | 'payment' | 'score'
  | 'training_assignment' | 'performance_alert'
  | 'registration_confirmation' | 'check_in_reminder';

type NotifPriority = 'high' | 'medium' | 'low';
type AlertCategory = 'competitions' | 'payments' | 'athlete_submissions' | 'all';
type ActionType = 'approved' | 'rejected' | 'flagged' | 'escalated' | 'noted';
type ViewMode = 'streams' | 'inbox' | 'actioned';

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
  sourceId?: string | null;
  createdAt: string;
}

interface NotifAction {
  id: string;
  notificationId: string;
  staffId: string;
  actionType: ActionType;
  actionNote: string | null;
  sourceCategory: string;
  createdAt: string;
}

// ─── Category Config ──────────────────────────────────────────────────────────
interface StreamConfig {
  key: AlertCategory;
  label: string;
  sublabel: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  gradient: string;
  headerGradient: string;
  types: NotifType[];
  sourceTypes: string[];
  actionLinks: { label: string; href: string }[];
}

const streamConfigs: StreamConfig[] = [
  {
    key: 'competitions',
    label: 'Compétitions',
    sublabel: 'Inscriptions, tableaux, résultats, modifications',
    icon: Trophy,
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    gradient: 'from-orange-500 to-amber-500',
    headerGradient: 'from-orange-600 to-amber-600',
    types: ['competition', 'event_update', 'match_result', 'score', 'designation'],
    sourceTypes: ['competitions', 'bracket_approval_requests', 'competition_timeline_events', 'event_registrations'],
    actionLinks: [
      { label: 'Inscriptions', href: '/federation-competition-registrations' },
      { label: 'Tableaux', href: '/bracket-approval-gate' },
      { label: 'Compétitions', href: '/federation-competitions' },
    ],
  },
  {
    key: 'payments',
    label: 'Paiements',
    sublabel: 'Vérifications, réconciliations, statuts',
    icon: CreditCard,
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    gradient: 'from-blue-500 to-indigo-500',
    headerGradient: 'from-blue-600 to-indigo-600',
    types: ['payment'],
    sourceTypes: ['competition_entry_payments', 'payment_verifications', 'payment_receipts'],
    actionLinks: [
      { label: 'Vérifications', href: '/federation-payment-admin' },
      { label: 'Réconciliation', href: '/staff-payment-reconciliation' },
      { label: 'Vue financière', href: '/federation-payment-overview' },
    ],
  },
  {
    key: 'athlete_submissions',
    label: 'Soumissions Athlètes',
    sublabel: 'Dossiers, grades, certifications, pointage',
    icon: Users,
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    gradient: 'from-emerald-500 to-teal-500',
    headerGradient: 'from-emerald-600 to-teal-600',
    types: ['registration_confirmation', 'grade', 'certification', 'check_in_reminder', 'role_action'],
    sourceTypes: ['event_registrations', 'grade_passages', 'judge_certifications', 'event_checkins', 'athletes'],
    actionLinks: [
      { label: 'Dossiers', href: '/federation-competition-registrations' },
      { label: 'Grades', href: '/passage-grades' },
      { label: 'Athlètes', href: '/federation-athletes' },
    ],
  },
];

// ─── Type Config ──────────────────────────────────────────────────────────────
const typeConfig: Record<NotifType, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  match_result:              { label: 'Résultats',      icon: Swords,          color: 'text-red-600',     bg: 'bg-red-50',     border: 'border-red-200' },
  event_update:              { label: 'Événements',     icon: CalendarDays,    color: 'text-blue-600',    bg: 'bg-blue-50',    border: 'border-blue-200' },
  certification:             { label: 'Certifications', icon: Award,           color: 'text-yellow-600',  bg: 'bg-yellow-50',  border: 'border-yellow-200' },
  role_action:               { label: 'Rôles',          icon: Shield,          color: 'text-purple-600',  bg: 'bg-purple-50',  border: 'border-purple-200' },
  designation:               { label: 'Désignations',   icon: Target,          color: 'text-indigo-600',  bg: 'bg-indigo-50',  border: 'border-indigo-200' },
  formation:                 { label: 'Formations',     icon: Star,            color: 'text-teal-600',    bg: 'bg-teal-50',    border: 'border-teal-200' },
  competition:               { label: 'Compétitions',   icon: Trophy,          color: 'text-orange-600',  bg: 'bg-orange-50',  border: 'border-orange-200' },
  grade:                     { label: 'Grades',         icon: Star,            color: 'text-amber-600',   bg: 'bg-amber-50',   border: 'border-amber-200' },
  payment:                   { label: 'Paiements',      icon: CreditCard,      color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  score:                     { label: 'Scores',         icon: Target,          color: 'text-rose-600',    bg: 'bg-rose-50',    border: 'border-rose-200' },
  training_assignment:       { label: 'Entraînement',   icon: Activity,        color: 'text-cyan-600',    bg: 'bg-cyan-50',    border: 'border-cyan-200' },
  performance_alert:         { label: 'Performance',    icon: TrendingUp,      color: 'text-amber-600',   bg: 'bg-amber-50',   border: 'border-amber-200' },
  registration_confirmation: { label: 'Inscription',    icon: ClipboardCheck,  color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  check_in_reminder:         { label: 'Pointage',       icon: AlarmClock,      color: 'text-violet-600',  bg: 'bg-violet-50',  border: 'border-violet-200' },
};

const priorityConfig: Record<NotifPriority, { label: string; color: string; dot: string; badge: string; icon: React.ElementType }> = {
  high:   { label: 'Urgent',  color: 'text-red-600',    dot: 'bg-red-500',    badge: 'bg-red-50 text-red-700 border-red-200',    icon: AlertCircle },
  medium: { label: 'Normal',  color: 'text-orange-500', dot: 'bg-orange-400', badge: 'bg-orange-50 text-orange-700 border-orange-200', icon: Info },
  low:    { label: 'Info',    color: 'text-green-600',  dot: 'bg-green-500',  badge: 'bg-green-50 text-green-700 border-green-200',  icon: CheckCircle2 },
};

const actionConfig: Record<ActionType, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  approved:  { label: 'Approuvé',   icon: ThumbsUp,       color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  rejected:  { label: 'Refusé',     icon: ThumbsDown,     color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200' },
  flagged:   { label: 'Signalé',    icon: Flag,           color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200' },
  escalated: { label: 'Escaladé',   icon: ArrowUpCircle,  color: 'text-violet-700',  bg: 'bg-violet-50',  border: 'border-violet-200' },
  noted:     { label: 'Noté',       icon: MessageSquare,  color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200' },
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
    roleTarget:  row.role_target as string | null,
    sourceType:  row.source_type as string | null,
    sourceId:    row.source_id as string | null,
    createdAt:   row.created_at as string,
  };
}

function mapActionRow(row: Record<string, unknown>): NotifAction {
  return {
    id:             row.id as string,
    notificationId: row.notification_id as string,
    staffId:        row.staff_id as string,
    actionType:     row.action_type as ActionType,
    actionNote:     row.action_note as string | null,
    sourceCategory: row.source_category as string,
    createdAt:      row.created_at as string,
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

function getStreamForNotif(n: Notification): AlertCategory {
  for (const s of streamConfigs) {
    if (s.types.includes(n.type)) return s.key;
    if (n.sourceType && s.sourceTypes.includes(n.sourceType)) return s.key;
  }
  return 'competitions';
}

// ─── Action Modal ─────────────────────────────────────────────────────────────
interface ActionModalProps {
  notif: Notification;
  onClose: () => void;
  onSubmit: (actionType: ActionType, note: string) => Promise<void>;
}

function ActionModal({ notif, onClose, onSubmit }: ActionModalProps) {
  const [selectedAction, setSelectedAction] = useState<ActionType>('approved');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setSubmitting(true);
    await onSubmit(selectedAction, note);
    setSubmitting(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-5 border-b border-gray-100">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-gray-900">Action sur l'alerte</h3>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
              <X size={18} />
            </button>
          </div>
          <p className="text-xs text-gray-500 mt-1 line-clamp-2">{notif.title}</p>
        </div>

        <div className="p-5 space-y-4">
          {/* Action type selector */}
          <div>
            <p className="text-xs font-semibold text-gray-700 mb-2">Type d'action</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(Object.entries(actionConfig) as [ActionType, typeof actionConfig[ActionType]][]).map(([key, cfg]) => {
                const ActionIcon = cfg.icon;
                return (
                  <button
                    key={key}
                    onClick={() => setSelectedAction(key)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-all ${
                      selectedAction === key
                        ? `${cfg.bg} ${cfg.color} ${cfg.border} ring-2 ring-offset-1 ring-current`
                        : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <ActionIcon size={14} />
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Note */}
          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1.5">
              Note (optionnel)
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ajoutez une note ou un commentaire…"
              rows={3}
              className="w-full text-sm border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-400 resize-none"
            />
          </div>
        </div>

        <div className="p-5 border-t border-gray-100 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 text-sm font-medium text-gray-700 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-primary-600 rounded-xl hover:bg-primary-700 transition-colors disabled:opacity-60"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
            Confirmer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Alert Card ───────────────────────────────────────────────────────────────
interface AlertCardProps {
  notif: Notification;
  actions: NotifAction[];
  isSelected: boolean;
  isNew: boolean;
  onOpen: (n: Notification) => void;
  onMarkRead: (id: string) => void;
  onArchive: (id: string) => void;
  onAction: (n: Notification) => void;
}

function AlertCard({ notif, actions, isSelected, isNew, onOpen, onMarkRead, onArchive, onAction }: AlertCardProps) {
  const cfg = typeConfig[notif.type] ?? typeConfig['event_update'];
  const NIcon = cfg.icon;
  const pCfg = priorityConfig[notif.priority];
  const PIcon = pCfg.icon;
  const latestAction = actions.find((a) => a.notificationId === notif.id);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      className={`group relative bg-white rounded-2xl border transition-all cursor-pointer ${
        isNew
          ? 'ring-2 ring-primary-400 border-primary-300 shadow-md'
          : isSelected
          ? 'border-primary-400 shadow-md ring-1 ring-primary-200'
          : 'border-gray-200 hover:border-gray-300 hover:shadow-sm'
      } ${!notif.isRead ? 'border-l-4 border-l-primary-500' : ''}`}
      onClick={() => onOpen(notif)}
    >
      <div className="p-3 sm:p-4">
        <div className="flex items-start gap-2 sm:gap-3">
          {/* Unread indicator */}
          <div className="mt-1.5 flex-shrink-0">
            {!notif.isRead
              ? <span className="w-2.5 h-2.5 rounded-full bg-primary-500 block" />
              : <span className="w-2.5 h-2.5 rounded-full bg-transparent block" />
            }
          </div>

          {/* Icon */}
          <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${cfg.bg} border ${cfg.border}`}>
            <NIcon size={16} className={cfg.color} />
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                <span className={`text-xs font-semibold px-1.5 sm:px-2 py-0.5 rounded-full border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                  {cfg.label}
                </span>
                <span className={`flex items-center gap-0.5 text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded-full border ${pCfg.badge}`}>
                  <PIcon size={9} />
                  {pCfg.label}
                </span>
                {isNew && (
                  <span className="text-xs font-bold text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded-full border border-primary-200 animate-pulse">
                    Nouveau
                  </span>
                )}
                {latestAction && (
                  <span className={`flex items-center gap-0.5 text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded-full border ${actionConfig[latestAction.actionType].bg} ${actionConfig[latestAction.actionType].color} ${actionConfig[latestAction.actionType].border}`}>
                    {React.createElement(actionConfig[latestAction.actionType].icon, { size: 9 })}
                    {actionConfig[latestAction.actionType].label}
                  </span>
                )}
              </div>
              <span className="text-xs text-gray-400 whitespace-nowrap flex items-center gap-1 flex-shrink-0">
                <Clock size={11} />
                {timeAgo(notif.createdAt)}
              </span>
            </div>

            <p className={`text-sm mt-1.5 leading-snug ${!notif.isRead ? 'font-semibold text-gray-900' : 'font-medium text-gray-700'}`}>
              {notif.title}
            </p>
            <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{notif.message}</p>
          </div>

          {/* Actions menu */}
          <div className="flex-shrink-0 relative" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors sm:opacity-0 sm:group-hover:opacity-100"
            >
              <MoreHorizontal size={16} />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-8 z-20 bg-white rounded-xl border border-gray-200 shadow-lg py-1 min-w-[160px]">
                <button
                  onClick={() => { onAction(notif); setMenuOpen(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-2 text-xs text-gray-700 hover:bg-gray-50 min-h-[40px] sm:min-h-0"
                >
                  <Zap size={13} className="text-primary-600" /> Actionner
                </button>
                {!notif.isRead && (
                  <button
                    onClick={() => { onMarkRead(notif.id); setMenuOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-2 text-xs text-gray-700 hover:bg-gray-50 min-h-[40px] sm:min-h-0"
                  >
                    <Check size={13} className="text-emerald-600" /> Marquer comme lu
                  </button>
                )}
                <button
                  onClick={() => { onArchive(notif.id); setMenuOpen(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-2 text-xs text-gray-700 hover:bg-gray-50 min-h-[40px] sm:min-h-0"
                >
                  <Archive size={13} className="text-gray-500" /> Archiver
                </button>
                {notif.actionUrl && (
                  <a
                    href={notif.actionUrl}
                    className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-2 text-xs text-gray-700 hover:bg-gray-50 min-h-[40px] sm:min-h-0"
                  >
                    <ChevronRight size={13} className="text-blue-600" /> {notif.actionLabel ?? 'Voir'}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Quick action bar for high priority unread */}
        {notif.priority === 'high' && !notif.isRead && !latestAction && (
          <div className="mt-3 flex items-center gap-2 pt-3 border-t border-gray-100" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => onAction(notif)}
              className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold bg-primary-600 text-white rounded-lg hover:bg-primary-700 active:scale-95 transition-all min-h-[40px] sm:min-h-0"
            >
              <Zap size={12} /> Actionner
            </button>
            {notif.actionUrl && (
              <a
                href={notif.actionUrl}
                className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 active:scale-95 transition-all min-h-[40px] sm:min-h-0"
              >
                <ChevronRight size={12} /> {notif.actionLabel ?? 'Voir'}
              </a>
            )}
            <button
              onClick={() => onMarkRead(notif.id)}
              className="ml-auto flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium bg-white border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50 active:scale-95 transition-all min-h-[40px] sm:min-h-0"
            >
              <Eye size={12} /> Lu
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Stream Panel ─────────────────────────────────────────────────────────────
interface StreamPanelProps {
  stream: StreamConfig;
  notifications: Notification[];
  actions: NotifAction[];
  priorityFilter: NotifPriority | 'all';
  onOpen: (n: Notification) => void;
  onMarkRead: (id: string) => void;
  onArchive: (id: string) => void;
  onAction: (n: Notification) => void;
  selectedId?: string;
  newIds: Set<string>;
}

function StreamPanel({ stream, notifications, actions, priorityFilter, onOpen, onMarkRead, onArchive, onAction, selectedId, newIds }: StreamPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const StreamIcon = stream.icon;

  const relevant = notifications.filter((n) => {
    if (n.isDismissed) return false;
    const matchType = stream.types.includes(n.type);
    const matchSource = n.sourceType ? stream.sourceTypes.includes(n.sourceType) : false;
    if (!matchType && !matchSource) return false;
    if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;
    return true;
  });

  const unread = relevant.filter((n) => !n.isRead).length;
  const urgent = relevant.filter((n) => n.priority === 'high' && !n.isRead).length;
  const actioned = relevant.filter((n) => actions.some((a) => a.notificationId === n.id)).length;

  return (
    <div className={`bg-white rounded-2xl border ${stream.border} shadow-sm overflow-hidden`}>
      {/* Stream Header */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full text-left"
      >
        <div className={`bg-gradient-to-r ${stream.headerGradient} p-3 sm:p-4`}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
              <StreamIcon size={18} className="text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-white">{stream.label}</span>
                {unread > 0 && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-white/20 text-white border border-white/30">
                    {unread} non lu{unread > 1 ? 'es' : 'e'}
                  </span>
                )}
                {urgent > 0 && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-500/80 text-white border border-red-400/50 flex items-center gap-1">
                    <AlertCircle size={9} /> {urgent} urgent{urgent > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <p className="text-xs text-white/70 mt-0.5 hidden sm:block">{stream.sublabel}</p>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
              <div className="text-right">
                <p className="text-base sm:text-lg font-bold text-white">{relevant.length}</p>
                <p className="text-xs text-white/60 hidden sm:block">alertes</p>
              </div>
              {expanded ? <ChevronUp size={16} className="text-white/70" /> : <ChevronDown size={16} className="text-white/70" />}
            </div>
          </div>

          {/* Stream KPIs */}
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[
              { label: 'Non lues', value: unread, color: 'bg-white/20' },
              { label: 'Urgentes', value: urgent, color: 'bg-red-500/30' },
              { label: 'Actionnées', value: actioned, color: 'bg-emerald-500/30' },
            ].map(({ label, value, color }) => (
              <div key={label} className={`${color} rounded-xl px-2 sm:px-3 py-2 text-center border border-white/20`}>
                <p className="text-sm font-bold text-white">{value}</p>
                <p className="text-xs text-white/70">{label}</p>
              </div>
            ))}
          </div>

          {/* Quick links */}
          <div className="flex gap-2 mt-3 flex-wrap">
            {stream.actionLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => e.stopPropagation()}
                className="flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white bg-white/10 hover:bg-white/20 px-2.5 py-1.5 sm:py-1 rounded-lg border border-white/20 transition-colors min-h-[36px] sm:min-h-0"
              >
                <ChevronRight size={11} />
                {link.label}
              </a>
            ))}
          </div>
        </div>
      </button>

      {/* Stream Body */}
      {expanded && (
        <div className={`border-t ${stream.border}`}>
          {relevant.length === 0 ? (
            <div className="p-8 text-center">
              <div className={`w-12 h-12 rounded-xl ${stream.bg} flex items-center justify-center mx-auto mb-3`}>
                <StreamIcon size={20} className={stream.color} />
              </div>
              <p className="text-sm font-medium text-gray-600">Aucune alerte</p>
              <p className="text-xs text-gray-400 mt-0.5">Tout est à jour dans ce flux</p>
            </div>
          ) : (
            <div className="p-2 sm:p-3 space-y-2">
              {relevant.map((n) => (
                <AlertCard
                  key={n.id}
                  notif={n}
                  actions={actions}
                  isSelected={selectedId === n.id}
                  isNew={newIds.has(n.id)}
                  onOpen={onOpen}
                  onMarkRead={onMarkRead}
                  onArchive={onArchive}
                  onAction={onAction}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Detail Panel ─────────────────────────────────────────────────────────────
interface DetailPanelProps {
  notif: Notification | null;
  actions: NotifAction[];
  onClose: () => void;
  onAction: (n: Notification) => void;
  onArchive: (id: string) => void;
  onMarkRead: (id: string) => void;
}

function DetailPanel({ notif, actions, onClose, onAction, onArchive, onMarkRead }: DetailPanelProps) {
  if (!notif) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-10 text-center sticky top-4">
        <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-4">
          <Bell size={28} className="text-gray-300" />
        </div>
        <p className="text-sm font-semibold text-gray-600">Sélectionnez une alerte</p>
        <p className="text-xs text-gray-400 mt-1">Le détail et les actions disponibles s'afficheront ici</p>
      </div>
    );
  }

  const cfg = typeConfig[notif.type] ?? typeConfig['event_update'];
  const DetailIcon = cfg.icon;
  const pCfg = priorityConfig[notif.priority];
  const PIcon = pCfg.icon;
  const notifActions = actions.filter((a) => a.notificationId === notif.id);
  const stream = streamConfigs.find((s) => s.key === getStreamForNotif(notif));

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm sticky top-4 overflow-hidden">
      {/* Header */}
      <div className={`bg-gradient-to-r ${stream?.headerGradient ?? 'from-gray-600 to-gray-700'} p-4`}>
        <div className="flex items-center justify-between mb-3">
          <button
            onClick={onClose}
            className="lg:hidden flex items-center gap-1.5 text-sm text-white/80 hover:text-white"
          >
            <ChevronRight size={16} className="rotate-180" />
            Retour
          </button>
          <div className="flex items-center gap-2 ml-auto">
            {!notif.isRead && (
              <button
                onClick={() => onMarkRead(notif.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/20 text-white rounded-lg hover:bg-white/30 transition-colors"
              >
                <EyeOff size={12} /> Marquer lu
              </button>
            )}
            <button
              onClick={() => onArchive(notif.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/20 text-white rounded-lg hover:bg-white/30 transition-colors"
            >
              <Archive size={12} /> Archiver
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap mb-2">
          <span className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-white/20 text-white border border-white/30`}>
            <DetailIcon size={12} />
            {cfg.label}
          </span>
          <span className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-white/20 text-white border border-white/30`}>
            <PIcon size={12} />
            {pCfg.label}
          </span>
        </div>
        <h2 className="text-sm font-bold text-white leading-snug">{notif.title}</h2>
        <p className="text-xs text-white/60 mt-1 flex items-center gap-1">
          <Clock size={11} />
          {timeAgo(notif.createdAt)}
        </p>
      </div>

      {/* Body */}
      <div className="p-4 space-y-4">
        <p className="text-sm text-gray-700 leading-relaxed">{notif.message}</p>

        {notif.sourceType && (
          <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-xl border border-gray-200">
            <Info size={14} className="text-gray-500 flex-shrink-0" />
            <div>
              <p className="text-xs font-semibold text-gray-600">Source</p>
              <p className="text-xs text-gray-500 capitalize">{notif.sourceType.replace(/_/g, ' ')}</p>
            </div>
          </div>
        )}

        {/* Action CTA */}
        <button
          onClick={() => onAction(notif)}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-primary-600 text-white text-sm font-semibold rounded-xl hover:bg-primary-700 transition-colors"
        >
          <Zap size={16} />
          Actionner cette alerte
        </button>

        {notif.actionUrl && (
          <a
            href={notif.actionUrl}
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-gray-100 text-gray-700 text-sm font-medium rounded-xl hover:bg-gray-200 transition-colors"
          >
            {notif.actionLabel ?? 'Voir les détails'}
            <ChevronRight size={15} />
          </a>
        )}

        {/* Action history */}
        {notifActions.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
              <Activity size={13} className="text-primary-600" />
              Historique des actions ({notifActions.length})
            </p>
            <div className="space-y-2">
              {notifActions.map((a) => {
                const aCfg = actionConfig[a.actionType];
                const AIcon = aCfg.icon;
                return (
                  <div key={a.id} className={`flex items-start gap-2 p-2.5 rounded-xl border ${aCfg.bg} ${aCfg.border}`}>
                    <AIcon size={14} className={aCfg.color} />
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs font-semibold ${aCfg.color}`}>{aCfg.label}</p>
                      {a.actionNote && <p className="text-xs text-gray-600 mt-0.5">{a.actionNote}</p>}
                      <p className="text-xs text-gray-400 mt-0.5">{timeAgo(a.createdAt)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function FederationNotificationHubPage() {
  const supabase = createClient();
  const { user, role, loading: authLoading } = useAuth();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notifActions, setNotifActions] = useState<NotifAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('streams');
  const [activeStream, setActiveStream] = useState<AlertCategory>('all');
  const [priorityFilter, setPriorityFilter] = useState<NotifPriority | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'read' | 'actioned'>('all');
  const [search, setSearch] = useState('');
  const [selectedNotif, setSelectedNotif] = useState<Notification | null>(null);
  const [actionTarget, setActionTarget] = useState<Notification | null>(null);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [newNotifIds, setNewNotifIds] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerPulse = useCallback(() => {
    setRealtimePulse(true);
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setRealtimePulse(false), 3000);
  }, []);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [notifRes, actionsRes] = await Promise.all([
      supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('federation_notification_actions')
        .select('*')
        .eq('staff_id', user.id)
        .order('created_at', { ascending: false })
        .limit(200),
    ]);
    if (!notifRes.error && notifRes.data) setNotifications(notifRes.data.map(mapRow));
    if (!actionsRes.error && actionsRes.data) setNotifActions(actionsRes.data.map(mapActionRow));
    setLoading(false);
  }, [user, supabase]);

  useEffect(() => {
    if (!authLoading && user) fetchData();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, fetchData]);

  // ── Real-time ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;

    // Track how many channels are SUBSCRIBED
    let subscribedCount = 0;
    const TOTAL_CHANNELS = 9;
    const onChannelStatus = (status: string) => {
      if (status === 'SUBSCRIBED') {
        subscribedCount = Math.min(subscribedCount + 1, TOTAL_CHANNELS);
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        subscribedCount = Math.max(subscribedCount - 1, 0);
      }
      setRealtimeConnected(subscribedCount > 0);
    };

    // 1. Notifications for this user (INSERT / UPDATE / DELETE)
    const notifChannel = supabase
      .channel(`fed_hub_notifs:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        triggerPulse();
        if (payload.eventType === 'INSERT') {
          const newN = mapRow(payload.new as Record<string, unknown>);
          setNotifications((prev) => [newN, ...prev]);
          setNewNotifIds((prev) => {
            const next = new Set(prev);
            next.add(newN.id);
            setTimeout(() => setNewNotifIds((p) => { const n2 = new Set(p); n2.delete(newN.id); return n2; }), 6000);
            return next;
          });
        } else if (payload.eventType === 'UPDATE') {
          const updated = mapRow(payload.new as Record<string, unknown>);
          setNotifications((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
          setSelectedNotif((prev) => (prev?.id === updated.id ? updated : prev));
        } else if (payload.eventType === 'DELETE') {
          const deletedId = (payload.old as Record<string, unknown>).id as string;
          setNotifications((prev) => prev.filter((n) => n.id !== deletedId));
          setSelectedNotif((prev) => (prev?.id === deletedId ? null : prev));
        }
      })
      .subscribe(onChannelStatus);

    // 2. Staff actions inserted by this user
    const actionsChannel = supabase
      .channel(`fed_hub_actions:${user.id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'federation_notification_actions',
        filter: `staff_id=eq.${user.id}`,
      }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        const newAction = mapActionRow(payload.new as Record<string, unknown>);
        setNotifActions((prev) => [newAction, ...prev]);
      })
      .subscribe(onChannelStatus);

    // 3. Competitions table — any change triggers a data refresh
    const compChannel = supabase
      .channel('fed_hub_competitions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competitions' }, () => {
        triggerPulse();
        fetchData();
      })
      .subscribe(onChannelStatus);

    // 4. Competition entry payments
    const paymentChannel = supabase
      .channel('fed_hub_payments')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_entry_payments' }, () => {
        triggerPulse();
        fetchData();
      })
      .subscribe(onChannelStatus);

    // 5. Event registrations for this user
    const regChannel = supabase
      .channel(`fed_hub_registrations:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'event_registrations',
        filter: `user_id=eq.${user.id}`,
      }, () => {
        triggerPulse();
        fetchData();
      })
      .subscribe(onChannelStatus);

    // 6. Bracket approval requests
    const bracketChannel = supabase
      .channel('fed_hub_brackets')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_approval_requests' }, () => {
        triggerPulse();
        fetchData();
      })
      .subscribe(onChannelStatus);

    // 7. Public athlete portal submissions (competition_public_entries)
    const publicEntriesChannel = supabase
      .channel('fed_hub_public_entries')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_public_entries' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        triggerPulse();
        // On INSERT: optimistically surface a new-entry pulse, then refresh for the notification
        if (payload.eventType === 'INSERT') {
          // Delay slightly to allow DB trigger to insert the notification first
          setTimeout(() => fetchData(), 800);
        } else {
          fetchData();
        }
      })
      .subscribe(onChannelStatus);

    // 8. Grade passage submissions
    const gradeChannel = supabase
      .channel('fed_hub_grades')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'grade_passages' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        triggerPulse();
        if (payload.eventType === 'INSERT') {
          setTimeout(() => fetchData(), 800);
        } else {
          fetchData();
        }
      })
      .subscribe(onChannelStatus);

    // 9. Participation fees
    const feesChannel = supabase
      .channel('fed_hub_fees')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'participation_fees' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        triggerPulse();
        if (payload.eventType === 'INSERT') {
          setTimeout(() => fetchData(), 800);
        } else {
          fetchData();
        }
      })
      .subscribe(onChannelStatus);

    return () => {
      supabase.removeChannel(notifChannel);
      supabase.removeChannel(actionsChannel);
      supabase.removeChannel(compChannel);
      supabase.removeChannel(paymentChannel);
      supabase.removeChannel(regChannel);
      supabase.removeChannel(bracketChannel);
      supabase.removeChannel(publicEntriesChannel);
      supabase.removeChannel(gradeChannel);
      supabase.removeChannel(feesChannel);
    };
  }, [user, supabase, fetchData, triggerPulse]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const markRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  }, [supabase]);

  const archiveNotif = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isDismissed: true } : n)));
    if (selectedNotif?.id === id) setSelectedNotif(null);
    await supabase.from('notifications').update({ is_dismissed: true }).eq('id', id);
  }, [supabase, selectedNotif]);

  const openNotif = useCallback((n: Notification) => {
    setSelectedNotif(n);
    if (!n.isRead) markRead(n.id);
  }, [markRead]);

  const submitAction = useCallback(async (actionType: ActionType, note: string) => {
    if (!actionTarget || !user) return;
    const category = getStreamForNotif(actionTarget);
    const { data } = await supabase
      .from('federation_notification_actions')
      .insert({
        notification_id: actionTarget.id,
        staff_id: user.id,
        action_type: actionType,
        action_note: note || null,
        source_category: category,
      })
      .select()
      .single();
    if (data) {
      setNotifActions((prev) => [mapActionRow(data as Record<string, unknown>), ...prev]);
    }
    if (!actionTarget.isRead) markRead(actionTarget.id);
  }, [actionTarget, user, supabase, markRead]);

  // ── Filtering ──────────────────────────────────────────────────────────────
  const actionedIds = new Set(notifActions.map((a) => a.notificationId));

  const filteredNotifs = notifications.filter((n) => {
    if (n.isDismissed && viewMode !== 'actioned') return false;
    if (viewMode === 'actioned' && !actionedIds.has(n.id)) return false;

    if (activeStream !== 'all') {
      const stream = streamConfigs.find((s) => s.key === activeStream);
      if (stream) {
        const matchType = stream.types.includes(n.type);
        const matchSource = n.sourceType ? stream.sourceTypes.includes(n.sourceType) : false;
        if (!matchType && !matchSource) return false;
      }
    }

    if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;

    if (statusFilter === 'unread' && n.isRead) return false;
    if (statusFilter === 'read' && !n.isRead) return false;
    if (statusFilter === 'actioned' && !actionedIds.has(n.id)) return false;

    if (search) {
      const q = search.toLowerCase();
      if (!n.title.toLowerCase().includes(q) && !n.message.toLowerCase().includes(q)) return false;
    }

    return true;
  });

  const markAllRead = async () => {
    if (!user) return;
    const unreadIds = filteredNotifs.filter((n) => !n.isRead).map((n) => n.id);
    if (!unreadIds.length) return;
    setNotifications((prev) => prev.map((n) => (unreadIds.includes(n.id) ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
  };

  // ── Stats ──────────────────────────────────────────────────────────────────
  const unreadCount = notifications.filter((n) => !n.isRead && !n.isDismissed).length;
  const urgentCount = notifications.filter((n) => n.priority === 'high' && !n.isRead && !n.isDismissed).length;
  const actionedCount = actionedIds.size;

  const streamCounts = streamConfigs.reduce<Record<AlertCategory, { total: number; unread: number; urgent: number }>>((acc, s) => {
    const sNotifs = notifications.filter((n) => {
      if (n.isDismissed) return false;
      return s.types.includes(n.type) || (n.sourceType ? s.sourceTypes.includes(n.sourceType) : false);
    });
    acc[s.key] = {
      total: sNotifs.length,
      unread: sNotifs.filter((n) => !n.isRead).length,
      urgent: sNotifs.filter((n) => n.priority === 'high' && !n.isRead).length,
    };
    return acc;
  }, {} as Record<AlertCategory, { total: number; unread: number; urgent: number }>);

  const isFederationStaff = role === 'federation' || role === 'ligue';

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-primary-900 text-white">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="relative flex-shrink-0">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/20">
                  <Bell size={24} className="text-white" />
                </div>
                {realtimePulse && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-primary-400 rounded-full animate-ping" />
                )}
                {urgentCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full text-xs font-bold flex items-center justify-center text-white">
                    {urgentCount > 9 ? '9+' : urgentCount}
                  </span>
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg sm:text-2xl font-bold tracking-tight">Hub Alertes Fédération</h1>
                  <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${
                    realtimeConnected
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' :'bg-gray-500/20 text-gray-300 border-gray-500/30'
                  }`}>
                    {realtimeConnected
                      ? <><Wifi size={10} className="animate-pulse" /> Temps réel</>
                      : <><WifiOff size={10} /> Hors ligne</>
                    }
                  </span>
                  {realtimePulse && (
                    <span className="flex items-center gap-1 text-xs bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 px-2 py-0.5 rounded-full">
                      <Activity size={10} className="animate-pulse" />
                      Mise à jour
                    </span>
                  )}
                </div>
                <p className="text-white/60 text-xs sm:text-sm mt-0.5">
                  Compétitions · Paiements · Soumissions Athlètes
                </p>
              </div>
            </div>

            {/* Global KPIs */}
            <div className="flex flex-wrap gap-2">
              {[
                { icon: Bell,         value: unreadCount,   label: 'Non lues',   color: 'text-primary-300' },
                { icon: AlertCircle,  value: urgentCount,   label: 'Urgentes',   color: 'text-red-300' },
                { icon: CheckCircle2, value: actionedCount, label: 'Actionnées', color: 'text-emerald-300' },
                { icon: TrendingUp,   value: notifications.filter((n) => !n.isDismissed).length, label: 'Total', color: 'text-white/60' },
              ].map(({ icon: KpiIcon, value, label, color }) => (
                <div key={label} className="flex items-center gap-1.5 sm:gap-2 bg-white/10 rounded-xl px-2.5 sm:px-3 py-2 border border-white/20">
                  {React.createElement(KpiIcon, { size: 14, className: color })}
                  <span className="text-sm font-bold text-white">{value}</span>
                  <span className="text-xs text-white/50 hidden sm:inline">{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* View Mode Tabs */}
          <div className="flex gap-1.5 sm:gap-2 mt-5 sm:mt-6 overflow-x-auto pb-1">
            {[
              { key: 'streams' as ViewMode, label: 'Flux', icon: LayoutGrid },
              { key: 'inbox' as ViewMode,   label: 'Boîte de réception', icon: Inbox },
              { key: 'actioned' as ViewMode, label: 'Actionnées', icon: CheckCheck },
            ].map(({ key, label, icon: TabIcon }) => (
              <button
                key={key}
                onClick={() => setViewMode(key)}
                className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap transition-all min-h-[44px] sm:min-h-0 ${
                  viewMode === key
                    ? 'bg-white text-slate-900 shadow-md'
                    : 'bg-white/10 text-white/80 hover:bg-white/20 border border-white/20'
                }`}
              >
                {React.createElement(TabIcon, { size: 14 })}
                {label}
                {key === 'inbox' && unreadCount > 0 && (
                  <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${viewMode === key ? 'bg-red-500 text-white' : 'bg-white/20 text-white'}`}>
                    {unreadCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">

        {/* Access guard */}
        {!authLoading && !isFederationStaff && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center mb-6">
            <Shield size={32} className="mx-auto text-amber-400 mb-3" />
            <p className="text-sm font-semibold text-amber-800">Accès réservé au staff fédéral</p>
            <p className="text-xs text-amber-600 mt-1">Ce hub est dédié aux membres du staff de la fédération et des ligues.</p>
          </div>
        )}

        {/* ── STREAMS VIEW ──────────────────────────────────────────────── */}
        {viewMode === 'streams' && (
          <div className="flex flex-col lg:flex-row gap-4 sm:gap-6">
            {/* Left: Streams */}
            <div className={`flex-1 min-w-0 space-y-3 sm:space-y-4 ${selectedNotif ? 'hidden lg:block' : ''}`}>

              {/* Stream filter tabs */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-3 sm:p-4">
                <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                  <button
                    onClick={fetchData}
                    className="p-2.5 sm:p-2 rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors min-h-[44px] sm:min-h-0 min-w-[44px] sm:min-w-0 flex items-center justify-center"
                    title="Actualiser"
                  >
                    <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                  </button>

                  {/* Stream selector */}
                  <div className="flex gap-1.5 flex-wrap flex-1 overflow-x-auto">
                    <button
                      onClick={() => setActiveStream('all')}
                      className={`flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium border transition-all whitespace-nowrap min-h-[40px] sm:min-h-0 ${
                        activeStream === 'all' ?'bg-slate-800 text-white border-slate-800' :'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      <LayoutGrid size={12} />
                      Tous
                    </button>
                    {streamConfigs.map((s) => {
                      const SIcon = s.icon;
                      const counts = streamCounts[s.key];
                      return (
                        <button
                          key={s.key}
                          onClick={() => setActiveStream(s.key)}
                          className={`flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium border transition-all whitespace-nowrap min-h-[40px] sm:min-h-0 ${
                            activeStream === s.key
                              ? `${s.bg} ${s.color} ${s.border}`
                              : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                          }`}
                        >
                          <SIcon size={12} />
                          {s.label}
                          {counts.unread > 0 && (
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeStream === s.key ? 'bg-white/60' : 'bg-gray-100'}`}>
                              {counts.unread}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Priority filter */}
                  <select
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value as NotifPriority | 'all')}
                    className="text-xs border border-gray-200 rounded-xl px-3 py-2.5 sm:py-2 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500/30 min-h-[44px] sm:min-h-0"
                  >
                    <option value="all">Toutes priorités</option>
                    <option value="high">Urgent</option>
                    <option value="medium">Normal</option>
                    <option value="low">Info</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <Loader2 size={28} className="mx-auto text-gray-300 animate-spin mb-3" />
                  <p className="text-sm text-gray-500">Chargement des alertes…</p>
                </div>
              ) : !user ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <Shield size={32} className="mx-auto text-gray-300 mb-3" />
                  <p className="text-sm text-gray-500">Connectez-vous pour accéder au hub.</p>
                </div>
              ) : (
                streamConfigs
                  .filter((s) => activeStream === 'all' || activeStream === s.key)
                  .map((s) => (
                    <StreamPanel
                      key={s.key}
                      stream={s}
                      notifications={notifications}
                      actions={notifActions}
                      priorityFilter={priorityFilter}
                      onOpen={openNotif}
                      onMarkRead={markRead}
                      onArchive={archiveNotif}
                      onAction={setActionTarget}
                      selectedId={selectedNotif?.id}
                      newIds={newNotifIds}
                    />
                  ))
              )}
            </div>

            {/* Right: Detail + Real-time sources */}
            <div className={`w-full lg:w-96 flex-shrink-0 space-y-4 ${selectedNotif ? '' : 'hidden lg:block'}`}>
              <DetailPanel
                notif={selectedNotif}
                actions={notifActions}
                onClose={() => setSelectedNotif(null)}
                onAction={setActionTarget}
                onArchive={archiveNotif}
                onMarkRead={markRead}
              />

              {/* Real-time sources */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Activity size={14} className="text-emerald-600" />
                  <p className="text-xs font-semibold text-gray-700">Sources temps réel</p>
                  <span className={`ml-auto w-2 h-2 rounded-full ${realtimeConnected ? 'bg-emerald-400 animate-pulse' : 'bg-gray-300'}`} />
                </div>
                <div className="space-y-2">
                  {[
                    { icon: Trophy,         label: 'Compétitions & tableaux',       color: 'text-orange-600',  bg: 'bg-orange-50',  connected: realtimeConnected },
                    { icon: CreditCard,     label: 'Paiements & frais',             color: 'text-blue-600',    bg: 'bg-blue-50',    connected: realtimeConnected },
                    { icon: ClipboardCheck, label: 'Inscriptions portail athlète',  color: 'text-emerald-600', bg: 'bg-emerald-50', connected: realtimeConnected },
                    { icon: Users,          label: 'Soumissions & dossiers',        color: 'text-teal-600',    bg: 'bg-teal-50',    connected: realtimeConnected },
                    { icon: Star,           label: 'Passages de grade',             color: 'text-amber-600',   bg: 'bg-amber-50',   connected: realtimeConnected },
                    { icon: AlarmClock,     label: 'Pointage & présences',          color: 'text-violet-600',  bg: 'bg-violet-50',  connected: realtimeConnected },
                    { icon: Megaphone,      label: 'Annonces fédérales',            color: 'text-rose-600',    bg: 'bg-rose-50',    connected: realtimeConnected },
                  ].map(({ icon: SrcIcon, label, color, bg, connected }) => (
                    <div key={label} className="flex items-center gap-2">
                      <div className={`w-6 h-6 rounded-lg flex items-center justify-center ${bg}`}>
                        {React.createElement(SrcIcon, { size: 12, className: color })}
                      </div>
                      <span className="text-xs text-gray-600">{label}</span>
                      <span className={`ml-auto w-2 h-2 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-gray-300'}`} />
                    </div>
                  ))}
                </div>
              </div>

              {/* Stream summary */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
                <p className="text-xs font-semibold text-gray-700 mb-3 flex items-center gap-1.5">
                  <SlidersHorizontal size={13} className="text-primary-600" />
                  Résumé par flux
                </p>
                <div className="space-y-2">
                  {streamConfigs.map((s) => {
                    const SIcon = s.icon;
                    const counts = streamCounts[s.key];
                    return (
                      <div key={s.key} className={`flex items-center gap-2 p-2.5 rounded-xl border ${s.border} ${s.bg}`}>
                        <SIcon size={14} className={s.color} />
                        <span className={`text-xs font-medium ${s.color} flex-1`}>{s.label}</span>
                        <div className="flex items-center gap-2">
                          {counts.urgent > 0 && (
                            <span className="text-xs font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded-full border border-red-200">
                              {counts.urgent} urgent{counts.urgent > 1 ? 's' : ''}
                            </span>
                          )}
                          <span className={`text-xs font-bold ${s.color}`}>{counts.unread}/{counts.total}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── INBOX / ACTIONED VIEW ─────────────────────────────────────── */}
        {(viewMode === 'inbox' || viewMode === 'actioned') && (
          <div className="flex flex-col lg:flex-row gap-4 sm:gap-6">
            <div className={`flex-1 min-w-0 ${selectedNotif ? 'hidden lg:block' : ''}`}>

              {/* Toolbar */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm mb-4">
                <div className="p-3 sm:p-4 flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher une alerte…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 sm:py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-400 min-h-[44px] sm:min-h-0"
                    />
                    {search && (
                      <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => setShowFilters((v) => !v)}
                      className={`flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-medium rounded-xl border transition-colors min-h-[44px] sm:min-h-0 ${
                        showFilters ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      <Filter size={13} /> Filtres
                    </button>
                    <button
                      onClick={fetchData}
                      className="p-2.5 sm:p-2 rounded-xl border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 transition-colors min-h-[44px] sm:min-h-0 min-w-[44px] sm:min-w-0 flex items-center justify-center"
                    >
                      <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    </button>
                    {viewMode === 'inbox' && unreadCount > 0 && (
                      <button
                        onClick={markAllRead}
                        className="flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-medium bg-primary-50 text-primary-700 rounded-xl border border-primary-200 hover:bg-primary-100 active:scale-95 transition-all min-h-[44px] sm:min-h-0"
                      >
                        <CheckCheck size={13} /> Tout marquer lu
                      </button>
                    )}
                  </div>
                </div>

                {showFilters && (
                  <div className="px-3 sm:px-4 pb-3 sm:pb-4 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
                    <select
                      value={activeStream}
                      onChange={(e) => setActiveStream(e.target.value as AlertCategory)}
                      className="text-xs border border-gray-200 rounded-xl px-3 py-2.5 sm:py-2 bg-white text-gray-700 focus:outline-none min-h-[44px] sm:min-h-0"
                    >
                      <option value="all">Tous les flux</option>
                      {streamConfigs.map((s) => (
                        <option key={s.key} value={s.key}>{s.label}</option>
                      ))}
                    </select>
                    <select
                      value={priorityFilter}
                      onChange={(e) => setPriorityFilter(e.target.value as NotifPriority | 'all')}
                      className="text-xs border border-gray-200 rounded-xl px-3 py-2.5 sm:py-2 bg-white text-gray-700 focus:outline-none min-h-[44px] sm:min-h-0"
                    >
                      <option value="all">Toutes priorités</option>
                      <option value="high">Urgent</option>
                      <option value="medium">Normal</option>
                      <option value="low">Info</option>
                    </select>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                      className="text-xs border border-gray-200 rounded-xl px-3 py-2.5 sm:py-2 bg-white text-gray-700 focus:outline-none min-h-[44px] sm:min-h-0"
                    >
                      <option value="all">Tous statuts</option>
                      <option value="unread">Non lues</option>
                      <option value="read">Lues</option>
                      <option value="actioned">Actionnées</option>
                    </select>
                  </div>
                )}
              </div>

              {/* List */}
              <div className="space-y-2">
                {loading ? (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                    <Loader2 size={28} className="mx-auto text-gray-300 animate-spin mb-3" />
                    <p className="text-sm text-gray-500">Chargement…</p>
                  </div>
                ) : filteredNotifs.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                    <BellOff size={32} className="mx-auto text-gray-300 mb-3" />
                    <p className="text-sm font-medium text-gray-600">Aucune alerte</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {search ? 'Aucun résultat pour cette recherche.' : 'Vous êtes à jour !'}
                    </p>
                  </div>
                ) : (
                  filteredNotifs.map((n) => (
                    <AlertCard
                      key={n.id}
                      notif={n}
                      actions={notifActions}
                      isSelected={selectedNotif?.id === n.id}
                      isNew={newNotifIds.has(n.id)}
                      onOpen={openNotif}
                      onMarkRead={markRead}
                      onArchive={archiveNotif}
                      onAction={setActionTarget}
                    />
                  ))
                )}
              </div>
              {filteredNotifs.length > 0 && (
                <p className="text-center text-xs text-gray-400 mt-4">
                  {filteredNotifs.length} alerte{filteredNotifs.length > 1 ? 's' : ''} affichée{filteredNotifs.length > 1 ? 's' : ''}
                </p>
              )}
            </div>

            {/* Right: Detail */}
            <div className={`w-full lg:w-96 flex-shrink-0 ${selectedNotif ? '' : 'hidden lg:block'}`}>
              <DetailPanel
                notif={selectedNotif}
                actions={notifActions}
                onClose={() => setSelectedNotif(null)}
                onAction={setActionTarget}
                onArchive={archiveNotif}
                onMarkRead={markRead}
              />
            </div>
          </div>
        )}
      </div>

      {/* Action Modal */}
      {actionTarget && (
        <ActionModal
          notif={actionTarget}
          onClose={() => setActionTarget(null)}
          onSubmit={submitAction}
        />
      )}
    </div>
  );
}
