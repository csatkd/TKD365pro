'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { Bell, BellOff, CheckCheck, Check, Archive, ArchiveRestore, Search, X, Trophy, Swords, CalendarDays, UserCog, Shield, BookOpen, Star, Award, RefreshCw, Inbox, ChevronRight, Info, Users, Filter, Zap, Clock, LayoutGrid, TrendingUp, CreditCard, Target, Activity, Dumbbell, TrendingDown, ClipboardCheck, UserCheck, Megaphone, AlarmClock, ChevronDown, ChevronUp, CheckCircle2, AlertCircle, Loader2, Wifi, WifiOff,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type NotifType =
  | 'match_result' | 'event_update' | 'certification' | 'role_action'
  | 'designation' | 'formation' | 'competition' | 'grade' | 'payment' | 'score'
  | 'training_assignment' | 'performance_alert'
  | 'registration_confirmation' | 'check_in_reminder';

type NotifPriority = 'high' | 'medium' | 'low';
type ViewMode = 'hub' | 'inbox' | 'archived';
type StatusFilter = 'all' | 'unread' | 'read';
type HubCategory = 'registrations' | 'payments' | 'announcements' | 'checkins';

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

// ─── Category Config ──────────────────────────────────────────────────────────
interface HubCategoryConfig {
  key: HubCategory;
  label: string;
  sublabel: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  gradient: string;
  types: NotifType[];
  roleDescriptions: Partial<Record<FederationRole, string>>;
}

const hubCategories: HubCategoryConfig[] = [
  {
    key: 'registrations',
    label: 'Confirmations d\'Inscription',
    sublabel: 'Statut de vos inscriptions aux compétitions',
    icon: ClipboardCheck,
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    gradient: 'from-emerald-600 to-teal-600',
    types: ['competition', 'registration_confirmation', 'certification', 'grade'],
    roleDescriptions: {
      athlete: 'Confirmations d\'inscription aux compétitions, passages de grade, certifications',
      club: 'Inscriptions de vos athlètes, confirmations de dossiers club',
      coach: 'Inscriptions de vos athlètes, désignations officielles',
      federation: 'Nouvelles inscriptions reçues, dossiers en attente de validation',
      ligue: 'Inscriptions des clubs de votre ligue, validations en cours',
      arbitre: 'Désignations officielles, confirmations de mission',
      maitre: 'Passages de grade approuvés, certifications délivrées',
    },
  },
  {
    key: 'payments',
    label: 'Statuts de Paiement',
    sublabel: 'Suivi des paiements et transactions',
    icon: CreditCard,
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    gradient: 'from-blue-600 to-indigo-600',
    types: ['payment'],
    roleDescriptions: {
      athlete: 'Confirmations de paiement, remboursements, paiements en attente',
      club: 'Paiements des inscriptions de votre club, frais de participation',
      coach: 'Statuts des paiements liés à vos athlètes',
      federation: 'Paiements reçus, en attente de vérification, réconciliation',
      ligue: 'Vue d\'ensemble des paiements de votre ligue',
      arbitre: 'Indemnités et frais de déplacement',
      maitre: 'Frais de passage de grade, paiements reçus',
    },
  },
  {
    key: 'announcements',
    label: 'Annonces Compétitions',
    sublabel: 'Actualités et mises à jour des compétitions',
    icon: Megaphone,
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    gradient: 'from-orange-600 to-red-600',
    types: ['competition', 'event_update', 'score', 'match_result', 'designation'],
    roleDescriptions: {
      athlete: 'Ouvertures d\'inscriptions, résultats, modifications de programme',
      club: 'Annonces officielles, changements de règlement, résultats',
      coach: 'Résultats de vos athlètes, modifications de tableaux, désignations',
      federation: 'Nouvelles compétitions, changements de statut, résultats officiels',
      ligue: 'Compétitions de votre ligue, annonces régionales',
      arbitre: 'Désignations, modifications de planning, résultats de matchs',
      maitre: 'Événements de grade, formations, annonces fédérales',
    },
  },
  {
    key: 'checkins',
    label: 'Rappels de Pointage',
    sublabel: 'Rappels de présence et check-in jour J',
    icon: AlarmClock,
    color: 'text-violet-700',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
    gradient: 'from-violet-600 to-purple-600',
    types: ['check_in_reminder', 'event_update', 'training_assignment'],
    roleDescriptions: {
      athlete: 'Rappels de pesée, pointage jour J, horaires de passage',
      club: 'Pointage de vos athlètes, présences confirmées/absentes',
      coach: 'Présences de vos athlètes, rappels de séances d\'entraînement',
      federation: 'Taux de présence, absences non justifiées, alertes jour J',
      ligue: 'Présences des clubs de votre ligue',
      arbitre: 'Rappels de présence sur tatami, horaires d\'arbitrage',
      maitre: 'Présences aux séances de grade, rappels d\'examens',
    },
  },
];

