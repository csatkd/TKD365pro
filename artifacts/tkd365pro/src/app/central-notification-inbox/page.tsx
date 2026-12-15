'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Bell, BellOff, CheckCheck, Check, Search, X, RefreshCw, Inbox, Filter, Clock, AlertCircle, CheckCircle2, Info, Loader2, Wifi, WifiOff, Shield, Trophy, Swords, Target, AlertTriangle, UserCog, ChevronDown, ChevronUp, Eye, EyeOff, Activity, Radio, Lock, Send, Award, Users, ArrowUpRight, Flame, Layers, SlidersHorizontal, RotateCcw,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────
type AlertCategory = 'score_submission' | 'conflict_detection' | 'security_breach' | 'publication_event' | 'all';
type AlertPriority = 'critical' | 'high' | 'medium' | 'low';
type AlertStatus = 'unread' | 'read' | 'acknowledged' | 'dismissed';
type RoleFilter = 'all' | 'arbitre' | 'official' | 'coach';

interface LiveAlert {
  id: string;
  category: AlertCategory;
  priority: AlertPriority;
  status: AlertStatus;
  title: string;
  message: string;
  roleTarget: RoleFilter;
  userId?: string;
  userName?: string;
  competitionName?: string;
  tatamiId?: string;
  matchId?: string;
  ipAddress?: string;
  actionDetail?: string;
  timestamp: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  isLive?: boolean;
}

