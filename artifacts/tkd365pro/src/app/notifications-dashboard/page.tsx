'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Bell, CheckCheck, Check, X, Search, RefreshCw, Shield, Trophy, UserCheck, AlertTriangle, Info, ChevronRight, Inbox, Archive, Zap, Users, CalendarDays, Award, Star, CreditCard, Activity, CheckCircle2, Eye, SlidersHorizontal, TrendingUp, Swords, BookOpen, UserCog, Settings, Mail, Smartphone, ToggleLeft, ToggleRight, Save, Loader2 } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────
type DashboardTab = 'all' | 'approvals' | 'competition' | 'registrations' | 'system';
type PriorityFilter = 'all' | 'high' | 'medium' | 'low';
type StatusFilter = 'all' | 'unread' | 'read';
type RightPanelTab = 'approvals' | 'preferences';

interface DashboardNotification {
  id: string;
  type: string;
  category: DashboardTab;
  priority: 'high' | 'medium' | 'low';
  title: string;
  message: string;
  isRead: boolean;
  isDismissed: boolean;
  actionUrl?: string | null;
  actionLabel?: string | null;
  createdAt: string;
  meta?: string | null;
}

interface ApprovalItem {
  id: string;
  label: string;
  subtitle: string;
  type: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  actionUrl: string;
}

interface KpiCard {
  label: string;
  value: number;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  href: string;
}

interface NotifPref {
  notifType: string;
  inApp: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  minPriority: 'low' | 'medium' | 'high';
}

// ─── Notification type labels ─────────────────────────────────────────────────
const NOTIF_TYPE_LABELS: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  match_result:        { label: 'Résultats de matchs',     icon: Swords,        color: 'text-red-600' },
  event_update:        { label: 'Mises à jour événements', icon: CalendarDays,  color: 'text-blue-600' },
  certification:       { label: 'Certifications',          icon: Award,         color: 'text-yellow-600' },
  role_action:         { label: 'Actions de rôle',         icon: UserCog,       color: 'text-purple-600' },
  designation:         { label: 'Désignations',            icon: Shield,        color: 'text-indigo-600' },
  formation:           { label: 'Formations',              icon: BookOpen,      color: 'text-teal-600' },
  competition:         { label: 'Compétitions',            icon: Trophy,        color: 'text-primary-600' },
  grade:               { label: 'Grades & ceintures',      icon: Star,          color: 'text-orange-600' },
  payment:             { label: 'Paiements',               icon: CreditCard,    color: 'text-emerald-600' },
  score:               { label: 'Scores & résultats',      icon: TrendingUp,    color: 'text-rose-600' },
  training_assignment: { label: 'Entraînements',           icon: Users,         color: 'text-cyan-600' },
  performance_alert:   { label: 'Alertes performance',     icon: AlertTriangle, color: 'text-amber-600' },
};