// ─── Notification Type Config ─────────────────────────────────────────────────
const typeConfig: Record<NotifType, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  match_result:              { label: 'Résultats',         icon: Swords,          color: 'text-red-600',     bg: 'bg-red-50',     border: 'border-red-200' },
  event_update:              { label: 'Événements',        icon: CalendarDays,    color: 'text-blue-600',    bg: 'bg-blue-50',    border: 'border-blue-200' },
  certification:             { label: 'Certifications',    icon: Award,           color: 'text-yellow-600',  bg: 'bg-yellow-50',  border: 'border-yellow-200' },
  role_action:               { label: 'Rôles',             icon: UserCog,         color: 'text-purple-600',  bg: 'bg-purple-50',  border: 'border-purple-200' },
  designation:               { label: 'Désignations',      icon: Shield,          color: 'text-indigo-600',  bg: 'bg-indigo-50',  border: 'border-indigo-200' },
  formation:                 { label: 'Formations',        icon: BookOpen,        color: 'text-teal-600',    bg: 'bg-teal-50',    border: 'border-teal-200' },
  competition:               { label: 'Compétitions',      icon: Trophy,          color: 'text-orange-600',  bg: 'bg-orange-50',  border: 'border-orange-200' },
  grade:                     { label: 'Grades',            icon: Star,            color: 'text-amber-600',   bg: 'bg-amber-50',   border: 'border-amber-200' },
  payment:                   { label: 'Paiements',         icon: CreditCard,      color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  score:                     { label: 'Scores',            icon: Target,          color: 'text-rose-600',    bg: 'bg-rose-50',    border: 'border-rose-200' },
  training_assignment:       { label: 'Entraînement',      icon: Dumbbell,        color: 'text-cyan-600',    bg: 'bg-cyan-50',    border: 'border-cyan-200' },
  performance_alert:         { label: 'Perf. Alerte',      icon: TrendingDown,    color: 'text-amber-600',   bg: 'bg-amber-50',   border: 'border-amber-200' },
  registration_confirmation: { label: 'Inscription',       icon: ClipboardCheck,  color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  check_in_reminder:         { label: 'Pointage',          icon: AlarmClock,      color: 'text-violet-600',  bg: 'bg-violet-50',  border: 'border-violet-200' },
};

const priorityConfig: Record<NotifPriority, { label: string; color: string; dot: string; icon: React.ElementType }> = {
  high:   { label: 'Urgent', color: 'text-red-600 bg-red-50 border-red-200',          dot: 'bg-red-500',    icon: AlertCircle },
  medium: { label: 'Normal', color: 'text-orange-500 bg-orange-50 border-orange-200', dot: 'bg-orange-400', icon: Info },
  low:    { label: 'Info',   color: 'text-green-600 bg-green-50 border-green-200',    dot: 'bg-green-500',  icon: CheckCircle2 },
};

// Role-based relevant types
const roleRelevantTypes: Record<FederationRole, NotifType[]> = {
  federation: ['match_result', 'event_update', 'certification', 'role_action', 'designation', 'formation', 'competition', 'grade', 'payment', 'score', 'performance_alert', 'registration_confirmation', 'check_in_reminder'],
  ligue:      ['match_result', 'event_update', 'competition', 'designation', 'formation', 'payment', 'registration_confirmation', 'check_in_reminder'],
  club:       ['match_result', 'event_update', 'competition', 'formation', 'payment', 'training_assignment', 'registration_confirmation', 'check_in_reminder'],
  coach:      ['match_result', 'event_update', 'competition', 'designation', 'formation', 'score', 'training_assignment', 'performance_alert', 'registration_confirmation', 'check_in_reminder'],
  arbitre:    ['match_result', 'competition', 'designation', 'score', 'check_in_reminder'],
  maitre:     ['grade', 'certification', 'formation', 'event_update', 'training_assignment', 'registration_confirmation', 'check_in_reminder'],
  athlete:    ['match_result', 'event_update', 'competition', 'grade', 'certification', 'payment', 'score', 'training_assignment', 'performance_alert', 'registration_confirmation', 'check_in_reminder'],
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

// ─── Category Panel Component ─────────────────────────────────────────────────
interface CategoryPanelProps {
  category: HubCategoryConfig;
  notifications: Notification[];
  role: FederationRole | null;
  onMarkRead: (id: string) => void;
  onArchive: (id: string) => void;
  onOpen: (n: Notification) => void;
  selectedId?: string;
}

function CategoryPanel({ category, notifications, role, onMarkRead, onArchive, onOpen, selectedId }: CategoryPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const relevant = notifications.filter(
    (n) => !n.isDismissed && category.types.includes(n.type)
  );
  const unread = relevant.filter((n) => !n.isRead).length;
  const description = role ? (category.roleDescriptions[role] ?? '') : '';
  const CatIcon = category.icon;

  return (
    <div className={`bg-white rounded-2xl border ${category.border} shadow-sm overflow-hidden`}>
      {/* Panel Header */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-3 p-4 hover:bg-gray-50/60 transition-colors text-left"
      >
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-br ${category.gradient} shadow-sm flex-shrink-0`}>
          <CatIcon size={20} className="text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-gray-900">{category.label}</span>
            {unread > 0 && (
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${category.bg} ${category.color} border ${category.border}`}>
                {unread} non lu{unread > 1 ? 'es' : 'e'}
              </span>
            )}
          </div>
          {description && (
            <p className="text-xs text-gray-500 mt-0.5 truncate">{description}</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-xs text-gray-400">{relevant.length}</span>
          {expanded ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
        </div>
      </button>

      {/* Panel Body */}
      {expanded && (
        <div className={`border-t ${category.border}`}>
          {relevant.length === 0 ? (
            <div className="p-6 text-center">
              <div className={`w-10 h-10 rounded-xl ${category.bg} flex items-center justify-center mx-auto mb-2`}>
                <CatIcon size={18} className={category.color} />
              </div>
              <p className="text-xs font-medium text-gray-500">Aucune notification dans cette catégorie</p>
              <p className="text-xs text-gray-400 mt-0.5">Vous êtes à jour !</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {relevant.slice(0, 5).map((n) => {
                const cfg = typeConfig[n.type] ?? typeConfig['event_update'];
                const NIcon = cfg.icon;
                const pCfg = priorityConfig[n.priority];
                const PIcon = pCfg.icon;
                const isActive = selectedId === n.id;

                return (
                  <div
                    key={n.id}
                    onClick={() => onOpen(n)}
                    className={`group flex items-start gap-3 p-3.5 cursor-pointer transition-colors ${
                      isActive ? 'bg-primary-50' : 'hover:bg-gray-50'
                    } ${!n.isRead ? 'border-l-2 border-l-primary-500' : ''}`}
                  >
                    {/* Unread dot */}
                    <div className="mt-1 flex-shrink-0">
                      {!n.isRead
                        ? <span className="w-2.5 h-2.5 rounded-full bg-primary-500 block" />
                        : <span className="w-2.5 h-2.5 rounded-full bg-transparent block" />
                      }
                    </div>

                    {/* Icon */}
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${cfg.bg} border ${cfg.border}`}>
                      <NIcon size={15} className={cfg.color} />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-1">
                        <p className={`text-xs leading-snug ${!n.isRead ? 'font-semibold text-gray-900' : 'font-medium text-gray-700'} line-clamp-2`}>
                          {n.title}
                        </p>
                        <span className="text-xs text-gray-400 whitespace-nowrap flex-shrink-0 ml-1">
                          {timeAgo(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{n.message}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className={`flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded-full border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                          <NIcon size={9} />
                          {cfg.label}
                        </span>
                        <span className={`flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded-full border ${pCfg.color}`}>
                          <PIcon size={9} />
                          {pCfg.label}
                        </span>
                      </div>
                    </div>

                    {/* Hover actions */}
                    <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                      {!n.isRead && (
                        <button
                          onClick={(e) => { e.stopPropagation(); onMarkRead(n.id); }}
                          title="Marquer comme lu"
                          className="p-1 rounded-lg bg-primary-50 text-primary-600 hover:bg-primary-100 transition-colors"
                        >
                          <Check size={12} />
                        </button>
                      )}
                      <button
                        onClick={(e) => { e.stopPropagation(); onArchive(n.id); }}
                        title="Archiver"
                        className="p-1 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors"
                      >
                        <Archive size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
              {relevant.length > 5 && (
                <div className={`px-4 py-2.5 ${category.bg}`}>
                  <p className="text-xs text-center font-medium" style={{ color: 'inherit' }}>
                    <span className={category.color}>+{relevant.length - 5} autres notifications</span>
                    <span className="text-gray-500"> — passez en vue Boîte de réception pour tout voir</span>
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Notification Detail Panel ────────────────────────────────────────────────
interface DetailPanelProps {
  notif: Notification | null;
  onClose: () => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
  viewMode: ViewMode;
}

function DetailPanel({ notif, onClose, onArchive, onUnarchive, viewMode }: DetailPanelProps) {
  if (!notif) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-10 text-center sticky top-4">
        <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-4">
          <Bell size={28} className="text-gray-300" />
        </div>
        <p className="text-sm font-medium text-gray-600">Sélectionnez une notification</p>
        <p className="text-xs text-gray-400 mt-1">Le détail s'affichera ici</p>
      </div>
    );
  }

  const cfg = typeConfig[notif.type] ?? typeConfig['event_update'];
  const DetailIcon = cfg.icon;
  const pCfg = priorityConfig[notif.priority];
  const PIcon = pCfg.icon;

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm sticky top-4">
      <div className="p-5 border-b border-gray-100">
        <div className="flex items-center justify-between mb-4">
          <button
            onClick={onClose}
            className="lg:hidden flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
          >
            <ChevronRight size={16} className="rotate-180" />
            Retour
          </button>
          <div className="flex items-center gap-2 ml-auto">
            {viewMode !== 'archived' ? (
              <button
                onClick={() => onArchive(notif.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
              >
                <Archive size={13} /> Archiver
              </button>
            ) : (
              <button
                onClick={() => onUnarchive(notif.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 transition-colors"
              >
                <ArchiveRestore size={13} /> Restaurer
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap mb-3">
          <span className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
            <DetailIcon size={12} />
            {cfg.label}
          </span>
          <span className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${pCfg.color}`}>
            <PIcon size={12} />
            {pCfg.label}
          </span>
          {notif.isRead && (
            <span className="flex items-center gap-1 text-xs text-gray-400 bg-gray-50 px-2.5 py-1 rounded-full border border-gray-200">
              <Check size={11} /> Lu
            </span>
          )}
        </div>

        <h2 className="text-base font-bold text-gray-900 leading-snug">{notif.title}</h2>
        <p className="text-xs text-gray-400 mt-1 flex items-center gap-1">
          <Clock size={11} />
          {timeAgo(notif.createdAt)} · {new Date(notif.createdAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>

      <div className="p-5 space-y-4">
        <p className="text-sm text-gray-700 leading-relaxed">{notif.message}</p>

        {notif.roleTarget && (
          <div className="flex items-center gap-2 p-3 bg-violet-50 rounded-xl border border-violet-200">
            <Users size={15} className="text-violet-600 flex-shrink-0" />
            <div>
              <p className="text-xs font-semibold text-violet-700">Destinataire</p>
              <p className="text-xs text-violet-600">{notif.roleTarget}</p>
            </div>
          </div>
        )}

        {notif.sourceType && (
          <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-xl border border-gray-200">
            <Info size={15} className="text-gray-500 flex-shrink-0" />
            <div>
              <p className="text-xs font-semibold text-gray-600">Source</p>
              <p className="text-xs text-gray-500 capitalize">{notif.sourceType.replace(/_/g, ' ')}</p>
            </div>
          </div>
        )}

        {notif.meta && (
          <div className="p-3 bg-gray-50 rounded-xl border border-gray-200">
            <p className="text-xs font-semibold text-gray-600 mb-1">Métadonnées</p>
            <p className="text-xs text-gray-500 font-mono break-all">{notif.meta}</p>
          </div>
        )}

        {notif.actionUrl && (
          <a
            href={notif.actionUrl}
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-primary-600 text-white text-sm font-semibold rounded-xl hover:bg-primary-700 transition-colors"
          >
            {notif.actionLabel ?? 'Voir les détails'}
            <ChevronRight size={16} />
          </a>
        )}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function NotificationHubPage() {
  const supabase = createClient();
  const { user, role, loading: authLoading } = useAuth();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('hub');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedNotif, setSelectedNotif] = useState<Notification | null>(null);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [roleFilterOn, setRoleFilterOn] = useState(false);
  const [newNotifIds, setNewNotifIds] = useState<Set<string>>(new Set());
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerPulse = useCallback(() => {
    setRealtimePulse(true);
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setRealtimePulse(false), 3000);
  }, []);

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
    if (!error && data) setNotifications(data.map(mapRow));
    setLoading(false);
  }, [user, supabase]);

  useEffect(() => {
    if (!authLoading && user) fetchNotifications();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, fetchNotifications]);

  // ── Real-time subscriptions ────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;

    // Main notifications channel
    const notifChannel = supabase
      .channel(`notification_hub_v2:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, (payload) => {
        triggerPulse();
        if (payload.eventType === 'INSERT') {
          const newN = mapRow(payload.new as Record<string, unknown>);
          setNotifications((prev) => [newN, ...prev]);
          setNewNotifIds((prev) => {
            const next = new Set(prev);
            next.add(newN.id);
            setTimeout(() => setNewNotifIds((p) => { const n2 = new Set(p); n2.delete(newN.id); return n2; }), 5000);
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
      .on('system', {}, (status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    // Registration confirmations — event_registrations table
    const regChannel = supabase
      .channel(`hub-registrations:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'event_registrations',
        filter: `user_id=eq.${user.id}`,
      }, () => { triggerPulse(); fetchNotifications(); })
      .subscribe();

    // Payment status updates
    const paymentChannel = supabase
      .channel('hub-payments-v2')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'competition_entry_payments',
      }, () => { triggerPulse(); })
      .subscribe();

    // Competition announcements
    const compChannel = supabase
      .channel('hub-competitions-v2')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'competitions',
      }, () => { triggerPulse(); fetchNotifications(); })
      .subscribe();

    // Check-in / event check-ins
    const checkinChannel = supabase
      .channel(`hub-checkins:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'event_checkins',
        filter: `user_id=eq.${user.id}`,
      }, () => { triggerPulse(); fetchNotifications(); })
      .subscribe();

    // Bracket approvals
    const bracketChannel = supabase
      .channel('hub-bracket-v2')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'bracket_approval_requests',
      }, () => { triggerPulse(); fetchNotifications(); })
      .subscribe();

    // Live scores
    const scoreChannel = supabase
      .channel('hub-scores-v2')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'live_match_scores',
      }, () => { triggerPulse(); })
      .subscribe();

    // Training assignments
    const trainingChannel = supabase
      .channel(`hub-training-v2:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'training_sessions',
        filter: `athlete_id=eq.${user.id}`,
      }, () => { triggerPulse(); fetchNotifications(); })
      .subscribe();

    // Grade passages — athlete receives grade result notifications
    const gradeChannel = supabase
      .channel(`hub-grades-v2:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'grade_passages',
        filter: `athlete_id=eq.${user.id}`,
      }, (payload) => {
        triggerPulse();
        if (payload.eventType === 'UPDATE') {
          // DB trigger inserts a notification — fetch after short delay
          setTimeout(() => fetchNotifications(), 600);
        } else {
          fetchNotifications();
        }
      })
      .subscribe();

    // Competition public entries — federation staff alerts on new portal submissions
    const publicEntriesChannel = supabase
      .channel('hub-public-entries-v2')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'competition_public_entries',
      }, (payload) => {
        triggerPulse();
        if (payload.eventType === 'INSERT') {
          setTimeout(() => fetchNotifications(), 800);
        } else {
          fetchNotifications();
        }
      })
      .subscribe();

    // Participation fees — federation staff alerts on new fee payments
    const feesChannel = supabase
      .channel('hub-fees-v2')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'participation_fees',
      }, (payload) => {
        triggerPulse();
        if (payload.eventType === 'INSERT') {
          setTimeout(() => fetchNotifications(), 800);
        } else {
          fetchNotifications();
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(notifChannel);
      supabase.removeChannel(regChannel);
      supabase.removeChannel(paymentChannel);
      supabase.removeChannel(compChannel);
      supabase.removeChannel(checkinChannel);
      supabase.removeChannel(bracketChannel);
      supabase.removeChannel(scoreChannel);
      supabase.removeChannel(trainingChannel);
      supabase.removeChannel(gradeChannel);
      supabase.removeChannel(publicEntriesChannel);
      supabase.removeChannel(feesChannel);
    };
  }, [user, supabase, fetchNotifications, triggerPulse]);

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

  const unarchiveNotif = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isDismissed: false } : n)));
    await supabase.from('notifications').update({ is_dismissed: false }).eq('id', id);
  }, [supabase]);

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

  const openNotif = useCallback((n: Notification) => {
    setSelectedNotif(n);
    if (!n.isRead) markRead(n.id);
  }, [markRead]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // ── Filtering ──────────────────────────────────────────────────────────────
  const relevantTypes = role ? roleRelevantTypes[role] : (Object.keys(typeConfig) as NotifType[]);

  const inboxFiltered = notifications.filter((n) => {
    if (viewMode === 'archived' && !n.isDismissed) return false;
    if (viewMode !== 'archived' && n.isDismissed) return false;
    if (statusFilter === 'unread' && n.isRead) return false;
    if (statusFilter === 'read' && !n.isRead) return false;
    if (roleFilterOn && !relevantTypes.includes(n.type)) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!n.title.toLowerCase().includes(q) && !n.message.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const markAllRead = async () => {
    if (!user) return;
    const unreadIds = inboxFiltered.filter((n) => !n.isRead).map((n) => n.id);
    if (!unreadIds.length) return;
    setNotifications((prev) => prev.map((n) => (unreadIds.includes(n.id) ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
  };

  const unreadCount = notifications.filter((n) => !n.isRead && !n.isDismissed).length;
  const archivedCount = notifications.filter((n) => n.isDismissed).length;

  // Category counts for hub view
  const categoryCounts = hubCategories.reduce<Record<HubCategory, { total: number; unread: number }>>((acc, cat) => {
    const catNotifs = notifications.filter((n) => !n.isDismissed && cat.types.includes(n.type));
    acc[cat.key] = { total: catNotifs.length, unread: catNotifs.filter((n) => !n.isRead).length };
    return acc;
  }, {} as Record<HubCategory, { total: number; unread: number }>);

  const roleLabel: Record<FederationRole, string> = {
    federation: 'Fédération', ligue: 'Ligue', club: 'Club', coach: 'Coach',
    arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
  };

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-navy-900 via-navy-800 to-primary-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative">
                <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/20">
                  <Bell size={28} className="text-white" />
                </div>
                {realtimePulse && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-primary-400 rounded-full animate-ping" />
                )}
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full text-xs font-bold flex items-center justify-center text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-2xl font-bold tracking-tight">Hub de Notifications</h1>
                  <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${
                    realtimeConnected
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' :'bg-gray-500/20 text-gray-300 border-gray-500/30'
                  }`}>
                    {realtimeConnected
                      ? <><Wifi size={10} className="animate-pulse" /> En direct</>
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
                <p className="text-white/70 text-sm mt-0.5">
                  Inscriptions · Paiements · Annonces · Pointage
                  {role && <span className="ml-2 text-white/50">— {roleLabel[role]}</span>}
                </p>
              </div>
            </div>

            {/* KPI chips */}
            <div className="flex flex-wrap gap-3">
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-4 py-2 border border-white/20">
                <Bell size={16} className="text-primary-300" />
                <span className="text-sm font-semibold">{unreadCount}</span>
                <span className="text-xs text-white/60">non lues</span>
              </div>
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-4 py-2 border border-white/20">
                <Archive size={16} className="text-white/60" />
                <span className="text-sm font-semibold">{archivedCount}</span>
                <span className="text-xs text-white/60">archivées</span>
              </div>
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-4 py-2 border border-white/20">
                <TrendingUp size={16} className="text-emerald-300" />
                <span className="text-sm font-semibold">{notifications.length}</span>
                <span className="text-xs text-white/60">total</span>
              </div>
            </div>
          </div>

          {/* View Mode Tabs */}
          <div className="flex gap-2 mt-6 overflow-x-auto pb-1">
            {[
              { key: 'hub' as ViewMode, label: 'Vue Hub', icon: LayoutGrid },
              { key: 'inbox' as ViewMode, label: 'Boîte de réception', icon: Inbox },
              { key: 'archived' as ViewMode, label: 'Archives', icon: Archive },
            ].map(({ key, label, icon }) => {
              const TabIcon = icon;
              return (
                <button
                  key={key}
                  onClick={() => setViewMode(key)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                    viewMode === key
                      ? 'bg-white text-navy-900 shadow-md'
                      : 'bg-white/10 text-white/80 hover:bg-white/20 border border-white/20'
                  }`}
                >
                  <TabIcon size={15} />
                  {label}
                  {key === 'inbox' && unreadCount > 0 && (
                    <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${viewMode === key ? 'bg-red-500 text-white' : 'bg-white/20 text-white'}`}>
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* ── HUB VIEW ──────────────────────────────────────────────────── */}
        {viewMode === 'hub' && (
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Left: Category Panels */}
            <div className={`flex-1 min-w-0 space-y-4 ${selectedNotif ? 'hidden lg:block' : ''}`}>

              {/* Role summary banner */}
              {role && (
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary-50 border border-primary-200 flex items-center justify-center flex-shrink-0">
                      <UserCheck size={20} className="text-primary-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-gray-900">
                        Notifications pour votre rôle — <span className="text-primary-600">{roleLabel[role]}</span>
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {relevantTypes.length} types de notifications pertinents · {unreadCount} non lues
                      </p>
                    </div>
                    <button
                      onClick={fetchNotifications}
                      className="p-2 rounded-xl border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 transition-colors flex-shrink-0"
                      title="Actualiser"
                    >
                      <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                    </button>
                  </div>

                  {/* Category summary chips */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
                    {hubCategories.map((cat) => {
                      const CatIcon = cat.icon;
                      const counts = categoryCounts[cat.key];
                      return (
                        <div key={cat.key} className={`flex items-center gap-2 p-2.5 rounded-xl border ${cat.border} ${cat.bg}`}>
                          <CatIcon size={16} className={cat.color} />
                          <div className="min-w-0">
                            <p className={`text-xs font-bold ${cat.color}`}>{counts.unread}</p>
                            <p className="text-xs text-gray-500 truncate leading-tight">{cat.label.split(' ')[0]}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {loading ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <Loader2 size={28} className="mx-auto text-gray-300 animate-spin mb-3" />
                  <p className="text-sm text-gray-500">Chargement des notifications…</p>
                </div>
              ) : !user ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <Shield size={32} className="mx-auto text-gray-300 mb-3" />
                  <p className="text-sm text-gray-500">Connectez-vous pour voir vos notifications.</p>
                </div>
              ) : (
                hubCategories.map((cat) => (
                  <CategoryPanel
                    key={cat.key}
                    category={cat}
                    notifications={notifications}
                    role={role}
                    onMarkRead={markRead}
                    onArchive={archiveNotif}
                    onOpen={openNotif}
                    selectedId={selectedNotif?.id}
                  />
                ))
              )}
            </div>

            {/* Right: Detail + Real-time legend */}
            <div className={`w-full lg:w-96 flex-shrink-0 space-y-4 ${selectedNotif ? '' : 'hidden lg:block'}`}>
              <DetailPanel
                notif={selectedNotif}
                onClose={() => setSelectedNotif(null)}
                onArchive={archiveNotif}
                onUnarchive={unarchiveNotif}
                viewMode={viewMode}
              />

              {/* Real-time sources */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Activity size={15} className="text-emerald-600" />
                  <p className="text-xs font-semibold text-gray-700">Sources temps réel actives</p>
                  <span className={`ml-auto w-2 h-2 rounded-full ${realtimeConnected ? 'bg-emerald-400 animate-pulse' : 'bg-gray-300'}`} />
                </div>
                <div className="space-y-2">
                  {[
                    { icon: ClipboardCheck, label: 'Confirmations d\'inscription', color: 'text-emerald-600', bg: 'bg-emerald-50' },
                    { icon: CreditCard,     label: 'Statuts de paiement',          color: 'text-blue-600',    bg: 'bg-blue-50' },
                    { icon: Megaphone,      label: 'Annonces compétitions',        color: 'text-orange-600',  bg: 'bg-orange-50' },
                    { icon: AlarmClock,     label: 'Rappels de pointage',          color: 'text-violet-600',  bg: 'bg-violet-50' },
                    { icon: Shield,         label: 'Approbations tableaux',        color: 'text-indigo-600',  bg: 'bg-indigo-50' },
                    { icon: Target,         label: 'Scores en direct',             color: 'text-rose-600',    bg: 'bg-rose-50' },
                  ].map(({ icon, label, color, bg }) => {
                    const SrcIcon = icon;
                    return (
                      <div key={label} className="flex items-center gap-2">
                        <div className={`w-6 h-6 rounded-lg flex items-center justify-center ${bg}`}>
                          <SrcIcon size={12} className={color} />
                        </div>
                        <span className="text-xs text-gray-600">{label}</span>
                        <span className={`ml-auto w-2 h-2 rounded-full ${realtimeConnected ? 'bg-emerald-400 animate-pulse' : 'bg-gray-300'}`} />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Role-relevant types */}
              {role && (
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <Zap size={15} className="text-primary-600" />
                    <p className="text-xs font-semibold text-gray-700">Types pertinents — {roleLabel[role]}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {relevantTypes.map((t) => {
                      const cfg = typeConfig[t];
                      if (!cfg) return null;
                      const RoleIcon = cfg.icon;
                      return (
                        <span key={t} className={`flex items-center gap-1 text-xs px-2 py-1 rounded-full border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                          <RoleIcon size={10} />
                          {cfg.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── INBOX / ARCHIVED VIEW ─────────────────────────────────────── */}
        {(viewMode === 'inbox' || viewMode === 'archived') && (
          <div className="flex flex-col lg:flex-row gap-6">
            <div className={`flex-1 min-w-0 ${selectedNotif ? 'hidden lg:block' : ''}`}>

              {/* Toolbar */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm mb-4">
                <div className="p-4 flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher une notification…"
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
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                      className="text-xs border border-gray-200 rounded-xl px-3 py-2 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                    >
                      <option value="all">Tous statuts</option>
                      <option value="unread">Non lues</option>
                      <option value="read">Lues</option>
                    </select>
                    <button
                      onClick={() => setRoleFilterOn((v) => !v)}
                      className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors ${
                        roleFilterOn ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      <Filter size={13} /> Mon rôle
                    </button>
                    <button
                      onClick={fetchNotifications}
                      className="p-2 rounded-xl border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 transition-colors"
                    >
                      <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    </button>
                  </div>
                </div>

                {inboxFiltered.length > 0 && (
                  <div className="px-4 pb-3 flex items-center gap-3 border-t border-gray-100 pt-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedIds.size === inboxFiltered.length && inboxFiltered.length > 0}
                        onChange={() => {
                          if (selectedIds.size === inboxFiltered.length) setSelectedIds(new Set());
                          else setSelectedIds(new Set(inboxFiltered.map((n) => n.id)));
                        }}
                        className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="text-xs text-gray-500">
                        {selectedIds.size > 0 ? `${selectedIds.size} sélectionnée(s)` : 'Tout sélectionner'}
                      </span>
                    </label>
                    {selectedIds.size > 0 && (
                      <div className="flex items-center gap-2 ml-auto">
                        <button onClick={markSelectedRead} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-primary-50 text-primary-700 rounded-lg hover:bg-primary-100 transition-colors">
                          <CheckCheck size={13} /> Marquer lues
                        </button>
                        <button onClick={archiveSelected} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
                          <Archive size={13} /> Archiver
                        </button>
                      </div>
                    )}
                    {selectedIds.size === 0 && unreadCount > 0 && viewMode === 'inbox' && (
                      <button onClick={markAllRead} className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-primary-50 text-primary-700 rounded-lg hover:bg-primary-100 transition-colors">
                        <CheckCheck size={13} /> Tout marquer comme lu
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Notification List */}
              <div className="space-y-2">
                {loading ? (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                    <Loader2 size={28} className="mx-auto text-gray-300 animate-spin mb-3" />
                    <p className="text-sm text-gray-500">Chargement…</p>
                  </div>
                ) : !user ? (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                    <Shield size={32} className="mx-auto text-gray-300 mb-3" />
                    <p className="text-sm text-gray-500">Connectez-vous pour voir vos notifications.</p>
                  </div>
                ) : inboxFiltered.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                    <BellOff size={32} className="mx-auto text-gray-300 mb-3" />
                    <p className="text-sm font-medium text-gray-600">Aucune notification</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {search ? 'Aucun résultat pour cette recherche.' : 'Vous êtes à jour !'}
                    </p>
                  </div>
                ) : (
                  inboxFiltered.map((n) => {
                    const cfg = typeConfig[n.type] ?? typeConfig['event_update'];
                    const NIcon = cfg.icon;
                    const pCfg = priorityConfig[n.priority];
                    const isSelected = selectedIds.has(n.id);
                    const isActive = selectedNotif?.id === n.id;
                    const isNew = newNotifIds.has(n.id);

                    return (
                      <div
                        key={n.id}
                        onClick={() => openNotif(n)}
                        className={`group bg-white rounded-2xl border transition-all cursor-pointer ${
                          isNew ? 'ring-2 ring-primary-400 border-primary-300' : isActive ?'border-primary-400 shadow-md ring-1 ring-primary-200': 'border-gray-200 hover:border-gray-300 hover:shadow-sm'
                        } ${!n.isRead ? 'border-l-4 border-l-primary-500' : ''}`}
                      >
                        <div className="p-4 flex items-start gap-3">
                          <div className="mt-0.5 flex-shrink-0" onClick={(e) => { e.stopPropagation(); toggleSelect(n.id); }}>
                            <input type="checkbox" checked={isSelected} onChange={() => {}} className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500" />
                          </div>
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${cfg.bg} ${cfg.border} border`}>
                            <NIcon size={18} className={cfg.color} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${cfg.bg} ${cfg.color} ${cfg.border}`}>{cfg.label}</span>
                                <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${pCfg.color}`}>{pCfg.label}</span>
                                {!n.isRead && <span className="w-2 h-2 rounded-full bg-primary-500 flex-shrink-0" />}
                                {isNew && <span className="text-xs font-bold text-primary-600 bg-primary-50 px-1.5 py-0.5 rounded-full border border-primary-200 animate-pulse">Nouveau</span>}
                              </div>
                              <span className="text-xs text-gray-400 whitespace-nowrap flex items-center gap-1 flex-shrink-0">
                                <Clock size={11} />
                                {timeAgo(n.createdAt)}
                              </span>
                            </div>
                            <p className={`text-sm mt-1.5 ${!n.isRead ? 'font-semibold text-gray-900' : 'font-medium text-gray-700'}`}>{n.title}</p>
                            <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
                            {n.roleTarget && (
                              <span className="inline-flex items-center gap-1 mt-1.5 text-xs text-violet-600 bg-violet-50 px-2 py-0.5 rounded-full border border-violet-200">
                                <Users size={10} />
                                {n.roleTarget}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                            {!n.isRead && (
                              <button onClick={(e) => { e.stopPropagation(); markRead(n.id); }} className="p-1.5 rounded-lg bg-primary-50 text-primary-600 hover:bg-primary-100 transition-colors">
                                <Check size={13} />
                              </button>
                            )}
                            {viewMode === 'inbox' ? (
                              <button onClick={(e) => { e.stopPropagation(); archiveNotif(n.id); }} className="p-1.5 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors">
                                <Archive size={13} />
                              </button>
                            ) : (
                              <button onClick={(e) => { e.stopPropagation(); unarchiveNotif(n.id); }} className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors">
                                <ArchiveRestore size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              {inboxFiltered.length > 0 && (
                <p className="text-center text-xs text-gray-400 mt-4">
                  {inboxFiltered.length} notification{inboxFiltered.length > 1 ? 's' : ''} affichée{inboxFiltered.length > 1 ? 's' : ''}
                </p>
              )}
            </div>

            {/* Right: Detail */}
            <div className={`w-full lg:w-96 flex-shrink-0 ${selectedNotif ? '' : 'hidden lg:block'}`}>
              <DetailPanel
                notif={selectedNotif}
                onClose={() => setSelectedNotif(null)}
                onArchive={archiveNotif}
                onUnarchive={unarchiveNotif}
                viewMode={viewMode}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
