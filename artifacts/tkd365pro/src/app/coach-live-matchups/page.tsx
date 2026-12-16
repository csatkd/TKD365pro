'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { Monitor, Users, Clock, RefreshCw, Wifi, WifiOff, Activity, CheckCircle2, Swords, LayoutGrid, List, User, Search, ChevronDown, ChevronUp, Trophy, Star, Zap, Shield, Calendar } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  title?: string;
  date_start: string;
  status: string;
  discipline?: string;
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
}

interface MyAthlete {
  id: string;
  name: string;
  club: string | null;
  category: string | null;
}

type ViewMode = 'grid' | 'list';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number) {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const ROUND_DURATION = 120;

const statusConfig = {
  idle:   { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-100',  border: 'border-slate-200', dot: 'bg-slate-400' },
  active: { label: 'En cours', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  break:  { label: 'Pause',    color: 'text-amber-700',  bg: 'bg-amber-50',   border: 'border-amber-200', dot: 'bg-amber-500' },
  closed: { label: 'Fermé',    color: 'text-rose-700',   bg: 'bg-rose-50',    border: 'border-rose-200', dot: 'bg-rose-500' },
};

const slotStatusConfig = {
  scheduled:   { label: 'Planifié',  color: 'text-sky-700',    bg: 'bg-sky-50',    border: 'border-sky-200' },
  in_progress: { label: 'En cours',  color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  completed:   { label: 'Terminé',   color: 'text-slate-600',  bg: 'bg-slate-100', border: 'border-slate-200' },
  cancelled:   { label: 'Annulé',    color: 'text-rose-600',   bg: 'bg-rose-50',   border: 'border-rose-200' },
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
            isCritical ? 'bg-rose-500' : isLow ? 'bg-amber-500' : 'bg-emerald-500'
          } ${isRunning && isCritical ? 'animate-pulse' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Athlete Badge ────────────────────────────────────────────────────────────

function AthleteBadge({ name, isMyAthlete }: { name: string | null; isMyAthlete: boolean }) {
  return (
    <div className={`flex items-center gap-1 ${isMyAthlete ? 'font-bold' : ''}`}>
      {isMyAthlete && <Star size={11} className="text-amber-500 fill-amber-400 shrink-0" />}
      <span className={`text-xs truncate ${isMyAthlete ? 'text-slate-900' : 'text-slate-600'}`}>
        {name || '—'}
      </span>
    </div>
  );
}

// ─── Tatami Card ──────────────────────────────────────────────────────────────

function TatamiCard({
  session,
  localTime,
  myAthleteNames,
}: {
  session: TatamiSession;
  localTime: number;
  myAthleteNames: Set<string>;
}) {
  const [expanded, setExpanded] = useState(false);
  const cfg = statusConfig[session.tatami_status] ?? statusConfig.idle;
  const redLeads = session.red_score > session.blue_score;
  const blueLeads = session.blue_score > session.red_score;
  const isCritical = localTime <= 10 && session.is_running;
  const isLow = localTime <= 30 && session.is_running;

  const redIsMyAthlete = session.red_athlete ? myAthleteNames.has(session.red_athlete) : false;
  const blueIsMyAthlete = session.blue_athlete ? myAthleteNames.has(session.blue_athlete) : false;
  const hasMyAthlete = redIsMyAthlete || blueIsMyAthlete;

  return (
    <div className={`bg-white rounded-xl border-2 overflow-hidden shadow-sm transition-all ${
      hasMyAthlete ? 'border-amber-300 shadow-amber-100 ring-1 ring-amber-200' :
      session.tatami_status === 'active' ? 'border-emerald-200 shadow-emerald-50' :
      session.tatami_status === 'break' ? 'border-amber-200' : 'border-slate-200'
    }`}>
      {/* Header */}
      <div className={`flex items-center justify-between px-3 py-2 ${
        hasMyAthlete ? 'bg-amber-50' :
        session.tatami_status === 'active' ? 'bg-emerald-50' :
        session.tatami_status === 'break' ? 'bg-amber-50' : 'bg-slate-50'
      }`}>
        <div className="flex items-center gap-2">
          <Monitor size={14} className={session.tatami_status === 'active' ? 'text-emerald-600' : 'text-slate-400'} />
          <span className="font-bold text-slate-800 text-sm">
            {session.tatami_name || `Tatami ${session.tatami_number}`}
          </span>
          {hasMyAthlete && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-700 text-xs font-bold">
              <Star size={9} className="fill-amber-500" /> Mon athlète
            </span>
          )}
          {session.tatami_status === 'active' && session.is_running && !hasMyAthlete && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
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
            <div className={`px-2 py-3 text-center ${redLeads ? 'bg-red-50' : 'bg-white'}`}>
              <div className="text-red-600 text-xs font-bold uppercase tracking-wide mb-1">🔴 Rouge</div>
              <AthleteBadge name={session.red_athlete} isMyAthlete={redIsMyAthlete} />
              {session.red_club && <div className="text-slate-400 text-xs mt-0.5 truncate">{session.red_club}</div>}
              <div className={`text-3xl font-black mt-2 tabular-nums ${redLeads ? 'text-red-600' : 'text-slate-700'}`}>
                {session.red_score}
              </div>
              {session.red_gam_jeom > 0 && (
                <div className="text-xs text-orange-600 font-semibold mt-0.5">
                  -{session.red_gam_jeom} GJ
                </div>
              )}
            </div>

            {/* Center */}
            <div className="flex flex-col items-center justify-center px-2 py-3 bg-slate-50 border-x border-slate-100 min-w-[56px]">
              <div className={`text-xs font-bold mb-1 ${isCritical ? 'text-rose-600 animate-pulse' : isLow ? 'text-amber-600' : 'text-slate-500'}`}>
                {formatTime(localTime)}
              </div>
              <TimeProgressBar remaining={localTime} total={ROUND_DURATION} isRunning={session.is_running} />
              <div className="text-slate-400 text-xs mt-1.5">R{session.round_number}</div>
              {session.category_name && (
                <div className="text-slate-400 text-xs mt-0.5 text-center leading-tight max-w-[52px] truncate">
                  {session.category_name}
                </div>
              )}
            </div>

            {/* Blue */}
            <div className={`px-2 py-3 text-center ${blueLeads ? 'bg-blue-50' : 'bg-white'}`}>
              <div className="text-blue-600 text-xs font-bold uppercase tracking-wide mb-1">🔵 Bleu</div>
              <AthleteBadge name={session.blue_athlete} isMyAthlete={blueIsMyAthlete} />
              {session.blue_club && <div className="text-slate-400 text-xs mt-0.5 truncate">{session.blue_club}</div>}
              <div className={`text-3xl font-black mt-2 tabular-nums ${blueLeads ? 'text-blue-600' : 'text-slate-700'}`}>
                {session.blue_score}
              </div>
              {session.blue_gam_jeom > 0 && (
                <div className="text-xs text-orange-600 font-semibold mt-0.5">
                  -{session.blue_gam_jeom} GJ
                </div>
              )}
            </div>
          </div>

          {/* Round info */}
          {session.round_name && (
            <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-slate-500 text-xs">{session.round_name}</span>
              {session.referee_name && (
                <span className="text-slate-400 text-xs flex items-center gap-1">
                  <Shield size={10} /> {session.referee_name}
                </span>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="px-3 py-5 text-center">
          <div className="text-slate-400 text-sm">
            {session.tatami_status === 'idle' ? 'En attente de match' :
             session.tatami_status === 'break' ? 'Pause en cours' : 'Tatami fermé'}
          </div>
        </div>
      )}

      {/* Expand toggle */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-center gap-1 py-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors border-t border-slate-100 text-xs"
      >
        {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        {expanded ? 'Moins' : 'Détails'}
      </button>

      {expanded && (
        <div className="px-3 pb-3 pt-1 bg-slate-50 border-t border-slate-100 space-y-1">
          <div className="flex justify-between text-xs text-slate-500">
            <span>Catégorie</span>
            <span className="font-medium text-slate-700">{session.category_name || '—'}</span>
          </div>
          <div className="flex justify-between text-xs text-slate-500">
            <span>Round</span>
            <span className="font-medium text-slate-700">{session.round_name || `Round ${session.round_number}`}</span>
          </div>
          <div className="flex justify-between text-xs text-slate-500">
            <span>Arbitre</span>
            <span className="font-medium text-slate-700">{session.referee_name || '—'}</span>
          </div>
          <div className="flex justify-between text-xs text-slate-500">
            <span>Mis à jour</span>
            <span className="font-medium text-slate-700">
              {new Date(session.updated_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Match Slot Row ───────────────────────────────────────────────────────────

function MatchSlotRow({ slot, myAthleteNames }: { slot: MatchSlot; myAthleteNames: Set<string> }) {
  const cfg = slotStatusConfig[slot.slot_status] ?? slotStatusConfig.scheduled;
  const redIsMyAthlete = myAthleteNames.has(slot.red_athlete);
  const blueIsMyAthlete = myAthleteNames.has(slot.blue_athlete);
  const hasMyAthlete = redIsMyAthlete || blueIsMyAthlete;

  return (
    <div className={`flex items-center gap-3 px-4 py-3 border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors ${
      hasMyAthlete ? 'bg-amber-50 hover:bg-amber-50' : ''
    }`}>
      <div className="flex items-center gap-1.5 w-20 shrink-0">
        <Monitor size={12} className="text-slate-400" />
        <span className="text-xs font-semibold text-slate-600">T{slot.tatami_number}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <AthleteBadge name={slot.red_athlete} isMyAthlete={redIsMyAthlete} />
          <span className="text-slate-300 text-xs">vs</span>
          <AthleteBadge name={slot.blue_athlete} isMyAthlete={blueIsMyAthlete} />
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-slate-400 text-xs">{slot.category_name}</span>
          <span className="text-slate-300 text-xs">·</span>
          <span className="text-slate-400 text-xs">{slot.round_name}</span>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {hasMyAthlete && <Star size={12} className="text-amber-500 fill-amber-400" />}
        <span className="text-slate-400 text-xs">
          {slot.scheduled_time ? new Date(slot.scheduled_time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—'}
        </span>
        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
          {cfg.label}
        </span>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

export default function CoachLiveMatchupsPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [tatamis, setTatamis] = useState<TatamiSession[]>([]);
  const [matchSlots, setMatchSlots] = useState<MatchSlot[]>([]);
  const [myAthletes, setMyAthletes] = useState<MyAthlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [showMyAthletesOnly, setShowMyAthletesOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [slotFilter, setSlotFilter] = useState<'all' | 'my_athletes' | 'in_progress' | 'scheduled'>('all');
  const [localTimes, setLocalTimes] = useState<Record<string, number>>({});
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── KPIs ──────────────────────────────────────────────────────────────────

  const myAthleteNames = new Set(myAthletes.map(a => a.name));

  const kpis = {
    activeTatamis: tatamis.filter(t => t.tatami_status === 'active').length,
    totalTatamis: tatamis.length,
    myAthletesOnFloor: tatamis.filter(t =>
      (t.red_athlete && myAthleteNames.has(t.red_athlete)) ||
      (t.blue_athlete && myAthleteNames.has(t.blue_athlete))
    ).length,
    upcomingMyAthletes: matchSlots.filter(s =>
      s.slot_status === 'scheduled' &&
      (myAthleteNames.has(s.red_athlete) || myAthleteNames.has(s.blue_athlete))
    ).length,
    completedMatches: matchSlots.filter(s => s.slot_status === 'completed').length,
  };

  // ─── Fetch competitions ─────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    const today = new Date().toISOString().split('T')[0];
    const { data } = await supabase
      .from('competitions')
      .select('id, title:name, date_start, status, discipline:comp_type')
      .in('status', ['en cours', 'à venir'])
      .gte('date_start', new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0])
      .order('date_start', { ascending: false })
      .limit(20);
    const list = (data || []).map((c: any) => ({
      id: c.id,
      name: c.title || c.name || 'Compétition',
      title: c.title,
      date_start: c.date_start,
      status: c.status,
      discipline: c.discipline,
    }));
    setCompetitions(list);
    if (list.length > 0 && !selectedCompId) {
      setSelectedCompId(list[0].id);
    }
  }, [selectedCompId]);

  // ─── Fetch my athletes ──────────────────────────────────────────────────────

  const fetchMyAthletes = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('coach_athlete_roster')
      .select('athlete:athletes(id, name, club, category)')
      .eq('is_active', true);
    if (data) {
      setMyAthletes((data || []).map((r: any) => ({
        id: r.athlete?.id ?? '',
        name: r.athlete?.name ?? '',
        club: r.athlete?.club ?? null,
        category: r.athlete?.category ?? null,
      })).filter((a: MyAthlete) => a.name));
    }
  }, [user]);

  // ─── Fetch tatami sessions ──────────────────────────────────────────────────

  const fetchTatamis = useCallback(async (compId: string) => {
    if (!compId) return;
    const { data, error } = await supabase
      .from('tatami_sessions')
      .select('*')
      .eq('competition_id', compId)
      .order('tatami_number', { ascending: true });
    if (error) {
      // Table may not exist yet — show empty state gracefully
      setTatamis([]);
      return;
    }
    const sessions = (data || []) as TatamiSession[];
    setTatamis(sessions);
    // Seed local timers
    const times: Record<string, number> = {};
    sessions.forEach(s => { times[s.id] = s.time_remaining_secs; });
    setLocalTimes(times);
  }, []);

  // ─── Fetch match slots ──────────────────────────────────────────────────────

  const fetchMatchSlots = useCallback(async (compId: string) => {
    if (!compId) return;
    const { data, error } = await supabase
      .from('tatami_match_slots')
      .select('*')
      .eq('competition_id', compId)
      .order('scheduled_time', { ascending: true });
    if (error) {
      setMatchSlots([]);
      return;
    }
    setMatchSlots((data || []) as MatchSlot[]);
  }, []);

  // ─── Full refresh ───────────────────────────────────────────────────────────

  const refresh = useCallback(async (compId?: string) => {
    const id = compId || selectedCompId;
    if (!id) return;
    setRefreshing(true);
    await Promise.all([fetchTatamis(id), fetchMatchSlots(id)]);
    setLastRefresh(new Date());
    setRefreshing(false);
  }, [selectedCompId, fetchTatamis, fetchMatchSlots]);

  // ─── Initial load ───────────────────────────────────────────────────────────

  useEffect(() => {
    if (!isAllowed) return;
    const init = async () => {
      setLoading(true);
      await Promise.all([fetchCompetitions(), fetchMyAthletes()]);
      setLoading(false);
    };
    init();
  }, [isAllowed]);

  useEffect(() => {
    if (selectedCompId) refresh(selectedCompId);
  }, [selectedCompId]);

  // ─── Local countdown timer ──────────────────────────────────────────────────

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setLocalTimes(prev => {
        const next = { ...prev };
        tatamis.forEach(s => {
          if (s.is_running && s.tatami_status === 'active') {
            next[s.id] = Math.max(0, (next[s.id] ?? s.time_remaining_secs) - 1);
          }
        });
        return next;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [tatamis]);

  // ─── Realtime subscription ──────────────────────────────────────────────────

  useEffect(() => {
    if (!selectedCompId) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const channel = supabase
      .channel(`coach-live-${selectedCompId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tatami_sessions',
        filter: `competition_id=eq.${selectedCompId}`,
      }, (payload) => {
        setConnected(true);
        if (payload.eventType === 'UPDATE' || payload.eventType === 'INSERT') {
          const updated = payload.new as TatamiSession;
          setTatamis(prev => {
            const idx = prev.findIndex(t => t.id === updated.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = updated;
              return next;
            }
            return [...prev, updated];
          });
          setLocalTimes(prev => ({ ...prev, [updated.id]: updated.time_remaining_secs }));
        }
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tatami_match_slots',
        filter: `competition_id=eq.${selectedCompId}`,
      }, () => {
        fetchMatchSlots(selectedCompId);
      })
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedCompId]);

  // ─── Auto-refresh every 30s ─────────────────────────────────────────────────

  useEffect(() => {
    const interval = setInterval(() => refresh(), 30000);
    return () => clearInterval(interval);
  }, [refresh]);

  // ─── Filtered data ──────────────────────────────────────────────────────────

  const filteredTatamis = tatamis.filter(t => {
    if (showMyAthletesOnly) {
      const hasMyAthlete =
        (t.red_athlete && myAthleteNames.has(t.red_athlete)) ||
        (t.blue_athlete && myAthleteNames.has(t.blue_athlete));
      if (!hasMyAthlete) return false;
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        (t.tatami_name || `tatami ${t.tatami_number}`).toLowerCase().includes(q) ||
        (t.red_athlete || '').toLowerCase().includes(q) ||
        (t.blue_athlete || '').toLowerCase().includes(q) ||
        (t.category_name || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredSlots = matchSlots.filter(s => {
    if (slotFilter === 'my_athletes') {
      return myAthleteNames.has(s.red_athlete) || myAthleteNames.has(s.blue_athlete);
    }
    if (slotFilter === 'in_progress') return s.slot_status === 'in_progress';
    if (slotFilter === 'scheduled') return s.slot_status === 'scheduled';
    return true;
  }).filter(s => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.red_athlete.toLowerCase().includes(q) ||
      s.blue_athlete.toLowerCase().includes(q) ||
      s.category_name.toLowerCase().includes(q)
    );
  });

  // ─── Guard ──────────────────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-700" />
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center h-64 gap-3">
          <Shield size={40} className="text-slate-300" />
          <p className="text-slate-500 font-medium">Accès réservé aux coaches et staff fédéral</p>
        </div>
      </div>
    );
  }

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Activity size={20} className="text-emerald-600" />
              Suivi Live — Matchs & Tatamis
            </h1>
            <p className="text-slate-500 text-sm mt-0.5">
              Progression des rounds, scores en temps réel et matchs de vos athlètes
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
              connected ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}>
              {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {connected ? 'Connecté' : 'Déconnecté'}
            </div>
            <button
              onClick={() => refresh()}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Trophy size={16} className="text-orange-500" />
              <span className="text-sm font-semibold text-slate-700">Compétition :</span>
            </div>
            {competitions.length === 0 ? (
              <div className="text-slate-400 text-sm">Aucune compétition active trouvée</div>
            ) : (
              <select
                value={selectedCompId}
                onChange={e => setSelectedCompId(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.title || c.name} — {c.date_start ? new Date(c.date_start).toLocaleDateString('fr-FR') : ''}
                    {c.discipline ? ` (${c.discipline})` : ''}
                  </option>
                ))}
              </select>
            )}
            {selectedComp && (
              <div className="flex items-center gap-1.5 text-xs text-slate-400 shrink-0">
                <Calendar size={11} />
                {selectedComp.date_start ? new Date(selectedComp.date_start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}
              </div>
            )}
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Tatamis actifs', value: `${kpis.activeTatamis}/${kpis.totalTatamis}`, icon: Monitor, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-100' },
            { label: 'Mes athlètes sur tatami', value: kpis.myAthletesOnFloor, icon: Star, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-100' },
            { label: 'Prochains matchs (moi)', value: kpis.upcomingMyAthletes, icon: Clock, color: 'text-sky-600', bg: 'bg-sky-50', border: 'border-sky-100' },
            { label: 'Matchs terminés', value: kpis.completedMatches, icon: CheckCircle2, color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-100' },
            { label: 'Mes athlètes suivis', value: myAthletes.length, icon: Users, color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-100' },
          ].map(({ label, value, icon: Icon, color, bg, border }) => (
            <div key={label} className={`${bg} border ${border} rounded-xl p-3 flex items-center gap-3`}>
              <div className={`p-2 rounded-lg bg-white shadow-sm`}>
                <Icon size={16} className={color} />
              </div>
              <div>
                <div className={`text-xl font-black ${color}`}>{value}</div>
                <div className="text-slate-500 text-xs leading-tight">{label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* ── My Athletes Alert ── */}
        {kpis.myAthletesOnFloor > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <Zap size={16} className="text-amber-600 shrink-0" />
            <span className="text-amber-800 text-sm font-semibold">
              {kpis.myAthletesOnFloor} de vos athlètes sont actuellement en combat !
            </span>
            <button
              onClick={() => setShowMyAthletesOnly(true)}
              className="ml-auto text-amber-700 text-xs font-bold underline hover:no-underline"
            >
              Voir uniquement
            </button>
          </div>
        )}

        {/* ── Tatamis Section ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Section header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
            <div className="flex items-center gap-2">
              <Monitor size={15} className="text-slate-500" />
              <span className="font-semibold text-slate-700 text-sm">Tatamis en direct</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-xs font-bold">
                {filteredTatamis.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {/* My athletes filter */}
              <button
                onClick={() => setShowMyAthletesOnly(v => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  showMyAthletesOnly
                    ? 'bg-amber-100 border-amber-300 text-amber-700' :'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                <Star size={11} className={showMyAthletesOnly ? 'fill-amber-500 text-amber-500' : ''} />
                Mes athlètes
              </button>
              {/* View toggle */}
              <div className="flex rounded-lg border border-slate-200 overflow-hidden">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 ${viewMode === 'grid' ? 'bg-slate-700 text-white' : 'bg-white text-slate-400 hover:bg-slate-50'}`}
                >
                  <LayoutGrid size={13} />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 ${viewMode === 'list' ? 'bg-slate-700 text-white' : 'bg-white text-slate-400 hover:bg-slate-50'}`}
                >
                  <List size={13} />
                </button>
              </div>
            </div>
          </div>

          {/* Search */}
          <div className="px-4 py-2.5 border-b border-slate-100">
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher tatami, athlète, catégorie…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
              />
            </div>
          </div>

          {/* Tatami content */}
          <div className="p-4">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-slate-600" />
              </div>
            ) : filteredTatamis.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3">
                <Monitor size={36} className="text-slate-200" />
                <p className="text-slate-400 text-sm">
                  {showMyAthletesOnly ? 'Aucun de vos athlètes n\'est actuellement sur tatami' : 'Aucun tatami trouvé pour cette compétition'}
                </p>
                {showMyAthletesOnly && (
                  <button onClick={() => setShowMyAthletesOnly(false)} className="text-slate-500 text-xs underline">
                    Voir tous les tatamis
                  </button>
                )}
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredTatamis.map(t => (
                  <TatamiCard
                    key={t.id}
                    session={t}
                    localTime={localTimes[t.id] ?? t.time_remaining_secs}
                    myAthleteNames={myAthleteNames}
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredTatamis.map(t => {
                  const cfg = statusConfig[t.tatami_status] ?? statusConfig.idle;
                  const redIsMyAthlete = t.red_athlete ? myAthleteNames.has(t.red_athlete) : false;
                  const blueIsMyAthlete = t.blue_athlete ? myAthleteNames.has(t.blue_athlete) : false;
                  const hasMyAthlete = redIsMyAthlete || blueIsMyAthlete;
                  return (
                    <div key={t.id} className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${
                      hasMyAthlete ? 'bg-amber-50 border-amber-200' :
                      t.tatami_status === 'active' ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex items-center gap-2 w-28 shrink-0">
                        <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                        <span className="font-bold text-slate-700 text-sm">{t.tatami_name || `Tatami ${t.tatami_number}`}</span>
                      </div>
                      {t.tatami_status === 'active' ? (
                        <>
                          <div className="flex-1 flex items-center gap-2 min-w-0">
                            <AthleteBadge name={t.red_athlete} isMyAthlete={redIsMyAthlete} />
                            <span className="text-slate-300 text-xs shrink-0">vs</span>
                            <AthleteBadge name={t.blue_athlete} isMyAthlete={blueIsMyAthlete} />
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-black text-slate-800 tabular-nums text-sm">
                              {t.red_score} — {t.blue_score}
                            </span>
                            <span className={`text-xs font-mono font-bold ${
                              (localTimes[t.id] ?? t.time_remaining_secs) <= 10 ? 'text-rose-600 animate-pulse' :
                              (localTimes[t.id] ?? t.time_remaining_secs) <= 30 ? 'text-amber-600' : 'text-slate-500'
                            }`}>
                              {formatTime(localTimes[t.id] ?? t.time_remaining_secs)}
                            </span>
                            <span className="text-slate-400 text-xs">R{t.round_number}</span>
                          </div>
                        </>
                      ) : (
                        <span className={`text-xs ${cfg.color}`}>{cfg.label}</span>
                      )}
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                        {cfg.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Match Schedule Section ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
            <div className="flex items-center gap-2">
              <Swords size={15} className="text-slate-500" />
              <span className="font-semibold text-slate-700 text-sm">Programme des matchs</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-xs font-bold">
                {filteredSlots.length}
              </span>
            </div>
            {/* Slot filter tabs */}
            <div className="flex gap-1">
              {([
                { key: 'all', label: 'Tous' },
                { key: 'my_athletes', label: 'Mes athlètes' },
                { key: 'in_progress', label: 'En cours' },
                { key: 'scheduled', label: 'À venir' },
              ] as const).map(f => (
                <button
                  key={f.key}
                  onClick={() => setSlotFilter(f.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    slotFilter === f.key
                      ? 'bg-slate-700 text-white' :'bg-white border border-slate-200 text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-slate-600" />
            </div>
          ) : filteredSlots.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <Swords size={32} className="text-slate-200" />
              <p className="text-slate-400 text-sm">Aucun match trouvé</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredSlots.map(s => (
                <MatchSlotRow key={s.id} slot={s} myAthleteNames={myAthleteNames} />
              ))}
            </div>
          )}
        </div>

        {/* ── My Athletes Roster ── */}
        {myAthletes.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50">
              <Users size={15} className="text-slate-500" />
              <span className="font-semibold text-slate-700 text-sm">Mes athlètes inscrits</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-bold border border-amber-200">
                {myAthletes.length}
              </span>
            </div>
            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {myAthletes.map(a => {
                const isOnFloor = tatamis.some(t =>
                  (t.red_athlete && t.red_athlete === a.name) ||
                  (t.blue_athlete && t.blue_athlete === a.name)
                );
                return (
                  <div key={a.id} className={`rounded-lg border p-2.5 text-center ${
                    isOnFloor ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="flex items-center justify-center gap-1 mb-1">
                      {isOnFloor && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
                      <User size={14} className={isOnFloor ? 'text-amber-600' : 'text-slate-400'} />
                    </div>
                    <div className="text-xs font-semibold text-slate-800 truncate">{a.name}</div>
                    {a.category && <div className="text-xs text-slate-400 truncate">{a.category}</div>}
                    {isOnFloor && <div className="text-xs text-emerald-600 font-bold mt-0.5">En combat</div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Footer ── */}
        <div className="flex items-center justify-between text-xs text-slate-400 pb-4">
          <span>Dernière actualisation : {lastRefresh.toLocaleTimeString('fr-FR')}</span>
          <span className="flex items-center gap-1">
            <Activity size={11} />
            Mise à jour automatique toutes les 30 secondes
          </span>
        </div>
      </div>
    </div>
  );
}
