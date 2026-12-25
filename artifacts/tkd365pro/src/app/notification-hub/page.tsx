'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { ClubAssignmentCorrectionPanel } from '@/components/ClubAssignmentCorrections';
import { Bell, Check, Archive, ArchiveRestore, Trophy, Swords, Shield, Star, Inbox, ChevronRight, Info, Users, Clock, TrendingUp, CreditCard, Target, Activity, Dumbbell, TrendingDown, ClipboardCheck, AlarmClock, CheckCircle2, AlertCircle, Wifi, WifiOff, Building2, Layers, Radio, AlertTriangle, CalendarDays, Award, BookOpen, UserCog, LayoutGrid, ArrowUpRight, ShieldAlert, Cpu, GitBranch,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type NotifType =
  | 'match_result' | 'event_update' | 'certification' | 'role_action'
  | 'designation' | 'formation' | 'competition' | 'grade' | 'payment' | 'score'
  | 'training_assignment' | 'performance_alert'
  | 'registration_confirmation'| 'check_in_reminder' |'system_event'| 'score_change' | 'competition_update' | 'bracket_update' |'admin_alert' | 'club_alert' | 'coach_alert';

type NotifPriority = 'high' | 'medium' | 'low';
type ViewMode = 'dashboard' | 'competition' | 'scores' | 'system' | 'inbox' | 'archived';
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
  sourceId?: string | null;
  createdAt: string;
}

interface SystemAlert {
  id: string;
  alertType: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
  targetRoles: string[];
  isResolved: boolean;
  createdAt: string;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
}

interface CompetitionUpdate {
  id: string;
  competitionId: string;
  competitionName: string;
  updateType: string;
  oldValue?: string | null;
  newValue?: string | null;
  changedBy?: string | null;
  createdAt: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────
const typeConfig: Record<string, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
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
  performance_alert:         { label: 'Performance',       icon: TrendingDown,    color: 'text-amber-600',   bg: 'bg-amber-50',   border: 'border-amber-200' },
  registration_confirmation: { label: 'Inscription',       icon: ClipboardCheck,  color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  check_in_reminder:         { label: 'Pointage',          icon: AlarmClock,      color: 'text-violet-600',  bg: 'bg-violet-50',  border: 'border-violet-200' },
  system_event:              { label: 'Système',           icon: Cpu,             color: 'text-slate-600',   bg: 'bg-slate-50',   border: 'border-slate-200' },
  score_change:              { label: 'Changement Score',  icon: Target,          color: 'text-rose-600',    bg: 'bg-rose-50',    border: 'border-rose-200' },
  competition_update:        { label: 'Mise à jour Comp.', icon: Trophy,          color: 'text-orange-600',  bg: 'bg-orange-50',  border: 'border-orange-200' },
  bracket_update:            { label: 'Tableau',           icon: GitBranch,       color: 'text-indigo-600',  bg: 'bg-indigo-50',  border: 'border-indigo-200' },
  admin_alert:               { label: 'Alerte Admin',      icon: ShieldAlert,     color: 'text-red-600',     bg: 'bg-red-50',     border: 'border-red-200' },
  club_alert:                { label: 'Alerte Club',       icon: Building2,       color: 'text-blue-600',    bg: 'bg-blue-50',    border: 'border-blue-200' },
  coach_alert:               { label: 'Alerte Coach',      icon: Users,           color: 'text-teal-600',    bg: 'bg-teal-50',    border: 'border-teal-200' },
};

const priorityConfig: Record<NotifPriority, { label: string; color: string; dot: string; icon: React.ElementType; badge: string }> = {
  high:   { label: 'Urgent',  color: 'text-red-600 bg-red-50 border-red-200',          dot: 'bg-red-500',    icon: AlertCircle,   badge: 'bg-red-500' },
  medium: { label: 'Normal',  color: 'text-orange-500 bg-orange-50 border-orange-200', dot: 'bg-orange-400', icon: Info,          badge: 'bg-orange-400' },
  low:    { label: 'Info',    color: 'text-green-600 bg-green-50 border-green-200',    dot: 'bg-green-500',  icon: CheckCircle2,  badge: 'bg-green-500' },
};

// Role-based relevant types
const roleRelevantTypes: Record<FederationRole, NotifType[]> = {
  federation: ['match_result', 'event_update', 'certification', 'role_action', 'designation', 'formation', 'competition', 'grade', 'payment', 'score', 'performance_alert', 'registration_confirmation', 'check_in_reminder', 'system_event', 'score_change', 'competition_update', 'bracket_update', 'admin_alert'],
  ligue:      ['match_result', 'event_update', 'role_action', 'competition', 'designation', 'formation', 'payment', 'registration_confirmation', 'check_in_reminder', 'system_event', 'competition_update', 'bracket_update', 'admin_alert'],
  club:       ['match_result', 'event_update', 'role_action', 'competition', 'formation', 'payment', 'training_assignment', 'registration_confirmation', 'check_in_reminder', 'system_event', 'competition_update', 'score_change', 'club_alert', 'bracket_update'],
  coach:      ['match_result', 'event_update', 'role_action', 'competition', 'designation', 'formation', 'score', 'training_assignment', 'performance_alert', 'registration_confirmation', 'check_in_reminder', 'system_event', 'score_change', 'competition_update', 'coach_alert', 'bracket_update'],
  arbitre:    ['match_result', 'role_action', 'competition', 'designation', 'score', 'check_in_reminder', 'system_event', 'score_change', 'bracket_update'],
  maitre:     ['grade', 'certification', 'formation', 'event_update', 'role_action', 'training_assignment', 'registration_confirmation', 'check_in_reminder', 'system_event'],
  athlete:    ['match_result', 'event_update', 'role_action', 'competition', 'grade', 'certification', 'payment', 'score', 'training_assignment', 'performance_alert', 'registration_confirmation', 'check_in_reminder', 'system_event', 'score_change'],
  organisateur: ['event_update', 'competition'],
};

// Role labels
const roleLabel: Record<FederationRole, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Gestionnaire Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
  organisateur: 'Organisateur indépendant',
};

