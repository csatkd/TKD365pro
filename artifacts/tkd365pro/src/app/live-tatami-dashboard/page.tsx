'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRefereeGuard } from '@/hooks/useRefereeGuard';
import {
  Monitor, Shield, Users, Clock, RefreshCw, Wifi, WifiOff,
  ChevronDown, ChevronUp, AlertTriangle, Filter, Eye, Zap,
  Activity, CheckCircle2, XCircle, PlayCircle, PauseCircle,
  LayoutGrid, List, Crown, User, Volume2, VolumeX
} from 'lucide-react';
import { useCompetitionRealtime } from '@/hooks/useCompetitionRealtime';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status: string;
}

interface TatamiSession {
  id: string;
  competition_id: string;
  tatami_number: number;
  tatami_name: string | null;
  tatami_status: 'idle' | 'active' | 'break' | 'closed';
  current_match_id: string | null;
  red_athlete: string | null;
  red_club: string | null;
  red_score: number;
  red_gam_jeom: number;
  blue_athlete: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_gam_jeom: number;
  round_number: number;
  time_remaining_secs: number;
  is_running: boolean;
  category_name: string | null;
  round_name: string | null;
  referee_name: string | null;
  updated_at: string;
}

interface MatchSlot {
  id: string;
  competition_id: string;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  slot_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  called_at?: string | null;
}

interface AthleteEntry {
  id: string;
  competition_id: string;
  category: string;
  result: string | null;
  rank_position: number | null;
}

interface RefereeAssignment {
  id: string;
  competition_id: string;
  referee_role: string;
  assignment_status: string;
  match_date: string | null;
  location: string | null;
  referee_name?: string;
  tatami_number?: number | null;
}

interface QueryRowsResult<T> {
  data: T[] | null;
}