const PRIORITY_OPTIONS: { value: 'low' | 'medium' | 'high'; label: string }[] = [
  { value: 'low',    label: 'Toutes (Info+)' },
  { value: 'medium', label: 'Normal+' },
  { value: 'high',   label: 'Urgent seulement' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "à l'instant";
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `il y a ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'hier';
  return `il y a ${days} jours`;
}

function mapNotifRow(row: Record<string, unknown>): DashboardNotification {
  const type = (row.type as string) || 'event_update';
  let category: DashboardTab = 'system';
  if (['certification', 'grade', 'role_action', 'formation'].includes(type)) category = 'approvals';
  else if (['competition', 'match_result', 'designation', 'score'].includes(type)) category = 'competition';
  else if (['event_update', 'payment', 'training_assignment'].includes(type)) category = 'registrations';
  return {
    id: row.id as string,
    type,
    category,
    priority: (row.priority as 'high' | 'medium' | 'low') || 'low',
    title: row.title as string,
    message: row.message as string,
    isRead: row.is_read as boolean,
    isDismissed: row.is_dismissed as boolean,
    actionUrl: row.action_url as string | null,
    actionLabel: row.action_label as string | null,
    createdAt: row.created_at as string,
    meta: row.meta as string | null,
  };
}

function mapPrefRow(row: Record<string, unknown>): NotifPref {
  return {
    notifType:    row.notif_type as string,
    inApp:        row.in_app as boolean,
    emailEnabled: row.email_enabled as boolean,
    pushEnabled:  row.push_enabled as boolean,
    minPriority:  (row.min_priority as 'low' | 'medium' | 'high') || 'low',
  };
}

function defaultPrefs(): NotifPref[] {
  return Object.keys(NOTIF_TYPE_LABELS).map((t) => ({
    notifType: t,
    inApp: true,
    emailEnabled: false,
    pushEnabled: false,
    minPriority: 'low' as const,
  }));
}

// ─── Tab Config ───────────────────────────────────────────────────────────────
const tabConfig: { key: DashboardTab; label: string; icon: React.ElementType; color: string }[] = [
  { key: 'all',           label: 'Toutes',              icon: Bell,        color: 'text-navy-600' },
  { key: 'approvals',     label: 'Approbations',        icon: Shield,      color: 'text-purple-600' },
  { key: 'competition',   label: 'Compétitions',        icon: Trophy,      color: 'text-primary-600' },
  { key: 'registrations', label: 'Inscriptions',        icon: UserCheck,   color: 'text-emerald-600' },
  { key: 'system',        label: 'Système',             icon: Activity,    color: 'text-blue-600' },
];

const priorityConfig = {
  high:   { label: 'Urgent', dot: 'bg-red-500',    badge: 'bg-red-50 text-red-600 border-red-200' },
  medium: { label: 'Normal', dot: 'bg-orange-400', badge: 'bg-orange-50 text-orange-600 border-orange-200' },
  low:    { label: 'Info',   dot: 'bg-green-500',  badge: 'bg-green-50 text-green-600 border-green-200' },
};

const typeIconMap: Record<string, React.ElementType> = {
  certification:       Award,
  grade:               Star,
  role_action:         UserCog,
  formation:           BookOpen,
  competition:         Trophy,
  match_result:        Swords,
  designation:         Shield,
  score:               TrendingUp,
  event_update:        CalendarDays,
  payment:             CreditCard,
  training_assignment: Users,
  performance_alert:   AlertTriangle,
};

// ─── Approval Panel ───────────────────────────────────────────────────────────
function ApprovalPanel({ items, onAcknowledge }: { items: ApprovalItem[]; onAcknowledge: (id: string) => void }) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center">
        <CheckCircle2 className="w-12 h-12 text-emerald-400 mb-3" />
        <p className="text-sm font-600 text-navy-700">Aucune approbation en attente</p>
        <p className="text-xs text-navy-400 mt-1">Toutes les demandes ont été traitées</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {items.map((item) => (
        <div key={item.id} className="flex items-start gap-3 p-3 rounded-xl border border-navy-100 bg-white hover:border-purple-200 hover:bg-purple-50/30 transition-all group">
          <div className="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center shrink-0 mt-0.5">
            <Shield className="w-4 h-4 text-purple-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-600 text-navy-800 truncate">{item.label}</p>
            <p className="text-xs text-navy-500 mt-0.5 truncate">{item.subtitle}</p>
            <p className="text-xs text-navy-400 mt-1">{timeAgo(item.createdAt)}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href={item.actionUrl}
              className="px-2.5 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-600 hover:bg-purple-700 transition-colors flex items-center gap-1"
            >
              <Eye className="w-3 h-3" />
              Voir
            </Link>
            <button
              onClick={() => onAcknowledge(item.id)}
              className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-100 transition-colors"
              title="Accuser réception"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Preferences Panel ────────────────────────────────────────────────────────
function PreferencesPanel({
  prefs,
  saving,
  saved,
  onChange,
  onSave,
}: {
  prefs: NotifPref[];
  saving: boolean;
  saved: boolean;
  onChange: (type: string, field: keyof NotifPref, value: boolean | string) => void;
  onSave: () => void;
}) {
  return (
    <div className="space-y-3">
      {/* Header row */}
      <div className="hidden sm:grid grid-cols-[1fr_auto_auto_auto_auto] gap-2 px-1 pb-1 border-b border-navy-100">
        <span className="text-[10px] font-700 text-navy-400 uppercase tracking-wide">Type</span>
        <span className="text-[10px] font-700 text-navy-400 uppercase tracking-wide text-center w-10">App</span>
        <span className="text-[10px] font-700 text-navy-400 uppercase tracking-wide text-center w-10">Email</span>
        <span className="text-[10px] font-700 text-navy-400 uppercase tracking-wide text-center w-10">Push</span>
        <span className="text-[10px] font-700 text-navy-400 uppercase tracking-wide w-28">Priorité min.</span>
      </div>

      {prefs.map((pref) => {
        const cfg = NOTIF_TYPE_LABELS[pref.notifType];
        if (!cfg) return null;
        const TypeIcon = cfg.icon;
        return (
          <div key={pref.notifType} className="flex flex-col sm:grid sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-center gap-2 p-2.5 rounded-xl border border-navy-100 bg-navy-50/30 hover:bg-white hover:border-navy-200 transition-all">
            {/* Label */}
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-white border border-navy-100 flex items-center justify-center shrink-0">
                <TypeIcon className={`w-3.5 h-3.5 ${cfg.color}`} />
              </div>
              <span className="text-xs font-600 text-navy-700 truncate">{cfg.label}</span>
            </div>

            {/* Mobile labels + toggles */}
            <div className="flex items-center gap-3 sm:contents">
              {/* In-App */}
              <div className="flex flex-col items-center gap-0.5 sm:w-10">
                <span className="text-[9px] text-navy-400 sm:hidden">App</span>
                <button
                  onClick={() => onChange(pref.notifType, 'inApp', !pref.inApp)}
                  className={`transition-colors ${pref.inApp ? 'text-primary-600' : 'text-navy-300'}`}
                  title="Notifications in-app"
                >
                  {pref.inApp
                    ? <ToggleRight className="w-5 h-5" />
                    : <ToggleLeft className="w-5 h-5" />}
                </button>
              </div>

              {/* Email */}
              <div className="flex flex-col items-center gap-0.5 sm:w-10">
                <span className="text-[9px] text-navy-400 sm:hidden">Email</span>
                <button
                  onClick={() => onChange(pref.notifType, 'emailEnabled', !pref.emailEnabled)}
                  className={`transition-colors ${pref.emailEnabled ? 'text-blue-600' : 'text-navy-300'}`}
                  title="Notifications email"
                >
                  {pref.emailEnabled
                    ? <ToggleRight className="w-5 h-5" />
                    : <ToggleLeft className="w-5 h-5" />}
                </button>
              </div>

              {/* Push */}
              <div className="flex flex-col items-center gap-0.5 sm:w-10">
                <span className="text-[9px] text-navy-400 sm:hidden">Push</span>
                <button
                  onClick={() => onChange(pref.notifType, 'pushEnabled', !pref.pushEnabled)}
                  className={`transition-colors ${pref.pushEnabled ? 'text-emerald-600' : 'text-navy-300'}`}
                  title="Notifications push"
                >
                  {pref.pushEnabled
                    ? <ToggleRight className="w-5 h-5" />
                    : <ToggleLeft className="w-5 h-5" />}
                </button>
              </div>

              {/* Min Priority */}
              <div className="flex flex-col gap-0.5 sm:w-28">
                <span className="text-[9px] text-navy-400 sm:hidden">Priorité min.</span>
                <select
                  value={pref.minPriority}
                  onChange={(e) => onChange(pref.notifType, 'minPriority', e.target.value)}
                  className="text-[11px] font-500 text-navy-700 border border-navy-200 rounded-lg px-1.5 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-primary-300 w-full sm:w-28"
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        );
      })}

      {/* Save button */}
      <button
        onClick={onSave}
        disabled={saving}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-60 transition-colors mt-2"
      >
        {saving ? (
          <><Loader2 className="w-4 h-4 animate-spin" /> Enregistrement…</>
        ) : saved ? (
          <><CheckCircle2 className="w-4 h-4" /> Préférences sauvegardées</>
        ) : (
          <><Save className="w-4 h-4" /> Enregistrer les préférences</>
        )}
      </button>
    </div>
  );
}

// ─── Notification Row ─────────────────────────────────────────────────────────
function NotifRow({
  notif,
  selected,
  onSelect,
  onMarkRead,
  onAcknowledge,
}: {
  notif: DashboardNotification;
  selected: boolean;
  onSelect: (id: string) => void;
  onMarkRead: (id: string) => void;
  onAcknowledge: (id: string) => void;
}) {
  const RowIcon = typeIconMap[notif.type] || Bell;
  const pCfg = priorityConfig[notif.priority];

  return (
    <div
      className={`flex items-start gap-3 p-3.5 rounded-xl border transition-all cursor-pointer group ${
        !notif.isRead
          ? 'border-primary-200 bg-primary-50/40 hover:bg-primary-50/70' :'border-navy-100 bg-white hover:border-navy-200 hover:bg-navy-50/40'
      } ${selected ? 'ring-2 ring-primary-400 ring-offset-1' : ''}`}
      onClick={() => onMarkRead(notif.id)}
    >
      {/* Checkbox */}
      <button
        onClick={(e) => { e.stopPropagation(); onSelect(notif.id); }}
        className={`w-4 h-4 rounded border-2 shrink-0 mt-1 flex items-center justify-center transition-colors ${
          selected ? 'bg-primary-600 border-primary-600' : 'border-navy-300 hover:border-primary-400'
        }`}
      >
        {selected && <Check className="w-2.5 h-2.5 text-white" />}
      </button>

      {/* Priority dot */}
      <span className={`w-2 h-2 rounded-full shrink-0 mt-2 ${pCfg.dot}`} />

      {/* Icon */}
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
        notif.category === 'approvals' ? 'bg-purple-100' :
        notif.category === 'competition' ? 'bg-primary-100' :
        notif.category === 'registrations' ? 'bg-emerald-100' : 'bg-blue-100'
      }`}>
        <RowIcon className={`w-4 h-4 ${
          notif.category === 'approvals' ? 'text-purple-600' :
          notif.category === 'competition' ? 'text-primary-600' :
          notif.category === 'registrations' ? 'text-emerald-600' : 'text-blue-600'
        }`} />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className={`text-sm truncate ${!notif.isRead ? 'font-700 text-navy-900' : 'font-500 text-navy-700'}`}>
            {notif.title}
          </p>
          <span className="text-xs text-navy-400 shrink-0 mt-0.5">{timeAgo(notif.createdAt)}</span>
        </div>
        <p className="text-xs text-navy-500 mt-0.5 line-clamp-2">{notif.message}</p>
        <div className="flex items-center gap-2 mt-1.5">
          <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-600 border ${pCfg.badge}`}>
            {pCfg.label}
          </span>
          {notif.actionUrl && (
            <Link
              href={notif.actionUrl}
              onClick={(e) => e.stopPropagation()}
              className="text-xs text-primary-600 hover:text-primary-700 font-600 flex items-center gap-0.5"
            >
              {notif.actionLabel || 'Voir'} <ChevronRight className="w-3 h-3" />
            </Link>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
        {!notif.isRead && (
          <button
            onClick={(e) => { e.stopPropagation(); onMarkRead(notif.id); }}
            className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors"
            title="Marquer comme lu"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); onAcknowledge(notif.id); }}
          className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors"
          title="Accuser réception"
        >
          <Archive className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function NotificationsDashboardPage() {
  const supabase = createClient();
  const { user, role, loading: authLoading } = useAuth();

  const [notifications, setNotifications] = useState<DashboardNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DashboardTab>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState<ApprovalItem[]>([]);
  const [acknowledgedIds, setAcknowledgedIds] = useState<Set<string>>(new Set());

  // ── Preferences state ──────────────────────────────────────────────────────
  const [rightTab, setRightTab] = useState<RightPanelTab>('approvals');
  const [prefs, setPrefs] = useState<NotifPref[]>(defaultPrefs());
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);

  // ── Fetch notifications ────────────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_dismissed', false)
      .order('created_at', { ascending: false })
      .limit(200);
    if (!error && data) {
      setNotifications(data.map(mapNotifRow));
    }
    setLoading(false);
  }, [user, supabase]);

  // ── Fetch pending approvals ────────────────────────────────────────────────
  const fetchApprovals = useCallback(async () => {
    if (!user) return;
    const items: ApprovalItem[] = [];

    const { data: brackets } = await supabase
      .from('bracket_approval_requests')
      .select('id, competition_id, status:approval_status, created_at, competitions(name)')
      .eq('approval_status', 'pending')
      .order('created_at', { ascending: false })
      .limit(10);

    if (brackets) {
      brackets.forEach((b: Record<string, unknown>) => {
        const comp = b.competitions as Record<string, unknown> | null;
        items.push({
          id: `bracket-${b.id}`,
          label: `Validation tableau — ${comp?.name || 'Compétition'}`,
          subtitle: 'Approbation de tableau requise',
          type: 'bracket',
          status: 'pending',
          createdAt: b.created_at as string,
          actionUrl: '/bracket-approval-gate',
        });
      });
    }

    const { data: dossiers } = await supabase
      .from('club_dossier_reviews')
      .select('id, club_id, status, created_at, clubs(name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(10);

    if (dossiers) {
      dossiers.forEach((d: Record<string, unknown>) => {
        const club = d.clubs as Record<string, unknown> | null;
        items.push({
          id: `dossier-${d.id}`,
          label: `Dossier club — ${club?.name || 'Club'}`,
          subtitle: 'Révision de dossier en attente',
          type: 'dossier',
          status: 'pending',
          createdAt: d.created_at as string,
          actionUrl: '/federation-dossier-review',
        });
      });
    }

    const { data: regs } = await supabase
      .from('athlete_registrations')
      .select('id, athlete_id, status, created_at, athletes(full_name:name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(10);

    if (regs) {
      regs.forEach((r: Record<string, unknown>) => {
        const athlete = r.athletes as Record<string, unknown> | null;
        items.push({
          id: `reg-${r.id}`,
          label: `Inscription athlète — ${athlete?.full_name || 'Athlète'}`,
          subtitle: "Validation d'inscription requise",
          type: 'registration',
          status: 'pending',
          createdAt: r.created_at as string,
          actionUrl: '/athlete-registration-portal',
        });
      });
    }

    setPendingApprovals(items.filter((i) => !acknowledgedIds.has(i.id)));
  }, [user, supabase, acknowledgedIds]);

  // ── Fetch preferences ──────────────────────────────────────────────────────
  const fetchPrefs = useCallback(async () => {
    if (!user) return;
    setPrefsLoading(true);
    const { data, error } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', user.id);

    if (!error && data && data.length > 0) {
      const loaded = data.map(mapPrefRow);
      // Merge with defaults so all types are represented
      const merged = defaultPrefs().map((def) => {
        const found = loaded.find((l) => l.notifType === def.notifType);
        return found || def;
      });
      setPrefs(merged);
    }
    setPrefsLoading(false);
  }, [user, supabase]);

  useEffect(() => {
    if (!authLoading && user) {
      fetchNotifications();
      fetchApprovals();
      fetchPrefs();
    } else if (!authLoading && !user) {
      setLoading(false);
    }
  }, [authLoading, user, fetchNotifications, fetchApprovals, fetchPrefs]);

  // ── Real-time ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`notif-dashboard:${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, (payload) => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 2000);
        if (payload.eventType === 'INSERT') {
          setNotifications((prev) => [mapNotifRow(payload.new as Record<string, unknown>), ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          const updated = mapNotifRow(payload.new as Record<string, unknown>);
          setNotifications((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
        } else if (payload.eventType === 'DELETE') {
          setNotifications((prev) => prev.filter((n) => n.id !== (payload.old as Record<string, unknown>).id));
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, supabase]);

  // ── Filtering ──────────────────────────────────────────────────────────────
  const filtered = notifications.filter((n) => {
    if (n.isDismissed) return false;
    if (activeTab !== 'all' && n.category !== activeTab) return false;
    if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;
    if (statusFilter === 'unread' && n.isRead) return false;
    if (statusFilter === 'read' && !n.isRead) return false;
    if (search) {
      const q = search.toLowerCase();
      return n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q);
    }
    return true;
  });

  // ── KPI counts ─────────────────────────────────────────────────────────────
  const unreadCount = notifications.filter((n) => !n.isRead && !n.isDismissed).length;
  const highPriorityCount = notifications.filter((n) => n.priority === 'high' && !n.isDismissed).length;
  const competitionCount = notifications.filter((n) => n.category === 'competition' && !n.isDismissed).length;
  const registrationCount = notifications.filter((n) => n.category === 'registrations' && !n.isDismissed).length;

  // ── Actions ────────────────────────────────────────────────────────────────
  const markRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  };

  const markAllRead = async () => {
    if (!user) return;
    const ids = filtered.filter((n) => !n.isRead).map((n) => n.id);
    if (!ids.length) return;
    setNotifications((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, isRead: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).in('id', ids);
  };

  const acknowledgeNotif = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isDismissed: true } : n)));
    await supabase.from('notifications').update({ is_dismissed: true }).eq('id', id);
  };

  const acknowledgeApproval = (id: string) => {
    setAcknowledgedIds((prev) => new Set([...prev, id]));
    setPendingApprovals((prev) => prev.filter((a) => a.id !== id));
  };

  const acknowledgeSelected = async () => {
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

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(filtered.map((n) => n.id)));
  };

  // ── Preferences actions ────────────────────────────────────────────────────
  const handlePrefChange = (type: string, field: keyof NotifPref, value: boolean | string) => {
    setPrefs((prev) =>
      prev.map((p) => p.notifType === type ? { ...p, [field]: value } : p)
    );
    setPrefsSaved(false);
  };

  const savePrefs = async () => {
    if (!user) return;
    setPrefsSaving(true);
    const rows = prefs.map((p) => ({
      user_id:       user.id,
      notif_type:    p.notifType,
      in_app:        p.inApp,
      email_enabled: p.emailEnabled,
      push_enabled:  p.pushEnabled,
      min_priority:  p.minPriority,
    }));
    const { error } = await supabase
      .from('notification_preferences')
      .upsert(rows, { onConflict: 'user_id,notif_type' });
    setPrefsSaving(false);
    if (!error) {
      setPrefsSaved(true);
      setTimeout(() => setPrefsSaved(false), 3000);
    }
  };

  const kpis: KpiCard[] = [
    { label: 'Non lues', value: unreadCount, icon: Bell, color: 'text-primary-600', bg: 'bg-primary-50', border: 'border-primary-200', href: '#' },
    { label: 'Approbations', value: pendingApprovals.length, icon: Shield, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200', href: '/bracket-approval-gate' },
    { label: 'Alertes compétition', value: competitionCount, icon: Trophy, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200', href: '/competitions' },
    { label: 'Inscriptions', value: registrationCount, icon: UserCheck, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200', href: '/registration-management' },
    { label: 'Urgentes', value: highPriorityCount, icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', href: '#' },
  ];

  const tabCounts: Record<DashboardTab, number> = {
    all: notifications.filter((n) => !n.isDismissed).length,
    approvals: notifications.filter((n) => n.category === 'approvals' && !n.isDismissed).length,
    competition: competitionCount,
    registrations: registrationCount,
    system: notifications.filter((n) => n.category === 'system' && !n.isDismissed).length,
  };

  return (
    <div className="min-h-screen bg-navy-50 font-dm-sans">
      <TopBar />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-primary-600 flex items-center justify-center">
                <Bell className="w-5 h-5 text-white" />
              </div>
              Tableau de Bord Notifications
              {realtimePulse && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-600 animate-pulse">
                  <Zap className="w-3 h-3" /> Live
                </span>
              )}
            </h1>
            <p className="text-sm text-navy-500 mt-1">
              Approbations en attente, alertes compétitions, inscriptions et notifications système
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { fetchNotifications(); fetchApprovals(); }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 bg-white text-navy-600 text-sm font-600 hover:bg-navy-50 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
            <button
              onClick={markAllRead}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors"
            >
              <CheckCheck className="w-4 h-4" />
              <span className="hidden sm:inline">Tout marquer lu</span>
            </button>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {kpis.map((kpi) => {
            const KpiIcon = kpi.icon;
            return (
              <Link
                key={kpi.label}
                href={kpi.href}
                className={`flex items-center gap-3 p-4 rounded-2xl border ${kpi.border} ${kpi.bg} hover:shadow-md transition-all group`}
              >
                <div className="w-10 h-10 rounded-xl bg-white/70 flex items-center justify-center shrink-0 shadow-sm">
                  <KpiIcon className={`w-5 h-5 ${kpi.color}`} />
                </div>
                <div className="min-w-0">
                  <p className={`text-2xl font-800 ${kpi.color}`}>{kpi.value}</p>
                  <p className="text-xs font-600 text-navy-600 truncate">{kpi.label}</p>
                </div>
              </Link>
            );
          })}
        </div>

        {/* ── Main Grid ── */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">

          {/* ── Left: Notifications Feed ── */}
          <div className="xl:col-span-2 space-y-4">

            {/* Tabs */}
            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
              <div className="flex overflow-x-auto scrollbar-hide border-b border-navy-100">
                {tabConfig.map((tab) => {
                  const TabIcon = tab.icon;
                  const count = tabCounts[tab.key];
                  return (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex items-center gap-1.5 px-4 py-3.5 text-sm font-600 whitespace-nowrap border-b-2 transition-colors shrink-0 ${
                        activeTab === tab.key
                          ? 'border-primary-600 text-primary-700 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                      }`}
                    >
                      <TabIcon className={`w-4 h-4 ${activeTab === tab.key ? tab.color : ''}`} />
                      {tab.label}
                      {count > 0 && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-700 ${
                          activeTab === tab.key ? 'bg-primary-600 text-white' : 'bg-navy-100 text-navy-600'
                        }`}>
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Search + Filters */}
              <div className="p-3 border-b border-navy-100 flex items-center gap-2">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher une notification..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-navy-50"
                  />
                  {search && (
                    <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-600 transition-colors ${
                    showFilters ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-navy-200 text-navy-600 hover:bg-navy-50'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span className="hidden sm:inline">Filtres</span>
                </button>
              </div>

              {/* Expanded Filters */}
              {showFilters && (
                <div className="px-3 py-2.5 border-b border-navy-100 bg-navy-50/50 flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-600 text-navy-500">Priorité :</span>
                    {(['all', 'high', 'medium', 'low'] as PriorityFilter[]).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPriorityFilter(p)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-600 transition-colors ${
                          priorityFilter === p ? 'bg-primary-600 text-white' : 'bg-white border border-navy-200 text-navy-600 hover:bg-navy-50'
                        }`}
                      >
                        {p === 'all' ? 'Toutes' : p === 'high' ? 'Urgent' : p === 'medium' ? 'Normal' : 'Info'}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-600 text-navy-500">Statut :</span>
                    {(['all', 'unread', 'read'] as StatusFilter[]).map((s) => (
                      <button
                        key={s}
                        onClick={() => setStatusFilter(s)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-600 transition-colors ${
                          statusFilter === s ? 'bg-primary-600 text-white' : 'bg-white border border-navy-200 text-navy-600 hover:bg-navy-50'
                        }`}
                      >
                        {s === 'all' ? 'Tous' : s === 'unread' ? 'Non lus' : 'Lus'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Bulk Actions */}
              {selectedIds.size > 0 && (
                <div className="px-3 py-2 border-b border-navy-100 bg-primary-50 flex items-center justify-between gap-2">
                  <span className="text-xs font-600 text-primary-700">{selectedIds.size} sélectionné(s)</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={markSelectedRead}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-navy-200 text-xs font-600 text-navy-700 hover:bg-navy-50 transition-colors"
                    >
                      <Eye className="w-3 h-3" /> Marquer lus
                    </button>
                    <button
                      onClick={acknowledgeSelected}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-600 hover:bg-primary-700 transition-colors"
                    >
                      <Archive className="w-3 h-3" /> Accuser réception
                    </button>
                    <button onClick={() => setSelectedIds(new Set())} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-colors">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Select All */}
              {filtered.length > 0 && (
                <div className="px-3 py-2 border-b border-navy-100 flex items-center gap-2">
                  <button
                    onClick={toggleSelectAll}
                    className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
                      selectedIds.size === filtered.length && filtered.length > 0
                        ? 'bg-primary-600 border-primary-600' :'border-navy-300 hover:border-primary-400'
                    }`}
                  >
                    {selectedIds.size === filtered.length && filtered.length > 0 && (
                      <Check className="w-2.5 h-2.5 text-white" />
                    )}
                  </button>
                  <span className="text-xs text-navy-500 font-500">
                    {filtered.length} notification{filtered.length !== 1 ? 's' : ''}
                    {unreadCount > 0 && ` · ${unreadCount} non lue${unreadCount !== 1 ? 's' : ''}`}
                  </span>
                </div>
              )}

              {/* Notification List */}
              <div className="p-3 space-y-2 max-h-[600px] overflow-y-auto">
                {loading ? (
                  <div className="space-y-2">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div key={i} className="h-20 rounded-xl bg-navy-100 animate-pulse" />
                    ))}
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Inbox className="w-12 h-12 text-navy-300 mb-3" />
                    <p className="text-sm font-600 text-navy-600">Aucune notification</p>
                    <p className="text-xs text-navy-400 mt-1">
                      {search ? 'Aucun résultat pour cette recherche' : 'Vous êtes à jour !'}
                    </p>
                  </div>
                ) : (
                  filtered.map((notif) => (
                    <NotifRow
                      key={notif.id}
                      notif={notif}
                      selected={selectedIds.has(notif.id)}
                      onSelect={toggleSelect}
                      onMarkRead={markRead}
                      onAcknowledge={acknowledgeNotif}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          {/* ── Right: Approvals + Preferences ── */}
          <div className="space-y-4">

            {/* Right panel tab switcher */}
            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
              {/* Tab header */}
              <div className="flex border-b border-navy-100">
                <button
                  onClick={() => setRightTab('approvals')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-3 text-sm font-600 border-b-2 transition-colors ${
                    rightTab === 'approvals' ?'border-purple-600 text-purple-700 bg-purple-50/40' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                  <span>Approbations</span>
                  {pendingApprovals.length > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-700 ${
                      rightTab === 'approvals' ? 'bg-purple-600 text-white' : 'bg-navy-100 text-navy-600'
                    }`}>
                      {pendingApprovals.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setRightTab('preferences')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-3 text-sm font-600 border-b-2 transition-colors ${
                    rightTab === 'preferences' ?'border-primary-600 text-primary-700 bg-primary-50/40' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                  }`}
                >
                  <Settings className="w-4 h-4" />
                  <span>Préférences</span>
                </button>
              </div>

              {/* Panel content */}
              <div className="p-3 max-h-[480px] overflow-y-auto">
                {rightTab === 'approvals' ? (
                  <>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-700 text-navy-600">En attente de traitement</span>
                      <Link href="/bracket-approval-gate" className="text-xs text-primary-600 hover:text-primary-700 font-600 flex items-center gap-0.5">
                        Tout voir <ChevronRight className="w-3 h-3" />
                      </Link>
                    </div>
                    <ApprovalPanel items={pendingApprovals} onAcknowledge={acknowledgeApproval} />
                  </>
                ) : (
                  <>
                    <div className="mb-3">
                      <p className="text-xs font-700 text-navy-600">Canaux de notification par type</p>
                      <p className="text-[11px] text-navy-400 mt-0.5">Activez ou désactivez les canaux et définissez la priorité minimale pour chaque type.</p>
                    </div>
                    {/* Channel legend */}
                    <div className="flex items-center gap-3 mb-3 px-1">
                      <div className="flex items-center gap-1 text-[10px] text-navy-500">
                        <Bell className="w-3 h-3 text-primary-600" /> App
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-navy-500">
                        <Mail className="w-3 h-3 text-blue-600" /> Email
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-navy-500">
                        <Smartphone className="w-3 h-3 text-emerald-600" /> Push
                      </div>
                    </div>
                    {prefsLoading ? (
                      <div className="space-y-2">
                        {[1, 2, 3, 4].map((i) => (
                          <div key={i} className="h-10 rounded-xl bg-navy-100 animate-pulse" />
                        ))}
                      </div>
                    ) : (
                      <PreferencesPanel
                        prefs={prefs}
                        saving={prefsSaving}
                        saved={prefsSaved}
                        onChange={handlePrefChange}
                        onSave={savePrefs}
                      />
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Competition Alerts */}
            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3.5 border-b border-navy-100">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center">
                    <Trophy className="w-4 h-4 text-amber-600" />
                  </div>
                  <span className="text-sm font-700 text-navy-800">Alertes Compétitions</span>
                  {competitionCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-xs font-700">
                      {competitionCount}
                    </span>
                  )}
                </div>
                <Link href="/competitions" className="text-xs text-primary-600 hover:text-primary-700 font-600 flex items-center gap-0.5">
                  Voir <ChevronRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="p-3 space-y-2 max-h-56 overflow-y-auto">
                {notifications.filter((n) => n.category === 'competition' && !n.isDismissed).slice(0, 5).length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-6 text-center">
                    <Trophy className="w-8 h-8 text-navy-300 mb-2" />
                    <p className="text-xs text-navy-500">Aucune alerte compétition</p>
                  </div>
                ) : (
                  notifications.filter((n) => n.category === 'competition' && !n.isDismissed).slice(0, 5).map((n) => (
                    <div key={n.id} className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors ${!n.isRead ? 'border-amber-200 bg-amber-50/40' : 'border-navy-100 bg-white'}`}>
                      <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${priorityConfig[n.priority].dot}`} />
                      <div className="flex-1 min-w-0">
                        <p className={`text-xs truncate ${!n.isRead ? 'font-700 text-navy-800' : 'font-500 text-navy-600'}`}>{n.title}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{timeAgo(n.createdAt)}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Quick Links */}
            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4">
              <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Accès rapide</p>
              <div className="space-y-1.5">
                {[
                  { label: 'Validation des Tableaux', href: '/bracket-approval-gate', icon: Shield, color: 'text-purple-600' },
                  { label: 'Gestion des Inscriptions', href: '/registration-management', icon: UserCheck, color: 'text-emerald-600' },
                  { label: 'Compétitions', href: '/competitions', icon: Trophy, color: 'text-amber-600' },
                  { label: 'Notifications (Boîte)', href: '/notification-hub', icon: Inbox, color: 'text-blue-600' },
                  { label: 'Audit & Journaux', href: '/admin-audit-trail', icon: Activity, color: 'text-navy-600' },
                ].map((link) => {
                  const LinkIcon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-navy-50 transition-colors group"
                    >
                      <LinkIcon className={`w-4 h-4 ${link.color} shrink-0`} />
                      <span className="text-sm font-500 text-navy-700 group-hover:text-navy-900 flex-1">{link.label}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-navy-400 group-hover:text-navy-600 transition-colors" />
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