// ─── Category Config ──────────────────────────────────────────────────────────
const categoryConfig: Record<AlertCategory, {
  label: string; sublabel: string; icon: React.ElementType;
  color: string; bg: string; border: string; ring: string; gradient: string;
}> = {
  all:               { label: 'Toutes les Alertes',       sublabel: 'Vue globale',                    icon: Layers,      color: 'text-slate-700',   bg: 'bg-slate-50',   border: 'border-slate-200', ring: 'ring-slate-300',   gradient: 'from-slate-600 to-slate-800' },
  score_submission:  { label: 'Soumissions de Scores',    sublabel: 'Scores soumis par les arbitres', icon: Target,      color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',  ring: 'ring-blue-300',    gradient: 'from-blue-600 to-indigo-600' },
  conflict_detection:{ label: 'Détections de Conflits',   sublabel: 'Conflits d\'intérêt détectés',   icon: AlertTriangle,color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200', ring: 'ring-amber-300',   gradient: 'from-amber-500 to-orange-600' },
  security_breach:   { label: 'Violations de Sécurité',   sublabel: 'Tentatives d\'accès non autorisé',icon: Shield,     color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200',   ring: 'ring-red-300',     gradient: 'from-red-600 to-rose-700' },
  publication_event: { label: 'Événements de Publication',sublabel: 'Résultats publiés & classements', icon: Send,       color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200',ring: 'ring-emerald-300', gradient: 'from-emerald-600 to-teal-600' },
};

const priorityConfig: Record<AlertPriority, {
  label: string; color: string; bg: string; border: string; dot: string; icon: React.ElementType;
}> = {
  critical: { label: 'Critique',  color: 'text-red-700',    bg: 'bg-red-100',    border: 'border-red-300',    dot: 'bg-red-600',    icon: Flame },
  high:     { label: 'Élevée',    color: 'text-orange-700', bg: 'bg-orange-100', border: 'border-orange-300', dot: 'bg-orange-500', icon: AlertCircle },
  medium:   { label: 'Moyenne',   color: 'text-amber-700',  bg: 'bg-amber-100',  border: 'border-amber-300',  dot: 'bg-amber-500',  icon: Info },
  low:      { label: 'Faible',    color: 'text-green-700',  bg: 'bg-green-100',  border: 'border-green-300',  dot: 'bg-green-500',  icon: CheckCircle2 },
};

const roleConfig: Record<RoleFilter, { label: string; icon: React.ElementType; color: string }> = {
  all:      { label: 'Tous les rôles', icon: Users,   color: 'text-slate-600' },
  arbitre:  { label: 'Arbitres',       icon: Swords,  color: 'text-blue-600' },
  official: { label: 'Officiels',      icon: Award,   color: 'text-purple-600' },
  coach:    { label: 'Coaches',        icon: Trophy,  color: 'text-emerald-600' },
};

// ─── Mock Alerts ──────────────────────────────────────────────────────────────
const generateMockAlerts = (): LiveAlert[] => [
  {
    id: 'alert-001', category: 'score_submission', priority: 'high', status: 'unread',
    title: 'Score soumis — Tatami 3, Match KYO-2024-087',
    message: 'L\'arbitre Karim Benali a soumis les scores du match KYO-2024-087 : Athlète A 12pts vs Athlète B 9pts. En attente de validation officielle.',
    roleTarget: 'arbitre', userId: 'ARB-0042', userName: 'Karim Benali',
    competitionName: 'Championnat National Kyorugi 2024', tatamiId: 'T3', matchId: 'KYO-2024-087',
    timestamp: new Date(Date.now() - 2 * 60000).toISOString(), isLive: true,
  },
  {
    id: 'alert-002', category: 'conflict_detection', priority: 'critical', status: 'unread',
    title: 'CONFLIT DÉTECTÉ — Arbitre & Athlète même club',
    message: 'Conflit d\'intérêt détecté : L\'arbitre Moussa Diallo (Club Étoile TKD) est assigné au match impliquant l\'athlète Youssef Diallo (même club). Réassignation requise immédiatement.',
    roleTarget: 'official', userId: 'ARB-0017', userName: 'Moussa Diallo',
    competitionName: 'Coupe Régionale Poomsae', tatamiId: 'T1', matchId: 'POO-2024-034',
    actionDetail: 'Club partagé: Étoile TKD Dakar',
    timestamp: new Date(Date.now() - 5 * 60000).toISOString(), isLive: true,
  },
  {
    id: 'alert-003', category: 'security_breach', priority: 'critical', status: 'unread',
    title: 'Tentative d\'accès non autorisé — Interface scoring',
    message: 'Tentative d\'accès à l\'interface de scoring depuis une IP non reconnue. Utilisateur: coach_temp_01. IP: 196.207.45.112. Accès bloqué automatiquement.',
    roleTarget: 'official', userId: 'coach_temp_01', userName: 'Compte Temporaire',
    ipAddress: '196.207.45.112', actionDetail: 'Accès refusé — IP non whitelistée',
    timestamp: new Date(Date.now() - 8 * 60000).toISOString(), isLive: true,
  },
  {
    id: 'alert-004', category: 'publication_event', priority: 'medium', status: 'unread',
    title: 'Résultats publiés — Catégorie -68kg Seniors Hommes',
    message: 'Les résultats officiels de la catégorie -68kg Seniors Hommes ont été publiés par l\'officiel Fatou Ndiaye. 24 athlètes classés. Médaillés notifiés.',
    roleTarget: 'official', userId: 'OFF-0008', userName: 'Fatou Ndiaye',
    competitionName: 'Championnat National Kyorugi 2024',
    actionDetail: 'Catégorie: -68kg Seniors H | 24 classés | 3 médaillés',
    timestamp: new Date(Date.now() - 12 * 60000).toISOString(),
  },
  {
    id: 'alert-005', category: 'score_submission', priority: 'medium', status: 'read',
    title: 'Score soumis — Tatami 1, Match KYO-2024-091',
    message: 'Score soumis par l\'arbitre Aminata Sow pour le match KYO-2024-091. Score final : 7-7, victoire aux points de supériorité.',
    roleTarget: 'arbitre', userId: 'ARB-0031', userName: 'Aminata Sow',
    competitionName: 'Championnat National Kyorugi 2024', tatamiId: 'T1', matchId: 'KYO-2024-091',
    timestamp: new Date(Date.now() - 18 * 60000).toISOString(),
  },
  {
    id: 'alert-006', category: 'conflict_detection', priority: 'high', status: 'acknowledged',
    title: 'Conflit potentiel — Arbitre & Ligue',
    message: 'L\'arbitre Ibrahim Koné est membre de la Ligue Ouest. Un athlète de la Ligue Ouest participe au match POO-2024-041. Vérification manuelle recommandée.',
    roleTarget: 'official', userId: 'ARB-0055', userName: 'Ibrahim Koné',
    competitionName: 'Coupe Régionale Poomsae', tatamiId: 'T2', matchId: 'POO-2024-041',
    actionDetail: 'Ligue partagée: Ligue Ouest',
    timestamp: new Date(Date.now() - 25 * 60000).toISOString(),
    acknowledgedAt: new Date(Date.now() - 15 * 60000).toISOString(), acknowledgedBy: 'Admin Fédéral',
  },
  {
    id: 'alert-007', category: 'publication_event', priority: 'high', status: 'unread',
    title: 'Classement national mis à jour — Kyorugi Seniors',
    message: 'Le classement national Kyorugi Seniors a été mis à jour suite à la compétition du jour. 156 athlètes reclassés. Publication officielle sur le portail public.',
    roleTarget: 'coach', userId: 'OFF-0003', userName: 'Directeur Technique',
    competitionName: 'Championnat National Kyorugi 2024',
    actionDetail: '156 athlètes reclassés | Portail public mis à jour',
    timestamp: new Date(Date.now() - 30 * 60000).toISOString(),
  },
  {
    id: 'alert-008', category: 'security_breach', priority: 'high', status: 'read',
    title: 'Connexion suspecte — Compte arbitre inactif',
    message: 'Connexion détectée sur le compte de l\'arbitre Seydou Traoré (inactif depuis 6 mois). IP: 41.82.17.203. Session terminée automatiquement. Vérification requise.',
    roleTarget: 'official', userId: 'ARB-0089', userName: 'Seydou Traoré',
    ipAddress: '41.82.17.203', actionDetail: 'Session forcée — Compte inactif 6 mois',
    timestamp: new Date(Date.now() - 45 * 60000).toISOString(),
  },
  {
    id: 'alert-009', category: 'score_submission', priority: 'low', status: 'read',
    title: 'Score corrigé — Tatami 4, Match KYO-2024-078',
    message: 'Correction de score approuvée pour le match KYO-2024-078. Score initial 8-6 corrigé en 8-7 suite à réclamation validée par l\'officiel de table.',
    roleTarget: 'arbitre', userId: 'ARB-0022', userName: 'Oumar Sy',
    competitionName: 'Championnat National Kyorugi 2024', tatamiId: 'T4', matchId: 'KYO-2024-078',
    actionDetail: 'Correction: 8-6 → 8-7 | Réclamation validée',
    timestamp: new Date(Date.now() - 60 * 60000).toISOString(),
  },
  {
    id: 'alert-010', category: 'publication_event', priority: 'medium', status: 'acknowledged',
    title: 'Certificats générés — Podium -57kg Dames',
    message: '3 certificats de médaille générés et envoyés pour la catégorie -57kg Dames. Or: Aïssatou Bah, Argent: Mariama Diallo, Bronze: Kadiatou Camara.',
    roleTarget: 'official', userId: 'OFF-0011', userName: 'Responsable Certifications',
    competitionName: 'Championnat National Kyorugi 2024',
    actionDetail: '3 certificats PDF générés | Envoi email automatique',
    timestamp: new Date(Date.now() - 90 * 60000).toISOString(),
    acknowledgedAt: new Date(Date.now() - 80 * 60000).toISOString(), acknowledgedBy: 'Officiel Principal',
  },
  {
    id: 'alert-011', category: 'conflict_detection', priority: 'medium', status: 'dismissed',
    title: 'Alerte conflit — Résolu manuellement',
    message: 'Le conflit signalé pour l\'arbitre Cheikh Fall a été résolu manuellement. L\'arbitre a été réassigné au tatami 5 sans conflit d\'intérêt.',
    roleTarget: 'official', userId: 'ARB-0067', userName: 'Cheikh Fall',
    competitionName: 'Coupe Régionale Poomsae', tatamiId: 'T5',
    actionDetail: 'Résolu: Réassignation tatami 5',
    timestamp: new Date(Date.now() - 120 * 60000).toISOString(),
  },
  {
    id: 'alert-012', category: 'score_submission', priority: 'high', status: 'unread',
    title: 'Score contesté — Réclamation déposée',
    message: 'Le coach Ibrahima Dieng a déposé une réclamation sur le score du match KYO-2024-095. Score contesté: 5-8. Révision vidéo demandée. Délai: 5 minutes.',
    roleTarget: 'coach', userId: 'COA-0034', userName: 'Ibrahima Dieng',
    competitionName: 'Championnat National Kyorugi 2024', tatamiId: 'T2', matchId: 'KYO-2024-095',
    actionDetail: 'Réclamation #RC-2024-012 | Révision vidéo en cours',
    timestamp: new Date(Date.now() - 3 * 60000).toISOString(), isLive: true,
  },
];

// ─── Utility ──────────────────────────────────────────────────────────────────
function formatRelativeTime(ts: string): string {
  const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `il y a ${diff}s`;
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)}h`;
  return `il y a ${Math.floor(diff / 86400)}j`;
}

function formatFullTime(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// ─── Alert Card ───────────────────────────────────────────────────────────────
interface AlertCardProps {
  alert: LiveAlert;
  onAcknowledge: (id: string) => void;
  onDismiss: (id: string) => void;
  onMarkRead: (id: string) => void;
  expanded: boolean;
  onToggleExpand: (id: string) => void;
}

function AlertCard({ alert, onAcknowledge, onDismiss, onMarkRead, expanded, onToggleExpand }: AlertCardProps) {
  const cat = categoryConfig[alert.category];
  const pri = priorityConfig[alert.priority];
  const PriIcon = pri.icon;
  const CatIcon = cat.icon;
  const isUnread = alert.status === 'unread';
  const isAcknowledged = alert.status === 'acknowledged';
  const isDismissed = alert.status === 'dismissed';

  return (
    <div
      className={`relative rounded-xl border transition-all duration-200 ${
        isDismissed ? 'opacity-50' : ''
      } ${isUnread ? `${cat.border} shadow-sm` : 'border-slate-200'} ${
        alert.isLive ? 'ring-2 ring-offset-1 ' + cat.ring : ''
      } bg-white overflow-hidden`}
    >
      {/* Live pulse indicator */}
      {alert.isLive && (
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
          </span>
          <span className="text-xs font-semibold text-red-600 uppercase tracking-wide">Live</span>
        </div>
      )}

      <div className="p-4">
        <div className="flex items-start gap-3">
          {/* Category icon */}
          <div className={`flex-shrink-0 w-9 h-9 rounded-lg ${cat.bg} ${cat.border} border flex items-center justify-center`}>
            <CatIcon className={`w-4.5 h-4.5 ${cat.color}`} size={18} />
          </div>

          <div className="flex-1 min-w-0 pr-16">
            {/* Header row */}
            <div className="flex items-center gap-2 flex-wrap mb-1">
              {isUnread && (
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${pri.bg} ${pri.color} ${pri.border}`}>
                  <PriIcon size={10} />
                  {pri.label}
                </span>
              )}
              {isAcknowledged && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                  <CheckCircle2 size={10} />
                  Acquitté
                </span>
              )}
              {isDismissed && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                  <EyeOff size={10} />
                  Ignoré
                </span>
              )}
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cat.bg} ${cat.color} border ${cat.border}`}>
                {cat.label}
              </span>
            </div>

            <h3 className={`text-sm font-semibold leading-snug ${isUnread ? 'text-slate-900' : 'text-slate-600'} mb-1`}>
              {alert.title}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{alert.message}</p>

            {/* Meta row */}
            <div className="flex items-center gap-3 mt-2 flex-wrap">
              {alert.userName && (
                <span className="flex items-center gap-1 text-xs text-slate-500">
                  <UserCog size={11} />
                  {alert.userName}
                  {alert.userId && <span className="text-slate-400">({alert.userId})</span>}
                </span>
              )}
              {alert.tatamiId && (
                <span className="flex items-center gap-1 text-xs text-slate-500">
                  <Activity size={11} />
                  {alert.tatamiId}
                </span>
              )}
              {alert.ipAddress && (
                <span className="flex items-center gap-1 text-xs text-red-500 font-mono">
                  <Lock size={11} />
                  {alert.ipAddress}
                </span>
              )}
              <span className="flex items-center gap-1 text-xs text-slate-400">
                <Clock size={11} />
                {formatRelativeTime(alert.timestamp)}
              </span>
            </div>
          </div>
        </div>

        {/* Expanded detail */}
        {expanded && (
          <div className={`mt-3 pt-3 border-t ${cat.border} space-y-2`}>
            <div className={`rounded-lg ${cat.bg} border ${cat.border} p-3 text-xs text-slate-700 leading-relaxed`}>
              {alert.message}
            </div>
            {alert.actionDetail && (
              <div className="flex items-start gap-2 text-xs text-slate-600">
                <Info size={12} className="mt-0.5 flex-shrink-0 text-slate-400" />
                <span>{alert.actionDetail}</span>
              </div>
            )}
            {alert.competitionName && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Trophy size={12} className="text-orange-500" />
                <span>{alert.competitionName}</span>
              </div>
            )}
            {alert.matchId && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Swords size={12} className="text-blue-500" />
                <span>Match: {alert.matchId}</span>
              </div>
            )}
            {alert.acknowledgedAt && (
              <div className="flex items-center gap-2 text-xs text-blue-600">
                <CheckCircle2 size={12} />
                <span>Acquitté le {formatFullTime(alert.acknowledgedAt)} par {alert.acknowledgedBy}</span>
              </div>
            )}
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Clock size={12} />
              <span>{new Date(alert.timestamp).toLocaleString('fr-FR')}</span>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100">
          <button
            onClick={() => onToggleExpand(alert.id)}
            className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 transition-colors"
          >
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {expanded ? 'Réduire' : 'Détails'}
          </button>
          <div className="flex items-center gap-2">
            {isUnread && (
              <button
                onClick={() => onMarkRead(alert.id)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors border border-slate-200"
              >
                <Eye size={11} />
                Lu
              </button>
            )}
            {(isUnread || alert.status === 'read') && (
              <button
                onClick={() => onAcknowledge(alert.id)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors border ${cat.bg} ${cat.color} ${cat.border} hover:opacity-80`}
              >
                <Check size={11} />
                Acquitter
              </button>
            )}
            {!isDismissed && (
              <button
                onClick={() => onDismiss(alert.id)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-400 hover:bg-slate-100 transition-colors border border-slate-200"
              >
                <X size={11} />
                Ignorer
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function CentralNotificationInboxPage() {
  const { user, profile } = useAuth();
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [isConnected, setIsConnected] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [activeCategory, setActiveCategory] = useState<AlertCategory>('all');
  const [activePriority, setActivePriority] = useState<AlertPriority | 'all'>('all');
  const [activeRole, setActiveRole] = useState<RoleFilter>('all');
  const [activeStatus, setActiveStatus] = useState<AlertStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Expanded cards
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Live alert counter for animation
  const [newAlertCount, setNewAlertCount] = useState(0);
  const prevAlertsRef = useRef<string[]>([]);

  // ── Load alerts ──────────────────────────────────────────────────────────
  const loadAlerts = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      // Try Supabase first
      const supabase = createClient();
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .in('type', ['score', 'match_result', 'score_dispute', 'role_action', 'competition', 'designation'])
        .order('created_at', { ascending: false })
        .limit(80);

      if (!error && data && data.length > 0) {
        const mapped: LiveAlert[] = data.map((n: any) => {
          const meta = parseNotifMeta(n);
          return {
            id: n.id,
            category: mapTypeToCategory(n.type, meta),
            priority: n.priority === 'high' ? 'high' : n.priority === 'low' ? 'low' : 'medium',
            status: n.is_dismissed ? 'dismissed' : n.is_read ? 'read' : 'unread',
            title: n.title,
            message: n.message,
            roleTarget: mapRoleTarget(n.role_target),
            userId: n.source_id,
            userName: meta?.userName,
            competitionName: meta?.competitionName,
            tatamiId: meta?.tatamiId,
            matchId: meta?.matchId,
            actionDetail: buildActionDetail(meta),
            timestamp: n.created_at,
            isLive: !n.is_read && (Date.now() - new Date(n.created_at).getTime()) < 10 * 60000,
          };
        });
        setAlerts(mapped);
      } else {
        setAlerts(generateMockAlerts());
      }
      setIsConnected(true);
      setLastRefresh(new Date());
    } catch {
      setAlerts(generateMockAlerts());
      setIsConnected(false);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  function parseNotifMeta(n: any): Record<string, any> | null {
    try {
      if (n.metadata && typeof n.metadata === 'object') return n.metadata;
      if (n.meta && typeof n.meta === 'string') return JSON.parse(n.meta);
    } catch { /* ignore */ }
    return null;
  }

  function buildActionDetail(meta: Record<string, any> | null): string | undefined {
    if (!meta) return undefined;
    const parts: string[] = [];
    if (meta.redAthlete && meta.blueAthlete) {
      parts.push(`${meta.redAthlete} ${meta.redScore ?? 0}pts vs ${meta.blueAthlete} ${meta.blueScore ?? 0}pts`);
    }
    if (meta.winner && meta.winner !== 'En attente') parts.push(`Vainqueur: ${meta.winner}`);
    if (meta.decisionType) parts.push(`Décision: ${meta.decisionType}`);
    if (meta.category) parts.push(`Catégorie: ${meta.category}`);
    if (meta.reason) parts.push(`Motif: ${meta.reason}`);
    return parts.length > 0 ? parts.join(' | ') : undefined;
  }

  function mapTypeToCategory(type: string, meta?: Record<string, any> | null): AlertCategory {
    if (type === 'score') return 'score_submission';
    if (type === 'score_dispute') return 'score_submission';
    if (type === 'match_result') {
      // Disputes filed via competition_protests come as match_result with source='score_dispute'
      if (meta?.source === 'score_dispute') return 'score_submission';
      return 'score_submission';
    }
    if (['role_action', 'designation'].includes(type)) return 'conflict_detection';
    if (['competition'].includes(type)) return 'publication_event';
    return 'publication_event';
  }

  function mapRoleTarget(role?: string): RoleFilter {
    if (role === 'arbitre') return 'arbitre';
    if (role === 'coach') return 'coach';
    if (['federation', 'ligue'].includes(role || '')) return 'official';
    return 'all';
  }

  useEffect(() => { loadAlerts(); }, [loadAlerts]);

  // Realtime subscription — listens for arbiter score submissions and disputes
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('central-inbox-realtime')
       .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        const n = payload.new as any;
        const meta = (() => {
          try {
            if (n.metadata && typeof n.metadata === 'object') return n.metadata;
            if (n.meta && typeof n.meta === 'string') return JSON.parse(n.meta);
          } catch { /* ignore */ }
          return null;
        })();

        const category = mapTypeToCategory(n.type, meta);

        // Determine priority: score submissions and disputes are always high
        const isScoreEvent = ['score', 'match_result', 'score_dispute'].includes(n.type);
        const priority: AlertPriority = isScoreEvent ? 'high' : 'medium';

        const newAlert: LiveAlert = {
          id: n.id,
          category,
          priority,
          status: 'unread',
          title: n.title,
          message: n.message,
          roleTarget: mapRoleTarget(n.role_target),
          userId: n.source_id,
          userName: meta?.userName,
          competitionName: meta?.competitionName,
          tatamiId: meta?.tatamiId,
          matchId: meta?.matchId,
          actionDetail: buildActionDetail(meta),
          timestamp: n.created_at,
          isLive: true,
        };
        setAlerts(prev => [newAlert, ...prev]);
        setNewAlertCount(c => c + 1);
        setTimeout(() => setNewAlertCount(c => Math.max(0, c - 1)), 5000);
      })
       .subscribe((status: string) => {
        setIsConnected(status === 'SUBSCRIBED');
      });
    return () => { supabase.removeChannel(channel); };
  }, []);

  // ── Alert actions ────────────────────────────────────────────────────────
  const handleAcknowledge = useCallback((id: string) => {
    setAlerts(prev => prev.map(a => a.id === id
       ? { ...a, status: 'acknowledged', acknowledgedAt: new Date().toISOString(), acknowledgedBy: profile?.fullName || 'Utilisateur' }
      : a
    ));
  }, [profile]);

  const handleDismiss = useCallback((id: string) => {
    setAlerts(prev => prev.map(a => a.id === id ? { ...a, status: 'dismissed' } : a));
  }, []);

  const handleMarkRead = useCallback((id: string) => {
    setAlerts(prev => prev.map(a => a.id === id ? { ...a, status: 'read', isLive: false } : a));
  }, []);

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const handleAcknowledgeAll = useCallback(() => {
    setAlerts(prev => prev.map(a =>
      a.status === 'unread' || a.status === 'read'
         ? { ...a, status: 'acknowledged', acknowledgedAt: new Date().toISOString(), acknowledgedBy: profile?.fullName || 'Utilisateur' }
        : a
    ));
  }, [profile]);

  const handleRefresh = useCallback(() => { loadAlerts(true); }, [loadAlerts]);

  // ── Filtered alerts ──────────────────────────────────────────────────────
  const filteredAlerts = alerts.filter(a => {
    if (activeCategory !== 'all' && a.category !== activeCategory) return false;
    if (activePriority !== 'all' && a.priority !== activePriority) return false;
    if (activeRole !== 'all' && a.roleTarget !== activeRole && a.roleTarget !== 'all') return false;
    if (activeStatus !== 'all' && a.status !== activeStatus) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        a.title.toLowerCase().includes(q) ||
        a.message.toLowerCase().includes(q) ||
        (a.userName?.toLowerCase().includes(q) ?? false) ||
        (a.userId?.toLowerCase().includes(q) ?? false) ||
        (a.ipAddress?.toLowerCase().includes(q) ?? false) ||
        (a.matchId?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  // ── KPIs ─────────────────────────────────────────────────────────────────
  const kpis = {
    total: alerts.length,
    unread: alerts.filter(a => a.status === 'unread').length,
    critical: alerts.filter(a => a.priority === 'critical' && a.status === 'unread').length,
    live: alerts.filter(a => a.isLive).length,
    score_submissions: alerts.filter(a => a.category === 'score_submission').length,
    conflicts: alerts.filter(a => a.category === 'conflict_detection').length,
    security: alerts.filter(a => a.category === 'security_breach').length,
    publications: alerts.filter(a => a.category === 'publication_event').length,
  };

  const categories: AlertCategory[] = ['all', 'score_submission', 'conflict_detection', 'security_breach', 'publication_event'];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center shadow-md">
                <Inbox className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 leading-tight">Boîte de Notifications Centralisée</h1>
                <p className="text-sm text-slate-500">Arbitres · Officiels · Coaches — Alertes temps réel</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Connection status */}
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
              isConnected ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'
            }`}>
              {isConnected ? <Wifi size={13} /> : <WifiOff size={13} />}
              {isConnected ? 'Connecté' : 'Hors ligne'}
            </div>
            {/* Last refresh */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-500 bg-white border border-slate-200">
              <Clock size={12} />
              {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </div>
            {/* Refresh */}
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
            {/* Acknowledge all */}
            {kpis.unread > 0 && (
              <button
                onClick={handleAcknowledgeAll}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-white hover:bg-slate-700 transition-colors"
              >
                <CheckCheck size={13} />
                Tout acquitter ({kpis.unread})
              </button>
            )}
          </div>
        </div>

        {/* ── KPI Cards ───────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mb-6">
          {[
            { label: 'Total', value: kpis.total, icon: Bell, color: 'text-slate-600', bg: 'bg-slate-100' },
            { label: 'Non lus', value: kpis.unread, icon: BellOff, color: 'text-blue-600', bg: 'bg-blue-100' },
            { label: 'Critiques', value: kpis.critical, icon: Flame, color: 'text-red-600', bg: 'bg-red-100' },
            { label: 'En direct', value: kpis.live, icon: Radio, color: 'text-rose-600', bg: 'bg-rose-100' },
            { label: 'Scores', value: kpis.score_submissions, icon: Target, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Conflits', value: kpis.conflicts, icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Sécurité', value: kpis.security, icon: Shield, color: 'text-red-600', bg: 'bg-red-50' },
            { label: 'Publications', value: kpis.publications, icon: Send, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <div key={label} className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col items-center gap-1 shadow-sm">
              <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center`}>
                <Icon size={16} className={color} />
              </div>
              <span className="text-lg font-bold text-slate-900">{value}</span>
              <span className="text-xs text-slate-500 text-center leading-tight">{label}</span>
            </div>
          ))}
        </div>

        {/* ── Category Tabs ────────────────────────────────────────────────── */}
        <div className="flex gap-2 mb-4 overflow-x-auto pb-1 scrollbar-hide">
          {categories.map(cat => {
            const cfg = categoryConfig[cat];
            const CatIcon = cfg.icon;
            const count = cat === 'all' ? alerts.length : alerts.filter(a => a.category === cat).length;
            const unreadCount = cat === 'all' ? kpis.unread : alerts.filter(a => a.category === cat && a.status === 'unread').length;
            const isActive = activeCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all border ${
                  isActive
                    ? `bg-gradient-to-r ${cfg.gradient} text-white border-transparent shadow-md`
                    : `bg-white ${cfg.color} ${cfg.border} hover:${cfg.bg}`
                }`}
              >
                <CatIcon size={14} />
                <span>{cfg.label}</span>
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${
                  isActive ? 'bg-white/20 text-white' : `${cfg.bg} ${cfg.color}`
                }`}>{count}</span>
                {unreadCount > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${
                    isActive ? 'bg-red-400 text-white' : 'bg-red-100 text-red-600'
                  }`}>{unreadCount}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── Search & Filters ─────────────────────────────────────────────── */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 mb-4 shadow-sm">
          <div className="flex items-center gap-3 flex-wrap">
            {/* Search */}
            <div className="relative flex-1 min-w-48">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher par titre, utilisateur, IP, match ID..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Filter toggle */}
            <button
              onClick={() => setShowFilters(f => !f)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                showFilters ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal size={14} />
              Filtres
            </button>

            {/* Reset */}
            {(activePriority !== 'all' || activeRole !== 'all' || activeStatus !== 'all' || searchQuery) && (
              <button
                onClick={() => { setActivePriority('all'); setActiveRole('all'); setActiveStatus('all'); setSearchQuery(''); }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-500 hover:text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors"
              >
                <RotateCcw size={13} />
                Réinitialiser
              </button>
            )}

            <span className="text-sm text-slate-500 ml-auto">{filteredAlerts.length} alerte{filteredAlerts.length !== 1 ? 's' : ''}</span>
          </div>

          {/* Expanded filters */}
          {showFilters && (
            <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Priority filter */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Priorité</label>
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'critical', 'high', 'medium', 'low'] as const).map(p => (
                    <button
                      key={p}
                      onClick={() => setActivePriority(p)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                        activePriority === p
                          ? 'bg-slate-800 text-white border-slate-800'
                          : p === 'all' ? 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          : `${priorityConfig[p as AlertPriority].bg} ${priorityConfig[p as AlertPriority].color} ${priorityConfig[p as AlertPriority].border}`
                      }`}
                    >
                      {p === 'all' ? 'Toutes' : priorityConfig[p as AlertPriority].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Role filter */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Rôle cible</label>
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'arbitre', 'official', 'coach'] as RoleFilter[]).map(r => {
                    const rc = roleConfig[r];
                    const RIcon = rc.icon;
                    return (
                      <button
                        key={r}
                        onClick={() => setActiveRole(r)}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                          activeRole === r
                            ? 'bg-slate-800 text-white border-slate-800' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <RIcon size={11} />
                        {rc.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Status filter */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wide">Statut</label>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    { key: 'all', label: 'Tous' },
                    { key: 'unread', label: 'Non lus' },
                    { key: 'read', label: 'Lus' },
                    { key: 'acknowledged', label: 'Acquittés' },
                    { key: 'dismissed', label: 'Ignorés' },
                  ] as const).map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => setActiveStatus(key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                        activeStatus === key
                          ? 'bg-slate-800 text-white border-slate-800' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Alert List ───────────────────────────────────────────────────── */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Loader2 className="w-8 h-8 text-slate-400 animate-spin" />
            <p className="text-sm text-slate-500">Chargement des alertes...</p>
          </div>
        ) : filteredAlerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 bg-white rounded-xl border border-slate-200">
            <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center">
              <BellOff className="w-7 h-7 text-slate-400" />
            </div>
            <p className="text-base font-semibold text-slate-700">Aucune alerte trouvée</p>
            <p className="text-sm text-slate-400">Modifiez vos filtres ou attendez de nouvelles alertes.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Live alerts banner */}
            {kpis.live > 0 && (
              <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 text-white text-sm font-semibold shadow-md">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white"></span>
                </span>
                <Radio size={14} />
                {kpis.live} alerte{kpis.live > 1 ? 's' : ''} en temps réel — Attention requise
                <ArrowUpRight size={14} className="ml-auto" />
              </div>
            )}

            {filteredAlerts.map(alert => (
              <AlertCard
                key={alert.id}
                alert={alert}
                onAcknowledge={handleAcknowledge}
                onDismiss={handleDismiss}
                onMarkRead={handleMarkRead}
                expanded={expandedIds.has(alert.id)}
                onToggleExpand={handleToggleExpand}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