type ViewMode = 'grid' | 'list';
type RoleView = 'coordinator' | 'arbiter';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number) {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const ROUND_DURATION = 120;

const statusConfig = {
  idle:   { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-100',  border: 'border-slate-200' },
  active: { label: 'En cours', color: 'text-green-700',  bg: 'bg-green-100',  border: 'border-green-200' },
  break:  { label: 'Pause',    color: 'text-amber-700',  bg: 'bg-amber-100',  border: 'border-amber-200' },
  closed: { label: 'Fermé',    color: 'text-red-700',    bg: 'bg-red-100',    border: 'border-red-200' },
};

const slotStatusConfig = {
  scheduled:   { label: 'Planifié',  color: 'text-blue-700',  bg: 'bg-blue-50',   border: 'border-blue-200' },
  in_progress: { label: 'En cours',  color: 'text-green-700', bg: 'bg-green-50',  border: 'border-green-200' },
  completed:   { label: 'Terminé',   color: 'text-slate-600', bg: 'bg-slate-100', border: 'border-slate-200' },
  cancelled:   { label: 'Annulé',    color: 'text-red-600',   bg: 'bg-red-50',    border: 'border-red-200' },
};

const roleLabels: Record<string, string> = {
  arbitre_central: 'Arbitre Central',
  arbitre_lateral: 'Arbitre Latéral',
  juge_poomsae: 'Juge Poomsae',
  superviseur: 'Superviseur',
  coordinateur: 'Coordinateur',
};

// ─── Time Progress Bar ────────────────────────────────────────────────────────

function TimeProgressBar({ remaining, total, isRunning }: { remaining: number; total: number; isRunning: boolean }) {
  const pct = Math.max(0, Math.min(100, (remaining / total) * 100));
  const isLow = remaining <= 30;
  const isCritical = remaining <= 10;

  return (
    <div className="w-full">
      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-1000 ${
            isCritical ? 'bg-red-500' : isLow ? 'bg-amber-500' : 'bg-green-500'
          } ${isRunning && isCritical ? 'animate-pulse' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Tatami Card (Grid) — mobile-optimised ────────────────────────────────────

function TatamiCard({
  session,
  localTime,
  isCoordinator,
  onStatusChange,
}: {
  session: TatamiSession;
  localTime: number;
  isCoordinator: boolean;
  onStatusChange?: (id: string, status: TatamiSession['tatami_status']) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [updating, setUpdating] = useState(false);
  const cfg = statusConfig[session.tatami_status] ?? statusConfig.idle;
  const redLeads = session.red_score > session.blue_score;
  const blueLeads = session.blue_score > session.red_score;
  const isLowTime = localTime <= 30 && session.is_running;
  const isCritical = localTime <= 10 && session.is_running;

  const handleStatusChange = async (newStatus: TatamiSession['tatami_status']) => {
    if (!onStatusChange) return;
    setUpdating(true);
    await onStatusChange(session.id, newStatus);
    setUpdating(false);
  };

  return (
    <div className={`bg-white rounded-xl border-2 overflow-hidden shadow-sm transition-all ${
      session.tatami_status === 'active' ? 'border-green-300 shadow-green-100' :
      session.tatami_status === 'break' ? 'border-amber-200' : 'border-slate-200'
    }`}>
      {/* Header */}
      <div className={`flex items-center justify-between px-3 sm:px-4 py-2.5 ${
        session.tatami_status === 'active' ? 'bg-green-50' :
        session.tatami_status === 'break' ? 'bg-amber-50' : 'bg-slate-50'
      }`}>
        <div className="flex items-center gap-2">
          <Monitor size={15} className={session.tatami_status === 'active' ? 'text-green-600' : 'text-slate-400'} />
          <span className="font-bold text-slate-800 text-sm">
            {session.tatami_name || `Tatami ${session.tatami_number}`}
          </span>
          {session.tatami_status === 'active' && session.is_running && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-green-100 border border-green-200 text-green-700 text-xs font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              LIVE
            </span>
          )}
        </div>
        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
          {cfg.label}
        </span>
      </div>

      {/* Score area */}
      {session.tatami_status === 'active' ? (
        <>
          <div className="grid grid-cols-[1fr_auto_1fr] items-stretch">
            {/* Red */}
            <div className={`px-2 sm:px-3 py-3 text-center ${redLeads ? 'bg-red-50' : 'bg-white'}`}>
              <div className="text-red-600 text-xs font-bold uppercase tracking-wide mb-1">🔴 Rouge</div>
              <div className="text-slate-700 text-xs truncate mb-1">{session.red_athlete || '—'}</div>
              {session.red_club && <div className="text-slate-400 text-xs truncate mb-1 hidden sm:block">{session.red_club}</div>}
              <div className={`text-4xl sm:text-5xl font-black font-mono ${redLeads ? 'text-red-600' : 'text-slate-800'}`}>
                {session.red_score}
              </div>
              {session.red_gam_jeom > 0 && (
                <div className="text-red-400 text-xs mt-1">GJ: {session.red_gam_jeom}</div>
              )}
            </div>

            {/* Timer */}
            <div className="flex flex-col items-center justify-center px-2 sm:px-3 py-3 bg-slate-900 min-w-[64px] sm:min-w-[72px]">
              <div className={`text-xl sm:text-2xl font-black font-mono ${isCritical ? 'text-red-400 animate-pulse' : isLowTime ? 'text-amber-400' : 'text-white'}`}>
                {formatTime(localTime)}
              </div>
              {session.round_name && (
                <div className="text-slate-400 text-xs mt-1 text-center leading-tight">{session.round_name}</div>
              )}
              {session.category_name && (
                <div className="text-slate-500 text-xs mt-0.5 text-center truncate max-w-[70px] hidden sm:block">{session.category_name}</div>
              )}
              <div className="mt-2 w-full px-1">
                <TimeProgressBar remaining={localTime} total={ROUND_DURATION} isRunning={session.is_running} />
              </div>
            </div>

            {/* Blue */}
            <div className={`px-2 sm:px-3 py-3 text-center ${blueLeads ? 'bg-blue-50' : 'bg-white'}`}>
              <div className="text-blue-600 text-xs font-bold uppercase tracking-wide mb-1">🔵 Bleu</div>
              <div className="text-slate-700 text-xs truncate mb-1">{session.blue_athlete || '—'}</div>
              {session.blue_club && <div className="text-slate-400 text-xs truncate mb-1 hidden sm:block">{session.blue_club}</div>}
              <div className={`text-4xl sm:text-5xl font-black font-mono ${blueLeads ? 'text-blue-600' : 'text-slate-800'}`}>
                {session.blue_score}
              </div>
              {session.blue_gam_jeom > 0 && (
                <div className="text-blue-400 text-xs mt-1">GJ: {session.blue_gam_jeom}</div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="px-4 py-5 text-center text-slate-400">
          <Monitor size={24} className="mx-auto mb-2 opacity-30" />
          <p className="text-sm">{cfg.label}</p>
        </div>
      )}

      {/* Referee + coordinator controls */}
      <div className="px-3 sm:px-4 py-2 border-t border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
          <Shield size={12} className="text-slate-400 shrink-0" />
          <span className="truncate">{session.referee_name || 'Arbitre non assigné'}</span>
        </div>
        <div className="flex items-center gap-1">
          {isCoordinator && session.tatami_status !== 'closed' && (
            <div className="flex items-center gap-1">
              {session.tatami_status !== 'active' && (
                <button
                  onClick={() => handleStatusChange('active')}
                  disabled={updating}
                  title="Activer"
                  className="p-2 rounded-lg text-green-600 hover:bg-green-50 transition-colors disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center touch-manipulation"
                >
                  <PlayCircle size={16} />
                </button>
              )}
              {session.tatami_status === 'active' && (
                <button
                  onClick={() => handleStatusChange('break')}
                  disabled={updating}
                  title="Pause"
                  className="p-2 rounded-lg text-amber-600 hover:bg-amber-50 transition-colors disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center touch-manipulation"
                >
                  <PauseCircle size={16} />
                </button>
              )}
              <button
                onClick={() => handleStatusChange('closed')}
                disabled={updating}
                title="Fermer"
                className="p-2 rounded-lg text-red-500 hover:bg-red-50 transition-colors disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center touch-manipulation"
              >
                <XCircle size={16} />
              </button>
            </div>
          )}
          <button
            onClick={() => setExpanded(v => !v)}
            className="flex items-center gap-1 text-xs text-slate-400 hover:text-orange-500 transition-colors p-2 min-h-[36px] touch-manipulation"
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-3 border-t border-slate-50 bg-slate-50/50 space-y-1.5 text-xs text-slate-600">
          <div className="flex justify-between pt-2">
            <span className="text-slate-400">Round</span>
            <span className="font-medium">{session.round_number}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Catégorie</span>
            <span className="font-medium">{session.category_name || '—'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Temps restant</span>
            <span className={`font-mono font-bold ${localTime <= 30 ? 'text-red-600' : 'text-slate-700'}`}>
              {formatTime(localTime)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Dernière MAJ</span>
            <span className="font-medium">{new Date(session.updated_at).toLocaleTimeString('fr-FR')}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tatami Row (List view) ───────────────────────────────────────────────────

function TatamiRow({
  session,
  localTime,
  isCoordinator,
  onStatusChange,
}: {
  session: TatamiSession;
  localTime: number;
  isCoordinator: boolean;
  onStatusChange?: (id: string, status: TatamiSession['tatami_status']) => void;
}) {
  const [updating, setUpdating] = useState(false);
  const cfg = statusConfig[session.tatami_status] ?? statusConfig.idle;
  const redLeads = session.red_score > session.blue_score;
  const blueLeads = session.blue_score > session.red_score;
  const isLowTime = localTime <= 30 && session.is_running;

  const handleStatusChange = async (newStatus: TatamiSession['tatami_status']) => {
    if (!onStatusChange) return;
    setUpdating(true);
    await onStatusChange(session.id, newStatus);
    setUpdating(false);
  };

  return (
    <tr className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${session.tatami_status === 'active' ? 'bg-green-50/30' : ''}`}>
      <td className="px-3 sm:px-4 py-3">
        <div className="flex items-center gap-2">
          <Monitor size={14} className={session.tatami_status === 'active' ? 'text-green-500' : 'text-slate-400'} />
          <span className="font-semibold text-sm text-slate-800">
            {session.tatami_name || `T${session.tatami_number}`}
          </span>
          {session.tatami_status === 'active' && session.is_running && (
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
          )}
        </div>
      </td>
      <td className="px-3 sm:px-4 py-3">
        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
          {cfg.label}
        </span>
      </td>
      <td className="px-3 sm:px-4 py-3 text-xs text-slate-600 hidden sm:table-cell">{session.category_name || '—'}</td>
      <td className="px-3 sm:px-4 py-3">
        {session.tatami_status === 'active' ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
            <span className={`text-xs font-bold ${redLeads ? 'text-red-600' : 'text-slate-600'}`}>
              🔴 <span className="font-mono text-base">{session.red_score}</span>
            </span>
            <span className="text-slate-300 text-xs hidden sm:inline">vs</span>
            <span className={`text-xs font-bold ${blueLeads ? 'text-blue-600' : 'text-slate-600'}`}>
              🔵 <span className="font-mono text-base">{session.blue_score}</span>
            </span>
          </div>
        ) : (
          <span className="text-slate-400 text-xs">—</span>
        )}
      </td>
      <td className="px-3 sm:px-4 py-3 hidden md:table-cell">
        {session.tatami_status === 'active' ? (
          <div className="flex items-center gap-2 min-w-[90px]">
            <span className={`font-mono text-sm font-bold ${isLowTime ? 'text-red-600' : 'text-slate-700'}`}>
              {formatTime(localTime)}
            </span>
            <div className="flex-1">
              <TimeProgressBar remaining={localTime} total={ROUND_DURATION} isRunning={session.is_running} />
            </div>
          </div>
        ) : (
          <span className="text-slate-400 text-xs">—</span>
        )}
      </td>
      <td className="px-3 sm:px-4 py-3 hidden lg:table-cell">
        <div className="flex items-center gap-1.5 text-xs text-slate-600">
          <Shield size={12} className="text-slate-400" />
          {session.referee_name || <span className="text-slate-400 italic">Non assigné</span>}
        </div>
      </td>
      {isCoordinator && (
        <td className="px-3 sm:px-4 py-3">
          <div className="flex items-center gap-1">
            {session.tatami_status !== 'active' && session.tatami_status !== 'closed' && (
              <button
                onClick={() => handleStatusChange('active')}
                disabled={updating}
                title="Activer"
                className="p-2 rounded-lg text-green-600 hover:bg-green-50 transition-colors disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center touch-manipulation"
              >
                <PlayCircle size={15} />
              </button>
            )}
            {session.tatami_status === 'active' && (
              <button
                onClick={() => handleStatusChange('break')}
                disabled={updating}
                title="Pause"
                className="p-2 rounded-lg text-amber-600 hover:bg-amber-50 transition-colors disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center touch-manipulation"
              >
                <PauseCircle size={15} />
              </button>
            )}
            {session.tatami_status !== 'closed' && (
              <button
                onClick={() => handleStatusChange('closed')}
                disabled={updating}
                title="Fermer"
                className="p-2 rounded-lg text-red-500 hover:bg-red-50 transition-colors disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center touch-manipulation"
              >
                <XCircle size={15} />
              </button>
            )}
          </div>
        </td>
      )}
    </tr>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function LiveTatamiDashboardPage() {
  const supabase = createClient();
  const { user, profile } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useRefereeGuard();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [sessions, setSessions] = useState<TatamiSession[]>([]);
  const [matchSlots, setMatchSlots] = useState<MatchSlot[]>([]);
  const [athleteEntries, setAthleteEntries] = useState<AthleteEntry[]>([]);
  const [refereeAssignments, setRefereeAssignments] = useState<RefereeAssignment[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<'tatamis' | 'schedule' | 'athletes' | 'referees'>('tatamis');
  const [localTimers, setLocalTimers] = useState<Record<string, number>>({});
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [roleView, setRoleView] = useState<RoleView>('coordinator');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [voiceAnnouncementsEnabled, setVoiceAnnouncementsEnabled] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const announcedCallKeysRef = useRef(new Set<string>());

  const profileRole = profile?.role as string | undefined;
  const isCoordinator = roleView === 'coordinator' &&
    (profileRole === 'federation' || profileRole === 'ligue' || profileRole === 'staff' || !profileRole);

  // Online/offline
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    setIsOnline(navigator.onLine);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      if (!user) return;
      const { data: assignments } = await supabase
        .from('referee_assignments')
        .select('competition_id')
        .eq('referee_id', user.id);

      const compIds = assignments?.map((a: { competition_id: string }) => a.competition_id).filter(Boolean) ?? [];

      let query = supabase
        .from('competitions')
        .select('id, name, date_start, status')
        .order('date_start', { ascending: false });

      if (compIds.length > 0) {
        query = query.in('id', compIds);
      }

      const { data } = await query;
      if (data && data.length > 0) {
        setCompetitions(data as Competition[]);
        setSelectedCompId(data[0].id);
      } else {
        const { data: allComps } = await supabase
          .from('competitions')
          .select('id, name, date_start, status')
          .in('status', ['en cours', 'à venir'])
          .order('date_start', { ascending: false })
          .limit(10);
        if (allComps) {
          setCompetitions(allComps as Competition[]);
          if (allComps.length > 0) setSelectedCompId(allComps[0].id);
        }
      }
    };
    fetchComps();
  }, [user]);

  // Fetch all data
  const fetchData = useCallback(async () => {
    if (!selectedCompId) return;
    setLoading(true);

    const [sessionsRes, slotsRes, entriesRes, assignmentsRes] = await Promise.all([
      supabase.from('tatami_sessions').select('*').eq('competition_id', selectedCompId).order('tatami_number'),
      supabase.from('tatami_match_slots').select('*').eq('competition_id', selectedCompId).order('scheduled_time'),
      supabase.from('athlete_competition_entries').select('id, competition_id, category, result, rank_position').eq('competition_id', selectedCompId).limit(200),
      supabase.from('referee_assignments').select('id, competition_id, referee_role, assignment_status, match_date, location, tatami_number').eq('competition_id', selectedCompId),
    ]);

    if (sessionsRes.data) {
      setSessions(sessionsRes.data as TatamiSession[]);
      const timers: Record<string, number> = {};
      (sessionsRes.data as TatamiSession[]).forEach(s => { timers[s.id] = s.time_remaining_secs; });
      setLocalTimers(timers);
    }
    if (slotsRes.data) setMatchSlots(slotsRes.data as MatchSlot[]);
    if (entriesRes.data) setAthleteEntries(entriesRes.data as AthleteEntry[]);
    if (assignmentsRes.data) setRefereeAssignments(assignmentsRes.data as RefereeAssignment[]);

    setLastSync(new Date());
    setLoading(false);
  }, [selectedCompId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Realtime: tatami_sessions
  useEffect(() => {
    if (!selectedCompId) return;
    const ch = supabase
      .channel(`tatami-live-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'tatami_sessions',
        filter: `competition_id=eq.${selectedCompId}`,
      }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        const updated = payload.new as TatamiSession;
        setSessions(prev => {
          const idx = prev.findIndex(s => s.id === updated.id);
          if (idx === -1) return [...prev, updated];
          const next = [...prev];
          next[idx] = updated;
          return next;
        });
        setLocalTimers(prev => ({ ...prev, [updated.id]: updated.time_remaining_secs }));
        setLastSync(new Date());
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedCompId]);

  // Realtime: match slots + referee assignments
  useCompetitionRealtime(selectedCompId || null, {
    onMatchStatusChange: () => {
      if (!selectedCompId) return;
      supabase.from('tatami_match_slots')
        .select('*')
        .eq('competition_id', selectedCompId)
        .order('scheduled_time')
         .then(({ data }: QueryRowsResult<MatchSlot>) => { if (data) setMatchSlots(data); });
      setLastSync(new Date());
      setRealtimePulse(true);
      setTimeout(() => setRealtimePulse(false), 1200);
    },
    onAssignmentChange: () => {
      if (!selectedCompId) return;
      supabase.from('referee_assignments')
        .select('id, competition_id, referee_role, assignment_status, match_date, location, tatami_number')
        .eq('competition_id', selectedCompId)
         .then(({ data }: QueryRowsResult<RefereeAssignment>) => { if (data) setRefereeAssignments(data); });
      setLastSync(new Date());
      setRealtimePulse(true);
      setTimeout(() => setRealtimePulse(false), 1200);
    },
    onScoreChange: () => {
      // Refresh tatami sessions when a score is submitted (referee_bouts change)
      if (!selectedCompId) return;
      supabase.from('tatami_sessions')
        .select('*')
        .eq('competition_id', selectedCompId)
        .order('tatami_number')
         .then(({ data }: QueryRowsResult<TatamiSession>) => {
          if (data) {
            setSessions(data);
            const timers: Record<string, number> = {};
            data.forEach(s => { timers[s.id] = s.time_remaining_secs; });
            setLocalTimers(prev => ({ ...prev, ...timers }));
          }
        });
      setLastSync(new Date());
      setRealtimePulse(true);
      setTimeout(() => setRealtimePulse(false), 1200);
    },
  });

  // Realtime: match_score_summary (validated/submitted scores), bracket_progressions, competition_final_results
  useEffect(() => {
    if (!selectedCompId) return;
    const supabaseClient = createClient();

    // match_score_summary — score submissions and validation status changes
    const scoreSummaryChannel = supabaseClient
      .channel(`tatami-score-summary-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'match_score_summary',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        // Refresh match slots to reflect updated slot statuses
        supabaseClient.from('tatami_match_slots')
          .select('*')
          .eq('competition_id', selectedCompId)
          .order('scheduled_time')
           .then(({ data }: QueryRowsResult<MatchSlot>) => { if (data) setMatchSlots(data); });
        setLastSync(new Date());
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();

    // bracket_progressions — bracket advancement (next round, winner progression)
    const bracketProgressChannel = supabaseClient
      .channel(`tatami-bracket-progress-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'bracket_progressions',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        // Refresh athlete entries to reflect bracket progression
        supabaseClient.from('athlete_competition_entries')
          .select('id, competition_id, category, result, rank_position')
          .eq('competition_id', selectedCompId)
          .limit(200)
           .then(({ data }: QueryRowsResult<AthleteEntry>) => { if (data) setAthleteEntries(data); });
        setLastSync(new Date());
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();

    // competition_final_results — medal assignments and final rankings
    const finalResultsChannel = supabaseClient
      .channel(`tatami-final-results-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'competition_final_results',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        // Refresh athlete entries to show updated medal/rank assignments
        supabaseClient.from('athlete_competition_entries')
          .select('id, competition_id, category, result, rank_position')
          .eq('competition_id', selectedCompId)
          .limit(200)
           .then(({ data }: QueryRowsResult<AthleteEntry>) => { if (data) setAthleteEntries(data); });
        setLastSync(new Date());
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();

    return () => {
      supabaseClient.removeChannel(scoreSummaryChannel);
      supabaseClient.removeChannel(bracketProgressChannel);
      supabaseClient.removeChannel(finalResultsChannel);
    };
  }, [selectedCompId]);

  // Local countdown
  useEffect(() => {
    timerRef.current = setInterval(() => {
      setLocalTimers(prev => {
        const next = { ...prev };
        sessions.forEach(s => {
          if (s.is_running && (next[s.id] ?? 0) > 0) {
            next[s.id] = (next[s.id] ?? 0) - 1;
          }
        });
        return next;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [sessions]);

  // Coordinator: update tatami status
  const handleTatamiStatusChange = useCallback(async (sessionId: string, newStatus: TatamiSession['tatami_status']) => {
    const { error } = await supabase
      .from('tatami_sessions')
      .update({ tatami_status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', sessionId);
    if (!error) {
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, tatami_status: newStatus } : s));
    }
  }, []);

  // KPIs
  const activeSessions = sessions.filter(s => s.tatami_status === 'active');
  const breakSessions = sessions.filter(s => s.tatami_status === 'break');
  const idleSessions = sessions.filter(s => s.tatami_status === 'idle');
  const scheduledSlots = matchSlots.filter(s => s.slot_status === 'scheduled').length;
  const completedSlots = matchSlots.filter(s => s.slot_status === 'completed').length;
  const inProgressSlots = matchSlots.filter(s => s.slot_status === 'in_progress').length;
  const confirmedReferees = refereeAssignments.filter(r => r.assignment_status === 'confirmed').length;
  const totalSlots = matchSlots.length;

  const filteredSessions = statusFilter === 'all'
    ? sessions
    : sessions.filter(s => s.tatami_status === statusFilter);

  const arbiterSessions = roleView === 'arbiter'
    ? sessions.filter(s => s.referee_name && user?.email && s.referee_name.toLowerCase().includes(user.email.split('@')[0].toLowerCase()))
    : filteredSessions;

  const displayedSessions = roleView === 'arbiter' ? arbiterSessions : filteredSessions;
  const visibleTatamiNumbers = roleView === 'arbiter'
    ? new Set(arbiterSessions.map(session => session.tatami_number))
    : null;
  const calledSlots = matchSlots
    .filter(slot =>
      slot.competition_id === selectedCompId &&
      slot.slot_status === 'scheduled' &&
      Boolean(slot.called_at) &&
      (!visibleTatamiNumbers || visibleTatamiNumbers.has(slot.tatami_number)),
    )
    .sort((a, b) => a.tatami_number - b.tatami_number || String(a.called_at).localeCompare(String(b.called_at)));
  const voiceSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const selectedCompetitionName = competitions.find(competition => competition.id === selectedCompId)?.name ?? 'la compétition';

  const speakTatamiCall = useCallback((slot: MatchSlot) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const utterance = new SpeechSynthesisUtterance(
      `Appel de ${selectedCompetitionName}. Tatami numéro ${slot.tatami_number}. ` +
      `${slot.category_name}, ${slot.round_name}. ${slot.red_athlete} et ${slot.blue_athlete}, ` +
      `veuillez vous présenter au tatami maintenant.`,
    );
    utterance.lang = 'fr-FR';
    utterance.rate = 0.9;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  }, [selectedCompetitionName]);

  useEffect(() => {
    announcedCallKeysRef.current.clear();
  }, [selectedCompId]);

  useEffect(() => {
    if (!voiceAnnouncementsEnabled || !selectedCompId) return;
    for (const slot of calledSlots) {
      const callKey = `${slot.id}:${slot.called_at}`;
      if (announcedCallKeysRef.current.has(callKey)) continue;
      announcedCallKeysRef.current.add(callKey);
      speakTatamiCall(slot);
    }
  }, [calledSlots, selectedCompId, speakTatamiCall, voiceAnnouncementsEnabled]);

  const toggleVoiceAnnouncements = () => {
    if (!voiceSupported) return;
    if (voiceAnnouncementsEnabled) {
      window.speechSynthesis.cancel();
      setVoiceAnnouncementsEnabled(false);
      return;
    }

    announcedCallKeysRef.current.clear();
    if (calledSlots.length > 0) {
      calledSlots.forEach(slot => {
        announcedCallKeysRef.current.add(`${slot.id}:${slot.called_at}`);
        speakTatamiCall(slot);
      });
    } else {
      const activationNotice = new SpeechSynthesisUtterance(
        'Annonces vocales activées. Les prochains appels aux tatamis seront annoncés.',
      );
      activationNotice.lang = 'fr-FR';
      activationNotice.rate = 0.9;
      window.speechSynthesis.speak(activationNotice);
    }
    setVoiceAnnouncementsEnabled(true);
  };

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="w-8 h-8 border-2 border-slate-200 border-t-orange-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-5">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <Monitor size={18} className="text-orange-500 shrink-0" />
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">Tableau de Bord Tatamis</h1>
              <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border ${isOnline ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
                {isOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
                {isOnline ? 'En ligne' : 'Hors ligne'}
              </span>
              {selectedCompId && (
                <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border transition-all duration-300 ${realtimePulse ? 'bg-orange-100 text-orange-700 border-orange-300 scale-110' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                  <Zap size={10} className={realtimePulse ? 'text-orange-500' : 'text-slate-400'} />
                  Live
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500">
              Scores en direct · assignations arbitres · suivi des matchs
              {lastSync && <span className="ml-2 text-slate-400">· {lastSync.toLocaleTimeString('fr-FR')}</span>}
            </p>
          </div>
          <button
            onClick={fetchData}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-sm font-medium text-slate-600 hover:border-orange-300 hover:text-orange-600 transition-all disabled:opacity-50 min-h-[44px] touch-manipulation self-start"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* Role View Toggle + View Mode — stacked on mobile */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Role toggle */}
          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-sm">
            <button
              onClick={() => setRoleView('coordinator')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-all min-h-[44px] touch-manipulation ${
                roleView === 'coordinator' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Crown size={14} />
              <span>Coordinateur</span>
            </button>
            <button
              onClick={() => setRoleView('arbiter')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-all min-h-[44px] touch-manipulation ${
                roleView === 'arbiter' ? 'bg-purple-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <User size={14} />
              <span>Arbitre</span>
            </button>
          </div>

          {/* View mode + status filter (coordinator only) */}
          {roleView === 'coordinator' && (
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="flex-1 sm:flex-none text-sm border border-slate-200 rounded-lg px-3 py-2.5 bg-white text-slate-700 focus:outline-none focus:border-orange-300 min-h-[44px] touch-manipulation"
              >
                <option value="all">Tous les tatamis</option>
                <option value="active">En cours</option>
                <option value="idle">Inactifs</option>
                <option value="break">En pause</option>
                <option value="closed">Fermés</option>
              </select>
              <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-2.5 rounded-md transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center touch-manipulation ${viewMode === 'grid' ? 'bg-orange-100 text-orange-600' : 'text-slate-400 hover:text-slate-600'}`}
                >
                  <LayoutGrid size={16} />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-2.5 rounded-md transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center touch-manipulation ${viewMode === 'list' ? 'bg-orange-100 text-orange-600' : 'text-slate-400 hover:text-slate-600'}`}
                >
                  <List size={16} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Competition selector */}
        {competitions.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
              <Filter size={12} />
              Compétition
            </p>
            <div className="flex flex-wrap gap-2">
              {competitions.map(comp => (
                <button
                  key={comp.id}
                  onClick={() => setSelectedCompId(comp.id)}
                  className={`px-3 py-2.5 rounded-lg border text-sm font-medium transition-all min-h-[44px] touch-manipulation ${
                    selectedCompId === comp.id
                      ? 'bg-orange-500 border-orange-500 text-white' :'bg-white border-slate-200 text-slate-700 hover:border-orange-300'
                  }`}
                >
                  {comp.name}
                  <span className={`ml-2 text-xs ${selectedCompId === comp.id ? 'text-orange-100' : 'text-slate-400'}`}>
                    {comp.status}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {competitions.length === 0 && !loading && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center gap-3 text-amber-700 text-sm">
            <AlertTriangle size={16} className="shrink-0" />
            Aucune compétition assignée à votre profil. Affichage de toutes les compétitions actives.
          </div>
        )}

        {/* KPI Cards — 3 cols on mobile, 6 on desktop */}
        <div className="grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
          {[
            { label: 'Actifs', value: activeSessions.length, icon: <Activity size={14} className="text-green-500" />, bg: 'bg-green-50', border: 'border-green-100', text: 'text-green-700' },
            { label: 'Pause', value: breakSessions.length, icon: <PauseCircle size={14} className="text-amber-500" />, bg: 'bg-amber-50', border: 'border-amber-100', text: 'text-amber-700' },
            { label: 'Inactifs', value: idleSessions.length, icon: <Monitor size={14} className="text-slate-400" />, bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-600' },
            { label: 'En cours', value: inProgressSlots, icon: <PlayCircle size={14} className="text-blue-500" />, bg: 'bg-blue-50', border: 'border-blue-100', text: 'text-blue-700' },
            { label: 'Terminés', value: completedSlots, icon: <CheckCircle2 size={14} className="text-emerald-500" />, bg: 'bg-emerald-50', border: 'border-emerald-100', text: 'text-emerald-700' },
            { label: 'Arbitres', value: confirmedReferees, icon: <Shield size={14} className="text-purple-500" />, bg: 'bg-purple-50', border: 'border-purple-100', text: 'text-purple-700' },
          ].map(kpi => (
            <div key={kpi.label} className={`${kpi.bg} border ${kpi.border} rounded-xl p-2.5 sm:p-3 flex flex-col sm:flex-row items-center sm:items-center gap-1 sm:gap-2.5`}>
              <div className="shrink-0">{kpi.icon}</div>
              <div className="text-center sm:text-left">
                <div className={`text-xl sm:text-xl font-bold ${kpi.text}`}>{kpi.value}</div>
                <div className="text-xs text-slate-500 leading-tight">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {selectedCompId && (
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-3 sm:p-4 shadow-sm" aria-labelledby="tatami-calls-title" data-testid="panel-automatic-tatami-calls">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Volume2 size={17} className="shrink-0 text-amber-700" />
                  <h2 id="tatami-calls-title" className="text-sm font-bold text-amber-950">Appels automatiques des compétiteurs</h2>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-amber-800" data-testid="count-pending-tatami-calls">
                    {calledSlots.length}
                  </span>
                </div>
                <p className="mt-1 text-xs text-amber-900/75">
                  Les appels en attente apparaissent ici dès leur création. L’arbitre confirme ensuite le départ du combat.
                </p>
              </div>
              <button
                type="button"
                onClick={toggleVoiceAnnouncements}
                disabled={!voiceSupported}
                aria-pressed={voiceAnnouncementsEnabled}
                data-testid="button-toggle-tatami-voice-announcements"
                className={`flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  voiceAnnouncementsEnabled
                    ? 'border-amber-700 bg-amber-700 text-white hover:bg-amber-800'
                    : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
                }`}
              >
                {voiceAnnouncementsEnabled ? <VolumeX size={16} /> : <Volume2 size={16} />}
                {voiceSupported
                  ? voiceAnnouncementsEnabled ? 'Couper les annonces vocales' : 'Activer les annonces vocales'
                  : 'Voix non disponible'}
              </button>
            </div>

            <p className="sr-only" role="status" aria-live="polite" data-testid="status-pending-tatami-calls">
              {calledSlots.length} appel{calledSlots.length === 1 ? '' : 's'} en attente de confirmation.
            </p>
            {!isOnline && (
              <p className="mt-3 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700" role="alert" data-testid="warning-tatami-call-offline">
                Hors ligne : les nouveaux appels ne peuvent pas être reçus en temps réel.
              </p>
            )}
            {calledSlots.length === 0 ? (
              <p className="mt-3 rounded-lg border border-amber-200/80 bg-white/80 px-3 py-3 text-sm text-amber-900/75" data-testid="text-no-pending-tatami-calls">
                Aucun appel en attente. Le prochain combat sera affiché dès que la file automatique l’appellera.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="list-pending-tatami-calls">
                {calledSlots.map(slot => (
                  <article key={`${slot.id}:${slot.called_at}`} className="rounded-lg border border-amber-200 bg-white p-3" data-testid={`card-tatami-call-${slot.id}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">Tatami {slot.tatami_number}</span>
                      <span className="text-xs font-semibold text-amber-800">Appel à confirmer</span>
                    </div>
                    <p className="mt-2 text-xs font-medium text-slate-600">{slot.category_name} · {slot.round_name}</p>
                    <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm font-bold">
                      <span className="truncate text-right text-red-700">{slot.red_athlete}</span>
                      <span className="text-xs font-semibold text-slate-400">vs</span>
                      <span className="truncate text-blue-700">{slot.blue_athlete}</span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      Prévu à {new Date(slot.scheduled_time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </article>
                ))}
              </div>
            )}
            {voiceAnnouncementsEnabled && (
              <p className="mt-2 text-xs text-amber-900/70" data-testid="text-tatami-voice-announcements-enabled">
                Les appels affichés seront annoncés par la voix de cet appareil. Active le son sur un seul écran pour éviter les doublons.
              </p>
            )}
          </section>
        )}

        {/* Progress bar */}
        {totalSlots > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
              <span className="text-sm font-semibold text-slate-700">Progression</span>
              <span className="text-xs sm:text-sm text-slate-500">
                <span className="font-bold text-slate-800">{completedSlots}</span>/{totalSlots} terminés
                {scheduledSlots > 0 && <span className="ml-2 text-blue-600">({scheduledSlots} planifiés)</span>}
              </span>
            </div>
            <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex">
              <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${(completedSlots / totalSlots) * 100}%` }} />
              <div className="h-full bg-green-400 transition-all duration-500" style={{ width: `${(inProgressSlots / totalSlots) * 100}%` }} />
            </div>
            <div className="flex items-center gap-3 sm:gap-4 mt-2 text-xs text-slate-500 flex-wrap">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />Terminés</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400" />En cours</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-200" />Planifiés</span>
            </div>
          </div>
        )}

        {/* Tabs — horizontally scrollable on mobile */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="flex border-b border-slate-200 overflow-x-auto scrollbar-hide">
            {([
              { id: 'tatamis', label: 'Tatamis', icon: <Monitor size={14} /> },
              { id: 'schedule', label: 'Planning', icon: <Clock size={14} /> },
              { id: 'athletes', label: 'Athlètes', icon: <Users size={14} /> },
              { id: 'referees', label: 'Arbitres', icon: <Shield size={14} /> },
            ] as const).map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors border-b-2 min-h-[48px] touch-manipulation ${
                  activeTab === tab.id
                    ? 'border-orange-500 text-orange-600 bg-orange-50/50' :'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                }`}
              >
                {tab.icon}
                {tab.label}
                {tab.id === 'tatamis' && activeSessions.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-bold">
                    {activeSessions.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="p-3 sm:p-4">

            {/* ── Tab: Tatamis Live ── */}
            {activeTab === 'tatamis' && (
              <div>
                {roleView === 'arbiter' && (
                  <div className="mb-4 flex items-center gap-2 px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg text-purple-700 text-xs">
                    <User size={13} />
                    <span>Vue filtrée — affichage de vos tatamis assignés uniquement.</span>
                  </div>
                )}

                {loading ? (
                  <div className="flex items-center justify-center py-12 gap-2 text-slate-400">
                    <div className="w-5 h-5 border-2 border-slate-200 border-t-orange-500 rounded-full animate-spin" />
                    Chargement…
                  </div>
                ) : displayedSessions.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <Monitor size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm font-medium">
                      {roleView === 'arbiter' ? 'Aucun tatami assigné à votre profil' : 'Aucun tatami configuré'}
                    </p>
                    <p className="text-xs mt-1">
                      {roleView === 'arbiter' ? 'Contactez le coordinateur pour une assignation.' : 'Les sessions tatami apparaîtront ici une fois créées.'}
                    </p>
                  </div>
                ) : viewMode === 'grid' ? (
                  // Responsive grid: 1 col mobile, 2 tablet, 3 desktop
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    {displayedSessions.map(session => (
                      <TatamiCard
                        key={session.id}
                        session={session}
                        localTime={localTimers[session.id] ?? session.time_remaining_secs}
                        isCoordinator={isCoordinator}
                        onStatusChange={isCoordinator ? handleTatamiStatusChange : undefined}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto -mx-3 sm:-mx-4">
                    <table className="w-full text-sm min-w-[480px]">
                      <thead>
                        <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                          <th className="px-3 sm:px-4 py-2.5 text-left">Tatami</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left">Statut</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left hidden sm:table-cell">Catégorie</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left">Score</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left hidden md:table-cell">Temps</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left hidden lg:table-cell">Arbitre</th>
                          {isCoordinator && <th className="px-3 sm:px-4 py-2.5 text-left">Actions</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {displayedSessions.map(session => (
                          <TatamiRow
                            key={session.id}
                            session={session}
                            localTime={localTimers[session.id] ?? session.time_remaining_secs}
                            isCoordinator={isCoordinator}
                            onStatusChange={isCoordinator ? handleTatamiStatusChange : undefined}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Planning Matchs ── */}
            {activeTab === 'schedule' && (
              <div>
                {loading ? (
                  <div className="flex items-center justify-center py-12 gap-2 text-slate-400">
                    <div className="w-5 h-5 border-2 border-slate-200 border-t-orange-500 rounded-full animate-spin" />
                    Chargement du planning…
                  </div>
                ) : matchSlots.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <Clock size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm font-medium">Aucun match planifié</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto -mx-3 sm:-mx-4">
                    <table className="w-full text-sm min-w-[500px]">
                      <thead>
                        <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                          <th className="px-3 sm:px-4 py-2.5 text-left">Heure</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left">T.</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left hidden sm:table-cell">Catégorie</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left">Rouge</th>
                          <th className="px-3 sm:px-4 py-2.5 text-left">Bleu</th>
                          <th className="px-3 sm:px-4 py-2.5 text-center">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {matchSlots.map(slot => {
                          const cfg = slotStatusConfig[slot.slot_status] ?? slotStatusConfig.scheduled;
                          return (
                            <tr key={slot.id} className={`hover:bg-slate-50 transition-colors ${slot.slot_status === 'in_progress' ? 'bg-green-50/40' : ''}`}>
                              <td className="px-3 sm:px-4 py-2.5 text-xs font-mono text-slate-600">
                                {new Date(slot.scheduled_time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                              </td>
                              <td className="px-3 sm:px-4 py-2.5">
                                <span className="text-xs font-medium text-slate-700">T{slot.tatami_number}</span>
                              </td>
                              <td className="px-3 sm:px-4 py-2.5 text-xs text-slate-600 hidden sm:table-cell">{slot.category_name}</td>
                              <td className="px-3 sm:px-4 py-2.5">
                                <span className="text-xs font-medium text-red-700 truncate max-w-[80px] sm:max-w-none block">{slot.red_athlete || '—'}</span>
                              </td>
                              <td className="px-3 sm:px-4 py-2.5">
                                <span className="text-xs font-medium text-blue-700 truncate max-w-[80px] sm:max-w-none block">{slot.blue_athlete || '—'}</span>
                              </td>
                              <td className="px-3 sm:px-4 py-2.5 text-center">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                                  {cfg.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Athlètes ── */}
            {activeTab === 'athletes' && (
              <div>
                {loading ? (
                  <div className="flex items-center justify-center py-12 gap-2 text-slate-400">
                    <div className="w-5 h-5 border-2 border-slate-200 border-t-orange-500 rounded-full animate-spin" />
                    Chargement…
                  </div>
                ) : athleteEntries.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <Users size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm font-medium">Aucune inscription enregistrée</p>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                      <p className="text-xs text-slate-500">
                        <span className="font-bold text-slate-700">{athleteEntries.length}</span> athlète{athleteEntries.length !== 1 ? 's' : ''} inscrits
                      </p>
                      <div className="flex items-center gap-2 sm:gap-3 text-xs text-slate-500 flex-wrap">
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-400" />{athleteEntries.filter(e => e.rank_position === 1).length} or</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-400" />{athleteEntries.filter(e => e.rank_position === 2).length} argent</span>
                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-600" />{athleteEntries.filter(e => e.rank_position === 3).length} bronze</span>
                      </div>
                    </div>
                    <div className="overflow-x-auto -mx-3 sm:-mx-4">
                      <table className="w-full text-sm min-w-[300px]">
                        <thead>
                          <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                            <th className="px-3 sm:px-4 py-2.5 text-left">#</th>
                            <th className="px-3 sm:px-4 py-2.5 text-left">Catégorie</th>
                            <th className="px-3 sm:px-4 py-2.5 text-left hidden sm:table-cell">Résultat</th>
                            <th className="px-3 sm:px-4 py-2.5 text-center">Rang</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {athleteEntries.map((entry, idx) => (
                            <tr key={entry.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-3 sm:px-4 py-2.5 text-xs text-slate-400 font-mono">{idx + 1}</td>
                              <td className="px-3 sm:px-4 py-2.5 text-xs text-slate-700">{entry.category || '—'}</td>
                              <td className="px-3 sm:px-4 py-2.5 text-xs text-slate-600 hidden sm:table-cell">{entry.result || '—'}</td>
                              <td className="px-3 sm:px-4 py-2.5 text-center">
                                {entry.rank_position ? (
                                  <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                                    entry.rank_position === 1 ? 'bg-yellow-100 text-yellow-700' :
                                    entry.rank_position === 2 ? 'bg-slate-100 text-slate-600' :
                                    entry.rank_position === 3 ? 'bg-amber-100 text-amber-700' : 'bg-orange-50 text-orange-600'
                                  }`}>
                                    {entry.rank_position === 1 ? '🥇' : entry.rank_position === 2 ? '🥈' : entry.rank_position === 3 ? '🥉' : entry.rank_position}
                                  </span>
                                ) : (
                                  <span className="text-slate-300 text-xs">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Arbitres ── */}
            {activeTab === 'referees' && (
              <div>
                {loading ? (
                  <div className="flex items-center justify-center py-12 gap-2 text-slate-400">
                    <div className="w-5 h-5 border-2 border-slate-200 border-t-orange-500 rounded-full animate-spin" />
                    Chargement…
                  </div>
                ) : refereeAssignments.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <Shield size={40} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm font-medium">Aucun arbitre assigné</p>
                  </div>
                ) : (
                  <div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 mb-4">
                      {Object.entries(roleLabels).map(([role, label]) => {
                        const count = refereeAssignments.filter(r => r.referee_role === role).length;
                        if (count === 0) return null;
                        return (
                          <div key={role} className="bg-purple-50 border border-purple-100 rounded-lg p-3 text-center">
                            <div className="text-lg font-bold text-purple-700">{count}</div>
                            <div className="text-xs text-slate-500 leading-tight">{label}</div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="overflow-x-auto -mx-3 sm:-mx-4">
                      <table className="w-full text-sm min-w-[400px]">
                        <thead>
                          <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                            <th className="px-3 sm:px-4 py-2.5 text-left">#</th>
                            <th className="px-3 sm:px-4 py-2.5 text-left">Rôle</th>
                            <th className="px-3 sm:px-4 py-2.5 text-left hidden sm:table-cell">Tatami</th>
                            <th className="px-3 sm:px-4 py-2.5 text-left hidden md:table-cell">Date</th>
                            <th className="px-3 sm:px-4 py-2.5 text-center">Statut</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {refereeAssignments.map((assignment, idx) => {
                            const statusColors: Record<string, string> = {
                              confirmed: 'bg-green-50 text-green-700 border-green-200',
                              pending:   'bg-amber-50 text-amber-700 border-amber-200',
                              declined:  'bg-red-50 text-red-600 border-red-200',
                              completed: 'bg-slate-100 text-slate-600 border-slate-200',
                            };
                            const statusLabels: Record<string, string> = {
                              confirmed: 'Confirmé', pending: 'En attente', declined: 'Refusé', completed: 'Terminé',
                            };
                            return (
                              <tr key={assignment.id} className="hover:bg-slate-50 transition-colors">
                                <td className="px-3 sm:px-4 py-2.5 text-xs text-slate-400 font-mono">{idx + 1}</td>
                                <td className="px-3 sm:px-4 py-2.5">
                                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                                    <Shield size={12} className="text-purple-400 shrink-0" />
                                    <span className="truncate max-w-[100px] sm:max-w-none">{roleLabels[assignment.referee_role] ?? assignment.referee_role}</span>
                                  </span>
                                </td>
                                <td className="px-3 sm:px-4 py-2.5 text-xs text-slate-600 hidden sm:table-cell">
                                  {assignment.tatami_number ? `T${assignment.tatami_number}` : '—'}
                                </td>
                                <td className="px-3 sm:px-4 py-2.5 text-xs text-slate-600 hidden md:table-cell">
                                  {assignment.match_date ? new Date(assignment.match_date).toLocaleDateString('fr-FR') : '—'}
                                </td>
                                <td className="px-3 sm:px-4 py-2.5 text-center">
                                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${statusColors[assignment.assignment_status] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                    {statusLabels[assignment.assignment_status] ?? assignment.assignment_status}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

          </div>
        </div>

        {/* Footer note */}
        <div className="flex items-center gap-2 text-xs text-slate-400 bg-white border border-slate-100 rounded-lg px-3 sm:px-4 py-3">
          <Eye size={13} className="shrink-0" />
          <span>
            {roleView === 'coordinator' ?'Vue coordinateur — contrôle complet des tatamis et assignations. Données mises à jour en temps réel.' :'Vue arbitre — affichage filtré sur vos tatamis assignés. Données mises à jour en temps réel.'}
          </span>
        </div>

      </div>
    </div>
  );
}