// View tabs config
const viewTabs: { key: ViewMode; label: string; icon: React.ElementType; roles: FederationRole[] }[] = [
  { key: 'dashboard', label: 'Tableau de Bord', icon: LayoutGrid, roles: ['federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre', 'athlete'] },
  { key: 'competition', label: 'Compétitions', icon: Trophy, roles: ['federation', 'ligue', 'club', 'coach', 'arbitre'] },
  { key: 'scores', label: 'Scores & Résultats', icon: Target, roles: ['federation', 'ligue', 'club', 'coach', 'arbitre'] },
  { key: 'system', label: 'Événements Système', icon: Cpu, roles: ['federation', 'ligue', 'club', 'coach'] },
  { key: 'inbox', label: 'Boîte de Réception', icon: Inbox, roles: ['federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre', 'athlete'] },
  { key: 'archived', label: 'Archives', icon: Archive, roles: ['federation', 'ligue', 'club', 'coach', 'arbitre', 'maitre', 'athlete'] },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function mapRow(row: Record<string, unknown>): Notification {
  return {
    id:          row.id as string,
    userId:      row.user_id as string,
    type:        (row.type as NotifType) ?? 'event_update',
    priority:    (row.priority as NotifPriority) ?? 'low',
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

// ─── Alert Card Component ─────────────────────────────────────────────────────
interface AlertCardProps {
  alert: SystemAlert;
  onResolve: (id: string) => void;
}

function AlertCard({ alert, onResolve }: AlertCardProps) {
  const severityConfig = {
    critical: { color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-300', icon: ShieldAlert, badge: 'bg-red-500', label: 'Critique' },
    warning:  { color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300', icon: AlertTriangle, badge: 'bg-orange-500', label: 'Avertissement' },
    info:     { color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-300', icon: Info, badge: 'bg-blue-500', label: 'Information' },
  };
  const cfg = severityConfig[alert.severity];
  const SevIcon = cfg.icon;

  return (
    <div className={`rounded-2xl border-2 ${cfg.border} ${cfg.bg} p-4 transition-all ${alert.isResolved ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-3">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${alert.isResolved ? 'bg-gray-100' : cfg.bg} border ${cfg.border}`}>
          {alert.isResolved
            ? <CheckCircle2 size={18} className="text-gray-400" />
            : <SevIcon size={18} className={cfg.color} />
          }
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full text-white ${alert.isResolved ? 'bg-gray-400' : cfg.badge}`}>
              {alert.isResolved ? 'Résolu' : cfg.label}
            </span>
            <span className="text-xs text-gray-500">{timeAgo(alert.createdAt)}</span>
          </div>
          <p className={`text-sm font-bold ${alert.isResolved ? 'text-gray-500' : cfg.color}`}>{alert.title}</p>
          <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">{alert.message}</p>
          {alert.targetRoles?.length > 0 && (
            <div className="flex items-center gap-1 mt-2 flex-wrap">
              <Users size={11} className="text-gray-400" />
              {alert.targetRoles.map((r) => (
                <span key={r} className="text-xs bg-white border border-gray-200 text-gray-600 px-1.5 py-0.5 rounded-full">{r}</span>
              ))}
            </div>
          )}
        </div>
        {!alert.isResolved && (
          <button
            onClick={() => onResolve(alert.id)}
            className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
          >
            <Check size={12} /> Résoudre
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Competition Update Card ──────────────────────────────────────────────────
interface CompUpdateCardProps {
  update: CompetitionUpdate;
}

function CompUpdateCard({ update }: CompUpdateCardProps) {
  const updateTypeConfig: Record<string, { icon: React.ElementType; color: string; bg: string; label: string }> = {
    status_change:    { icon: Activity,    color: 'text-orange-600', bg: 'bg-orange-50', label: 'Changement Statut' },
    score_update:     { icon: Target,      color: 'text-rose-600',   bg: 'bg-rose-50',   label: 'Score Mis à Jour' },
    bracket_change:   { icon: GitBranch,   color: 'text-indigo-600', bg: 'bg-indigo-50', label: 'Tableau Modifié' },
    registration:     { icon: ClipboardCheck, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'Inscription' },
    phase_transition: { icon: Layers,      color: 'text-violet-600', bg: 'bg-violet-50', label: 'Phase Transition' },
    result_published: { icon: Trophy,      color: 'text-amber-600',  bg: 'bg-amber-50',  label: 'Résultats Publiés' },
  };
  const cfg = updateTypeConfig[update.updateType] ?? { icon: Info, color: 'text-gray-600', bg: 'bg-gray-50', label: update.updateType };
  const UIcon = cfg.icon;

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-3.5 hover:border-gray-300 hover:shadow-sm transition-all">
      <div className="flex items-start gap-3">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${cfg.bg}`}>
          <UIcon size={15} className={cfg.color} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
            <span className="text-xs text-gray-400 whitespace-nowrap">{timeAgo(update.createdAt)}</span>
          </div>
          <p className="text-sm font-semibold text-gray-900 mt-1 truncate">{update.competitionName}</p>
          {update.oldValue && update.newValue && (
            <div className="flex items-center gap-1.5 mt-1">
              <span className="text-xs text-gray-400 line-through truncate max-w-[80px]">{update.oldValue}</span>
              <ArrowUpRight size={12} className="text-gray-400 flex-shrink-0" />
              <span className="text-xs font-medium text-gray-700 truncate max-w-[80px]">{update.newValue}</span>
            </div>
          )}
          {update.changedBy && (
            <p className="text-xs text-gray-400 mt-0.5">Par {update.changedBy}</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Notification Row ─────────────────────────────────────────────────────────
interface NotifRowProps {
  n: Notification;
  isActive: boolean;
  isNew: boolean;
  isSelected: boolean;
  onOpen: (n: Notification) => void;
  onMarkRead: (id: string) => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
  onToggleSelect: (id: string) => void;
  viewMode: ViewMode;
}

function NotifRow({ n, isActive, isNew, isSelected, onOpen, onMarkRead, onArchive, onUnarchive, onToggleSelect, viewMode }: NotifRowProps) {
  const cfg = typeConfig[n.type] ?? typeConfig['event_update'];
  const NIcon = cfg.icon;
  const pCfg = priorityConfig[n.priority];

  return (
    <div
      onClick={() => onOpen(n)}
      className={`group bg-white rounded-2xl border transition-all cursor-pointer ${
        isNew ? 'ring-2 ring-primary-400 border-primary-300 shadow-sm' :
        isActive ? 'border-primary-400 shadow-md ring-1 ring-primary-200': 'border-gray-200 hover:border-gray-300 hover:shadow-sm'
      } ${!n.isRead ? 'border-l-4 border-l-primary-500' : ''}`}
    >
      <div className="p-4 flex items-start gap-3">
        <div className="mt-0.5 flex-shrink-0" onClick={(e) => { e.stopPropagation(); onToggleSelect(n.id); }}>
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
              <Clock size={11} />{timeAgo(n.createdAt)}
            </span>
          </div>
          <p className={`text-sm mt-1.5 ${!n.isRead ? 'font-semibold text-gray-900' : 'font-medium text-gray-700'}`}>{n.title}</p>
          <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
          {n.roleTarget && (
            <span className="inline-flex items-center gap-1 mt-1.5 text-xs text-violet-600 bg-violet-50 px-2 py-0.5 rounded-full border border-violet-200">
              <Users size={10} />{n.roleTarget}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
          {!n.isRead && (
            <button onClick={(e) => { e.stopPropagation(); onMarkRead(n.id); }} className="p-1.5 rounded-lg bg-primary-50 text-primary-600 hover:bg-primary-100 transition-colors" title="Marquer comme lu">
              <Check size={13} />
            </button>
          )}
          {viewMode !== 'archived' ? (
            <button onClick={(e) => { e.stopPropagation(); onArchive(n.id); }} className="p-1.5 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors" title="Archiver">
              <Archive size={13} />
            </button>
          ) : (
            <button onClick={(e) => { e.stopPropagation(); onUnarchive(n.id); }} className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors" title="Restaurer">
              <ArchiveRestore size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Detail Panel ─────────────────────────────────────────────────────────────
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
          <button onClick={onClose} className="lg:hidden flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700">
            <ChevronRight size={16} className="rotate-180" /> Retour
          </button>
          <div className="flex items-center gap-2 ml-auto">
            {viewMode !== 'archived' ? (
              <button onClick={() => onArchive(notif.id)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
                <Archive size={13} /> Archiver
              </button>
            ) : (
              <button onClick={() => onUnarchive(notif.id)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 transition-colors">
                <ArchiveRestore size={13} /> Restaurer
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <span className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
            <DetailIcon size={12} />{cfg.label}
          </span>
          <span className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${pCfg.color}`}>
            <PIcon size={12} />{pCfg.label}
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
          <a href={notif.actionUrl} className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-primary-600 text-white text-sm font-semibold rounded-xl hover:bg-primary-700 transition-colors">
            {notif.actionLabel ?? 'Voir les détails'}<ChevronRight size={16} />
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
  const [systemAlerts, setSystemAlerts] = useState<SystemAlert[]>([]);
  const [competitionUpdates, setCompetitionUpdates] = useState<CompetitionUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('dashboard');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedNotif, setSelectedNotif] = useState<Notification | null>(null);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [roleFilterOn, setRoleFilterOn] = useState(false);
  const [newNotifIds, setNewNotifIds] = useState<Set<string>>(new Set());
  const [showResolved, setShowResolved] = useState(false);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerPulse = useCallback(() => {
    setRealtimePulse(true);
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setRealtimePulse(false), 3000);
  }, []);

  // ── Fetch notifications ────────────────────────────────────────────────────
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

  // ── Fetch system alerts ────────────────────────────────────────────────────
  const fetchSystemAlerts = useCallback(async () => {
    if (!user) return;
    setAlertsLoading(true);
    try {
      const { data, error } = await supabase
        .from('staff_competition_alerts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (!error && data) {
        setSystemAlerts(data.map((row: Record<string, unknown>) => ({
          id: row.id as string,
          alertType: (row.alert_type ?? row.type ?? 'system') as string,
          severity: (row.severity ?? 'info') as 'critical' | 'warning' | 'info',
          title: (row.title ?? row.alert_title ?? 'Alerte système') as string,
          message: (row.message ?? row.description ?? '') as string,
          targetRoles: (row.target_roles ?? []) as string[],
          isResolved: (row.is_resolved ?? false) as boolean,
          createdAt: row.created_at as string,
          resolvedAt: row.resolved_at as string | null,
          resolvedBy: row.resolved_by as string | null,
        })));
      }
    } catch {
      // Table may not exist yet
    }
    setAlertsLoading(false);
  }, [user, supabase]);

  // ── Fetch competition updates ──────────────────────────────────────────────
  const fetchCompetitionUpdates = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('competition_workflow_notifications')
        .select('*, competitions(name)')
        .order('triggered_at', { ascending: false })
        .limit(30);
      if (!error && data) {
        setCompetitionUpdates(data.map((row: Record<string, unknown>) => {
          const comp = row.competitions as Record<string, unknown> | null;
          return {
            id: row.id as string,
            competitionId: (row.competition_id ?? '') as string,
            competitionName: (comp?.name ?? row.competition_name ?? 'Compétition') as string,
            updateType: (row.notification_type ?? row.update_type ?? 'status_change') as string,
            oldValue: row.old_value as string | null,
            newValue: row.new_value as string | null,
            changedBy: row.triggered_by as string | null,
            createdAt: row.created_at as string,
          };
        }));
      }
    } catch {
      // Table may not exist yet
    }
  }, [user, supabase]);

  useEffect(() => {
    if (!authLoading && user) {
      fetchNotifications();
      fetchSystemAlerts();
      fetchCompetitionUpdates();
    } else if (!authLoading && !user) {
      setLoading(false);
    }
  }, [authLoading, user, fetchNotifications, fetchSystemAlerts, fetchCompetitionUpdates]);

  // ── Real-time subscriptions ────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;

    // Main notifications channel
    const notifChannel = supabase
      .channel(`notification_hub_mgr:${user.id}`)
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
      .on('system', {}, (status) => { setRealtimeConnected(status === 'SUBSCRIBED'); })
      .subscribe((status) => { setRealtimeConnected(status === 'SUBSCRIBED'); });

    // Competition updates channel
    const compChannel = supabase
      .channel('hub-mgr-competitions')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'competitions',
      }, () => { triggerPulse(); fetchNotifications(); fetchCompetitionUpdates(); })
      .subscribe();

    // Competition workflow notifications
    const workflowChannel = supabase
      .channel('hub-mgr-workflow')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'competition_workflow_notifications',
      }, () => { triggerPulse(); fetchCompetitionUpdates(); })
      .subscribe();

    // Live match scores — score changes
    const scoreChannel = supabase
      .channel('hub-mgr-scores')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'live_match_scores',
      }, () => { triggerPulse(); })
      .subscribe();

    // Kyorugi judge scores
    const kyorugiScoreChannel = supabase
      .channel('hub-mgr-kyorugi-scores')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'kyorugi_judge_scores',
      }, () => { triggerPulse(); })
      .subscribe();

    // Staff competition alerts — system events
    const alertsChannel = supabase
      .channel('hub-mgr-alerts')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'staff_competition_alerts',
      }, () => { triggerPulse(); fetchSystemAlerts(); })
      .subscribe();

    // Bracket updates
    const bracketChannel = supabase
      .channel('hub-mgr-brackets')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'bracket_approval_requests',
      }, () => { triggerPulse(); fetchNotifications(); })
      .subscribe();

    // Registration updates
    const regChannel = supabase
      .channel(`hub-mgr-registrations:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'event_registrations',
        filter: `user_id=eq.${user.id}`,
      }, () => { triggerPulse(); fetchNotifications(); })
      .subscribe();

    // Payment status
    const paymentChannel = supabase
      .channel('hub-mgr-payments')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'competition_entry_payments',
      }, () => { triggerPulse(); })
      .subscribe();

    // Audit logs — system events for admins
    const auditChannel = supabase
      .channel('hub-mgr-audit')
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'audit_logs',
      }, () => { triggerPulse(); })
      .subscribe();

    return () => {
      supabase.removeChannel(notifChannel);
      supabase.removeChannel(compChannel);
      supabase.removeChannel(workflowChannel);
      supabase.removeChannel(scoreChannel);
      supabase.removeChannel(kyorugiScoreChannel);
      supabase.removeChannel(alertsChannel);
      supabase.removeChannel(bracketChannel);
      supabase.removeChannel(regChannel);
      supabase.removeChannel(paymentChannel);
      supabase.removeChannel(auditChannel);
    };
  }, [user, supabase, fetchNotifications, fetchSystemAlerts, fetchCompetitionUpdates, triggerPulse]);

  // ── Filtering ──────────────────────────────────────────────────────────────
  const relevantTypes = role ? roleRelevantTypes[role] : (Object.keys(typeConfig) as NotifType[]);

  const competitionTypes: NotifType[] = ['competition', 'competition_update', 'event_update', 'bracket_update', 'registration_confirmation', 'check_in_reminder'];
  const scoreTypes: NotifType[] = ['score', 'score_change', 'match_result', 'performance_alert'];
  const systemTypes: NotifType[] = ['system_event', 'admin_alert', 'club_alert', 'coach_alert', 'role_action', 'designation'];

  const getFilteredByView = (notifs: Notification[]) => {
    if (viewMode === 'competition') return notifs.filter((n) => !n.isDismissed && competitionTypes.includes(n.type));
    if (viewMode === 'scores') return notifs.filter((n) => !n.isDismissed && scoreTypes.includes(n.type));
    if (viewMode === 'system') return notifs.filter((n) => !n.isDismissed && systemTypes.includes(n.type));
    return notifs;
  };

  const inboxFiltered = notifications.filter((n) => {
    if (viewMode === 'archived' && !n.isDismissed) return false;
    if (viewMode !== 'archived' && viewMode !== 'dashboard' && n.isDismissed) return false;
    if (viewMode === 'inbox' && n.isDismissed) return false;
    if (statusFilter === 'unread' && n.isRead) return false;
    if (statusFilter === 'read' && !n.isRead) return false;
    if (roleFilterOn && !relevantTypes.includes(n.type)) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!n.title.toLowerCase().includes(q) && !n.message.toLowerCase().includes(q)) return false;
    }
    return true;
  });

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

  const resolveAlert = useCallback(async (id: string) => {
    setSystemAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, isResolved: true } : a)));
    try {
      await supabase.from('staff_competition_alerts').update({ is_resolved: true, resolved_at: new Date().toISOString(), resolved_by: user?.id }).eq('id', id);
    } catch { /* ignore */ }
  }, [supabase, user]);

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

  const markAllRead = async () => {
    if (!user) return;
    const unreadIds = inboxFiltered.filter((n) => !n.isRead).map((n) => n.id);
    if (!unreadIds.length) return;
    setNotifications((prev) => prev.map((n) => (unreadIds.includes(n.id) ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
  };

  const viewFiltered = viewMode === 'inbox' || viewMode === 'archived' ? inboxFiltered : getFilteredByView(inboxFiltered);

  const unreadCount = notifications.filter((n) => !n.isRead && !n.isDismissed).length;
  const archivedCount = notifications.filter((n) => n.isDismissed).length;
  const activeAlerts = systemAlerts.filter((a) => !a.isResolved);
  const criticalAlerts = activeAlerts.filter((a) => a.severity === 'critical');

  // Available tabs for current role
  const availableTabs = viewTabs.filter((t) => !role || t.roles.includes(role));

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
                <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center">
                  <Radio size={28} className="text-white" />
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
                  <h1 className="text-2xl font-bold tracking-tight">Hub de Notifications Temps Réel</h1>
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
                      <Activity size={10} className="animate-pulse" /> Mise à jour
                    </span>
                  )}
                  {criticalAlerts.length > 0 && (
                    <span className="flex items-center gap-1 text-xs bg-red-500/20 text-red-300 border border-red-500/30 px-2 py-0.5 rounded-full animate-pulse">
                      <ShieldAlert size={10} /> {criticalAlerts.length} alerte{criticalAlerts.length > 1 ? 's' : ''} critique{criticalAlerts.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <p className="text-white/70 text-sm mt-0.5">
                  Compétitions · Scores · Événements Système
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
                <ShieldAlert size={16} className={criticalAlerts.length > 0 ? 'text-red-300' : 'text-white/60'} />
                <span className="text-sm font-semibold">{activeAlerts.length}</span>
                <span className="text-xs text-white/60">alertes actives</span>
              </div>
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-4 py-2 border border-white/20">
                <Trophy size={16} className="text-amber-300" />
                <span className="text-sm font-semibold">{competitionUpdates.length}</span>
                <span className="text-xs text-white/60">mises à jour comp.</span>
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
            {availableTabs.map(({ key, label, icon }) => {
              const TabIcon = icon;
              const count = key === 'inbox' ? unreadCount : key === 'system' ? activeAlerts.length : 0;
              return (
                <button
                  key={key}
                  onClick={() => { setViewMode(key); setSelectedNotif(null); }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                    viewMode === key
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <TabIcon size={15} />
                  {label}
                  {count > 0 && (
                    <span className="ml-1 text-xs bg-red-500 text-white rounded-full px-1.5 py-0.5 font-bold">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {role === 'club' && <ClubAssignmentCorrectionPanel />}

        {/* System Alerts Banner */}
        {(viewMode === 'dashboard' || viewMode === 'system') && activeAlerts.length > 0 && (
          <div className="mb-6 space-y-3">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-bold text-gray-700 flex items-center gap-2">
                <ShieldAlert size={15} className="text-red-500" /> Alertes Système Actives ({activeAlerts.length})
              </h2>
              <button
                onClick={() => setShowResolved(!showResolved)}
                className="text-xs text-gray-500 hover:text-gray-700 underline"
              >
                {showResolved ? 'Masquer résolues' : 'Voir résolues'}
              </button>
            </div>
            {(showResolved ? systemAlerts : activeAlerts).map((alert) => (
              <AlertCard key={alert.id} alert={alert} onResolve={resolveAlert} />
            ))}
          </div>
        )}

        {/* Competition Updates */}
        {(viewMode === 'dashboard' || viewMode === 'competition') && competitionUpdates.length > 0 && (
          <div className="mb-6">
            <h2 className="text-sm font-bold text-gray-700 flex items-center gap-2 mb-3">
              <Trophy size={15} className="text-orange-500" /> Mises à Jour Compétitions Récentes
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {competitionUpdates.slice(0, 6).map((upd) => (
                <CompUpdateCard key={upd.id} update={upd} />
              ))}
            </div>
          </div>
        )}

        {/* Toolbar */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 mb-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Rechercher..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
              <Info size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {(['all', 'unread', 'read'] as StatusFilter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setStatusFilter(f)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    statusFilter === f ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {f === 'all' ? 'Tous' : f === 'unread' ? 'Non lus' : 'Lus'}
                </button>
              ))}
              {role && (
                <button
                  onClick={() => setRoleFilterOn(!roleFilterOn)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    roleFilterOn ? 'bg-violet-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <Shield size={12} /> Filtre rôle
                </button>
              )}
              {selectedIds.size > 0 && (
                <>
                  <button onClick={markSelectedRead} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-primary-50 text-primary-700 rounded-lg hover:bg-primary-100 transition-colors">
                    <Check size={12} /> Lu ({selectedIds.size})
                  </button>
                  <button onClick={archiveSelected} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
                    <Archive size={12} /> Archiver ({selectedIds.size})
                  </button>
                </>
              )}
              {unreadCount > 0 && (
                <button onClick={markAllRead} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 transition-colors">
                  <CheckCircle2 size={12} /> Tout lire
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Notifications List + Detail Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-2">
            {alertsLoading || loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-10 h-10 rounded-full border-4 border-primary-200 border-t-primary-600 animate-spin" />
                  <p className="text-sm text-gray-500">Chargement...</p>
                </div>
              </div>
            ) : viewFiltered.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-4">
                  <Inbox size={28} className="text-gray-300" />
                </div>
                <p className="text-sm font-medium text-gray-600">Aucune notification</p>
                <p className="text-xs text-gray-400 mt-1">
                  {viewMode === 'archived' ? `${archivedCount} notifications archivées` : 'Tout est à jour !'}
                </p>
              </div>
            ) : (
              viewFiltered.map((n) => (
                <NotifRow
                  key={n.id}
                  n={n}
                  isActive={selectedNotif?.id === n.id}
                  isNew={newNotifIds.has(n.id)}
                  isSelected={selectedIds.has(n.id)}
                  onOpen={openNotif}
                  onMarkRead={markRead}
                  onArchive={archiveNotif}
                  onUnarchive={unarchiveNotif}
                  onToggleSelect={toggleSelect}
                  viewMode={viewMode}
                />
              ))
            )}
          </div>
          <div className="lg:col-span-1">
            <DetailPanel
              notif={selectedNotif}
              onClose={() => setSelectedNotif(null)}
              onArchive={archiveNotif}
              onUnarchive={unarchiveNotif}
              viewMode={viewMode}
            />
          </div>
        </div>
      </div>
    </div>
  );
}